import { openDB, type IDBPDatabase } from 'idb';
import { exceedsUtf8Limit, MAX_PUSH_PAYLOAD_BYTES, MAX_WORKBOOK_PAYLOAD_BYTES } from '../core/workbookPayload';
import { DEFAULT_GLOBAL_SETTINGS } from '../core/linkDisplay';
import { computeWorkbookContentHash } from '../core/versionHistory';
import type { GlobalSettings, LinkDisplayMode, StructureType, Workbook } from '../core/types';

export type PersistedSyncStatus = 'synced' | 'local-only' | 'unconfirmed' | 'failed';

export interface PersistedWorkbookSyncMeta {
  workbookId: string;
  status: PersistedSyncStatus;
  localContentHash: string;
  localUpdatedAt: number;
  baseRevision: number | null;
  baseContentHash: string | null;
  baseWorkbook: Workbook | null;
  lastError?: string | null;
  diskConfirmedRevision?: number | null;
  diskConfirmedHash?: string | null;
  pendingCreate?: boolean;
  updatedAt: number;
}

export type DiskFetchStatus = 'ok' | 'not-found' | 'error';

export interface DiskWorkbookFetchResult {
  status: DiskFetchStatus;
  workbook: Workbook | null;
  httpStatus?: number;
  error?: string;
}

export interface LoadedWorkbookWithSource {
  diskStatus: DiskFetchStatus;
  diskWorkbook: Workbook | null;
  idbWorkbook: Workbook | null;
  syncMeta: PersistedWorkbookSyncMeta | null;
}

export type DiskWriteOutcome =
  | { status: 'synced'; dir?: string | null }
  | { status: 'failed'; httpStatus?: number; code?: string; message: string }
  | { status: 'unknown'; httpStatus?: number; code?: string; message: string };

export interface SaveWorkbookDetailedResult {
  localSaved: boolean;
  disk: DiskWriteOutcome;
  diskSynced: boolean;
}

const SYNC_META_PREFIX = 'sync-meta:';
const syncMetaKey = (id: string) => `${SYNC_META_PREFIX}${id}`;

export interface StoredWorkbookSummary {
  id: string;
  name: string;
  updatedAt: number;
  topicCount: number;
  sheetCount: number;
  structure: StructureType;
  linkDisplayMode: 'inherit' | LinkDisplayMode;
}

export interface ListWorkbookSummariesResult {
  summaries: StoredWorkbookSummary[];
  diskAvailable: boolean;
  diskIds: Set<string>;
  diskError?: string | null;
}

function canonicalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) {
        out[key] = canonicalizeValue(v);
      }
    }
    return out;
  }
  return value;
}

/**
 * Canonical content equality ignoring revision, workbook createdAt/updatedAt, and object key order,
 * while preserving array order, workbook/sheet/topic extensions, and topic createdAt.
 */
export function areWorkbooksContentEqual(a: Workbook, b: Workbook): boolean {
  const payloadOf = (wb: Workbook) => ({
    name: wb.name,
    activeSheetId: wb.activeSheetId,
    linkSettings: wb.linkSettings,
    extensions: wb.extensions ?? null,
    sheets: wb.sheets,
  });
  return JSON.stringify(canonicalizeValue(payloadOf(a))) === JSON.stringify(canonicalizeValue(payloadOf(b)));
}

const DB_NAME = 'jotbrink-db';
const DB_VERSION = 1;
const STORE_WORKBOOKS = 'workbooks';
const STORE_META = 'meta';

const IDB_TIMEOUT_MS = 8_000;
const REQUEST_TIMEOUT_MS = 12_000;

/** @internal Race non-cooperative operations too, including body reads after headers. */
export async function withDeadline<T>(
  work: Promise<T>,
  ms: number,
  message: string,
  cancel?: () => void
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new DOMException(message, 'TimeoutError'));
      cancel?.();
    }, ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** @internal A timed-out open must neither poison the cache nor leak a late connection. */
export function boundedOpen(opening: Promise<IDBPDatabase>, ms = IDB_TIMEOUT_MS) {
  return withDeadline(opening, ms, 'IndexedDB open timed out', () => {
    void opening.then((late) => late.close()).catch(() => {});
  });
}

/** @internal Only expose the parsed reply. No caller reads an unbounded stream. */
export interface JsonReply {
  ok: boolean;
  status: number;
  headers: Headers;
  json(): Promise<unknown>;
}

export async function fetchJsonWithTimeout(
  input: string,
  init: RequestInit = {},
  ms = REQUEST_TIMEOUT_MS
): Promise<JsonReply> {
  if (init.signal?.aborted) throw init.signal.reason;
  const controller = typeof AbortController === 'undefined' ? null : new AbortController();
  let response: Response | undefined;
  const read = async () => {
    response = await fetch(input, { ...init, signal: controller?.signal ?? init.signal });
    if (controller?.signal.aborted) throw controller.signal.reason;
    return response.json() as Promise<unknown>;
  };
  const abort = () => controller?.abort();
  init.signal?.addEventListener('abort', abort, { once: true });
  try {
    const data = await withDeadline(read(), ms, `Request timed out after ${ms}ms`, abort);
    const { ok, status, headers } = response!;
    return { ok, status, headers, json: async () => data };
  } catch (error) {
    if (!response) throw error;
    // Preserve known HTTP errors (especially 403/413) even if their body stalled.
    const { ok, status, headers } = response;
    if (error instanceof DOMException && error.name === 'TimeoutError' && (ok || status === 404)) {
      throw error;
    }
    return { ok, status, headers, json: async () => { throw error; } };
  } finally {
    init.signal?.removeEventListener('abort', abort);
  }
}

async function writeLocal(db: IDBPDatabase, store: string, value: unknown, remove = false) {
  const tx = db.transaction(store, 'readwrite');
  const done = tx.done;
  void done.catch(() => {});
  try {
    const request = remove ? tx.store.delete(value as string) : tx.store.put(value);
    await withDeadline(Promise.all([request, done]), IDB_TIMEOUT_MS, 'IndexedDB write timed out');
  } catch (error) {
    try { tx.abort(); } catch { /* already settled */ }
    throw error;
  }
}

const readLocal = <T>(read: Promise<T>) =>
  withDeadline(read, IDB_TIMEOUT_MS, 'IndexedDB read timed out');

let dbPromise: Promise<IDBPDatabase> | null = null;
let lastDiskWorkbooksDir: string | null = null;

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function getDb(): Promise<IDBPDatabase> | null {
  if (!hasIndexedDb()) return null;
  if (!dbPromise) {
    dbPromise = boundedOpen(openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_WORKBOOKS)) {
          db.createObjectStore(STORE_WORKBOOKS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'key' });
        }
      },
    })).catch((error) => {
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
}

export function getLastDiskWorkbooksDir(): string | null {
  return lastDiskWorkbooksDir;
}

export async function loadGlobalSettings(): Promise<GlobalSettings> {
  return { ...DEFAULT_GLOBAL_SETTINGS, ...(await loadStoredSettings()) };
}

export async function loadStoredSettings(): Promise<Partial<GlobalSettings> | undefined> {
  try {
    const db = await getDb();
    if (!db) return undefined;
    const record = (await readLocal(db.get(STORE_META, 'global-settings'))) as
      | { key: string; value: Partial<GlobalSettings> }
      | undefined;
    return record?.value;
  } catch {
    return undefined;
  }
}

export async function saveGlobalSettings(settings: GlobalSettings): Promise<void> {
  try {
    const db = await getDb();
    if (!db) return;
    await writeLocal(db, STORE_META, { key: 'global-settings', value: settings });
  } catch {
    // ignore storage errors gracefully
  }
}

export async function loadLastWorkbookId(): Promise<string | null> {
  try {
    const db = await getDb();
    if (!db) return null;
    const record = (await readLocal(db.get(STORE_META, 'last-workbook-id'))) as
      | { key: string; value: string }
      | undefined;
    return record?.value ?? null;
  } catch {
    return null;
  }
}

export async function saveLastWorkbookId(id: string): Promise<void> {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('jotbrink:last-workbook-id', id);
    }
  } catch {
    // ignore
  }
  try {
    const db = await getDb();
    if (!db) return;
    await writeLocal(db, STORE_META, { key: 'last-workbook-id', value: id });
  } catch {
    // ignore
  }
}

const OPEN_TABS_LS_KEY = 'jotbrink:open-workbook-ids';

export async function loadOpenWorkbookIds(): Promise<string[]> {
  try {
    const db = await getDb();
    if (db) {
      const record = (await readLocal(db.get(STORE_META, 'open-workbook-ids'))) as
        | { key: string; value: unknown }
        | undefined;
      if (Array.isArray(record?.value)) {
        const ids = record.value.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
        if (ids.length > 0) return Array.from(new Set(ids));
      }
    }
  } catch {
    // fallback to localStorage below
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(OPEN_TABS_LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          return Array.from(
            new Set(parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0))
          );
        }
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export async function saveOpenWorkbookIds(ids: string[]): Promise<void> {
  const unique = Array.from(new Set(ids.filter((x) => typeof x === 'string' && x.trim().length > 0)));
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(OPEN_TABS_LS_KEY, JSON.stringify(unique));
    }
  } catch {
    // ignore
  }
  try {
    const db = await getDb();
    if (!db) return;
    await writeLocal(db, STORE_META, { key: 'open-workbook-ids', value: unique });
  } catch {
    // ignore
  }
}

async function listWorkbooksFromIdb(): Promise<Workbook[]> {
  try {
    const db = await getDb();
    if (!db) return [];
    const all = (await readLocal(db.getAll(STORE_WORKBOOKS))) as Workbook[];
    return all.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  } catch {
    return [];
  }
}

async function writeWorkbookToDiskApiDetailed(wb: Workbook): Promise<DiskWriteOutcome> {
  if (typeof fetch === 'undefined') {
    return { status: 'failed', code: 'FETCH_UNAVAILABLE', message: 'Fetch API unavailable' };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { status: 'failed', code: 'OFFLINE', message: 'Browser is offline' };
  }
  let res: JsonReply;
  try {
    const body = JSON.stringify(wb);
    if (exceedsUtf8Limit(body, MAX_WORKBOOK_PAYLOAD_BYTES)) {
      return { status: 'failed', httpStatus: 413, code: 'PAYLOAD_TOO_LARGE', message: 'PAYLOAD_TOO_LARGE' };
    }
    res = await fetchJsonWithTimeout(`/api/workbooks/${encodeURIComponent(wb.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
  } catch (err) {
    return {
      status: 'unknown',
      code: 'DISK_WRITE_UNCONFIRMED',
      message: err instanceof Error && err.message ? err.message : 'Disk write acknowledgement lost',
    };
  }
  if (!res.ok) {
    let message = `Disk write failed (HTTP ${res.status})`;
    let code: string | undefined;
    try {
      const body = (await res.json()) as { error?: unknown; code?: unknown };
      if (typeof body?.error === 'string' && body.error.trim()) message = body.error.trim();
      if (typeof body?.code === 'string' && body.code.trim()) code = body.code.trim();
    } catch {
      // Keep HTTP fallback message
    }
    if (res.status === 413) code = 'PAYLOAD_TOO_LARGE';
    return { status: 'failed', httpStatus: res.status, code, message };
  }
  try {
    const data = (await res.json()) as { ok?: boolean; dir?: string };
    if (data?.ok !== true) {
      return {
        status: 'unknown',
        httpStatus: res.status,
        code: 'DISK_WRITE_UNCONFIRMED',
        message: 'Disk write returned invalid acknowledgement',
      };
    }
    if (data.dir) lastDiskWorkbooksDir = data.dir;
    return { status: 'synced', dir: data.dir ?? null };
  } catch {
    return {
      status: 'unknown',
      httpStatus: res.status,
      code: 'DISK_WRITE_UNCONFIRMED',
      message: 'Disk write returned malformed JSON',
    };
  }
}

export async function createWorkbookOnDiskDetailed(wb: Workbook): Promise<DiskWriteOutcome> {
  return writeWorkbookToDiskApiDetailed(wb);
}

async function listAllWorkbookSyncMeta(): Promise<Map<string, PersistedWorkbookSyncMeta>> {
  const map = new Map<string, PersistedWorkbookSyncMeta>();
  try {
    const db = await getDb();
    if (!db) return map;
    const all = (await readLocal(db.getAll(STORE_META))) as Array<{ key?: unknown; value?: unknown }>;
    for (const rec of all) {
      if (typeof rec?.key === 'string' && rec.key.startsWith(SYNC_META_PREFIX) && rec.value && typeof rec.value === 'object') {
        const meta = rec.value as PersistedWorkbookSyncMeta;
        if (typeof meta.workbookId === 'string' && meta.workbookId) {
          map.set(meta.workbookId, meta);
        }
      }
    }
  } catch {
    // ignore
  }
  return map;
}

export async function loadWorkbookSyncMeta(id: string): Promise<PersistedWorkbookSyncMeta | null> {
  try {
    const db = await getDb();
    if (!db) return null;
    const rec = (await readLocal(db.get(STORE_META, syncMetaKey(id)))) as
      | { key: string; value?: PersistedWorkbookSyncMeta }
      | undefined;
    return rec?.value ?? null;
  } catch {
    return null;
  }
}

export async function saveWorkbookSyncMeta(meta: PersistedWorkbookSyncMeta): Promise<boolean> {
  try {
    const db = await getDb();
    if (!db) return false;
    await writeLocal(db, STORE_META, { key: syncMetaKey(meta.workbookId), value: meta });
    return true;
  } catch {
    return false;
  }
}

/**
 * 雙寫載入清單：合併本機磁碟 `~/.jotbrink/workbooks/` 與瀏覽器 IndexedDB，
 * 不再於列出時靜默將僅存在瀏覽器的舊檔回寫磁碟，避免復活已刪除檔案或覆蓋磁碟新版。
 */
export async function listWorkbooks(): Promise<Workbook[]> {
  const [idbList, syncMetaMap] = await Promise.all([
    listWorkbooksFromIdb(),
    listAllWorkbookSyncMeta(),
  ]);
  let diskList: Workbook[] = [];
  let diskAvailable = false;

  if (typeof fetch !== 'undefined') {
    try {
      const res = await fetchJsonWithTimeout('/api/workbooks');
      if (res.ok) {
        const data = (await res.json()) as { dir?: string; workbooks?: Workbook[] };
        if (data.dir) lastDiskWorkbooksDir = data.dir;
        if (Array.isArray(data.workbooks)) {
          diskList = data.workbooks;
          diskAvailable = true;
        }
      }
    } catch {
      // Offline fallback to IndexedDB
    }
  }

  const mergedMap = new Map<string, Workbook>();
  for (const wb of diskList) {
    mergedMap.set(wb.id, wb);
  }

  for (const idbWb of idbList) {
    const diskWb = mergedMap.get(idbWb.id);
    const meta = syncMetaMap.get(idbWb.id);
    if (!diskWb) {
      if (diskAvailable && meta?.status === 'synced') continue;
      mergedMap.set(idbWb.id, idbWb);
    } else if (meta && meta.status !== 'synced') {
      mergedMap.set(idbWb.id, idbWb);
    }
  }

  return Array.from(mergedMap.values()).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
}

function toStoredWorkbookSummary(wb: Workbook): StoredWorkbookSummary {
  const activeSheet = wb.sheets.find((s) => s.id === wb.activeSheetId) ?? wb.sheets[0];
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

/**
 * Lightweight startup listing: fetches only workbook summaries (~4 KB instead of tens of MB of
 * full base64-embedded workbooks) so mobile/Tailscale/LAN clients load almost instantaneously.
 */
export async function listWorkbookSummaries(): Promise<ListWorkbookSummariesResult> {
  const [idbList, syncMetaMap] = await Promise.all([
    listWorkbooksFromIdb(),
    listAllWorkbookSyncMeta(),
  ]);
  let diskSummaries: StoredWorkbookSummary[] = [];
  let diskAvailable = false;
  let diskError: string | null = null;

  if (typeof fetch === 'undefined') {
    diskError = 'Fetch API unavailable';
  } else if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    diskError = 'Browser is offline';
  } else {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const res = await fetchJsonWithTimeout('/api/workbooks?summary=1', { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as {
            dir?: string;
            summaries?: StoredWorkbookSummary[];
            workbooks?: Workbook[];
          };
          if (data.dir) lastDiskWorkbooksDir = data.dir;
          if (Array.isArray(data.summaries)) {
            diskSummaries = data.summaries;
            diskAvailable = true;
            diskError = null;
            break;
          }
          if (Array.isArray(data.workbooks)) {
            diskSummaries = data.workbooks.map(toStoredWorkbookSummary);
            diskAvailable = true;
            diskError = null;
            break;
          }
          diskError = 'Invalid workbook list payload';
        } else {
          diskError = `HTTP ${res.status}`;
        }
      } catch (err) {
        diskError = err instanceof Error && err.message ? err.message : 'Workbook list request failed';
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 350));
        }
      }
    }
  }

  const diskIds = new Set(diskSummaries.map((s) => s.id));
  const merged = new Map<string, StoredWorkbookSummary>();
  for (const s of diskSummaries) {
    merged.set(s.id, s);
  }

  // Only merge IndexedDB-only entries when disk list is unavailable (preserving synced cache &
  // unconfirmed drafts), pending creation, or carrying unconfirmed edits.
  // Never resurrect a previously-synced workbook that was deleted on disk, nor phantom welcome files.
  const isWelcomeName = (name: string) =>
    /^(?:歡迎使用|欢迎使用|Welcome to)\b/i.test(name.trim());

  for (const idbWb of idbList) {
    const existing = merged.get(idbWb.id);
    const meta = syncMetaMap.get(idbWb.id);
    if (!existing) {
      if (diskAvailable && meta?.status === 'synced') {
        continue;
      }
      if (diskAvailable && diskSummaries.length > 0 && isWelcomeName(idbWb.name) && (idbWb.revision ?? 0) <= 1 && !meta?.pendingCreate) {
        continue;
      }
      merged.set(idbWb.id, toStoredWorkbookSummary(idbWb));
    } else if (meta && meta.status !== 'synced') {
      merged.set(idbWb.id, toStoredWorkbookSummary(idbWb));
    }
  }

  const summaries = Array.from(merged.values()).sort(
    (a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
  );
  return { summaries, diskAvailable, diskIds, diskError };
}

/**
 * Query the authoritative local bridge for the workbook currently active on the host machine,
 * so fresh LAN / Tailscale / Quick Tunnel clients automatically join the same workbook.
 */
export async function fetchHostActiveWorkbookId(): Promise<string | null> {
  if (typeof fetch === 'undefined') return null;
  try {
    const res = await fetchJsonWithTimeout('/api/bridge/status', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as { activeWorkbookId?: unknown };
    if (typeof data.activeWorkbookId === 'string' && data.activeWorkbookId.trim()) {
      return data.activeWorkbookId.trim();
    }
  } catch {
    // Ignore when offline or unavailable
  }
  return null;
}

export async function fetchWorkbookFromDiskDetailed(id: string): Promise<DiskWorkbookFetchResult> {
  if (typeof fetch === 'undefined') {
    return { status: 'error', workbook: null, error: 'Fetch API unavailable' };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { status: 'error', workbook: null, error: 'Browser is offline' };
  }
  try {
    const res = await fetchJsonWithTimeout(`/api/workbooks/${encodeURIComponent(id)}`, {
      cache: 'no-store',
    });
    if (res.status === 404) {
      return { status: 'not-found', workbook: null, httpStatus: 404 };
    }
    if (!res.ok) {
      return { status: 'error', workbook: null, httpStatus: res.status, error: `HTTP ${res.status}` };
    }
    const data = (await res.json()) as { workbook?: Workbook };
    const wb = data?.workbook ?? null;
    if (!wb || typeof wb !== 'object' || wb.id !== id || !Array.isArray(wb.sheets)) {
      return { status: 'error', workbook: null, httpStatus: res.status, error: 'Invalid workbook payload' };
    }
    return { status: 'ok', workbook: wb, httpStatus: res.status };
  } catch (err) {
    return {
      status: 'error',
      workbook: null,
      error: err instanceof Error && err.message ? err.message : 'Disk fetch failed',
    };
  }
}

// A window may replace a pending recovery copy only if it has read or written
// that generation. Compare inside the write transaction, including for peer events.
const observedDrafts = new Map<string, string>();
function draftGeneration(meta: PersistedWorkbookSyncMeta): string {
  return JSON.stringify([meta.localContentHash, meta.localUpdatedAt, meta.updatedAt, meta.status, meta.baseRevision]);
}

function observeDraft(id: string, meta: PersistedWorkbookSyncMeta | null) {
  if (meta && meta.status !== 'synced') observedDrafts.set(id, draftGeneration(meta));
  else observedDrafts.delete(id);
}

export async function loadWorkbookWithSource(id: string): Promise<LoadedWorkbookWithSource> {
  const idbTask = (async (): Promise<{ wb: Workbook | null; meta: PersistedWorkbookSyncMeta | null }> => {
    try {
      const db = await getDb();
      if (!db) return { wb: null, meta: null };
      const tx = db.transaction([STORE_WORKBOOKS, STORE_META], 'readonly');
      const [wb, metaRec] = await Promise.all([
        readLocal(tx.objectStore(STORE_WORKBOOKS).get(id)) as Promise<Workbook | undefined>,
        readLocal(tx.objectStore(STORE_META).get(syncMetaKey(id))) as Promise<
          { key: string; value?: PersistedWorkbookSyncMeta } | undefined
        >,
      ]);
      if (wb) observeDraft(id, metaRec?.value ?? null);
      return { wb: wb ?? null, meta: metaRec?.value ?? null };
    } catch {
      return { wb: null, meta: null };
    }
  })();

  const [idbRes, diskRes] = await Promise.all([idbTask, fetchWorkbookFromDiskDetailed(id)]);
  return {
    diskStatus: diskRes.status,
    diskWorkbook: diskRes.workbook,
    idbWorkbook: idbRes.wb,
    syncMeta: idbRes.meta,
  };
}

export async function loadWorkbook(id: string): Promise<Workbook | null> {
  const { diskStatus, diskWorkbook, idbWorkbook, syncMeta } = await loadWorkbookWithSource(id);
  if (diskStatus === 'not-found' && syncMeta?.status === 'synced') {
    return null;
  }
  if (diskWorkbook && idbWorkbook) {
    if (areWorkbooksContentEqual(diskWorkbook, idbWorkbook)) return diskWorkbook;
    if (syncMeta && syncMeta.status !== 'synced') {
      return idbWorkbook;
    }
    return diskWorkbook;
  }
  return diskWorkbook ?? idbWorkbook;
}

/** @internal Only a committed readwrite transaction confirms the local copy (and optional sync meta atomically). */
export async function cacheWorkbook(
  workbook: Workbook,
  syncMeta?: PersistedWorkbookSyncMeta | null,
  options: { preservePending?: boolean } = {}
): Promise<boolean> {
  try {
    const db = await getDb();
    if (!db) return false;
    if (!syncMeta) {
      await writeLocal(db, STORE_WORKBOOKS, workbook);
      return true;
    }
    const tx = db.transaction([STORE_WORKBOOKS, STORE_META], 'readwrite');
    const done = tx.done;
    void done.catch(() => {});
    try {
      const previous: PersistedWorkbookSyncMeta | undefined =
        (await readLocal(tx.objectStore(STORE_META).get(syncMetaKey(workbook.id))))?.value;
      if (previous && previous.status !== 'synced' &&
          (options.preservePending || observedDrafts.get(workbook.id) !== draftGeneration(previous))) {
        return false;
      }
      if (previous?.status === 'synced' && syncMeta.status === 'synced' &&
          (previous.diskConfirmedRevision ?? 0) > (syncMeta.diskConfirmedRevision ?? 0)) {
        return false;
      }
      const r1 = tx.objectStore(STORE_WORKBOOKS).put(workbook);
      const r2 = tx.objectStore(STORE_META).put({ key: syncMetaKey(workbook.id), value: syncMeta });
      await withDeadline(Promise.all([r1, r2, done]), IDB_TIMEOUT_MS, 'IndexedDB write timed out');
      observeDraft(workbook.id, syncMeta);
      return true;
    } catch (error) {
      try { tx.abort(); } catch { /* already settled */ }
      throw error;
    }
  } catch {
    return false;
  }
}

export const cacheWorkbookWithMeta = cacheWorkbook;

export async function saveWorkbookLocalCache(
  workbook: Workbook,
  syncMeta?: PersistedWorkbookSyncMeta | null
): Promise<boolean> {
  return cacheWorkbook(workbook, syncMeta);
}

export async function saveWorkbookDetailed(workbook: Workbook): Promise<SaveWorkbookDetailedResult> {
  const disk = await writeWorkbookToDiskApiDetailed(workbook);
  const contentHash = computeWorkbookContentHash(workbook);
  const now = Date.now();
  const meta: PersistedWorkbookSyncMeta =
    disk.status === 'synced'
      ? {
          workbookId: workbook.id,
          status: 'synced',
          localContentHash: contentHash,
          localUpdatedAt: workbook.updatedAt ?? now,
          baseRevision: workbook.revision ?? 1,
          baseContentHash: contentHash,
          baseWorkbook: null,
          lastError: null,
          diskConfirmedRevision: workbook.revision ?? 1,
          diskConfirmedHash: contentHash,
          pendingCreate: false,
          updatedAt: now,
        }
      : {
          workbookId: workbook.id,
          status: disk.status === 'unknown' ? 'unconfirmed' : 'local-only',
          localContentHash: contentHash,
          localUpdatedAt: workbook.updatedAt ?? now,
          baseRevision: 0,
          baseContentHash: null,
          baseWorkbook: null,
          lastError: disk.message,
          diskConfirmedRevision: null,
          diskConfirmedHash: null,
          pendingCreate: true,
          updatedAt: now,
        };
  const localSaved = await cacheWorkbookWithMeta(workbook, meta);
  return {
    localSaved,
    disk,
    diskSynced: disk.status === 'synced',
  };
}

export async function saveWorkbook(workbook: Workbook): Promise<SaveWorkbookDetailedResult> {
  return saveWorkbookDetailed(workbook);
}

export interface CollabPushResult {
  ok: boolean;
  merged: boolean;
  revision: number;
  workbook: Workbook;
  deliveredPeers: number;
}

export type CollabPushOutcome =
  | { kind: 'ok'; result: CollabPushResult }
  | { kind: 'unavailable'; reason: string }
  | { kind: 'failed'; status: number; code?: string; message: string; unknown: boolean };

export const COLLAB_PUSH_TIMEOUT_MS = 12_000;
const KEEPALIVE_LIMIT = 64 * 1024;
let keepaliveBytes = 0;

/**
 * L2 樂觀鎖版本推播至本機權威伺服器（自動 3-Way 合併並精準廣播至開啟同一檔的其他視窗）。
 * Distinguishes an explicit "collab push API unavailable" result (only then may the
 * caller fall back to a plain workbook PUT) from conflicts/permission/size/server
 * failures and unknown results (network/timeout/malformed), which must never be
 * followed by overwriting the server with the stale local workbook.
 */
export async function pushWorkbookToCollabServerDetailed(params: {
  clientId: string;
  workbook: Workbook;
  baseRevision: number;
  baseWorkbook?: Workbook | null;
  timeoutMs?: number;
}, unloading = false): Promise<CollabPushOutcome> {
  if (typeof fetch === 'undefined') {
    return { kind: 'unavailable', reason: 'fetch unavailable' };
  }
  let res: JsonReply;
  let reserved = 0;
  try {
    const { timeoutMs, ...payload } = params;
    const body = JSON.stringify(payload);
    if (exceedsUtf8Limit(body, MAX_PUSH_PAYLOAD_BYTES) ||
        (exceedsUtf8Limit(body, MAX_WORKBOOK_PAYLOAD_BYTES) &&
          exceedsUtf8Limit(JSON.stringify(params.workbook), MAX_WORKBOOK_PAYLOAD_BYTES))) {
      return { kind: 'failed', status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'PAYLOAD_TOO_LARGE', unknown: false };
    }
    // The browser may have other keepalive requests. Even a small request still
    // needs an actual acknowledgement; never retry it as an unversioned write.
    if (unloading && typeof Request !== 'undefined' && 'keepalive' in Request.prototype &&
        body.length <= KEEPALIVE_LIMIT - keepaliveBytes) {
      const bytes = new TextEncoder().encode(body).byteLength;
      if (bytes <= KEEPALIVE_LIMIT - keepaliveBytes) {
        reserved = bytes;
        keepaliveBytes += bytes;
      }
    }
    res = await fetchJsonWithTimeout('/api/bridge/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      ...(reserved ? { keepalive: true } : {}),
    }, timeoutMs ?? COLLAB_PUSH_TIMEOUT_MS);
  } catch (err) {
    const timedOut = err instanceof DOMException && ['AbortError', 'TimeoutError'].includes(err.name);
    return {
      kind: 'failed',
      status: 0,
      code: timedOut ? 'PUSH_RESULT_UNKNOWN' : 'PUSH_NETWORK_FAILED',
      message:
        err instanceof Error && err.message ? err.message : 'Collab push request failed',
      unknown: true,
    };
  } finally {
    keepaliveBytes -= reserved;
  }

  if (!res.ok) {
    const contentType = res.headers.get('content-type')?.toLowerCase() ?? '';
    if (res.status === 404 && !contentType.includes('application/json')) {
      return { kind: 'unavailable', reason: 'collab push API not found (404)' };
    }
    let message = `Collab push failed (HTTP ${res.status})`;
    let code: string | undefined;
    try {
      const body = (await res.json()) as { error?: unknown; code?: unknown };
      if (typeof body?.error === 'string' && body.error.trim()) message = body.error.trim();
      if (typeof body?.code === 'string' && body.code.trim()) code = body.code.trim();
    } catch {
      // Keep the HTTP-specific default message.
    }
    if (!code) {
      code =
        res.status === 409
          ? 'PUSH_CONFLICT'
          : res.status === 413
            ? 'PAYLOAD_TOO_LARGE'
            : undefined;
    }
    return { kind: 'failed', status: res.status, code, message, unknown: false };
  }

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    return {
      kind: 'failed',
      status: res.status,
      code: 'PUSH_RESULT_UNKNOWN',
      message: 'Collab push returned malformed JSON',
      unknown: true,
    };
  }
  const result = data as CollabPushResult | null;
  if (
    result &&
    result.ok === true &&
    result.workbook &&
    typeof result.workbook === 'object' &&
    result.workbook.id === params.workbook.id &&
    Array.isArray(result.workbook.sheets) &&
    typeof result.revision === 'number' &&
    Number.isFinite(result.revision)
  ) {
    return { kind: 'ok', result };
  }
  return {
    kind: 'failed',
    status: res.status,
    code: 'PUSH_RESULT_UNKNOWN',
    message: 'Collab push returned an invalid result',
    unknown: true,
  };
}

export async function pushWorkbookToCollabServer(params: {
  clientId: string;
  workbook: Workbook;
  baseRevision: number;
  baseWorkbook?: Workbook | null;
  timeoutMs?: number;
}): Promise<CollabPushResult | null> {
  const outcome = await pushWorkbookToCollabServerDetailed(params);
  return outcome.kind === 'ok' ? outcome.result : null;
}

export async function deleteWorkbookLocalOnly(id: string, expectedDraft?: Workbook): Promise<void> {
  try {
    const db = await getDb();
    if (!db) return;
    const tx = db.transaction([STORE_WORKBOOKS, STORE_META], 'readwrite');
    const done = tx.done;
    void done.catch(() => {});
    try {
      const previous: PersistedWorkbookSyncMeta | undefined =
        (await readLocal(tx.objectStore(STORE_META).get(syncMetaKey(id))))?.value;
      if (previous && previous.status !== 'synced') {
        if (!expectedDraft) return;
        const draft = await readLocal(tx.objectStore(STORE_WORKBOOKS).get(id));
        if (!draft || !areWorkbooksContentEqual(draft, expectedDraft)) return;
      }
      const r1 = tx.objectStore(STORE_WORKBOOKS).delete(id);
      const r2 = tx.objectStore(STORE_META).delete(syncMetaKey(id));
      await withDeadline(Promise.all([r1, r2, done]), IDB_TIMEOUT_MS, 'IndexedDB delete timed out');
      observedDrafts.delete(id);
    } catch (error) {
      try { tx.abort(); } catch { /* already settled */ }
      throw error;
    }
  } catch {
    // ignore
  }
}

export async function deleteWorkbookFromDb(id: string): Promise<boolean> {
  try {
    const res = await fetchJsonWithTimeout(`/api/workbooks/${encodeURIComponent(id)}`, { method: 'DELETE' });
    return res.ok && (await res.json() as { ok?: boolean })?.ok === true;
  } catch {
    // Unknown outcome. A retry is idempotent, and the draft must remain available.
    return false;
  }
}
