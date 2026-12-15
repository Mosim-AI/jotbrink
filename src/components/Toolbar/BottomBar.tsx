import React, { useState } from 'react';
import { Crosshair, Keyboard, Map, Maximize2, Minus, Plus, X } from 'lucide-react';
import type { MindMapTheme } from '../../core/themes';
import { useI18n, type TranslationKey } from '../../i18n';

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

const SHORTCUT_KEYS: Array<{ keysKey: TranslationKey; descKey: TranslationKey }> = [
  { keysKey: 'toolbar.shortcuts.marquee.keys', descKey: 'toolbar.shortcuts.marquee.desc' },
  { keysKey: 'toolbar.shortcuts.pan.keys', descKey: 'toolbar.shortcuts.pan.desc' },
  { keysKey: 'toolbar.shortcuts.selectAll.keys', descKey: 'toolbar.shortcuts.selectAll.desc' },
  { keysKey: 'toolbar.shortcuts.addTopic.keys', descKey: 'toolbar.shortcuts.addTopic.desc' },
  { keysKey: 'toolbar.shortcuts.editTitle.keys', descKey: 'toolbar.shortcuts.editTitle.desc' },
  { keysKey: 'toolbar.shortcuts.paste.keys', descKey: 'toolbar.shortcuts.paste.desc' },
  { keysKey: 'toolbar.shortcuts.pasteAttach.keys', descKey: 'toolbar.shortcuts.pasteAttach.desc' },
  { keysKey: 'toolbar.shortcuts.detach.keys', descKey: 'toolbar.shortcuts.detach.desc' },
  { keysKey: 'toolbar.shortcuts.relationship.keys', descKey: 'toolbar.shortcuts.relationship.desc' },
  { keysKey: 'toolbar.shortcuts.logicFlip.keys', descKey: 'toolbar.shortcuts.logicFlip.desc' },
  { keysKey: 'toolbar.shortcuts.inkMode.keys', descKey: 'toolbar.shortcuts.inkMode.desc' },
  { keysKey: 'toolbar.shortcuts.inkTools.keys', descKey: 'toolbar.shortcuts.inkTools.desc' },
  { keysKey: 'toolbar.shortcuts.inkLayer.keys', descKey: 'toolbar.shortcuts.inkLayer.desc' },
  { keysKey: 'toolbar.shortcuts.outline.keys', descKey: 'toolbar.shortcuts.outline.desc' },
  { keysKey: 'toolbar.shortcuts.copyCut.keys', descKey: 'toolbar.shortcuts.copyCut.desc' },
  { keysKey: 'toolbar.shortcuts.cmdPalette.keys', descKey: 'toolbar.shortcuts.cmdPalette.desc' },
  { keysKey: 'toolbar.shortcuts.pitchDrill.keys', descKey: 'toolbar.shortcuts.pitchDrill.desc' },
  { keysKey: 'toolbar.shortcuts.panels.keys', descKey: 'toolbar.shortcuts.panels.desc' },
  { keysKey: 'toolbar.shortcuts.split.keys', descKey: 'toolbar.shortcuts.split.desc' },
  { keysKey: 'toolbar.shortcuts.search.keys', descKey: 'toolbar.shortcuts.search.desc' },
  { keysKey: 'toolbar.shortcuts.floating.keys', descKey: 'toolbar.shortcuts.floating.desc' },
  { keysKey: 'toolbar.shortcuts.navigate.keys', descKey: 'toolbar.shortcuts.navigate.desc' },
  { keysKey: 'toolbar.shortcuts.collapse.keys', descKey: 'toolbar.shortcuts.collapse.desc' },
  { keysKey: 'toolbar.shortcuts.deleteUndo.keys', descKey: 'toolbar.shortcuts.deleteUndo.desc' },
  { keysKey: 'toolbar.shortcuts.zoom.keys', descKey: 'toolbar.shortcuts.zoom.desc' },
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
  const { t } = useI18n();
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
        <span className="font-medium opacity-80">
          {t('toolbar.bottom.topicCount', { count: topicCount })}
        </span>
        {selectedTopicTitle && onFocusSelectedTopic && (
          <>
            <span className="opacity-30">|</span>
            <button
              type="button"
              data-jump-selected-topic
              onClick={onFocusSelectedTopic}
              title={t('toolbar.bottom.jumpSelectedTitle')}
              className={`flex max-w-[190px] items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold transition ${
                isDark
                  ? 'bg-indigo-500/20 text-indigo-300 hover:bg-indigo-500/30'
                  : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
              }`}
            >
              <Crosshair className="h-3 w-3 shrink-0" />
              <span className="truncate">
                {selectedCount > 1
                  ? t('toolbar.bottom.selectedCount', { count: selectedCount })
                  : selectedTopicTitle}
              </span>
            </button>
          </>
        )}
        {virtualizationStats?.active && (
          <>
            <span className="opacity-30">|</span>
            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-500">
              {t('toolbar.bottom.virtualized', {
                visible: virtualizationStats.visible,
                total: virtualizationStats.total,
              })}
            </span>
          </>
        )}
        <span className="hidden opacity-30 lg:inline">|</span>
        <span className="hidden opacity-70 lg:inline">
          {t('toolbar.bottom.hintPrefix')}{' '}
          <kbd className="rounded bg-slate-500/15 px-1 py-0.5 font-mono text-[10px]">Ctrl+V</kbd>{' '}
          {t('toolbar.bottom.hintPaste')}
        </span>
      </div>

      {/* Right bottom: Zoom & Help Controls */}
      <div
        className={`pointer-events-auto absolute bottom-3 right-4 z-30 flex items-center gap-1 rounded-xl border p-1 shadow-md backdrop-blur-md ${pillCls}`}
      >
        <button
          type="button"
          onClick={onZoomOut}
          title={t('toolbar.bottom.zoomOutTitle')}
          className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${btnCls}`}
        >
          <Minus className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onResetZoom}
          title={t('toolbar.bottom.resetZoomTitle')}
          className={`min-w-[46px] rounded-lg px-1.5 py-1 text-center font-mono text-xs font-semibold transition ${btnCls}`}
        >
          {Math.round(zoom * 100)}%
        </button>

        <button
          type="button"
          onClick={onZoomIn}
          title={t('toolbar.bottom.zoomInTitle')}
          className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${btnCls}`}
        >
          <Plus className="h-3.5 w-3.5" />
        </button>

        <div className="mx-0.5 h-4 w-px bg-slate-400/25" />

        <button
          type="button"
          onClick={onFitToView}
          title={t('toolbar.bottom.fitToViewTitle')}
          className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${btnCls}`}
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleMinimap}
          title={t('toolbar.bottom.toggleMinimapTitle')}
          className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
            minimapOpen ? 'bg-indigo-600 text-white' : btnCls
          }`}
        >
          <Map className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => setShowHelp((v) => !v)}
          title={t('toolbar.bottom.shortcutsTitle')}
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
              <span>{t('toolbar.bottom.shortcutsHeading')}</span>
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
            {SHORTCUT_KEYS.map((item) => (
              <div key={item.keysKey} className="flex items-center justify-between gap-2">
                <span className="opacity-75">{t(item.descKey)}</span>
                <kbd
                  className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                    isDark
                      ? 'border-slate-700 bg-slate-800 text-slate-200'
                      : 'border-slate-200 bg-slate-100 text-slate-700'
                  }`}
                >
                  {t(item.keysKey)}
                </kbd>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
};
