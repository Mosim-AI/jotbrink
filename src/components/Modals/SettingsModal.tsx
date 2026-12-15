import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  FileText,
  Globe,
  HardDrive,
  Keyboard,
  Languages,
  Link2,
  Monitor,
  Palette,
  Play,
  Power,
  RotateCcw,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import {
  getLinkDisplayModeMeta,
  resolveLinkDisplayMode,
  resolveThumbnailSize,
} from '../../core/linkDisplay';
import { usePwaStore } from '../../core/pwaSupport';
import { SHORTCUT_DEFINITIONS, isShortcutCustomized } from '../../core/shortcuts';
import { getThemeDisplayName, type MindMapTheme } from '../../core/themes';
import type { GlobalSettings, LinkDisplayMode, ThumbnailSize } from '../../core/types';
import {
  createBaseLanguagePackTemplate,
  detectBrowserLocale,
  getLocaleMeta,
  useI18n,
  validateJotbrinkLanguagePack,
} from '../../i18n';
import { downloadTextFile } from '../../io/exportSvg';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useAllThemes } from '../../store/useTheme';
import { useWorkbookStore } from '../../store/useWorkbookStore';
import { ShortcutSettingsTab } from './ShortcutSettingsTab';

interface SettingsModalProps {
  open: boolean;
  theme: MindMapTheme;
  onOpenCustomTheme?: () => void;
  onClose: () => void;
}

interface RuntimeStatusSnapshot {
  ok: boolean;
  app: string;
  version: string;
  mode: 'standalone' | 'dev';
  pid: number;
  host: string;
  port: number;
  lanMode: boolean;
  url: string;
  uptimeMs: number;
  canShutdown: boolean;
  logPath?: string;
}

const MODES: LinkDisplayMode[] = ['both', 'title-only', 'thumbnail-only', 'url-raw'];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  theme,
  onOpenCustomTheme,
  onClose,
}) => {
  const {
    t,
    locale,
    preference,
    registeredLocales,
    setLocalePreference,
    upsertCustomLanguagePack,
    deleteCustomLanguagePack,
  } = useI18n();
  const importInputRef = useRef<HTMLInputElement>(null);
  const packImportInputRef = useRef<HTMLInputElement>(null);
  const settings = useSettingsStore((s) => s.settings);
  const configFilePath = useSettingsStore((s) => s.configFilePath);
  const diskSynced = useSettingsStore((s) => s.diskSynced);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const importSettingsObject = useSettingsStore((s) => s.importSettingsObject);
  const resetSettings = useSettingsStore((s) => s.resetSettings);

  const workbook = useWorkbookStore((s) => s.workbook);
  const setWorkbookLinkDisplayMode = useWorkbookStore((s) => s.setWorkbookLinkDisplayMode);
  const setWorkbookThumbnailSize = useWorkbookStore((s) => s.setWorkbookThumbnailSize);
  const clearMeasuredSizes = useWorkbookStore((s) => s.clearMeasuredSizes);
  const showToast = useWorkbookStore((s) => s.showToast);
  const allThemes = useAllThemes();
  const isStandaloneWindow = usePwaStore((s) => s.isStandalone);

  const [activeSettingsTab, setActiveSettingsTab] = useState<'general' | 'shortcuts'>('general');
  const [runtimeStatus, setRuntimeStatus] = useState<RuntimeStatusSnapshot | null>(null);
  const [confirmStopServer, setConfirmStopServer] = useState(false);
  const [stoppingServer, setStoppingServer] = useState(false);
  const [packImportErrors, setPackImportErrors] = useState<string[]>([]);

  const customizedShortcutCount = SHORTCUT_DEFINITIONS.filter((d) =>
    isShortcutCustomized(d.id, settings.customKeybindings)
  ).length;

  useEffect(() => {
    if (!open) {
      setConfirmStopServer(false);
      setPackImportErrors([]);
      return;
    }
    let cancelled = false;
    void fetch('/api/runtime/status')
      .then((res) => (res.ok ? (res.json() as Promise<RuntimeStatusSnapshot>) : null))
      .then((data) => {
        if (!cancelled && data?.ok) {
          setRuntimeStatus(data);
        }
      })
      .catch(() => {
        if (!cancelled) setRuntimeStatus(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  const handleStopBackgroundServer = async () => {
    if (!confirmStopServer) {
      setConfirmStopServer(true);
      return;
    }
    setStoppingServer(true);
    try {
      const res = await fetch('/api/runtime/shutdown', { method: 'POST' });
      if (res.ok) {
        showToast(t('settings.runtime.stoppingToast'));
        setRuntimeStatus(null);
      } else {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        showToast(data?.error ?? t('settings.runtime.stopFailed'));
      }
    } catch {
      showToast(t('settings.runtime.stopSent'));
    } finally {
      setStoppingServer(false);
      setConfirmStopServer(false);
    }
  };

  const formatUptime = (ms: number): string => {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    if (totalSec < 60) return t('settings.runtime.uptimeSec', { sec: totalSec });
    const mins = Math.floor(totalSec / 60);
    if (mins < 60) {
      return t('settings.runtime.uptimeMinSec', { min: mins, sec: totalSec % 60 });
    }
    const hrs = Math.floor(mins / 60);
    return t('settings.runtime.uptimeHrMin', { hr: hrs, min: mins % 60 });
  };

  const isDark = theme.isDark;
  const detectedLangName = getLocaleMeta(detectBrowserLocale()).name;

  const getLocaleCardHint = (item: (typeof registeredLocales)[number]): string => {
    if (item.code === 'en') return t('settings.language.enHint');
    if (item.code === 'zh-TW') return t('settings.language.zhTWHint');
    if (item.code === 'zh-CN') return t('settings.language.zhCNHint');
    return t('settings.language.customPackHint', { coverage: item.coveragePercent });
  };

  const handleImportLanguagePackFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch (parseErr) {
        const reason = parseErr instanceof Error ? parseErr.message : 'Invalid JSON';
        setPackImportErrors([reason]);
        showToast(t('settings.language.toast.packImportFailed', { reason }));
        return;
      }

      const result = validateJotbrinkLanguagePack(parsed, {
        allowBuiltinCode: false,
        requireFullCoverage: false,
      });
      if (!result.valid || !result.pack) {
        const errs = result.errors.length > 0 ? result.errors : ['Invalid JSON'];
        setPackImportErrors(errs.slice(0, 3));
        showToast(
          t('settings.language.toast.packImportFailed', {
            reason: errs[0] ?? 'Invalid JSON',
          })
        );
        return;
      }

      setPackImportErrors([]);
      upsertCustomLanguagePack(result.pack, true);
      showToast(
        t('settings.language.toast.packImported', {
          name: result.pack.name,
          code: result.pack.code,
          coverage: result.stats.coveragePercent,
        })
      );
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Invalid JSON';
      setPackImportErrors([reason]);
      showToast(t('settings.language.toast.packImportFailed', { reason }));
    } finally {
      e.target.value = '';
    }
  };

  const handleExportLanguageTemplate = () => {
    const tpl = createBaseLanguagePackTemplate('1.2.1');
    downloadTextFile(
      JSON.stringify(tpl, null, 2) + '\n',
      'en.jotbrink-locale.json',
      'application/json;charset=utf-8'
    );
    showToast(
      t('settings.language.toast.templateExported', {
        count: Object.keys(tpl.messages).length,
      })
    );
  };

  const handleGlobalUpdate = (patch: Partial<typeof settings>) => {
    updateSettings(patch);
    clearMeasuredSizes();
  };

  const previewVideoMode = resolveLinkDisplayMode(
    { mediaType: 'video', displayModeOverride: 'inherit' },
    workbook.linkSettings,
    settings
  );

  const previewWebMode = resolveLinkDisplayMode(
    { mediaType: 'webpage', displayModeOverride: 'inherit' },
    workbook.linkSettings,
    settings
  );

  const previewThumbSize = resolveThumbnailSize(workbook.linkSettings, settings);

  const panelCls = isDark
    ? 'border-slate-700 mf-surface text-slate-100'
    : 'border-slate-200 mf-surface text-slate-800';

  const cardCls = isDark
    ? 'border-slate-800 bg-slate-950/60'
    : 'border-slate-200/80 bg-slate-50/70';

  const renderPreviewCard = (kind: 'video' | 'webpage', mode: LinkDisplayMode) => {
    const isVideo = kind === 'video';
    const title = isVideo
      ? t('settings.preview.videoSampleTitle')
      : t('settings.preview.webSampleTitle');
    const url = isVideo
      ? 'https://www.youtube.com/watch?v=jotbrink_demo'
      : 'https://www.typescriptlang.org/docs/';
    const site = isVideo ? t('settings.preview.videoSampleSite') : 'typescriptlang.org';

    return (
      <div
        className={`rounded-xl border p-2.5 shadow-xs ${
          isDark ? 'border-slate-700 bg-slate-900' : 'border-slate-200 bg-white'
        }`}
      >
        <div className="mb-2 flex items-center justify-between text-[11px] font-semibold opacity-70">
          <span className="flex items-center gap-1">
            {isVideo ? <Video className="h-3 w-3 text-rose-500" /> : <Globe className="h-3 w-3 text-sky-500" />}
            {isVideo ? t('settings.preview.videoLabel') : t('settings.preview.webLabel')}
          </span>
          <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] text-indigo-500">
            {getLinkDisplayModeMeta(mode, locale).shortLabel}
          </span>
        </div>

        {mode === 'both' &&
          (previewThumbSize === 'xs' ? (
            <div className="flex items-center gap-2.5 rounded-lg border border-slate-500/20 p-1.5">
              <div
                className={`relative flex h-[36px] w-[64px] shrink-0 items-center justify-center rounded-md ${
                  isVideo
                    ? 'bg-gradient-to-br from-rose-500/30 via-indigo-500/25 to-slate-900/50'
                    : 'bg-gradient-to-br from-sky-500/25 via-indigo-500/20 to-emerald-500/20'
                }`}
              >
                {isVideo ? (
                  <Play className="h-3.5 w-3.5 fill-white/90 text-white/90" />
                ) : (
                  <Globe className="h-4 w-4 opacity-60" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="line-clamp-2 text-xs font-semibold leading-tight">{title}</div>
                <div className="mt-0.5 text-[10px] opacity-60">
                  {t('settings.preview.xsRowHint', { site })}
                </div>
              </div>
            </div>
          ) : (
            <div className="overflow-hidden rounded-lg border border-slate-500/20 p-1.5">
              <div
                className={`relative mb-1.5 flex h-20 items-center justify-center rounded-md ${
                  isVideo
                    ? 'bg-gradient-to-br from-rose-500/30 via-indigo-500/25 to-slate-900/50'
                    : 'bg-gradient-to-br from-sky-500/25 via-indigo-500/20 to-emerald-500/20'
                }`}
              >
                {isVideo ? (
                  <>
                    <Play className="h-6 w-6 fill-white/90 text-white/90" />
                    <span className="absolute bottom-1 right-1 rounded bg-slate-950/80 px-1 py-0.5 text-[9px] font-semibold text-white">
                      ▶ 10:24
                    </span>
                  </>
                ) : (
                  <Globe className="h-6 w-6 opacity-60" />
                )}
              </div>
              <div className="line-clamp-2 text-xs font-semibold leading-snug">{title}</div>
              <div className="mt-1 text-[10px] opacity-60">{site}</div>
            </div>
          ))}

        {mode === 'thumbnail-only' && (
          <div
            className={`relative flex items-center justify-center rounded-lg border border-slate-500/20 ${
              previewThumbSize === 'xs' ? 'h-[40px] w-[68px]' : 'h-24'
            } ${
              isVideo
                ? 'bg-gradient-to-br from-rose-500/35 via-indigo-500/25 to-slate-900/50'
                : 'bg-gradient-to-br from-sky-500/25 via-indigo-500/20 to-emerald-500/20'
            }`}
          >
            {isVideo ? (
              previewThumbSize === 'xs' ? (
                <Play className="h-4 w-4 fill-white/90 text-white/90" />
              ) : (
                <>
                  <Play className="h-7 w-7 fill-white/90 text-white/90" />
                  <span className="absolute bottom-1.5 right-1.5 rounded bg-slate-950/80 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    ▶ 10:24
                  </span>
                </>
              )
            ) : (
              <span className="text-[10px] font-medium opacity-75">
                {previewThumbSize === 'xs' ? '64px' : t('settings.preview.webCoverFallback')}
              </span>
            )}
          </div>
        )}

        {mode === 'title-only' && (
          <div className="flex items-center gap-2 rounded-lg border border-slate-500/20 px-2.5 py-2">
            {isVideo ? (
              <Video className="h-3.5 w-3.5 shrink-0 text-rose-500" />
            ) : (
              <Globe className="h-3.5 w-3.5 shrink-0 text-sky-500" />
            )}
            <span className="line-clamp-1 text-xs font-medium">{title}</span>
          </div>
        )}

        {mode === 'url-raw' && (
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-500/20 px-2.5 py-2">
            <Link2 className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
            <span className="truncate font-mono text-[11px] text-indigo-500 underline decoration-dotted">
              {url}
            </span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs" onClick={onClose} />

      <div
        className={`relative z-10 flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border shadow-2xl ${panelCls}`}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-400/20 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Settings className="h-5 w-5 text-indigo-500" />
            <div>
              <h2 className="text-base font-bold">{t('settings.title')}</h2>
              <p className="text-xs opacity-65">{t('settings.subtitle')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`rounded-lg p-1.5 transition ${
              isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Settings Top Tabs (General & Appearance | Shortcuts) */}
        <div className="flex items-center gap-1.5 border-b border-slate-400/15 px-5 py-2 text-xs font-semibold">
          <button
            type="button"
            data-settings-tab="general"
            onClick={() => setActiveSettingsTab('general')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              activeSettingsTab === 'general'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'opacity-70 hover:bg-slate-500/12 hover:opacity-100'
            }`}
          >
            <Settings className="h-3.5 w-3.5" />
            <span>{t('settings.tab.general')}</span>
          </button>
          <button
            type="button"
            data-settings-tab="shortcuts"
            onClick={() => setActiveSettingsTab('shortcuts')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              activeSettingsTab === 'shortcuts'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'opacity-70 hover:bg-slate-500/12 hover:opacity-100'
            }`}
          >
            <Keyboard className="h-3.5 w-3.5" />
            <span>{t('settings.tab.shortcuts')}</span>
            {customizedShortcutCount > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                  activeSettingsTab === 'shortcuts'
                    ? 'bg-white/25 text-white'
                    : 'bg-indigo-500/15 text-indigo-500'
                }`}
              >
                {customizedShortcutCount}
              </span>
            )}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {activeSettingsTab === 'shortcuts' ? (
            <ShortcutSettingsTab isDark={isDark} />
          ) : (
            <>
          {/* Interface Language Switcher */}
          <section
            className={`rounded-xl border p-4 ${cardCls}`}
            data-settings-language-section
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Languages className="h-4 w-4 text-indigo-500" />
                <div>
                  <div className="text-xs font-bold">{t('settings.language.title')}</div>
                  <div className="text-[11px] opacity-65">{t('settings.language.desc')}</div>
                </div>
              </div>
              <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-[10px] font-bold text-indigo-500">
                {getLocaleMeta(locale).name}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {(() => {
                const autoActive = preference === 'auto';
                return (
                  <button
                    key="auto"
                    type="button"
                    data-locale-option="auto"
                    aria-pressed={autoActive}
                    onClick={() => setLocalePreference('auto')}
                    className={`flex items-start justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition ${
                      autoActive
                        ? 'border-indigo-500 bg-indigo-600 text-white shadow-sm'
                        : isDark
                          ? 'border-slate-700 bg-slate-900 hover:border-indigo-400/60 hover:bg-slate-800'
                          : 'border-slate-200 bg-white hover:border-indigo-400/60 hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold">
                        {t('settings.language.autoLabel')}
                      </div>
                      <div
                        className={`mt-0.5 truncate text-[10.5px] ${
                          autoActive ? 'text-indigo-100' : 'opacity-65'
                        }`}
                      >
                        {t('settings.language.detected', { language: detectedLangName })}
                      </div>
                    </div>
                    {autoActive && (
                      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/20 text-white">
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                  </button>
                );
              })()}

              {registeredLocales.map((item) => {
                const active = preference === item.code;
                const hint = getLocaleCardHint(item);
                const cardStyle = active
                  ? 'border-indigo-500 bg-indigo-600 text-white shadow-sm'
                  : isDark
                    ? 'border-slate-700 bg-slate-900 hover:border-indigo-400/60 hover:bg-slate-800'
                    : 'border-slate-200 bg-white hover:border-indigo-400/60 hover:bg-slate-50';

                if (item.isBuiltin) {
                  return (
                    <button
                      key={item.code}
                      type="button"
                      data-locale-option={item.code}
                      aria-pressed={active}
                      onClick={() => setLocalePreference(item.code)}
                      className={`flex items-start justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition ${cardStyle}`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-bold">{item.name}</div>
                        <div
                          className={`mt-0.5 truncate text-[10.5px] ${
                            active ? 'text-indigo-100' : 'opacity-65'
                          }`}
                        >
                          {hint}
                        </div>
                      </div>
                      {active && (
                        <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/20 text-white">
                          <Check className="h-3 w-3" />
                        </span>
                      )}
                    </button>
                  );
                }

                return (
                  <div
                    key={item.code}
                    role="button"
                    tabIndex={0}
                    data-locale-option={item.code}
                    aria-pressed={active}
                    onClick={() => setLocalePreference(item.code)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setLocalePreference(item.code);
                      }
                    }}
                    className={`flex cursor-pointer items-start justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition ${cardStyle}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 truncate text-xs font-bold">
                        <span className="truncate">{item.name}</span>
                        <span
                          className={`shrink-0 font-mono text-[10px] font-normal ${
                            active ? 'text-indigo-100' : 'opacity-60'
                          }`}
                        >
                          ({item.code})
                        </span>
                      </div>
                      <div
                        className={`mt-0.5 truncate text-[10.5px] ${
                          active ? 'text-indigo-100' : 'opacity-65'
                        }`}
                      >
                        {hint}
                      </div>
                    </div>
                    <div className="mt-0.5 flex shrink-0 items-center gap-1">
                      {active && (
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white/20 text-white">
                          <Check className="h-3 w-3" />
                        </span>
                      )}
                      <button
                        type="button"
                        data-remove-language-pack={item.code}
                        title={t('settings.language.removeCustomPack')}
                        aria-label={t('settings.language.removeCustomPack')}
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteCustomLanguagePack(item.code);
                          setPackImportErrors([]);
                          showToast(
                            t('settings.language.toast.packRemoved', { name: item.name })
                          );
                        }}
                        className={`flex h-5 w-5 items-center justify-center rounded-md transition ${
                          active
                            ? 'text-indigo-100 hover:bg-white/20 hover:text-white'
                            : 'opacity-55 hover:bg-rose-500/15 hover:text-rose-500 hover:opacity-100'
                        }`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {packImportErrors.length > 0 && (
              <div
                data-language-pack-errors
                className="mt-2.5 flex items-start justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-600 dark:text-rose-300"
              >
                <div className="flex min-w-0 items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <ul className="min-w-0 list-disc space-y-0.5 pl-4">
                    {packImportErrors.slice(0, 3).map((err, idx) => (
                      <li key={idx} className="break-words">
                        {err}
                      </li>
                    ))}
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={() => setPackImportErrors([])}
                  aria-label={t('common.close')}
                  className="shrink-0 rounded p-0.5 hover:bg-rose-500/20"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Language Pack Import / Export Tools */}
            <div
              data-language-pack-tools
              className="mt-3 flex flex-col gap-2 border-t border-slate-400/15 pt-3"
            >
              <p className="text-[11px] leading-relaxed opacity-65">
                {t('settings.language.packToolsHint')}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-import-language-pack
                  onClick={() => packImportInputRef.current?.click()}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                    isDark
                      ? 'border-slate-700 bg-slate-900 hover:border-indigo-400/60 hover:bg-slate-800'
                      : 'border-slate-200 bg-white hover:border-indigo-400/60 hover:bg-slate-100'
                  }`}
                >
                  <Upload className="h-3.5 w-3.5 text-indigo-500" />
                  <span>{t('settings.language.importPackBtn')}</span>
                </button>
                <input
                  ref={packImportInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => void handleImportLanguagePackFile(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  data-export-language-template
                  onClick={handleExportLanguageTemplate}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                    isDark
                      ? 'border-slate-700 bg-slate-900 hover:border-indigo-400/60 hover:bg-slate-800'
                      : 'border-slate-200 bg-white hover:border-indigo-400/60 hover:bg-slate-100'
                  }`}
                >
                  <Download className="h-3.5 w-3.5 text-emerald-500" />
                  <span>{t('settings.language.exportTemplateBtn')}</span>
                </button>
              </div>
            </div>
          </section>

          {/* Persistent Standalone Config File Banner */}
          <section className={`rounded-xl border p-3.5 ${cardCls}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold">
                <HardDrive className="h-4 w-4 text-emerald-500" />
                <span>{t('settings.config.title')}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    diskSynced
                      ? 'bg-emerald-500/15 text-emerald-500'
                      : 'bg-amber-500/15 text-amber-500'
                  }`}
                >
                  {diskSynced ? t('settings.config.diskSynced') : t('settings.config.browserCache')}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    downloadTextFile(
                      JSON.stringify(settings, null, 2) + '\n',
                      'jotbrink-settings.json',
                      'application/json;charset=utf-8'
                    );
                    showToast(t('settings.config.exportToast'));
                  }}
                  className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                    isDark
                      ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                      : 'border-slate-200 bg-white hover:bg-slate-100'
                  }`}
                >
                  <Download className="h-3 w-3" />
                  <span>{t('settings.config.exportBtn')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                    isDark
                      ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                      : 'border-slate-200 bg-white hover:bg-slate-100'
                  }`}
                >
                  <Upload className="h-3 w-3" />
                  <span>{t('settings.config.importBtn')}</span>
                </button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const raw = JSON.parse(await file.text()) as Partial<GlobalSettings>;
                      importSettingsObject(raw);
                      clearMeasuredSizes();
                      showToast(t('settings.config.importToast'));
                    } catch {
                      showToast(t('settings.config.importError'));
                    } finally {
                      e.target.value = '';
                    }
                  }}
                  className="hidden"
                />
              </div>
            </div>
            <div className="mt-1.5 truncate font-mono text-[11px] opacity-70">
              {t('settings.config.fileLocation', {
                path: configFilePath || '~/.jotbrink/settings.json',
              })}
            </div>
            {onOpenCustomTheme && (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-400/15 pt-2.5">
                <div className="flex items-center gap-1.5 text-xs">
                  <Palette className="h-3.5 w-3.5 text-indigo-500" />
                  <span className="font-semibold">{t('settings.customTheme.title')}</span>
                  <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-bold text-indigo-500">
                    {t('settings.customTheme.savedCount', {
                      count: (settings.customThemes ?? []).length,
                    })}
                  </span>
                </div>
                <button
                  type="button"
                  data-settings-open-custom-theme
                  onClick={onOpenCustomTheme}
                  className="flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-indigo-500"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>{t('settings.customTheme.openStudio')}</span>
                </button>
              </div>
            )}

            {/* Full-UI Chrome Theme Sync / Lock Control */}
            <div
              className="mt-2.5 space-y-2 border-t border-slate-400/15 pt-2.5"
              data-ui-chrome-theme-control
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold">{t('settings.uiChrome.title')}</div>
                  <div className="text-[11px] opacity-65">{t('settings.uiChrome.desc')}</div>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    data-ui-chrome-sync-btn="sync"
                    onClick={() => updateSettings({ syncUiChromeWithTheme: true })}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                      (settings.syncUiChromeWithTheme ?? true)
                        ? 'border-indigo-500 bg-indigo-600 text-white'
                        : isDark
                          ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                          : 'border-slate-200 bg-white hover:bg-slate-100'
                    }`}
                  >
                    {t('settings.uiChrome.syncDefault')}
                  </button>
                  <button
                    type="button"
                    data-ui-chrome-sync-btn="lock"
                    onClick={() => updateSettings({ syncUiChromeWithTheme: false })}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                      !(settings.syncUiChromeWithTheme ?? true)
                        ? 'border-indigo-500 bg-indigo-600 text-white'
                        : isDark
                          ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                          : 'border-slate-200 bg-white hover:bg-slate-100'
                    }`}
                  >
                    {t('settings.uiChrome.lockUi')}
                  </button>
                </div>
              </div>

              {!(settings.syncUiChromeWithTheme ?? true) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-500/20 px-2.5 py-2 text-xs">
                  <span className="text-[11px] font-medium opacity-75">
                    {t('settings.uiChrome.lockedLabel')}
                  </span>
                  <select
                    data-ui-chrome-locked-select
                    value={settings.lockedUiThemeId ?? 'rainbow-light'}
                    onChange={(e) => updateSettings({ lockedUiThemeId: e.target.value })}
                    className={`rounded-lg border px-2 py-1 text-xs font-semibold outline-none ${
                      isDark
                        ? 'border-slate-700 bg-slate-900 text-slate-100'
                        : 'border-slate-300 bg-white text-slate-800'
                    }`}
                  >
                    {allThemes.map((th) => (
                      <option key={th.id} value={th.id}>
                        {getThemeDisplayName(th, locale)}
                        {th.isDark
                          ? t('settings.uiChrome.themeDarkSuffix')
                          : t('settings.uiChrome.themeLightSuffix')}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </section>

          {/* Section 1: Global Link Settings */}
          <section className={`rounded-xl border p-4 ${cardCls}`}>
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold">
                <Sparkles className="h-4 w-4 text-indigo-500" />
                <span>{t('settings.links.sectionTitle')}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  resetSettings();
                  clearMeasuredSizes();
                }}
                className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium opacity-70 transition hover:bg-slate-500/15 hover:opacity-100"
              >
                <RotateCcw className="h-3 w-3" />
                <span>{t('settings.links.resetBtn')}</span>
              </button>
            </div>

            <div className="space-y-4">
              {/* Auto-fetch toggle */}
              <label className="flex cursor-pointer items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold">{t('settings.links.autoFetchTitle')}</div>
                  <div className="text-[11px] opacity-65">{t('settings.links.autoFetchDesc')}</div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoFetchLinkOnPaste}
                  onChange={(e) =>
                    handleGlobalUpdate({ autoFetchLinkOnPaste: e.target.checked })
                  }
                  className="h-4 w-4 accent-indigo-600"
                />
              </label>

              <div className="h-px bg-slate-400/20" />

              {/* Separate video vs webpage toggle */}
              <label className="flex cursor-pointer items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold">
                    {t('settings.links.separateRulesTitle')}
                  </div>
                  <div className="text-[11px] opacity-65">
                    {t('settings.links.separateRulesDesc')}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.separateMediaLinkRules}
                  onChange={(e) =>
                    handleGlobalUpdate({ separateMediaLinkRules: e.target.checked })
                  }
                  className="h-4 w-4 accent-indigo-600"
                />
              </label>

              {settings.separateMediaLinkRules ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold">
                      <Video className="h-3.5 w-3.5 text-rose-500" />
                      <span>{t('settings.links.videoDefault')}</span>
                    </label>
                    <select
                      value={settings.videoLinkDisplayMode}
                      onChange={(e) =>
                        handleGlobalUpdate({
                          videoLinkDisplayMode: e.target.value as LinkDisplayMode,
                        })
                      }
                      className={`w-full rounded-lg border px-2.5 py-2 text-xs font-medium outline-none focus:border-indigo-500 ${
                        isDark
                          ? 'border-slate-700 bg-slate-900 text-slate-100'
                          : 'border-slate-300 bg-white text-slate-800'
                      }`}
                    >
                      {MODES.map((m) => (
                        <option key={m} value={m}>
                          {getLinkDisplayModeMeta(m, locale).label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold">
                      <Globe className="h-3.5 w-3.5 text-sky-500" />
                      <span>{t('settings.links.webpageDefault')}</span>
                    </label>
                    <select
                      value={settings.webpageLinkDisplayMode}
                      onChange={(e) =>
                        handleGlobalUpdate({
                          webpageLinkDisplayMode: e.target.value as LinkDisplayMode,
                        })
                      }
                      className={`w-full rounded-lg border px-2.5 py-2 text-xs font-medium outline-none focus:border-indigo-500 ${
                        isDark
                          ? 'border-slate-700 bg-slate-900 text-slate-100'
                          : 'border-slate-300 bg-white text-slate-800'
                      }`}
                    >
                      {MODES.map((m) => (
                        <option key={m} value={m}>
                          {getLinkDisplayModeMeta(m, locale).label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold">
                    {t('settings.links.unifiedMode')}
                  </label>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {MODES.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => handleGlobalUpdate({ defaultLinkDisplayMode: m })}
                        className={`rounded-lg border px-2.5 py-2 text-xs font-semibold transition ${
                          settings.defaultLinkDisplayMode === m
                            ? 'border-indigo-500 bg-indigo-600 text-white'
                            : isDark
                              ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                              : 'border-slate-200 bg-white hover:bg-slate-100'
                        }`}
                      >
                        {getLinkDisplayModeMeta(m, locale).shortLabel}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Default Thumbnail Size */}
              <div>
                <div className="mb-1.5 text-xs font-semibold">
                  {t('settings.links.thumbSizeTitle')}
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(
                    [
                      { value: 'xs', label: t('settings.thumbSize.xs') },
                      { value: 'sm', label: t('settings.thumbSize.sm') },
                      { value: 'md', label: t('settings.thumbSize.md') },
                      { value: 'lg', label: t('settings.thumbSize.lg') },
                    ] as { value: ThumbnailSize; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => handleGlobalUpdate({ defaultThumbnailSize: opt.value })}
                      className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition ${
                        settings.defaultThumbnailSize === opt.value
                          ? 'border-indigo-500 bg-indigo-600 text-white'
                          : isDark
                            ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                            : 'border-slate-200 bg-white hover:bg-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Section 2: Current Workbook Override */}
          <section className={`rounded-xl border p-4 ${cardCls}`}>
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold">
                <FileText className="h-4 w-4 text-emerald-500" />
                <span>{t('settings.workbookOverride.title', { name: workbook.name })}</span>
              </div>
              <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-500">
                {t('settings.workbookOverride.priorityBadge')}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {(
                [
                  { value: 'inherit', label: t('settings.workbookOverride.inherit') },
                  { value: 'both', label: getLinkDisplayModeMeta('both', locale).shortLabel },
                  {
                    value: 'title-only',
                    label: getLinkDisplayModeMeta('title-only', locale).shortLabel,
                  },
                  {
                    value: 'thumbnail-only',
                    label: getLinkDisplayModeMeta('thumbnail-only', locale).shortLabel,
                  },
                  { value: 'url-raw', label: getLinkDisplayModeMeta('url-raw', locale).shortLabel },
                ] as { value: 'inherit' | LinkDisplayMode; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setWorkbookLinkDisplayMode(opt.value)}
                  className={`rounded-lg border px-2 py-2 text-xs font-semibold transition ${
                    workbook.linkSettings.displayMode === opt.value
                      ? 'border-emerald-500 bg-emerald-600 text-white'
                      : isDark
                        ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                        : 'border-slate-200 bg-white hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="mt-3 flex items-center justify-between gap-3">
              <span className="text-xs font-medium opacity-75">
                {t('settings.workbookOverride.thumbSizeLabel')}
              </span>
              <div className="flex gap-1.5">
                {(
                  [
                    { value: 'inherit', label: t('settings.workbookOverride.inherit') },
                    { value: 'xs', label: t('settings.thumbSizeShort.xs') },
                    { value: 'sm', label: t('settings.thumbSizeShort.sm') },
                    { value: 'md', label: t('settings.thumbSizeShort.md') },
                    { value: 'lg', label: t('settings.thumbSizeShort.lg') },
                  ] as { value: 'inherit' | ThumbnailSize; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setWorkbookThumbnailSize(opt.value)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                      workbook.linkSettings.thumbnailSize === opt.value
                        ? 'border-emerald-500 bg-emerald-600 text-white'
                        : isDark
                          ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                          : 'border-slate-200 bg-white hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Section 2.5: Canvas Interaction, Image Paste & Grid Snap Preferences */}
          <section className={`space-y-3 rounded-xl border p-4 ${cardCls}`}>
            <div className="text-sm font-bold">{t('settings.canvas.sectionTitle')}</div>

            {/* Image Paste Default Behavior */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold">{t('settings.canvas.imagePasteTitle')}</div>
                <div className="text-[11px] opacity-65">{t('settings.canvas.imagePasteDesc')}</div>
              </div>
              <div className="flex gap-1.5">
                {(
                  [
                    { value: 'child', label: t('settings.canvas.imagePasteChild') },
                    { value: 'attach', label: t('settings.canvas.imagePasteAttach') },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    data-setting-image-paste={opt.value}
                    onClick={() => updateSettings({ imagePasteBehavior: opt.value })}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                      (settings.imagePasteBehavior ?? 'child') === opt.value
                        ? 'border-indigo-500 bg-indigo-600 text-white'
                        : isDark
                          ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                          : 'border-slate-200 bg-white hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Default Left-Drag Canvas Gesture */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-400/15 pt-3">
              <div>
                <div className="text-xs font-semibold">{t('settings.canvas.leftDragTitle')}</div>
                <div className="text-[11px] opacity-65">{t('settings.canvas.leftDragDesc')}</div>
              </div>
              <div className="flex gap-1.5">
                {(
                  [
                    { value: 'select', label: t('settings.canvas.leftDragSelect') },
                    { value: 'pan', label: t('settings.canvas.leftDragPan') },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    data-setting-canvas-drag={opt.value}
                    onClick={() => updateSettings({ defaultCanvasLeftDrag: opt.value })}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                      (settings.defaultCanvasLeftDrag ?? 'select') === opt.value
                        ? 'border-indigo-500 bg-indigo-600 text-white'
                        : isDark
                          ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                          : 'border-slate-200 bg-white hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Snap-to-Grid Toggle & Step */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-400/15 pt-3">
              <div>
                <div className="text-xs font-semibold">{t('settings.canvas.snapTitle')}</div>
                <div className="text-[11px] opacity-65">{t('settings.canvas.snapDesc')}</div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-setting-snap-toggle
                  onClick={() => updateSettings({ snapToGrid: !(settings.snapToGrid ?? true) })}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                    (settings.snapToGrid ?? true)
                      ? 'border-emerald-500 bg-emerald-600 text-white'
                      : isDark
                        ? 'border-slate-700 bg-slate-900 text-slate-300'
                        : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  {(settings.snapToGrid ?? true)
                    ? t('settings.canvas.snapOn')
                    : t('settings.canvas.snapOff')}
                </button>
                <div className="flex gap-1">
                  {[16, 24, 32].map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => updateSettings({ gridSize: g })}
                      className={`rounded-md border px-2 py-1 font-mono text-[11px] font-semibold transition ${
                        (settings.gridSize ?? 24) === g
                          ? 'border-indigo-500 bg-indigo-600 text-white'
                          : isDark
                            ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                            : 'border-slate-200 bg-white hover:bg-slate-100'
                      }`}
                    >
                      {g}px
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Optional Floating Ctrl+F Search Bar Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-400/15 pt-3">
              <div>
                <div className="text-xs font-semibold">
                  {t('settings.canvas.floatingSearchTitle')}
                </div>
                <div className="text-[11px] opacity-65">
                  {t('settings.canvas.floatingSearchDesc')}
                </div>
              </div>
              <button
                type="button"
                data-setting-floating-search-toggle
                data-floating-search-enabled={settings.enableFloatingSearchBar ? 'true' : 'false'}
                onClick={() =>
                  updateSettings({ enableFloatingSearchBar: !settings.enableFloatingSearchBar })
                }
                className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                  settings.enableFloatingSearchBar
                    ? 'border-indigo-500 bg-indigo-600 text-white'
                    : isDark
                      ? 'border-slate-700 bg-slate-900 text-slate-300'
                      : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                {settings.enableFloatingSearchBar
                  ? t('settings.canvas.toggleOn')
                  : t('settings.canvas.toggleOffDefault')}
              </button>
            </div>
          </section>

          {/* Section 3: Live Preview */}
          <section>
            <div className="mb-2 text-xs font-bold opacity-75">
              {t('settings.preview.sectionTitle')}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {renderPreviewCard('video', previewVideoMode)}
              {renderPreviewCard('webpage', previewWebMode)}
            </div>
          </section>

          {/* Section 4: Desktop Standalone Window & Background Runtime */}
          <section className={`rounded-xl border p-4 ${cardCls}`} data-desktop-runtime-card>
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Monitor className="h-4 w-4 text-indigo-500" />
                <span className="text-xs font-bold">{t('settings.runtime.sectionTitle')}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    isStandaloneWindow
                      ? 'bg-emerald-500/15 text-emerald-500'
                      : 'bg-slate-500/15 opacity-75'
                  }`}
                >
                  {isStandaloneWindow
                    ? t('settings.runtime.standaloneBadge')
                    : t('settings.runtime.browserTabBadge')}
                </span>
                {runtimeStatus && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      runtimeStatus.lanMode
                        ? 'bg-sky-500/15 text-sky-500'
                        : 'bg-indigo-500/15 text-indigo-500'
                    }`}
                  >
                    {runtimeStatus.lanMode
                      ? t('settings.runtime.lanShare')
                      : t('settings.runtime.localOnly')}{' '}
                    · :{runtimeStatus.port}
                  </span>
                )}
              </div>
            </div>

            {runtimeStatus ? (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-500/20 px-3 py-2 text-[11px]">
                <div className="space-y-0.5">
                  <div>
                    <span className="font-semibold">
                      {runtimeStatus.mode === 'standalone'
                        ? t('settings.runtime.standaloneService')
                        : t('settings.runtime.devService')}
                    </span>
                    <span className="mx-1.5 opacity-40">|</span>
                    <span className="font-mono opacity-80">PID {runtimeStatus.pid}</span>
                    <span className="mx-1.5 opacity-40">|</span>
                    <span className="opacity-80">
                      {t('settings.runtime.uptimeLabel', {
                        uptime: formatUptime(runtimeStatus.uptimeMs),
                      })}
                    </span>
                  </div>
                  <div className="font-mono text-[10px] opacity-60">
                    {runtimeStatus.url} · v{runtimeStatus.version}
                  </div>
                </div>

                {runtimeStatus.canShutdown && (
                  <button
                    type="button"
                    data-stop-background-server
                    disabled={stoppingServer}
                    onClick={() => void handleStopBackgroundServer()}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                      confirmStopServer
                        ? 'border-rose-500 bg-rose-600 text-white hover:bg-rose-500'
                        : isDark
                          ? 'border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20'
                          : 'border-rose-300 bg-rose-50 text-rose-600 hover:bg-rose-100'
                    }`}
                  >
                    <Power className="h-3.5 w-3.5" />
                    {stoppingServer
                      ? t('settings.runtime.stopping')
                      : confirmStopServer
                        ? t('settings.runtime.confirmStop')
                        : t('settings.runtime.stopBtn')}
                  </button>
                )}
              </div>
            ) : (
              <div className="mb-3 text-[11px] opacity-65">{t('settings.runtime.offlineHint')}</div>
            )}

            <div className="grid gap-1.5 text-[11px] opacity-75 sm:grid-cols-2">
              <div>
                • {t('settings.runtime.scriptSilent')}{' '}
                <code className="rounded bg-slate-500/15 px-1 py-0.5 font-mono text-[10px]">
                  Jotbrink.vbs
                </code>
              </div>
              <div>
                • {t('settings.runtime.scriptLan')}{' '}
                <code className="rounded bg-slate-500/15 px-1 py-0.5 font-mono text-[10px]">
                  Jotbrink-LAN.vbs
                </code>
              </div>
              <div>
                • {t('settings.runtime.scriptShortcut')}{' '}
                <code className="rounded bg-slate-500/15 px-1 py-0.5 font-mono text-[10px]">
                  install-desktop-shortcut.bat
                </code>
              </div>
              <div>
                • {t('settings.runtime.scriptStop')}{' '}
                <code className="rounded bg-slate-500/15 px-1 py-0.5 font-mono text-[10px]">
                  stop-jotbrink.bat
                </code>
              </div>
            </div>
          </section>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end border-t border-slate-400/20 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500"
          >
            {t('common.done')}
          </button>
        </div>
      </div>
    </div>
  );
};
