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
    const activeId =
      selectedTopicId && activeSheet.topics[selectedTopicId]
        ? selectedTopicId
        : activeSheet.rootTopicId;
    const activeTopic = activeSheet.topics[activeId] ?? activeSheet.topics[activeSheet.rootTopicId];
    return {
      wb: workbook,
      sheet: activeSheet,
      topic: activeTopic,
      target: { workbookId: workbook.id, sheetId: activeSheet.id, topicId: activeTopic.id },
      isPinned: false,
    };
  }, [notePinnedTarget, workbook, openWorkbooks, selectedTopicId]);

  const targetKey = `${resolved.target.workbookId}:${resolved.target.sheetId}:${resolved.target.topicId}`;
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
        placeholder: '直接在此像 Notion / Word 一樣直觀輸入筆記，點上方工具列即可套用標題、待辦方塊、清單或表格（底層自動存為標準 Markdown）…',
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
      const md = tiptapJsonToMarkdown(ed.getJSON());
      lastSyncedRef.current = { key: targetKeyRef.current, md };
      updateNoteRef.current(targetRef.current, md);
    },
  });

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
    let cur: typeof resolved.topic | undefined = resolved.topic;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      names.unshift(cur.title || '未命名主題');
      cur = cur.parentId ? resolved.sheet.topics[cur.parentId] : undefined;
    }
    return names.join(' › ');
  }, [resolved]);

  const handleRawMarkdownChange = (nextText: string) => {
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

  return (
    <section
      data-note-split-pane="open"
      onMouseDown={onActivate}
      className={`flex h-full min-w-0 flex-col overflow-hidden transition ${bgCls} ${
        isActive ? 'ring-2 ring-inset ring-indigo-500/70' : ''
      }`}
    >
      {/* Header */}
      <div className={`flex items-center justify-between gap-2 border-b px-3.5 py-2 ${subBarCls}`}>
        <div className="min-w-0 flex items-center gap-2">
          <StickyNote className="h-4 w-4 shrink-0 text-amber-500" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-xs font-bold">
                {resolved.topic?.title || '未命名主題'} — 獨立筆記
              </span>
              {resolved.isPinned && (
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold ${
                    isDark ? 'bg-amber-500/20 text-amber-300' : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  已釘選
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
                ? '取消釘選（改回自動跟隨目前選取的節點）'
                : '釘選此節點備註（在左側切換其他節點或檔案時固定顯示此篇筆記）'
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
            <span>{resolved.isPinned ? '已釘選' : '跟隨節點'}</span>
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
                  label: '直觀編輯',
                  title: '所見即所得編輯（免記 Markdown 語法，點下去就能直接改）',
                  icon: <Sparkles className="h-3 w-3" />,
                },
                {
                  id: 'split',
                  label: '對照',
                  title: '上方直觀編輯 ＋ 下方純 Markdown 原始碼雙向即時同步',
                  icon: <Columns2 className="h-3 w-3" />,
                },
                {
                  id: 'markdown',
                  label: 'MD 原始碼',
                  title: '純 Markdown 文字編輯器',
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
            title="關閉右側筆記 Split 分頁"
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
            title="大標題 H1"
            onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
            className={toolbarBtnCls(editor.isActive('heading', { level: 1 }))}
          >
            <Heading1 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            data-wysiwyg-btn="h2"
            title="小節標題 H2"
            onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
            className={toolbarBtnCls(editor.isActive('heading', { level: 2 }))}
          >
            <Heading2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="次標題 H3"
            onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
            className={toolbarBtnCls(editor.isActive('heading', { level: 3 }))}
          >
            <Heading3 className="h-3.5 w-3.5" />
          </button>

          <div className="mx-1 h-4 w-px bg-slate-400/30" />

          <button
            type="button"
            data-wysiwyg-btn="bold"
            title="粗體 (Ctrl+B)"
            onClick={() => editor.chain().focus().toggleBold().run()}
            className={toolbarBtnCls(editor.isActive('bold'))}
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="斜體 (Ctrl+I)"
            onClick={() => editor.chain().focus().toggleItalic().run()}
            className={toolbarBtnCls(editor.isActive('italic'))}
          >
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="刪除線"
            onClick={() => editor.chain().focus().toggleStrike().run()}
            className={toolbarBtnCls(editor.isActive('strike'))}
          >
            <Strikethrough className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="行內程式碼"
            onClick={() => editor.chain().focus().toggleCode().run()}
            className={toolbarBtnCls(editor.isActive('code'))}
          >
            <Code className="h-3.5 w-3.5" />
          </button>

          <div className="mx-1 h-4 w-px bg-slate-400/30" />

          <button
            type="button"
            title="圓點清單"
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            className={toolbarBtnCls(editor.isActive('bulletList'))}
          >
            <List className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="編號清單"
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            className={toolbarBtnCls(editor.isActive('orderedList'))}
          >
            <ListOrdered className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            data-wysiwyg-btn="taskList"
            title="可勾選待辦清單"
            onClick={() => editor.chain().focus().toggleTaskList().run()}
            className={toolbarBtnCls(editor.isActive('taskList'))}
          >
            <CheckSquare className="h-3.5 w-3.5" />
          </button>

          <div className="mx-1 h-4 w-px bg-slate-400/30" />

          <button
            type="button"
            title="引用區塊"
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
            className={toolbarBtnCls(editor.isActive('blockquote'))}
          >
            <Quote className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="程式碼區塊"
            onClick={() => editor.chain().focus().toggleCodeBlock().run()}
            className={toolbarBtnCls(editor.isActive('codeBlock'))}
          >
            <Code2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="插入 3×3 表格"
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
            title="插入或移除超連結"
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
            title="分隔線"
            onClick={() => editor.chain().focus().setHorizontalRule().run()}
            className={toolbarBtnCls(false)}
          >
            <Minus className="h-3.5 w-3.5" />
          </button>

          <div className="mx-1 h-4 w-px bg-slate-400/30" />

          <button
            type="button"
            title="復原筆記編輯"
            onClick={() => editor.chain().focus().undo().run()}
            disabled={!editor.can().undo()}
            className={`${toolbarBtnCls(false)} disabled:opacity-30`}
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="重做筆記編輯"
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
                placeholder="https://example.com（留空則移除連結）"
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
                套用
              </button>
              <button
                type="button"
                onClick={() => setLinkPopoverOpen(false)}
                className="rounded-lg px-1.5 py-1 text-xs opacity-65 hover:opacity-100"
              >
                取消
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
            placeholder={'純 Markdown 編輯模式…\n\n## 重點整理\n- [ ] 待辦項目\n- 支援 **粗體**、`程式碼`、> 引用與表格'}
            className={`h-full w-full resize-none bg-transparent p-4 font-mono text-[13px] leading-relaxed outline-none ${
              isDark ? 'placeholder:text-slate-500' : 'placeholder:text-slate-400'
            }`}
          />
        )}

        {mode === 'split' && (
          <div className="flex h-full flex-col divide-y divide-slate-400/20">
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className={`px-3.5 py-1 text-[10px] font-bold opacity-60 ${subBarCls}`}>
                直觀視覺編輯（直接打字、勾選待辦，即時同步下方 Markdown）
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
                <EditorContent editor={editor} className="h-full" />
              </div>
            </div>
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className={`px-3.5 py-1 text-[10px] font-bold opacity-60 ${subBarCls}`}>
                標準 Markdown 原始碼（雙向同步，支援直接貼上 AI 生成的 MD）
              </div>
              <textarea
                data-note-split-editor
                value={noteText}
                onChange={(e) => handleRawMarkdownChange(e.target.value)}
                placeholder={'在此貼上或微調 Markdown 原始碼，上方視覺編輯器會同步更新…'}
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
        <span>所見即所得編輯 · 底層自動存為標準 Markdown（與 AI Agent／匯出 100% 相容）</span>
        <span className="font-mono">
          {charCount} 字 · {lineCount} 行
        </span>
      </div>
    </section>
  );
};
