import { getActiveLocale, type ResolvedLocale } from '../i18n/core';
import { t, type TranslationKey } from '../i18n/messages';
import type { MindMapTheme } from './types';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface HslColor {
  h: number; // 0..360
  s: number; // 0..100
  l: number; // 0..100
}

export interface PresetPaletteItem {
  id: string;
  name: string;
  colors: string[];
  recommendedDark?: boolean;
}

export interface LocalizedPalettePreset extends PresetPaletteItem {
  label: string;
  description: string;
}

export const CURATED_PALETTES: PresetPaletteItem[] = [
  {
    id: 'mediterranean',
    name: '地中海暖陶',
    colors: ['#264653', '#2A9D8F', '#E9C46A', '#F4A261', '#E76F51'],
  },
  {
    id: 'kyoto-matcha',
    name: '京都抹茶櫻',
    colors: ['#2D3A3A', '#6B9080', '#84A98C', '#E07A5F', '#D4A373'],
  },
  {
    id: 'cyber-neon',
    name: '賽博霓虹',
    colors: ['#3A0CA3', '#7209B7', '#4361EE', '#4CC9F0', '#F72585'],
    recommendedDark: true,
  },
  {
    id: 'ocean-sunset',
    name: '海洋落日',
    colors: ['#023E8A', '#0077B6', '#0096C7', '#F48C06', '#DC2F02'],
  },
  {
    id: 'caramel-latte',
    name: '焦糖拿鐵',
    colors: ['#3D2B1F', '#7F4F24', '#B08968', '#9C6644', '#588157'],
  },
  {
    id: 'nordic-fjord',
    name: '北歐峽灣',
    colors: ['#1D3557', '#457B9D', '#2A9D8F', '#E63946', '#F4A261'],
  },
];

const CURATED_PALETTE_KEYS: Record<string, { label: TranslationKey; desc: TranslationKey }> = {
  mediterranean: {
    label: 'palette.preset.mediterranean.label',
    desc: 'palette.preset.mediterranean.desc',
  },
  'kyoto-matcha': {
    label: 'palette.preset.kyoto-matcha.label',
    desc: 'palette.preset.kyoto-matcha.desc',
  },
  'cyber-neon': {
    label: 'palette.preset.cyber-neon.label',
    desc: 'palette.preset.cyber-neon.desc',
  },
  'ocean-sunset': {
    label: 'palette.preset.ocean-sunset.label',
    desc: 'palette.preset.ocean-sunset.desc',
  },
  'caramel-latte': {
    label: 'palette.preset.caramel-latte.label',
    desc: 'palette.preset.caramel-latte.desc',
  },
  'nordic-fjord': {
    label: 'palette.preset.nordic-fjord.label',
    desc: 'palette.preset.nordic-fjord.desc',
  },
};

export function getCuratedPalettePresets(
  locale: ResolvedLocale = getActiveLocale()
): LocalizedPalettePreset[] {
  return CURATED_PALETTES.map((item) => {
    const keys = CURATED_PALETTE_KEYS[item.id];
    const label = keys ? t(keys.label, undefined, locale) : item.name;
    const description = keys ? t(keys.desc, undefined, locale) : '';
    return {
      ...item,
      name: label,
      label,
      description,
    };
  });
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export function hexToRgb(hex: string): RgbColor {
  const clean = normalizeHex(hex) ?? '#000000';
  const num = parseInt(clean.slice(1), 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHsl(r: number, g: number, b: number): HslColor {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;

  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;

  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (delta !== 0) {
    s = delta / (1 - Math.abs(2 * l - 1));
    if (max === rn) {
      h = 60 * (((gn - bn) / delta) % 6);
    } else if (max === gn) {
      h = 60 * ((bn - rn) / delta + 2);
    } else {
      h = 60 * ((rn - gn) / delta + 4);
    }
  }

  if (h < 0) h += 360;

  return {
    h: h % 360,
    s: clamp(s * 100, 0, 100),
    l: clamp(l * 100, 0, 100),
  };
}

export function hslToRgb(h: number, s: number, l: number): RgbColor {
  const hn = ((h % 360) + 360) % 360;
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;

  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;

  if (hn < 60) {
    r1 = c;
    g1 = x;
  } else if (hn < 120) {
    r1 = x;
    g1 = c;
  } else if (hn < 180) {
    g1 = c;
    b1 = x;
  } else if (hn < 240) {
    g1 = x;
    b1 = c;
  } else if (hn < 300) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }

  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

export function hslToHex(h: number, s: number, l: number): string {
  const { r, g, b } = hslToRgb(h, s, l);
  return rgbToHex(r, g, b);
}

export function hexToHsl(hex: string): HslColor {
  const { r, g, b } = hexToRgb(hex);
  return rgbToHsl(r, g, b);
}

export function hexToRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  const a = Math.round(clamp(alpha, 0, 1) * 100) / 100;
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/**
 * 將任意合法色碼（#RGB / #RRGGBB / #RRGGBBAA / RRGGBB / rgb(...) / hsl(...)）正規化為大寫 6 碼 #RRGGBB。
 */
export function normalizeHex(input: string): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  // rgb(r, g, b) or rgba(r, g, b, a)
  const rgbMatch = trimmed.match(
    /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*[\d.]+)?\s*\)$/i
  );
  if (rgbMatch) {
    return rgbToHex(Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3]));
  }

  // hsl(h, s%, l%) or hsla(...)
  const hslMatch = trimmed.match(
    /^hsla?\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%(?:\s*,\s*[\d.]+)?\s*\)$/i
  );
  if (hslMatch) {
    return hslToHex(Number(hslMatch[1]), Number(hslMatch[2]), Number(hslMatch[3]));
  }

  const rawHex = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
  if (/^[0-9a-fA-F]{3}$/.test(rawHex)) {
    const [a, b, c] = rawHex.split('');
    return `#${a}${a}${b}${b}${c}${c}`.toUpperCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(rawHex)) {
    return `#${rawHex}`.toUpperCase();
  }
  if (/^[0-9a-fA-F]{8}$/.test(rawHex)) {
    return `#${rawHex.slice(0, 6)}`.toUpperCase();
  }
  return null;
}

/**
 * WCAG 2.1 相對亮度（0.0 = 純黑，1.0 = 純白）
 */
export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (channel: number) => {
    const srgb = channel / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/**
 * WCAG 2.1 對比度比值（1.0 ～ 21.0）
 */
export function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = getRelativeLuminance(hexA);
  const lumB = getRelativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function pickBestTextColor(
  bgHex: string,
  lightCandidate = '#FFFFFF',
  darkCandidate = '#0F172A'
): string {
  const lightRatio = getContrastRatio(lightCandidate, bgHex);
  const darkRatio = getContrastRatio(darkCandidate, bgHex);
  return lightRatio >= darkRatio ? lightCandidate : darkCandidate;
}

/**
 * 在盡量保留原始色相與飽和度的前提下，調整明度以達指定 WCAG 對比度。
 */
export function ensureMinContrast(
  fgHex: string,
  bgHex: string,
  minRatio: number,
  preferDirection: 'darker' | 'lighter' | 'auto' = 'auto'
): string {
  const normFg = normalizeHex(fgHex) ?? '#4F46E5';
  const normBg = normalizeHex(bgHex) ?? '#FFFFFF';

  if (getContrastRatio(normFg, normBg) >= minRatio) {
    return normFg;
  }

  const fgHsl = hexToHsl(normFg);
  const bgLum = getRelativeLuminance(normBg);

  const primaryDir: 'darker' | 'lighter' =
    preferDirection === 'auto' ? (bgLum > 0.35 ? 'darker' : 'lighter') : preferDirection;

  const tryDirection = (dir: 'darker' | 'lighter'): string | null => {
    const step = dir === 'darker' ? -2 : 2;
    let curL = fgHsl.l;
    let curS = fgHsl.s;
    for (let i = 0; i < 60; i++) {
      curL = clamp(curL + step, 2, 98);
      // Keep vibrancy when darkening light yellows/pastels or lifting deep tones
      if (dir === 'darker' && curL < 45 && curS > 12) {
        curS = clamp(curS + 0.35, 0, 88);
      } else if (dir === 'lighter' && curL > 55 && curS > 12) {
        curS = clamp(curS + 0.25, 0, 90);
      }
      const candidate = hslToHex(fgHsl.h, curS, curL);
      if (getContrastRatio(candidate, normBg) >= minRatio) {
        return candidate;
      }
      if ((dir === 'darker' && curL <= 2) || (dir === 'lighter' && curL >= 98)) {
        break;
      }
    }
    return null;
  };

  const firstAttempt = tryDirection(primaryDir);
  if (firstAttempt) return firstAttempt;

  const altAttempt = tryDirection(primaryDir === 'darker' ? 'lighter' : 'darker');
  if (altAttempt) return altAttempt;

  return pickBestTextColor(normBg, '#FFFFFF', '#0F172A');
}

/**
 * 解析多種色票輸入格式：
 * 1. 逗號／空白／換行分隔的 Hex 色碼（支援 #264653 或 264653 或 #f0a）
 * 2. Coolors 連結（https://coolors.co/264653-2a9d8f-e9c46a-f4a261-e76f51）
 * 3. ColorHunt 連結（https://colorhunt.co/palette/2646532a9d8fe9c46af4a261）
 * 4. CSS 變數 / JSON / rgb(...) / hsl(...) 片段
 */
export function parsePaletteInput(raw: string): string[] {
  if (!raw || typeof raw !== 'string') return [];

  const found: string[] = [];
  const pushUnique = (hex: string | null) => {
    if (!hex) return;
    if (!found.includes(hex) && found.length < 12) {
      found.push(hex);
    }
  };

  // 1. Coolors URL: coolors.co/(palette/)?264653-2a9d8f-e9c46a...
  const coolorsRegex = /coolors\.co\/(?:palette\/)?([0-9a-fA-F]{6}(?:-[0-9a-fA-F]{6})+)/gi;
  let match: RegExpExecArray | null;
  while ((match = coolorsRegex.exec(raw)) !== null) {
    const parts = match[1].split('-');
    for (const part of parts) {
      pushUnique(normalizeHex(part));
    }
  }

  // 2. ColorHunt URL: colorhunt.co/palette/2646532a9d8fe9c46af4a261
  const colorHuntRegex = /colorhunt\.co\/palette\/([0-9a-fA-F]{18,48})/gi;
  while ((match = colorHuntRegex.exec(raw)) !== null) {
    const str = match[1];
    for (let i = 0; i + 6 <= str.length; i += 6) {
      pushUnique(normalizeHex(str.slice(i, i + 6)));
    }
  }

  // 3. Explicit #RRGGBB / #RGB tokens
  const hashHexRegex = /#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g;
  while ((match = hashHexRegex.exec(raw)) !== null) {
    pushUnique(normalizeHex(match[0]));
  }

  // 4. rgb(...) and hsl(...) tokens
  const fnColorRegex = /(?:rgba?|hsla?)\([^)]+\)/gi;
  while ((match = fnColorRegex.exec(raw)) !== null) {
    pushUnique(normalizeHex(match[0]));
  }

  // 5. Bare 6-char hex tokens (e.g. "264653, 2a9d8f, e9c46a" or "264653-2a9d8f-e9c46a")
  if (found.length === 0) {
    // Strip URL scheme/domain noise before scanning bare tokens
    const stripped = raw.replace(/https?:\/\/[^/\s]+/gi, ' ');
    const bareHexRegex = /\b([0-9a-fA-F]{6})\b/g;
    while ((match = bareHexRegex.exec(stripped)) !== null) {
      pushUnique(normalizeHex(match[1]));
    }
  }

  return found;
}

export type ThemeVariantMode = 'balanced' | 'vibrant' | 'soft' | 'contrast' | 'reversed';

export const THEME_VARIANT_PRESETS: Array<{
  id: ThemeVariantMode;
  label: string;
  description: string;
}> = [
  { id: 'balanced', label: '經典平衡', description: '穩重主色與均衡分支色盤' },
  { id: 'vibrant', label: '活力鮮明', description: '提升飽和度與明亮主題焦點' },
  { id: 'soft', label: '柔霧莫蘭迪', description: '溫潤低飽和畫布與粉霧質感分支' },
  { id: 'contrast', label: '高對比撞色', description: '強烈明暗層次與醒目聚焦框' },
  { id: 'reversed', label: '反序換韻', description: '反轉色票排序並輪換主從焦點' },
];

const THEME_VARIANT_KEYS: Record<ThemeVariantMode, { label: TranslationKey; desc: TranslationKey }> = {
  balanced: { label: 'theme.variant.balanced.label', desc: 'theme.variant.balanced.desc' },
  vibrant: { label: 'theme.variant.vibrant.label', desc: 'theme.variant.vibrant.desc' },
  soft: { label: 'theme.variant.soft.label', desc: 'theme.variant.soft.desc' },
  contrast: { label: 'theme.variant.contrast.label', desc: 'theme.variant.contrast.desc' },
  reversed: { label: 'theme.variant.reversed.label', desc: 'theme.variant.reversed.desc' },
};

export function getThemeVariantPresets(
  locale: ResolvedLocale = getActiveLocale()
): Array<{ id: ThemeVariantMode; label: string; description: string }> {
  return THEME_VARIANT_PRESETS.map((item) => {
    const keys = THEME_VARIANT_KEYS[item.id];
    return {
      id: item.id,
      label: t(keys.label, undefined, locale),
      description: t(keys.desc, undefined, locale),
    };
  });
}

export interface DeriveThemeOptions {
  palette: string[];
  isDark: boolean;
  name?: string;
  id?: string;
  /** 可選：明確指定以第幾個色票作為中心節點與氛圍基底（用於「輪換主色」） */
  anchorIndex?: number;
  /** 可選：配色變化策略（預設 'balanced'） */
  variant?: ThemeVariantMode;
  /** 啟用 WCAG 2.1 對比度保護（預設 true） */
  protectContrast?: boolean;
}

function selectAnchorIndex(colors: string[], isDark: boolean): number {
  let bestIdx = 0;
  let bestScore = -Infinity;

  colors.forEach((hex, idx) => {
    const hsl = hexToHsl(hex);
    const lum = getRelativeLuminance(hex);
    const satScore = hsl.s / 100;

    if (!isDark) {
      // Light mode: prefer deep, rich colors for the commanding central root node
      const darkPref = 1 - lum;
      const midBonus = hsl.l >= 12 && hsl.l <= 38 ? 0.2 : 0;
      const firstTieBreak = idx === 0 ? 0.04 : 0;
      const score = darkPref * 0.65 + satScore * 0.25 + midBonus + firstTieBreak;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    } else {
      // Dark mode: prefer vibrant medium-saturated color for luminous root card
      const lumPref = 1 - Math.abs(hsl.l - 46) / 50;
      const firstTieBreak = idx === 0 ? 0.03 : 0;
      const score = satScore * 0.55 + lumPref * 0.42 + firstTieBreak;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    }
  });

  return bestIdx;
}

function expandToMinimumBranches(seedColors: string[], minCount = 6): string[] {
  const result = [...seedColors];
  if (result.length === 0) {
    return ['#4F46E5', '#E11D48', '#D97706', '#059669', '#0284C7', '#7C3AED'];
  }

  const hueOffsets = [38, -42, 148, 212, 86, -110];
  let step = 0;
  while (result.length < minCount && step < 18) {
    const baseHex = seedColors[step % seedColors.length];
    const baseHsl = hexToHsl(baseHex);
    const nextH = (baseHsl.h + hueOffsets[step % hueOffsets.length] + 360) % 360;
    const nextS = clamp(baseHsl.s < 18 ? 48 : baseHsl.s + (step % 2 === 0 ? 6 : -6), 28, 78);
    const nextL = clamp(baseHsl.l, 32, 62);
    const candidate = hslToHex(nextH, nextS, nextL);
    if (!result.includes(candidate)) {
      result.push(candidate);
    }
    step += 1;
  }

  return result;
}

/**
 * 依據使用者提供的一組色票與「淺色／深色基底」設定，自動推導完整 10-Token MindMapTheme（含 WCAG 2.1 對比保護）。
 */
export function deriveThemeFromPalette(options: DeriveThemeOptions): MindMapTheme {
  const protectContrast = options.protectContrast ?? true;
  const variant: ThemeVariantMode = options.variant ?? 'balanced';
  const sanitized = options.palette
    .map((c) => normalizeHex(c))
    .filter((c): c is string => Boolean(c));
  const uniquePalette = Array.from(new Set(sanitized)).slice(0, 12);
  const rawSourcePalette =
    uniquePalette.length > 0 ? uniquePalette : [...CURATED_PALETTES[0].colors];
  const workingPalette =
    variant === 'reversed' ? [...rawSourcePalette].reverse() : rawSourcePalette;

  const autoAnchorIdx =
    variant === 'vibrant'
      ? workingPalette.reduce((best, hex, idx) => {
          const h = hexToHsl(hex);
          const bestH = hexToHsl(workingPalette[best]);
          return h.s > bestH.s ? idx : best;
        }, 0)
      : variant === 'reversed' && workingPalette.length > 1
        ? 1 % workingPalette.length
        : selectAnchorIndex(workingPalette, options.isDark);

  const chosenAnchorIdx =
    typeof options.anchorIndex === 'number' &&
    options.anchorIndex >= 0 &&
    options.anchorIndex < workingPalette.length
      ? options.anchorIndex
      : autoAnchorIdx;

  const anchorHex = workingPalette[chosenAnchorIdx];
  const anchorHsl = hexToHsl(anchorHex);
  const baseHue = anchorHsl.h;
  const baseSat = clamp(anchorHsl.s, 0, 100);

  let canvasBg: string;
  let canvasDotColor: string;
  let rootBg: string;
  let rootText: string;
  let rootBorder: string;
  let nodeBg: string;
  let nodeText: string;
  let nodeSubText: string;
  let nodeBorder: string;

  if (!options.isDark) {
    // ── Light Base Theme ───────────────────────────────────────────
    const canvasSat =
      variant === 'contrast'
        ? 2
        : variant === 'soft'
          ? clamp(baseSat * 0.28, 8, 18)
          : variant === 'vibrant'
            ? clamp(baseSat * 0.5, 8, 28)
            : clamp(baseSat * 0.36, 4, 20);
    const canvasL = variant === 'contrast' ? 99.2 : variant === 'soft' ? 95.8 : 97.2;

    canvasBg = hslToHex(baseHue, canvasSat, canvasL);
    canvasDotColor = hexToRgba(hslToHex(baseHue, clamp(baseSat * 0.32, 6, 18), 54), 0.28);
    nodeBg =
      variant === 'contrast'
        ? '#FFFFFF'
        : variant === 'soft'
          ? hslToHex(baseHue, clamp(baseSat * 0.22, 6, 16), 98.8)
          : baseSat < 10
            ? '#FFFFFF'
            : hslToHex(baseHue, clamp(baseSat * 0.2, 3, 14), 99.6);
    nodeText = hslToHex(
      baseHue,
      variant === 'contrast' ? 14 : clamp(baseSat * 0.42, 10, 24),
      variant === 'contrast' ? 7 : 11.5
    );
    nodeSubText = hslToHex(baseHue, clamp(baseSat * 0.3, 8, 18), variant === 'contrast' ? 36 : 42);
    nodeBorder = hslToHex(
      baseHue,
      clamp(baseSat * 0.3, 8, 18),
      variant === 'contrast' ? 78 : variant === 'soft' ? 84 : 86.5
    );

    // Root background tailored by variant
    if (variant === 'vibrant') {
      rootBg = hslToHex(anchorHsl.h, clamp(anchorHsl.s + 16, 48, 88), clamp(anchorHsl.l, 30, 44));
    } else if (variant === 'soft') {
      rootBg = hslToHex(anchorHsl.h, clamp(anchorHsl.s * 0.65, 16, 42), clamp(anchorHsl.l, 26, 36));
    } else if (variant === 'contrast') {
      rootBg = hslToHex(anchorHsl.h, clamp(anchorHsl.s + 10, 28, 76), 16);
    } else if (anchorHsl.l > 44 && protectContrast) {
      rootBg = hslToHex(anchorHsl.h, clamp(anchorHsl.s, 22, 72), 26);
    } else if (anchorHsl.l < 8) {
      rootBg = hslToHex(anchorHsl.h, anchorHsl.s, 12);
    } else {
      rootBg = anchorHex;
    }

    rootText = pickBestTextColor(rootBg, '#FFFFFF', '#0F172A');
    if (protectContrast && getContrastRatio(rootText, rootBg) < 4.5) {
      rootBg = ensureMinContrast(rootBg, '#FFFFFF', 4.6, 'darker');
      rootText = '#FFFFFF';
    }

    const finalRootHsl = hexToHsl(rootBg);
    rootBorder = hslToHex(finalRootHsl.h, finalRootHsl.s, clamp(finalRootHsl.l - 9, 6, 90));

    if (protectContrast) {
      nodeText = ensureMinContrast(nodeText, nodeBg, 7.0, 'darker');
      nodeSubText = ensureMinContrast(nodeSubText, nodeBg, 4.6, 'darker');
    }
  } else {
    // ── Dark Base Theme ────────────────────────────────────────────
    const darkCanvasSat =
      variant === 'contrast'
        ? 14
        : variant === 'soft'
          ? clamp(baseSat * 0.35, 10, 22)
          : variant === 'vibrant'
            ? clamp(baseSat * 0.8, 22, 46)
            : clamp(baseSat * 0.65, 16, 36);
    const darkCanvasL = variant === 'contrast' ? 5.5 : variant === 'soft' ? 11.5 : 8.5;

    canvasBg = hslToHex(baseHue, darkCanvasSat, darkCanvasL);
    canvasDotColor = hexToRgba(hslToHex(baseHue, clamp(baseSat * 0.45, 10, 24), 66), 0.18);
    nodeBg = hslToHex(
      baseHue,
      variant === 'soft' ? clamp(baseSat * 0.35, 10, 22) : clamp(baseSat * 0.58, 14, 32),
      variant === 'contrast' ? 11.5 : variant === 'soft' ? 17 : 14.5
    );
    nodeBorder = hslToHex(
      baseHue,
      clamp(baseSat * 0.5, 12, 28),
      variant === 'contrast' ? 32 : 25.5
    );
    nodeText = hslToHex(baseHue, clamp(baseSat * 0.25, 6, 18), variant === 'contrast' ? 98 : 95);
    nodeSubText = hslToHex(baseHue, clamp(baseSat * 0.3, 8, 20), 66);

    const rootL =
      variant === 'vibrant'
        ? 48
        : variant === 'soft'
          ? 38
          : variant === 'contrast'
            ? 52
            : clamp(anchorHsl.l < 30 ? 40 : anchorHsl.l > 58 ? 46 : anchorHsl.l, 34, 52);
    const rootS =
      variant === 'soft'
        ? clamp(anchorHsl.s * 0.68, 20, 48)
        : variant === 'vibrant' || variant === 'contrast'
          ? clamp(anchorHsl.s + 16, 56, 92)
          : anchorHsl.s < 12
            ? anchorHsl.s
            : clamp(anchorHsl.s, 42, 82);
    rootBg = hslToHex(anchorHsl.h, rootS, rootL);
    rootText = pickBestTextColor(rootBg, '#FFFFFF', '#0B1120');

    if (protectContrast && getContrastRatio(rootText, rootBg) < 4.5) {
      const targetText = rootText === '#FFFFFF' ? '#FFFFFF' : '#0B1120';
      rootBg = ensureMinContrast(
        rootBg,
        targetText,
        4.6,
        targetText === '#FFFFFF' ? 'darker' : 'lighter'
      );
    }

    const finalRootHsl = hexToHsl(rootBg);
    rootBorder = hslToHex(
      finalRootHsl.h,
      clamp(finalRootHsl.s + 6, 0, 92),
      clamp(finalRootHsl.l + 12, 18, 76)
    );

    if (protectContrast) {
      nodeText = ensureMinContrast(nodeText, nodeBg, 7.0, 'lighter');
      nodeSubText = ensureMinContrast(nodeSubText, nodeBg, 4.6, 'lighter');
    }
  }

  // ── Branch Colors (6..8 vibrant harmonious colors) ───────────────
  const nonAnchorColors = workingPalette.filter((_, idx) => idx !== chosenAnchorIdx);
  const rawBranchSeed =
    nonAnchorColors.length >= 6
      ? nonAnchorColors.slice(0, 8)
      : [...nonAnchorColors, anchorHex];
  const expandedBranches = expandToMinimumBranches(rawBranchSeed, 6);

  const styledBranches = expandedBranches.map((hex) => {
    if (variant === 'balanced' || variant === 'reversed') return hex;
    const h = hexToHsl(hex);
    if (variant === 'vibrant') {
      return hslToHex(h.h, clamp(h.s + 18, 45, 92), options.isDark ? clamp(h.l + 8, 52, 72) : clamp(h.l, 34, 52));
    }
    if (variant === 'soft') {
      return hslToHex(h.h, clamp(h.s * 0.65, 18, 46), options.isDark ? clamp(h.l + 10, 56, 70) : clamp(h.l, 38, 50));
    }
    // 'contrast'
    return hslToHex(h.h, clamp(h.s + 14, 50, 90), options.isDark ? clamp(h.l + 16, 62, 78) : clamp(h.l - 10, 24, 42));
  });

  const minBranchContrast =
    variant === 'contrast'
      ? options.isDark
        ? 5.0
        : 4.5
      : options.isDark
        ? 3.8
        : 3.05;

  const branchColors = styledBranches.map((hex) => {
    if (!protectContrast) return hex;
    return ensureMinContrast(
      hex,
      canvasBg,
      minBranchContrast,
      options.isDark ? 'lighter' : 'darker'
    );
  });

  // ── Selection Ring (high-saturation, high-contrast accent) ───────
  let ringCandidate = branchColors[0] ?? rootBg;
  if (variant === 'contrast' && branchColors.length > 1) {
    ringCandidate = branchColors[branchColors.length - 1];
  } else {
    let bestRingScore = -Infinity;
    for (const c of branchColors) {
      const h = hexToHsl(c);
      const contrastCanvas = getContrastRatio(c, canvasBg);
      const score = (h.s / 100) * 0.65 + Math.min(contrastCanvas / 7, 1) * 0.35;
      if (score > bestRingScore) {
        bestRingScore = score;
        ringCandidate = c;
      }
    }
  }
  const selectionRing = protectContrast
    ? ensureMinContrast(
        ringCandidate,
        canvasBg,
        options.isDark ? 4.5 : 3.5,
        options.isDark ? 'lighter' : 'darker'
      )
    : ringCandidate;

  const canvasHsl = hexToHsl(canvasBg);
  const uiAccent = selectionRing;
  const uiSurface = options.isDark
    ? hslToHex(canvasHsl.h, clamp(canvasHsl.s * 0.45, 10, 26), 13)
    : hslToHex(canvasHsl.h, clamp(canvasHsl.s * 0.35, 4, 18), 99);
  const uiSurfaceTint = canvasBg;

  const now = Date.now();
  return {
    id: options.id || `custom-${now.toString(36)}`,
    name:
      options.name?.trim() ||
      t(options.isDark ? 'theme.default.customDark' : 'theme.default.customLight'),
    isDark: options.isDark,
    canvasBg,
    canvasDotColor,
    rootBg,
    rootText,
    rootBorder,
    branchColors,
    nodeBg,
    nodeText,
    nodeSubText,
    nodeBorder,
    selectionRing,
    uiAccent,
    uiSurface,
    uiSurfaceTint,
    isCustom: true,
    sourcePalette: rawSourcePalette,
    createdAt: now,
    updatedAt: now,
  };
}

export type ContrastGrade = 'AAA' | 'AA' | 'LOW';

export interface ContrastCheckItem {
  key: string;
  label: string;
  ratio: number;
  minRequired: number;
  grade: ContrastGrade;
  passed: boolean;
}

export interface ThemeContrastReport {
  items: ContrastCheckItem[];
  overallPass: boolean;
  minBranchRatio: number;
  avgBranchRatio: number;
}

function gradeContrast(ratio: number, isUiComponent = false): ContrastGrade {
  if (isUiComponent) {
    if (ratio >= 4.5) return 'AAA';
    if (ratio >= 3.0) return 'AA';
    return 'LOW';
  }
  if (ratio >= 7.0) return 'AAA';
  if (ratio >= 4.5) return 'AA';
  return 'LOW';
}

export function evaluateThemeContrast(
  theme: MindMapTheme,
  locale: ResolvedLocale = getActiveLocale()
): ThemeContrastReport {
  const rootRatio = getContrastRatio(theme.rootText, theme.rootBg);
  const nodeRatio = getContrastRatio(theme.nodeText, theme.nodeBg);
  const subRatio = getContrastRatio(theme.nodeSubText, theme.nodeBg);
  const ringRatio = getContrastRatio(theme.selectionRing, theme.canvasBg);
  const branchRatios = (theme.branchColors.length > 0 ? theme.branchColors : ['#4F46E5']).map((c) =>
    getContrastRatio(c, theme.canvasBg)
  );
  const minBranchRatio = Math.min(...branchRatios);
  const avgBranchRatio = branchRatios.reduce((acc, v) => acc + v, 0) / branchRatios.length;

  const items: ContrastCheckItem[] = [
    {
      key: 'rootText',
      label: t('theme.contrast.rootText', undefined, locale),
      ratio: rootRatio,
      minRequired: 4.5,
      grade: gradeContrast(rootRatio, false),
      passed: rootRatio >= 4.5,
    },
    {
      key: 'nodeText',
      label: t('theme.contrast.nodeText', undefined, locale),
      ratio: nodeRatio,
      minRequired: 4.5,
      grade: gradeContrast(nodeRatio, false),
      passed: nodeRatio >= 4.5,
    },
    {
      key: 'subText',
      label: t('theme.contrast.subText', undefined, locale),
      ratio: subRatio,
      minRequired: 4.5,
      grade: gradeContrast(subRatio, false),
      passed: subRatio >= 4.5,
    },
    {
      key: 'branches',
      label: t('theme.contrast.branches', undefined, locale),
      ratio: minBranchRatio,
      minRequired: 3.0,
      grade: gradeContrast(minBranchRatio, true),
      passed: minBranchRatio >= 3.0,
    },
    {
      key: 'selectionRing',
      label: t('theme.contrast.selectionRing', undefined, locale),
      ratio: ringRatio,
      minRequired: 3.0,
      grade: gradeContrast(ringRatio, true),
      passed: ringRatio >= 3.0,
    },
  ];

  return {
    items,
    overallPass: items.every((i) => i.passed),
    minBranchRatio,
    avgBranchRatio,
  };
}

/**
 * 一鍵修復手動微調後可能低於 WCAG 標準的字色／分支／聚焦框對比度。
 */
export function repairThemeContrast(theme: MindMapTheme): MindMapTheme {
  const dir = theme.isDark ? 'lighter' : 'darker';
  let nextRootBg = normalizeHex(theme.rootBg) ?? theme.rootBg;
  let nextRootText = pickBestTextColor(nextRootBg, '#FFFFFF', '#0F172A');
  if (getContrastRatio(nextRootText, nextRootBg) < 4.5) {
    nextRootBg = ensureMinContrast(nextRootBg, '#FFFFFF', 4.6, 'darker');
    nextRootText = '#FFFFFF';
  }

  const nextNodeBg = normalizeHex(theme.nodeBg) ?? theme.nodeBg;
  const nextCanvasBg = normalizeHex(theme.canvasBg) ?? theme.canvasBg;
  const nextNodeText = ensureMinContrast(theme.nodeText, nextNodeBg, 7.0, dir);
  const nextNodeSubText = ensureMinContrast(theme.nodeSubText, nextNodeBg, 4.6, dir);
  const nextBranchColors = theme.branchColors.map((c) =>
    ensureMinContrast(c, nextCanvasBg, theme.isDark ? 3.5 : 3.05, dir)
  );
  const nextSelectionRing = ensureMinContrast(
    theme.selectionRing,
    nextCanvasBg,
    theme.isDark ? 4.5 : 3.5,
    dir
  );

  return {
    ...theme,
    rootBg: nextRootBg,
    rootText: nextRootText,
    nodeText: nextNodeText,
    nodeSubText: nextNodeSubText,
    branchColors: nextBranchColors,
    selectionRing: nextSelectionRing,
    updatedAt: Date.now(),
  };
}

export interface ThemeExportEnvelope {
  format: 'jotbrink-custom-themes';
  version: 1;
  exportedAt: string;
  themes: MindMapTheme[];
}

export function exportThemesToJson(themes: MindMapTheme[]): string {
  const payload: ThemeExportEnvelope = {
    format: 'jotbrink-custom-themes',
    version: 1,
    exportedAt: new Date().toISOString(),
    themes,
  };
  return JSON.stringify(payload, null, 2) + '\n';
}
