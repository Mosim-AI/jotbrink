import { beforeEach, describe, expect, it } from 'vitest';
import { buildAgentPrompts } from '../core/agentPrompts';
import { applyAtomicOpToWorkbook, mergeWorkbooksThreeWay } from '../core/collabSync';
import { computeSheetLayout } from '../core/layout/mindMapLayout';
import { buildTreeTableModel, computeTreeTableExportLayout } from '../core/layout/treeTableLayout';
import { buildPitchSlides } from '../core/pitchSlides';
import { getThemeById } from '../core/themes';
import {
  addChildTopic,
  addFloatingTopic,
  clearSheetTopics,
  createBlankWorkbook,
  createNewSheet,
  getActiveSheet,
  hasRootTopic,
} from '../core/treeOps';
import { DEFAULT_GLOBAL_SETTINGS } from '../core/linkDisplay';
import { generateHtmlString } from '../io/exportHtml';
import { parseWorkbookFromJson } from '../io/jsonCodec';
import { exportSheetToMarkdown } from '../io/markdownCodec';
import { exportSheetToOpml } from '../io/opmlCodec';
import { exportWorkbookToXmindBlob } from '../io/xmindCodec';
import { useWorkbookStore } from '../store/useWorkbookStore';

function resetStoreWithTwoSheets() {
  const wb = createBlankWorkbook('測試檔');
  const s1 = getActiveSheet(wb);
  const branchA = s1.topics[s1.rootTopicId].childrenIds[0];
  s1.topics[branchA].title = '研究主題 A';
  s1.topics[branchA].note = '重要備註內容';
  s1.topics[branchA].labels = ['核心'];
  const sub1 = addChildTopic(s1, branchA, { title: '子項 1' })!;
  const sub2 = addChildTopic(s1, branchA, { title: '子項 2' })!;
  const sub3 = addChildTopic(s1, branchA, { title: '子項 3' })!;
  addChildTopic(s1, sub1, { title: '孫項 1-1' });

  const s2 = createNewSheet('畫布 2');
  wb.sheets.push(s2);

  useWorkbookStore.setState({
    workbook: wb,
    openWorkbookIds: [wb.id],
    openWorkbooks: { [wb.id]: wb },
    selectedTopicId: s1.rootTopicId,
    selectedTopicIds: [s1.rootTopicId],
    editingTopicId: null,
    focusedTopicId: null,
    clipboardSubtree: null,
    clipboardSubtreeMarkdown: null,
    past: [],
    future: [],
  });

  return { wb, s1Id: s1.id, s2Id: s2.id, branchA, sub1, sub2, sub3 };
}

describe('Wave 3 WP2 (B5): 0-node empty canvas & paste-replace root topic', () => {
  beforeEach(() => {
    resetStoreWithTwoSheets();
  });

  it('allows deleting the root topic directly, clears selection, and supports Ctrl+Z undo', () => {
    const st = useWorkbookStore.getState();
    const s1 = getActiveSheet(st.workbook);
    const rootId = s1.rootTopicId;

    st.removeTopic(rootId);

    const after = useWorkbookStore.getState();
    const sheetAfter = getActiveSheet(after.workbook);
    expect(sheetAfter.rootTopicId).toBe('');
    expect(hasRootTopic(sheetAfter)).toBe(false);
    expect(Object.keys(sheetAfter.topics)).toHaveLength(0);
    expect(after.selectedTopicId).toBeNull();
    expect(after.selectedTopicIds).toEqual([]);

    // Undo restores the root topic and selects it again
    after.undo();
    const restored = useWorkbookStore.getState();
    const restoredSheet = getActiveSheet(restored.workbook);
    expect(restoredSheet.rootTopicId).toBe(rootId);
    expect(hasRootTopic(restoredSheet)).toBe(true);
    expect(restored.selectedTopicId).toBe(rootId);
  });

  it('supports Ctrl+A + batchRemoveTopics and clearCanvasTopics to reach 0 nodes', () => {
    const st = useWorkbookStore.getState();
    st.selectAllTopics();
    const allSelected = useWorkbookStore.getState().selectedTopicIds;
    expect(allSelected.length).toBeGreaterThan(3);

    useWorkbookStore.getState().batchRemoveTopics(allSelected);
    let sheet = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(Object.keys(sheet.topics)).toHaveLength(0);
    expect(sheet.rootTopicId).toBe('');
    expect(useWorkbookStore.getState().selectedTopicId).toBeNull();

    // Undo, then test clearCanvasTopics
    useWorkbookStore.getState().undo();
    sheet = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(Object.keys(sheet.topics).length).toBeGreaterThan(3);

    useWorkbookStore.getState().clearCanvasTopics();
    sheet = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(Object.keys(sheet.topics)).toHaveLength(0);
    expect(sheet.rootTopicId).toBe('');
  });

  it('pastes copied child subtree from Sheet 1 onto cleared 0-node Sheet 2 as the new root topic', () => {
    const { s2Id, branchA } = resetStoreWithTwoSheets();

    // Copy branchA from Sheet 1
    const md = useWorkbookStore.getState().copySubtree(branchA);
    expect(md).toContain('# 研究主題 A');
    expect(useWorkbookStore.getState().clipboardSubtreeMarkdown).toBe(md);

    // Switch to Sheet 2 and clear it to 0 nodes
    useWorkbookStore.getState().switchSheet(s2Id);
    useWorkbookStore.getState().clearCanvasTopics();
    const emptyS2 = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(Object.keys(emptyS2.topics)).toHaveLength(0);

    // Paste onto empty canvas -> becomes new root with balanced level-1 sides
    const ok = useWorkbookStore.getState().pasteSubtree(undefined);
    expect(ok).toBe(true);

    const populatedS2 = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(hasRootTopic(populatedS2)).toBe(true);
    const newRoot = populatedS2.topics[populatedS2.rootTopicId];
    expect(newRoot.title).toBe('研究主題 A');
    expect(newRoot.parentId).toBeNull();
    expect(newRoot.note).toBe('重要備註內容');
    expect(newRoot.labels).toEqual(['核心']);
    expect(newRoot.childrenIds).toHaveLength(3);

    // Level-1 children should be balanced across right & left sides
    const sides = newRoot.childrenIds.map((id) => populatedS2.topics[id].side);
    expect(sides).toContain('right');
    expect(sides).toContain('left');
    // Grandchild preserved
    const firstChild = populatedS2.topics[newRoot.childrenIds[0]];
    expect(firstChild.childrenIds).toHaveLength(1);
    expect(populatedS2.topics[firstChild.childrenIds[0]].title).toBe('孫項 1-1');
  });

  it('directly overwrites Sheet 2 root topic when Sheet 2 root is selected and replaceRoot=true', () => {
    const { s2Id, branchA } = resetStoreWithTwoSheets();
    useWorkbookStore.getState().copySubtree(branchA);

    useWorkbookStore.getState().switchSheet(s2Id);
    const beforeS2 = getActiveSheet(useWorkbookStore.getState().workbook);
    const oldRootId = beforeS2.rootTopicId;
    const oldChildIds = [...beforeS2.topics[oldRootId].childrenIds];
    expect(useWorkbookStore.getState().selectedTopicId).toBe(oldRootId);

    // Paste with replaceRoot: true -> overwrites old root & its default branches
    const ok = useWorkbookStore.getState().pasteSubtree(oldRootId, { replaceRoot: true });
    expect(ok).toBe(true);

    const afterS2 = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(afterS2.rootTopicId).not.toBe(oldRootId);
    expect(afterS2.topics[oldRootId]).toBeUndefined();
    for (const oldCid of oldChildIds) {
      expect(afterS2.topics[oldCid]).toBeUndefined();
    }
    const newRoot = afterS2.topics[afterS2.rootTopicId];
    expect(newRoot.title).toBe('研究主題 A');
    expect(newRoot.childrenIds).toHaveLength(3);
    expect(useWorkbookStore.getState().selectedTopicId).toBe(afterS2.rootTopicId);

    // Ctrl+Z cleanly reverts the overwrite
    useWorkbookStore.getState().undo();
    const revertedS2 = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(revertedS2.rootTopicId).toBe(oldRootId);
    expect(revertedS2.topics[oldRootId]).toBeDefined();
  });

  it('keeps append-under-root behavior when replaceRoot is false/omitted on non-empty sheet', () => {
    const { s2Id, branchA } = resetStoreWithTwoSheets();
    useWorkbookStore.getState().copySubtree(branchA);

    useWorkbookStore.getState().switchSheet(s2Id);
    const beforeS2 = getActiveSheet(useWorkbookStore.getState().workbook);
    const oldRootId = beforeS2.rootTopicId;
    const initialChildCount = beforeS2.topics[oldRootId].childrenIds.length;

    const ok = useWorkbookStore.getState().pasteSubtree(oldRootId);
    expect(ok).toBe(true);

    const afterS2 = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(afterS2.rootTopicId).toBe(oldRootId);
    expect(afterS2.topics[oldRootId].childrenIds).toHaveLength(initialChildCount + 1);
  });

  it('supports pasting structured Markdown, URLs, images, and addChild/addSibling on a 0-node canvas', () => {
    // 1. Single-root Markdown -> becomes root
    useWorkbookStore.getState().clearCanvasTopics();
    expect(
      useWorkbookStore.getState().pasteStructuredText('# 新主題\n- 分支甲\n- 分支乙', undefined)
    ).toBe(true);
    let sheet = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(sheet.topics[sheet.rootTopicId].title).toBe('新主題');
    expect(sheet.topics[sheet.rootTopicId].childrenIds).toHaveLength(2);

    // 2. Replace existing root with single-root Markdown when replaceRoot=true
    const oldRootId = sheet.rootTopicId;
    expect(
      useWorkbookStore
        .getState()
        .pasteStructuredText('# 覆寫主題\n- 項目 1', oldRootId, { replaceRoot: true })
    ).toBe(true);
    sheet = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(sheet.topics[sheet.rootTopicId].title).toBe('覆寫主題');
    expect(sheet.topics[oldRootId]).toBeUndefined();

    // 3. Multi-root bullet list on empty canvas -> creates root from sheet title & attaches list
    useWorkbookStore.getState().clearCanvasTopics();
    expect(useWorkbookStore.getState().pasteStructuredText('- 項目 A\n- 項目 B', undefined)).toBe(true);
    sheet = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(hasRootTopic(sheet)).toBe(true);
    expect(sheet.topics[sheet.rootTopicId].childrenIds).toHaveLength(2);

    // 4. Single URL on empty canvas -> becomes linked root
    useWorkbookStore.getState().clearCanvasTopics();
    useWorkbookStore.getState().pasteUrls(['https://example.com/demo'], undefined);
    sheet = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(hasRootTopic(sheet)).toBe(true);
    expect(sheet.topics[sheet.rootTopicId].link?.url).toBe('https://example.com/demo');

    // 5. Image attachment on empty canvas -> becomes root with image
    useWorkbookStore.getState().clearCanvasTopics();
    const imgId = useWorkbookStore.getState().pasteImageAttachment(
      { dataUrl: 'data:image/png;base64,iVBORw0KGgo=', name: 'cover.png' },
      undefined
    );
    sheet = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(imgId).toBe(sheet.rootTopicId);
    expect(sheet.topics[sheet.rootTopicId].image?.name).toBe('cover.png');

    // 6. addChild on empty canvas -> creates central root topic
    useWorkbookStore.getState().clearCanvasTopics();
    const createdRootId = useWorkbookStore.getState().addChild(undefined, true);
    sheet = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(createdRootId).toBe(sheet.rootTopicId);
    expect(hasRootTopic(sheet)).toBe(true);
  });

  it('keeps floating topics laid out across all structures when only the root topic is deleted', () => {
    const wb = createBlankWorkbook('自由測試');
    const sheet = getActiveSheet(wb);
    const fId = addFloatingTopic(sheet, 240, 120, '保留的自由主題');
    const fChildId = addChildTopic(sheet, fId, { title: '自由子節點' })!;

    // Delete only root, leaving floating topic intact
    useWorkbookStore.setState({ workbook: wb, openWorkbooks: { [wb.id]: wb } });
    useWorkbookStore.getState().removeTopic(sheet.rootTopicId);

    const rootlessSheet = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(rootlessSheet.rootTopicId).toBe('');
    expect(rootlessSheet.topics[fId]).toBeDefined();
    expect(rootlessSheet.topics[fChildId]).toBeDefined();

    for (const structure of ['mind-map', 'tree-chart', 'logic-right', 'logic-left'] as const) {
      const layout = computeSheetLayout(
        { ...rootlessSheet, structure },
        {},
        wb.linkSettings,
        DEFAULT_GLOBAL_SETTINGS
      );
      expect(layout.nodes[fId]).toBeDefined();
      expect(layout.nodes[fChildId]).toBeDefined();
    }
  });

  it('safely persists, exports, merges, builds prompts, and accepts MCP ops on a 0-node empty sheet', async () => {
    const wb = createBlankWorkbook('空畫布回歸');
    const baseWb = structuredClone(wb);
    const sheet = getActiveSheet(wb);
    clearSheetTopics(sheet);

    // JSON persistence round-trip
    const reparsed = parseWorkbookFromJson(JSON.stringify(wb));
    expect(reparsed.sheets[0].rootTopicId).toBe('');
    expect(Object.keys(reparsed.sheets[0].topics)).toHaveLength(0);

    // Layout, TreeTable, Pitch, Exports, AgentPrompts all safe
    const emptySheet = reparsed.sheets[0];
    const theme = getThemeById(emptySheet.themeId);
    const layout = computeSheetLayout(emptySheet, {}, reparsed.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    expect(layout.nodeList).toHaveLength(0);
    expect(buildTreeTableModel(emptySheet).rows).toHaveLength(0);
    expect(
      computeTreeTableExportLayout(emptySheet, reparsed.linkSettings, DEFAULT_GLOBAL_SETTINGS).nodeList
    ).toHaveLength(0);
    expect(buildPitchSlides(emptySheet)).toHaveLength(0);
    expect(exportSheetToMarkdown(emptySheet)).toBe('');
    expect(exportSheetToOpml(reparsed.name, emptySheet)).toBe('');
    const html = generateHtmlString(
      reparsed.name,
      emptySheet,
      layout,
      theme,
      reparsed.linkSettings,
      DEFAULT_GLOBAL_SETTINGS
    );
    expect(html).toContain('<!doctype html>');
    const xmindBlob = await exportWorkbookToXmindBlob(reparsed);
    expect(xmindBlob.size).toBeGreaterThan(0);

    const promptRes = buildAgentPrompts({
      sheet: emptySheet,
      selectedTopicId: '',
      task: 'expand',
      userInput: '幫我規劃產品',
    });
    expect(promptRes.userPrompt).toContain('幫我規劃產品');

    // 3-Way sync merge never writes undefined into topics['']
    const merged = mergeWorkbooksThreeWay(baseWb, wb, structuredClone(wb));
    const mergedSheet = getActiveSheet(merged.merged);
    expect(mergedSheet.rootTopicId).toBe('');
    expect(Object.keys(mergedSheet.topics)).toHaveLength(0);

    // MCP atomic ops on an empty sheet cleanly create a root topic
    const appliedMd = applyAtomicOpToWorkbook(wb, {
      type: 'add_markdown_branches',
      payload: { markdown: '# MCP 建根\n- 子節點 A' },
    });
    expect(appliedMd.changed).toBe(true);
    const afterMdSheet = getActiveSheet(appliedMd.workbook);
    expect(hasRootTopic(afterMdSheet)).toBe(true);
    expect(afterMdSheet.topics[afterMdSheet.rootTopicId].title).toBe('MCP 建根');
    expect(afterMdSheet.topics[afterMdSheet.rootTopicId].childrenIds).toHaveLength(1);
  });
});
