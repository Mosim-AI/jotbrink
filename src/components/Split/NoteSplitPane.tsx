import React, { useEffect, useMemo, useRef, useState } from 'react';
import Placeholder from '@tiptap/extension-placeholder';
import { TableKit } from '@tiptap/extension-table';
import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {
  Bold,
  CheckSquare,
  Code,
  Code2,
  Columns2,
  FileCode,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Pin,
  PinOff,
  Quote,
  Redo2,
  Sparkles,
  StickyNote,
  Strikethrough,
  Table2,
  Undo2,
  X,
} from 'lucide-react';
import type { MindMapTheme } from '../../core/themes';
import { markdownToTipTapHtml, tiptapJsonToMarkdown } from '../../core/tiptapMarkdown';
import { getActiveSheet } from '../../core/treeOps';
import { useI18n } from '../../i18n';
import { useWorkbookStore } from '../../store/useWorkbookStore';

interface NoteSplitPaneProps {
  theme: MindMapTheme;
  isActive: boolean;
  onActivate: () => void;
  onClose: () => void;
}

type NoteDisplayMode = 'visual' | 'split' | 'markdown';

export const NoteSplitPane: React.FC<NoteSplitPaneProps> = ({
  theme,
  isActive,
  onActivate,
  onClose,
}) => {
  const { t } = useI18n();
  const workbook = useWorkbookStore((s) => s.workbook);
  const openWorkbooks = useWorkbookStore((s) => s.openWorkbooks);
  const selectedTopicId = useWorkbookStore((s) => s.selectedTopicId);
  const notePinnedTarget = useWorkbookStore((s) => s.notePinnedTarget);
  const setNotePinnedTarget = useWorkbookStore((s) => s.setNotePinnedTarget);
  const updateNoteOnTarget = useWorkbookStore((s) => s.updateNoteOnTarget);

  const [mode, setMode] = useState<NoteDisplayMode>('visual');
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState('');

  const isDark = theme.isDark;

  // Resolve target workbook / sheet / topic (pinned OR dynamically following selection)
  const resolved = useMemo(() => {
    if (notePinnedTarget) {
      const pinnedWb =
        notePinnedTarget.workbookId === workbook.id
          ? workbook
          : openWorkbooks[notePinnedTarget.workbookId];
      const pinnedSheet = pinnedWb?.sheets.find((s) => s.id === notePinnedTarget.sheetId);
      const pinnedTopic = pinnedSheet?.topics[notePinnedTarget.topicId];
      if (pinnedWb && pinnedSheet && pinnedTopic) {
        return {
          wb: pinnedWb,
          sheet: pinnedSheet,
          topic: pinnedTopic,
          target: notePinnedTarget,
          isPinned: true,
        };
      }
    }

    const activeSheet = getActiveSheet(workbook);
    const activeTopic =
      selectedTopicId && activeSheet.topics[selectedTopicId]
        ? activeSheet.topics[selectedTopicId]
        : null;
    return {
      wb: workbook,
      sheet: activeSheet,
      topic: activeTopic,
      target: activeTopic
        ? { workbookId: workbook.id, sheetId: activeSheet.id, topicId: activeTopic.id }
        : null,
      isPinned: false,
    };
  }, [notePinnedTarget, workbook, openWorkbooks, selectedTopicId]);

  const targetKey = resolved.target
    ? `${resolved.target.workbookId}:${resolved.target.sheetId}:${resolved.target.topicId}`
    : 'none';
  const noteText = resolved.topic?.note ?? '';

  // Keep latest target & callback in refs so TipTap's onUpdate always writes to the right node
  const targetRef = useRef(resolved.target);
  targetRef.current = resolved.target;
  const targetKeyRef = useRef(targetKey);
  targetKeyRef.current = targetKey;
  const updateNoteRef = useRef(updateNoteOnTarget);
  updateNoteRef.current = updateNoteOnTarget;

  const lastSyncedRef = useRef<{ key: string; md: string }>({
    key: targetKey,
    md: noteText,
  });

  const visualPlaceholder = t('split.note.visualPlaceholder');
  const visualPlaceholderRef = useRef(visualPlaceholder);
  visualPlaceholderRef.current = visualPlaceholder;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4] },
        link: {
          openOnClick: false,
          autolink: true,
          HTMLAttributes: {
            target: '_blank',
            rel: 'noopener noreferrer',
          },
        },
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      TableKit.configure({
        table: { resizable: false },
      }),
      Placeholder.configure({
        placeholder: () => visualPlaceholderRef.current,
      }),
    ],
    content: markdownToTipTapHtml(noteText),
    editorProps: {
      attributes: {
        class: 'jotbrink-tiptap min-h-full px-5 py-4 focus:outline-none',
        'data-wysiwyg-editor': 'true',
      },
    },
    onUpdate: ({ editor: ed }) => {
      if (!targetRef.current) return;
      const md = tiptapJsonToMarkdown(ed.getJSON());
      lastSyncedRef.current = { key: targetKeyRef.current, md };
      updateNoteRef.current(targetRef.current, md);
    },
  });

  // Refresh TipTap placeholder decoration when locale changes
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    try {
      editor.view.dispatch(editor.state.tr);
    } catch {
      // Ignore if editor view is not mounted yet
    }
  }, [editor, visualPlaceholder]);

  // Sync external changes (switching topic, undo/redo, or editing raw Markdown in Split/Raw mode) into TipTap
  useEffect(() => {
    if (!editor) return;
    if (
      lastSyncedRef.current.key === targetKey &&
      lastSyncedRef.current.md === noteText
    ) {
      return;
    }
    lastSyncedRef.current = { key: targetKey, md: noteText };
    editor.commands.setContent(markdownToTipTapHtml(noteText), { emitUpdate: false });
  }, [editor, targetKey, noteText]);

  const breadcrumb = useMemo(() => {
    const names: string[] = [];
    let cur = resolved.topic ?? undefined;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      names.unshift(cur.title || t('topic.untitled'));
      cur = cur.parentId ? resolved.sheet.topics[cur.parentId] : undefined;
    }
    return names.join(' › ');
  }, [resolved, t]);

  const handleRawMarkdownChange = (nextText: string) => {
    if (!resolved.target) return;
    updateNoteOnTarget(resolved.target, nextText);
  };

  const handleApplyLink = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editor) return;
    const url = linkUrlInput.trim();
    if (!url) {
      editor.chain().focus().unsetLink().run();
    } else if (/^https?:\/\//i.test(url) || /^mailto:/i.test(url)) {
      editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href: `https://${url}` }).run();
    }
    setLinkUrlInput('');
    setLinkPopoverOpen(false);
  };

  const bgCls = isDark ? 'bg-slate-900 text-slate-100' : 'bg-white text-slate-800';
  const subBarCls = isDark
    ? 'border-slate-800 bg-slate-950/75'
    : 'border-slate-200/90 bg-slate-50/95';

  const toolbarBtnCls = (active = false) =>
    `rounded-md p-1.5 transition ${
      active
        ? isDark
          ? 'bg-indigo-600 text-white'
          : 'bg-indigo-100 text-indigo-700'
        : isDark
          ? 'text-slate-300 hover:bg-slate-800 hover:text-white'
          : 'text-slate-600 hover:bg-slate-200/75 hover:text-slate-900'
    }`;

  const charCount = noteText.length;
  const lineCount = noteText ? noteText.split(/\r?\n/).length : 0;

  if (!resolved.topic) {
    return (
      <section
        data-note-split-pane="open"
        data-note-empty-selection="true"
        onMouseDown={onActivate}
        className={`flex h-full flex-1 w-full min-w-0 flex-col overflow-hidden transition ${bgCls} ${
          isActive ? 'ring-2 ring-inset ring-indigo-500/70' : ''
        }`}
      >
        <div className={`flex items-center justify-between gap-2 border-b px-3.5 py-2 ${subBarCls}`}>
          <div className="min-w-0 flex items-center gap-2">
            <StickyNote className="h-4 w-4 shrink-0 text-indigo-500" />
            <span className="truncate text-xs font-bold">{resolved.wb.name}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            title={t('split.note.closeTitle')}
            className="rounded-lg p-1 opacity-65 transition hover:bg-slate-500/15 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex flex-1 items-center justify-center p-6 text-center text-xs opacity-65">
          {t('split.note.noSelection')}
        </div>
      </section>
    );
  }

  return (
    <section
      data-note-split-pane="open"
      onMouseDown={onActivate}
      className={`flex h-full flex-1 w-full min-w-0 flex-col overflow-hidden transition ${bgCls} ${
        isActive ? 'ring-2 ring-inset ring-indigo-500/70' : ''
      }`}
    >
      {/* Header */}
      <div className={`flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2 ${subBarCls}`}>
        <div className="min-w-0 flex items-center gap-2">
          <StickyNote className="h-4 w-4 shrink-0 text-indigo-500" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-xs font-bold">
                {t('split.note.headerTitle', {
                  title: resolved.topic?.title || t('topic.untitled'),
                })}
              </span>
              {resolved.isPinned && (
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold ${
                    isDark ? 'bg-amber-500/20 text-amber-300' : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {t('split.note.pinned')}
                </span>
              )}
            </div>
            <div className="truncate text-[10px] opacity-60">
              {resolved.wb.name} · {breadcrumb}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {/* Pin / Follow Toggle */}
          <button
            type="button"
            data-note-pin-toggle
            onClick={() =>
              setNotePinnedTarget(resolved.isPinned ? null : resolved.target)
            }
            title={
              resolved.isPinned
                ? t('split.note.unpinTitle')
                : t('split.note.pinTitle')
            }
            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
              resolved.isPinned
                ? isDark
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-amber-100 text-amber-800'
                : isDark
                  ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  : 'bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            {resolved.isPinned ? <Pin className="h-3 w-3" /> : <PinOff className="h-3 w-3" />}
            <span>
              {resolved.isPinned ? t('split.note.pinned') : t('split.note.following')}
            </span>
          </button>

          {/* Visual / Split / Raw Markdown Switcher */}
          <div
            className={`flex items-center rounded-lg p-0.5 text-[11px] font-semibold ${
              isDark ? 'bg-slate-800' : 'bg-slate-200/75'
            }`}
          >
            {(
              [
                {
                  id: 'visual',
                  label: t('split.note.mode.visual'),
                  title: t('split.note.mode.visualTitle'),
                  icon: <Sparkles className="h-3 w-3" />,
                },
                {
                  id: 'split',
                  label: t('split.note.mode.split'),
                  title: t('split.note.mode.splitTitle'),
                  icon: <Columns2 className="h-3 w-3" />,
                },
                {
                  id: 'markdown',
                  label: t('split.note.mode.markdown'),
                  title: t('split.note.mode.markdownTitle'),
                  icon: <FileCode className="h-3 w-3" />,
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-note-mode-btn={opt.id}
                title={opt.title}
                onClick={() => setMode(opt.id)}
                className={`flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 transition ${
                  mode === opt.id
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

          <button
            type="button"
            onClick={onClose}
            title={t('split.note.closeTitle')}
            className="rounded-lg p-1 opacity-65 transition hover:bg-slate-500/15 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Rich WYSIWYG Formatting Toolbar (Word / Notion style — zero Markdown memorization needed!) */}
      {mode !== 'markdown' && editor && (
        <div className={`relative flex flex-wrap items-center gap-0.5 border-b px-3 py-1.5 ${subBarCls}`}>
          <button
            type="button"
            title={t('split.note.toolbar.h1')}
            onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
            className={toolbarBtnCls(editor.isActive('heading', { level: 1 }))}
          >
            <Heading1 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            data-wysiwyg-btn="h2"
            title={t('split.note.toolbar.h2')}
            onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
            className={toolbarBtnCls(editor.isActive('heading', { level: 2 }))}
          >
            <Heading2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={t('split.note.toolbar.h3')}
            onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
            className={toolbarBtnCls(editor.isActive('heading', { level: 3 }))}
          >
            <Heading3 className="h-3.5 w-3.5" />
          </button>

          <div className="mx-1 h-4 w-px bg-slate-400/30" />

          <button
            type="button"
            data-wysiwyg-btn="bold"
            title={t('split.note.toolbar.bold')}
            onClick={() => editor.chain().focus().toggleBold().run()}
            className={toolbarBtnCls(editor.isActive('bold'))}
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={t('split.note.toolbar.italic')}
            onClick={() => editor.chain().focus().toggleItalic().run()}
            className={toolbarBtnCls(editor.isActive('italic'))}
          >
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={t('split.note.toolbar.strike')}
            onClick={() => editor.chain().focus().toggleStrike().run()}
            className={toolbarBtnCls(editor.isActive('strike'))}
          >
            <Strikethrough className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={t('split.note.toolbar.code')}
            onClick={() => editor.chain().focus().toggleCode().run()}
            className={toolbarBtnCls(editor.isActive('code'))}
          >
            <Code className="h-3.5 w-3.5" />
          </button>

          <div className="mx-1 h-4 w-px bg-slate-400/30" />

          <button
            type="button"
            title={t('split.note.toolbar.bulletList')}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            className={toolbarBtnCls(editor.isActive('bulletList'))}
          >
            <List className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={t('split.note.toolbar.orderedList')}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            className={toolbarBtnCls(editor.isActive('orderedList'))}
          >
            <ListOrdered className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            data-wysiwyg-btn="taskList"
            title={t('split.note.toolbar.taskList')}
            onClick={() => editor.chain().focus().toggleTaskList().run()}
            className={toolbarBtnCls(editor.isActive('taskList'))}
          >
            <CheckSquare className="h-3.5 w-3.5" />
          </button>

          <div className="mx-1 h-4 w-px bg-slate-400/30" />

          <button
            type="button"
            title={t('split.note.toolbar.blockquote')}
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
            className={toolbarBtnCls(editor.isActive('blockquote'))}
          >
            <Quote className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={t('split.note.toolbar.codeBlock')}
            onClick={() => editor.chain().focus().toggleCodeBlock().run()}
            className={toolbarBtnCls(editor.isActive('codeBlock'))}
          >
            <Code2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={t('split.note.toolbar.table')}
            onClick={() =>
              editor
                .chain()
                .focus()
                .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                .run()
            }
            className={toolbarBtnCls(editor.isActive('table'))}
          >
            <Table2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={t('split.note.toolbar.link')}
            onClick={() => {
              const currentHref = String(editor.getAttributes('link').href ?? '');
              setLinkUrlInput(currentHref);
              setLinkPopoverOpen((v) => !v);
            }}
            className={toolbarBtnCls(editor.isActive('link'))}
          >
            <Link2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={t('split.note.toolbar.hr')}
            onClick={() => editor.chain().focus().setHorizontalRule().run()}
            className={toolbarBtnCls(false)}
          >
            <Minus className="h-3.5 w-3.5" />
          </button>

          <div className="mx-1 h-4 w-px bg-slate-400/30" />

          <button
            type="button"
            title={t('split.note.toolbar.undo')}
            onClick={() => editor.chain().focus().undo().run()}
            disabled={!editor.can().undo()}
            className={`${toolbarBtnCls(false)} disabled:opacity-30`}
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={t('split.note.toolbar.redo')}
            onClick={() => editor.chain().focus().redo().run()}
            disabled={!editor.can().redo()}
            className={`${toolbarBtnCls(false)} disabled:opacity-30`}
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>

          {linkPopoverOpen && (
            <form
              onSubmit={handleApplyLink}
              className={`absolute left-3 top-full z-30 mt-1 flex items-center gap-1.5 rounded-xl border p-2 shadow-xl ${
                isDark ? 'border-slate-700 bg-slate-900' : 'border-slate-200 bg-white'
              }`}
            >
              <input
                type="text"
                autoFocus
                value={linkUrlInput}
                onChange={(e) => setLinkUrlInput(e.target.value)}
                placeholder={t('split.note.linkPlaceholder')}
                className={`w-60 rounded-lg border px-2 py-1 text-xs outline-none focus:border-indigo-500 ${
                  isDark
                    ? 'border-slate-700 bg-slate-950 text-slate-100'
                    : 'border-slate-200 bg-slate-50 text-slate-800'
                }`}
              />
              <button
                type="submit"
                className="rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                {t('common.apply')}
              </button>
              <button
                type="button"
                onClick={() => setLinkPopoverOpen(false)}
                className="rounded-lg px-1.5 py-1 text-xs opacity-65 hover:opacity-100"
              >
                {t('common.cancel')}
              </button>
            </form>
          )}
        </div>
      )}

      {/* Body: Visual WYSIWYG (Default) / Split (Visual + Live Markdown) / Raw Markdown */}
      <div className="min-h-0 flex-1 overflow-hidden">
        {mode === 'visual' && (
          <div className="h-full overflow-y-auto">
            <EditorContent editor={editor} className="h-full" />
          </div>
        )}

        {mode === 'markdown' && (
          <textarea
            data-note-split-editor
            value={noteText}
            onChange={(e) => handleRawMarkdownChange(e.target.value)}
            placeholder={t('split.note.rawPlaceholder')}
            className={`h-full w-full resize-none bg-transparent p-4 font-mono text-[13px] leading-relaxed outline-none ${
              isDark ? 'placeholder:text-slate-500' : 'placeholder:text-slate-400'
            }`}
          />
        )}

        {mode === 'split' && (
          <div className="flex h-full flex-col divide-y divide-slate-400/20">
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className={`px-3.5 py-1 text-[10px] font-bold opacity-60 ${subBarCls}`}>
                {t('split.note.splitVisualHeader')}
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
                <EditorContent editor={editor} className="h-full" />
              </div>
            </div>
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className={`px-3.5 py-1 text-[10px] font-bold opacity-60 ${subBarCls}`}>
                {t('split.note.splitMarkdownHeader')}
              </div>
              <textarea
                data-note-split-editor
                value={noteText}
                onChange={(e) => handleRawMarkdownChange(e.target.value)}
                placeholder={t('split.note.splitMarkdownPlaceholder')}
                className={`min-h-0 flex-1 w-full resize-none bg-transparent p-3.5 font-mono text-[12.5px] leading-relaxed outline-none ${
                  isDark ? 'placeholder:text-slate-500' : 'placeholder:text-slate-400'
                }`}
              />
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div
        className={`flex items-center justify-between border-t px-3.5 py-1.5 text-[10px] opacity-65 ${subBarCls}`}
      >
        <span>{t('split.note.footerTip')}</span>
        <span className="font-mono">
          {t('split.note.stats', { chars: charCount, lines: lineCount })}
        </span>
      </div>
    </section>
  );
};
