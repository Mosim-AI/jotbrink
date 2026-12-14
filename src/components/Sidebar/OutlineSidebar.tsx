import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  Circle,
  Clock,
  Copy,
  Eye,
  EyeOff,
  FileText,
  Filter,
  Image as ImageIcon,
  Layers,
  Link2,
  ListTree,
  Lock,
  PanelLeftClose,
  Pencil,
  PenTool,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { resolveSheetInkLayers } from '../../core/inkStrokes';
import type { MindMapTheme } from '../../core/themes';
import {
  collectSheetTags,
  collectWorkbookLabelStats,
  getActiveSheet,
  searchWorkbookMatches,
  topicMatchesFilter,
} from '../../core/treeOps';
import type { FilterPreset, TopicNode } from '../../core/types';
import { useWorkbookStore } from '../../store/useWorkbookStore';

type SidebarTab = 'outline' | 'layers' | 'tags';

interface OutlineSidebarProps {
  theme: MindMapTheme;
}

interface OutlineTreeRow {
  topic: TopicNode;
  depth: number;
  branchColor: string;
  isRoot?: boolean;
  isFloating?: boolean;
  hasChildren: boolean;
  isMatched: boolean;
}

const FILTER_PRESETS: Array<{ value: FilterPreset; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'has-link', label: '連結' },
  { value: 'has-video', label: '影片' },
  { value: 'has-task', label: '任務' },
  { value: 'task-todo', label: '未完成' },
  { value: 'has-note', label: '備註' },
];

/**
 * XMind 風格左側可收合綱要導覽面板（Phase 11.1）：
 * - 預設開啟，與右側檢查器對稱，支援拖曳寬度、一鍵收合（Alt+O）
 * - 內建即時目錄過濾與跨畫布搜尋／條件／標籤篩選（Ctrl+F 預設直接聚焦此處）
 * - 點擊任一項目即平滑置中定位畫布節點，雙擊可直接改名
 */
export const OutlineSidebar: React.FC<OutlineSidebarProps> = ({ theme }) => {
  const workbook = useWorkbookStore((s) => s.workbook);
  const selectedTopicId = useWorkbookStore((s) => s.selectedTopicId);
  const selectedInkLayerId = useWorkbookStore((s) => s.selectedInkLayerId);
  const search = useWorkbookStore((s) => s.search);
  const outlineSidebarOpen = useWorkbookStore((s) => s.outlineSidebarOpen);
  const outlineSearchFocusSeq = useWorkbookStore((s) => s.outlineSearchFocusSeq);

  const setOutlineSidebarOpen = useWorkbookStore((s) => s.setOutlineSidebarOpen);
  const jumpToMatch = useWorkbookStore((s) => s.jumpToMatch);
  const toggleTopicCollapse = useWorkbookStore((s) => s.toggleTopicCollapse);
  const updateTopicTitle = useWorkbookStore((s) => s.updateTopicTitle);
  const cycleTopicTaskStatus = useWorkbookStore((s) => s.cycleTopicTaskStatus);
  const addChild = useWorkbookStore((s) => s.addChild);
  const expandAllTopicsAction = useWorkbookStore((s) => s.expandAllTopicsAction);
  const collapseAllTopicsAction = useWorkbookStore((s) => s.collapseAllTopicsAction);
  const setSearchQuery = useWorkbookStore((s) => s.setSearchQuery);
  const setFilterPreset = useWorkbookStore((s) => s.setFilterPreset);
  const setTagFilter = useWorkbookStore((s) => s.setTagFilter);
  const stepSearchMatch = useWorkbookStore((s) => s.stepSearchMatch);
  const closeSearch = useWorkbookStore((s) => s.closeSearch);

  // Phase 11.2: Ink Layer Manager & Workbook Label Manager actions
  const focusInkLayer = useWorkbookStore((s) => s.focusInkLayer);
  const requestEditInkLayer = useWorkbookStore((s) => s.requestEditInkLayer);
  const renameInkLayer = useWorkbookStore((s) => s.renameInkLayer);
  const toggleInkLayerVisibility = useWorkbookStore((s) => s.toggleInkLayerVisibility);
  const toggleInkLayerLock = useWorkbookStore((s) => s.toggleInkLayerLock);
  const reorderInkLayer = useWorkbookStore((s) => s.reorderInkLayer);
  const duplicateInkLayer = useWorkbookStore((s) => s.duplicateInkLayer);
  const removeInkLayer = useWorkbookStore((s) => s.removeInkLayer);
  const clearAllInkLayers = useWorkbookStore((s) => s.clearAllInkLayers);
  const renameLabelAcrossWorkbook = useWorkbookStore((s) => s.renameLabelAcrossWorkbook);
  const deleteLabelAcrossWorkbook = useWorkbookStore((s) => s.deleteLabelAcrossWorkbook);

  const [activeTab, setActiveTab] = useState<SidebarTab>('outline');
  const [width, setWidth] = useState(264);
  const [resizing, setResizing] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [editingLayerId, setEditingLayerId] = useState<string | null>(null);
  const [layerNameDraft, setLayerNameDraft] = useState('');
  const [tagSearchQuery, setTagSearchQuery] = useState('');
  const [renamingTag, setRenamingTag] = useState<string | null>(null);
  const [renameTagDraft, setRenameTagDraft] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listContainerRef = useRef<HTMLDivElement>(null);

  const sheet = getActiveSheet(workbook);
  const isDark = theme.isDark;
  const tags = useMemo(() => collectSheetTags(sheet), [sheet]);
  const workbookLabelStats = useMemo(() => collectWorkbookLabelStats(workbook), [workbook]);
  const inkLayers = useMemo(
    () => resolveSheetInkLayers(sheet),
    [sheet.inkLayers, sheet.strokes]
  );
  const reversedInkLayers = useMemo(() => [...inkLayers].reverse(), [inkLayers]);

  const filteredLabelStats = useMemo(() => {
    const q = tagSearchQuery.trim().replace(/^#/, '').toLowerCase();
    if (!q) return workbookLabelStats;
    return workbookLabelStats.filter((item) => item.label.toLowerCase().includes(q));
  }, [workbookLabelStats, tagSearchQuery]);

  const isFiltering =
    Boolean(search.query.trim()) || search.preset !== 'all' || Boolean(search.tagFilter);

  const allMatches = useMemo(
    () =>
      isFiltering
        ? searchWorkbookMatches(workbook, search.query, search.preset, search.tagFilter)
        : [],
    [workbook, isFiltering, search.query, search.preset, search.tagFilter]
  );

  const otherSheetMatches = useMemo(
    () => allMatches.filter((m) => m.sheetId !== sheet.id),
    [allMatches, sheet.id]
  );

  // Focus search input whenever Ctrl+F triggers focusOutlineSearch (auto-switch back to Outline tab)
  useEffect(() => {
    if (outlineSidebarOpen && outlineSearchFocusSeq > 0) {
      setActiveTab('outline');
      requestAnimationFrame(() => {
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      });
    }
  }, [outlineSidebarOpen, outlineSearchFocusSeq]);

  // Auto-open filter chips bar when tag or preset filter is applied externally (e.g. clicking a #tag pill)
  useEffect(() => {
    if (search.preset !== 'all' || search.tagFilter) {
      setShowFilters(true);
    }
  }, [search.preset, search.tagFilter]);

  // Build visible hierarchical outline rows (pruned to matching paths when filtering)
  const { mainRows, floatingRows } = useMemo(() => {
    const branchColors = theme.branchColors.length > 0 ? theme.branchColors : ['#6366F1'];

    const matchMemo = new Map<string, boolean>();
    const subtreeHasMatch = (id: string, visited = new Set<string>()): boolean => {
      if (matchMemo.has(id)) return matchMemo.get(id)!;
      if (visited.has(id)) return false;
      visited.add(id);
      const node = sheet.topics[id];
      if (!node) return false;
      const selfOk = topicMatchesFilter(node, search.query, search.preset, search.tagFilter);
      let childOk = false;
      for (const cid of node.childrenIds) {
        if (subtreeHasMatch(cid, visited)) childOk = true;
      }
      const res = selfOk || childOk;
      matchMemo.set(id, res);
      return res;
    };

    const main: OutlineTreeRow[] = [];
    const floating: OutlineTreeRow[] = [];

    const walk = (
      id: string,
      depth: number,
      branchColor: string,
      target: OutlineTreeRow[],
      isRoot = false,
      isFloating = false,
      visited = new Set<string>()
    ) => {
      if (visited.has(id)) return;
      visited.add(id);
      const node = sheet.topics[id];
      if (!node) return;
      if (isFiltering && !isRoot && !subtreeHasMatch(id)) return;

      const isMatched = isFiltering
        ? topicMatchesFilter(node, search.query, search.preset, search.tagFilter)
        : false;
      const validChildren = node.childrenIds.filter((cid) => Boolean(sheet.topics[cid]));
      target.push({
        topic: node,
        depth,
        branchColor,
        isRoot,
        isFloating,
        hasChildren: validChildren.length > 0,
        isMatched,
      });

      if (node.collapsed && !isFiltering) return;
      validChildren.forEach((cid, idx) => {
        const nextColor = isRoot ? branchColors[idx % branchColors.length] : branchColor;
        walk(cid, depth + 1, nextColor, target, false, isFloating, visited);
      });
    };

    walk(sheet.rootTopicId, 0, theme.rootBg, main, true, false);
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
  }, [sheet, theme.branchColors, theme.rootBg, isFiltering, search.query, search.preset, search.tagFilter]);

  // Keep selected item visible in outline viewport
  useEffect(() => {
    if (!outlineSidebarOpen || !selectedTopicId) return;
    const container = listContainerRef.current;
    if (!container) return;
    const rowEl = container.querySelector<HTMLElement>(
      `[data-outline-sidebar-item="${CSS.escape(selectedTopicId)}"]`
    );
    if (rowEl) {
      rowEl.scrollIntoView({ block: 'nearest' });
    }
  }, [outlineSidebarOpen, selectedTopicId]);

  if (!outlineSidebarOpen) return null;

  const handleResizeMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setResizing(true);
    const startX = e.clientX;
    const startW = width;
    const onMove = (ev: MouseEvent) => {
      setWidth(Math.max(196, Math.min(420, startW + (ev.clientX - startX))));
    };
    const onUp = () => {
      setResizing(false);
      window.removeEventListener('mousemove', onMove, true);
      window.removeEventListener('mouseup', onUp, true);
      window.removeEventListener('blur', onUp);
    };
    window.addEventListener('mousemove', onMove, true);
    window.addEventListener('mouseup', onUp, true);
    window.addEventListener('blur', onUp);
  };

  const commitInlineEdit = (id: string) => {
    const trimmed = editDraft.trim();
    if (trimmed) {
      updateTopicTitle(id, trimmed, true);
    }
    setEditingId(null);
  };

  const commitLayerRename = (layerId: string) => {
    const trimmed = layerNameDraft.trim();
    if (trimmed) {
      renameInkLayer(layerId, trimmed);
    }
    setEditingLayerId(null);
  };

  const commitWorkbookTagRename = (oldLabel: string) => {
    const normalized = renameTagDraft.trim().replace(/^#/, '');
    if (normalized && normalized !== oldLabel) {
      renameLabelAcrossWorkbook(oldLabel, normalized);
    }
    setRenamingTag(null);
    setRenameTagDraft('');
  };

  const surfaceCls = isDark
    ? 'border-slate-800 mf-surface-glass text-slate-100'
    : 'border-slate-200/90 mf-surface-glass text-slate-800';

  const topicCount = Object.keys(sheet.topics).length;

  const renderRow = (row: OutlineTreeRow) => {
    const { topic, depth, branchColor, isRoot, hasChildren, isMatched } = row;
    const isSelected = selectedTopicId === topic.id;
    const isEditing = editingId === topic.id;

    return (
      <div
        key={topic.id}
        data-outline-sidebar-item={topic.id}
        style={{ paddingLeft: `${8 + Math.min(depth, 7) * 14}px` }}
        onClick={() => jumpToMatch(sheet.id, topic.id)}
        onDoubleClick={(e) => {
          e.stopPropagation();
          setEditingId(topic.id);
          setEditDraft(topic.title);
        }}
        className={`group flex cursor-pointer items-center gap-1 rounded-lg py-1 pr-2 text-xs transition ${
          isSelected
            ? isDark
              ? 'bg-indigo-600/25 text-indigo-200 font-semibold'
              : 'bg-indigo-50 text-indigo-700 font-semibold'
            : isMatched
              ? isDark
                ? 'bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                : 'bg-amber-50 text-amber-900 hover:bg-amber-100/80'
              : isDark
                ? 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950'
        }`}
      >
        {/* Expand / Collapse Toggle */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (hasChildren) toggleTopicCollapse(topic.id);
          }}
          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded transition ${
            hasChildren
              ? 'opacity-65 hover:bg-slate-500/20 hover:opacity-100'
              : 'pointer-events-none opacity-0'
          }`}
          title={topic.collapsed ? '展開分支' : '收合分支'}
        >
          {topic.collapsed ? (
            <ChevronRight className="h-3 w-3" />
          ) : (
            <ChevronDown className="h-3 w-3" />
          )}
        </button>

        {/* Task checkbox or Branch Color Dot */}
        {topic.taskStatus && topic.taskStatus !== 'none' ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              cycleTopicTaskStatus(topic.id);
            }}
            title="點擊切換任務狀態"
            className="shrink-0 transition hover:scale-110"
          >
            {topic.taskStatus === 'done' ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
            ) : topic.taskStatus === 'in-progress' ? (
              <Clock className="h-3.5 w-3.5 text-amber-500" />
            ) : (
              <Circle className="h-3.5 w-3.5 text-slate-400" />
            )}
          </button>
        ) : (
          <span
            className={`shrink-0 rounded-full ${isRoot ? 'h-2.5 w-2.5' : 'h-1.5 w-1.5'}`}
            style={{ backgroundColor: branchColor }}
          />
        )}

        {/* Title or Inline Rename Input */}
        {isEditing ? (
          <input
            autoFocus
            value={editDraft}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setEditDraft(e.target.value)}
            onBlur={() => commitInlineEdit(topic.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitInlineEdit(topic.id);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setEditingId(null);
              }
            }}
            className={`min-w-0 flex-1 rounded border border-indigo-500 px-1 py-0.5 text-xs outline-none ${
              isDark ? 'bg-slate-950 text-white' : 'bg-white text-slate-900'
            }`}
          />
        ) : (
          <span
            className={`min-w-0 flex-1 truncate ${
              isRoot ? 'font-bold' : ''
            } ${topic.taskStatus === 'done' ? 'line-through opacity-60' : ''}`}
            title={topic.title}
          >
            {topic.title || '空白主題'}
          </span>
        )}

        {/* Compact Indicator Icons */}
        <div className="flex shrink-0 items-center gap-1 opacity-55">
          {topic.link && <Link2 className="h-3 w-3 text-sky-500" />}
          {topic.image && <ImageIcon className="h-3 w-3 text-violet-500" />}
          {topic.note && <FileText className="h-3 w-3 text-amber-500" />}
          {topic.collapsed && hasChildren && (
            <span className="rounded bg-slate-500/20 px-1 font-mono text-[9.5px] font-bold">
              {topic.childrenIds.length}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <aside
      data-outline-sidebar
      style={{ width }}
      className={`relative z-30 flex h-full shrink-0 flex-col border-r backdrop-blur-md ${surfaceCls} ${
        resizing ? 'select-none' : ''
      }`}
    >
      {/* Top 3-Tab Switcher Header (綱要 | 圖層 | 標籤) */}
      <div className="flex shrink-0 items-center justify-between gap-1.5 border-b border-slate-500/15 px-2 py-2">
        <div
          className={`flex min-w-0 flex-1 items-center rounded-xl p-0.5 text-[11px] font-semibold ${
            isDark ? 'bg-slate-800/90' : 'bg-slate-100/95'
          }`}
        >
          <button
            type="button"
            data-sidebar-tab="outline"
            onClick={() => setActiveTab('outline')}
            title="心智圖階層綱要與搜尋篩選"
            className={`flex flex-1 items-center justify-center gap-1 rounded-lg px-1.5 py-1 transition ${
              activeTab === 'outline'
                ? isDark
                  ? 'bg-slate-950 text-indigo-400 shadow-xs'
                  : 'bg-white text-indigo-600 shadow-xs'
                : 'opacity-70 hover:opacity-100'
            }`}
          >
            <ListTree className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">綱要</span>
          </button>

          <button
            type="button"
            data-sidebar-tab="layers"
            onClick={() => setActiveTab('layers')}
            title="畫布塗鴉圖層管理（顯隱、鎖定、順序、改名、編輯）"
            className={`flex flex-1 items-center justify-center gap-1 rounded-lg px-1.5 py-1 transition ${
              activeTab === 'layers'
                ? isDark
                  ? 'bg-slate-950 text-indigo-400 shadow-xs'
                  : 'bg-white text-indigo-600 shadow-xs'
                : 'opacity-70 hover:opacity-100'
            }`}
          >
            <Layers className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">圖層</span>
            {inkLayers.length > 0 && (
              <span
                data-sidebar-layers-count
                className={`rounded-full px-1 font-mono text-[9.5px] font-bold ${
                  activeTab === 'layers'
                    ? 'bg-indigo-500/15 text-indigo-500'
                    : isDark
                      ? 'bg-slate-700 text-slate-300'
                      : 'bg-slate-200 text-slate-600'
                }`}
              >
                {inkLayers.length}
              </span>
            )}
          </button>

          <button
            type="button"
            data-sidebar-tab="tags"
            onClick={() => setActiveTab('tags')}
            title="全檔標籤管理（篩選、全檔同步更名、合併與移除）"
            className={`flex flex-1 items-center justify-center gap-1 rounded-lg px-1.5 py-1 transition ${
              activeTab === 'tags'
                ? isDark
                  ? 'bg-slate-950 text-indigo-400 shadow-xs'
                  : 'bg-white text-indigo-600 shadow-xs'
                : 'opacity-70 hover:opacity-100'
            }`}
          >
            <Tag className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">標籤</span>
            {workbookLabelStats.length > 0 && (
              <span
                data-sidebar-tags-count
                className={`rounded-full px-1 font-mono text-[9.5px] font-bold ${
                  activeTab === 'tags'
                    ? 'bg-indigo-500/15 text-indigo-500'
                    : isDark
                      ? 'bg-slate-700 text-slate-300'
                      : 'bg-slate-200 text-slate-600'
                }`}
              >
                {workbookLabelStats.length}
              </span>
            )}
          </button>
        </div>

        <button
          type="button"
          data-outline-close-btn
          onClick={() => setOutlineSidebarOpen(false)}
          title="收合左側導覽面板 (Alt+O)"
          className="shrink-0 rounded-md p-1 opacity-65 transition hover:bg-slate-500/15 hover:opacity-100"
        >
          <PanelLeftClose className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* ==================== TAB 1: OUTLINE ==================== */}
      {activeTab === 'outline' && (
        <>
          {/* Compact Outline Sub-Bar (Topic count + Expand/Collapse all) */}
          <div className="flex shrink-0 items-center justify-between border-b border-slate-500/10 px-3 py-1 text-[10.5px]">
            <span className="opacity-65">
              本畫布共 <strong className="font-mono">{topicCount}</strong> 個主題
            </span>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={expandAllTopicsAction}
                title="全部展開 (Alt+Shift+E)"
                className="rounded-md p-1 opacity-65 transition hover:bg-slate-500/15 hover:opacity-100"
              >
                <ChevronsUpDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={collapseAllTopicsAction}
                title="全部收合 (Alt+Shift+C)"
                className="rounded-md p-1 opacity-65 transition hover:bg-slate-500/15 hover:opacity-100"
              >
                <ChevronsDownUp className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Integrated Instant Search & Filter Bar (shared with useWorkbookStore.search!) */}
          <div className="shrink-0 border-b border-slate-500/15 px-2.5 py-2">
            <div
              className={`flex items-center gap-1.5 rounded-xl border px-2 py-1 text-xs transition ${
                isFiltering
                  ? 'border-indigo-500/70 bg-indigo-500/5'
                  : isDark
                    ? 'border-slate-700/80 bg-slate-950/60 focus-within:border-indigo-500'
                    : 'border-slate-200 bg-slate-50 focus-within:border-indigo-500 focus-within:bg-white'
              }`}
            >
              <Search className="h-3.5 w-3.5 shrink-0 text-indigo-500 opacity-85" />
              <input
                ref={searchInputRef}
                data-outline-search-input
                value={search.query}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    stepSearchMatch(e.shiftKey ? -1 : 1);
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    closeSearch();
                    searchInputRef.current?.blur();
                  }
                }}
                placeholder="篩選綱要或跨畫布搜尋…"
                className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:opacity-55"
              />

              {isFiltering && (
                <div className="flex shrink-0 items-center gap-0.5">
                  <span
                    data-outline-match-count
                    className="rounded bg-indigo-500/15 px-1 font-mono text-[10px] font-bold text-indigo-500"
                  >
                    {allMatches.length > 0 ? `${search.activeMatchIndex + 1}/${allMatches.length}` : '0'}
                  </span>
                  {allMatches.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => stepSearchMatch(-1)}
                        title="上一筆 (Shift+Enter)"
                        className="rounded p-0.5 hover:bg-slate-500/15"
                      >
                        <ChevronUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => stepSearchMatch(1)}
                        title="下一筆 (Enter)"
                        className="rounded p-0.5 hover:bg-slate-500/15"
                      >
                        <ChevronDown className="h-3 w-3" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    data-outline-clear-filter
                    onClick={closeSearch}
                    title="清除篩選 (Esc)"
                    className="rounded p-0.5 opacity-70 hover:bg-slate-500/15 hover:opacity-100"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}

              <button
                type="button"
                data-outline-toggle-filters
                onClick={() => setShowFilters((v) => !v)}
                title="展開條件與標籤篩選"
                className={`rounded-md p-1 transition ${
                  showFilters || search.preset !== 'all' || search.tagFilter
                    ? 'bg-indigo-500/20 text-indigo-500'
                    : 'opacity-60 hover:bg-slate-500/15 hover:opacity-100'
                }`}
              >
                <Filter className="h-3 w-3" />
              </button>
            </div>

            {/* Collapsible Condition & Tag Filter Chips */}
            {showFilters && (
              <div className="mt-2 flex flex-wrap items-center gap-1">
                {FILTER_PRESETS.map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    data-outline-preset={p.value}
                    onClick={() => setFilterPreset(p.value)}
                    className={`rounded-full px-2 py-0.5 text-[10.5px] font-medium transition ${
                      search.preset === p.value
                        ? 'bg-indigo-600 text-white'
                        : isDark
                          ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
                {tags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    data-outline-tag={tag}
                    onClick={() => setTagFilter(search.tagFilter === tag ? null : tag)}
                    className={`rounded-full px-2 py-0.5 text-[10.5px] font-medium transition ${
                      search.tagFilter === tag
                        ? 'bg-amber-500 text-white'
                        : 'bg-indigo-500/10 text-indigo-500 hover:bg-indigo-500/20'
                    }`}
                  >
                    #{tag}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Tree Navigation Body */}
          <div
            ref={listContainerRef}
            className="min-h-0 flex-1 overflow-y-auto px-1.5 py-2"
          >
            <div className="space-y-0.5">{mainRows.map(renderRow)}</div>

            {floatingRows.length > 0 && (
              <div className="mt-3 border-t border-slate-500/15 pt-2">
                <div className="mb-1 px-2 text-[10px] font-bold uppercase tracking-wider opacity-55">
                  自由主題 ({floatingRows.length})
                </div>
                <div className="space-y-0.5">{floatingRows.map(renderRow)}</div>
              </div>
            )}

            {/* Cross-Sheet Search Results (when workbook has multiple sheets) */}
            {otherSheetMatches.length > 0 && (
              <div className="mt-3 border-t border-slate-500/15 pt-2">
                <div className="mb-1 px-2 text-[10px] font-bold opacity-65">
                  其他畫布符合項目 ({otherSheetMatches.length})
                </div>
                <div className="space-y-0.5">
                  {otherSheetMatches.slice(0, 12).map((m) => (
                    <button
                      key={`${m.sheetId}-${m.topicId}`}
                      type="button"
                      onClick={() => jumpToMatch(m.sheetId, m.topicId)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-[11px] transition ${
                        isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                      }`}
                    >
                      <span className="truncate font-medium">{m.title}</span>
                      <span className="shrink-0 rounded bg-indigo-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-indigo-500">
                        {m.sheetTitle}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {isFiltering && allMatches.length === 0 && (
              <div className="px-3 py-6 text-center text-xs opacity-55">
                找不到符合條件的節點
              </div>
            )}
          </div>

          {/* Compact Outline Footer */}
          <div className="flex shrink-0 items-center justify-between border-t border-slate-500/15 px-2.5 py-1.5 text-[10.5px]">
            <button
              type="button"
              data-outline-add-child
              onClick={() => addChild(selectedTopicId ?? sheet.rootTopicId, true)}
              className="flex items-center gap-1 rounded-lg px-2 py-1 font-semibold text-indigo-500 transition hover:bg-indigo-500/15"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>新增子節點</span>
            </button>
            <span className="opacity-50">Ctrl+F · Alt+O</span>
          </div>
        </>
      )}

      {/* ==================== TAB 2: INK LAYERS ==================== */}
      {activeTab === 'layers' && (
        <>
          <div className="flex shrink-0 items-center justify-between border-b border-slate-500/15 px-2.5 py-2 text-[11px]">
            <span className="font-semibold opacity-75">
              塗鴉圖層 ({inkLayers.length})
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                data-layers-new-btn
                onClick={() => requestEditInkLayer('__new__')}
                title="開啟塗鴉模式繪製新圖層 (Ctrl+Shift+D)"
                className="flex items-center gap-1 rounded-lg bg-indigo-600 px-2 py-1 text-[10.5px] font-semibold text-white transition hover:bg-indigo-500"
              >
                <Plus className="h-3 w-3" />
                <span>新增圖層</span>
              </button>
              {inkLayers.length > 0 && (
                <button
                  type="button"
                  data-layers-clear-all
                  onClick={clearAllInkLayers}
                  title="清空本畫布所有塗鴉圖層（可 Ctrl+Z 復原）"
                  className="rounded-lg p-1 text-rose-500 transition hover:bg-rose-500/15"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div data-layers-list className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
            {reversedInkLayers.length === 0 ? (
              <div
                className={`rounded-xl border border-dashed p-4 text-center ${
                  isDark ? 'border-slate-700/80 bg-slate-950/40' : 'border-slate-200 bg-slate-50/70'
                }`}
              >
                <Layers className="mx-auto mb-2 h-6 w-6 text-indigo-500 opacity-75" />
                <p className="text-xs font-semibold">尚無塗鴉圖層</p>
                <p className="mt-1 text-[11px] leading-relaxed opacity-65">
                  按 <kbd className="rounded bg-slate-500/15 px-1 font-mono text-[10px]">Ctrl+Shift+D</kbd> 開始塗鴉，畫完按{' '}
                  <kbd className="rounded bg-slate-500/15 px-1 font-mono text-[10px]">Esc</kbd> 即自動打包成可獨立移動、旋轉、顯隱與鎖定的圖層。
                </p>
                <button
                  type="button"
                  data-layers-empty-start-btn
                  onClick={() => requestEditInkLayer('__new__')}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-xs transition hover:bg-indigo-500"
                >
                  <PenTool className="h-3.5 w-3.5" />
                  <span>開始塗鴉</span>
                </button>
              </div>
            ) : (
              <div className="space-y-1.5">
                {reversedInkLayers.map((layer, revIdx) => {
                  const isSelected = selectedInkLayerId === layer.id;
                  const isHidden = layer.visible === false;
                  const isLocked = Boolean(layer.locked);
                  const isEditingName = editingLayerId === layer.id;
                  const previewColor = layer.strokes[0]?.color ?? '#EF4444';
                  const canMoveUp = revIdx > 0;
                  const canMoveDown = revIdx < reversedInkLayers.length - 1;

                  return (
                    <div
                      key={layer.id}
                      data-layer-item={layer.id}
                      data-layer-selected={isSelected ? 'true' : undefined}
                      onClick={() => focusInkLayer(layer.id)}
                      className={`cursor-pointer rounded-xl border p-2 text-xs transition ${
                        isSelected
                          ? isDark
                            ? 'border-indigo-500/70 bg-indigo-500/15'
                            : 'border-indigo-400 bg-indigo-50/90'
                          : isDark
                            ? 'border-slate-800 bg-slate-950/40 hover:border-slate-700 hover:bg-slate-800/60'
                            : 'border-slate-200/80 bg-white hover:border-slate-300 hover:bg-slate-50'
                      } ${isHidden ? 'opacity-55' : ''}`}
                    >
                      {/* Row 1: Swatch + Layer Name + Badges */}
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full border border-slate-500/30"
                          style={{ backgroundColor: previewColor }}
                        />

                        {isEditingName ? (
                          <input
                            autoFocus
                            data-layer-rename-input={layer.id}
                            value={layerNameDraft}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setLayerNameDraft(e.target.value)}
                            onBlur={() => commitLayerRename(layer.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitLayerRename(layer.id);
                              } else if (e.key === 'Escape') {
                                e.preventDefault();
                                setEditingLayerId(null);
                              }
                            }}
                            className={`min-w-0 flex-1 rounded border border-indigo-500 px-1.5 py-0.5 text-xs outline-none ${
                              isDark ? 'bg-slate-950 text-white' : 'bg-white text-slate-900'
                            }`}
                          />
                        ) : (
                          <span
                            data-layer-name={layer.id}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              setEditingLayerId(layer.id);
                              setLayerNameDraft(layer.name || '塗鴉圖層');
                            }}
                            title="點擊定位畫布 · 雙擊重新命名"
                            className="min-w-0 flex-1 truncate font-semibold"
                          >
                            {layer.name || '塗鴉圖層'}
                          </span>
                        )}

                        {Math.abs(layer.rotation) > 0.5 && (
                          <span className="shrink-0 rounded bg-amber-500/15 px-1 font-mono text-[9.5px] font-semibold text-amber-500">
                            {Math.round(layer.rotation)}°
                          </span>
                        )}
                        <span
                          className={`shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[9.5px] font-semibold ${
                            isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {layer.strokes.length} 筆
                        </span>
                      </div>

                      {/* Row 2: Compact Action Strip (Visibility, Lock, Z-Order, Rename, Edit, Dup, Delete) */}
                      <div
                        className="mt-1.5 flex items-center justify-between gap-0.5 border-t border-slate-500/10 pt-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            data-layer-toggle-vis={layer.id}
                            onClick={() => toggleInkLayerVisibility(layer.id)}
                            title={isHidden ? '顯示此圖層' : '隱藏此圖層'}
                            className={`rounded-md p-1 transition ${
                              isHidden
                                ? 'bg-slate-500/20 text-slate-400'
                                : 'opacity-70 hover:bg-slate-500/15 hover:opacity-100'
                            }`}
                          >
                            {isHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </button>

                          <button
                            type="button"
                            data-layer-toggle-lock={layer.id}
                            onClick={() => toggleInkLayerLock(layer.id)}
                            title={isLocked ? '解除鎖定' : '鎖定圖層（點擊將穿透至下方節點）'}
                            className={`rounded-md p-1 transition ${
                              isLocked
                                ? 'bg-amber-500/20 text-amber-500'
                                : 'opacity-70 hover:bg-slate-500/15 hover:opacity-100'
                            }`}
                          >
                            {isLocked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                          </button>

                          <button
                            type="button"
                            data-layer-move-up={layer.id}
                            disabled={!canMoveUp}
                            onClick={() => reorderInkLayer(layer.id, 'up')}
                            title="上移一層（顯示於更上方）"
                            className="rounded-md p-1 opacity-70 transition hover:bg-slate-500/15 hover:opacity-100 disabled:pointer-events-none disabled:opacity-25"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            data-layer-move-down={layer.id}
                            disabled={!canMoveDown}
                            onClick={() => reorderInkLayer(layer.id, 'down')}
                            title="下移一層"
                            className="rounded-md p-1 opacity-70 transition hover:bg-slate-500/15 hover:opacity-100 disabled:pointer-events-none disabled:opacity-25"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            data-layer-rename-btn={layer.id}
                            onClick={() => {
                              setEditingLayerId(layer.id);
                              setLayerNameDraft(layer.name || '塗鴉圖層');
                            }}
                            title="重新命名圖層"
                            className="rounded-md p-1 opacity-70 transition hover:bg-slate-500/15 hover:opacity-100"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            data-layer-edit={layer.id}
                            disabled={isLocked}
                            onClick={() => requestEditInkLayer(layer.id)}
                            title={isLocked ? '請先解鎖後再補畫' : '進入塗鴉模式補畫或擦除此圖層'}
                            className="rounded-md p-1 text-indigo-500 opacity-85 transition hover:bg-indigo-500/15 hover:opacity-100 disabled:pointer-events-none disabled:opacity-25"
                          >
                            <PenTool className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            data-layer-dup={layer.id}
                            onClick={() => duplicateInkLayer(layer.id)}
                            title="複製圖層"
                            className="rounded-md p-1 opacity-70 transition hover:bg-slate-500/15 hover:opacity-100"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            data-layer-del={layer.id}
                            onClick={() => removeInkLayer(layer.id)}
                            title="刪除圖層（可 Ctrl+Z 復原）"
                            className="rounded-md p-1 text-rose-500 opacity-75 transition hover:bg-rose-500/15 hover:opacity-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center justify-between border-t border-slate-500/15 px-2.5 py-1.5 text-[10px]">
            {inkLayers.length > 0 ? (
              <button
                type="button"
                data-layers-ai-organize-btn
                onClick={() =>
                  window.dispatchEvent(
                    new CustomEvent('jotbrink:open-agent', {
                      detail: { task: 'organize-to-new-file' },
                    })
                  )
                }
                className="flex items-center gap-1 rounded-lg bg-indigo-500/15 px-2 py-1 text-[10.5px] font-semibold text-indigo-500 transition hover:bg-indigo-500/25"
              >
                <Sparkles className="h-3 w-3" />
                <span>交給 AI 整理新檔</span>
              </button>
            ) : (
              <span className="opacity-60">點擊定位 · 雙擊改名</span>
            )}
            <span className="opacity-55">支援群組預留</span>
          </div>
        </>
      )}

      {/* ==================== TAB 3: WORKBOOK LABELS ==================== */}
      {activeTab === 'tags' && (
        <>
          <div className="shrink-0 space-y-1.5 border-b border-slate-500/15 px-2.5 py-2">
            <div
              className={`flex items-center gap-1.5 rounded-xl border px-2 py-1 text-xs transition ${
                isDark
                  ? 'border-slate-700/80 bg-slate-950/60 focus-within:border-indigo-500'
                  : 'border-slate-200 bg-slate-50 focus-within:border-indigo-500 focus-within:bg-white'
              }`}
            >
              <Search className="h-3.5 w-3.5 shrink-0 text-indigo-500 opacity-85" />
              <input
                data-tags-search-input
                value={tagSearchQuery}
                onChange={(e) => setTagSearchQuery(e.target.value)}
                placeholder="搜尋標籤名稱…"
                className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:opacity-55"
              />
              {tagSearchQuery && (
                <button
                  type="button"
                  onClick={() => setTagSearchQuery('')}
                  className="rounded p-0.5 opacity-65 hover:bg-slate-500/15 hover:opacity-100"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            <div className="flex items-center justify-between text-[10.5px]">
              <span className="opacity-65">
                全檔共 <strong className="font-mono">{workbookLabelStats.length}</strong> 種標籤
              </span>
              {search.tagFilter && (
                <button
                  type="button"
                  data-tags-clear-active-filter
                  onClick={() => setTagFilter(null)}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-500 transition hover:bg-amber-500/25"
                >
                  <span>篩選中 #{search.tagFilter}</span>
                  <X className="h-2.5 w-2.5" />
                </button>
              )}
            </div>
          </div>

          <div data-tags-list className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
            {workbookLabelStats.length === 0 ? (
              <div
                className={`rounded-xl border border-dashed p-4 text-center ${
                  isDark ? 'border-slate-700/80 bg-slate-950/40' : 'border-slate-200 bg-slate-50/70'
                }`}
              >
                <Tag className="mx-auto mb-2 h-6 w-6 text-indigo-500 opacity-75" />
                <p className="text-xs font-semibold">尚無任何標籤</p>
                <p className="mt-1 text-[11px] leading-relaxed opacity-65">
                  在右側檢查器替節點加上標籤後，即可在此統一篩選、全檔同步更名（如將拼錯的{' '}
                  <code className="rounded bg-slate-500/15 px-1">#fee</code> 一次修正為{' '}
                  <code className="rounded bg-slate-500/15 px-1">#free</code>）或合併去重。
                </p>
              </div>
            ) : filteredLabelStats.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs opacity-55">
                找不到包含「{tagSearchQuery}」的標籤
              </div>
            ) : (
              <div className="space-y-1.5">
                {filteredLabelStats.map((stat) => {
                  const isActiveFilter = search.tagFilter === stat.label;
                  const isRenaming = renamingTag === stat.label;
                  const normalizedDraft = renameTagDraft.trim().replace(/^#/, '');
                  const willMerge =
                    isRenaming &&
                    Boolean(normalizedDraft) &&
                    normalizedDraft !== stat.label &&
                    workbookLabelStats.some((other) => other.label === normalizedDraft);

                  return (
                    <div
                      key={stat.label}
                      data-tag-manager-item={stat.label}
                      className={`rounded-xl border p-2 text-xs transition ${
                        isActiveFilter
                          ? isDark
                            ? 'border-amber-500/70 bg-amber-500/15'
                            : 'border-amber-400 bg-amber-50'
                          : isDark
                            ? 'border-slate-800 bg-slate-950/40 hover:border-slate-700'
                            : 'border-slate-200/80 bg-white hover:border-slate-300'
                      }`}
                    >
                      {isRenaming ? (
                        <form
                          data-tag-rename-form={stat.label}
                          onSubmit={(e) => {
                            e.preventDefault();
                            commitWorkbookTagRename(stat.label);
                          }}
                          className="space-y-1.5"
                        >
                          <div className="flex items-center gap-1">
                            <span className="font-mono text-xs font-bold text-indigo-500">#</span>
                            <input
                              autoFocus
                              data-tag-rename-input
                              value={renameTagDraft}
                              onChange={(e) => setRenameTagDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  e.preventDefault();
                                  setRenamingTag(null);
                                  setRenameTagDraft('');
                                }
                              }}
                              className={`min-w-0 flex-1 rounded-md border border-indigo-500 px-1.5 py-0.5 text-xs outline-none ${
                                isDark ? 'bg-slate-950 text-white' : 'bg-white text-slate-900'
                              }`}
                            />
                            <button
                              type="submit"
                              data-tag-rename-confirm
                              title="確認全檔同步更名"
                              className="rounded-md bg-indigo-600 p-1 text-white transition hover:bg-indigo-500"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              data-tag-rename-cancel
                              onClick={() => {
                                setRenamingTag(null);
                                setRenameTagDraft('');
                              }}
                              title="取消 (Esc)"
                              className="rounded-md p-1 opacity-70 transition hover:bg-slate-500/15 hover:opacity-100"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <p
                            className={`text-[10px] leading-snug ${
                              willMerge ? 'font-semibold text-amber-500' : 'opacity-65'
                            }`}
                          >
                            {willMerge
                              ? `⚠ #${normalizedDraft} 已存在，確認後將自動合併去重（影響 ${stat.totalCount} 個節點）`
                              : `將同步更新全檔 ${stat.totalCount} 個節點（可 Ctrl+Z 復原）`}
                          </p>
                        </form>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            data-tag-filter-btn={stat.label}
                            onClick={() => {
                              if (isActiveFilter) {
                                setTagFilter(null);
                              } else {
                                setTagFilter(stat.label);
                                jumpToMatch(stat.sampleSheetId, stat.sampleTopicId);
                              }
                            }}
                            title={`點擊篩選並跳轉（全檔 ${stat.totalCount} 個節點，本畫布 ${stat.activeSheetCount} 個）`}
                            className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                          >
                            <span
                              className={`truncate font-semibold ${
                                isActiveFilter ? 'text-amber-600 dark:text-amber-300' : 'text-indigo-500'
                              }`}
                            >
                              #{stat.label}
                            </span>
                            <span
                              data-tag-count={stat.label}
                              className={`shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                isActiveFilter
                                  ? 'bg-amber-500 text-white'
                                  : isDark
                                    ? 'bg-slate-800 text-slate-300'
                                    : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {stat.totalCount}
                            </span>
                          </button>

                          <button
                            type="button"
                            data-tag-rename-btn={stat.label}
                            onClick={() => {
                              setRenamingTag(stat.label);
                              setRenameTagDraft(stat.label);
                            }}
                            title={`全檔同步更名或合併 #${stat.label}（影響 ${stat.totalCount} 個節點）`}
                            className="shrink-0 rounded-md p-1 opacity-70 transition hover:bg-indigo-500/15 hover:text-indigo-500 hover:opacity-100"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            data-tag-delete-btn={stat.label}
                            onClick={() => deleteLabelAcrossWorkbook(stat.label)}
                            title={`從全檔 ${stat.totalCount} 個節點移除 #${stat.label}（可 Ctrl+Z 復原）`}
                            className="shrink-0 rounded-md p-1 text-rose-500 opacity-70 transition hover:bg-rose-500/15 hover:opacity-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center justify-between border-t border-slate-500/15 px-2.5 py-1.5 text-[10px] opacity-60">
            <span>全檔同步更名 · 合併去重</span>
            <span>Ctrl+Z 可復原</span>
          </div>
        </>
      )}

      {/* Draggable Right Edge Resize Handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        onMouseDown={handleResizeMouseDown}
        title="左右拖曳調整綱要側邊欄寬度"
        className={`absolute -right-1 top-0 z-20 h-full w-2 cursor-col-resize transition ${
          resizing ? 'bg-indigo-500/60' : 'hover:bg-indigo-500/35'
        }`}
      />
    </aside>
  );
};
