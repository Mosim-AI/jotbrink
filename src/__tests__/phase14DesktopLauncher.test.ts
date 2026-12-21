import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  buildIcoFromPngBuffers,
  inspectIcoBuffer,
  readPngDimensions,
} from '../../server/icoBuilder';
import {
  createRuntimeControlHandler,
  isLoopbackRemoteAddress,
  readRuntimePidFile,
  removeRuntimePidFileIfOwned,
  writeRuntimePidFile,
  type RuntimeServerMeta,
} from '../../server/runtimeControlHandler';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '../..');

function createMockReqRes(options: {
  method: string;
  url: string;
  remoteAddress?: string;
}): {
  req: IncomingMessage;
  res: ServerResponse;
  getStatus: () => number;
  getJson: () => Record<string, unknown>;
} {
  let statusCode = 200;
  let body = '';
  const headers: Record<string, string> = {};

  const req = {
    method: options.method,
    url: options.url,
    socket: {
      remoteAddress: options.remoteAddress ?? '127.0.0.1',
    },
  } as unknown as IncomingMessage;

  const res = {
    get statusCode() {
      return statusCode;
    },
    set statusCode(code: number) {
      statusCode = code;
    },
    setHeader(k: string, v: string) {
      headers[k.toLowerCase()] = v;
    },
    end(chunk?: string | Buffer) {
      if (chunk !== undefined) {
        body += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
      }
    },
  } as unknown as ServerResponse;

  return {
    req,
    res,
    getStatus: () => statusCode,
    getJson: () => JSON.parse(body) as Record<string, unknown>,
  };
}

describe('Phase 14 (Option A) — Native Windows ICO, Runtime Control & Silent Desktop Launcher', () => {
  it('validates generated public/icons/jotbrink.ico contains all 7 crisp PNG resolutions (16..256)', async () => {
    const icoPath = path.join(projectRoot, 'public', 'icons', 'jotbrink.ico');
    const buf = await fs.readFile(icoPath);
    const info = inspectIcoBuffer(buf);

    expect(info.valid).toBe(true);
    expect(info.count).toBe(7);
    expect(info.entries.map((e) => e.width)).toEqual([16, 24, 32, 48, 64, 128, 256]);
    expect(info.entries.map((e) => e.height)).toEqual([16, 24, 32, 48, 64, 128, 256]);

    for (const entry of info.entries) {
      expect(entry.isPng).toBe(true);
      const slice = buf.subarray(entry.imageOffset, entry.imageOffset + entry.bytesInRes);
      const dims = readPngDimensions(slice);
      expect(dims).toEqual({ width: entry.width, height: entry.height });
    }
  });

  it('builds valid ICO binaries and rejects malformed PNG frames or invalid sizes', async () => {
    const png192 = await fs.readFile(path.join(projectRoot, 'public', 'icons', 'icon-192.png'));
    const ico = buildIcoFromPngBuffers([
      { size: 256, png: png192 },
      { size: 32, png: png192 },
    ]);
    const info = inspectIcoBuffer(ico);
    expect(info.valid).toBe(true);
    expect(info.entries.map((e) => e.width)).toEqual([32, 256]);

    expect(() => buildIcoFromPngBuffers([])).toThrow();
    expect(() => buildIcoFromPngBuffers([{ size: 512, png: png192 }])).toThrow();
    expect(() =>
      buildIcoFromPngBuffers([{ size: 32, png: Buffer.from('not-a-png') }])
    ).toThrow();
  });

  it('enforces strict loopback check and ownership-safe PID file lifecycle', async () => {
    expect(isLoopbackRemoteAddress('127.0.0.1')).toBe(true);
    expect(isLoopbackRemoteAddress('::1')).toBe(true);
    expect(isLoopbackRemoteAddress('::ffff:127.0.0.1')).toBe(true);
    expect(isLoopbackRemoteAddress('198.51.100.10')).toBe(false);
    expect(isLoopbackRemoteAddress('100.90.1.5')).toBe(false);
    expect(isLoopbackRemoteAddress(null)).toBe(false);

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jotbrink-pid-test-'));
    const pidFile = path.join(tmpDir, 'server.pid.json');
    try {
      const meta: RuntimeServerMeta = {
        app: 'jotbrink',
        version: '1.0.0',
        mode: 'standalone',
        pid: 42424,
        host: '127.0.0.1',
        port: 4173,
        lanMode: false,
        url: 'http://127.0.0.1:4173',
        startedAt: Date.now() - 2000,
        projectRoot,
        logPath: path.join(tmpDir, 'server.log'),
      };

      await writeRuntimePidFile(meta, pidFile);
      const loaded = await readRuntimePidFile(pidFile);
      expect(loaded?.pid).toBe(42424);
      expect(loaded?.lanMode).toBe(false);

      // Non-owning PID must NOT remove another process's PID file
      const removedByWrongPid = await removeRuntimePidFileIfOwned(99999, pidFile);
      expect(removedByWrongPid).toBe(false);
      expect((await readRuntimePidFile(pidFile))?.pid).toBe(42424);

      // Owning PID removes cleanly
      const removedByOwner = await removeRuntimePidFileIfOwned(42424, pidFile);
      expect(removedByOwner).toBe(true);
      expect(await readRuntimePidFile(pidFile)).toBeNull();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('serves /api/runtime/status and restricts /api/runtime/shutdown to loopback clients', async () => {
    const onShutdown = vi.fn();
    const meta: RuntimeServerMeta = {
      app: 'jotbrink',
      version: '1.2.0',
      mode: 'standalone',
      pid: 31337,
      host: '0.0.0.0',
      port: 4173,
      lanMode: true,
      url: 'http://127.0.0.1:4173',
      startedAt: Date.now() - 1500,
      projectRoot,
      logPath: 'C:\\Users\\dev\\.jotbrink\\logs\\server.log',
    };
    const handler = createRuntimeControlHandler({
      getMeta: () => meta,
      onShutdown,
    });

    // 1. Status endpoint
    const statusCtx = createMockReqRes({ method: 'GET', url: '/api/runtime/status' });
    expect(await handler(statusCtx.req, statusCtx.res)).toBe(true);
    expect(statusCtx.getStatus()).toBe(200);
    const statusJson = statusCtx.getJson();
    expect(statusJson.ok).toBe(true);
    expect(statusJson.app).toBe('jotbrink');
    expect(statusJson.pid).toBe(31337);
    expect(statusJson.lanMode).toBe(true);
    expect(statusJson.canShutdown).toBe(true);
    expect(Number(statusJson.uptimeMs)).toBeGreaterThanOrEqual(1000);

    // 2. Remote LAN client blocked from shutting down host daemon
    const lanShutdownCtx = createMockReqRes({
      method: 'POST',
      url: '/api/runtime/shutdown',
      remoteAddress: '192.168.1.88',
    });
    expect(await handler(lanShutdownCtx.req, lanShutdownCtx.res)).toBe(true);
    expect(lanShutdownCtx.getStatus()).toBe(403);
    expect(onShutdown).not.toHaveBeenCalled();

    // 3. Loopback shutdown succeeds and fires callback once
    const localShutdownCtx = createMockReqRes({
      method: 'POST',
      url: '/api/runtime/shutdown',
      remoteAddress: '127.0.0.1',
    });
    expect(await handler(localShutdownCtx.req, localShutdownCtx.res)).toBe(true);
    expect(localShutdownCtx.getStatus()).toBe(200);
    expect(localShutdownCtx.getJson().stopping).toBe(true);

    await new Promise((r) => setTimeout(r, 100));
    expect(onShutdown).toHaveBeenCalledTimes(1);

    // 4. Dev-mode handler without onShutdown returns 400 cleanly
    const devHandler = createRuntimeControlHandler({
      getMeta: () => ({ ...meta, mode: 'dev', port: 5173 }),
    });
    const devStopCtx = createMockReqRes({
      method: 'POST',
      url: '/api/runtime/shutdown',
      remoteAddress: '::1',
    });
    expect(await devHandler(devStopCtx.req, devStopCtx.res)).toBe(true);
    expect(devStopCtx.getStatus()).toBe(400);
  });

  it('checks the supported LTS lines before desktop setup and npm startup', async () => {
    const supportsNode = createRequire(import.meta.url)('../../scripts/check-node.cjs');
    for (const version of ['20.20.2', '22.12.0', '23.11.0', '24.0.0-rc.1', '25.0.0']) {
      expect(supportsNode(version), version).toBe(false);
    }
    for (const version of ['22.13.0', '22.24.0', '24.0.0', '24.11.1']) {
      expect(supportsNode(version), version).toBe(true);
    }
    const pkg = JSON.parse(await fs.readFile(path.join(projectRoot, 'package.json'), 'utf8'));
    const lock = JSON.parse(await fs.readFile(path.join(projectRoot, 'package-lock.json'), 'utf8'));
    expect(pkg.engines.node).toBe('^22.13.0 || ^24.0.0');
    expect(lock.packages[''].engines).toEqual(pkg.engines);
    for (const hook of ['prestart', 'prebuild', 'predev', 'prepreview', 'pretest']) {
      expect(pkg.scripts[hook]).toBe('node scripts/check-node.cjs');
    }
    for (const name of ['start-jotbrink.bat', 'start-jotbrink.command', 'scripts/jotbrink-launcher.ps1']) {
      const script = await fs.readFile(path.join(projectRoot, name), 'utf8');
      expect(script).toContain('check-node.cjs');
      expect(script).toContain('npm ci');
      expect(script).not.toContain('npm install');
    }
  });

  it('ships complete silent Windows launcher scripts with safe encodings and favicon link', async () => {
    const vbsMain = await fs.readFile(path.join(projectRoot, 'Jotbrink.vbs'), 'utf8');
    const vbsLan = await fs.readFile(path.join(projectRoot, 'Jotbrink-LAN.vbs'), 'utf8');
    const psRaw = await fs.readFile(path.join(projectRoot, 'scripts', 'jotbrink-launcher.ps1'));
    const stopBat = await fs.readFile(path.join(projectRoot, 'stop-jotbrink.bat'), 'utf8');
    const shortcutBat = await fs.readFile(
      path.join(projectRoot, 'install-desktop-shortcut.bat'),
      'utf8'
    );
    const indexHtml = await fs.readFile(path.join(projectRoot, 'index.html'), 'utf8');

    // Pure ASCII VBS prevents ANSI codepage issues on Traditional Chinese Windows
    expect(/^[\x00-\x7F]+$/.test(vbsMain)).toBe(true);
    expect(/^[\x00-\x7F]+$/.test(vbsLan)).toBe(true);
    expect(vbsMain).toContain('WindowStyle Hidden');
    expect(vbsMain).toContain('shell.Run cmd, 0, False');
    expect(vbsLan).toContain('-Lan');

    // UTF-8 BOM guarantees Windows PowerShell 5.1 reads Traditional Chinese dialogs properly
    expect(psRaw[0]).toBe(0xef);
    expect(psRaw[1]).toBe(0xbb);
    expect(psRaw[2]).toBe(0xbf);

    expect(stopBat).toContain('jotbrink-launcher.ps1');
    expect(stopBat).toContain('-Action stop');
    expect(shortcutBat).toContain('-Action install-shortcut');
    expect(indexHtml).toContain('/icons/jotbrink.ico');
  });
});
