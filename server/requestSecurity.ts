import type { IncomingHttpHeaders, IncomingMessage } from 'node:http';
import path from 'node:path';

/**
 * Reverse-proxy and tunnel headers injected by Cloudflare Quick Tunnel (`cloudflared`),
 * Tailscale Serve/Funnel, Nginx, Caddy, Traefik, or standard HTTP forwarders.
 *
 * When a local tunnel daemon forwards external traffic to `http://127.0.0.1:4173`,
 * `req.socket.remoteAddress` appears as `127.0.0.1`. Presence of ANY of these headers
 * proves the request traversed a proxy/tunnel rather than originating directly on localhost.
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
 * Three-factor verification that a request truly originated from the local host
 * rather than being forwarded through a local reverse proxy / tunnel daemon
 * (`cloudflared`, `tailscale serve`, Nginx, Caddy):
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

/**
 * Validates an `Origin` header value for loopback-only endpoints.
 * When `originHeader` is omitted (`undefined` / `null` / `''`), returns `true`
 * for non-browser local clients (`mcpServer.ts`, CLI, same-origin GET).
 */
export function isLoopbackOriginHeader(
  originHeader?: string | string[] | null
): boolean {
  if (originHeader === undefined || originHeader === null || originHeader === '') {
    return true;
  }
  if (Array.isArray(originHeader)) {
    if (originHeader.length !== 1) return false;
    return isLoopbackOriginHeader(originHeader[0]);
  }
  const trimmed = originHeader.trim();
  if (!trimmed || trimmed.toLowerCase() === 'null') return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    return isLoopbackHostname(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * Full request-level CSRF guard for loopback-only endpoints:
 * - Rejects `Sec-Fetch-Site: cross-site` unless accompanied by an explicit loopback `Origin`
 *   (e.g. local Vite dev `http://localhost:5173` -> `http://127.0.0.1:4173`);
 * - Rejects empty, duplicate, `'null'`, or non-loopback `Origin` headers.
 */
export function isAllowedLoopbackRequestOrigin(
  req?: Pick<IncomingMessage, 'headers'> | null
): boolean {
  const headers = req?.headers;
  const rawSecFetchSite = getHeaderRaw(headers, 'sec-fetch-site');
  if (Array.isArray(rawSecFetchSite)) return false;
  const secFetchSite =
    typeof rawSecFetchSite === 'string' ? rawSecFetchSite.trim().toLowerCase() : undefined;

  const rawOrigin = getHeaderRaw(headers, 'origin');
  if (Array.isArray(rawOrigin)) return false;

  if (rawOrigin !== undefined) {
    const trimmed = rawOrigin.trim();
    if (!trimmed) return false;
    return isLoopbackOriginHeader(trimmed);
  }

  if (secFetchSite === 'cross-site') {
    return false;
  }
  return true;
}

/**
 * Collaboration-aware CSRF / CSWSH origin validator:
 * - Direct loopback clients follow `isAllowedLoopbackRequestOrigin` (supporting `localhost` <-> `127.0.0.1`).
 * - Remote collaborators (LAN IP, `*.ts.net`, `*.trycloudflare.com`):
 *   - Immediately rejects `Sec-Fetch-Site: cross-site`;
 *   - Allows requests without `Origin` when not `cross-site` (same-origin GET / non-browser client);
 *   - When `Origin` is present, requires exact same-host match against effective target host
 *     (`X-Forwarded-Host` first entry if present, otherwise `Host`), blocking `Origin: null`
 *     and all external malicious origins.
 */
export function isAllowedRequestOrigin(
  req?: Pick<IncomingMessage, 'socket' | 'headers'> | null
): boolean {
  if (!req) return false;

  if (isDirectLoopbackRequest(req)) {
    return isAllowedLoopbackRequestOrigin(req);
  }

  const headers = req.headers;
  const rawSecFetchSite = getHeaderRaw(headers, 'sec-fetch-site');
  if (Array.isArray(rawSecFetchSite)) return false;
  if (
    typeof rawSecFetchSite === 'string' &&
    rawSecFetchSite.trim().toLowerCase() === 'cross-site'
  ) {
    return false;
  }

  const rawOrigin = getHeaderRaw(headers, 'origin');
  if (rawOrigin === undefined) {
    return true;
  }
  if (Array.isArray(rawOrigin) || typeof rawOrigin !== 'string') {
    return false;
  }

  const trimmedOrigin = rawOrigin.trim();
  if (!trimmedOrigin || trimmedOrigin.toLowerCase() === 'null') {
    return false;
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(trimmedOrigin);
  } catch {
    return false;
  }

  if (parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:') {
    return false;
  }
  if (parsedOrigin.username || parsedOrigin.password) {
    return false;
  }

  const rawForwardedHost = getHeaderRaw(headers, 'x-forwarded-host');
  const rawHost = getHeaderRaw(headers, 'host');
  if (Array.isArray(rawForwardedHost) || Array.isArray(rawHost)) {
    return false;
  }

  const effectiveHost =
    typeof rawForwardedHost === 'string' && rawForwardedHost.trim()
      ? rawForwardedHost.split(',')[0].trim()
      : typeof rawHost === 'string'
        ? rawHost.trim()
        : '';

  if (!effectiveHost || /[\s/\\?#@,]/.test(effectiveHost)) {
    return false;
  }

  try {
    const targetUrl = new URL(`${parsedOrigin.protocol}//${effectiveHost}`);
    if (
      targetUrl.pathname !== '/' ||
      targetUrl.username ||
      targetUrl.password ||
      targetUrl.search ||
      targetUrl.hash
    ) {
      return false;
    }
    return parsedOrigin.host.toLowerCase() === targetUrl.host.toLowerCase();
  } catch {
    return false;
  }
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
