import { openDB, type IDBPDatabase } from 'idb';
import { boundedOpen, fetchJsonWithTimeout as fetchWithTimeout, withDeadline, type JsonReply } from './storage';
import { exceedsUtf8Limit, MAX_WORKBOOK_PAYLOAD_BYTES } from '../core/workbookPayload';
import type { Workbook } from '../core/types';
import { t } from '../i18n/messages';
import {
  computeWorkbookContentHash,
  countWorkbookLinks,
  countWorkbookTopics,
  type SnapshotTrigger,
  type WorkbookSnapshotMeta,
  type WorkbookSnapshotRecord,
} from '../core/versionHistory';

const HISTORY_DB_NAME = 'jotbrink-history-db';
const HISTORY_STORE = 'kv';
const IDB_INDEX_PREFIX = 'jotbrink:history:index:';
const IDB_SNAP_PREFIX = 'jotbrink:history:snap:';
const MAX_IDB_AUTO_SNAPSHOTS = 30;
export const HISTORY_CREATE_TIMEOUT_MS = 15_000;
export const HISTORY_READ_TIMEOUT_MS = 10_000;

export class HistoryApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly maxBytes?: number;

  constructor(
    message: string,
    options: { status: number; code?: string; maxBytes?: number }
  ) {
    super(message);
    this.name = 'HistoryApiError';
    this.status = options.status;
    this.code = options.code;
    this.maxBytes = options.maxBytes;
  }
}

async function historyApiErrorFromResponse(res: JsonReply): Promise<HistoryApiError> {
  let message =
    res.status === 403 ? 'Permission denied (403)' : `History API request failed (HTTP ${res.status})`;
  let code: string | undefined;
  let maxBytes: number | undefined;
  try {
    const body = (await res.json()) as {
      error?: unknown;
      code?: unknown;
      maxBytes?: unknown;
    };
    if (typeof body?.error === 'string' && body.error.trim()) message = body.error.trim();
    if (typeof body?.code === 'string' && body.code.trim()) code = body.code.trim();
    if (typeof body?.maxBytes === 'number' && Number.isFinite(body.maxBytes)) {
      maxBytes = body.maxBytes;
    }
  } catch {
    // Keep the HTTP-specific default when the error body is empty or malformed.
  }
  if (!code && (res.status === 413 || /exceeds limit/i.test(message))) {
    code = 'PAYLOAD_TOO_LARGE';
  }
  return new HistoryApiError(message, { status: res.status, code, maxBytes });
}

export type HistorySnapshotSource = 'disk' | 'local' | 'both';

export interface MergedSnapshotList {
  snapshots: WorkbookSnapshotMeta[];
  sources: Record<string, HistorySnapshotSource>;
  conflicts: string[];
}

export interface ListWorkbookSnapshotsResult {
  dir: string | null;
  snapshots: WorkbookSnapshotMeta[];
  diskBacked: boolean;
  diskError?: string;
  localError?: string;
  incomplete: boolean;
  sources: Record<string, HistorySnapshotSource>;
  conflicts: string[];
}

function snapshotMetaSignature(meta: WorkbookSnapshotMeta): string {
  return JSON.stringify([
    meta.id,
    meta.workbookId,
    meta.workbookName ?? null,
    meta.createdAt,
    meta.trigger,
    meta.label,
    meta.pinned ?? null,
    meta.sheetCount ?? null,
    meta.topicCount ?? null,
    meta.linkCount ?? null,
    meta.sizeBytes ?? null,
    meta.contentHash ?? null,
  ]);
}

function canonicalSnapshotValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalSnapshotValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>)
        .sort()
        .map((key) => [key, canonicalSnapshotValue((value as Record<string, unknown>)[key])])
    );
  }
  return value;
}

/**
 * Merge disk and IndexedDB snapshot indexes by snapshot id (client/UI only; stored
 * formats are unchanged). Same id + same meta deduplicates to one `both` entry;
 * different ids are always kept (even with identical contentHash); same id with
 * differing meta is reported in `conflicts` and excluded from actionable snapshots;
 * neither side is silently selected for loading, mutation, or restore.
 */
export function mergeWorkbookSnapshotLists(
  diskSnapshots: WorkbookSnapshotMeta[],
  localSnapshots: WorkbookSnapshotMeta[]
): MergedSnapshotList {
  const byId = new Map<string, { disk?: WorkbookSnapshotMeta; local?: WorkbookSnapshotMeta }>();
  for (const meta of diskSnapshots) {
    const entry = byId.get(meta.id) ?? {};
    entry.disk = meta;
    byId.set(meta.id, entry);
  }
  for (const meta of localSnapshots) {
    const entry = byId.get(meta.id) ?? {};
    entry.local = meta;
    byId.set(meta.id, entry);
  }

  const snapshots: WorkbookSnapshotMeta[] = [];
  const sources: Record<string, HistorySnapshotSource> = {};
  const conflicts: string[] = [];
  for (const [id, entry] of byId) {
    if (
      entry.disk &&
      entry.local &&
      snapshotMetaSignature(entry.disk) !== snapshotMetaSignature(entry.local)
    ) {
      conflicts.push(id);
      continue;
    }
    snapshots.push(entry.disk ?? entry.local!);
    sources[id] = entry.disk && entry.local ? 'both' : entry.disk ? 'disk' : 'local';
  }
  snapshots.sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
  conflicts.sort();
  return { snapshots, sources, conflicts };
}

function unconfirmedSnapshotResult(status: number, message: string): HistoryApiError {
  return new HistoryApiError(message, { status, code: 'SNAPSHOT_RESULT_UNKNOWN' });
}

function isSnapshotMeta(value: unknown): value is WorkbookSnapshotMeta {
  if (!value || typeof value !== 'object') return false;
  const meta = value as Partial<WorkbookSnapshotMeta>;
  return (
    typeof meta.id === 'string' &&
    typeof meta.workbookId === 'string' &&
    typeof meta.label === 'string' &&
    typeof meta.createdAt === 'number'
  );
}

let historyDbPromise: Promise<IDBPDatabase> | null = null;

function getHistoryDb(ms = HISTORY_IDB_TRANSACTION_TIMEOUT_MS): Promise<IDBPDatabase> | null {
  if (typeof indexedDB === 'undefined') return null;
  if (!historyDbPromise) {
    historyDbPromise = boundedOpen(openDB(HISTORY_DB_NAME, 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(HISTORY_STORE)) {
          db.createObjectStore(HISTORY_STORE);
        }
      },
    }), ms).catch((err) => {
      historyDbPromise = null;
      throw err;
    });
  }
  return historyDbPromise;
}

async function kvGet<T>(key: string, ms = HISTORY_IDB_TRANSACTION_TIMEOUT_MS): Promise<T | undefined> {
  const db = await getHistoryDb(ms);
  if (!db) return undefined;
  return await withDeadline(db.get(HISTORY_STORE, key), ms, 'IndexedDB history read timed out') as T | undefined;
}

const HISTORY_IDB_TRANSACTION_TIMEOUT_MS = 8_000;

interface HistoryWriteStore {
  get(key: string): Promise<unknown>;
  put(value: unknown, key: string): Promise<unknown>;
  delete(key: string): Promise<void>;
}

function parseIdbIndex(value: unknown, workbookId: string): WorkbookSnapshotMeta[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new Error(`Invalid IndexedDB history index for workbook ${workbookId}`);
  }
  for (const item of value) {
    if (!isSnapshotMeta(item) || item.workbookId !== workbookId) {
      throw new Error(`Invalid IndexedDB history index entry for workbook ${workbookId}`);
    }
  }
  return (value as WorkbookSnapshotMeta[]).slice().sort((a, b) => b.createdAt - a.createdAt);
}

async function readIdbIndex(workbookId: string, ms: number): Promise<WorkbookSnapshotMeta[]> {
  // IndexedDB read errors must propagate: they are never treated as an empty list.
  if (typeof indexedDB === 'undefined') return [];
  return parseIdbIndex(await kvGet<unknown>(`${IDB_INDEX_PREFIX}${workbookId}`, ms), workbookId);
}

async function runHistoryWriteTransaction<T>(
  workbookId: string,
  operation: (store: HistoryWriteStore) => Promise<T>,
  ms = HISTORY_IDB_TRANSACTION_TIMEOUT_MS
): Promise<T> {
  const db = await getHistoryDb(ms);
  if (!db) throw new Error('IndexedDB is unavailable; snapshot was not saved locally');
  const tx = db.transaction(HISTORY_STORE, 'readwrite');
  // Observe native transaction rejection even if a request stalls before tx.done.
  if ('onabort' in tx) void tx.done.catch(() => {});
  const work = (async () => {
    const result = await operation(tx.objectStore(HISTORY_STORE));
    await tx.done;
    return result;
  })();
  try {
    return await withDeadline(work, ms, `IndexedDB history transaction timed out for workbook ${workbookId}`);
  } catch (err) {
    try { tx.abort(); } catch { /* already settled */ }
    // No second, unbounded wait if abort itself never settles the transaction.
    void tx.done.catch(() => {});
    throw err;
  }
}

async function createSnapshotInIdb(params: {
  workbook: Workbook;
  trigger: SnapshotTrigger;
  label: string;
  pinned?: boolean;
  timeoutMs?: number;
}): Promise<{
  skipped: boolean;
  meta: WorkbookSnapshotMeta;
  snapshots: WorkbookSnapshotMeta[];
  dir: string | null;
  diskBacked: boolean;
}> {
  const { workbook, trigger, label } = params;
  return runHistoryWriteTransaction(workbook.id, async (store) => {
    const existing = parseIdbIndex(
      await store.get(`${IDB_INDEX_PREFIX}${workbook.id}`),
      workbook.id
    );
    const contentHash = computeWorkbookContentHash(workbook);
    const now = Date.now();
    const latest = existing[0];

    if (trigger === 'auto-interval' && latest && latest.contentHash === contentHash) {
      return { skipped: true, meta: latest, snapshots: existing, dir: null, diskBacked: false };
    }

    const snapId = `snap_${now}_${Math.random().toString(36).slice(2, 8)}`;
    const serialized = JSON.stringify(workbook);
    const meta: WorkbookSnapshotMeta = {
      id: snapId,
      workbookId: workbook.id,
      workbookName: workbook.name,
      createdAt: now,
      trigger,
      label:
        label.trim() ||
        (trigger === 'manual' ? t('history.fallback.manual') : t('history.fallback.auto')),
      pinned: params.pinned ?? trigger === 'manual',
      sheetCount: workbook.sheets.length,
      topicCount: countWorkbookTopics(workbook),
      linkCount: countWorkbookLinks(workbook),
      sizeBytes: serialized.length,
      contentHash,
    };

    const record: WorkbookSnapshotRecord = { meta, workbook };
    const nextList = [meta, ...existing];
    let autoCount = 0;
    const kept: WorkbookSnapshotMeta[] = [];
    const pruned: WorkbookSnapshotMeta[] = [];
    for (const item of nextList) {
      if (item.pinned) {
        kept.push(item);
      } else {
        autoCount++;
        if (autoCount <= MAX_IDB_AUTO_SNAPSHOTS) kept.push(item);
        else pruned.push(item);
      }
    }

    await store.put(record, `${IDB_SNAP_PREFIX}${workbook.id}:${snapId}`);
    await store.put(kept, `${IDB_INDEX_PREFIX}${workbook.id}`);
    for (const old of pruned) {
      await store.delete(`${IDB_SNAP_PREFIX}${workbook.id}:${old.id}`);
    }

    return { skipped: false, meta, snapshots: kept, dir: null, diskBacked: false };
  }, Math.min(params.timeoutMs ?? HISTORY_IDB_TRANSACTION_TIMEOUT_MS, HISTORY_IDB_TRANSACTION_TIMEOUT_MS));
}

export async function listWorkbookSnapshots(
  workbookId: string,
  options?: { timeoutMs?: number }
): Promise<ListWorkbookSnapshotsResult> {
  const timeoutMs = options?.timeoutMs ?? HISTORY_READ_TIMEOUT_MS;

  // Always attempt the disk API, whether it succeeds or fails.
  let diskSnapshots: WorkbookSnapshotMeta[] = [];
  let dir: string | null = null;
  let diskBacked = false;
  let diskError: string | undefined;
  if (typeof fetch !== 'undefined') {
    try {
      const res = await fetchWithTimeout(
        `/api/history/${encodeURIComponent(workbookId)}`,
        { cache: 'no-store' },
        timeoutMs
      );
      if (res.ok) {
        let data: unknown;
        try {
          data = await res.json();
        } catch (err) {
          diskError =
            err instanceof Error && err.message
              ? err.message
              : 'History API returned invalid JSON';
        }
        if (!diskError) {
          const result = data as { dir?: unknown; snapshots?: unknown };
          if (
            !data ||
            typeof data !== 'object' ||
            !Array.isArray(result.snapshots) ||
            !result.snapshots.every(
              (s) => isSnapshotMeta(s) && s.workbookId === workbookId
            )
          ) {
            diskError = 'History API returned an invalid snapshot list';
          } else {
            diskSnapshots = result.snapshots as WorkbookSnapshotMeta[];
            dir = typeof result.dir === 'string' ? result.dir : null;
            diskBacked = true;
          }
        }
      } else {
        let detail = '';
        try {
          const errBody = (await res.json()) as { error?: unknown };
          if (typeof errBody?.error === 'string' && errBody.error.trim()) {
            detail = errBody.error.trim();
          }
        } catch {
          // Non-JSON error body
        }
        diskError = detail ? `HTTP ${res.status}: ${detail}` : `HTTP ${res.status}`;
      }
    } catch (err) {
      diskError =
        err instanceof DOMException && ['AbortError', 'TimeoutError'].includes(err.name)
          ? `History list request timed out after ${timeoutMs}ms`
          : err instanceof Error && err.message
            ? err.message
            : 'Network error';
    }
  }

  // Always attempt IndexedDB too: a successful (even empty) disk response must
  // never hide browser-only snapshots, and creation can leave entries in either store.
  let localSnapshots: WorkbookSnapshotMeta[] = [];
  let localError: string | undefined;
  if (typeof indexedDB !== 'undefined') {
    try {
      localSnapshots = await readIdbIndex(workbookId, Math.min(timeoutMs, HISTORY_IDB_TRANSACTION_TIMEOUT_MS));
    } catch (err) {
      localError = err instanceof Error && err.message ? err.message : 'IndexedDB history read failed';
    }
  }

  const merged = mergeWorkbookSnapshotLists(diskSnapshots, localSnapshots);
  return {
    dir: diskBacked ? dir : null,
    snapshots: merged.snapshots,
    diskBacked,
    ...(diskError ? { diskError } : {}),
    ...(localError ? { localError } : {}),
    incomplete: Boolean(diskError || localError) || merged.conflicts.length > 0,
    sources: merged.sources,
    conflicts: merged.conflicts,
  };
}

// Action identity comes from the original dispatch, never the label or content hash.
// Keep only the exact wire body, not a second tree of cloned nodes and pictures.
const RETRY_WINDOW_MS = 10 * 60_000;
// A valid UTF-8 request always fits this many UTF-16 code units. Retain at
// least one full-size request, sharing the same budget across all retries.
const MAX_RETRY_CHARS = MAX_WORKBOOK_PAYLOAD_BYTES;
const MAX_RETRIES = 8;
interface SnapshotPost {
  workbookId: string;
  key: string;
  label: string;
  body: string;
  timeoutMs: number;
}
interface RetryEntry extends SnapshotPost {
  expiresAt: number;
  busy: boolean;
  timer: ReturnType<typeof setTimeout>;
}
const creating = new Map<string, string>();
const retries = new Map<string, RetryEntry>();
const listeners = new Set<() => void>();
let retryRows: Array<Pick<RetryEntry, 'workbookId' | 'key' | 'label' | 'expiresAt' | 'busy'>> = [];

function publishRetries() {
  retryRows = Array.from(retries.values(), ({ workbookId, key, label, expiresAt, busy }) =>
    ({ workbookId, key, label, expiresAt, busy }));
  listeners.forEach((notify) => notify());
}

function forgetRetry(key: string) {
  const entry = retries.get(key);
  if (!entry) return;
  clearTimeout(entry.timer);
  retries.delete(key);
  publishRetries();
}

function rememberRetry(post: SnapshotPost) {
  if (post.body.length > MAX_RETRY_CHARS) return;
  let chars = post.body.length;
  for (const entry of retries.values()) chars += entry.body.length;
  for (const entry of retries.values()) {
    if (chars <= MAX_RETRY_CHARS && retries.size < MAX_RETRIES) break;
    if (entry.busy) continue;
    chars -= entry.body.length;
    forgetRetry(entry.key);
  }
  if (chars > MAX_RETRY_CHARS || retries.size >= MAX_RETRIES) return;
  const key = post.key;
  const timer = setTimeout(() => forgetRetry(key), RETRY_WINDOW_MS);
  if (typeof timer === 'object') timer.unref?.();
  retries.set(key, { ...post, busy: false, expiresAt: Date.now() + RETRY_WINDOW_MS, timer });
  publishRetries();
}

function isOffline() {
  return (typeof navigator !== 'undefined' && navigator.onLine === false) ||
    (typeof location !== 'undefined' && location.protocol === 'file:');
}

async function reconcileMilestone(entry: RetryEntry): Promise<WorkbookSnapshotMeta> {
  const { key, workbookId } = entry;
  const url = `/api/history/${encodeURIComponent(workbookId)}`;
  const id = `snap_op_${key}`;
  const unknown = () => unconfirmedSnapshotResult(0, 'Could not confirm the original milestone.');
  if (isOffline() || typeof fetch === 'undefined') throw unknown();
  // Only a complete disk index can establish absence. Local-only results are irrelevant.
  const res = await fetchWithTimeout(url, { cache: 'no-store' }, HISTORY_READ_TIMEOUT_MS);
  if (!res.ok) throw await historyApiErrorFromResponse(res);
  const data = (await res.json()) as { snapshots?: unknown };
  if (!Array.isArray(data?.snapshots) ||
      !data.snapshots.every((m) => isSnapshotMeta(m) && m.workbookId === workbookId)) throw unknown();
  const found = data.snapshots.find((m) => m.id === id);
  if (found) {
    // Verify the full record too. A matching hash alone cannot identify a user action.
    const record = await loadWorkbookSnapshot(workbookId, id, { source: 'disk' });
    const original = JSON.parse(entry.body) as { workbook: Workbook; pinned?: boolean };
    const matches = (m: WorkbookSnapshotMeta) => m.id === id && m.workbookId === workbookId &&
      m.trigger === 'manual' && m.label === entry.label && m.pinned === (original.pinned ?? true);
    if (!record || !matches(found) || !matches(record.meta) ||
        JSON.stringify(canonicalSnapshotValue(record.workbook)) !==
        JSON.stringify(canonicalSnapshotValue(original.workbook))) throw unknown();
    return found;
  }
  // A concurrent original request is serialized and deduplicated by the server's key lock.
  if (retries.get(key) !== entry || Date.now() >= entry.expiresAt || isOffline()) throw unknown();
  const result = await postSnapshot(entry);
  if (result.meta.id !== id || result.meta.label !== entry.label) throw unknown();
  return result.meta;
}

/** @internal The drawer observes metadata only. Never expose retained request bodies to React. */
export const milestoneRetries = {
  subscribe(notify: () => void) {
    listeners.add(notify);
    return () => { listeners.delete(notify); };
  },
  getSnapshot: () => retryRows,
  hasOutstanding: () => creating.size > 0 || retries.size > 0,
  clear(workbookId: string) {
    for (const [key, id] of creating) {
      if (id === workbookId) creating.delete(key);
    }
    for (const entry of retries.values()) {
      if (entry.workbookId === workbookId) forgetRetry(entry.key);
    }
  },
  async retry(workbookId: string, key: string) {
    const entry = retries.get(key);
    if (!entry || entry.workbookId !== workbookId || entry.busy) return null;
    if (Date.now() >= entry.expiresAt) {
      forgetRetry(key);
      return null;
    }
    entry.busy = true;
    publishRetries();
    try {
      const meta = await reconcileMilestone(entry);
      if (retries.get(key) !== entry) return null;
      forgetRetry(key);
      return meta;
    } catch (error) {
      if (error instanceof HistoryApiError) throw error;
      throw unconfirmedSnapshotResult(0, 'Could not verify the original snapshot.');
    } finally {
      entry.busy = false;
      if (retries.has(key)) publishRetries();
    }
  },
};

async function postSnapshot({ workbookId, key, body, timeoutMs }: SnapshotPost) {
  let res: JsonReply;
  try {
    res = await fetchWithTimeout(
      `/api/history/${encodeURIComponent(workbookId)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
        body,
      },
      timeoutMs
    );
  } catch (err) {
    if (err instanceof DOMException && ['TimeoutError', 'AbortError'].includes(err.name)) {
      throw unconfirmedSnapshotResult(
        0,
        'Snapshot request timed out; the server result is unknown. Check history before retrying.'
      );
    }
    // A dropped acknowledgement is indistinguishable from a failed dispatch.
    throw unconfirmedSnapshotResult(0, 'Snapshot result is unknown. Check history before retrying.');
  }

  if (!res.ok) {
    throw await historyApiErrorFromResponse(res);
  }

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw unconfirmedSnapshotResult(
      res.status,
      'History API returned malformed JSON; the snapshot result is unknown.'
    );
  }
  if (!data || typeof data !== 'object') {
    throw unconfirmedSnapshotResult(res.status, 'History API returned an invalid snapshot result.');
  }
  const result = data as {
    ok?: unknown;
    skipped?: unknown;
    meta?: unknown;
    snapshots?: unknown;
    dir?: unknown;
  };
  if (
    result.ok !== true ||
    typeof result.skipped !== 'boolean' ||
    !isSnapshotMeta(result.meta) ||
    !Array.isArray(result.snapshots) ||
    result.meta.workbookId !== workbookId ||
    (!result.skipped && result.meta.id.startsWith('snap_op_') && result.meta.id !== `snap_op_${key}`) ||
    !result.snapshots.every((m) => isSnapshotMeta(m) && m.workbookId === workbookId)
  ) {
    throw unconfirmedSnapshotResult(res.status, 'History API returned an incomplete snapshot result.');
  }
  return {
    skipped: result.skipped,
    meta: result.meta,
    snapshots: result.snapshots,
    dir: typeof result.dir === 'string' ? result.dir : null,
    diskBacked: true,
  };
}

export async function createWorkbookSnapshot(params: {
  workbook: Workbook;
  trigger: SnapshotTrigger;
  label: string;
  pinned?: boolean;
  timeoutMs?: number;
}): Promise<{
  skipped: boolean;
  meta: WorkbookSnapshotMeta;
  snapshots: WorkbookSnapshotMeta[];
  dir: string | null;
  diskBacked: boolean;
}> {
  const manual = params.trigger === 'manual';
  const key = Array.from(crypto.getRandomValues(new Uint8Array(16)),
    (byte) => byte.toString(16).padStart(2, '0')).join('');
  if (manual) creating.set(key, params.workbook.id);
  try {
    if (isOffline()) return await createSnapshotInIdb(params);
    if (typeof fetch === 'undefined') {
      throw new HistoryApiError('History API unavailable', { status: 0, code: 'HISTORY_REQUEST_FAILED' });
    }
    const { timeoutMs, ...payload } = params;
    const post: SnapshotPost = {
      workbookId: params.workbook.id,
      key,
      label: params.label.trim() || 'Manual Milestone',
      body: JSON.stringify(payload),
      timeoutMs: timeoutMs ?? HISTORY_CREATE_TIMEOUT_MS,
    };
    // Chrome can see a connection reset instead of the server's early 413.
    // A known rejection needs no reconciliation or retained retry body.
    if (exceedsUtf8Limit(post.body, MAX_WORKBOOK_PAYLOAD_BYTES)) {
      throw new HistoryApiError('Snapshot exceeds the request size limit', {
        status: 413, code: 'PAYLOAD_TOO_LARGE', maxBytes: MAX_WORKBOOK_PAYLOAD_BYTES,
      });
    }
    try {
      return await postSnapshot(post);
    } catch (error) {
      if (creating.has(key) && error instanceof HistoryApiError &&
          error.code === 'SNAPSHOT_RESULT_UNKNOWN') rememberRetry(post);
      throw error;
    }
  } finally {
    creating.delete(key);
  }
}

async function loadSnapshotFromIdb(
  workbookId: string,
  snapshotId: string
): Promise<WorkbookSnapshotRecord | null> {
  return (
    (await kvGet<WorkbookSnapshotRecord>(`${IDB_SNAP_PREFIX}${workbookId}:${snapshotId}`)) ?? null
  );
}

async function loadSnapshotFromDisk(
  workbookId: string,
  snapshotId: string
): Promise<{ res: JsonReply }> {
  const res = await fetchWithTimeout(
    `/api/history/${encodeURIComponent(workbookId)}/${encodeURIComponent(snapshotId)}`,
    { cache: 'no-store' },
    HISTORY_READ_TIMEOUT_MS
  );
  return { res };
}

function snapshotRecordFromBody(data: unknown): WorkbookSnapshotRecord | null {
  if (!data || typeof data !== 'object') return null;
  const snapshot = (data as { snapshot?: unknown }).snapshot;
  if (!snapshot || typeof snapshot !== 'object') return null;
  const record = snapshot as WorkbookSnapshotRecord;
  if (!isSnapshotMeta(record.meta) || !record.workbook || typeof record.workbook !== 'object') {
    return null;
  }
  return record;
}

export async function loadWorkbookSnapshot(
  workbookId: string,
  snapshotId: string,
  options?: { source?: HistorySnapshotSource }
): Promise<WorkbookSnapshotRecord | null> {
  const source = options?.source;

  if (source === 'local') {
    return loadSnapshotFromIdb(workbookId, snapshotId);
  }

  if (source === 'disk') {
    if (typeof fetch === 'undefined') return null;
    let res: JsonReply;
    try {
      res = (await loadSnapshotFromDisk(workbookId, snapshotId)).res;
    } catch (err) {
      throw new HistoryApiError(
        err instanceof Error && err.message ? err.message : 'History snapshot load failed',
        { status: 0, code: 'HISTORY_LOAD_FAILED' }
      );
    }
    if (!res.ok) throw await historyApiErrorFromResponse(res);
    let data: unknown;
    try {
      data = await res.json();
    } catch {
      throw unconfirmedSnapshotResult(res.status, 'History API returned malformed JSON.');
    }
    return snapshotRecordFromBody(data);
  }

  if (source === 'both') {
    if (typeof fetch === 'undefined') {
      throw new HistoryApiError('History API is unavailable', {
        status: 0,
        code: 'HISTORY_REQUEST_FAILED',
      });
    }
    let res: JsonReply;
    try {
      res = (await loadSnapshotFromDisk(workbookId, snapshotId)).res;
    } catch (err) {
      throw new HistoryApiError(
        err instanceof Error && err.message ? err.message : 'History snapshot load failed',
        { status: 0, code: 'HISTORY_LOAD_FAILED' }
      );
    }

    let diskRecord: WorkbookSnapshotRecord | null = null;
    if (res.ok) {
      let data: unknown;
      try {
        data = await res.json();
      } catch {
        throw unconfirmedSnapshotResult(res.status, 'History API returned malformed JSON.');
      }
      diskRecord = snapshotRecordFromBody(data);
      if (!diskRecord) {
        throw unconfirmedSnapshotResult(res.status, 'History API returned an invalid snapshot.');
      }
    } else if (res.status !== 404) {
      throw await historyApiErrorFromResponse(res);
    }

    const localRecord = await loadSnapshotFromIdb(workbookId, snapshotId);
    if (res.status === 404) return localRecord;
    if (!diskRecord || !localRecord) {
      throw new HistoryApiError('Snapshot is missing from one storage source', {
        status: 409,
        code: 'SNAPSHOT_CONFLICT',
      });
    }
    if (
      JSON.stringify(canonicalSnapshotValue(diskRecord)) !==
      JSON.stringify(canonicalSnapshotValue(localRecord))
    ) {
      throw new HistoryApiError('Snapshot content differs between disk and IndexedDB', {
        status: 409,
        code: 'SNAPSHOT_CONFLICT',
      });
    }
    return diskRecord;
  }

  // Legacy callers without a source hint retain disk-first local fallback.
  if (typeof fetch !== 'undefined') {
    try {
      const { res } = await loadSnapshotFromDisk(workbookId, snapshotId);
      if (res.ok) {
        const record = snapshotRecordFromBody(await res.json().catch(() => null));
        if (record) return record;
      }
    } catch {
      // Fallback to IndexedDB
    }
  }

  if (typeof indexedDB === 'undefined') return null;
  return loadSnapshotFromIdb(workbookId, snapshotId);
}

async function updateSnapshotInIdb(
  workbookId: string,
  snapshotId: string,
  patch: { pinned?: boolean; label?: string }
): Promise<{ meta: WorkbookSnapshotMeta; snapshots: WorkbookSnapshotMeta[] } | null> {
  if (typeof indexedDB === 'undefined') return null;
  return runHistoryWriteTransaction(workbookId, async (store) => {
    const list = parseIdbIndex(await store.get(`${IDB_INDEX_PREFIX}${workbookId}`), workbookId);
    const idx = list.findIndex((s) => s.id === snapshotId);
    if (idx < 0) return null;
    const recordKey = `${IDB_SNAP_PREFIX}${workbookId}:${snapshotId}`;
    const rec = (await store.get(recordKey)) as WorkbookSnapshotRecord | undefined;
    const updated: WorkbookSnapshotMeta = {
      ...list[idx],
      ...(typeof patch.pinned === 'boolean' ? { pinned: patch.pinned } : {}),
      ...(typeof patch.label === 'string' && patch.label.trim() ? { label: patch.label.trim() } : {}),
    };
    const nextList = list.map((item, i) => (i === idx ? updated : item));
    if (rec) {
      await store.put({ ...rec, meta: updated }, recordKey);
    }
    await store.put(nextList, `${IDB_INDEX_PREFIX}${workbookId}`);
    return { meta: updated, snapshots: nextList };
  });
}

async function validatedPatchResult(
  res: JsonReply
): Promise<{ meta: WorkbookSnapshotMeta; snapshots: WorkbookSnapshotMeta[] }> {
  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw unconfirmedSnapshotResult(res.status, 'History API returned malformed JSON.');
  }
  if (!data || typeof data !== 'object') {
    throw unconfirmedSnapshotResult(res.status, 'History API returned an invalid PATCH result.');
  }
  const result = data as { meta?: unknown; snapshots?: unknown };
  if (
    !isSnapshotMeta(result.meta) ||
    !Array.isArray(result.snapshots) ||
    !result.snapshots.every(isSnapshotMeta)
  ) {
    throw unconfirmedSnapshotResult(res.status, 'History API returned an incomplete PATCH result.');
  }
  return { meta: result.meta, snapshots: result.snapshots };
}

export async function updateWorkbookSnapshotMeta(
  workbookId: string,
  snapshotId: string,
  patch: { pinned?: boolean; label?: string },
  options?: { source?: HistorySnapshotSource }
): Promise<{ meta: WorkbookSnapshotMeta; snapshots: WorkbookSnapshotMeta[] } | null> {
  const source = options?.source;

  if (source === 'local') {
    return updateSnapshotInIdb(workbookId, snapshotId, patch);
  }

  if (source === 'disk' || source === 'both') {
    if (typeof fetch === 'undefined') {
      if (source === 'disk') return null;
      throw new HistoryApiError('History API is unavailable; both copies were left unchanged', {
        status: 0,
        code: 'HISTORY_REQUEST_FAILED',
      });
    }
    let res: JsonReply;
    try {
      res = await fetchWithTimeout(
        `/api/history/${encodeURIComponent(workbookId)}/${encodeURIComponent(snapshotId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        },
        HISTORY_READ_TIMEOUT_MS
      );
    } catch (err) {
      // Unknown disk state: change nothing locally (a 403/unknown pin must never
      // silently diverge the IndexedDB copy, and retries stay safe).
      throw new HistoryApiError(
        err instanceof Error && err.message ? err.message : 'History API request failed',
        { status: 0, code: 'HISTORY_REQUEST_FAILED' }
      );
    }
    if (res.ok) {
      const diskResult = await validatedPatchResult(res);
      if (source === 'both') {
        try {
          const localResult = await updateSnapshotInIdb(workbookId, snapshotId, patch);
          if (!localResult) {
            throw new Error('The IndexedDB snapshot is missing');
          }
        } catch (err) {
          // Disk was already patched. Report failure instead of claiming a synchronized
          // success; the next merged list exposes the two versions as a conflict.
          throw new HistoryApiError(
            `Disk snapshot was updated but IndexedDB was not: ${
              err instanceof Error ? err.message : 'local update failed'
            }`,
            { status: 0, code: 'SNAPSHOT_SYNC_FAILED' }
          );
        }
      }
      return diskResult;
    }
    if (source === 'both' && res.status === 404) {
      // Disk copy already gone: apply locally only.
      return updateSnapshotInIdb(workbookId, snapshotId, patch);
    }
    // Covers 403 in `both`: throw before touching IndexedDB so the local pin is unchanged.
    throw await historyApiErrorFromResponse(res);
  }
  // A mutation with an unknown disk outcome must not silently diverge the local record.
  if (typeof fetch !== 'undefined' && !isOffline()) {
    let res: JsonReply | null = null;
    try {
      res = await fetchWithTimeout(
        `/api/history/${encodeURIComponent(workbookId)}/${encodeURIComponent(snapshotId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        },
        HISTORY_READ_TIMEOUT_MS
      );
    } catch {
      throw unconfirmedSnapshotResult(0, 'Unconfirmed snapshot update.');
    }

    if (res?.ok) {
      return validatedPatchResult(res);
    }
    if (res && res.status !== 404) {
      throw await historyApiErrorFromResponse(res);
    }
    // 404 (JSON miss or static host without the API) falls through to IndexedDB.
  }

  return updateSnapshotInIdb(workbookId, snapshotId, patch);
}

async function deleteSnapshotInIdb(
  workbookId: string,
  snapshotId: string
): Promise<{ snapshots: WorkbookSnapshotMeta[] }> {
  return runHistoryWriteTransaction(workbookId, async (store) => {
    const list = parseIdbIndex(await store.get(`${IDB_INDEX_PREFIX}${workbookId}`), workbookId).filter(
      (s) => s.id !== snapshotId
    );
    await store.put(list, `${IDB_INDEX_PREFIX}${workbookId}`);
    await store.delete(`${IDB_SNAP_PREFIX}${workbookId}:${snapshotId}`);
    return { snapshots: list };
  });
}

async function restoreSnapshotInIdb(record: WorkbookSnapshotRecord): Promise<void> {
  const workbookId = record.meta.workbookId;
  await runHistoryWriteTransaction(workbookId, async (store) => {
    const list = parseIdbIndex(await store.get(`${IDB_INDEX_PREFIX}${workbookId}`), workbookId);
    const next = [record.meta, ...list.filter((item) => item.id !== record.meta.id)].sort(
      (a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id)
    );
    await store.put(record, `${IDB_SNAP_PREFIX}${workbookId}:${record.meta.id}`);
    await store.put(next, `${IDB_INDEX_PREFIX}${workbookId}`);
  });
}

async function restoreAfterFailedDiskDelete(
  record: WorkbookSnapshotRecord,
  failure: HistoryApiError
): Promise<never> {
  try {
    await restoreSnapshotInIdb(record);
  } catch (err) {
    throw new HistoryApiError(
      `Disk delete failed and the IndexedDB copy could not be restored: ${
        err instanceof Error ? err.message : 'local restore failed'
      }`,
      { status: 0, code: 'DELETE_RESULT_UNKNOWN' }
    );
  }
  throw failure;
}

export async function deleteWorkbookSnapshot(
  workbookId: string,
  snapshotId: string,
  options?: { source?: HistorySnapshotSource }
): Promise<{ snapshots: WorkbookSnapshotMeta[] }> {
  const source = options?.source;

  if (source === 'local') {
    return deleteSnapshotInIdb(workbookId, snapshotId);
  }

  if (source === 'disk' || source === 'both') {
    if (typeof fetch === 'undefined') {
      throw new HistoryApiError('History API is unavailable; no snapshot was deleted', {
        status: 0,
        code: 'HISTORY_REQUEST_FAILED',
      });
    }

    let localRecord: WorkbookSnapshotRecord | null = null;
    let localDeleteResult: { snapshots: WorkbookSnapshotMeta[] } | null = null;
    if (source === 'both') {
      localRecord = await loadSnapshotFromIdb(workbookId, snapshotId);
      if (!localRecord) {
        throw new HistoryApiError('Snapshot is missing from IndexedDB; disk copy was left unchanged', {
          status: 409,
          code: 'SNAPSHOT_CONFLICT',
        });
      }
      // Local-first permits exact compensation if disk rejects or its result is unknown.
      localDeleteResult = await deleteSnapshotInIdb(workbookId, snapshotId);
    }

    let res: JsonReply;
    try {
      res = await fetchWithTimeout(
        `/api/history/${encodeURIComponent(workbookId)}/${encodeURIComponent(snapshotId)}`,
        { method: 'DELETE' },
        HISTORY_READ_TIMEOUT_MS
      );
    } catch (err) {
      const failure = new HistoryApiError(
        err instanceof Error && err.message ? err.message : 'History API request failed',
        { status: 0, code: 'HISTORY_REQUEST_FAILED' }
      );
      if (localRecord) await restoreAfterFailedDiskDelete(localRecord, failure);
      throw failure;
    }
    if (res.ok) {
      const data = await res.json().catch(() => null);
      const snapshots = (data as { snapshots?: unknown })?.snapshots;
      if (!Array.isArray(snapshots) || !snapshots.every(isSnapshotMeta)) {
        const failure = unconfirmedSnapshotResult(res.status, 'History API returned an incomplete DELETE result.');
        if (localRecord) await restoreAfterFailedDiskDelete(localRecord, failure);
        throw failure;
      }
      return localDeleteResult ?? { snapshots };
    }
    if (source === 'both' && res.status === 404) {
      // The disk copy is already gone, so the confirmed local delete completes removal.
      return localDeleteResult!;
    }
    const failure = await historyApiErrorFromResponse(res);
    if (localRecord) await restoreAfterFailedDiskDelete(localRecord, failure);
    throw failure;
  }

  if (isOffline() || typeof fetch === 'undefined') return deleteSnapshotInIdb(workbookId, snapshotId);
  return deleteWorkbookSnapshot(workbookId, snapshotId, { source: 'disk' });
}
