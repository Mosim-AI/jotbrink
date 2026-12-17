import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Download,
  FilePlus2,
  FolderOpen,
  GitBranch,
  GripVertical,
  HardDrive,
  History,
  LayoutTemplate,
  Link2,
  ListTree,
  Network,
  RotateCcw,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { getLinkDisplayModeMeta } from '../../core/linkDisplay';
import type { MindMapTheme } from '../../core/themes';
import {
  clearPersistedOrder,
  loadRawPersistedOrder,
  mergeOrderedIds,
  reorderArrayByIds,
  resolveDragDropPosition,
  savePersistedOrder,
  UI_ORDER_CHANGED_EVENT,
  type DropInsertPosition,
} from '../../core/uiReorder';
import { useI18n } from '../../i18n';
import { parseWorkbookFromJson } from '../../io/jsonCodec';
import { importMarkdownToWorkbook } from '../../io/markdownCodec';
import { importOpmlToWorkbook } from '../../io/opmlCodec';
import { importXmindArchive } from '../../io/xmindCodec';
import { useWorkbookStore } from '../../store/useWorkbookStore';

interface FileDrawerProps {
  open: boolean;
  theme: MindMapTheme;
  onOpenTemplates: () => void;
  onOpenExport: () => void;
  onOpenHistory: () => void;
  onClose: () => void;
}

export const FileDrawer: React.FC<FileDrawerProps> = ({
  open,
  theme,
  onOpenTemplates,
  onOpenExport,
  onOpenHistory,
  onClose,
}) => {
  const { t, locale, formatDateTime } = useI18n();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeId = useWorkbookStore((s) => s.workbook.id);
  const workbookList = useWorkbookStore((s) => s.workbookList);
  const diskSynced = useWorkbookStore((s) => s.diskSynced);
  const diskWorkbooksDir = useWorkbookStore((s) => s.diskWorkbooksDir);
  const createNewWorkbook = useWorkbookStore((s) => s.createNewWorkbook);
  const openWorkbook = useWorkbookStore((s) => s.openWorkbook);
  const duplicateWorkbook = useWorkbookStore((s) => s.duplicateWorkbook);
  const removeWorkbook = useWorkbookStore((s) => s.removeWorkbook);
  const importWorkbookObject = useWorkbookStore((s) => s.importWorkbookObject);
  const showToast = useWorkbookStore((s) => s.showToast);

  const [customOrder, setCustomOrder] = useState<string[] | null>(() =>
    loadRawPersistedOrder('fileDrawer')
  );
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    id: string;
    position: DropInsertPosition;
  } | null>(null);

  useEffect(() => {
    const syncOrder = () => setCustomOrder(loadRawPersistedOrder('fileDrawer'));
    window.addEventListener(UI_ORDER_CHANGED_EVENT, syncOrder);
    return () => window.removeEventListener(UI_ORDER_CHANGED_EVENT, syncOrder);
  }, []);

  const orderedWorkbooks = useMemo(() => {
    if (!customOrder || customOrder.length === 0) return workbookList;
    const byId = new Map(workbookList.map((w) => [w.id, w]));
    const orderedIds = mergeOrderedIds(
      customOrder,
      workbookList.map((w) => w.id),
      { placeNewFirst: true }
    );
    return orderedIds.map((id) => byId.get(id)!).filter(Boolean);
  }, [workbookList, customOrder]);

  if (!open) return null;

  const isDark = theme.isDark;

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const lower = file.name.toLowerCase();
      const baseName = file.name.replace(/\.(xmind|opml|md|markdown|txt|json|jotbrink\.json|mindflow\.json)$/i, '');
      let wb;
      if (lower.endsWith('.xmind')) {
        const buf = await file.arrayBuffer();
        wb = await importXmindArchive(buf, baseName);
      } else if (lower.endsWith('.opml') || lower.endsWith('.xml')) {
        const text = await file.text();
        wb = importOpmlToWorkbook(text, baseName);
      } else if (lower.endsWith('.md') || lower.endsWith('.markdown') || lower.endsWith('.txt')) {
        const text = await file.text();
        wb = importMarkdownToWorkbook(text, baseName);
      } else {
        const text = await file.text();
        wb = parseWorkbookFromJson(text);
      }
      await importWorkbookObject(wb);
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('sidebar.files.importFailed'));
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="fixed inset-0 bg-slate-950/40 backdrop-blur-xs" onClick={onClose} />

      <aside
        className={`relative z-10 flex h-full w-80 max-w-[85vw] flex-col border-r shadow-2xl ${
          isDark
            ? 'border-slate-800 bg-slate-900 text-slate-100'
            : 'border-slate-200 bg-white text-slate-800'
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-400/20 px-4 py-3.5">
          <div className="flex items-center gap-2 font-bold">
            <FolderOpen className="h-4 w-4 text-indigo-500" />
            <span>{t('sidebar.files.title')}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            title={t('common.close')}
            className={`rounded-lg p-1 transition ${
              isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2 p-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                void createNewWorkbook().then(() => onClose());
              }}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-500"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              <span>{t('sidebar.files.newBlank')}</span>
            </button>

            <button
              type="button"
              data-file-drawer-import
              onClick={() => fileInputRef.current?.click()}
              title={t('sidebar.files.importTitle')}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                isDark
                  ? 'border-slate-700 bg-slate-800 hover:bg-slate-700'
                  : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
              }`}
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t('sidebar.files.importBtn')}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-file-drawer-export
              onClick={() => {
                onClose();
                onOpenExport();
              }}
              title={t('toolbar.export.title')}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                isDark
                  ? 'border-slate-700 bg-slate-800 hover:bg-slate-700'
                  : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{t('sidebar.files.exportBtn')}</span>
            </button>

            <button
              type="button"
              data-file-drawer-history
              data-open-history
              onClick={() => {
                onClose();
                onOpenHistory();
              }}
              title={t('toolbar.history.title')}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                isDark
                  ? 'border-slate-700 bg-slate-800 hover:bg-slate-700'
                  : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              <span>{t('sidebar.files.historyBtn')}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenTemplates();
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-3 py-2 text-xs font-semibold text-indigo-500 transition hover:bg-indigo-500/20"
          >
            <LayoutTemplate className="h-3.5 w-3.5" />
            <span>{t('sidebar.files.fromTemplates')}</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xmind,.opml,.json,.jotbrink.json,.mindflow.json,.md,.markdown,.txt,application/json,text/markdown,text/xml"
            onChange={handleImportFile}
            className="hidden"
          />
        </div>

        {orderedWorkbooks.length > 1 && (
          <div className="flex items-center justify-between gap-2 px-3.5 pb-1.5 text-[10.5px]">
            <span className="opacity-55">
              {customOrder ? t('sidebar.files.manualOrderActive') : t('sidebar.files.dragOrderHint')}
            </span>
            {customOrder && (
              <button
                type="button"
                data-file-drawer-reset-order
                onClick={() => {
                  clearPersistedOrder('fileDrawer');
                  setCustomOrder(null);
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold text-indigo-500 transition hover:bg-indigo-500/10"
              >
                <RotateCcw className="h-3 w-3" />
                <span>{t('sidebar.files.resetOrder')}</span>
              </button>
            )}
          </div>
        )}

        <div className="flex-1 space-y-1.5 overflow-y-auto px-3 pb-4">
          {orderedWorkbooks.map((item) => {
            const isActive = item.id === activeId;
            const canDrag = orderedWorkbooks.length > 1;
            const isDragging = draggingId === item.id;
            const dropPos = dropTarget?.id === item.id ? dropTarget.position : null;
            return (
              <div
                key={item.id}
                data-file-drawer-item={item.id}
                data-drop-position={dropPos ?? undefined}
                draggable={canDrag}
                onDragStart={(e) => {
                  if (!canDrag) return;
                  setDraggingId(item.id);
                  setDropTarget(null);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('application/x-jotbrink-file-drawer', item.id);
                  e.dataTransfer.setData('text/plain', item.id);
                }}
                onDragOver={(e) => {
                  const sourceId =
                    draggingId ?? e.dataTransfer.getData('application/x-jotbrink-file-drawer');
                  if (!sourceId || sourceId === item.id) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  const rect = e.currentTarget.getBoundingClientRect();
                  const pos = resolveDragDropPosition(e.clientY, rect.top, rect.height);
                  if (dropTarget?.id !== item.id || dropTarget.position !== pos) {
                    setDropTarget({ id: item.id, position: pos });
                  }
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setDropTarget((prev) => (prev?.id === item.id ? null : prev));
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const sourceId =
                    draggingId || e.dataTransfer.getData('application/x-jotbrink-file-drawer');
                  const rect = e.currentTarget.getBoundingClientRect();
                  const pos =
                    dropTarget?.id === item.id
                      ? dropTarget.position
                      : resolveDragDropPosition(e.clientY, rect.top, rect.height);
                  setDraggingId(null);
                  setDropTarget(null);
                  if (sourceId && sourceId !== item.id) {
                    const currentIds = orderedWorkbooks.map((w) => w.id);
                    const nextIds = reorderArrayByIds(currentIds, sourceId, item.id, pos);
                    setCustomOrder(nextIds);
                    savePersistedOrder('fileDrawer', nextIds);
                  }
                }}
                onDragEnd={() => {
                  setDraggingId(null);
                  setDropTarget(null);
                }}
                onClick={() => {
                  if (!isActive) {
                    void openWorkbook(item.id).then(() => onClose());
                  } else {
                    onClose();
                  }
                }}
                className={`group relative flex cursor-pointer items-start justify-between rounded-xl border p-3 transition ${
                  isDragging ? 'opacity-45' : ''
                } ${
                  isActive
                    ? 'border-indigo-500/60 bg-indigo-500/10'
                    : isDark
                      ? 'border-slate-800 bg-slate-900/60 hover:border-slate-700 hover:bg-slate-800/70'
                      : 'border-slate-200/80 bg-white hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                {dropPos === 'before' && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-1 left-2 right-2 z-20 h-0.5 rounded-full bg-indigo-500 shadow-[0_0_6px_rgba(99,102,241,0.75)]"
                  />
                )}
                {dropPos === 'after' && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-1 left-2 right-2 z-20 h-0.5 rounded-full bg-indigo-500 shadow-[0_0_6px_rgba(99,102,241,0.75)]"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    {canDrag && (
                      <GripVertical
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0 cursor-grab opacity-30 transition group-hover:opacity-75"
                      />
                    )}
                    {item.structure === 'tree-table' ? (
                      <Table2 className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                    ) : item.structure === 'tree-chart' ? (
                      <ListTree className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                    ) : item.structure === 'logic-right' || item.structure === 'logic-left' ? (
                      <GitBranch className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                    ) : (
                      <Network className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                    )}
                    <span className="truncate text-sm font-semibold">{item.name}</span>
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] opacity-65">
                    <span>{t('sidebar.files.topicCount', { count: item.topicCount })}</span>
                    <span>·</span>
                    <span>
                      {formatDateTime(item.updatedAt, {
                        month: 'numeric',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: false,
                      })}
                    </span>
                  </div>

                  <div className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-slate-500/10 px-1.5 py-0.5 text-[10px] font-medium">
                    <Link2 className="h-2.5 w-2.5 text-indigo-500" />
                    <span>
                      {item.linkDisplayMode === 'inherit'
                        ? t('sidebar.files.linkInherit')
                        : t('sidebar.files.linkCustom', {
                            mode: getLinkDisplayModeMeta(item.linkDisplayMode, locale).shortLabel,
                          })}
                    </span>
                  </div>
                </div>

                <div className="ml-2 flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                  <button
                    type="button"
                    title={t('sidebar.files.duplicateTitle')}
                    onClick={(e) => {
                      e.stopPropagation();
                      void duplicateWorkbook(item.id);
                    }}
                    className={`rounded-md p-1.5 transition ${
                      isDark ? 'hover:bg-slate-700' : 'hover:bg-slate-200/80'
                    }`}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title={t('sidebar.files.deleteTitle')}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (window.confirm(t('sidebar.files.deleteConfirm', { name: item.name }))) {
                        void removeWorkbook(item.id);
                      }
                    }}
                    className="rounded-md p-1.5 text-rose-500 transition hover:bg-rose-500/15"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="border-t border-slate-400/20 px-4 py-2.5 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-semibold">
              <HardDrive
                className={`h-3.5 w-3.5 ${diskSynced ? 'text-emerald-500' : 'opacity-60'}`}
              />
              <span>
                {diskSynced
                  ? t('sidebar.files.diskProtected')
                  : t('sidebar.files.browserCache')}
              </span>
            </div>
            {diskSynced && (
              <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-500">
                {t('sidebar.files.synced')}
              </span>
            )}
          </div>
          <div className="mt-1 truncate font-mono text-[10px] opacity-60">
            {diskWorkbooksDir || '~/.jotbrink/workbooks'}
          </div>
        </div>
      </aside>
    </div>
  );
};
