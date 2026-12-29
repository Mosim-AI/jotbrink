import fs from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { allowDataRequest, type TrustedProxyOrigins } from './endpointPermissions.ts';
import { isDirectLoopbackRequest, isSafeContainedPath } from './requestSecurity.ts';
import { MAX_WORKBOOK_PAYLOAD_BYTES } from '../src/core/workbookPayload.ts';
import type { LinkDisplayMode, StructureType, Workbook } from '../src/core/types.ts';
import {
  isWorkbookJsonFilename,
  LEGACY_WORKBOOK_FILE_EXT,
  resolveDataBaseDir,
  WORKBOOK_FILE_EXT,
} from './dataPaths.ts';

export interface DiskWorkbookSummary {
  id: string;
  name: string;
  updatedAt: number;
  topicCount: number;
  sheetCount: number;
  structure: StructureType;
  linkDisplayMode: 'inherit' | LinkDisplayMode;
}

const summaryCache = new Map<
  string,
  { mtimeMs: number; size: number; summary: DiskWorkbookSummary }
>();

function buildWorkbookSummary(wb: Workbook): DiskWorkbookSummary {
  const activeSheet =
    wb.sheets.find((s) => s.id === wb.activeSheetId) ?? wb.sheets[0];
  const topicCount = wb.sheets.reduce(
    (sum, s) => sum + (s?.topics ? Object.keys(s.topics).length : 0),
    0
  );
  return {
    id: wb.id,
    name: wb.name,
    updatedAt: wb.updatedAt ?? 0,
    topicCount,
    sheetCount: wb.sheets.length,
    structure: activeSheet?.structure ?? 'mindmap',
    linkDisplayMode: wb.linkSettings?.displayMode ?? 'inherit',
  };
}

export function getDefaultWorkbooksDir(): string {
  return path.join(resolveDataBaseDir(), 'workbooks');
}

export function sanitizeWorkbookId(rawId: string): string {
  const cleaned = rawId.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleaned) {
    throw new Error('Invalid workbook ID');
  }
  return cleaned;
}

export function getWorkbookFilePath(id: string, workbooksDir = getDefaultWorkbooksDir()): string {
  const safeId = sanitizeWorkbookId(id);
  const full = path.resolve(workbooksDir, `${safeId}${WORKBOOK_FILE_EXT}`);
  if (!isSafeContainedPath(workbooksDir, full)) {
    throw new Error('Invalid file path');
  }
  return full;
}

function getLegacyWorkbookFilePath(id: string, workbooksDir = getDefaultWorkbooksDir()): string {
  const safeId = sanitizeWorkbookId(id);
  const full = path.resolve(workbooksDir, `${safeId}${LEGACY_WORKBOOK_FILE_EXT}`);
  if (!isSafeContainedPath(workbooksDir, full)) {
    throw new Error('Invalid file path');
  }
  return full;
}

export async function listWorkbooksFromDisk(
  workbooksDir = getDefaultWorkbooksDir(),
  requireComplete = false
): Promise<{ dir: string; workbooks: Workbook[] }> {
  try {
    await fs.mkdir(workbooksDir, { recursive: true });
    const entries = await fs.readdir(workbooksDir);
    const deleted = new Set(entries.filter((name) => name.endsWith('.deleted')));
    // Prefer canonical .jotbrink.json files over legacy .mindflow.json when both exist for the same workbook
    const jsonFiles = entries
      .filter((f) => isWorkbookJsonFilename(f))
      .sort((a, b) => {
        const aNew = a.endsWith(WORKBOOK_FILE_EXT) ? 0 : 1;
        const bNew = b.endsWith(WORKBOOK_FILE_EXT) ? 0 : 1;
        return aNew - bNew || a.localeCompare(b);
      });
    const byId = new Map<string, Workbook>();

    for (const file of jsonFiles) {
      if (deleted.has(file.replace(LEGACY_WORKBOOK_FILE_EXT, WORKBOOK_FILE_EXT) + '.deleted')) continue;
      try {
        const raw = await fs.readFile(path.join(workbooksDir, file), 'utf-8');
        const parsed = JSON.parse(raw) as Workbook;
        if (parsed && typeof parsed.id === 'string' && Array.isArray(parsed.sheets) && parsed.sheets.length > 0) {
          if (!byId.has(parsed.id) && !deleted.has(parsed.id + WORKBOOK_FILE_EXT + '.deleted')) {
            byId.set(parsed.id, parsed);
          }
        } else {
          throw new Error('Invalid workbook');
        }
      } catch (err) {
        if (requireComplete) throw err;
      }
    }

    const workbooks = Array.from(byId.values());
    workbooks.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
    return { dir: workbooksDir, workbooks };
  } catch (err) {
    if (requireComplete) throw err;
    return { dir: workbooksDir, workbooks: [] };
  }
}

export async function listWorkbookSummariesFromDisk(
  workbooksDir = getDefaultWorkbooksDir(),
  requireComplete = false
): Promise<{ dir: string; summaries: DiskWorkbookSummary[] }> {
  try {
    await fs.mkdir(workbooksDir, { recursive: true });
    const entries = await fs.readdir(workbooksDir);
    const deleted = new Set(entries.filter((name) => name.endsWith('.deleted')));
    const jsonFiles = entries
      .filter((f) => isWorkbookJsonFilename(f))
      .sort((a, b) => {
        const aNew = a.endsWith(WORKBOOK_FILE_EXT) ? 0 : 1;
        const bNew = b.endsWith(WORKBOOK_FILE_EXT) ? 0 : 1;
        return aNew - bNew || a.localeCompare(b);
      });
    const byId = new Map<string, DiskWorkbookSummary>();

    for (const file of jsonFiles) {
      if (deleted.has(file.replace(LEGACY_WORKBOOK_FILE_EXT, WORKBOOK_FILE_EXT) + '.deleted')) continue;
      const fullPath = path.join(workbooksDir, file);
      try {
        const stat = await fs.stat(fullPath);
        const cached = summaryCache.get(fullPath);
        let summary: DiskWorkbookSummary | null = null;
        if (!requireComplete && cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
          summary = cached.summary;
        } else {
          const raw = await fs.readFile(fullPath, 'utf-8');
          const parsed = JSON.parse(raw) as Workbook;
          if (
            parsed &&
            typeof parsed.id === 'string' &&
            Array.isArray(parsed.sheets) &&
            parsed.sheets.length > 0
          ) {
            summary = buildWorkbookSummary(parsed);
            summaryCache.set(fullPath, {
              mtimeMs: stat.mtimeMs,
              size: stat.size,
              summary,
            });
          } else {
            throw new Error('Invalid workbook');
          }
        }
        if (summary && !byId.has(summary.id) && !deleted.has(summary.id + WORKBOOK_FILE_EXT + '.deleted')) {
          byId.set(summary.id, summary);
        }
      } catch (err) {
        if (requireComplete) throw err;
      }
    }

    const summaries = Array.from(byId.values());
    summaries.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
    return { dir: workbooksDir, summaries };
  } catch (err) {
    if (requireComplete) throw err;
    return { dir: workbooksDir, summaries: [] };
  }
}

export async function readWorkbookFromDisk(
  id: string,
  workbooksDir = getDefaultWorkbooksDir(),
  requireReadable = false
): Promise<Workbook | null> {
  try {
    if (await isDeleted(getWorkbookFilePath(id, workbooksDir))) return null;
    return await readStored(id, workbooksDir);
  } catch (err) {
    if (requireReadable) throw err;
    return null;
  }
}

async function renameWorkbookWithRetry(tmpPath: string, targetPath: string): Promise<void> {
  const maxAttempts = 5;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      await fs.rename(tmpPath, targetPath);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException | null)?.code;
      if ((code === 'EBUSY' || code === 'EPERM') && attempt < maxAttempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 30 * 2 ** attempt));
        continue;
      }
      throw err;
    }
  }
}

const workbookQueues = new Map<string, Promise<void>>();
const deletionListeners = new Set<(id: string) => void>();

/** @internal Invalidate bridge state before releasing the disk queue. */
export function onWorkbookDeleted(listener: (id: string) => void) {
  deletionListeners.add(listener);
}

async function enqueueDiskTask<T>(file: string, task: () => Promise<T>): Promise<T> {
  const key = process.platform === 'win32' ? file.toLowerCase() : file;
  const result = (workbookQueues.get(key) ?? Promise.resolve()).then(task);
  const tail = result.then(() => undefined, () => undefined);
  workbookQueues.set(key, tail);
  try {
    return await result;
  } finally {
    if (workbookQueues.get(key) === tail) workbookQueues.delete(key);
  }
}

async function isDeleted(file: string) {
  try {
    await fs.lstat(file + '.deleted');
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw err;
  }
}

async function readStored(id: string, dir: string, allowMissingDirectory = false): Promise<Workbook | null> {
  for (const file of [getWorkbookFilePath(id, dir), getLegacyWorkbookFilePath(id, dir)]) {
    try {
      const workbook = JSON.parse(await fs.readFile(file, 'utf8')) as Workbook;
      if (workbook?.id !== id || !Array.isArray(workbook.sheets)) throw new Error('Invalid workbook');
      return workbook;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    }
  }
  // Windows can report ENOENT for files under a path occupied by a regular file.
  const directory = await fs.stat(dir).catch((err: NodeJS.ErrnoException) => {
    if (allowMissingDirectory && err.code === 'ENOENT') return null;
    throw err;
  });
  if (directory && !directory.isDirectory()) throw new Error('Invalid workbook directory');
  return null;
}

/** @internal Read, merge, commit and publish in the same per-file critical section. */
export function withWorkbookWrite<T>(
  id: string,
  dir: string,
  task: (current: Workbook | null, commit: (wb: Workbook) => ReturnType<typeof persistWorkbook>) => Promise<T>,
  { allowMissingDirectory = true } = {}
): Promise<T> {
  const file = getWorkbookFilePath(id, dir);
  return enqueueDiskTask(file, async () => {
    if (await isDeleted(file)) throw new Error('Workbook deleted');
    return task(await readStored(id, dir, allowMissingDirectory), async (wb) => {
      if (wb.id !== id) throw new Error('Unexpected workbook ID');
      return persistWorkbook(wb, dir);
    });
  });
}

async function saveUnversioned(wb: Workbook, beacon: boolean, dir = getDefaultWorkbooksDir()) {
  return withWorkbookWrite(wb.id, dir, async (current, commit) => {
    if (!current) return commit(wb);
    if (!beacon && isDeepStrictEqual(current, wb)) {
      return { filePath: getWorkbookFilePath(wb.id, dir), dir };
    }
    throw new Error('Existing workbook requires versioned push');
  });
}

export async function writeWorkbookToDisk(
  workbook: Workbook,
  workbooksDir = getDefaultWorkbooksDir()
): Promise<{ filePath: string; dir: string }> {
  return withWorkbookWrite(workbook.id, workbooksDir, (_, commit) => commit(workbook));
}

async function persistWorkbook(workbook: Workbook, workbooksDir: string) {
  if (!workbook || typeof workbook.id !== 'string' || !Array.isArray(workbook.sheets)) {
    throw new Error('Invalid workbook data');
  }
  await fs.mkdir(workbooksDir, { recursive: true });
  const filePath = getWorkbookFilePath(workbook.id, workbooksDir);
  const tmpPath = `${filePath}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
  let writingTemp = true;
  try {
    await fs.writeFile(tmpPath, JSON.stringify(workbook, null, 2) + '\n', { encoding: 'utf-8', flag: 'wx' });
    writingTemp = false;
    await renameWorkbookWithRetry(tmpPath, filePath);
    summaryCache.delete(filePath);
  } catch (err) {
    if (!(writingTemp && (err as NodeJS.ErrnoException | null)?.code === 'EEXIST')) {
      await fs.unlink(tmpPath).catch(() => {});
    }
    throw err;
  }
  return { filePath, dir: workbooksDir };
}

export async function deleteWorkbookFromDisk(
  id: string,
  workbooksDir = getDefaultWorkbooksDir()
): Promise<boolean> {
  const file = getWorkbookFilePath(id, workbooksDir);
  return enqueueDiskTask(file, async () => {
    await fs.mkdir(workbooksDir, { recursive: true });
    // Publish the tombstone first: a crash between the two unlinks must not
    // allow a late request to recreate the workbook after a restart.
    try {
      await fs.writeFile(file + '.deleted', '', { flag: 'wx' });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    }
    for (const invalidate of deletionListeners) invalidate(id);
    let deleted = false;
    for (const target of [file, getLegacyWorkbookFilePath(id, workbooksDir)]) {
      summaryCache.delete(target);
      try {
        await fs.unlink(target);
        deleted = true;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      }
    }
    return deleted;
  });
}

export { MAX_WORKBOOK_PAYLOAD_BYTES };
const MAX_WORKBOOK_POST_BYTES = 25 * 1024 * 1024;

/** Structured 413 for an over-limit workbook-sized request body (history POST, workbooks PUT, bridge push). */
export class PayloadTooLargeError extends Error {
  readonly statusCode = 413;
  readonly code = 'PAYLOAD_TOO_LARGE';
  readonly maxBytes: number;

  constructor(maxBytes: number, subject = 'Workbook') {
    super(`${subject} payload exceeds limit (${Math.round(maxBytes / (1024 * 1024))}MB)`);
    this.name = 'PayloadTooLargeError';
    this.maxBytes = maxBytes;
  }
}

/**
 * Node closes a Connection: close socket on response finish, which can reset
 * an upload still in flight. Send a self-delimiting response immediately and
 * bound the lifetime of the paused socket without draining the rejected body.
 */
export function sendPayloadTooLarge(req: IncomingMessage, res: ServerResponse, err: PayloadTooLargeError): void {
  const body = JSON.stringify({ error: err.message, code: err.code, maxBytes: err.maxBytes });
  res.setHeader('Connection', 'close');
  res.statusCode = err.statusCode;
  const socket = res.socket;
  if (req.complete || !socket || socket.destroyed) {
    res.end(body);
    return;
  }

  req.pause();
  socket.pause();
  res.setHeader('Content-Length', Buffer.byteLength(body));
  res.write(body);
  // Leave headroom within the 100 ms budget for event-loop scheduling.
  // A fixed deadline cannot be extended by incoming bytes.
  const deadline = setTimeout(() => {
    res.end();
    // Do not let Node resume an unread request on finish or wait for a stalled peer.
    socket.destroy();
  }, 50);
  deadline.unref();
  res.once('close', () => clearTimeout(deadline));
}

/**
 * Reads one JSON request body under a hard byte limit (actual bytes on the wire, i.e. UTF-8 for JSON).
 * - Content-Length above the limit is rejected before anything is read.
 * - Otherwise every received chunk is counted, so chunked / unknown-length bodies are bounded too.
 * On overflow the request is paused rather than destroyed so the caller can still deliver the 413.
 * Nothing is written anywhere by this function; callers only persist after it resolves.
 */
export async function readBoundedJsonBody(
  req: IncomingMessage,
  maxBytes: number,
  subject = 'Workbook'
): Promise<unknown> {
  const contentLength = Number(req.headers?.['content-length']);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new PayloadTooLargeError(maxBytes, subject);
  }
  return new Promise<unknown>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    const cleanup = () => {
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('error', onError);
      req.off('aborted', onAborted);
    };
    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      req.pause?.();
      reject(err);
    };
    const onData = (chunk: Buffer | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        fail(new PayloadTooLargeError(maxBytes, subject));
        return;
      }
      chunks.push(buf);
    };
    const onEnd = () => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        const text = Buffer.concat(chunks).toString('utf-8').trim();
        resolve(text ? JSON.parse(text) : {});
      } catch (err) {
        reject(err);
      }
    };
    const onError = (err: Error) => fail(err);
    const onAborted = () => fail(new Error('Request aborted before the body was received'));
    req.on('data', onData);
    req.once('end', onEnd);
    req.once('error', onError);
    req.once('aborted', onAborted);
  });
}

async function readJsonBody(req: IncomingMessage, maxBytes?: number): Promise<unknown> {
  // Only PUT was expanded. The legacy POST alias and unload beacon retain their previous cap.
  const limit = req.method === 'PUT' ? MAX_WORKBOOK_PAYLOAD_BYTES : MAX_WORKBOOK_POST_BYTES;
  return readBoundedJsonBody(req, Math.min(maxBytes ?? limit, limit), 'Workbook');
}

export async function handleWorkbooksHttp(
  req: IncomingMessage,
  res: ServerResponse,
  getTrustedProxyOrigins?: TrustedProxyOrigins,
  options?: { maxBodyBytes?: number; workbooksDir?: string }
): Promise<boolean> {
  const reqUrl = req.url ?? '';
  if (!reqUrl.startsWith('/api/workbooks')) {
    return false;
  }

  if (!(await allowDataRequest(req, res, getTrustedProxyOrigins))) return true;
  const local = isDirectLoopbackRequest(req);

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  try {
    const parsedUrl = new URL(reqUrl, 'http://localhost');
    const pathname = parsedUrl.pathname;

    // 1. List all workbooks (or lightweight summaries when ?summary=1) on disk
    if (pathname === '/api/workbooks' && req.method === 'GET') {
      if (parsedUrl.searchParams.get('summary') === '1') {
        const data = await listWorkbookSummariesFromDisk(options?.workbooksDir, true);
        res.statusCode = 200;
        res.end(JSON.stringify(local ? data : { ...data, dir: null }));
        return true;
      }
      const data = await listWorkbooksFromDisk(options?.workbooksDir, true);
      res.statusCode = 200;
      res.end(JSON.stringify(local ? data : { ...data, dir: null }));
      return true;
    }

    // Legacy beacons may only create a never-before-seen workbook.
    if (pathname === '/api/workbooks/beacon' && req.method === 'POST') {
      const body = (await readJsonBody(req, options?.maxBodyBytes)) as Workbook;
      const saved = await saveUnversioned(body, true, options?.workbooksDir);
      res.statusCode = 200;
      res.end(JSON.stringify({ ok: true, ...(local ? saved : { dir: null, filePath: null }) }));
      return true;
    }

    // 3. Single workbook GET / PUT / DELETE by ID
    const match = pathname.match(/^\/api\/workbooks\/([^/]+)$/);
    if (match) {
      const id = decodeURIComponent(match[1]);

      if (req.method === 'GET') {
        const wb = await readWorkbookFromDisk(id, options?.workbooksDir, true);
        if (!wb) {
          res.statusCode = 404;
          res.end(JSON.stringify({ error: 'Workbook file not found' }));
          return true;
        }
        res.statusCode = 200;
        res.end(JSON.stringify({ workbook: wb }));
        return true;
      }

      if (req.method === 'PUT' || req.method === 'POST') {
        const body = (await readJsonBody(req, options?.maxBodyBytes)) as Workbook;
        const wb: Workbook = { ...body, id: body.id || id };
        if (wb.id !== id) throw new Error('Unexpected workbook ID');
        const saved = await saveUnversioned(wb, false, options?.workbooksDir);
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: true, ...(local ? saved : { dir: null, filePath: null }) }));
        return true;
      }

      if (req.method === 'DELETE') {
        await deleteWorkbookFromDisk(id, options?.workbooksDir);
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: true }));
        return true;
      }
    }

    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return true;
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      sendPayloadTooLarge(req, res, err);
      return true;
    }
    res.statusCode = req.method === 'GET' ? 503 : 422;
    res.end(JSON.stringify({ error: 'Failed to read or write disk workbook' }));
    return true;
  }
}
