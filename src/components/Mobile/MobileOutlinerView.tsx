import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock,
  FileText,
  Image as ImageIcon,
  Link2,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type { MindMapTheme } from '../../core/themes';
import { getActiveSheet, hasRootTopic, topicMatchesFilter } from '../../core/treeOps';
import type { TopicNode } from '../../core/types';
import { useI18n } from '../../i18n';
import { useWorkbookStore } from '../../store/useWorkbookStore';

interface MobileOutlinerViewProps {
  theme: MindMapTheme;
  editingTopicId: string | null;
  onStartEdit: (topicId: string) => void;
  onStopEdit: () => void;
  onOpenTopicSheet: (topicId: string) => void;
}

interface MobileRow {
  topic: TopicNode;
  depth: number;
  branchColor: string;
  isRoot: boolean;
  isFloating: boolean;
  hasChildren: boolean;
}

/**
 * 直屏手機（< 768px）專屬單手行動大綱視圖：
 * - 無橫向溢位、44px+ 觸控熱區、支援搜尋、任務單手勾選、就地編輯與一鍵叫出底部操作抽屜
 */
export const MobileOutlinerView: React.FC<MobileOutlinerViewProps> = ({
  theme,
  editingTopicId,
  onStartEdit,
  onStopEdit,
  onOpenTopicSheet,
}) => {
  const { t } = useI18n();
  const workbook = useWorkbookStore((s) => s.workbook);
  const selectedTopicId = useWorkbookStore((s) => s.selectedTopicId);
  const selectTopic = useWorkbookStore((s) => s.selectTopic);
  const toggleTopicCollapse = useWorkbookStore((s) => s.toggleTopicCollapse);
  const updateTopicTitle = useWorkbookStore((s) => s.updateTopicTitle);
  const cycleTopicTaskStatus = useWorkbookStore((s) => s.cycleTopicTaskStatus);
  const switchSheet = useWorkbookStore((s) => s.switchSheet);
  const addSheet = useWorkbookStore((s) => s.addSheet);
  const setLightboxImage = useWorkbookStore((s) => s.setLightboxImage);

  const [query, setQuery] = useState('');
  const [editDraft, setEditDraft] = useState('');

  const sheet = getActiveSheet(workbook);
  const isDark = theme.isDark;

  const { mainRows, floatingRows } = useMemo(() => {
    const branchColors = theme.branchColors.length > 0 ? theme.branchColors : ['#6366F1'];
    const isFiltering = Boolean(query.trim());

    const subtreeMatches = (id: string, visited = new Set<string>()): boolean => {
      if (visited.has(id)) return false;
      visited.add(id);
      const node = sheet.topics[id];
      if (!node) return false;
      if (topicMatchesFilter(node, query, 'all', null)) return true;
      return node.childrenIds.some((cid) => subtreeMatches(cid, visited));
    };

    const main: MobileRow[] = [];
    const floating: MobileRow[] = [];

    const walk = (
      id: string,
      depth: number,
      branchColor: string,
      out: MobileRow[],
      isRoot = false,
      isFloating = false,
      visited = new Set<string>()
    ) => {
      if (visited.has(id)) return;
      visited.add(id);
      const node = sheet.topics[id];
      if (!node) return;
      if (isFiltering && !isRoot && !subtreeMatches(id)) return;

      const validChildren = node.childrenIds.filter((cid) => Boolean(sheet.topics[cid]));
      out.push({
        topic: node,
        depth,
        branchColor,
        isRoot,
        isFloating,
        hasChildren: validChildren.length > 0,
      });

      if (node.collapsed && !isFiltering) return;
      validChildren.forEach((cid, idx) => {
        const nextColor = isRoot ? branchColors[idx % branchColors.length] : branchColor;
        walk(cid, depth + 1, nextColor, out, false, isFloating, visited);
      });
    };

    if (hasRootTopic(sheet)) {
      walk(sheet.rootTopicId, 0, theme.rootBg, main, true, false);
    }
    (sheet.floatingTopics ?? []).forEach((ft, idx) => {
      walk(
        ft.topicId,
        0,
        branchColors[(idx + 2) % branchColors.length],
        floating,
        false,
        true
      );
    });

    return { mainRows: main, floatingRows: floating };
  }, [sheet, theme.branchColors, theme.rootBg, query]);

  const beginEdit = (topic: TopicNode) => {
    setEditDraft(topic.title);
    onStartEdit(topic.id);
  };

  const commitEdit = (id: string) => {
    const trimmed = editDraft.trim();
    if (trimmed) updateTopicTitle(id, trimmed, true);
    onStopEdit();
  };

  const renderCard = (row: MobileRow) => {
    const { topic, depth, branchColor, isRoot, hasChildren } = row;
    const isSelected = selectedTopicId === topic.id;
    const isEditing = editingTopicId === topic.id;
    const indentPx = Math.min(depth, 5) * 16;

    return (
      <div
        key={topic.id}
        data-mobile-topic-row={topic.id}
        style={{ marginLeft: `${indentPx}px` }}
        onClick={() => selectTopic(topic.id)}
        className={`relative flex items-start gap-2 rounded-2xl border px-3 py-2.5 transition ${
          isSelected
            ? isDark
              ? 'border-indigo-500 bg-indigo-500/15 shadow-xs'
              : 'border-indigo-500 bg-indigo-50/90 shadow-xs'
            : isDark
              ? 'border-slate-800 bg-slate-900/90'
              : 'border-slate-200/90 bg-white'
        }`}
      >
        {/* Left Branch Color Bar */}
        <span
          className="mt-1 h-4 w-1 shrink-0 rounded-full"
          style={{ backgroundColor: branchColor }}
        />

        {/* Expand / Collapse or Task Toggle */}
        <div className="flex shrink-0 items-center gap-1 pt-0.5">
          {hasChildren && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleTopicCollapse(topic.id);
              }}
              aria-label={
                topic.collapsed
                  ? t('mobile.outliner.expandBranch')
                  : t('mobile.outliner.collapseBranch')
              }
              className="flex h-6 w-6 items-center justify-center rounded-lg bg-slate-500/10"
            >
              {topic.collapsed ? (
                <ChevronRight className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          )}

          {topic.taskStatus && topic.taskStatus !== 'none' && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                cycleTopicTaskStatus(topic.id);
              }}
              aria-label={t('mobile.outliner.cycleTaskAria')}
              className="flex h-6 w-6 items-center justify-center"
            >
              {topic.taskStatus === 'done' ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              ) : topic.taskStatus === 'in-progress' ? (
                <Clock className="h-4 w-4 text-amber-500" />
              ) : (
                <Circle className="h-4 w-4 text-slate-400" />
              )}
            </button>
          )}
        </div>

        {/* Content Body */}
        <div className="min-w-0 flex-1">
          {isEditing ? (
            <input
              autoFocus
              data-mobile-inline-input
              value={editDraft}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setEditDraft(e.target.value)}
              onBlur={() => commitEdit(topic.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitEdit(topic.id);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  onStopEdit();
                }
              }}
              className={`w-full rounded-lg border border-indigo-500 px-2 py-1 text-sm outline-none ${
                isDark ? 'bg-slate-950 text-white' : 'bg-white text-slate-900'
              }`}
            />
          ) : (
            <div
              onDoubleClick={(e) => {
                e.stopPropagation();
                beginEdit(topic);
              }}
              className={`break-words text-[13.5px] leading-snug ${
                isRoot ? 'font-bold text-indigo-600 dark:text-indigo-300' : 'font-medium'
              } ${topic.taskStatus === 'done' ? 'line-through opacity-60' : ''}`}
            >
              {topic.title || t('topic.blank')}
            </div>
          )}

          {/* Meta badges: tags, link, note, image */}
          {(topic.labels?.length || topic.link || topic.note || topic.image?.dataUrl) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {topic.labels?.map((lbl) => (
                <span
                  key={lbl}
                  className="rounded-md bg-indigo-500/15 px-1.5 py-0.5 text-[10.5px] font-semibold text-indigo-500"
                >
                  #{lbl}
                </span>
              ))}
              {topic.link && (
                <a
                  href={topic.link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1 rounded-md bg-indigo-500/12 px-1.5 py-0.5 text-[10.5px] font-medium text-indigo-600 dark:text-indigo-400"
                >
                  <Link2 className="h-3 w-3" />
                  <span className="max-w-[140px] truncate">
                    {topic.link.siteName || t('mobile.outliner.linkFallback')}
                  </span>
                </a>
              )}
              {topic.note && (
                <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10.5px] font-medium text-amber-600 dark:text-amber-400">
                  <FileText className="h-3 w-3" />
                  <span>{t('mobile.outliner.noteBadge')}</span>
                </span>
              )}
              {topic.image?.dataUrl && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLightboxImage(topic.image!);
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-indigo-500/15 px-1.5 py-0.5 text-[10.5px] font-medium text-indigo-600 dark:text-indigo-300"
                >
                  <ImageIcon className="h-3 w-3" />
                  <span>{t('mobile.outliner.viewImage')}</span>
                </button>
              )}
            </div>
          )}

          {topic.image?.dataUrl && (
            <img
              src={topic.image.dataUrl}
              alt={topic.image.name || topic.title}
              onClick={(e) => {
                e.stopPropagation();
                setLightboxImage(topic.image!);
              }}
              className="mt-2 max-h-36 w-auto max-w-full rounded-xl border border-slate-500/20 object-contain"
            />
          )}
        </div>

        {/* Right Quick Edit + Action Drawer Triggers */}
        <div className="flex shrink-0 items-center gap-0.5">
          {isSelected && !isEditing && (
            <button
              type="button"
              data-mobile-row-edit={topic.id}
              onClick={(e) => {
                e.stopPropagation();
                beginEdit(topic);
              }}
              aria-label={t('mobile.outliner.editTitleAria')}
              className="flex h-7 w-7 items-center justify-center rounded-lg opacity-70 active:bg-slate-500/20"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            data-mobile-row-more={topic.id}
            onClick={(e) => {
              e.stopPropagation();
              selectTopic(topic.id);
              onOpenTopicSheet(topic.id);
            }}
            aria-label={t('mobile.outliner.openMenuAria')}
            className="flex h-7 w-7 items-center justify-center rounded-lg opacity-70 active:bg-slate-500/20"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      data-mobile-outliner
      style={{ backgroundColor: theme.canvasBg }}
      className={`flex min-h-0 flex-1 flex-col overflow-hidden ${
        isDark ? 'text-slate-100' : 'text-slate-800'
      }`}
    >
      {/* Search + Multi-Sheet Strip */}
      <div
        className={`shrink-0 space-y-2 border-b px-3 py-2 ${
          isDark ? 'border-slate-800 bg-slate-900/90' : 'border-slate-200 bg-white/90'
        }`}
      >
        <div
          className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs ${
            isDark ? 'border-slate-700 bg-slate-950' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <Search className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
          <input
            data-mobile-search-input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('mobile.outliner.searchPlaceholder')}
            className="min-w-0 flex-1 bg-transparent outline-none"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} className="p-0.5 opacity-65">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {workbook.sheets.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {workbook.sheets.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => switchSheet(s.id)}
                className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                  s.id === workbook.activeSheetId
                    ? 'bg-indigo-600 text-white'
                    : isDark
                      ? 'bg-slate-800 text-slate-300'
                      : 'bg-slate-100 text-slate-600'
                }`}
              >
                {s.title}
              </button>
            ))}
            <button
              type="button"
              onClick={() => addSheet()}
              aria-label={t('mobile.outliner.addSheetAria')}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-500/15"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Scrollable Outliner Cards */}
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-3">
        {mainRows.map(renderCard)}

        {floatingRows.length > 0 && (
          <div className="pt-3">
            <div className="mb-1.5 px-1 text-[11px] font-bold uppercase tracking-wider opacity-60">
              {t('mobile.outliner.floatingHeader', { count: floatingRows.length })}
            </div>
            <div className="space-y-2">{floatingRows.map(renderCard)}</div>
          </div>
        )}

        {mainRows.length === 0 && floatingRows.length === 0 && (
          <div className="py-10 text-center text-xs opacity-60">{t('mobile.outliner.emptySearch')}</div>
        )}
      </div>
    </div>
  );
};
