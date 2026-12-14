import { detectPreliminaryMediaType } from '../core/linkDisplay';
import { createSheetId, createTopicId, createWorkbookId } from '../core/treeOps';
import type { Sheet, TopicNode, Workbook } from '../core/types';
import { downloadTextFile } from './exportSvg';

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r?\n/g, '&#10;');
}

function decodeXmlAttr(value: string): string {
  return value
    .replace(/&#10;/g, '\n')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/**
 * 將畫布匯出為標準 OPML 2.0 XML 格式（保留標題、超連結與備註）。
 */
export function exportSheetToOpml(workbookName: string, sheet: Sheet): string {
  const root = sheet.topics[sheet.rootTopicId];
  if (!root) return '';

  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    '  <head>',
    `    <title>${escapeXmlAttr(workbookName)}</title>`,
    `    <dateModified>${new Date().toUTCString()}</dateModified>`,
    '  </head>',
    '  <body>',
  ];

  const emitOutline = (topicId: string, indentLevel: number) => {
    const node = sheet.topics[topicId];
    if (!node) return;
    const indent = '  '.repeat(indentLevel);
    const attrs: string[] = [`text="${escapeXmlAttr(node.title || '空白主題')}"`];
    if (node.link?.url) {
      attrs.push(`type="link"`, `url="${escapeXmlAttr(node.link.url)}"`);
    }
    if (node.note?.trim()) {
      attrs.push(`_note="${escapeXmlAttr(node.note)}"`);
    }

    const validChildren = node.childrenIds.filter((cid) => Boolean(sheet.topics[cid]));
    if (validChildren.length === 0) {
      lines.push(`${indent}<outline ${attrs.join(' ')} />`);
    } else {
      lines.push(`${indent}<outline ${attrs.join(' ')}>`);
      for (const cid of validChildren) {
        emitOutline(cid, indentLevel + 1);
      }
      lines.push(`${indent}</outline>`);
    }
  };

  emitOutline(root.id, 2);

  lines.push('  </body>', '</opml>', '');
  return lines.join('\n');
}

export function downloadSheetAsOpml(workbookName: string, sheet: Sheet): void {
  const xml = exportSheetToOpml(workbookName, sheet);
  const safeName = workbookName.replace(/[<>:"/\\|?*]+/g, '_').trim() || 'jotbrink';
  downloadTextFile(xml, `${safeName}.opml`, 'text/xml;charset=utf-8');
}

function getXmlAttr(attrString: string, name: string): string | undefined {
  const regex = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const match = attrString.match(regex);
  const raw = match?.[1] ?? match?.[2];
  return raw !== undefined ? decodeXmlAttr(raw) : undefined;
}

/**
 * 匯入 OPML 2.0 檔案為 Jotbrink Workbook（純解析器，瀏覽器與 Node 測試皆相容）。
 */
export function importOpmlToWorkbook(xml: string, fallbackName = '匯入的 OPML'): Workbook {
  const now = Date.now();
  const sheetId = createSheetId();
  const topics: Record<string, TopicNode> = {};

  const headTitleMatch = xml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const docTitle = headTitleMatch ? decodeXmlAttr(headTitleMatch[1].trim()) : fallbackName;

  const bodyMatch = xml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const scope = bodyMatch ? bodyMatch[1] : xml;

  const topLevelIds: string[] = [];
  const stack: string[] = [];
  const tagRegex = /<(\/?)outline\b([^>]*)>/gi;

  let match: RegExpExecArray | null;
  while ((match = tagRegex.exec(scope)) !== null) {
    const [, closing, attrs] = match;
    if (closing) {
      stack.pop();
      continue;
    }
    const isSelfClosing = attrs.trim().endsWith('/');
    const id = createTopicId();
    const text = getXmlAttr(attrs, 'text') ?? getXmlAttr(attrs, 'title') ?? '未命名項目';
    const url = getXmlAttr(attrs, 'url') ?? getXmlAttr(attrs, 'htmlUrl');
    const note = getXmlAttr(attrs, '_note');
    const parentId = stack.length > 0 ? stack[stack.length - 1] : null;

    const node: TopicNode = {
      id,
      title: text,
      parentId,
      childrenIds: [],
      note: note || undefined,
      link:
        url && /^https?:\/\//i.test(url)
          ? {
              url,
              mediaType: detectPreliminaryMediaType(url),
              fetchedTitle: text,
              status: 'ready',
              displayModeOverride: 'inherit',
            }
          : undefined,
    };

    topics[id] = node;
    if (parentId && topics[parentId]) {
      topics[parentId].childrenIds.push(id);
    } else {
      topLevelIds.push(id);
    }

    if (!isSelfClosing) {
      stack.push(id);
    }
  }

  let rootTopicId: string;
  if (topLevelIds.length === 1) {
    rootTopicId = topLevelIds[0];
  } else {
    rootTopicId = createTopicId();
    topics[rootTopicId] = {
      id: rootTopicId,
      title: docTitle || fallbackName,
      parentId: null,
      childrenIds: topLevelIds,
    };
    for (const cid of topLevelIds) {
      topics[cid].parentId = rootTopicId;
    }
  }

  // Assign balanced left/right sides to level-1 children
  topics[rootTopicId].childrenIds.forEach((cid, idx) => {
    if (topics[cid]) {
      topics[cid].side = idx % 2 === 0 ? 'right' : 'left';
    }
  });

  return {
    id: createWorkbookId(),
    name: topics[rootTopicId].title || docTitle || fallbackName,
    schemaVersion: 1,
    createdAt: now,
    updatedAt: now,
    linkSettings: { displayMode: 'inherit', thumbnailSize: 'inherit' },
    activeSheetId: sheetId,
    sheets: [
      {
        id: sheetId,
        title: 'OPML 畫布',
        rootTopicId,
        topics,
        floatingTopics: [],
        boundaries: [],
        summaries: [],
        relationships: [],
        structure: 'mind-map',
        themeId: 'rainbow-light',
      },
    ],
  };
}
