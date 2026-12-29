import fs from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { allowDataRequest, type TrustedProxyOrigins } from './endpointPermissions.ts';
import { isDirectLoopbackRequest, isSafeContainedPath } from './requestSecurity.ts';
import type { Workbook } from '../src/core/types.ts';
import {
  computeWorkbookContentHash,
  countWorkbookLinks,
  countWorkbookTopics,
  type SnapshotTrigger,
  type WorkbookSnapshotMeta,
  type WorkbookSnapshotRecord,
} from '../src/core/versionHistory.ts';
import { resolveDataBaseDir } from './dataPaths.ts';
import {
  MAX_WORKBOOK_PAYLOAD_BYTES,
  PayloadTooLargeError,
  readBoundedJsonBody,
  sendPayloadTooLarge,
  sanitizeWorkbookId,
} from './workbooksHandler.ts';

export const MAX_AUTO_SNAPSHOTS_PER_WORKBOOK = 30;
/** Legacy limit, still used by the metadata PATCH route (tiny bodies). */
export const MAX_SNAPSHOT_PAYLOAD_BYTES = 25 * 1024 * 1024;
/** History POST carries one full workbook: uses the same request limit as workbook PUT. */
export const MAX_HISTORY_POST_PAYLOAD_BYTES = MAX_WORKBOOK_PAYLOAD_BYTES;
const DEDUP_WINDOW_MS = 5_000;

export class SnapshotPayloadTooLargeError extends PayloadTooLargeError {
  constructor(maxBytes: number) {
    super(maxBytes, 'Snapshot');
    this.name = 'SnapshotPayloadTooLargeError';
  }
}

export type HistoryIndexErrorCode =
  | 'HISTORY_INDEX_CORRUPT'
  | 'HISTORY_INDEX_MISSING'
  | 'HISTORY_INDEX_UNREADABLE'
  | 'HISTORY_RECORD_CORRUPT'
  | 'HISTORY_RECORD_UNREADABLE';

/**
 * Recognisable, recoverable history-storage failure. When it is thrown nothing was written:
 * the on-disk index was neither rebuilt nor overwritten; unrecognised records are left as found.
 */
export class HistoryIndexError extends Error {
  readonly statusCode = 500;
  readonly recoverable = true;
  readonly code: HistoryIndexErrorCode;

  constructor(code: HistoryIndexErrorCode, message: string) {
    super(message);
    this.name = 'HistoryIndexError';
    this.code = code;
  }
}

/**
 * A write failed AND the best-effort restore of the previous consistent state failed too.
 * Files on disk are therefore left inconsistent; `residualRisk` says so explicitly. Each file is
 * still written atomically on its own, but a multi-file update is NOT globally atomic.
 */
export class HistoryRollbackError extends Error {
  readonly statusCode = 500;
  readonly code = 'HISTORY_ROLLBACK_INCOMPLETE';
  readonly residualRisk = true;
  readonly rollbackCause: unknown;

  constructor(message: string, cause: unknown, rollbackCause: unknown) {
    super(message, { cause });
    this.name = 'HistoryRollbackError';
    this.rollbackCause = rollbackCause;
  }
}

function getErrnoCode(err: unknown): string | undefined {
  return (err as NodeJS.ErrnoException | null)?.code;
}

export function getDefaultHistoryBaseDir(): string {
  return path.join(resolveDataBaseDir(), 'history');
}

export function sanitizeSnapshotId(rawId: string): string {
  const cleaned = rawId.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleaned) {
    throw new Error('Invalid snapshot ID');
  }
  return cleaned;
}

export function getWorkbookHistoryDir(
  workbookId: string,
  historyBaseDir = getDefaultHistoryBaseDir()
): string {
  const safeWbId = sanitizeWorkbookId(workbookId);
  const full = path.resolve(historyBaseDir, safeWbId);
  if (!isSafeContainedPath(historyBaseDir, full)) {
    throw new Error('Invalid history directory path');
  }
  return full;
}

function getIndexFilePath(wbDir: string): string {
  return path.join(wbDir, 'index.json');
}

function getSnapshotFilePath(wbDir: string, snapshotId: string): string {
  const safeSnapId = sanitizeSnapshotId(snapshotId);
  const full = path.resolve(wbDir, `${safeSnapId}.snapshot.json`);
  if (!isSafeContainedPath(wbDir, full)) {
    throw new Error('Invalid snapshot file path');
  }
  return full;
}

// Per-workbook promise-chain lock. Serialises create / PATCH / DELETE / retention inside ONE process only;
// it is not a cross-process lock (two servers sharing one history dir are not protected).
const workbookHistoryLocks = new Map<string, Promise<void>>();

function getWorkbookLockKey(wbDir: string): string {
  return process.platform === 'win32' ? wbDir.toLowerCase() : wbDir;
}

async function withWorkbookHistoryLock<T>(
  wbDir: string,
  fn: () => Promise<T>
): Promise<T> {
  const key = getWorkbookLockKey(wbDir);
  const prev = workbookHistoryLocks.get(key) ?? Promise.resolve();

  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });

  const tail = prev.then(() => current);
  workbookHistoryLocks.set(key, tail);

  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (workbookHistoryLocks.get(key) === tail) {
      workbookHistoryLocks.delete(key);
    }
  }
}

const TRANSIENT_RENAME_ERRORS = new Set(['EPERM', 'EBUSY', 'EACCES']);
const RENAME_RETRY_MAX_ATTEMPTS = 5;

async function renameWithRetry(tmpPath: string, targetPath: string): Promise<void> {
  for (let attempt = 0; attempt < RENAME_RETRY_MAX_ATTEMPTS; attempt++) {
    try {
      await fs.rename(tmpPath, targetPath);
      return;
    } catch (err) {
      const code = getErrnoCode(err);
      if (code && TRANSIENT_RENAME_ERRORS.has(code) && attempt < RENAME_RETRY_MAX_ATTEMPTS - 1) {
        await new Promise((r) => setTimeout(r, 30 * 2 ** attempt));
        continue;
      }
      // Permanent failure: the original target file is untouched; drop our own temp file.
      await fs.unlink(tmpPath).catch(() => {});
      throw err;
    }
  }
}

async function writeAtomicText(filePath: string, text: string): Promise<void> {
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  try {
    await fs.writeFile(tmpPath, text, { encoding: 'utf-8', flag: 'wx' });
  } catch (err) {
    if (getErrnoCode(err) !== 'EEXIST') await fs.unlink(tmpPath).catch(() => {});
    throw err;
  }
  await renameWithRetry(tmpPath, filePath);
}

async function writeAtomicJson(filePath: string, data: unknown, compact = false): Promise<number> {
  const text = compact ? JSON.stringify(data) : JSON.stringify(data, null, 2) + '\n';
  await writeAtomicText(filePath, text);
  return Buffer.byteLength(text, 'utf-8');
}

/** Raw text of one snapshot record; null only when the file does not exist. */
async function readSnapshotRecordText(recordPath: string): Promise<string | null> {
  try {
    return await fs.readFile(recordPath, 'utf-8');
  } catch (err) {
    if (getErrnoCode(err) === 'ENOENT') return null;
    throw new HistoryIndexError('HISTORY_RECORD_UNREADABLE', 'Snapshot record file could not be read');
  }
}

function parseSnapshotRecordText(text: string): WorkbookSnapshotRecord {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    throw new HistoryIndexError('HISTORY_RECORD_CORRUPT', 'Snapshot record file is corrupted');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new HistoryIndexError('HISTORY_RECORD_CORRUPT', 'Snapshot record file is corrupted');
  }
  return parsed as WorkbookSnapshotRecord;
}

/**
 * After a failed commit (the index write), remove only the record file that THIS call created.
 * It is identified by its unique path and was never referenced by any index, so nothing of
 * anyone else's is touched. Pruned files are never deleted before the index commit succeeds.
 */
async function discardUncommittedRecord(recordPath: string, cause: unknown): Promise<void> {
  try {
    await fs.unlink(recordPath);
  } catch (unlinkErr) {
    if (getErrnoCode(unlinkErr) === 'ENOENT') return;
    throw new HistoryRollbackError(
      'History index could not be written and the new snapshot file could not be removed. ' +
        'It is left on disk unindexed, so history writes will report HISTORY_INDEX_MISSING until it is removed.',
      cause,
      unlinkErr
    );
  }
}

function parseIndex(raw: string): WorkbookSnapshotMeta[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new HistoryIndexError('HISTORY_INDEX_CORRUPT', 'History index file is corrupted');
  }
  if (
    !Array.isArray(parsed) ||
    parsed.some((item) => !item || typeof item !== 'object' || typeof (item as { id?: unknown }).id !== 'string')
  ) {
    // Unrecognised records are never dropped or rebuilt: refuse and leave the file as found.
    throw new HistoryIndexError('HISTORY_INDEX_CORRUPT', 'History index file is corrupted');
  }
  return (parsed as WorkbookSnapshotMeta[]).sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * Only a confirmed brand-new state (no directory yet, or an empty directory) yields [].
 * A missing index next to any existing content, an unreadable index or an unreadable directory
 * throws HistoryIndexError so callers never overwrite on top of an unknown state.
 */
async function readIndex(wbDir: string): Promise<WorkbookSnapshotMeta[]> {
  let raw: string;
  try {
    raw = await fs.readFile(getIndexFilePath(wbDir), 'utf-8');
  } catch (err) {
    if (getErrnoCode(err) !== 'ENOENT') {
      throw new HistoryIndexError('HISTORY_INDEX_UNREADABLE', 'History index file could not be read');
    }
    let entries: string[];
    try {
      entries = await fs.readdir(wbDir);
    } catch (dirErr) {
      if (getErrnoCode(dirErr) === 'ENOENT') return [];
      throw new HistoryIndexError('HISTORY_INDEX_UNREADABLE', 'History directory could not be read');
    }
    if (entries.length > 0) {
      throw new HistoryIndexError(
        'HISTORY_INDEX_MISSING',
        'History index file is missing but history files already exist'
      );
    }
    return [];
  }
  return parseIndex(raw);
}

export async function listSnapshotsFromDisk(
  workbookId: string,
  historyBaseDir = getDefaultHistoryBaseDir()
): Promise<{ dir: string; snapshots: WorkbookSnapshotMeta[] }> {
  let wbDir = '';
  try {
    wbDir = getWorkbookHistoryDir(workbookId, historyBaseDir);
    // Read under the same lock so a list never observes another in-flight write of this workbook.
    const snapshots = await withWorkbookHistoryLock(wbDir, () => readIndex(wbDir));
    return { dir: wbDir, snapshots };
  } catch (err) {
    if (err instanceof HistoryIndexError) throw err;
    return { dir: wbDir, snapshots: [] };
  }
}

class SnapshotKeyConflict extends Error {}

// A key is scoped to one workbook. Keep the existing index and snapshot file format.
const OPERATION_KEY = /^[a-f0-9]{32}$/;

export async function createSnapshotOnDisk(
  params: {
    workbook: Workbook;
    trigger: SnapshotTrigger;
    label: string;
    pinned?: boolean;
    maxAutoSnapshots?: number;
    idempotencyKey?: string;
  },
  historyBaseDir = getDefaultHistoryBaseDir()
): Promise<{
  skipped: boolean;
  meta: WorkbookSnapshotMeta;
  snapshots: WorkbookSnapshotMeta[];
  dir: string;
}> {
  const { workbook, trigger, label } = params;
  if (!workbook || typeof workbook.id !== 'string' || !Array.isArray(workbook.sheets)) {
    throw new Error('Invalid workbook data; unable to create snapshot');
  }
  const key = params.idempotencyKey;
  if (key !== undefined && !OPERATION_KEY.test(key)) throw new Error('Invalid snapshot operation key');

  const wbDir = getWorkbookHistoryDir(workbook.id, historyBaseDir);
  return withWorkbookHistoryLock(wbDir, async () => {
    await fs.mkdir(wbDir, { recursive: true });

    const existing = await readIndex(wbDir);
    const pinned = params.pinned ?? trigger === 'manual';
    const snapshotLabel = label.trim() || (trigger === 'manual' ? 'Manual Milestone' : 'Auto Safety Backup');
    const operationId = key && `snap_op_${key}`;
    if (operationId) {
      // Check under the same lock as creation, including after a server restart.
      // Never overwrite an orphan or use a content hash alone to identify a retry.
      const prior = existing.find((item) => item.id === operationId);
      const raw = await readSnapshotRecordText(getSnapshotFilePath(wbDir, operationId));
      if (prior || raw !== null) {
        if (!prior || raw === null) throw new SnapshotKeyConflict();
        const record = parseSnapshotRecordText(raw);
        if (
          prior.workbookId !== workbook.id || prior.trigger !== trigger ||
          prior.label !== snapshotLabel || prior.pinned !== pinned ||
          record.meta?.id !== prior.id || record.meta.workbookId !== workbook.id ||
          !isDeepStrictEqual(record.workbook, workbook)
        ) throw new SnapshotKeyConflict();
        return { skipped: false, meta: prior, snapshots: existing, dir: wbDir };
      }
    }
    const contentHash = computeWorkbookContentHash(workbook);
    const now = Date.now();
    const latest = existing[0];

    // Avoid duplicate auto-interval snapshots when workbook content hasn't changed at all
    if (trigger === 'auto-interval' && latest && latest.contentHash === contentHash) {
      return { skipped: true, meta: latest, snapshots: existing, dir: wbDir };
    }

    // Avoid burst-duplicate pre-agent/pre-mcp backups within 5s for identical state
    if (
      (trigger === 'pre-agent' || trigger === 'pre-mcp') &&
      latest &&
      latest.trigger === trigger &&
      latest.contentHash === contentHash &&
      now - latest.createdAt < DEDUP_WINDOW_MS
    ) {
      return { skipped: true, meta: latest, snapshots: existing, dir: wbDir };
    }

    const snapshotId = operationId || `snap_${now}_${Math.random().toString(36).slice(2, 8)}`;

    const meta: WorkbookSnapshotMeta = {
      id: snapshotId,
      workbookId: workbook.id,
      workbookName: workbook.name,
      createdAt: now,
      trigger,
      label: snapshotLabel,
      pinned,
      sheetCount: workbook.sheets.length,
      topicCount: countWorkbookTopics(workbook),
      linkCount: countWorkbookLinks(workbook),
      sizeBytes: 0,
      contentHash,
    };

    const record: WorkbookSnapshotRecord = { meta, workbook };
    const snapPath = getSnapshotFilePath(wbDir, snapshotId);
    meta.sizeBytes = await writeAtomicJson(snapPath, record, true);

    // Merge & apply rolling retention on unpinned auto snapshots (pinned milestones are NEVER pruned)
    const limit = Math.max(1, params.maxAutoSnapshots ?? MAX_AUTO_SNAPSHOTS_PER_WORKBOOK);
    const nextList = [meta, ...existing];
    let autoCount = 0;
    const kept: WorkbookSnapshotMeta[] = [];
    const pruned: WorkbookSnapshotMeta[] = [];

    for (const item of nextList) {
      if (item.pinned) {
        kept.push(item);
      } else {
        autoCount++;
        if (autoCount <= limit) {
          kept.push(item);
        } else {
          pruned.push(item);
        }
      }
    }

    // Commit order: record first, index last. Pruning happens only after the index commit.
    try {
      await writeAtomicJson(getIndexFilePath(wbDir), kept);
    } catch (indexErr) {
      await discardUncommittedRecord(snapPath, indexErr);
      throw indexErr;
    }

    // Best-effort cleanup of pruned snapshot files
    await Promise.all(
      pruned.map(async (old) => {
        try {
          await fs.unlink(getSnapshotFilePath(wbDir, old.id));
        } catch {
          // ignore missing file
        }
      })
    );

    return { skipped: false, meta, snapshots: kept, dir: wbDir };
  });
}

export async function readSnapshotFromDisk(
  workbookId: string,
  snapshotId: string,
  historyBaseDir = getDefaultHistoryBaseDir()
): Promise<WorkbookSnapshotRecord | null> {
  try {
    const wbDir = getWorkbookHistoryDir(workbookId, historyBaseDir);
    const snapPath = getSnapshotFilePath(wbDir, snapshotId);
    const raw = await fs.readFile(snapPath, 'utf-8');
    return JSON.parse(raw) as WorkbookSnapshotRecord;
  } catch {
    return null;
  }
}

export async function updateSnapshotMetaOnDisk(
  workbookId: string,
  snapshotId: string,
  patch: { pinned?: boolean; label?: string },
  historyBaseDir = getDefaultHistoryBaseDir()
): Promise<{ meta: WorkbookSnapshotMeta; snapshots: WorkbookSnapshotMeta[] } | null> {
  const wbDir = getWorkbookHistoryDir(workbookId, historyBaseDir);
  return withWorkbookHistoryLock(wbDir, async () => {
    const list = await readIndex(wbDir);
    const idx = list.findIndex((s) => s.id === snapshotId);
    if (idx < 0) return null;

    const updated: WorkbookSnapshotMeta = {
      ...list[idx],
      ...(typeof patch.pinned === 'boolean' ? { pinned: patch.pinned } : {}),
      ...(typeof patch.label === 'string' && patch.label.trim()
        ? { label: patch.label.trim() }
        : {}),
    };

    const nextList = list.map((item, i) => (i === idx ? updated : item));

    // Commit order: record first, index last (the index write is the commit point). If the index
    // write fails, the exact previous record text is restored. A missing record file keeps the
    // index-only behaviour; an unreadable or corrupt one refuses the update before anything is written.
    const recordPath = getSnapshotFilePath(wbDir, snapshotId);
    const previousRecordText = await readSnapshotRecordText(recordPath);

    if (previousRecordText === null) {
      await writeAtomicJson(getIndexFilePath(wbDir), nextList);
    } else {
      const record = parseSnapshotRecordText(previousRecordText);
      record.meta = updated;
      await writeAtomicJson(recordPath, record, true);
      try {
        await writeAtomicJson(getIndexFilePath(wbDir), nextList);
      } catch (indexErr) {
        try {
          await writeAtomicText(recordPath, previousRecordText);
        } catch (rollbackErr) {
          throw new HistoryRollbackError(
            'History index could not be written and the previous snapshot record could not be restored. ' +
              'The snapshot record now holds metadata that the history index does not list.',
            indexErr,
            rollbackErr
          );
        }
        throw indexErr;
      }
    }

    return { meta: updated, snapshots: nextList };
  });
}

export async function deleteSnapshotFromDisk(
  workbookId: string,
  snapshotId: string,
  historyBaseDir = getDefaultHistoryBaseDir()
): Promise<{ snapshots: WorkbookSnapshotMeta[] }> {
  const wbDir = getWorkbookHistoryDir(workbookId, historyBaseDir);
  return withWorkbookHistoryLock(wbDir, async () => {
    const list = await readIndex(wbDir);
    const nextList = list.filter((s) => s.id !== snapshotId);
    await fs.mkdir(wbDir, { recursive: true });
    await writeAtomicJson(getIndexFilePath(wbDir), nextList);
    try {
      await fs.unlink(getSnapshotFilePath(wbDir, snapshotId));
    } catch {
      // ignore if file was already gone
    }
    return { snapshots: nextList };
  });
}

async function readJsonBody(
  req: IncomingMessage,
  maxBytes = MAX_SNAPSHOT_PAYLOAD_BYTES
): Promise<Record<string, unknown>> {
  return (await readBoundedJsonBody(req, maxBytes, 'Snapshot')) as Record<string, unknown>;
}

export async function handleHistoryHttp(
  req: IncomingMessage,
  res: ServerResponse,
  getTrustedProxyOrigins?: TrustedProxyOrigins,
  options?: { maxBodyBytes?: number; historyBaseDir?: string }
): Promise<boolean> {
  const reqUrl = req.url ?? '';
  if (!reqUrl.startsWith('/api/history/')) {
    return false;
  }

  if (!(await allowDataRequest(req, res, getTrustedProxyOrigins))) return true;
  const local = isDirectLoopbackRequest(req);

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  try {
    const parsedUrl = new URL(reqUrl, 'http://localhost');
    const pathname = parsedUrl.pathname;

    // 1. /api/history/:workbookId (GET list, POST create)
    const listMatch = pathname.match(/^\/api\/history\/([^/]+)$/);
    if (listMatch) {
      const workbookId = decodeURIComponent(listMatch[1]);

      if (req.method === 'GET') {
        const result = await listSnapshotsFromDisk(workbookId, options?.historyBaseDir);
        res.statusCode = 200;
        res.end(JSON.stringify(local ? result : { ...result, dir: null }));
        return true;
      }

      if (req.method === 'POST') {
        const key = req.headers['idempotency-key'];
        if (key !== undefined && (typeof key !== 'string' || !OPERATION_KEY.test(key))) {
          res.statusCode = 400;
          res.end(JSON.stringify({ code: 'INVALID_IDEMPOTENCY_KEY', error: 'Invalid snapshot operation key' }));
          return true;
        }
        const body = await readJsonBody(req, options?.maxBodyBytes ?? MAX_HISTORY_POST_PAYLOAD_BYTES);
        const workbook = body.workbook as Workbook | undefined;
        const trigger = (body.trigger as SnapshotTrigger | undefined) ?? 'manual';
        const label = String(body.label ?? '');
        const pinned = typeof body.pinned === 'boolean' ? body.pinned : undefined;
        if (!workbook) {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: 'Missing workbook data' }));
          return true;
        }
        if (workbook.id != null && workbook.id !== '' && workbook.id !== workbookId) {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: 'Workbook ID does not match the request' }));
          return true;
        }
        const created = await createSnapshotOnDisk(
          {
            workbook: { ...workbook, id: workbookId },
            trigger,
            label,
            pinned,
            idempotencyKey: key,
          },
          options?.historyBaseDir
        );
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: true, ...created, dir: local ? created.dir : null }));
        return true;
      }
    }

    // 2. /api/history/:workbookId/:snapshotId (GET full, PATCH pin/rename, DELETE)
    const itemMatch = pathname.match(/^\/api\/history\/([^/]+)\/([^/]+)$/);
    if (itemMatch) {
      const workbookId = decodeURIComponent(itemMatch[1]);
      const snapshotId = decodeURIComponent(itemMatch[2]);

      if (req.method === 'GET') {
        const snapshot = await readSnapshotFromDisk(workbookId, snapshotId, options?.historyBaseDir);
        if (!snapshot) {
          res.statusCode = 404;
          res.end(JSON.stringify({ error: 'History snapshot not found' }));
          return true;
        }
        res.statusCode = 200;
        res.end(JSON.stringify({ snapshot }));
        return true;
      }

      if (req.method === 'PATCH') {
        const body = await readJsonBody(req);
        const updated = await updateSnapshotMetaOnDisk(workbookId, snapshotId, {
          pinned: typeof body.pinned === 'boolean' ? body.pinned : undefined,
          label: typeof body.label === 'string' ? body.label : undefined,
        });
        if (!updated) {
          res.statusCode = 404;
          res.end(JSON.stringify({ error: 'History snapshot not found' }));
          return true;
        }
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: true, ...updated }));
        return true;
      }

      if (req.method === 'DELETE') {
        const result = await deleteSnapshotFromDisk(workbookId, snapshotId);
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: true, ...result }));
        return true;
      }
    }

    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return true;
  } catch (err) {
    // Base class on purpose: the shared bounded reader throws PayloadTooLargeError (subject "Snapshot").
    if (err instanceof PayloadTooLargeError) {
      sendPayloadTooLarge(req, res, err);
      return true;
    }
    if (err instanceof HistoryIndexError) {
      res.statusCode = err.statusCode;
      res.end(
        JSON.stringify({
          error: err.message,
          code: err.code,
          recoverable: err.recoverable,
        })
      );
      return true;
    }
    if (err instanceof HistoryRollbackError) {
      res.statusCode = err.statusCode;
      res.end(
        JSON.stringify({
          error: err.message,
          code: err.code,
          residualRisk: err.residualRisk,
        })
      );
      return true;
    }
    if (err instanceof SnapshotKeyConflict) {
      res.statusCode = 409;
      res.end(JSON.stringify({ code: 'SNAPSHOT_KEY_CONFLICT', error: 'Snapshot operation key conflict' }));
      return true;
    }
    res.statusCode = 422;
    res.end(JSON.stringify({ error: 'Version history operation failed' }));
    return true;
  }
}
