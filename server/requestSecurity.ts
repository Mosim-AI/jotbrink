import type { IncomingHttpHeaders, IncomingMessage } from 'node:http';
import path from 'node:path';

/**
 * Reverse-proxy and tunnel headers injected by Cloudflare Quick Tunnel (`cloudflared`),
 * Tailscale Serve/Funnel, Nginx, Caddy, Traefik, or standard HTTP forwarders.
 *
 * When a local tunnel daemon forwards external traffic to `http://127.0.0.1:4173`,
 * `req.socket.remoteAddress` appears as `127.0.0.1`. Presence of ANY of these headers
 * disqualifies direct local access. It does not establish trust in the proxy.
 */
export const REVERSE_PROXY_HEADERS = [
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-forwarded-port',
  'x-forwarded-server',
  'forwarded',
  'x-real-ip',
  'via',
  'cf-connecting-ip',
  'cf-ray',
  'cf-ipcountry',
  'cf-visitor',
  'cdn-loop',
  'true-client-ip',
  'tailscale-user-login',
  'tailscale-user-name',
  'tailscale-user-profile-pic',
  'tailscale-headers-info',
  'x-tailscale-funnel',
] as const;

const REVERSE_PROXY_HEADER_SET = new Set<string>(REVERSE_PROXY_HEADERS);

function getHeaderRaw(
  headers: IncomingHttpHeaders | undefined,
  lowerName: string
): string | string[] | undefined {
  if (!headers) return undefined;
  const direct = headers[lowerName];
  if (direct !== undefined) return direct;
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lowerName) {
      return value;
    }
  }
  return undefined;
}

export function isLoopbackRemoteAddress(addr?: string | null): boolean {
  if (!addr) return false;
  const normalized = addr.trim().toLowerCase();
  return (
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized === '::ffff:127.0.0.1' ||
    normalized === '::ffff:7f00:1' ||
    normalized === 'localhost'
  );
}

export function isLoopbackHostname(hostname?: string | null): boolean {
  if (!hostname) return false;
  const normalized = hostname.trim().toLowerCase();
  return (
    normalized === '127.0.0.1' ||
    normalized === 'localhost' ||
    normalized === '::1' ||
    normalized === '[::1]' ||
    normalized === '::ffff:127.0.0.1' ||
    normalized === '[::ffff:127.0.0.1]' ||
    normalized === '::ffff:7f00:1' ||
    normalized === '[::ffff:7f00:1]'
  );
}

/**
 * Safely extracts the normalized hostname from an HTTP `Host` header value
 * (correctly handling IPv6 bracket notation such as `[::1]:4173`).
 * Returns `null` on malformed, empty, or duplicate `Host` headers.
 */
export function extractHostnameFromHostHeader(
  hostHeader?: string | string[] | null
): string | null {
  if (hostHeader === undefined || hostHeader === null) return null;
  if (Array.isArray(hostHeader)) return null;
  const trimmed = hostHeader.trim();
  if (!trimmed || /[\s/\\?#@,]/.test(trimmed)) return null;
  if (trimmed.toLowerCase() === '::1') return '::1';

  try {
    const parsed = new URL(`http://${trimmed}`);
    if (
      parsed.pathname !== '/' ||
      parsed.username ||
      parsed.password ||
      parsed.search ||
      parsed.hash ||
      !parsed.hostname
    ) {
      return null;
    }
    return parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function hasReverseProxyHeaders(
  req?: Pick<IncomingMessage, 'headers'> | null
): boolean {
  const headers = req?.headers;
  if (!headers) return false;
  for (const [key, value] of Object.entries(headers)) {
    if (!REVERSE_PROXY_HEADER_SET.has(key.toLowerCase())) continue;
    if (value === undefined) continue;
    if (Array.isArray(value) && value.length === 0) continue;
    return true;
  }
  return false;
}

/**
 * Direct local access policy. Proxies must preserve their external Host or
 * supply forwarding metadata, even when they connect over loopback:
 *
 * 1. `req.socket.remoteAddress` must be a loopback address (`127.0.0.1` / `::1`);
 * 2. No reverse-proxy / tunnel forwarding headers may be present;
 * 3. If `Host` header is present, its hostname must resolve to a loopback host.
 */
export function isDirectLoopbackRequest(
  req?: Pick<IncomingMessage, 'socket' | 'headers'> | null
): boolean {
  if (!req) return false;
  if (!isLoopbackRemoteAddress(req.socket?.remoteAddress ?? null)) {
    return false;
  }
  if (hasReverseProxyHeaders(req)) {
    return false;
  }
  const rawHost = getHeaderRaw(req.headers, 'host');
  if (rawHost !== undefined) {
    const hostname = extractHostnameFromHostHeader(rawHost);
    if (!hostname || !isLoopbackHostname(hostname)) {
      return false;
    }
  }
  return true;
}

export interface RequestOriginOptions {
  kind?: 'read' | 'write' | 'websocket' | 'mcp';
  trustedProxyOrigins?: readonly string[];
}

type OriginRequest = Pick<IncomingMessage, 'headers'> &
  Partial<Pick<IncomingMessage, 'method' | 'socket' | 'rawHeaders'>> & {
    upgrade?: boolean;
  };

const ORIGIN_HEADERS = new Set([
  'host',
  'origin',
  'sec-fetch-site',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-forwarded-port',
  'x-forwarded-for',
  'x-forwarded-server',
  'forwarded',
]);

/** Accepts only an HTTP(S) scheme and a single authority. */
function parseHttpOrigin(value: string): URL | null {
  if (!/^https?:\/\/(?:\[[a-f0-9:.]+\]|[a-z0-9_-]+(?:\.[a-z0-9_-]+)*)(?::\d{1,5})?$/i.test(value)) {
    return null;
  }
  try {
    const url = new URL(value);
    return url.port === '0' ? null : url;
  } catch {
    return null;
  }
}

/** An omitted Origin is compatible with non-browser loopback clients. */
export function isLoopbackOriginHeader(
  originHeader?: string | string[] | null
): boolean {
  if (originHeader == null) return true;
  return (
    typeof originHeader === 'string' &&
    isLoopbackHostname(parseHttpOrigin(originHeader)?.hostname)
  );
}

function readOriginContext(req: OriginRequest) {
  // Node may discard duplicate Host values when constructing req.headers.
  const raw = req.rawHeaders ?? [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length; i += 2) {
    const name = raw[i]!.toLowerCase();
    if (!ORIGIN_HEADERS.has(name)) continue;
    if (seen.has(name)) return null;
    seen.add(name);
  }

  const fields: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(req.headers ?? {})) {
    const name = key.toLowerCase();
    if (!ORIGIN_HEADERS.has(name) || value === undefined) continue;
    if (fields[name] !== undefined || typeof value !== 'string' || !value || /[\s,]/.test(value)) {
      return null;
    }
    fields[name] = value;
  }

  const site = fields['sec-fetch-site']?.toLowerCase();
  if (site !== undefined && !['same-origin', 'same-site', 'cross-site', 'none'].includes(site)) {
    return null;
  }

  const encrypted = req.socket && 'encrypted' in req.socket && req.socket.encrypted === true;
  const scheme = encrypted ? 'https' : 'http';
  const host = fields['host'];
  const rawOrigin = fields['origin'];
  const target = host === undefined ? undefined : parseHttpOrigin(`${scheme}://${host}`);
  const origin = rawOrigin === undefined ? undefined : parseHttpOrigin(rawOrigin);
  if (target === null || origin === null) return null;

  const upgrade =
    req.upgrade === true ||
    getHeaderRaw(req.headers, 'upgrade') !== undefined ||
    String(getHeaderRaw(req.headers, 'connection') ?? '')
      .split(',')
      .some((token) => token.trim().toLowerCase() === 'upgrade');

  const read = req.method === 'GET' || req.method === 'HEAD';
  return { fields, origin, target, site, upgrade, read };
}

type OriginContext = NonNullable<ReturnType<typeof readOriginContext>>;

function matchesLoopbackOrigin(
  { origin, target, site }: OriginContext,
  allowDevPort: boolean
): boolean {
  if (!origin || !target || !isLoopbackHostname(target.hostname)) return false;
  if (site !== 'cross-site' && origin.origin === target.origin) return true;

  // Allow the local Vite development server to reach the standalone HTTP server.
  return (
    allowDevPort &&
    process.env.NODE_ENV === 'development' &&
    origin.protocol === 'http:' &&
    target.protocol === 'http:' &&
    isLoopbackHostname(origin.hostname) &&
    origin.port === '5173' &&
    target.port === '4173'
  );
}

/** Called only for a loopback peer outside the direct loopback boundary. */
function trustedProxyTarget(
  fields: OriginContext['fields'],
  trustedOrigins: readonly string[]
): URL | null {
  const host = fields['host'];
  const forwardedHost = fields['x-forwarded-host'];
  const proto = fields['x-forwarded-proto'];
  const port = fields['x-forwarded-port'];

  if (!host || !trustedOrigins.length || fields['forwarded'] !== undefined) return null;
  if (proto !== undefined && proto.toLowerCase() !== 'https') return null;

  const preserved = parseHttpOrigin(`https://${host}`);
  const target = forwardedHost === undefined
    ? preserved
    : parseHttpOrigin(`https://${forwardedHost}`);

  if (!preserved || !target || isLoopbackHostname(target.hostname)) return null;
  if (!isLoopbackHostname(preserved.hostname) && preserved.origin !== target.origin) return null;
  if (port !== undefined && port !== (target.port || '443')) return null;

  const trusted = trustedOrigins.some((entry) => {
    const configured = parseHttpOrigin(entry.trim().replace(/\/$/, ''));
    return configured?.protocol === 'https:' && configured.origin === target.origin;
  });
  return trusted ? target : null;
}

/** Management endpoints must also enforce isDirectLoopbackRequest. */
export function isAllowedLoopbackRequestOrigin(
  req?: OriginRequest | null,
  options: { requireSameOrigin?: boolean } = {}
): boolean {
  if (!req) return false;
  const context = readOriginContext(req);
  if (!context) return false;

  const { origin, site, upgrade, read } = context;
  if (options.requireSameOrigin) return !upgrade && matchesLoopbackOrigin(context, false);
  if (origin) return matchesLoopbackOrigin(context, !upgrade);

  // Preserve originless Windows launcher and CLI requests.
  return !upgrade && (site === undefined || (read && site !== 'cross-site'));
}

/** Checks request origin independently of authentication and authorization. */
export function isAllowedRequestOrigin(
  req?: (OriginRequest & Pick<IncomingMessage, 'socket'>) | null,
  options: RequestOriginOptions = {}
): boolean {
  if (!req) return false;
  const context = readOriginContext(req);
  if (!context) return false;

  const { origin, target, site, upgrade, read, fields } = context;
  const { kind, trustedProxyOrigins = [] } = options;
  const direct = isDirectLoopbackRequest(req);
  const websocket = upgrade || kind === 'websocket';

  // Explicit MCP transport policy. Sec-Fetch-Mode may be supplied by Node fetch.
  if (kind === 'mcp') {
    return direct && !!target && !upgrade && origin === undefined && site === undefined;
  }

  if (!origin) {
    return (
      !websocket &&
      read &&
      (kind === undefined || kind === 'read') &&
      site !== 'cross-site'
    );
  }

  if (!target) return false;
  if (direct) return matchesLoopbackOrigin(context, !websocket);
  if (site === 'cross-site') return false;

  if (isLoopbackRemoteAddress(req.socket?.remoteAddress)) {
    return trustedProxyTarget(fields, trustedProxyOrigins)?.origin === origin.origin;
  }

  return !hasReverseProxyHeaders(req) && target.origin === origin.origin;
}

/**
 * Cross-platform directory containment check using `path.relative` instead of `startsWith`,
 * preventing sibling-prefix bypasses (e.g. `dist` vs `dist-secret`) and cross-drive escapes on Windows.
 */
export function isSafeContainedPath(
  baseDir: string,
  candidatePath: string,
  options?: { allowBase?: boolean }
): boolean {
  if (!baseDir || !candidatePath) return false;
  if (baseDir.includes('\0') || candidatePath.includes('\0')) return false;

  const resolvedBase = path.resolve(baseDir);
  const resolvedCandidate = path.resolve(candidatePath);
  const rel = path.relative(resolvedBase, resolvedCandidate);

  if (rel === '') {
    return options?.allowBase ?? true;
  }
  return rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}
