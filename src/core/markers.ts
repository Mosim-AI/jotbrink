import { getActiveLocale, type ResolvedLocale } from '../i18n/core';
import { t, type TranslationKey } from '../i18n/messages';
import type { Sheet, TaskStatus } from './types';

export interface MarkerDefinition {
  id: string;
  group: 'priority' | 'symbol';
  label: string;
  badgeText: string;
  color: string;
  bgColor: string;
}

export const PRIORITY_MARKERS: MarkerDefinition[] = [
  { id: 'priority-1', group: 'priority', label: '優先級 1（最高）', badgeText: '1', color: '#FFFFFF', bgColor: '#EF4444' },
  { id: 'priority-2', group: 'priority', label: '優先級 2', badgeText: '2', color: '#FFFFFF', bgColor: '#F97316' },
  { id: 'priority-3', group: 'priority', label: '優先級 3', badgeText: '3', color: '#FFFFFF', bgColor: '#EAB308' },
  { id: 'priority-4', group: 'priority', label: '優先級 4', badgeText: '4', color: '#FFFFFF', bgColor: '#22C55E' },
  { id: 'priority-5', group: 'priority', label: '優先級 5', badgeText: '5', color: '#FFFFFF', bgColor: '#3B82F6' },
  { id: 'priority-6', group: 'priority', label: '優先級 6', badgeText: '6', color: '#FFFFFF', bgColor: '#8B5CF6' },
  { id: 'priority-7', group: 'priority', label: '優先級 7（低）', badgeText: '7', color: '#FFFFFF', bgColor: '#64748B' },
];

export const SYMBOL_MARKERS: MarkerDefinition[] = [
  { id: 'sym-star', group: 'symbol', label: '星號重點', badgeText: '★', color: '#B45309', bgColor: '#FEF3C7' },
  { id: 'sym-flag', group: 'symbol', label: '旗幟里程碑', badgeText: '⚑', color: '#BE123C', bgColor: '#FFE4E6' },
  { id: 'sym-idea', group: 'symbol', label: '靈感點子', badgeText: '💡', color: '#A16207', bgColor: '#FEF9C3' },
  { id: 'sym-fire', group: 'symbol', label: '緊急熱門', badgeText: '🔥', color: '#C2410C', bgColor: '#FFEDD5' },
  { id: 'sym-check', group: 'symbol', label: '已確認', badgeText: '✓', color: '#047857', bgColor: '#D1FAE5' },
  { id: 'sym-warn', group: 'symbol', label: '風險注意', badgeText: '⚠', color: '#B45309', bgColor: '#FEF3C7' },
  { id: 'sym-pin', group: 'symbol', label: '釘選關注', badgeText: '📌', color: '#1D4ED8', bgColor: '#DBEAFE' },
  { id: 'sym-heart', group: 'symbol', label: '喜愛收藏', badgeText: '♥', color: '#BE185D', bgColor: '#FCE7F3' },
];

export const ALL_MARKERS: MarkerDefinition[] = [...PRIORITY_MARKERS, ...SYMBOL_MARKERS];

export const MARKER_MAP: Record<string, MarkerDefinition> = Object.fromEntries(
  ALL_MARKERS.map((m) => [m.id, m])
);

export const TASK_STATUS_META: Record<TaskStatus, { label: string; shortLabel: string; color: string }> = {
  none: { label: '非任務', shortLabel: '無', color: '#94A3B8' },
  todo: { label: '待辦 (0%)', shortLabel: '待辦', color: '#64748B' },
  'in-progress': { label: '進行中 (50%)', shortLabel: '進行中', color: '#F59E0B' },
  done: { label: '已完成 (100%)', shortLabel: '完成', color: '#10B981' },
};

const MARKER_LABEL_KEYS: Record<string, TranslationKey> = {
  'priority-1': 'marker.priority-1',
  'priority-2': 'marker.priority-2',
  'priority-3': 'marker.priority-3',
  'priority-4': 'marker.priority-4',
  'priority-5': 'marker.priority-5',
  'priority-6': 'marker.priority-6',
  'priority-7': 'marker.priority-7',
  'sym-star': 'marker.sym-star',
  'sym-flag': 'marker.sym-flag',
  'sym-idea': 'marker.sym-idea',
  'sym-fire': 'marker.sym-fire',
  'sym-check': 'marker.sym-check',
  'sym-warn': 'marker.sym-warn',
  'sym-pin': 'marker.sym-pin',
  'sym-heart': 'marker.sym-heart',
};

export function getMarkerLabel(
  markerId: string,
  locale: ResolvedLocale = getActiveLocale()
): string {
  const key = MARKER_LABEL_KEYS[markerId];
  if (key) return t(key, undefined, locale);
  return MARKER_MAP[markerId]?.label ?? markerId;
}

const TASK_STATUS_KEYS: Record<
  TaskStatus,
  { label: TranslationKey; shortLabel: TranslationKey; color: string }
> = {
  none: { label: 'task.status.none.label', shortLabel: 'task.status.none.short', color: '#94A3B8' },
  todo: { label: 'task.status.todo.label', shortLabel: 'task.status.todo.short', color: '#64748B' },
  'in-progress': {
    label: 'task.status.in-progress.label',
    shortLabel: 'task.status.in-progress.short',
    color: '#F59E0B',
  },
  done: { label: 'task.status.done.label', shortLabel: 'task.status.done.short', color: '#10B981' },
};

export function getTaskStatusMeta(
  status: TaskStatus,
  locale: ResolvedLocale = getActiveLocale()
): { label: string; shortLabel: string; color: string } {
  const entry = TASK_STATUS_KEYS[status] ?? TASK_STATUS_KEYS.none;
  return {
    label: t(entry.label, undefined, locale),
    shortLabel: t(entry.shortLabel, undefined, locale),
    color: entry.color,
  };
}

export interface TaskRollup {
  total: number;
  done: number;
  inProgress: number;
  percent: number;
}

/**
 * 計算節點所有子孫任務的彙總進度（不含自身，供父節點自動顯示完成率徽章）。
 */
export function computeDescendantTaskRollup(sheet: Sheet, topicId: string): TaskRollup | null {
  const topic = sheet.topics[topicId];
  if (!topic || topic.childrenIds.length === 0) return null;

  let total = 0;
  let done = 0;
  let inProgress = 0;

  const stack = [...topic.childrenIds];
  let guard = 0;
  while (stack.length > 0 && guard < 2000) {
    guard += 1;
    const id = stack.pop()!;
    const node = sheet.topics[id];
    if (!node) continue;

    if (node.taskStatus && node.taskStatus !== 'none') {
      total += 1;
      if (node.taskStatus === 'done') done += 1;
      else if (node.taskStatus === 'in-progress') inProgress += 1;
    }

    for (const cid of node.childrenIds) {
      stack.push(cid);
    }
  }

  if (total === 0) return null;
  const weighted = done + inProgress * 0.5;
  return {
    total,
    done,
    inProgress,
    percent: Math.round((weighted / total) * 100),
  };
}

export function cycleTaskStatus(current: TaskStatus | undefined): TaskStatus {
  if (!current || current === 'none') return 'todo';
  if (current === 'todo') return 'in-progress';
  if (current === 'in-progress') return 'done';
  return 'todo';
}

export function toggleMarkerList(current: string[] | undefined, markerId: string): string[] {
  const list = [...(current ?? [])];
  const existingIdx = list.indexOf(markerId);
  if (existingIdx !== -1) {
    list.splice(existingIdx, 1);
    return list;
  }

  // Priority markers are mutually exclusive (only 1 priority at a time)
  if (markerId.startsWith('priority-')) {
    const filtered = list.filter((m) => !m.startsWith('priority-'));
    return [markerId, ...filtered];
  }

  return [...list, markerId];
}

export const NODE_FILL_SWATCHES = [
  '#FFFFFF',
  '#EEF2FF',
  '#FFF1F2',
  '#FEF3C7',
  '#ECFDF5',
  '#E0F2FE',
  '#F3E8FF',
  '#1E293B',
  '#312E81',
  '#881337',
  '#064E3B',
  '#0C4A6E',
];

export const NODE_TEXT_SWATCHES = [
  '#0F172A',
  '#475569',
  '#4F46E5',
  '#E11D48',
  '#D97706',
  '#059669',
  '#0284C7',
  '#FFFFFF',
];
