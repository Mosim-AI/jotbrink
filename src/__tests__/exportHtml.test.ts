import { afterEach, describe, expect, it } from 'vitest';
import { computeSheetLayout } from '../core/layout/mindMapLayout';
import { DEFAULT_GLOBAL_SETTINGS } from '../core/linkDisplay';
import { BUILTIN_THEMES } from '../core/themes';
import { addChildTopic, createBlankWorkbook, getActiveSheet } from '../core/treeOps';
import { setActiveLocale } from '../i18n/core';
import { generateHtmlString } from '../io/exportHtml';

afterEach(() => {
  setActiveLocale(null);
});

describe('F8: Standalone HTML Export (exportHtml.ts)', () => {
  it('generates a self-contained HTML document with embedded SVG and collapsible outline', () => {
    setActiveLocale('en');
    const wb = createBlankWorkbook('Project <Alpha>');
    const sheet = getActiveSheet(wb);
    const childId = addChildTopic(sheet, sheet.rootTopicId, { title: 'Subtopic & Details' });
    expect(childId).toBeTruthy();
    const child = sheet.topics[childId!];
    child.note = 'Line 1\nLine 2 <script>alert(1)</script>';
    child.labels = ['release', 'v1'];
    child.taskStatus = 'in-progress';
    child.link = {
      url: 'https://example.com/docs',
      mediaType: 'webpage',
      fetchedTitle: 'Example Docs',
      status: 'ready',
    };

    const unsafeChildId = addChildTopic(sheet, sheet.rootTopicId, { title: 'Unsafe Link' });
    expect(unsafeChildId).toBeTruthy();
    const unsafeChild = sheet.topics[unsafeChildId!];
    unsafeChild.link = {
      url: 'javascript:alert(1)',
      mediaType: 'webpage',
      fetchedTitle: 'Bad',
      status: 'ready',
    };

    sheet.topics['float-1'] = {
      id: 'float-1',
      title: 'Floating Idea',
      parentId: null,
      childrenIds: [],
    };
    sheet.floatingTopics = [{ topicId: 'float-1', x: 320, y: 180 }];

    const layout = computeSheetLayout(sheet, {}, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    const theme = BUILTIN_THEMES[0];
    const html = generateHtmlString(wb.name, sheet, layout, theme, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);

    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(html).toContain('<details open>');
    expect(html).toContain('Project &lt;Alpha&gt;');
    expect(html).toContain('Subtopic &amp; Details');
    expect(html).toContain('Floating Idea');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('href="https://example.com/docs"');
    expect(html).not.toContain('href="javascript:alert(1)"');
    expect(html).toContain('#release');
    expect(html).toContain('Mind Map');
    expect(html).toContain('Outline');
  });

  it('respects dark theme metadata and localized zh-TW / zh-CN UI labels', () => {
    const wb = createBlankWorkbook('Dark Test');
    const sheet = getActiveSheet(wb);
    const layout = computeSheetLayout(sheet, {}, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    const darkTheme = BUILTIN_THEMES.find((th) => th.isDark) ?? BUILTIN_THEMES[0];

    setActiveLocale('zh-TW');
    const htmlTw = generateHtmlString(wb.name, sheet, layout, darkTheme, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    expect(htmlTw).toContain('data-theme="dark"');
    expect(htmlTw).toContain('心智圖檢視');
    expect(htmlTw).toContain('大綱檢視');

    setActiveLocale('zh-CN');
    const htmlCn = generateHtmlString(wb.name, sheet, layout, darkTheme, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    expect(htmlCn).toContain('思维导图视图');
    expect(htmlCn).toContain('大纲视图');
  });
});
