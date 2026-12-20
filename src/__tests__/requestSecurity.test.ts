import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { Readable } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import { handleAgentBridgeHttp } from '../../server/agentBridgeHandler';
import { createCollabControlHandler } from '../../server/collabControlHandler';
import {
  extractHostnameFromHostHeader,
  hasReverseProxyHeaders,
  isAllowedLoopbackRequestOrigin,
  isAllowedRequestOrigin,
  isDirectLoopbackRequest,
  isLoopbackHostname,
  isLoopbackOriginHeader,
  isLoopbackRemoteAddress,
  isSafeContainedPath,
} from '../../server/requestSecurity';
import {
  createRuntimeControlHandler,
  type RuntimeServerMeta,
} from '../../server/runtimeControlHandler';

function mockReq(opts: {
  method?: string;
  url?: string;
  remoteAddress?: string | null;
  headers?: IncomingHttpHeaders;
  body?: unknown;
}): IncomingMessage {
  const payload = opts.body !== undefined ? JSON.stringify(opts.body) : '';
  const stream = Readable.from(payload ? [Buffer.from(payload, 'utf8')] : []);
  return Object.assign(stream, {
    method: opts.method ?? 'GET',
    url: opts.url ?? '/',
    headers: opts.headers ?? {},
    socket: {
      remoteAddress: opts.remoteAddress === undefined ? '127.0.0.1' : opts.remoteAddress,
    },
  }) as unknown as IncomingMessage;
}

async function callHandler(
  handler: (req: IncomingMessage, res: ServerResponse) => Promise<boolean>,
  req: IncomingMessage
): Promise<{ handled: boolean; statusCode: number; json: any }> {
  let statusCode = 200;
  let raw = '';
  const res = {
    get statusCode() {
      return statusCode;
    },
    set statusCode(code: number) {
      statusCode = code;
    },
    setHeader: vi.fn(),
    end: (chunk?: string | Buffer) => {
      if (chunk) raw += chunk.toString();
    },
  } as unknown as ServerResponse;

  const handled = await handler(req, res);
  return {
    handled,
    statusCode,
    json: raw ? JSON.parse(raw) : null,
  };
}

const sampleMeta: RuntimeServerMeta = {
  app: 'jotbrink',
  version: '1.3.0',
  mode: 'standalone',
  pid: 9999,
  host: '127.0.0.1',
  port: 4173,
  lanMode: false,
  url: 'http://127.0.0.1:4173',
  startedAt: Date.now() - 1000,
  projectRoot: 'C:\\srv\\jotbrink',
  logPath: 'C:\\srv\\.jotbrink\\logs\\server.log',
};

describe('SEC2-WP1: Unified Request Security Boundary (requestSecurity.ts)', () => {
  it('validates loopback addresses, hostnames, and IPv6 Host headers', () => {
    expect(isLoopbackRemoteAddress('127.0.0.1')).toBe(true);
    expect(isLoopbackRemoteAddress('::1')).toBe(true);
    expect(isLoopbackRemoteAddress('::ffff:127.0.0.1')).toBe(true);
    expect(isLoopbackRemoteAddress('203.0.113.9')).toBe(false);

    expect(isLoopbackHostname('localhost')).toBe(true);
    expect(isLoopbackHostname('[::1]')).toBe(true);
    expect(isLoopbackHostname('demo.trycloudflare.com')).toBe(false);

    expect(extractHostnameFromHostHeader('127.0.0.1:4173')).toBe('127.0.0.1');
    expect(extractHostnameFromHostHeader('localhost:5173')).toBe('localhost');
    expect(extractHostnameFromHostHeader('[::1]:4173')).toBe('[::1]');
    expect(extractHostnameFromHostHeader('demo.trycloudflare.com')).toBe('demo.trycloudflare.com');
    expect(extractHostnameFromHostHeader('127.0.0.1:4173, evil.example')).toBeNull();
    expect(extractHostnameFromHostHeader('localhost@evil.example')).toBeNull();
    expect(extractHostnameFromHostHeader(['127.0.0.1', 'evil.example'])).toBeNull();
    expect(extractHostnameFromHostHeader('')).toBeNull();
  });

  it('rejects reverse-proxy / tunnel loopback spoofing in isDirectLoopbackRequest', () => {
    // True direct loopback requests
    expect(
      isDirectLoopbackRequest(
        mockReq({ remoteAddress: '127.0.0.1', headers: { host: '127.0.0.1:4173' } })
      )
    ).toBe(true);
    expect(
      isDirectLoopbackRequest(
        mockReq({ remoteAddress: '::1', headers: { host: '[::1]:4173' } })
      )
    ).toBe(true);

    // Cloudflare Quick Tunnel connecting via local 127.0.0.1 socket without Origin header
    expect(
      isDirectLoopbackRequest(
        mockReq({
          remoteAddress: '127.0.0.1',
          headers: {
            host: 'random-tunnel.trycloudflare.com',
            'cf-connecting-ip': '203.0.113.42',
            'cf-ray': '8a00000000000000-TPE',
            'x-forwarded-for': '203.0.113.42',
            'x-forwarded-proto': 'https',
          },
        })
      )
    ).toBe(false);

    // Even if Host is rewritten to 127.0.0.1:4173 by a local reverse proxy, proxy headers defeat spoofing
    expect(
      hasReverseProxyHeaders(
        mockReq({
          headers: { 'X-Forwarded-For': '100.90.1.8' } as unknown as IncomingHttpHeaders,
        })
      )
    ).toBe(true);
    expect(
      isDirectLoopbackRequest(
        mockReq({
          remoteAddress: '127.0.0.1',
          headers: {
            host: '127.0.0.1:4173',
            'tailscale-user-login': 'peer@example.com',
          },
        })
      )
    ).toBe(false);

    // Non-loopback Host header alone (even without X-Forwarded-* headers) is rejected
    expect(
      isDirectLoopbackRequest(
        mockReq({
          remoteAddress: '127.0.0.1',
          headers: { host: 'host-box.tail1234.ts.net' },
        })
      )
    ).toBe(false);
  });

  it('enforces collaboration-aware CSRF/CSWSH checks in isAllowedRequestOrigin', () => {
    expect(isLoopbackOriginHeader('http://localhost:5173')).toBe(true);
    expect(isLoopbackOriginHeader('null')).toBe(false);

    // Local cross-site subresource request without Origin (e.g. <img src="http://127.0.0.1:4173/...">) blocked
    expect(
      isAllowedLoopbackRequestOrigin(
        mockReq({
          remoteAddress: '127.0.0.1',
          headers: { host: '127.0.0.1:4173', 'sec-fetch-site': 'cross-site' },
        })
      )
    ).toBe(false);

    // Legitimate remote collaborator via Cloudflare Quick Tunnel (same-origin) allowed
    expect(
      isAllowedRequestOrigin(
        mockReq({
          remoteAddress: '127.0.0.1',
          headers: {
            host: 'collab-room.trycloudflare.com',
            origin: 'https://collab-room.trycloudflare.com',
            'x-forwarded-for': '198.51.100.77',
            'x-forwarded-proto': 'https',
            'sec-fetch-site': 'same-origin',
          },
        }),
        { trustedProxyOrigins: ['https://collab-room.trycloudflare.com'] }
      )
    ).toBe(true);

    // Legitimate remote collaborator via Tailscale Serve on custom HTTPS port 8443 allowed
    expect(
      isAllowedRequestOrigin(
        mockReq({
          remoteAddress: '127.0.0.1',
          headers: {
            host: '127.0.0.1:4173',
            'x-forwarded-host': 'studio.tail999.ts.net:8443',
            'x-forwarded-proto': 'https',
            origin: 'https://studio.tail999.ts.net:8443',
            'sec-fetch-site': 'same-origin',
          },
        }),
        { trustedProxyOrigins: ['https://studio.tail999.ts.net:8443/'] }
      )
    ).toBe(true);

    // External malicious site targeting Quick Tunnel / LAN collaborator rejected
    expect(
      isAllowedRequestOrigin(
        mockReq({
          remoteAddress: '127.0.0.1',
          headers: {
            host: 'collab-room.trycloudflare.com',
            origin: 'https://evil.example',
            'x-forwarded-for': '198.51.100.77',
            'sec-fetch-site': 'cross-site',
          },
        })
      )
    ).toBe(false);

    // Sandboxed iframe Origin: null rejected
    expect(
      isAllowedRequestOrigin(
        mockReq({
          remoteAddress: '192.168.1.25',
          headers: {
            host: '192.168.1.10:4173',
            origin: 'null',
          },
        })
      )
    ).toBe(false);
  });

  it.each(['GET', 'HEAD'])('preserves non-cross-site originless %s reads', (method) => {
    for (const remoteAddress of ['127.0.0.1', '192.168.1.25']) {
      const host = remoteAddress === '127.0.0.1' ? 'localhost:4173' : '192.168.1.10:4173';
      const req = mockReq({ method, remoteAddress, headers: { host } });

      expect(isAllowedRequestOrigin(req)).toBe(true);
      expect(isAllowedRequestOrigin(req, { kind: 'read' })).toBe(true);
      expect(isAllowedRequestOrigin(req, { kind: 'write' })).toBe(false);

      req.headers['sec-fetch-site'] = 'same-origin';
      expect(isAllowedRequestOrigin(req)).toBe(true);
      req.headers['sec-fetch-site'] = 'cross-site';
      expect(isAllowedRequestOrigin(req)).toBe(false);
    }

    const tunnel = mockReq({
      method,
      headers: { host: 'room.example', 'x-forwarded-proto': 'https' },
    });
    expect(isAllowedRequestOrigin(tunnel)).toBe(true);
    expect(isDirectLoopbackRequest(tunnel)).toBe(false);
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'])(
    'requires Origin for ordinary %s requests even with an explicit read kind',
    (method) => {
      for (const remoteAddress of ['127.0.0.1', '192.168.1.25']) {
        const host = remoteAddress === '127.0.0.1' ? 'localhost:4173' : '192.168.1.10:4173';
        const req = mockReq({ method, remoteAddress, headers: { host } });

        expect(isAllowedRequestOrigin(req)).toBe(false);
        expect(isAllowedRequestOrigin(req, { kind: 'read' })).toBe(false);
        req.headers.origin = `http://${host}`;
        expect(isAllowedRequestOrigin(req)).toBe(true);
      }
    }
  );

  it('treats an unknown method conservatively', () => {
    const req = mockReq({ headers: { host: 'localhost:4173' } });
    delete req.method;
    expect(isAllowedRequestOrigin(req)).toBe(false);
    expect(isAllowedRequestOrigin(req, { kind: 'read' })).toBe(false);
  });

  it('preserves management CLI writes and requires Origin for browser writes', () => {
    const req = mockReq({ method: 'POST', headers: { host: '127.0.0.1:4173' } });
    expect(isDirectLoopbackRequest(req)).toBe(true);
    expect(isAllowedLoopbackRequestOrigin(req)).toBe(true);
    expect(isAllowedRequestOrigin(req)).toBe(false);

    for (const site of ['same-origin', 'same-site', 'none', 'cross-site']) {
      req.headers['sec-fetch-site'] = site;
      expect(isAllowedLoopbackRequestOrigin(req)).toBe(false);
    }

    req.headers['sec-fetch-site'] = 'same-origin';
    req.headers.origin = 'http://127.0.0.1:4173';
    expect(isAllowedLoopbackRequestOrigin(req)).toBe(true);
    expect(isAllowedRequestOrigin(req)).toBe(true);
  });

  it('limits the cross-port Vite exception to development HTTP requests', () => {
    const req = mockReq({
      method: 'POST',
      headers: {
        host: '127.0.0.1:4173',
        origin: 'http://localhost:5173',
        'sec-fetch-site': 'cross-site',
      },
    });
    try {
      for (const env of [undefined, 'production', 'development']) {
        vi.stubEnv('NODE_ENV', env);
        expect(isAllowedRequestOrigin(req)).toBe(env === 'development');
        expect(isAllowedLoopbackRequestOrigin(req)).toBe(env === 'development');
        expect(isAllowedRequestOrigin(req, { kind: 'websocket' })).toBe(false);
      }
      req.method = 'GET';
      expect(isAllowedRequestOrigin(req)).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('requires exact same-origin WebSockets for explicit and actual upgrades', () => {
    const req = mockReq({ headers: { host: '127.0.0.1:4173' } });
    expect(isAllowedRequestOrigin(req, { kind: 'websocket' })).toBe(false);

    req.headers.upgrade = 'websocket';
    expect(isAllowedRequestOrigin(req)).toBe(false);
    expect(isAllowedRequestOrigin(req, { kind: 'read' })).toBe(false);
    expect(isAllowedLoopbackRequestOrigin(req)).toBe(false);

    req.headers.origin = 'http://localhost:5173';
    expect(isAllowedRequestOrigin(req)).toBe(false);
    expect(isAllowedRequestOrigin(req, { kind: 'write' })).toBe(false);
    expect(isAllowedLoopbackRequestOrigin(req)).toBe(false);

    req.headers.origin = 'http://127.0.0.1:4173';
    expect(isAllowedRequestOrigin(req)).toBe(true);
    req.headers['sec-fetch-site'] = 'cross-site';
    expect(isAllowedRequestOrigin(req)).toBe(false);

    const connection = mockReq({
      headers: { host: 'localhost:4173', connection: 'keep-alive, Upgrade' },
    });
    expect(isAllowedRequestOrigin(connection)).toBe(false);
  });

  it('limits explicit MCP mode to direct originless non-browser requests', () => {
    const options = { kind: 'mcp' } as const;
    const headers = { host: 'localhost:4173', 'sec-fetch-mode': 'cors' };
    const req = mockReq({ method: 'POST', headers });

    expect(isAllowedRequestOrigin(req, options)).toBe(true);
    expect(isAllowedRequestOrigin(mockReq({ method: 'POST' }), options)).toBe(false);
    expect(isAllowedRequestOrigin(req)).toBe(false);

    for (const extra of [
      { origin: 'http://localhost:4173' },
      { origin: '' },
      { 'sec-fetch-site': 'same-origin' },
      { 'sec-fetch-site': 'none' },
      { 'x-forwarded-for': '198.51.100.12' },
      { upgrade: 'websocket' },
    ]) {
      expect(
        isAllowedRequestOrigin(mockReq({ method: 'POST', headers: { ...headers, ...extra } }), options)
      ).toBe(false);
    }

    expect(
      isAllowedRequestOrigin(mockReq({ remoteAddress: '192.168.1.25', headers }), options)
    ).toBe(false);
  });

  it('derives LAN scheme and effective port from the socket and Host', () => {
    const req = mockReq({
      method: 'POST',
      remoteAddress: '192.168.1.25',
      headers: { host: 'studio.lan', origin: 'http://studio.lan:80' },
    });
    expect(isAllowedRequestOrigin(req)).toBe(true);

    req.headers.origin = 'https://studio.lan';
    expect(isAllowedRequestOrigin(req)).toBe(false);
    Object.assign(req.socket, { encrypted: true });
    expect(isAllowedRequestOrigin(req)).toBe(true);

    req.headers.host = 'studio.lan:443';
    expect(isAllowedRequestOrigin(req)).toBe(true);
    req.headers.origin = 'https://studio.lan:8443';
    expect(isAllowedRequestOrigin(req)).toBe(false);
    req.headers.host = 'studio.lan:8443';
    expect(isAllowedRequestOrigin(req, { kind: 'websocket' })).toBe(true);
    req.headers['sec-fetch-site'] = 'cross-site';
    expect(isAllowedRequestOrigin(req)).toBe(false);
  });

  it('rejects malformed, combined, and duplicate Origin or Host fields', () => {
    const host = 'localhost:4173';
    const origin = `http://${host}`;

    for (const value of ['', 'null', 'file://localhost', `${origin}/`, `${origin}/path`,
      `${origin}?`, `${origin}#`, `http://user@${host}`, `${origin}, ${origin}`]) {
      expect(isLoopbackOriginHeader(value)).toBe(false);
      const req = mockReq({ headers: { host, origin: value } });
      expect(isAllowedRequestOrigin(req)).toBe(false);
      expect(isAllowedLoopbackRequestOrigin(req)).toBe(false);
    }

    for (const value of ['', `${host}/`, `${host}?`, `${host}#`, `user@${host}`, `${host},${host}`]) {
      expect(isAllowedRequestOrigin(mockReq({ headers: { host: value, origin } }))).toBe(false);
    }

    expect(isLoopbackOriginHeader([origin])).toBe(false);
    const req = mockReq({ headers: { host, origin } });
    req.rawHeaders = ['Host', host, 'host', host, 'Origin', origin];
    expect(isAllowedRequestOrigin(req)).toBe(false);
    req.rawHeaders = ['Host', host, 'Origin', origin, 'origin', origin];
    expect(isAllowedRequestOrigin(req)).toBe(false);
  });

  it('requires an exact configured HTTPS origin for a preserved tunnel Host', () => {
    const origin = 'https://room.example';
    const req = mockReq({
      method: 'POST',
      headers: { host: 'room.example:443', origin, 'x-forwarded-proto': 'https' },
    });

    for (const trustedProxyOrigins of [
      [],
      ['https://other.example'],
      ['https://*.example'],
      ['http://room.example'],
      ['https://room.example:8443'],
      ['https://room.example/path'],
    ]) {
      expect(isAllowedRequestOrigin(req, { trustedProxyOrigins })).toBe(false);
    }

    expect(isAllowedRequestOrigin(req, { trustedProxyOrigins: [origin] })).toBe(true);
    const options = { trustedProxyOrigins: ['https://other.example', `${origin}/`] };
    expect(isAllowedRequestOrigin(req, options)).toBe(true);
    expect(isDirectLoopbackRequest(req)).toBe(false);

    req.headers.origin = 'https://other.example';
    expect(isAllowedRequestOrigin(req, options)).toBe(false);
  });

  it('checks rewritten proxy authorities, forwarding consistency, and WebSocket origins', () => {
    const authority = 'studio.ts.net:8443';
    const origin = `https://${authority}`;
    const options = {
      kind: 'websocket',
      trustedProxyOrigins: [`${origin}/`, 'https://other.example'],
    } as const;
    const headers = {
      host: '127.0.0.1:4173',
      origin,
      'x-forwarded-host': authority,
      'x-forwarded-proto': 'https',
      'x-forwarded-port': '8443',
    };
    const req = mockReq({ headers });
    expect(isAllowedRequestOrigin(req, options)).toBe(true);
    expect(isAllowedRequestOrigin(req, { kind: 'websocket' })).toBe(false);
    expect(isDirectLoopbackRequest(req)).toBe(false);

    for (const extra of [
      { host: 'other.example' },
      { origin: 'https://studio.ts.net' },
      { origin: 'http://studio.ts.net:8443' },
      { origin: 'https://other.example' },
      { 'x-forwarded-host': 'studio.ts.net' },
      { 'x-forwarded-host': `${authority}, other.example` },
      { 'x-forwarded-host': `${authority}/path` },
      { 'x-forwarded-proto': 'http' },
      { 'x-forwarded-proto': 'https, https' },
      { 'x-forwarded-port': '443' },
      { 'x-forwarded-port': '8443, 8443' },
      { 'x-forwarded-for': '192.0.2.1, 192.0.2.2' },
      { forwarded: 'host=other.example;proto=http' },
      { 'sec-fetch-site': 'cross-site' },
    ]) {
      expect(isAllowedRequestOrigin(mockReq({ headers: { ...headers, ...extra } }), options)).toBe(false);
    }

    expect(
      isAllowedRequestOrigin(mockReq({ remoteAddress: '192.168.1.25', headers }), options)
    ).toBe(false);

    req.headers['x-forwarded-host'] = [authority, authority];
    expect(isAllowedRequestOrigin(req, options)).toBe(false);
  });

  it.runIf(process.platform === 'win32')('rejects cross-drive paths on Windows', () => {
    const base = 'C:\\srv\\jotbrink\\dist';
    expect(isSafeContainedPath(base, 'C:\\srv\\jotbrink\\dist\\index.html')).toBe(true);
    expect(isSafeContainedPath(base, 'D:\\srv\\jotbrink\\dist\\index.html')).toBe(false);
    expect(isSafeContainedPath(base, 'D:\\srv\\jotbrink\\dist')).toBe(false);
  });

  it('shares the explicit proxy allowlist across status and collaboration reads', async () => {
    const publicOrigin = 'https://notes.example.org:8443';
    vi.stubEnv('JOTBRINK_TRUSTED_PROXY_ORIGINS', 'https://other.example.org, ' + publicOrigin);
    const controller = createCollabControlHandler({
      getMeta: () => sampleMeta,
      execCommand: async () => ({ exitCode: 1, stdout: '', stderr: 'ENOENT' }),
    });
    try {
      const runtime = createRuntimeControlHandler({
        getMeta: () => sampleMeta,
        onShutdown: vi.fn(),
        getTrustedProxyOrigins: controller.getTrustedProxyOrigins,
      });
      const headers = {
        host: '127.0.0.1:4173',
        'x-forwarded-host': 'notes.example.org:8443',
        'x-forwarded-proto': 'https',
        origin: publicOrigin,
      };
      const url = '/api/runtime/status';
      const status = await callHandler(runtime, mockReq({ url, headers }));
      expect(status.statusCode).toBe(200);
      expect(status.json.canShutdown).toBe(false);
      expect(status.json.projectRoot).toBeUndefined();
      expect(status.json.logPath).toBeUndefined();
      const network = await callHandler(
        controller.handleHttp,
        mockReq({ url: '/api/collab/network', headers })
      );
      expect(network.statusCode).toBe(200);
      expect(network.json.canControl).toBe(false);
      const invalid = await callHandler(
        runtime,
        mockReq({ url, headers: { ...headers, origin: 'https://other.example.org' } })
      );
      expect(invalid.statusCode).toBe(403);
      expect(invalid.json.code).toBe('INVALID_ORIGIN');
      expect(invalid.json.projectRoot).toBeUndefined();
    } finally {
      vi.unstubAllEnvs();
      await controller.dispose();
    }
  });

  it('prevents sibling-prefix directory escapes in isSafeContainedPath', () => {
    const base = path.resolve('/tmp/jotbrink/dist');
    expect(isSafeContainedPath(base, path.join(base, 'index.html'))).toBe(true);
    expect(isSafeContainedPath(base, path.join(base, 'assets', 'app.js'))).toBe(true);
    expect(isSafeContainedPath(base, base)).toBe(true);
    expect(isSafeContainedPath(base, base, { allowBase: false })).toBe(false);

    // Classic startsWith() sibling bypass (`dist` vs `dist-secret`)
    const sibling = path.resolve('/tmp/jotbrink/dist-secret/api-keys.json');
    expect(sibling.startsWith(base)).toBe(true);
    expect(isSafeContainedPath(base, sibling)).toBe(false);

    expect(isSafeContainedPath(base, path.resolve(base, '..', 'package.json'))).toBe(false);
    expect(isSafeContainedPath(base, `${path.join(base, 'index.html')}\0.png`)).toBe(false);
  });

  it('blocks Quick Tunnel / Tailscale proxy-forwarded calls to agent, runtime, updater, and collab host controls', async () => {
    const onShutdown = vi.fn();
    const runtimeHandler = createRuntimeControlHandler({
      getMeta: () => sampleMeta,
      onShutdown,
    });
    const collabController = createCollabControlHandler({
      getMeta: () => sampleMeta,
      onShutdown,
      execCommand: async () => ({ exitCode: 1, stdout: '', stderr: 'ENOENT' }),
    });

    try {
      const tunnelHeaders: IncomingHttpHeaders = {
        host: 'public-demo.trycloudflare.com',
        'cf-connecting-ip': '198.51.100.12',
        'x-forwarded-for': '198.51.100.12',
        'x-forwarded-proto': 'https',
      };

      // 1. /api/agent/run via Quick Tunnel (remoteAddress is 127.0.0.1, no Origin header) -> 403 LOOPBACK_ONLY
      const agentRes = await callHandler(
        handleAgentBridgeHttp,
        mockReq({
          method: 'POST',
          url: '/api/agent/run',
          remoteAddress: '127.0.0.1',
          headers: tunnelHeaders,
          body: { profile: { id: 'p1', kind: 'cli', command: 'claude' }, userPrompt: 'hi' },
        })
      );
      expect(agentRes.statusCode).toBe(403);
      expect(agentRes.json.code).toBe('LOOPBACK_ONLY');

      // 2. /api/runtime/status via Quick Tunnel masks host paths & disables shutdown
      const statusRes = await callHandler(
        runtimeHandler,
        mockReq({
          method: 'GET',
          url: '/api/runtime/status',
          remoteAddress: '127.0.0.1',
          headers: tunnelHeaders,
        })
      );
      expect(statusRes.statusCode).toBe(200);
      expect(statusRes.json.projectRoot).toBeUndefined();
      expect(statusRes.json.logPath).toBeUndefined();
      expect(statusRes.json.canShutdown).toBe(false);

      // 3. /api/runtime/shutdown via Quick Tunnel -> 403 LOOPBACK_ONLY
      const shutdownRes = await callHandler(
        runtimeHandler,
        mockReq({
          method: 'POST',
          url: '/api/runtime/shutdown',
          remoteAddress: '127.0.0.1',
          headers: tunnelHeaders,
        })
      );
      expect(shutdownRes.statusCode).toBe(403);
      expect(shutdownRes.json.code).toBe('LOOPBACK_ONLY');
      expect(onShutdown).not.toHaveBeenCalled();

      // 4. /api/runtime/update/check & apply via Quick Tunnel -> 403 LOOPBACK_ONLY
      for (const spec of [
        { method: 'GET', url: '/api/runtime/update/check' },
        { method: 'POST', url: '/api/runtime/update/apply' },
      ]) {
        const updRes = await callHandler(
          runtimeHandler,
          mockReq({
            method: spec.method,
            url: spec.url,
            remoteAddress: '127.0.0.1',
            headers: tunnelHeaders,
          })
        );
        expect(updRes.statusCode).toBe(403);
        expect(updRes.json.code).toBe('LOOPBACK_ONLY');
      }

      // 5. /api/collab/network via Quick Tunnel -> canControl=false, logs masked; POST tunnel stop -> 403 LOOPBACK_ONLY
      const collabNetRes = await callHandler(
        collabController.handleHttp,
        mockReq({
          method: 'GET',
          url: '/api/collab/network',
          remoteAddress: '127.0.0.1',
          headers: tunnelHeaders,
        })
      );
      expect(collabNetRes.statusCode).toBe(200);
      expect(collabNetRes.json.canControl).toBe(false);
      expect(collabNetRes.json.tailscale.port443OccupiedBy).toBeNull();
      expect(collabNetRes.json.tunnel.recentLogs).toEqual([]);

      const collabPostRes = await callHandler(
        collabController.handleHttp,
        mockReq({
          method: 'POST',
          url: '/api/collab/tunnel',
          remoteAddress: '127.0.0.1',
          headers: tunnelHeaders,
          body: { action: 'stop' },
        })
      );
      expect(collabPostRes.statusCode).toBe(403);
      expect(collabPostRes.json.code).toBe('LOOPBACK_ONLY');
    } finally {
      await collabController.dispose();
    }
  });
});
