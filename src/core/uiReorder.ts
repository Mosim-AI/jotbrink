export type DropInsertPosition = 'before' | 'after';

export const UI_REORDER_STORAGE_KEYS = {
  inspectorTopic: 'jotbrink:inspector-topic-order-v1',
  inspectorSheet: 'jotbrink:inspector-sheet-order-v1',
  sidebarTabs: 'jotbrink:sidebar-tab-order-v1',
  fileDrawer: 'jotbrink:file-drawer-order-v1',
} as const;

export type UiReorderGroupKey = keyof typeof UI_REORDER_STORAGE_KEYS;

export const UI_ORDER_CHANGED_EVENT = 'jotbrink:ui-order-changed';

export const DEFAULT_INSPECTOR_TOPIC_ORDER = [
  'link',
  'annotations',
  'task',
  'markers',
  'labels',
  'note',
  'style',
  'image',
] as const;

export type InspectorTopicSectionId = (typeof DEFAULT_INSPECTOR_TOPIC_ORDER)[number];

export const DEFAULT_INSPECTOR_SHEET_ORDER = [
  'sheet-structure',
  'sheet-link',
  'sheet-handdrawn',
  'sheet-themes',
] as const;

export type InspectorSheetSectionId = (typeof DEFAULT_INSPECTOR_SHEET_ORDER)[number];

export const DEFAULT_SIDEBAR_TAB_ORDER = ['outline', 'layers', 'tags'] as const;

export type SidebarTabId = (typeof DEFAULT_SIDEBAR_TAB_ORDER)[number];

/**
 * Reorder a string ID array by placing `sourceId` immediately before or after `targetId`.
 * Returns the original array reference when the move is a no-op or invalid.
 */
export function reorderArrayByIds<T extends string>(
  ids: readonly T[],
  sourceId: T,
  targetId: T,
  position: DropInsertPosition
): T[] {
  if (sourceId === targetId) return [...ids];
  const fromIdx = ids.indexOf(sourceId);
  const targetIdx = ids.indexOf(targetId);
  if (fromIdx === -1 || targetIdx === -1) return [...ids];

  const remaining = ids.filter((id) => id !== sourceId);
  const remainingTargetIdx = remaining.indexOf(targetId);
  if (remainingTargetIdx === -1) return [...ids];

  const insertIdx = position === 'before' ? remainingTargetIdx : remainingTargetIdx + 1;
  const next = [...remaining];
  next.splice(insertIdx, 0, sourceId);
  return next;
}

/**
 * Reorder an object array with `{ id: string }` by placing `sourceId` before or after `targetId`.
 */
export function reorderItemsByIds<T extends { id: string }>(
  items: readonly T[],
  sourceId: string,
  targetId: string,
  position: DropInsertPosition
): T[] {
  if (sourceId === targetId) return [...items];
  const fromIdx = items.findIndex((item) => item.id === sourceId);
  const targetIdx = items.findIndex((item) => item.id === targetId);
  if (fromIdx === -1 || targetIdx === -1) return [...items];

  const moving = items[fromIdx];
  const remaining = items.filter((item) => item.id !== sourceId);
  const remainingTargetIdx = remaining.findIndex((item) => item.id === targetId);
  if (remainingTargetIdx === -1) return [...items];

  const insertIdx = position === 'before' ? remainingTargetIdx : remainingTargetIdx + 1;
  const next = [...remaining];
  next.splice(insertIdx, 0, moving);
  return next;
}

/**
 * Step an ID by delta (-1 or +1) inside an ordered ID list (used for keyboard Alt+Arrow reorder).
 */
export function stepIdInOrder<T extends string>(
  ids: readonly T[],
  sourceId: T,
  delta: -1 | 1
): T[] {
  const idx = ids.indexOf(sourceId);
  if (idx === -1) return [...ids];
  const nextIdx = idx + delta;
  if (nextIdx < 0 || nextIdx >= ids.length) return [...ids];
  const next = [...ids];
  const [moved] = next.splice(idx, 1);
  next.splice(nextIdx, 0, moved);
  return next;
}

/**
 * Merge a persisted ID ordering against the canonical set of valid IDs:
 * - Preserves valid saved order (deduplicated)
 * - Drops IDs that no longer exist
 * - Appends (or prepends, when `placeNewFirst` is true) newly introduced IDs in canonical order
 */
export function mergeOrderedIds<T extends string>(
  savedOrder: readonly string[] | null | undefined,
  canonicalIds: readonly T[],
  options?: { placeNewFirst?: boolean }
): T[] {
  if (!savedOrder || savedOrder.length === 0) {
    return [...canonicalIds];
  }
  const validSet = new Set<string>(canonicalIds);
  const seen = new Set<string>();
  const orderedSaved: T[] = [];
  for (const raw of savedOrder) {
    if (typeof raw === 'string' && validSet.has(raw) && !seen.has(raw)) {
      seen.add(raw);
      orderedSaved.push(raw as T);
    }
  }
  const missing = canonicalIds.filter((id) => !seen.has(id));
  return options?.placeNewFirst ? [...missing, ...orderedSaved] : [...orderedSaved, ...missing];
}

export function isOrderEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Determine whether pointer coordinate falls on the first half ('before') or second half ('after')
 * of a horizontal or vertical element rect.
 */
export function resolveDragDropPosition(
  pointerCoord: number,
  rectStart: number,
  rectSize: number
): DropInsertPosition {
  if (rectSize <= 0) return 'after';
  return pointerCoord < rectStart + rectSize / 2 ? 'before' : 'after';
}

function dispatchUiOrderChanged(group?: UiReorderGroupKey): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(UI_ORDER_CHANGED_EVENT, { detail: { group } }));
  } catch {
    // ignore environments without CustomEvent
  }
}

export function loadPersistedOrder<T extends string>(
  group: UiReorderGroupKey,
  canonicalIds: readonly T[],
  options?: { placeNewFirst?: boolean }
): T[] {
  try {
    if (typeof localStorage === 'undefined') return [...canonicalIds];
    const raw = localStorage.getItem(UI_REORDER_STORAGE_KEYS[group]);
    if (!raw) return [...canonicalIds];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...canonicalIds];
    return mergeOrderedIds(
      parsed.filter((x): x is string => typeof x === 'string'),
      canonicalIds,
      options
    );
  } catch {
    return [...canonicalIds];
  }
}

export function loadRawPersistedOrder(group: UiReorderGroupKey): string[] | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(UI_REORDER_STORAGE_KEYS[group]);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const cleaned = parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
    return cleaned.length > 0 ? cleaned : null;
  } catch {
    return null;
  }
}

export function savePersistedOrder(group: UiReorderGroupKey, ids: readonly string[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(UI_REORDER_STORAGE_KEYS[group], JSON.stringify(ids));
    }
  } catch {
    // ignore storage quota / privacy errors
  }
  dispatchUiOrderChanged(group);
}

export function clearPersistedOrder(group: UiReorderGroupKey): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(UI_REORDER_STORAGE_KEYS[group]);
    }
  } catch {
    // ignore
  }
  dispatchUiOrderChanged(group);
}

export function hasAnyCustomUiOrder(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    return (Object.keys(UI_REORDER_STORAGE_KEYS) as UiReorderGroupKey[]).some((group) => {
      const raw = localStorage.getItem(UI_REORDER_STORAGE_KEYS[group]);
      return Boolean(raw && raw.trim().length > 2);
    });
  } catch {
    return false;
  }
}

export function resetAllCustomUiOrders(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      for (const group of Object.keys(UI_REORDER_STORAGE_KEYS) as UiReorderGroupKey[]) {
        localStorage.removeItem(UI_REORDER_STORAGE_KEYS[group]);
      }
    }
  } catch {
    // ignore
  }
  dispatchUiOrderChanged(undefined);
}
