import { describe, expect, it } from 'vitest';
import { computeSheetLayout } from '../core/layout/mindMapLayout';
import {
  buildCubicRelationshipGeometry,
  computeMidpointToCubicOffsets,
  computeRelationshipsLayout,
} from '../core/layout/visualElementsLayout';
import { DEFAULT_GLOBAL_SETTINGS } from '../core/linkDisplay';
import {
  deriveThemeFromPalette,
  evaluateThemeContrast,
  THEME_VARIANT_PRESETS,
} from '../core/themeGenerator';
import { getThemeById } from '../core/themes';
import {
  addChildTopic,
  addFloatingTopic,
  createBlankWorkbook,
  filterTopLevelTopicIds,
  findSpatialNeighbor,
  getActiveSheet,
} from '../core/treeOps';
import { generateSvgString } from '../io/exportSvg';
import { exportWorkbookToXmindBlob, importXmindArchive } from '../io/xmindCodec';
import { useWorkbookStore } from '../store/useWorkbookStore';

describe('Phase 10.1: Logic Chart (Right / Left) layout, elbow vs curve, floating subtrees & .xmind', () => {
  it('lays out all main branches right or left without mutating topic.side, and switches elbow <-> curve', () => {
    const wb = createBlankWorkbook('邏輯圖測試');
    const sheet = getActiveSheet(wb);
    sheet.topics[sheet.rootTopicId].childrenIds = [];

    const m1 = addChildTopic(sheet, sheet.rootTopicId, { title: '原因 A', side: 'left' })!;
    const m2 = addChildTopic(sheet, sheet.rootTopicId, { title: '原因 B', side: 'right' })!;
    const c1 = addChildTopic(sheet, m1, { title: '細項 A-1' })!;
    const f1 = addFloatingTopic(sheet, 480, 120, '獨立自由節點');
    const fc1 = addChildTopic(sheet, f1, { title: '自由子節點' })!;

    // 1. Right Logic Chart (default elbow lines)
    sheet.structure = 'logic-right';
    const rightLayout = computeSheetLayout(sheet, {}, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    const rootR = rightLayout.nodes[sheet.rootTopicId];
    expect(rightLayout.nodes[m1].x).toBeGreaterThan(rootR.x + rootR.width);
    expect(rightLayout.nodes[m2].x).toBeGreaterThan(rootR.x + rootR.width);
    expect(rightLayout.nodes[c1].x).toBeGreaterThan(rightLayout.nodes[m1].x + rightLayout.nodes[m1].width);
    // Original topic.side on m1 must remain untouched for lossless round-trip back to mind-map!
    expect(sheet.topics[m1].side).toBe('left');
    // Floating topic & its child expand rightward
    expect(rightLayout.nodes[f1]?.isFloatingRoot).toBe(true);
    expect(rightLayout.nodes[fc1].x).toBeGreaterThan(rightLayout.nodes[f1].x + rightLayout.nodes[f1].width);
    // Default line style is rounded elbow
    expect(rightLayout.edges.every((e) => e.kind === 'tree-elbow')).toBe(true);
    // Spatial arrow navigation moves right into child & left back to parent
    expect(findSpatialNeighbor(sheet, rightLayout.nodes, m1, 'right')).toBe(c1);
    expect(findSpatialNeighbor(sheet, rightLayout.nodes, c1, 'left')).toBe(m1);

    // 2. Left Logic Chart + Curve line style
    sheet.structure = 'logic-left';
    sheet.logicLineStyle = 'curve';
    const leftLayout = computeSheetLayout(sheet, {}, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    const rootL = leftLayout.nodes[sheet.rootTopicId];
    expect(leftLayout.nodes[m1].x + leftLayout.nodes[m1].width).toBeLessThan(rootL.x);
    expect(leftLayout.nodes[m2].x + leftLayout.nodes[m2].width).toBeLessThan(rootL.x);
    expect(leftLayout.nodes[c1].x + leftLayout.nodes[c1].width).toBeLessThan(leftLayout.nodes[m1].x);
    // Floating child expands leftward
    expect(leftLayout.nodes[fc1].x + leftLayout.nodes[fc1].width).toBeLessThan(leftLayout.nodes[f1].x);
    // Curve style produces bezier edges
    expect(leftLayout.edges.every((e) => e.kind === 'bezier')).toBe(true);
    // Spatial arrow navigation mirrors cleanly (left into child, right back to parent)
    expect(findSpatialNeighbor(sheet, leftLayout.nodes, m1, 'left')).toBe(c1);
    expect(findSpatialNeighbor(sheet, leftLayout.nodes, c1, 'right')).toBe(m1);
  });

  it('round-trips logic-right and logic-left natively via .xmind export & import', async () => {
    const wb = createBlankWorkbook('邏輯圖XMind匯出');
    const sheet = getActiveSheet(wb);
    sheet.structure = 'logic-left';
    addChildTopic(sheet, sheet.rootTopicId, { title: '節點 1' });

    const blob = await exportWorkbookToXmindBlob(wb);
    const imported = await importXmindArchive(await blob.arrayBuffer(), 'logic-left.xmind');
    expect(getActiveSheet(imported).structure).toBe('logic-left');

    sheet.structure = 'logic-right';
    const blob2 = await exportWorkbookToXmindBlob(wb);
    const imported2 = await importXmindArchive(await blob2.arrayBuffer(), 'logic-right.xmind');
    expect(getActiveSheet(imported2).structure).toBe('logic-right');
  });

  it('flips ONLY selected branch(es) and floating topics left/right in Logic Chart without altering other branches or Mind Map side, and unifies cleanly on global toggle', () => {
    const wb = createBlankWorkbook('邏輯圖單分支翻轉測試');
    const sheet = getActiveSheet(wb);
    sheet.structure = 'logic-right';
    sheet.topics[sheet.rootTopicId].childrenIds = [];

    const m1 = addChildTopic(sheet, sheet.rootTopicId, { title: '主幹 A', side: 'right' })!;
    const c1 = addChildTopic(sheet, m1, { title: '子項 A-1' })!;
    const m2 = addChildTopic(sheet, sheet.rootTopicId, { title: '主幹 B', side: 'right' })!;
    const f1 = addFloatingTopic(sheet, 420, 120, '自由主幹');
    const fc1 = addChildTopic(sheet, f1, { title: '自由子項' })!;

    useWorkbookStore.setState({
      workbook: wb,
      past: [],
      future: [],
      selectedTopicId: c1,
      selectedTopicIds: [c1],
    });

    // Selecting nested child c1 and flipping branch flips its owning main branch m1 to LEFT, while m2 stays RIGHT!
    const flipped = useWorkbookStore.getState().flipLogicBranchSide();
    expect(flipped).toBe(1);

    const afterSingleFlip = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(afterSingleFlip.topics[m1].logicSide).toBe('left');
    expect(afterSingleFlip.topics[m1].side).toBe('right'); // Mind Map side preserved!
    expect(afterSingleFlip.topics[m2].logicSide).toBeUndefined();

    const mixedLayout = computeSheetLayout(
      afterSingleFlip,
      {},
      wb.linkSettings,
      DEFAULT_GLOBAL_SETTINGS
    );
    const rootBox = mixedLayout.nodes[afterSingleFlip.rootTopicId];
    // m1 and its child c1 now extend LEFT of root
    expect(mixedLayout.nodes[m1].x + mixedLayout.nodes[m1].width).toBeLessThan(rootBox.x);
    expect(mixedLayout.nodes[c1].x + mixedLayout.nodes[c1].width).toBeLessThan(mixedLayout.nodes[m1].x);
    // m2 stays RIGHT of root
    expect(mixedLayout.nodes[m2].x).toBeGreaterThan(rootBox.x + rootBox.width);

    // Independently flip floating topic f1 to expand leftward
    useWorkbookStore.getState().flipLogicBranchSide([f1]);
    const afterFloatFlip = getActiveSheet(useWorkbookStore.getState().workbook);
    const floatLayout = computeSheetLayout(
      afterFloatFlip,
      {},
      wb.linkSettings,
      DEFAULT_GLOBAL_SETTINGS
    );
    expect(floatLayout.nodes[fc1].x + floatLayout.nodes[fc1].width).toBeLessThan(
      floatLayout.nodes[f1].x
    );

    // Global toggle unifies the entire Logic Chart to LEFT and clears individual overrides
    useWorkbookStore.getState().toggleLogicDirection();
    const afterGlobal = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(afterGlobal.structure).toBe('logic-left');
    expect(afterGlobal.topics[m1].logicSide).toBeUndefined();
    expect(afterGlobal.topics[f1].logicSide).toBeUndefined();
  });
});

describe('Phase 10.1: Multi-select group drag & single-step batch moves', () => {
  it('filters out root and nested descendants from top-level movable selection', () => {
    const wb = createBlankWorkbook('過濾測試');
    const sheet = getActiveSheet(wb);
    sheet.topics[sheet.rootTopicId].childrenIds = [];
    const p1 = addChildTopic(sheet, sheet.rootTopicId, { title: '父 1' })!;
    const c1 = addChildTopic(sheet, p1, { title: '子 1' })!;
    const p2 = addChildTopic(sheet, sheet.rootTopicId, { title: '父 2' })!;

    expect(filterTopLevelTopicIds(sheet, [sheet.rootTopicId, p1, c1, p2])).toEqual([p1, p2]);
  });

  it('moves multiple selected floating topics together on canvas in one undoable step, and batch-reparents to a target node', () => {
    const wb = createBlankWorkbook('群組拖曳測試');
    const sheet = getActiveSheet(wb);
    sheet.topics[sheet.rootTopicId].childrenIds = [];
    const t1 = addChildTopic(sheet, sheet.rootTopicId, { title: '目標分支' })!;
    const s1 = addChildTopic(sheet, sheet.rootTopicId, { title: '待搬移 A' })!;
    const s2 = addChildTopic(sheet, sheet.rootTopicId, { title: '待搬移 B' })!;
    const f1 = addFloatingTopic(sheet, 100, 100, '自由 1');
    const f2 = addFloatingTopic(sheet, 260, 180, '自由 2');

    useWorkbookStore.setState({
      workbook: wb,
      past: [],
      future: [],
      selectedTopicId: f1,
      selectedTopicIds: [f1, f2],
    });

    // 1. Batch move two floating topics together by (+120, +60)
    const movedCanvas = useWorkbookStore.getState().batchMoveTopicsOnCanvas([
      { topicId: f1, kind: 'move-floating', x: 220, y: 160 },
      { topicId: f2, kind: 'move-floating', x: 380, y: 240 },
    ]);
    expect(movedCanvas).toBe(2);

    const afterMove = getActiveSheet(useWorkbookStore.getState().workbook);
    const ref1 = afterMove.floatingTopics?.find((f) => f.topicId === f1);
    const ref2 = afterMove.floatingTopics?.find((f) => f.topicId === f2);
    expect(ref1).toEqual({ topicId: f1, x: 220, y: 160 });
    expect(ref2).toEqual({ topicId: f2, x: 380, y: 240 });

    // Single Ctrl+Z restores both at once
    useWorkbookStore.getState().undo();
    const afterUndo = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(afterUndo.floatingTopics?.find((f) => f.topicId === f1)).toEqual({
      topicId: f1,
      x: 100,
      y: 100,
    });
    expect(afterUndo.floatingTopics?.find((f) => f.topicId === f2)).toEqual({
      topicId: f2,
      x: 260,
      y: 180,
    });

    // 2. Batch move s1 & s2 together as children of t1
    const movedTree = useWorkbookStore.getState().batchMoveTopicsToTarget([s1, s2], t1, 'child');
    expect(movedTree).toBe(2);
    const afterReparent = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(afterReparent.topics[t1].childrenIds).toEqual([s1, s2]);
  });
});

describe('Phase 10.1: MindNode single midpoint relationship curve & arrow modes', () => {
  it('maps MindNode single center handle coordinates 1:1 to exact cubic Bezier midpoint and exports arrowheads', () => {
    const x1 = 100;
    const y1 = 120;
    const x2 = 420;
    const y2 = 240;
    const desiredMidX = 290;
    const desiredMidY = 40;

    const offsets = computeMidpointToCubicOffsets(x1, y1, x2, y2, desiredMidX, desiredMidY);
    const geom = buildCubicRelationshipGeometry(
      x1,
      y1,
      x2,
      y2,
      offsets.cp1Offset,
      offsets.cp2Offset
    );

    expect(Math.abs(geom.midX - desiredMidX)).toBeLessThan(0.25);
    expect(Math.abs(geom.midY - desiredMidY)).toBeLessThan(0.25);
    expect(geom.startArrowPoints.split(' ').length).toBe(3);

    // Verify SVG export respects arrowMode ('both' vs 'none')
    const wb = createBlankWorkbook('關聯線箭頭測試');
    const sheet = getActiveSheet(wb);
    const a = sheet.topics[sheet.rootTopicId].childrenIds[0];
    const b = sheet.topics[sheet.rootTopicId].childrenIds[1];
    sheet.relationships = [
      { id: 'rel_both', sourceTopicId: a, targetTopicId: b, title: '雙向', arrowMode: 'both' },
    ];
    const theme = getThemeById(sheet.themeId);
    const layout = computeSheetLayout(sheet, {}, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    const rels = computeRelationshipsLayout(sheet, layout, theme);
    expect(rels[0].arrowMode).toBe('both');

    const svgBoth = generateSvgString(sheet, layout, theme, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    expect(svgBoth).toContain(rels[0].arrowPoints);
    expect(svgBoth).toContain(rels[0].startArrowPoints);

    sheet.relationships[0].arrowMode = 'none';
    const svgNone = generateSvgString(sheet, layout, theme, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    expect(svgNone).not.toContain(rels[0].arrowPoints);
  });
});

describe('Phase 10.1: Custom Theme 5-style palette variations with WCAG protection', () => {
  it('generates distinct, WCAG-compliant themes across all 5 variation presets in light and dark modes', () => {
    const palette = ['#264653', '#2A9D8F', '#E9C46A', '#F4A261', '#E76F51'];

    for (const isDark of [false, true]) {
      const generated = THEME_VARIANT_PRESETS.map((preset) =>
        deriveThemeFromPalette({
          palette,
          isDark,
          variant: preset.id,
          name: `地中海-${preset.label}`,
        })
      );

      // Every single variation must pass WCAG 2.1 contrast check
      for (const theme of generated) {
        expect(evaluateThemeContrast(theme).overallPass).toBe(true);
      }

      // Variations must produce visually distinct themes (not identical duplicates!)
      const signatures = new Set(
        generated.map((t) => `${t.canvasBg}|${t.rootBg}|${t.branchColors.join(',')}`)
      );
      expect(signatures.size).toBe(THEME_VARIANT_PRESETS.length);
    }
  });
});
