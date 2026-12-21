import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { allowDataRequest, allowHostWrite, type TrustedProxyOrigins } from './endpointPermissions.ts';
import { isDirectLoopbackRequest } from './requestSecurity.ts';
import path from 'node:path';
import {
  deriveFontDisplayName,
  detectFontFormatFromFilename,
  getFontMimeType,
  MAX_CUSTOM_FONT_BYTES,
  validateFontBinaryMagic,
} from '../src/core/fonts.ts';
import type { CustomFontRecord } from '../src/core/types.ts';
import { resolveDataBaseDir } from './dataPaths.ts';

export function getFontsDirPath(): string {
  return path.join(resolveDataBaseDir(), 'fonts');
}

function getManifestPath(fontsDir = getFontsDirPath()): string {
  return path.join(fontsDir, 'manifest.json');
}

function sanitizeStoredFilename(raw: string): string {
  const base = raw.trim().replace(/^.*[\\/]/, '').replace(/[^\w.\-\u4e00-\u9fff ]+/g, '_');
  return (base || 'custom-font.ttf').slice(0, 120);
}

function isSafeFontId(id: string): boolean {
  return /^fnt_[a-zA-Z0-9_-]{6,32}$/.test(id);
}

export async function listCustomFontsFromDisk(
  fontsDir = getFontsDirPath()
): Promise<{ fontsDir: string; fonts: CustomFontRecord[] }> {
  try {
    const raw = await fs.readFile(getManifestPath(fontsDir), 'utf-8');
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return { fontsDir, fonts: [] };
    }
    const valid: CustomFontRecord[] = [];
    for (const item of parsed) {
      if (
        !item ||
        typeof item !== 'object' ||
        typeof (item as CustomFontRecord).id !== 'string' ||
        !isSafeFontId((item as CustomFontRecord).id) ||
        typeof (item as CustomFontRecord).family !== 'string' ||
        typeof (item as CustomFontRecord).format !== 'string'
      ) {
        continue;
      }
      const rec = item as CustomFontRecord;
      const binPath = path.join(fontsDir, `${rec.id}.${rec.format}`);
      try {
        await fs.access(binPath);
        valid.push({
          ...rec,
          url: `/api/fonts/${encodeURIComponent(rec.id)}/file`,
        });
      } catch {
        // Binary file was deleted externally; skip stale manifest entry
      }
    }
    return { fontsDir, fonts: valid };
  } catch {
    return { fontsDir, fonts: [] };
  }
}

async function writeManifestAtomic(
  fonts: CustomFontRecord[],
  fontsDir = getFontsDirPath()
): Promise<void> {
  await fs.mkdir(fontsDir, { recursive: true });
  const manifestPath = getManifestPath(fontsDir);
  const tmpPath = `${manifestPath}.${Date.now()}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(fonts, null, 2) + '\n', 'utf-8');
  await fs.rename(tmpPath, manifestPath);
}

export async function saveCustomFontToDisk(
  params: {
    filename: string;
    name?: string;
    bytes: Buffer;
  },
  fontsDir = getFontsDirPath()
): Promise<CustomFontRecord> {
  const safeFilename = sanitizeStoredFilename(params.filename);
  const format = detectFontFormatFromFilename(safeFilename);
  if (!format) {
    throw new Error('Unsupported font format. Please upload .ttf, .otf, .woff, or .woff2');
  }
  if (!params.bytes || params.bytes.length === 0) {
    throw new Error('Font file is empty');
  }
  if (params.bytes.length > MAX_CUSTOM_FONT_BYTES) {
    throw new Error(`Font file exceeds maximum size (${Math.round(MAX_CUSTOM_FONT_BYTES / (1024 * 1024))} MB)`);
  }
  if (!validateFontBinaryMagic(params.bytes, format)) {
    throw new Error('Invalid font binary signature. Please verify the file is a valid font.');
  }

  const shortToken = crypto.randomBytes(6).toString('hex');
  const id = `fnt_${shortToken}`;
  const displayName = (params.name?.trim() || deriveFontDisplayName(safeFilename)).slice(0, 64);
  const family = `JBFont_${shortToken}`;

  await fs.mkdir(fontsDir, { recursive: true });
  const binPath = path.join(fontsDir, `${id}.${format}`);
  const tmpBin = `${binPath}.${Date.now()}.tmp`;
  await fs.writeFile(tmpBin, params.bytes);
  await fs.rename(tmpBin, binPath);

  const record: CustomFontRecord = {
    id,
    name: displayName,
    family,
    filename: safeFilename,
    format,
    sizeBytes: params.bytes.length,
    uploadedAt: Date.now(),
    url: `/api/fonts/${encodeURIComponent(id)}/file`,
  };

  const existing = await listCustomFontsFromDisk(fontsDir);
  await writeManifestAtomic([record, ...existing.fonts], fontsDir);
  return record;
}

export async function deleteCustomFontFromDisk(
  fontId: string,
  fontsDir = getFontsDirPath()
): Promise<boolean> {
  if (!isSafeFontId(fontId)) return false;
  const { fonts } = await listCustomFontsFromDisk(fontsDir);
  const target = fonts.find((f) => f.id === fontId);
  if (!target) return false;

  const binPath = path.join(fontsDir, `${target.id}.${target.format}`);
  await fs.unlink(binPath).catch(() => {});
  const next = fonts.filter((f) => f.id !== fontId);
  await writeManifestAtomic(next, fontsDir);
  return true;
}

export async function readCustomFontBinaryFromDisk(
  fontId: string,
  fontsDir = getFontsDirPath()
): Promise<{ record: CustomFontRecord; bytes: Buffer } | null> {
  if (!isSafeFontId(fontId)) return null;
  const { fonts } = await listCustomFontsFromDisk(fontsDir);
  const record = fonts.find((f) => f.id === fontId);
  if (!record) return null;
  try {
    const binPath = path.join(fontsDir, `${record.id}.${record.format}`);
    const bytes = await fs.readFile(binPath);
    return { record, bytes };
  } catch {
    return null;
  }
}

async function readRawBody(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new Error('Payload too large');
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

function safeDecodeHeader(val: string | string[] | undefined): string {
  const str = Array.isArray(val) ? val[0] : val;
  if (!str) return '';
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

export async function handleFontsHttp(
  req: IncomingMessage,
  res: ServerResponse,
  getTrustedProxyOrigins?: TrustedProxyOrigins
): Promise<boolean> {
  const rawUrl = req.url ?? '';
  if (!rawUrl.startsWith('/api/fonts')) {
    return false;
  }

  if (req.method === 'GET') {
    if (!(await allowDataRequest(req, res, getTrustedProxyOrigins))) return true;
  } else if (req.method === 'POST' || req.method === 'DELETE') {
    if (!allowHostWrite(req, res)) return true;
  }
  const local = isDirectLoopbackRequest(req);

  const parsedUrl = new URL(rawUrl, 'http://localhost');
  const pathname = parsedUrl.pathname;

  try {
    // GET /api/fonts -> list uploaded custom fonts
    if (pathname === '/api/fonts' && req.method === 'GET') {
      const data = await listCustomFontsFromDisk();
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify({ ok: true, fontsDir: local ? data.fontsDir : null, fonts: data.fonts }));
      return true;
    }

    // POST /api/fonts -> upload raw font binary (or JSON base64)
    if (pathname === '/api/fonts' && req.method === 'POST') {
      const contentType = (req.headers['content-type'] ?? '').toLowerCase();
      let filename = safeDecodeHeader(req.headers['x-font-filename']);
      let displayName = safeDecodeHeader(req.headers['x-font-name']);
      let bytes: Buffer;

      if (contentType.includes('application/json')) {
        // Base64 expands size by ~34%
        const rawBuf = await readRawBody(req, Math.ceil(MAX_CUSTOM_FONT_BYTES * 1.4));
        const body = JSON.parse(rawBuf.toString('utf-8')) as {
          filename?: string;
          name?: string;
          dataBase64?: string;
        };
        filename = body.filename ?? filename;
        displayName = body.name ?? displayName;
        if (!body.dataBase64 || typeof body.dataBase64 !== 'string') {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ ok: false, error: 'Missing font binary data' }));
          return true;
        }
        const cleaned = body.dataBase64.replace(/^data:[^,]+,/, '');
        bytes = Buffer.from(cleaned, 'base64');
      } else {
        bytes = await readRawBody(req, MAX_CUSTOM_FONT_BYTES);
      }

      if (!filename) {
        res.statusCode = 400;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ ok: false, error: 'Missing font filename header' }));
        return true;
      }

      const record = await saveCustomFontToDisk({
        filename,
        name: displayName || undefined,
        bytes,
      });

      res.statusCode = 201;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify({ ok: true, font: record }));
      return true;
    }

    // GET /api/fonts/:id/file -> stream binary font asset
    const fileMatch = pathname.match(/^\/api\/fonts\/([^/]+)\/file$/);
    if (fileMatch && req.method === 'GET') {
      const fontId = decodeURIComponent(fileMatch[1]);
      const found = await readCustomFontBinaryFromDisk(fontId);
      if (!found) {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ ok: false, error: 'Font not found' }));
        return true;
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', getFontMimeType(found.record.format));
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Content-Length', String(found.bytes.length));
      res.end(found.bytes);
      return true;
    }

    // DELETE /api/fonts/:id -> remove uploaded font binary + manifest entry
    const itemMatch = pathname.match(/^\/api\/fonts\/([^/]+)$/);
    if (itemMatch && req.method === 'DELETE') {
      const fontId = decodeURIComponent(itemMatch[1]);
      const deleted = await deleteCustomFontFromDisk(fontId);
      res.statusCode = deleted ? 200 : 404;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify({ ok: deleted, id: fontId }));
      return true;
    }

    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
    return true;
  } catch (err) {
    const msg = local && err instanceof Error ? err.message : 'Font API error';
    const isClientErr = /Unsupported|empty|exceeds|Invalid|too large|Missing/i.test(msg);
    res.statusCode = isClientErr ? 400 : 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ ok: false, error: msg }));
    return true;
  }
}
