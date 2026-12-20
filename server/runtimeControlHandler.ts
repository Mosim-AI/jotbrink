import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { resolveDataBaseDir } from './dataPaths.ts';
import {
  isAllowedLoopbackRequestOrigin,
  isAllowedRequestOrigin,
  isDirectLoopbackRequest,
  isLoopbackRemoteAddress,
} from './requestSecurity.ts';
import { createUpdateHandler, type UpdateHandlerOptions } from './updateHandler.ts';

export { isLoopbackRemoteAddress };

export interface RuntimeServerMeta {
  app: 'jotbrink';
  version: string;
  mode: 'standalone' | 'dev';
  pid: number;
  host: string;
  port: number;
  lanMode: boolean;
  url: string;
  startedAt: number;
  projectRoot: string;
  logPath: string;
  plugins?: string[];
}

export interface RuntimeControlOptions {
  getMeta: () => RuntimeServerMeta;
  onShutdown?: () => Promise<void> | void;
  getTrustedProxyOrigins?: (req: IncomingMessage) => Promise<readonly string[]>;
  updateOptions?: Partial<Omit<UpdateHandlerOptions, 'getMeta' | 'onShutdown'>>;
}

export function getDefaultRuntimeDir(): string {
  return resolveDataBaseDir();
}

export function getDefaultPidFilePath(): string {
  return path.join(getDefaultRuntimeDir(), 'server.pid.json');
}

export function getDefaultLogFilePath(): string {
  return path.join(getDefaultRuntimeDir(), 'logs', 'server.log');
}

export async function writeRuntimePidFile(
  meta: RuntimeServerMeta,
  pidFilePath: string = getDefaultPidFilePath()
): Promise<void> {
  await fs.mkdir(path.dirname(pidFilePath), { recursive: true });
  await fs.writeFile(pidFilePath, `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
}

export async function readRuntimePidFile(
  pidFilePath: string = getDefaultPidFilePath()
): Promise<RuntimeServerMeta | null> {
  try {
    const raw = await fs.readFile(pidFilePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<RuntimeServerMeta>;
    if (parsed.app !== 'jotbrink' || typeof parsed.pid !== 'number') {
      return null;
    }
    return parsed as RuntimeServerMeta;
  } catch {
    return null;
  }
}

export async function removeRuntimePidFileIfOwned(
  pid: number,
  pidFilePath: string = getDefaultPidFilePath()
): Promise<boolean> {
  try {
    const current = await readRuntimePidFile(pidFilePath);
    if (!current || current.pid !== pid) {
      return false;
    }
    await fs.unlink(pidFilePath);
    return true;
  } catch {
    return false;
  }
}

export function createRuntimeControlHandler(options: RuntimeControlOptions) {
  let shuttingDown = false;
  const handleUpdateHttp = createUpdateHandler({
    ...options.updateOptions,
    getMeta: options.getMeta,
    onShutdown: options.onShutdown,
  });

  return async function handleRuntimeControlHttp(
    req: IncomingMessage,
    res: ServerResponse
  ): Promise<boolean> {
    const rawUrl = req.url ?? '/';
    const parsedUrl = new URL(rawUrl, 'http://localhost');
    const pathname = parsedUrl.pathname;

    if (!pathname.startsWith('/api/runtime/')) {
      return false;
    }

    if (pathname.startsWith('/api/runtime/update')) {
      return handleUpdateHttp(req, res);
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');

    if (pathname === '/api/runtime/status' && req.method === 'GET') {
      const trustedProxyOrigins = await options.getTrustedProxyOrigins?.(req);
      if (!isAllowedRequestOrigin(req, { kind: 'read', trustedProxyOrigins })) {
        res.statusCode = 403;
        res.end(JSON.stringify({ ok: false, code: 'INVALID_ORIGIN', error: 'Invalid request origin' }));
        return true;
      }
      const meta = options.getMeta();
      const isLoopback = isDirectLoopbackRequest(req);
      const safeMeta = isLoopback
        ? meta
        : {
            ...meta,
            projectRoot: undefined,
            logPath: undefined,
          };
      res.statusCode = 200;
      res.end(
        JSON.stringify({
          ok: true,
          ...safeMeta,
          uptimeMs: Math.max(0, Date.now() - meta.startedAt),
          canShutdown: isLoopback && Boolean(options.onShutdown),
          shuttingDown,
        })
      );
      return true;
    }

    if (pathname === '/api/runtime/shutdown' && req.method === 'POST') {
      if (!isDirectLoopbackRequest(req)) {
        res.statusCode = 403;
        res.end(
          JSON.stringify({
            ok: false,
            code: 'LOOPBACK_ONLY',
            error: 'Shutdown is only allowed from localhost (127.0.0.1 / ::1)',
          })
        );
        return true;
      }

      if (!isAllowedLoopbackRequestOrigin(req)) {
        res.statusCode = 403;
        res.end(
          JSON.stringify({
            ok: false,
            code: 'INVALID_ORIGIN',
            error: 'Cross-origin shutdown request rejected.',
          })
        );
        return true;
      }

      if (!options.onShutdown) {
        res.statusCode = 400;
        res.end(
          JSON.stringify({
            ok: false,
            error: 'Running in dev mode (Vite); please stop the server manually in the terminal',
          })
        );
        return true;
      }

      const meta = options.getMeta();
      const alreadyStopping = shuttingDown;
      shuttingDown = true;

      res.statusCode = 200;
      res.end(
        JSON.stringify({
          ok: true,
          stopping: true,
          alreadyStopping,
          pid: meta.pid,
        })
      );

      if (!alreadyStopping) {
        setTimeout(() => {
          void Promise.resolve(options.onShutdown?.()).catch(() => {
            process.exit(0);
          });
        }, 60);
      }
      return true;
    }

    res.statusCode = 404;
    res.end(JSON.stringify({ ok: false, error: 'Runtime route not found' }));
    return true;
  };
}
