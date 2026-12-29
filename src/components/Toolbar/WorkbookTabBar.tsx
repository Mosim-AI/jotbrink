import React, { useState } from 'react';
import {
  Columns2,
  FileText,
  LayoutPanelLeft,
  Plus,
  Square,
  StickyNote,
  Users,
  X,
} from 'lucide-react';
import type { MindMapTheme } from '../../core/themes';
import {
  resolveDragDropPosition,
  type DropInsertPosition,
} from '../../core/uiReorder';
import { useI18n } from '../../i18n';
import { resolveLocalCollabIdentity, usePresenceStore } from '../../store/usePresenceStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useWorkbookStore, type SplitMode } from '../../store/useWorkbookStore';

interface WorkbookTabBarProps {
  theme: MindMapTheme;
  onOpenCollab?: () => void;
}

export function isSplitModeOptionSelected(optId: SplitMode, splitMode: SplitMode): boolean {
  return optId === 'off' ? splitMode === 'off' || splitMode === 'note' : splitMode === optId;
}

export function getSplitModeClickOptions(
  optId: SplitMode,
): { keepNotePane?: boolean } | undefined {
  return optId === 'off' ? { keepNotePane: true } : undefined;
}

export const WorkbookTabBar: React.FC<WorkbookTabBarProps> = ({ theme, onOpenCollab }) => {
  const workbook = useWorkbookStore((s) => s.workbook);
  const openWorkbookIds = useWorkbookStore((s) => s.openWorkbookIds);
  const openWorkbooks = useWorkbookStore((s) => s.openWorkbooks);
  const workbookList = useWorkbookStore((s) => s.workbookList);
  const collabStatus = useWorkbookStore((s) => s.collabStatus);
  const collabClientId = useWorkbookStore((s) => s.collabClientId);
  const splitMode = useWorkbookStore((s) => s.splitMode);
  const notePaneOpen = useWorkbookStore((s) => s.notePaneOpen);
  const leftWorkbookId = useWorkbookStore((s) => s.leftWorkbookId);
  const rightWorkbookId = useWorkbookStore((s) => s.rightWorkbookId);
  const switchWorkbookTab = useWorkbookStore((s) => s.switchWorkbookTab);
  const closeWorkbookTab = useWorkbookStore((s) => s.closeWorkbookTab);
  const reorderWorkbookTabs = useWorkbookStore((s) => s.reorderWorkbookTabs);
  const createNewWorkbook = useWorkbookStore((s) => s.createNewWorkbook);
  const setSplitMode = useWorkbookStore((s) => s.setSplitMode);
  const toggleNotePane = useWorkbookStore((s) => s.toggleNotePane);
  const isNoteOpen = notePaneOpen || splitMode === 'note';

  const [draggingTabId, setDraggingTabId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    id: string;
    position: DropInsertPosition;
  } | null>(null);

  const settings = useSettingsStore((s) => s.settings);
  const { t } = useI18n();
  const wsConnected = usePresenceStore((s) => s.wsConnected);
  const peersMap = usePresenceStore((s) => s.peers);
  const selfIdentity = resolveLocalCollabIdentity(collabClientId, settings);
  const sameWbRemotePeers = Object.values(peersMap).filter((p) => p.workbookId === workbook.id);
  const totalLivePeers = Math.max(collabStatus.sameWorkbookPeers, sameWbRemotePeers.length + 1);
  const anyConnected = wsConnected || collabStatus.connected;

  const isDark = theme.isDark;

  const barCls = isDark
    ? 'border-slate-800 bg-slate-950/90 text-slate-300'
    : 'border-slate-200/90 bg-slate-100/90 text-slate-700';

  const getTabTitle = (id: string) =>
    openWorkbooks[id]?.name ??
    (workbook.id === id ? workbook.name : undefined) ??
    workbookList.find((w) => w.id === id)?.name ??
    t('workbook.untitled');

  return (
    <div
      data-workbook-tabbar
      className={`z-30 flex h-9 shrink-0 items-center justify-between gap-2 border-b px-2.5 text-xs select-none ${barCls}`}
    >
      {/* Left: Open Workbook Tabs */}
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-1">
        {openWorkbookIds.map((id, idx) => {
          const isActive = workbook.id === id;
          const isLeft = splitMode === 'workbook' && leftWorkbookId === id;
          const isRight = splitMode === 'workbook' && rightWorkbookId === id;
          const title = getTabTitle(id);
          const canDrag = openWorkbookIds.length > 1;
          const isDragging = draggingTabId === id;
          const dropPos = dropTarget?.id === id ? dropTarget.position : null;

          return (
            <div
              key={id}
              data-workbook-tab={id}
              data-drop-position={dropPos ?? undefined}
              role="button"
              tabIndex={0}
              draggable={canDrag}
              title={canDrag ? t('toolbar.tab.dragHint') : title}
              onDragStart={(e) => {
                if (!canDrag) return;
                setDraggingTabId(id);
                setDropTarget(null);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('application/x-jotbrink-workbook-tab', id);
                e.dataTransfer.setData('text/plain', id);
              }}
              onDragOver={(e) => {
                const sourceId =
                  draggingTabId ?? e.dataTransfer.getData('application/x-jotbrink-workbook-tab');
                if (!sourceId || sourceId === id) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                const rect = e.currentTarget.getBoundingClientRect();
                const pos = resolveDragDropPosition(e.clientX, rect.left, rect.width);
                if (dropTarget?.id !== id || dropTarget.position !== pos) {
                  setDropTarget({ id, position: pos });
                }
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setDropTarget((prev) => (prev?.id === id ? null : prev));
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                const sourceId =
                  draggingTabId || e.dataTransfer.getData('application/x-jotbrink-workbook-tab');
                const rect = e.currentTarget.getBoundingClientRect();
                const pos =
                  dropTarget?.id === id
                    ? dropTarget.position
                    : resolveDragDropPosition(e.clientX, rect.left, rect.width);
                setDraggingTabId(null);
                setDropTarget(null);
                if (sourceId && sourceId !== id) {
                  reorderWorkbookTabs(sourceId, id, pos);
                }
              }}
              onDragEnd={() => {
                setDraggingTabId(null);
                setDropTarget(null);
              }}
              onClick={() => void switchWorkbookTab(id)}
              onKeyDown={(e) => {
                if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
                  e.preventDefault();
                  const neighborIdx = e.key === 'ArrowLeft' ? idx - 1 : idx + 1;
                  const neighborId = openWorkbookIds[neighborIdx];
                  if (neighborId) {
                    reorderWorkbookTabs(id, neighborId, e.key === 'ArrowLeft' ? 'before' : 'after');
                  }
                  return;
                }
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  void switchWorkbookTab(id);
                }
              }}
              className={`group relative flex h-7 max-w-[200px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 transition ${
                isDragging ? 'opacity-45' : ''
              } ${
                isActive
                  ? isDark
                    ? 'border-indigo-500/60 bg-slate-900 text-white shadow-xs'
                    : 'border-indigo-400/60 bg-white text-indigo-700 shadow-xs'
                  : isDark
                    ? 'border-transparent bg-slate-900/40 text-slate-400 hover:bg-slate-800/80 hover:text-slate-200'
                    : 'border-transparent bg-slate-200/50 text-slate-600 hover:bg-white/70 hover:text-slate-900'
              }`}
            >
              {dropPos === 'before' && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -left-1 top-1 bottom-1 z-20 w-0.5 rounded-full bg-indigo-500 shadow-[0_0_6px_rgba(99,102,241,0.75)]"
                />
              )}
              {dropPos === 'after' && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-1 top-1 bottom-1 z-20 w-0.5 rounded-full bg-indigo-500 shadow-[0_0_6px_rgba(99,102,241,0.75)]"
                />
              )}
              <FileText className="h-3 w-3 shrink-0 opacity-70" />
              <span className="truncate font-semibold">{title}</span>
              {isLeft && (
                <span
                  className={`shrink-0 rounded px-1 py-0.2 text-[9px] font-bold ${
                    isDark ? 'bg-indigo-500/25 text-indigo-300' : 'bg-indigo-100 text-indigo-700'
                  }`}
                >
                  {t('toolbar.tab.leftBadge')}
                </span>
              )}
              {isRight && (
                <span
                  className={`shrink-0 rounded px-1 py-0.2 text-[9px] font-bold ${
                    isDark ? 'bg-emerald-500/25 text-emerald-300' : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  {t('toolbar.tab.rightBadge')}
                </span>
              )}
              {openWorkbookIds.length > 1 && (
                <button
                  type="button"
                  draggable={false}
                  title={t('toolbar.tab.closeTitle')}
                  onClick={(e) => {
                    e.stopPropagation();
                    void closeWorkbookTab(id);
                  }}
                  className="ml-0.5 rounded p-0.5 opacity-0 transition hover:bg-slate-500/20 group-hover:opacity-80 hover:!opacity-100"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}

        <button
          type="button"
          data-new-workbook-tab
          onClick={() => void createNewWorkbook()}
          title={t('toolbar.tab.newTitle')}
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition ${
            isDark ? 'hover:bg-slate-800 text-slate-400 hover:text-white' : 'hover:bg-white text-slate-500 hover:text-slate-900'
          }`}
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Right: Realtime Presence & Collab Status Pill + Split View Controls */}
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={() => onOpenCollab?.()}
          data-collab-status-pill
          data-collab-connected={anyConnected ? 'true' : 'false'}
          data-collab-ws-connected={wsConnected ? 'true' : 'false'}
          data-collab-peers={String(totalLivePeers)}
          data-collab-revision={String(workbook.revision ?? 0)}
          title={
            anyConnected
              ? t('toolbar.collab.connectedTitle', {
                  transport: wsConnected
                    ? t('toolbar.collab.transportWs')
                    : t('toolbar.collab.transportHttp'),
                  peers: totalLivePeers,
                  rev: workbook.revision ?? 0,
                })
              : t('toolbar.collab.offlineTitle')
          }
          className={`flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold transition hover:brightness-95 ${
            !anyConnected
              ? isDark
                ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                : 'border-amber-300 bg-amber-50 text-amber-700'
              : totalLivePeers > 1
                ? isDark
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-emerald-300 bg-emerald-50 text-emerald-700'
                : isDark
                  ? 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              anyConnected ? 'bg-emerald-500' : 'bg-amber-500'
            }`}
          />
          <span className="flex -space-x-1">
            <span
              className="h-3 w-3 rounded-full border border-white/80"
              style={{ backgroundColor: selfIdentity.color }}
              title={t('toolbar.collab.selfTooltip', { name: selfIdentity.name })}
            />
            {sameWbRemotePeers.slice(0, 3).map((peer) => (
              <span
                key={peer.clientId}
                className="h-3 w-3 rounded-full border border-white/80"
                style={{ backgroundColor: peer.color }}
                title={peer.name}
              />
            ))}
          </span>
          {anyConnected ? (
            totalLivePeers > 1 ? (
              <>
                <Users className="h-3 w-3 shrink-0" />
                <span>
                  {t('toolbar.collab.multiLive', {
                    peers: totalLivePeers,
                    rev: workbook.revision ?? 0,
                  })}
                </span>
              </>
            ) : (
              <span>{t('toolbar.collab.singleLive', { rev: workbook.revision ?? 0 })}</span>
            )
          ) : (
            <span>{t('toolbar.collab.offline')}</span>
          )}
        </button>

        <div className="flex shrink-0 items-center gap-1">
          <span className="hidden text-[10px] font-semibold opacity-55 lg:inline">
            {t('toolbar.split.label')}
          </span>
        <div
          className={`flex items-center rounded-lg p-0.5 text-[11px] font-semibold ${
            isDark ? 'bg-slate-900' : 'bg-slate-200/80'
          }`}
        >
          {(
            [
              {
                id: 'off',
                label: t('toolbar.split.off'),
                title: t('toolbar.split.offTitle'),
                icon: <Square className="h-3 w-3" />,
              },
              {
                id: 'workbook',
                label: t('toolbar.split.workbook'),
                title: t('toolbar.split.workbookTitle'),
                icon: <Columns2 className="h-3 w-3" />,
              },
              {
                id: 'view',
                label: t('toolbar.split.view'),
                title: t('toolbar.split.viewTitle'),
                icon: <LayoutPanelLeft className="h-3 w-3" />,
              },
            ] as Array<{ id: SplitMode; label: string; title: string; icon: React.ReactNode }>
          ).map((opt) => {
            const isSelected = isSplitModeOptionSelected(opt.id, splitMode);
            return (
              <button
                key={opt.id}
                type="button"
                data-split-mode-btn={opt.id}
                aria-pressed={isSelected}
                title={opt.title}
                onClick={() => void setSplitMode(opt.id, getSplitModeClickOptions(opt.id))}
                className={`flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 transition ${
                  isSelected
                    ? isDark
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-white text-indigo-600 shadow-xs'
                    : 'opacity-70 hover:opacity-100'
                }`}
              >
                {opt.icon}
                <span>{opt.label}</span>
              </button>
            );
          })}
          <span
            aria-hidden="true"
            className={`mx-0.5 h-3.5 w-px ${isDark ? 'bg-slate-700' : 'bg-slate-300'}`}
          />
          <button
            type="button"
            data-split-mode-btn="note"
            aria-pressed={isNoteOpen}
            title={t('toolbar.split.noteTitle')}
            onClick={() => toggleNotePane()}
            className={`flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 transition ${
              isNoteOpen
                ? isDark
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-white text-indigo-600 shadow-xs'
                : 'opacity-70 hover:opacity-100'
            }`}
          >
            <StickyNote className="h-3 w-3" />
            <span>{t('toolbar.split.note')}</span>
          </button>
        </div>
        </div>
      </div>
    </div>
  );
};
