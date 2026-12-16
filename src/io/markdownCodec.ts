import { detectPreliminaryMediaType } from '../core/linkDisplay';
import { createSheetId, createTopicId, createWorkbookId } from '../core/treeOps';
import type { Sheet, TaskStatus, TopicNode, Workbook } from '../core/types';
import { t } from '../i18n/messages';
import { downloadTextFile } from './exportSvg';

/**
 * 將單張畫布匯出為結構化 Markdown（保留超連結、任務核取方塊、標籤與備註）。
 */
export function exportSheetToMarkdown(sheet: Sheet): string {
  const root = sheet.rootTopicId ? sheet.topics[sheet.rootTopicId] : undefined;
  const hasFloatings = Boolean(
    sheet.floatingTopics?.some((ft) => Boolean(sheet.topics[ft.topicId]))
  );
  if (!root && !hasFloatings) return '';

  const lines: string[] = [];

  const formatNodeTitle = (node: TopicNode): string => {
    const baseTitle = (node.title || t('topic.blank')).replace(/\r?\n/g, ' ');
    const linked = node.link ? `[${baseTitle}](${node.link.url})` : baseTitle;
    const tagSuffix =
      node.labels && node.labels.length > 0
        ? ' ' + node.labels.map((tag) => `#${tag.replace(/\s+/g, '_')}`).join(' ')
        : '';
    return `${linked}${tagSuffix}`;
  };

  const formatTaskPrefix = (status?: TaskStatus): string => {
    if (status === 'done') return '[x] ';
    if (status === 'todo' || status === 'in-progress') return '[ ] ';
    return '';
  };

  const emitTree = (topicId: string, depth: number) => {
    const node = sheet.topics[topicId];
    if (!node) return;

    if (depth === 0) {
      lines.push(`# ${formatNodeTitle(node)}`);
      if (node.note?.trim()) {
        for (const noteLine of node.note.trim().split(/\r?\n/)) {
          lines.push(`> ${noteLine}`);
        }
      }
      lines.push('');
    } else if (depth === 1) {
      lines.push(`## ${formatTaskPrefix(node.taskStatus)}${formatNodeTitle(node)}`);
      if (node.link?.tweet?.text) {
        const tw = node.link.tweet;
        lines.push(`> 𝕏 ${tw.authorName} (@${tw.authorHandle}):`);
        for (const tLine of tw.text.trim().split(/\r?\n/)) {
          lines.push(`> ${tLine}`);
        }
      }
      if (node.note?.trim()) {
        for (const noteLine of node.note.trim().split(/\r?\n/)) {
          lines.push(`> ${noteLine}`);
        }
      }
    } else {
      const indent = '  '.repeat(depth - 2);
      lines.push(`${indent}- ${formatTaskPrefix(node.taskStatus)}${formatNodeTitle(node)}`);
      if (node.link?.tweet?.text) {
        const tw = node.link.tweet;
        lines.push(`${indent}  > 𝕏 ${tw.authorName} (@${tw.authorHandle}):`);
        for (const tLine of tw.text.trim().split(/\r?\n/)) {
          lines.push(`${indent}  > ${tLine}`);
        }
      }
      if (node.note?.trim()) {
        for (const noteLine of node.note.trim().split(/\r?\n/)) {
          lines.push(`${indent}  > ${noteLine}`);
        }
      }
    }

    for (const childId of node.childrenIds) {
      emitTree(childId, depth + 1);
    }

    if (depth === 1) {
      lines.push('');
    }
  };

  if (root) {
    emitTree(root.id, 0);
  }

  if (sheet.floatingTopics && sheet.floatingTopics.length > 0) {
    if (root) {
      lines.push('---', '', t('io.markdownFloatingHeading'));
    }
    for (const ft of sheet.floatingTopics) {
      if (sheet.topics[ft.topicId]) {
        emitTree(ft.topicId, 2);
      }
    }
  }

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

export function downloadSheetAsMarkdown(workbookName: string, sheet: Sheet): void {
  const md = exportSheetToMarkdown(sheet);
  const safeName = workbookName.replace(/[<>:"/\\|?*]+/g, '_').trim() || 'jotbrink';
  downloadTextFile(md, `${safeName}.md`, 'text/markdown;charset=utf-8');
}

export interface ParsedBranchNode {
  title: string;
  linkUrl?: string;
  taskStatus?: TaskStatus;
  labels?: string[];
  noteLines: string[];
  children: ParsedBranchNode[];
}

function parseLineDecorations(rawText: string): {
  title: string;
  linkUrl?: string;
  taskStatus?: TaskStatus;
  labels?: string[];
} {
  let text = rawText.trim();
  let taskStatus: TaskStatus | undefined;

  const taskMatch = text.match(/^\[([ xX])\]\s+(.*)$/);
  if (taskMatch) {
    taskStatus = taskMatch[1].toLowerCase() === 'x' ? 'done' : 'todo';
    text = taskMatch[2].trim();
  }

  // Extract trailing #tag tokens (only preceded by space so URL fragments aren't split)
  const labels: string[] = [];
  text = text
    .replace(/(?:^|\s)#([^\s#]+)(?=\s|$)/g, (_, tag: string) => {
      labels.push(tag);
      return '';
    })
    .trim();

  // Extract Markdown link [Title](https://...)
  let linkUrl: string | undefined;
  const mdLink = text.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
  if (mdLink) {
    text = mdLink[1].trim();
    linkUrl = mdLink[2].trim();
  } else if (/^https?:\/\/\S+$/.test(text)) {
    linkUrl = text;
  }

  return {
    title: text || linkUrl || t('topic.blank'),
    linkUrl,
    taskStatus,
    labels: labels.length > 0 ? labels : undefined,
  };
}

/**
 * 將 Markdown 標題 / 縮排清單解析成樹狀節點陣列（供匯入檔案與剪貼簿貼上多層大綱共用）。
 */
export function parseMarkdownToForest(markdown: string): ParsedBranchNode[] {
  const rawLines = markdown.replace(/\r\n/g, '\n').split('\n');
  const roots: ParsedBranchNode[] = [];

  type StackEntry = { level: number; node: ParsedBranchNode };
  const stack: StackEntry[] = [];
  let lastNode: ParsedBranchNode | null = null;
  let currentHeadingDepth = 0;

  for (const rawLine of rawLines) {
    if (!rawLine.trim() || /^---+$/.test(rawLine.trim())) continue;

    // Blockquote note attaches to the most recently parsed node
    const noteMatch = rawLine.match(/^\s*>\s?(.*)$/);
    if (noteMatch && lastNode) {
      lastNode.noteLines.push(noteMatch[1]);
      continue;
    }

    // Heading: # Title
    const headingMatch = rawLine.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length; // 1..6
      currentHeadingDepth = level;
      const deco = parseLineDecorations(headingMatch[2]);
      const node: ParsedBranchNode = {
        ...deco,
        noteLines: [],
        children: [],
      };

      while (stack.length > 0 && stack[stack.length - 1].level >= level) {
        stack.pop();
      }
      if (stack.length === 0) {
        roots.push(node);
      } else {
        stack[stack.length - 1].node.children.push(node);
      }
      stack.push({ level, node });
      lastNode = node;
      continue;
    }

    // Bullet / numbered list or indented text
    const listMatch = rawLine.match(/^(\s*)(?:[-*+]|\d+[.)])\s+(.+)$/);
    if (listMatch) {
      const indentSpaces = listMatch[1].replace(/\t/g, '  ').length;
      const listLevel = currentHeadingDepth + 1 + Math.floor(indentSpaces / 2);
      const deco = parseLineDecorations(listMatch[2]);
      const node: ParsedBranchNode = {
        ...deco,
        noteLines: [],
        children: [],
      };

      while (stack.length > 0 && stack[stack.length - 1].level >= listLevel) {
        stack.pop();
      }
      if (stack.length === 0) {
        roots.push(node);
      } else {
        stack[stack.length - 1].node.children.push(node);
      }
      stack.push({ level: listLevel, node });
      lastNode = node;
      continue;
    }

    // Plain non-empty line fallback
    const indentSpaces = rawLine.match(/^(\s*)/)?.[1].replace(/\t/g, '  ').length ?? 0;
    const plainLevel = currentHeadingDepth + 1 + Math.floor(indentSpaces / 2);
    const deco = parseLineDecorations(rawLine);
    const node: ParsedBranchNode = {
      ...deco,
      noteLines: [],
      children: [],
    };
    while (stack.length > 0 && stack[stack.length - 1].level >= plainLevel) {
      stack.pop();
    }
    if (stack.length === 0) {
      roots.push(node);
    } else {
      stack[stack.length - 1].node.children.push(node);
    }
    stack.push({ level: plainLevel, node });
    lastNode = node;
  }

  return roots;
}

export function importMarkdownToWorkbook(markdown: string, fallbackName?: string): Workbook {
  const resolvedFallback = fallbackName ?? t('workbook.importedMarkdown');
  const forest = parseMarkdownToForest(markdown);
  const now = Date.now();
  const sheetId = createSheetId();
  const topics: Record<string, TopicNode> = {};

  let rootBranch: ParsedBranchNode;
  if (forest.length === 1) {
    rootBranch = forest[0];
  } else {
    rootBranch = {
      title: resolvedFallback,
      noteLines: [],
      children: forest,
    };
  }

  const buildTopic = (
    branch: ParsedBranchNode,
    parentId: string | null,
    depth: number,
    indexUnderRoot: number
  ): string => {
    const id = createTopicId();
    const childIds: string[] = [];

    const node: TopicNode = {
      id,
      title: branch.title,
      titleManuallyEdited: branch.linkUrl ? branch.title !== branch.linkUrl : undefined,
      parentId,
      childrenIds: childIds,
      side: depth === 1 ? (indexUnderRoot % 2 === 0 ? 'right' : 'left') : undefined,
      taskStatus: branch.taskStatus,
      labels: branch.labels,
      note: branch.noteLines.length > 0 ? branch.noteLines.join('\n') : undefined,
      link: branch.linkUrl
        ? {
            url: branch.linkUrl,
            mediaType: detectPreliminaryMediaType(branch.linkUrl),
            fetchedTitle: branch.title !== branch.linkUrl ? branch.title : undefined,
            status: 'ready',
            displayModeOverride: 'inherit',
          }
        : undefined,
    };

    topics[id] = node;
    branch.children.forEach((child, idx) => {
      const cid = buildTopic(child, id, depth + 1, depth === 0 ? idx : indexUnderRoot);
      childIds.push(cid);
    });
    return id;
  };

  const rootId = buildTopic(rootBranch, null, 0, 0);

  return {
    id: createWorkbookId(),
    name: rootBranch.title || resolvedFallback,
    schemaVersion: 1,
    createdAt: now,
    updatedAt: now,
    linkSettings: {
      displayMode: 'inherit',
      thumbnailSize: 'inherit',
    },
    activeSheetId: sheetId,
    sheets: [
      {
        id: sheetId,
        title: t('sheet.numbered', { index: 1 }),
        rootTopicId: rootId,
        topics,
        floatingTopics: [],
        structure: 'mind-map',
        themeId: 'rainbow-light',
      },
    ],
  };
}
