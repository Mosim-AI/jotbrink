export type InlineToken =
  | { type: 'text'; text: string }
  | { type: 'bold'; text: string }
  | { type: 'italic'; text: string }
  | { type: 'strike'; text: string }
  | { type: 'code'; text: string }
  | { type: 'link'; label: string; url: string };

export interface MarkdownListItem {
  text: string;
  lineIndex: number;
  checked?: boolean;
}

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'code'; lang: string; code: string }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'list'; ordered: boolean; items: MarkdownListItem[] }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'hr' };

function isSafeHref(raw: string): boolean {
  const trimmed = raw.trim();
  return /^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed);
}

/**
 * 安全的內聯 Markdown 詞法分析器（不產生原始 HTML，完全免 XSS 風險）。
 */
export function parseInlineMarkdown(input: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  const pattern =
    /(`[^`]+`)|(\[([^\]]+)\]\(([^)\s]+)\))|(\*\*([^*]+)\*\*)|(~~([^~]+)~~)|(\*([^*]+)\*)|(https?:\/\/[^\s<>)]+)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(input)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', text: input.slice(lastIndex, match.index) });
    }

    if (match[1]) {
      tokens.push({ type: 'code', text: match[1].slice(1, -1) });
    } else if (match[2] && match[3] && match[4]) {
      if (isSafeHref(match[4])) {
        tokens.push({ type: 'link', label: match[3], url: match[4] });
      } else {
        tokens.push({ type: 'text', text: match[2] });
      }
    } else if (match[5] && match[6]) {
      tokens.push({ type: 'bold', text: match[6] });
    } else if (match[7] && match[8]) {
      tokens.push({ type: 'strike', text: match[8] });
    } else if (match[9] && match[10]) {
      tokens.push({ type: 'italic', text: match[10] });
    } else if (match[11]) {
      tokens.push({ type: 'link', label: match[11], url: match[11] });
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < input.length) {
    tokens.push({ type: 'text', text: input.slice(lastIndex) });
  }

  return tokens;
}

/**
 * 將備註 Markdown 文字解析為結構化區塊陣列（支援標題、清單、待辦核取方塊、程式碼區塊、引用、表格與分隔線）。
 */
export function parseMarkdownBlocks(markdown: string): MarkdownBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    const fenceMatch = trimmed.match(/^```(\w*)$/);
    if (fenceMatch) {
      const lang = fenceMatch[1] || '';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // skip closing ```
      blocks.push({ type: 'code', lang, code: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // Heading (# .. ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length as 1 | 2 | 3 | 4,
        text: headingMatch[2].trim(),
      });
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const qLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({ type: 'blockquote', lines: qLines });
      continue;
    }

    // Simple Markdown Table (| col1 | col2 |)
    if (
      trimmed.startsWith('|') &&
      i + 1 < lines.length &&
      /^\|?[\s:-]+\|[\s|:-]+$/.test(lines[i + 1].trim())
    ) {
      const parseCells = (line: string) =>
        line
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = parseCells(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseCells(lines[i]));
        i++;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Unordered or task list (- / * / +)
    if (/^\s*[-*+]\s+/.test(raw)) {
      const items: MarkdownListItem[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        const lineText = lines[i].replace(/^\s*[-*+]\s+/, '');
        const taskMatch = lineText.match(/^\[( |x|X)\]\s+(.*)$/);
        if (taskMatch) {
          items.push({
            text: taskMatch[2],
            lineIndex: i,
            checked: taskMatch[1].toLowerCase() === 'x',
          });
        } else {
          items.push({ text: lineText, lineIndex: i });
        }
        i++;
      }
      blocks.push({ type: 'list', ordered: false, items });
      continue;
    }

    // Ordered list (1. 2. ...)
    if (/^\s*\d+\.\s+/.test(raw)) {
      const items: MarkdownListItem[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push({
          text: lines[i].replace(/^\s*\d+\.\s+/, ''),
          lineIndex: i,
        });
        i++;
      }
      blocks.push({ type: 'list', ordered: true, items });
      continue;
    }

    // Paragraph (coalesce contiguous plain lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^```/.test(lines[i].trim()) &&
      !/^#{1,4}\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith('>') &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push({ type: 'paragraph', text: paraLines.join('\n') });
  }

  return blocks;
}

/**
 * 切換指定行的 Markdown 核取方塊狀態（- [ ] ↔ - [x]），供預覽區直接勾選待辦。
 */
export function toggleMarkdownCheckboxAtLine(markdown: string, lineIndex: number): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  if (lineIndex < 0 || lineIndex >= lines.length) return markdown;
  const line = lines[lineIndex];
  if (/^(\s*[-*+]\s+)\[ \](\s+)/.test(line)) {
    lines[lineIndex] = line.replace(/^(\s*[-*+]\s+)\[ \](\s+)/, '$1[x]$2');
  } else if (/^(\s*[-*+]\s+)\[[xX]\](\s+)/.test(line)) {
    lines[lineIndex] = line.replace(/^(\s*[-*+]\s+)\[[xX]\](\s+)/, '$1[ ]$2');
  }
  return lines.join('\n');
}
