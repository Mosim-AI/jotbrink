import {
  ensureMinContrast,
  hexToHsl,
  hexToRgba,
  hslToHex,
  normalizeHex,
} from './themeGenerator';
import type { MindMapTheme } from './types';

export interface UiChromeCssVars {
  /** All CSS custom properties to apply onto document.documentElement */
  vars: Record<string, string>;
  /** Resolved solid accent color (guaranteed >= 4.5:1 against white text) */
  accentHex: string;
  /** Resolved main chrome panel surface hex */
  surfaceHex: string;
  /** Meta theme-color value for standalone App titlebar & Android PWA status bar */
  metaThemeColor: string;
}

const ACCENT_STEPS: Array<{ step: number; l: number; sMul: number }> = [
  { step: 50, l: 96, sMul: 0.72 },
  { step: 100, l: 92, sMul: 0.8 },
  { step: 200, l: 85, sMul: 0.86 },
  { step: 300, l: 75, sMul: 0.92 },
  { step: 400, l: 64, sMul: 0.98 },
  { step: 500, l: 54, sMul: 1.0 },
  { step: 600, l: 46, sMul: 1.0 },
  { step: 700, l: 38, sMul: 0.96 },
  { step: 800, l: 31, sMul: 0.9 },
  { step: 900, l: 24, sMul: 0.84 },
  { step: 950, l: 15, sMul: 0.78 },
];

const NEUTRAL_STEPS: Array<{ step: number; l: number; maxSat: number }> = [
  { step: 50, l: 98, maxSat: 16 },
  { step: 100, l: 95.5, maxSat: 16 },
  { step: 200, l: 90.5, maxSat: 15 },
  { step: 300, l: 83, maxSat: 14 },
  { step: 400, l: 65, maxSat: 14 },
  { step: 500, l: 49, maxSat: 15 },
  { step: 600, l: 39, maxSat: 16 },
  { step: 700, l: 31, maxSat: 18 },
  { step: 800, l: 21, maxSat: 20 },
  { step: 900, l: 14, maxSat: 22 },
  { step: 950, l: 9, maxSat: 24 },
];

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function buildAccentScale(baseHex: string): Record<number, string> {
  const clean = normalizeHex(baseHex) ?? '#4F46E5';
  const hsl = hexToHsl(clean);
  const satBase = hsl.s < 6 ? hsl.s : clamp(hsl.s, 36, 92);

  const scale: Record<number, string> = {};
  for (const { step, l, sMul } of ACCENT_STEPS) {
    scale[step] = hslToHex(hsl.h, clamp(satBase * sMul, 0, 95), l);
  }

  // Ensure primary button background (600) ALWAYS achieves WCAG AA >= 4.5:1 with white text
  scale[600] = ensureMinContrast(scale[600], '#FFFFFF', 4.5, 'darker');
  scale[700] = ensureMinContrast(scale[700], '#FFFFFF', 5.8, 'darker');
  return scale;
}

function buildNeutralScale(tintHex: string, isDark: boolean): Record<number, string> {
  const clean = normalizeHex(tintHex) ?? (isDark ? '#0B1120' : '#F8FAFC');
  const hsl = hexToHsl(clean);
  // Keep subtle natural saturation proportional to seed tint so warm/forest/ocean themes feel cohesive without muddiness
  const baseSat = hsl.s < 4 ? 4 : clamp(hsl.s * 0.42, 6, 22);

  const scale: Record<number, string> = {};
  for (const { step, l, maxSat } of NEUTRAL_STEPS) {
    scale[step] = hslToHex(hsl.h, Math.min(baseSat, maxSat), l);
  }
  return scale;
}

/**
 * 依據作用中的 MindMapTheme 推導完整的全介面 CSS 變數（Tailwind v4 --color-indigo-* / --color-slate-* 與語意表面色）。
 * 嚴格保護白字高對比與系統紅／綠／黃語意警示色。
 */
export function computeUiChromeCssVars(theme: MindMapTheme): UiChromeCssVars {
  const accentSeed =
    normalizeHex(theme.uiAccent ?? '') ??
    normalizeHex(theme.selectionRing) ??
    normalizeHex(theme.branchColors[0] ?? '') ??
    '#4F46E5';

  const neutralSeed =
    normalizeHex(theme.uiSurfaceTint ?? '') ??
    normalizeHex(theme.canvasBg) ??
    (theme.isDark ? '#0B1120' : '#F8FAFC');

  const accentScale = buildAccentScale(accentSeed);
  const neutralScale = buildNeutralScale(neutralSeed, theme.isDark);

  // Resolve primary chrome surface (top toolbar, sidebars, inspector, modals)
  let surfaceHex = normalizeHex(theme.uiSurface ?? '');
  if (!surfaceHex) {
    if (theme.isDark) {
      const canvasHsl = hexToHsl(normalizeHex(theme.canvasBg) ?? '#0B1120');
      surfaceHex = hslToHex(
        canvasHsl.h,
        clamp(canvasHsl.s * 0.65, 10, 28),
        clamp(canvasHsl.l + 4, 10, 17)
      );
    } else {
      const nodeHsl = hexToHsl(normalizeHex(theme.nodeBg) ?? '#FFFFFF');
      const canvasHsl = hexToHsl(normalizeHex(theme.canvasBg) ?? '#F8FAFC');
      // Blend gentle canvas warmth into light chrome surface while preserving bright airy legibility
      const h = canvasHsl.s > 6 ? canvasHsl.h : nodeHsl.h;
      const s = canvasHsl.s > 6 ? clamp(canvasHsl.s * 0.45, 4, 24) : clamp(nodeHsl.s * 0.5, 0, 14);
      surfaceHex = hslToHex(h, s, 99);
    }
  }

  const vars: Record<string, string> = {};
  for (const { step } of ACCENT_STEPS) {
    vars[`--color-indigo-${step}`] = accentScale[step];
  }
  for (const { step } of NEUTRAL_STEPS) {
    vars[`--color-slate-${step}`] = neutralScale[step];
  }

  const activeAccent = theme.isDark ? accentScale[400] : accentScale[600];
  vars['--mf-ui-surface'] = surfaceHex;
  vars['--mf-ui-surface-glass'] = hexToRgba(surfaceHex, theme.isDark ? 0.94 : 0.94);
  vars['--mf-ui-accent'] = activeAccent;
  vars['--mf-ui-accent-soft'] = hexToRgba(accentScale[500], theme.isDark ? 0.16 : 0.1);
  vars['--mf-ui-border'] = theme.isDark ? neutralScale[800] : neutralScale[200];

  return {
    vars,
    accentHex: accentScale[600],
    surfaceHex,
    metaThemeColor: theme.isDark ? surfaceHex : accentScale[600],
  };
}

export const UI_CHROME_VAR_KEYS: string[] = [
  ...ACCENT_STEPS.map(({ step }) => `--color-indigo-${step}`),
  ...NEUTRAL_STEPS.map(({ step }) => `--color-slate-${step}`),
  '--mf-ui-surface',
  '--mf-ui-surface-glass',
  '--mf-ui-accent',
  '--mf-ui-accent-soft',
  '--mf-ui-border',
];

export function applyUiChromeThemeToDocument(theme: MindMapTheme): UiChromeCssVars {
  const computed = computeUiChromeCssVars(theme);
  if (typeof document === 'undefined') return computed;

  const root = document.documentElement;
  for (const [key, val] of Object.entries(computed.vars)) {
    root.style.setProperty(key, val);
  }
  root.setAttribute('data-mf-theme-mode', theme.isDark ? 'dark' : 'light');
  root.setAttribute('data-mf-theme-id', theme.id);

  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) {
    meta.content = computed.metaThemeColor;
  }

  return computed;
}

export function resetUiChromeThemeOnDocument(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  for (const key of UI_CHROME_VAR_KEYS) {
    root.style.removeProperty(key);
  }
  root.removeAttribute('data-mf-theme-mode');
  root.removeAttribute('data-mf-theme-id');
}
