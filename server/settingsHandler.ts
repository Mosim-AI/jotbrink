import fs from 'node:fs/promises';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { allowDataRequest, allowHostWrite, type TrustedProxyOrigins } from './endpointPermissions.ts';
import { isDirectLoopbackRequest } from './requestSecurity.ts';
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

// mergeGlobalSettings also preserves unknown legacy fields. Only send UI preferences.
function sharedSettings(settings: GlobalSettings) {
  const keys = [
    'schemaVersion', 'locale', 'customLanguagePacks', 'uiMode', 'autoFetchLinkOnPaste',
    'defaultLinkDisplayMode', 'separateMediaLinkRules', 'videoLinkDisplayMode',
    'webpageLinkDisplayMode', 'defaultThumbnailSize', 'imagePasteBehavior',
    'defaultCanvasLeftDrag', 'snapToGrid', 'gridSize', 'customThemes', 'inkSavedColors',
    'enableFloatingSearchBar', 'syncUiChromeWithTheme', 'lockedUiThemeId',
    'customKeybindings', 'fontPreference', 'fontCustomFamilyName',
  ] satisfies (keyof GlobalSettings)[];
  return { ...Object.fromEntries(keys.map((key) => [key, settings[key]])), agentProfiles: [] };
}

export async function handleSettingsHttp(
  req: IncomingMessage,
  res: ServerResponse,
  getTrustedProxyOrigins?: TrustedProxyOrigins
): Promise<boolean> {
  const reqUrl = req.url ?? '';
  if (!reqUrl.startsWith('/api/settings')) {
    return false;
  }

  if (req.method === 'GET') {
    if (!(await allowDataRequest(req, res, getTrustedProxyOrigins))) return true;
  } else if (req.method === 'PUT' || req.method === 'POST') {
    if (!allowHostWrite(req, res)) return true;
  }
  const local = isDirectLoopbackRequest(req);

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  try {
    if (req.method === 'GET') {
      const data = await readSettingsFromDisk();
      res.statusCode = 200;
      res.end(JSON.stringify({
        filePath: local ? data.filePath : null,
        settings: local ? data.settings : sharedSettings(data.settings),
      }));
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
      JSON.stringify({ error: local && err instanceof Error ? err.message : 'Failed to read or write standalone settings file' })
    );
    return true;
  }
}
