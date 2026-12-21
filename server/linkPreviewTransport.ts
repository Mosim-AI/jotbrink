import dns from 'node:dns/promises';
import type { LookupAddress } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { addAbortSignal } from 'node:stream';
import { createBrotliDecompress, createUnzip } from 'node:zlib';

// Preview destinations must be public unicast. BlockList compares binary addresses,
// including IPv4 rules applied to the equivalent IPv4-mapped IPv6 notation.
const blocked = new net.BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) {
  blocked.addSubnet(network, prefix);
}
const globalV6 = new net.BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
globalV6.addSubnet('::ffff:0:0', 96, 'ipv6');
blocked.addSubnet('2001::', 23, 'ipv6'); // IETF protocol assignments, including Teredo
blocked.addSubnet('2001:db8::', 32, 'ipv6');
blocked.addSubnet('2002::', 16, 'ipv6'); // 6to4
blocked.addSubnet('3fff::', 20, 'ipv6');

export function isPrivateIp(ip: string): boolean {
  if (ip.includes('%')) return true;
  if (net.isIPv4(ip)) return blocked.check(ip);
  if (!net.isIPv6(ip)) return true;
  return !globalV6.check(ip, 'ipv6') || blocked.check(ip, 'ipv6');
}

function parsePreviewUrl(rawUrl: string): URL {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS links are supported');
  }
  if (url.username || url.password) throw new Error('Embedded credentials are not allowed');
  const host = url.hostname.replace(/\.+$/, '');
  if (!host || /(^|\.)(localhost|local|internal|home\.arpa)$/i.test(host)) {
    throw new Error('Local or internal hostnames are not allowed');
  }
  return url;
}

async function lookupAll(host: string, signal: AbortSignal): Promise<LookupAddress[]> {
  signal.throwIfAborted();
  // The operating system lookup may finish after our deadline. Its result can
  // no longer initiate a request once this promise has been rejected.
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    dns.lookup(host, { all: true })
      .then(resolve, () => reject(new Error('Unable to resolve domain name')))
      .finally(() => signal.removeEventListener('abort', abort));
  });
}

async function resolvePublicTarget(rawUrl: string, signal: AbortSignal) {
  const url = parsePreviewUrl(rawUrl);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const family = net.isIP(host);
  const records = family ? [{ address: host, family }] : await lookupAll(host, signal);
  if (!records.length) throw new Error('Unable to resolve domain name');
  if (records.some((r) => net.isIP(r.address) !== r.family || isPrivateIp(r.address))) {
    throw new Error('Non-public network addresses are not allowed');
  }
  return { url, records };
}

export async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  return (await resolvePublicTarget(rawUrl, AbortSignal.timeout(6000))).url;
}

type Target = Awaited<ReturnType<typeof resolvePublicTarget>>;
type Method = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface PreviewRequestOptions {
  timeoutMs?: number;
  method?: Method;
  headers?: Record<string, string>;
  maxBytes?: number;
  maxImageBytes?: number;
}

function requestOnce(
  { url, records }: Target,
  method: Method,
  headers: Headers,
  signal: AbortSignal
): Promise<http.IncomingMessage> {
  // Keep Host, TLS SNI and certificate checks tied to the URL. Constrain the
  // socket to this hop's validated answers, with no second DNS lookup or pool.
  const lookup: net.LookupFunction = (_hostname, options, callback) => {
    if (options.all) callback(null, records);
    else callback(null, records[0].address, records[0].family);
  };
  const transport = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const request = transport.request(url, {
      method, headers: Object.fromEntries(headers), signal, agent: false, lookup,
    }, resolve);
    request.once('error', reject);
    request.end();
  });
}

async function readBody(
  response: http.IncomingMessage,
  limit: number,
  signal: AbortSignal
): Promise<Buffer> {
  const encoding = response.headers['content-encoding']?.toLowerCase();
  const decoder = encoding === 'br' ? createBrotliDecompress()
    : encoding === 'gzip' || encoding === 'deflate' ? createUnzip() : undefined;
  if (encoding && encoding !== 'identity' && !decoder) throw new Error('Unsupported content encoding');
  if (decoder) response.once('error', (err) => decoder.destroy(err));
  // Keep the deadline active while consuming a stalled body or decompressor.
  const stream = addAbortSignal(signal, decoder ? response.pipe(decoder) : response);
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of stream) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    chunks.push(bytes.subarray(0, limit - total));
    total += bytes.length;
    if (total >= limit) break;
  }
  return Buffer.concat(chunks);
}

const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const MAX_REDIRECTS = 5;
const SAFE_REDIRECT_HEADERS = new Set(['accept', 'accept-language', 'accept-encoding', 'user-agent']);

// Node HTTP returns each response without following Location. The same deadline
// covers DNS, every hop and the final decoded response body.
export async function fetchPreviewResource(rawUrl: string, options: PreviewRequestOptions = {}) {
  const signal = AbortSignal.timeout(options.timeoutMs ?? 6000);
  const headers = new Headers(options.headers);
  headers.delete('host');
  headers.set('accept-encoding', 'gzip, deflate, br');
  let method = options.method ?? 'GET';
  let next = rawUrl;
  for (let hops = 0; ; hops++) {
    const target = await resolvePublicTarget(next, signal);
    signal.throwIfAborted();
    const response = await requestOnce(target, method, headers, signal);
    try {
      const status = response.statusCode ?? 0;
      if (REDIRECTS.has(status)) {
        if (hops >= MAX_REDIRECTS) throw new Error('Too many preview redirects');
        const location = response.headers.location?.trim();
        if (!location) throw new Error('Missing redirect destination');
        const destination = new URL(location, target.url);
        if (destination.origin !== target.url.origin) {
          for (const key of Array.from(headers.keys())) {
            if (!SAFE_REDIRECT_HEADERS.has(key)) headers.delete(key);
          }
        }
        if ((status === 301 || status === 302 || status === 303) && method !== 'GET' && method !== 'HEAD') {
          method = 'GET';
          for (const key of ['content-type', 'content-length', 'content-encoding', 'transfer-encoding']) {
            headers.delete(key);
          }
        }
        next = destination.href;
        continue;
      }

      const ok = status >= 200 && status < 300;
      const limit = options.maxImageBytes && response.headers['content-type']?.toLowerCase().startsWith('image/')
        ? options.maxImageBytes
        : options.maxBytes ?? 1024 * 1024;
      const bytes = ok && method !== 'HEAD' && status !== 204
        ? await readBody(response, limit, signal)
        : Buffer.alloc(0);
      return { url: target.url.href, status, ok, headers: response.headers, bytes };
    } finally {
      response.destroy();
    }
  }
}
