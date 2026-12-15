import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { getJotbrinkMcpTools, handleMcpJsonRpcMessage, JOTBRINK_MCP_TOOLS } from '../../server/mcpServer';
import { readSettingsFromDisk, writeSettingsToDisk } from '../../server/settingsHandler';
import { buildAgentPrompts, getAgentTaskOptions } from '../core/agentPrompts';
import { getLocalizedAgentPresets } from '../core/agentRegistry';
import { getDefaultInkLayerName, getInkWidthPresets, getLegacyInkLayerName } from '../core/inkStrokes';
import {
  getAgentProfileDescription,
  getAgentProfileDisplayName,
  getLinkDisplayModeMeta,
  mergeGlobalSettings,
  DEFAULT_AGENT_PROFILES,
} from '../core/linkDisplay';
import { ALL_MARKERS, getMarkerLabel, getTaskStatusMeta } from '../core/markers';
import {
  checkReservedBrowserCombo,
  getFixedShortcutReference,
  getShortcutCategoryLabel,
  getShortcutDescription,
  getShortcutLabel,
  SHORTCUT_DEFINITIONS,
} from '../core/shortcuts';
import { getJotbrinkTemplates } from '../core/templates';
import { getCuratedPalettePresets, getThemeVariantPresets } from '../core/themeGenerator';
import { BUILTIN_THEMES, getThemeDisplayName } from '../core/themes';
import { createBlankWorkbook, createWelcomeWorkbook, getActiveSheet } from '../core/treeOps';
import { getSnapshotTriggerMeta } from '../core/versionHistory';
import {
  detectBrowserLocale,
  getLocaleHtmlLang,
  interpolate,
  normalizeLocalePreference,
  resolveLocale,
  setActiveLocale,
} from '../i18n/core';
import { agentMessages } from '../i18n/dictionaries/agent';
import { canvasMessages } from '../i18n/dictionaries/canvas';
import { commonMessages } from '../i18n/dictionaries/common';
import { inspectorMessages } from '../i18n/dictionaries/inspector';
import { mobileMessages } from '../i18n/dictionaries/mobile';
import { modalsMessages } from '../i18n/dictionaries/modals';
import { storeMessages } from '../i18n/dictionaries/store';
import { toolbarMessages } from '../i18n/dictionaries/toolbar';
import {
  BILINGUAL_MESSAGES,
  createBaseLanguagePackTemplate,
  EN_MESSAGES,
  getRegisteredLocales,
  registerCustomLanguagePacks,
  t,
  validateJotbrinkLanguagePack,
  ZH_CN_MESSAGES,
  ZH_CN_PACK,
  ZH_TW_MESSAGES,
} from '../i18n/messages';
import type { JotbrinkLanguagePack } from '../i18n/packSchema';

const CJK_REGEX = /[\u4e00-\u9fff]/;
const PLACEHOLDER_REGEX = /\{([a-zA-Z0-9_]+)\}/g;

const tempDirs: string[] = [];

afterEach(async () => {
  registerCustomLanguagePacks([]);
  setActiveLocale(null);
  delete process.env.JOTBRINK_LOCALE;
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

async function collectFiles(dir: string, exts: string[]): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const results: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await collectFiles(full, exts)));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

describe('v1.2.1 Multi-Locale Internationalization (EN + 繁體中文 + 简体中文 + Language Pack v1)', () => {
  it('normalizes preferences and detects browser locale accurately across en, zh-TW, and zh-CN', () => {
    expect(normalizeLocalePreference('auto')).toBe('auto');
    expect(normalizeLocalePreference('en')).toBe('en');
    expect(normalizeLocalePreference('zh-TW')).toBe('zh-TW');
    expect(normalizeLocalePreference('zh-Hant')).toBe('zh-TW');
    expect(normalizeLocalePreference('zh-HK')).toBe('zh-TW');
    expect(normalizeLocalePreference('zh-CN')).toBe('zh-CN');
    expect(normalizeLocalePreference('zh-Hans')).toBe('zh-CN');
    expect(normalizeLocalePreference('zh-SG')).toBe('zh-CN');
    expect(normalizeLocalePreference('en-US')).toBe('en');
    expect(normalizeLocalePreference('unknown')).toBe('auto');
    expect(normalizeLocalePreference(undefined)).toBe('auto');

    expect(detectBrowserLocale({ languages: ['zh-TW', 'en-US'], language: 'zh-TW' })).toBe('zh-TW');
    expect(detectBrowserLocale({ languages: ['zh-HK'], language: 'zh-HK' })).toBe('zh-TW');
    expect(detectBrowserLocale({ languages: ['zh-Hant-TW'], language: 'zh-Hant-TW' })).toBe('zh-TW');
    expect(detectBrowserLocale({ languages: ['zh-CN'], language: 'zh-CN' })).toBe('zh-CN');
    expect(detectBrowserLocale({ languages: ['zh-SG'], language: 'zh-SG' })).toBe('zh-CN');
    expect(detectBrowserLocale({ languages: ['zh-Hans'], language: 'zh-Hans' })).toBe('zh-CN');
    expect(detectBrowserLocale({ languages: ['zh'], language: 'zh' })).toBe('zh-CN');
    expect(detectBrowserLocale({ languages: ['en-US', 'zh-TW'], language: 'en-US' })).toBe('en');
    expect(detectBrowserLocale({ languages: ['de-DE'], language: 'de-DE' })).toBe('en');
    expect(detectBrowserLocale({ languages: [], language: 'fr-FR' })).toBe('en');

    expect(resolveLocale('en', { languages: ['zh-TW'] })).toBe('en');
    expect(resolveLocale('zh-TW', { languages: ['en-US'] })).toBe('zh-TW');
    expect(resolveLocale('zh-CN', { languages: ['en-US'] })).toBe('zh-CN');
    expect(resolveLocale('auto', { languages: ['zh-TW'] })).toBe('zh-TW');
    expect(resolveLocale('auto', { languages: ['zh-CN'] })).toBe('zh-CN');
    expect(resolveLocale('auto', { languages: ['en-GB'] })).toBe('en');

    expect(getLocaleHtmlLang('en')).toBe('en');
    expect(getLocaleHtmlLang('zh-TW')).toBe('zh-Hant');
    expect(getLocaleHtmlLang('zh-CN')).toBe('zh-Hans');

    expect(interpolate('Hello {name}, {count} items', { name: 'Jotbrink', count: 3 })).toBe(
      'Hello Jotbrink, 3 items'
    );
  });

  it('persists locale preference and customLanguagePacks in GlobalSettings and disk settings.json', async () => {
    expect(mergeGlobalSettings(null).locale).toBe('auto');
    expect(mergeGlobalSettings({ locale: 'en' }).locale).toBe('en');
    expect(mergeGlobalSettings({ locale: 'zh-TW' }).locale).toBe('zh-TW');
    expect(mergeGlobalSettings({ locale: 'zh-CN' }).locale).toBe('zh-CN');

    const mockDePack: JotbrinkLanguagePack = {
      schemaVersion: 1,
      code: 'de',
      name: 'Deutsch',
      englishName: 'German',
      htmlLang: 'de',
      intlTag: 'de-DE',
      direction: 'ltr',
      fallback: 'en',
      author: 'Community',
      license: 'CC0-1.0',
      messages: {
        'common.save': 'Speichern',
        'common.cancel': 'Abbrechen',
      },
    };

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jotbrink-i18n-settings-'));
    tempDirs.push(tmpDir);
    const settingsFile = path.join(tmpDir, 'settings.json');

    await writeSettingsToDisk({ locale: 'en' }, settingsFile);
    const loadedEn = await readSettingsFromDisk(settingsFile);
    expect(loadedEn.settings.locale).toBe('en');

    await writeSettingsToDisk({ locale: 'zh-CN' }, settingsFile);
    const loadedZhCn = await readSettingsFromDisk(settingsFile);
    expect(loadedZhCn.settings.locale).toBe('zh-CN');

    await writeSettingsToDisk({ locale: 'de', customLanguagePacks: [mockDePack] }, settingsFile);
    const loadedCustom = await readSettingsFromDisk(settingsFile);
    expect(loadedCustom.settings.customLanguagePacks?.length).toBe(1);
    expect(loadedCustom.settings.customLanguagePacks?.[0].code).toBe('de');
    expect(loadedCustom.settings.locale).toBe('de');
  });

  it('maintains 100% dictionary integrity across EN, ZH-TW, and ZH-CN: zero duplicates, key parity, placeholder parity, and clean EN values', () => {
    const domainDicts: Record<string, Record<string, { readonly en: string; readonly 'zh-TW': string }>> = {
      commonMessages,
      toolbarMessages,
      canvasMessages,
      inspectorMessages,
      modalsMessages,
      agentMessages,
      mobileMessages,
      storeMessages,
    };

    const seen = new Map<string, string>();
    const duplicates: string[] = [];
    for (const [dictName, dict] of Object.entries(domainDicts)) {
      for (const key of Object.keys(dict)) {
        if (seen.has(key)) {
          duplicates.push(`${key} (${seen.get(key)} vs ${dictName})`);
        }
        seen.set(key, dictName);
      }
    }
    expect(duplicates).toEqual([]);

    const enKeys = Object.keys(EN_MESSAGES).sort();
    const zhTwKeys = Object.keys(ZH_TW_MESSAGES).sort();
    const zhCnKeys = Object.keys(ZH_CN_MESSAGES).sort();
    expect(enKeys).toEqual(zhTwKeys);
    expect(enKeys).toEqual(zhCnKeys);
    expect(enKeys.length).toBeGreaterThan(1000);

    const emptyEntries: string[] = [];
    const placeholderMismatches: string[] = [];
    const unexpectedCjkInEn: string[] = [];

    // Intentional keys whose EN text legitimately contains CJK self-names or multilingual search keywords
    const allowedCjkInEn = (key: string): boolean =>
      key === 'common.language.zhTW' ||
      key === 'common.language.zhCN' ||
      key === 'palette.cmd.langZhTW' ||
      key === 'palette.cmd.langZhCN' ||
      key.startsWith('palette.kw.');

    for (const [key, entry] of Object.entries(BILINGUAL_MESSAGES)) {
      const zhCnVal = ZH_CN_MESSAGES[key as keyof typeof ZH_CN_MESSAGES];
      if (!entry.en.trim() || !entry['zh-TW'].trim() || !zhCnVal?.trim()) {
        emptyEntries.push(key);
      }
      if (CJK_REGEX.test(entry.en) && !allowedCjkInEn(key)) {
        unexpectedCjkInEn.push(`${key}: ${entry.en}`);
      }
      const enPh = [...entry.en.matchAll(PLACEHOLDER_REGEX)].map((m) => m[1]).sort().join(',');
      const zhTwPh = [...entry['zh-TW'].matchAll(PLACEHOLDER_REGEX)].map((m) => m[1]).sort().join(',');
      const zhCnPh = [...(zhCnVal ?? '').matchAll(PLACEHOLDER_REGEX)].map((m) => m[1]).sort().join(',');
      if (enPh !== zhTwPh || enPh !== zhCnPh) {
        placeholderMismatches.push(`${key} (en=[${enPh}] vs zh-TW=[${zhTwPh}] vs zh-CN=[${zhCnPh}])`);
      }
    }

    expect(emptyEntries).toEqual([]);
    expect(placeholderMismatches).toEqual([]);
    expect(unexpectedCjkInEn).toEqual([]);

    expect(t('common.save', undefined, 'en')).toBe('Save');
    expect(t('common.save', undefined, 'zh-TW')).toBe('儲存');
    expect(t('common.save', undefined, 'zh-CN')).toBe('保存');
  });

  it('validates Language Pack v1 schema, blocks unsafe payloads, and supports live custom locale registration & fallback', () => {
    // Built-in zh-CN pack passes strict full-coverage validation
    const zhCnCheck = validateJotbrinkLanguagePack(ZH_CN_PACK, {
      allowBuiltinCode: true,
      requireFullCoverage: true,
    });
    expect(zhCnCheck.valid).toBe(true);
    expect(zhCnCheck.errors).toEqual([]);
    expect(zhCnCheck.stats.coveragePercent).toBe(100);
    expect(zhCnCheck.stats.missingKeys).toBe(0);

    // Custom import mode blocks overwriting built-in locale codes
    const overwriteBuiltin = validateJotbrinkLanguagePack(ZH_CN_PACK, { allowBuiltinCode: false });
    expect(overwriteBuiltin.valid).toBe(false);
    expect(overwriteBuiltin.errors.some((e) => e.includes('built-in'))).toBe(true);

    // Rejects invalid schemaVersion, reserved 'auto', invalid BCP 47, empty strings, XSS, and placeholder mismatch
    const badPack = validateJotbrinkLanguagePack({
      schemaVersion: 99,
      code: 'auto',
      name: '',
      messages: {
        'common.save': '',
        'common.close': '<script>alert(1)</script>',
        'settings.language.detected': 'Detected: {wrong_placeholder}',
      },
    });
    expect(badPack.valid).toBe(false);
    expect(badPack.errors.some((e) => e.includes('schemaVersion'))).toBe(true);
    expect(badPack.errors.some((e) => e.includes('reserved') || e.includes('BCP 47'))).toBe(true);
    expect(badPack.errors.some((e) => e.includes('common.save'))).toBe(true);
    expect(badPack.errors.some((e) => e.includes('disallowed HTML/script'))).toBe(true);
    expect(badPack.errors.some((e) => e.includes('Placeholder mismatch'))).toBe(true);

    // Exported base template validates cleanly when assigned a target BCP 47 code
    const template = createBaseLanguagePackTemplate('1.2.1');
    const frPack = { ...template, code: 'fr', name: 'Français', englishName: 'French', htmlLang: 'fr', intlTag: 'fr-FR' };
    const frCheck = validateJotbrinkLanguagePack(frPack, { requireFullCoverage: true });
    expect(frCheck.valid).toBe(true);
    expect(frCheck.stats.coveragePercent).toBe(100);

    // Partial community pack registers live, translates provided keys, falls back to EN, and participates in browser auto-detect
    const partialDePack: JotbrinkLanguagePack = {
      schemaVersion: 1,
      code: 'de',
      name: 'Deutsch',
      englishName: 'German',
      htmlLang: 'de',
      intlTag: 'de-DE',
      direction: 'ltr',
      fallback: 'en',
      messages: {
        'common.save': 'Speichern',
        'common.cancel': 'Abbrechen',
      },
    };
    const deCheck = validateJotbrinkLanguagePack(partialDePack);
    expect(deCheck.valid).toBe(true);
    expect(deCheck.pack?.code).toBe('de');

    registerCustomLanguagePacks([deCheck.pack!]);
    expect(getRegisteredLocales().some((loc) => loc.code === 'de' && !loc.isBuiltin)).toBe(true);
    expect(t('common.save', undefined, 'de')).toBe('Speichern');
    expect(t('common.delete', undefined, 'de')).toBe('Delete');
    expect(detectBrowserLocale({ languages: ['de-DE', 'en-US'], language: 'de-DE' })).toBe('de');
    expect(normalizeLocalePreference('de')).toBe('de');
  });

  it('produces clean English, Traditional Chinese, and Simplified Chinese welcome workbooks, templates (8), and core localized metadata', () => {
    const enWelcome = createWelcomeWorkbook('en');
    expect(enWelcome.name).toBe('Welcome to Jotbrink');
    expect(CJK_REGEX.test(JSON.stringify(enWelcome))).toBe(false);

    const zhTwWelcome = createWelcomeWorkbook('zh-TW');
    expect(zhTwWelcome.name).toBe('歡迎使用 Jotbrink');
    expect(CJK_REGEX.test(JSON.stringify(zhTwWelcome))).toBe(true);

    const zhCnWelcome = createWelcomeWorkbook('zh-CN');
    expect(zhCnWelcome.name).toBe('欢迎使用 Jotbrink');
    expect(CJK_REGEX.test(JSON.stringify(zhCnWelcome))).toBe(true);

    const enTemplates = getJotbrinkTemplates('en');
    const zhTwTemplates = getJotbrinkTemplates('zh-TW');
    const zhCnTemplates = getJotbrinkTemplates('zh-CN');
    expect(enTemplates.length).toBe(8);
    expect(zhTwTemplates.length).toBe(8);
    expect(zhCnTemplates.length).toBe(8);
    expect(enTemplates.map((tpl) => tpl.id)).toContain('system-architecture');
    expect(enTemplates.map((tpl) => tpl.id)).toContain('weekly-research');
    expect(zhCnTemplates.map((tpl) => tpl.id)).toEqual(enTemplates.map((tpl) => tpl.id));

    for (const tpl of enTemplates) {
      expect(CJK_REGEX.test(tpl.name)).toBe(false);
      expect(CJK_REGEX.test(tpl.category)).toBe(false);
      expect(CJK_REGEX.test(tpl.description)).toBe(false);
      const wb = tpl.build();
      expect(CJK_REGEX.test(JSON.stringify(wb))).toBe(false);
    }

    // Core helpers produce zero CJK in English mode and valid localized labels in zh-CN
    for (const theme of BUILTIN_THEMES) {
      expect(CJK_REGEX.test(getThemeDisplayName(theme, 'en'))).toBe(false);
      expect(getThemeDisplayName(theme, 'zh-CN').length).toBeGreaterThan(0);
    }
    for (const marker of ALL_MARKERS) {
      expect(CJK_REGEX.test(getMarkerLabel(marker.id, 'en'))).toBe(false);
      expect(getMarkerLabel(marker.id, 'zh-CN').length).toBeGreaterThan(0);
    }
    for (const st of ['none', 'todo', 'in-progress', 'done'] as const) {
      const meta = getTaskStatusMeta(st, 'en');
      expect(CJK_REGEX.test(meta.label)).toBe(false);
      expect(CJK_REGEX.test(meta.shortLabel)).toBe(false);
    }
    for (const mode of ['both', 'title-only', 'thumbnail-only', 'url-raw'] as const) {
      const meta = getLinkDisplayModeMeta(mode, 'en');
      expect(CJK_REGEX.test(meta.label)).toBe(false);
      expect(CJK_REGEX.test(meta.description)).toBe(false);
    }
    for (const def of SHORTCUT_DEFINITIONS) {
      expect(CJK_REGEX.test(getShortcutLabel(def.id, 'en'))).toBe(false);
      expect(CJK_REGEX.test(getShortcutDescription(def.id, 'en'))).toBe(false);
      expect(getShortcutLabel(def.id, 'zh-CN').length).toBeGreaterThan(0);
    }
    for (const cat of ['editing', 'navigation', 'ink'] as const) {
      expect(CJK_REGEX.test(getShortcutCategoryLabel(cat, 'en'))).toBe(false);
    }
    for (const fixed of getFixedShortcutReference('en')) {
      expect(CJK_REGEX.test(fixed.combo)).toBe(false);
      expect(CJK_REGEX.test(fixed.label)).toBe(false);
      expect(CJK_REGEX.test(fixed.description)).toBe(false);
    }
    expect(CJK_REGEX.test(checkReservedBrowserCombo('Mod+W', 'en') ?? '')).toBe(false);

    for (const profile of DEFAULT_AGENT_PROFILES) {
      expect(CJK_REGEX.test(getAgentProfileDisplayName(profile, 'en'))).toBe(false);
      expect(CJK_REGEX.test(getAgentProfileDescription(profile, 'en'))).toBe(false);
    }
    for (const task of getAgentTaskOptions('en')) {
      expect(CJK_REGEX.test(task.label)).toBe(false);
      expect(CJK_REGEX.test(task.description)).toBe(false);
    }
    const agentPresets = getLocalizedAgentPresets('en');
    for (const entry of [...agentPresets.cli, ...agentPresets.http]) {
      expect(CJK_REGEX.test(entry.name)).toBe(false);
      expect(CJK_REGEX.test(entry.description)).toBe(false);
    }
    for (const preset of getCuratedPalettePresets('en')) {
      expect(CJK_REGEX.test(preset.label)).toBe(false);
      expect(CJK_REGEX.test(preset.description)).toBe(false);
    }
    for (const variant of getThemeVariantPresets('en')) {
      expect(CJK_REGEX.test(variant.label)).toBe(false);
      expect(CJK_REGEX.test(variant.description)).toBe(false);
    }
    for (const width of getInkWidthPresets('en')) {
      expect(CJK_REGEX.test(width.label)).toBe(false);
    }
    expect(CJK_REGEX.test(getLegacyInkLayerName('en'))).toBe(false);
    expect(CJK_REGEX.test(getDefaultInkLayerName(1, 'en'))).toBe(false);
    for (const trigger of ['manual', 'pre-agent', 'pre-mcp', 'pre-bulk-delete', 'pre-restore', 'auto-interval'] as const) {
      expect(CJK_REGEX.test(getSnapshotTriggerMeta(trigger, 'en').badge)).toBe(false);
    }

    // English & Simplified Chinese Agent Prompts
    setActiveLocale('en');
    const enWb = createBlankWorkbook(undefined, 'mind-map');
    expect(enWb.name).toBe('Untitled Mind Map');
    const enSheet = getActiveSheet(enWb);
    const enPrompts = buildAgentPrompts({
      sheet: enSheet,
      selectedTopicId: enSheet.rootTopicId,
      task: 'expand',
      userInput: 'Focus on developer ergonomics',
      locale: 'en',
    });
    expect(CJK_REGEX.test(enPrompts.systemPrompt)).toBe(false);
    expect(CJK_REGEX.test(enPrompts.userPrompt)).toBe(false);

    const zhCnPrompts = buildAgentPrompts({
      sheet: enSheet,
      selectedTopicId: enSheet.rootTopicId,
      task: 'expand',
      userInput: '聚焦产品上线里程碑',
      locale: 'zh-CN',
    });
    expect(zhCnPrompts.systemPrompt).toContain('思维导图');
    expect(zhCnPrompts.userPrompt).toContain('聚焦产品上线里程碑');
  });

  it('serves English MCP v1.0 tool descriptions by default and switches to zh-TW / zh-CN via JOTBRINK_LOCALE', async () => {
    const enTools = getJotbrinkMcpTools('en');
    const zhTwTools = getJotbrinkMcpTools('zh-TW');
    const zhCnTools = getJotbrinkMcpTools('zh-CN');
    expect(JOTBRINK_MCP_TOOLS.length).toBe(15);
    expect(enTools.length).toBe(15);
    expect(zhTwTools.length).toBe(15);
    expect(zhCnTools.length).toBe(15);
    expect(enTools.map((tool) => tool.name)).toEqual(zhTwTools.map((tool) => tool.name));
    expect(enTools.map((tool) => tool.name)).toEqual(zhCnTools.map((tool) => tool.name));
    expect(CJK_REGEX.test(JSON.stringify(JOTBRINK_MCP_TOOLS))).toBe(false);
    expect(CJK_REGEX.test(JSON.stringify(enTools))).toBe(false);
    expect(CJK_REGEX.test(JSON.stringify(zhTwTools))).toBe(true);
    expect(CJK_REGEX.test(JSON.stringify(zhCnTools))).toBe(true);
    expect(JSON.stringify(zhCnTools)).toContain('思维导图');

    delete process.env.JOTBRINK_LOCALE;
    const defaultResp = await handleMcpJsonRpcMessage({
      jsonrpc: '2.0',
      id: 101,
      method: 'tools/list',
    });
    const defaultTools = (defaultResp?.result as { tools: typeof JOTBRINK_MCP_TOOLS }).tools;
    expect(CJK_REGEX.test(JSON.stringify(defaultTools))).toBe(false);

    process.env.JOTBRINK_LOCALE = 'zh-TW';
    const zhTwResp = await handleMcpJsonRpcMessage({
      jsonrpc: '2.0',
      id: 102,
      method: 'tools/list',
    });
    const zhTwListTools = (zhTwResp?.result as { tools: typeof JOTBRINK_MCP_TOOLS }).tools;
    expect(JSON.stringify(zhTwListTools)).toContain('心智圖');

    process.env.JOTBRINK_LOCALE = 'zh-CN';
    const zhCnResp = await handleMcpJsonRpcMessage({
      jsonrpc: '2.0',
      id: 103,
      method: 'tools/list',
    });
    const zhCnListTools = (zhCnResp?.result as { tools: typeof JOTBRINK_MCP_TOOLS }).tools;
    expect(JSON.stringify(zhCnListTools)).toContain('思维导图');
  });

  it('guards all React UI components and IO codecs against untranslated hardcoded CJK literals', async () => {
    const srcRoot = path.resolve(process.cwd(), 'src');
    const targetFiles = [
      path.join(srcRoot, 'App.tsx'),
      ...(await collectFiles(path.join(srcRoot, 'components'), ['.ts', '.tsx'])),
      ...(await collectFiles(path.join(srcRoot, 'io'), ['.ts', '.tsx'])),
    ];

    const leaks: string[] = [];
    for (const filePath of targetFiles) {
      const content = await fs.readFile(filePath, 'utf-8');
      const lines = content.split(/\r?\n/);
      lines.forEach((line, idx) => {
        const trimmed = line.trim();
        if (
          trimmed.startsWith('//') ||
          trimmed.startsWith('/*') ||
          trimmed.startsWith('*') ||
          trimmed.startsWith('{/*')
        ) {
          return;
        }
        if (CJK_REGEX.test(trimmed)) {
          const rel = path.relative(process.cwd(), filePath);
          leaks.push(`${rel}:${idx + 1}: ${trimmed}`);
        }
      });
    }

    expect(leaks).toEqual([]);
  });
});
