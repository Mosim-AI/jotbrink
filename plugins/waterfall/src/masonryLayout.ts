/**
 * Jotbrink Visual Waterfall Plugin — Container-Width Responsive Masonry Layout Engine.
 *
 * Uses Left-to-Right Shortest-Column balancing so chronological feeds read naturally
 * left-to-right, top-to-bottom without CSS `column-count` vertical ordering artifacts.
 */

import type { WaterfallItem } from './waterfallEngine';

export type MasonryColumnMode = 'auto' | 1 | 2 | 3 | 4 | 5 | 6 | '1' | '2' | '3' | '4' | '5' | '6';

/** Container width threshold below which the filter bar collapses into a single-row popover toolbar. */
export const NARROW_FILTER_BAR_BREAKPOINT_PX = 680;

export const MASONRY_BREAKPOINTS = {
  col2MinWidth: 520,
  col3MinWidth: 840,
  col4MinWidth: 1160,
  col5MinWidth: 1500,
  col6MinWidth: 1840,
} as const;

/**
 * Resolves automatic column count purely from the plugin container's own width
 * (ResizeObserver width, never window.innerWidth):
 * - `< 520px`       -> 1 column (fluid full-width for 4-zone simultaneous workspace)
 * - `520 – 839px`   -> 2 columns
 * - `840 – 1159px`  -> 3 columns
 * - `1160 – 1499px` -> 4 columns
 * - `1500 – 1839px` -> 5 columns
 * - `>= 1840px`     -> 6 columns
 */
export function resolveAutoColumnCount(containerWidth: number): number {
  if (typeof containerWidth !== 'number' || !Number.isFinite(containerWidth)) {
    return 1;
  }
  if (containerWidth < MASONRY_BREAKPOINTS.col2MinWidth) return 1;
  if (containerWidth < MASONRY_BREAKPOINTS.col3MinWidth) return 2;
  if (containerWidth < MASONRY_BREAKPOINTS.col4MinWidth) return 3;
  if (containerWidth < MASONRY_BREAKPOINTS.col5MinWidth) return 4;
  if (containerWidth < MASONRY_BREAKPOINTS.col6MinWidth) return 5;
  return 6;
}

/**
 * Resolves effective column count given a container width and user column mode (`'auto'` or `1..6`).
 */
export function resolveColumnCount(
  containerWidth: number,
  mode: MasonryColumnMode = 'auto'
): number {
  if (mode === 'auto') {
    return resolveAutoColumnCount(containerWidth);
  }
  const numeric = typeof mode === 'string' ? Number.parseInt(mode, 10) : mode;
  if (!Number.isFinite(numeric)) {
    return resolveAutoColumnCount(containerWidth);
  }
  return Math.max(1, Math.min(6, Math.floor(numeric)));
}

/**
 * Returns true when the container is narrow enough (`< 680px`) that the filter bar
 * should collapse into a compact single-row toolbar with a Filter Popover.
 */
export function isNarrowFilterBar(containerWidth: number): boolean {
  if (typeof containerWidth !== 'number' || !Number.isFinite(containerWidth)) {
    return true;
  }
  return containerWidth < NARROW_FILTER_BAR_BREAKPOINT_PX;
}

/**
 * Heuristic pixel-height estimator for `WaterfallItem` cards when DOM heights are not yet measured.
 */
export function estimateWaterfallCardHeight(
  item: WaterfallItem,
  options: { compact?: boolean; columnWidth?: number } = {}
): number {
  const compact = Boolean(options.compact);
  const colWidth = Math.max(220, options.columnWidth ?? 300);

  // Header + footer editor action bar + vertical padding
  let height = compact ? 88 : 112;

  const charsPerLine = Math.max(20, Math.floor((colWidth - 28) / 8));

  if (item.title) {
    const titleLines = Math.min(3, Math.ceil(item.title.length / charsPerLine));
    height += titleLines * 20;
  }

  if (item.text) {
    const textLines = Math.min(10, Math.ceil(item.text.length / charsPerLine));
    height += textLines * 19 + 8;
  }

  if (item.source === 'image') {
    const img = item.topic.image;
    const natW = img?.naturalWidth ?? img?.width ?? 0;
    const natH = img?.naturalHeight ?? img?.height ?? 0;
    if (natW > 0 && natH > 0) {
      const clampedRatio = Math.max(0.55, Math.min(2.2, natW / natH));
      height += Math.round(colWidth / clampedRatio);
    } else {
      height += 200;
    }
  } else if (item.source === 'youtube') {
    height += Math.round((colWidth * 9) / 16);
  } else if (item.source === 'instagram' || item.source === 'facebook') {
    height += item.hasImage ? 190 : 56;
  } else if (item.source === 'x') {
    const mediaCount = item.topic.link?.tweet?.media?.length ?? 0;
    if (mediaCount === 1) {
      height += 185;
    } else if (mediaCount >= 2) {
      height += 210;
    } else if (item.hasImage) {
      height += 170;
    }
    if (item.hasQuote) {
      height += 96;
    }
  } else if (item.hasImage) {
    height += 140;
  }

  if (item.labels.length > 0) {
    height += 28;
  }
  if (item.hasNote) {
    height += 30;
  }

  return height;
}

export interface MasonryDistributeOptions {
  /** Vertical gap between cards in pixels (default: 12). */
  gap?: number;
}

/**
 * Distributes items into `columnCount` balanced columns using Left-to-Right Shortest-Column order.
 *
 * - Strictly preserves input order when `columnCount <= 1`.
 * - Ties always break to the leftmost column so the first row fills left-to-right.
 */
export function distributeToMasonryColumns<T>(
  items: readonly T[],
  columnCount: number,
  estimateHeight: (item: T, index: number) => number = () => 220,
  options: MasonryDistributeOptions = {}
): T[][] {
  const safeCols = Number.isFinite(columnCount) ? Math.max(1, Math.floor(columnCount)) : 1;
  const gap = typeof options.gap === 'number' && Number.isFinite(options.gap) && options.gap >= 0
    ? options.gap
    : 12;

  const columns: T[][] = Array.from({ length: safeCols }, () => []);
  if (items.length === 0) {
    return columns;
  }

  if (safeCols === 1) {
    columns[0] = [...items];
    return columns;
  }

  const columnHeights = new Array<number>(safeCols).fill(0);

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    let shortestIdx = 0;
    let shortestHeight = columnHeights[0];

    for (let col = 1; col < safeCols; col += 1) {
      if (columnHeights[col] < shortestHeight) {
        shortestHeight = columnHeights[col];
        shortestIdx = col;
      }
    }

    columns[shortestIdx].push(item);

    const rawH = estimateHeight(item, i);
    const safeH = typeof rawH === 'number' && Number.isFinite(rawH) && rawH > 0 ? rawH : 160;
    columnHeights[shortestIdx] += safeH + gap;
  }

  return columns;
}
