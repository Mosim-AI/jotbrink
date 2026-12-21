import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { afterEach, describe, expect, it } from 'vitest';
import { createJotbrinkServer, readAppVersion } from '../../server/serve';
import { compareSemver } from '../core/plugins/manifest';
import waterfall from '../../plugins/waterfall/jotbrink-plugin.json';
import builtInPack from '../i18n/packs/zh-CN.json';
import packageJson from '../../package.json';
import { APP_VERSION } from '../core/appVersion';
import {
  BUILTIN_FONT_PRESETS,
  buildCustomFontsCss,
  normalizeFontPreference,
  parseFontPreference,
  resolveActiveFontStack,
  validateFontBinaryMagic,
} from '../core/fonts';
import { computeSheetLayout } from '../core/layout/mindMapLayout';
import { DEFAULT_GLOBAL_SETTINGS, mergeGlobalSettings } from '../core/linkDisplay';
import { getThemeById } from '../core/themes';
import { createBlankWorkbook, getActiveSheet } from '../core/treeOps';
import { createBaseLanguagePackTemplate } from '../i18n/messages';
import { generateHtmlString } from '../io/exportHtml';
import { generateSvgString } from '../io/exportSvg';
import { exportWorkbookToXmindBlob } from '../io/xmindCodec';

describe('Wave 3 WP6 — F1 unified APP_VERSION single source of truth', () => {
  it('keeps the lockfile, bundled locale and Waterfall requirement aligned with the application', async () => {
    const lock = JSON.parse(await fs.readFile(new URL('../../package-lock.json', import.meta.url), 'utf8'));
    expect(lock.version).toBe(APP_VERSION);
    expect(lock.packages[''].version).toBe(APP_VERSION);
    expect(builtInPack.appVersion).toBe(APP_VERSION);
    expect(compareSemver(APP_VERSION, waterfall.minAppVersion)).toBeGreaterThanOrEqual(0);
  });

  it('respects project metadata and falls back to the running version for a custom root', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'jotbrink-version-'));
    try {
      expect(readAppVersion(root)).toBe(APP_VERSION);
      await fs.writeFile(path.join(root, 'package.json'), JSON.stringify({ version: '9.8.7' }));
      expect(readAppVersion(root)).toBe('9.8.7');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('derives APP_VERSION from package.json and propagates it to i18n template & .xmind metadata', async () => {
    expect(APP_VERSION).toBe(packageJson.version);

    const tpl = createBaseLanguagePackTemplate();
    expect(tpl.appVersion).toBe(packageJson.version);

    const wb = createBlankWorkbook('Version Check');
    const blob = await exportWorkbookToXmindBlob(wb);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const metaRaw = await zip.file('metadata.json')?.async('string');
    expect(metaRaw).toBeTruthy();
    const meta = JSON.parse(metaRaw!) as { creator?: { name?: string; version?: string } };
    expect(meta.creator?.name).toBe('Jotbrink');
    expect(meta.creator?.version).toBe(packageJson.version);
  });
});

describe('Wave 3 WP6 — F3 font presets, binary validation, exports & /api/fonts persistence', () => {
  const prevConfigDir = process.env.JOTBRINK_CONFIG_DIR;
  let tempDir: string | null = null;
  let activeServer: ReturnType<typeof createJotbrinkServer> | null = null;

  afterEach(async () => {
    if (activeServer) {
      await activeServer.close('test-cleanup');
      activeServer = null;
    }
    if (prevConfigDir === undefined) delete process.env.JOTBRINK_CONFIG_DIR;
    else process.env.JOTBRINK_CONFIG_DIR = prevConfigDir;
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
      tempDir = null;
    }
  });

  it('normalizes preferences, validates font magic bytes, and reflects chosen fonts in SVG/HTML exports', () => {
    expect(BUILTIN_FONT_PRESETS.length).toBeGreaterThanOrEqual(7);
    expect(normalizeFontPreference(undefined)).toBe('preset:default');
    expect(normalizeFontPreference('editorial-serif')).toBe('preset:editorial-serif');
    expect(normalizeFontPreference('preset:unknown')).toBe('preset:default');
    expect(normalizeFontPreference('system:LXGW WenKai')).toBe('system:LXGW WenKai');
    expect(parseFontPreference('custom:fnt_123456')).toEqual({
      kind: 'custom',
      value: 'fnt_123456',
    });

    // Safe CSS quoting strips malicious characters
    const safeSystemStack = resolveActiveFontStack({
      fontPreference: 'system:Noto Serif"; } body { display:none',
    });
    expect(safeSystemStack).not.toContain(';');
    expect(safeSystemStack).not.toContain('}');

    // Magic byte validation
    const woff2Header = new Uint8Array([0x77, 0x4f, 0x46, 0x32, 0, 1, 0, 0, 0, 0, 0, 0]);
    const ttfHeader = new Uint8Array([0x00, 0x01, 0x00, 0x00, 0, 10, 0, 0, 0, 0, 0, 0]);
    const otfHeader = new Uint8Array([0x4f, 0x54, 0x54, 0x4f, 0, 10, 0, 0, 0, 0, 0, 0]);
    const bogusPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    expect(validateFontBinaryMagic(woff2Header, 'woff2')).toBe(true);
    expect(validateFontBinaryMagic(ttfHeader, 'ttf')).toBe(true);
    expect(validateFontBinaryMagic(otfHeader, 'otf')).toBe(true);
    expect(validateFontBinaryMagic(bogusPng, 'woff2')).toBe(false);
    expect(validateFontBinaryMagic(bogusPng, 'ttf')).toBe(false);

    // Custom CSS rule builder
    const css = buildCustomFontsCss([
      {
        id: 'fnt_abcdef12',
        name: 'LXGW WenKai',
        family: 'JBFont_abcdef12',
        filename: 'LXGWWenKai.woff2',
        format: 'woff2',
        sizeBytes: 1_500_000,
        uploadedAt: 1000,
        url: '/api/fonts/fnt_abcdef12/file',
      },
    ]);
    expect(css).toContain("font-family: 'JBFont_abcdef12'");
    expect(css).toContain("format('woff2')");

    // SVG & HTML exports inherit chosen font stack
    const wb = createBlankWorkbook('Font Export');
    const sheet = getActiveSheet(wb);
    const theme = getThemeById(sheet.themeId);
    const layout = computeSheetLayout(sheet, {}, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    const serifSettings = mergeGlobalSettings({ fontPreference: 'preset:editorial-serif' });

    const svg = generateSvgString(sheet, layout, theme, wb.linkSettings, serifSettings);
    expect(svg).toContain('Noto Serif TC');

    const html = generateHtmlString(wb.name, sheet, layout, theme, wb.linkSettings, serifSettings);
    expect(html).toContain('Noto Serif TC');
  });

  it('stores large (>512KB) custom font binaries independently via /api/fonts, streams them, rejects bogus files, and deletes cleanly', async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jotbrink-wp6-fonts-'));
    process.env.JOTBRINK_CONFIG_DIR = tempDir;

    activeServer = createJotbrinkServer({
      host: '127.0.0.1',
      port: 0,
      skipPidFile: true,
      registerProcessSignals: false,
      exitProcessOnShutdown: false,
    });
    const started = await activeServer.start();
    const baseUrl = started.url;

    // 1. Initially empty list
    const list0 = await (await fetch(`${baseUrl}/api/fonts`)).json();
    expect(list0.ok).toBe(true);
    expect(list0.fonts).toEqual([]);

    // 2. Reject invalid binary signature
    const badRes = await fetch(`${baseUrl}/api/fonts`, {
      method: 'POST',
      headers: {
        Origin: baseUrl,
        'Content-Type': 'application/octet-stream',
        'x-font-filename': encodeURIComponent('fake.woff2'),
      },
      body: Buffer.from('NOT_A_REAL_FONT_FILE_CONTENT'),
    });
    expect(badRes.status).toBe(400);

    // 3. Upload a 700 KB valid-header WOFF2 binary (exceeds settings.json 512 KB cap!)
    const bigFontBytes = Buffer.alloc(700 * 1024, 0x22);
    bigFontBytes.write('wOF2', 0, 'ascii');
    const upRes = await fetch(`${baseUrl}/api/fonts`, {
      method: 'POST',
      headers: {
        Origin: baseUrl,
        'Content-Type': 'application/octet-stream',
        'x-font-filename': encodeURIComponent('LXGW-WenKai-TC.woff2'),
      },
      body: bigFontBytes,
    });
    expect(upRes.status).toBe(201);
    const upJson = (await upRes.json()) as {
      ok: boolean;
      font: { id: string; name: string; family: string; format: string; sizeBytes: number; url: string };
    };
    expect(upJson.ok).toBe(true);
    expect(upJson.font.name).toBe('LXGW WenKai TC');
    expect(upJson.font.format).toBe('woff2');
    expect(upJson.font.sizeBytes).toBe(700 * 1024);

    // 4. Stream uploaded binary back with correct MIME type
    const fileRes = await fetch(`${baseUrl}${upJson.font.url}`);
    expect(fileRes.status).toBe(200);
    expect(fileRes.headers.get('content-type')).toBe('font/woff2');
    const fetchedBuf = Buffer.from(await fileRes.arrayBuffer());
    expect(fetchedBuf.length).toBe(700 * 1024);
    expect(fetchedBuf.subarray(0, 4).toString('ascii')).toBe('wOF2');

    // 5. Listed in GET /api/fonts
    const list1 = await (await fetch(`${baseUrl}/api/fonts`)).json();
    expect(list1.fonts.length).toBe(1);
    expect(list1.fonts[0].id).toBe(upJson.font.id);

    // 6. Delete removes binary & manifest entry
    const delRes = await fetch(`${baseUrl}/api/fonts/${encodeURIComponent(upJson.font.id)}`, {
      method: 'DELETE',
      headers: { Origin: baseUrl },
    });
    expect(delRes.status).toBe(200);
    const list2 = await (await fetch(`${baseUrl}/api/fonts`)).json();
    expect(list2.fonts).toEqual([]);
    const afterDelFile = await fetch(`${baseUrl}${upJson.font.url}`);
    expect(afterDelFile.status).toBe(404);
  });
});
