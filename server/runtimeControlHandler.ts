import { spawn } from 'node:child_process';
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
  openExternalUrl?: (url: string) => Promise<void> | void;
}

const MAX_OPEN_URL_BODY_BYTES = 8 * 1024;

export function validateExternalOpenUrl(
  raw: unknown
): { ok: true; url: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'URL must be a string' };
  }
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) {
    return { ok: false, error: 'URL is empty or contains invalid control characters' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: 'Only http:// and https:// URLs are allowed' };
    }
    if (!parsed.hostname) {
      return { ok: false, error: 'URL must include a hostname' };
    }
    return { ok: true, url: parsed.href };
  } catch {
    return { ok: false, error: 'Invalid URL' };
  }
}

export function getOpenExternalUrlCommand(
  url: string,
  platform: NodeJS.Platform = process.platform
): { file: string; args: string[] } {
  if (platform === 'win32') {
    return { file: 'rundll32.exe', args: ['url.dll,FileProtocolHandler', url] };
  }
  if (platform === 'darwin') {
    return { file: 'open', args: [url] };
  }
  return { file: 'xdg-open', args: [url] };
}

export function defaultOpenExternalUrl(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const cmd = getOpenExternalUrlCommand(url);
    const child = spawn(cmd.file, cmd.args, {
      detached: true,
      stdio: 'ignore',
      // Do NOT set windowsHide: true — on Windows, SW_HIDE propagates to the
      // GUI browser launched via rundll32/ShellExecute, causing a hidden window.
      windowsHide: false,
      shell: false,
    });
    let settled = false;
    child.once('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
    child.once('spawn', () => {
      if (settled) return;
      settled = true;
      child.unref();
      resolve();
    });
  });
}

function readJsonBody(
  req: IncomingMessage,
  maxBytes: number = MAX_OPEN_URL_BODY_BYTES
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk: Buffer) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        settled = true;
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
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

    if (pathname === '/api/runtime/open-url' && req.method === 'POST') {
      if (!isDirectLoopbackRequest(req)) {
        res.statusCode = 403;
        res.end(
          JSON.stringify({
            ok: false,
            code: 'LOOPBACK_ONLY',
            error: 'Opening links in the host browser is only allowed from localhost (127.0.0.1 / ::1)',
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
            error: 'Cross-origin open-url request rejected.',
          })
        );
        return true;
      }

      let body: unknown;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        const tooLarge = err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE';
        res.statusCode = tooLarge ? 413 : 400;
        res.end(
          JSON.stringify({
            ok: false,
            code: tooLarge ? 'PAYLOAD_TOO_LARGE' : 'INVALID_JSON',
            error: tooLarge ? 'Request body too large' : 'Invalid JSON request body',
          })
        );
        return true;
      }

      const rawUrl =
        body && typeof body === 'object' ? (body as { url?: unknown }).url : undefined;
      const validated = validateExternalOpenUrl(rawUrl);
      if (!validated.ok) {
        res.statusCode = 400;
        res.end(
          JSON.stringify({
            ok: false,
            code: 'INVALID_URL',
            error: validated.error,
          })
        );
        return true;
      }

      try {
        const openUrl = options.openExternalUrl ?? defaultOpenExternalUrl;
        await openUrl(validated.url);
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: true, url: validated.url }));
      } catch {
        res.statusCode = 500;
        res.end(
          JSON.stringify({
            ok: false,
            code: 'OPEN_FAILED',
            error: 'Failed to open URL in system browser',
          })
        );
      }
      return true;
    }

    res.statusCode = 404;
    res.end(JSON.stringify({ ok: false, error: 'Runtime route not found' }));
    return true;
  };
}
