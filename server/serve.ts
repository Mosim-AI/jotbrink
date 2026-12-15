import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleAgentBridgeHttp } from './agentBridgeHandler.ts';
import { migrateLegacyDataDirIfNeeded, resolveLogFilePath } from './dataPaths.ts';
import { handleHistoryHttp } from './historyHandler.ts';
import { handleLinkPreviewHttp } from './linkPreviewHandler.ts';
import { handleMcpBridgeHttp } from './mcpBridgeHandler.ts';
import { attachRealtimeCollabServer, handleCollabNetworkHttp } from './realtimeCollabHub.ts';
import {
  createRuntimeControlHandler,
  getDefaultLogFilePath,
  removeRuntimePidFileIfOwned,
  writeRuntimePidFile,
  type RuntimeServerMeta,
} from './runtimeControlHandler.ts';
import { handleSettingsHttp } from './settingsHandler.ts';
import { handleWorkbooksHttp } from './workbooksHandler.ts';

function readCliArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  const prefix = `${flag}=`;
  const eqArg = process.argv.find((a) => a.startsWith(prefix));
  return eqArg ? eqArg.slice(prefix.length) : undefined;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const distDir = path.resolve(projectRoot, 'dist');
const port = Number(readCliArg('--port') ?? process.env.PORT ?? 4173);
const host = readCliArg('--host') ?? process.env.HOST ?? '127.0.0.1';
const cliLogFile = resolveLogFilePath(readCliArg('--log-file'));
function readAppVersion(rootDir: string): string {
  try {
    const raw = fsSync.readFileSync(path.resolve(rootDir, 'package.json'), 'utf8');
    const parsed = JSON.parse(raw) as { version?: unknown };
    if (typeof parsed.version === 'string' && parsed.version.trim()) {
      return parsed.version.trim();
    }
  } catch {
    // Fallback to latest known release version
  }
  return '1.2.1';
}

const startedAt = Date.now();
const appVersion = readAppVersion(projectRoot);

function attachFileLogger(logFilePath: string): void {
  try {
    fsSync.mkdirSync(path.dirname(logFilePath), { recursive: true });
    if (fsSync.existsSync(logFilePath) && fsSync.statSync(logFilePath).size > 2 * 1024 * 1024) {
      fsSync.unlinkSync(logFilePath);
    }
    const writeLine = (level: 'INFO' | 'ERROR', args: unknown[]) => {
      const text = args
        .map((a) => (a instanceof Error ? a.stack || a.message : typeof a === 'string' ? a : JSON.stringify(a)))
        .join(' ');
      try {
        fsSync.appendFileSync(logFilePath, `[${new Date().toISOString()}] [${level}] ${text}\n`, 'utf8');
      } catch {
        // Ignore disk logging failure
      }
    };
    const origLog = console.log.bind(console);
    const origError = console.error.bind(console);
    console.log = (...args: unknown[]) => {
      writeLine('INFO', args);
      origLog(...args);
    };
    console.error = (...args: unknown[]) => {
      writeLine('ERROR', args);
      origError(...args);
    };
    process.on('uncaughtException', (err) => {
      writeLine('ERROR', ['uncaughtException:', err]);
    });
    process.on('unhandledRejection', (reason) => {
      writeLine('ERROR', ['unhandledRejection:', reason]);
    });
  } catch {
    // Non-fatal
  }
}

if (cliLogFile) {
  attachFileLogger(cliLogFile);
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff2': 'font/woff2',
};

const runtimeMeta: RuntimeServerMeta = {
  app: 'jotbrink',
  version: appVersion,
  mode: 'standalone',
  pid: process.pid,
  host,
  port,
  lanMode: host === '0.0.0.0' || host === '::',
  url: `http://127.0.0.1:${port}`,
  startedAt,
  projectRoot,
  logPath: cliLogFile || getDefaultLogFilePath(),
};

let shutdownPromise: Promise<void> | null = null;

async function performGracefulShutdown(reason: string): Promise<void> {
  if (shutdownPromise) return shutdownPromise;
  shutdownPromise = (async () => {
    console.log(`[Jotbrink] Shutting down (${reason})...`);
    await removeRuntimePidFileIfOwned(process.pid);

    await new Promise<void>((resolve) => {
      const forceTimer = setTimeout(resolve, 600);
      forceTimer.unref?.();
      try {
        server.closeAllConnections?.();
        server.close(() => {
          clearTimeout(forceTimer);
          resolve();
        });
      } catch {
        clearTimeout(forceTimer);
        resolve();
      }
    });

    process.exit(0);
  })();
  return shutdownPromise;
}

const handleRuntimeControlHttp = createRuntimeControlHandler({
  getMeta: () => runtimeMeta,
  onShutdown: () => performGracefulShutdown('api'),
});

const server = http.createServer(async (req, res) => {
  try {
    if (await handleRuntimeControlHttp(req, res)) return;
    if (await handleLinkPreviewHttp(req, res)) return;
    if (await handleSettingsHttp(req, res)) return;
    if (await handleWorkbooksHttp(req, res)) return;
    if (await handleHistoryHttp(req, res)) return;
    if (await handleAgentBridgeHttp(req, res)) return;
    if (await handleMcpBridgeHttp(req, res)) return;
    if (await handleCollabNetworkHttp(req, res)) return;

    const reqPath = new URL(req.url ?? '/', 'http://localhost').pathname;
    const mappedPath =
      reqPath === '/favicon.ico'
        ? 'icons/jotbrink.ico'
        : reqPath === '/'
          ? 'index.html'
          : reqPath.replace(/^\/+/, '');
    const candidate = path.resolve(distDir, mappedPath);

    if (!candidate.startsWith(distDir)) {
      res.statusCode = 403;
      res.end('Forbidden');
      return;
    }

    let filePath = candidate;
    try {
      const stat = await fs.stat(filePath);
      if (stat.isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      }
    } catch {
      filePath = path.join(distDir, 'index.html');
    }

    const content = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    res.statusCode = 200;
    res.setHeader('Content-Type', MIME_TYPES[ext] ?? 'application/octet-stream');
    if (reqPath === '/sw.js') {
      res.setHeader('Service-Worker-Allowed', '/');
      res.setHeader('Cache-Control', 'no-cache');
    }
    res.end(content);
  } catch (err) {
    res.statusCode = 500;
    res.end(err instanceof Error ? err.message : 'Internal Server Error');
  }
});

attachRealtimeCollabServer(server);

process.on('SIGINT', () => {
  void performGracefulShutdown('SIGINT');
});
process.on('SIGTERM', () => {
  void performGracefulShutdown('SIGTERM');
});

void migrateLegacyDataDirIfNeeded().catch((err) => {
  console.error('[Jotbrink] Legacy data migration check failed:', err);
});

server.listen(port, host, () => {
  void writeRuntimePidFile(runtimeMeta).catch((err) => {
    console.error('[Jotbrink] Failed to write PID metadata:', err);
  });
  console.log(`Jotbrink local server running at http://${host}:${port} (pid=${process.pid})`);
});
