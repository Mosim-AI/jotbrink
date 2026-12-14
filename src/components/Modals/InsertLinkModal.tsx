import React, { useState } from 'react';
import { Link2, Sparkles, X } from 'lucide-react';
import { isValidHttpUrl } from '../../core/linkDisplay';
import type { MindMapTheme } from '../../core/themes';
import { useWorkbookStore } from '../../store/useWorkbookStore';

interface InsertLinkModalProps {
  open: boolean;
  theme: MindMapTheme;
  onClose: () => void;
}

export const InsertLinkModal: React.FC<InsertLinkModalProps> = ({ open, theme, onClose }) => {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const pasteUrls = useWorkbookStore((s) => s.pasteUrls);

  if (!open) return null;

  const isDark = theme.isDark;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      setError('請至少輸入一個 http:// 或 https:// 網址');
      return;
    }

    const validUrls = lines.filter((l) => isValidHttpUrl(l));
    if (validUrls.length === 0) {
      setError('找不到有效的網址，請確認開頭包含 http:// 或 https://');
      return;
    }

    pasteUrls(validUrls);
    setText('');
    setError(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs" onClick={onClose} />

      <form
        onSubmit={handleSubmit}
        className={`relative z-10 w-full max-w-lg rounded-2xl border p-5 shadow-2xl ${
          isDark
            ? 'border-slate-700 bg-slate-900 text-slate-100'
            : 'border-slate-200 bg-white text-slate-800'
        }`}
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold">
            <Link2 className="h-4 w-4 text-indigo-500" />
            <span>貼上網頁或影片連結</span>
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

        <p className="mb-3 text-xs opacity-70">
          支援貼上單一連結或**多行批次連結**（每行一個網址），系統將自動背景抓取 YouTube、Bilibili、一般網頁的標題與縮圖並套用您的顯示設定。
        </p>

        <textarea
          autoFocus
          rows={4}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          placeholder={'https://www.youtube.com/watch?v=...\nhttps://github.com/...'}
          className={`w-full rounded-xl border p-3 font-mono text-xs outline-none focus:border-indigo-500 ${
            isDark
              ? 'border-slate-700 bg-slate-950 text-slate-100 placeholder:text-slate-600'
              : 'border-slate-300 bg-slate-50 text-slate-800 placeholder:text-slate-400'
          }`}
        />

        {error && <p className="mt-2 text-xs font-medium text-rose-500">{error}</p>}

        <div className="mt-4 flex items-center justify-between">
          <span className="flex items-center gap-1 text-[11px] opacity-60">
            <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
            小技巧：平時直接選節點按 Ctrl+V 更快！
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className={`rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
              }`}
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500"
            >
              加入並自動擷取
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
