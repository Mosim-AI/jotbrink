import React, { useRef, useState } from 'react';
import {
  Camera,
  CheckSquare,
  GitBranchPlus,
  Link2,
  Pencil,
  Plus,
  SlidersHorizontal,
  StickyNote,
  Tag,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { compressImageFileToAttachment } from '../../core/imageUtils';
import type { MindMapTheme } from '../../core/themes';
import { getActiveSheet } from '../../core/treeOps';
import { useI18n } from '../../i18n';
import { useWorkbookStore } from '../../store/useWorkbookStore';

interface MobileTopicSheetProps {
  open: boolean;
  topicId: string | null;
  theme: MindMapTheme;
  onClose: () => void;
  onRequestEditTitle: (topicId: string) => void;
  onOpenInsertLink: () => void;
  onOpenInspector: () => void;
}

/**
 * 行動端／摺疊屏長按節點底部操作抽屜（Phase 13）：
 * 大拇指友善大按鍵，涵蓋編輯、＋子節點、＋同層、📷 拍照／選圖、🔗 貼連結、任務、標籤、備註與刪除。
 */
export const MobileTopicSheet: React.FC<MobileTopicSheetProps> = ({
  open,
  topicId,
  theme,
  onClose,
  onRequestEditTitle,
  onOpenInsertLink,
  onOpenInspector,
}) => {
  const { t } = useI18n();
  const workbook = useWorkbookStore((s) => s.workbook);
  const addChild = useWorkbookStore((s) => s.addChild);
  const addSibling = useWorkbookStore((s) => s.addSibling);
  const removeTopic = useWorkbookStore((s) => s.removeTopic);
  const cycleTopicTaskStatus = useWorkbookStore((s) => s.cycleTopicTaskStatus);
  const addTopicLabel = useWorkbookStore((s) => s.addTopicLabel);
  const pasteImageAttachment = useWorkbookStore((s) => s.pasteImageAttachment);
  const openNoteInSplit = useWorkbookStore((s) => s.openNoteInSplit);
  const undo = useWorkbookStore((s) => s.undo);
  const showToast = useWorkbookStore((s) => s.showToast);

  const [tagDraft, setTagDraft] = useState('');
  const cameraInputRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const sheet = getActiveSheet(workbook);
  const resolvedId = topicId && sheet.topics[topicId] ? topicId : sheet.rootTopicId;
  const topic = sheet.topics[resolvedId];
  if (!topic) return null;

  const isRoot = topic.id === sheet.rootTopicId;
  const isDark = theme.isDark;

  const handleCameraFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const att = await compressImageFileToAttachment(file);
      pasteImageAttachment(att, topic.id);
      onClose();
    } catch {
      showToast(t('mobile.sheet.imageFailedToast'));
    }
  };

  const btnCls = isDark
    ? 'border-slate-800 bg-slate-800/80 text-slate-100 active:bg-slate-700'
    : 'border-slate-200 bg-slate-50 text-slate-800 active:bg-slate-200';

  return (
    <div
      data-mobile-topic-sheet
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}
        className={`w-full max-w-lg rounded-t-3xl border-t px-4 pt-3 shadow-2xl ${
          isDark
            ? 'border-slate-700 bg-slate-900 text-slate-100'
            : 'border-slate-200 bg-white text-slate-900'
        }`}
      >
        {/* Drag Handle */}
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-400/40" />

        {/* Header */}
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-indigo-500">
              {t('mobile.sheet.headerLabel')}
            </div>
            <div className="truncate text-sm font-bold">{topic.title || t('topic.blank')}</div>
          </div>
          <button
            type="button"
            data-mobile-sheet-close
            onClick={onClose}
            className="rounded-full p-2 opacity-70 hover:bg-slate-500/15 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Hidden Native Android Camera / Photo Picker */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => void handleCameraFile(e)}
        />

        {/* Primary Action Grid */}
        <div className="grid grid-cols-3 gap-2 text-xs font-semibold">
          <button
            type="button"
            data-mobile-sheet-edit
            onClick={() => {
              onClose();
              onRequestEditTitle(topic.id);
            }}
            className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl border p-2 ${btnCls}`}
          >
            <Pencil className="h-4 w-4 text-indigo-500" />
            <span>{t('mobile.sheet.editText')}</span>
          </button>

          <button
            type="button"
            data-mobile-sheet-add-child
            onClick={() => {
              const created = addChild(topic.id, false);
              onClose();
              if (created) onRequestEditTitle(created);
            }}
            className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl border p-2 ${btnCls}`}
          >
            <Plus className="h-4 w-4 text-emerald-500" />
            <span>{t('mobile.sheet.addChild')}</span>
          </button>

          <button
            type="button"
            data-mobile-sheet-add-sibling
            disabled={isRoot}
            onClick={() => {
              const created = addSibling(topic.id, 'after', false);
              onClose();
              if (created) onRequestEditTitle(created);
            }}
            className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl border p-2 disabled:opacity-40 ${btnCls}`}
          >
            <GitBranchPlus className="h-4 w-4 text-sky-500" />
            <span>{t('mobile.sheet.addSibling')}</span>
          </button>

          <button
            type="button"
            data-mobile-sheet-camera
            onClick={() => cameraInputRef.current?.click()}
            className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl border p-2 ${btnCls}`}
          >
            <Camera className="h-4 w-4 text-violet-500" />
            <span>{t('mobile.sheet.photo')}</span>
          </button>

          <button
            type="button"
            data-mobile-sheet-link
            onClick={() => {
              onClose();
              onOpenInsertLink();
            }}
            className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl border p-2 ${btnCls}`}
          >
            <Link2 className="h-4 w-4 text-blue-500" />
            <span>{t('mobile.sheet.pasteLink')}</span>
          </button>

          <button
            type="button"
            data-mobile-sheet-task
            onClick={() => {
              cycleTopicTaskStatus(topic.id);
            }}
            className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl border p-2 ${btnCls}`}
          >
            <CheckSquare className="h-4 w-4 text-amber-500" />
            <span>{t('mobile.sheet.toggleTask')}</span>
          </button>

          <button
            type="button"
            data-mobile-sheet-inspector
            onClick={() => {
              onClose();
              onOpenInspector();
            }}
            className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl border p-2 ${btnCls}`}
          >
            <SlidersHorizontal className="h-4 w-4 text-indigo-500" />
            <span>{t('mobile.sheet.styleProps')}</span>
          </button>

          <button
            type="button"
            data-mobile-sheet-note
            onClick={() => {
              onClose();
              openNoteInSplit(topic.id, false);
            }}
            className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl border p-2 ${btnCls}`}
          >
            <StickyNote className="h-4 w-4 text-amber-500" />
            <span>{t('mobile.sheet.writeNote')}</span>
          </button>

          <button
            type="button"
            data-mobile-sheet-undo
            onClick={() => {
              undo();
              onClose();
            }}
            className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl border p-2 ${btnCls}`}
          >
            <Undo2 className="h-4 w-4 opacity-80" />
            <span>{t('common.undo')}</span>
          </button>
        </div>

        {/* Quick Tag Add */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (tagDraft.trim()) {
              addTopicLabel(topic.id, tagDraft);
              setTagDraft('');
              showToast(
                t('mobile.sheet.tagAddedToast', { tag: tagDraft.trim().replace(/^#/, '') })
              );
            }
          }}
          className="mt-3 flex items-center gap-2"
        >
          <div
            className={`flex flex-1 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs ${
              isDark ? 'border-slate-700 bg-slate-950' : 'border-slate-200 bg-slate-50'
            }`}
          >
            <Tag className="h-3.5 w-3.5 text-indigo-500" />
            <input
              value={tagDraft}
              onChange={(e) => setTagDraft(e.target.value)}
              placeholder={t('mobile.sheet.tagPlaceholder')}
              className="min-w-0 flex-1 bg-transparent outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white active:bg-indigo-500"
          >
            {t('mobile.sheet.addTagBtn')}
          </button>
        </form>

        {/* Delete Button */}
        {!isRoot && (
          <button
            type="button"
            data-mobile-sheet-delete
            onClick={() => {
              removeTopic(topic.id);
              onClose();
            }}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-2xl border border-rose-500/30 bg-rose-500/10 py-2.5 text-xs font-semibold text-rose-500 active:bg-rose-500/20"
          >
            <Trash2 className="h-4 w-4" />
            <span>{t('mobile.sheet.deleteBranch')}</span>
          </button>
        )}
      </div>
    </div>
  );
};
