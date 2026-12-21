import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_VERSION } from '../src/core/appVersion.ts';
import { handleAgentBridgeHttp } from './agentBridgeHandler.ts';
import { migrateLegacyDataDirIfNeeded, resolveLogFilePath } from './dataPaths.ts';
import { handleFontsHttp } from './fontsHandler.ts';
import { handleHistoryHttp } from './historyHandler.ts';
import { handleLinkPreviewHttp } from './linkPreviewHandler.ts';
import { getMcpBundleStatus, handleMcpBridgeHttp } from './mcpBridgeHandler.ts';
import { createCollabControlHandler } from './collabControlHandler.ts';
import {
  attachServerPlugins,
  dispatchPluginHttp,
  normalizeServerPlugins,
  runPluginShutdownHooks,
  type ServerPlugin,
  type ServerPluginContext,
} from './pluginHooks.ts';
import { handlePluginsHttp } from './pluginsHandler.ts';
import { attachRealtimeCollabServer } from './realtimeCollabHub.ts';
import { isSafeContainedPath } from './requestSecurity.ts';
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
const defaultProjectRoot = path.resolve(__dirname, '..');

export function readAppVersion(rootDir: string = defaultProjectRoot): string {
  try {
    const raw = fsSync.readFileSync(path.resolve(rootDir, 'package.json'), 'utf8');
    const parsed = JSON.parse(raw) as { version?: unknown };
    if (typeof parsed.version === 'string' && parsed.version.trim()) {
      return parsed.version.trim();
    }
  } catch {
    // A custom project root may not have its own package metadata.
  }
  return APP_VERSION;
}

function attachFileLogger(logFilePath: string): void {
  try {
    fsSync.mkdirSync(path.dirname(logFilePath), { recursive: true });
    if (fsSync.existsSync(logFilePath) && fsSync.statSync(logFilePath).size > 2 * 1024 * 1024) {
      fsSync.unlinkSync(logFilePath);
    }
    const writeLine = (level: 'INFO' | 'ERROR', args: unknown[]) => {
      const text = args
        .map((a) =>
          a instanceof Error ? a.stack || a.message : typeof a === 'string' ? a : JSON.stringify(a)
        )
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

export interface JotbrinkServerOptions {
  host?: string;
  port?: number;
  projectRoot?: string;
  distDir?: string;
  logFile?: string;
  appVersion?: string;
  plugins?: readonly ServerPlugin[];
  skipPidFile?: boolean;
  skipLegacyMigration?: boolean;
  registerProcessSignals?: boolean;
  exitProcessOnShutdown?: boolean;
}

export interface JotbrinkServerInstance {
  server: http.Server;
  runtimeMeta: RuntimeServerMeta;
  plugins: readonly ServerPlugin[];
  start: () => Promise<{ host: string; port: number; url: string }>;
  close: (reason?: string) => Promise<void>;
}

export function createJotbrinkServer(options: JotbrinkServerOptions = {}): JotbrinkServerInstance {
  const projectRoot = path.resolve(options.projectRoot ?? defaultProjectRoot);
  const distDir = path.resolve(options.distDir ?? path.join(projectRoot, 'dist'));
  const host = options.host ?? '127.0.0.1';
  const requestedPort = options.port ?? 4173;
  const startedAt = Date.now();
  const appVersion = options.appVersion ?? readAppVersion(projectRoot);
  const plugins = normalizeServerPlugins(options.plugins);

  if (options.logFile) {
    attachFileLogger(options.logFile);
  }

  const runtimeMeta: RuntimeServerMeta = {
    app: 'jotbrink',
    version: appVersion,
    mode: 'standalone',
    pid: process.pid,
    host,
    port: requestedPort,
    lanMode: host === '0.0.0.0' || host === '::',
    url: `http://127.0.0.1:${requestedPort}`,
    startedAt,
    projectRoot,
    logPath: options.logFile || getDefaultLogFilePath(),
    ...(plugins.length > 0 ? { plugins: plugins.map((p) => p.id) } : {}),
  };

  const pluginCtx: ServerPluginContext = {
    mode: 'standalone',
    projectRoot,
    distDir,
    getHost: () => runtimeMeta.host,
    getPort: () => runtimeMeta.port,
    getRuntimeMeta: () => runtimeMeta,
  };

  let shutdownPromise: Promise<void> | null = null;
  let sigintHandler: (() => void) | null = null;
  let sigtermHandler: (() => void) | null = null;

  const close = async (reason = 'api'): Promise<void> => {
    if (shutdownPromise) return shutdownPromise;
    shutdownPromise = (async () => {
      console.log(`[Jotbrink] Shutting down (${reason})...`);
      if (sigintHandler) process.off('SIGINT', sigintHandler);
      if (sigtermHandler) process.off('SIGTERM', sigtermHandler);

      await collabControl.dispose();
      await runPluginShutdownHooks(plugins, reason, pluginCtx);

      if (!options.skipPidFile) {
        await removeRuntimePidFileIfOwned(process.pid);
      }

      if (server.listening) {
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
      }

      if (options.exitProcessOnShutdown) {
        process.exit(0);
      }
    })();
    return shutdownPromise;
  };

  const collabControl = createCollabControlHandler({
    getMeta: () => runtimeMeta,
    onShutdown: () => close('lan-mode-switch'),
  });

  const handleRuntimeControlHttp = createRuntimeControlHandler({
    getMeta: () => runtimeMeta,
    onShutdown: () => close('api'),
    getTrustedProxyOrigins: collabControl.getTrustedProxyOrigins,
  });

  const server = http.createServer(async (req, res) => {
    try {
      if (await dispatchPluginHttp(plugins, 'pre-core', req, res, pluginCtx)) return;
      if (await handleRuntimeControlHttp(req, res)) return;
      if (await handleLinkPreviewHttp(req, res, collabControl.getTrustedProxyOrigins)) return;
      if (await handleSettingsHttp(req, res, collabControl.getTrustedProxyOrigins)) return;
      if (await handlePluginsHttp(req, res)) return;
      if (await handleFontsHttp(req, res, collabControl.getTrustedProxyOrigins)) return;
      if (await handleWorkbooksHttp(req, res, collabControl.getTrustedProxyOrigins)) return;
      if (await handleHistoryHttp(req, res, collabControl.getTrustedProxyOrigins)) return;
      if (await handleAgentBridgeHttp(req, res)) return;
      if (await handleMcpBridgeHttp(req, res, collabControl.getTrustedProxyOrigins)) return;
      if (await collabControl.handleHttp(req, res)) return;
      if (await dispatchPluginHttp(plugins, 'post-core', req, res, pluginCtx)) return;

      const reqPath = new URL(req.url ?? '/', 'http://localhost').pathname;
      const mappedPath =
        reqPath === '/favicon.ico'
          ? 'icons/jotbrink.ico'
          : reqPath === '/'
            ? 'index.html'
            : reqPath.replace(/^\/+/, '');
      const candidate = path.resolve(distDir, mappedPath);

      if (!isSafeContainedPath(distDir, candidate)) {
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
      if (!res.writableEnded) {
        res.statusCode = 500;
        res.end(err instanceof Error ? err.message : 'Internal Server Error');
      }
    }
  });

  // Disable Node's default 5-minute requestTimeout so long-lived SSE (/api/bridge/events) stays alive indefinitely
  server.requestTimeout = 0;
  server.keepAliveTimeout = 65_000;

  attachRealtimeCollabServer(server, collabControl.getTrustedProxyOrigins);
  attachServerPlugins(server, plugins, pluginCtx);

  const start = async (): Promise<{ host: string; port: number; url: string }> => {
    if (options.registerProcessSignals) {
      sigintHandler = () => {
        void close('SIGINT');
      };
      sigtermHandler = () => {
        void close('SIGTERM');
      };
      process.on('SIGINT', sigintHandler);
      process.on('SIGTERM', sigtermHandler);
    }

    if (!options.skipLegacyMigration) {
      void migrateLegacyDataDirIfNeeded().catch((err) => {
        console.error('[Jotbrink] Legacy data migration check failed:', err);
      });
    }

    await new Promise<void>((resolve, reject) => {
      const onError = (err: Error) => {
        server.off('listening', onListening);
        reject(err);
      };
      const onListening = () => {
        server.off('error', onError);
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          runtimeMeta.port = addr.port;
          runtimeMeta.url = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(requestedPort, host);
    });

    if (!options.skipPidFile) {
      void writeRuntimePidFile(runtimeMeta).catch((err) => {
        console.error('[Jotbrink] Failed to write PID metadata:', err);
      });
    }

    console.log(
      `Jotbrink local server running at http://${runtimeMeta.host}:${runtimeMeta.port} (pid=${process.pid})`
    );

    const mcpBundle = getMcpBundleStatus();
    if (mcpBundle.stale) {
      console.warn(
        `[Jotbrink] Warning: prebundled MCP server (dist/mcp/server.mjs) is ${mcpBundle.ready ? 'older than its build inputs' : 'missing'}. Run "npm run build:mcp" (or "npm run build") to refresh it.`
      );
    }

    return {
      host: runtimeMeta.host,
      port: runtimeMeta.port,
      url: runtimeMeta.url,
    };
  };

  return {
    server,
    runtimeMeta,
    plugins,
    start,
    close,
  };
}

function isDirectExecution(): boolean {
  const entryArg = process.argv[1];
  if (!entryArg) return false;
  const selfPath = path.resolve(fileURLToPath(import.meta.url));
  const invokedPath = path.resolve(entryArg);
  if (process.platform === 'win32') {
    return selfPath.toLowerCase() === invokedPath.toLowerCase();
  }
  return selfPath === invokedPath;
}

if (isDirectExecution()) {
  const port = Number(readCliArg('--port') ?? process.env.PORT ?? 4173);
  const host = readCliArg('--host') ?? process.env.HOST ?? '127.0.0.1';
  const cliLogFile = resolveLogFilePath(readCliArg('--log-file'));

  const instance = createJotbrinkServer({
    host,
    port,
    logFile: cliLogFile,
    registerProcessSignals: true,
    exitProcessOnShutdown: true,
  });

  void instance.start().catch((err) => {
    console.error('[Jotbrink] Failed to start server:', err);
    process.exit(1);
  });
}
