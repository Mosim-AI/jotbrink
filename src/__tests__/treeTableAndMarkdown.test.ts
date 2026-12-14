import { describe, expect, it } from 'vitest';
import { DEFAULT_GLOBAL_SETTINGS } from '../core/linkDisplay';
import { buildTreeTableModel, computeTreeTableExportLayout } from '../core/layout/treeTableLayout';
import { getThemeById } from '../core/themes';
import { addChildTopic, createBlankWorkbook, getActiveSheet, toggleCollapse } from '../core/treeOps';
import { generateSvgString } from '../io/exportSvg';
import { exportSheetToMarkdown, importMarkdownToWorkbook } from '../io/markdownCodec';

describe('Tree Table grid invariant & SVG export', () => {
  it('covers every (row, col) cell exactly once for ragged multi-depth trees', () => {
    const wb = createBlankWorkbook('產品比較表', 'tree-table');
    const sheet = getActiveSheet(wb);
    const [m1, , m3] = sheet.topics[sheet.rootTopicId].childrenIds;

    // Depth 3 under m1
    const c1 = addChildTopic(sheet, m1, { title: '功能 A' })!;
    addChildTopic(sheet, c1, { title: '細節 A1' });
    addChildTopic(sheet, c1, { title: '細節 A2' });
    addChildTopic(sheet, m1, { title: '功能 B（深度2）' });

    // m2 stays depth 1 (leaf)
    // m3 has depth 2
    addChildTopic(sheet, m3, { title: '備註 C1' });

    const model = buildTreeTableModel(sheet);
    expect(model.maxDepth).toBe(3);
    expect(model.rowCount).toBe(5); // A1, A2, B, m2, C1

    // Exact rectangular coverage matrix check
    const coverage = Array.from({ length: model.rowCount }, () =>
      new Array<number>(model.maxDepth).fill(0)
    );
    for (const row of model.rows) {
      for (const cell of row) {
        for (let r = cell.rowIndex; r < cell.rowIndex + cell.rowSpan; r++) {
          for (let c = cell.colIndex; c < cell.colIndex + cell.colSpan; c++) {
            coverage[r][c] += 1;
          }
        }
      }
    }

    for (let r = 0; r < model.rowCount; r++) {
      for (let c = 0; c < model.maxDepth; c++) {
        expect(coverage[r][c], `cell (${r},${c}) coverage`).toBe(1);
      }
    }

    // Collapsing c1 shrinks rows cleanly from 5 to 4
    toggleCollapse(sheet, c1);
    const collapsedModel = buildTreeTableModel(sheet);
    expect(collapsedModel.rowCount).toBe(4);
    expect(collapsedModel.maxDepth).toBe(2);

    // Export layout & SVG work for tree-table
    const exportLayout = computeTreeTableExportLayout(
      sheet,
      wb.linkSettings,
      DEFAULT_GLOBAL_SETTINGS
    );
    expect(exportLayout.nodeList.length).toBeGreaterThanOrEqual(6);

    const svg = generateSvgString(
      sheet,
      exportLayout,
      getThemeById(sheet.themeId),
      wb.linkSettings,
      DEFAULT_GLOBAL_SETTINGS
    );
    expect(svg).toContain('<svg');
    expect(svg).toContain('產品比較表');
    expect(svg).toContain('功能 A');
  });
});

describe('Markdown bidirectional export & import', () => {
  it('roundtrips hierarchy, links, tasks, tags, and notes cleanly', () => {
    const wb = createBlankWorkbook('學習路徑');
    const sheet = getActiveSheet(wb);
    const [m1] = sheet.topics[sheet.rootTopicId].childrenIds;
    sheet.topics[m1].title = '影音課程';
    sheet.topics[m1].labels = ['重點', '前端'];

    const vidId = addChildTopic(sheet, m1, {
      title: 'React 19 新特性導覽',
      link: {
        url: 'https://www.youtube.com/watch?v=demo1234567',
        mediaType: 'video',
        fetchedTitle: 'React 19 新特性導覽',
        status: 'ready',
      },
    })!;
    sheet.topics[vidId].taskStatus = 'done';
    sheet.topics[vidId].note = '記得複習 Actions 與 useOptimistic';

    const md = exportSheetToMarkdown(sheet);
    expect(md).toContain('# 學習路徑');
    expect(md).toContain('## 影音課程 #重點 #前端');
    expect(md).toContain('- [x] [React 19 新特性導覽](https://www.youtube.com/watch?v=demo1234567)');
    expect(md).toContain('> 記得複習 Actions 與 useOptimistic');

    const reimported = importMarkdownToWorkbook(md);
    const reSheet = getActiveSheet(reimported);
    const reRoot = reSheet.topics[reSheet.rootTopicId];
    expect(reRoot.title).toBe('學習路徑');

    const reMain = reSheet.topics[reRoot.childrenIds[0]];
    expect(reMain.title).toBe('影音課程');
    expect(reMain.labels).toEqual(['重點', '前端']);

    const reVid = reSheet.topics[reMain.childrenIds[0]];
    expect(reVid.title).toBe('React 19 新特性導覽');
    expect(reVid.link?.url).toBe('https://www.youtube.com/watch?v=demo1234567');
    expect(reVid.link?.mediaType).toBe('video');
    expect(reVid.taskStatus).toBe('done');
    expect(reVid.note).toBe('記得複習 Actions 與 useOptimistic');
  });
});
