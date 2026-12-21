import fs from 'node:fs/promises';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { allowDataRequest, type TrustedProxyOrigins } from './endpointPermissions.ts';
import { isDirectLoopbackRequest, isSafeContainedPath } from './requestSecurity.ts';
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
  workbooksDir = getDefaultWorkbooksDir()
): Promise<{ dir: string; workbooks: Workbook[] }> {
  try {
    await fs.mkdir(workbooksDir, { recursive: true });
    const entries = await fs.readdir(workbooksDir);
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
      try {
        const raw = await fs.readFile(path.join(workbooksDir, file), 'utf-8');
        const parsed = JSON.parse(raw) as Workbook;
        if (parsed && typeof parsed.id === 'string' && Array.isArray(parsed.sheets) && parsed.sheets.length > 0) {
          if (!byId.has(parsed.id)) {
            byId.set(parsed.id, parsed);
          }
        }
      } catch {
        // Skip corrupted file gracefully without crashing list
      }
    }

    const workbooks = Array.from(byId.values());
    workbooks.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
    return { dir: workbooksDir, workbooks };
  } catch {
    return { dir: workbooksDir, workbooks: [] };
  }
}

export async function listWorkbookSummariesFromDisk(
  workbooksDir = getDefaultWorkbooksDir()
): Promise<{ dir: string; summaries: DiskWorkbookSummary[] }> {
  try {
    await fs.mkdir(workbooksDir, { recursive: true });
    const entries = await fs.readdir(workbooksDir);
    const jsonFiles = entries
      .filter((f) => isWorkbookJsonFilename(f))
      .sort((a, b) => {
        const aNew = a.endsWith(WORKBOOK_FILE_EXT) ? 0 : 1;
        const bNew = b.endsWith(WORKBOOK_FILE_EXT) ? 0 : 1;
        return aNew - bNew || a.localeCompare(b);
      });
    const byId = new Map<string, DiskWorkbookSummary>();

    for (const file of jsonFiles) {
      const fullPath = path.join(workbooksDir, file);
      try {
        const stat = await fs.stat(fullPath);
        const cached = summaryCache.get(fullPath);
        let summary: DiskWorkbookSummary | null = null;
        if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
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
          }
        }
        if (summary && !byId.has(summary.id)) {
          byId.set(summary.id, summary);
        }
      } catch {
        // Skip corrupted file gracefully
      }
    }

    const summaries = Array.from(byId.values());
    summaries.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
    return { dir: workbooksDir, summaries };
  } catch {
    return { dir: workbooksDir, summaries: [] };
  }
}

export async function readWorkbookFromDisk(
  id: string,
  workbooksDir = getDefaultWorkbooksDir()
): Promise<Workbook | null> {
  const primaryPath = getWorkbookFilePath(id, workbooksDir);
  try {
    const raw = await fs.readFile(primaryPath, 'utf-8');
    return JSON.parse(raw) as Workbook;
  } catch {
    try {
      const legacyPath = getLegacyWorkbookFilePath(id, workbooksDir);
      const raw = await fs.readFile(legacyPath, 'utf-8');
      return JSON.parse(raw) as Workbook;
    } catch {
      return null;
    }
  }
}

export async function writeWorkbookToDisk(
  workbook: Workbook,
  workbooksDir = getDefaultWorkbooksDir()
): Promise<{ filePath: string; dir: string }> {
  if (!workbook || typeof workbook.id !== 'string' || !Array.isArray(workbook.sheets)) {
    throw new Error('Invalid workbook data');
  }
  await fs.mkdir(workbooksDir, { recursive: true });
  const filePath = getWorkbookFilePath(workbook.id, workbooksDir);
  const tmpPath = `${filePath}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(workbook, null, 2) + '\n', 'utf-8');
  await fs.rename(tmpPath, filePath);
  return { filePath, dir: workbooksDir };
}

export async function deleteWorkbookFromDisk(
  id: string,
  workbooksDir = getDefaultWorkbooksDir()
): Promise<boolean> {
  let deleted = false;
  for (const targetPath of [
    getWorkbookFilePath(id, workbooksDir),
    getLegacyWorkbookFilePath(id, workbooksDir),
  ]) {
    try {
      await fs.unlink(targetPath);
      deleted = true;
    } catch {
      // Ignore if absent
    }
  }
  return deleted;
}

async function readJsonBody(req: IncomingMessage, maxBytes = 25 * 1024 * 1024): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new Error('File size exceeds limit (25MB)');
    }
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString('utf-8').trim();
  return text ? JSON.parse(text) : {};
}

export async function handleWorkbooksHttp(
  req: IncomingMessage,
  res: ServerResponse,
  getTrustedProxyOrigins?: TrustedProxyOrigins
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
        const data = await listWorkbookSummariesFromDisk();
        res.statusCode = 200;
        res.end(JSON.stringify(local ? data : { ...data, dir: null }));
        return true;
      }
      const data = await listWorkbooksFromDisk();
      res.statusCode = 200;
      res.end(JSON.stringify(local ? data : { ...data, dir: null }));
      return true;
    }

    // 2. Unload-safe sendBeacon save endpoint
    if (pathname === '/api/workbooks/beacon' && req.method === 'POST') {
      const body = (await readJsonBody(req)) as Workbook;
      const saved = await writeWorkbookToDisk(body);
      res.statusCode = 200;
      res.end(JSON.stringify({ ok: true, ...(local ? saved : { dir: null, filePath: null }) }));
      return true;
    }

    // 3. Single workbook GET / PUT / DELETE by ID
    const match = pathname.match(/^\/api\/workbooks\/([^/]+)$/);
    if (match) {
      const id = decodeURIComponent(match[1]);

      if (req.method === 'GET') {
        const wb = await readWorkbookFromDisk(id);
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
        const body = (await readJsonBody(req)) as Workbook;
        const wb: Workbook = { ...body, id: body.id || id };
        const saved = await writeWorkbookToDisk(wb);
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: true, ...(local ? saved : { dir: null, filePath: null }) }));
        return true;
      }

      if (req.method === 'DELETE') {
        await deleteWorkbookFromDisk(id);
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: true }));
        return true;
      }
    }

    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return true;
  } catch (err) {
    res.statusCode = 422;
    res.end(
      JSON.stringify({ error: local && err instanceof Error ? err.message : 'Failed to read or write disk workbook' })
    );
    return true;
  }
}
