import React from 'react';
import { Check, Circle, Clock, StickyNote } from 'lucide-react';
import { getMarkerLabel, MARKER_MAP, type TaskRollup } from '../../core/markers';
import type { TaskStatus, TopicNode } from '../../core/types';
import { useI18n } from '../../i18n';

interface TopicInlineBadgesProps {
  topic: TopicNode;
  rollup: TaskRollup | null;
  onCycleTask?: () => void;
  onClickNote?: () => void;
  compact?: boolean;
}

export const TopicInlineBadges: React.FC<TopicInlineBadgesProps> = ({
  topic,
  rollup,
  onCycleTask,
  onClickNote,
  compact = false,
}) => {
  const { t, locale } = useI18n();
  const markers = topic.markers ?? [];
  const taskStatus: TaskStatus = topic.taskStatus ?? 'none';
  const hasNote = Boolean(topic.note?.trim());

  if (markers.length === 0 && taskStatus === 'none' && !rollup && !hasNote) {
    return null;
  }

  return (
    <span className="inline-flex shrink-0 items-center gap-1 align-middle">
      {/* Task Status Interactive Checkbox */}
      {taskStatus !== 'none' && (
        <button
          type="button"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onCycleTask?.();
          }}
          title={
            taskStatus === 'done'
              ? t('canvas.decor.taskDoneTitle')
              : taskStatus === 'in-progress'
                ? t('canvas.decor.taskInProgressTitle')
                : t('canvas.decor.taskTodoTitle')
          }
          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition hover:scale-110 ${
            taskStatus === 'done'
              ? 'border-emerald-500 bg-emerald-500 text-white'
              : taskStatus === 'in-progress'
                ? 'border-amber-500 bg-amber-500/20 text-amber-600'
                : 'border-slate-400 bg-transparent text-slate-400 hover:border-indigo-500'
          }`}
        >
          {taskStatus === 'done' ? (
            <Check className="h-2.5 w-2.5 stroke-[3]" />
          ) : taskStatus === 'in-progress' ? (
            <Clock className="h-2.5 w-2.5" />
          ) : (
            <Circle className="h-2 w-2 opacity-0" />
          )}
        </button>
      )}

      {/* Priority & Symbol Markers */}
      {markers.map((mId) => {
        const def = MARKER_MAP[mId];
        if (!def) return null;
        return (
          <span
            key={mId}
            title={getMarkerLabel(mId, locale)}
            style={{ backgroundColor: def.bgColor, color: def.color }}
            className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold leading-none ${
              compact ? 'h-4 min-w-4 px-0.5 text-[10px]' : 'h-[18px] min-w-[18px] px-1 text-[10px]'
            }`}
          >
            {def.badgeText}
          </span>
        );
      })}

      {/* Automatic Parent Task Rollup Pill */}
      {rollup && (
        <span
          title={t('canvas.decor.rollupTitle', { done: rollup.done, total: rollup.total, percent: rollup.percent })}
          className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none ${
            rollup.percent === 100
              ? 'bg-emerald-500/20 text-emerald-600'
              : 'bg-indigo-500/15 text-indigo-500'
          }`}
        >
          <span>
            {rollup.done}/{rollup.total}
          </span>
          <span className="opacity-75">{rollup.percent}%</span>
        </span>
      )}

      {/* Note Indicator */}
      {hasNote && (
        <button
          type="button"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onClickNote?.();
          }}
          title={topic.note}
          className="inline-flex h-4 w-4 items-center justify-center rounded text-indigo-500 transition hover:bg-indigo-500/15"
        >
          <StickyNote className="h-3.5 w-3.5" />
        </button>
      )}
    </span>
  );
};

interface TopicLabelPillsProps {
  labels?: string[];
  isDark?: boolean;
  onClickTag?: (tag: string) => void;
}

export const TopicLabelPills: React.FC<TopicLabelPillsProps> = ({
  labels,
  isDark = false,
  onClickTag,
}) => {
  if (!labels || labels.length === 0) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {labels.map((tag) => (
        <span
          key={tag}
          onClick={(e) => {
            if (!onClickTag) return;
            e.stopPropagation();
            onClickTag(tag);
          }}
          className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-medium leading-none ${
            onClickTag ? 'cursor-pointer hover:opacity-80' : ''
          } ${
            isDark
              ? 'bg-indigo-500/20 text-indigo-300'
              : 'bg-indigo-50 text-indigo-600'
          }`}
        >
          #{tag}
        </span>
      ))}
    </div>
  );
};
