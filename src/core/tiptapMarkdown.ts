import type { JSONContent } from '@tiptap/core';
import {
  parseInlineMarkdown,
  parseMarkdownBlocks,
  type InlineToken,
} from './markdownRender';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function inlineTokensToHtml(tokens: InlineToken[]): string {
  return tokens
    .map((tok) => {
      switch (tok.type) {
        case 'bold':
          return `<strong>${escapeHtml(tok.text)}</strong>`;
        case 'italic':
          return `<em>${escapeHtml(tok.text)}</em>`;
        case 'strike':
          return `<s>${escapeHtml(tok.text)}</s>`;
        case 'code':
          return `<code>${escapeHtml(tok.text)}</code>`;
        case 'link':
          return `<a href="${escapeHtml(tok.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(tok.label)}</a>`;
        default:
          return escapeHtml(tok.text).replace(/\n/g, '<br />');
      }
    })
    .join('');
}

/**
 * 將標準 Markdown 轉為 TipTap (ProseMirror) 可直接解析編輯的安全 HTML。
 */
export function markdownToTipTapHtml(markdown: string): string {
  const trimmed = markdown.trim();
  if (!trimmed) return '<p></p>';

  const blocks = parseMarkdownBlocks(markdown);
  if (blocks.length === 0) return '<p></p>';

  const htmlParts: string[] = [];

  for (const block of blocks) {
    switch (block.type) {
      case 'heading': {
        const lvl = Math.min(4, Math.max(1, block.level));
        htmlParts.push(`<h${lvl}>${inlineTokensToHtml(parseInlineMarkdown(block.text))}</h${lvl}>`);
        break;
      }
      case 'hr':
        htmlParts.push('<hr />');
        break;
      case 'blockquote': {
        const inner = block.lines
          .map((line) => `<p>${inlineTokensToHtml(parseInlineMarkdown(line))}</p>`)
          .join('');
        htmlParts.push(`<blockquote>${inner}</blockquote>`);
        break;
      }
      case 'code': {
        const langAttr = block.lang ? ` class="language-${escapeHtml(block.lang)}"` : '';
        htmlParts.push(`<pre><code${langAttr}>${escapeHtml(block.code)}</code></pre>`);
        break;
      }
      case 'list': {
        const isTaskList = block.items.some((item) => typeof item.checked === 'boolean');
        if (isTaskList) {
          const itemsHtml = block.items
            .map((item) => {
              const checked = Boolean(item.checked);
              const contentHtml = inlineTokensToHtml(parseInlineMarkdown(item.text));
              return `<li data-type="taskItem" data-checked="${checked ? 'true' : 'false'}"><label><input type="checkbox"${checked ? ' checked="checked"' : ''} /><span></span></label><div><p>${contentHtml}</p></div></li>`;
            })
            .join('');
          htmlParts.push(`<ul data-type="taskList">${itemsHtml}</ul>`);
        } else {
          const tag = block.ordered ? 'ol' : 'ul';
          const itemsHtml = block.items
            .map((item) => `<li><p>${inlineTokensToHtml(parseInlineMarkdown(item.text))}</p></li>`)
            .join('');
          htmlParts.push(`<${tag}>${itemsHtml}</${tag}>`);
        }
        break;
      }
      case 'table': {
        const headCells = block.headers
          .map((h) => `<th><p>${inlineTokensToHtml(parseInlineMarkdown(h))}</p></th>`)
          .join('');
        const bodyRows = block.rows
          .map(
            (row) =>
              `<tr>${row
                .map((c) => `<td><p>${inlineTokensToHtml(parseInlineMarkdown(c))}</p></td>`)
                .join('')}</tr>`
          )
          .join('');
        htmlParts.push(`<table><tbody><tr>${headCells}</tr>${bodyRows}</tbody></table>`);
        break;
      }
      default: {
        htmlParts.push(`<p>${inlineTokensToHtml(parseInlineMarkdown(block.text))}</p>`);
        break;
      }
    }
  }

  return htmlParts.join('');
}

function serializeInlineContent(nodes?: JSONContent[]): string {
  if (!nodes || nodes.length === 0) return '';

  return nodes
    .map((node) => {
      if (node.type === 'hardBreak') return '\n';
      if (node.type !== 'text') {
        return serializeInlineContent(node.content);
      }

      let out = node.text ?? '';
      const marks = node.marks ?? [];

      // Apply code mark first so inner characters are protected
      const hasCode = marks.some((m) => m.type === 'code');
      if (hasCode) {
        out = `\`${out.replace(/`/g, '\\`')}\``;
      }

      for (const mark of marks) {
        if (mark.type === 'bold') {
          out = `**${out}**`;
        } else if (mark.type === 'italic') {
          out = `*${out}*`;
        } else if (mark.type === 'strike') {
          out = `~~${out}~~`;
        } else if (mark.type === 'link') {
          const href = String(mark.attrs?.href ?? '').trim();
          if (href && (/^https?:\/\//i.test(href) || /^mailto:/i.test(href))) {
            out = `[${out}](${href})`;
          }
        }
      }

      return out;
    })
    .join('');
}

function serializeListItems(
  items: JSONContent[],
  kind: 'bullet' | 'ordered' | 'task',
  indentLevel: number
): string[] {
  const indent = '  '.repeat(indentLevel);
  const lines: string[] = [];

  items.forEach((item, index) => {
    const prefix =
      kind === 'task'
        ? `${indent}- [${item.attrs?.checked ? 'x' : ' '}] `
        : kind === 'ordered'
          ? `${indent}${index + 1}. `
          : `${indent}- `;

    const children = item.content ?? [];
    let firstLineWritten = false;

    for (const child of children) {
      if (child.type === 'paragraph') {
        const text = serializeInlineContent(child.content);
        if (!firstLineWritten) {
          lines.push(`${prefix}${text}`);
          firstLineWritten = true;
        } else if (text.trim()) {
          lines.push(`${indent}  ${text}`);
        }
      } else if (child.type === 'bulletList') {
        if (!firstLineWritten) {
          lines.push(prefix.trimEnd());
          firstLineWritten = true;
        }
        lines.push(...serializeListItems(child.content ?? [], 'bullet', indentLevel + 1));
      } else if (child.type === 'orderedList') {
        if (!firstLineWritten) {
          lines.push(prefix.trimEnd());
          firstLineWritten = true;
        }
        lines.push(...serializeListItems(child.content ?? [], 'ordered', indentLevel + 1));
      } else if (child.type === 'taskList') {
        if (!firstLineWritten) {
          lines.push(prefix.trimEnd());
          firstLineWritten = true;
        }
        lines.push(...serializeListItems(child.content ?? [], 'task', indentLevel + 1));
      } else {
        const fallback = serializeBlock(child);
        if (fallback) {
          if (!firstLineWritten) {
            lines.push(`${prefix}${fallback}`);
            firstLineWritten = true;
          } else {
            lines.push(`${indent}  ${fallback}`);
          }
        }
      }
    }

    if (!firstLineWritten) {
      lines.push(prefix.trimEnd());
    }
  });

  return lines;
}

function serializeTable(node: JSONContent): string {
  const rows = (node.content ?? []).filter((r) => r.type === 'tableRow');
  if (rows.length === 0) return '';

  const matrix = rows.map((row) =>
    (row.content ?? []).map((cell) => {
      const cellText = (cell.content ?? [])
        .map((c) => serializeInlineContent(c.content))
        .join(' ')
        .replace(/\|/g, '\\|')
        .replace(/\n+/g, ' ')
        .trim();
      return cellText || ' ';
    })
  );

  const colCount = Math.max(1, ...matrix.map((r) => r.length));
  const padRow = (r: string[]) => {
    const padded = [...r];
    while (padded.length < colCount) padded.push(' ');
    return `| ${padded.join(' | ')} |`;
  };

  const headerLine = padRow(matrix[0] ?? []);
  const sepLine = `| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`;
  const bodyLines = matrix.slice(1).map(padRow);
  return [headerLine, sepLine, ...bodyLines].join('\n');
}

function serializeBlock(node: JSONContent): string {
  switch (node.type) {
    case 'heading': {
      const lvl = Math.min(4, Math.max(1, Number(node.attrs?.level ?? 2)));
      const text = serializeInlineContent(node.content).trim();
      return text ? `${'#'.repeat(lvl)} ${text}` : '';
    }
    case 'paragraph': {
      return serializeInlineContent(node.content);
    }
    case 'horizontalRule':
      return '---';
    case 'codeBlock': {
      const lang = String(node.attrs?.language ?? '').trim();
      const code = (node.content ?? []).map((c) => c.text ?? '').join('');
      return `\`\`\`${lang}\n${code}\n\`\`\``;
    }
    case 'blockquote': {
      const inner = (node.content ?? [])
        .map((child) => serializeBlock(child))
        .filter((s) => s !== '')
        .join('\n');
      return inner
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n');
    }
    case 'bulletList':
      return serializeListItems(node.content ?? [], 'bullet', 0).join('\n');
    case 'orderedList':
      return serializeListItems(node.content ?? [], 'ordered', 0).join('\n');
    case 'taskList':
      return serializeListItems(node.content ?? [], 'task', 0).join('\n');
    case 'table':
      return serializeTable(node);
    default:
      return serializeInlineContent(node.content);
  }
}

/**
 * 將 TipTap / ProseMirror JSON 文件 AST 無損序列化為標準 GitHub-Flavored Markdown。
 */
export function tiptapJsonToMarkdown(doc: JSONContent): string {
  const blocks = (doc.content ?? []).map(serializeBlock);
  const joined = blocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
  return joined;
}
