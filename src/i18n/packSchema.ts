import { APP_VERSION } from '../core/appVersion';

export const LANGUAGE_PACK_SCHEMA_VERSION = 1 as const;

/**
 * Strict BCP 47 subset accepted by Jotbrink Language Pack v1:
 * e.g. `en`, `ko`, `de`, `fr`, `zh-CN`, `zh-TW`, `zh-Hans`, `pt-BR`, `es-419`.
 */
export const BCP47_CODE_REGEX = /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|\d{3}))?$/;

export const BUILTIN_LOCALE_CODES = ['en', 'zh-TW', 'zh-CN'] as const;
export type BuiltinLocaleCode = (typeof BUILTIN_LOCALE_CODES)[number];

export interface JotbrinkLanguagePackMeta {
  schemaVersion: 1;
  /** BCP 47 locale tag, e.g. 'zh-CN', 'en-GB', 'ko', 'de', 'pt-BR' */
  code: string;
  /** Endonym displayed in the UI switcher, e.g. 'English', '繁體中文', '简体中文', '한국어' */
  name: string;
  /** English display name, e.g. 'English', 'Traditional Chinese', 'Simplified Chinese' */
  englishName: string;
  /** HTML <html lang="..."> value, e.g. 'en', 'zh-Hant', 'zh-Hans' */
  htmlLang: string;
  /** Intl date/number formatting tag, e.g. 'en-US', 'zh-TW', 'zh-CN' */
  intlTag: string;
  /** Text direction ('ltr' or 'rtl') */
  direction: 'ltr' | 'rtl';
  /** Built-in fallback locale for any untranslated keys (defaults to 'en') */
  fallback?: BuiltinLocaleCode;
  /** Optional contributor / organization attribution */
  author?: string;
  /** Optional SPDX license identifier (e.g. 'MIT' or 'CC0-1.0') */
  license?: string;
  /** Target Jotbrink version this pack was created against */
  appVersion?: string;
}

export interface JotbrinkLanguagePack extends JotbrinkLanguagePackMeta {
  $schema?: string;
  messages: Record<string, string>;
}

export interface LanguagePackValidationStats {
  totalReferenceKeys: number;
  translatedKeys: number;
  missingKeys: number;
  unknownKeys: number;
  coveragePercent: number;
}

export interface LanguagePackValidationResult {
  valid: boolean;
  pack: JotbrinkLanguagePack | null;
  errors: string[];
  warnings: string[];
  stats: LanguagePackValidationStats;
}

export interface ValidateLanguagePackOptions {
  /** Allow built-in locale codes ('en', 'zh-TW', 'zh-CN'). False for user-imported custom packs. */
  allowBuiltinCode?: boolean;
  /** Enforce 100% key coverage (true for official built-in packs; false for partial community packs). */
  requireFullCoverage?: boolean;
}

const MAX_PACK_KEYS = 6000;
const MAX_VALUE_LENGTH = 4000;
const MAX_SERIALIZED_BYTES = 768 * 1024;
const PLACEHOLDER_REGEX = /\{([a-zA-Z0-9_]+)\}/g;
const UNSAFE_HTML_PATTERNS = [
  /<script\b/i,
  /<\/script>/i,
  /<iframe\b/i,
  /javascript\s*:/i,
  /\bon[a-z]+\s*=/i,
];

function extractPlaceholderSignature(text: string): string {
  const matches = [...text.matchAll(PLACEHOLDER_REGEX)].map((m) => m[1]).sort();
  return matches.join(',');
}

export function isBuiltinLocaleCode(code: string): code is BuiltinLocaleCode {
  return (BUILTIN_LOCALE_CODES as readonly string[]).includes(code);
}

/**
 * Strictly validates an untrusted JSON language pack against Jotbrink Language Pack v1 rules:
 * - Pure data only (rejects script/iframe/event-handler injection patterns)
 * - Valid BCP 47 codes & metadata fields
 * - Strict {placeholder} parity against the English reference dictionary
 * - Non-empty strings (untranslated keys must be omitted so fallback works cleanly)
 * - Safe size & entry caps
 */
export function validateLanguagePack(
  raw: unknown,
  referenceMessages: Record<string, string>,
  options: ValidateLanguagePackOptions = {}
): LanguagePackValidationResult {
  const refKeys = Object.keys(referenceMessages);
  const refKeySet = new Set(refKeys);
  const errors: string[] = [];
  const warnings: string[] = [];

  const emptyStats: LanguagePackValidationStats = {
    totalReferenceKeys: refKeys.length,
    translatedKeys: 0,
    missingKeys: refKeys.length,
    unknownKeys: 0,
    coveragePercent: 0,
  };

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      valid: false,
      pack: null,
      errors: ['Language pack root must be a JSON object.'],
      warnings,
      stats: emptyStats,
    };
  }

  try {
    const serializedBytes = JSON.stringify(raw).length;
    if (serializedBytes > MAX_SERIALIZED_BYTES) {
      return {
        valid: false,
        pack: null,
        errors: [`Language pack exceeds maximum size limit (${MAX_SERIALIZED_BYTES} bytes).`],
        warnings,
        stats: emptyStats,
      };
    }
  } catch {
    return {
      valid: false,
      pack: null,
      errors: ['Language pack is not serializable JSON.'],
      warnings,
      stats: emptyStats,
    };
  }

  const obj = raw as Record<string, unknown>;

  if (obj.schemaVersion !== LANGUAGE_PACK_SCHEMA_VERSION) {
    errors.push(
      `Unsupported "schemaVersion": expected ${LANGUAGE_PACK_SCHEMA_VERSION}, received ${String(obj.schemaVersion)}.`
    );
  }

  const code = typeof obj.code === 'string' ? obj.code.trim() : '';
  if (!code || !BCP47_CODE_REGEX.test(code)) {
    errors.push(
      `Invalid "code": "${code}". Must be a valid BCP 47 tag (e.g. "en-GB", "ko", "zh-CN", "pt-BR").`
    );
  } else if (code.toLowerCase() === 'auto') {
    errors.push('Locale code "auto" is reserved.');
  } else if (!options.allowBuiltinCode && isBuiltinLocaleCode(code)) {
    errors.push(
      `Locale code "${code}" is a built-in language and cannot be overwritten as a custom pack. Use a custom region subtag (e.g. "${code}-custom" is invalid; choose another BCP 47 tag) or contribute officially.`
    );
  }

  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name || name.length > 48) {
    errors.push('Field "name" (endonym, e.g. "简体中文", "Français") is required and must be 1-48 characters.');
  } else if (UNSAFE_HTML_PATTERNS.some((re) => re.test(name))) {
    errors.push('Field "name" contains disallowed HTML/script content.');
  }

  const englishName = typeof obj.englishName === 'string' ? obj.englishName.trim() : '';
  if (!englishName || englishName.length > 64) {
    errors.push('Field "englishName" (e.g. "Simplified Chinese", "French") is required and must be 1-64 characters.');
  }

  const htmlLang = typeof obj.htmlLang === 'string' ? obj.htmlLang.trim() : '';
  if (!htmlLang || !BCP47_CODE_REGEX.test(htmlLang)) {
    errors.push(`Invalid "htmlLang": "${htmlLang}". Must be a valid BCP 47 tag.`);
  }

  const intlTag = typeof obj.intlTag === 'string' ? obj.intlTag.trim() : '';
  if (!intlTag || !BCP47_CODE_REGEX.test(intlTag)) {
    errors.push(`Invalid "intlTag": "${intlTag}". Must be a valid BCP 47 tag.`);
  }

  const direction = obj.direction === 'rtl' ? 'rtl' : obj.direction === 'ltr' ? 'ltr' : null;
  if (!direction) {
    errors.push('Field "direction" must be "ltr" or "rtl".');
  }

  let fallback: BuiltinLocaleCode = 'en';
  if (obj.fallback !== undefined) {
    if (typeof obj.fallback === 'string' && isBuiltinLocaleCode(obj.fallback)) {
      fallback = obj.fallback;
    } else {
      errors.push(
        `Invalid "fallback": "${String(obj.fallback)}". Must be one of: ${BUILTIN_LOCALE_CODES.join(', ')}.`
      );
    }
  }

  const author =
    typeof obj.author === 'string' && obj.author.trim() ? obj.author.trim().slice(0, 80) : undefined;
  const license =
    typeof obj.license === 'string' && obj.license.trim()
      ? obj.license.trim().slice(0, 48)
      : undefined;
  const appVersion =
    typeof obj.appVersion === 'string' && obj.appVersion.trim()
      ? obj.appVersion.trim().slice(0, 32)
      : undefined;

  if (!obj.messages || typeof obj.messages !== 'object' || Array.isArray(obj.messages)) {
    errors.push('Field "messages" must be a flat JSON object mapping translation keys to strings.');
    return { valid: false, pack: null, errors, warnings, stats: emptyStats };
  }

  const rawMessages = obj.messages as Record<string, unknown>;
  const rawEntries = Object.entries(rawMessages);
  if (rawEntries.length > MAX_PACK_KEYS) {
    errors.push(`"messages" exceeds maximum entry cap (${MAX_PACK_KEYS}).`);
  }

  const cleanMessages: Record<string, string> = {};
  let translatedKeys = 0;
  let unknownKeys = 0;
  let placeholderErrorCount = 0;
  let emptyValueCount = 0;
  let securityErrorCount = 0;
  let longLabelWarnings = 0;

  for (const [key, val] of rawEntries) {
    if (typeof val !== 'string') {
      errors.push(`Message "${key}" must be a string.`);
      continue;
    }
    if (!val.trim()) {
      emptyValueCount += 1;
      if (emptyValueCount <= 10) {
        errors.push(`Message "${key}" is empty. Omit untranslated keys instead of using "".`);
      }
      continue;
    }
    if (val.length > MAX_VALUE_LENGTH) {
      errors.push(`Message "${key}" exceeds ${MAX_VALUE_LENGTH} characters.`);
      continue;
    }
    if (UNSAFE_HTML_PATTERNS.some((re) => re.test(val))) {
      securityErrorCount += 1;
      if (securityErrorCount <= 10) {
        errors.push(`Message "${key}" contains disallowed HTML/script pattern.`);
      }
      continue;
    }

    if (!refKeySet.has(key)) {
      unknownKeys += 1;
      if (unknownKeys <= 10) {
        warnings.push(`Unknown key "${key}" (ignored for forward compatibility).`);
      }
      continue;
    }

    const refVal = referenceMessages[key];
    const refPh = extractPlaceholderSignature(refVal);
    const valPh = extractPlaceholderSignature(val);
    if (refPh !== valPh) {
      placeholderErrorCount += 1;
      if (placeholderErrorCount <= 15) {
        errors.push(
          `Placeholder mismatch in "${key}": expected {${refPh || 'none'}}, received {${valPh || 'none'}}.`
        );
      }
      continue;
    }

    // Soft ergonomics check for compact UI labels
    if (refVal.length <= 20 && val.length > 96) {
      longLabelWarnings += 1;
      if (longLabelWarnings <= 5) {
        warnings.push(
          `Key "${key}" is unusually long (${val.length} chars vs ${refVal.length} in English) and may wrap in compact toolbars.`
        );
      }
    }

    cleanMessages[key] = val;
    translatedKeys += 1;
  }

  if (emptyValueCount > 10) {
    errors.push(`...and ${emptyValueCount - 10} more empty message values.`);
  }
  if (placeholderErrorCount > 15) {
    errors.push(`...and ${placeholderErrorCount - 15} more placeholder mismatches.`);
  }
  if (unknownKeys > 10) {
    warnings.push(`...and ${unknownKeys - 10} more unknown keys.`);
  }
  if (translatedKeys === 0) {
    errors.push('Language pack must translate at least 1 valid reference key.');
  }

  const missingKeys = Math.max(0, refKeys.length - translatedKeys);
  const coveragePercent =
    refKeys.length > 0 ? Math.round((translatedKeys / refKeys.length) * 100) : 0;

  if (options.requireFullCoverage && missingKeys > 0) {
    const missingSample = refKeys.filter((k) => !(k in cleanMessages)).slice(0, 10);
    errors.push(
      `Missing ${missingKeys} required keys (e.g. ${missingSample.join(', ')}).`
    );
  }

  const stats: LanguagePackValidationStats = {
    totalReferenceKeys: refKeys.length,
    translatedKeys,
    missingKeys,
    unknownKeys,
    coveragePercent,
  };

  if (errors.length > 0 || !direction) {
    return { valid: false, pack: null, errors, warnings, stats };
  }

  const pack: JotbrinkLanguagePack = {
    schemaVersion: LANGUAGE_PACK_SCHEMA_VERSION,
    code,
    name,
    englishName,
    htmlLang,
    intlTag,
    direction,
    fallback,
    ...(author ? { author } : {}),
    ...(license ? { license } : {}),
    ...(appVersion ? { appVersion } : {}),
    messages: cleanMessages,
  };

  return { valid: true, pack, errors: [], warnings, stats };
}

export function sanitizeCustomLanguagePacks(
  raw: unknown,
  referenceMessages: Record<string, string>
): JotbrinkLanguagePack[] {
  if (!Array.isArray(raw)) return [];
  const validPacks: JotbrinkLanguagePack[] = [];
  const seenCodes = new Set<string>();
  for (const item of raw) {
    const res = validateLanguagePack(item, referenceMessages, {
      allowBuiltinCode: false,
      requireFullCoverage: false,
    });
    if (res.valid && res.pack && !seenCodes.has(res.pack.code)) {
      seenCodes.add(res.pack.code);
      validPacks.push(res.pack);
    }
  }
  return validPacks;
}

export function exportLanguagePackTemplate(
  referenceMessages: Record<string, string>,
  appVersion = APP_VERSION
): JotbrinkLanguagePack {
  const sortedMessages: Record<string, string> = {};
  for (const key of Object.keys(referenceMessages).sort()) {
    sortedMessages[key] = referenceMessages[key];
  }
  return {
    $schema: './locale-pack.schema.json',
    schemaVersion: LANGUAGE_PACK_SCHEMA_VERSION,
    code: 'en-GB',
    name: 'English (Replace with your language name)',
    englishName: 'English (Replace with English name)',
    htmlLang: 'en-GB',
    intlTag: 'en-GB',
    direction: 'ltr',
    fallback: 'en',
    author: 'Your Name or Handle',
    license: 'MIT',
    appVersion,
    messages: sortedMessages,
  };
}
