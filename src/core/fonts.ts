import type { CustomFontFormat, CustomFontRecord, GlobalSettings } from './types';

export interface BuiltinFontPreset {
  id: string;
  labelKey:
    | 'settings.fonts.preset.default'
    | 'settings.fonts.preset.cleanCjk'
    | 'settings.fonts.preset.editorialSerif'
    | 'settings.fonts.preset.kaiCalligraphy'
    | 'settings.fonts.preset.softRounded'
    | 'settings.fonts.preset.monoCode'
    | 'settings.fonts.preset.handwritten';
  descKey:
    | 'settings.fonts.preset.defaultDesc'
    | 'settings.fonts.preset.cleanCjkDesc'
    | 'settings.fonts.preset.editorialSerifDesc'
    | 'settings.fonts.preset.kaiCalligraphyDesc'
    | 'settings.fonts.preset.softRoundedDesc'
    | 'settings.fonts.preset.monoCodeDesc'
    | 'settings.fonts.preset.handwrittenDesc';
  sampleTag: string;
  cssStack: string;
}

export const DEFAULT_FONT_PREFERENCE = 'preset:default';
export const MAX_CUSTOM_FONT_BYTES = 25 * 1024 * 1024; // 25 MB (supports full CJK .ttf/.otf files)

const DEFAULT_FALLBACK_STACK =
  "'Inter', 'Noto Sans TC', 'Microsoft JhengHei', 'PingFang TC', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

export const BUILTIN_FONT_PRESETS: readonly BuiltinFontPreset[] = [
  {
    id: 'default',
    labelKey: 'settings.fonts.preset.default',
    descKey: 'settings.fonts.preset.defaultDesc',
    sampleTag: 'Aa 永',
    cssStack: DEFAULT_FALLBACK_STACK,
  },
  {
    id: 'clean-cjk',
    labelKey: 'settings.fonts.preset.cleanCjk',
    descKey: 'settings.fonts.preset.cleanCjkDesc',
    sampleTag: '黑體',
    cssStack:
      "'Noto Sans TC', 'Noto Sans SC', 'PingFang TC', 'Microsoft JhengHei', 'Hiragino Sans', 'Inter', sans-serif",
  },
  {
    id: 'editorial-serif',
    labelKey: 'settings.fonts.preset.editorialSerif',
    descKey: 'settings.fonts.preset.editorialSerifDesc',
    sampleTag: '明體',
    cssStack:
      "'Noto Serif TC', 'Source Han Serif TC', 'Songti TC', 'PMingLiU', 'MingLiU', 'Georgia', 'Times New Roman', serif",
  },
  {
    id: 'kai-calligraphy',
    labelKey: 'settings.fonts.preset.kaiCalligraphy',
    descKey: 'settings.fonts.preset.kaiCalligraphyDesc',
    sampleTag: '楷書',
    cssStack: "'DFKai-SB', 'BiauKai', 'Kaiti TC', 'KaiTi', 'STKaiti', 'Noto Serif TC', serif",
  },
  {
    id: 'soft-rounded',
    labelKey: 'settings.fonts.preset.softRounded',
    descKey: 'settings.fonts.preset.softRoundedDesc',
    sampleTag: '圓體',
    cssStack:
      "'GenJyuuGothic', 'Yuanti TC', 'Hiragino Maru Gothic ProN', 'Microsoft JhengHei UI', 'Nunito', ui-rounded, sans-serif",
  },
  {
    id: 'mono-code',
    labelKey: 'settings.fonts.preset.monoCode',
    descKey: 'settings.fonts.preset.monoCodeDesc',
    sampleTag: '</>',
    cssStack:
      "'JetBrains Mono', 'Fira Code', 'Cascadia Code', ui-monospace, SFMono-Regular, Menlo, Consolas, 'Noto Sans TC', monospace",
  },
  {
    id: 'handwritten',
    labelKey: 'settings.fonts.preset.handwritten',
    descKey: 'settings.fonts.preset.handwrittenDesc',
    sampleTag: '手寫',
    cssStack: "'Segoe Print', 'Comic Neue', 'Bradley Hand', 'DFKai-SB', 'Kaiti TC', 'Noto Sans TC', cursive, sans-serif",
  },
];

export interface ParsedFontPreference {
  kind: 'preset' | 'system' | 'custom';
  value: string;
}

export function normalizeFontPreference(raw?: string | null): string {
  if (typeof raw !== 'string') return DEFAULT_FONT_PREFERENCE;
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_FONT_PREFERENCE;
  if (trimmed.startsWith('preset:')) {
    const id = trimmed.slice('preset:'.length).trim();
    return BUILTIN_FONT_PRESETS.some((p) => p.id === id) ? `preset:${id}` : DEFAULT_FONT_PREFERENCE;
  }
  if (trimmed.startsWith('system:')) {
    const family = trimmed.slice('system:'.length).trim().slice(0, 120);
    return family ? `system:${family}` : DEFAULT_FONT_PREFERENCE;
  }
  if (trimmed.startsWith('custom:')) {
    const id = trimmed.slice('custom:'.length).trim().slice(0, 80);
    return id ? `custom:${id}` : DEFAULT_FONT_PREFERENCE;
  }
  // Backward-compatible bare preset id
  if (BUILTIN_FONT_PRESETS.some((p) => p.id === trimmed)) {
    return `preset:${trimmed}`;
  }
  return DEFAULT_FONT_PREFERENCE;
}

export function parseFontPreference(raw?: string | null): ParsedFontPreference {
  const normalized = normalizeFontPreference(raw);
  if (normalized.startsWith('system:')) {
    return { kind: 'system', value: normalized.slice('system:'.length) };
  }
  if (normalized.startsWith('custom:')) {
    return { kind: 'custom', value: normalized.slice('custom:'.length) };
  }
  return { kind: 'preset', value: normalized.slice('preset:'.length) };
}

export function isDefaultFontPreference(raw?: string | null): boolean {
  return normalizeFontPreference(raw) === DEFAULT_FONT_PREFERENCE;
}

export function quoteCssFontFamily(name: string): string {
  const safe = name.replace(/["'\\\r\n;{}<>]/g, '').trim();
  if (!safe) return '';
  return `'${safe}'`;
}

export function resolveActiveFontStack(
  settings?: Pick<GlobalSettings, 'fontPreference' | 'fontCustomFamilyName'> | null,
  customFonts: readonly CustomFontRecord[] = []
): string {
  const parsed = parseFontPreference(settings?.fontPreference);
  if (parsed.kind === 'preset') {
    const preset = BUILTIN_FONT_PRESETS.find((p) => p.id === parsed.value);
    return preset?.cssStack ?? DEFAULT_FALLBACK_STACK;
  }
  if (parsed.kind === 'system') {
    const quoted = quoteCssFontFamily(parsed.value);
    return quoted ? `${quoted}, ${DEFAULT_FALLBACK_STACK}` : DEFAULT_FALLBACK_STACK;
  }
  // Custom uploaded font
  const matched = customFonts.find((f) => f.id === parsed.value);
  const familyName = matched?.family || settings?.fontCustomFamilyName || '';
  const quoted = quoteCssFontFamily(familyName);
  return quoted ? `${quoted}, ${DEFAULT_FALLBACK_STACK}` : DEFAULT_FALLBACK_STACK;
}

export function getCssFontFormatHint(format: CustomFontFormat): string {
  switch (format) {
    case 'woff2':
      return 'woff2';
    case 'woff':
      return 'woff';
    case 'otf':
      return 'opentype';
    case 'ttf':
    default:
      return 'truetype';
  }
}

export function getFontMimeType(format: CustomFontFormat): string {
  switch (format) {
    case 'woff2':
      return 'font/woff2';
    case 'woff':
      return 'font/woff';
    case 'otf':
      return 'font/otf';
    case 'ttf':
    default:
      return 'font/ttf';
  }
}

export function detectFontFormatFromFilename(filename: string): CustomFontFormat | null {
  const ext = filename.trim().toLowerCase().split('.').pop();
  if (ext === 'woff2') return 'woff2';
  if (ext === 'woff') return 'woff';
  if (ext === 'ttf') return 'ttf';
  if (ext === 'otf') return 'otf';
  return null;
}

/**
 * Validates raw font bytes against standard SFNT / WOFF / WOFF2 binary magic headers
 * to prevent uploading non-font files to `~/.jotbrink/fonts/`.
 */
export function validateFontBinaryMagic(bytes: Uint8Array, format: CustomFontFormat): boolean {
  if (!bytes || bytes.length < 12) return false;
  const b0 = bytes[0];
  const b1 = bytes[1];
  const b2 = bytes[2];
  const b3 = bytes[3];
  const tag = String.fromCharCode(b0, b1, b2, b3);

  if (format === 'woff2') return tag === 'wOF2';
  if (format === 'woff') return tag === 'wOFF';
  if (format === 'otf') {
    return tag === 'OTTO' || (b0 === 0x00 && b1 === 0x01 && b2 === 0x00 && b3 === 0x00) || tag === 'ttcf';
  }
  // ttf
  return (
    (b0 === 0x00 && b1 === 0x01 && b2 === 0x00 && b3 === 0x00) ||
    tag === 'true' ||
    tag === 'typ1' ||
    tag === 'ttcf' ||
    tag === 'OTTO'
  );
}

export function deriveFontDisplayName(filename: string): string {
  const base = filename
    .trim()
    .replace(/^.*[\\/]/, '')
    .replace(/\.(woff2|woff|ttf|otf)$/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (base || 'Custom Font').slice(0, 64);
}

export function formatFontSizeBytes(sizeBytes: number): string {
  if (sizeBytes >= 1024 * 1024) {
    return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(sizeBytes / 1024))} KB`;
}

export function buildCustomFontsCss(customFonts: readonly CustomFontRecord[]): string {
  if (customFonts.length === 0) return '';
  return customFonts
    .map((f) => {
      const safeFamily = f.family.replace(/['"\\]/g, '');
      const safeUrl = f.url.replace(/['"\\]/g, '');
      const fmt = getCssFontFormatHint(f.format);
      return `@font-face {\n  font-family: '${safeFamily}';\n  src: url('${safeUrl}') format('${fmt}');\n  font-display: swap;\n}`;
    })
    .join('\n');
}

const CUSTOM_FONTS_STYLE_ID = 'jotbrink-custom-fonts-style';

export function applyFontToDocument(
  settings?: Pick<GlobalSettings, 'fontPreference' | 'fontCustomFamilyName'> | null,
  customFonts: readonly CustomFontRecord[] = []
): string {
  const stack = resolveActiveFontStack(settings, customFonts);
  if (typeof document === 'undefined') return stack;

  // Inject / update @font-face declarations for uploaded fonts
  let styleEl = document.getElementById(CUSTOM_FONTS_STYLE_ID) as HTMLStyleElement | null;
  const cssText = buildCustomFontsCss(customFonts);
  if (cssText) {
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = CUSTOM_FONTS_STYLE_ID;
      document.head.appendChild(styleEl);
    }
    if (styleEl.textContent !== cssText) {
      styleEl.textContent = cssText;
    }
  } else if (styleEl) {
    styleEl.textContent = '';
  }

  const root = document.documentElement;
  root.style.setProperty('--jb-app-font', stack);
  if (isDefaultFontPreference(settings?.fontPreference)) {
    delete root.dataset.customFont;
  } else {
    root.dataset.customFont = 'true';
  }
  return stack;
}

interface LocalFontDataLike {
  family?: string;
  fullName?: string;
}

export function isLocalFontAccessSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { queryLocalFonts?: unknown }).queryLocalFonts === 'function'
  );
}

export async function queryLocalSystemFonts(): Promise<{
  supported: boolean;
  denied?: boolean;
  families: string[];
}> {
  if (!isLocalFontAccessSupported()) {
    return { supported: false, families: [] };
  }
  try {
    const queryFn = (window as unknown as { queryLocalFonts: () => Promise<LocalFontDataLike[]> })
      .queryLocalFonts;
    const list = await queryFn();
    const seen = new Set<string>();
    for (const item of list) {
      const fam = typeof item?.family === 'string' ? item.family.trim() : '';
      if (fam) seen.add(fam);
    }
    const families = Array.from(seen).sort((a, b) => a.localeCompare(b));
    return { supported: true, families };
  } catch (err) {
    const isPermissionErr =
      err instanceof DOMException &&
      (err.name === 'NotAllowedError' || err.name === 'SecurityError');
    return { supported: true, denied: isPermissionErr, families: [] };
  }
}
