import React, { useRef } from 'react';
import {
  Copy,
  FilePlus2,
  FolderOpen,
  GitBranch,
  HardDrive,
  LayoutTemplate,
  Link2,
  ListTree,
  Network,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { LINK_DISPLAY_MODE_LABELS } from '../../core/linkDisplay';
import type { MindMapTheme } from '../../core/themes';
import { parseWorkbookFromJson } from '../../io/jsonCodec';
import { importMarkdownToWorkbook } from '../../io/markdownCodec';
import { importOpmlToWorkbook } from '../../io/opmlCodec';
import { importXmindArchive } from '../../io/xmindCodec';
import { useWorkbookStore } from '../../store/useWorkbookStore';

interface FileDrawerProps {
  open: boolean;
  theme: MindMapTheme;
  onOpenTemplates: () => void;
  onClose: () => void;
}

function formatDate(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const FileDrawer: React.FC<FileDrawerProps> = ({
  open,
  theme,
  onOpenTemplates,
  onClose,
}) => {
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
      showToast(err instanceof Error ? err.message : '匯入檔案失敗');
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
            <span>我的心智圖檔案</span>
          </div>
          <button
            type="button"
            onClick={onClose}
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
              <span>新增空白檔</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                isDark
                  ? 'border-slate-700 bg-slate-800 hover:bg-slate-700'
                  : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>匯入 .xmind/MD</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenTemplates();
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-violet-500/40 bg-violet-500/10 px-3 py-2 text-xs font-semibold text-violet-500 transition hover:bg-violet-500/20"
          >
            <LayoutTemplate className="h-3.5 w-3.5" />
            <span>從開箱範本庫建立（6 款精選範本）</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xmind,.opml,.json,.jotbrink.json,.mindflow.json,.md,.markdown,.txt,application/json,text/markdown,text/xml"
            onChange={handleImportFile}
            className="hidden"
          />
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto px-3 pb-4">
          {workbookList.map((item) => {
            const isActive = item.id === activeId;
            return (
              <div
                key={item.id}
                onClick={() => {
                  if (!isActive) {
                    void openWorkbook(item.id).then(() => onClose());
                  } else {
                    onClose();
                  }
                }}
                className={`group flex cursor-pointer items-start justify-between rounded-xl border p-3 transition ${
                  isActive
                    ? 'border-indigo-500/60 bg-indigo-500/10'
                    : isDark
                      ? 'border-slate-800 bg-slate-900/60 hover:border-slate-700 hover:bg-slate-800/70'
                      : 'border-slate-200/80 bg-white hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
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
                    <span>{item.topicCount} 節點</span>
                    <span>·</span>
                    <span>{formatDate(item.updatedAt)}</span>
                  </div>

                  <div className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-slate-500/10 px-1.5 py-0.5 text-[10px] font-medium">
                    <Link2 className="h-2.5 w-2.5 text-indigo-500" />
                    <span>
                      {item.linkDisplayMode === 'inherit'
                        ? '連結：跟隨全局'
                        : `本檔：${LINK_DISPLAY_MODE_LABELS[item.linkDisplayMode].shortLabel}`}
                    </span>
                  </div>
                </div>

                <div className="ml-2 flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                  <button
                    type="button"
                    title="複製檔案"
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
                    title="刪除檔案"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (window.confirm(`確定要刪除「${item.name}」嗎？`)) {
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
              <span>{diskSynced ? '磁碟雙寫保護中' : '瀏覽器快取儲存'}</span>
            </div>
            {diskSynced && (
              <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-500">
                已同步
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
