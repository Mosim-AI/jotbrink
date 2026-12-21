import { getActiveLocale, getLocaleDirection, getLocaleHtmlLang } from '../i18n/core';
import { t } from '../i18n/messages';
import type { MindMapTheme } from '../core/themes';
import type {
  GlobalSettings,
  LayoutResult,
  Sheet,
  TopicNode,
  WorkbookLinkSettings,
} from '../core/types';
import {
  downloadTextFile,
  generateSvgString,
  resolveExportFontStack,
  sanitizeCssValue,
} from './exportSvg';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeSafeHref(url: string | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (/^(https?:\/\/|mailto:)/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function renderOutlineNodeHtml(sheet: Sheet, topicId: string, depth: number): string {
  const node: TopicNode | undefined = sheet.topics[topicId];
  if (!node) return '';

  const safeTitle = escapeHtml(node.title || t('topic.untitled'));
  const safeHref = sanitizeSafeHref(node.link?.url);
  const titleHtml = safeHref
    ? `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer" class="jb-link">${safeTitle}</a>`
    : `<span class="jb-title">${safeTitle}</span>`;

  const badges: string[] = [];
  if (node.taskStatus && node.taskStatus !== 'none') {
    badges.push(`<span class="jb-badge jb-task jb-task-${escapeHtml(node.taskStatus)}">${escapeHtml(node.taskStatus)}</span>`);
  }
  if (node.labels && node.labels.length > 0) {
    for (const lbl of node.labels) {
      badges.push(`<span class="jb-badge jb-label">#${escapeHtml(lbl)}</span>`);
    }
  }
  const badgesHtml = badges.length > 0 ? `<span class="jb-badges">${badges.join('')}</span>` : '';

  const noteHtml =
    node.note && node.note.trim()
      ? `<div class="jb-note">${escapeHtml(node.note.trim()).replace(/\r?\n/g, '<br />')}</div>`
      : '';

  const childrenHtml = node.childrenIds
    .map((cid) => renderOutlineNodeHtml(sheet, cid, depth + 1))
    .filter(Boolean)
    .join('');

  if (childrenHtml) {
    return `<li class="jb-item jb-depth-${Math.min(depth, 5)}"><details open><summary>${titleHtml}${badgesHtml}</summary>${noteHtml}<ul class="jb-list">${childrenHtml}</ul></details></li>`;
  }

  return `<li class="jb-item jb-leaf jb-depth-${Math.min(depth, 5)}"><div class="jb-leaf-row">${titleHtml}${badgesHtml}</div>${noteHtml}</li>`;
}

export interface ExportHtmlOptions {
  padding?: number;
}

export function generateHtmlString(
  workbookName: string,
  sheet: Sheet,
  layout: LayoutResult,
  theme: MindMapTheme,
  workbookSettings: WorkbookLinkSettings,
  globalSettings: GlobalSettings,
  options: ExportHtmlOptions = {}
): string {
  const activeLocale = getActiveLocale();
  const htmlLang = getLocaleHtmlLang(activeLocale);
  const htmlDir = getLocaleDirection(activeLocale);
  const docTitle = workbookName.trim() || sheet.title.trim() || 'Jotbrink';
  const safeDocTitle = escapeHtml(docTitle);
  const safeSheetTitle = escapeHtml(sheet.title || docTitle);

  const svgString = generateSvgString(
    sheet,
    layout,
    theme,
    workbookSettings,
    globalSettings,
    {
      padding: options.padding ?? 64,
      transparentBg: false,
    }
  );

  const rootOutline =
    sheet.rootTopicId && sheet.topics[sheet.rootTopicId]
      ? renderOutlineNodeHtml(sheet, sheet.rootTopicId, 0)
      : '';
  const floatingOutline = (sheet.floatingTopics ?? [])
    .map((ft) => renderOutlineNodeHtml(sheet, ft.topicId, 0))
    .filter(Boolean)
    .join('');

  const isDark = theme.isDark;
  const pageBg = sanitizeCssValue(theme.canvasBg, isDark ? '#0f172a' : '#f8fafc');
  const surfaceBg = isDark ? 'rgba(15, 23, 42, 0.92)' : 'rgba(255, 255, 255, 0.94)';
  const textColor = isDark ? '#f1f5f9' : '#0f172a';
  const mutedColor = isDark ? '#94a3b8' : '#64748b';
  const borderColor = isDark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(15, 23, 42, 0.12)';
  const accentColor = sanitizeCssValue(theme.branchColors[0], '#4f46e5');

  const labelMap = escapeHtml(t('exportHtml.viewMap'));
  const labelOutline = escapeHtml(t('exportHtml.viewOutline'));
  const labelZoomIn = escapeHtml(t('exportHtml.zoomIn'));
  const labelZoomOut = escapeHtml(t('exportHtml.zoomOut'));
  const labelZoomReset = escapeHtml(t('exportHtml.zoomReset'));
  const labelExpandAll = escapeHtml(t('exportHtml.expandAll'));
  const labelCollapseAll = escapeHtml(t('exportHtml.collapseAll'));
  const labelGeneratedBy = escapeHtml(t('exportHtml.generatedBy'));

  return `<!doctype html>
<html lang="${escapeHtml(htmlLang)}" dir="${escapeHtml(htmlDir)}" data-theme="${isDark ? 'dark' : 'light'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeDocTitle} — Jotbrink</title>
  <style>
    :root {
      --jb-bg: ${pageBg};
      --jb-surface: ${surfaceBg};
      --jb-text: ${textColor};
      --jb-muted: ${mutedColor};
      --jb-border: ${borderColor};
      --jb-accent: ${accentColor};
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      min-height: 100%;
      background: var(--jb-bg);
      color: var(--jb-text);
      font-family: ${resolveExportFontStack(globalSettings)};
    }
    .jb-topbar {
      position: sticky;
      top: 0;
      z-index: 20;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 16px;
      background: var(--jb-surface);
      border-bottom: 1px solid var(--jb-border);
      backdrop-filter: blur(10px);
    }
    .jb-heading {
      display: flex;
      align-items: baseline;
      gap: 8px;
      min-width: 0;
    }
    .jb-heading h1 {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .jb-heading .jb-sub {
      font-size: 12px;
      color: var(--jb-muted);
    }
    .jb-controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }
    .jb-btn {
      appearance: none;
      border: 1px solid var(--jb-border);
      background: transparent;
      color: var(--jb-text);
      border-radius: 8px;
      padding: 5px 10px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .jb-btn:hover { opacity: 0.85; }
    .jb-btn.is-active {
      background: var(--jb-accent);
      border-color: var(--jb-accent);
      color: #ffffff;
    }
    .jb-stage {
      width: 100%;
      min-height: calc(100vh - 56px);
      overflow: auto;
      padding: 20px;
      display: flex;
      align-items: flex-start;
      justify-content: center;
    }
    .jb-svg-wrap {
      transform-origin: top center;
      transition: transform 120ms ease-out;
    }
    .jb-svg-wrap svg {
      display: block;
      max-width: none;
      height: auto;
    }
    .jb-outline {
      display: none;
      max-width: 860px;
      margin: 24px auto;
      padding: 20px 24px;
      background: var(--jb-surface);
      border: 1px solid var(--jb-border);
      border-radius: 14px;
    }
    .jb-list {
      list-style: none;
      margin: 6px 0 6px 18px;
      padding-left: 12px;
      border-left: 1px solid var(--jb-border);
    }
    .jb-outline > .jb-list {
      margin-left: 0;
      padding-left: 0;
      border-left: none;
    }
    .jb-item { margin: 6px 0; }
    .jb-item summary, .jb-leaf-row {
      cursor: pointer;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      line-height: 1.5;
    }
    .jb-depth-0 > details > summary, .jb-depth-0 > .jb-leaf-row {
      font-size: 17px;
      font-weight: 700;
    }
    .jb-depth-1 > details > summary, .jb-depth-1 > .jb-leaf-row {
      font-size: 14px;
      font-weight: 600;
    }
    .jb-link { color: var(--jb-accent); text-decoration: underline; }
    .jb-badges { display: inline-flex; flex-wrap: wrap; gap: 4px; }
    .jb-badge {
      font-size: 11px;
      padding: 1px 6px;
      border-radius: 999px;
      border: 1px solid var(--jb-border);
      color: var(--jb-muted);
    }
    .jb-note {
      margin: 4px 0 8px 18px;
      padding: 8px 10px;
      font-size: 12.5px;
      line-height: 1.55;
      color: var(--jb-muted);
      border-left: 2px solid var(--jb-accent);
      background: rgba(127, 127, 127, 0.08);
      border-radius: 4px;
    }
    .jb-footer {
      text-align: center;
      padding: 14px;
      font-size: 11px;
      color: var(--jb-muted);
    }
    body[data-view="outline"] .jb-stage { display: none; }
    body[data-view="outline"] .jb-outline { display: block; }
    body[data-view="outline"] .jb-map-only { display: none; }
    body[data-view="map"] .jb-outline-only { display: none; }
  </style>
</head>
<body data-view="map">
  <header class="jb-topbar">
    <div class="jb-heading">
      <h1>${safeDocTitle}</h1>
      <span class="jb-sub">${safeSheetTitle}</span>
    </div>
    <div class="jb-controls">
      <button type="button" class="jb-btn is-active" data-set-view="map">${labelMap}</button>
      <button type="button" class="jb-btn" data-set-view="outline">${labelOutline}</button>
      <button type="button" class="jb-btn jb-map-only" data-zoom="out">${labelZoomOut}</button>
      <button type="button" class="jb-btn jb-map-only" data-zoom="reset">${labelZoomReset}</button>
      <button type="button" class="jb-btn jb-map-only" data-zoom="in">${labelZoomIn}</button>
      <button type="button" class="jb-btn jb-outline-only" data-outline="expand">${labelExpandAll}</button>
      <button type="button" class="jb-btn jb-outline-only" data-outline="collapse">${labelCollapseAll}</button>
    </div>
  </header>
  <main class="jb-stage">
    <div class="jb-svg-wrap" id="jb-svg-wrap">${svgString}</div>
  </main>
  <section class="jb-outline">
    <ul class="jb-list">${rootOutline}${floatingOutline}</ul>
  </section>
  <footer class="jb-footer">${labelGeneratedBy}</footer>
  <script>
    (function () {
      var scale = 1;
      var wrap = document.getElementById('jb-svg-wrap');
      function applyScale() {
        if (wrap) wrap.style.transform = 'scale(' + scale.toFixed(2) + ')';
      }
      document.querySelectorAll('[data-set-view]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var v = btn.getAttribute('data-set-view') || 'map';
          document.body.setAttribute('data-view', v);
          document.querySelectorAll('[data-set-view]').forEach(function (b) {
            b.classList.toggle('is-active', b === btn);
          });
        });
      });
      document.querySelectorAll('[data-zoom]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var op = btn.getAttribute('data-zoom');
          if (op === 'in') scale = Math.min(3, scale + 0.15);
          else if (op === 'out') scale = Math.max(0.3, scale - 0.15);
          else scale = 1;
          applyScale();
        });
      });
      document.querySelectorAll('[data-outline]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var open = btn.getAttribute('data-outline') === 'expand';
          document.querySelectorAll('.jb-outline details').forEach(function (d) {
            d.open = open;
          });
        });
      });
    })();
  </script>
</body>
</html>`;
}

export function downloadSheetAsHtml(
  workbookName: string,
  sheet: Sheet,
  layout: LayoutResult,
  theme: MindMapTheme,
  workbookSettings: WorkbookLinkSettings,
  globalSettings: GlobalSettings,
  options: ExportHtmlOptions = {}
): void {
  const safeBaseName = workbookName.replace(/[<>:"/\\|?*]+/g, '_').trim() || 'jotbrink';
  const html = generateHtmlString(
    workbookName,
    sheet,
    layout,
    theme,
    workbookSettings,
    globalSettings,
    options
  );
  downloadTextFile(html, `${safeBaseName}.html`, 'text/html;charset=utf-8');
}
