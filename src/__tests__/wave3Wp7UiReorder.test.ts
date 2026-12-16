import { beforeEach, describe, expect, it } from 'vitest';
import { createBlankWorkbook, createNewSheet } from '../core/treeOps';
import {
  clearPersistedOrder,
  DEFAULT_INSPECTOR_SHEET_ORDER,
  DEFAULT_INSPECTOR_TOPIC_ORDER,
  DEFAULT_SIDEBAR_TAB_ORDER,
  hasAnyCustomUiOrder,
  isOrderEqual,
  loadPersistedOrder,
  mergeOrderedIds,
  reorderArrayByIds,
  reorderItemsByIds,
  resetAllCustomUiOrders,
  resolveDragDropPosition,
  savePersistedOrder,
  stepIdInOrder,
} from '../core/uiReorder';
import { useWorkbookStore } from '../store/useWorkbookStore';

describe('WP7 (F7): Bounded UI Reordering Core & Store Actions', () => {
  beforeEach(() => {
    const map = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => map.get(k) ?? null,
        setItem: (k: string, v: string) => {
          map.set(k, v);
        },
        removeItem: (k: string) => {
          map.delete(k);
        },
        clear: () => map.clear(),
      },
    });
  });

  it('reorders ID arrays cleanly for before/after placements and ignores invalid/no-op moves', () => {
    expect(reorderArrayByIds(['a', 'b', 'c', 'd'], 'd', 'b', 'before')).toEqual([
      'a',
      'd',
      'b',
      'c',
    ]);
    expect(reorderArrayByIds(['a', 'b', 'c', 'd'], 'a', 'c', 'after')).toEqual([
      'b',
      'c',
      'a',
      'd',
    ]);
    expect(reorderArrayByIds(['a', 'b', 'c'], 'b', 'b', 'before')).toEqual(['a', 'b', 'c']);
    expect(reorderArrayByIds(['a', 'b', 'c'], 'z', 'a', 'before')).toEqual(['a', 'b', 'c']);
  });

  it('reorders item arrays and supports keyboard step nudging', () => {
    const items = [{ id: 's1' }, { id: 's2' }, { id: 's3' }];
    expect(reorderItemsByIds(items, 's3', 's1', 'before').map((x) => x.id)).toEqual([
      's3',
      's1',
      's2',
    ]);
    expect(stepIdInOrder(['s1', 's2', 's3'], 's2', -1)).toEqual(['s2', 's1', 's3']);
    expect(stepIdInOrder(['s1', 's2', 's3'], 's1', -1)).toEqual(['s1', 's2', 's3']);
    expect(stepIdInOrder(['s1', 's2', 's3'], 's2', 1)).toEqual(['s1', 's3', 's2']);
  });

  it('merges saved orders defensively when sections or files are added/removed', () => {
    expect(
      mergeOrderedIds(['style', 'deleted-sec', 'style', 'link'], DEFAULT_INSPECTOR_TOPIC_ORDER)
    ).toEqual(['style', 'link', 'annotations', 'task', 'markers', 'labels', 'note', 'image']);

    // Newly created files in FileDrawer appear at top when placeNewFirst is true
    expect(
      mergeOrderedIds(['wb2', 'wb1'], ['wb3', 'wb1', 'wb2'], { placeNewFirst: true })
    ).toEqual(['wb3', 'wb2', 'wb1']);
  });

  it('resolves pointer drop half and persists/resets custom UI orders in localStorage', () => {
    expect(resolveDragDropPosition(110, 100, 80)).toBe('before');
    expect(resolveDragDropPosition(160, 100, 80)).toBe('after');
    expect(hasAnyCustomUiOrder()).toBe(false);

    const customTopic = reorderArrayByIds(
      DEFAULT_INSPECTOR_TOPIC_ORDER,
      'style',
      'link',
      'before'
    );
    savePersistedOrder('inspectorTopic', customTopic);
    savePersistedOrder('sidebarTabs', ['tags', 'outline', 'layers']);

    expect(hasAnyCustomUiOrder()).toBe(true);
    expect(loadPersistedOrder('inspectorTopic', DEFAULT_INSPECTOR_TOPIC_ORDER)).toEqual(
      customTopic
    );
    expect(loadPersistedOrder('sidebarTabs', DEFAULT_SIDEBAR_TAB_ORDER)).toEqual([
      'tags',
      'outline',
      'layers',
    ]);
    expect(
      isOrderEqual(
        loadPersistedOrder('inspectorSheet', DEFAULT_INSPECTOR_SHEET_ORDER),
        DEFAULT_INSPECTOR_SHEET_ORDER
      )
    ).toBe(true);

    clearPersistedOrder('inspectorTopic');
    expect(loadPersistedOrder('inspectorTopic', DEFAULT_INSPECTOR_TOPIC_ORDER)).toEqual([
      ...DEFAULT_INSPECTOR_TOPIC_ORDER,
    ]);

    resetAllCustomUiOrders();
    expect(hasAnyCustomUiOrder()).toBe(false);
    expect(loadPersistedOrder('sidebarTabs', DEFAULT_SIDEBAR_TAB_ORDER)).toEqual([
      ...DEFAULT_SIDEBAR_TAB_ORDER,
    ]);
  });

  it('reorders open workbook tabs in Zustand store and persists open tab order', () => {
    const wb1 = createBlankWorkbook('Alpha');
    const wb2 = createBlankWorkbook('Beta');
    const wb3 = createBlankWorkbook('Gamma');
    useWorkbookStore.setState({
      workbook: wb1,
      openWorkbookIds: [wb1.id, wb2.id, wb3.id],
      openWorkbooks: { [wb1.id]: wb1, [wb2.id]: wb2, [wb3.id]: wb3 },
    });

    useWorkbookStore.getState().reorderWorkbookTabs(wb3.id, wb1.id, 'before');
    expect(useWorkbookStore.getState().openWorkbookIds).toEqual([wb3.id, wb1.id, wb2.id]);
    expect(JSON.parse(localStorage.getItem('jotbrink:open-workbook-ids') ?? '[]')).toEqual([
      wb3.id,
      wb1.id,
      wb2.id,
    ]);
  });

  it('reorders sheets in workbook store with full Undo/Redo support', () => {
    const wb = createBlankWorkbook('MultiSheet');
    const s1 = wb.sheets[0];
    const s2 = createNewSheet('Canvas 2');
    const s3 = createNewSheet('Canvas 3');
    wb.sheets = [s1, s2, s3];
    wb.activeSheetId = s2.id;

    useWorkbookStore.setState({
      workbook: wb,
      past: [],
      future: [],
    });

    useWorkbookStore.getState().reorderSheets(s3.id, s1.id, 'before');
    expect(useWorkbookStore.getState().workbook.sheets.map((s) => s.id)).toEqual([
      s3.id,
      s1.id,
      s2.id,
    ]);
    expect(useWorkbookStore.getState().workbook.activeSheetId).toBe(s2.id);

    useWorkbookStore.getState().undo();
    expect(useWorkbookStore.getState().workbook.sheets.map((s) => s.id)).toEqual([
      s1.id,
      s2.id,
      s3.id,
    ]);
  });

  it('reorders ink layers via drag respecting reversed sidebar visual z-order', () => {
    const wb = createBlankWorkbook('InkOrder');
    const now = Date.now();
    wb.sheets[0].inkLayers = [
      { id: 'layer-bottom', name: 'Bottom', x: 0, y: 0, rotation: 0, strokes: [], createdAt: now, updatedAt: now },
      { id: 'layer-mid', name: 'Mid', x: 0, y: 0, rotation: 0, strokes: [], createdAt: now, updatedAt: now },
      { id: 'layer-top', name: 'Top', x: 0, y: 0, rotation: 0, strokes: [], createdAt: now, updatedAt: now },
    ];
    useWorkbookStore.setState({ workbook: wb, past: [], future: [] });

    // Visual sidebar order is [Top, Mid, Bottom].
    // Dragging Bottom visually 'before' Top should place Bottom at highest z-order (end of array).
    useWorkbookStore.getState().moveInkLayerByDrag('layer-bottom', 'layer-top', 'before');
    expect(useWorkbookStore.getState().workbook.sheets[0].inkLayers?.map((l) => l.id)).toEqual([
      'layer-mid',
      'layer-top',
      'layer-bottom',
    ]);
  });
});
