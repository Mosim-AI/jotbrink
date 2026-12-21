import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  isAllowedLoopbackRequestOrigin,
  isAllowedRequestOrigin,
  isDirectLoopbackRequest,
} from './requestSecurity.ts';

export type TrustedProxyOrigins = (req: IncomingMessage) => Promise<readonly string[]>;

function deny(res: ServerResponse, code: 'LOOPBACK_ONLY' | 'INVALID_ORIGIN'): false {
  const error = code === 'LOOPBACK_ONLY' ? 'Direct local access required.' : 'Invalid request origin.';
  res.statusCode = 403;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify({ ok: false, code, error }));
  return false;
}

// These management writes have no originless launcher or CLI contract.
export function allowHostWrite(req: IncomingMessage, res: ServerResponse): boolean {
  if (!isDirectLoopbackRequest(req)) return deny(res, 'LOOPBACK_ONLY');
  return isAllowedLoopbackRequestOrigin(req, { requireSameOrigin: true }) || deny(res, 'INVALID_ORIGIN');
}

export async function allowCollabOrigin(
  req: IncomingMessage,
  kind: 'read' | 'write' | 'websocket',
  getTrustedProxyOrigins?: TrustedProxyOrigins
): Promise<boolean> {
  try {
    const trustedProxyOrigins = await getTrustedProxyOrigins?.(req);
    return isAllowedRequestOrigin(req, { kind, trustedProxyOrigins });
  } catch {
    // No fallback to forwarded headers if the trusted source is unavailable.
    return false;
  }
}

export async function allowDataRequest(
  req: IncomingMessage,
  res: ServerResponse,
  getTrustedProxyOrigins?: TrustedProxyOrigins
): Promise<boolean> {
  const kind = req.method === 'GET' || req.method === 'HEAD' ? 'read' : 'write';
  return (await allowCollabOrigin(req, kind, getTrustedProxyOrigins)) || deny(res, 'INVALID_ORIGIN');
}

// Only explicitly named MCP operations may use the originless local transport.
export function allowLocalMcpWrite(req: IncomingMessage, res: ServerResponse): boolean {
  if (isAllowedRequestOrigin(req, { kind: 'mcp' })) return true;
  return allowHostWrite(req, res);
}
