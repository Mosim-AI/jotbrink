import React, { useState } from 'react';
import { Copy, Plus, X } from 'lucide-react';
import type { MindMapTheme } from '../../core/themes';
import {
  resolveDragDropPosition,
  type DropInsertPosition,
} from '../../core/uiReorder';
import { useI18n } from '../../i18n';
import { useWorkbookStore } from '../../store/useWorkbookStore';

interface SheetBarProps {
  theme: MindMapTheme;
}

export const SheetBar: React.FC<SheetBarProps> = ({ theme }) => {
  const sheets = useWorkbookStore((s) => s.workbook.sheets);
  const activeSheetId = useWorkbookStore((s) => s.workbook.activeSheetId);
  const switchSheet = useWorkbookStore((s) => s.switchSheet);
  const addSheet = useWorkbookStore((s) => s.addSheet);
  const renameSheet = useWorkbookStore((s) => s.renameSheet);
  const duplicateSheet = useWorkbookStore((s) => s.duplicateSheet);
  const removeSheet = useWorkbookStore((s) => s.removeSheet);
  const reorderSheets = useWorkbookStore((s) => s.reorderSheets);

  const [editingSheetId, setEditingSheetId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [draggingSheetId, setDraggingSheetId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    id: string;
    position: DropInsertPosition;
  } | null>(null);
  const { t } = useI18n();

  const isDark = theme.isDark;

  return (
    <footer
      className={`z-30 flex h-9 shrink-0 items-center justify-between border-t px-2.5 text-xs ${
        isDark
          ? 'border-slate-800 bg-slate-900/95 text-slate-300'
          : 'border-slate-200 bg-slate-50/95 text-slate-600'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
        {sheets.map((sheet, idx) => {
          const isActive = sheet.id === activeSheetId;
          const isEditing = editingSheetId === sheet.id;
          const canDrag = sheets.length > 1 && !isEditing;
          const isDragging = draggingSheetId === sheet.id;
          const dropPos = dropTarget?.id === sheet.id ? dropTarget.position : null;

          return (
            <div
              key={sheet.id}
              data-sheet-tab={sheet.id}
              data-drop-position={dropPos ?? undefined}
              role="button"
              tabIndex={isEditing ? -1 : 0}
              draggable={canDrag}
              onDragStart={(e) => {
                if (!canDrag) return;
                setDraggingSheetId(sheet.id);
                setDropTarget(null);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('application/x-jotbrink-sheet-tab', sheet.id);
                e.dataTransfer.setData('text/plain', sheet.id);
              }}
              onDragOver={(e) => {
                const sourceId =
                  draggingSheetId ?? e.dataTransfer.getData('application/x-jotbrink-sheet-tab');
                if (!sourceId || sourceId === sheet.id) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                const rect = e.currentTarget.getBoundingClientRect();
                const pos = resolveDragDropPosition(e.clientX, rect.left, rect.width);
                if (dropTarget?.id !== sheet.id || dropTarget.position !== pos) {
                  setDropTarget({ id: sheet.id, position: pos });
                }
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setDropTarget((prev) => (prev?.id === sheet.id ? null : prev));
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                const sourceId =
                  draggingSheetId || e.dataTransfer.getData('application/x-jotbrink-sheet-tab');
                const rect = e.currentTarget.getBoundingClientRect();
                const pos =
                  dropTarget?.id === sheet.id
                    ? dropTarget.position
                    : resolveDragDropPosition(e.clientX, rect.left, rect.width);
                setDraggingSheetId(null);
                setDropTarget(null);
                if (sourceId && sourceId !== sheet.id) {
                  reorderSheets(sourceId, sheet.id, pos);
                }
              }}
              onDragEnd={() => {
                setDraggingSheetId(null);
                setDropTarget(null);
              }}
              onClick={() => !isEditing && switchSheet(sheet.id)}
              onKeyDown={(e) => {
                if (isEditing) return;
                if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
                  e.preventDefault();
                  const neighborIdx = e.key === 'ArrowLeft' ? idx - 1 : idx + 1;
                  const neighbor = sheets[neighborIdx];
                  if (neighbor) {
                    reorderSheets(sheet.id, neighbor.id, e.key === 'ArrowLeft' ? 'before' : 'after');
                  }
                  return;
                }
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  switchSheet(sheet.id);
                }
              }}
              onDoubleClick={() => {
                setEditingSheetId(sheet.id);
                setNameDraft(sheet.title);
              }}
              title={
                sheets.length > 1
                  ? t('toolbar.sheet.renameAndDragTitle')
                  : t('toolbar.sheet.renameTitle')
              }
              className={`group relative flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2.5 font-medium transition ${
                isDragging ? 'opacity-45' : ''
              } ${
                isActive
                  ? isDark
                    ? 'bg-slate-800 text-indigo-400 shadow-xs ring-1 ring-indigo-500/40'
                    : 'bg-white text-indigo-600 shadow-xs ring-1 ring-slate-200'
                  : isDark
                    ? 'hover:bg-slate-800/60'
                    : 'hover:bg-slate-200/60'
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
              {isEditing ? (
                <input
                  autoFocus
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onBlur={() => {
                    renameSheet(sheet.id, nameDraft);
                    setEditingSheetId(null);
                  }}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') {
                      renameSheet(sheet.id, nameDraft);
                      setEditingSheetId(null);
                    } else if (e.key === 'Escape') {
                      setEditingSheetId(null);
                    }
                  }}
                  className="w-24 rounded border border-indigo-500 bg-transparent px-1 text-xs outline-none"
                />
              ) : (
                <span className="max-w-[140px] truncate">{sheet.title}</span>
              )}

              {!isEditing && (
                <div className="flex items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                  <button
                    type="button"
                    draggable={false}
                    title={t('toolbar.sheet.duplicateTitle')}
                    onClick={(e) => {
                      e.stopPropagation();
                      duplicateSheet(sheet.id);
                    }}
                    className="rounded p-0.5 hover:bg-slate-500/20"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                  {sheets.length > 1 && (
                    <button
                      type="button"
                      draggable={false}
                      title={t('toolbar.sheet.deleteTitle')}
                      onClick={(e) => {
                        e.stopPropagation();
                        removeSheet(sheet.id);
                      }}
                      className="rounded p-0.5 text-rose-500 hover:bg-rose-500/20"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}

        <button
          type="button"
          onClick={() => addSheet()}
          title={t('toolbar.sheet.addTitle')}
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition ${
            isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-200/70'
          }`}
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="hidden shrink-0 items-center gap-2 pl-3 text-[11px] opacity-65 sm:flex">
        <span>
          {sheets.length === 1
            ? t('toolbar.sheet.totalCountSingle')
            : t('toolbar.sheet.totalCount', { count: sheets.length })}
        </span>
      </div>
    </footer>
  );
};
