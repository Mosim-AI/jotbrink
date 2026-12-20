import { nanoid } from 'nanoid';
import { getActiveLocale, type ResolvedLocale } from '../i18n/core';
import { t } from '../i18n/messages';
import type { ParsedBranchNode } from '../io/markdownCodec';
import { detectPreliminaryMediaType } from './linkDisplay';
import type {
  FilterPreset,
  LayoutNode,
  LinkAttachment,
  Sheet,
  StructureType,
  TopicNode,
  Workbook,
} from './types';

export function createTopicId(): string {
  return `t_${nanoid(10)}`;
}

export function createSheetId(): string {
  return `s_${nanoid(8)}`;
}

export function createWorkbookId(): string {
  return `wb_${nanoid(10)}`;
}

export function createNewSheet(
  title?: string,
  structure: StructureType = 'mind-map',
  themeId = 'rainbow-light'
): Sheet {
  const resolvedTitle = title ?? t('sheet.new');
  const now = Date.now();
  const rootId = createTopicId();
  const c1 = createTopicId();
  const c2 = createTopicId();

  return {
    id: createSheetId(),
    title: resolvedTitle,
    rootTopicId: rootId,
    floatingTopics: [],
    structure,
    themeId,
    topics: {
      [rootId]: {
        id: rootId,
        title: resolvedTitle,
        parentId: null,
        childrenIds: [c1, c2],
        createdAt: now,
      },
      [c1]: {
        id: c1,
        title: t('topic.mainNumbered', { index: 1 }),
        parentId: rootId,
        childrenIds: [],
        side: 'right',
        createdAt: now,
      },
      [c2]: {
        id: c2,
        title: t('topic.mainNumbered', { index: 2 }),
        parentId: rootId,
        childrenIds: [],
        side: 'left',
        createdAt: now,
      },
    },
  };
}

export function createBlankWorkbook(name?: string, structure: StructureType = 'mind-map'): Workbook {
  const resolvedName = name ?? t('workbook.untitled');
  const now = Date.now();
  const rootId = createTopicId();
  const c1 = createTopicId();
  const c2 = createTopicId();
  const c3 = createTopicId();
  const sheetId = createSheetId();

  const topics: Record<string, TopicNode> = {
    [rootId]: {
      id: rootId,
      title: resolvedName,
      parentId: null,
      childrenIds: [c1, c2, c3],
      createdAt: now,
    },
    [c1]: {
      id: c1,
      title: t('topic.mainNumbered', { index: 1 }),
      parentId: rootId,
      childrenIds: [],
      side: 'right',
      createdAt: now,
    },
    [c2]: {
      id: c2,
      title: t('topic.mainNumbered', { index: 2 }),
      parentId: rootId,
      childrenIds: [],
      side: 'right',
      createdAt: now,
    },
    [c3]: {
      id: c3,
      title: t('topic.mainNumbered', { index: 3 }),
      parentId: rootId,
      childrenIds: [],
      side: 'left',
      createdAt: now,
    },
  };

  return {
    id: createWorkbookId(),
    name: resolvedName,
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
        structure,
        themeId: 'rainbow-light',
      },
    ],
  };
}

export function createWelcomeWorkbook(locale: ResolvedLocale = getActiveLocale()): Workbook {
  const now = Date.now();
  const rootId = createTopicId();
  const b1 = createTopicId();
  const b1a = createTopicId();
  const b1b = createTopicId();
  const b1c = createTopicId();
  const b2 = createTopicId();
  const b2a = createTopicId();
  const b2b = createTopicId();
  const b3 = createTopicId();
  const b3a = createTopicId();
  const b3b = createTopicId();
  const b4 = createTopicId();
  const b4a = createTopicId();
  const b4b = createTopicId();
  const sheetId = createSheetId();

  if (locale === 'zh-TW') {
    const topics: Record<string, TopicNode> = {
      [rootId]: {
        id: rootId,
        title: 'Jotbrink 智慧心智圖',
        parentId: null,
        childrenIds: [b1, b2, b3, b4],
      },
      [b1]: {
        id: b1,
        title: '極速鍵盤流',
        parentId: rootId,
        childrenIds: [b1a, b1b, b1c],
        side: 'right',
        markers: ['priority-1'],
      },
      [b1a]: {
        id: b1a,
        title: 'Tab 新增子主題 / Enter 新增同級',
        parentId: b1,
        childrenIds: [],
        taskStatus: 'done',
      },
      [b1b]: {
        id: b1b,
        title: '空白鍵或直接輸入編輯（支援中文注音）',
        parentId: b1,
        childrenIds: [],
        taskStatus: 'done',
      },
      [b1c]: {
        id: b1c,
        title: '方向鍵移動 · Alt+↑↓ 調整順序 · Ctrl+K 指令面板',
        parentId: b1,
        childrenIds: [],
        taskStatus: 'in-progress',
      },
      [b2]: {
        id: b2,
        title: '智慧連結卡片 ✨',
        parentId: rootId,
        childrenIds: [b2a, b2b],
        side: 'right',
        labels: ['主打功能'],
      },
      [b2a]: {
        id: b2a,
        title: '直接 Ctrl+V 貼上 YouTube / X 推文 / 網頁網址試試！',
        parentId: b2,
        childrenIds: [],
      },
      [b2b]: {
        id: b2b,
        title: '上方工具列可按檔案獨立切換「縮圖＋標題 / 僅標題 / 僅縮圖」',
        parentId: b2,
        childrenIds: [],
      },
      [b3]: {
        id: b3,
        title: '多結構切換與檢查器',
        parentId: rootId,
        childrenIds: [b3a, b3b],
        side: 'left',
        labels: ['心智圖', '邏輯圖', '樹狀表格'],
      },
      [b3a]: {
        id: b3a,
        title: '一鍵無損切換「心智圖 ↔ 邏輯圖 ↔ 樹狀圖 ↔ 樹狀表格 ↔ 大綱」',
        parentId: b3,
        childrenIds: [],
      },
      [b3b]: {
        id: b3b,
        title: '右側檢查器支援標記、標籤、備註、樣式與圖片；可匯出 PNG/SVG/PDF/XMind',
        parentId: b3,
        childrenIds: [],
        note: '點擊右側檢查器圖示或按 Alt+N 開啟並排筆記，即可編輯此節點的 Markdown 備註。',
      },
      [b4]: {
        id: b4,
        title: 'PureRef 塗鴉與 AI MCP 橋接',
        parentId: rootId,
        childrenIds: [b4a, b4b],
        side: 'left',
        labels: ['塗鴉', 'MCP'],
      },
      [b4a]: {
        id: b4a,
        title: '按 Ctrl+Shift+D 進入塗鴉模式，畫圈／箭頭自動打包為可旋轉圖層',
        parentId: b4,
        childrenIds: [],
      },
      [b4b]: {
        id: b4b,
        title: '按 Alt+A 開啟 AI 助理與 MCP 反向接入，讓 Codex / Claude / Antigravity 即時協作',
        parentId: b4,
        childrenIds: [],
      },
    };

    return {
      id: createWorkbookId(),
      name: '歡迎使用 Jotbrink',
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
          title: '快速開始',
          rootTopicId: rootId,
          topics,
          floatingTopics: [],
          structure: 'mind-map',
          themeId: 'rainbow-light',
        },
      ],
    };
  }

  if (locale === 'zh-CN') {
    const topics: Record<string, TopicNode> = {
      [rootId]: {
        id: rootId,
        title: 'Jotbrink 智能思维导图',
        parentId: null,
        childrenIds: [b1, b2, b3, b4],
      },
      [b1]: {
        id: b1,
        title: '极速键盘流',
        parentId: rootId,
        childrenIds: [b1a, b1b, b1c],
        side: 'right',
        markers: ['priority-1'],
      },
      [b1a]: {
        id: b1a,
        title: 'Tab 新增子主题 / Enter 新增同级主题',
        parentId: b1,
        childrenIds: [],
        taskStatus: 'done',
      },
      [b1b]: {
        id: b1b,
        title: '空格键或直接输入即可编辑（原生支持中文拼音输入法）',
        parentId: b1,
        childrenIds: [],
        taskStatus: 'done',
      },
      [b1c]: {
        id: b1c,
        title: '方向键移动 · Alt+↑↓ 调整顺序 · Ctrl+K 命令面板',
        parentId: b1,
        childrenIds: [],
        taskStatus: 'in-progress',
      },
      [b2]: {
        id: b2,
        title: '智能链接卡片 ✨',
        parentId: rootId,
        childrenIds: [b2a, b2b],
        side: 'right',
        labels: ['主打功能'],
      },
      [b2a]: {
        id: b2a,
        title: '直接 Ctrl+V 粘贴 YouTube / B站 / X 推文或网页链接试试！',
        parentId: b2,
        childrenIds: [],
      },
      [b2b]: {
        id: b2b,
        title: '顶部工具栏可按文件独立切换“缩略图＋标题 / 仅标题 / 仅缩略图”',
        parentId: b2,
        childrenIds: [],
      },
      [b3]: {
        id: b3,
        title: '多结构切换与检查器',
        parentId: rootId,
        childrenIds: [b3a, b3b],
        side: 'left',
        labels: ['思维导图', '逻辑图', '树状表格'],
      },
      [b3a]: {
        id: b3a,
        title: '一键无损切换“思维导图 ↔ 逻辑图 ↔ 树状图 ↔ 树状表格 ↔ 大纲”',
        parentId: b3,
        childrenIds: [],
      },
      [b3b]: {
        id: b3b,
        title: '右侧检查器支持标记、标签、备注、样式与图片；可导出 PNG/SVG/PDF/XMind',
        parentId: b3,
        childrenIds: [],
        note: '点击右侧检查器图标或按 Alt+N 打开并排笔记，即可编辑此节点的 Markdown 备注。',
      },
      [b4]: {
        id: b4,
        title: 'PureRef 涂鸦与 AI MCP 桥接',
        parentId: rootId,
        childrenIds: [b4a, b4b],
        side: 'left',
        labels: ['涂鸦', 'MCP'],
      },
      [b4a]: {
        id: b4a,
        title: '按 Ctrl+Shift+D 进入涂鸦模式，画圈／箭头自动打包为可旋转图层',
        parentId: b4,
        childrenIds: [],
      },
      [b4b]: {
        id: b4b,
        title: '按 Alt+A 打开 AI 助手与 MCP 反向接入，让 Codex / Claude / Antigravity 实时协作',
        parentId: b4,
        childrenIds: [],
      },
    };

    return {
      id: createWorkbookId(),
      name: '欢迎使用 Jotbrink',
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
          title: '快速开始',
          rootTopicId: rootId,
          topics,
          floatingTopics: [],
          structure: 'mind-map',
          themeId: 'rainbow-light',
        },
      ],
    };
  }

  const topics: Record<string, TopicNode> = {
    [rootId]: {
      id: rootId,
      title: 'Jotbrink Visual Thinking',
      parentId: null,
      childrenIds: [b1, b2, b3, b4],
    },
    [b1]: {
      id: b1,
      title: 'Fast Keyboard Flow',
      parentId: rootId,
      childrenIds: [b1a, b1b, b1c],
      side: 'right',
      markers: ['priority-1'],
    },
    [b1a]: {
      id: b1a,
      title: 'Tab adds a subtopic / Enter adds a sibling',
      parentId: b1,
      childrenIds: [],
      taskStatus: 'done',
    },
    [b1b]: {
      id: b1b,
      title: 'Press Space or start typing directly to edit any node',
      parentId: b1,
      childrenIds: [],
      taskStatus: 'done',
    },
    [b1c]: {
      id: b1c,
      title: 'Arrow keys navigate · Alt+↑↓ reorder · Ctrl+K Command Palette',
      parentId: b1,
      childrenIds: [],
      taskStatus: 'in-progress',
    },
    [b2]: {
      id: b2,
      title: 'Smart Link Cards ✨',
      parentId: rootId,
      childrenIds: [b2a, b2b],
      side: 'right',
      labels: ['Highlight'],
    },
    [b2a]: {
      id: b2a,
      title: 'Paste any YouTube, X/Twitter, or webpage URL with Ctrl+V!',
      parentId: b2,
      childrenIds: [],
    },
    [b2b]: {
      id: b2b,
      title: 'Switch Thumbnail + Title / Title Only / Thumbnail Only per file in the toolbar',
      parentId: b2,
      childrenIds: [],
    },
    [b3]: {
      id: b3,
      title: 'Multi-View & Inspector',
      parentId: rootId,
      childrenIds: [b3a, b3b],
      side: 'left',
      labels: ['MindMap', 'LogicChart', 'TreeTable'],
    },
    [b3a]: {
      id: b3a,
      title: 'Switch losslessly: Mind Map ↔ Logic Chart ↔ Tree Chart ↔ Tree Table ↔ Outliner',
      parentId: b3,
      childrenIds: [],
    },
    [b3b]: {
      id: b3b,
      title: 'Style nodes, add badges, Markdown notes & images; export PNG / SVG / PDF / XMind',
      parentId: b3,
      childrenIds: [],
      note: 'Open the Inspector or Split Notes pane (Alt+N) to write rich Markdown notes for any topic.',
    },
    [b4]: {
      id: b4,
      title: 'PureRef Ink & AI MCP Bridge',
      parentId: rootId,
      childrenIds: [b4a, b4b],
      side: 'left',
      labels: ['Ink', 'MCP'],
    },
    [b4a]: {
      id: b4a,
      title: 'Press Ctrl+Shift+D to sketch circles & arrows on rotatable ink layers',
      parentId: b4,
      childrenIds: [],
    },
    [b4b]: {
      id: b4b,
      title: 'Connect Codex, Claude Code, or Antigravity via MCP (Alt+A) for live AI editing',
      parentId: b4,
      childrenIds: [],
    },
  };

  return {
    id: createWorkbookId(),
    name: 'Welcome to Jotbrink',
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
        title: 'Quick Start',
        rootTopicId: rootId,
        topics,
        floatingTopics: [],
        structure: 'mind-map',
        themeId: 'rainbow-light',
      },
    ],
  };
}

export function getActiveSheet(workbook: Workbook): Sheet {
  return workbook.sheets.find((s) => s.id === workbook.activeSheetId) ?? workbook.sheets[0];
}

export function hasRootTopic(sheet: Sheet): boolean {
  return Boolean(sheet.rootTopicId && sheet.topics[sheet.rootTopicId]);
}

export function getRootTopic(sheet: Sheet): TopicNode | null {
  return hasRootTopic(sheet) ? sheet.topics[sheet.rootTopicId] : null;
}

export function getFallbackTopicId(sheet: Sheet): string | null {
  if (hasRootTopic(sheet)) return sheet.rootTopicId;
  const firstFloating = sheet.floatingTopics?.find((f) => Boolean(sheet.topics[f.topicId]))?.topicId;
  if (firstFloating) return firstFloating;
  return Object.keys(sheet.topics)[0] ?? null;
}

export function isSheetEmpty(sheet: Sheet): boolean {
  return Object.keys(sheet.topics).length === 0;
}

export function createRootTopic(sheet: Sheet, options: AddTopicOptions = {}): string {
  const id = createTopicId();
  sheet.topics[id] = {
    id,
    title: options.title ?? t('topic.central'),
    parentId: null,
    childrenIds: [],
    link: options.link,
    createdAt: Date.now(),
  };
  sheet.rootTopicId = id;
  return id;
}

export function clearSheetTopics(sheet: Sheet): number {
  const removedCount = Object.keys(sheet.topics).length;
  sheet.rootTopicId = '';
  sheet.topics = {};
  sheet.floatingTopics = [];
  sheet.boundaries = [];
  sheet.summaries = [];
  sheet.relationships = [];
  return removedCount;
}

export function isFloatingRoot(sheet: Sheet, topicId: string): boolean {
  return Boolean(sheet.floatingTopics?.some((f) => f.topicId === topicId));
}

export function pickBalancedSide(sheet: Sheet): 'left' | 'right' {
  const root = sheet.topics[sheet.rootTopicId];
  if (!root) return 'right';
  let rightCount = 0;
  let leftCount = 0;
  for (const childId of root.childrenIds) {
    const child = sheet.topics[childId];
    if (!child) continue;
    if (child.side === 'left') leftCount += 1;
    else rightCount += 1;
  }
  return rightCount <= leftCount ? 'right' : 'left';
}

export interface AddTopicOptions {
  title?: string;
  side?: 'left' | 'right';
  link?: LinkAttachment;
}

export function addChildTopic(
  sheet: Sheet,
  parentId: string,
  options: AddTopicOptions = {}
): string | null {
  const parent = sheet.topics[parentId];
  if (!parent) return null;

  const id = createTopicId();
  const isRootParent = parentId === sheet.rootTopicId;
  const side = isRootParent ? (options.side ?? pickBalancedSide(sheet)) : undefined;

  const newTopic: TopicNode = {
    id,
    title: options.title ?? (isRootParent ? t('topic.main') : t('topic.sub')),
    parentId,
    childrenIds: [],
    side,
    link: options.link,
    createdAt: Date.now(),
  };

  parent.collapsed = false;
  parent.childrenIds.push(id);
  sheet.topics[id] = newTopic;
  return id;
}

export function addSiblingTopic(
  sheet: Sheet,
  targetId: string,
  position: 'after' | 'before' = 'after',
  options: AddTopicOptions = {}
): string | null {
  const target = sheet.topics[targetId];
  if (!target) return null;

  // 若針對根節點或自由主題根節點按 Enter，友善地新增一個子主題
  if (!target.parentId || targetId === sheet.rootTopicId) {
    return addChildTopic(sheet, targetId, options);
  }

  const parent = sheet.topics[target.parentId];
  if (!parent) return null;

  const idx = parent.childrenIds.indexOf(targetId);
  if (idx === -1) return null;

  const id = createTopicId();
  const isLevel1 = parent.id === sheet.rootTopicId;

  const newTopic: TopicNode = {
    id,
    title: options.title ?? (isLevel1 ? t('topic.main') : t('topic.branch')),
    parentId: parent.id,
    childrenIds: [],
    side: isLevel1 ? (options.side ?? target.side ?? 'right') : undefined,
    link: options.link,
    createdAt: Date.now(),
  };

  const insertIndex = position === 'before' ? idx : idx + 1;
  parent.childrenIds.splice(insertIndex, 0, id);
  sheet.topics[id] = newTopic;
  return id;
}

export function addFloatingTopic(
  sheet: Sheet,
  x: number,
  y: number,
  title?: string
): string {
  const id = createTopicId();
  sheet.topics[id] = {
    id,
    title: title ?? t('topic.floating'),
    parentId: null,
    childrenIds: [],
    createdAt: Date.now(),
  };
  if (!sheet.floatingTopics) sheet.floatingTopics = [];
  sheet.floatingTopics.push({ topicId: id, x, y });
  return id;
}

export function deleteTopic(sheet: Sheet, topicId: string): { nextSelectedId: string | null } | null {
  const target = sheet.topics[topicId];
  if (!target) return null;

  const isDeletingRoot = Boolean(sheet.rootTopicId && topicId === sheet.rootTopicId);
  let nextSelectedId: string | null = isDeletingRoot
    ? null
    : hasRootTopic(sheet)
      ? sheet.rootTopicId
      : null;

  if (isDeletingRoot) {
    sheet.rootTopicId = '';
  } else if (target.parentId && sheet.topics[target.parentId]) {
    const parent = sheet.topics[target.parentId];
    const idx = parent.childrenIds.indexOf(topicId);
    nextSelectedId = parent.childrenIds[idx - 1] ?? parent.childrenIds[idx + 1] ?? parent.id;
    if (idx !== -1) {
      parent.childrenIds.splice(idx, 1);
    }
  } else if (sheet.floatingTopics) {
    sheet.floatingTopics = sheet.floatingTopics.filter((f) => f.topicId !== topicId);
  }

  // Recursively remove subtree
  const deletedIds = new Set<string>();
  const stack = [topicId];
  while (stack.length > 0) {
    const currId = stack.pop()!;
    const node = sheet.topics[currId];
    if (!node) continue;
    deletedIds.add(currId);
    for (const childId of node.childrenIds) {
      stack.push(childId);
    }
    delete sheet.topics[currId];
  }

  // Clean up dangling floating refs, boundaries, summaries, and relationships
  if (sheet.floatingTopics) {
    sheet.floatingTopics = sheet.floatingTopics.filter((f) => !deletedIds.has(f.topicId));
  }
  if (sheet.boundaries) {
    sheet.boundaries = sheet.boundaries.filter((b) => !deletedIds.has(b.topicId));
  }
  if (sheet.summaries) {
    sheet.summaries = sheet.summaries.filter((s) => !deletedIds.has(s.parentTopicId));
  }
  if (sheet.relationships) {
    sheet.relationships = sheet.relationships.filter(
      (r) => !deletedIds.has(r.sourceTopicId) && !deletedIds.has(r.targetTopicId)
    );
  }

  return { nextSelectedId };
}

export function isDescendant(sheet: Sheet, ancestorId: string, candidateId: string): boolean {
  let curr = sheet.topics[candidateId];
  let guard = 0;
  while (curr && curr.parentId && guard < 1000) {
    if (curr.parentId === ancestorId) return true;
    curr = sheet.topics[curr.parentId];
    guard += 1;
  }
  return false;
}

export function moveTopic(
  sheet: Sheet,
  sourceId: string,
  targetId: string,
  placement: 'child' | 'before' | 'after',
  preferredSide?: 'left' | 'right'
): boolean {
  if ((sheet.rootTopicId && sourceId === sheet.rootTopicId) || sourceId === targetId) return false;
  const source = sheet.topics[sourceId];
  const target = sheet.topics[targetId];
  if (!source || !target) return false;

  if (isDescendant(sheet, sourceId, targetId)) {
    return false;
  }

  const detachSource = () => {
    if (source.parentId && sheet.topics[source.parentId]) {
      const oldParent = sheet.topics[source.parentId];
      const oldIdx = oldParent.childrenIds.indexOf(sourceId);
      if (oldIdx !== -1) oldParent.childrenIds.splice(oldIdx, 1);
    } else if (sheet.floatingTopics) {
      sheet.floatingTopics = sheet.floatingTopics.filter((f) => f.topicId !== sourceId);
    }
  };

  if (placement === 'child') {
    detachSource();
    source.parentId = target.id;
    target.collapsed = false;
    target.childrenIds.push(sourceId);

    if (target.id === sheet.rootTopicId) {
      source.side = preferredSide ?? source.side ?? pickBalancedSide(sheet);
      if (sheet.structure === 'logic-right' || sheet.structure === 'logic-left') {
        const defaultDir = sheet.structure === 'logic-left' ? 'left' : 'right';
        if (preferredSide && preferredSide !== defaultDir) {
          source.logicSide = preferredSide;
        } else if (preferredSide === defaultDir) {
          source.logicSide = undefined;
        }
      }
    } else {
      source.side = undefined;
      source.logicSide = undefined;
    }
    source.freeOffset = undefined;
    return true;
  }

  // Sibling insertion ('before' or 'after')
  if (!target.parentId) return false;
  const newParent = sheet.topics[target.parentId];
  if (!newParent) return false;

  detachSource();

  const targetIdx = newParent.childrenIds.indexOf(targetId);
  if (targetIdx === -1) return false;

  const insertIdx = placement === 'before' ? targetIdx : targetIdx + 1;
  newParent.childrenIds.splice(insertIdx, 0, sourceId);
  source.parentId = newParent.id;

  if (newParent.id === sheet.rootTopicId) {
    source.side = preferredSide ?? target.side ?? 'right';
    if (sheet.structure === 'logic-right' || sheet.structure === 'logic-left') {
      const defaultDir = sheet.structure === 'logic-left' ? 'left' : 'right';
      const targetEffSide = preferredSide ?? target.logicSide ?? defaultDir;
      source.logicSide = targetEffSide === defaultDir ? undefined : targetEffSide;
    }
  } else {
    source.side = undefined;
    source.logicSide = undefined;
  }
  source.freeOffset = undefined;
  return true;
}

/**
 * 將座標吸附至最近的背景網格格線（預設 24px）。
 */
export function snapCoordinateToGrid(value: number, gridSize = 24): number {
  const step = Math.max(4, Math.round(gridSize));
  return Math.round(value / step) * step;
}

/**
 * 將任一非根節點（連同其完整子樹）脫離原父節點，轉變為可自由拖曳定位的自由主題（Floating Topic）。
 */
export function detachTopicToFloating(
  sheet: Sheet,
  topicId: string,
  x: number,
  y: number
): boolean {
  if (sheet.rootTopicId && topicId === sheet.rootTopicId) return false;
  const topic = sheet.topics[topicId];
  if (!topic) return false;

  // 若已經是自由主題，直接更新座標即可
  if (isFloatingRoot(sheet, topicId)) {
    const ref = sheet.floatingTopics?.find((f) => f.topicId === topicId);
    if (ref) {
      ref.x = Math.round(x);
      ref.y = Math.round(y);
      return true;
    }
  }

  if (topic.parentId && sheet.topics[topic.parentId]) {
    const oldParent = sheet.topics[topic.parentId];
    oldParent.childrenIds = oldParent.childrenIds.filter((cid) => cid !== topicId);
  }

  topic.parentId = null;
  topic.side = undefined;
  topic.freeOffset = undefined;

  if (!sheet.floatingTopics) sheet.floatingTopics = [];
  sheet.floatingTopics.push({
    topicId,
    x: Math.round(x),
    y: Math.round(y),
  });
  return true;
}

/**
 * 收集某節點及其所有子孫節點 ID（用於「選取整棵子樹」）。
 */
export function collectSubtreeIds(sheet: Sheet, rootId: string): string[] {
  const result: string[] = [];
  const stack = [rootId];
  const seen = new Set<string>();
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    const node = sheet.topics[id];
    if (!node) continue;
    seen.add(id);
    result.push(id);
    for (let i = node.childrenIds.length - 1; i >= 0; i--) {
      stack.push(node.childrenIds[i]);
    }
  }
  return result;
}

/**
 * 收集與目標節點同層的所有兄弟節點 ID（用於「選取同層節點」）。
 */
export function collectSiblingIds(sheet: Sheet, topicId: string): string[] {
  const node = sheet.topics[topicId];
  if (!node) return [];
  if (!node.parentId) {
    // Floating topic roots share floating sibling layer
    const floatingIds = (sheet.floatingTopics ?? [])
      .map((f) => f.topicId)
      .filter((id) => Boolean(sheet.topics[id]));
    return floatingIds.includes(topicId) ? floatingIds : [topicId];
  }
  const parent = sheet.topics[node.parentId];
  if (!parent) return [topicId];
  return parent.childrenIds.filter((id) => Boolean(sheet.topics[id]));
}

/**
 * 大綱視圖縮排（Tab）：將節點移入前一個同級節點作為其子節點。
 */
export function indentTopic(sheet: Sheet, topicId: string): boolean {
  const topic = sheet.topics[topicId];
  if (!topic || !topic.parentId) return false;
  const parent = sheet.topics[topic.parentId];
  if (!parent) return false;
  const idx = parent.childrenIds.indexOf(topicId);
  if (idx <= 0) return false;
  const prevSiblingId = parent.childrenIds[idx - 1];
  return moveTopic(sheet, topicId, prevSiblingId, 'child');
}

/**
 * 大綱視圖反縮排（Shift+Tab）：將節點提升為父節點之後的同級節點。
 */
export function outdentTopic(sheet: Sheet, topicId: string): boolean {
  const topic = sheet.topics[topicId];
  if (!topic || !topic.parentId) return false;
  const parent = sheet.topics[topic.parentId];
  if (!parent || !parent.parentId) return false; // 無法提升到比根節點同級
  return moveTopic(sheet, topicId, parent.id, 'after');
}

export function reorderSibling(
  sheet: Sheet,
  topicId: string,
  direction: 'up' | 'down'
): boolean {
  const topic = sheet.topics[topicId];
  if (!topic || !topic.parentId) return false;
  const parent = sheet.topics[topic.parentId];
  if (!parent) return false;

  const isLevel1MindMap =
    sheet.structure === 'mind-map' && parent.id === sheet.rootTopicId;

  if (isLevel1MindMap) {
    const mySide = topic.side === 'left' ? 'left' : 'right';
    const sameSideIndices = parent.childrenIds
      .map((id, idx) => ({ id, idx }))
      .filter(({ id }) => (sheet.topics[id]?.side === 'left' ? 'left' : 'right') === mySide);
    const pos = sameSideIndices.findIndex((item) => item.id === topicId);
    const swapPos = direction === 'up' ? pos - 1 : pos + 1;
    if (pos === -1 || swapPos < 0 || swapPos >= sameSideIndices.length) return false;

    const i = sameSideIndices[pos].idx;
    const j = sameSideIndices[swapPos].idx;
    const tmp = parent.childrenIds[i];
    parent.childrenIds[i] = parent.childrenIds[j];
    parent.childrenIds[j] = tmp;
    return true;
  }

  const idx = parent.childrenIds.indexOf(topicId);
  const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (idx === -1 || targetIdx < 0 || targetIdx >= parent.childrenIds.length) return false;

  const tmp = parent.childrenIds[idx];
  parent.childrenIds[idx] = parent.childrenIds[targetIdx];
  parent.childrenIds[targetIdx] = tmp;
  return true;
}

export function toggleCollapse(sheet: Sheet, topicId: string): boolean {
  if (sheet.rootTopicId && topicId === sheet.rootTopicId) return false;
  const topic = sheet.topics[topicId];
  if (!topic || topic.childrenIds.length === 0) return false;
  topic.collapsed = !topic.collapsed;
  return true;
}

export function hasAnyCollapsedTopic(sheet: Sheet): boolean {
  for (const topic of Object.values(sheet.topics)) {
    if (topic.id !== sheet.rootTopicId && topic.childrenIds.length > 0 && topic.collapsed) {
      return true;
    }
  }
  return false;
}

/**
 * 一鍵展開全部被收合的分支，回傳實際更動數。
 */
export function expandAllTopics(sheet: Sheet): number {
  let changed = 0;
  for (const topic of Object.values(sheet.topics)) {
    if (topic.collapsed) {
      topic.collapsed = false;
      changed += 1;
    }
  }
  return changed;
}

/**
 * 一鍵收合所有非根節點且具子項的分支，回傳實際更動數。
 */
export function collapseAllTopics(sheet: Sheet): number {
  let changed = 0;
  for (const topic of Object.values(sheet.topics)) {
    if (topic.id !== sheet.rootTopicId && topic.childrenIds.length > 0 && !topic.collapsed) {
      topic.collapsed = true;
      changed += 1;
    }
  }
  return changed;
}

/**
 * 依層級展開（例如 maxDepth=1 只顯示中心與第 1 層主分支；maxDepth=2 顯示至第 2 層）。
 */
export function expandTopicsToDepth(sheet: Sheet, maxDepth: number): number {
  let changed = 0;
  const walk = (id: string, depth: number) => {
    const node = sheet.topics[id];
    if (!node) return;
    if (depth > 0 && node.childrenIds.length > 0) {
      const shouldCollapse = depth >= maxDepth;
      if (Boolean(node.collapsed) !== shouldCollapse) {
        node.collapsed = shouldCollapse;
        changed += 1;
      }
    } else if (depth === 0 && node.collapsed) {
      node.collapsed = false;
      changed += 1;
    }
    for (const cid of node.childrenIds) {
      walk(cid, depth + 1);
    }
  };
  if (hasRootTopic(sheet)) {
    walk(sheet.rootTopicId, 0);
  }
  for (const ft of sheet.floatingTopics ?? []) {
    walk(ft.topicId, 1);
  }
  return changed;
}

export function expandAncestors(sheet: Sheet, topicId: string): void {
  let curr = sheet.topics[topicId];
  let guard = 0;
  while (curr && curr.parentId && guard < 1000) {
    const parent = sheet.topics[curr.parentId];
    if (!parent) break;
    if (parent.collapsed) parent.collapsed = false;
    curr = parent;
    guard += 1;
  }
}

export function countDescendants(sheet: Sheet, topicId: string): number {
  const topic = sheet.topics[topicId];
  if (!topic) return 0;
  let total = 0;
  const stack = [...topic.childrenIds];
  while (stack.length > 0) {
    const id = stack.pop()!;
    const node = sheet.topics[id];
    if (!node) continue;
    total += 1;
    for (const c of node.childrenIds) stack.push(c);
  }
  return total;
}

export interface SerializedSubtree {
  rootId: string;
  topics: Record<string, TopicNode>;
}

export function cloneSubtreeData(sheet: Sheet, rootId: string): SerializedSubtree | null {
  const root = sheet.topics[rootId];
  if (!root) return null;
  const topics: Record<string, TopicNode> = {};
  const stack = [rootId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    const node = sheet.topics[id];
    if (!node) continue;
    topics[id] = structuredClone(node);
    for (const cid of node.childrenIds) stack.push(cid);
  }
  return { rootId, topics };
}

export function insertSubtreeUnder(
  sheet: Sheet,
  parentId: string,
  subtree: SerializedSubtree
): string | null {
  const parent = sheet.topics[parentId];
  if (!parent || !subtree.topics[subtree.rootId]) return null;

  const idMap = new Map<string, string>();
  for (const oldId of Object.keys(subtree.topics)) {
    idMap.set(oldId, createTopicId());
  }

  for (const [oldId, oldNode] of Object.entries(subtree.topics)) {
    const newId = idMap.get(oldId)!;
    const isSubtreeRoot = oldId === subtree.rootId;
    const newParentId = isSubtreeRoot ? parentId : (oldNode.parentId ? idMap.get(oldNode.parentId) ?? parentId : parentId);
    sheet.topics[newId] = {
      ...structuredClone(oldNode),
      id: newId,
      parentId: newParentId,
      childrenIds: oldNode.childrenIds
        .map((cid) => idMap.get(cid))
        .filter((cid): cid is string => Boolean(cid)),
      side:
        isSubtreeRoot && parentId === sheet.rootTopicId
          ? pickBalancedSide(sheet)
          : undefined,
    };
  }

  const newRootId = idMap.get(subtree.rootId)!;
  parent.collapsed = false;
  parent.childrenIds.push(newRootId);
  return newRootId;
}

/**
 * 將複製的子樹直接設為畫布新的中心根節點（若原本已有根節點則連同舊主樹一併覆蓋清除，保留獨立自由節點）。
 */
export function replaceRootWithSubtree(
  sheet: Sheet,
  subtree: SerializedSubtree
): string | null {
  if (!subtree.topics[subtree.rootId]) return null;

  if (hasRootTopic(sheet)) {
    deleteTopic(sheet, sheet.rootTopicId);
  }

  const idMap = new Map<string, string>();
  for (const oldId of Object.keys(subtree.topics)) {
    idMap.set(oldId, createTopicId());
  }

  const newRootId = idMap.get(subtree.rootId)!;
  const oldRoot = subtree.topics[subtree.rootId];
  const directChildSideMap = new Map<string, 'left' | 'right'>();
  let rightCount = 0;
  let leftCount = 0;
  for (const oldChildId of oldRoot.childrenIds) {
    const oldChild = subtree.topics[oldChildId];
    if (!oldChild) continue;
    let side: 'left' | 'right';
    if (oldChild.side === 'left' || oldChild.side === 'right') {
      side = oldChild.side;
    } else {
      side = rightCount <= leftCount ? 'right' : 'left';
    }
    if (side === 'left') leftCount += 1;
    else rightCount += 1;
    directChildSideMap.set(oldChildId, side);
  }

  for (const [oldId, oldNode] of Object.entries(subtree.topics)) {
    const newId = idMap.get(oldId)!;
    const isNewRoot = oldId === subtree.rootId;
    const isDirectChild = oldNode.parentId === subtree.rootId;
    const newParentId = isNewRoot
      ? null
      : oldNode.parentId
        ? (idMap.get(oldNode.parentId) ?? newRootId)
        : newRootId;
    const cloned = structuredClone(oldNode);
    sheet.topics[newId] = {
      ...cloned,
      id: newId,
      parentId: newParentId,
      collapsed: isNewRoot ? false : cloned.collapsed,
      freeOffset: isNewRoot ? undefined : cloned.freeOffset,
      childrenIds: oldNode.childrenIds
        .map((cid) => idMap.get(cid))
        .filter((cid): cid is string => Boolean(cid)),
      side: isNewRoot
        ? undefined
        : isDirectChild
          ? (directChildSideMap.get(oldId) ?? 'right')
          : undefined,
    };
  }

  sheet.rootTopicId = newRootId;
  return newRootId;
}

/**
 * 將單一結構化 Markdown 分支（例如外部複製的子樹或單一標題大綱）直接覆蓋設為新的中心根節點。
 */
export function replaceRootWithParsedBranch(
  sheet: Sheet,
  branch: ParsedBranchNode,
  autoFetchLinks: boolean
): { rootId: string; createdIds: string[]; linkPairs: Array<{ topicId: string; url: string }> } {
  if (hasRootTopic(sheet)) {
    deleteTopic(sheet, sheet.rootTopicId);
  }

  const link: LinkAttachment | undefined = branch.linkUrl
    ? {
        url: branch.linkUrl,
        mediaType: detectPreliminaryMediaType(branch.linkUrl),
        fetchedTitle: branch.title !== branch.linkUrl ? branch.title : undefined,
        status: autoFetchLinks ? 'loading' : 'ready',
        displayModeOverride: 'inherit',
      }
    : undefined;

  const rootId = createRootTopic(sheet, {
    title: branch.title,
    link,
  });
  const rootNode = sheet.topics[rootId];
  if (branch.taskStatus) rootNode.taskStatus = branch.taskStatus;
  if (branch.labels) rootNode.labels = branch.labels;
  if (branch.noteLines.length > 0) rootNode.note = branch.noteLines.join('\n');
  if (branch.linkUrl && branch.title !== branch.linkUrl) {
    rootNode.titleManuallyEdited = true;
  }

  const linkPairs: Array<{ topicId: string; url: string }> = [];
  if (branch.linkUrl) {
    linkPairs.push({ topicId: rootId, url: branch.linkUrl });
  }

  const childRes =
    branch.children.length > 0
      ? insertParsedForestUnder(sheet, rootId, branch.children, autoFetchLinks)
      : { createdIds: [], linkPairs: [] };

  linkPairs.push(...childRes.linkPairs);
  return {
    rootId,
    createdIds: [rootId, ...childRes.createdIds],
    linkPairs,
  };
}

export function insertParsedForestUnder(
  sheet: Sheet,
  parentId: string,
  forest: ParsedBranchNode[],
  autoFetchLinks: boolean
): { createdIds: string[]; linkPairs: Array<{ topicId: string; url: string }> } {
  const parent = sheet.topics[parentId];
  if (!parent) return { createdIds: [], linkPairs: [] };

  const createdIds: string[] = [];
  const linkPairs: Array<{ topicId: string; url: string }> = [];

  const attachBranch = (branch: ParsedBranchNode, targetParentId: string): string | null => {
    const link: LinkAttachment | undefined = branch.linkUrl
      ? {
          url: branch.linkUrl,
          mediaType: detectPreliminaryMediaType(branch.linkUrl),
          fetchedTitle: branch.title !== branch.linkUrl ? branch.title : undefined,
          status: autoFetchLinks ? 'loading' : 'ready',
          displayModeOverride: 'inherit',
        }
      : undefined;

    const newId = addChildTopic(sheet, targetParentId, {
      title: branch.title,
      link,
    });
    if (!newId) return null;

    const node = sheet.topics[newId];
    if (branch.taskStatus) node.taskStatus = branch.taskStatus;
    if (branch.labels) node.labels = branch.labels;
    if (branch.noteLines.length > 0) node.note = branch.noteLines.join('\n');
    if (branch.linkUrl && branch.title !== branch.linkUrl) {
      node.titleManuallyEdited = true;
    }
    if (branch.linkUrl) {
      linkPairs.push({ topicId: newId, url: branch.linkUrl });
    }

    for (const child of branch.children) {
      attachBranch(child, newId);
    }
    return newId;
  };

  for (const branch of forest) {
    const id = attachBranch(branch, parentId);
    if (id) createdIds.push(id);
  }

  return { createdIds, linkPairs };
}

export interface SearchMatch {
  sheetId: string;
  sheetTitle: string;
  topicId: string;
  title: string;
}

export function topicMatchesFilter(
  topic: TopicNode,
  query: string,
  preset: FilterPreset,
  tagFilter: string | null
): boolean {
  if (preset === 'has-link' && !topic.link) return false;
  if (preset === 'has-video' && topic.link?.mediaType !== 'video') return false;
  if (preset === 'has-task' && (!topic.taskStatus || topic.taskStatus === 'none')) return false;
  if (
    preset === 'task-todo' &&
    topic.taskStatus !== 'todo' &&
    topic.taskStatus !== 'in-progress'
  ) {
    return false;
  }
  if (preset === 'has-note' && !topic.note?.trim()) return false;

  if (tagFilter && !topic.labels?.includes(tagFilter)) {
    return false;
  }

  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return true;

  const haystack = [
    topic.title,
    topic.note ?? '',
    topic.link?.url ?? '',
    topic.link?.fetchedTitle ?? '',
    topic.link?.siteName ?? '',
    topic.link?.tweet?.authorName ?? '',
    topic.link?.tweet?.authorHandle ?? '',
    topic.link?.tweet?.text ?? '',
    topic.link?.tweet?.quotedTweet?.text ?? '',
    ...(topic.labels ?? []),
  ]
    .join('\n')
    .toLowerCase();

  return haystack.includes(trimmed);
}

export function searchWorkbookMatches(
  workbook: Workbook,
  query: string,
  preset: FilterPreset,
  tagFilter: string | null
): SearchMatch[] {
  const isFilterActive = Boolean(query.trim()) || preset !== 'all' || Boolean(tagFilter);
  if (!isFilterActive) return [];

  const matches: SearchMatch[] = [];
  for (const sheet of workbook.sheets) {
    const visited = new Set<string>();
    const walk = (id: string) => {
      if (visited.has(id)) return;
      visited.add(id);
      const node = sheet.topics[id];
      if (!node) return;
      if (topicMatchesFilter(node, query, preset, tagFilter)) {
        matches.push({
          sheetId: sheet.id,
          sheetTitle: sheet.title,
          topicId: node.id,
          title: node.title || t('topic.blank'),
        });
      }
      for (const cid of node.childrenIds) walk(cid);
    };

    if (hasRootTopic(sheet)) {
      walk(sheet.rootTopicId);
    }
    for (const ft of sheet.floatingTopics ?? []) {
      walk(ft.topicId);
    }
  }
  return matches;
}

export function collectSheetTags(sheet: Sheet): string[] {
  const set = new Set<string>();
  for (const topic of Object.values(sheet.topics)) {
    for (const label of topic.labels ?? []) {
      if (label.trim()) set.add(label.trim());
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export interface WorkbookLabelStat {
  label: string;
  totalCount: number;
  activeSheetCount: number;
  sampleSheetId: string;
  sampleTopicId: string;
}

/**
 * 統計整份檔案（跨所有畫布）所有標籤的使用次數與代表節點，按使用次數由高至低排序。
 */
export function collectWorkbookLabelStats(workbook: Workbook): WorkbookLabelStat[] {
  const map = new Map<string, WorkbookLabelStat>();

  for (const sheet of workbook.sheets) {
    const isActive = sheet.id === workbook.activeSheetId;
    const visited = new Set<string>();

    const visit = (topicId: string) => {
      if (visited.has(topicId)) return;
      visited.add(topicId);
      const topic = sheet.topics[topicId];
      if (!topic) return;

      const seenInTopic = new Set<string>();
      for (const raw of topic.labels ?? []) {
        const label = raw.trim();
        if (!label || seenInTopic.has(label)) continue;
        seenInTopic.add(label);

        const existing = map.get(label);
        if (existing) {
          existing.totalCount += 1;
          if (isActive) {
            if (existing.activeSheetCount === 0) {
              existing.sampleSheetId = sheet.id;
              existing.sampleTopicId = topic.id;
            }
            existing.activeSheetCount += 1;
          }
        } else {
          map.set(label, {
            label,
            totalCount: 1,
            activeSheetCount: isActive ? 1 : 0,
            sampleSheetId: sheet.id,
            sampleTopicId: topic.id,
          });
        }
      }

      for (const cid of topic.childrenIds) visit(cid);
    };

    if (hasRootTopic(sheet)) {
      visit(sheet.rootTopicId);
    }
    for (const ft of sheet.floatingTopics ?? []) {
      visit(ft.topicId);
    }
    for (const id of Object.keys(sheet.topics)) {
      if (!visited.has(id)) visit(id);
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
    return a.label.localeCompare(b.label);
  });
}

export function getBreadcrumbPath(sheet: Sheet, targetTopicId: string): TopicNode[] {
  const chain: TopicNode[] = [];
  let curr = sheet.topics[targetTopicId];
  let guard = 0;
  while (curr && guard < 200) {
    chain.unshift(curr);
    if (!curr.parentId) break;
    curr = sheet.topics[curr.parentId];
    guard += 1;
  }
  return chain;
}

/**
 * 聚焦分支（Drill Down）：不更動底層資料，產生以 focusedTopicId 為暫時根節點的投影畫布。
 */
export function projectFocusedSheet(sheet: Sheet, focusedTopicId: string | null): Sheet {
  if (
    !focusedTopicId ||
    (sheet.rootTopicId && focusedTopicId === sheet.rootTopicId) ||
    !sheet.topics[focusedTopicId]
  ) {
    return sheet;
  }
  return {
    ...sheet,
    rootTopicId: focusedTopicId,
    floatingTopics: [],
  };
}

export function isLogicStructure(structure: StructureType): boolean {
  return structure === 'logic-right' || structure === 'logic-left';
}

/**
 * 找出任意選中節點所屬的「可獨立切換邏輯圖方向」頂層分支 ID：
 * - 第一層主分支（parentId === rootTopicId）回傳其本身；
 * - 更深層子節點向上追溯至其所屬的第一層主分支或自由主題根節點；
 * - 中心根節點回傳 null。
 */
export function resolveLogicBranchOwnerId(sheet: Sheet, topicId: string): string | null {
  if (
    !topicId ||
    (sheet.rootTopicId && topicId === sheet.rootTopicId) ||
    !sheet.topics[topicId]
  ) {
    return null;
  }
  let cursor: string | null = topicId;
  const visited = new Set<string>();
  while (cursor && !visited.has(cursor)) {
    visited.add(cursor);
    const node: TopicNode | undefined = sheet.topics[cursor];
    if (!node) return null;
    if ((sheet.rootTopicId && node.parentId === sheet.rootTopicId) || node.parentId === null) {
      return sheet.rootTopicId && cursor === sheet.rootTopicId ? null : cursor;
    }
    cursor = node.parentId;
  }
  return null;
}

/**
 * 過濾多選清單中的「頂層可移動節點」：
 * 排除根節點，以及任何「其祖先節點也已被選中」的子孫節點，避免多選整體移動或批次脫離時重複計算位移。
 */
export function filterTopLevelTopicIds(sheet: Sheet, topicIds: string[]): string[] {
  const unique = Array.from(new Set(topicIds)).filter(
    (id) => (!sheet.rootTopicId || id !== sheet.rootTopicId) && Boolean(sheet.topics[id])
  );
  const selectedSet = new Set(unique);

  return unique.filter((id) => {
    let cursor = sheet.topics[id]?.parentId ?? null;
    while (cursor) {
      if (selectedSet.has(cursor)) return false;
      cursor = sheet.topics[cursor]?.parentId ?? null;
    }
    return true;
  });
}

export function findSpatialNeighbor(
  sheet: Sheet,
  layoutNodes: Record<string, LayoutNode>,
  currentId: string,
  direction: 'up' | 'down' | 'left' | 'right'
): string | null {
  const current = layoutNodes[currentId];
  const topic = sheet.topics[currentId];
  if (!current || !topic) return null;

  // Mind Map & Logic Chart direct parent / child traversal along horizontal axis
  if (
    sheet.structure === 'mind-map' ||
    sheet.structure === 'logic-right' ||
    sheet.structure === 'logic-left'
  ) {
    const visibleChildren = topic.collapsed
      ? []
      : topic.childrenIds.filter((id) => Boolean(layoutNodes[id]));

    if (current.side === 'right') {
      if (direction === 'left' && current.parentId && layoutNodes[current.parentId]) {
        return current.parentId;
      }
      if (direction === 'right' && visibleChildren.length > 0) {
        return visibleChildren[Math.floor(visibleChildren.length / 2)];
      }
    } else if (current.side === 'left') {
      if (direction === 'right' && current.parentId && layoutNodes[current.parentId]) {
        return current.parentId;
      }
      if (direction === 'left' && visibleChildren.length > 0) {
        return visibleChildren[Math.floor(visibleChildren.length / 2)];
      }
    } else if (current.side === 'center') {
      if (direction === 'right' || direction === 'left') {
        const sideChildren = visibleChildren.filter(
          (id) => layoutNodes[id]?.side === direction
        );
        if (sideChildren.length > 0) {
          return sideChildren[Math.floor(sideChildren.length / 2)];
        }
      }
    }
  }

  // Tree Chart direct navigation
  if (sheet.structure === 'tree-chart') {
    if (direction === 'left' && current.parentId && layoutNodes[current.parentId]) {
      return current.parentId;
    }
    if (direction === 'right' && !topic.collapsed) {
      const firstChild = topic.childrenIds.find((id) => Boolean(layoutNodes[id]));
      if (firstChild) return firstChild;
    }
    if (direction === 'up' || direction === 'down') {
      const sorted = Object.values(layoutNodes).sort((a, b) => a.y - b.y);
      const idx = sorted.findIndex((n) => n.id === currentId);
      const next = direction === 'up' ? sorted[idx - 1] : sorted[idx + 1];
      return next?.id ?? null;
    }
  }

  // Geometric nearest-neighbor fallback
  const cx = current.x + current.width / 2;
  const cy = current.y + current.height / 2;
  let bestId: string | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const candidate of Object.values(layoutNodes)) {
    if (candidate.id === currentId) continue;
    const tx = candidate.x + candidate.width / 2;
    const ty = candidate.y + candidate.height / 2;
    const dx = tx - cx;
    const dy = ty - cy;

    let primary = 0;
    let secondary = 0;

    if (direction === 'up') {
      if (dy >= -4) continue;
      primary = -dy;
      secondary = Math.abs(dx);
    } else if (direction === 'down') {
      if (dy <= 4) continue;
      primary = dy;
      secondary = Math.abs(dx);
    } else if (direction === 'left') {
      if (dx >= -4) continue;
      primary = -dx;
      secondary = Math.abs(dy);
    } else {
      if (dx <= 4) continue;
      primary = dx;
      secondary = Math.abs(dy);
    }

    const score = primary + secondary * 2.4;
    if (score < bestScore) {
      bestScore = score;
      bestId = candidate.id;
    }
  }

  return bestId;
}
