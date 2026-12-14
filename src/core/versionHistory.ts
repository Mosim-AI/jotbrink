import type { Sheet, Workbook } from './types';

export type SnapshotTrigger =
  | 'manual'
  | 'pre-agent'
  | 'pre-mcp'
  | 'pre-bulk-delete'
  | 'pre-restore'
  | 'auto-interval';

export interface WorkbookSnapshotMeta {
  id: string;
  workbookId: string;
  workbookName: string;
  createdAt: number;
  trigger: SnapshotTrigger;
  label: string;
  pinned: boolean;
  sheetCount: number;
  topicCount: number;
  linkCount: number;
  sizeBytes: number;
  contentHash: string;
}

export interface WorkbookSnapshotRecord {
  meta: WorkbookSnapshotMeta;
  workbook: Workbook;
}

export interface WorkbookDiffSummary {
  identical: boolean;
  snapshotTopicCount: number;
  currentTopicCount: number;
  topicDelta: number;
  snapshotSheetCount: number;
  currentSheetCount: number;
  addedTitles: string[];
  removedTitles: string[];
  modifiedTitles: Array<{ before: string; after: string }>;
  addedSheets: string[];
  removedSheets: string[];
}

export const SNAPSHOT_TRIGGER_META: Record<
  SnapshotTrigger,
  { badge: string; shortLabel: string; tone: 'amber' | 'indigo' | 'violet' | 'rose' | 'emerald' | 'slate' }
> = {
  manual: { badge: '手動里程碑', shortLabel: '里程碑', tone: 'amber' },
  'pre-agent': { badge: 'Agent 寫入前備份', shortLabel: 'Agent 備份', tone: 'indigo' },
  'pre-mcp': { badge: 'MCP 寫入前備份', shortLabel: 'MCP 備份', tone: 'violet' },
  'pre-bulk-delete': { badge: '批次刪除前備份', shortLabel: '刪除保護', tone: 'rose' },
  'pre-restore': { badge: '還原前安全備份', shortLabel: '還原保護', tone: 'emerald' },
  'auto-interval': { badge: '定時自動備份', shortLabel: '自動備份', tone: 'slate' },
};

export function countWorkbookTopics(wb: Workbook): number {
  return wb.sheets.reduce((sum, s) => sum + Object.keys(s.topics).length, 0);
}

export function countWorkbookLinks(wb: Workbook): number {
  return wb.sheets.reduce(
    (sum, s) => sum + Object.values(s.topics).filter((t) => Boolean(t.link)).length,
    0
  );
}

export function countSubtreeTopics(sheet: Sheet, rootId: string): number {
  const visited = new Set<string>();
  const stack = [rootId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (visited.has(id)) continue;
    const node = sheet.topics[id];
    if (!node) continue;
    visited.add(id);
    for (const cid of node.childrenIds) {
      stack.push(cid);
    }
  }
  return visited.size;
}

/**
 * 輕量且決定性的內容雜湊（忽略 updatedAt 與 createdAt），用於避免定時自動備份重複寫入完全相同的快照。
 */
export function computeWorkbookContentHash(wb: Workbook): string {
  const canonical = JSON.stringify({
    name: wb.name,
    activeSheetId: wb.activeSheetId,
    linkSettings: wb.linkSettings,
    sheets: wb.sheets,
  });
  let hash = 2166136261;
  for (let i = 0; i < canonical.length; i++) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a_${(hash >>> 0).toString(16).padStart(8, '0')}_${canonical.length}`;
}

/**
 * 比較「歷史快照」與「目前工作簿」的差異：
 * - addedTitles：在快照之後新增的主題（還原後將會移除）
 * - removedTitles：在快照中存在但目前已刪除的主題（還原後將會恢復）
 * - modifiedTitles：同一節點 ID 但標題有修改的項目
 */
export function computeWorkbookDiff(
  snapshotWb: Workbook,
  currentWb: Workbook
): WorkbookDiffSummary {
  const snapHash = computeWorkbookContentHash(snapshotWb);
  const currHash = computeWorkbookContentHash(currentWb);

  const snapTopics = new Map<string, string>();
  const currTopics = new Map<string, string>();

  for (const s of snapshotWb.sheets) {
    for (const t of Object.values(s.topics)) {
      snapTopics.set(`${s.id}:${t.id}`, t.title || '未命名主題');
    }
  }
  for (const s of currentWb.sheets) {
    for (const t of Object.values(s.topics)) {
      currTopics.set(`${s.id}:${t.id}`, t.title || '未命名主題');
    }
  }

  const addedTitles: string[] = [];
  const removedTitles: string[] = [];
  const modifiedTitles: Array<{ before: string; after: string }> = [];

  for (const [key, currTitle] of currTopics.entries()) {
    const snapTitle = snapTopics.get(key);
    if (snapTitle === undefined) {
      addedTitles.push(currTitle);
    } else if (snapTitle !== currTitle) {
      modifiedTitles.push({ before: snapTitle, after: currTitle });
    }
  }

  for (const [key, snapTitle] of snapTopics.entries()) {
    if (!currTopics.has(key)) {
      removedTitles.push(snapTitle);
    }
  }

  const snapSheetIds = new Map(snapshotWb.sheets.map((s) => [s.id, s.title]));
  const currSheetIds = new Map(currentWb.sheets.map((s) => [s.id, s.title]));

  const addedSheets: string[] = [];
  const removedSheets: string[] = [];
  for (const [id, title] of currSheetIds.entries()) {
    if (!snapSheetIds.has(id)) addedSheets.push(title);
  }
  for (const [id, title] of snapSheetIds.entries()) {
    if (!currSheetIds.has(id)) removedSheets.push(title);
  }

  const snapshotTopicCount = snapTopics.size;
  const currentTopicCount = currTopics.size;

  return {
    identical: snapHash === currHash,
    snapshotTopicCount,
    currentTopicCount,
    topicDelta: currentTopicCount - snapshotTopicCount,
    snapshotSheetCount: snapshotWb.sheets.length,
    currentSheetCount: currentWb.sheets.length,
    addedTitles,
    removedTitles,
    modifiedTitles,
    addedSheets,
    removedSheets,
  };
}

export function formatRelativeTimeZh(timestamp: number, now = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (diffSec < 15) return '剛剛';
  if (diffSec < 60) return `${diffSec} 秒前`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分鐘前`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} 小時前`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay} 天前`;
  return new Date(timestamp).toLocaleDateString('zh-TW');
}

export function formatSnapshotClock(timestamp: number): string {
  const d = new Date(timestamp);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
