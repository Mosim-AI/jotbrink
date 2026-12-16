import React, { useEffect, useRef, useState } from 'react';
import { Check, Pipette, Plus, X } from 'lucide-react';
import {
  formatRgbDisplay,
  hexToHsv,
  hsvToHex,
  parseFlexibleColorInput,
} from '../../core/inkStrokes';
import type { MindMapTheme } from '../../core/themes';
import { useI18n } from '../../i18n';
import { useSettingsStore } from '../../store/useSettingsStore';

interface InkColorPopoverProps {
  color: string;
  opacity: number;
  theme: MindMapTheme;
  placement?: 'top' | 'bottom';
  onChangeColor: (hex: string) => void;
  onChangeOpacity: (opacity: number) => void;
  onClose: () => void;
}

interface EyeDropperResult {
  sRGBHex: string;
}

interface EyeDropperConstructor {
  new (): {
    open: () => Promise<EyeDropperResult>;
  };
}

/**
 * PureRef 風格極簡專業調色盤彈窗：
 * - 2D 飽和度／明度色盤 + 色相條 + 透明度滑桿（5%–100%）
 * - 原生 EyeDropper 吸管（支援直接吸取畫布節點與螢幕任意像素）
 * - 彈性色碼輸入（#hex / rgb() / rgba() / hsl() / CSS 色名）
 * - 自訂「記錄顏色」色槽（永久存於 ~/.jotbrink/settings.json）
 */
export const InkColorPopover: React.FC<InkColorPopoverProps> = ({
  color,
  opacity,
  theme,
  placement = 'bottom',
  onChangeColor,
  onChangeOpacity,
  onClose,
}) => {
  const { t } = useI18n();
  const isDark = theme.isDark;
  const savedColors = useSettingsStore((s) => s.settings.inkSavedColors ?? []);
  const updateSettings = useSettingsStore((s) => s.updateSettings);

  const [hsv, setHsv] = useState(() => hexToHsv(color));
  const [codeInput, setCodeInput] = useState(color.toUpperCase());
  const [codeError, setCodeError] = useState(false);
  const [eyedropperUnsupported, setEyedropperUnsupported] = useState(false);
  const svBoxRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  // Sync external color updates (unless user is actively dragging inside SV)
  const draggingSvRef = useRef(false);
  useEffect(() => {
    if (!draggingSvRef.current) {
      setHsv(hexToHsv(color));
      setCodeInput(color.toUpperCase());
      setCodeError(false);
    }
  }, [color]);

  // Close on click outside
  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        const targetEl = e.target as HTMLElement | null;
        if (targetEl?.closest('[data-ink-color-trigger]')) return;
        onClose();
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [onClose]);

  const updateFromSvPointer = (clientX: number, clientY: number) => {
    const box = svBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const s = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const v = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
    setHsv((prev) => {
      const next = { h: prev.h, s, v };
      const hex = hsvToHex(next.h, next.s, next.v);
      onChangeColor(hex);
      setCodeInput(hex);
      setCodeError(false);
      return next;
    });
  };

  const handleSvMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    draggingSvRef.current = true;
    updateFromSvPointer(e.clientX, e.clientY);

    const onMove = (ev: MouseEvent) => {
      updateFromSvPointer(ev.clientX, ev.clientY);
    };
    const onUp = () => {
      draggingSvRef.current = false;
      window.removeEventListener('mousemove', onMove, true);
      window.removeEventListener('mouseup', onUp, true);
      window.removeEventListener('blur', onUp);
    };
    window.addEventListener('mousemove', onMove, true);
    window.addEventListener('mouseup', onUp, true);
    window.addEventListener('blur', onUp);
  };

  const handleHueChange = (nextHue: number) => {
    setHsv((prev) => {
      const next = { ...prev, h: nextHue };
      const hex = hsvToHex(next.h, next.s, next.v);
      onChangeColor(hex);
      setCodeInput(hex);
      setCodeError(false);
      return next;
    });
  };

  const applyCodeInput = () => {
    const parsed = parseFlexibleColorInput(codeInput);
    if (!parsed) {
      setCodeError(true);
      return;
    }
    setCodeError(false);
    onChangeColor(parsed.hex);
    setHsv(hexToHsv(parsed.hex));
    setCodeInput(parsed.hex);
    if (typeof parsed.alpha === 'number') {
      onChangeOpacity(Math.round(parsed.alpha * 100) / 100);
    }
  };

  const handleEyedropper = async () => {
    const ctor = (window as unknown as { EyeDropper?: EyeDropperConstructor }).EyeDropper;
    if (!ctor) {
      setEyedropperUnsupported(true);
      return;
    }
    try {
      setEyedropperUnsupported(false);
      const dropper = new ctor();
      const res = await dropper.open();
      if (res?.sRGBHex) {
        const hex = res.sRGBHex.toUpperCase();
        onChangeColor(hex);
        setHsv(hexToHsv(hex));
        setCodeInput(hex);
        setCodeError(false);
      }
    } catch {
      // User pressed Esc or canceled eyedropper
    }
  };

  const normalizedHex = color.toUpperCase();
  const isAlreadySaved = savedColors.some((c) => c.toUpperCase() === normalizedHex);

  const handleSaveCurrentColor = () => {
    if (isAlreadySaved) return;
    const next = [normalizedHex, ...savedColors].slice(0, 24);
    updateSettings({ inkSavedColors: next });
  };

  const handleRemoveSavedColor = (hexToRemove: string) => {
    const next = savedColors.filter((c) => c.toUpperCase() !== hexToRemove.toUpperCase());
    updateSettings({ inkSavedColors: next });
  };

  const pureHueHex = hsvToHex(hsv.h, 1, 1);
  const opacityPct = Math.round(opacity * 100);
  const rgbDisplay = formatRgbDisplay(normalizedHex, opacity);
  const themeSwatches = Array.from(
    new Set([theme.rootBg, ...theme.branchColors.slice(0, 5)].map((c) => c.toUpperCase()))
  );

  return (
    <div
      ref={popoverRef}
      data-ink-color-popover
      onMouseDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className={`absolute z-50 w-[264px] rounded-2xl border p-3 shadow-2xl backdrop-blur-md ${
        placement === 'top'
          ? 'bottom-full left-1/2 mb-3 -translate-x-1/2'
          : 'left-0 top-full mt-2'
      } ${
        isDark
          ? 'border-slate-700/90 bg-slate-900/95 text-slate-100'
          : 'border-slate-200/90 bg-white/98 text-slate-800'
      }`}
    >
      {/* 1. 2D Saturation / Value Picker */}
      <div
        ref={svBoxRef}
        data-ink-sv-box
        onMouseDown={handleSvMouseDown}
        className="relative h-32 w-full cursor-crosshair overflow-hidden rounded-xl border border-slate-500/25 select-none"
        style={{ backgroundColor: pureHueHex }}
      >
        <div
          className="absolute inset-0"
          style={{
            background: 'linear-gradient(to right, #ffffff, rgba(255,255,255,0))',
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background: 'linear-gradient(to top, #000000, rgba(0,0,0,0))',
          }}
        />
        <div
          className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgba(15,23,42,0.8)]"
          style={{
            left: `${hsv.s * 100}%`,
            top: `${(1 - hsv.v) * 100}%`,
            backgroundColor: normalizedHex,
          }}
        />
      </div>

      {/* 2. Hue Slider + Eyedropper */}
      <div className="mt-2.5 flex items-center gap-2">
        <button
          type="button"
          data-ink-eyedropper
          onClick={() => void handleEyedropper()}
          title={t('canvas.inkColor.eyedropperTitle')}
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition ${
            isDark
              ? 'border-slate-700 bg-slate-800 text-slate-200 hover:border-indigo-500 hover:text-indigo-300'
              : 'border-slate-200 bg-slate-100 text-slate-700 hover:border-indigo-500 hover:text-indigo-600'
          }`}
        >
          <Pipette className="h-3.5 w-3.5" />
        </button>

        <div className="flex-1 space-y-2">
          {/* Rainbow Hue Track */}
          <input
            type="range"
            aria-label={t('canvas.inkColor.hueAria')}
            data-ink-hue-slider
            min={0}
            max={360}
            step={1}
            value={Math.round(hsv.h)}
            onChange={(e) => handleHueChange(Number(e.target.value))}
            onMouseUp={(e) => e.currentTarget.blur()}
            onPointerUp={(e) => e.currentTarget.blur()}
            className="h-2.5 w-full cursor-pointer appearance-none rounded-full outline-none"
            style={{
              background:
                'linear-gradient(to right, #FF0000 0%, #FFFF00 17%, #00FF00 33%, #00FFFF 50%, #0000FF 67%, #FF00FF 83%, #FF0000 100%)',
            }}
          />

          {/* Opacity Slider */}
          <div className="flex items-center gap-2">
            <div
              className="relative flex h-2.5 flex-1 items-center rounded-full"
              style={{
                backgroundImage: `linear-gradient(to right, transparent, ${normalizedHex}), repeating-conic-gradient(#cbd5e1 0% 25%, #ffffff 0% 50%)`,
                backgroundSize: '100% 100%, 8px 8px',
              }}
            >
              <input
                type="range"
                aria-label={t('canvas.inkColor.opacityAria')}
                data-ink-opacity-slider
                min={5}
                max={100}
                step={1}
                value={opacityPct}
                onChange={(e) => onChangeOpacity(Number(e.target.value) / 100)}
                onMouseUp={(e) => e.currentTarget.blur()}
                onPointerUp={(e) => e.currentTarget.blur()}
                className="h-2.5 w-full cursor-pointer appearance-none bg-transparent outline-none"
              />
            </div>
            <span
              data-ink-opacity-label
              className="w-9 text-right font-mono text-[10px] font-semibold opacity-75"
            >
              {opacityPct}%
            </span>
          </div>
        </div>
      </div>

      {eyedropperUnsupported && (
        <div className="mt-1.5 text-[10px] text-amber-500">
          {t('canvas.inkColor.eyedropperUnsupported')}
        </div>
      )}

      {/* 3. Flexible Color Code Input (Hex / RGB / RGBA / HSL / CSS Name) */}
      <div className="mt-2.5">
        <div className="flex items-center gap-1.5">
          <span
            className="relative h-7 w-7 shrink-0 overflow-hidden rounded-lg border border-slate-500/30"
            style={{
              backgroundImage: 'repeating-conic-gradient(#cbd5e1 0% 25%, #ffffff 0% 50%)',
              backgroundSize: '8px 8px',
            }}
          >
            <span
              className="absolute inset-0"
              style={{ backgroundColor: normalizedHex, opacity }}
            />
          </span>
          <input
            type="text"
            data-ink-color-input
            value={codeInput}
            onChange={(e) => {
              setCodeInput(e.target.value);
              setCodeError(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                applyCodeInput();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                onClose();
              }
            }}
            onBlur={applyCodeInput}
            placeholder="#EF4444 / rgb() / coral"
            className={`min-w-0 flex-1 rounded-lg border px-2 py-1 font-mono text-[11px] outline-none transition ${
              codeError
                ? 'border-rose-500 bg-rose-500/10 text-rose-500'
                : isDark
                  ? 'border-slate-700 bg-slate-800 text-slate-100 focus:border-indigo-500'
                  : 'border-slate-200 bg-slate-50 text-slate-800 focus:border-indigo-500'
            }`}
          />
          <button
            type="button"
            data-ink-color-apply
            onClick={applyCodeInput}
            title={t('canvas.inkColor.applyCodeTitle')}
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition ${
              isDark
                ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-indigo-600 hover:text-white'
                : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-indigo-600 hover:text-white'
            }`}
          >
            <Check className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="mt-1 flex items-center justify-between text-[10px] opacity-60">
          <span className="truncate font-mono">{rgbDisplay}</span>
          <span>{t('canvas.inkColor.supportedFormats')}</span>
        </div>
      </div>

      {/* 4. Saved Swatches (記錄顏色 — persisted in ~/.jotbrink/settings.json) */}
      <div className="mt-3 border-t border-slate-500/20 pt-2.5">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-[10px] font-bold opacity-70">
            {t('canvas.inkColor.savedColorsHeader', { count: savedColors.length })}
          </span>
          <button
            type="button"
            data-ink-save-color
            onClick={handleSaveCurrentColor}
            disabled={isAlreadySaved}
            className={`flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-semibold transition ${
              isAlreadySaved
                ? 'cursor-default opacity-45'
                : 'bg-indigo-500/15 text-indigo-500 hover:bg-indigo-500/25'
            }`}
          >
            <Plus className="h-3 w-3" />
            <span>{isAlreadySaved ? t('canvas.inkColor.saved') : t('canvas.inkColor.saveCurrent')}</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {savedColors.map((hex) => {
            const active = hex.toUpperCase() === normalizedHex;
            return (
              <div key={hex} className="group relative">
                <button
                  type="button"
                  data-ink-saved-swatch={hex}
                  onClick={() => {
                    onChangeColor(hex);
                    setHsv(hexToHsv(hex));
                    setCodeInput(hex);
                  }}
                  title={hex}
                  className={`h-6 w-6 rounded-md border transition ${
                    active
                      ? 'scale-110 border-indigo-500 ring-2 ring-indigo-500/40'
                      : 'border-slate-500/30 hover:scale-105'
                  }`}
                  style={{ backgroundColor: hex }}
                />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRemoveSavedColor(hex);
                  }}
                  title={t('canvas.inkColor.removeSavedTitle', { hex })}
                  className="absolute -right-1 -top-1 hidden h-3.5 w-3.5 items-center justify-center rounded-full bg-slate-900 text-white shadow group-hover:flex"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* 5. Current Sheet Theme Swatches (quick harmonize) */}
      <div className="mt-2.5 border-t border-slate-500/15 pt-2">
        <div className="mb-1 text-[10px] font-semibold opacity-55">
          {t('canvas.inkColor.themeSwatchesHeader')}
        </div>
        <div className="flex items-center gap-1.5">
          {themeSwatches.map((hex) => (
            <button
              key={`theme-${hex}`}
              type="button"
              onClick={() => {
                onChangeColor(hex);
                setHsv(hexToHsv(hex));
                setCodeInput(hex);
              }}
              title={t('canvas.inkColor.applyThemeColorTitle', { hex })}
              className="h-5 w-5 rounded-full border border-slate-500/30 transition hover:scale-110"
              style={{ backgroundColor: hex }}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
