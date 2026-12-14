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
import { getActiveSheet } from '../../core/treeOps';
import type { StructureType, Workbook } from '../../core/types';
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
import { SearchFilterBar } from '../Search/SearchFilterBar';
import { BottomBar } from '../Toolbar/BottomBar';
import { TreeTableView } from '../TreeTable/TreeTableView';

interface WorkspacePaneProps {
  pane: 'left' | 'right';
  workbook: Workbook | null;
  isActivePane: boolean;
  splitMode: SplitMode;
  isSecondaryView?: boolean;
  externalCanvasRef?: React.MutableRefObject<MindMapCanvasHandle | null>;
  onActivate: (selectTopicId?: string) => void;
  onCloseSplit: () => void;
}

/**
 * 統一的工作區面板元件（左右兩格皆直接掛載同一套正式 Canvas / TreeTable / Outliner）：
 * - 切換左右焦點時元件絕不卸載重掛、鏡頭座標完全保留（0px 偏移）
 * - 雙檔並排與同檔雙視角皆 100% 呈現完整標記、圖示、標籤、外框／概要／關聯線與縮圖卡片
 */
export const WorkspacePane: React.FC<WorkspacePaneProps> = ({
  pane,
  workbook,
  isActivePane,
  splitMode,
  isSecondaryView = false,
  externalCanvasRef,
  onActivate,
  onCloseSplit,
}) => {
  const localCanvasRef = useRef<MindMapCanvasHandle>(null);

  const storeViewMode = useWorkbookStore((s) => s.viewMode);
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
        <div className="mb-2 text-sm font-bold">尚未選擇第二份並排檔案</div>
        <p className="mb-4 max-w-xs text-xs opacity-65">
          目前磁碟中只有 1 份檔案，您可以直接建立新檔案在此並排檢視，或改用「同檔雙視角／MD 備註」。
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void createNewWorkbook('並排心智圖')}
            className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            <span>建立第二份檔案</span>
          </button>
          <button
            type="button"
            onClick={onCloseSplit}
            className="rounded-xl border border-slate-400/30 px-3.5 py-2 text-xs font-semibold hover:bg-slate-500/10"
          >
            關閉並排
          </button>
        </div>
      </section>
    );
  }

  const sheet = getActiveSheet(workbook);
  const isDark = theme.isDark;
  const topicCount = Object.keys(sheet.topics).length;

  const paneViewMode = isSecondaryView
    ? secondaryViewKind === 'outliner'
      ? 'outliner'
      : 'canvas'
    : isActivePane
      ? storeViewMode
      : workbookRuntimes[workbook.id]?.viewMode ?? 'canvas';

  const effectiveStructure: StructureType = isSecondaryView
    ? secondaryViewKind === 'outliner'
      ? sheet.structure
      : secondaryViewKind
    : sheet.structure;

  const showDualWorkbookHeader = !zenMode && splitMode === 'workbook';
  const showDualViewHeader = !zenMode && isSecondaryView;
  const isSplitFrame = !zenMode && splitMode !== 'off';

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
                  ? '左側面板 · 焦點中'
                  : '左側面板（點擊切換焦點）'
                : isActivePane
                  ? '右側面板 · 焦點中'
                  : '右側面板（點擊切換焦點）'}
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
              title="將目前焦點面板選取的分支直接複製至對側檔案"
              className={`flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold transition ${
                isDark
                  ? 'bg-indigo-500/20 text-indigo-300 hover:bg-indigo-500/30'
                  : 'bg-indigo-100 text-indigo-700 hover:bg-indigo-200'
              }`}
            >
              <ArrowLeftRight className="h-3 w-3" />
              <span>{isActivePane ? '複製分支至對側' : '複製焦點分支至此'}</span>
            </button>
            {pane === 'right' && (
              <button
                type="button"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={onCloseSplit}
                title="關閉並排檢視"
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
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span className="font-bold">同步第二視角</span>
            <div
              className={`ml-1 flex items-center rounded-lg p-0.5 text-[11px] font-semibold ${
                isDark ? 'bg-slate-800' : 'bg-slate-200/75'
              }`}
            >
              {(
                [
                  { id: 'mind-map', label: '心智圖', icon: <Network className="h-3 w-3" /> },
                  { id: 'logic-right', label: '邏輯圖', icon: <GitBranch className="h-3 w-3" /> },
                  { id: 'tree-chart', label: '樹狀圖', icon: <ListTree className="h-3 w-3" /> },
                  { id: 'tree-table', label: '樹狀表格', icon: <Table2 className="h-3 w-3" /> },
                  { id: 'outliner', label: '大綱', icon: <AlignLeft className="h-3 w-3" /> },
                ] as Array<{ id: SecondaryViewKind; label: string; icon: React.ReactNode }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-secondary-view-btn={opt.id}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => setSecondaryViewKind(opt.id)}
                  className={`flex items-center gap-1 rounded-md px-2 py-0.5 transition ${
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
            </div>
          </div>
          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={onCloseSplit}
            title="關閉並排檢視"
            className="rounded-md p-1 opacity-65 hover:bg-slate-500/15 hover:opacity-100"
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

        {paneViewMode === 'outliner' ? (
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
