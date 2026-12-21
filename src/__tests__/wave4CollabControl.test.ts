import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import {
  createCollabControlHandler,
  extractTryCloudflareUrl,
  parseTailscaleServeConfig,
  type SpawnedTunnelProcess,
} from '../../server/collabControlHandler.ts';
import type { RuntimeServerMeta } from '../../server/runtimeControlHandler.ts';
import type { CommandResult, RestartContext } from '../../server/updateHandler.ts';
import { listWorkbookSummariesFromDisk, writeWorkbookToDisk } from '../../server/workbooksHandler.ts';
import { buildQrSvgGeometry, encodeQrMatrix } from '../core/qrCode';
import { createBlankWorkbook } from '../core/treeOps';

function createMeta(overrides: Partial<RuntimeServerMeta> = {}): RuntimeServerMeta {
  return {
    app: 'jotbrink',
    version: '1.2.2',
    mode: 'standalone',
    pid: 12345,
    host: '127.0.0.1',
    port: 4173,
    lanMode: false,
    url: 'http://127.0.0.1:4173',
    startedAt: 1_700_000_000_000,
    projectRoot: process.cwd(),
    logPath: 'server.log',
    ...overrides,
  };
}

async function invokeHandler(
  handler: (req: IncomingMessage, res: ServerResponse) => Promise<boolean>,
  opts: {
    method: string;
    url: string;
    body?: unknown;
    remoteAddress?: string;
    origin?: string;
    host?: string;
    forwardedHost?: string;
  }
): Promise<{ handled: boolean; statusCode: number; json: any }> {
  const reqStream = new PassThrough();
  const req = reqStream as unknown as IncomingMessage;
  req.method = opts.method;
  req.url = opts.url;
  req.headers = {
    host: opts.host ?? '127.0.0.1:4173',
    ...(opts.origin ? { origin: opts.origin } : {}),
    ...(opts.forwardedHost
      ? { 'x-forwarded-host': opts.forwardedHost, 'x-forwarded-proto': 'https' }
      : {}),
  };
  (req as any).socket = { remoteAddress: opts.remoteAddress ?? '127.0.0.1' };

  if (opts.body !== undefined) {
    reqStream.end(JSON.stringify(opts.body));
  } else {
    reqStream.end();
  }

  let statusCode = 200;
  const headers: Record<string, string> = {};
  let rawBody = '';
  const res = {
    setHeader(k: string, v: string) {
      headers[k.toLowerCase()] = String(v);
    },
    get statusCode() {
      return statusCode;
    },
    set statusCode(code: number) {
      statusCode = code;
    },
    end(chunk?: string | Buffer) {
      if (chunk) rawBody += chunk.toString();
    },
  } as unknown as ServerResponse;

  const handled = await handler(req, res);
  let json: any = null;
  if (rawBody) {
    try {
      json = JSON.parse(rawBody);
    } catch {
      json = rawBody;
    }
  }
  return { handled, statusCode, json };
}

class FakeTunnelProcess extends EventEmitter implements SpawnedTunnelProcess {
  pid = 54321;
  stdout = new PassThrough();
  stderr = new PassThrough();
  killedSignals: Array<string | number | undefined> = [];

  kill(signal?: NodeJS.Signals | number): boolean {
    this.killedSignals.push(signal);
    queueMicrotask(() => {
      this.emit('exit', 0, signal ?? 'SIGTERM');
      this.emit('close', 0, signal ?? 'SIGTERM');
    });
    return true;
  }
}

describe('Wave 5 / WP12 (U6): Collaboration Host Control & Offline SVG QR Code', () => {
  it('enforces loopback & origin security gates and masks host-only fields for remote callers', async () => {
    const controller = createCollabControlHandler({
      getMeta: () => createMeta(),
      onShutdown: vi.fn(),
      detectDocker: () => false,
      execCommand: async (_cmd, args): Promise<CommandResult> => {
        if (args[0] === '--version') return { exitCode: 0, stdout: 'cloudflared 2026.12.0', stderr: '' };
        if (args[0] === 'status') {
          return {
            exitCode: 0,
            stdout: JSON.stringify({
              BackendState: 'Running',
              TailscaleIPs: ['100.64.0.10'],
              Self: { DNSName: 'demo-host.tail00000.ts.net.' },
              CertDomains: ['demo-host.tail00000.ts.net'],
            }),
            stderr: '',
          };
        }
        return {
          exitCode: 0,
          stdout: JSON.stringify({
            TCP: { '443': { HTTPS: true } },
            Web: {
              'demo-host.tail00000.ts.net:443': {
                Handlers: { '/': { Proxy: 'http://127.0.0.1:9000' } },
              },
            },
          }),
          stderr: '',
        };
      },
    });

    try {
      // Remote GET /api/collab/network succeeds but canControl=false and internal proxy target is masked
      const remoteGet = await invokeHandler(controller.handleHttp, {
        method: 'GET',
        url: '/api/collab/network',
        remoteAddress: '192.168.1.50',
      });
      expect(remoteGet.statusCode).toBe(200);
      expect(remoteGet.json.canControl).toBe(false);
      expect(remoteGet.json.runtime.canSwitchLanMode).toBe(false);
      expect(remoteGet.json.tailscale.port443OccupiedBy).toBeNull();
      expect(remoteGet.json.tunnel.recentLogs).toEqual([]);

      // Remote POST blocked with 403 LOOPBACK_ONLY
      for (const route of ['/api/collab/lan-mode', '/api/collab/tailscale-serve', '/api/collab/tunnel']) {
        const res = await invokeHandler(controller.handleHttp, {
          method: 'POST',
          url: route,
          body: { enabled: true, action: 'start' },
          remoteAddress: '192.168.1.50',
        });
        expect(res.statusCode).toBe(403);
        expect(res.json.code).toBe('LOOPBACK_ONLY');
      }

      // Cross-origin POST from localhost blocked with 403 INVALID_ORIGIN
      const csrfRes = await invokeHandler(controller.handleHttp, {
        method: 'POST',
        url: '/api/collab/lan-mode',
        body: { enabled: true },
        remoteAddress: '127.0.0.1',
        origin: 'https://evil.example',
      });
      expect(csrfRes.statusCode).toBe(403);
      expect(csrfRes.json.code).toBe('INVALID_ORIGIN');
    } finally {
      await controller.dispose();
    }
  });

  it('switches LAN mode via detached restart helper and degrades cleanly in dev/docker modes', async () => {
    const restartCalls: RestartContext[] = [];
    const onShutdown = vi.fn();

    const controller = createCollabControlHandler({
      getMeta: () => createMeta({ host: '127.0.0.1', lanMode: false, port: 4173 }),
      onShutdown,
      detectDocker: () => false,
      restartDelayMs: 5,
      spawnRestartHelper: (ctx) => restartCalls.push(ctx),
      execCommand: async () => ({ exitCode: 1, stdout: '', stderr: 'ENOENT' }),
    });

    try {
      // Idempotent when already localhost-only
      const noop = await invokeHandler(controller.handleHttp, {
        method: 'POST',
        url: '/api/collab/lan-mode',
        body: { enabled: false },
      });
      expect(noop.statusCode).toBe(200);
      expect(noop.json.changed).toBe(false);
      expect(restartCalls.length).toBe(0);

      // Switch to LAN mode -> 202 + detached helper spawned with host 0.0.0.0
      const enableRes = await invokeHandler(controller.handleHttp, {
        method: 'POST',
        url: '/api/collab/lan-mode',
        body: { enabled: true },
      });
      expect(enableRes.statusCode).toBe(202);
      expect(enableRes.json.restarting).toBe(true);
      expect(enableRes.json.targetHost).toBe('0.0.0.0');
      expect(restartCalls.length).toBe(1);
      expect(restartCalls[0].host).toBe('0.0.0.0');
      expect(restartCalls[0].port).toBe(4173);

      await new Promise((r) => setTimeout(r, 25));
      expect(onShutdown).toHaveBeenCalledTimes(1);
    } finally {
      await controller.dispose();
    }

    // Dev mode degrades gracefully with 409 and accurate dev command
    const devController = createCollabControlHandler({
      getMeta: () => createMeta({ mode: 'dev', port: 5173 }),
      detectDocker: () => false,
      execCommand: async () => ({ exitCode: 1, stdout: '', stderr: 'ENOENT' }),
    });
    try {
      const devRes = await invokeHandler(devController.handleHttp, {
        method: 'POST',
        url: '/api/collab/lan-mode',
        body: { enabled: true },
      });
      expect(devRes.statusCode).toBe(409);
      expect(devRes.json.code).toBe('CANNOT_SWITCH_LAN_MODE');
      expect(devRes.json.reason).toBe('dev_mode');
      expect(devRes.json.lanStartCommand).toContain('npm run dev -- --host 0.0.0.0');
    } finally {
      await devController.dispose();
    }
  });

  it.each([
    ['HTTP only', { HTTP: true }],
    ['unspecified protocol', {}],
    ['HTTPS off', { HTTPS: false }],
    ['conflicting protocols', { HTTPS: true, HTTP: true }],
    ['non-boolean flag', { HTTPS: 'true' }],
    ['missing listener', null],
  ])('keeps an occupied port separate from a trusted Serve URL (%s)', (_, listener) => {
    const parsed = parseTailscaleServeConfig({
      TCP: { '443': listener, '8443': { HTTPS: true } },
      Web: { 'unit.example:443': { Handlers: { '/': { Proxy: 'http://localhost:5199' } } } },
    }, 5199, 'unit.example');
    expect(parsed).toMatchObject({
      serving: false, serveUrl: null, serveHttpsPort: null, occupiedPorts: [443, 8443],
      recommendedHttpsPort: 10000,
    });
  });

  it.each(['', ':', ':0', ':-1', ':0443', ':443.0', ':1e3', ':65536', ':bad'])(
    'does not infer HTTPS on 443 from a missing or invalid Serve port %j', (suffix) => {
      const parsed = parseTailscaleServeConfig({
        TCP: { '443': { HTTPS: true } },
        Web: { ['unit.example' + suffix]: { Handlers: { '/': { Proxy: 'localhost:5199' } } } },
      }, 5199, 'unit.example');
      expect(parsed).toMatchObject({ serving: false, serveUrl: null, serveHttpsPort: null });
    }
  );

  it('skips an HTTP mapping and selects the matching HTTPS listener', () => {
    const route = { Handlers: { '/': { Proxy: 'http://127.0.0.1:5199/' } } };
    const parsed = parseTailscaleServeConfig({
      TCP: { '80': { HTTP: true }, '443': { HTTPS: true } },
      Web: { 'unit.example:80': route, 'unit.example.:443': route },
    }, 5199, null);
    expect(parsed).toMatchObject({
      serving: true, serveUrl: 'https://unit.example/', serveHttpsPort: 443, occupiedPorts: [80, 443],
    });
  });

  it.each([
    ['failed backend status', 1, 0, '{}'],
    ['failed Serve status', 0, 1, '{}'],
    ['unreadable Serve status', 0, 0, 'invalid'],
  ] as const)('does not change listeners after %s', async (_, backendExit, serveExit, output) => {
    const commands: string[][] = [];
    const controller = createCollabControlHandler({
      getMeta: () => createMeta(),
      resolveBinary: () => 'mock',
      execCommand: async (_cmd, args) => {
        commands.push(args);
        if (args[0] === 'status') {
          return { exitCode: backendExit, stdout: JSON.stringify({ BackendState: 'Running' }), stderr: '' };
        }
        return { exitCode: serveExit, stdout: output, stderr: '' };
      },
    });
    try {
      for (const action of ['start', 'stop']) {
        const result = await invokeHandler(controller.handleHttp, {
          method: 'POST', url: '/api/collab/tailscale-serve', body: { action },
        });
        expect(result.statusCode).toBe(503);
        expect(result.json).toMatchObject({
          code: 'TAILSCALE_STATUS_UNAVAILABLE', tailscale: { status: 'error', serving: false, serveUrl: null },
        });
      }
      expect(commands.every((args) => ['status --json', 'serve status --json'].includes(args.join(' ')))).toBe(true);
    } finally {
      await controller.dispose();
    }
  });

  it('protects an occupied Tailscale port 443 and manages Jotbrink serve on an isolated HTTPS port', async () => {
    // Direct parser verification
    const parsedBusy = parseTailscaleServeConfig(
      {
        TCP: { '443': { HTTPS: true } },
        Web: {
          'demo-host.tail00000.ts.net:443': {
            Handlers: { '/': { Proxy: 'http://127.0.0.1:9000' } },
          },
        },
      },
      4173,
      'demo-host.tail00000.ts.net'
    );
    expect(parsedBusy.serving).toBe(false);
    expect(parsedBusy.port443OccupiedBy).toBe('http://127.0.0.1:9000');
    expect(parsedBusy.recommendedHttpsPort).toBe(8443);

    // End-to-end start & stop without touching port 443
    let servingOn8443 = false;
    const executedCmds: string[][] = [];

    const controller = createCollabControlHandler({
      getMeta: () => createMeta({ port: 4173 }),
      detectDocker: () => false,
      tailscaleCacheTtlMs: 0,
      execCommand: async (_cmd, args): Promise<CommandResult> => {
        executedCmds.push(args);
        if (args[0] === '--version') return { exitCode: 0, stdout: 'cloudflared 2026.12.0', stderr: '' };
        if (args[0] === 'status') {
          return {
            exitCode: 0,
            stdout: JSON.stringify({
              BackendState: 'Running',
              TailscaleIPs: ['100.64.0.10'],
              Self: { DNSName: 'demo-host.tail00000.ts.net.' },
              CertDomains: ['demo-host.tail00000.ts.net'],
            }),
            stderr: '',
          };
        }
        if (args[0] === 'serve' && args[1] === 'status') {
          const web: Record<string, any> = {
            'demo-host.tail00000.ts.net:443': {
              Handlers: { '/': { Proxy: 'http://127.0.0.1:9000' } },
            },
          };
          const tcp: Record<string, any> = { '443': { HTTPS: true } };
          if (servingOn8443) {
            tcp['8443'] = { HTTPS: true };
            web['demo-host.tail00000.ts.net:8443'] = {
              Handlers: { '/': { Proxy: 'http://127.0.0.1:4173' } },
            };
          }
          return { exitCode: 0, stdout: JSON.stringify({ TCP: tcp, Web: web }), stderr: '' };
        }
        if (args[0] === 'serve' && args.includes('--https=8443') && args.includes('http://127.0.0.1:4173')) {
          servingOn8443 = true;
          return { exitCode: 0, stdout: 'Available within your tailnet', stderr: '' };
        }
        if (args[0] === 'serve' && args.includes('--https=8443') && args.includes('off')) {
          servingOn8443 = false;
          return { exitCode: 0, stdout: '', stderr: '' };
        }
        return { exitCode: 1, stdout: '', stderr: `unexpected args: ${args.join(' ')}` };
      },
    });

    try {
      const startRes = await invokeHandler(controller.handleHttp, {
        method: 'POST',
        url: '/api/collab/tailscale-serve',
        body: { action: 'start' },
      });
      expect(startRes.statusCode).toBe(200);
      expect(startRes.json.ok).toBe(true);
      expect(startRes.json.tailscale.serving).toBe(true);
      expect(startRes.json.tailscale.serveHttpsPort).toBe(8443);
      expect(startRes.json.tailscale.serveUrl).toBe('https://demo-host.tail00000.ts.net:8443/');

      const serveRead = {
        method: 'GET',
        url: '/api/collab/network',
        origin: 'https://demo-host.tail00000.ts.net:8443',
        forwardedHost: 'demo-host.tail00000.ts.net:8443',
      };
      const viaServe = await invokeHandler(controller.handleHttp, serveRead);
      expect(viaServe.statusCode).toBe(200);
      expect(viaServe.json.canControl).toBe(false);
      expect(viaServe.json.tailscale.port443OccupiedBy).toBeNull();

      const stopRes = await invokeHandler(controller.handleHttp, {
        method: 'POST',
        url: '/api/collab/tailscale-serve',
        body: { action: 'stop' },
      });
      expect(stopRes.statusCode).toBe(200);
      expect(stopRes.json.tailscale.serving).toBe(false);
      expect((await invokeHandler(controller.handleHttp, serveRead)).statusCode).toBe(403);
      // Verify `tailscale serve reset` was NEVER called
      expect(executedCmds.some((args) => args.includes('reset'))).toBe(false);
      expect(executedCmds.some((args) => args.includes('--https=8443') && args.includes('off'))).toBe(true);
    } finally {
      await controller.dispose();
    }
  });

  it('manages Cloudflare Quick Tunnel lifecycle, parses URL, and cleans up on dispose()', async () => {
    expect(
      extractTryCloudflareUrl(
        '2026-12-17 INF |  https://maple-breeze-cloud.trycloudflare.com  |'
      )
    ).toBe('https://maple-breeze-cloud.trycloudflare.com');

    let lastChild: FakeTunnelProcess | null = null;
    const spawnedArgs: string[][] = [];

    const controller = createCollabControlHandler({
      getMeta: () => createMeta({ port: 4173 }),
      detectDocker: () => false,
      execCommand: async (_cmd, args) => {
        if (args[0] === '--version') {
          return { exitCode: 0, stdout: 'cloudflared version 2026.12.0', stderr: '' };
        }
        return { exitCode: 1, stdout: '', stderr: 'ENOENT' };
      },
      spawnTunnelProcess: (_cmd, args) => {
        spawnedArgs.push(args);
        const child = new FakeTunnelProcess();
        lastChild = child;
        setTimeout(() => {
          child.stderr.write('2026-12-17T10:00:00Z INF Requesting new quick Tunnel...\n');
          child.stderr.write(
            '2026-12-17T10:00:01Z INF +------------------------------------------------------------+\n'
          );
          child.stderr.write(
            '2026-12-17T10:00:01Z INF |  https://jotbrink-demo-test.trycloudflare.com              |\n'
          );
        }, 15);
        return child;
      },
    });

    const startRes = await invokeHandler(controller.handleHttp, {
      method: 'POST',
      url: '/api/collab/tunnel',
      body: { action: 'start' },
    });
    expect(startRes.statusCode).toBe(200);
    expect(startRes.json.ok).toBe(true);
    expect(startRes.json.tunnel.state).toBe('running');
    expect(startRes.json.tunnel.url).toBe('https://jotbrink-demo-test.trycloudflare.com');
    expect(spawnedArgs[0]).toEqual([
      'tunnel',
      '--url',
      'http://127.0.0.1:4173',
      '--no-autoupdate',
    ]);

    // Check redaction with real log entries from the fake child, not an empty fixture.
    const network = { method: 'GET', url: '/api/collab/network' };
    const tunnelRead = {
      ...network,
      host: 'jotbrink-demo-test.trycloudflare.com',
      origin: 'https://jotbrink-demo-test.trycloudflare.com',
    };
    try {
      const local = await invokeHandler(controller.handleHttp, network);
      expect(local.statusCode).toBe(200);
      expect(local.json.tunnel.recentLogs.length).toBeGreaterThan(0);
      const remote = await invokeHandler(controller.handleHttp, tunnelRead);
      expect(remote.statusCode).toBe(200);
      expect(remote.json.canControl).toBe(false);
      expect(remote.json.tunnel.recentLogs).toEqual([]);
    } finally {
      // Disposal must stop a running tunnel, even if an assertion failed.
      await controller.dispose();
    }
    expect(lastChild).not.toBeNull();
    expect(lastChild!.killedSignals.length).toBeGreaterThan(0);
    expect(controller.getTunnelSnapshot().state).toBe('idle');
    expect(controller.getTunnelSnapshot().url).toBeNull();
  });

  it('generates valid ISO/IEC 18004 offline QR matrices & SVG paths for LAN, Tailscale & Tunnel URLs', () => {
    const urls = [
      'http://192.0.2.10:4173/',
      'https://demo-host.tail00000.ts.net:8443/',
      'https://maple-breeze-cloud-jotbrink.trycloudflare.com',
    ];

    for (const url of urls) {
      const qr = encodeQrMatrix(url);
      expect(qr.version).toBeGreaterThanOrEqual(2);
      expect(qr.version).toBeLessThanOrEqual(10);
      expect(qr.size).toBe(qr.version * 4 + 17);
      expect(qr.modules.length).toBe(qr.size);

      // Verify all three 7x7 finder patterns (outer 7x7 dark border, inner 5x5 light ring, center 3x3 dark square)
      const checkFinder = (top: number, left: number) => {
        for (let r = 0; r < 7; r += 1) {
          for (let c = 0; c < 7; c += 1) {
            const dist = Math.max(Math.abs(r - 3), Math.abs(c - 3));
            const expectedDark = dist !== 2;
            expect(qr.modules[top + r][left + c]).toBe(expectedDark);
          }
        }
      };
      checkFinder(0, 0);
      checkFinder(0, qr.size - 7);
      checkFinder(qr.size - 7, 0);

      // Verify alternating timing patterns along row 6 & col 6
      for (let i = 8; i < qr.size - 8; i += 1) {
        expect(qr.modules[6][i]).toBe(i % 2 === 0);
        expect(qr.modules[i][6]).toBe(i % 2 === 0);
      }

      // Verify fixed dark module at (size - 8, 8)
      expect(qr.modules[qr.size - 8][8]).toBe(true);

      // Verify compact SVG path generation
      const geom = buildQrSvgGeometry(url, 2);
      expect(geom.viewBoxSize).toBe(qr.size + 4);
      expect(geom.pathData.startsWith('M')).toBe(true);
      expect(geom.pathData.length).toBeGreaterThan(200);
    }
  });

  it('serves lightweight workbook summaries without heavy topic/thumbnail payloads for fast mobile boot', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jotbrink-summary-'));
    try {
      const wb = createBlankWorkbook('Shared Mobile Map');
      const rootId = wb.sheets[0].rootTopicId;
      wb.sheets[0].topics[rootId].note = 'x'.repeat(20_000);
      await writeWorkbookToDisk(wb, tmpDir);

      const { summaries } = await listWorkbookSummariesFromDisk(tmpDir);
      expect(summaries.length).toBe(1);
      expect(summaries[0]).toMatchObject({
        id: wb.id,
        name: 'Shared Mobile Map',
        sheetCount: 1,
        topicCount: Object.keys(wb.sheets[0].topics).length,
      });
      // Ensure heavy topic/note payload is NOT serialized in summary output
      const serialized = JSON.stringify(summaries);
      expect(serialized.length).toBeLessThan(500);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
