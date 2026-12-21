import fs from 'node:fs/promises';
import path from 'node:path';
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
import { sanitizeWorkbookId } from './workbooksHandler.ts';

export const MAX_AUTO_SNAPSHOTS_PER_WORKBOOK = 30;
const DEDUP_WINDOW_MS = 5_000;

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

async function writeAtomicJson(filePath: string, data: unknown): Promise<number> {
  const text = JSON.stringify(data, null, 2) + '\n';
  const tmpPath = `${filePath}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
  await fs.writeFile(tmpPath, text, 'utf-8');
  await fs.rename(tmpPath, filePath);
  return Buffer.byteLength(text, 'utf-8');
}

async function readIndex(wbDir: string): Promise<WorkbookSnapshotMeta[]> {
  try {
    const raw = await fs.readFile(getIndexFilePath(wbDir), 'utf-8');
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return (parsed as WorkbookSnapshotMeta[]).sort((a, b) => b.createdAt - a.createdAt);
    }
  } catch {
    // No index yet
  }
  return [];
}

export async function listSnapshotsFromDisk(
  workbookId: string,
  historyBaseDir = getDefaultHistoryBaseDir()
): Promise<{ dir: string; snapshots: WorkbookSnapshotMeta[] }> {
  const wbDir = getWorkbookHistoryDir(workbookId, historyBaseDir);
  try {
    const snapshots = await readIndex(wbDir);
    return { dir: wbDir, snapshots };
  } catch {
    return { dir: wbDir, snapshots: [] };
  }
}

export async function createSnapshotOnDisk(
  params: {
    workbook: Workbook;
    trigger: SnapshotTrigger;
    label: string;
    pinned?: boolean;
    maxAutoSnapshots?: number;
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

  const wbDir = getWorkbookHistoryDir(workbook.id, historyBaseDir);
  await fs.mkdir(wbDir, { recursive: true });

  const existing = await readIndex(wbDir);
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

  const snapshotId = `snap_${now}_${Math.random().toString(36).slice(2, 8)}`;
  const pinned = params.pinned ?? trigger === 'manual';

  const meta: WorkbookSnapshotMeta = {
    id: snapshotId,
    workbookId: workbook.id,
    workbookName: workbook.name,
    createdAt: now,
    trigger,
    label: label.trim() || (trigger === 'manual' ? 'Manual Milestone' : 'Auto Safety Backup'),
    pinned,
    sheetCount: workbook.sheets.length,
    topicCount: countWorkbookTopics(workbook),
    linkCount: countWorkbookLinks(workbook),
    sizeBytes: 0,
    contentHash,
  };

  const record: WorkbookSnapshotRecord = { meta, workbook };
  const snapPath = getSnapshotFilePath(wbDir, snapshotId);
  meta.sizeBytes = await writeAtomicJson(snapPath, record);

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

  await writeAtomicJson(getIndexFilePath(wbDir), kept);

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
  await writeAtomicJson(getIndexFilePath(wbDir), nextList);

  // Keep meta inside full snapshot record in sync too
  const record = await readSnapshotFromDisk(workbookId, snapshotId, historyBaseDir);
  if (record) {
    record.meta = updated;
    await writeAtomicJson(getSnapshotFilePath(wbDir, snapshotId), record);
  }

  return { meta: updated, snapshots: nextList };
}

export async function deleteSnapshotFromDisk(
  workbookId: string,
  snapshotId: string,
  historyBaseDir = getDefaultHistoryBaseDir()
): Promise<{ snapshots: WorkbookSnapshotMeta[] }> {
  const wbDir = getWorkbookHistoryDir(workbookId, historyBaseDir);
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
}

async function readJsonBody(req: IncomingMessage, maxBytes = 25 * 1024 * 1024): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new Error('Snapshot payload exceeds limit (25MB)');
    }
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString('utf-8').trim();
  return text ? (JSON.parse(text) as Record<string, unknown>) : {};
}

export async function handleHistoryHttp(
  req: IncomingMessage,
  res: ServerResponse,
  getTrustedProxyOrigins?: TrustedProxyOrigins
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
        const result = await listSnapshotsFromDisk(workbookId);
        res.statusCode = 200;
        res.end(JSON.stringify(local ? result : { ...result, dir: null }));
        return true;
      }

      if (req.method === 'POST') {
        const body = await readJsonBody(req);
        const workbook = body.workbook as Workbook | undefined;
        const trigger = (body.trigger as SnapshotTrigger | undefined) ?? 'manual';
        const label = String(body.label ?? '');
        const pinned = typeof body.pinned === 'boolean' ? body.pinned : undefined;
        if (!workbook) {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: 'Missing workbook data' }));
          return true;
        }
        const created = await createSnapshotOnDisk({
          workbook: { ...workbook, id: workbook.id || workbookId },
          trigger,
          label,
          pinned,
        });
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
        const snapshot = await readSnapshotFromDisk(workbookId, snapshotId);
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
    res.statusCode = 422;
    res.end(
      JSON.stringify({ error: local && err instanceof Error ? err.message : 'Version history operation failed' })
    );
    return true;
  }
}
