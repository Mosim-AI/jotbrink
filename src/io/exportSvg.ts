import { parseFontPreference, resolveActiveFontStack } from '../core/fonts';
import { t } from '../i18n/messages';
import {
  buildInkLayerSvgTransform,
  buildSmoothStrokeSvgPath,
  buildStrokeArrowHeadPaths,
  buildStrokeDashArray,
  computeInkLayerLocalBounds,
  computeInkLayerWorldBounds,
  getEllipseGeometryFromPoints,
  getRectGeometryFromPoints,
  resolveSheetInkLayers,
} from '../core/inkStrokes';
import {
  resolveLinkDisplayMode,
  resolveThumbnailSize,
  THUMBNAIL_DIMENSIONS,
} from '../core/linkDisplay';
import { computeTreeTableExportLayout } from '../core/layout/treeTableLayout';
import {
  computeBoundariesLayout,
  computeRelationshipsLayout,
  computeSummariesLayout,
} from '../core/layout/visualElementsLayout';
import { buildSketchyRectPath, sketchifySvgPath } from '../core/sketchStyle';
import type { MindMapTheme } from '../core/themes';
import type {
  GlobalSettings,
  LayoutResult,
  Sheet,
  WorkbookLinkSettings,
} from '../core/types';

function escapeXml(str: string): string {
  return str
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]/gu, '\uFFFD')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// CSS in an HTML style block is raw text. Only admit simple paint values,
// never references, CSS escapes, additional declarations or nested functions.
export function sanitizeCssValue(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const color = value.trim();
  if (/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(color)) return color;
  if (/^[a-z]{1,32}$/i.test(color)) return color;
  if (color.length > 96) return fallback;
  const fn = /^(rgba?|hsla?)\(([-+.,%/\d ]+)\)$/i.exec(color);
  if (!fn) return fallback;
  const channels = fn[2].trim().split(/ *, *| *\/ *| +/);
  return (channels.length === 3 || channels.length === 4)
    && channels.every((channel) => /^[+-]?(?:\d*\.)?\d+%?$/.test(channel))
    ? color
    : fallback;
}

export function resolveExportFontStack(settings: GlobalSettings): string {
  // Check the unquoted family before the shared resolver adds quotes and fallbacks.
  const pref = parseFontPreference(settings.fontPreference);
  const family = pref.kind === 'custom' ? settings.fontCustomFamilyName : pref.value;
  if (
    pref.kind !== 'preset' &&
    (typeof family !== 'string' || !/^[\p{L}\p{M}\p{N} ._&()+,'-]{1,120}$/u.test(family))
  ) {
    return resolveActiveFontStack();
  }
  return resolveActiveFontStack(settings);
}

function sanitizeSvgAttr(color: unknown, fallback = '#64748b'): string {
  return escapeXml(sanitizeCssValue(color, fallback));
}

function matchesAvifHeader(header: string): boolean {
  // The generic HEIF brand mif1 alone does not identify an AV1 image.
  if (header.length < 16 || header.slice(4, 8) !== 'ftyp') return false;
  const bytes = Uint8Array.from(header.slice(0, 4), (ch) => ch.charCodeAt(0));
  const size = new DataView(bytes.buffer).getUint32(0);
  if (size < 16 || size % 4 !== 0 || size > header.length) return false;
  // Inspect only the major brand and aligned compatible brands inside ftyp.
  for (let offset = 8; offset < size; offset += 4) {
    if (offset === 12) continue; // minor version
    const brand = header.slice(offset, offset + 4);
    if (brand === 'avif' || brand === 'avis') return true;
  }
  return false;
}

function matchesImageHeader(type: string, header: string): boolean {
  switch (type) {
    case 'png':
    case 'apng': return header.startsWith('\x89PNG\r\n\x1a\n');
    case 'jpeg':
    case 'jpg': return header.startsWith('\xff\xd8\xff');
    case 'gif': return /^GIF8[79]a/.test(header);
    case 'webp': return header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP';
    case 'avif': return matchesAvifHeader(header);
    case 'bmp': return header.startsWith('BM');
    case 'x-icon':
    case 'vnd.microsoft.icon': return header.startsWith('\x00\x00\x01\x00');
    default: return false;
  }
}

// Return a ready-to-embed, XML-escaped href or omit the image altogether.
function sanitizeSvgImageHref(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const data = /^data:image\/([a-z.-]+);base64,/i.exec(value);
  if (data) {
    const payload = value.slice(data[0].length);
    if (payload.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(payload)) return null;
    // Check only the header and final quartet, without decoding a large attachment.
    if (btoa(atob(payload.slice(-4))) !== payload.slice(-4)) return null;
    const type = data[1].toLowerCase();
    // Bound inspection to 768 bytes for the AVIF file type box, 12 for other signatures.
    const header = atob(payload.slice(0, type === 'avif' ? 1024 : 16));
    if (!matchesImageHeader(type, header)) return null;
    return escapeXml(value);
  }
  if (!/^https?:\/\/[^/?#]/i.test(value) || /[\s\x00-\x1f\x7f<>"\\]/.test(value)) return null;
  try {
    const url = new URL(value);
    if (!url.hostname || url.username || url.password) return null;
    return escapeXml(url.href);
  } catch {
    return null;
  }
}

function wrapTextLines(text: string, maxChars: number, maxLines: number): string[] {
  const result: string[] = [];
  const paragraphs = text.split('\n');
  for (const para of paragraphs) {
    let current = '';
    let units = 0;
    for (const ch of para) {
      const code = ch.codePointAt(0) ?? 0;
      const w = code > 0x2e7f ? 1.85 : 1;
      if (units + w > maxChars && current.length > 0) {
        result.push(current);
        current = ch;
        units = w;
        if (result.length >= maxLines) break;
      } else {
        current += ch;
        units += w;
      }
    }
    if (result.length < maxLines && current) {
      result.push(current);
    }
    if (result.length >= maxLines) break;
  }
  if (result.length === maxLines && text.length > result.join('').length) {
    const last = Array.from(result[result.length - 1]);
    result[result.length - 1] = `${last.slice(0, Math.max(1, last.length - 1)).join('')}…`;
  }
  return result.length > 0 ? result : [''];
}

export interface ExportSvgOptions {
  padding?: number;
  transparentBg?: boolean;
}

export function generateSvgString(
  sheet: Sheet,
  layoutInput: LayoutResult,
  theme: MindMapTheme,
  workbookSettings: WorkbookLinkSettings,
  globalSettings: GlobalSettings,
  options: ExportSvgOptions = {}
): string {
  const isTreeTable = sheet.structure === 'tree-table';
  const layout = isTreeTable
    ? computeTreeTableExportLayout(sheet, workbookSettings, globalSettings)
    : layoutInput;
  const padding = options.padding ?? 64;
  const { bounds } = layout;

  const boundaries = isTreeTable ? [] : computeBoundariesLayout(sheet, layout, theme);
  const summaries = isTreeTable ? [] : computeSummariesLayout(sheet, layout, theme);
  const relationships = isTreeTable ? [] : computeRelationshipsLayout(sheet, layout, theme);

  let minX = bounds.minX;
  let minY = bounds.minY;
  let maxX = bounds.maxX;
  let maxY = bounds.maxY;

  for (const b of boundaries) {
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }
  for (const s of summaries) {
    minX = Math.min(minX, s.labelX - 150);
    maxX = Math.max(maxX, s.labelX + 150);
  }
  for (const r of relationships) {
    for (const px of [r.x1, r.x2, r.cp1x, r.cp2x, r.midX]) {
      minX = Math.min(minX, px - 40);
      maxX = Math.max(maxX, px + 40);
    }
    for (const py of [r.y1, r.y2, r.cp1y, r.cp2y, r.midY]) {
      minY = Math.min(minY, py - 24);
      maxY = Math.max(maxY, py + 24);
    }
  }

  const inkLayers = isTreeTable ? [] : resolveSheetInkLayers(sheet).filter((l) => l.visible !== false);
  for (const layer of inkLayers) {
    const lb = computeInkLayerWorldBounds(layer);
    if (!lb) continue;
    minX = Math.min(minX, lb.minX);
    minY = Math.min(minY, lb.minY);
    maxX = Math.max(maxX, lb.maxX);
    maxY = Math.max(maxY, lb.maxY);
  }

  const vbX = Math.floor(minX - padding);
  const vbY = Math.floor(minY - padding);
  const vbW = Math.max(240, Math.ceil(maxX - minX + padding * 2));
  const vbH = Math.max(160, Math.ceil(maxY - minY + padding * 2));

  const canvasBg = sanitizeSvgAttr(theme.canvasBg, theme.isDark ? '#0f172a' : '#f8fafc');
  const nodeBg = sanitizeSvgAttr(theme.nodeBg, theme.isDark ? '#1e293b' : '#ffffff');
  const nodeText = sanitizeSvgAttr(theme.nodeText, theme.isDark ? '#f1f5f9' : '#0f172a');
  const nodeSubText = sanitizeSvgAttr(theme.nodeSubText);
  const nodeBorder = sanitizeSvgAttr(theme.nodeBorder);
  const rootBorder = sanitizeSvgAttr(theme.rootBorder);
  const defs: string[] = [
    `<filter id="mf-shadow" x="-10%" y="-10%" width="120%" height="130%">
      <feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="${sanitizeSvgAttr(theme.isDark ? '#000000' : '#0f172a')}" flood-opacity="${theme.isDark ? '0.4' : '0.09'}" />
    </filter>`,
  ];

  const isHandDrawn = Boolean(sheet.handDrawn && !isTreeTable);
  const edgeParts: string[] = [];
  for (const edge of layout.edges) {
    const color = sanitizeSvgAttr(
      theme.branchColors[Math.abs(edge.branchColorIndex) % theme.branchColors.length] ??
      theme.branchColors[0]
    );
    const edgePath = escapeXml(isHandDrawn ? sketchifySvgPath(edge.path, edge.id, 2.3) : edge.path);
    if (edge.kind === 'tapered') {
      edgeParts.push(`<path d="${edgePath}" fill="${color}" opacity="0.92" />`);
    } else {
      edgeParts.push(
        `<path d="${edgePath}" fill="none" stroke="${color}" stroke-width="${isHandDrawn ? 2.5 : edge.kind === 'tree-elbow' ? 2 : 2.2}" stroke-linecap="round" stroke-linejoin="round" opacity="0.88" />`
      );
    }
  }

  const thumbSize = resolveThumbnailSize(workbookSettings, globalSettings);
  const thumbDim = THUMBNAIL_DIMENSIONS[thumbSize];
  const nodeParts: string[] = [];

  for (const node of layout.nodeList) {
    const topic = sheet.topics[node.id];
    if (!topic) continue;

    const branchColor =
      node.branchColorIndex >= 0
        ? sanitizeSvgAttr(theme.branchColors[node.branchColorIndex % theme.branchColors.length])
        : rootBorder;

    const isRoot = node.depth === 0;
    const isMain = node.depth === 1;
    const rx = isTreeTable ? 0 : isRoot ? 14 : topic.link ? 12 : isMain ? 10 : 8;
    const fill = sanitizeSvgAttr(topic.style?.bgColor, isRoot ? sanitizeSvgAttr(theme.rootBg, nodeBg) : nodeBg);
    const stroke = sanitizeSvgAttr(
      topic.style?.borderColor,
      isTreeTable ? nodeBorder : isRoot ? rootBorder : isMain ? branchColor : nodeBorder
    );
    const strokeWidth = isTreeTable ? 1 : isRoot ? 2 : isMain ? 2 : 1.25;
    const textColor = sanitizeSvgAttr(
      topic.style?.textColor,
      isRoot ? sanitizeSvgAttr(theme.rootText, nodeText) : nodeText
    );
    const attachment = topic.link ? null : sanitizeSvgImageHref(topic.image?.dataUrl);

    const parts: string[] = [
      isHandDrawn
        ? `<path d="${escapeXml(buildSketchyRectPath(node.x, node.y, node.width, node.height, rx, node.id))}" fill="${fill}" stroke="${stroke}" stroke-width="${Math.max(1.8, strokeWidth)}" filter="url(#mf-shadow)" />`
        : `<rect x="${node.x.toFixed(1)}" y="${node.y.toFixed(1)}" width="${node.width.toFixed(1)}" height="${node.height.toFixed(1)}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" ${isTreeTable ? '' : 'filter="url(#mf-shadow)"'} />`,
    ];

    if (isTreeTable && isMain) {
      parts.push(
        `<rect x="${node.x.toFixed(1)}" y="${node.y.toFixed(1)}" width="4" height="${node.height.toFixed(1)}" fill="${branchColor}" />`
      );
    }

    if (topic.link) {
      const mode = resolveLinkDisplayMode(topic.link, workbookSettings, globalSettings);
      const thumbnail = sanitizeSvgImageHref(topic.link.thumbnailDataUrl);

      if (
        topic.link.mediaType === 'tweet' &&
        (mode === 'both' || mode === 'thumbnail-only') &&
        topic.link.tweet
      ) {
        const tw = topic.link.tweet;
        const twBg = theme.isDark ? '#15202B' : '#FFFFFF';
        const twText = theme.isDark ? '#F7F9F9' : '#0F1419';
        const twSub = theme.isDark ? '#8B98A5' : '#536471';
        const pad = 12;
        parts.push(
          `<rect x="${(node.x + 1).toFixed(1)}" y="${(node.y + 1).toFixed(1)}" width="${Math.max(20, node.width - 2).toFixed(1)}" height="${Math.max(20, node.height - 2).toFixed(1)}" rx="11" fill="${twBg}" />`
        );

        let cursorY = node.y + pad;
        const avatar = sanitizeSvgImageHref(tw.avatarDataUrl);
        if (avatar) {
          const avClip = `tw-av-${node.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
          defs.push(
            `<clipPath id="${avClip}"><circle cx="${(node.x + pad + 16).toFixed(1)}" cy="${(cursorY + 16).toFixed(1)}" r="16" /></clipPath>`
          );
          parts.push(
            `<image href="${avatar}" x="${(node.x + pad).toFixed(1)}" y="${cursorY.toFixed(1)}" width="32" height="32" preserveAspectRatio="xMidYMid slice" clip-path="url(#${avClip})" />`
          );
        }
        const headerX = node.x + pad + (avatar ? 40 : 0);
        parts.push(
          `<text x="${headerX.toFixed(1)}" y="${(cursorY + 13).toFixed(1)}" fill="${twText}" font-size="12.5" font-weight="700">${escapeXml(tw.authorName)}</text>`,
          `<text x="${headerX.toFixed(1)}" y="${(cursorY + 28).toFixed(1)}" fill="${twSub}" font-size="11">@${escapeXml(tw.authorHandle)}</text>`,
          `<text x="${(node.x + node.width - pad).toFixed(1)}" y="${(cursorY + 16).toFixed(1)}" fill="${twText}" font-size="14" font-weight="800" text-anchor="end">𝕏</text>`
        );

        cursorY += 44;
        const maxChars = Math.max(18, Math.floor((node.width - pad * 2) / 7.5));
        const bodyLines = wrapTextLines(tw.text.replace(/\n+/g, ' '), maxChars, 6);
        bodyLines.forEach((line, idx) => {
          parts.push(
            `<text x="${(node.x + pad).toFixed(1)}" y="${(cursorY + idx * 18).toFixed(1)}" fill="${twText}" font-size="12.5">${escapeXml(line)}</text>`
          );
        });

        const firstImg = sanitizeSvgImageHref(tw.media?.find((m) => Boolean(m.dataUrl))?.dataUrl);
        const afterTextY = cursorY + bodyLines.length * 18 + 6;
        const availForImg = node.y + node.height - afterTextY - 26;
        if (firstImg && availForImg >= 48) {
          const imgClip = `tw-img-${node.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
          const imgW = Math.max(40, node.width - pad * 2);
          const imgH = Math.min(140, availForImg);
          defs.push(
            `<clipPath id="${imgClip}"><rect x="${(node.x + pad).toFixed(1)}" y="${afterTextY.toFixed(1)}" width="${imgW.toFixed(1)}" height="${imgH.toFixed(1)}" rx="8" /></clipPath>`
          );
          parts.push(
            `<image href="${firstImg}" x="${(node.x + pad).toFixed(1)}" y="${afterTextY.toFixed(1)}" width="${imgW.toFixed(1)}" height="${imgH.toFixed(1)}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${imgClip})" />`
          );
        }

        const metrics: string[] = [];
        if (typeof tw.likes === 'number') metrics.push(`♥ ${tw.likes}`);
        if (typeof tw.replies === 'number') metrics.push(`💬 ${tw.replies}`);
        if (typeof tw.retweets === 'number') metrics.push(`↻ ${tw.retweets}`);
        if (metrics.length > 0) {
          parts.push(
            `<text x="${(node.x + pad).toFixed(1)}" y="${(node.y + node.height - 10).toFixed(1)}" fill="${twSub}" font-size="10.5" font-weight="600">${escapeXml(metrics.join('   '))}</text>`
          );
        }
      } else if (mode === 'both' && thumbSize === 'xs' && thumbnail) {
        // 64px 精巧橫排：左圖 64×36 ＋ 右側標題
        const pad = 6;
        const imgX = node.x + pad;
        const imgY = node.y + Math.max(pad, (node.height - thumbDim.height) / 2);
        const imgW = thumbDim.width;
        const imgH = thumbDim.height;
        const clipId = `clip-${node.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
        defs.push(
          `<clipPath id="${clipId}"><rect x="${imgX.toFixed(1)}" y="${imgY.toFixed(1)}" width="${imgW}" height="${imgH}" rx="6" /></clipPath>`
        );
        parts.push(
          `<image href="${thumbnail}" x="${imgX.toFixed(1)}" y="${imgY.toFixed(1)}" width="${imgW}" height="${imgH}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clipId})" />`
        );
        const textX = imgX + imgW + 10;
        const availW = Math.max(80, node.width - (imgW + pad * 2 + 16));
        const titleText = topic.title || topic.link.fetchedTitle || topic.link.url;
        const maxChars = Math.max(12, Math.floor(availW / 7.5));
        const lines = wrapTextLines(titleText, maxChars, 2);
        const textStartY = node.y + (lines.length === 1 ? node.height / 2 + 1 : 18);
        lines.forEach((line, idx) => {
          parts.push(
            `<text x="${textX.toFixed(1)}" y="${(textStartY + idx * 15).toFixed(1)}" fill="${textColor}" font-size="12" font-weight="600">${escapeXml(line)}</text>`
          );
        });
        if (topic.link.siteName) {
          parts.push(
            `<text x="${textX.toFixed(1)}" y="${(node.y + node.height - 7).toFixed(1)}" fill="${nodeSubText}" font-size="9.5">${escapeXml(topic.link.siteName)}</text>`
          );
        }
      } else if ((mode === 'both' || mode === 'thumbnail-only') && thumbnail) {
        const pad = thumbSize === 'xs' ? 4 : 6;
        const imgX = node.x + pad;
        const imgY = node.y + pad;
        const imgW = Math.max(32, node.width - pad * 2);
        const imgH =
          mode === 'thumbnail-only'
            ? Math.max(24, node.height - pad * 2)
            : Math.min(thumbDim.height, Math.max(36, node.height - 54));
        const clipId = `clip-${node.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
        defs.push(
          `<clipPath id="${clipId}"><rect x="${imgX.toFixed(1)}" y="${imgY.toFixed(1)}" width="${imgW.toFixed(1)}" height="${imgH.toFixed(1)}" rx="${thumbSize === 'xs' ? 5 : 8}" /></clipPath>`
        );
        parts.push(
          `<image href="${thumbnail}" x="${imgX.toFixed(1)}" y="${imgY.toFixed(1)}" width="${imgW.toFixed(1)}" height="${imgH.toFixed(1)}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clipId})" />`
        );

        if (topic.link.mediaType === 'video' && thumbSize !== 'xs') {
          const badgeText = topic.link.duration ? `▶ ${topic.link.duration}` : t('io.svgVideoBadge');
          const bw = Math.max(44, badgeText.length * 7.5 + 12);
          const bx = imgX + imgW - bw - 6;
          const by = imgY + imgH - 22;
          parts.push(
            `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="18" rx="4" fill="rgba(15,23,42,0.78)" />`,
            `<text x="${(bx + bw / 2).toFixed(1)}" y="${(by + 12.5).toFixed(1)}" fill="#ffffff" font-size="10" font-weight="600" text-anchor="middle">${escapeXml(badgeText)}</text>`
          );
        }

        if (mode === 'both') {
          const titleText = topic.title || topic.link.fetchedTitle || topic.link.url;
          const maxChars = Math.max(16, Math.floor((node.width - 24) / 7.5));
          const lines = wrapTextLines(titleText, maxChars, 2);
          const textStartY = imgY + imgH + 18;
          lines.forEach((line, idx) => {
            parts.push(
              `<text x="${(node.x + 12).toFixed(1)}" y="${(textStartY + idx * 17).toFixed(1)}" fill="${textColor}" font-size="12.5" font-weight="600">${escapeXml(line)}</text>`
            );
          });
          if (topic.link.siteName) {
            parts.push(
              `<text x="${(node.x + 12).toFixed(1)}" y="${(node.y + node.height - 9).toFixed(1)}" fill="${nodeSubText}" font-size="10.5">${escapeXml(topic.link.siteName)}</text>`
            );
          }
        }
      } else {
        // Title-only / URL-raw / Fallback card without thumbnail
        const displayText =
          mode === 'url-raw'
            ? topic.link.url
            : topic.title || topic.link.fetchedTitle || topic.link.url;
        const maxChars = Math.max(16, Math.floor((node.width - 36) / 7.6));
        const lines = wrapTextLines(displayText, maxChars, 2);
        const startY = node.y + node.height / 2 - ((lines.length - 1) * 18) / 2 + 4.5;
        const favicon = sanitizeSvgImageHref(topic.link.faviconDataUrl);
        const leftOffset = favicon ? 32 : 14;
        if (favicon) {
          parts.push(
            `<image href="${favicon}" x="${(node.x + 10).toFixed(1)}" y="${(node.y + node.height / 2 - 8).toFixed(1)}" width="16" height="16" />`
          );
        }
        lines.forEach((line, idx) => {
          parts.push(
            `<text x="${(node.x + leftOffset).toFixed(1)}" y="${(startY + idx * 18).toFixed(1)}" fill="${mode === 'url-raw' ? branchColor : textColor}" font-size="13" font-weight="500">${escapeXml(line)}</text>`
          );
        });
      }
    } else if (attachment && topic.image) {
      // Standard topic with embedded image attachment
      const pad = 8;
      const imgW = Math.max(48, Math.min(topic.image.width ?? node.width - pad * 2, node.width - pad * 2));
      const imgH = Math.max(36, node.height - 38 - pad * 2);
      const imgX = node.x + (node.width - imgW) / 2;
      const imgY = node.y + pad;
      const clipId = `imgclip-${node.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
      defs.push(
        `<clipPath id="${clipId}"><rect x="${imgX.toFixed(1)}" y="${imgY.toFixed(1)}" width="${imgW.toFixed(1)}" height="${imgH.toFixed(1)}" rx="7" /></clipPath>`
      );
      parts.push(
        `<image href="${attachment}" x="${imgX.toFixed(1)}" y="${imgY.toFixed(1)}" width="${imgW.toFixed(1)}" height="${imgH.toFixed(1)}" preserveAspectRatio="xMidYMid meet" clip-path="url(#${clipId})" />`
      );
      const fontSize = isRoot ? 15.5 : isMain ? 13.5 : 12.5;
      const fontWeight = isRoot ? 700 : isMain ? 600 : 500;
      const maxChars = Math.max(12, Math.floor((node.width - 24) / (fontSize * 0.56)));
      const lines = wrapTextLines(topic.title || t('topic.imageNode'), maxChars, 2);
      const textStartY = imgY + imgH + 17;
      lines.forEach((line, idx) => {
        parts.push(
          `<text x="${(node.x + node.width / 2).toFixed(1)}" y="${(textStartY + idx * 16).toFixed(1)}" fill="${textColor}" font-size="${fontSize}" font-weight="${fontWeight}" text-anchor="middle">${escapeXml(line)}</text>`
        );
      });
    } else {
      // Standard text node
      const fontSize = isRoot ? 17 : isMain ? 14.5 : 13.5;
      const fontWeight =
        topic.style?.bold === true
          ? 800
          : topic.style?.bold === false
            ? 400
            : isRoot
              ? 700
              : isMain
                ? 600
                : 400;
      const fontStyleAttr = topic.style?.italic ? ' font-style="italic"' : '';
      const maxChars = Math.max(12, Math.floor((node.width - 28) / (fontSize * 0.56)));
      const lines = wrapTextLines(topic.title || t('topic.blank'), maxChars, 4);
      const lineHeight = fontSize * 1.4;
      const startY = node.y + node.height / 2 - ((lines.length - 1) * lineHeight) / 2 + fontSize * 0.35;
      lines.forEach((line, idx) => {
        parts.push(
          `<text x="${(node.x + node.width / 2).toFixed(1)}" y="${(startY + idx * lineHeight).toFixed(1)}" fill="${textColor}" font-size="${fontSize}" font-weight="${fontWeight}"${fontStyleAttr} text-anchor="middle">${escapeXml(line)}</text>`
        );
      });
    }

    nodeParts.push(`<g data-topic-id="${escapeXml(node.id)}">${parts.join('')}</g>`);
  }

  const boundaryParts: string[] = boundaries.map((b) => {
    const stroke = sanitizeSvgAttr(b.strokeColor);
    const dash = b.dashed ? 'stroke-dasharray="6 4"' : '';
    const titlePart = b.title
      ? `<rect x="${(b.x + 12).toFixed(1)}" y="${(b.y - 10).toFixed(1)}" width="${Math.max(54, b.title.length * 11 + 18)}" height="20" rx="6" fill="${stroke}" />
         <text x="${(b.x + 21).toFixed(1)}" y="${(b.y + 4).toFixed(1)}" fill="#ffffff" font-size="11" font-weight="600">${escapeXml(b.title)}</text>`
      : '';
    return `<g data-boundary-id="${escapeXml(b.id)}">
      <rect x="${b.x.toFixed(1)}" y="${b.y.toFixed(1)}" width="${b.width.toFixed(1)}" height="${b.height.toFixed(1)}" rx="14" fill="${sanitizeSvgAttr(b.fillColor, 'none')}" stroke="${stroke}" stroke-width="1.8" ${dash} />
      ${titlePart}
    </g>`;
  });

  const summaryParts: string[] = summaries.map((s) => {
    const color = sanitizeSvgAttr(s.color);
    const pillW = Math.max(70, s.title.length * 11 + 24);
    const pillX = s.side === 'right' ? s.labelX : s.labelX - pillW;
    return `<g data-summary-id="${escapeXml(s.id)}">
      <path d="${escapeXml(s.bracePath)}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" />
      <rect x="${pillX.toFixed(1)}" y="${(s.labelY - 15).toFixed(1)}" width="${pillW}" height="30" rx="8" fill="${nodeBg}" stroke="${color}" stroke-width="1.6" />
      <text x="${(pillX + pillW / 2).toFixed(1)}" y="${(s.labelY + 4).toFixed(1)}" fill="${nodeText}" font-size="12.5" font-weight="600" text-anchor="middle">${escapeXml(s.title)}</text>
    </g>`;
  });

  const relationParts: string[] = relationships.map((r) => {
    const color = sanitizeSvgAttr(r.color);
    const dash = r.dashed ? 'stroke-dasharray="5 4"' : '';
    const endArrow =
      r.arrowMode !== 'none' ? `<polygon points="${escapeXml(r.arrowPoints)}" fill="${color}" />` : '';
    const startArrow =
      r.arrowMode === 'both' ? `<polygon points="${escapeXml(r.startArrowPoints)}" fill="${color}" />` : '';
    const trimmedTitle = (r.title ?? '').trim();
    const labelW = Math.max(72, trimmedTitle.length * 11 + 24);
    const labelPart = trimmedTitle
      ? r.showBorder
        ? `<rect x="${(r.midX - labelW / 2).toFixed(1)}" y="${(r.midY - 11).toFixed(1)}" width="${labelW}" height="22" rx="11" fill="${nodeBg}" stroke="${color}" stroke-width="1.2" />
         <text x="${r.midX.toFixed(1)}" y="${(r.midY + 4).toFixed(1)}" fill="${color}" font-size="11" font-weight="600" text-anchor="middle">${escapeXml(trimmedTitle)}</text>`
        : `<rect x="${(r.midX - labelW / 2).toFixed(1)}" y="${(r.midY - 10).toFixed(1)}" width="${labelW}" height="20" rx="6" fill="${canvasBg}" fill-opacity="0.88" stroke="none" />
         <text x="${r.midX.toFixed(1)}" y="${(r.midY + 4).toFixed(1)}" fill="${color}" font-size="11" font-weight="600" text-anchor="middle">${escapeXml(trimmedTitle)}</text>`
      : '';
    return `<g data-rel-id="${escapeXml(r.id)}">
      <path d="${escapeXml(r.path)}" fill="none" stroke="${color}" stroke-width="2" ${dash} />
      ${startArrow}
      ${endArrow}
      ${labelPart}
    </g>`;
  });

  const renderStrokeSvg = (st: (typeof inkLayers)[number]['strokes'][number]): string => {
    const color = sanitizeSvgAttr(st.color);
    const dash = buildStrokeDashArray(st);
    const dashAttr = dash ? ` stroke-dasharray="${escapeXml(dash)}"` : '';
    const fillAttr =
      (st.fillOpacity ?? 0) > 0
        ? ` fill="${color}" fill-opacity="${Math.min(0.6, st.fillOpacity ?? 0).toFixed(2)}"`
        : ' fill="none"';

    if (st.tool === 'rect') {
      const rect = getRectGeometryFromPoints(st.points);
      if (!rect) return '';
      return `<rect data-stroke-id="${escapeXml(st.id)}" x="${rect.x.toFixed(1)}" y="${rect.y.toFixed(1)}" width="${rect.width.toFixed(1)}" height="${rect.height.toFixed(1)}" rx="6"${fillAttr} stroke="${color}" stroke-width="${st.width.toFixed(1)}" stroke-opacity="${st.opacity.toFixed(2)}"${dashAttr} stroke-linejoin="round" />`;
    }

    if (st.tool === 'circle') {
      const ell = getEllipseGeometryFromPoints(st.points);
      if (!ell) return '';
      return `<ellipse data-stroke-id="${escapeXml(st.id)}" cx="${ell.cx.toFixed(1)}" cy="${ell.cy.toFixed(1)}" rx="${ell.rx.toFixed(1)}" ry="${ell.ry.toFixed(1)}"${fillAttr} stroke="${color}" stroke-width="${st.width.toFixed(1)}" stroke-opacity="${st.opacity.toFixed(2)}"${dashAttr} />`;
    }

    const d =
      st.tool === 'line' && st.points.length >= 2
        ? `M ${st.points[0].x.toFixed(1)} ${st.points[0].y.toFixed(1)} L ${st.points[st.points.length - 1].x.toFixed(1)} ${st.points[st.points.length - 1].y.toFixed(1)}`
        : buildSmoothStrokeSvgPath(st.points);
    if (!d) return '';
    const arrows = buildStrokeArrowHeadPaths(st)
      .map(
        (ad) =>
          `<path d="${escapeXml(ad)}" fill="none" stroke="${color}" stroke-width="${st.width.toFixed(1)}" stroke-opacity="${st.opacity.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round" />`
      )
      .join('');
    return `<g data-stroke-id="${escapeXml(st.id)}"><path d="${escapeXml(d)}" fill="none" stroke="${color}" stroke-width="${st.width.toFixed(1)}" stroke-opacity="${st.opacity.toFixed(2)}"${dashAttr} stroke-linecap="round" stroke-linejoin="round" />${arrows}</g>`;
  };

  const strokeParts: string[] = inkLayers
    .map((layer) => {
      const bounds = computeInkLayerLocalBounds(layer);
      const transform = buildInkLayerSvgTransform(layer, bounds);
      const inner = layer.strokes.map(renderStrokeSvg).filter(Boolean).join('');
      if (!inner) return '';
      const transformAttr = transform ? ` transform="${escapeXml(transform)}"` : '';
      return `<g data-ink-layer-id="${escapeXml(layer.id)}"${transformAttr}>${inner}</g>`;
    })
    .filter(Boolean);

  const bgRect = options.transparentBg
    ? ''
    : `<rect x="${vbX}" y="${vbY}" width="${vbW}" height="${vbH}" fill="${canvasBg}" />`;

  const activeFontStack = escapeXml(resolveExportFontStack(globalSettings));
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${vbW}" height="${vbH}" viewBox="${vbX} ${vbY} ${vbW} ${vbH}" style="font-family: ${activeFontStack};">`,
    `<defs>${defs.join('')}</defs>`,
    bgRect,
    `<g id="boundaries">${boundaryParts.join('')}</g>`,
    `<g id="edges">${edgeParts.join('')}</g>`,
    `<g id="nodes">${nodeParts.join('')}</g>`,
    `<g id="summaries">${summaryParts.join('')}</g>`,
    `<g id="relationships">${relationParts.join('')}</g>`,
    `<g id="strokes">${strokeParts.join('')}</g>`,
    '</svg>',
  ].join('\n');
}

export function downloadTextFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
