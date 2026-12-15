import { useCallback, useMemo } from 'react';
import { useSettingsStore } from '../store/useSettingsStore';
import {
  detectBrowserLocale,
  formatLocaleDate,
  formatLocaleDateTime,
  formatLocaleTime,
  getActiveLocale,
  getActiveLocalePreference,
  getLocaleDirection,
  getLocaleHtmlLang,
  getLocaleMeta,
  interpolate,
  isChineseLocale,
  normalizeLocalePreference,
  pickLocale,
  resolveLocale,
  setActiveLocale,
  setActiveLocalePreference,
  syncDocumentLocale,
  toIntlLocaleTag,
  type BilingualEntry,
  type BuiltinLocale,
  type LocalePreference,
  type RegisteredLocaleInfo,
  type ResolvedLocale,
  type TranslationParams,
} from './core';
import {
  BILINGUAL_MESSAGES,
  createBaseLanguagePackTemplate,
  EN_MESSAGES,
  getCustomLanguagePacks,
  getRegisteredLocales,
  MESSAGES,
  registerCustomLanguagePacks,
  t,
  validateJotbrinkLanguagePack,
  ZH_CN_MESSAGES,
  ZH_CN_PACK,
  ZH_TW_MESSAGES,
  type TranslationKey,
} from './messages';
import type {
  BuiltinLocaleCode,
  JotbrinkLanguagePack,
  JotbrinkLanguagePackMeta,
  LanguagePackValidationResult,
  LanguagePackValidationStats,
  ValidateLanguagePackOptions,
} from './packSchema';

export {
  BILINGUAL_MESSAGES,
  EN_MESSAGES,
  MESSAGES,
  ZH_CN_MESSAGES,
  ZH_CN_PACK,
  ZH_TW_MESSAGES,
  createBaseLanguagePackTemplate,
  detectBrowserLocale,
  formatLocaleDate,
  formatLocaleDateTime,
  formatLocaleTime,
  getActiveLocale,
  getActiveLocalePreference,
  getCustomLanguagePacks,
  getLocaleDirection,
  getLocaleHtmlLang,
  getLocaleMeta,
  getRegisteredLocales,
  interpolate,
  isChineseLocale,
  normalizeLocalePreference,
  pickLocale,
  registerCustomLanguagePacks,
  resolveLocale,
  setActiveLocale,
  setActiveLocalePreference,
  syncDocumentLocale,
  t,
  toIntlLocaleTag,
  validateJotbrinkLanguagePack,
  type BilingualEntry,
  type BuiltinLocale,
  type BuiltinLocaleCode,
  type JotbrinkLanguagePack,
  type JotbrinkLanguagePackMeta,
  type LanguagePackValidationResult,
  type LanguagePackValidationStats,
  type LocalePreference,
  type RegisteredLocaleInfo,
  type ResolvedLocale,
  type TranslationKey,
  type TranslationParams,
  type ValidateLanguagePackOptions,
};

export function useI18n() {
  const preference = useSettingsStore((s) => normalizeLocalePreference(s.settings.locale));
  const customLanguagePacks = useSettingsStore((s) => s.settings.customLanguagePacks);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const upsertCustomLanguagePack = useSettingsStore((s) => s.upsertCustomLanguagePack);
  const deleteCustomLanguagePack = useSettingsStore((s) => s.deleteCustomLanguagePack);

  const registeredLocales = useMemo(
    () => getRegisteredLocales(),
    // Recompute whenever stored customLanguagePacks reference changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [customLanguagePacks]
  );

  const locale = resolveLocale(preference);

  const setLocalePreference = useCallback(
    (next: LocalePreference) => {
      setActiveLocalePreference(next);
      updateSettings({ locale: next });
    },
    [updateSettings]
  );

  const translate = useCallback(
    (key: TranslationKey, params?: TranslationParams) => t(key, params, locale),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [locale, customLanguagePacks]
  );

  const pick = useCallback(
    <T,>(en: T, zhTW: T, zhCN?: T): T => pickLocale(en, zhTW, locale, zhCN),
    [locale]
  );

  const formatDateTime = useCallback(
    (timestamp: number, options?: Intl.DateTimeFormatOptions) =>
      formatLocaleDateTime(timestamp, locale, options),
    [locale]
  );

  const formatTime = useCallback(
    (timestamp: number, options?: Intl.DateTimeFormatOptions) =>
      formatLocaleTime(timestamp, locale, options),
    [locale]
  );

  const formatDate = useCallback(
    (timestamp: number, options?: Intl.DateTimeFormatOptions) =>
      formatLocaleDate(timestamp, locale, options),
    [locale]
  );

  return {
    locale,
    preference,
    isZh: isChineseLocale(locale),
    isEn: locale === 'en',
    localeMeta: getLocaleMeta(locale),
    registeredLocales,
    customLanguagePacks: customLanguagePacks ?? [],
    setLocalePreference,
    upsertCustomLanguagePack,
    deleteCustomLanguagePack,
    t: translate,
    pick,
    formatDateTime,
    formatTime,
    formatDate,
  };
}
