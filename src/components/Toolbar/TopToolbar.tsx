import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Bot,
  Bug,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Command,
  ExternalLink,
  Focus,
  FolderOpen,
  HelpCircle,
  Info,
  Maximize,
  Maximize2,
  PanelLeft,
  PanelRight,
  Presentation,
  Puzzle,
  Redo2,
  Search,
  Settings,
  Undo2,
} from 'lucide-react';
import {
  isPluginViewMode,
  resolveLocalizedExtensionText,
  toPluginViewMode,
  useToolbarActionExtensions,
  useWorkspaceViewExtensions,
} from '../../core/extensions';
import { getActiveSheet, hasAnyCollapsedTopic } from '../../core/treeOps';
import { useI18n } from '../../i18n';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useUiChromeTheme } from '../../store/useTheme';
import { useWorkbookStore } from '../../store/useWorkbookStore';
import { PluginIcon } from '../Plugins/PluginWorkspaceHost';

interface TopToolbarProps {
  agentOpen: boolean;
  onToggleAgent: () => void;
  onStartPitch: () => void;
  onOpenFiles: () => void;
  onOpenSettings: () => void;
  onOpenAbout?: () => void;
}

export const TopToolbar: React.FC<TopToolbarProps> = ({
  agentOpen,
  onToggleAgent,
  onStartPitch,
  onOpenFiles,
  onOpenSettings,
  onOpenAbout,
}) => {
  const workbook = useWorkbookStore((s) => s.workbook);
  const viewMode = useWorkbookStore((s) => s.viewMode);
  const setViewMode = useWorkbookStore((s) => s.setViewMode);
  const splitMode = useWorkbookStore((s) => s.splitMode);
  const secondaryViewKind = useWorkbookStore((s) => s.secondaryViewKind);
  const setSplitMode = useWorkbookStore((s) => s.setSplitMode);
  const setSecondaryViewKind = useWorkbookStore((s) => s.setSecondaryViewKind);
  const selectedTopicId = useWorkbookStore((s) => s.selectedTopicId);
  const selectedTopicIds = useWorkbookStore((s) => s.selectedTopicIds);
  const toolbarActionExtensions = useToolbarActionExtensions();
  const workspaceViewExtensions = useWorkspaceViewExtensions();
  const focusedTopicId = useWorkbookStore((s) => s.focusedTopicId);
  const inspectorOpen = useWorkbookStore((s) => s.inspectorOpen);
  const outlineSidebarOpen = useWorkbookStore((s) => s.outlineSidebarOpen);
  const searchOpen = useWorkbookStore((s) => s.search.open);
  const saveStatus = useWorkbookStore((s) => s.saveStatus);
  const saveState = useWorkbookStore((s) => s.saveState);
  const hasPendingSave = useWorkbookStore((s) => s.hasPendingSave);
  const workbookSaveStates = useWorkbookStore((s) => s.workbookSaveStates);
  const workbookList = useWorkbookStore((s) => s.workbookList);
  const openWorkbooks = useWorkbookStore((s) => s.openWorkbooks);
  const retryPendingSave = useWorkbookStore((s) => s.retryPendingSave);
  const exportRecoveryWorkbook = useWorkbookStore((s) => s.exportRecoveryWorkbook);
  const saveConflictLocalAsNew = useWorkbookStore((s) => s.saveConflictLocalAsNew);
  const adoptConflictRemoteWorkbook = useWorkbookStore((s) => s.adoptConflictRemoteWorkbook);
  const dismissLegacyCacheBackup = useWorkbookStore((s) => s.dismissLegacyCacheBackup);
  const pastLen = useWorkbookStore((s) => s.past.length);
  const futureLen = useWorkbookStore((s) => s.future.length);
  const renameWorkbook = useWorkbookStore((s) => s.renameWorkbook);
  const toggleInspector = useWorkbookStore((s) => s.toggleInspector);
  const toggleOutlineSidebar = useWorkbookStore((s) => s.toggleOutlineSidebar);
  const toggleZenMode = useWorkbookStore((s) => s.toggleZenMode);
  const drillDownTopic = useWorkbookStore((s) => s.drillDownTopic);
  const exitDrillDown = useWorkbookStore((s) => s.exitDrillDown);
  const setCommandPaletteOpen = useWorkbookStore((s) => s.setCommandPaletteOpen);
  const openSearch = useWorkbookStore((s) => s.openSearch);
  const closeSearch = useWorkbookStore((s) => s.closeSearch);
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
  const isDark = theme.isDark;

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(workbook.name);
  const [openMenu, setOpenMenu] = useState<'fold' | 'plugins' | 'help' | 'save' | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const anyCollapsed = hasAnyCollapsedTopic(sheet);

  // Never treat `idle` as saved. Derive effective toolbar save indicator from fine-grained
  // per-workbook saveState plus legacy saveStatus/hasPendingSave guards.
  const effectiveSaveState = (() => {
    if (saveState === 'conflict' || saveState === 'failed' || saveState === 'unconfirmed' || saveState === 'local-only' || saveState === 'saving') {
      return saveState;
    }
    if (saveStatus === 'saving') return 'saving';
    if (hasPendingSave) return 'failed';
    if (saveStatus === 'idle' || saveState === 'idle') return 'idle';
    return 'saved';
  })();

  const actionableSaveEntries = Object.values(workbookSaveStates).filter(
    (entry) => entry.status !== 'saved' || Boolean(entry.legacyCacheConflict)
  );
  const hasSaveActionMenu =
    effectiveSaveState !== 'saved' || actionableSaveEntries.length > 0;

  const saveBadgeStyle = (() => {
    switch (effectiveSaveState) {
      case 'saving':
        return {
          cls: isDark ? 'bg-amber-500/15 text-amber-400' : 'bg-amber-50 text-amber-700',
          label: t('toolbar.save.saving'),
        };
      case 'local-only':
        return {
          cls: isDark ? 'bg-sky-500/15 text-sky-400' : 'bg-sky-50 text-sky-700',
          label: t('toolbar.save.localOnly'),
        };
      case 'unconfirmed':
        return {
          cls: isDark ? 'bg-orange-500/15 text-orange-400' : 'bg-orange-50 text-orange-700',
          label: t('toolbar.save.unconfirmed'),
        };
      case 'failed':
        return {
          cls: isDark ? 'bg-rose-500/15 text-rose-400' : 'bg-rose-50 text-rose-700',
          label: t('toolbar.save.failed'),
        };
      case 'conflict':
        return {
          cls: isDark ? 'bg-rose-500/15 text-rose-400' : 'bg-rose-50 text-rose-700',
          label: t('toolbar.save.conflict'),
        };
      case 'idle':
        return {
          cls: isDark ? 'bg-slate-500/15 text-slate-300' : 'bg-slate-100 text-slate-600',
          label: t('toolbar.save.idle'),
        };
      case 'saved':
      default:
        return {
          cls: isDark ? 'bg-emerald-500/15 text-emerald-400' : 'bg-emerald-50 text-emerald-600',
          label: t('toolbar.save.saved'),
        };
    }
  })();

  const resolveWorkbookLabel = (id: string) =>
    openWorkbooks[id]?.name ??
    workbookList.find((w) => w.id === id)?.name ??
    (workbook.id === id ? workbook.name : id);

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
          <FolderOpen className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">{t('toolbar.files.label')}</span>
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

        <div className="relative flex items-center">
          <button
            type="button"
            data-toolbar-save-status={effectiveSaveState}
            onClick={() => {
              if (hasSaveActionMenu) {
                setOpenMenu((m) => (m === 'save' ? null : 'save'));
              }
            }}
            className={`hidden shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium 2xl:inline-flex ${
              hasSaveActionMenu ? 'cursor-pointer' : 'cursor-default'
            } ${saveBadgeStyle.cls}`}
          >
            {saveBadgeStyle.label}
          </button>

          {openMenu === 'save' && hasSaveActionMenu && (
            <div
              data-toolbar-save-menu
              className={`absolute left-0 top-full z-50 mt-2 w-72 rounded-xl border p-2 text-xs shadow-2xl ${popoverCls}`}
            >
              <div className="mb-1.5 px-1 text-[11px] font-bold opacity-70">
                {t('toolbar.save.menuHeader')}
              </div>
              <div className="space-y-2">
                {actionableSaveEntries.length === 0 ? (
                  <div className="rounded-lg border border-slate-400/20 px-2 py-1.5 text-[11px] opacity-80">
                    {saveBadgeStyle.label}
                  </div>
                ) : (
                  actionableSaveEntries.map((entry) => (
                    <div
                      key={entry.workbookId}
                      data-save-entry={entry.workbookId}
                      className="rounded-lg border border-slate-400/25 p-2 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold">
                          {resolveWorkbookLabel(entry.workbookId)}
                        </span>
                        <span className="shrink-0 text-[10px] font-bold opacity-80">
                          {entry.status === 'conflict'
                            ? t('toolbar.save.conflict')
                            : entry.status === 'failed'
                              ? t('toolbar.save.failed')
                              : entry.status === 'unconfirmed'
                                ? t('toolbar.save.unconfirmed')
                                : entry.status === 'local-only'
                                  ? t('toolbar.save.localOnly')
                                  : entry.status === 'saving'
                                    ? t('toolbar.save.saving')
                                    : t('toolbar.save.saved')}
                        </span>
                      </div>
                      {entry.error === 'PAYLOAD_TOO_LARGE' && (
                        <div className="text-[11px] opacity-80">{t('store.sync.payloadTooLarge')}</div>
                      )}
                      {entry.status === 'conflict' && (
                        <div className="text-[11px] opacity-80">{t('toolbar.save.conflictHint')}</div>
                      )}
                      {entry.deletedOnDisk && (
                        <div className="text-[11px] opacity-80">{t('toolbar.save.deletedOnDiskHint')}</div>
                      )}
                      {entry.legacyCacheConflict && (
                        <div className="text-[11px] opacity-80">{t('toolbar.save.legacyBackupHint')}</div>
                      )}
                      <div className="flex flex-wrap gap-1">
                        {!entry.deletedOnDisk &&
                          entry.status !== 'conflict' &&
                          entry.status !== 'saved' && (
                            <button
                              type="button"
                              data-toolbar-save-retry={entry.workbookId}
                              onClick={() => {
                                void retryPendingSave(entry.workbookId);
                                setOpenMenu(null);
                              }}
                              className="rounded-md border border-indigo-500/40 bg-indigo-500/10 px-2 py-0.5 text-[11px] font-semibold"
                            >
                              {t('toolbar.save.retry')}
                            </button>
                          )}
                        {(entry.status === 'conflict' ||
                          entry.deletedOnDisk ||
                          entry.legacyCacheConflict) && (
                          <button
                            type="button"
                            data-toolbar-save-local-as-new={entry.workbookId}
                            onClick={() => {
                              void saveConflictLocalAsNew(entry.workbookId);
                              setOpenMenu(null);
                            }}
                            className="rounded-md border border-indigo-500/40 bg-indigo-500/10 px-2 py-0.5 text-[11px] font-semibold"
                          >
                            {t('toolbar.save.saveLocalAsNew')}
                          </button>
                        )}
                        <button
                          type="button"
                          data-toolbar-save-export={entry.workbookId}
                          onClick={() => {
                            exportRecoveryWorkbook(entry.workbookId, 'local');
                            setOpenMenu(null);
                          }}
                          className="rounded-md border border-slate-400/40 px-2 py-0.5 text-[11px] font-semibold"
                        >
                          {t('toolbar.save.exportLocal')}
                        </button>
                        {entry.status === 'conflict' && entry.conflictRemoteWorkbook && (
                          <button
                            type="button"
                            data-toolbar-adopt-disk={entry.workbookId}
                            onClick={() => {
                              void adoptConflictRemoteWorkbook(entry.workbookId);
                              setOpenMenu(null);
                            }}
                            className="rounded-md border border-slate-400/40 px-2 py-0.5 text-[11px] font-semibold"
                          >
                            {t('toolbar.save.adoptDisk')}
                          </button>
                        )}
                        {entry.legacyCacheConflict && (
                          <button
                            type="button"
                            data-toolbar-dismiss-legacy={entry.workbookId}
                            onClick={() => {
                              void dismissLegacyCacheBackup(entry.workbookId);
                              setOpenMenu(null);
                            }}
                            className="rounded-md border border-slate-400/40 px-2 py-0.5 text-[11px] font-semibold"
                          >
                            {t('toolbar.save.dismissLegacy')}
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right: Undo/Redo + Fold + Tools + Help + Settings + Inspector */}
      <div className="flex shrink-0 items-center gap-0.5">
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
          <Presentation className="h-4 w-4" />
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

        {workspaceViewExtensions.length > 0 && (
          <div className="relative">
            <button
              type="button"
              data-toolbar-plugins-btn
              onClick={() => setOpenMenu((m) => (m === 'plugins' ? null : 'plugins'))}
              title={t('toolbar.plugins.title')}
              aria-label={t('toolbar.plugins.title')}
              aria-expanded={openMenu === 'plugins'}
              className={`flex h-8 w-7 items-center justify-center rounded-lg transition 2xl:w-8 ${
                openMenu === 'plugins' ||
                isPluginViewMode(viewMode) ||
                (splitMode === 'view' && isPluginViewMode(secondaryViewKind))
                  ? 'bg-indigo-600 text-white'
                  : subtleBtnCls
              }`}
            >
              <Puzzle className="h-4 w-4" />
            </button>

            {openMenu === 'plugins' && (
              <div
                data-toolbar-plugins-menu
                className={`absolute right-0 top-full mt-2 w-64 rounded-xl border p-1.5 shadow-2xl ${popoverCls}`}
              >
                <div className="mb-1 px-2 py-1 text-[11px] font-bold opacity-65">
                  {t('toolbar.plugins.menuHeader')}
                </div>
                <div className="space-y-0.5">
                  {workspaceViewExtensions.map((ext) => {
                    const modeKey = toPluginViewMode(ext.id);
                    const viewTitle = resolveLocalizedExtensionText(ext.title, locale, ext.id);
                    const isPrimaryActive = viewMode === modeKey;
                    const isSplitActive = splitMode === 'view' && secondaryViewKind === modeKey;
                    return (
                      <div key={ext.id} className="flex items-center gap-1">
                        <button
                          type="button"
                          data-toolbar-plugin-view={ext.id}
                          aria-pressed={isSplitActive}
                          onClick={() => {
                            setOpenMenu(null);
                            if (isSplitActive) {
                              void setSplitMode('off', { keepNotePane: true });
                            } else {
                              void setSplitMode('view', { keepNotePane: true }).then(() => {
                                setSecondaryViewKind(modeKey);
                              });
                            }
                          }}
                          className={`flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition ${
                            isSplitActive
                              ? 'bg-indigo-600 text-white'
                              : isDark
                                ? 'hover:bg-slate-800'
                                : 'hover:bg-slate-100'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <PluginIcon icon={ext.icon} className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">{viewTitle}</span>
                          </span>
                          {isSplitActive && (
                            <span className="shrink-0 rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-semibold leading-none">
                              {t('settings.plugins.closeViewBtn')}
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          data-toolbar-plugin-view-primary={ext.id}
                          title={t('plugin.runtime.openInPrimary')}
                          onClick={() => {
                            setViewMode(modeKey);
                            setOpenMenu(null);
                          }}
                          className={`flex shrink-0 items-center justify-center rounded-lg p-1.5 transition ${
                            isPrimaryActive
                              ? 'bg-indigo-500/15 text-indigo-500'
                              : isDark
                                ? 'text-slate-300 hover:bg-slate-800'
                                : 'text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          <Maximize2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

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
