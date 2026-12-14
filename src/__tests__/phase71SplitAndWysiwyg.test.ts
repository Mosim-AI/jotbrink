import type { JSONContent } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import { buildCanvasCameraKey } from '../components/Canvas/MindMapCanvas';
import { markdownToTipTapHtml, tiptapJsonToMarkdown } from '../core/tiptapMarkdown';

describe('Phase 7.1 — TipTap WYSIWYG Markdown Bridge & Stable Dual-Pane Camera Keys', () => {
  it('markdownToTipTapHtml emits valid TipTap task lists, tables, code blocks, and strips unsafe links', () => {
    const md = [
      '## 設計筆記',
      '',
      '包含 **粗體**、*斜體*、~~刪除~~、`code` 與 [連結](https://example.com) 及 [惡意](javascript:alert(1))',
      '',
      '- [ ] 尚未完成',
      '- [x] 已經完成',
      '',
      '| 欄位 | 值 |',
      '| --- | --- |',
      '| A | 1 |',
    ].join('\n');

    const html = markdownToTipTapHtml(md);
    expect(html).toContain('<h2>設計筆記</h2>');
    expect(html).toContain('<strong>粗體</strong>');
    expect(html).toContain('<em>斜體</em>');
    expect(html).toContain('<s>刪除</s>');
    expect(html).toContain('<code>code</code>');
    expect(html).toContain('href="https://example.com"');
    expect(html).not.toContain('href="javascript:');
    expect(html).toContain('data-type="taskList"');
    expect(html).toContain('data-checked="false"');
    expect(html).toContain('data-checked="true"');
    expect(html).toContain('<table><tbody><tr><th><p>欄位</p></th>');
  });

  it('tiptapJsonToMarkdown losslessly serializes TipTap JSON AST back to standard Markdown', () => {
    const doc: JSONContent = {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 2 },
          content: [{ type: 'text', text: '直觀筆記標題' }],
        },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: '這是 ' },
            { type: 'text', text: '粗體', marks: [{ type: 'bold' }] },
            { type: 'text', text: ' 與 ' },
            {
              type: 'text',
              text: '官網',
              marks: [{ type: 'link', attrs: { href: 'https://jotbrink.local' } }],
            },
          ],
        },
        {
          type: 'taskList',
          content: [
            {
              type: 'taskItem',
              attrs: { checked: false },
              content: [{ type: 'paragraph', content: [{ type: 'text', text: '待辦一' }] }],
            },
            {
              type: 'taskItem',
              attrs: { checked: true },
              content: [{ type: 'paragraph', content: [{ type: 'text', text: '已完成二' }] }],
            },
          ],
        },
        {
          type: 'blockquote',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: '重點引用' }] }],
        },
        {
          type: 'codeBlock',
          attrs: { language: 'ts' },
          content: [{ type: 'text', text: 'const ok = true;' }],
        },
        {
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: [
                { type: 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text: '名稱' }] }] },
                { type: 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text: '進度' }] }] },
              ],
            },
            {
              type: 'tableRow',
              content: [
                { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Phase 7.1' }] }] },
                { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: '100%' }] }] },
              ],
            },
          ],
        },
      ],
    };

    const md = tiptapJsonToMarkdown(doc);
    expect(md).toContain('## 直觀筆記標題');
    expect(md).toContain('這是 **粗體** 與 [官網](https://jotbrink.local)');
    expect(md).toContain('- [ ] 待辦一');
    expect(md).toContain('- [x] 已完成二');
    expect(md).toContain('> 重點引用');
    expect(md).toContain('```ts\nconst ok = true;\n```');
    expect(md).toContain('| 名稱 | 進度 |\n| --- | --- |\n| Phase 7.1 | 100% |');
  });

  it('buildCanvasCameraKey isolates left and right pane cameras independently', () => {
    const leftKey = buildCanvasCameraKey('left', 'wb_a', 'sheet_1', 'mind-map', null);
    const rightKey = buildCanvasCameraKey('right', 'wb_a', 'sheet_1', 'tree-chart', null);
    const rightSameStruct = buildCanvasCameraKey('right', 'wb_a', 'sheet_1', 'mind-map', null);

    expect(leftKey).not.toBe(rightKey);
    expect(leftKey).not.toBe(rightSameStruct);
    expect(leftKey).toBe('left:wb_a:sheet_1:mind-map:root');
  });
});
