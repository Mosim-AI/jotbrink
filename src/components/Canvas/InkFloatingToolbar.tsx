import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Circle,
  Eraser,
  Eye,
  EyeOff,
  Highlighter,
  Layers,
  Minus,
  Pencil,
  Plus,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { getInkWidthPresets } from '../../core/inkStrokes';
import type { MindMapTheme } from '../../core/themes';
import type { InkArrowMode } from '../../core/types';
import { useI18n } from '../../i18n';
import { InkColorPopover } from './InkColorPopover';

export type ActiveInkTool = 'pen' | 'line' | 'circle' | 'rect' | 'eraser';
export type InkShapeTool = 'line' | 'circle' | 'rect';
type InkPopoverKind = 'shapes' | 'color' | 'width' | 'style' | 'layers' | null;

interface InkFloatingToolbarProps {
  inkTool: ActiveInkTool;
  effectiveInkTool: ActiveInkTool;
  ctrlEraseHeld: boolean;
  inkColor: string;
  inkOpacity: number;
  inkWidth: number;
  inkDashed: boolean;
  inkArrowMode: InkArrowMode;
  inkShapeFill: boolean;
  showInkLayer: boolean;
  inkLayerCount: number;
  totalInkStrokeCount: number;
  theme: MindMapTheme;
  closePopoversSeq: number;
  onSelectDrawTool: (tool: 'pen' | 'line' | 'circle' | 'rect') => void;
  onToggleEraser: () => void;
  onChangeColor: (hex: string) => void;
  onChangeOpacity: (opacity: number) => void;
  onChangeWidth: (width: number) => void;
  onChangeDashed: (dashed: boolean) => void;
  onChangeArrowMode: (mode: InkArrowMode) => void;
  onToggleShapeFill: () => void;
  onStartNewLayer: () => void;
  onToggleShowLayers: () => void;
  onClearAllLayers: () => void;
  onExit: () => void;
}

/**
 * PureRef-inspired minimalist floating ink dock (F9 + B13):
 * Compact grouped icon bar at bottom-center with upward-opening popovers
 * for Shapes, Color/Opacity, Stroke Width, Line Style/Arrows, and Layers.
 */
export const InkFloatingToolbar: React.FC<InkFloatingToolbarProps> = ({
  inkTool,
  effectiveInkTool,
  ctrlEraseHeld,
  inkColor,
  inkOpacity,
  inkWidth,
  inkDashed,
  inkArrowMode,
  inkShapeFill,
  showInkLayer,
  inkLayerCount,
  totalInkStrokeCount,
  theme,
  closePopoversSeq,
  onSelectDrawTool,
  onToggleEraser,
  onChangeColor,
  onChangeOpacity,
  onChangeWidth,
  onChangeDashed,
  onChangeArrowMode,
  onToggleShapeFill,
  onStartNewLayer,
  onToggleShowLayers,
  onClearAllLayers,
  onExit,
}) => {
  const { t, locale } = useI18n();
  const isDark = theme.isDark;
  const dockRef = useRef<HTMLDivElement>(null);

  const [openPopover, setOpenPopover] = useState<InkPopoverKind>(null);
  const [lastShapeTool, setLastShapeTool] = useState<InkShapeTool>('circle');

  const penWidthPresets = useMemo(() => [...getInkWidthPresets(locale)].reverse(), [locale]);

  // Keep lastShapeTool synced when user switches shapes via keyboard shortcuts (L / C / R)
  useEffect(() => {
    if (inkTool === 'line' || inkTool === 'circle' || inkTool === 'rect') {
      setLastShapeTool(inkTool);
    }
  }, [inkTool]);

  // Dismiss any open popover immediately when user starts drawing on canvas
  useEffect(() => {
    if (closePopoversSeq > 0) {
      setOpenPopover(null);
    }
  }, [closePopoversSeq]);

  // Dismiss popovers on outside click
  useEffect(() => {
    if (!openPopover || openPopover === 'color') return;
    const onOutside = (e: MouseEvent) => {
      if (dockRef.current && !dockRef.current.contains(e.target as Node)) {
        setOpenPopover(null);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [openPopover]);

  const togglePopover = (kind: Exclude<InkPopoverKind, null>) => {
    setOpenPopover((cur) => (cur === kind ? null : kind));
  };

  const isShapeActive =
    effectiveInkTool === 'line' || effectiveInkTool === 'circle' || effectiveInkTool === 'rect';
  const isEraserActive = effectiveInkTool === 'eraser';
  const activeShapeIconTool: InkShapeTool = isShapeActive ? effectiveInkTool : lastShapeTool;

  const renderShapeIcon = (kind: InkShapeTool, className = 'h-4 w-4') => {
    if (kind === 'line') return <Minus className={`${className} -rotate-45`} />;
    if (kind === 'rect') return <Square className={className} />;
    return <Circle className={className} />;
  };

  const dockShellClass = isDark
    ? 'border-slate-700/90 bg-slate-900/95 text-slate-100'
    : 'border-slate-200/95 bg-white/95 text-slate-800';

  const popoverShellClass = isDark
    ? 'border-slate-700/90 bg-slate-900/98 text-slate-100'
    : 'border-slate-200/95 bg-white/98 text-slate-800';

  const caretClass = isDark
    ? 'border-b border-r border-slate-700/90 bg-slate-900'
    : 'border-b border-r border-slate-200/95 bg-white';

  const idleBtnClass = isDark
    ? 'text-slate-300 hover:bg-slate-800 hover:text-white'
    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900';

  const activeBtnClass = 'bg-indigo-600 text-white shadow-xs';
  const subtleActiveBtnClass = isDark
    ? 'bg-indigo-500/20 text-indigo-300'
    : 'bg-indigo-50 text-indigo-600';

  const shapeItems: ReadonlyArray<{
    id: InkShapeTool;
    label: string;
    keyHint: string;
  }> = [
    { id: 'line', label: t('ink.tool.line'), keyHint: 'L' },
    { id: 'circle', label: t('ink.tool.circle'), keyHint: 'C' },
    { id: 'rect', label: t('ink.tool.rect'), keyHint: 'R' },
  ];

  const opacityPct = Math.round(inkOpacity * 100);
  const roundedWidth = Math.round(inkWidth * 10) / 10;

  return (
    <div
      ref={dockRef}
      data-ink-toolbar
      onMouseDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className={`absolute bottom-14 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-2xl border px-2 py-1.5 shadow-2xl backdrop-blur-md ${dockShellClass}`}
    >
      {/* 1. Pen Tool (B) */}
      <button
        type="button"
        data-ink-tool="pen"
        onClick={() => {
          setOpenPopover(null);
          onSelectDrawTool('pen');
        }}
        title={t('canvas.ink.toolTitlePen', { label: t('ink.tool.pen'), key: 'B' })}
        className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
          effectiveInkTool === 'pen' ? activeBtnClass : idleBtnClass
        }`}
      >
        <Pencil className="h-4 w-4" />
      </button>

      {/* 2. Shapes Group (Line / Circle / Rect) + Popover */}
      <div className="relative">
        <button
          type="button"
          data-ink-shapes-trigger
          data-active-shape={activeShapeIconTool}
          onClick={() => {
            if (!isShapeActive) {
              onSelectDrawTool(lastShapeTool);
              setOpenPopover('shapes');
            } else {
              togglePopover('shapes');
            }
          }}
          title={t('canvas.ink.shapesGroupTitle')}
          className={`flex h-9 items-center gap-1 rounded-xl px-2 transition ${
            isShapeActive
              ? activeBtnClass
              : openPopover === 'shapes'
                ? subtleActiveBtnClass
                : idleBtnClass
          }`}
        >
          {renderShapeIcon(activeShapeIconTool, 'h-4 w-4')}
          <ChevronDown className="h-3 w-3 opacity-75" />
        </button>

        {openPopover === 'shapes' && (
          <div
            data-ink-shapes-popover
            className={`absolute bottom-full left-1/2 z-50 mb-3 flex -translate-x-1/2 items-center gap-1 rounded-xl border p-1.5 shadow-2xl backdrop-blur-md ${popoverShellClass}`}
          >
            {shapeItems.map((item) => {
              const active = effectiveInkTool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-ink-tool={item.id}
                  onClick={() => {
                    setLastShapeTool(item.id);
                    onSelectDrawTool(item.id);
                    setOpenPopover(null);
                  }}
                  title={t('canvas.ink.toolTitleShape', { label: item.label, key: item.keyHint })}
                  className={`flex h-9 w-9 items-center justify-center rounded-lg transition ${
                    active ? activeBtnClass : idleBtnClass
                  }`}
                >
                  {renderShapeIcon(item.id, 'h-4 w-4')}
                </button>
              );
            })}
            <span
              className={`pointer-events-none absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 ${caretClass}`}
            />
          </div>
        )}
      </div>

      {/* 3. Eraser Tool (E / Hold Ctrl) */}
      <button
        type="button"
        data-ink-tool="eraser"
        onClick={() => {
          setOpenPopover(null);
          onToggleEraser();
        }}
        title={t('canvas.ink.eraserTitle')}
        className={`relative flex h-9 w-9 items-center justify-center rounded-xl transition ${
          isEraserActive ? 'bg-rose-600 text-white shadow-xs' : idleBtnClass
        }`}
      >
        <Eraser className="h-4 w-4" />
        {ctrlEraseHeld && (
          <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-amber-400 ring-2 ring-rose-600" />
        )}
      </button>

      <div className="mx-0.5 h-5 w-px bg-slate-400/25" />

      {/* 4. Color & Opacity Trigger + PureRef Color Popover */}
      <div className="relative">
        <button
          type="button"
          data-ink-color-trigger
          onClick={() => togglePopover('color')}
          title={`${t('canvas.ink.colorTriggerTitle')} (${opacityPct}%)`}
          className={`flex h-9 w-9 flex-col items-center justify-center gap-0.5 rounded-xl transition ${
            openPopover === 'color' ? subtleActiveBtnClass : idleBtnClass
          } ${isEraserActive ? 'opacity-50' : ''}`}
        >
          <Highlighter className="h-3.5 w-3.5" />
          <span
            className="relative h-1.5 w-5 overflow-hidden rounded-full border border-slate-500/35"
            style={{
              backgroundImage: 'repeating-conic-gradient(#cbd5e1 0% 25%, #ffffff 0% 50%)',
              backgroundSize: '4px 4px',
            }}
          >
            <span
              className="absolute inset-0"
              style={{ backgroundColor: inkColor, opacity: inkOpacity }}
            />
          </span>
        </button>

        {openPopover === 'color' && (
          <InkColorPopover
            color={inkColor}
            opacity={inkOpacity}
            theme={theme}
            placement="top"
            onChangeColor={onChangeColor}
            onChangeOpacity={onChangeOpacity}
            onClose={() => setOpenPopover(null)}
          />
        )}
      </div>

      {/* 5. Stroke Width Popover (PureRef visual bars + fine slider, B13 Esc-safe) */}
      <div className="relative">
        <button
          type="button"
          data-ink-width-trigger
          onClick={() => togglePopover('width')}
          title={t('canvas.ink.widthSliderTitle', { width: roundedWidth })}
          className={`flex h-9 items-center gap-1 rounded-xl px-2 transition ${
            openPopover === 'width' ? subtleActiveBtnClass : idleBtnClass
          } ${isEraserActive ? 'opacity-50' : ''}`}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <rect x="2" y="2.5" width="12" height="1.5" rx="0.75" fill="currentColor" opacity="0.75" />
            <rect x="2" y="6.25" width="12" height="2.5" rx="1.25" fill="currentColor" opacity="0.9" />
            <rect x="2" y="10.75" width="12" height="3.5" rx="1.75" fill="currentColor" />
          </svg>
          <ChevronDown className="h-3 w-3 opacity-75" />
        </button>

        {openPopover === 'width' && (
          <div
            data-ink-width-popover
            className={`absolute bottom-full left-1/2 z-50 mb-3 w-44 -translate-x-1/2 rounded-xl border p-2 shadow-2xl backdrop-blur-md ${popoverShellClass}`}
          >
            <div className="mb-1.5 flex items-center justify-between px-1 text-[10px] font-semibold opacity-65">
              <span>{t('canvas.ink.widthPopoverHeader')}</span>
              <span className="font-mono">{roundedWidth}px</span>
            </div>
            <div className="space-y-1">
              {penWidthPresets.map((preset) => {
                const isSelectedPreset = Math.abs(inkWidth - preset.width) < 0.4;
                const barH = Math.max(2, Math.min(9, Math.round(preset.width * 0.72)));
                const dotSize = Math.max(4, Math.min(12, Math.round(preset.width * 0.95)));
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-ink-width={preset.id}
                    onClick={() => onChangeWidth(preset.width)}
                    title={t('canvas.ink.widthPresetTitle', {
                      label: preset.label,
                      width: preset.width,
                    })}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 transition ${
                      isSelectedPreset ? subtleActiveBtnClass : idleBtnClass
                    }`}
                  >
                    <span className="flex w-4 items-center justify-center">
                      <span
                        className="rounded-full bg-current"
                        style={{ width: dotSize, height: dotSize }}
                      />
                    </span>
                    <span
                      className="flex-1 rounded-full bg-current"
                      style={{ height: barH }}
                    />
                    <span className="w-7 text-right font-mono text-[10px] opacity-65">
                      {preset.width}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-2 border-t border-slate-500/20 pt-2">
              <input
                type="range"
                aria-label={t('canvas.ink.widthSliderAria')}
                data-ink-width-slider
                min={1.5}
                max={24}
                step={0.5}
                value={inkWidth}
                onChange={(e) => onChangeWidth(Number(e.target.value))}
                onMouseUp={(e) => e.currentTarget.blur()}
                onPointerUp={(e) => e.currentTarget.blur()}
                title={t('canvas.ink.widthSliderTitle', { width: roundedWidth })}
                className="h-1.5 w-full cursor-pointer accent-indigo-500"
              />
            </div>
            <span
              className={`pointer-events-none absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 ${caretClass}`}
            />
          </div>
        )}
      </div>

      {/* 6. Line Style & Arrow / Shape Fill Popover */}
      <div className="relative">
        <button
          type="button"
          data-ink-style-trigger
          data-ink-dashed={inkDashed ? 'true' : 'false'}
          data-ink-arrow-mode={inkArrowMode}
          onClick={() => togglePopover('style')}
          title={t('canvas.ink.stylePopoverTitle')}
          className={`flex h-9 items-center gap-1 rounded-xl px-2 transition ${
            openPopover === 'style'
              ? subtleActiveBtnClass
              : inkDashed || inkArrowMode !== 'none' || (inkShapeFill && (inkTool === 'circle' || inkTool === 'rect'))
                ? subtleActiveBtnClass
                : idleBtnClass
          } ${isEraserActive ? 'opacity-50' : ''}`}
        >
          <svg width="18" height="16" viewBox="0 0 18 16" fill="none" aria-hidden="true">
            <line x1="2" y1="3" x2="16" y2="3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            <line
              x1="2"
              y1="8"
              x2="16"
              y2="8"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeDasharray="3 2.5"
              strokeLinecap="round"
            />
            <path
              d="M2 13H14.5M12 10.5L15 13L12 15.5"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <ChevronDown className="h-3 w-3 opacity-75" />
        </button>

        {openPopover === 'style' && (
          <div
            data-ink-style-popover
            className={`absolute bottom-full left-1/2 z-50 mb-3 w-44 -translate-x-1/2 space-y-2 rounded-xl border p-2 shadow-2xl backdrop-blur-md ${popoverShellClass}`}
          >
            {/* Solid vs Dashed */}
            <div>
              <div className="mb-1 px-1 text-[10px] font-semibold opacity-60">
                {t('canvas.ink.linePatternHeader')}
              </div>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  data-ink-pattern="solid"
                  data-ink-toggle-dashed={!inkDashed ? undefined : 'to-solid'}
                  onClick={() => onChangeDashed(false)}
                  title={t('canvas.ink.dashedOnTitle')}
                  className={`flex flex-col items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[10px] font-semibold transition ${
                    !inkDashed ? subtleActiveBtnClass : idleBtnClass
                  }`}
                >
                  <svg width="28" height="6" viewBox="0 0 28 6" fill="none" aria-hidden="true">
                    <line x1="2" y1="3" x2="26" y2="3" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                  </svg>
                  <span>{t('canvas.ink.solid')}</span>
                </button>
                <button
                  type="button"
                  data-ink-pattern="dashed"
                  data-ink-toggle-dashed
                  data-ink-dashed={inkDashed ? 'true' : 'false'}
                  onClick={() => onChangeDashed(true)}
                  title={t('canvas.ink.dashedOffTitle')}
                  className={`flex flex-col items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[10px] font-semibold transition ${
                    inkDashed ? subtleActiveBtnClass : idleBtnClass
                  }`}
                >
                  <svg width="28" height="6" viewBox="0 0 28 6" fill="none" aria-hidden="true">
                    <line
                      x1="2"
                      y1="3"
                      x2="26"
                      y2="3"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeDasharray="5 4"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span>{t('canvas.ink.dashed')}</span>
                </button>
              </div>
            </div>

            {/* Arrowheads (Pen / Line) */}
            {(inkTool === 'pen' || inkTool === 'line' || inkTool === 'eraser') && (
              <div className="border-t border-slate-500/20 pt-2">
                <div className="mb-1 px-1 text-[10px] font-semibold opacity-60">
                  {t('canvas.ink.arrowHeader')}
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'none', label: t('canvas.ink.arrowNone') },
                      { id: 'end', label: t('canvas.ink.arrowEnd') },
                      { id: 'both', label: t('canvas.ink.arrowBoth') },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      data-ink-arrow-option={mode.id}
                      onClick={() => onChangeArrowMode(mode.id)}
                      title={mode.label}
                      className={`flex flex-col items-center justify-center gap-1 rounded-lg px-1 py-1.5 text-[10px] font-semibold transition ${
                        inkArrowMode === mode.id ? subtleActiveBtnClass : idleBtnClass
                      }`}
                    >
                      <svg width="24" height="10" viewBox="0 0 24 10" fill="none" aria-hidden="true">
                        {mode.id === 'none' && (
                          <line x1="3" y1="5" x2="21" y2="5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                        )}
                        {mode.id === 'end' && (
                          <path
                            d="M3 5H20M16.5 2L20.5 5L16.5 8"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        )}
                        {mode.id === 'both' && (
                          <path
                            d="M4 5H20M7.5 2L3.5 5L7.5 8M16.5 2L20.5 5L16.5 8"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        )}
                      </svg>
                      <span className="truncate">{mode.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Shape Fill (Circle / Rect) */}
            {(inkTool === 'circle' || inkTool === 'rect') && (
              <div className="border-t border-slate-500/20 pt-2">
                <div className="mb-1 px-1 text-[10px] font-semibold opacity-60">
                  {t('canvas.ink.shapeFillHeader')}
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    data-ink-toggle-fill={!inkShapeFill ? undefined : 'outline'}
                    onClick={() => {
                      if (inkShapeFill) onToggleShapeFill();
                    }}
                    className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${
                      !inkShapeFill ? subtleActiveBtnClass : idleBtnClass
                    }`}
                  >
                    {t('canvas.ink.outline')}
                  </button>
                  <button
                    type="button"
                    data-ink-toggle-fill
                    onClick={() => {
                      if (!inkShapeFill) onToggleShapeFill();
                    }}
                    className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${
                      inkShapeFill ? subtleActiveBtnClass : idleBtnClass
                    }`}
                  >
                    {t('canvas.ink.filled')}
                  </button>
                </div>
              </div>
            )}

            <span
              className={`pointer-events-none absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 ${caretClass}`}
            />
          </div>
        )}
      </div>

      {/* 7. Layers & Clear Popover */}
      <div className="relative">
        <button
          type="button"
          data-ink-layers-trigger
          onClick={() => togglePopover('layers')}
          title={t('canvas.ink.layersPopoverTitle', { count: inkLayerCount })}
          className={`relative flex h-9 items-center gap-1 rounded-xl px-2 transition ${
            openPopover === 'layers'
              ? subtleActiveBtnClass
              : !showInkLayer
                ? 'bg-amber-500/15 text-amber-500'
                : idleBtnClass
          }`}
        >
          <Layers className="h-4 w-4" />
          <span className="font-mono text-[10px] font-bold">{inkLayerCount}</span>
          <ChevronDown className="h-3 w-3 opacity-75" />
          {!showInkLayer && (
            <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-500" />
          )}
        </button>

        {openPopover === 'layers' && (
          <div
            data-ink-layers-popover
            className={`absolute bottom-full left-1/2 z-50 mb-3 w-44 -translate-x-1/2 space-y-1 rounded-xl border p-1.5 text-xs shadow-2xl backdrop-blur-md ${popoverShellClass}`}
          >
            <button
              type="button"
              data-ink-new-layer
              onClick={() => {
                onStartNewLayer();
                setOpenPopover(null);
              }}
              title={t('canvas.ink.newLayerTitle')}
              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-semibold transition ${idleBtnClass}`}
            >
              <Plus className="h-3.5 w-3.5 text-indigo-500" />
              <span>{t('canvas.ink.newLayer')}</span>
            </button>

            <button
              type="button"
              data-ink-toggle-visible
              onClick={onToggleShowLayers}
              title={showInkLayer ? t('canvas.ink.hideAllTitle') : t('canvas.ink.showAllTitle')}
              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[11px] font-semibold transition ${
                showInkLayer ? idleBtnClass : 'bg-amber-500/15 text-amber-500'
              }`}
            >
              <span className="flex items-center gap-2">
                {showInkLayer ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                <span>
                  {showInkLayer ? t('canvas.ink.hideAllShort') : t('canvas.ink.showAllShort')}
                </span>
              </span>
              <span className="font-mono text-[10px] opacity-65">
                {t('canvas.ink.layerCount', { count: inkLayerCount })}
              </span>
            </button>

            <div className="my-1 h-px bg-slate-500/20" />

            <button
              type="button"
              data-ink-clear-all
              disabled={totalInkStrokeCount === 0}
              onClick={() => {
                onClearAllLayers();
                setOpenPopover(null);
              }}
              title={t('canvas.ink.clearAllTitle')}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-semibold text-rose-500 transition hover:bg-rose-500/15 disabled:opacity-35"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t('common.clear')}</span>
            </button>

            <span
              className={`pointer-events-none absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 ${caretClass}`}
            />
          </div>
        )}
      </div>

      <div className="mx-0.5 h-5 w-px bg-slate-400/25" />

      {/* 8. Done / Exit Ink Mode (Esc) */}
      <button
        type="button"
        data-ink-exit
        onClick={onExit}
        title={t('canvas.ink.exitTitle')}
        className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${idleBtnClass}`}
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
};
