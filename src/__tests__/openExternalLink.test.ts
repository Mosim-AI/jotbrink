import { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { describe, expect, it, vi } from 'vitest';
import {
  createRuntimeControlHandler,
  getOpenExternalUrlCommand,
  validateExternalOpenUrl,
  type RuntimeServerMeta,
} from '../../server/runtimeControlHandler';
import {
  handleExternalLinkClick,
  isLoopbackClientHost,
  isSafeExternalUrl,
  openExternalLink,
} from '../core/openExternalLink';

const TEST_META: RuntimeServerMeta = {
  app: 'jotbrink',
  version: '1.2.0',
  mode: 'standalone',
  pid: process.pid,
  host: '127.0.0.1',
  port: 4173,
  lanMode: false,
  url: 'http://127.0.0.1:4173',
  startedAt: Date.now() - 1000,
  projectRoot: '/tmp/jotbrink',
  logPath: '/tmp/jotbrink/server.log',
};

function createJsonMockReqRes(options: {
  method: string;
  url: string;
  remoteAddress?: string;
  headers?: Record<string, string>;
  rawBody?: string;
}) {
  let statusCode = 200;
  let responseBody = '';
  const responseHeaders: Record<string, string> = {};

  const req = new EventEmitter() as IncomingMessage & EventEmitter & {
    method: string;
    url: string;
    headers: Record<string, string>;
    socket: { remoteAddress: string };
    destroy: () => void;
  };
  req.method = options.method;
  req.url = options.url;
  req.headers = options.headers ?? { host: '127.0.0.1:4173' };
  req.socket = {
    remoteAddress: options.remoteAddress ?? '127.0.0.1',
  } as IncomingMessage['socket'] & { remoteAddress: string };
  req.destroy = vi.fn();

  const res = {
    get statusCode() {
      return statusCode;
    },
    set statusCode(code: number) {
      statusCode = code;
    },
    setHeader(k: string, v: string) {
      responseHeaders[k.toLowerCase()] = v;
    },
    end(chunk?: string | Buffer) {
      if (chunk !== undefined) {
        responseBody += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
      }
    },
  } as unknown as ServerResponse;

  queueMicrotask(() => {
    if (options.rawBody !== undefined) {
      req.emit('data', Buffer.from(options.rawBody, 'utf8'));
    }
    req.emit('end');
  });

  return {
    req,
    res,
    getStatus: () => statusCode,
    getJson: () => JSON.parse(responseBody || '{}') as Record<string, unknown>,
  };
}

describe('P3-1: openExternalLink & /api/runtime/open-url', () => {
  it('validates strictly http/https URLs without control characters', () => {
    expect(validateExternalOpenUrl('https://example.com/path?a=1&b=2#top')).toEqual({
      ok: true,
      url: 'https://example.com/path?a=1&b=2#top',
    });
    expect(validateExternalOpenUrl('  http://localhost:8080/docs  ')).toEqual({
      ok: true,
      url: 'http://localhost:8080/docs',
    });

    for (const bad of [
      '',
      '   ',
      'javascript:alert(1)',
      'file:///C:/Windows/System32/calc.exe',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'https://example.com/\r\nInjected',
      'https://example.com/\0null',
      'not-a-url',
      null,
      42,
    ]) {
      expect(validateExternalOpenUrl(bad).ok, String(bad)).toBe(false);
    }
  });

  it('opens validated URL via host browser handler for loopback requests', async () => {
    const openExternalUrl = vi.fn().mockResolvedValue(undefined);
    const handler = createRuntimeControlHandler({
      getMeta: () => TEST_META,
      openExternalUrl,
    });

    const ctx = createJsonMockReqRes({
      method: 'POST',
      url: '/api/runtime/open-url',
      headers: {
        host: '127.0.0.1:4173',
        origin: 'http://127.0.0.1:4173',
        'content-type': 'application/json',
      },
      rawBody: JSON.stringify({ url: 'https://github.com/Mosim-AI/jotbrink?tab=readme#top' }),
    });

    expect(await handler(ctx.req, ctx.res)).toBe(true);
    expect(ctx.getStatus()).toBe(200);
    expect(ctx.getJson()).toEqual({
      ok: true,
      url: 'https://github.com/Mosim-AI/jotbrink?tab=readme#top',
    });
    expect(openExternalUrl).toHaveBeenCalledTimes(1);
    expect(openExternalUrl).toHaveBeenCalledWith('https://github.com/Mosim-AI/jotbrink?tab=readme#top');
  });

  it('blocks remote LAN and cross-origin callers and rejects invalid payloads', async () => {
    const openExternalUrl = vi.fn().mockResolvedValue(undefined);
    const handler = createRuntimeControlHandler({
      getMeta: () => TEST_META,
      openExternalUrl,
    });

    // 1. Remote LAN caller -> 403 LOOPBACK_ONLY
    const lan = createJsonMockReqRes({
      method: 'POST',
      url: '/api/runtime/open-url',
      remoteAddress: '192.168.1.50',
      rawBody: JSON.stringify({ url: 'https://example.com' }),
    });
    expect(await handler(lan.req, lan.res)).toBe(true);
    expect(lan.getStatus()).toBe(403);
    expect(lan.getJson().code).toBe('LOOPBACK_ONLY');

    // 2. Cross-origin loopback caller -> 403 INVALID_ORIGIN
    const crossOrigin = createJsonMockReqRes({
      method: 'POST',
      url: '/api/runtime/open-url',
      headers: {
        host: '127.0.0.1:4173',
        origin: 'https://evil.example',
      },
      rawBody: JSON.stringify({ url: 'https://example.com' }),
    });
    expect(await handler(crossOrigin.req, crossOrigin.res)).toBe(true);
    expect(crossOrigin.getStatus()).toBe(403);
    expect(crossOrigin.getJson().code).toBe('INVALID_ORIGIN');

    // 3. Invalid scheme -> 400 INVALID_URL
    const badScheme = createJsonMockReqRes({
      method: 'POST',
      url: '/api/runtime/open-url',
      rawBody: JSON.stringify({ url: 'file:///C:/secret.txt' }),
    });
    expect(await handler(badScheme.req, badScheme.res)).toBe(true);
    expect(badScheme.getStatus()).toBe(400);
    expect(badScheme.getJson().code).toBe('INVALID_URL');

    // 4. Malformed JSON -> 400 INVALID_JSON
    const badJson = createJsonMockReqRes({
      method: 'POST',
      url: '/api/runtime/open-url',
      rawBody: '{not json',
    });
    expect(await handler(badJson.req, badJson.res)).toBe(true);
    expect(badJson.getStatus()).toBe(400);
    expect(badJson.getJson().code).toBe('INVALID_JSON');

    expect(openExternalUrl).not.toHaveBeenCalled();
  });

  it('returns 500 OPEN_FAILED when the host browser launcher throws', async () => {
    const openExternalUrl = vi.fn().mockRejectedValue(new Error('spawn failed'));
    const handler = createRuntimeControlHandler({
      getMeta: () => TEST_META,
      openExternalUrl,
    });

    const ctx = createJsonMockReqRes({
      method: 'POST',
      url: '/api/runtime/open-url',
      rawBody: JSON.stringify({ url: 'https://example.com' }),
    });

    expect(await handler(ctx.req, ctx.res)).toBe(true);
    expect(ctx.getStatus()).toBe(500);
    expect(ctx.getJson().code).toBe('OPEN_FAILED');
  });

  it('routes frontend openExternalLink through /api/runtime/open-url on loopback and falls back cleanly', async () => {
    expect(isSafeExternalUrl('https://example.com')).toBe(true);
    expect(isSafeExternalUrl('javascript:alert(1)')).toBe(false);
    expect(isLoopbackClientHost('127.0.0.1')).toBe(true);
    expect(isLoopbackClientHost('localhost')).toBe(true);
    expect(isLoopbackClientHost('[::1]')).toBe(true);
    expect(isLoopbackClientHost('192.168.1.10')).toBe(false);

    // Loopback success: calls API and does NOT spawn a new window via window.open
    const okFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, url: 'https://example.com' }),
    });
    const windowOpen = vi.fn();
    expect(
      await openExternalLink('https://example.com', {
        hostname: '127.0.0.1',
        fetchImpl: okFetch as unknown as typeof fetch,
        windowOpen,
      })
    ).toBe(true);
    expect(okFetch).toHaveBeenCalledWith('/api/runtime/open-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://example.com' }),
    });
    expect(windowOpen).not.toHaveBeenCalled();

    // Loopback API failure: falls back to window.open
    const failFetch = vi.fn().mockResolvedValue({ ok: false, status: 500 });
    expect(
      await openExternalLink('https://example.com', {
        hostname: 'localhost',
        fetchImpl: failFetch as unknown as typeof fetch,
        windowOpen,
      })
    ).toBe(false);
    expect(windowOpen).toHaveBeenCalledWith('https://example.com', '_blank', 'noopener,noreferrer');

    // Remote LAN client: bypasses host API and opens in caller's browser
    windowOpen.mockClear();
    const lanFetch = vi.fn();
    expect(
      await openExternalLink('https://example.com', {
        hostname: '192.168.1.42',
        fetchImpl: lanFetch as unknown as typeof fetch,
        windowOpen,
      })
    ).toBe(false);
    expect(lanFetch).not.toHaveBeenCalled();
    expect(windowOpen).toHaveBeenCalledWith('https://example.com', '_blank', 'noopener,noreferrer');

    // Unsafe URL: never calls API or window.open
    windowOpen.mockClear();
    expect(
      await openExternalLink('javascript:alert(1)', {
        hostname: '127.0.0.1',
        fetchImpl: lanFetch as unknown as typeof fetch,
        windowOpen,
      })
    ).toBe(false);
    expect(lanFetch).not.toHaveBeenCalled();
    expect(windowOpen).not.toHaveBeenCalled();
  });

  it('builds safe shell-free commands per platform for opening external URLs', () => {
    expect(getOpenExternalUrlCommand('https://example.com/a?b=1&c=2', 'win32')).toEqual({
      file: 'rundll32.exe',
      args: ['url.dll,FileProtocolHandler', 'https://example.com/a?b=1&c=2'],
    });
    expect(getOpenExternalUrlCommand('https://example.com', 'darwin')).toEqual({
      file: 'open',
      args: ['https://example.com'],
    });
    expect(getOpenExternalUrlCommand('https://example.com', 'linux')).toEqual({
      file: 'xdg-open',
      args: ['https://example.com'],
    });
  });

  it('intercepts unmodified left clicks on loopback and preserves modifier clicks', () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true }),
    });
    const windowOpen = vi.fn();

    const makeEvent = (overrides: Partial<Parameters<typeof handleExternalLinkClick>[0]> = {}) => ({
      button: 0,
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      stopPropagation: vi.fn(),
      preventDefault: vi.fn(),
      ...overrides,
    });

    const plainClick = makeEvent();
    handleExternalLinkClick(plainClick, 'https://example.com', {
      hostname: '127.0.0.1',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      windowOpen,
    });
    expect(plainClick.stopPropagation).toHaveBeenCalledTimes(1);
    expect(plainClick.preventDefault).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    const ctrlClick = makeEvent({ ctrlKey: true });
    handleExternalLinkClick(ctrlClick, 'https://example.com', {
      hostname: '127.0.0.1',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      windowOpen,
    });
    expect(ctrlClick.stopPropagation).toHaveBeenCalledTimes(1);
    expect(ctrlClick.preventDefault).not.toHaveBeenCalled();
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    const middleClick = makeEvent({ button: 1 });
    handleExternalLinkClick(middleClick, 'https://example.com', {
      hostname: '127.0.0.1',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      windowOpen,
    });
    expect(middleClick.stopPropagation).toHaveBeenCalledTimes(1);
    expect(middleClick.preventDefault).not.toHaveBeenCalled();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
