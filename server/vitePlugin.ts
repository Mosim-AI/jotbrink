import fs from 'node:fs';
import type { Server as HttpServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_VERSION } from '../src/core/appVersion.ts';
import type { Plugin } from 'vite';
import { handleAgentBridgeHttp } from './agentBridgeHandler.ts';
import { migrateLegacyDataDirIfNeeded } from './dataPaths.ts';
import { handleFontsHttp } from './fontsHandler.ts';
import { handleHistoryHttp } from './historyHandler.ts';
import { handleLinkPreviewHttp } from './linkPreviewHandler.ts';
import { handleMcpBridgeHttp } from './mcpBridgeHandler.ts';
import { createCollabControlHandler } from './collabControlHandler.ts';
import {
  attachServerPlugins,
  dispatchPluginHttp,
  normalizeServerPlugins,
  type ServerPlugin,
  type ServerPluginContext,
} from './pluginHooks.ts';
import { handlePluginsHttp } from './pluginsHandler.ts';
import { attachRealtimeCollabServer } from './realtimeCollabHub.ts';
import {
  createRuntimeControlHandler,
  getDefaultLogFilePath,
  type RuntimeServerMeta,
} from './runtimeControlHandler.ts';
import { handleSettingsHttp } from './settingsHandler.ts';
import { handleWorkbooksHttp } from './workbooksHandler.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultProjectRoot = path.resolve(__dirname, '..');

function readPackageVersion(rootDir: string): string {
  try {
    const raw = fs.readFileSync(path.resolve(rootDir, 'package.json'), 'utf8');
    const parsed = JSON.parse(raw) as { version?: unknown };
    if (typeof parsed.version === 'string' && parsed.version.trim()) {
      return parsed.version.trim();
    }
  } catch {
    // A custom project root may not have its own package metadata.
  }
  return APP_VERSION;
}

export interface JotbrinkLocalApiPluginOptions {
  projectRoot?: string;
  appVersion?: string;
  plugins?: readonly ServerPlugin[];
}

export function createJotbrinkLocalApiPlugin(
  options: JotbrinkLocalApiPluginOptions = {}
): Plugin {
  const projectRoot = path.resolve(options.projectRoot ?? defaultProjectRoot);
  const devStartedAt = Date.now();
  const devAppVersion = options.appVersion ?? readPackageVersion(projectRoot);
  const serverPlugins = normalizeServerPlugins(options.plugins);

  let activeHost = '127.0.0.1';
  let activePort = 5173;

  // Vite may select another port at listen time, including in preview mode.
  const trackListener = (server: HttpServer | null | undefined) => {
    if (!server) return;
    const update = () => {
      const address = server.address();
      if (address && typeof address !== 'string') {
        activePort = address.port;
        activeHost = address.address;
      }
    };
    if (server.listening) update();
    else server.once('listening', update);
  };

  const getRuntimeMeta = (): RuntimeServerMeta => ({
    app: 'jotbrink',
    version: devAppVersion,
    mode: 'dev',
    pid: process.pid,
    host: activeHost,
    port: activePort,
    lanMode: activeHost === '0.0.0.0' || activeHost === '::',
    url: `http://127.0.0.1:${activePort}`,
    startedAt: devStartedAt,
    projectRoot,
    logPath: getDefaultLogFilePath(),
    ...(serverPlugins.length > 0 ? { plugins: serverPlugins.map((p) => p.id) } : {}),
  });

  const collabControl = createCollabControlHandler({
    getMeta: getRuntimeMeta,
  });

  const handleRuntimeControlHttp = createRuntimeControlHandler({
    getMeta: getRuntimeMeta,
    getTrustedProxyOrigins: collabControl.getTrustedProxyOrigins,
  });

  const makePluginCtx = (mode: 'dev' | 'preview'): ServerPluginContext => ({
    mode,
    projectRoot,
    getHost: () => activeHost,
    getPort: () => activePort,
    getRuntimeMeta,
  });

  const attach = (
    middlewares: { use: (fn: (req: any, res: any, next: any) => void) => void },
    mode: 'dev' | 'preview'
  ) => {
    const pluginCtx = makePluginCtx(mode);
    middlewares.use((req, res, next) => {
      const url = req.url ?? '';
      if (!url.startsWith('/api/')) {
        next();
        return;
      }
      void (async () => {
        try {
          if (await dispatchPluginHttp(serverPlugins, 'pre-core', req, res, pluginCtx)) return;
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
          if (await dispatchPluginHttp(serverPlugins, 'post-core', req, res, pluginCtx)) return;
          next();
        } catch (err) {
          next(err);
        }
      })();
    });
  };

  return {
    name: 'jotbrink-local-api',
    configureServer(server) {
      if (!process.env.VITEST) {
        void migrateLegacyDataDirIfNeeded().catch(() => {});
      }
      if (typeof server.config.server.host === 'string') {
        activeHost = server.config.server.host;
      } else if (server.config.server.host === true) {
        activeHost = '0.0.0.0';
      }
      if (typeof server.config.server.port === 'number') {
        activePort = server.config.server.port;
      }
      attach(server.middlewares, 'dev');
      const httpServer = server.httpServer as HttpServer | null | undefined;
      if (httpServer && 'requestTimeout' in httpServer) {
        httpServer.requestTimeout = 0;
      }
      trackListener(httpServer);
      attachRealtimeCollabServer(httpServer, collabControl.getTrustedProxyOrigins);
      attachServerPlugins(httpServer, serverPlugins, makePluginCtx('dev'));
      httpServer?.once('close', () => {
        void collabControl.dispose();
      });
    },
    configurePreviewServer(server) {
      void migrateLegacyDataDirIfNeeded().catch(() => {});
      attach(server.middlewares, 'preview');
      const httpServer = server.httpServer as HttpServer | null | undefined;
      if (httpServer && 'requestTimeout' in httpServer) {
        httpServer.requestTimeout = 0;
      }
      trackListener(httpServer);
      attachRealtimeCollabServer(httpServer, collabControl.getTrustedProxyOrigins);
      attachServerPlugins(httpServer, serverPlugins, makePluginCtx('preview'));
      httpServer?.once('close', () => {
        void collabControl.dispose();
      });
    },
  };
}
