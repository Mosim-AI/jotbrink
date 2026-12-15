import { openDB, type IDBPDatabase } from 'idb';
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

let historyDbPromise: Promise<IDBPDatabase> | null = null;

function getHistoryDb(): Promise<IDBPDatabase> | null {
  if (typeof indexedDB === 'undefined') return null;
  if (!historyDbPromise) {
    historyDbPromise = openDB(HISTORY_DB_NAME, 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(HISTORY_STORE)) {
          db.createObjectStore(HISTORY_STORE);
        }
      },
    });
  }
  return historyDbPromise;
}

async function kvGet<T>(key: string): Promise<T | undefined> {
  const db = await getHistoryDb();
  if (!db) return undefined;
  return (await db.get(HISTORY_STORE, key)) as T | undefined;
}

async function kvSet(key: string, value: unknown): Promise<void> {
  const db = await getHistoryDb();
  if (!db) return;
  await db.put(HISTORY_STORE, value, key);
}

async function kvDel(key: string): Promise<void> {
  const db = await getHistoryDb();
  if (!db) return;
  await db.delete(HISTORY_STORE, key);
}

async function readIdbIndex(workbookId: string): Promise<WorkbookSnapshotMeta[]> {
  try {
    const list = await kvGet<WorkbookSnapshotMeta[]>(`${IDB_INDEX_PREFIX}${workbookId}`);
    return Array.isArray(list) ? list.sort((a, b) => b.createdAt - a.createdAt) : [];
  } catch {
    return [];
  }
}

async function createSnapshotInIdb(params: {
  workbook: Workbook;
  trigger: SnapshotTrigger;
  label: string;
  pinned?: boolean;
}): Promise<{
  skipped: boolean;
  meta: WorkbookSnapshotMeta;
  snapshots: WorkbookSnapshotMeta[];
  dir: string | null;
  diskBacked: boolean;
}> {
  const { workbook, trigger, label } = params;
  const existing = await readIdbIndex(workbook.id);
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
    label: label.trim() || (trigger === 'manual' ? t('history.fallback.manual') : t('history.fallback.auto')),
    pinned: params.pinned ?? trigger === 'manual',
    sheetCount: workbook.sheets.length,
    topicCount: countWorkbookTopics(workbook),
    linkCount: countWorkbookLinks(workbook),
    sizeBytes: serialized.length,
    contentHash,
  };

  const record: WorkbookSnapshotRecord = { meta, workbook };
  await kvSet(`${IDB_SNAP_PREFIX}${workbook.id}:${snapId}`, record);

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
  await kvSet(`${IDB_INDEX_PREFIX}${workbook.id}`, kept);
  await Promise.all(
    pruned.map((old) => kvDel(`${IDB_SNAP_PREFIX}${workbook.id}:${old.id}`).catch(() => {}))
  );

  return { skipped: false, meta, snapshots: kept, dir: null, diskBacked: false };
}

export async function listWorkbookSnapshots(workbookId: string): Promise<{
  dir: string | null;
  snapshots: WorkbookSnapshotMeta[];
  diskBacked: boolean;
}> {
  if (typeof fetch !== 'undefined') {
    try {
      const res = await fetch(`/api/history/${encodeURIComponent(workbookId)}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const data = (await res.json()) as {
          dir?: string;
          snapshots?: WorkbookSnapshotMeta[];
        };
        return {
          dir: data.dir ?? null,
          snapshots: Array.isArray(data.snapshots) ? data.snapshots : [],
          diskBacked: true,
        };
      }
    } catch {
      // Fallback to IndexedDB
    }
  }

  return {
    dir: null,
    snapshots: await readIdbIndex(workbookId),
    diskBacked: false,
  };
}

export async function createWorkbookSnapshot(params: {
  workbook: Workbook;
  trigger: SnapshotTrigger;
  label: string;
  pinned?: boolean;
}): Promise<{
  skipped: boolean;
  meta: WorkbookSnapshotMeta;
  snapshots: WorkbookSnapshotMeta[];
  dir: string | null;
  diskBacked: boolean;
}> {
  if (typeof fetch !== 'undefined') {
    try {
      const res = await fetch(`/api/history/${encodeURIComponent(params.workbook.id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          skipped?: boolean;
          meta: WorkbookSnapshotMeta;
          snapshots: WorkbookSnapshotMeta[];
          dir?: string;
        };
        return {
          skipped: Boolean(data.skipped),
          meta: data.meta,
          snapshots: data.snapshots ?? [],
          dir: data.dir ?? null,
          diskBacked: true,
        };
      }
    } catch {
      // Fallback to IndexedDB
    }
  }

  return createSnapshotInIdb(params);
}

export async function loadWorkbookSnapshot(
  workbookId: string,
  snapshotId: string
): Promise<WorkbookSnapshotRecord | null> {
  if (typeof fetch !== 'undefined') {
    try {
      const res = await fetch(
        `/api/history/${encodeURIComponent(workbookId)}/${encodeURIComponent(snapshotId)}`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const data = (await res.json()) as { snapshot?: WorkbookSnapshotRecord };
        if (data.snapshot) return data.snapshot;
      }
    } catch {
      // Fallback to IndexedDB
    }
  }

  try {
    return (await kvGet<WorkbookSnapshotRecord>(`${IDB_SNAP_PREFIX}${workbookId}:${snapshotId}`)) ?? null;
  } catch {
    return null;
  }
}

export async function updateWorkbookSnapshotMeta(
  workbookId: string,
  snapshotId: string,
  patch: { pinned?: boolean; label?: string }
): Promise<{ meta: WorkbookSnapshotMeta; snapshots: WorkbookSnapshotMeta[] } | null> {
  if (typeof fetch !== 'undefined') {
    try {
      const res = await fetch(
        `/api/history/${encodeURIComponent(workbookId)}/${encodeURIComponent(snapshotId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        }
      );
      if (res.ok) {
        const data = (await res.json()) as {
          meta: WorkbookSnapshotMeta;
          snapshots: WorkbookSnapshotMeta[];
        };
        return { meta: data.meta, snapshots: data.snapshots ?? [] };
      }
    } catch {
      // Fallback to IndexedDB
    }
  }

  const list = await readIdbIndex(workbookId);
  const idx = list.findIndex((s) => s.id === snapshotId);
  if (idx < 0) return null;
  const updated: WorkbookSnapshotMeta = {
    ...list[idx],
    ...(typeof patch.pinned === 'boolean' ? { pinned: patch.pinned } : {}),
    ...(typeof patch.label === 'string' && patch.label.trim() ? { label: patch.label.trim() } : {}),
  };
  const nextList = list.map((item, i) => (i === idx ? updated : item));
  await kvSet(`${IDB_INDEX_PREFIX}${workbookId}`, nextList);
  const rec = await kvGet<WorkbookSnapshotRecord>(`${IDB_SNAP_PREFIX}${workbookId}:${snapshotId}`);
  if (rec) {
    rec.meta = updated;
    await kvSet(`${IDB_SNAP_PREFIX}${workbookId}:${snapshotId}`, rec);
  }
  return { meta: updated, snapshots: nextList };
}

export async function deleteWorkbookSnapshot(
  workbookId: string,
  snapshotId: string
): Promise<{ snapshots: WorkbookSnapshotMeta[] }> {
  if (typeof fetch !== 'undefined') {
    try {
      const res = await fetch(
        `/api/history/${encodeURIComponent(workbookId)}/${encodeURIComponent(snapshotId)}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        const data = (await res.json()) as { snapshots?: WorkbookSnapshotMeta[] };
        return { snapshots: data.snapshots ?? [] };
      }
    } catch {
      // Fallback to IndexedDB
    }
  }

  const list = (await readIdbIndex(workbookId)).filter((s) => s.id !== snapshotId);
  await kvSet(`${IDB_INDEX_PREFIX}${workbookId}`, list);
  await kvDel(`${IDB_SNAP_PREFIX}${workbookId}:${snapshotId}`).catch(() => {});
  return { snapshots: list };
}
