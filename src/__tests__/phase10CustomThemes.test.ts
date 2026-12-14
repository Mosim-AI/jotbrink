import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readSettingsFromDisk, writeSettingsToDisk } from '../../server/settingsHandler';
import { computeSheetLayout } from '../core/layout/mindMapLayout';
import { DEFAULT_GLOBAL_SETTINGS } from '../core/linkDisplay';
import {
  deriveThemeFromPalette,
  evaluateThemeContrast,
  exportThemesToJson,
  getContrastRatio,
  normalizeHex,
  parsePaletteInput,
  repairThemeContrast,
} from '../core/themeGenerator';
import {
  BUILTIN_THEMES,
  getAllThemes,
  getThemeById,
  parseImportedThemesJson,
  sanitizeCustomTheme,
} from '../core/themes';
import { addChildTopic, createBlankWorkbook, getActiveSheet } from '../core/treeOps';
import { generateSvgString } from '../io/exportSvg';

describe('Phase 10: Palette input parsing (Hex / Coolors / ColorHunt / CSS)', () => {
  it('parses comma-separated hex codes, Coolors URLs, ColorHunt URLs, bare hex, and rgb()', () => {
    expect(parsePaletteInput('#264653, #2A9D8F, #E9C46A, #F4A261, #E76F51')).toEqual([
      '#264653',
      '#2A9D8F',
      '#E9C46A',
      '#F4A261',
      '#E76F51',
    ]);

    expect(
      parsePaletteInput('https://coolors.co/palette/264653-2a9d8f-e9c46a-f4a261-e76f51')
    ).toEqual(['#264653', '#2A9D8F', '#E9C46A', '#F4A261', '#E76F51']);

    expect(parsePaletteInput('https://colorhunt.co/palette/2646532a9d8fe9c46af4a261')).toEqual([
      '#264653',
      '#2A9D8F',
      '#E9C46A',
      '#F4A261',
    ]);

    expect(parsePaletteInput('f0a, rgb(42, 157, 143), #264653, #264653')).toEqual([
      '#264653',
      '#2A9D8F',
    ]);

    expect(parsePaletteInput('#f0a #0af')).toEqual(['#FF00AA', '#00AAFF']);
    expect(parsePaletteInput('264653 2a9d8f e76f51')).toEqual([
      '#264653',
      '#2A9D8F',
      '#E76F51',
    ]);
    expect(normalizeHex('hsl(180, 50%, 50%)')).toBe('#40BFBF');
  });
});

describe('Phase 10: Automatic theme derivation & WCAG 2.1 contrast protection', () => {
  it('derives WCAG-compliant light and dark themes from Mediterranean palette', () => {
    const palette = ['#264653', '#2A9D8F', '#E9C46A', '#F4A261', '#E76F51'];

    const lightTheme = deriveThemeFromPalette({
      palette,
      isDark: false,
      name: '地中海暖陶（淺色）',
    });
    expect(lightTheme.isDark).toBe(false);
    expect(lightTheme.isCustom).toBe(true);
    expect(lightTheme.branchColors.length).toBeGreaterThanOrEqual(6);
    expect(lightTheme.selectionRing).toMatch(/^#[0-9A-F]{6}$/);

    const lightReport = evaluateThemeContrast(lightTheme);
    expect(lightReport.overallPass).toBe(true);
    expect(getContrastRatio(lightTheme.rootText, lightTheme.rootBg)).toBeGreaterThanOrEqual(4.5);
    expect(getContrastRatio(lightTheme.nodeText, lightTheme.nodeBg)).toBeGreaterThanOrEqual(7.0);
    expect(getContrastRatio(lightTheme.nodeSubText, lightTheme.nodeBg)).toBeGreaterThanOrEqual(4.5);
    for (const branch of lightTheme.branchColors) {
      expect(getContrastRatio(branch, lightTheme.canvasBg)).toBeGreaterThanOrEqual(3.0);
    }

    const darkTheme = deriveThemeFromPalette({
      palette,
      isDark: true,
      name: '地中海暖陶（深色）',
    });
    expect(darkTheme.isDark).toBe(true);
    expect(darkTheme.branchColors.length).toBeGreaterThanOrEqual(6);
    const darkReport = evaluateThemeContrast(darkTheme);
    expect(darkReport.overallPass).toBe(true);
    expect(getContrastRatio(darkTheme.rootText, darkTheme.rootBg)).toBeGreaterThanOrEqual(4.5);
    expect(getContrastRatio(darkTheme.nodeText, darkTheme.nodeBg)).toBeGreaterThanOrEqual(7.0);
    for (const branch of darkTheme.branchColors) {
      expect(getContrastRatio(branch, darkTheme.canvasBg)).toBeGreaterThanOrEqual(3.0);
    }
  });

  it('protects readability even on extreme all-pastel, all-dark, or single-color palettes', () => {
    const pastelLight = deriveThemeFromPalette({
      palette: ['#FFF9DB', '#FFF3BF', '#FFEC99'],
      isDark: false,
      name: '粉嫩鵝黃',
    });
    expect(evaluateThemeContrast(pastelLight).overallPass).toBe(true);
    expect(pastelLight.branchColors.length).toBe(6);

    const ultraDark = deriveThemeFromPalette({
      palette: ['#050505', '#111827', '#1E1B4B'],
      isDark: true,
      name: '深夜墨黑',
    });
    expect(evaluateThemeContrast(ultraDark).overallPass).toBe(true);
    expect(ultraDark.branchColors.length).toBe(6);

    const mono = deriveThemeFromPalette({
      palette: ['#808080'],
      isDark: false,
      name: '極簡單灰',
    });
    expect(evaluateThemeContrast(mono).overallPass).toBe(true);
    expect(new Set(mono.branchColors).size).toBeGreaterThanOrEqual(4);
  });

  it('rotates primary anchor color and repairs broken low-contrast manual edits', () => {
    const palette = ['#264653', '#2A9D8F', '#E9C46A', '#F4A261', '#E76F51'];
    const anchor0 = deriveThemeFromPalette({ palette, isDark: false, anchorIndex: 0 });
    const anchor1 = deriveThemeFromPalette({ palette, isDark: false, anchorIndex: 1 });
    expect(anchor0.rootBg).not.toBe(anchor1.rootBg);

    const broken = {
      ...anchor0,
      rootBg: '#FDE047',
      rootText: '#FFFFFF',
      nodeText: '#E2E8F0',
      branchColors: ['#F8FAFC', ...anchor0.branchColors.slice(1)],
    };
    expect(evaluateThemeContrast(broken).overallPass).toBe(false);

    const repaired = repairThemeContrast(broken);
    expect(evaluateThemeContrast(repaired).overallPass).toBe(true);
  });
});

describe('Phase 10: Theme registry, JSON import/export, disk persistence & SVG export', () => {
  it('resolves custom themes safely, blocks built-in ID collisions, and falls back gracefully', () => {
    const custom = deriveThemeFromPalette({
      id: 'custom-kyoto',
      palette: ['#2D3A3A', '#6B9080', '#E07A5F', '#D4A373'],
      isDark: false,
      name: '京都抹茶櫻',
    });

    const all = getAllThemes([custom]);
    expect(all.length).toBe(BUILTIN_THEMES.length + 1);
    expect(getThemeById('custom-kyoto', [custom]).name).toBe('京都抹茶櫻');
    expect(getThemeById('deleted-custom-id', [custom]).id).toBe('rainbow-light');

    // Attempt to spoof built-in theme ID gets reassigned a safe custom ID
    const spoofed = sanitizeCustomTheme({ ...custom, id: 'rainbow-light' });
    expect(spoofed).not.toBeNull();
    expect(spoofed!.id).not.toBe('rainbow-light');
    expect(spoofed!.isCustom).toBe(true);
  });

  it('round-trips custom themes via JSON envelope, shorthand palette JSON, and plain Coolors text', () => {
    const themeA = deriveThemeFromPalette({
      id: 'custom-export-a',
      palette: ['#023E8A', '#0077B6', '#0096C7', '#F48C06', '#DC2F02'],
      isDark: false,
      name: '海洋落日',
    });
    const themeB = deriveThemeFromPalette({
      id: 'custom-export-b',
      palette: ['#3A0CA3', '#7209B7', '#4361EE', '#4CC9F0', '#F72585'],
      isDark: true,
      name: '賽博霓虹',
    });

    const exported = exportThemesToJson([themeA, themeB]);
    const reimported = parseImportedThemesJson(exported);
    expect(reimported.themes.length).toBe(2);
    expect(reimported.themes[0].name).toBe('海洋落日');
    expect(reimported.themes[1].isDark).toBe(true);
    expect(reimported.themes[1].rootBg).toBe(themeB.rootBg);

    const shorthand = parseImportedThemesJson(
      JSON.stringify({ name: '簡寫色票', isDark: true, palette: ['#1D3557', '#E63946', '#457B9D'] })
    );
    expect(shorthand.themes.length).toBe(1);
    expect(shorthand.themes[0].name).toBe('簡寫色票');
    expect(shorthand.themes[0].isDark).toBe(true);

    const plainCoolors = parseImportedThemesJson(
      'https://coolors.co/264653-2a9d8f-e9c46a-f4a261-e76f51'
    );
    expect(plainCoolors.themes.length).toBe(1);
    expect(plainCoolors.themes[0].sourcePalette?.length).toBe(5);
  });

  it('persists custom themes atomically to disk settings.json and renders custom tokens in SVG export', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jotbrink-phase10-themes-'));
    const filePath = path.join(tmpDir, 'settings.json');

    try {
      const custom = deriveThemeFromPalette({
        id: 'custom-disk-theme',
        palette: ['#264653', '#2A9D8F', '#E9C46A', '#F4A261', '#E76F51'],
        isDark: false,
        name: '永久儲存色票',
      });

      await writeSettingsToDisk({ customThemes: [custom], snapToGrid: true }, filePath);
      const reloaded = await readSettingsFromDisk(filePath);

      expect(reloaded.existed).toBe(true);
      expect(reloaded.settings.customThemes?.length).toBe(1);
      const loadedTheme = reloaded.settings.customThemes![0];
      expect(loadedTheme.id).toBe('custom-disk-theme');
      expect(loadedTheme.name).toBe('永久儲存色票');
      expect(loadedTheme.rootBg).toBe(custom.rootBg);
      expect(loadedTheme.branchColors).toEqual(custom.branchColors);

      // Verify custom theme flows into SVG export cleanly
      const wb = createBlankWorkbook('色票匯出驗證');
      const sheet = getActiveSheet(wb);
      sheet.themeId = loadedTheme.id;
      addChildTopic(sheet, sheet.rootTopicId, { title: '分支一' });
      const layout = computeSheetLayout(sheet, {}, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
      const svg = generateSvgString(sheet, layout, loadedTheme, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);

      expect(svg).toContain(loadedTheme.canvasBg);
      expect(svg).toContain(loadedTheme.rootBg);
      expect(svg).toContain(loadedTheme.rootText);
      expect(svg).toContain(loadedTheme.branchColors[0]);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
