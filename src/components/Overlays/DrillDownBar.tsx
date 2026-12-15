import React from 'react';
import { ChevronRight, Focus, Undo2 } from 'lucide-react';
import type { MindMapTheme } from '../../core/themes';
import { getBreadcrumbPath } from '../../core/treeOps';
import type { Sheet } from '../../core/types';
import { useI18n } from '../../i18n';

interface DrillDownBarProps {
  sheet: Sheet;
  focusedTopicId: string;
  theme: MindMapTheme;
  onSelectBreadcrumb: (topicId: string) => void;
  onExit: () => void;
}

export const DrillDownBar: React.FC<DrillDownBarProps> = ({
  sheet,
  focusedTopicId,
  theme,
  onSelectBreadcrumb,
  onExit,
}) => {
  const { t } = useI18n();
  const path = getBreadcrumbPath(sheet, focusedTopicId);

  return (
    <div
      className={`absolute left-1/2 top-3 z-30 flex max-w-[90vw] -translate-x-1/2 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs shadow-lg backdrop-blur-md ${
        theme.isDark
          ? 'border-indigo-500/40 bg-slate-900/95 text-slate-200'
          : 'border-indigo-200 bg-white/95 text-slate-700'
      }`}
    >
      <Focus className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
      <span className="shrink-0 font-bold text-indigo-500">{t('toolbar.drillDown.focusingBadge')}</span>

      <div className="mx-1 h-3.5 w-px bg-slate-400/30" />

      <div className="flex min-w-0 items-center gap-1 overflow-x-auto">
        {path.map((node, idx) => {
          const isLast = idx === path.length - 1;
          return (
            <React.Fragment key={node.id}>
              {idx > 0 && <ChevronRight className="h-3 w-3 shrink-0 opacity-45" />}
              <button
                type="button"
                disabled={isLast}
                onClick={() => onSelectBreadcrumb(node.id)}
                className={`max-w-[140px] truncate rounded px-1.5 py-0.5 transition ${
                  isLast
                    ? 'font-bold text-indigo-500'
                    : 'opacity-75 hover:bg-slate-500/15 hover:opacity-100'
                }`}
              >
                {node.title || t('topic.blank')}
              </button>
            </React.Fragment>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onExit}
        className="ml-2 flex shrink-0 items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-semibold text-white transition hover:bg-indigo-500"
      >
        <Undo2 className="h-3 w-3" />
        <span>{t('toolbar.drillDown.exitFullMap')}</span>
      </button>
    </div>
  );
};
