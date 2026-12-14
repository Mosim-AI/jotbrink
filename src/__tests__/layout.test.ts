import { describe, expect, it } from 'vitest';
import { DEFAULT_GLOBAL_SETTINGS } from '../core/linkDisplay';
import { computeSheetLayout } from '../core/layout/mindMapLayout';
import { getThemeById } from '../core/themes';
import { addChildTopic, createBlankWorkbook, getActiveSheet, toggleCollapse } from '../core/treeOps';
import type { LayoutNode } from '../core/types';
import { generateSvgString } from '../io/exportSvg';

function rectsOverlap(a: LayoutNode, b: LayoutNode): boolean {
  const margin = 1;
  return !(
    a.x + a.width <= b.x + margin ||
    b.x + b.width <= a.x + margin ||
    a.y + a.height <= b.y + margin ||
    b.y + b.height <= a.y + margin
  );
}

function assertNoOverlaps(nodes: LayoutNode[]): void {
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      expect(
        rectsOverlap(nodes[i], nodes[j]),
        `Nodes ${nodes[i].id} and ${nodes[j].id} overlap`
      ).toBe(false);
    }
  }
}

describe('layout engine zero-overlap & SVG export', () => {
  it('lays out mixed text & large video link cards without overlap in Mind Map and Tree Chart', () => {
    const wb = createBlankWorkbook('影音研究庫');
    wb.linkSettings.thumbnailSize = 'lg';
    const sheet = getActiveSheet(wb);
    const [m1, m2, m3] = sheet.topics[sheet.rootTopicId].childrenIds;

    const fakeThumb =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

    for (let i = 0; i < 3; i++) {
      addChildTopic(sheet, m1, {
        title: `YouTube 教學影片 #${i + 1}`,
        link: {
          url: `https://www.youtube.com/watch?v=test000000${i}`,
          mediaType: 'video',
          fetchedTitle: `YouTube 教學影片 #${i + 1}`,
          siteName: 'YouTube',
          thumbnailDataUrl: fakeThumb,
          duration: '12:30',
          status: 'ready',
        },
      });
    }

    addChildTopic(sheet, m2, {
      title: '技術文件文章',
      link: {
        url: 'https://vitejs.dev/guide/',
        mediaType: 'webpage',
        fetchedTitle: 'Vite 官方文件',
        siteName: 'vitejs.dev',
        status: 'ready',
      },
    });
    addChildTopic(sheet, m3, { title: '左側深層主題 A' });
    addChildTopic(sheet, m3, { title: '左側深層主題 B' });

    // 1. Mind Map zero overlap
    sheet.structure = 'mind-map';
    const mindLayout = computeSheetLayout(sheet, {}, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    expect(mindLayout.nodeList.length).toBe(10);
    assertNoOverlaps(mindLayout.nodeList);

    // 2. Tree Chart zero overlap
    sheet.structure = 'tree-chart';
    const treeLayout = computeSheetLayout(sheet, {}, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    expect(treeLayout.nodeList.length).toBe(10);
    assertNoOverlaps(treeLayout.nodeList);

    // 3. SVG export includes embedded cached thumbnail data URL
    const svg = generateSvgString(
      sheet,
      mindLayout,
      getThemeById(sheet.themeId),
      wb.linkSettings,
      DEFAULT_GLOBAL_SETTINGS
    );
    expect(svg).toContain('<svg');
    expect(svg).toContain(fakeThumb);
    expect(svg).toContain('YouTube 教學影片 #1');
  });

  it('hides descendants from layout when a branch is collapsed', () => {
    const wb = createBlankWorkbook('折疊測試');
    const sheet = getActiveSheet(wb);
    const m1 = sheet.topics[sheet.rootTopicId].childrenIds[0];
    const c1 = addChildTopic(sheet, m1, { title: '隱藏子節點' })!;

    toggleCollapse(sheet, m1);
    const layout = computeSheetLayout(sheet, {}, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    expect(layout.nodes[m1]).toBeDefined();
    expect(layout.nodes[c1]).toBeUndefined();
  });
});
