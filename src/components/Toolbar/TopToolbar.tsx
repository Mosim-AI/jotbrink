import React, { useEffect, useRef, useState } from 'react';
import {
  AlignLeft,
  ArrowLeftRight,
  BookOpen,
  Bot,
  Bug,
  Check,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Command,
  Download,
  ExternalLink,
  Focus,
  FolderOpen,
  GitBranch,
  HelpCircle,
  History,
  Info,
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
import { useToolbarActionExtensions } from '../../core/extensions';
import { getLinkDisplayModeMeta } from '../../core/linkDisplay';
import { BUILTIN_THEMES, getThemeDisplayName } from '../../core/themes';
import { getActiveSheet, hasAnyCollapsedTopic, isLogicStructure } from '../../core/treeOps';
import type { LinkDisplayMode, ThumbnailSize } from '../../core/types';
import { useI18n } from '../../i18n';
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
  onOpenAbout?: () => void;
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
  onOpenAbout,
  onOpenCustomTheme,
  onOpenInsertLink,
  onOpenExport,
}) => {
  const workbook = useWorkbookStore((s) => s.workbook);
  const viewMode = useWorkbookStore((s) => s.viewMode);
  const selectedTopicId = useWorkbookStore((s) => s.selectedTopicId);
  const selectedTopicIds = useWorkbookStore((s) => s.selectedTopicIds);
  const toolbarActionExtensions = useToolbarActionExtensions();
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
  const { t, locale } = useI18n();

  const sheet = getActiveSheet(workbook);
  const theme = useUiChromeTheme(sheet.themeId);
  const customThemes = useCustomThemes();
  const isDark = theme.isDark;

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(workbook.name);
  const [openMenu, setOpenMenu] = useState<'link' | 'theme' | 'fold' | 'help' | null>(null);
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
    ? t('toolbar.link.globalSeparateSummary', {
        video: getLinkDisplayModeMeta(globalSettings.videoLinkDisplayMode, locale).shortLabel,
        web: getLinkDisplayModeMeta(globalSettings.webpageLinkDisplayMode, locale).shortLabel,
      })
    : getLinkDisplayModeMeta(globalSettings.defaultLinkDisplayMode, locale).shortLabel;

  const linkButtonLabel =
    fileLinkMode === 'inherit'
      ? t('toolbar.link.followGlobal')
      : getLinkDisplayModeMeta(fileLinkMode, locale).shortLabel;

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
            title={
              outlineSidebarOpen
                ? t('toolbar.outline.collapseTitle')
                : t('toolbar.outline.expandTitle')
            }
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
          title={t('toolbar.files.title')}
          className={`flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-xs font-semibold transition ${subtleBtnCls}`}
        >
          <FolderOpen className="h-4 w-4 shrink-0 text-indigo-500" />
          <span className="hidden sm:inline">{t('toolbar.files.label')}</span>
        </button>

        <button
          type="button"
          onClick={onOpenTemplates}
          title={t('toolbar.templates.title')}
          className={`hidden h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs font-semibold transition 2xl:flex ${subtleBtnCls}`}
        >
          <LayoutTemplate className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
          <span>{t('toolbar.templates.label')}</span>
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
            title={t('toolbar.workbook.renameTitle')}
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
          {saveStatus === 'saving' ? t('toolbar.save.saving') : t('toolbar.save.saved')}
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
            <span>{t('toolbar.structure.mindMap')}</span>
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
              title={t('toolbar.structure.logicTitle')}
              className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-1 text-xs font-semibold transition 2xl:px-2 ${
                viewMode === 'canvas' && isLogicStructure(sheet.structure)
                  ? isDark
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-white text-indigo-600 shadow-xs'
                  : subtleBtnCls
              }`}
            >
              <GitBranch className="h-3.5 w-3.5 shrink-0" />
              <span>{t('toolbar.structure.logic')}</span>
            </button>
            {viewMode === 'canvas' && isLogicStructure(sheet.structure) && (
              <button
                type="button"
                data-toolbar-toggle-logic-dir
                onClick={toggleLogicDirection}
                title={t('toolbar.structure.toggleLogicDirTitle')}
                className={`ml-0.5 flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-md px-1.5 py-1 text-[11px] font-bold transition ${
                  isDark
                    ? 'bg-indigo-500/25 text-indigo-200 hover:bg-indigo-500/40'
                    : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                }`}
              >
                <ArrowLeftRight className="h-3 w-3 shrink-0" />
                <span>
                  {sheet.structure === 'logic-left'
                    ? t('toolbar.structure.allLeft')
                    : t('toolbar.structure.allRight')}
                </span>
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
            <span>{t('toolbar.structure.treeChart')}</span>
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
            <span>{t('toolbar.structure.treeTable')}</span>
          </button>

          <div className="mx-0.5 h-4 w-px bg-slate-400/30" />

          <button
            type="button"
            onClick={() => setViewMode(viewMode === 'outliner' ? 'canvas' : 'outliner')}
            title={t('toolbar.structure.outlinerTitle')}
            className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-1 text-xs font-semibold transition 2xl:px-2 ${
              viewMode === 'outliner'
                ? isDark
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-white text-indigo-600 shadow-xs'
                : subtleBtnCls
            }`}
          >
            <AlignLeft className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden md:inline">{t('toolbar.structure.outliner')}</span>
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
            title={t('toolbar.link.buttonTitle', { summary: globalSummaryText })}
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
                <span className="text-xs font-bold">{t('toolbar.link.popoverTitle')}</span>
                <span className="rounded bg-indigo-500/10 px-1.5 py-0.5 text-[10px] font-medium text-indigo-500">
                  {t('toolbar.link.thisFileOnly')}
                </span>
              </div>

              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setWorkbookLinkDisplayMode('inherit');
                    showToast(t('toolbar.link.toastFollowGlobal'));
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
                    <div className="text-xs font-semibold">{t('toolbar.link.followGlobalOption')}</div>
                    <div className="mt-0.5 text-[11px] opacity-70">{globalSummaryText}</div>
                  </div>
                  {fileLinkMode === 'inherit' && <Check className="mt-0.5 h-4 w-4 shrink-0" />}
                </button>

                {(['both', 'title-only', 'thumbnail-only', 'url-raw'] as LinkDisplayMode[]).map(
                  (mode) => {
                    const modeMeta = getLinkDisplayModeMeta(mode, locale);
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          setWorkbookLinkDisplayMode(mode);
                          showToast(t('toolbar.link.toastSwitched', { mode: modeMeta.label }));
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
                          <div className="text-xs font-semibold">{modeMeta.label}</div>
                          <div className="mt-0.5 text-[11px] opacity-65">
                            {modeMeta.description}
                          </div>
                        </div>
                        {fileLinkMode === mode && <Check className="mt-0.5 h-4 w-4 shrink-0" />}
                      </button>
                    );
                  }
                )}
              </div>

              <div className="my-2.5 h-px bg-slate-400/20" />

              <div className="px-1">
                <div className="mb-1.5 text-[11px] font-semibold opacity-75">
                  {t('toolbar.link.thumbSizeTitle')}
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {(
                    [
                      { value: 'inherit', label: t('toolbar.link.thumb.inherit') },
                      { value: 'xs', label: '64px' },
                      { value: 'sm', label: t('toolbar.link.thumb.sm') },
                      { value: 'md', label: t('toolbar.link.thumb.md') },
                      { value: 'lg', label: t('toolbar.link.thumb.lg') },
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
                <RefreshCw className="h-3.5 w-3.5 text-indigo-500" />
                <span>{t('toolbar.link.batchRefresh')}</span>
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
                <span>{t('toolbar.link.openGlobalSettings')}</span>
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
          title={t('toolbar.addSubtopic.title')}
          className={`hidden h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs font-medium transition 2xl:flex ${subtleBtnCls}`}
        >
          <GitBranch className="h-3.5 w-3.5 shrink-0" />
          <span>{t('toolbar.addSubtopic.label')}</span>
        </button>

        <button
          type="button"
          onClick={onOpenInsertLink}
          title={t('toolbar.insertLink.title')}
          className="flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-indigo-600 px-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-500"
        >
          <Plus className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden xl:inline">{t('toolbar.insertLink.label')}</span>
        </button>

        <div className="mx-0.5 h-5 w-px bg-slate-400/25" />

        <button
          type="button"
          onClick={undo}
          disabled={pastLen === 0}
          title={t('toolbar.undo.title')}
          className={`flex h-8 w-7 items-center justify-center rounded-lg transition disabled:opacity-30 2xl:w-8 ${subtleBtnCls}`}
        >
          <Undo2 className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={redo}
          disabled={futureLen === 0}
          title={t('toolbar.redo.title')}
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
                ? t('toolbar.fold.expandAllTitle')
                : t('toolbar.fold.collapseAllTitle')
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
            title={t('toolbar.fold.menuBtnTitle')}
            className={`flex h-8 w-4 items-center justify-center rounded-r-lg transition ${subtleBtnCls}`}
          >
            <ChevronDown className="h-3 w-3 opacity-60" />
          </button>

          {openMenu === 'fold' && (
            <div
              className={`absolute right-0 top-full mt-2 w-48 rounded-xl border p-1.5 shadow-2xl ${popoverCls}`}
            >
              <div className="mb-1 px-2 py-1 text-[11px] font-bold opacity-65">
                {t('toolbar.fold.menuHeader')}
              </div>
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
                <span>{t('toolbar.fold.expandAll')}</span>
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
                <span>{t('toolbar.fold.collapseAll')}</span>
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
                  <span>{t('toolbar.fold.expandToLevel', { level: lvl })}</span>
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
            title={t('toolbar.theme.menuTitle')}
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition ${subtleBtnCls}`}
          >
            <Palette className="h-4 w-4" />
          </button>

          {openMenu === 'theme' && (
            <div
              className={`absolute right-0 top-full mt-2 w-60 rounded-xl border p-1.5 shadow-2xl ${popoverCls}`}
            >
              <div className="mb-1 px-2 py-1 text-[11px] font-bold opacity-65">
                {t('toolbar.theme.builtinHeader')}
              </div>
              {BUILTIN_THEMES.map((themeItem) => (
                <button
                  key={themeItem.id}
                  type="button"
                  onClick={() => {
                    setTheme(themeItem.id);
                    setOpenMenu(null);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition ${
                    sheet.themeId === themeItem.id
                      ? 'bg-indigo-500/15 text-indigo-500'
                      : isDark
                        ? 'hover:bg-slate-800'
                        : 'hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="flex h-4 w-4 items-center justify-center rounded-full border"
                      style={{
                        backgroundColor: themeItem.canvasBg,
                        borderColor: themeItem.branchColors[0],
                      }}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: themeItem.branchColors[0] }}
                      />
                    </span>
                    <span>{getThemeDisplayName(themeItem, locale)}</span>
                  </div>
                  {sheet.themeId === themeItem.id && <Check className="h-3.5 w-3.5" />}
                </button>
              ))}

              {customThemes.length > 0 && (
                <>
                  <div className="my-1.5 h-px bg-slate-400/20" />
                  <div className="mb-1 px-2 py-0.5 text-[11px] font-bold opacity-65">
                    {t('toolbar.theme.customHeader', { count: customThemes.length })}
                  </div>
                  <div className="max-h-44 space-y-0.5 overflow-y-auto">
                    {customThemes.map((themeItem) => (
                      <div
                        key={themeItem.id}
                        className={`flex items-center justify-between rounded-lg pr-1 transition ${
                          sheet.themeId === themeItem.id
                            ? 'bg-indigo-500/15 text-indigo-500'
                            : isDark
                              ? 'hover:bg-slate-800'
                              : 'hover:bg-slate-100'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setTheme(themeItem.id);
                            setOpenMenu(null);
                          }}
                          className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5 text-left text-xs font-medium"
                        >
                          <span className="flex shrink-0 -space-x-1">
                            {[themeItem.rootBg, ...themeItem.branchColors.slice(0, 2)].map(
                              (hex, i) => (
                                <span
                                  key={`${themeItem.id}-${i}`}
                                  className="h-3.5 w-3.5 rounded-full border border-white/70"
                                  style={{ backgroundColor: hex }}
                                />
                              )
                            )}
                          </span>
                          <span className="truncate">{getThemeDisplayName(themeItem, locale)}</span>
                          {sheet.themeId === themeItem.id && (
                            <Check className="h-3.5 w-3.5 shrink-0" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenu(null);
                            onOpenCustomTheme(themeItem.id);
                          }}
                          title={t('toolbar.theme.editCustomTitle')}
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
                  <span>{t('toolbar.theme.openGenerator')}</span>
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
                    ? 'bg-indigo-500/15 text-indigo-600'
                    : isDark
                      ? 'hover:bg-slate-800'
                      : 'hover:bg-slate-100'
                }`}
              >
                <div className="flex items-center gap-2">
                  <PenTool className="h-3.5 w-3.5 text-indigo-500" />
                  <span>{t('toolbar.theme.handDrawn')}</span>
                </div>
                <span className="text-[10px] font-bold">
                  {sheet.handDrawn
                    ? t('toolbar.theme.handDrawnOn')
                    : t('toolbar.theme.handDrawnOff')}
                </span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          title={t('toolbar.commandPalette.title')}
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
              showToast(t('toolbar.drillDown.selectNonRootToast'));
            }
          }}
          title={
            focusedTopicId
              ? t('toolbar.drillDown.activeTitle')
              : t('toolbar.drillDown.inactiveTitle')
          }
          className={`flex h-8 w-7 items-center justify-center rounded-lg transition 2xl:w-8 ${
            focusedTopicId ? 'bg-indigo-600 text-white' : subtleBtnCls
          }`}
        >
          <Focus className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onStartPitch}
          title={t('toolbar.pitch.title')}
          className={`flex h-8 w-7 items-center justify-center rounded-lg transition 2xl:w-8 ${subtleBtnCls}`}
        >
          <Presentation className="h-4 w-4 text-indigo-500" />
        </button>

        <button
          type="button"
          onClick={onToggleAgent}
          title={t('toolbar.agent.title')}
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
          title={t('toolbar.history.title')}
          className={`flex h-8 w-7 items-center justify-center rounded-lg transition 2xl:w-8 ${
            historyOpen ? 'bg-indigo-600 text-white' : subtleBtnCls
          }`}
        >
          <History className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={toggleZenMode}
          title={t('toolbar.zen.title')}
          className={`hidden h-8 w-7 items-center justify-center rounded-lg transition sm:flex 2xl:w-8 ${subtleBtnCls}`}
        >
          <Maximize className="h-4 w-4" />
        </button>

        {globalSettings.enableFloatingSearchBar && (
          <button
            type="button"
            data-toolbar-floating-search-btn
            onClick={() => (searchOpen ? closeSearch() : openSearch())}
            title={t('toolbar.search.title')}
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
          title={t('toolbar.export.title')}
          className={`flex h-8 w-7 items-center justify-center rounded-lg transition 2xl:w-8 ${subtleBtnCls}`}
        >
          <Download className="h-4 w-4" />
        </button>

        {toolbarActionExtensions.length > 0 &&
          (() => {
            const toolbarCtx = {
              workbook,
              sheet,
              theme,
              locale,
              selectedTopicId,
              selectedTopicIds,
              subtleBtnCls,
              isDark,
            };
            return toolbarActionExtensions.map((ext) => (
              <React.Fragment key={ext.id}>{ext.render(toolbarCtx)}</React.Fragment>
            ));
          })()}

        {/* Help Menu (F2) */}
        <div className="relative">
          <button
            type="button"
            data-toolbar-help-btn
            onClick={() => setOpenMenu((m) => (m === 'help' ? null : 'help'))}
            title={t('toolbar.help.title')}
            className={`flex h-8 w-7 items-center justify-center rounded-lg transition 2xl:w-8 ${
              openMenu === 'help' ? 'bg-indigo-600 text-white' : subtleBtnCls
            }`}
          >
            <HelpCircle className="h-4 w-4" />
          </button>

          {openMenu === 'help' && (
            <div
              data-toolbar-help-menu
              className={`absolute right-0 top-full mt-2 w-64 rounded-xl border p-1.5 shadow-2xl ${popoverCls}`}
            >
              <div className="mb-1 px-2 py-1 text-[11px] font-bold opacity-65">
                {t('toolbar.help.menuHeader')}
              </div>
              <a
                href={
                  locale === 'zh-TW'
                    ? 'https://github.com/Mosim-AI/jotbrink/blob/main/README.zh-TW.md'
                    : 'https://github.com/Mosim-AI/jotbrink#readme'
                }
                target="_blank"
                rel="noopener noreferrer"
                data-toolbar-help-docs
                onClick={() => setOpenMenu(null)}
                className={`flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition ${
                  isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                }`}
              >
                <div className="flex items-start gap-2">
                  <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500" />
                  <div>
                    <div className="text-xs font-semibold">{t('toolbar.help.docsLabel')}</div>
                    <div className="mt-0.5 text-[10.5px] opacity-65">
                      {t('toolbar.help.docsDesc')}
                    </div>
                  </div>
                </div>
                <ExternalLink className="mt-0.5 h-3 w-3 shrink-0 opacity-50" />
              </a>
              <a
                href="https://github.com/Mosim-AI/jotbrink/issues"
                target="_blank"
                rel="noopener noreferrer"
                data-toolbar-help-issues
                onClick={() => setOpenMenu(null)}
                className={`mt-0.5 flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition ${
                  isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                }`}
              >
                <div className="flex items-start gap-2">
                  <Bug className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500" />
                  <div>
                    <div className="text-xs font-semibold">{t('toolbar.help.issueLabel')}</div>
                    <div className="mt-0.5 text-[10.5px] opacity-65">
                      {t('toolbar.help.issueDesc')}
                    </div>
                  </div>
                </div>
                <ExternalLink className="mt-0.5 h-3 w-3 shrink-0 opacity-50" />
              </a>
              {onOpenAbout && (
                <>
                  <div className="my-1 border-t border-slate-400/15" />
                  <button
                    type="button"
                    data-toolbar-help-about
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenAbout();
                    }}
                    className={`flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition ${
                      isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                    }`}
                  >
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500" />
                    <div>
                      <div className="text-xs font-semibold">{t('toolbar.help.aboutLabel')}</div>
                      <div className="mt-0.5 text-[10.5px] opacity-65">
                        {t('toolbar.help.aboutDesc')}
                      </div>
                    </div>
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          data-toolbar-settings-btn
          onClick={onOpenSettings}
          title={t('toolbar.settings.title')}
          className={`flex h-8 w-7 items-center justify-center rounded-lg transition 2xl:w-8 ${subtleBtnCls}`}
        >
          <Settings className="h-4 w-4" />
        </button>

        <button
          type="button"
          data-toolbar-sidebar-btn
          onClick={toggleInspector}
          title={t('toolbar.inspector.title')}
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
