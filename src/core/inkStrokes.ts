import { getActiveLocale, type ResolvedLocale } from '../i18n/core';
import { t, type TranslationKey } from '../i18n/messages';
import type { InkArrowMode, InkLayerItem, Sheet, StrokeItem, StrokePoint, StrokeToolKind } from './types';

export interface InkColorPreset {
  name: string;
  hex: string;
}

export const PEN_COLORS: InkColorPreset[] = [
  { name: '硃砂紅', hex: '#EF4444' },
  { name: '亮鈷藍', hex: '#2563EB' },
  { name: '翡翠綠', hex: '#10B981' },
  { name: '琥珀橘', hex: '#F59E0B' },
  { name: '電光紫', hex: '#8B5CF6' },
  { name: '炭墨黑', hex: '#1E293B' },
];

export const PEN_COLORS_DARK: InkColorPreset[] = [
  { name: '亮珊瑚紅', hex: '#FB7185' },
  { name: '天際藍', hex: '#38BDF8' },
  { name: '薄荷綠', hex: '#34D399' },
  { name: '金琥珀', hex: '#FBBF24' },
  { name: '薰衣草紫', hex: '#C084FC' },
  { name: '純粹白', hex: '#F8FAFC' },
];

export const HIGHLIGHTER_COLORS: InkColorPreset[] = [
  { name: '螢光黃', hex: '#FACC15' },
  { name: '螢光粉', hex: '#FB7185' },
  { name: '螢光青', hex: '#38BDF8' },
  { name: '螢光綠', hex: '#4ADE80' },
];

export const PEN_WIDTH_PRESETS = [
  { id: 'thin', label: '細', width: 2.5 },
  { id: 'medium', label: '中', width: 4.5 },
  { id: 'thick', label: '粗', width: 8 },
  { id: 'xl', label: '特粗', width: 13 },
] as const;

const PEN_COLOR_KEYS: TranslationKey[] = [
  'ink.penColor.red',
  'ink.penColor.blue',
  'ink.penColor.green',
  'ink.penColor.amber',
  'ink.penColor.purple',
  'ink.penColor.charcoal',
];

const PEN_COLOR_DARK_KEYS: TranslationKey[] = [
  'ink.penColorDark.coral',
  'ink.penColorDark.sky',
  'ink.penColorDark.mint',
  'ink.penColorDark.gold',
  'ink.penColorDark.lavender',
  'ink.penColorDark.white',
];

const HIGHLIGHTER_COLOR_KEYS: TranslationKey[] = [
  'ink.highlighterColor.yellow',
  'ink.highlighterColor.pink',
  'ink.highlighterColor.cyan',
  'ink.highlighterColor.green',
];

const PEN_WIDTH_KEYS: Record<'thin' | 'medium' | 'thick' | 'xl', TranslationKey> = {
  thin: 'ink.width.thin',
  medium: 'ink.width.medium',
  thick: 'ink.width.thick',
  xl: 'ink.width.xl',
};

export function getInkPenColors(
  isDark: boolean,
  locale: ResolvedLocale = getActiveLocale()
): InkColorPreset[] {
  const base = isDark ? PEN_COLORS_DARK : PEN_COLORS;
  const keys = isDark ? PEN_COLOR_DARK_KEYS : PEN_COLOR_KEYS;
  return base.map((item, idx) => ({
    hex: item.hex,
    name: keys[idx] ? t(keys[idx], undefined, locale) : item.name,
  }));
}

export function getInkHighlighterColors(
  locale: ResolvedLocale = getActiveLocale()
): InkColorPreset[] {
  return HIGHLIGHTER_COLORS.map((item, idx) => ({
    hex: item.hex,
    name: HIGHLIGHTER_COLOR_KEYS[idx] ? t(HIGHLIGHTER_COLOR_KEYS[idx], undefined, locale) : item.name,
  }));
}

export function getInkWidthPresets(
  locale: ResolvedLocale = getActiveLocale()
): Array<{ id: 'thin' | 'medium' | 'thick' | 'xl'; label: string; width: number }> {
  return PEN_WIDTH_PRESETS.map((item) => ({
    id: item.id,
    label: t(PEN_WIDTH_KEYS[item.id], undefined, locale),
    width: item.width,
  }));
}

export function getLegacyInkLayerName(locale: ResolvedLocale = getActiveLocale()): string {
  return t('ink.legacyLayerName', undefined, locale);
}

export function getDefaultInkLayerName(
  index: number,
  locale: ResolvedLocale = getActiveLocale()
): string {
  return t('ink.layerNumbered', { index }, locale);
}

export const HIGHLIGHTER_WIDTH = 20;
export const PEN_OPACITY = 0.92;
export const HIGHLIGHTER_OPACITY = 0.36;

export const COLLAB_USER_COLORS: string[] = [
  '#4F46E5', // Indigo
  '#E11D48', // Rose
  '#059669', // Emerald
  '#D97706', // Amber
  '#0284C7', // Sky
  '#7C3AED', // Violet
  '#EA580C', // Orange
  '#DB2777', // Pink
];

export function pickDefaultCollabColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return COLLAB_USER_COLORS[hash % COLLAB_USER_COLORS.length];
}

export function pickDefaultCollabName(
  seed: string,
  locale: ResolvedLocale = getActiveLocale()
): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const num = (hash % 89) + 10;
  return t('ink.collabDefaultName', { num }, locale);
}

// ---------------------------------------------------------------------------
// PureRef-style Color Utilities (HSV, RGB, Hex, CSS Named Colors & Flexible Input)
// ---------------------------------------------------------------------------

const CSS_NAMED_COLORS: Record<string, string> = {
  black: '#000000',
  white: '#FFFFFF',
  red: '#FF0000',
  lime: '#00FF00',
  blue: '#0000FF',
  yellow: '#FFFF00',
  cyan: '#00FFFF',
  aqua: '#00FFFF',
  magenta: '#FF00FF',
  fuchsia: '#FF00FF',
  silver: '#C0C0C0',
  gray: '#808080',
  grey: '#808080',
  maroon: '#800000',
  olive: '#808000',
  green: '#008000',
  purple: '#800080',
  teal: '#008080',
  navy: '#000080',
  orange: '#FFA500',
  orangered: '#FF4500',
  tomato: '#FF6347',
  coral: '#FF7F50',
  crimson: '#DC143C',
  salmon: '#FA8072',
  pink: '#FFC0CB',
  hotpink: '#FF69B4',
  deeppink: '#FF1493',
  gold: '#FFD700',
  khaki: '#F0E68C',
  indigo: '#4B0082',
  violet: '#EE82EE',
  plum: '#DDA0DD',
  orchid: '#DA70D6',
  slateblue: '#6A5ACD',
  royalblue: '#4169E1',
  dodgerblue: '#1E90FF',
  deepskyblue: '#00BFFF',
  skyblue: '#87CEEB',
  steelblue: '#4682B4',
  turquoise: '#40E0D0',
  aquamarine: '#7FFFD4',
  springgreen: '#00FF7F',
  seagreen: '#2E8B57',
  forestgreen: '#228B22',
  yellowgreen: '#9ACD32',
  chartreuse: '#7FFF00',
  sienna: '#A0522D',
  chocolate: '#D2691E',
  peru: '#CD853F',
  tan: '#D2B48C',
  wheat: '#F5DEB3',
  beige: '#F5F5DC',
  ivory: '#FFFFF0',
  snow: '#FFFAFA',
  slategray: '#708090',
  slategrey: '#708090',
  darkslategray: '#2F4F4F',
  lightgray: '#D3D3D3',
  darkgray: '#A9A9A9',
  brown: '#A52A2A',
  darkred: '#8B0000',
  darkblue: '#00008B',
  darkgreen: '#006400',
  darkorange: '#FF8C00',
  darkviolet: '#9400D3',
  rebeccapurple: '#663399',
};

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return {
      r: parseInt(clean[0] + clean[0], 16),
      g: parseInt(clean[1] + clean[1], 16),
      b: parseInt(clean[2] + clean[2], 16),
    };
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }
  return null;
}

export function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const rgb = hexToRgb(hex) ?? { r: 239, g: 68, b: 68 };
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  if (h < 0) h += 360;
  const s = max === 0 ? 0 : d / max;
  const v = max;
  return { h, s, v };
}

export function hsvToHex(h: number, s: number, v: number): string {
  const hh = ((h % 360) + 360) % 360;
  const ss = Math.max(0, Math.min(1, s));
  const vv = Math.max(0, Math.min(1, v));
  const c = vv * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = vv - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hh < 60) [r, g, b] = [c, x, 0];
  else if (hh < 120) [r, g, b] = [x, c, 0];
  else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c];
  else if (hh < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

function hslToRgb(h: number, sPct: number, lPct: number): { r: number; g: number; b: number } {
  const hh = ((h % 360) + 360) % 360;
  const s = Math.max(0, Math.min(100, sPct)) / 100;
  const l = Math.max(0, Math.min(100, lPct)) / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hh < 60) [r, g, b] = [c, x, 0];
  else if (hh < 120) [r, g, b] = [x, c, 0];
  else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c];
  else if (hh < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
}

function parseAlphaToken(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.endsWith('%')) {
    const pct = parseFloat(trimmed.slice(0, -1));
    if (!Number.isFinite(pct)) return undefined;
    return Math.max(0.05, Math.min(1, pct / 100));
  }
  const num = parseFloat(trimmed);
  if (!Number.isFinite(num)) return undefined;
  return Math.max(0.05, Math.min(1, num > 1 ? num / 100 : num));
}

/**
 * 解析各種彈性 CSS 色彩輸入（#hex 3/4/6/8 碼、rgb/rgba、hsl/hsla、標準 CSS 色名）。
 * 若輸入包含 alpha 通道（如 rgba(255, 80, 0, 0.5) 或 #FF500080），同步回傳 alpha（0.05~1）。
 */
export function parseFlexibleColorInput(raw: string): { hex: string; alpha?: number } | null {
  const input = raw.trim().replace(/;+$/, '').trim();
  if (!input) return null;

  // 1. Named CSS colors
  const lower = input.toLowerCase();
  if (CSS_NAMED_COLORS[lower]) {
    return { hex: CSS_NAMED_COLORS[lower] };
  }

  // 2. Hex formats (#RGB, #RGBA, #RRGGBB, #RRGGBBAA, with or without '#')
  const hexCandidate = input.startsWith('#') ? input.slice(1) : input;
  if (/^[0-9a-fA-F]{3}$/.test(hexCandidate)) {
    const r = parseInt(hexCandidate[0] + hexCandidate[0], 16);
    const g = parseInt(hexCandidate[1] + hexCandidate[1], 16);
    const b = parseInt(hexCandidate[2] + hexCandidate[2], 16);
    return { hex: rgbToHex(r, g, b) };
  }
  if (/^[0-9a-fA-F]{4}$/.test(hexCandidate)) {
    const r = parseInt(hexCandidate[0] + hexCandidate[0], 16);
    const g = parseInt(hexCandidate[1] + hexCandidate[1], 16);
    const b = parseInt(hexCandidate[2] + hexCandidate[2], 16);
    const a = parseInt(hexCandidate[3] + hexCandidate[3], 16) / 255;
    return { hex: rgbToHex(r, g, b), alpha: Math.max(0.05, Math.min(1, a)) };
  }
  if (/^[0-9a-fA-F]{6}$/.test(hexCandidate)) {
    return { hex: `#${hexCandidate.toUpperCase()}` };
  }
  if (/^[0-9a-fA-F]{8}$/.test(hexCandidate)) {
    const a = parseInt(hexCandidate.slice(6, 8), 16) / 255;
    return {
      hex: `#${hexCandidate.slice(0, 6).toUpperCase()}`,
      alpha: Math.max(0.05, Math.min(1, a)),
    };
  }

  // 3. rgb() / rgba() (comma or space/slash CSS4 syntax)
  const rgbMatch = lower.match(
    /^rgba?\(\s*([0-9.]+%?)\s*[,\s]\s*([0-9.]+%?)\s*[,\s]\s*([0-9.]+%?)(?:\s*[,/]\s*([0-9.]+%?))?\s*\)$/
  );
  if (rgbMatch) {
    const parseChannel = (token: string) =>
      token.endsWith('%') ? (parseFloat(token) / 100) * 255 : parseFloat(token);
    const r = parseChannel(rgbMatch[1]);
    const g = parseChannel(rgbMatch[2]);
    const b = parseChannel(rgbMatch[3]);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      const alpha = rgbMatch[4] ? parseAlphaToken(rgbMatch[4]) : undefined;
      return { hex: rgbToHex(r, g, b), alpha };
    }
  }

  // 4. hsl() / hsla()
  const hslMatch = lower.match(
    /^hsla?\(\s*(-?[0-9.]+)(?:deg)?\s*[,\s]\s*([0-9.]+)%\s*[,\s]\s*([0-9.]+)%(?:\s*[,/]\s*([0-9.]+%?))?\s*\)$/
  );
  if (hslMatch) {
    const h = parseFloat(hslMatch[1]);
    const s = parseFloat(hslMatch[2]);
    const l = parseFloat(hslMatch[3]);
    if (Number.isFinite(h) && Number.isFinite(s) && Number.isFinite(l)) {
      const { r, g, b } = hslToRgb(h, s, l);
      const alpha = hslMatch[4] ? parseAlphaToken(hslMatch[4]) : undefined;
      return { hex: rgbToHex(r, g, b), alpha };
    }
  }

  // 5. Bare "r, g, b" shorthand (e.g. "255, 128, 0")
  const bareRgbMatch = lower.match(/^([0-9]{1,3})\s*,\s*([0-9]{1,3})\s*,\s*([0-9]{1,3})$/);
  if (bareRgbMatch) {
    return {
      hex: rgbToHex(Number(bareRgbMatch[1]), Number(bareRgbMatch[2]), Number(bareRgbMatch[3])),
    };
  }

  return null;
}

export function formatRgbDisplay(hex: string, opacity = 1): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  if (opacity < 0.995) {
    return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${opacity.toFixed(2)})`;
  }
  return `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
}

// ---------------------------------------------------------------------------
// Stroke Simplification, Shapes, Dashed Pattern & Arrowhead Geometry
// ---------------------------------------------------------------------------

/**
 * 輕量化筆跡採樣點（去除過密抖動點並保留轉折平滑度），維持檔案體積精簡與 60fps 渲染。
 */
export function simplifyStrokePoints(
  points: StrokePoint[],
  minDist = 2.4
): StrokePoint[] {
  if (points.length <= 2) {
    return points.map((p) => ({
      x: Math.round(p.x * 10) / 10,
      y: Math.round(p.y * 10) / 10,
    }));
  }

  const out: StrokePoint[] = [
    {
      x: Math.round(points[0].x * 10) / 10,
      y: Math.round(points[0].y * 10) / 10,
    },
  ];
  const minDistSq = minDist * minDist;

  for (let i = 1; i < points.length - 1; i++) {
    const prev = out[out.length - 1];
    const cur = points[i];
    const dx = cur.x - prev.x;
    const dy = cur.y - prev.y;
    if (dx * dx + dy * dy >= minDistSq) {
      out.push({
        x: Math.round(cur.x * 10) / 10,
        y: Math.round(cur.y * 10) / 10,
      });
    }
  }

  const last = points[points.length - 1];
  const prev = out[out.length - 1];
  if (Math.hypot(last.x - prev.x, last.y - prev.y) > 0.5 || out.length === 1) {
    out.push({
      x: Math.round(last.x * 10) / 10,
      y: Math.round(last.y * 10) / 10,
    });
  }

  return out;
}

/**
 * 繪製直線／圓圈／方格時按住 Shift 的幾何約束：
 * - 直線：自動吸附 0° / 45° / 90° / 135°...
 * - 圓圈與方格：自動鎖定正圓與正方形
 */
export function constrainShapeEndpoint(
  tool: StrokeToolKind,
  start: StrokePoint,
  end: StrokePoint,
  shiftKey: boolean
): StrokePoint {
  if (!shiftKey) {
    return { x: Math.round(end.x * 10) / 10, y: Math.round(end.y * 10) / 10 };
  }
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (tool === 'line') {
    const dist = Math.hypot(dx, dy);
    if (dist < 0.01) return end;
    const angle = Math.atan2(dy, dx);
    const snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
    return {
      x: Math.round((start.x + Math.cos(snapped) * dist) * 10) / 10,
      y: Math.round((start.y + Math.sin(snapped) * dist) * 10) / 10,
    };
  }
  if (tool === 'circle' || tool === 'rect') {
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    const sx = dx >= 0 ? 1 : -1;
    const sy = dy >= 0 ? 1 : -1;
    return {
      x: Math.round((start.x + sx * side) * 10) / 10,
      y: Math.round((start.y + sy * side) * 10) / 10,
    };
  }
  return end;
}

/**
 * 將手繪採樣點轉為滑順的二次貝茲中點平滑曲線（Quadratic Midpoint Spline SVG Path）。
 */
export function buildSmoothStrokeSvgPath(points: StrokePoint[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0];
    return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)} L ${(p.x + 0.2).toFixed(1)} ${p.y.toFixed(1)}`;
  }
  if (points.length === 2) {
    return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)} L ${points[1].x.toFixed(1)} ${points[1].y.toFixed(1)}`;
  }

  const parts: string[] = [`M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    const next = points[i + 1];
    const midX = (p.x + next.x) / 2;
    const midY = (p.y + next.y) / 2;
    parts.push(`Q ${p.x.toFixed(1)} ${p.y.toFixed(1)}, ${midX.toFixed(1)} ${midY.toFixed(1)}`);
  }
  const last = points[points.length - 1];
  parts.push(`L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`);
  return parts.join(' ');
}

export function getRectGeometryFromPoints(points: StrokePoint[]): {
  x: number;
  y: number;
  width: number;
  height: number;
} | null {
  if (points.length < 2) return null;
  const p0 = points[0];
  const p1 = points[points.length - 1];
  return {
    x: Math.min(p0.x, p1.x),
    y: Math.min(p0.y, p1.y),
    width: Math.max(1, Math.abs(p1.x - p0.x)),
    height: Math.max(1, Math.abs(p1.y - p0.y)),
  };
}

export function getEllipseGeometryFromPoints(points: StrokePoint[]): {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
} | null {
  const rect = getRectGeometryFromPoints(points);
  if (!rect) return null;
  return {
    cx: rect.x + rect.width / 2,
    cy: rect.y + rect.height / 2,
    rx: Math.max(0.5, rect.width / 2),
    ry: Math.max(0.5, rect.height / 2),
  };
}

export function buildStrokeDashArray(
  stroke: Pick<StrokeItem, 'dashed' | 'width'>
): string | undefined {
  if (!stroke.dashed) return undefined;
  const dash = Math.max(6, stroke.width * 2.3);
  const gap = Math.max(5, stroke.width * 1.7);
  return `${dash.toFixed(1)} ${gap.toFixed(1)}`;
}

function buildArrowChevronPath(
  tip: StrokePoint,
  from: StrokePoint,
  strokeWidth: number
): string | null {
  const dx = tip.x - from.x;
  const dy = tip.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len < 1.5) return null;
  const ux = dx / len;
  const uy = dy / len;
  const headLen = Math.max(10, strokeWidth * 3.1);
  const headWing = Math.max(5.5, strokeWidth * 1.75);
  const baseX = tip.x - ux * headLen;
  const baseY = tip.y - uy * headLen;
  const leftX = baseX - uy * headWing;
  const leftY = baseY + ux * headWing;
  const rightX = baseX + uy * headWing;
  const rightY = baseY - ux * headWing;
  return `M ${leftX.toFixed(1)} ${leftY.toFixed(1)} L ${tip.x.toFixed(1)} ${tip.y.toFixed(1)} L ${rightX.toFixed(1)} ${rightY.toFixed(1)}`;
}

/**
 * 計算直線或自由畫筆之單向／雙向開放箭頭路徑（隨筆寬自動等比縮放，手繪末段自動取切線方向）。
 */
export function buildStrokeArrowHeadPaths(
  stroke: Pick<StrokeItem, 'tool' | 'points' | 'width' | 'arrowMode'>
): string[] {
  const mode: InkArrowMode = stroke.arrowMode ?? 'none';
  if (mode === 'none') return [];
  if (stroke.tool !== 'line' && stroke.tool !== 'pen') return [];
  const pts = stroke.points;
  if (pts.length < 2) return [];

  const result: string[] = [];
  const lookbackDist = Math.max(14, stroke.width * 3.2);

  // End arrow
  const tipEnd = pts[pts.length - 1];
  let refEnd = pts[0];
  for (let i = pts.length - 2; i >= 0; i--) {
    if (Math.hypot(tipEnd.x - pts[i].x, tipEnd.y - pts[i].y) >= lookbackDist || i === 0) {
      refEnd = pts[i];
      break;
    }
  }
  const endPath = buildArrowChevronPath(tipEnd, refEnd, stroke.width);
  if (endPath) result.push(endPath);

  // Start arrow (for 'both')
  if (mode === 'both') {
    const tipStart = pts[0];
    let refStart = pts[pts.length - 1];
    for (let i = 1; i < pts.length; i++) {
      if (Math.hypot(pts[i].x - tipStart.x, pts[i].y - tipStart.y) >= lookbackDist || i === pts.length - 1) {
        refStart = pts[i];
        break;
      }
    }
    const startPath = buildArrowChevronPath(tipStart, refStart, stroke.width);
    if (startPath) result.push(startPath);
  }

  return result;
}

// ---------------------------------------------------------------------------
// Bounds, Layer Transform Math & Shape-Aware Hit Testing
// ---------------------------------------------------------------------------

export interface RectBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function computeStrokeBounds(
  stroke: Pick<StrokeItem, 'points' | 'width' | 'arrowMode'>
): RectBounds | null {
  if (stroke.points.length === 0) return null;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const p of stroke.points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const arrowExtra = stroke.arrowMode && stroke.arrowMode !== 'none' ? Math.max(8, stroke.width * 2.2) : 0;
  const pad = Math.max(4, stroke.width / 2) + arrowExtra;
  return {
    minX: minX - pad,
    minY: minY - pad,
    maxX: maxX + pad,
    maxY: maxY + pad,
  };
}

export interface InkLayerLocalBounds extends RectBounds {
  width: number;
  height: number;
  cx: number;
  cy: number;
}

export function computeInkLayerLocalBounds(
  layer: Pick<InkLayerItem, 'strokes'>
): InkLayerLocalBounds | null {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let found = false;
  for (const st of layer.strokes) {
    const sb = computeStrokeBounds(st);
    if (!sb) continue;
    found = true;
    if (sb.minX < minX) minX = sb.minX;
    if (sb.minY < minY) minY = sb.minY;
    if (sb.maxX > maxX) maxX = sb.maxX;
    if (sb.maxY > maxY) maxY = sb.maxY;
  }
  if (!found) return null;
  const width = Math.max(12, maxX - minX);
  const height = Math.max(12, maxY - minY);
  return {
    minX,
    minY,
    maxX: minX + width,
    maxY: minY + height,
    width,
    height,
    cx: minX + width / 2,
    cy: minY + height / 2,
  };
}

export function getInkLayerPivot(
  layer: Pick<InkLayerItem, 'strokes' | 'pivot'>,
  cachedBounds?: InkLayerLocalBounds | null
): { cx: number; cy: number } | null {
  if (layer.pivot && Number.isFinite(layer.pivot.cx) && Number.isFinite(layer.pivot.cy)) {
    return layer.pivot;
  }
  const b = cachedBounds ?? computeInkLayerLocalBounds(layer);
  if (!b) return null;
  return { cx: b.cx, cy: b.cy };
}

/**
 * 將圖層本地座標轉為世界座標（先繞固定中心旋轉，再套用圖層位移 x, y）。
 */
export function inkLayerLocalToWorld(
  localX: number,
  localY: number,
  layer: Pick<InkLayerItem, 'strokes' | 'x' | 'y' | 'rotation' | 'pivot'>,
  cachedBounds?: InkLayerLocalBounds | null
): StrokePoint {
  const pivot = getInkLayerPivot(layer, cachedBounds);
  if (!pivot) return { x: localX + layer.x, y: localY + layer.y };
  const rad = (layer.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = localX - pivot.cx;
  const dy = localY - pivot.cy;
  return {
    x: pivot.cx + dx * cos - dy * sin + layer.x,
    y: pivot.cy + dx * sin + dy * cos + layer.y,
  };
}

/**
 * 將世界座標逆變換回圖層本地座標（先扣除位移 x, y，再繞固定中心反向旋轉 -rotation）。
 */
export function worldPointToInkLayerLocal(
  worldX: number,
  worldY: number,
  layer: Pick<InkLayerItem, 'strokes' | 'x' | 'y' | 'rotation' | 'pivot'>,
  cachedBounds?: InkLayerLocalBounds | null
): StrokePoint {
  const pivot = getInkLayerPivot(layer, cachedBounds);
  if (!pivot) return { x: worldX - layer.x, y: worldY - layer.y };
  const tx = worldX - layer.x;
  const ty = worldY - layer.y;
  if (Math.abs(layer.rotation) < 0.0001) {
    return { x: tx, y: ty };
  }
  const rad = (-layer.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = tx - pivot.cx;
  const dy = ty - pivot.cy;
  return {
    x: pivot.cx + dx * cos - dy * sin,
    y: pivot.cy + dx * sin + dy * cos,
  };
}

export function computeInkLayerWorldBounds(
  layer: Pick<InkLayerItem, 'strokes' | 'x' | 'y' | 'rotation' | 'pivot'>
): RectBounds | null {
  const b = computeInkLayerLocalBounds(layer);
  if (!b) return null;
  const corners = [
    inkLayerLocalToWorld(b.minX, b.minY, layer, b),
    inkLayerLocalToWorld(b.maxX, b.minY, layer, b),
    inkLayerLocalToWorld(b.maxX, b.maxY, layer, b),
    inkLayerLocalToWorld(b.minX, b.maxY, layer, b),
  ];
  return {
    minX: Math.min(...corners.map((c) => c.x)),
    minY: Math.min(...corners.map((c) => c.y)),
    maxX: Math.max(...corners.map((c) => c.x)),
    maxY: Math.max(...corners.map((c) => c.y)),
  };
}

export function buildInkLayerSvgTransform(
  layer: Pick<InkLayerItem, 'strokes' | 'x' | 'y' | 'rotation' | 'pivot'>,
  cachedBounds?: InkLayerLocalBounds | null
): string | undefined {
  const hasTranslate = Math.abs(layer.x) > 0.01 || Math.abs(layer.y) > 0.01;
  const hasRotate = Math.abs(layer.rotation) > 0.01;
  if (!hasTranslate && !hasRotate) return undefined;
  const parts: string[] = [];
  if (hasTranslate) {
    parts.push(`translate(${layer.x.toFixed(1)} ${layer.y.toFixed(1)})`);
  }
  if (hasRotate) {
    const pivot = getInkLayerPivot(layer, cachedBounds);
    if (pivot) {
      parts.push(`rotate(${layer.rotation.toFixed(2)} ${pivot.cx.toFixed(1)} ${pivot.cy.toFixed(1)})`);
    }
  }
  return parts.join(' ') || undefined;
}

function distSqToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 0.0001) {
    return wx * wx + wy * wy;
  }
  const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / lenSq));
  const projX = ax + t * vx;
  const projY = ay + t * vy;
  const dx = px - projX;
  const dy = py - projY;
  return dx * dx + dy * dy;
}

/**
 * 筆跡與幾何圖形精準命中檢測（於圖層本地座標中檢測）：
 * - 畫筆／螢光筆／直線：線段距離檢測
 * - 方格：四條邊框距離檢測（若有填色則內部亦可命中）
 * - 圓圈／橢圓：橢圓周長距離檢測（若有填色則內部亦可命中）
 */
export function isPointNearStroke(
  localX: number,
  localY: number,
  stroke: Pick<StrokeItem, 'tool' | 'points' | 'width' | 'fillOpacity'>,
  extraTolerance = 10
): boolean {
  const pts = stroke.points;
  if (pts.length === 0) return false;
  const threshold = Math.max(8, stroke.width / 2 + extraTolerance);
  const bounds = computeStrokeBounds(stroke);
  if (
    bounds &&
    (localX < bounds.minX - extraTolerance ||
      localX > bounds.maxX + extraTolerance ||
      localY < bounds.minY - extraTolerance ||
      localY > bounds.maxY + extraTolerance)
  ) {
    return false;
  }

  const threshSq = threshold * threshold;

  if (stroke.tool === 'rect' && pts.length >= 2) {
    const rect = getRectGeometryFromPoints(pts);
    if (!rect) return false;
    const x1 = rect.x;
    const y1 = rect.y;
    const x2 = rect.x + rect.width;
    const y2 = rect.y + rect.height;
    if (
      (stroke.fillOpacity ?? 0) > 0 &&
      localX >= x1 - threshold &&
      localX <= x2 + threshold &&
      localY >= y1 - threshold &&
      localY <= y2 + threshold
    ) {
      return true;
    }
    return (
      distSqToSegment(localX, localY, x1, y1, x2, y1) <= threshSq ||
      distSqToSegment(localX, localY, x2, y1, x2, y2) <= threshSq ||
      distSqToSegment(localX, localY, x2, y2, x1, y2) <= threshSq ||
      distSqToSegment(localX, localY, x1, y2, x1, y1) <= threshSq
    );
  }

  if (stroke.tool === 'circle' && pts.length >= 2) {
    const ell = getEllipseGeometryFromPoints(pts);
    if (!ell) return false;
    const rx = Math.max(1, ell.rx);
    const ry = Math.max(1, ell.ry);
    const dx = localX - ell.cx;
    const dy = localY - ell.cy;
    const norm = Math.hypot(dx / rx, dy / ry);
    if ((stroke.fillOpacity ?? 0) > 0 && norm <= 1.08) {
      return true;
    }
    // Approximate radial pixel distance from ellipse perimeter
    const approxDist = Math.abs(norm - 1) * Math.min(rx, ry);
    const altDist = Math.abs(norm - 1) * ((rx + ry) / 2);
    return Math.min(approxDist, altDist) <= threshold;
  }

  if (stroke.tool === 'line' && pts.length >= 2) {
    return (
      distSqToSegment(
        localX,
        localY,
        pts[0].x,
        pts[0].y,
        pts[pts.length - 1].x,
        pts[pts.length - 1].y
      ) <= threshSq
    );
  }

  if (pts.length === 1) {
    const dx = localX - pts[0].x;
    const dy = localY - pts[0].y;
    return dx * dx + dy * dy <= threshSq;
  }

  for (let i = 0; i < pts.length - 1; i++) {
    if (
      distSqToSegment(localX, localY, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) <= threshSq
    ) {
      return true;
    }
  }
  return false;
}

/**
 * 檢查世界座標點是否精準命中指定塗鴉圖層內的任一筆跡／線段（不誤擋框內空白處之下方節點）。
 */
export function hitTestInkLayer(
  worldX: number,
  worldY: number,
  layer: InkLayerItem,
  extraTolerance = 10
): boolean {
  if (layer.visible === false || layer.strokes.length === 0) return false;
  const bounds = computeInkLayerLocalBounds(layer);
  if (!bounds) return false;
  const local = worldPointToInkLayerLocal(worldX, worldY, layer, bounds);
  return layer.strokes.some((st) => isPointNearStroke(local.x, local.y, st, extraTolerance));
}

export const LEGACY_STROKES_LAYER_ID = 'ink_layer_legacy';

/**
 * 統一解析畫布上的所有塗鴉圖層（無縫向下相容 Phase 11 舊版扁平 sheet.strokes）。
 */
export function resolveSheetInkLayers(
  sheet: Pick<Sheet, 'inkLayers' | 'strokes'>
): InkLayerItem[] {
  const layers: InkLayerItem[] = [];
  if (sheet.strokes && sheet.strokes.length > 0) {
    layers.push({
      id: LEGACY_STROKES_LAYER_ID,
      name: getLegacyInkLayerName(),
      x: 0,
      y: 0,
      rotation: 0,
      strokes: sheet.strokes,
      createdAt: sheet.strokes[0]?.createdAt ?? 0,
      updatedAt: sheet.strokes[sheet.strokes.length - 1]?.createdAt ?? 0,
    });
  }
  if (sheet.inkLayers && sheet.inkLayers.length > 0) {
    for (const layer of sheet.inkLayers) {
      if (layer.strokes.length > 0) {
        layers.push(layer);
      }
    }
  }
  return layers;
}
