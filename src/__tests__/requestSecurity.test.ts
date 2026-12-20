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

    // Local Vite dev localhost:5173 -> 127.0.0.1:4173 CORS fetch with explicit loopback Origin allowed
    expect(
      isAllowedRequestOrigin(
        mockReq({
          remoteAddress: '127.0.0.1',
          headers: {
            host: '127.0.0.1:4173',
            origin: 'http://localhost:5173',
            'sec-fetch-site': 'cross-site',
          },
        })
      )
    ).toBe(true);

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
        })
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
        })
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
