import React, { useMemo } from 'react';
import { ChevronDown, ChevronUp, Filter, Search, X } from 'lucide-react';
import type { MindMapTheme } from '../../core/themes';
import { collectSheetTags, getActiveSheet, searchWorkbookMatches } from '../../core/treeOps';
import type { FilterPreset } from '../../core/types';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useWorkbookStore } from '../../store/useWorkbookStore';

interface SearchFilterBarProps {
  theme: MindMapTheme;
}

const PRESETS: { value: FilterPreset; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'has-link', label: '含連結' },
  { value: 'has-video', label: '影片' },
  { value: 'has-task', label: '任務' },
  { value: 'task-todo', label: '未完成' },
  { value: 'has-note', label: '含備註' },
];

export const SearchFilterBar: React.FC<SearchFilterBarProps> = ({ theme }) => {
  const search = useWorkbookStore((s) => s.search);
  const workbook = useWorkbookStore((s) => s.workbook);
  const viewMode = useWorkbookStore((s) => s.viewMode);
  const zenMode = useWorkbookStore((s) => s.zenMode);
  const enableFloatingSearchBar = useSettingsStore((s) => Boolean(s.settings.enableFloatingSearchBar));
  const setSearchQuery = useWorkbookStore((s) => s.setSearchQuery);
  const setFilterPreset = useWorkbookStore((s) => s.setFilterPreset);
  const setTagFilter = useWorkbookStore((s) => s.setTagFilter);
  const stepSearchMatch = useWorkbookStore((s) => s.stepSearchMatch);
  const closeSearch = useWorkbookStore((s) => s.closeSearch);

  const sheet = getActiveSheet(workbook);
  const tags = useMemo(() => collectSheetTags(sheet), [sheet]);

  const matches = useMemo(
    () => searchWorkbookMatches(workbook, search.query, search.preset, search.tagFilter),
    [workbook, search.query, search.preset, search.tagFilter]
  );

  const canShowFloating = enableFloatingSearchBar || viewMode === 'outliner' || zenMode;
  if (!search.open || !canShowFloating) return null;

  const isDark = theme.isDark;
  const activeMatch = matches[search.activeMatchIndex];
  const isFiltering = Boolean(search.query.trim()) || search.preset !== 'all' || Boolean(search.tagFilter);

  return (
    <div
      className={`fixed left-1/2 top-16 z-40 w-[92vw] max-w-xl -translate-x-1/2 rounded-2xl border p-3 shadow-2xl backdrop-blur-md ${
        isDark
          ? 'border-slate-700 bg-slate-900/95 text-slate-100'
          : 'border-slate-200 bg-white/95 text-slate-800'
      }`}
    >
      {/* Top Row: Search input + Match counter + Prev/Next + Close */}
      <div className="flex items-center gap-2">
        <Search className="h-4 w-4 shrink-0 text-indigo-500" />
        <input
          autoFocus
          value={search.query}
          onChange={(e) => setSearchQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              stepSearchMatch(e.shiftKey ? -1 : 1);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              closeSearch();
            }
          }}
          placeholder="跨畫布搜尋主題、連結標題、網址、標籤或備註…"
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:opacity-50"
        />

        {isFiltering && (
          <span className="shrink-0 rounded-md bg-indigo-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-indigo-500">
            {matches.length > 0 ? `${search.activeMatchIndex + 1} / ${matches.length}` : '0 筆'}
          </span>
        )}

        <button
          type="button"
          disabled={matches.length === 0}
          onClick={() => stepSearchMatch(-1)}
          title="上一筆 (Shift+Enter)"
          className="rounded-md p-1 transition hover:bg-slate-500/15 disabled:opacity-30"
        >
          <ChevronUp className="h-4 w-4" />
        </button>

        <button
          type="button"
          disabled={matches.length === 0}
          onClick={() => stepSearchMatch(1)}
          title="下一筆 (Enter)"
          className="rounded-md p-1 transition hover:bg-slate-500/15 disabled:opacity-30"
        >
          <ChevronDown className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={closeSearch}
          title="關閉搜尋 (Esc)"
          className="rounded-md p-1 transition hover:bg-slate-500/15"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Filter Presets & Tag Chips */}
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-400/20 pt-2">
        <Filter className="h-3 w-3 opacity-50" />
        {PRESETS.map((p) => (
          <button
            key={p.value}
            type="button"
            onClick={() => setFilterPreset(p.value)}
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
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

        {tags.length > 0 && (
          <>
            <span className="mx-1 h-3.5 w-px bg-slate-400/30" />
            {tags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setTagFilter(search.tagFilter === tag ? null : tag)}
                className={`rounded-full px-2 py-0.5 text-[11px] font-medium transition ${
                  search.tagFilter === tag
                    ? 'bg-amber-500 text-white'
                    : 'bg-indigo-500/10 text-indigo-500 hover:bg-indigo-500/20'
                }`}
              >
                #{tag}
              </button>
            ))}
          </>
        )}
      </div>

      {activeMatch && workbook.sheets.length > 1 && (
        <div className="mt-1.5 text-[11px] opacity-65">
          目前定位於畫布「{activeMatch.sheetTitle}」→ {activeMatch.title}
        </div>
      )}
    </div>
  );
};
