import {
  BCP47_CODE_REGEX,
  BUILTIN_LOCALE_CODES,
  type BuiltinLocaleCode,
  type JotbrinkLanguagePackMeta,
} from './packSchema';

export type BuiltinLocale = BuiltinLocaleCode;
export type LocalePreference = 'auto' | BuiltinLocale | (string & {});
export type ResolvedLocale = BuiltinLocale | (string & {});

export interface BilingualEntry {
  readonly en: string;
  readonly 'zh-TW': string;
}

export type TranslationParams = Record<string, string | number | undefined>;

export interface RegisteredLocaleInfo extends JotbrinkLanguagePackMeta {
  isBuiltin: boolean;
  coveragePercent: number;
}

const LOCALE_CACHE_KEY = 'jotbrink:locale';

const BUILTIN_LOCALE_META_MAP: Record<BuiltinLocale, JotbrinkLanguagePackMeta> = {
  en: {
    schemaVersion: 1,
    code: 'en',
    name: 'English',
    englishName: 'English',
    htmlLang: 'en',
    intlTag: 'en-US',
    direction: 'ltr',
    fallback: 'en',
    author: 'Mosim-AI',
    license: 'AGPL-3.0-only',
  },
  'zh-TW': {
    schemaVersion: 1,
    code: 'zh-TW',
    name: '繁體中文',
    englishName: 'Traditional Chinese',
    htmlLang: 'zh-Hant',
    intlTag: 'zh-TW',
    direction: 'ltr',
    fallback: 'en',
    author: 'Mosim-AI',
    license: 'AGPL-3.0-only',
  },
  'zh-CN': {
    schemaVersion: 1,
    code: 'zh-CN',
    name: '简体中文',
    englishName: 'Simplified Chinese',
    htmlLang: 'zh-Hans',
    intlTag: 'zh-CN',
    direction: 'ltr',
    fallback: 'en',
    author: 'Mosim-AI',
    license: 'CC0-1.0',
  },
};

/** Runtime metadata registry for user-imported custom language packs */
const customLocaleMetaMap = new Map<string, JotbrinkLanguagePackMeta>();

export function setRegisteredCustomLocaleMeta(metas: JotbrinkLanguagePackMeta[]): void {
  customLocaleMetaMap.clear();
  for (const meta of metas) {
    customLocaleMetaMap.set(meta.code, meta);
  }
}

export function getLocaleMeta(locale: ResolvedLocale): JotbrinkLanguagePackMeta {
  if (locale in BUILTIN_LOCALE_META_MAP) {
    return BUILTIN_LOCALE_META_MAP[locale as BuiltinLocale];
  }
  const custom = customLocaleMetaMap.get(locale);
  if (custom) return custom;
  return BUILTIN_LOCALE_META_MAP.en;
}

export function getLocaleHtmlLang(locale: ResolvedLocale = getActiveLocale()): string {
  return getLocaleMeta(locale).htmlLang;
}

export function getLocaleDirection(locale: ResolvedLocale = getActiveLocale()): 'ltr' | 'rtl' {
  return getLocaleMeta(locale).direction;
}

export function isChineseLocale(locale: ResolvedLocale = getActiveLocale()): boolean {
  return locale === 'zh-TW' || locale === 'zh-CN' || /^zh(?:-|$)/i.test(locale);
}

export function isKnownLocaleCode(code: string): boolean {
  return (
    (BUILTIN_LOCALE_CODES as readonly string[]).includes(code) || customLocaleMetaMap.has(code)
  );
}

export function normalizeLocalePreference(raw: unknown): LocalePreference {
  if (raw === 'auto' || raw === 'en' || raw === 'zh-TW' || raw === 'zh-CN') {
    return raw;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    const low = trimmed.toLowerCase();
    if (low === 'auto') return 'auto';
    if (low === 'zh-tw' || low === 'zh-hant' || low.startsWith('zh-hant-') || low === 'zh-hk' || low === 'zh-mo') {
      return 'zh-TW';
    }
    if (low === 'zh' || low === 'zh-cn' || low === 'zh-hans' || low.startsWith('zh-hans-') || low === 'zh-sg') {
      return 'zh-CN';
    }
    if (low === 'en' || low.startsWith('en-')) {
      return 'en';
    }
    if (BCP47_CODE_REGEX.test(trimmed)) {
      return trimmed;
    }
  }
  return 'auto';
}

function matchTagToAvailableLocale(rawTag: string): ResolvedLocale | null {
  const trimmed = rawTag.trim();
  if (!trimmed) return null;
  const low = trimmed.toLowerCase();

  // Exact match on registered custom pack first (allows regional overrides like pt-BR)
  for (const code of customLocaleMetaMap.keys()) {
    if (code.toLowerCase() === low) return code;
  }

  // Built-in Chinese variant routing
  if (
    low === 'zh-tw' ||
    low === 'zh-hk' ||
    low === 'zh-mo' ||
    low === 'zh-hant' ||
    low.startsWith('zh-hant-')
  ) {
    return 'zh-TW';
  }
  if (
    low === 'zh' ||
    low === 'zh-cn' ||
    low === 'zh-sg' ||
    low === 'zh-hans' ||
    low.startsWith('zh-hans-') ||
    low.startsWith('zh-')
  ) {
    return 'zh-CN';
  }

  // Base language match on registered custom packs (e.g. browser 'fr-FR' -> pack 'fr')
  const base = low.split('-')[0];
  for (const code of customLocaleMetaMap.keys()) {
    if (code.toLowerCase().split('-')[0] === base) return code;
  }

  return null;
}

export function detectBrowserLocale(nav?: {
  languages?: readonly string[];
  language?: string;
}): ResolvedLocale {
  const target =
    nav ?? (typeof navigator !== 'undefined' ? navigator : undefined);

  if (target) {
    const primary =
      (Array.isArray(target.languages) && target.languages.length > 0
        ? target.languages[0]
        : target.language) ?? '';
    return matchTagToAvailableLocale(primary) ?? 'en';
  }

  // Node / server / CLI environment fallback
  if (typeof process !== 'undefined' && process.env) {
    const envLocale = (process.env.JOTBRINK_LOCALE ?? '').trim();
    if (envLocale) {
      return matchTagToAvailableLocale(envLocale) ?? 'en';
    }
  }

  return 'en';
}

export function resolveLocale(
  preference?: LocalePreference,
  nav?: { languages?: readonly string[]; language?: string }
): ResolvedLocale {
  const norm = normalizeLocalePreference(preference);
  if (norm === 'auto') {
    return detectBrowserLocale(nav);
  }
  if (isKnownLocaleCode(norm)) {
    return norm;
  }
  // If user previously selected a custom pack that was later removed, fall back cleanly
  return detectBrowserLocale(nav);
}

export function readCachedLocalePreference(): LocalePreference {
  try {
    if (typeof localStorage !== 'undefined') {
      const cached = localStorage.getItem(LOCALE_CACHE_KEY);
      if (cached) {
        return normalizeLocalePreference(cached);
      }
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
  return 'auto';
}

export function writeCachedLocalePreference(pref: LocalePreference): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LOCALE_CACHE_KEY, pref);
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

export function syncDocumentLocale(locale: ResolvedLocale): void {
  if (typeof document !== 'undefined' && document.documentElement) {
    const meta = getLocaleMeta(locale);
    document.documentElement.lang = meta.htmlLang;
    document.documentElement.dir = meta.direction;
  }
}

let activeLocalePreference: LocalePreference = readCachedLocalePreference();
let activeLocaleOverride: ResolvedLocale | null = null;

export function getActiveLocalePreference(): LocalePreference {
  return activeLocalePreference;
}

export function getActiveLocale(): ResolvedLocale {
  if (activeLocaleOverride) {
    return activeLocaleOverride;
  }
  return resolveLocale(activeLocalePreference);
}

export function setActiveLocalePreference(pref: LocalePreference): ResolvedLocale {
  const norm = normalizeLocalePreference(pref);
  activeLocalePreference = norm;
  activeLocaleOverride = null;
  writeCachedLocalePreference(norm);
  const resolved = resolveLocale(norm);
  syncDocumentLocale(resolved);
  return resolved;
}

/**
 * Direct override mainly for unit tests or server-side explicit locale rendering.
 */
export function setActiveLocale(locale: ResolvedLocale | null): void {
  activeLocaleOverride = locale;
  if (locale) {
    syncDocumentLocale(locale);
  } else {
    syncDocumentLocale(resolveLocale(activeLocalePreference));
  }
}

export function pickLocale<T>(
  en: T,
  zhTW: T,
  locale: ResolvedLocale = getActiveLocale(),
  zhCN?: T
): T {
  if (locale === 'zh-TW') return zhTW;
  if (locale === 'zh-CN') return zhCN !== undefined ? zhCN : zhTW;
  return en;
}

export function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, token: string) => {
    const val = params[token];
    return val === undefined ? match : String(val);
  });
}

export function toIntlLocaleTag(locale: ResolvedLocale = getActiveLocale()): string {
  return getLocaleMeta(locale).intlTag;
}

export function formatLocaleDateTime(
  timestamp: number,
  locale: ResolvedLocale = getActiveLocale(),
  options?: Intl.DateTimeFormatOptions
): string {
  return new Date(timestamp).toLocaleString(toIntlLocaleTag(locale), options);
}

export function formatLocaleTime(
  timestamp: number,
  locale: ResolvedLocale = getActiveLocale(),
  options?: Intl.DateTimeFormatOptions
): string {
  return new Date(timestamp).toLocaleTimeString(toIntlLocaleTag(locale), options);
}

export function formatLocaleDate(
  timestamp: number,
  locale: ResolvedLocale = getActiveLocale(),
  options?: Intl.DateTimeFormatOptions
): string {
  return new Date(timestamp).toLocaleDateString(toIntlLocaleTag(locale), options);
}
