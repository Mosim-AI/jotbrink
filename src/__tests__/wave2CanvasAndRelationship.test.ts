import { describe, expect, it } from 'vitest';
import { computeRelationshipsLayout } from '../core/layout/visualElementsLayout';
import { computeSheetLayout } from '../core/layout/mindMapLayout';
import { getThemeById } from '../core/themes';
import { createBlankWorkbook, getActiveSheet } from '../core/treeOps';
import { generateSvgString } from '../io/exportSvg';
import { useSettingsStore } from '../store/useSettingsStore';
import { useWorkbookStore } from '../store/useWorkbookStore';

describe('Wave 2 — B2 zero-selection & B9 relationship border/empty-title defaults', () => {
  it('B2: allows clearing selection to 0 topics via selectTopic(null), setSelectedTopicIds([]), and toggleTopicSelection', () => {
    const wb = createBlankWorkbook('B2 Selection Test');
    const sheet = getActiveSheet(wb);
    useWorkbookStore.setState({
      workbook: wb,
      selectedTopicId: sheet.rootTopicId,
      selectedTopicIds: [sheet.rootTopicId],
      editingTopicId: null,
    });

    useWorkbookStore.getState().selectTopic(null);
    expect(useWorkbookStore.getState().selectedTopicId).toBeNull();
    expect(useWorkbookStore.getState().selectedTopicIds).toEqual([]);

    useWorkbookStore.getState().selectTopic(sheet.rootTopicId);
    useWorkbookStore.getState().setSelectedTopicIds([]);
    expect(useWorkbookStore.getState().selectedTopicId).toBeNull();
    expect(useWorkbookStore.getState().selectedTopicIds).toEqual([]);

    useWorkbookStore.getState().selectTopic(sheet.rootTopicId);
    useWorkbookStore.getState().toggleTopicSelection(sheet.rootTopicId);
    expect(useWorkbookStore.getState().selectedTopicId).toBeNull();
    expect(useWorkbookStore.getState().selectedTopicIds).toEqual([]);
  });

  it('B9: creates relationships with empty title and showBorder=false by default, and respects showBorder in SVG export', () => {
    const wb = createBlankWorkbook('B9 Relationship Test');
    const sheet = getActiveSheet(wb);
    const root = sheet.topics[sheet.rootTopicId];
    const [childA, childB] = root.childrenIds;
    expect(childA).toBeTruthy();
    expect(childB).toBeTruthy();

    useWorkbookStore.setState({
      workbook: wb,
      selectedTopicId: childA,
      selectedTopicIds: [childA],
      linkingSourceId: childA,
    });

    const relId = useWorkbookStore.getState().completeRelationshipTo(childB);
    expect(relId).toBeTruthy();
    const updatedSheet = getActiveSheet(useWorkbookStore.getState().workbook);
    const rel = updatedSheet.relationships?.find((r) => r.id === relId);
    expect(rel).toBeDefined();
    expect(rel?.title).toBe('');
    expect(rel?.showBorder).toBe(false);

    const currentWb = useWorkbookStore.getState().workbook;
    const theme = getThemeById(updatedSheet.themeId);
    const layout = computeSheetLayout(updatedSheet, {});
    const relGeoms = computeRelationshipsLayout(updatedSheet, layout, theme);
    expect(relGeoms[0]?.showBorder).toBe(false);

    // Empty title -> SVG contains no <text> inside relationship group
    const svgNoTitle = generateSvgString(
      updatedSheet,
      layout,
      theme,
      currentWb.linkSettings,
      useSettingsStore.getState().settings
    );
    const relGroupNoTitle = svgNoTitle.match(/<g id="relationships">[\s\S]*?<\/g>/)?.[0] ?? '';
    expect(relGroupNoTitle).not.toContain('<text ');

    // With title & showBorder=false -> SVG renders text without colored stroke border rect
    useWorkbookStore.getState().updateRelationship(relId!, { title: '依賴關係', showBorder: false });
    const wbBorderless = useWorkbookStore.getState().workbook;
    const sheetBorderless = getActiveSheet(wbBorderless);
    const svgBorderless = generateSvgString(
      sheetBorderless,
      layout,
      theme,
      wbBorderless.linkSettings,
      useSettingsStore.getState().settings
    );
    const relGroupBorderless = svgBorderless.match(/<g id="relationships">[\s\S]*?<\/g>/)?.[0] ?? '';
    expect(relGroupBorderless).toContain('依賴關係');
    expect(relGroupBorderless).toContain('stroke="none"');

    // With title & showBorder=true -> SVG renders bordered pill rect
    useWorkbookStore.getState().updateRelationship(relId!, { showBorder: true });
    const wbBordered = useWorkbookStore.getState().workbook;
    const sheetBordered = getActiveSheet(wbBordered);
    const svgBordered = generateSvgString(
      sheetBordered,
      layout,
      theme,
      wbBordered.linkSettings,
      useSettingsStore.getState().settings
    );
    const relGroupBordered = svgBordered.match(/<g id="relationships">[\s\S]*?<\/g>/)?.[0] ?? '';
    expect(relGroupBordered).toContain('依賴關係');
    expect(relGroupBordered).toContain('stroke-width="1.2"');
  });
});
