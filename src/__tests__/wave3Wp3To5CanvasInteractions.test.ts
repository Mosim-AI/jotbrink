import { beforeEach, describe, expect, it } from 'vitest';
import { mergeWorkbooksThreeWay } from '../core/collabSync';
import {
  computeReorderIndicatorGeometry,
  resolveNodeDropPlacement,
  resolveTopicGapReorderTarget,
} from '../core/layout/dragDropResolver';
import { computeSheetLayout } from '../core/layout/mindMapLayout';
import {
  buildCubicRelationshipGeometry,
  computeDynamicMidpointRelationship,
  computeNodeAnchorSide,
  computeRelationshipsLayout,
  getNodeSideAnchor,
} from '../core/layout/visualElementsLayout';
import { DEFAULT_GLOBAL_SETTINGS } from '../core/linkDisplay';
import { getThemeById } from '../core/themes';
import {
  addChildTopic,
  addFloatingTopic,
  createBlankWorkbook,
  getActiveSheet,
  moveTopic,
} from '../core/treeOps';
import { generateSvgString } from '../io/exportSvg';
import { useWorkbookStore } from '../store/useWorkbookStore';

describe('Wave 3 WP3 — B8 MindNode vertical gap drag-reorder & B11 free root dragging', () => {
  beforeEach(() => {
    const wb = createBlankWorkbook('WP3 Drag & Root Test');
    const sheet = getActiveSheet(wb);
    useWorkbookStore.setState({
      workbook: wb,
      openWorkbooks: { [wb.id]: wb },
      openWorkbookIds: [wb.id],
      selectedTopicId: sheet.rootTopicId,
      selectedTopicIds: [sheet.rootTopicId],
      past: [],
      future: [],
    });
  });

  it('B8: resolves MindNode vertical reorder slots directly below/above siblings in gaps across Mind Map, Logic Chart, and Tree Chart', () => {
    const wb = createBlankWorkbook('B8 Reorder Test');
    const sheet = getActiveSheet(wb);
    sheet.topics[sheet.rootTopicId].childrenIds = [];

    const a = addChildTopic(sheet, sheet.rootTopicId, { title: 'Branch A', side: 'right' })!;
    const b = addChildTopic(sheet, sheet.rootTopicId, { title: 'Branch B', side: 'right' })!;
    const c = addChildTopic(sheet, sheet.rootTopicId, { title: 'Branch C', side: 'right' })!;
    const aChild = addChildTopic(sheet, a, { title: 'A Child' })!;

    const layout = computeSheetLayout(sheet, {}, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    const lb = layout.nodes[b];
    const lc = layout.nodes[c];

    // 1. Dragging A into the vertical gap directly below B (between B and C) snaps to reorder after B / before C!
    const belowBY = lb.y + lb.height + 6;
    const gapBelowB = resolveTopicGapReorderTarget(
      sheet,
      layout,
      a,
      [a],
      lb.x + lb.width / 2,
      belowBY,
      false
    );
    expect(gapBelowB).not.toBeNull();
    expect(
      (gapBelowB?.targetId === b && gapBelowB?.placement === 'after') ||
        (gapBelowB?.targetId === c && gapBelowB?.placement === 'before')
    ).toBe(true);
    expect(gapBelowB?.indicator).toBeDefined();

    // Executing moveTopic with that resolved target places A right after B -> [b, a, c]
    const moved = moveTopic(sheet, a, gapBelowB!.targetId, gapBelowB!.placement, gapBelowB!.sideHint);
    expect(moved).toBe(true);
    expect(sheet.topics[sheet.rootTopicId].childrenIds).toEqual([b, a, c]);

    // 2. Dragging C below A (now middle) or above B snaps cleanly
    const layout2 = computeSheetLayout(sheet, {}, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    const lb2 = layout2.nodes[b];
    const aboveB = resolveTopicGapReorderTarget(
      sheet,
      layout2,
      c,
      [c],
      lb2.x + lb2.width / 2,
      lb2.y - 12,
      false
    );
    expect(aboveB?.targetId).toBe(b);
    expect(aboveB?.placement).toBe('before');

    // 3. Alt-key bypasses reorder corridor so user can detach as floating topic
    const altBypass = resolveTopicGapReorderTarget(
      sheet,
      layout2,
      c,
      [c],
      lb2.x + lb2.width / 2,
      lb2.y - 12,
      true
    );
    expect(altBypass).toBeNull();

    // 4. Dragging far outside sibling column corridor returns null (preserves main-branch free offset / detach)
    const farRight = resolveTopicGapReorderTarget(
      sheet,
      layout2,
      c,
      [c],
      lb2.x + lb2.width + 180,
      lb2.y + lb2.height / 2,
      false
    );
    expect(farRight).toBeNull();

    // 5. Never resolves onto a descendant of the dragged node
    const laChild = layout2.nodes[aChild];
    const ontoDescendant = resolveTopicGapReorderTarget(
      sheet,
      layout2,
      a,
      [a],
      laChild.x + laChild.width / 2,
      laChild.y + laChild.height + 6,
      false
    );
    expect(ontoDescendant).toBeNull();

    // 6. No-op reorder (dragging B right above A when B is already immediately above A) returns null
    const noop = resolveTopicGapReorderTarget(
      sheet,
      layout2,
      b,
      [b],
      lb2.x + lb2.width / 2,
      lb2.y + lb2.height + 4,
      false
    );
    expect(noop).toBeNull();

    // 7. Generous node card drop placement zones (32% top / 36% child / 32% bottom)
    expect(resolveNodeDropPlacement(false, 0.5, 0.28)).toEqual({ placement: 'before' });
    expect(resolveNodeDropPlacement(false, 0.5, 0.5)).toEqual({ placement: 'child' });
    expect(resolveNodeDropPlacement(false, 0.5, 0.72)).toEqual({ placement: 'after' });
    expect(resolveNodeDropPlacement(true, 0.2, 0.5)).toEqual({ placement: 'child', sideHint: 'left' });
    expect(resolveNodeDropPlacement(true, 0.8, 0.5)).toEqual({ placement: 'child', sideHint: 'right' });

    // 8. Tree Chart vertical gap reorder works too
    sheet.structure = 'tree-chart';
    const treeLayout = computeSheetLayout(sheet, {}, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    const tc = treeLayout.nodes[c];
    const indicatorAfterC = computeReorderIndicatorGeometry(sheet, treeLayout, c, 'after');
    expect(indicatorAfterC).not.toBeNull();
    expect(indicatorAfterC!.y).toBeGreaterThan(tc.y + tc.height);
    const treeBelowC = resolveTopicGapReorderTarget(
      sheet,
      treeLayout,
      b,
      [b],
      tc.x + tc.width / 2,
      tc.y + tc.height + 10,
      false
    );
    expect(treeBelowC?.targetId).toBe(c);
    expect(treeBelowC?.placement).toBe('after');
    expect(lc).toBeDefined();
  });

  it('B8: syncs logicSide when reordering level-1 branches across sides in Logic Chart', () => {
    const wb = createBlankWorkbook('B8 Logic Side');
    const sheet = getActiveSheet(wb);
    sheet.structure = 'logic-right';
    sheet.topics[sheet.rootTopicId].childrenIds = [];

    const rightBranch = addChildTopic(sheet, sheet.rootTopicId, { title: 'Right 1' })!;
    const leftBranch = addChildTopic(sheet, sheet.rootTopicId, { title: 'Left 1' })!;
    sheet.topics[leftBranch].logicSide = 'left';

    const ok = moveTopic(sheet, rightBranch, leftBranch, 'after', 'left');
    expect(ok).toBe(true);
    expect(sheet.topics[rightBranch].logicSide).toBe('left');
  });

  it('B11: moves root + entire main tree freely across all canvas structures while keeping floating topics independent, undoable, merge-safe, and resettable', () => {
    const wb = useWorkbookStore.getState().workbook;
    const sheet = getActiveSheet(wb);
    const mainId = sheet.topics[sheet.rootTopicId].childrenIds[0];
    const floatId = addFloatingTopic(sheet, 420, -180, 'Independent Floating');
    useWorkbookStore.setState({ workbook: wb, openWorkbooks: { [wb.id]: wb } });

    const structures: Array<'mind-map' | 'logic-right' | 'logic-left' | 'tree-chart'> = [
      'mind-map',
      'logic-right',
      'logic-left',
      'tree-chart',
    ];

    for (const structure of structures) {
      useWorkbookStore.getState().setStructure(structure);
      useWorkbookStore.getState().setRootFreeOffset(null);
      const s = getActiveSheet(useWorkbookStore.getState().workbook);

      const baseLayout = computeSheetLayout(s, {}, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
      const baseRoot = baseLayout.nodes[s.rootTopicId];
      const baseMain = baseLayout.nodes[mainId];
      const baseFloat = baseLayout.nodes[floatId];

      useWorkbookStore.getState().setRootFreeOffset({ dx: 168, dy: -96 });
      const shiftedSheet = getActiveSheet(useWorkbookStore.getState().workbook);
      const shiftedLayout = computeSheetLayout(
        shiftedSheet,
        {},
        wb.linkSettings,
        DEFAULT_GLOBAL_SETTINGS
      );

      expect(shiftedLayout.nodes[shiftedSheet.rootTopicId].x).toBeCloseTo(baseRoot.x + 168, 1);
      expect(shiftedLayout.nodes[shiftedSheet.rootTopicId].y).toBeCloseTo(baseRoot.y - 96, 1);
      expect(shiftedLayout.nodes[mainId].x).toBeCloseTo(baseMain.x + 168, 1);
      expect(shiftedLayout.nodes[mainId].y).toBeCloseTo(baseMain.y - 96, 1);
      // Floating topic stays at its own world coordinate
      expect(shiftedLayout.nodes[floatId].x).toBeCloseTo(baseFloat.x, 1);
      expect(shiftedLayout.nodes[floatId].y).toBeCloseTo(baseFloat.y, 1);
    }

    // Undo restores prior root offset
    useWorkbookStore.getState().undo();
    expect(
      getActiveSheet(useWorkbookStore.getState().workbook).topics[sheet.rootTopicId].freeOffset
    ).toBeUndefined();

    // Batch move root + companion floating topic in a single undoable step
    const moved = useWorkbookStore.getState().batchMoveTopicsOnCanvas([
      { topicId: sheet.rootTopicId, kind: 'offset-root', freeOffset: { dx: 120, dy: 48 } },
      { topicId: floatId, kind: 'move-floating', x: 540, y: -132 },
    ]);
    expect(moved).toBe(2);
    const afterBatch = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(afterBatch.topics[afterBatch.rootTopicId].freeOffset).toEqual({ dx: 120, dy: 48 });
    expect(afterBatch.floatingTopics?.find((f) => f.topicId === floatId)).toEqual({
      topicId: floatId,
      x: 540,
      y: -132,
    });

    // 3-way merge preserves root.freeOffset
    const baseMerge = createBlankWorkbook('Merge Root Offset');
    const localMerge = structuredClone(baseMerge);
    const remoteMerge = structuredClone(baseMerge);
    const rId = getActiveSheet(baseMerge).rootTopicId;
    getActiveSheet(localMerge).topics[rId].freeOffset = { dx: 144, dy: -72 };
    const merged = mergeWorkbooksThreeWay(baseMerge, localMerge, remoteMerge);
    expect(getActiveSheet(merged.merged).topics[rId].freeOffset).toEqual({ dx: 144, dy: -72 });

    // resetAllBranchOffsets resets root.freeOffset cleanly back to auto-aligned origin
    useWorkbookStore.getState().resetAllBranchOffsets();
    expect(
      getActiveSheet(useWorkbookStore.getState().workbook).topics[sheet.rootTopicId].freeOffset
    ).toBeUndefined();
  });
});

describe('Wave 3 WP4 — B10 MindNode dynamic relationship side anchor snapping', () => {
  it('selects Euclidean box-Voronoi sides accurately for wide pills and tall cards', () => {
    const wideNode = { x: 0, y: 200, width: 200, height: 36 };
    // Directly above the right half of a wide node -> TOP (not right!)
    expect(computeNodeAnchorSide(wideNode, 170, 160)).toBe('top');
    // Clearly to the right & slightly above -> RIGHT
    expect(computeNodeAnchorSide(wideNode, 320, 190)).toBe('right');
    // Directly below -> BOTTOM
    expect(computeNodeAnchorSide(wideNode, 80, 290)).toBe('bottom');
    // Clearly left -> LEFT
    expect(computeNodeAnchorSide(wideNode, -80, 218)).toBe('left');
  });

  it('dynamically snaps both relationship anchors as midpoint control handle is dragged around nodes (MindNode behavior)', () => {
    // Matches reference MindNode geometry: source bottom-left, target mid-right
    const src = { x: 0, y: 200, width: 110, height: 36 };
    const tgt = { x: 320, y: 90, width: 96, height: 46 };

    // Drag midpoint UP-LEFT above source -> source snaps to TOP, target snaps to LEFT
    const archUp = computeDynamicMidpointRelationship(src, tgt, 90, 20);
    expect(archUp.sourceAnchor).toBe('top');
    expect(archUp.targetAnchor).toBe('left');
    expect({ x: archUp.x1, y: archUp.y1 }).toEqual(getNodeSideAnchor(src, 'top'));
    expect({ x: archUp.x2, y: archUp.y2 }).toEqual(getNodeSideAnchor(tgt, 'left'));

    // Resulting cubic curve passes EXACTLY through dragged midpoint (90, 20)
    const geomUp = buildCubicRelationshipGeometry(
      archUp.x1,
      archUp.y1,
      archUp.x2,
      archUp.y2,
      archUp.cp1Offset,
      archUp.cp2Offset
    );
    expect(Math.abs(geomUp.midX - 90)).toBeLessThan(0.25);
    expect(Math.abs(geomUp.midY - 20)).toBeLessThan(0.25);

    // Drag midpoint far BELOW both nodes -> both snap to BOTTOM
    const archDown = computeDynamicMidpointRelationship(src, tgt, 200, 360);
    expect(archDown.sourceAnchor).toBe('bottom');
    expect(archDown.targetAnchor).toBe('bottom');

    // Drag midpoint to the far RIGHT of target -> target snaps to RIGHT
    const archFarRight = computeDynamicMidpointRelationship(src, tgt, 520, 160);
    expect(archFarRight.targetAnchor).toBe('right');
  });

  it('persists snapped anchors through computeRelationshipsLayout, SVG export, and resetRelationshipCurve', () => {
    const wb = createBlankWorkbook('B10 Persist & SVG');
    const sheet = getActiveSheet(wb);
    const [childA, childB] = sheet.topics[sheet.rootTopicId].childrenIds;

    useWorkbookStore.setState({
      workbook: wb,
      openWorkbooks: { [wb.id]: wb },
      openWorkbookIds: [wb.id],
      linkingSourceId: childA,
    });

    const relId = useWorkbookStore.getState().completeRelationshipTo(childB)!;
    const layout = computeSheetLayout(
      getActiveSheet(useWorkbookStore.getState().workbook),
      {},
      wb.linkSettings,
      DEFAULT_GLOBAL_SETTINGS
    );
    const srcL = layout.nodes[childA];
    const tgtL = layout.nodes[childB];
    const dyn = computeDynamicMidpointRelationship(
      srcL,
      tgtL,
      srcL.x + srcL.width / 2,
      Math.min(srcL.y, tgtL.y) - 160
    );

    useWorkbookStore.getState().updateRelationship(relId, {
      cp1Offset: dyn.cp1Offset,
      cp2Offset: dyn.cp2Offset,
      sourceAnchor: dyn.sourceAnchor,
      targetAnchor: dyn.targetAnchor,
    });

    const updatedSheet = getActiveSheet(useWorkbookStore.getState().workbook);
    const theme = getThemeById(updatedSheet.themeId);
    const relGeoms = computeRelationshipsLayout(updatedSheet, layout, theme);
    expect(relGeoms[0].sourceAnchor).toBe(dyn.sourceAnchor);
    expect(relGeoms[0].targetAnchor).toBe(dyn.targetAnchor);
    expect(relGeoms[0].x1).toBeCloseTo(dyn.x1, 1);
    expect(relGeoms[0].y1).toBeCloseTo(dyn.y1, 1);

    const svg = generateSvgString(
      updatedSheet,
      layout,
      theme,
      wb.linkSettings,
      DEFAULT_GLOBAL_SETTINGS
    );
    expect(svg).toContain(`M ${dyn.x1.toFixed(1)} ${dyn.y1.toFixed(1)}`);

    // Reset curve clears anchors & offsets cleanly
    useWorkbookStore.getState().resetRelationshipCurve(relId);
    const afterReset = getActiveSheet(useWorkbookStore.getState().workbook).relationships?.[0];
    expect(afterReset?.cp1Offset).toBeUndefined();
    expect(afterReset?.cp2Offset).toBeUndefined();
    expect(afterReset?.sourceAnchor).toBeUndefined();
    expect(afterReset?.targetAnchor).toBeUndefined();
  });
});
