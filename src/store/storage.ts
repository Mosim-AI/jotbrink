import { openDB, type IDBPDatabase } from 'idb';
import { DEFAULT_GLOBAL_SETTINGS } from '../core/linkDisplay';
import type { GlobalSettings, LinkDisplayMode, StructureType, Workbook } from '../core/types';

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
}

const DB_NAME = 'jotbrink-db';
const DB_VERSION = 1;
const STORE_WORKBOOKS = 'workbooks';
const STORE_META = 'meta';

let dbPromise: Promise<IDBPDatabase> | null = null;
let lastDiskWorkbooksDir: string | null = null;

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function getDb(): Promise<IDBPDatabase> | null {
  if (!hasIndexedDb()) return null;
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_WORKBOOKS)) {
          db.createObjectStore(STORE_WORKBOOKS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'key' });
        }
      },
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
    const record = (await db.get(STORE_META, 'global-settings')) as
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
    await db.put(STORE_META, { key: 'global-settings', value: settings });
  } catch {
    // ignore storage errors gracefully
  }
}

export async function loadLastWorkbookId(): Promise<string | null> {
  try {
    const db = await getDb();
    if (!db) return null;
    const record = (await db.get(STORE_META, 'last-workbook-id')) as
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
    await db.put(STORE_META, { key: 'last-workbook-id', value: id });
  } catch {
    // ignore
  }
}

const OPEN_TABS_LS_KEY = 'jotbrink:open-workbook-ids';

export async function loadOpenWorkbookIds(): Promise<string[]> {
  try {
    const db = await getDb();
    if (db) {
      const record = (await db.get(STORE_META, 'open-workbook-ids')) as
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
    await db.put(STORE_META, { key: 'open-workbook-ids', value: unique });
  } catch {
    // ignore
  }
}

async function listWorkbooksFromIdb(): Promise<Workbook[]> {
  try {
    const db = await getDb();
    if (!db) return [];
    const all = (await db.getAll(STORE_WORKBOOKS)) as Workbook[];
    return all.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  } catch {
    return [];
  }
}

async function writeWorkbookToDiskApi(wb: Workbook): Promise<boolean> {
  if (typeof fetch === 'undefined') return false;
  try {
    const res = await fetch(`/api/workbooks/${encodeURIComponent(wb.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(wb),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { dir?: string };
    if (data.dir) lastDiskWorkbooksDir = data.dir;
    return true;
  } catch {
    return false;
  }
}

/**
 * 雙寫載入與自動遷移：合併本機磁碟 `~/.jotbrink/workbooks/` 與瀏覽器 IndexedDB，
 * 同 ID 取較新 updatedAt，並自動將僅存在瀏覽器的舊檔補寫至磁碟保護。
 */
export async function listWorkbooks(): Promise<Workbook[]> {
  const idbList = await listWorkbooksFromIdb();
  let diskList: Workbook[] = [];
  let diskAvailable = false;

  if (typeof fetch !== 'undefined') {
    try {
      const res = await fetch('/api/workbooks');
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

  const toBackfillToDisk: Workbook[] = [];
  const toBackfillToIdb: Workbook[] = [];

  for (const idbWb of idbList) {
    const diskWb = mergedMap.get(idbWb.id);
    if (!diskWb || (idbWb.updatedAt ?? 0) > (diskWb.updatedAt ?? 0)) {
      mergedMap.set(idbWb.id, idbWb);
      if (diskAvailable) toBackfillToDisk.push(idbWb);
    }
  }

  for (const diskWb of diskList) {
    const idbWb = idbList.find((w) => w.id === diskWb.id);
    if (!idbWb || (diskWb.updatedAt ?? 0) > (idbWb.updatedAt ?? 0)) {
      toBackfillToIdb.push(diskWb);
    }
  }

  // Silently sync discrepancies in background
  for (const wb of toBackfillToDisk) {
    void writeWorkbookToDiskApi(wb);
  }
  if (toBackfillToIdb.length > 0) {
    void (async () => {
      const db = await getDb();
      if (!db) return;
      for (const wb of toBackfillToIdb) {
        await db.put(STORE_WORKBOOKS, wb).catch(() => {});
      }
    })();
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
  const idbList = await listWorkbooksFromIdb();
  let diskSummaries: StoredWorkbookSummary[] = [];
  let diskAvailable = false;

  if (typeof fetch !== 'undefined') {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const res = await fetch('/api/workbooks?summary=1', { cache: 'no-store' });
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
            break;
          }
          if (Array.isArray(data.workbooks)) {
            diskSummaries = data.workbooks.map(toStoredWorkbookSummary);
            diskAvailable = true;
            break;
          }
        }
      } catch {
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

  // Only merge IndexedDB-only entries when offline OR for non-phantom local workbooks.
  // Avoid backfilling auto-generated offline welcome workbooks onto a server that already has files.
  const isWelcomeName = (name: string) =>
    /^(?:歡迎使用|欢迎使用|Welcome to)\b/i.test(name.trim());

  for (const idbWb of idbList) {
    const existing = merged.get(idbWb.id);
    if (!existing) {
      if (diskAvailable && diskSummaries.length > 0 && isWelcomeName(idbWb.name) && (idbWb.revision ?? 0) <= 1) {
        continue;
      }
      merged.set(idbWb.id, toStoredWorkbookSummary(idbWb));
    } else if ((idbWb.updatedAt ?? 0) > (existing.updatedAt ?? 0)) {
      merged.set(idbWb.id, toStoredWorkbookSummary(idbWb));
    }
  }

  const summaries = Array.from(merged.values()).sort(
    (a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
  );
  return { summaries, diskAvailable, diskIds };
}

/**
 * Query the authoritative local bridge for the workbook currently active on the host machine,
 * so fresh LAN / Tailscale / Quick Tunnel clients automatically join the same workbook.
 */
export async function fetchHostActiveWorkbookId(): Promise<string | null> {
  if (typeof fetch === 'undefined') return null;
  try {
    const res = await fetch('/api/bridge/status', { cache: 'no-store' });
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

export async function loadWorkbook(id: string): Promise<Workbook | null> {
  let idbWb: Workbook | null = null;
  try {
    const db = await getDb();
    if (db) {
      idbWb = ((await db.get(STORE_WORKBOOKS, id)) as Workbook | undefined) ?? null;
    }
  } catch {
    // ignore
  }

  let diskWb: Workbook | null = null;
  if (typeof fetch !== 'undefined') {
    try {
      const res = await fetch(`/api/workbooks/${encodeURIComponent(id)}`);
      if (res.ok) {
        const data = (await res.json()) as { workbook?: Workbook };
        diskWb = data.workbook ?? null;
      }
    } catch {
      // ignore
    }
  }

  if (diskWb && idbWb) {
    return (diskWb.updatedAt ?? 0) >= (idbWb.updatedAt ?? 0) ? diskWb : idbWb;
  }
  return diskWb ?? idbWb;
}

export async function saveWorkbookLocalCache(workbook: Workbook): Promise<void> {
  try {
    const db = await getDb();
    if (db) {
      await db.put(STORE_WORKBOOKS, workbook);
    }
  } catch {
    // ignore IndexedDB error
  }
}

export async function saveWorkbook(workbook: Workbook): Promise<{ diskSynced: boolean }> {
  await saveWorkbookLocalCache(workbook);
  const diskSynced = await writeWorkbookToDiskApi(workbook);
  return { diskSynced };
}

export interface CollabPushResult {
  ok: boolean;
  merged: boolean;
  revision: number;
  workbook: Workbook;
  deliveredPeers: number;
}

/**
 * L2 樂觀鎖版本推播至本機權威伺服器（自動 3-Way 合併並精準廣播至開啟同一檔的其他視窗）。
 */
export async function pushWorkbookToCollabServer(params: {
  clientId: string;
  workbook: Workbook;
  baseRevision: number;
  baseWorkbook?: Workbook | null;
}): Promise<CollabPushResult | null> {
  if (typeof fetch === 'undefined') return null;
  try {
    const res = await fetch('/api/bridge/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as CollabPushResult;
    if (data && data.ok && data.workbook) {
      return data;
    }
  } catch {
    // offline or local server unavailable
  }
  return null;
}

/**
 * 關閉分頁或隱藏頁面瞬間的同步送出機制（透過 navigator.sendBeacon 送往本機磁碟）。
 */
export function flushWorkbookBeacon(workbook: Workbook): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') {
    return false;
  }
  try {
    const blob = new Blob([JSON.stringify(workbook)], { type: 'application/json' });
    return navigator.sendBeacon('/api/workbooks/beacon', blob);
  } catch {
    return false;
  }
}

export async function deleteWorkbookFromDb(id: string): Promise<void> {
  try {
    const db = await getDb();
    if (db) {
      await db.delete(STORE_WORKBOOKS, id);
    }
  } catch {
    // ignore
  }

  if (typeof fetch !== 'undefined') {
    try {
      await fetch(`/api/workbooks/${encodeURIComponent(id)}`, { method: 'DELETE' });
    } catch {
      // ignore
    }
  }
}
