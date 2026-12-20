import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { describe, expect, it, vi } from 'vitest';
import { handleAgentBridgeHttp } from '../../server/agentBridgeHandler';
import { handleMcpBridgeHttp } from '../../server/mcpBridgeHandler';
import {
  createRuntimeControlHandler,
  type RuntimeServerMeta,
} from '../../server/runtimeControlHandler';

interface MockRequestOpts {
  method: string;
  url: string;
  body?: unknown;
  remoteAddress?: string;
  origin?: string;
  host?: string;
}

async function invokeHandler(
  handler: (req: IncomingMessage, res: ServerResponse) => Promise<boolean>,
  opts: MockRequestOpts
): Promise<{ handled: boolean; statusCode: number; json: any }> {
  const payload = opts.body !== undefined ? JSON.stringify(opts.body) : '';
  const stream = Readable.from(payload ? [Buffer.from(payload, 'utf8')] : []);
  const req = Object.assign(stream, {
    method: opts.method,
    url: opts.url,
    headers: {
      ...(opts.host ? { host: opts.host } : {}),
      ...(opts.origin ? { origin: opts.origin } : {}),
    },
    socket: { remoteAddress: opts.remoteAddress ?? '127.0.0.1' },
  }) as unknown as IncomingMessage;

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

describe('Wave 7 / WP15 (SEC1): Runtime Security Boundaries & Host Path Masking', () => {
  it('blocks remote callers and cross-origin POSTs on /api/agent/*', async () => {
    const remoteRoutes: MockRequestOpts[] = [
      { method: 'GET', url: '/api/agent/discover', remoteAddress: '198.51.100.20' },
      { method: 'GET', url: '/api/agent/detect?commands=claude', remoteAddress: '198.51.100.20' },
      { method: 'POST', url: '/api/agent/help', body: { command: 'claude' }, remoteAddress: '198.51.100.20' },
      { method: 'POST', url: '/api/agent/test', body: { profile: { id: 'p1', kind: 'cli' } }, remoteAddress: '198.51.100.20' },
      {
        method: 'POST',
        url: '/api/agent/run',
        body: { profile: { id: 'p1', kind: 'cli' }, userPrompt: 'hello' },
        remoteAddress: '198.51.100.20',
      },
    ];

    for (const reqSpec of remoteRoutes) {
      const res = await invokeHandler(handleAgentBridgeHttp, reqSpec);
      expect(res.handled).toBe(true);
      expect(res.statusCode).toBe(403);
      expect(res.json?.code).toBe('LOOPBACK_ONLY');
    }

    // Cross-origin POST even from loopback is rejected (CSRF protection)
    const csrfRes = await invokeHandler(handleAgentBridgeHttp, {
      method: 'POST',
      url: '/api/agent/run',
      body: { profile: { id: 'p1', kind: 'cli' }, userPrompt: 'hello' },
      remoteAddress: '127.0.0.1',
      origin: 'https://evil.example',
    });
    expect(csrfRes.handled).toBe(true);
    expect(csrfRes.statusCode).toBe(403);
    expect(csrfRes.json?.code).toBe('INVALID_ORIGIN');

    // Localhost loopback request passes guard (returns 400 for missing command instead of 403)
    const localHelp = await invokeHandler(handleAgentBridgeHttp, {
      method: 'POST',
      url: '/api/agent/help',
      body: { command: '' },
      remoteAddress: '127.0.0.1',
      host: '127.0.0.1:4173',
      origin: 'http://127.0.0.1:4173',
    });
    expect(localHelp.handled).toBe(true);
    expect(localHelp.statusCode).toBe(400);
  });

  it('masks host filesystem paths on /api/bridge/status and /api/bridge/health for remote callers while preserving loopback', async () => {
    const localStatus = await invokeHandler(handleMcpBridgeHttp, {
      method: 'GET',
      url: '/api/bridge/status',
      remoteAddress: '127.0.0.1',
    });
    expect(localStatus.statusCode).toBe(200);
    expect(typeof localStatus.json.projectRoot).toBe('string');
    expect(typeof localStatus.json.mcpServerPath).toBe('string');
    expect(typeof localStatus.json.bundledMcpServerPath).toBe('string');

    const remoteStatus = await invokeHandler(handleMcpBridgeHttp, {
      method: 'GET',
      url: '/api/bridge/status',
      remoteAddress: '198.51.100.42',
    });
    expect(remoteStatus.statusCode).toBe(200);
    expect(remoteStatus.json.projectRoot).toBeNull();
    expect(remoteStatus.json.mcpServerPath).toBeNull();
    expect(remoteStatus.json.bundledMcpServerPath).toBeNull();
    expect('activeWorkbookId' in remoteStatus.json).toBe(true);

    const localHealth = await invokeHandler(handleMcpBridgeHttp, {
      method: 'GET',
      url: '/api/bridge/health',
      remoteAddress: '::1',
    });
    expect(localHealth.statusCode).toBe(200);
    expect(typeof localHealth.json.exportsDir).toBe('string');

    const remoteHealth = await invokeHandler(handleMcpBridgeHttp, {
      method: 'GET',
      url: '/api/bridge/health',
      remoteAddress: '198.51.100.42',
    });
    expect(remoteHealth.statusCode).toBe(200);
    expect(remoteHealth.json.ok).toBe(true);
    expect(remoteHealth.json.exportsDir).toBeNull();
  });

  it('masks host paths on /api/runtime/status for remote callers and blocks cross-origin shutdown', async () => {
    const onShutdown = vi.fn();
    const meta: RuntimeServerMeta = {
      app: 'jotbrink',
      version: '1.2.2',
      mode: 'standalone',
      pid: 4242,
      host: '0.0.0.0',
      port: 4173,
      lanMode: true,
      url: 'http://127.0.0.1:4173',
      startedAt: Date.now() - 500,
      projectRoot: 'C:\\Users\\dev\\jotbrink',
      logPath: 'C:\\Users\\dev\\.jotbrink\\logs\\server.log',
    };
    const handler = createRuntimeControlHandler({
      getMeta: () => meta,
      onShutdown,
    });

    const remoteStatus = await invokeHandler(handler, {
      method: 'GET',
      url: '/api/runtime/status',
      remoteAddress: '198.51.100.88',
    });
    expect(remoteStatus.statusCode).toBe(200);
    expect(remoteStatus.json.projectRoot).toBeUndefined();
    expect(remoteStatus.json.logPath).toBeUndefined();
    expect(remoteStatus.json.canShutdown).toBe(false);

    const localStatus = await invokeHandler(handler, {
      method: 'GET',
      url: '/api/runtime/status',
      remoteAddress: '127.0.0.1',
    });
    expect(localStatus.statusCode).toBe(200);
    expect(localStatus.json.projectRoot).toBe('C:\\Users\\dev\\jotbrink');
    expect(localStatus.json.logPath).toBe('C:\\Users\\dev\\.jotbrink\\logs\\server.log');
    expect(localStatus.json.canShutdown).toBe(true);

    const csrfShutdown = await invokeHandler(handler, {
      method: 'POST',
      url: '/api/runtime/shutdown',
      remoteAddress: '127.0.0.1',
      origin: 'https://evil.example',
    });
    expect(csrfShutdown.statusCode).toBe(403);
    expect(csrfShutdown.json.code).toBe('INVALID_ORIGIN');
    expect(onShutdown).not.toHaveBeenCalled();
  });
});
