import { getActiveLocale, type ResolvedLocale } from '../i18n/core';
import { t, type TranslationKey } from '../i18n/messages';
import { deriveThemeFromPalette, normalizeHex, parsePaletteInput } from './themeGenerator';
import type { MindMapTheme } from './types';

export type { MindMapTheme };

export const BUILTIN_THEMES: MindMapTheme[] = [
  {
    id: 'rainbow-light',
    name: '經典彩虹',
    isDark: false,
    canvasBg: '#F8FAFC',
    canvasDotColor: 'rgba(148, 163, 184, 0.35)',
    rootBg: '#1E293B',
    rootText: '#FFFFFF',
    rootBorder: '#0F172A',
    branchColors: ['#4F46E5', '#E11D48', '#D97706', '#059669', '#0284C7', '#7C3AED'],
    nodeBg: '#FFFFFF',
    nodeText: '#0F172A',
    nodeSubText: '#64748B',
    nodeBorder: '#E2E8F0',
    selectionRing: '#4F46E5',
  },
  {
    id: 'business-light',
    name: '商務極簡藍',
    isDark: false,
    canvasBg: '#F4F7FB',
    canvasDotColor: 'rgba(100, 116, 139, 0.28)',
    rootBg: '#0F2942',
    rootText: '#FFFFFF',
    rootBorder: '#0A1C2E',
    branchColors: ['#1D4ED8', '#0F766E', '#334155', '#2563EB', '#0369A1', '#475569'],
    nodeBg: '#FFFFFF',
    nodeText: '#0F172A',
    nodeSubText: '#475569',
    nodeBorder: '#CBD5E1',
    selectionRing: '#1D4ED8',
  },
  {
    id: 'botanical-light',
    name: '莫蘭迪森系',
    isDark: false,
    canvasBg: '#F6F5F0',
    canvasDotColor: 'rgba(120, 113, 108, 0.25)',
    rootBg: '#234236',
    rootText: '#FAF9F5',
    rootBorder: '#172E25',
    branchColors: ['#3D7A62', '#B85D43', '#B48238', '#4F6D8A', '#7E5A82', '#607D4B'],
    nodeBg: '#FFFDF9',
    nodeText: '#292524',
    nodeSubText: '#78716C',
    nodeBorder: '#E7E5E4',
    selectionRing: '#3D7A62',
  },
  {
    id: 'aurora-dark',
    name: '深色極光',
    isDark: true,
    canvasBg: '#0B1120',
    canvasDotColor: 'rgba(148, 163, 184, 0.16)',
    rootBg: '#4F46E5',
    rootText: '#FFFFFF',
    rootBorder: '#6366F1',
    branchColors: ['#818CF8', '#FB7185', '#FBBF24', '#34D399', '#38BDF8', '#C084FC'],
    nodeBg: '#162033',
    nodeText: '#F1F5F9',
    nodeSubText: '#94A3B8',
    nodeBorder: '#2A3954',
    selectionRing: '#818CF8',
  },
];

export const THEMES: MindMapTheme[] = BUILTIN_THEMES;

const BUILTIN_THEME_IDS = new Set(BUILTIN_THEMES.map((t) => t.id));

const BUILTIN_THEME_NAME_KEYS: Record<string, TranslationKey> = {
  'rainbow-light': 'theme.builtin.rainbow-light',
  'business-light': 'theme.builtin.business-light',
  'botanical-light': 'theme.builtin.botanical-light',
  'aurora-dark': 'theme.builtin.aurora-dark',
};

export function isBuiltInThemeId(themeId: string): boolean {
  return BUILTIN_THEME_IDS.has(themeId);
}

export function getThemeDisplayName(
  theme: Pick<MindMapTheme, 'id' | 'name' | 'isCustom'>,
  locale: ResolvedLocale = getActiveLocale()
): string {
  if (!theme.isCustom) {
    const key = BUILTIN_THEME_NAME_KEYS[theme.id];
    if (key) return t(key, undefined, locale);
  }
  return theme.name;
}

function sanitizeColorString(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return normalizeHex(trimmed) ?? fallback;
}

function sanitizeDotColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  if (/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*[\d.]+)?\s*\)$/i.test(trimmed)) {
    return trimmed;
  }
  return normalizeHex(trimmed) ?? fallback;
}

/**
 * 驗證並清理單一自訂主題物件，防範損毀 JSON 或覆蓋內建主題 ID。
 */
export function sanitizeCustomTheme(
  raw: unknown,
  fallbackIndex = 0,
  locale: ResolvedLocale = getActiveLocale()
): MindMapTheme | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  // Support shorthand palette object: { name?, isDark?, palette: ["#..."] }
  if (Array.isArray(obj.palette) && !obj.canvasBg && !obj.branchColors) {
    const colors = obj.palette
      .filter((c): c is string => typeof c === 'string')
      .map((c) => normalizeHex(c))
      .filter((c): c is string => Boolean(c));
    if (colors.length === 0) return null;
    const rawId = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : '';
    const safeId =
      rawId && !isBuiltInThemeId(rawId)
        ? rawId
        : `custom-${Date.now().toString(36)}-${fallbackIndex}`;
    return deriveThemeFromPalette({
      palette: colors,
      isDark: Boolean(obj.isDark),
      name:
        typeof obj.name === 'string' && obj.name.trim()
          ? obj.name.trim()
          : t('theme.default.importedPalette', undefined, locale),
      id: safeId,
    });
  }

  const rawBranchList = Array.isArray(obj.branchColors)
    ? obj.branchColors
        .filter((c): c is string => typeof c === 'string')
        .map((c) => normalizeHex(c))
        .filter((c): c is string => Boolean(c))
    : [];

  if (rawBranchList.length === 0 && typeof obj.canvasBg !== 'string') {
    return null;
  }

  const isDark = Boolean(obj.isDark);
  const base = isDark ? BUILTIN_THEMES[3] : BUILTIN_THEMES[0];

  const rawId = typeof obj.id === 'string' ? obj.id.trim() : '';
  const safeId =
    rawId && !isBuiltInThemeId(rawId)
      ? rawId
      : `custom-${Date.now().toString(36)}-${fallbackIndex}`;

  const safeName =
    typeof obj.name === 'string' && obj.name.trim()
      ? obj.name.trim().slice(0, 48)
      : t('theme.default.customNumbered', { index: fallbackIndex + 1 }, locale);

  const sourcePalette = Array.isArray(obj.sourcePalette)
    ? obj.sourcePalette
        .filter((c): c is string => typeof c === 'string')
        .map((c) => normalizeHex(c))
        .filter((c): c is string => Boolean(c))
        .slice(0, 12)
    : undefined;

  const branchColors =
    rawBranchList.length > 0 ? rawBranchList.slice(0, 12) : [...base.branchColors];

  return {
    id: safeId,
    name: safeName,
    isDark,
    canvasBg: sanitizeColorString(obj.canvasBg, base.canvasBg),
    canvasDotColor: sanitizeDotColor(obj.canvasDotColor, base.canvasDotColor),
    rootBg: sanitizeColorString(obj.rootBg, base.rootBg),
    rootText: sanitizeColorString(obj.rootText, base.rootText),
    rootBorder: sanitizeColorString(obj.rootBorder, base.rootBorder),
    branchColors,
    nodeBg: sanitizeColorString(obj.nodeBg, base.nodeBg),
    nodeText: sanitizeColorString(obj.nodeText, base.nodeText),
    nodeSubText: sanitizeColorString(obj.nodeSubText, base.nodeSubText),
    nodeBorder: sanitizeColorString(obj.nodeBorder, base.nodeBorder),
    selectionRing: sanitizeColorString(obj.selectionRing, branchColors[0] ?? base.selectionRing),
    ...(typeof obj.uiAccent === 'string' && normalizeHex(obj.uiAccent)
      ? { uiAccent: normalizeHex(obj.uiAccent)! }
      : {}),
    ...(typeof obj.uiSurface === 'string' && normalizeHex(obj.uiSurface)
      ? { uiSurface: normalizeHex(obj.uiSurface)! }
      : {}),
    ...(typeof obj.uiSurfaceTint === 'string' && normalizeHex(obj.uiSurfaceTint)
      ? { uiSurfaceTint: normalizeHex(obj.uiSurfaceTint)! }
      : {}),
    isCustom: true,
    ...(sourcePalette && sourcePalette.length > 0 ? { sourcePalette } : {}),
    ...(typeof obj.createdAt === 'number' ? { createdAt: obj.createdAt } : {}),
    ...(typeof obj.updatedAt === 'number' ? { updatedAt: obj.updatedAt } : {}),
  };
}

export function sanitizeCustomThemes(raw: unknown): MindMapTheme[] {
  if (!Array.isArray(raw)) return [];
  const result: MindMapTheme[] = [];
  const seenIds = new Set<string>();
  raw.forEach((item, idx) => {
    const clean = sanitizeCustomTheme(item, idx);
    if (clean && !seenIds.has(clean.id)) {
      seenIds.add(clean.id);
      result.push(clean);
    }
  });
  return result;
}

/**
 * 彈性地解析匯入的自訂主題檔案內容：
 * 支援 Jotbrink 匯出包（{ themes: [...] }）、單一主題 JSON、陣列、settings.json（{ customThemes: [...] }）、
 * 簡易色票 JSON（{ name, isDark, palette }）或純文字色票清單。
 */
export function parseImportedThemesJson(
  rawText: string,
  locale: ResolvedLocale = getActiveLocale()
): {
  themes: MindMapTheme[];
  warnings: string[];
} {
  const warnings: string[] = [];
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { themes: [], warnings: [t('theme.import.empty', undefined, locale)] };
  }

  try {
    const parsed = JSON.parse(trimmed) as unknown;
    let candidates: unknown[] = [];

    if (Array.isArray(parsed)) {
      // Could be array of theme objects OR array of hex color strings
      if (parsed.every((item) => typeof item === 'string')) {
        const colors = (parsed as string[])
          .map((c) => normalizeHex(c))
          .filter((c): c is string => Boolean(c));
        if (colors.length > 0) {
          return {
            themes: [
              deriveThemeFromPalette({
                palette: colors,
                isDark: false,
                name: t('theme.default.importedPalette', undefined, locale),
              }),
            ],
            warnings: [],
          };
        }
      }
      candidates = parsed;
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj.themes)) {
        candidates = obj.themes;
      } else if (Array.isArray(obj.customThemes)) {
        candidates = obj.customThemes;
      } else {
        candidates = [obj];
      }
    }

    const themes = sanitizeCustomThemes(candidates);
    if (themes.length === 0) {
      warnings.push(t('theme.import.noValidStructure', undefined, locale));
    }
    return { themes, warnings };
  } catch {
    // Fallback: try parsing plain palette string / Coolors URL
    const palette = parsePaletteInput(trimmed);
    if (palette.length > 0) {
      return {
        themes: [
          deriveThemeFromPalette({
            palette,
            isDark: false,
            name: t('theme.default.importedPalette', undefined, locale),
          }),
        ],
        warnings: [t('theme.import.derivedFromPlainText', undefined, locale)],
      };
    }
    return { themes: [], warnings: [t('theme.import.parseFailed', undefined, locale)] };
  }
}

export function getAllThemes(customThemes?: MindMapTheme[]): MindMapTheme[] {
  if (!customThemes || customThemes.length === 0) {
    return BUILTIN_THEMES;
  }
  return [...BUILTIN_THEMES, ...customThemes];
}

export function getThemeById(themeId: string, customThemes?: MindMapTheme[]): MindMapTheme {
  const builtin = BUILTIN_THEMES.find((t) => t.id === themeId);
  if (builtin) return builtin;
  if (customThemes && customThemes.length > 0) {
    const custom = customThemes.find((t) => t.id === themeId);
    if (custom) return custom;
  }
  return BUILTIN_THEMES[0];
}
