import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { DEFAULT_GLOBAL_SETTINGS } from '../core/linkDisplay';
import { computeSheetLayout } from '../core/layout/mindMapLayout';
import {
  computeBoundariesLayout,
  computeRelationshipsLayout,
  computeSummariesLayout,
} from '../core/layout/visualElementsLayout';
import { JOTBRINK_TEMPLATES } from '../core/templates';
import { getThemeById } from '../core/themes';
import {
  addChildTopic,
  createBlankWorkbook,
  createNewSheet,
  getActiveSheet,
  getBreadcrumbPath,
  projectFocusedSheet,
} from '../core/treeOps';
import { generateSvgString } from '../io/exportSvg';
import { exportSheetToOpml, importOpmlToWorkbook } from '../io/opmlCodec';
import { exportWorkbookToXmindBlob, importXmindArchive } from '../io/xmindCodec';

const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

describe('Phase 3: .xmind ZIP roundtrip & legacy XML import', () => {
  it('exports and re-imports modern .xmind ZIP preserving sheets, links, thumbnails, boundaries, summaries, callouts, and relationships', async () => {
    const wb = createBlankWorkbook('XMind 互通測試');
    const sheet = getActiveSheet(wb);
    const [m1, m2] = sheet.topics[sheet.rootTopicId].childrenIds;

    sheet.topics[m1].title = '影音研究';
    sheet.topics[m1].labels = ['重點'];
    sheet.topics[m1].markers = ['priority-1', 'sym-star'];
    sheet.topics[m1].callout = { text: '本週必讀' };
    sheet.topics[m1].note = '詳細補充說明';

    const v1 = addChildTopic(sheet, m1, {
      title: '示範教學影片',
      link: {
        url: 'https://www.youtube.com/watch?v=test1234567',
        mediaType: 'video',
        fetchedTitle: '示範教學影片',
        thumbnailDataUrl: TINY_PNG_DATA_URL,
        status: 'ready',
      },
    })!;
    sheet.topics[v1].taskStatus = 'done';
    addChildTopic(sheet, m1, { title: '補充筆記' });

    sheet.boundaries = [{ id: 'b1', topicId: m1, title: '核心區', dashed: true }];
    sheet.summaries = [{ id: 's1', parentTopicId: m1, range: [0, 1], title: '階段結論' }];
    sheet.relationships = [{ id: 'r1', sourceTopicId: m1, targetTopicId: m2, title: '延伸對應' }];

    wb.sheets.push(createNewSheet('第二張畫布', 'tree-table'));

    const blob = await exportWorkbookToXmindBlob(wb);
    const arrBuf = await blob.arrayBuffer();
    const reimported = await importXmindArchive(arrBuf, 'XMind 互通測試');

    expect(reimported.sheets.length).toBe(2);
    expect(reimported.sheets[1].structure).toBe('tree-table');

    const s0 = reimported.sheets[0];
    const r0 = s0.topics[s0.rootTopicId];
    expect(r0.title).toBe('XMind 互通測試');

    const reM1 = s0.topics[r0.childrenIds[0]];
    expect(reM1.title).toBe('影音研究');
    expect(reM1.labels).toEqual(['重點']);
    expect(reM1.markers).toEqual(['priority-1', 'sym-star']);
    expect(reM1.callout?.text).toBe('本週必讀');
    expect(reM1.note).toBe('詳細補充說明');

    const reV1 = s0.topics[reM1.childrenIds[0]];
    expect(reV1.link?.url).toBe('https://www.youtube.com/watch?v=test1234567');
    expect(reV1.link?.thumbnailDataUrl).toContain('data:image/png;base64,');
    expect(reV1.taskStatus).toBe('done');

    expect(s0.boundaries?.length).toBe(1);
    expect(s0.boundaries?.[0].title).toBe('核心區');
    expect(s0.summaries?.length).toBe(1);
    expect(s0.summaries?.[0].title).toBe('階段結論');
    expect(s0.relationships?.length).toBe(1);
    expect(s0.relationships?.[0].title).toBe('延伸對應');
  });

  it('imports legacy XMind 8 content.xml archive gracefully', async () => {
    const zip = new JSZip();
    zip.file(
      'content.xml',
      `<xmap-content><sheet id="s1"><topic id="r"><title>舊版心智圖</title><children><topics type="attached"><topic id="c1"><title>分支一</title></topic><topic id="c2" xlink:href="https://example.com"><title>外部連結</title></topic></topics></children></topic></sheet></xmap-content>`
    );
    const bytes = await zip.generateAsync({ type: 'uint8array' });
    const wb = await importXmindArchive(bytes, 'Legacy');
    const sheet = getActiveSheet(wb);
    const root = sheet.topics[sheet.rootTopicId];
    expect(root.title).toBe('舊版心智圖');
    expect(root.childrenIds.length).toBe(2);
    expect(sheet.topics[root.childrenIds[1]].link?.url).toBe('https://example.com');
  });
});

describe('Phase 3: OPML 2.0 roundtrip', () => {
  it('exports and re-imports OPML preserving hierarchy, links, and notes', () => {
    const wb = createBlankWorkbook('OPML 測試 & 驗證');
    const sheet = getActiveSheet(wb);
    const m1 = sheet.topics[sheet.rootTopicId].childrenIds[0];
    sheet.topics[m1].title = '文章清單';
    sheet.topics[m1].note = '第一行\n第二行';
    addChildTopic(sheet, m1, {
      title: 'Vite 文件',
      link: {
        url: 'https://vitejs.dev/',
        mediaType: 'webpage',
        fetchedTitle: 'Vite 文件',
        status: 'ready',
      },
    });

    const xml = exportSheetToOpml(wb.name, sheet);
    expect(xml).toContain('<opml version="2.0">');
    expect(xml).toContain('OPML 測試 &amp; 驗證');

    const imported = importOpmlToWorkbook(xml);
    const reSheet = getActiveSheet(imported);
    const reRoot = reSheet.topics[reSheet.rootTopicId];
    expect(reRoot.title).toBe('OPML 測試 & 驗證');
    const reM1 = reSheet.topics[reRoot.childrenIds[0]];
    expect(reM1.note).toBe('第一行\n第二行');
    const reChild = reSheet.topics[reM1.childrenIds[0]];
    expect(reChild.title).toBe('Vite 文件');
    expect(reChild.link?.url).toBe('https://vitejs.dev/');
  });
});

describe('Phase 3: Visual annotations geometry, Drill-Down, and Templates', () => {
  it('computes Boundary boxes, Summary braces, Relationship curves, and embeds them in SVG export', () => {
    const tpl = JOTBRINK_TEMPLATES.find((t) => t.id === 'project-roadmap')!;
    const wb = tpl.build();
    const sheet = getActiveSheet(wb);
    const theme = getThemeById(sheet.themeId);
    const layout = computeSheetLayout(sheet, {}, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);

    const boundaries = computeBoundariesLayout(sheet, layout, theme);
    const summaries = computeSummariesLayout(sheet, layout, theme);
    const relationships = computeRelationshipsLayout(sheet, layout, theme);

    expect(boundaries.length).toBe(1);
    expect(boundaries[0].width).toBeGreaterThan(100);
    expect(summaries.length).toBe(1);
    expect(summaries[0].bracePath).toContain('Q ');
    expect(relationships.length).toBe(1);
    expect(relationships[0].path).toContain('C ');

    const svg = generateSvgString(sheet, layout, theme, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    expect(svg).toContain('data-boundary-id=');
    expect(svg).toContain('data-summary-id=');
    expect(svg).toContain('data-rel-id=');
  });

  it('projects Drill-Down focus cleanly and validates all 6 starter templates', () => {
    for (const tpl of JOTBRINK_TEMPLATES) {
      const wb = tpl.build();
      const sheet = getActiveSheet(wb);
      expect(sheet.topics[sheet.rootTopicId]).toBeDefined();
      expect(Object.keys(sheet.topics).length).toBeGreaterThanOrEqual(4);
    }

    const wb = JOTBRINK_TEMPLATES[1].build();
    const sheet = getActiveSheet(wb);
    const firstBranchId = sheet.topics[sheet.rootTopicId].childrenIds[0];
    const breadcrumb = getBreadcrumbPath(sheet, firstBranchId);
    expect(breadcrumb.map((n) => n.id)).toEqual([sheet.rootTopicId, firstBranchId]);

    const projected = projectFocusedSheet(sheet, firstBranchId);
    expect(projected.rootTopicId).toBe(firstBranchId);
    // Original sheet untouched
    expect(sheet.rootTopicId).not.toBe(firstBranchId);
  });
});
