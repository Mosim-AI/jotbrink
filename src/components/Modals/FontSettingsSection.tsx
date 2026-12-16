import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  FolderOpen,
  Monitor,
  RotateCcw,
  Search,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import {
  BUILTIN_FONT_PRESETS,
  DEFAULT_FONT_PREFERENCE,
  formatFontSizeBytes,
  isDefaultFontPreference,
  isLocalFontAccessSupported,
  parseFontPreference,
  queryLocalSystemFonts,
  resolveActiveFontStack,
} from '../../core/fonts';
import { useI18n } from '../../i18n';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useWorkbookStore } from '../../store/useWorkbookStore';

interface FontSettingsSectionProps {
  isDark: boolean;
}

export const FontSettingsSection: React.FC<FontSettingsSectionProps> = ({ isDark }) => {
  const { t } = useI18n();
  const settings = useSettingsStore((s) => s.settings);
  const customFonts = useSettingsStore((s) => s.customFonts);
  const fontsDir = useSettingsStore((s) => s.fontsDir);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const uploadCustomFont = useSettingsStore((s) => s.uploadCustomFont);
  const deleteCustomFont = useSettingsStore((s) => s.deleteCustomFont);
  const clearMeasuredSizes = useWorkbookStore((s) => s.clearMeasuredSizes);
  const showToast = useWorkbookStore((s) => s.showToast);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const [systemFonts, setSystemFonts] = useState<string[]>([]);
  const [systemFontsLoaded, setSystemFontsLoaded] = useState(false);
  const [systemFontsLoading, setSystemFontsLoading] = useState(false);
  const [systemFontsDenied, setSystemFontsDenied] = useState(false);
  const [systemFontQuery, setSystemFontQuery] = useState('');
  const [manualFontInput, setManualFontInput] = useState('');

  const parsedPref = parseFontPreference(settings.fontPreference);
  const activeFontStack = useMemo(
    () => resolveActiveFontStack(settings, customFonts),
    [settings, customFonts]
  );
  const isDefault = isDefaultFontPreference(settings.fontPreference);
  const localFontApiSupported = useMemo(() => isLocalFontAccessSupported(), []);

  const activeFontLabel = useMemo(() => {
    if (parsedPref.kind === 'preset') {
      const preset = BUILTIN_FONT_PRESETS.find((p) => p.id === parsedPref.value);
      return preset ? t(preset.labelKey) : t('settings.fonts.preset.default');
    }
    if (parsedPref.kind === 'system') {
      return parsedPref.value;
    }
    const custom = customFonts.find((f) => f.id === parsedPref.value);
    return custom?.name || settings.fontCustomFamilyName || t('settings.fonts.customBadge');
  }, [parsedPref, customFonts, settings.fontCustomFamilyName, t]);

  const activeSourceBadge =
    parsedPref.kind === 'custom'
      ? t('settings.fonts.customBadge')
      : parsedPref.kind === 'system'
        ? t('settings.fonts.systemBadge')
        : t('settings.fonts.builtinBadge');

  const applyFontChoice = (fontPreference: string, fontCustomFamilyName = '') => {
    updateSettings({ fontPreference, fontCustomFamilyName });
    clearMeasuredSizes();
  };

  const handleUploadFiles = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadError(null);
    try {
      const saved = await uploadCustomFont(file);
      clearMeasuredSizes();
      showToast(t('settings.fonts.uploadSuccess', { name: saved.name }));
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Upload failed';
      setUploadError(reason);
      showToast(t('settings.fonts.uploadFailed', { reason }));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDeleteCustomFont = async (fontId: string, name: string) => {
    const ok = await deleteCustomFont(fontId);
    if (ok) {
      clearMeasuredSizes();
      showToast(t('settings.fonts.deleteSuccess', { name }));
    }
  };

  const handleLoadSystemFonts = async () => {
    setSystemFontsLoading(true);
    setSystemFontsDenied(false);
    try {
      const res = await queryLocalSystemFonts();
      if (res.denied) {
        setSystemFontsDenied(true);
      } else {
        setSystemFonts(res.families);
        setSystemFontsLoaded(true);
      }
    } finally {
      setSystemFontsLoading(false);
    }
  };

  const handleApplyManualFont = () => {
    const cleaned = manualFontInput.trim();
    if (!cleaned) return;
    applyFontChoice(`system:${cleaned}`, cleaned);
    setManualFontInput('');
    showToast(t('settings.fonts.appliedToast', { name: cleaned }));
  };

  const filteredSystemFonts = useMemo(() => {
    const q = systemFontQuery.trim().toLowerCase();
    const list = q
      ? systemFonts.filter((fam) => fam.toLowerCase().includes(q))
      : systemFonts;
    return list.slice(0, 60);
  }, [systemFonts, systemFontQuery]);

  const subtleCardCls = isDark
    ? 'border-slate-800 bg-slate-900/60'
    : 'border-slate-200/85 bg-slate-50/80';

  const itemIdleCls = isDark
    ? 'border-slate-800 bg-slate-900/70 hover:border-slate-600 hover:bg-slate-800/80'
    : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50';

  const inputCls = isDark
    ? 'border-slate-700 bg-slate-900 text-slate-100 placeholder:text-slate-500 focus:border-indigo-500'
    : 'border-slate-200 bg-white text-slate-800 placeholder:text-slate-400 focus:border-indigo-500';

  return (
    <div className="space-y-6" data-settings-fonts-section>
      {/* 1. Live Typography Preview */}
      <div className={`rounded-xl border p-4 ${subtleCardCls}`} data-font-preview-card>
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Type className="h-4 w-4 text-indigo-500" />
            <span className="text-xs font-bold">{t('settings.fonts.activeLabel')}</span>
            <span className="rounded-md bg-indigo-500/15 px-2 py-0.5 text-[11px] font-semibold text-indigo-500">
              {activeFontLabel}
            </span>
            <span className="rounded-full bg-slate-500/15 px-2 py-0.5 text-[10px] font-medium opacity-75">
              {activeSourceBadge}
            </span>
          </div>
          {!isDefault && (
            <button
              type="button"
              data-font-reset-default
              onClick={() => applyFontChoice(DEFAULT_FONT_PREFERENCE, '')}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium opacity-75 transition hover:bg-slate-500/15 hover:opacity-100"
            >
              <RotateCcw className="h-3 w-3" />
              <span>{t('settings.fonts.resetDefault')}</span>
            </button>
          )}
        </div>
        <div
          className={`rounded-lg border px-3.5 py-3 ${
            isDark ? 'border-slate-800 bg-slate-950/75' : 'border-slate-200/80 bg-white'
          }`}
          style={{ fontFamily: activeFontStack }}
        >
          <div className="text-base font-bold leading-snug">
            {t('settings.fonts.previewHeadline')}
          </div>
          <div className="mt-1 text-xs leading-relaxed opacity-75">
            {t('settings.fonts.previewBody')}
          </div>
        </div>
      </div>

      {/* 2. Built-in Curated Presets */}
      <div>
        <div className="mb-2.5 flex items-center justify-between">
          <div>
            <div className="text-xs font-bold">{t('settings.fonts.builtinTitle')}</div>
            <div className="text-[11px] opacity-65">{t('settings.fonts.builtinDesc')}</div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {BUILTIN_FONT_PRESETS.map((preset) => {
            const active = parsedPref.kind === 'preset' && parsedPref.value === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                data-font-preset={preset.id}
                aria-pressed={active}
                onClick={() => applyFontChoice(`preset:${preset.id}`, '')}
                className={`group flex flex-col items-start rounded-xl border px-3 py-2.5 text-left transition ${
                  active
                    ? 'border-indigo-500 bg-indigo-600 text-white shadow-xs'
                    : itemIdleCls
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span
                    className="text-base font-bold leading-none"
                    style={{ fontFamily: preset.cssStack }}
                  >
                    {preset.sampleTag}
                  </span>
                  {active && (
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/20">
                      <Check className="h-2.5 w-2.5" />
                    </span>
                  )}
                </div>
                <div
                  className="mt-2 truncate text-xs font-semibold"
                  style={{ fontFamily: preset.cssStack }}
                >
                  {t(preset.labelKey)}
                </div>
                <div
                  className={`mt-0.5 line-clamp-1 text-[10.5px] ${
                    active ? 'text-indigo-100' : 'opacity-60'
                  }`}
                >
                  {t(preset.descKey)}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Custom Uploaded Fonts (.ttf / .otf / .woff / .woff2) -> ~/.jotbrink/fonts/ */}
      <div className="border-t border-slate-400/15 pt-5" data-custom-fonts-section>
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold">{t('settings.fonts.customTitle')}</div>
            <div className="text-[11px] opacity-65">{t('settings.fonts.customDesc')}</div>
          </div>
          <button
            type="button"
            data-upload-font-btn
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>
              {uploading ? t('settings.fonts.uploading') : t('settings.fonts.uploadBtn')}
            </span>
          </button>
          <input
            ref={fileInputRef}
            data-upload-font-input
            type="file"
            accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
            onChange={(e) => void handleUploadFiles(e.target.files)}
            className="hidden"
          />
        </div>

        {/* Drag-and-drop dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!dragOver) setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            void handleUploadFiles(e.dataTransfer.files);
          }}
          className={`rounded-xl border border-dashed px-3.5 py-2.5 text-[11px] transition ${
            dragOver
              ? 'border-indigo-500 bg-indigo-500/10 text-indigo-500'
              : isDark
                ? 'border-slate-700/80 bg-slate-900/40 text-slate-400'
                : 'border-slate-300 bg-slate-50/60 text-slate-500'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{t('settings.fonts.dropHint')}</span>
            <span className="inline-flex items-center gap-1 font-mono text-[10px] opacity-75">
              <FolderOpen className="h-3 w-3" />
              {fontsDir || '~/.jotbrink/fonts'}
            </span>
          </div>
        </div>

        {uploadError && (
          <div
            data-font-upload-error
            className="mt-2 flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-500"
          >
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>{uploadError}</span>
          </div>
        )}

        {customFonts.length > 0 && (
          <div className="mt-2.5 space-y-1.5">
            {customFonts.map((font) => {
              const active = parsedPref.kind === 'custom' && parsedPref.value === font.id;
              return (
                <div
                  key={font.id}
                  role="button"
                  tabIndex={0}
                  data-custom-font-option={font.id}
                  aria-pressed={active}
                  onClick={() => applyFontChoice(`custom:${font.id}`, font.family)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      applyFontChoice(`custom:${font.id}`, font.family);
                    }
                  }}
                  className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2 transition ${
                    active
                      ? 'border-indigo-500 bg-indigo-600 text-white shadow-xs'
                      : itemIdleCls
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div
                      className="truncate text-xs font-bold"
                      style={{ fontFamily: `'${font.family}', sans-serif` }}
                    >
                      {font.name}
                    </div>
                    <div
                      className={`mt-0.5 flex items-center gap-2 font-mono text-[10px] ${
                        active ? 'text-indigo-100' : 'opacity-60'
                      }`}
                    >
                      <span className="truncate">{font.filename}</span>
                      <span>·</span>
                      <span className="uppercase">{font.format}</span>
                      <span>·</span>
                      <span>{formatFontSizeBytes(font.sizeBytes)}</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {active && (
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/20">
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                    <button
                      type="button"
                      data-delete-custom-font={font.id}
                      title={t('settings.fonts.deleteBtn')}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteCustomFont(font.id, font.name);
                      }}
                      className={`rounded-lg p-1.5 transition ${
                        active
                          ? 'text-indigo-100 hover:bg-white/20 hover:text-white'
                          : 'opacity-55 hover:bg-rose-500/15 hover:text-rose-500 hover:opacity-100'
                      }`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. Local OS System Fonts (queryLocalFonts + manual fallback) */}
      <div className="border-t border-slate-400/15 pt-5" data-system-fonts-section>
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold">{t('settings.fonts.systemTitle')}</div>
            <div className="text-[11px] opacity-65">{t('settings.fonts.systemDesc')}</div>
          </div>
          {localFontApiSupported && (
            <button
              type="button"
              data-load-system-fonts
              disabled={systemFontsLoading}
              onClick={() => void handleLoadSystemFonts()}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${itemIdleCls}`}
            >
              <Monitor className="h-3.5 w-3.5 text-indigo-500" />
              <span>
                {systemFontsLoading
                  ? t('settings.fonts.loadingSystem')
                  : systemFontsLoaded
                    ? t('settings.fonts.reloadSystemCount', { count: systemFonts.length })
                    : t('settings.fonts.loadSystemBtn')}
              </span>
            </button>
          )}
        </div>

        {systemFontsDenied && (
          <div className="mb-2.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-600 dark:text-amber-300">
            {t('settings.fonts.systemDenied')}
          </div>
        )}

        {systemFontsLoaded && systemFonts.length > 0 && (
          <div className="mb-3 space-y-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 opacity-50" />
              <input
                type="text"
                data-system-font-search
                value={systemFontQuery}
                onChange={(e) => setSystemFontQuery(e.target.value)}
                placeholder={t('settings.fonts.searchSystemPlaceholder')}
                className={`w-full rounded-lg border py-1.5 pl-8 pr-3 text-xs outline-none transition ${inputCls}`}
              />
            </div>
            <div className="grid max-h-44 grid-cols-2 gap-1.5 overflow-y-auto pr-1">
              {filteredSystemFonts.map((family) => {
                const active = parsedPref.kind === 'system' && parsedPref.value === family;
                return (
                  <button
                    key={family}
                    type="button"
                    data-system-font-option={family}
                    onClick={() => applyFontChoice(`system:${family}`, family)}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                      active
                        ? 'border-indigo-500 bg-indigo-600 font-semibold text-white'
                        : itemIdleCls
                    }`}
                  >
                    <span className="truncate" style={{ fontFamily: `'${family}', sans-serif` }}>
                      {family}
                    </span>
                    {active && <Check className="h-3 w-3 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Direct manual system font name input (works on every browser) */}
        <div className="flex items-center gap-2">
          <input
            type="text"
            data-manual-font-input
            value={manualFontInput}
            onChange={(e) => setManualFontInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleApplyManualFont();
              }
            }}
            placeholder={t('settings.fonts.manualPlaceholder')}
            className={`min-w-0 flex-1 rounded-lg border px-3 py-1.5 text-xs outline-none transition ${inputCls}`}
          />
          <button
            type="button"
            data-manual-font-apply
            disabled={!manualFontInput.trim()}
            onClick={handleApplyManualFont}
            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-40"
          >
            {t('settings.fonts.applyManualBtn')}
          </button>
        </div>
      </div>
    </div>
  );
};
