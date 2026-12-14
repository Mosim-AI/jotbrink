import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { handleAgentBridgeHttp } from './server/agentBridgeHandler';
import { migrateLegacyDataDirIfNeeded } from './server/dataPaths';
import { handleHistoryHttp } from './server/historyHandler';
import { handleLinkPreviewHttp } from './server/linkPreviewHandler';
import { handleMcpBridgeHttp } from './server/mcpBridgeHandler';
import {
  attachRealtimeCollabServer,
  handleCollabNetworkHttp,
} from './server/realtimeCollabHub';
import {
  createRuntimeControlHandler,
  getDefaultLogFilePath,
} from './server/runtimeControlHandler';
import { handleSettingsHttp } from './server/settingsHandler';
import { handleWorkbooksHttp } from './server/workbooksHandler';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const devStartedAt = Date.now();
const devAppVersion = (() => {
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8');
    const parsed = JSON.parse(raw) as { version?: unknown };
    if (typeof parsed.version === 'string' && parsed.version.trim()) {
      return parsed.version.trim();
    }
  } catch {
    // Fallback to latest known release version
  }
  return '1.2.0';
})();

function jotbrinkLocalApiPlugin(): Plugin {
  let activeHost = '127.0.0.1';
  let activePort = 5173;

  const handleRuntimeControlHttp = createRuntimeControlHandler({
    getMeta: () => ({
      app: 'jotbrink',
      version: devAppVersion,
      mode: 'dev',
      pid: process.pid,
      host: activeHost,
      port: activePort,
      lanMode: activeHost === '0.0.0.0' || activeHost === '::',
      url: `http://127.0.0.1:${activePort}`,
      startedAt: devStartedAt,
      projectRoot: __dirname,
      logPath: getDefaultLogFilePath(),
    }),
  });

  const attach = (middlewares: { use: (fn: (req: any, res: any, next: any) => void) => void }) => {
    middlewares.use((req, res, next) => {
      const url = req.url ?? '';
      if (!url.startsWith('/api/')) {
        next();
        return;
      }
      void (async () => {
        try {
          if (await handleRuntimeControlHttp(req, res)) return;
          if (await handleLinkPreviewHttp(req, res)) return;
          if (await handleSettingsHttp(req, res)) return;
          if (await handleWorkbooksHttp(req, res)) return;
          if (await handleHistoryHttp(req, res)) return;
          if (await handleAgentBridgeHttp(req, res)) return;
          if (await handleMcpBridgeHttp(req, res)) return;
          if (await handleCollabNetworkHttp(req, res)) return;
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
      attach(server.middlewares);
      attachRealtimeCollabServer(server.httpServer as any);
    },
    configurePreviewServer(server) {
      void migrateLegacyDataDirIfNeeded().catch(() => {});
      attach(server.middlewares);
      attachRealtimeCollabServer(server.httpServer as any);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), jotbrinkLocalApiPlugin()],
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
});
