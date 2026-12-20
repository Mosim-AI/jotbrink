/**
 * Jotbrink Visual Waterfall Plugin — Built-in Trilingual Dictionary (en / zh-TW / zh-CN).
 *
 * All UI strings across WaterfallView, WaterfallFilterBar, WaterfallCard, and index
 * are resolved exclusively through this module so zero hardcoded CJK appears in .tsx files.
 */

import type { PluginLocale } from '../../../src/core/plugins/sdkTypes';
import type {
  WaterfallMediaKind,
  WaterfallSortField,
  WaterfallSourceKind,
  WaterfallTaskStatus,
} from './waterfallEngine';

export type WaterfallLocale = 'en' | 'zh-TW' | 'zh-CN';

export interface TrilingualEntry {
  readonly en: string;
  readonly 'zh-TW': string;
  readonly 'zh-CN': string;
}

export const WATERFALL_MESSAGES = {
  // Plugin & commands
  'view.title': {
    en: 'Waterfall',
    'zh-TW': '瀑布流',
    'zh-CN': '瀑布流',
  },
  'cmd.openPrimary': {
    en: 'Open Waterfall View',
    'zh-TW': '開啟瀑布流視圖',
    'zh-CN': '打开瀑布流视图',
  },
  'cmd.openSecondary': {
    en: 'Open Waterfall in Right Split',
    'zh-TW': '在右側分屏開啟瀑布流',
    'zh-CN': '在右侧分屏打开瀑布流',
  },
  'cmd.group': {
    en: 'Waterfall Plugin',
    'zh-TW': '瀑布流插件',
    'zh-CN': '瀑布流插件',
  },
  'cmd.keywords': {
    en: 'waterfall masonry feed x twitter youtube instagram facebook images links',
    'zh-TW': '瀑布流 卡片 貼文 媒體 影片 圖片 連結 waterfall masonry x youtube ig fb',
    'zh-CN': '瀑布流 卡片 贴文 媒体 视频 图片 链接 waterfall masonry x youtube ig fb',
  },

  // Scope
  'scope.label': {
    en: 'Scope',
    'zh-TW': '瀏覽範圍',
    'zh-CN': '浏览范围',
  },
  'scope.sheet': {
    en: 'Current Sheet',
    'zh-TW': '目前畫布',
    'zh-CN': '当前画布',
  },
  'scope.workbook': {
    en: 'All Sheets',
    'zh-TW': '整本檔案',
    'zh-CN': '整本文件',
  },

  // Platform sources
  'source.group': {
    en: 'Platforms',
    'zh-TW': '平台來源',
    'zh-CN': '平台来源',
  },
  'source.x': {
    en: 'X',
    'zh-TW': 'X',
    'zh-CN': 'X',
  },
  'source.youtube': {
    en: 'YouTube',
    'zh-TW': 'YouTube',
    'zh-CN': 'YouTube',
  },
  'source.instagram': {
    en: 'IG',
    'zh-TW': 'IG',
    'zh-CN': 'IG',
  },
  'source.facebook': {
    en: 'FB',
    'zh-TW': 'FB',
    'zh-CN': 'FB',
  },
  'source.image': {
    en: 'Images',
    'zh-TW': '圖片',
    'zh-CN': '图片',
  },
  'source.web': {
    en: 'Other Web',
    'zh-TW': '其他網頁',
    'zh-CN': '其他网页',
  },
  'source.soloHint': {
    en: 'Click to toggle · Double-click or Alt+Click to solo',
    'zh-TW': '點擊切換顯示 · 雙擊或 Alt+點擊單獨檢視',
    'zh-CN': '点击切换显示 · 双击或 Alt+点击单独查看',
  },
  'source.presetVisual': {
    en: 'Visual Sources',
    'zh-TW': '僅視覺來源',
    'zh-CN': '仅视觉来源',
  },
  'source.presetAll': {
    en: 'All Sources',
    'zh-TW': '全部來源',
    'zh-CN': '全部来源',
  },

  // Search & Sort & Columns
  'search.placeholder': {
    en: 'Search text, @handle, domain, notes, tags...',
    'zh-TW': '搜尋貼文、@帳號、網域、筆記、標籤…',
    'zh-CN': '搜索贴文、@账号、域名、笔记、标签…',
  },
  'search.placeholderShort': {
    en: 'Search cards...',
    'zh-TW': '搜尋卡片…',
    'zh-CN': '搜索卡片…',
  },
  'search.clear': {
    en: 'Clear search',
    'zh-TW': '清除搜尋',
    'zh-CN': '清除搜索',
  },
  'sort.label': {
    en: 'Sort',
    'zh-TW': '排序',
    'zh-CN': '排序',
  },
  'sort.publishedAt': {
    en: 'Published',
    'zh-TW': '發布時間',
    'zh-CN': '发布时间',
  },
  'sort.collectedAt': {
    en: 'Collected',
    'zh-TW': '收錄時間',
    'zh-CN': '收录时间',
  },
  'sort.priority': {
    en: 'Priority',
    'zh-TW': '優先級',
    'zh-CN': '优先级',
  },
  'sort.taskStatus': {
    en: 'Task',
    'zh-TW': '任務進度',
    'zh-CN': '任务进度',
  },
  'sort.engagement': {
    en: 'Engagement',
    'zh-TW': '互動熱度',
    'zh-CN': '互动热度',
  },
  'sort.canvasOrder': {
    en: 'Canvas Order',
    'zh-TW': '畫布順序',
    'zh-CN': '画布顺序',
  },
  'sort.dirAsc': {
    en: 'Ascending (click to reverse)',
    'zh-TW': '升冪（點擊切換降冪）',
    'zh-CN': '升序（点击切换降序）',
  },
  'sort.dirDesc': {
    en: 'Descending (click to reverse)',
    'zh-TW': '降冪（點擊切換升冪）',
    'zh-CN': '降序（点击切换升序）',
  },
  'columns.label': {
    en: 'Columns',
    'zh-TW': '欄數',
    'zh-CN': '栏数',
  },
  'columns.auto': {
    en: 'Auto ({count})',
    'zh-TW': '自動 ({count})',
    'zh-CN': '自动 ({count})',
  },
  'columns.fixed': {
    en: '{count} col',
    'zh-TW': '{count} 欄',
    'zh-CN': '{count} 栏',
  },
  'density.compact': {
    en: 'Compact density',
    'zh-TW': '緊湊模式',
    'zh-CN': '紧凑模式',
  },
  'density.comfortable': {
    en: 'Comfortable density',
    'zh-TW': '舒適模式',
    'zh-CN': '舒适模式',
  },

  // Filter controls & facets
  'filter.button': {
    en: 'Filter',
    'zh-TW': '篩選',
    'zh-CN': '筛选',
  },
  'filter.title': {
    en: 'Filters & Layout',
    'zh-TW': '篩選與版面',
    'zh-CN': '筛选与布局',
  },
  'filter.close': {
    en: 'Close filters',
    'zh-TW': '關閉篩選面板',
    'zh-CN': '关闭筛选面板',
  },
  'filter.clearAll': {
    en: 'Clear filters',
    'zh-TW': '清除篩選',
    'zh-CN': '清除筛选',
  },
  'filter.countSummary': {
    en: '{shown} / {total}',
    'zh-TW': '{shown} / {total}',
    'zh-CN': '{shown} / {total}',
  },
  'filter.labels': {
    en: 'Labels',
    'zh-TW': '標籤',
    'zh-CN': '标签',
  },
  'filter.labelsEmpty': {
    en: 'No labels in this scope',
    'zh-TW': '目前範圍尚無標籤',
    'zh-CN': '当前范围暂无标签',
  },
  'filter.labelModeOr': {
    en: 'Match Any (OR)',
    'zh-TW': '符合任一 (OR)',
    'zh-CN': '匹配任一 (OR)',
  },
  'filter.labelModeAnd': {
    en: 'Match All (AND)',
    'zh-TW': '全部符合 (AND)',
    'zh-CN': '全部匹配 (AND)',
  },
  'filter.task': {
    en: 'Task',
    'zh-TW': '任務',
    'zh-CN': '任务',
  },
  'filter.priority': {
    en: 'Priority',
    'zh-TW': '優先級',
    'zh-CN': '优先级',
  },
  'filter.priorityUnset': {
    en: 'Unset',
    'zh-TW': '未設定',
    'zh-CN': '未设置',
  },
  'filter.markers': {
    en: 'Markers',
    'zh-TW': '圖示標記',
    'zh-CN': '图标标记',
  },
  'filter.media': {
    en: 'Media',
    'zh-TW': '媒體類型',
    'zh-CN': '媒体类型',
  },

  // Task statuses
  'task.none': {
    en: 'Not a task',
    'zh-TW': '非任務',
    'zh-CN': '非任务',
  },
  'task.todo': {
    en: 'To do',
    'zh-TW': '待辦',
    'zh-CN': '待办',
  },
  'task.in-progress': {
    en: 'In progress',
    'zh-TW': '進行中',
    'zh-CN': '进行中',
  },
  'task.done': {
    en: 'Done',
    'zh-TW': '已完成',
    'zh-CN': '已完成',
  },

  // Media kinds
  'media.photo': {
    en: 'With image',
    'zh-TW': '含圖片',
    'zh-CN': '含图片',
  },
  'media.video': {
    en: 'With video',
    'zh-TW': '含影片',
    'zh-CN': '含视频',
  },
  'media.text-only': {
    en: 'Text only',
    'zh-TW': '純文字',
    'zh-CN': '纯文字',
  },
  'media.quote': {
    en: 'Quoted post',
    'zh-TW': '引用推文',
    'zh-CN': '引用推文',
  },

  // Symbol markers
  'marker.sym-star': {
    en: 'Star',
    'zh-TW': '星號重點',
    'zh-CN': '星号重点',
  },
  'marker.sym-flag': {
    en: 'Flag',
    'zh-TW': '旗幟里程碑',
    'zh-CN': '旗帜里程碑',
  },
  'marker.sym-idea': {
    en: 'Idea',
    'zh-TW': '靈感點子',
    'zh-CN': '灵感点子',
  },
  'marker.sym-fire': {
    en: 'Hot / Urgent',
    'zh-TW': '緊急熱門',
    'zh-CN': '紧急热门',
  },
  'marker.sym-check': {
    en: 'Confirmed',
    'zh-TW': '已確認',
    'zh-CN': '已确认',
  },
  'marker.sym-warn': {
    en: 'Warning',
    'zh-TW': '風險注意',
    'zh-CN': '风险注意',
  },
  'marker.sym-pin': {
    en: 'Pinned',
    'zh-TW': '釘選關注',
    'zh-CN': '置顶关注',
  },
  'marker.sym-heart': {
    en: 'Favorite',
    'zh-TW': '喜愛收藏',
    'zh-CN': '喜爱收藏',
  },

  // Card actions & content
  'card.selectAria': {
    en: 'Select card',
    'zh-TW': '選取卡片',
    'zh-CN': '选择卡片',
  },
  'card.verifiedAria': {
    en: 'Verified account',
    'zh-TW': '已驗證帳號',
    'zh-CN': '已验证账号',
  },
  'card.loadingTweet': {
    en: 'Fetching X post preview...',
    'zh-TW': '正在載入 X 貼文預覽…',
    'zh-CN': '正在加载 X 贴文预览…',
  },
  'card.fetchFailed': {
    en: 'Preview unavailable — open original link',
    'zh-TW': '預覽載入失敗，可開啟原始連結',
    'zh-CN': '预览加载失败，可打开原始链接',
  },
  'card.showMore': {
    en: 'Show more',
    'zh-TW': '展開全文',
    'zh-CN': '展开全文',
  },
  'card.showLess': {
    en: 'Show less',
    'zh-TW': '收合',
    'zh-CN': '收起',
  },
  'card.quotedLabel': {
    en: 'Quoted',
    'zh-TW': '引用',
    'zh-CN': '引用',
  },
  'card.videoBadge': {
    en: 'Video',
    'zh-TW': '影片',
    'zh-CN': '视频',
  },
  'card.gifBadge': {
    en: 'GIF',
    'zh-TW': 'GIF',
    'zh-CN': 'GIF',
  },
  'card.openLightbox': {
    en: 'View full image',
    'zh-TW': '檢視大圖',
    'zh-CN': '查看大图',
  },
  'card.openExternal': {
    en: 'Open original link',
    'zh-TW': '開啟原始連結',
    'zh-CN': '打开原始链接',
  },
  'card.copyLink': {
    en: 'Copy link',
    'zh-TW': '複製連結',
    'zh-CN': '复制链接',
  },
  'card.copied': {
    en: 'Copied',
    'zh-TW': '已複製',
    'zh-CN': '已复制',
  },
  'card.editTitle': {
    en: 'Edit topic title',
    'zh-TW': '編輯節點標題',
    'zh-CN': '编辑节点标题',
  },
  'card.titlePlaceholder': {
    en: 'Topic title...',
    'zh-TW': '輸入節點標題…',
    'zh-CN': '输入节点标题…',
  },
  'card.saveTitle': {
    en: 'Save',
    'zh-TW': '儲存',
    'zh-CN': '保存',
  },
  'card.cancelEdit': {
    en: 'Cancel',
    'zh-TW': '取消',
    'zh-CN': '取消',
  },
  'card.cycleTask': {
    en: 'Cycle task status ({status})',
    'zh-TW': '切換任務進度（目前：{status}）',
    'zh-CN': '切换任务进度（当前：{status}）',
  },
  'card.setPriority': {
    en: 'Set priority',
    'zh-TW': '設定優先級',
    'zh-CN': '设置优先级',
  },
  'card.clearPriority': {
    en: 'Clear priority',
    'zh-TW': '清除優先級',
    'zh-CN': '清除优先级',
  },
  'card.toggleMarkers': {
    en: 'Toggle symbol markers',
    'zh-TW': '切換圖示標記',
    'zh-CN': '切换图标标记',
  },
  'card.addLabel': {
    en: 'Add label',
    'zh-TW': '新增標籤',
    'zh-CN': '添加标签',
  },
  'card.labelPlaceholder': {
    en: 'New tag...',
    'zh-TW': '輸入標籤…',
    'zh-CN': '输入标签…',
  },
  'card.removeLabel': {
    en: 'Remove label {label}',
    'zh-TW': '移除標籤 {label}',
    'zh-CN': '移除标签 {label}',
  },
  'card.openNote': {
    en: 'Open Markdown note',
    'zh-TW': '開啟 MD 備註',
    'zh-CN': '打开 MD 备注',
  },
  'card.note': {
    en: 'Note',
    'zh-TW': '筆記',
    'zh-CN': '笔记',
  },
  'card.locate': {
    en: 'Locate',
    'zh-TW': '定位',
    'zh-CN': '定位',
  },
  'card.locateTooltip': {
    en: 'Select & center this node on canvas',
    'zh-TW': '於左側心智圖選中並置中此節點',
    'zh-CN': '在左侧思维导图选中并居中此节点',
  },
  'card.timePublished': {
    en: 'Published: {time}',
    'zh-TW': '發布時間：{time}',
    'zh-CN': '发布时间：{time}',
  },
  'card.timeCollected': {
    en: 'Collected: {time}',
    'zh-TW': '收錄時間：{time}',
    'zh-CN': '收录时间：{time}',
  },
  'card.metricReplies': {
    en: 'Replies',
    'zh-TW': '回覆',
    'zh-CN': '回复',
  },
  'card.metricRetweets': {
    en: 'Reposts',
    'zh-TW': '轉發',
    'zh-CN': '转发',
  },
  'card.metricLikes': {
    en: 'Likes',
    'zh-TW': '按讚',
    'zh-CN': '点赞',
  },
  'card.metricViews': {
    en: 'Views',
    'zh-TW': '瀏覽',
    'zh-CN': '浏览',
  },

  // Batch toolbar
  'batch.selectedCount': {
    en: '{count} selected',
    'zh-TW': '已選 {count} 張',
    'zh-CN': '已选 {count} 张',
  },
  'batch.selectAll': {
    en: 'Select all',
    'zh-TW': '全選',
    'zh-CN': '全选',
  },
  'batch.clear': {
    en: 'Clear',
    'zh-TW': '取消選取',
    'zh-CN': '取消选择',
  },
  'batch.addLabelPlaceholder': {
    en: 'Add tag to all...',
    'zh-TW': '批次加標籤…',
    'zh-CN': '批量加标签…',
  },
  'batch.apply': {
    en: 'Add',
    'zh-TW': '套用',
    'zh-CN': '应用',
  },
  'batch.priorityPlaceholder': {
    en: 'Priority...',
    'zh-TW': '批次優先級…',
    'zh-CN': '批量优先级…',
  },
  'batch.taskPlaceholder': {
    en: 'Task...',
    'zh-TW': '批次任務…',
    'zh-CN': '批量任务…',
  },
  'batch.markerPlaceholder': {
    en: 'Marker...',
    'zh-TW': '批次標記…',
    'zh-CN': '批量标记…',
  },
  'batch.updatedToast': {
    en: 'Updated {count} cards',
    'zh-TW': '已批次更新 {count} 張卡片',
    'zh-CN': '已批量更新 {count} 张卡片',
  },

  // Paste & empty states
  'paste.hint': {
    en: 'Tip: Press Ctrl+V anywhere here to add X, YouTube, IG, FB, or web links',
    'zh-TW': '提示：直接按 Ctrl+V 即可貼上 X / YouTube / IG / FB / 網頁連結新增卡片',
    'zh-CN': '提示：直接按 Ctrl+V 即可粘贴 X / YouTube / IG / FB / 网页链接新增卡片',
  },
  'paste.addedToast': {
    en: 'Added {count} link card(s) to current sheet',
    'zh-TW': '已於目前畫布新增 {count} 張連結卡片',
    'zh-CN': '已在当前画布新增 {count} 张链接卡片',
  },
  'empty.noItemsTitle': {
    en: 'No media or links here yet',
    'zh-TW': '目前範圍尚無媒體或連結卡片',
    'zh-CN': '当前范围暂无媒体或链接卡片',
  },
  'empty.noItemsDesc': {
    en: 'Press Ctrl+V to paste X, YouTube, Instagram, Facebook, or web URLs directly into this sheet.',
    'zh-TW': '可在此直接按 Ctrl+V 貼上 X、YouTube、IG、FB 或任何網頁網址，或於畫布附加圖片。',
    'zh-CN': '可在此直接按 Ctrl+V 粘贴 X、YouTube、IG、FB 或任意网页链接，或在画布附加图片。',
  },
  'empty.switchToWorkbook': {
    en: 'Browse All Sheets',
    'zh-TW': '切換至整本檔案',
    'zh-CN': '切换至整本文件',
  },
  'empty.noMatchesTitle': {
    en: 'No cards match current filters',
    'zh-TW': '沒有符合目前篩選條件的卡片',
    'zh-CN': '没有符合当前筛选条件的卡片',
  },
  'empty.noMatchesDesc': {
    en: 'Try clearing active filters or enabling hidden platform chips such as Other Web.',
    'zh-TW': '請嘗試清除篩選條件，或點選開啟「其他網頁」等未勾選的平台晶片。',
    'zh-CN': '请尝试清除筛选条件，或点击开启“其他网页”等未勾选的平台芯片。',
  },
  'empty.enableWeb': {
    en: 'Include Other Web ({count})',
    'zh-TW': '開啟「其他網頁」({count})',
    'zh-CN': '开启“其他网页”({count})',
  },
} as const satisfies Record<string, TrilingualEntry>;

export type WaterfallMessageKey = keyof typeof WATERFALL_MESSAGES;

export function resolveWaterfallLocale(rawLocale?: PluginLocale | string | null): WaterfallLocale {
  if (!rawLocale || typeof rawLocale !== 'string') return 'en';
  const normalized = rawLocale.trim().toLowerCase();
  if (
    normalized === 'zh-tw' ||
    normalized === 'zh-hk' ||
    normalized === 'zh-mo' ||
    normalized.startsWith('zh-hant')
  ) {
    return 'zh-TW';
  }
  if (
    normalized === 'zh-cn' ||
    normalized === 'zh-sg' ||
    normalized === 'zh' ||
    normalized.startsWith('zh-hans')
  ) {
    return 'zh-CN';
  }
  return 'en';
}

export function toWaterfallIntlTag(locale: WaterfallLocale): string {
  if (locale === 'zh-TW') return 'zh-TW';
  if (locale === 'zh-CN') return 'zh-CN';
  return 'en-US';
}

export function wt(
  locale: WaterfallLocale,
  key: WaterfallMessageKey,
  params?: Record<string, string | number>
): string {
  const entry = WATERFALL_MESSAGES[key];
  let text: string = entry[locale] ?? entry.en;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}

export type WaterfallTranslator = (
  key: WaterfallMessageKey,
  params?: Record<string, string | number>
) => string;

export function createWaterfallTranslator(rawLocale?: PluginLocale | string | null): {
  locale: WaterfallLocale;
  t: WaterfallTranslator;
} {
  const locale = resolveWaterfallLocale(rawLocale);
  return {
    locale,
    t: (key, params) => wt(locale, key, params),
  };
}

export function getSourceLabelKey(source: WaterfallSourceKind): WaterfallMessageKey {
  switch (source) {
    case 'x':
      return 'source.x';
    case 'youtube':
      return 'source.youtube';
    case 'instagram':
      return 'source.instagram';
    case 'facebook':
      return 'source.facebook';
    case 'image':
      return 'source.image';
    case 'web':
      return 'source.web';
  }
}

export function getSortFieldLabelKey(field: WaterfallSortField): WaterfallMessageKey {
  switch (field) {
    case 'publishedAt':
      return 'sort.publishedAt';
    case 'collectedAt':
      return 'sort.collectedAt';
    case 'priority':
      return 'sort.priority';
    case 'taskStatus':
      return 'sort.taskStatus';
    case 'engagement':
      return 'sort.engagement';
    case 'canvasOrder':
      return 'sort.canvasOrder';
  }
}

export function getTaskStatusLabelKey(status: WaterfallTaskStatus): WaterfallMessageKey {
  switch (status) {
    case 'none':
      return 'task.none';
    case 'todo':
      return 'task.todo';
    case 'in-progress':
      return 'task.in-progress';
    case 'done':
      return 'task.done';
  }
}

export function getMediaKindLabelKey(kind: WaterfallMediaKind): WaterfallMessageKey {
  switch (kind) {
    case 'photo':
      return 'media.photo';
    case 'video':
      return 'media.video';
    case 'text-only':
      return 'media.text-only';
    case 'quote':
      return 'media.quote';
  }
}

export function formatCompactCount(n: number | undefined): string | null {
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) return null;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(Math.floor(n));
}

export function formatCardTimestamp(ms: number | null, locale: WaterfallLocale): string | null {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return null;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return null;
  try {
    const intlTag = toWaterfallIntlTag(locale);
    const now = new Date();
    const sameYear = date.getFullYear() === now.getFullYear();
    return date.toLocaleDateString(intlTag, {
      year: sameYear ? undefined : 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function formatFullTimestamp(ms: number | null, locale: WaterfallLocale): string | null {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return null;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return null;
  try {
    const intlTag = toWaterfallIntlTag(locale);
    return date.toLocaleString(intlTag, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
}
