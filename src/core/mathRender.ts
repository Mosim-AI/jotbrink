import katex from 'katex';

export interface MathSegment {
  type: 'text' | 'inline-math' | 'display-math';
  content: string;
}

/**
 * 檢查字串中是否包含有效的 LaTeX 數學公式（`$...$` 或 `$$...$$`），
 * 並避開一般金額（例如 `$100` 與 `$200` 之間跨越逗號或空白金額慣例的誤判）。
 */
export function hasLatexMath(text: string): boolean {
  if (!text || !text.includes('$')) return false;
  const segments = tokenizeMathText(text);
  return segments.some((s) => s.type !== 'text');
}

export function tokenizeMathText(text: string): MathSegment[] {
  if (!text || !text.includes('$')) {
    return [{ type: 'text', content: text }];
  }

  const segments: MathSegment[] = [];
  let i = 0;
  let buffer = '';

  const flushText = () => {
    if (buffer.length > 0) {
      segments.push({ type: 'text', content: buffer });
      buffer = '';
    }
  };

  while (i < text.length) {
    // Escaped literal dollar \$
    if (text[i] === '\\' && text[i + 1] === '$') {
      buffer += '$';
      i += 2;
      continue;
    }

    // Display math $$...$$
    if (text[i] === '$' && text[i + 1] === '$') {
      const closeIdx = text.indexOf('$$', i + 2);
      if (closeIdx !== -1) {
        const expr = text.slice(i + 2, closeIdx).trim();
        if (expr.length > 0) {
          flushText();
          segments.push({ type: 'display-math', content: expr });
          i = closeIdx + 2;
          continue;
        }
      }
    }

    // Inline math $...$ (cannot start/end with whitespace and cannot span newlines)
    if (text[i] === '$' && text[i + 1] !== '$') {
      let closeIdx = i + 1;
      let found = -1;
      while (closeIdx < text.length) {
        if (text[closeIdx] === '\n') break;
        if (text[closeIdx] === '\\' && text[closeIdx + 1] === '$') {
          closeIdx += 2;
          continue;
        }
        if (text[closeIdx] === '$') {
          found = closeIdx;
          break;
        }
        closeIdx++;
      }

      if (found > i + 1) {
        const rawInner = text.slice(i + 1, found);
        const startsOrEndsWithSpace = /^\s|\s$/.test(rawInner);
        // Avoid accidental currency match like "$100 與 $200" where inner starts with digits + space + non-math prose
        const looksLikeCurrencyRange = /^\d[\d,.]*\s+[\u4e00-\u9fffA-Za-z]/.test(rawInner);
        if (!startsOrEndsWithSpace && !looksLikeCurrencyRange && rawInner.trim().length > 0) {
          flushText();
          segments.push({ type: 'inline-math', content: rawInner.trim() });
          i = found + 1;
          continue;
        }
      }
    }

    buffer += text[i];
    i++;
  }

  flushText();
  return segments.length > 0 ? segments : [{ type: 'text', content: text }];
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderLatexToHtml(expr: string, displayMode = false): string {
  try {
    return katex.renderToString(expr, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: false,
      output: 'htmlAndMathml',
    });
  } catch {
    return `<code>${escapeHtml(expr)}</code>`;
  }
}

export function renderTextWithMathToHtml(text: string): string {
  const segments = tokenizeMathText(text);
  return segments
    .map((seg) => {
      if (seg.type === 'text') return escapeHtml(seg.content);
      return renderLatexToHtml(seg.content, seg.type === 'display-math');
    })
    .join('');
}
