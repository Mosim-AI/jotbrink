import fs from 'node:fs/promises';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Workbook } from '../src/core/types.ts';
import {
  isWorkbookJsonFilename,
  LEGACY_WORKBOOK_FILE_EXT,
  resolveDataBaseDir,
  WORKBOOK_FILE_EXT,
} from './dataPaths.ts';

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
  const resolvedBase = path.resolve(workbooksDir);
  if (!full.startsWith(resolvedBase)) {
    throw new Error('Invalid file path');
  }
  return full;
}

function getLegacyWorkbookFilePath(id: string, workbooksDir = getDefaultWorkbooksDir()): string {
  const safeId = sanitizeWorkbookId(id);
  const full = path.resolve(workbooksDir, `${safeId}${LEGACY_WORKBOOK_FILE_EXT}`);
  const resolvedBase = path.resolve(workbooksDir);
  if (!full.startsWith(resolvedBase)) {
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
  res: ServerResponse
): Promise<boolean> {
  const reqUrl = req.url ?? '';
  if (!reqUrl.startsWith('/api/workbooks')) {
    return false;
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  try {
    const parsedUrl = new URL(reqUrl, 'http://localhost');
    const pathname = parsedUrl.pathname;

    // 1. List all workbooks on disk
    if (pathname === '/api/workbooks' && req.method === 'GET') {
      const data = await listWorkbooksFromDisk();
      res.statusCode = 200;
      res.end(JSON.stringify(data));
      return true;
    }

    // 2. Unload-safe sendBeacon save endpoint
    if (pathname === '/api/workbooks/beacon' && req.method === 'POST') {
      const body = (await readJsonBody(req)) as Workbook;
      const saved = await writeWorkbookToDisk(body);
      res.statusCode = 200;
      res.end(JSON.stringify({ ok: true, ...saved }));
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
        res.end(JSON.stringify({ ok: true, ...saved }));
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
      JSON.stringify({ error: err instanceof Error ? err.message : 'Failed to read or write disk workbook' })
    );
    return true;
  }
}
