import { APP_VERSION } from '../core/appVersion';
import {
  getActiveLocale,
  getLocaleMeta,
  interpolate,
  setRegisteredCustomLocaleMeta,
  type BilingualEntry,
  type BuiltinLocale,
  type RegisteredLocaleInfo,
  type ResolvedLocale,
  type TranslationParams,
} from './core';
import { agentMessages } from './dictionaries/agent';
import { canvasMessages } from './dictionaries/canvas';
import { commonMessages } from './dictionaries/common';
import { inspectorMessages } from './dictionaries/inspector';
import { mobileMessages } from './dictionaries/mobile';
import { modalsMessages } from './dictionaries/modals';
import { storeMessages } from './dictionaries/store';
import { toolbarMessages } from './dictionaries/toolbar';
import {
  exportLanguagePackTemplate,
  sanitizeCustomLanguagePacks,
  validateLanguagePack,
  type JotbrinkLanguagePack,
  type LanguagePackValidationResult,
  type ValidateLanguagePackOptions,
} from './packSchema';
import zhCnPackRaw from './packs/zh-CN.json';

export const BILINGUAL_MESSAGES = {
  ...commonMessages,
  ...toolbarMessages,
  ...canvasMessages,
  ...inspectorMessages,
  ...modalsMessages,
  ...agentMessages,
  ...mobileMessages,
  ...storeMessages,
} as const satisfies Record<string, BilingualEntry>;

export type TranslationKey = keyof typeof BILINGUAL_MESSAGES;

export const EN_MESSAGES: Record<TranslationKey, string> = Object.fromEntries(
  (Object.entries(BILINGUAL_MESSAGES) as Array<[TranslationKey, BilingualEntry]>).map(([k, v]) => [
    k,
    v.en,
  ])
) as Record<TranslationKey, string>;

export const ZH_TW_MESSAGES: Record<TranslationKey, string> = Object.fromEntries(
  (Object.entries(BILINGUAL_MESSAGES) as Array<[TranslationKey, BilingualEntry]>).map(([k, v]) => [
    k,
    v['zh-TW'],
  ])
) as Record<TranslationKey, string>;

export const ZH_CN_PACK: JotbrinkLanguagePack = zhCnPackRaw as JotbrinkLanguagePack;

export const ZH_CN_MESSAGES: Record<TranslationKey, string> = Object.fromEntries(
  (Object.keys(EN_MESSAGES) as TranslationKey[]).map((k) => [
    k,
    ZH_CN_PACK.messages[k] ?? EN_MESSAGES[k],
  ])
) as Record<TranslationKey, string>;

export const MESSAGES: Record<BuiltinLocale, Record<TranslationKey, string>> = {
  en: EN_MESSAGES,
  'zh-TW': ZH_TW_MESSAGES,
  'zh-CN': ZH_CN_MESSAGES,
};

const customPackMap = new Map<string, JotbrinkLanguagePack>();

export function registerCustomLanguagePacks(rawPacks?: unknown): JotbrinkLanguagePack[] {
  const validPacks = sanitizeCustomLanguagePacks(rawPacks, EN_MESSAGES);
  customPackMap.clear();
  for (const pack of validPacks) {
    customPackMap.set(pack.code, pack);
  }
  setRegisteredCustomLocaleMeta(validPacks);
  return validPacks;
}

export function getCustomLanguagePacks(): JotbrinkLanguagePack[] {
  return [...customPackMap.values()];
}

export function validateJotbrinkLanguagePack(
  raw: unknown,
  options?: ValidateLanguagePackOptions
): LanguagePackValidationResult {
  return validateLanguagePack(raw, EN_MESSAGES, options);
}

export function createBaseLanguagePackTemplate(appVersion = APP_VERSION): JotbrinkLanguagePack {
  return exportLanguagePackTemplate(EN_MESSAGES, appVersion);
}

export function getRegisteredLocales(): RegisteredLocaleInfo[] {
  const totalKeys = Object.keys(EN_MESSAGES).length;
  const builtins: RegisteredLocaleInfo[] = (['en', 'zh-TW', 'zh-CN'] as const).map((code) => {
    const meta = getLocaleMeta(code);
    const translatedCount =
      code === 'zh-CN'
        ? Object.keys(ZH_CN_PACK.messages).filter((k) => k in EN_MESSAGES).length
        : totalKeys;
    return {
      ...meta,
      isBuiltin: true,
      coveragePercent: totalKeys > 0 ? Math.round((translatedCount / totalKeys) * 100) : 100,
    };
  });

  const customs: RegisteredLocaleInfo[] = [...customPackMap.values()].map((pack) => {
    const translatedCount = Object.keys(pack.messages).filter((k) => k in EN_MESSAGES).length;
    return {
      schemaVersion: pack.schemaVersion,
      code: pack.code,
      name: pack.name,
      englishName: pack.englishName,
      htmlLang: pack.htmlLang,
      intlTag: pack.intlTag,
      direction: pack.direction,
      fallback: pack.fallback ?? 'en',
      author: pack.author,
      license: pack.license,
      appVersion: pack.appVersion,
      isBuiltin: false,
      coveragePercent: totalKeys > 0 ? Math.round((translatedCount / totalKeys) * 100) : 0,
    };
  });

  return [...builtins, ...customs];
}

export function t(
  key: TranslationKey,
  params?: TranslationParams,
  locale: ResolvedLocale = getActiveLocale()
): string {
  let template: string | undefined;

  if (locale === 'en' || locale === 'zh-TW' || locale === 'zh-CN') {
    template = MESSAGES[locale as BuiltinLocale][key];
  } else {
    const custom = customPackMap.get(locale);
    if (custom) {
      template = custom.messages[key];
      if (template === undefined && custom.fallback) {
        template = MESSAGES[custom.fallback]?.[key];
      }
    }
  }

  const resolvedTemplate = template ?? EN_MESSAGES[key] ?? String(key);
  return interpolate(resolvedTemplate, params);
}
