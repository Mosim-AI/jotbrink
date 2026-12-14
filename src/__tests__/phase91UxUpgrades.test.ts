import { beforeEach, describe, expect, it } from 'vitest';
import { extractImagesFromDataTransfer } from '../core/imageUtils';
import { computeSheetLayout } from '../core/layout/mindMapLayout';
import { DEFAULT_GLOBAL_SETTINGS } from '../core/linkDisplay';
import {
  collectSiblingIds,
  collectSubtreeIds,
  createWelcomeWorkbook,
  detachTopicToFloating,
  getActiveSheet,
  isFloatingRoot,
  snapCoordinateToGrid,
} from '../core/treeOps';
import { useSettingsStore } from '../store/useSettingsStore';
import { useWorkbookStore } from '../store/useWorkbookStore';

const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('Phase 9.1: Image Child Paste, Node Detach/Free Offset, Snap-to-Grid & Multi-Select Inspector', () => {
  beforeEach(() => {
    const wb = createWelcomeWorkbook();
    const sheet = getActiveSheet(wb);
    useSettingsStore.setState({
      settings: { ...DEFAULT_GLOBAL_SETTINGS },
    });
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

  it('defaults Ctrl+V image paste to creating a child topic, while Ctrl+Shift+V (replaceExisting) attaches to selected topic', () => {
    const store = useWorkbookStore.getState();
    const sheet = getActiveSheet(store.workbook);
    const branchId = sheet.topics[sheet.rootTopicId].childrenIds[0];
    const initialChildCount = sheet.topics[branchId].childrenIds.length;

    // 1. Default behavior ('child'): pastes as a NEW child topic under branchId
    const createdId = store.pasteImageAttachment(
      { dataUrl: TINY_PNG_DATA_URL, width: 200, name: 'screenshot1.png' },
      branchId
    );
    const afterChildPaste = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(createdId).not.toBe(branchId);
    expect(afterChildPaste.topics[branchId].image).toBeUndefined();
    expect(afterChildPaste.topics[branchId].childrenIds.length).toBe(initialChildCount + 1);
    expect(afterChildPaste.topics[createdId!]?.image?.dataUrl).toBe(TINY_PNG_DATA_URL);

    // 2. Explicit replaceExisting (Ctrl+Shift+V or drag onto node): attaches directly to branchId
    const attachedId = useWorkbookStore.getState().pasteImageAttachment(
      { dataUrl: TINY_PNG_DATA_URL, width: 180, name: 'direct.png' },
      branchId,
      { replaceExisting: true }
    );
    const afterDirectAttach = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(attachedId).toBe(branchId);
    expect(afterDirectAttach.topics[branchId].image?.name).toBe('direct.png');
  });

  it('snaps coordinates cleanly to background dot grid and detaches branches with full subtrees to floating topics', () => {
    expect(snapCoordinateToGrid(53, 24)).toBe(48);
    expect(snapCoordinateToGrid(60, 24)).toBe(72);
    expect(snapCoordinateToGrid(-35, 24)).toBe(-24);

    const wb = createWelcomeWorkbook();
    const sheet = getActiveSheet(wb);
    const branchId = sheet.topics[sheet.rootTopicId].childrenIds[0];
    const grandChildren = [...sheet.topics[branchId].childrenIds];
    expect(grandChildren.length).toBeGreaterThan(0);

    const ok = detachTopicToFloating(sheet, branchId, 312, -144);
    expect(ok).toBe(true);
    expect(isFloatingRoot(sheet, branchId)).toBe(true);
    expect(sheet.topics[branchId].parentId).toBeNull();
    expect(sheet.topics[sheet.rootTopicId].childrenIds).not.toContain(branchId);
    // Entire subtree stays attached underneath the detached floating topic!
    expect(sheet.topics[branchId].childrenIds).toEqual(grandChildren);
    const floatingRef = sheet.floatingTopics?.find((f) => f.topicId === branchId);
    expect(floatingRef).toEqual({ topicId: branchId, x: 312, y: -144 });

    // Store action moveFloatingTopic updates position accurately
    useWorkbookStore.setState({ workbook: wb, openWorkbooks: { [wb.id]: wb } });
    useWorkbookStore.getState().moveFloatingTopic(branchId, 480, 96);
    const movedRef = getActiveSheet(useWorkbookStore.getState().workbook).floatingTopics?.find(
      (f) => f.topicId === branchId
    );
    expect(movedRef).toEqual({ topicId: branchId, x: 480, y: 96 });
  });

  it('applies freeOffset to Level-1 main branches shifting their full subtree and resets cleanly via resetAllBranchOffsets', () => {
    const wb = useWorkbookStore.getState().workbook;
    const sheet = getActiveSheet(wb);
    const mainId = sheet.topics[sheet.rootTopicId].childrenIds[0];
    const childId = sheet.topics[mainId].childrenIds[0];

    const baseLayout = computeSheetLayout(sheet, {}, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    const baseMain = baseLayout.nodes[mainId];
    const baseChild = baseLayout.nodes[childId];

    useWorkbookStore.getState().setMainBranchFreeOffset(mainId, { dx: 96, dy: -48 });
    const shiftedSheet = getActiveSheet(useWorkbookStore.getState().workbook);
    const shiftedLayout = computeSheetLayout(shiftedSheet, {}, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);

    expect(shiftedLayout.nodes[mainId].x).toBeCloseTo(baseMain.x + 96, 1);
    expect(shiftedLayout.nodes[mainId].y).toBeCloseTo(baseMain.y - 48, 1);
    expect(shiftedLayout.nodes[childId].x).toBeCloseTo(baseChild.x + 96, 1);
    expect(shiftedLayout.nodes[childId].y).toBeCloseTo(baseChild.y - 48, 1);

    useWorkbookStore.getState().resetAllBranchOffsets();
    const resetSheet = getActiveSheet(useWorkbookStore.getState().workbook);
    const resetLayout = computeSheetLayout(resetSheet, {}, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    expect(resetSheet.topics[mainId].freeOffset).toBeUndefined();
    expect(resetLayout.nodes[mainId].x).toBeCloseTo(baseMain.x, 1);
    expect(resetLayout.nodes[mainId].y).toBeCloseTo(baseMain.y, 1);
  });

  it('supports selectSubtree, selectSiblings, and full multi-select batch style/marker/reset operations', () => {
    const wb = useWorkbookStore.getState().workbook;
    const sheet = getActiveSheet(wb);
    const rootChildren = sheet.topics[sheet.rootTopicId].childrenIds;
    const b1 = rootChildren[0];

    const subtreeIds = collectSubtreeIds(sheet, b1);
    expect(subtreeIds.length).toBeGreaterThanOrEqual(3);
    expect(subtreeIds[0]).toBe(b1);

    const siblingIds = collectSiblingIds(sheet, b1);
    expect(siblingIds).toEqual(rootChildren);

    useWorkbookStore.getState().selectSubtree(b1);
    expect(useWorkbookStore.getState().selectedTopicIds).toEqual(subtreeIds);

    // Batch update shape, bold, fill color, and text color across entire subtree
    useWorkbookStore.getState().batchUpdateTopicStyle(subtreeIds, {
      shape: 'pill',
      bold: true,
      bgColor: '#EEF2FF',
      textColor: '#3730A3',
    });

    // Batch toggle marker (adds to all, then second call removes from all)
    useWorkbookStore.getState().batchToggleMarker(subtreeIds, 'sym-star');
    const afterAdd = getActiveSheet(useWorkbookStore.getState().workbook);
    for (const id of subtreeIds) {
      expect(afterAdd.topics[id].style).toMatchObject({
        shape: 'pill',
        bold: true,
        bgColor: '#EEF2FF',
        textColor: '#3730A3',
      });
      expect(afterAdd.topics[id].markers).toContain('sym-star');
    }

    useWorkbookStore.getState().batchToggleMarker(subtreeIds, 'sym-star');
    const afterRemove = getActiveSheet(useWorkbookStore.getState().workbook);
    for (const id of subtreeIds) {
      expect(afterRemove.topics[id].markers ?? []).not.toContain('sym-star');
    }

    useWorkbookStore.getState().batchResetStyle(subtreeIds);
    const afterReset = getActiveSheet(useWorkbookStore.getState().workbook);
    for (const id of subtreeIds) {
      expect(afterReset.topics[id].style).toBeUndefined();
    }
  });

  it('batch-resizes multiple selected images down to 64px minimum and batch-removes images cleanly', () => {
    const store = useWorkbookStore.getState();
    const sheet = getActiveSheet(store.workbook);
    const branchId = sheet.topics[sheet.rootTopicId].childrenIds[0];

    const img1 = store.pasteImageAttachment(
      { dataUrl: TINY_PNG_DATA_URL, width: 220, naturalWidth: 400, naturalHeight: 200, name: 'a.png' },
      branchId
    )!;
    const img2 = useWorkbookStore.getState().pasteImageAttachment(
      { dataUrl: TINY_PNG_DATA_URL, width: 280, naturalWidth: 600, naturalHeight: 300, name: 'b.png' },
      branchId
    )!;

    // Batch resize both images down to 64px (and verify clamp floor at 64px)
    useWorkbookStore.getState().batchUpdateTopicImageWidth([img1, img2], 64);
    const after64 = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(after64.topics[img1].image?.width).toBe(64);
    expect(after64.topics[img2].image?.width).toBe(64);

    useWorkbookStore.getState().batchUpdateTopicImageWidth([img1, img2], 20);
    const afterClamp = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(afterClamp.topics[img1].image?.width).toBe(64);
    expect(afterClamp.topics[img2].image?.width).toBe(64);

    // Batch resize to 140px
    useWorkbookStore.getState().batchUpdateTopicImageWidth([img1, img2], 140);
    const after140 = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(after140.topics[img1].image?.width).toBe(140);
    expect(after140.topics[img2].image?.width).toBe(140);

    // Batch remove images
    useWorkbookStore.getState().batchRemoveTopicImages([img1, img2]);
    const afterRemove = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(afterRemove.topics[img1].image).toBeUndefined();
    expect(afterRemove.topics[img2].image).toBeUndefined();
  });

  it('renders detached floating topics and their full subtrees consistently in Tree Chart layout', () => {
    const wb = createWelcomeWorkbook();
    const sheet = getActiveSheet(wb);
    sheet.structure = 'tree-chart';
    const branchId = sheet.topics[sheet.rootTopicId].childrenIds[0];
    const childId = sheet.topics[branchId].childrenIds[0];

    expect(detachTopicToFloating(sheet, branchId, 360, 120)).toBe(true);

    const treeLayout = computeSheetLayout(sheet, {}, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    expect(treeLayout.nodes[branchId]).toBeDefined();
    expect(treeLayout.nodes[branchId].isFloatingRoot).toBe(true);
    expect(treeLayout.nodes[branchId].x).toBe(360);
    expect(treeLayout.nodes[branchId].y).toBe(120);
    // Child inside the detached floating subtree MUST also be laid out with a tree-elbow edge!
    expect(treeLayout.nodes[childId]).toBeDefined();
    expect(treeLayout.edges.some((e) => e.fromId === branchId && e.toId === childId)).toBe(true);
  });

  it('extractImagesFromDataTransfer never duplicates a screenshot exposed in both dt.items and dt.files with different lastModified', () => {
    const fileFromItems = new File([new Uint8Array([1, 2, 3, 4])], 'image.png', {
      type: 'image/png',
      lastModified: 1700000000100,
    });
    const fileFromFiles = new File([new Uint8Array([1, 2, 3, 4])], 'image.png', {
      type: 'image/png',
      lastModified: 1700000000101, // 1ms later — exact Windows Chromium clipboard screenshot behavior!
    });

    const mockDt = {
      items: [
        {
          kind: 'file',
          type: 'image/png',
          getAsFile: () => fileFromItems,
        },
      ],
      files: [fileFromFiles],
    } as unknown as DataTransfer;

    const extracted = extractImagesFromDataTransfer(mockDt);
    expect(extracted).toHaveLength(1);
    expect(extracted[0]).toBe(fileFromItems);

    // Fallback to dt.files when dt.items has no image entries
    const filesOnlyDt = {
      items: [],
      files: [fileFromFiles],
    } as unknown as DataTransfer;
    expect(extractImagesFromDataTransfer(filesOnlyDt)).toHaveLength(1);
  });

  it('pasteUrls ALWAYS inserts links as child nodes under the selected topic (never overwrites placeholder/floating topics)', () => {
    useSettingsStore.setState((s) => ({
      settings: { ...s.settings, autoFetchLinkOnPaste: false },
    }));

    const store = useWorkbookStore.getState();
    const floatingId = store.createFloatingTopic(240, 180, '自由主題');
    expect(floatingId).toBeTruthy();

    useWorkbookStore.getState().pasteUrls(['https://example.com/article'], floatingId);

    const sheet = getActiveSheet(useWorkbookStore.getState().workbook);
    const parent = sheet.topics[floatingId];
    // Selected floating topic must NOT be overwritten
    expect(parent.title).toBe('自由主題');
    expect(parent.link).toBeUndefined();
    expect(parent.childrenIds).toHaveLength(1);

    const child = sheet.topics[parent.childrenIds[0]];
    expect(child.parentId).toBe(floatingId);
    expect(child.link?.url).toBe('https://example.com/article');

    // Also verify regular newly-added placeholder child topic ('子主題') is NOT overwritten either
    const subId = useWorkbookStore.getState().addChild(sheet.rootTopicId, false)!;
    useWorkbookStore.getState().pasteUrls(['https://x.com/vercel/status/1683920951807971329'], subId);
    const sheet2 = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(sheet2.topics[subId].link).toBeUndefined();
    expect(sheet2.topics[subId].childrenIds).toHaveLength(1);
    expect(sheet2.topics[sheet2.topics[subId].childrenIds[0]].link?.mediaType).toBe('tweet');
  });
});
