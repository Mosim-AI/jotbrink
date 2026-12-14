import React, { useState } from 'react';
import { Crosshair, Keyboard, Map, Maximize2, Minus, Plus, X } from 'lucide-react';
import type { MindMapTheme } from '../../core/themes';

interface BottomBarProps {
  zoom: number;
  topicCount: number;
  selectedTopicTitle?: string | null;
  selectedCount?: number;
  onFocusSelectedTopic?: () => void;
  virtualizationStats?: { visible: number; total: number; active: boolean };
  theme: MindMapTheme;
  minimapOpen: boolean;
  onToggleMinimap: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onFitToView: () => void;
}

const SHORTCUTS = [
  { keys: '左鍵拖曳空白處', desc: '框選多選節點（批次改樣式／刪除）' },
  { keys: '右鍵 / Space+拖曳', desc: '平滑移動整個畫布視角' },
  { keys: 'Ctrl + A / 點選', desc: '全選目前畫布 / Ctrl+點擊逐個加減選' },
  { keys: 'Tab / Enter', desc: '新增子主題 / 新增下方同級主題' },
  { keys: 'Space / 雙擊', desc: '編輯主題文字（完整支援注音 IME）' },
  { keys: 'Ctrl + V', desc: '貼網址、多行清單，或將圖片新增為子節點' },
  { keys: 'Ctrl + Shift + V', desc: '將剪貼簿圖片直接附掛於目前選中節點' },
  { keys: 'Alt + D / 拖至空白', desc: '將分支脫離為可自由拖曳的自由主題（支援多選整體拖曳）' },
  { keys: 'Ctrl + L (或 Alt+L)', desc: 'MindNode 風格即時拉出關聯線（點擊目標立即連結）' },
  { keys: 'Alt + F / Alt+Shift+F', desc: '邏輯圖翻轉「選中分支」左／右 / 全圖統一翻轉左／右' },
  { keys: 'Ctrl+Shift+D (或 Alt+P)', desc: '進入／跳出塗鴉模式（Esc 退出收合為單一可移動圖層）' },
  { keys: 'B / L / C / R / E / 按住Ctrl', desc: '塗鴉模式切換：畫筆 / 直線 / 圓圈 / 方格 / 橡皮擦 / 臨時擦除' },
  { keys: '選中圖層＋按住 Ctrl 拖曳', desc: '自由旋轉已畫好的塗鴉圖層（直接拖曳為移動、雙擊補畫）' },
  { keys: 'Alt + O', desc: '展開／收合左側綱要導覽面板' },
  { keys: 'Ctrl + C / X', desc: '複製 / 剪下整棵子樹分支' },
  { keys: 'Ctrl + K', desc: '快捷命令面板（外框／概要／關聯線／範本）' },
  { keys: 'F5 / F6', desc: '演說簡報模式 / 聚焦單分支（Drill Down）' },
  { keys: 'Alt + A / H / Z', desc: 'AI 助手 / 版本歷史 / ZEN 專注模式' },
  { keys: 'Alt + S / N', desc: '左右並排（Split View）/ 獨立 MD 備註' },
  { keys: 'Ctrl + F', desc: '跨畫布搜尋與標籤篩選' },
  { keys: '雙擊空白畫布', desc: '建立自由主題（Floating Topic）' },
  { keys: '方向鍵 / Alt+↑↓', desc: '切換相鄰節點 / 調整同級順序' },
  { keys: '/ 或 Alt+Shift+E/C', desc: '收合分支 / 一鍵全開或全關分支' },
  { keys: 'Delete / Ctrl+Z', desc: '刪除選取節點（含多選） / 復原' },
  { keys: 'Ctrl + 滾輪 / 0', desc: '縮放畫布 / 適應視窗' },
];

export const BottomBar: React.FC<BottomBarProps> = ({
  zoom,
  topicCount,
  selectedTopicTitle,
  selectedCount = 1,
  onFocusSelectedTopic,
  virtualizationStats,
  theme,
  minimapOpen,
  onToggleMinimap,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onFitToView,
}) => {
  const [showHelp, setShowHelp] = useState(false);
  const isDark = theme.isDark;

  const pillCls = isDark
    ? 'border-slate-700/80 bg-slate-900/90 text-slate-200'
    : 'border-slate-200/90 bg-white/90 text-slate-700';

  const btnCls = isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100';

  return (
    <>
      {/* Left bottom: Node count + quick paste hint */}
      <div
        className={`pointer-events-auto absolute bottom-3 left-4 z-30 hidden items-center gap-2.5 rounded-xl border px-3 py-1.5 text-xs shadow-md backdrop-blur-md sm:flex ${pillCls}`}
      >
        <span className="font-medium opacity-80">{topicCount} 個主題</span>
        {selectedTopicTitle && onFocusSelectedTopic && (
          <>
            <span className="opacity-30">|</span>
            <button
              type="button"
              data-jump-selected-topic
              onClick={onFocusSelectedTopic}
              title="點擊立即置中定位至目前選中的節點"
              className={`flex max-w-[190px] items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold transition ${
                isDark
                  ? 'bg-indigo-500/20 text-indigo-300 hover:bg-indigo-500/30'
                  : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
              }`}
            >
              <Crosshair className="h-3 w-3 shrink-0" />
              <span className="truncate">
                {selectedCount > 1 ? `已選 ${selectedCount} 項` : selectedTopicTitle}
              </span>
            </button>
          </>
        )}
        {virtualizationStats?.active && (
          <>
            <span className="opacity-30">|</span>
            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-500">
              虛擬化渲染 {virtualizationStats.visible}/{virtualizationStats.total}
            </span>
          </>
        )}
        <span className="hidden opacity-30 lg:inline">|</span>
        <span className="hidden opacity-70 lg:inline">
          左鍵框選 · 右鍵拖曳平移 · <kbd className="rounded bg-slate-500/15 px-1 py-0.5 font-mono text-[10px]">Ctrl+V</kbd> 貼圖／網址
        </span>
      </div>

      {/* Right bottom: Zoom & Help Controls */}
      <div
        className={`pointer-events-auto absolute bottom-3 right-4 z-30 flex items-center gap-1 rounded-xl border p-1 shadow-md backdrop-blur-md ${pillCls}`}
      >
        <button
          type="button"
          onClick={onZoomOut}
          title="縮小 (Ctrl+-)"
          className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${btnCls}`}
        >
          <Minus className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onResetZoom}
          title="重設為 100%"
          className={`min-w-[46px] rounded-lg px-1.5 py-1 text-center font-mono text-xs font-semibold transition ${btnCls}`}
        >
          {Math.round(zoom * 100)}%
        </button>

        <button
          type="button"
          onClick={onZoomIn}
          title="放大 (Ctrl++)"
          className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${btnCls}`}
        >
          <Plus className="h-3.5 w-3.5" />
        </button>

        <div className="mx-0.5 h-4 w-px bg-slate-400/25" />

        <button
          type="button"
          onClick={onFitToView}
          title="適應視窗 (Ctrl+0)"
          className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${btnCls}`}
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleMinimap}
          title="顯示／隱藏小地圖 (Minimap)"
          className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
            minimapOpen ? 'bg-indigo-600 text-white' : btnCls
          }`}
        >
          <Map className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => setShowHelp((v) => !v)}
          title="鍵盤快捷鍵一覽"
          className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
            showHelp ? 'bg-indigo-600 text-white' : btnCls
          }`}
        >
          <Keyboard className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Shortcuts Popover */}
      {showHelp && (
        <div
          className={`absolute bottom-14 right-4 z-40 w-80 rounded-2xl border p-4 shadow-2xl backdrop-blur-md ${pillCls}`}
        >
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Keyboard className="h-4 w-4 text-indigo-500" />
              <span>鍵盤快捷鍵</span>
            </div>
            <button
              type="button"
              onClick={() => setShowHelp(false)}
              className={`rounded-md p-1 transition ${btnCls}`}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="space-y-1.5 text-xs">
            {SHORTCUTS.map((s) => (
              <div key={s.keys} className="flex items-center justify-between gap-2">
                <span className="opacity-75">{s.desc}</span>
                <kbd
                  className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                    isDark
                      ? 'border-slate-700 bg-slate-800 text-slate-200'
                      : 'border-slate-200 bg-slate-100 text-slate-700'
                  }`}
                >
                  {s.keys}
                </kbd>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
};
