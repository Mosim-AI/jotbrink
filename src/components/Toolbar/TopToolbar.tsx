import React, { useEffect, useRef, useState } from 'react';
import {
  AlignLeft,
  ArrowLeftRight,
  Bot,
  Check,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Command,
  Download,
  Focus,
  FolderOpen,
  GitBranch,
  History,
  LayoutTemplate,
  Link2,
  ListTree,
  Maximize,
  Network,
  Palette,
  PanelLeft,
  PanelRight,
  PenTool,
  Pencil,
  Plus,
  Presentation,
  Redo2,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Table2,
  Undo2,
} from 'lucide-react';
import { LINK_DISPLAY_MODE_LABELS } from '../../core/linkDisplay';
import { BUILTIN_THEMES } from '../../core/themes';
import { getActiveSheet, hasAnyCollapsedTopic, isLogicStructure } from '../../core/treeOps';
import type { LinkDisplayMode, ThumbnailSize } from '../../core/types';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useCustomThemes, useUiChromeTheme } from '../../store/useTheme';
import { useWorkbookStore } from '../../store/useWorkbookStore';

interface TopToolbarProps {
  agentOpen: boolean;
  onToggleAgent: () => void;
  historyOpen: boolean;
  onToggleHistory: () => void;
  onStartPitch: () => void;
  onOpenFiles: () => void;
  onOpenTemplates: () => void;
  onOpenSettings: () => void;
  onOpenCustomTheme: (editThemeId?: string | null) => void;
  onOpenInsertLink: () => void;
  onOpenExport: () => void;
}

export const TopToolbar: React.FC<TopToolbarProps> = ({
  agentOpen,
  onToggleAgent,
  historyOpen,
  onToggleHistory,
  onStartPitch,
  onOpenFiles,
  onOpenTemplates,
  onOpenSettings,
  onOpenCustomTheme,
  onOpenInsertLink,
  onOpenExport,
}) => {
  const workbook = useWorkbookStore((s) => s.workbook);
  const viewMode = useWorkbookStore((s) => s.viewMode);
  const selectedTopicId = useWorkbookStore((s) => s.selectedTopicId);
  const focusedTopicId = useWorkbookStore((s) => s.focusedTopicId);
  const inspectorOpen = useWorkbookStore((s) => s.inspectorOpen);
  const outlineSidebarOpen = useWorkbookStore((s) => s.outlineSidebarOpen);
  const searchOpen = useWorkbookStore((s) => s.search.open);
  const saveStatus = useWorkbookStore((s) => s.saveStatus);
  const pastLen = useWorkbookStore((s) => s.past.length);
  const futureLen = useWorkbookStore((s) => s.future.length);
  const renameWorkbook = useWorkbookStore((s) => s.renameWorkbook);
  const setStructure = useWorkbookStore((s) => s.setStructure);
  const toggleLogicDirection = useWorkbookStore((s) => s.toggleLogicDirection);
  const setViewMode = useWorkbookStore((s) => s.setViewMode);
  const toggleInspector = useWorkbookStore((s) => s.toggleInspector);
  const toggleOutlineSidebar = useWorkbookStore((s) => s.toggleOutlineSidebar);
  const toggleZenMode = useWorkbookStore((s) => s.toggleZenMode);
  const drillDownTopic = useWorkbookStore((s) => s.drillDownTopic);
  const exitDrillDown = useWorkbookStore((s) => s.exitDrillDown);
  const setCommandPaletteOpen = useWorkbookStore((s) => s.setCommandPaletteOpen);
  const openSearch = useWorkbookStore((s) => s.openSearch);
  const closeSearch = useWorkbookStore((s) => s.closeSearch);
  const setTheme = useWorkbookStore((s) => s.setTheme);
  const toggleHandDrawn = useWorkbookStore((s) => s.toggleHandDrawn);
  const setWorkbookLinkDisplayMode = useWorkbookStore((s) => s.setWorkbookLinkDisplayMode);
  const setWorkbookThumbnailSize = useWorkbookStore((s) => s.setWorkbookThumbnailSize);
  const refreshAllLinksInSheet = useWorkbookStore((s) => s.refreshAllLinksInSheet);
  const addChild = useWorkbookStore((s) => s.addChild);
  const expandAllTopicsAction = useWorkbookStore((s) => s.expandAllTopicsAction);
  const collapseAllTopicsAction = useWorkbookStore((s) => s.collapseAllTopicsAction);
  const toggleExpandCollapseAll = useWorkbookStore((s) => s.toggleExpandCollapseAll);
  const expandToDepthAction = useWorkbookStore((s) => s.expandToDepthAction);
  const undo = useWorkbookStore((s) => s.undo);
  const redo = useWorkbookStore((s) => s.redo);
  const showToast = useWorkbookStore((s) => s.showToast);

  const globalSettings = useSettingsStore((s) => s.settings);

  const sheet = getActiveSheet(workbook);
  const theme = useUiChromeTheme(sheet.themeId);
  const customThemes = useCustomThemes();
  const isDark = theme.isDark;

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(workbook.name);
  const [openMenu, setOpenMenu] = useState<'link' | 'theme' | 'fold' | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const anyCollapsed = hasAnyCollapsedTopic(sheet);

  useEffect(() => {
    setNameDraft(workbook.name);
  }, [workbook.name]);

  useEffect(() => {
    if (!openMenu) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [openMenu]);

  const fileLinkMode = workbook.linkSettings.displayMode;
  const fileThumbSize = workbook.linkSettings.thumbnailSize;

  const globalSummaryText = globalSettings.separateMediaLinkRules
    ? `影片:${LINK_DISPLAY_MODE_LABELS[globalSettings.videoLinkDisplayMode].shortLabel} / 網頁:${LINK_DISPLAY_MODE_LABELS[globalSettings.webpageLinkDisplayMode].shortLabel}`
    : LINK_DISPLAY_MODE_LABELS[globalSettings.defaultLinkDisplayMode].shortLabel;

  const linkButtonLabel =
    fileLinkMode === 'inherit'
      ? `跟隨全局`
      : LINK_DISPLAY_MODE_LABELS[fileLinkMode].shortLabel;

  const surfaceCls = isDark
    ? 'border-slate-800 mf-surface-glass text-slate-100'
    : 'border-slate-200/90 mf-surface-glass text-slate-800';

  const subtleBtnCls = isDark
    ? 'text-slate-300 hover:bg-slate-800 hover:text-white'
    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900';

  const popoverCls = isDark
    ? 'border-slate-700 mf-surface text-slate-100'
    : 'border-slate-200 mf-surface text-slate-800';

  return (
    <header
      ref={menuRef}
      className={`relative z-40 flex h-14 shrink-0 items-center justify-between gap-1.5 overflow-x-auto border-b px-2.5 backdrop-blur-md xl:overflow-visible ${surfaceCls}`}
    >
      {/* Left: Outline Toggle + File Drawer + Workbook Title */}
      <div className="flex min-w-0 shrink-0 items-center gap-1.5">
        {viewMode !== 'outliner' && (
          <button
            type="button"
            data-toolbar-outline-btn
            onClick={toggleOutlineSidebar}
            title={outlineSidebarOpen ? '收合左側綱要面板 (Alt+O)' : '展開左側綱要面板 (Alt+O)'}
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition ${
              outlineSidebarOpen ? 'bg-indigo-600 text-white' : subtleBtnCls
            }`}
          >
            <PanelLeft className="h-4 w-4" />
          </button>
        )}

        <button
          type="button"
          onClick={onOpenFiles}
          title="檔案總管"
          className={`flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-xs font-semibold transition ${subtleBtnCls}`}
        >
          <FolderOpen className="h-4 w-4 shrink-0 text-indigo-500" />
          <span className="hidden sm:inline">檔案</span>
        </button>

        <button
          type="button"
          onClick={onOpenTemplates}
          title="開箱範本庫"
          className={`hidden h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs font-semibold transition 2xl:flex ${subtleBtnCls}`}
        >
          <LayoutTemplate className="h-3.5 w-3.5 shrink-0 text-violet-500" />
          <span>範本</span>
        </button>

        <div className="h-5 w-px bg-slate-400/25" />

        {editingName ? (
          <input
            autoFocus
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={() => {
              renameWorkbook(nameDraft);
              setEditingName(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                renameWorkbook(nameDraft);
                setEditingName(false);
              } else if (e.key === 'Escape') {
                setNameDraft(workbook.name);
                setEditingName(false);
              }
            }}
            className={`w-36 rounded-md border border-indigo-500 px-2 py-1 text-sm font-semibold outline-none sm:w-44 ${
              isDark ? 'bg-slate-800 text-white' : 'bg-white text-slate-900'
            }`}
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditingName(true)}
            title="點擊重新命名檔案"
            className={`max-w-[110px] truncate rounded-md px-1.5 py-1 text-left text-sm font-semibold transition xl:max-w-[155px] ${subtleBtnCls}`}
          >
            {workbook.name}
          </button>
        )}

        <span
          className={`hidden shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium 2xl:inline-flex ${
            saveStatus === 'saving'
              ? 'bg-amber-500/15 text-amber-500'
              : isDark
                ? 'bg-emerald-500/15 text-emerald-400'
                : 'bg-emerald-50 text-emerald-600'
          }`}
        >
          {saveStatus === 'saving' ? '儲存中…' : '已儲存'}
        </span>
      </div>

      {/* Center: Structure Switcher + Per-File Link Display Switcher */}
      <div className="flex shrink-0 items-center gap-1.5">
        {/* 3 Core Structures + Outliner Dual-View */}
        <div
          className={`flex shrink-0 items-center rounded-lg border p-0.5 ${
            isDark ? 'border-slate-700 bg-slate-950/70' : 'border-slate-200 bg-slate-100/80'
          }`}
        >
          <button
            type="button"
            onClick={() => setStructure('mind-map')}
            className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-1 text-xs font-semibold transition 2xl:px-2 ${
              viewMode === 'canvas' && sheet.structure === 'mind-map'
                ? isDark
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-white text-indigo-600 shadow-xs'
                : subtleBtnCls
            }`}
          >
            <Network className="h-3.5 w-3.5 shrink-0" />
            <span>心智圖</span>
          </button>

          <div className="flex shrink-0 items-center">
            <button
              type="button"
              data-toolbar-structure-logic
              onClick={() =>
                setStructure(
                  isLogicStructure(sheet.structure) ? sheet.structure : 'logic-right'
                )
              }
              title="邏輯圖（所有分支統一朝左或朝右展開，適合因果拆解與流程梳理）"
              className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-1 text-xs font-semibold transition 2xl:px-2 ${
                viewMode === 'canvas' && isLogicStructure(sheet.structure)
                  ? isDark
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-white text-indigo-600 shadow-xs'
                  : subtleBtnCls
              }`}
            >
              <GitBranch className="h-3.5 w-3.5 shrink-0" />
              <span>邏輯圖</span>
            </button>
            {viewMode === 'canvas' && isLogicStructure(sheet.structure) && (
              <button
                type="button"
                data-toolbar-toggle-logic-dir
                onClick={toggleLogicDirection}
                title="全圖一鍵統一翻轉邏輯圖方向：全部朝右 ⇄ 全部朝左（Alt+Shift+F；單獨翻轉選中分支請按 Alt+F 或畫布左上角「翻轉分支」）"
                className={`ml-0.5 flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-md px-1.5 py-1 text-[11px] font-bold transition ${
                  isDark
                    ? 'bg-indigo-500/25 text-indigo-200 hover:bg-indigo-500/40'
                    : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                }`}
              >
                <ArrowLeftRight className="h-3 w-3 shrink-0" />
                <span>{sheet.structure === 'logic-left' ? '全左' : '全右'}</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setStructure('tree-chart')}
            className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-1 text-xs font-semibold transition 2xl:px-2 ${
              viewMode === 'canvas' && sheet.structure === 'tree-chart'
                ? isDark
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-white text-indigo-600 shadow-xs'
                : subtleBtnCls
            }`}
          >
            <ListTree className="h-3.5 w-3.5 shrink-0" />
            <span>樹狀圖</span>
          </button>

          <button
            type="button"
            onClick={() => setStructure('tree-table')}
            className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-1 text-xs font-semibold transition 2xl:px-2 ${
              viewMode === 'canvas' && sheet.structure === 'tree-table'
                ? isDark
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-white text-indigo-600 shadow-xs'
                : subtleBtnCls
            }`}
          >
            <Table2 className="h-3.5 w-3.5 shrink-0" />
            <span>樹狀表格</span>
          </button>

          <div className="mx-0.5 h-4 w-px bg-slate-400/30" />

          <button
            type="button"
            onClick={() => setViewMode(viewMode === 'outliner' ? 'canvas' : 'outliner')}
            title="切換全頁大綱視圖（與圖表即時雙向同步）"
            className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-1 text-xs font-semibold transition 2xl:px-2 ${
              viewMode === 'outliner'
                ? isDark
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-white text-emerald-600 shadow-xs'
                : subtleBtnCls
            }`}
          >
            <AlignLeft className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden md:inline">大綱</span>
          </button>
        </div>

        {/* Per-File Link Display Mode Popover */}
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setOpenMenu((m) => (m === 'link' ? null : 'link'))}
            className={`flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 text-xs font-semibold transition ${
              fileLinkMode !== 'inherit'
                ? 'border-indigo-500/50 bg-indigo-500/10 text-indigo-500'
                : isDark
                  ? 'border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
            title={`點擊切換此檔案的連結顯示模式（全局目前為：${globalSummaryText}）`}
          >
            <Link2 className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
            <span className="max-w-[120px] truncate">{linkButtonLabel}</span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
          </button>

          {openMenu === 'link' && (
            <div
              className={`absolute right-0 top-full mt-2 w-72 rounded-xl border p-2.5 shadow-2xl ${popoverCls}`}
            >
              <div className="mb-1.5 flex items-center justify-between px-1">
                <span className="text-xs font-bold">本檔案連結顯示方式</span>
                <span className="rounded bg-indigo-500/10 px-1.5 py-0.5 text-[10px] font-medium text-indigo-500">
                  僅套用於此檔
                </span>
              </div>

              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setWorkbookLinkDisplayMode('inherit');
                    showToast('此檔案連結顯示已改為「跟隨全局設定」');
                    setOpenMenu(null);
                  }}
                  className={`flex w-full items-start justify-between rounded-lg px-2.5 py-2 text-left transition ${
                    fileLinkMode === 'inherit'
                      ? 'bg-indigo-500/15 text-indigo-500'
                      : isDark
                        ? 'hover:bg-slate-800'
                        : 'hover:bg-slate-100'
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold">跟隨全局設定</div>
                    <div className="mt-0.5 text-[11px] opacity-70">{globalSummaryText}</div>
                  </div>
                  {fileLinkMode === 'inherit' && <Check className="mt-0.5 h-4 w-4 shrink-0" />}
                </button>

                {(['both', 'title-only', 'thumbnail-only', 'url-raw'] as LinkDisplayMode[]).map(
                  (mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        setWorkbookLinkDisplayMode(mode);
                        showToast(`此檔案連結已切換為「${LINK_DISPLAY_MODE_LABELS[mode].label}」`);
                        setOpenMenu(null);
                      }}
                      className={`flex w-full items-start justify-between rounded-lg px-2.5 py-2 text-left transition ${
                        fileLinkMode === mode
                          ? 'bg-indigo-500/15 text-indigo-500'
                          : isDark
                            ? 'hover:bg-slate-800'
                            : 'hover:bg-slate-100'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-semibold">
                          {LINK_DISPLAY_MODE_LABELS[mode].label}
                        </div>
                        <div className="mt-0.5 text-[11px] opacity-65">
                          {LINK_DISPLAY_MODE_LABELS[mode].description}
                        </div>
                      </div>
                      {fileLinkMode === mode && <Check className="mt-0.5 h-4 w-4 shrink-0" />}
                    </button>
                  )
                )}
              </div>

              <div className="my-2.5 h-px bg-slate-400/20" />

              <div className="px-1">
                <div className="mb-1.5 text-[11px] font-semibold opacity-75">本檔縮圖尺寸</div>
                <div className="grid grid-cols-5 gap-1">
                  {(
                    [
                      { value: 'inherit', label: '全局' },
                      { value: 'xs', label: '64px' },
                      { value: 'sm', label: '小' },
                      { value: 'md', label: '中' },
                      { value: 'lg', label: '大' },
                    ] as { value: 'inherit' | ThumbnailSize; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setWorkbookThumbnailSize(opt.value)}
                      className={`rounded-md py-1 text-xs font-medium transition ${
                        fileThumbSize === opt.value
                          ? 'bg-indigo-600 text-white'
                          : isDark
                            ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                data-batch-refresh-links
                onClick={() => {
                  setOpenMenu(null);
                  refreshAllLinksInSheet();
                }}
                className={`mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border py-1.5 text-xs font-semibold transition ${
                  isDark
                    ? 'border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-800'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <RefreshCw className="h-3.5 w-3.5 text-emerald-500" />
                <span>批次刷新本畫布所有連結與縮圖</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  onOpenSettings();
                }}
                className="mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-indigo-500/30 py-1.5 text-xs font-semibold text-indigo-500 transition hover:bg-indigo-500/10"
              >
                <Settings className="h-3.5 w-3.5" />
                <span>開啟全局連結設定…</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Right: Quick Actions + Undo/Redo + Theme + Export + Settings */}
      <div className="flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          onClick={() => addChild(undefined, true)}
          title="新增子主題 (Tab)"
          className={`hidden h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs font-medium transition 2xl:flex ${subtleBtnCls}`}
        >
          <GitBranch className="h-3.5 w-3.5 shrink-0" />
          <span>子主題</span>
        </button>

        <button
          type="button"
          onClick={onOpenInsertLink}
          title="插入網頁或影片連結（也可直接 Ctrl+V 貼上）"
          className="flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-indigo-600 px-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-500"
        >
          <Plus className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden xl:inline">貼上連結</span>
        </button>

        <div className="mx-0.5 h-5 w-px bg-slate-400/25" />

        <button
          type="button"
          onClick={undo}
          disabled={pastLen === 0}
          title="復原 (Ctrl+Z)"
          className={`flex h-8 w-7 items-center justify-center rounded-lg transition disabled:opacity-30 2xl:w-8 ${subtleBtnCls}`}
        >
          <Undo2 className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={redo}
          disabled={futureLen === 0}
          title="重做 (Ctrl+Y)"
          className={`flex h-8 w-7 items-center justify-center rounded-lg transition disabled:opacity-30 2xl:w-8 ${subtleBtnCls}`}
        >
          <Redo2 className="h-4 w-4" />
        </button>

        {/* Expand / Collapse All Split Control */}
        <div className="relative flex items-center">
          <button
            type="button"
            onClick={toggleExpandCollapseAll}
            title={
              anyCollapsed
                ? '一鍵展開全部分支 (Alt+Shift+E)'
                : '一鍵收合全部分支 (Alt+Shift+C)'
            }
            className={`flex h-8 w-8 items-center justify-center rounded-l-lg transition ${subtleBtnCls}`}
          >
            {anyCollapsed ? (
              <ChevronsUpDown className="h-4 w-4 text-indigo-500" />
            ) : (
              <ChevronsDownUp className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setOpenMenu((m) => (m === 'fold' ? null : 'fold'))}
            title="依層級展開／收合分支"
            className={`flex h-8 w-4 items-center justify-center rounded-r-lg transition ${subtleBtnCls}`}
          >
            <ChevronDown className="h-3 w-3 opacity-60" />
          </button>

          {openMenu === 'fold' && (
            <div
              className={`absolute right-0 top-full mt-2 w-48 rounded-xl border p-1.5 shadow-2xl ${popoverCls}`}
            >
              <div className="mb-1 px-2 py-1 text-[11px] font-bold opacity-65">展開與收合</div>
              <button
                type="button"
                onClick={() => {
                  expandAllTopicsAction();
                  setOpenMenu(null);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                }`}
              >
                <span>全部展開</span>
                <kbd className="font-mono text-[10px] opacity-60">Alt+Shift+E</kbd>
              </button>
              <button
                type="button"
                onClick={() => {
                  collapseAllTopicsAction();
                  setOpenMenu(null);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                }`}
              >
                <span>全部收合</span>
                <kbd className="font-mono text-[10px] opacity-60">Alt+Shift+C</kbd>
              </button>
              <div className="my-1.5 h-px bg-slate-400/20" />
              {[1, 2, 3].map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => {
                    expandToDepthAction(lvl);
                    setOpenMenu(null);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                  }`}
                >
                  <span>展開至第 {lvl} 層</span>
                  <kbd className="font-mono text-[10px] opacity-60">Alt+{lvl}</kbd>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Theme Dropdown */}
        <div className="relative">
          <button
            type="button"
            data-toolbar-theme-menu-btn
            onClick={() => setOpenMenu((m) => (m === 'theme' ? null : 'theme'))}
            title="切換色彩主題與自訂色票"
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition ${subtleBtnCls}`}
          >
            <Palette className="h-4 w-4" />
          </button>

          {openMenu === 'theme' && (
            <div
              className={`absolute right-0 top-full mt-2 w-60 rounded-xl border p-1.5 shadow-2xl ${popoverCls}`}
            >
              <div className="mb-1 px-2 py-1 text-[11px] font-bold opacity-65">內建畫布主題</div>
              {BUILTIN_THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTheme(t.id);
                    setOpenMenu(null);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition ${
                    sheet.themeId === t.id
                      ? 'bg-indigo-500/15 text-indigo-500'
                      : isDark
                        ? 'hover:bg-slate-800'
                        : 'hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="flex h-4 w-4 items-center justify-center rounded-full border"
                      style={{ backgroundColor: t.canvasBg, borderColor: t.branchColors[0] }}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: t.branchColors[0] }}
                      />
                    </span>
                    <span>{t.name}</span>
                  </div>
                  {sheet.themeId === t.id && <Check className="h-3.5 w-3.5" />}
                </button>
              ))}

              {customThemes.length > 0 && (
                <>
                  <div className="my-1.5 h-px bg-slate-400/20" />
                  <div className="mb-1 px-2 py-0.5 text-[11px] font-bold opacity-65">
                    自訂色票主題 ({customThemes.length})
                  </div>
                  <div className="max-h-44 space-y-0.5 overflow-y-auto">
                    {customThemes.map((t) => (
                      <div
                        key={t.id}
                        className={`flex items-center justify-between rounded-lg pr-1 transition ${
                          sheet.themeId === t.id
                            ? 'bg-indigo-500/15 text-indigo-500'
                            : isDark
                              ? 'hover:bg-slate-800'
                              : 'hover:bg-slate-100'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setTheme(t.id);
                            setOpenMenu(null);
                          }}
                          className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5 text-left text-xs font-medium"
                        >
                          <span className="flex shrink-0 -space-x-1">
                            {[t.rootBg, ...t.branchColors.slice(0, 2)].map((hex, i) => (
                              <span
                                key={`${t.id}-${i}`}
                                className="h-3.5 w-3.5 rounded-full border border-white/70"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </span>
                          <span className="truncate">{t.name}</span>
                          {sheet.themeId === t.id && <Check className="h-3.5 w-3.5 shrink-0" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenu(null);
                            onOpenCustomTheme(t.id);
                          }}
                          title="編輯此自訂主題"
                          className="rounded p-1 opacity-55 transition hover:bg-slate-500/20 hover:opacity-100"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}

              <div className="my-1.5 h-px bg-slate-400/20" />
              <button
                type="button"
                data-toolbar-open-custom-theme
                onClick={() => {
                  setOpenMenu(null);
                  onOpenCustomTheme(null);
                }}
                className="flex w-full items-center justify-between rounded-lg bg-indigo-500/10 px-2.5 py-2 text-xs font-semibold text-indigo-500 transition hover:bg-indigo-500/20"
              >
                <div className="flex items-center gap-2">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>自訂色票主題產生器…</span>
                </div>
                <Plus className="h-3.5 w-3.5" />
              </button>

              <div className="my-1.5 h-px bg-slate-400/20" />
              <button
                type="button"
                data-toolbar-toggle-hand-drawn
                onClick={() => {
                  toggleHandDrawn();
                  setOpenMenu(null);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-semibold transition ${
                  sheet.handDrawn
                    ? 'bg-amber-500/15 text-amber-600'
                    : isDark
                      ? 'hover:bg-slate-800'
                      : 'hover:bg-slate-100'
                }`}
              >
                <div className="flex items-center gap-2">
                  <PenTool className="h-3.5 w-3.5 text-amber-500" />
                  <span>手繪草圖風格</span>
                </div>
                <span className="text-[10px] font-bold">
                  {sheet.handDrawn ? '已開啟 ✓' : '關閉'}
                </span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          title="快捷命令面板 (Ctrl+K)"
          className={`flex h-8 w-7 items-center justify-center rounded-lg transition 2xl:w-8 ${subtleBtnCls}`}
        >
          <Command className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => {
            if (focusedTopicId && (!selectedTopicId || selectedTopicId === focusedTopicId)) {
              exitDrillDown();
            } else if (selectedTopicId && selectedTopicId !== sheet.rootTopicId) {
              drillDownTopic(selectedTopicId);
            } else {
              showToast('請先點選一個非根節點的分支，再點擊「聚焦分支 (F6)」');
            }
          }}
          title={focusedTopicId ? '退出聚焦分支 / 聚焦子分支 (F6)' : '聚焦目前選取分支 Drill Down (F6)'}
          className={`flex h-8 w-7 items-center justify-center rounded-lg transition 2xl:w-8 ${
            focusedTopicId ? 'bg-indigo-600 text-white' : subtleBtnCls
          }`}
        >
          <Focus className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onStartPitch}
          title="演說簡報模式 Pitch Mode (F5)"
          className={`flex h-8 w-7 items-center justify-center rounded-lg transition 2xl:w-8 ${subtleBtnCls}`}
        >
          <Presentation className="h-4 w-4 text-rose-500" />
        </button>

        <button
          type="button"
          onClick={onToggleAgent}
          title="AI Agent 思維助手（CLI / HTTP / GUI / MCP，Alt+A）"
          className={`flex h-8 w-7 items-center justify-center rounded-lg transition 2xl:w-8 ${
            agentOpen ? 'bg-indigo-600 text-white' : subtleBtnCls
          }`}
        >
          <Bot className="h-4 w-4" />
        </button>

        <button
          type="button"
          data-open-history
          onClick={onToggleHistory}
          title="版本歷史與自動備份還原點 (Alt+H)"
          className={`flex h-8 w-7 items-center justify-center rounded-lg transition 2xl:w-8 ${
            historyOpen ? 'bg-indigo-600 text-white' : subtleBtnCls
          }`}
        >
          <History className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={toggleZenMode}
          title="ZEN 專注模式 (Alt+Z)"
          className={`hidden h-8 w-7 items-center justify-center rounded-lg transition sm:flex 2xl:w-8 ${subtleBtnCls}`}
        >
          <Maximize className="h-4 w-4" />
        </button>

        {globalSettings.enableFloatingSearchBar && (
          <button
            type="button"
            data-toolbar-floating-search-btn
            onClick={() => (searchOpen ? closeSearch() : openSearch())}
            title="浮動搜尋與篩選列 (Ctrl+F)"
            className={`flex h-8 w-7 items-center justify-center rounded-lg transition 2xl:w-8 ${
              searchOpen ? 'bg-indigo-600 text-white' : subtleBtnCls
            }`}
          >
            <Search className="h-4 w-4" />
          </button>
        )}

        <button
          type="button"
          onClick={onOpenExport}
          title="匯出 .xmind / PNG / SVG / PDF / Markdown / OPML / JSON"
          className={`flex h-8 w-7 items-center justify-center rounded-lg transition 2xl:w-8 ${subtleBtnCls}`}
        >
          <Download className="h-4 w-4" />
        </button>

        <button
          type="button"
          data-toolbar-settings-btn
          onClick={onOpenSettings}
          title="全局設定"
          className={`flex h-8 w-7 items-center justify-center rounded-lg transition 2xl:w-8 ${subtleBtnCls}`}
        >
          <Settings className="h-4 w-4" />
        </button>

        <button
          type="button"
          data-toolbar-sidebar-btn
          onClick={toggleInspector}
          title="右側格式、標記與備註檢查器（側邊欄）"
          className={`flex h-8 w-7 items-center justify-center rounded-lg transition 2xl:w-8 ${
            inspectorOpen ? 'bg-indigo-600 text-white' : subtleBtnCls
          }`}
        >
          <PanelRight className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
};
