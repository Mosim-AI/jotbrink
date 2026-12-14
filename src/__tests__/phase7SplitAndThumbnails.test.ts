import { describe, expect, it } from 'vitest';
import { computeSheetLayout, estimateTopicSize } from '../core/layout/mindMapLayout';
import { DEFAULT_GLOBAL_SETTINGS, THUMBNAIL_DIMENSIONS } from '../core/linkDisplay';
import {
  parseInlineMarkdown,
  parseMarkdownBlocks,
  toggleMarkdownCheckboxAtLine,
} from '../core/markdownRender';
import { getThemeById } from '../core/themes';
import { addChildTopic, createBlankWorkbook, getActiveSheet } from '../core/treeOps';
import { generateSvgString } from '../io/exportSvg';
import { useWorkbookStore } from '../store/useWorkbookStore';

describe('Phase 7 — 64px xs Thumbnails, Markdown Note Split Pane & Dual-Workbook Split View', () => {
  it('supports 64px (xs) compact horizontal thumbnail layout and SVG export', () => {
    expect(THUMBNAIL_DIMENSIONS.xs).toEqual({ width: 64, height: 36 });

    const wb = createBlankWorkbook('極小縮圖測試');
    wb.linkSettings.thumbnailSize = 'xs';
    wb.linkSettings.displayMode = 'both';
    const sheet = getActiveSheet(wb);
    const linkId = addChildTopic(sheet, sheet.rootTopicId, { title: 'YouTube 教學影片標題' })!;
    sheet.topics[linkId].link = {
      url: 'https://www.youtube.com/watch?v=demo123',
      mediaType: 'video',
      fetchedTitle: 'YouTube 教學影片標題',
      siteName: 'YouTube',
      thumbnailDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      status: 'ready',
      displayModeOverride: 'inherit',
    };

    const estBoth = estimateTopicSize(
      sheet.topics[linkId],
      1,
      wb.linkSettings,
      DEFAULT_GLOBAL_SETTINGS
    );
    expect(estBoth.height).toBe(52);
    expect(estBoth.width).toBeGreaterThanOrEqual(196);

    const estThumbOnly = estimateTopicSize(
      sheet.topics[linkId],
      1,
      { displayMode: 'thumbnail-only', thumbnailSize: 'xs' },
      DEFAULT_GLOBAL_SETTINGS
    );
    expect(estThumbOnly).toEqual({ width: 76, height: 48 });

    const layout = computeSheetLayout(sheet, {}, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    const svg = generateSvgString(
      sheet,
      layout,
      getThemeById(sheet.themeId),
      wb.linkSettings,
      DEFAULT_GLOBAL_SETTINGS
    );
    expect(svg).toContain('width="64" height="36"');
    expect(svg).toContain('YouTube 教學影片標題');
  });

  it('parses Markdown blocks safely, blocks javascript: links, and toggles task checkboxes', () => {
    const md = [
      '## 設計重點',
      '',
      '- [ ] 第一項待辦 **粗體** 與 `code`',
      '- [x] 已完成項目 [安全連結](https://example.com)',
      '',
      '> 這是引用區塊',
      '',
      '```ts',
      'const x = 1;',
      '```',
      '',
      '| 欄位 | 數值 |',
      '| --- | --- |',
      '| A | 100 |',
    ].join('\n');

    const blocks = parseMarkdownBlocks(md);
    expect(blocks.map((b) => b.type)).toEqual([
      'heading',
      'list',
      'blockquote',
      'code',
      'table',
    ]);

    const unsafeTokens = parseInlineMarkdown('[點我](javascript:alert(1))');
    expect(unsafeTokens.some((t) => t.type === 'link')).toBe(false);

    const toggled = toggleMarkdownCheckboxAtLine(md, 2);
    expect(toggled).toContain('- [x] 第一項待辦 **粗體** 與 `code`');
    const toggledBack = toggleMarkdownCheckboxAtLine(toggled, 2);
    expect(toggledBack).toContain('- [ ] 第一項待辦 **粗體** 與 `code`');
  });

  it('manages multi-workbook tabs with isolated Undo stacks, pinned note edits, and cross-pane branch copy', async () => {
    const wbA = createBlankWorkbook('左側檔案 A');
    const sheetA = getActiveSheet(wbA);
    const branchAId = addChildTopic(sheetA, sheetA.rootTopicId, { title: '可跨檔複製的分支' })!;
    addChildTopic(sheetA, branchAId, { title: '子細節 1' });

    const wbB = createBlankWorkbook('右側檔案 B');
    const sheetB = getActiveSheet(wbB);
    addChildTopic(sheetB, sheetB.rootTopicId, { title: 'B 既有節點' });

    useWorkbookStore.setState({
      workbook: wbA,
      openWorkbookIds: [wbA.id, wbB.id],
      openWorkbooks: { [wbA.id]: wbA, [wbB.id]: wbB },
      workbookRuntimes: {},
      workbookList: [
        {
          id: wbA.id,
          name: wbA.name,
          updatedAt: wbA.updatedAt,
          topicCount: 3,
          sheetCount: 1,
          structure: 'mind-map',
          linkDisplayMode: 'inherit',
        },
        {
          id: wbB.id,
          name: wbB.name,
          updatedAt: wbB.updatedAt,
          topicCount: 2,
          sheetCount: 1,
          structure: 'mind-map',
          linkDisplayMode: 'inherit',
        },
      ],
      selectedTopicId: branchAId,
      leftWorkbookId: wbA.id,
      rightWorkbookId: wbB.id,
      splitMode: 'workbook',
      activePane: 'left',
      past: [],
      future: [],
    });

    // 1. Cross-pane branch copy from Left (A) -> Right (B)
    const copied = await useWorkbookStore.getState().copySelectedBranchToOtherPane();
    expect(copied).toBe(true);
    const updatedB = useWorkbookStore.getState().openWorkbooks[wbB.id];
    const titlesB = Object.values(getActiveSheet(updatedB).topics).map((t) => t.title);
    expect(titlesB).toContain('可跨檔複製的分支');
    expect(titlesB).toContain('子細節 1');

    // 2. Switch active pane to Right (B) & edit B, then edit pinned note belonging to A
    await useWorkbookStore.getState().setActivePane('right');
    expect(useWorkbookStore.getState().workbook.id).toBe(wbB.id);
    expect(useWorkbookStore.getState().activePane).toBe('right');

    useWorkbookStore
      .getState()
      .updateNoteOnTarget(
        { workbookId: wbA.id, sheetId: sheetA.id, topicId: branchAId },
        '## 跨檔釘選筆記'
      );
    expect(
      getActiveSheet(useWorkbookStore.getState().openWorkbooks[wbA.id]).topics[branchAId].note
    ).toBe('## 跨檔釘選筆記');

    // 3. Close tab B -> smoothly falls back to tab A and turns off workbook split
    await useWorkbookStore.getState().closeWorkbookTab(wbB.id);
    expect(useWorkbookStore.getState().openWorkbookIds).toEqual([wbA.id]);
    expect(useWorkbookStore.getState().workbook.id).toBe(wbA.id);
    expect(useWorkbookStore.getState().splitMode).toBe('off');
  });
});
