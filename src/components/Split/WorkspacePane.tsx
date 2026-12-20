import React, { useRef, useState } from 'react';
import {
  AlignLeft,
  ArrowLeftRight,
  FilePlus2,
  GitBranch,
  ListTree,
  Network,
  Table2,
  X,
} from 'lucide-react';
import {
  isPluginViewMode,
  parsePluginViewId,
  resolveLocalizedExtensionText,
  toPluginViewMode,
  useWorkspaceViewExtensions,
  type WorkspaceViewContext,
} from '../../core/extensions';
import { getActiveSheet } from '../../core/treeOps';
import type { StructureType, ViewMode, Workbook } from '../../core/types';
import { useI18n } from '../../i18n';
import { useResolvedTheme } from '../../store/useTheme';
import {
  useWorkbookStore,
  type SecondaryViewKind,
  type SplitMode,
} from '../../store/useWorkbookStore';
import { MindMapCanvas, type MindMapCanvasHandle } from '../Canvas/MindMapCanvas';
import { OutlinerView } from '../Outliner/OutlinerView';
import { DrillDownBar } from '../Overlays/DrillDownBar';
import { ZenOverlay } from '../Overlays/ZenOverlay';
import { PluginIcon, PluginWorkspaceHost } from '../Plugins/PluginWorkspaceHost';
import { SearchFilterBar } from '../Search/SearchFilterBar';
import { BottomBar } from '../Toolbar/BottomBar';
import { TreeTableView } from '../TreeTable/TreeTableView';

interface WorkspacePaneProps {
  pane: 'left' | 'right';
  workbook: Workbook | null;
  isActivePane: boolean;
  splitMode: SplitMode;
  hasNoteSplit?: boolean;
  isSecondaryView?: boolean;
  externalCanvasRef?: React.MutableRefObject<MindMapCanvasHandle | null>;
  onActivate: (selectTopicId?: string) => void;
  onCloseSplit: () => void;
}

/**
 * Unified workspace pane component (both left and right panes mount the same Canvas / TreeTable / Outliner):
 * - Switching active pane focus never unmounts components and preserves camera coordinates (0px drift)
 * - Dual-workbook and dual-view modes render full markers, badges, tags, boundaries/summaries/links, and cards
 */
export const WorkspacePane: React.FC<WorkspacePaneProps> = ({
  pane,
  workbook,
  isActivePane,
  splitMode,
  hasNoteSplit = false,
  isSecondaryView = false,
  externalCanvasRef,
  onActivate,
  onCloseSplit,
}) => {
  const { t, locale } = useI18n();
  const localCanvasRef = useRef<MindMapCanvasHandle>(null);
  const workspaceViewExtensions = useWorkspaceViewExtensions();

  const storeViewMode = useWorkbookStore((s) => s.viewMode);
  const setViewMode = useWorkbookStore((s) => s.setViewMode);
  const workbookRuntimes = useWorkbookStore((s) => s.workbookRuntimes);
  const workbookList = useWorkbookStore((s) => s.workbookList);
  const secondaryViewKind = useWorkbookStore((s) => s.secondaryViewKind);
  const setSecondaryViewKind = useWorkbookStore((s) => s.setSecondaryViewKind);
  const setRightWorkbookId = useWorkbookStore((s) => s.setRightWorkbookId);
  const createNewWorkbook = useWorkbookStore((s) => s.createNewWorkbook);
  const copySelectedBranchToOtherPane = useWorkbookStore((s) => s.copySelectedBranchToOtherPane);
  const zenMode = useWorkbookStore((s) => s.zenMode);
  const setZenMode = useWorkbookStore((s) => s.setZenMode);
  const minimapOpen = useWorkbookStore((s) => s.minimapOpen);
  const toggleMinimap = useWorkbookStore((s) => s.toggleMinimap);
  const focusedTopicId = useWorkbookStore((s) => s.focusedTopicId);
  const selectedTopicId = useWorkbookStore((s) => s.selectedTopicId);
  const selectedTopicIds = useWorkbookStore((s) => s.selectedTopicIds);
  const jumpToMatch = useWorkbookStore((s) => s.jumpToMatch);
  const drillDownTopic = useWorkbookStore((s) => s.drillDownTopic);
  const exitDrillDown = useWorkbookStore((s) => s.exitDrillDown);

  const [zoom, setZoom] = useState(1);
  const [virtStats, setVirtStats] = useState({ visible: 0, total: 0, active: false });

  const sheetForTheme = workbook ? getActiveSheet(workbook) : null;
  const theme = useResolvedTheme(sheetForTheme?.themeId ?? 'rainbow-light');

  const bindCanvasRef = (handle: MindMapCanvasHandle | null) => {
    localCanvasRef.current = handle;
    if (isActivePane && externalCanvasRef) {
      externalCanvasRef.current = handle;
    }
  };

  if (!workbook) {
    return (
      <section
        data-workspace-pane={pane}
        onMouseDown={() => onActivate()}
        className="flex h-full w-full flex-col items-center justify-center bg-slate-50 p-6 text-center text-slate-700"
      >
        <div className="mb-2 text-sm font-bold">{t('split.workspace.emptyTitle')}</div>
        <p className="mb-4 max-w-xs text-xs opacity-65">
          {t('split.workspace.emptyDesc')}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void createNewWorkbook(t('split.workspace.defaultNewName'))}
            className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            <span>{t('split.workspace.createSecond')}</span>
          </button>
          <button
            type="button"
            onClick={onCloseSplit}
            className="rounded-xl border border-slate-400/30 px-3.5 py-2 text-xs font-semibold hover:bg-slate-500/10"
          >
            {t('split.workspace.closeSplit')}
          </button>
        </div>
      </section>
    );
  }

  const sheet = getActiveSheet(workbook);
  const isDark = theme.isDark;
  const topicCount = Object.keys(sheet.topics).length;

  const paneViewMode: ViewMode = isSecondaryView
    ? secondaryViewKind === 'outliner'
      ? 'outliner'
      : isPluginViewMode(secondaryViewKind)
        ? secondaryViewKind
        : 'canvas'
    : isActivePane
      ? storeViewMode
      : workbookRuntimes[workbook.id]?.viewMode ?? 'canvas';

  const activePluginViewId = parsePluginViewId(paneViewMode);

  const effectiveStructure: StructureType = isSecondaryView
    ? secondaryViewKind === 'outliner' || isPluginViewMode(secondaryViewKind)
      ? sheet.structure
      : secondaryViewKind
    : sheet.structure;

  const showDualWorkbookHeader = !zenMode && splitMode === 'workbook';
  const showDualViewHeader = !zenMode && isSecondaryView;
  const isSplitFrame = !zenMode && (splitMode !== 'off' || hasNoteSplit);

  const headerCls = isDark
    ? isActivePane
      ? 'border-slate-800 bg-slate-950/90 text-slate-100'
      : 'border-slate-800 bg-slate-950/75 text-slate-300'
    : isActivePane
      ? 'border-slate-200/90 bg-indigo-50/80 text-slate-800'
      : 'border-slate-200/90 bg-slate-50/95 text-slate-700';

  return (
    <section
      data-workspace-pane={pane}
      data-active-pane={isActivePane ? pane : undefined}
      data-secondary-mode={isSecondaryView ? 'view' : splitMode === 'workbook' ? 'workbook' : undefined}
      onMouseDown={() => {
        if (isSplitFrame && !isActivePane && !isSecondaryView) {
          onActivate();
        }
      }}
      className={`relative flex h-full min-w-0 flex-1 flex-col overflow-hidden ${
        isSplitFrame && isActivePane ? 'ring-2 ring-inset ring-indigo-500/80' : ''
      }`}
    >
      {/* Dual-Workbook Mini Header (Left or Right) */}
      {showDualWorkbookHeader && (
        <div className={`z-20 flex shrink-0 items-center justify-between gap-2 border-b px-3 py-1.5 text-xs ${headerCls}`}>
          <div className="min-w-0 flex items-center gap-1.5">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                isActivePane ? 'bg-indigo-500' : 'bg-slate-400/70'
              }`}
            />
            <span
              className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                isActivePane
                  ? 'bg-indigo-600 text-white'
                  : isDark
                    ? 'bg-slate-800 text-slate-300'
                    : 'bg-slate-200 text-slate-700'
              }`}
            >
              {pane === 'left'
                ? isActivePane
                  ? t('split.workspace.leftActive')
                  : t('split.workspace.leftInactive')
                : isActivePane
                  ? t('split.workspace.rightActive')
                  : t('split.workspace.rightInactive')}
            </span>
            {pane === 'right' ? (
              <select
                value={workbook.id}
                onMouseDown={(e) => e.stopPropagation()}
                onChange={(e) => void setRightWorkbookId(e.target.value)}
                className={`max-w-[165px] truncate rounded-md border px-2 py-0.5 text-xs font-semibold outline-none ${
                  isDark
                    ? 'border-slate-700 bg-slate-900 text-slate-100'
                    : 'border-slate-300 bg-white text-slate-800'
                }`}
              >
                {workbookList.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="truncate font-bold">{workbook.name}</span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              data-copy-from-active-pane={isActivePane ? 'true' : undefined}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => void copySelectedBranchToOtherPane()}
              title={t('split.workspace.copyBranchTitle')}
              className={`flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold transition ${
                isDark
                  ? 'bg-indigo-500/20 text-indigo-300 hover:bg-indigo-500/30'
                  : 'bg-indigo-100 text-indigo-700 hover:bg-indigo-200'
              }`}
            >
              <ArrowLeftRight className="h-3 w-3" />
              <span>
                {isActivePane
                  ? t('split.workspace.copyToOther')
                  : t('split.workspace.copyToHere')}
              </span>
            </button>
            {pane === 'right' && (
              <button
                type="button"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={onCloseSplit}
                title={t('split.workspace.closeSplitViewTitle')}
                className="rounded-md p-1 opacity-65 hover:bg-slate-500/15 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Dual-View Synchronized Second Perspective Header */}
      {showDualViewHeader && (
        <div className={`z-20 flex shrink-0 items-center justify-between gap-2 border-b px-3 py-1.5 text-xs ${headerCls}`}>
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
            <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
            <span className="shrink-0 font-bold">{t('split.workspace.syncViewTitle')}</span>
            <div
              className={`ml-1 flex shrink-0 items-center rounded-lg p-0.5 text-[11px] font-semibold ${
                isDark ? 'bg-slate-800' : 'bg-slate-200/75'
              }`}
            >
              {(
                [
                  { id: 'mind-map', label: t('structure.mind-map'), icon: <Network className="h-3 w-3" /> },
                  { id: 'logic-right', label: t('split.workspace.view.logic'), icon: <GitBranch className="h-3 w-3" /> },
                  { id: 'tree-chart', label: t('structure.tree-chart'), icon: <ListTree className="h-3 w-3" /> },
                  { id: 'tree-table', label: t('structure.tree-table'), icon: <Table2 className="h-3 w-3" /> },
                  { id: 'outliner', label: t('split.workspace.view.outliner'), icon: <AlignLeft className="h-3 w-3" /> },
                ] as Array<{ id: SecondaryViewKind; label: string; icon: React.ReactNode }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-secondary-view-btn={opt.id}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => setSecondaryViewKind(opt.id)}
                  className={`flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 transition ${
                    secondaryViewKind === opt.id
                      ? isDark
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white text-indigo-600 shadow-xs'
                      : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  {opt.icon}
                  <span>{opt.label}</span>
                </button>
              ))}
              {workspaceViewExtensions.map((ext) => {
                const viewModeKey = toPluginViewMode(ext.id);
                const label = resolveLocalizedExtensionText(ext.title, locale, ext.id);
                return (
                  <button
                    key={viewModeKey}
                    type="button"
                    data-secondary-view-btn={viewModeKey}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={() => setSecondaryViewKind(viewModeKey)}
                    className={`flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 transition ${
                      secondaryViewKind === viewModeKey
                        ? isDark
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white text-indigo-600 shadow-xs'
                        : 'opacity-70 hover:opacity-100'
                    }`}
                  >
                    <PluginIcon icon={ext.icon} className="h-3 w-3 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={onCloseSplit}
            title={t('split.workspace.closeSplitViewTitle')}
            className="shrink-0 rounded-md p-1 opacity-65 hover:bg-slate-500/15 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Content Body: ALWAYS mounts real OutlinerView / TreeTableView / MindMapCanvas! */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {isActivePane && focusedTopicId && (
          <DrillDownBar
            sheet={sheet}
            focusedTopicId={focusedTopicId}
            theme={theme}
            onSelectBreadcrumb={(id) =>
              id === sheet.rootTopicId ? exitDrillDown() : drillDownTopic(id)
            }
            onExit={exitDrillDown}
          />
        )}

        {activePluginViewId ? (
          (() => {
            const pluginViewCtx: WorkspaceViewContext = {
              workbook,
              sheet,
              theme,
              isDark,
              locale,
              pane,
              isSecondaryView,
              isActivePane,
              selectedTopicId,
              selectedTopicIds,
              requestActivatePane: onActivate,
            };
            return (
              <PluginWorkspaceHost
                viewId={activePluginViewId}
                ctx={pluginViewCtx}
                onFallbackToCanvas={() => {
                  if (isSecondaryView) {
                    setSecondaryViewKind('tree-table');
                  } else {
                    setViewMode('canvas');
                  }
                }}
              />
            );
          })()
        ) : paneViewMode === 'outliner' ? (
          <OutlinerView
            isActivePane={isActivePane}
            workbookOverride={workbook}
            onRequestActivatePane={onActivate}
          />
        ) : effectiveStructure === 'tree-table' ? (
          <TreeTableView
            isActivePane={isActivePane}
            workbookOverride={workbook}
            onRequestActivatePane={onActivate}
          />
        ) : (
          <>
            <MindMapCanvas
              ref={bindCanvasRef}
              paneId={pane}
              isActivePane={isActivePane}
              workbookOverride={workbook}
              structureOverride={isSecondaryView ? effectiveStructure : undefined}
              onRequestActivatePane={onActivate}
              onZoomChange={setZoom}
              onVirtualizationStats={setVirtStats}
            />
            {isActivePane && (
              <BottomBar
                zoom={zoom}
                topicCount={topicCount}
                selectedTopicTitle={
                  (selectedTopicId ? sheet.topics[selectedTopicId]?.title : null) ??
                  sheet.topics[sheet.rootTopicId]?.title ??
                  null
                }
                selectedCount={selectedTopicIds.length}
                onFocusSelectedTopic={() => {
                  const targetId = selectedTopicId ?? sheet.rootTopicId;
                  if (targetId && sheet.topics[targetId]) {
                    jumpToMatch(sheet.id, targetId);
                  }
                }}
                virtualizationStats={virtStats}
                theme={theme}
                minimapOpen={minimapOpen}
                onToggleMinimap={toggleMinimap}
                onZoomIn={() => localCanvasRef.current?.zoomIn()}
                onZoomOut={() => localCanvasRef.current?.zoomOut()}
                onResetZoom={() => localCanvasRef.current?.resetZoom()}
                onFitToView={() => localCanvasRef.current?.fitToView()}
              />
            )}
          </>
        )}

        {isActivePane && zenMode && (
          <ZenOverlay sheet={sheet} theme={theme} onExit={() => setZenMode(false)} />
        )}

        {isActivePane && <SearchFilterBar theme={theme} />}
      </div>
    </section>
  );
};
