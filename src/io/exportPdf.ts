import { getActiveLocale, getLocaleDirection, getLocaleHtmlLang } from '../i18n/core';
import { t } from '../i18n/messages';

/**
 * 透過獨立列印視窗將高精準度向量 SVG 輸出為可選字、無失真 PDF（瀏覽器原生 Save as PDF）。
 */
export function exportSvgToPdfPrint(svgString: string, title: string): void {
  const safeTitle = title.replace(/[<>]/g, '');
  const activeLocale = getActiveLocale();
  const htmlLang = getLocaleHtmlLang(activeLocale);
  const htmlDir = getLocaleDirection(activeLocale);
  const html = `<!doctype html>
<html lang="${htmlLang}" dir="${htmlDir}">
<head>
  <meta charset="UTF-8" />
  <title>${safeTitle} — Jotbrink PDF</title>
  <style>
    @page { size: landscape; margin: 10mm; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #ffffff;
    }
    svg {
      max-width: 100%;
      max-height: 100vh;
      width: auto;
      height: auto;
    }
  </style>
</head>
<body>
  ${svgString}
  <script>
    window.addEventListener('load', () => {
      setTimeout(() => {
        window.focus();
        window.print();
      }, 250);
    });
  </script>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=1200,height=800');
  if (!win) {
    throw new Error(t('io.pdfPopupBlocked'));
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
}
