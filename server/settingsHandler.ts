import fs from 'node:fs/promises';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { mergeGlobalSettings } from '../src/core/linkDisplay.ts';
import type { GlobalSettings } from '../src/core/types.ts';
import { resolveDataBaseDir } from './dataPaths.ts';

export function getDefaultSettingsFilePath(): string {
  return path.join(resolveDataBaseDir(), 'settings.json');
}

export async function readSettingsFromDisk(
  filePath = getDefaultSettingsFilePath()
): Promise<{ filePath: string; settings: GlobalSettings; existed: boolean }> {
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<GlobalSettings>;
    return {
      filePath,
      settings: mergeGlobalSettings(parsed),
      existed: true,
    };
  } catch {
    return {
      filePath,
      settings: mergeGlobalSettings(null),
      existed: false,
    };
  }
}

export async function writeSettingsToDisk(
  incoming: Partial<GlobalSettings>,
  filePath = getDefaultSettingsFilePath()
): Promise<{ filePath: string; settings: GlobalSettings }> {
  const merged = mergeGlobalSettings(incoming);
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });

  const tmpPath = `${filePath}.${Date.now()}.tmp`;
  const json = JSON.stringify(merged, null, 2) + '\n';
  await fs.writeFile(tmpPath, json, 'utf-8');
  await fs.rename(tmpPath, filePath);

  return { filePath, settings: merged };
}

async function readJsonBody(req: IncomingMessage, maxBytes = 512 * 1024): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new Error('Settings payload too large');
    }
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString('utf-8').trim();
  return text ? JSON.parse(text) : {};
}

export async function handleSettingsHttp(
  req: IncomingMessage,
  res: ServerResponse
): Promise<boolean> {
  const reqUrl = req.url ?? '';
  if (!reqUrl.startsWith('/api/settings')) {
    return false;
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  try {
    if (req.method === 'GET') {
      const data = await readSettingsFromDisk();
      // If file did not exist yet, initialize it so the user immediately sees the persistent file on disk
      if (!data.existed) {
        await writeSettingsToDisk(data.settings, data.filePath).catch(() => {});
      }
      res.statusCode = 200;
      res.end(JSON.stringify({ filePath: data.filePath, settings: data.settings }));
      return true;
    }

    if (req.method === 'PUT' || req.method === 'POST') {
      const body = (await readJsonBody(req)) as Partial<GlobalSettings>;
      const saved = await writeSettingsToDisk(body);
      res.statusCode = 200;
      res.end(JSON.stringify({ ok: true, filePath: saved.filePath, settings: saved.settings }));
      return true;
    }

    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return true;
  } catch (err) {
    res.statusCode = 500;
    res.end(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Failed to read or write standalone settings file' })
    );
    return true;
  }
}
