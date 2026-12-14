import { describe, expect, it } from 'vitest';
import { LEGACY_STROKES_LAYER_ID, resolveSheetInkLayers } from '../core/inkStrokes';
import {
  addChildTopic,
  collectWorkbookLabelStats,
  createBlankWorkbook,
  createNewSheet,
  getActiveSheet,
} from '../core/treeOps';
import type { StrokeItem } from '../core/types';
import { useWorkbookStore } from '../store/useWorkbookStore';

function makeStroke(id: string, color = '#EF4444', offset = 0): StrokeItem {
  return {
    id,
    tool: 'pen',
    color,
    width: 4,
    opacity: 0.9,
    points: [
      { x: 10 + offset, y: 10 + offset },
      { x: 80 + offset, y: 60 + offset },
    ],
    createdAt: Date.now(),
  };
}

describe('Phase 11.2: Workbook Label Manager & Ink Layer Manager', () => {
  it('collects workbook-wide label stats across multiple sheets sorted by usage count', () => {
    const wb = createBlankWorkbook('多畫布標籤測試');
    const sheet1 = getActiveSheet(wb);
    const c1 = addChildTopic(sheet1, sheet1.rootTopicId, { title: '節點 A' })!;
    const c2 = addChildTopic(sheet1, sheet1.rootTopicId, { title: '節點 B' })!;
    sheet1.topics[c1].labels = ['fee', 'urgent'];
    sheet1.topics[c2].labels = ['fee', 'design'];

    const sheet2 = createNewSheet('畫布 2');
    const s2Child = addChildTopic(sheet2, sheet2.rootTopicId, { title: '第二畫布節點' })!;
    sheet2.topics[s2Child].labels = ['fee', 'urgent'];
    wb.sheets.push(sheet2);

    const stats = collectWorkbookLabelStats(wb);
    expect(stats.map((s) => [s.label, s.totalCount, s.activeSheetCount])).toEqual([
      ['fee', 3, 2],
      ['urgent', 2, 1],
      ['design', 1, 1],
    ]);
    // Sample topic prefers active sheet when present
    expect(stats[0].sampleSheetId).toBe(sheet1.id);
    expect(stats[0].sampleTopicId).toBe(c1);
  });

  it('renames a typo label (#fee -> #free) across all sheets with dedup, filter sync, and single Ctrl+Z undo', () => {
    const wb = createBlankWorkbook('標籤同步更名');
    const sheet1 = getActiveSheet(wb);
    const n1 = addChildTopic(sheet1, sheet1.rootTopicId, { title: '定價策略' })!;
    const n2 = addChildTopic(sheet1, sheet1.rootTopicId, { title: '免費方案（含重複）' })!;
    sheet1.topics[n1].labels = ['fee', 'plan'];
    sheet1.topics[n2].labels = ['fee', 'free'];

    const sheet2 = createNewSheet('附錄畫布');
    const n3 = addChildTopic(sheet2, sheet2.rootTopicId, { title: '跨頁引用' })!;
    sheet2.topics[n3].labels = ['fee'];
    wb.sheets.push(sheet2);

    useWorkbookStore.setState({
      workbook: wb,
      past: [],
      future: [],
      selectedTopicId: n1,
      selectedTopicIds: [n1],
      search: {
        open: false,
        query: '',
        preset: 'all',
        tagFilter: 'fee',
        activeMatchIndex: 0,
      },
    });

    const res = useWorkbookStore.getState().renameLabelAcrossWorkbook('#fee', 'free');
    expect(res.updatedTopics).toBe(3);
    expect(res.merged).toBe(true);

    const after = useWorkbookStore.getState();
    const s1 = after.workbook.sheets[0];
    const s2 = after.workbook.sheets[1];
    expect(s1.topics[n1].labels).toEqual(['free', 'plan']);
    // Deduplicated: ['fee', 'free'] -> ['free']
    expect(s1.topics[n2].labels).toEqual(['free']);
    expect(s2.topics[n3].labels).toEqual(['free']);
    // Active tagFilter synced to new label
    expect(after.search.tagFilter).toBe('free');

    // Single Ctrl+Z reverts every sheet cleanly
    useWorkbookStore.getState().undo();
    const undone = useWorkbookStore.getState().workbook;
    expect(undone.sheets[0].topics[n1].labels).toEqual(['fee', 'plan']);
    expect(undone.sheets[0].topics[n2].labels).toEqual(['fee', 'free']);
    expect(undone.sheets[1].topics[n3].labels).toEqual(['fee']);
  });

  it('supports single-topic label rename and workbook-wide label deletion with Undo', () => {
    const wb = createBlankWorkbook('單點改名與全檔移除');
    const sheet = getActiveSheet(wb);
    const n1 = addChildTopic(sheet, sheet.rootTopicId, { title: '甲' })!;
    const n2 = addChildTopic(sheet, sheet.rootTopicId, { title: '乙' })!;
    sheet.topics[n1].labels = ['draft', 'v1'];
    sheet.topics[n2].labels = ['draft'];

    useWorkbookStore.setState({
      workbook: wb,
      past: [],
      future: [],
      selectedTopicId: n1,
      selectedTopicIds: [n1],
      search: {
        open: false,
        query: '',
        preset: 'all',
        tagFilter: 'draft',
        activeMatchIndex: 0,
      },
    });

    // Single-topic rename touches only n1
    const changed = useWorkbookStore.getState().renameTopicLabel(n1, 'draft', 'final');
    expect(changed).toBe(true);
    let currSheet = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(currSheet.topics[n1].labels).toEqual(['final', 'v1']);
    expect(currSheet.topics[n2].labels).toEqual(['draft']);

    // Delete 'draft' across workbook clears n2 and clears matching tagFilter
    const removedCount = useWorkbookStore.getState().deleteLabelAcrossWorkbook('draft');
    expect(removedCount).toBe(1);
    currSheet = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(currSheet.topics[n2].labels).toBeUndefined();
    expect(useWorkbookStore.getState().search.tagFilter).toBeNull();

    // Undo restores deleted label
    useWorkbookStore.getState().undo();
    currSheet = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(currSheet.topics[n2].labels).toEqual(['draft']);
  });

  it('manages ink layers: rename, visibility, lock, z-order reorder, focus/edit signals, and legacy migration', () => {
    const wb = createBlankWorkbook('塗鴉圖層管理測試');
    const sheet = getActiveSheet(wb);
    // Seed a legacy flat stroke so migration is also tested
    sheet.strokes = [makeStroke('legacy_st', '#10B981', 0)];

    useWorkbookStore.setState({
      workbook: wb,
      past: [],
      future: [],
      selectedInkLayerId: null,
      focusInkLayerSignal: null,
      editInkLayerSignal: null,
    });

    const store = useWorkbookStore.getState();
    store.addStrokeToInkLayer('layer_a', makeStroke('st_a', '#EF4444', 30), '草圖一');
    store.addStrokeToInkLayer('layer_b', makeStroke('st_b', '#3B82F6', 60), '草圖二');

    // Rename legacy layer -> migrates sheet.strokes into sheet.inkLayers
    useWorkbookStore.getState().renameInkLayer(LEGACY_STROKES_LAYER_ID, '底稿圖層');
    let layers = resolveSheetInkLayers(getActiveSheet(useWorkbookStore.getState().workbook));
    expect(layers.map((l) => l.name)).toEqual(['底稿圖層', '草圖一', '草圖二']);
    expect(getActiveSheet(useWorkbookStore.getState().workbook).strokes).toEqual([]);

    // Toggle visibility & lock on layer_a
    useWorkbookStore.getState().toggleInkLayerVisibility('layer_a');
    useWorkbookStore.getState().toggleInkLayerLock('layer_a');
    layers = resolveSheetInkLayers(getActiveSheet(useWorkbookStore.getState().workbook));
    const layerA = layers.find((l) => l.id === 'layer_a')!;
    expect(layerA.visible).toBe(false);
    expect(layerA.locked).toBe(true);

    // Reorder layer_a UP (toward top / end of SVG array) -> ['底稿圖層', '草圖二', '草圖一']
    useWorkbookStore.getState().reorderInkLayer('layer_a', 'up');
    layers = resolveSheetInkLayers(getActiveSheet(useWorkbookStore.getState().workbook));
    expect(layers.map((l) => l.id)).toEqual([LEGACY_STROKES_LAYER_ID, 'layer_b', 'layer_a']);

    // Reorder layer_a DOWN twice -> bottom
    useWorkbookStore.getState().reorderInkLayer('layer_a', 'down');
    useWorkbookStore.getState().reorderInkLayer('layer_a', 'down');
    layers = resolveSheetInkLayers(getActiveSheet(useWorkbookStore.getState().workbook));
    expect(layers.map((l) => l.id)).toEqual(['layer_a', LEGACY_STROKES_LAYER_ID, 'layer_b']);

    // Focus & requestEdit signals sync selectedInkLayerId and support one-shot race-safe consumption
    useWorkbookStore.getState().focusInkLayer('layer_b');
    const firstFocusInk = useWorkbookStore.getState().focusInkLayerSignal;
    expect(useWorkbookStore.getState().selectedInkLayerId).toBe('layer_b');
    expect(firstFocusInk?.layerId).toBe('layer_b');

    // Consuming with a stale/wrong seq must NOT clear the active signal; matching seq clears it
    useWorkbookStore.getState().consumeFocusInkLayerSignal((firstFocusInk?.seq ?? 0) + 999);
    expect(useWorkbookStore.getState().focusInkLayerSignal?.seq).toBe(firstFocusInk?.seq);
    useWorkbookStore.getState().consumeFocusInkLayerSignal(firstFocusInk!.seq);
    expect(useWorkbookStore.getState().focusInkLayerSignal).toBeNull();

    // Subsequent focus emits a strictly increasing unique seq (never collides after null reset)
    useWorkbookStore.getState().focusInkLayer('layer_b');
    expect(useWorkbookStore.getState().focusInkLayerSignal!.seq).toBeGreaterThan(firstFocusInk!.seq);

    useWorkbookStore.getState().requestEditInkLayer('layer_b');
    const editSig = useWorkbookStore.getState().editInkLayerSignal;
    expect(editSig?.layerId).toBe('layer_b');
    useWorkbookStore.getState().consumeEditInkLayerSignal(editSig!.seq);
    expect(useWorkbookStore.getState().editInkLayerSignal).toBeNull();

    // Topic jump signal is also one-shot consumable so moving nodes never snaps camera back
    const activeSheet = getActiveSheet(useWorkbookStore.getState().workbook);
    useWorkbookStore.getState().jumpToMatch(activeSheet.id, activeSheet.rootTopicId);
    const topicSig = useWorkbookStore.getState().focusTopicSignal;
    expect(topicSig?.topicId).toBe(activeSheet.rootTopicId);
    useWorkbookStore.getState().consumeFocusTopicSignal(topicSig!.seq);
    expect(useWorkbookStore.getState().focusTopicSignal).toBeNull();

    // Removing selected layer clears selection
    useWorkbookStore.getState().removeInkLayer('layer_b');
    expect(useWorkbookStore.getState().selectedInkLayerId).toBeNull();
    layers = resolveSheetInkLayers(getActiveSheet(useWorkbookStore.getState().workbook));
    expect(layers.some((l) => l.id === 'layer_b')).toBe(false);

    // Undo brings layer_b right back
    useWorkbookStore.getState().undo();
    layers = resolveSheetInkLayers(getActiveSheet(useWorkbookStore.getState().workbook));
    expect(layers.some((l) => l.id === 'layer_b')).toBe(true);
  });
});
