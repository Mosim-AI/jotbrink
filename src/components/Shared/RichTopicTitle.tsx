import React, { useMemo } from 'react';
import { hasLatexMath, renderTextWithMathToHtml } from '../../core/mathRender';

interface RichTopicTitleProps {
  text: string;
  className?: string;
}

/**
 * 節點標題渲染器：一般文字零額外開銷；偵測到 `$...$` 或 `$$...$$` LaTeX 公式時自動以 KaTeX 精準排版。
 */
export const RichTopicTitle: React.FC<RichTopicTitleProps> = React.memo(({ text, className }) => {
  const isMath = useMemo(() => hasLatexMath(text), [text]);
  const html = useMemo(() => (isMath ? renderTextWithMathToHtml(text) : ''), [isMath, text]);

  if (!isMath) {
    return <span className={className}>{text}</span>;
  }

  return (
    <span
      data-latex-rendered="true"
      className={`mf-latex-title ${className ?? ''}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
});

RichTopicTitle.displayName = 'RichTopicTitle';
