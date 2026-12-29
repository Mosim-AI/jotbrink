import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Bug,
  Check,
  Download,
  ExternalLink,
  FileText,
  Globe,
  HardDrive,
  Info,
  Keyboard,
  Link2,
  Monitor,
  Palette,
  Play,
  Power,
  Puzzle,
  RotateCcw,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { APP_VERSION } from '../../core/appVersion';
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
  hasAnyCustomUiOrder,
  resetAllCustomUiOrders,
  UI_ORDER_CHANGED_EVENT,
} from '../../core/uiReorder';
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
import { AboutUpdateCard } from './AboutUpdateCard';
import { FontSettingsSection } from './FontSettingsSection';
import { PluginMarketplaceSection } from './PluginMarketplaceSection';
import { ShortcutSettingsTab } from './ShortcutSettingsTab';

export type SettingsSectionId =
  | 'general'
  | 'appearance'
  | 'links'
  | 'shortcuts'
  | 'plugins'
  | 'system'
  | 'about';

interface SettingsModalProps {
  open: boolean;
  theme: MindMapTheme;
  initialTab?: SettingsSectionId;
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

const OpenCodeSwitch: React.FC<{
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel: string;
  dataAttrs?: Record<string, string>;
}> = ({ checked, onChange, ariaLabel, dataAttrs }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    onClick={() => onChange(!checked)}
    {...dataAttrs}
    className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150 ${
      checked ? 'bg-indigo-600' : 'bg-slate-400/40 dark:bg-slate-700'
    }`}
  >
    <span
      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform duration-150 ${
        checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
      }`}
    />
  </button>
);

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  theme,
  initialTab = 'general',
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
  const fontsDir = useSettingsStore((s) => s.fontsDir);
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

  const [activeTab, setActiveTab] = useState<SettingsSectionId>(initialTab);
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setActiveTab(initialTab);
    }
  }
  const [navSearch, setNavSearch] = useState('');
  const [runtimeStatus, setRuntimeStatus] = useState<RuntimeStatusSnapshot | null>(null);
  const [confirmStopServer, setConfirmStopServer] = useState(false);
  const [stoppingServer, setStoppingServer] = useState(false);
  const [packImportErrors, setPackImportErrors] = useState<string[]>([]);
  const [hasCustomUiOrder, setHasCustomUiOrder] = useState<boolean>(() => hasAnyCustomUiOrder());

  useEffect(() => {
    if (!open) return;
    const sync = () => setHasCustomUiOrder(hasAnyCustomUiOrder());
    sync();
    window.addEventListener(UI_ORDER_CHANGED_EVENT, sync);
    return () => window.removeEventListener(UI_ORDER_CHANGED_EVENT, sync);
  }, [open]);

  const customizedShortcutCount = SHORTCUT_DEFINITIONS.filter((d) =>
    isShortcutCustomized(d.id, settings.customKeybindings)
  ).length;

  useEffect(() => {
    if (!open) {
      setConfirmStopServer(false);
      setPackImportErrors([]);
      setNavSearch('');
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

  // Close settings modal on Escape (unless recording a shortcut keybinding)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && document.documentElement.dataset.mfRecordingShortcut !== 'true') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const navItems = useMemo(
    () => [
      {
        id: 'general' as const,
        group: 'primary' as const,
        icon: SlidersHorizontal,
        label: t('settings.nav.general'),
        subtitle: t('settings.nav.generalSubtitle'),
        keywords: `${t('settings.nav.general')} ${t('settings.language.title')} ${t('settings.canvas.sectionTitle')} language locale snap grid paste drag search`,
      },
      {
        id: 'appearance' as const,
        group: 'primary' as const,
        icon: Palette,
        label: t('settings.nav.appearance'),
        subtitle: t('settings.nav.appearanceSubtitle'),
        keywords: `${t('settings.nav.appearance')} ${t('settings.uiChrome.title')} ${t('settings.fonts.builtinTitle')} theme palette font typography ttf woff2`,
      },
      {
        id: 'links' as const,
        group: 'primary' as const,
        icon: Link2,
        label: t('settings.nav.links'),
        subtitle: t('settings.nav.linksSubtitle'),
        keywords: `${t('settings.nav.links')} ${t('settings.links.sectionTitle')} link video webpage thumbnail preview url`,
      },
      {
        id: 'shortcuts' as const,
        group: 'primary' as const,
        icon: Keyboard,
        label: t('settings.nav.shortcuts'),
        subtitle: t('settings.nav.shortcutsSubtitle'),
        keywords: `${t('settings.nav.shortcuts')} keyboard keybinding shortcut hotkey`,
      },
      {
        id: 'plugins' as const,
        group: 'primary' as const,
        icon: Puzzle,
        label: t('settings.nav.plugins'),
        subtitle: t('settings.nav.pluginsSubtitle'),
        keywords: `${t('settings.nav.plugins')} ${t('settings.nav.pluginsSubtitle')} plugin marketplace extension github sideload jbplugin waterfall`,
      },
      {
        id: 'system' as const,
        group: 'system' as const,
        icon: HardDrive,
        label: t('settings.nav.system'),
        subtitle: t('settings.nav.systemSubtitle'),
        keywords: `${t('settings.nav.system')} ${t('settings.config.title')} ${t('settings.runtime.sectionTitle')} backup export import server port runtime`,
      },
      {
        id: 'about' as const,
        group: 'system' as const,
        icon: Info,
        label: t('settings.nav.about'),
        subtitle: t('settings.nav.aboutSubtitle'),
        keywords: `${t('settings.nav.about')} ${t('settings.update.title')} ${t('settings.update.checkBtn')} update release upgrade version license github docs issues changelog v${APP_VERSION}`,
      },
    ],
    [t]
  );

  const filteredNavItems = useMemo(() => {
    const q = navSearch.trim().toLowerCase();
    if (!q) return navItems;
    return navItems.filter((item) => item.keywords.toLowerCase().includes(q));
  }, [navItems, navSearch]);

  if (!open) return null;

  const isDark = theme.isDark;
  const detectedLangName = getLocaleMeta(detectBrowserLocale()).name;
  const activeMeta = navItems.find((n) => n.id === activeTab) ?? navItems[0];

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
    const tpl = createBaseLanguagePackTemplate(APP_VERSION);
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

  const docsUrl =
    locale === 'zh-TW'
      ? 'https://github.com/Mosim-AI/jotbrink/blob/main/README.zh-TW.md'
      : 'https://github.com/Mosim-AI/jotbrink#readme';

  const panelCls = isDark
    ? 'border-slate-700/90 mf-surface text-slate-100'
    : 'border-slate-200 mf-surface text-slate-800';

  const sidebarCls = isDark
    ? 'border-slate-800 bg-slate-950/55'
    : 'border-slate-200/80 bg-slate-50/85';

  const subtleBtnCls = isDark
    ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100';

  const selectCls = isDark
    ? 'border-slate-700 bg-slate-900 text-slate-100 focus:border-indigo-500'
    : 'border-slate-200 bg-white text-slate-800 focus:border-indigo-500';

  const dividerCls = isDark ? 'border-slate-800/90' : 'border-slate-200/80';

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
          isDark ? 'border-slate-800 bg-slate-900/80' : 'border-slate-200 bg-white'
        }`}
      >
        <div className="mb-2 flex items-center justify-between text-[11px] font-semibold opacity-70">
          <span className="flex items-center gap-1">
            {isVideo ? (
              <Video className="h-3 w-3 text-rose-500" />
            ) : (
              <Globe className="h-3 w-3 text-indigo-500" />
            )}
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
                    ? 'bg-gradient-to-br from-indigo-500/35 via-indigo-500/20 to-slate-900/50'
                    : 'bg-gradient-to-br from-indigo-500/25 via-indigo-400/15 to-slate-500/20'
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
                className={`relative mb-1.5 flex h-16 items-center justify-center rounded-md ${
                  isVideo
                    ? 'bg-gradient-to-br from-indigo-500/35 via-indigo-500/20 to-slate-900/50'
                    : 'bg-gradient-to-br from-indigo-500/25 via-indigo-400/15 to-slate-500/20'
                }`}
              >
                {isVideo ? (
                  <>
                    <Play className="h-5 w-5 fill-white/90 text-white/90" />
                    <span className="absolute bottom-1 right-1 rounded bg-slate-950/80 px-1 py-0.5 text-[9px] font-semibold text-white">
                      ▶ 10:24
                    </span>
                  </>
                ) : (
                  <Globe className="h-5 w-5 opacity-60" />
                )}
              </div>
              <div className="line-clamp-2 text-xs font-semibold leading-snug">{title}</div>
              <div className="mt-0.5 text-[10px] opacity-60">{site}</div>
            </div>
          ))}

        {mode === 'thumbnail-only' && (
          <div
            className={`relative flex items-center justify-center rounded-lg border border-slate-500/20 ${
              previewThumbSize === 'xs' ? 'h-[40px] w-[68px]' : 'h-20'
            } ${
              isVideo
                ? 'bg-gradient-to-br from-indigo-500/35 via-indigo-500/20 to-slate-900/50'
                : 'bg-gradient-to-br from-indigo-500/25 via-indigo-400/15 to-slate-500/20'
            }`}
          >
            {isVideo ? (
              <Play className="h-5 w-5 fill-white/90 text-white/90" />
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
              <Globe className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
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

  const primaryNav = filteredNavItems.filter((n) => n.group === 'primary');
  const systemNav = filteredNavItems.filter((n) => n.group === 'system');

  const renderNavButton = (item: (typeof navItems)[number]) => {
    const Icon = item.icon;
    const isActive = activeTab === item.id;
    return (
      <button
        key={item.id}
        type="button"
        data-settings-tab={item.id}
        onClick={() => setActiveTab(item.id)}
        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition ${
          isActive
            ? isDark
              ? 'bg-slate-800/95 font-semibold text-white ring-1 ring-slate-600/80'
              : 'bg-indigo-600 font-semibold text-white shadow-xs'
            : isDark
              ? 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
              : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <Icon className="h-4 w-4 shrink-0 opacity-85" />
          <span className="truncate">{item.label}</span>
        </span>
        {item.id === 'shortcuts' && customizedShortcutCount > 0 && (
          <span
            className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
              isActive
                ? 'bg-white/20 text-white'
                : 'bg-indigo-500/15 text-indigo-500'
            }`}
          >
            {customizedShortcutCount}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
      <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs" onClick={onClose} />

      <div
        data-settings-modal
        className={`relative z-10 flex h-[86vh] max-h-[760px] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border shadow-2xl md:flex-row ${panelCls}`}
      >
        {/* Left Navigation Rail (OpenCode Dual-Pane Architecture) */}
        <aside
          data-settings-sidebar
          className={`flex shrink-0 flex-col border-b md:w-56 md:border-b-0 md:border-r ${sidebarCls}`}
        >
          {/* Rail Top Header */}
          <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-4">
            <div className="flex items-center gap-2">
              <Settings className="h-4 w-4 text-indigo-500" />
              <span className="text-sm font-bold tracking-tight">{t('settings.titleShort')}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.close')}
              className={`rounded-lg p-1 transition md:hidden ${
                isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-200'
              }`}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Search Filter */}
          <div className="px-3 pb-2.5 pt-1">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 opacity-45" />
              <input
                type="text"
                data-settings-search
                value={navSearch}
                onChange={(e) => setNavSearch(e.target.value)}
                placeholder={t('settings.nav.searchPlaceholder')}
                className={`w-full rounded-lg border py-1.5 pl-8 pr-2.5 text-xs outline-none transition ${
                  isDark
                    ? 'border-slate-800 bg-slate-900/90 text-slate-100 placeholder:text-slate-500 focus:border-indigo-500'
                    : 'border-slate-200 bg-white text-slate-800 placeholder:text-slate-400 focus:border-indigo-500'
                }`}
              />
            </div>
          </div>

          {/* Desktop Vertical Rail / Mobile Horizontal Strip */}
          <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-1 md:flex-col md:overflow-y-auto md:overflow-x-hidden">
            {primaryNav.length > 0 && (
              <div className="flex gap-1 md:flex-col md:space-y-0.5">
                {primaryNav.map(renderNavButton)}
              </div>
            )}

            {primaryNav.length > 0 && systemNav.length > 0 && (
              <div className={`my-2 hidden border-t md:block ${dividerCls}`} />
            )}

            {systemNav.length > 0 && (
              <div className="flex gap-1 md:flex-col md:space-y-0.5">
                {systemNav.map(renderNavButton)}
              </div>
            )}

            {filteredNavItems.length === 0 && (
              <div className="px-2 py-4 text-center text-[11px] opacity-55">
                {t('settings.nav.noResults')}
              </div>
            )}
          </nav>
        </aside>

        {/* Right Content Pane */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Sticky Section Header */}
          <header
            className={`flex shrink-0 items-center justify-between gap-4 border-b px-6 py-4 ${dividerCls}`}
          >
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold">{activeMeta.label}</h2>
              <p className="mt-0.5 truncate text-xs opacity-60">{activeMeta.subtitle}</p>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <a
                href={docsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden items-center gap-1 text-xs font-medium opacity-60 transition hover:text-indigo-500 hover:opacity-100 sm:inline-flex"
              >
                <span>{t('settings.header.helpFeedback')}</span>
                <ExternalLink className="h-3 w-3" />
              </a>
              <button
                type="button"
                data-settings-close
                onClick={onClose}
                aria-label={t('common.close')}
                className={`rounded-lg p-1.5 transition ${
                  isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                }`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </header>

          {/* Scrollable Pane Body */}
          <div className="flex-1 overflow-y-auto px-6 py-5">
            {/* ═══ TAB 1: GENERAL & LANGUAGE ═══ */}
            {activeTab === 'general' && (
              <div className="space-y-7">
                {/* Language Section */}
                <section data-settings-language-section>
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-[11px] font-bold uppercase tracking-wider opacity-55">
                      {t('settings.language.title')}
                    </h3>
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
                              ? 'border-indigo-500 bg-indigo-600 text-white shadow-xs'
                              : subtleBtnCls
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-bold">
                              {t('settings.language.autoLabel')}
                            </div>
                            <div
                              className={`mt-0.5 truncate text-[10.5px] ${
                                autoActive ? 'text-indigo-100' : 'opacity-60'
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
                        ? 'border-indigo-500 bg-indigo-600 text-white shadow-xs'
                        : subtleBtnCls;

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
                                  active ? 'text-indigo-100' : 'opacity-60'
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
                                active ? 'text-indigo-100' : 'opacity-60'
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

                  <div
                    data-language-pack-tools
                    className="mt-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <p className="text-[11px] opacity-60">{t('settings.language.packToolsHint')}</p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        data-import-language-pack
                        onClick={() => packImportInputRef.current?.click()}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${subtleBtnCls}`}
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
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${subtleBtnCls}`}
                      >
                        <Download className="h-3.5 w-3.5 text-emerald-500" />
                        <span>{t('settings.language.exportTemplateBtn')}</span>
                      </button>
                    </div>
                  </div>
                </section>

                {/* Canvas Interaction Preferences (Clean OpenCode Horizontal Rows) */}
                <section>
                  <h3 className="mb-1 text-[11px] font-bold uppercase tracking-wider opacity-55">
                    {t('settings.canvas.sectionTitle')}
                  </h3>
                  <div className={`divide-y ${dividerCls}`}>
                    {/* Image Paste Behavior */}
                    <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold">
                          {t('settings.canvas.imagePasteTitle')}
                        </div>
                        <div className="mt-0.5 text-[11px] opacity-60">
                          {t('settings.canvas.imagePasteDesc')}
                        </div>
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
                            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                              (settings.imagePasteBehavior ?? 'child') === opt.value
                                ? 'border-indigo-500 bg-indigo-600 text-white'
                                : subtleBtnCls
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Default Left-Drag Canvas Gesture */}
                    <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold">
                          {t('settings.canvas.leftDragTitle')}
                        </div>
                        <div className="mt-0.5 text-[11px] opacity-60">
                          {t('settings.canvas.leftDragDesc')}
                        </div>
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
                            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                              (settings.defaultCanvasLeftDrag ?? 'select') === opt.value
                                ? 'border-indigo-500 bg-indigo-600 text-white'
                                : subtleBtnCls
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Snap-to-Grid */}
                    <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold">
                          {t('settings.canvas.snapTitle')}
                        </div>
                        <div className="mt-0.5 text-[11px] opacity-60">
                          {t('settings.canvas.snapDesc')}
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <div className="flex gap-1">
                          {[16, 24, 32].map((g) => (
                            <button
                              key={g}
                              type="button"
                              onClick={() => updateSettings({ gridSize: g })}
                              className={`rounded-md border px-2 py-1 font-mono text-[11px] font-semibold transition ${
                                (settings.gridSize ?? 24) === g
                                  ? 'border-indigo-500 bg-indigo-600 text-white'
                                  : subtleBtnCls
                              }`}
                            >
                              {g}px
                            </button>
                          ))}
                        </div>
                        <OpenCodeSwitch
                          checked={settings.snapToGrid ?? true}
                          onChange={(val) => updateSettings({ snapToGrid: val })}
                          ariaLabel={t('settings.canvas.snapTitle')}
                          dataAttrs={{ 'data-setting-snap-toggle': 'true' }}
                        />
                      </div>
                    </div>

                    {/* Floating Search Bar */}
                    <div className="flex items-center justify-between gap-4 py-3.5">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold">
                          {t('settings.canvas.floatingSearchTitle')}
                        </div>
                        <div className="mt-0.5 text-[11px] opacity-60">
                          {t('settings.canvas.floatingSearchDesc')}
                        </div>
                      </div>
                      <OpenCodeSwitch
                        checked={Boolean(settings.enableFloatingSearchBar)}
                        onChange={(val) => updateSettings({ enableFloatingSearchBar: val })}
                        ariaLabel={t('settings.canvas.floatingSearchTitle')}
                        dataAttrs={{
                          'data-setting-floating-search-toggle': 'true',
                          'data-floating-search-enabled': settings.enableFloatingSearchBar
                            ? 'true'
                            : 'false',
                        }}
                      />
                    </div>
                  </div>
                </section>
              </div>
            )}

            {/* ═══ TAB 2: APPEARANCE & TYPOGRAPHY (F3 + Theme Sync) ═══ */}
            {activeTab === 'appearance' && (
              <div className="space-y-7">
                {/* Theme & UI Chrome Section */}
                <section>
                  <h3 className="mb-1 text-[11px] font-bold uppercase tracking-wider opacity-55">
                    {t('settings.appearance.themeGroup')}
                  </h3>
                  <div className={`divide-y ${dividerCls}`}>
                    {onOpenCustomTheme && (
                      <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                        <div>
                          <div className="flex items-center gap-2 text-xs font-semibold">
                            <span>{t('settings.customTheme.title')}</span>
                            <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-bold text-indigo-500">
                              {t('settings.customTheme.savedCount', {
                                count: (settings.customThemes ?? []).length,
                              })}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] opacity-60">
                            {t('settings.appearance.customThemeDesc')}
                          </div>
                        </div>
                        <button
                          type="button"
                          data-settings-open-custom-theme
                          onClick={onOpenCustomTheme}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>{t('settings.customTheme.openStudio')}</span>
                        </button>
                      </div>
                    )}

                    {/* Full-UI Chrome Theme Sync / Lock */}
                    <div className="space-y-2.5 py-3.5" data-ui-chrome-theme-control>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold">{t('settings.uiChrome.title')}</div>
                          <div className="mt-0.5 text-[11px] opacity-60">
                            {t('settings.uiChrome.desc')}
                          </div>
                        </div>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            data-ui-chrome-sync-btn="sync"
                            onClick={() => updateSettings({ syncUiChromeWithTheme: true })}
                            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                              (settings.syncUiChromeWithTheme ?? true)
                                ? 'border-indigo-500 bg-indigo-600 text-white'
                                : subtleBtnCls
                            }`}
                          >
                            {t('settings.uiChrome.syncDefault')}
                          </button>
                          <button
                            type="button"
                            data-ui-chrome-sync-btn="lock"
                            onClick={() => updateSettings({ syncUiChromeWithTheme: false })}
                            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                              !(settings.syncUiChromeWithTheme ?? true)
                                ? 'border-indigo-500 bg-indigo-600 text-white'
                                : subtleBtnCls
                            }`}
                          >
                            {t('settings.uiChrome.lockUi')}
                          </button>
                        </div>
                      </div>

                      {!(settings.syncUiChromeWithTheme ?? true) && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-500/20 px-3 py-2 text-xs">
                          <span className="text-[11px] font-medium opacity-75">
                            {t('settings.uiChrome.lockedLabel')}
                          </span>
                          <select
                            data-ui-chrome-locked-select
                            value={settings.lockedUiThemeId ?? 'rainbow-light'}
                            onChange={(e) => updateSettings({ lockedUiThemeId: e.target.value })}
                            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold outline-none ${selectCls}`}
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
                  </div>
                </section>

                {/* F3: Font & Typography System */}
                <section>
                  <h3 className="mb-3 text-[11px] font-bold uppercase tracking-wider opacity-55">
                    {t('settings.appearance.typographyGroup')}
                  </h3>
                  <FontSettingsSection isDark={isDark} />
                </section>

                {/* F7: Bounded UI Reorder Reset */}
                <section>
                  <h3 className="mb-1 text-[11px] font-bold uppercase tracking-wider opacity-55">
                    {t('settings.appearance.layoutOrderGroup')}
                  </h3>
                  <div className={`divide-y ${dividerCls}`}>
                    <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                      <div className="max-w-md">
                        <div className="text-xs font-semibold">
                          {t('settings.appearance.layoutOrderTitle')}
                        </div>
                        <p className="mt-0.5 text-[11px] opacity-60">
                          {t('settings.appearance.layoutOrderDesc')}
                        </p>
                      </div>
                      <button
                        type="button"
                        data-settings-reset-ui-order
                        disabled={!hasCustomUiOrder}
                        onClick={() => {
                          resetAllCustomUiOrders();
                          setHasCustomUiOrder(false);
                          showToast(t('settings.appearance.layoutOrderResetDone'));
                        }}
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                          isDark
                            ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>{t('settings.appearance.layoutOrderResetBtn')}</span>
                      </button>
                    </div>
                  </div>
                </section>
              </div>
            )}

            {/* ═══ TAB 3: SMART LINKS ═══ */}
            {activeTab === 'links' && (
              <div className="space-y-6">
                {/* Global Link Rules */}
                <section>
                  <div className="mb-1 flex items-center justify-between">
                    <h3 className="text-[11px] font-bold uppercase tracking-wider opacity-55">
                      {t('settings.links.sectionTitle')}
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        resetSettings();
                        clearMeasuredSizes();
                      }}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium opacity-65 transition hover:bg-slate-500/15 hover:opacity-100"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>{t('settings.links.resetBtn')}</span>
                    </button>
                  </div>

                  <div className={`divide-y ${dividerCls}`}>
                    <div className="flex items-center justify-between gap-4 py-3.5">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold">
                          {t('settings.links.autoFetchTitle')}
                        </div>
                        <div className="mt-0.5 text-[11px] opacity-60">
                          {t('settings.links.autoFetchDesc')}
                        </div>
                      </div>
                      <OpenCodeSwitch
                        checked={settings.autoFetchLinkOnPaste}
                        onChange={(val) => handleGlobalUpdate({ autoFetchLinkOnPaste: val })}
                        ariaLabel={t('settings.links.autoFetchTitle')}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-4 py-3.5">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold">
                          {t('settings.links.separateRulesTitle')}
                        </div>
                        <div className="mt-0.5 text-[11px] opacity-60">
                          {t('settings.links.separateRulesDesc')}
                        </div>
                      </div>
                      <OpenCodeSwitch
                        checked={settings.separateMediaLinkRules}
                        onChange={(val) => handleGlobalUpdate({ separateMediaLinkRules: val })}
                        ariaLabel={t('settings.links.separateRulesTitle')}
                      />
                    </div>

                    <div className="py-3.5">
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
                              className={`w-full rounded-lg border px-2.5 py-2 text-xs font-medium outline-none ${selectCls}`}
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
                              <Globe className="h-3.5 w-3.5 text-indigo-500" />
                              <span>{t('settings.links.webpageDefault')}</span>
                            </label>
                            <select
                              value={settings.webpageLinkDisplayMode}
                              onChange={(e) =>
                                handleGlobalUpdate({
                                  webpageLinkDisplayMode: e.target.value as LinkDisplayMode,
                                })
                              }
                              className={`w-full rounded-lg border px-2.5 py-2 text-xs font-medium outline-none ${selectCls}`}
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
                          <label className="mb-2 block text-xs font-semibold">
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
                                    : subtleBtnCls
                                }`}
                              >
                                {getLinkDisplayModeMeta(m, locale).shortLabel}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="py-3.5">
                      <div className="mb-2 text-xs font-semibold">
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
                                : subtleBtnCls
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </section>

                {/* Current Workbook Override */}
                <section className={`border-t pt-5 ${dividerCls}`}>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold">
                      <FileText className="h-3.5 w-3.5 text-emerald-500" />
                      <span>{t('settings.workbookOverride.title', { name: workbook.name })}</span>
                    </div>
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-500">
                      {t('settings.workbookOverride.priorityBadge')}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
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
                        {
                          value: 'url-raw',
                          label: getLinkDisplayModeMeta('url-raw', locale).shortLabel,
                        },
                      ] as { value: 'inherit' | LinkDisplayMode; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setWorkbookLinkDisplayMode(opt.value)}
                        className={`rounded-lg border px-2 py-1.5 text-xs font-semibold transition ${
                          workbook.linkSettings.displayMode === opt.value
                            ? 'border-emerald-500 bg-emerald-600 text-white'
                            : subtleBtnCls
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium opacity-70">
                      {t('settings.workbookOverride.thumbSizeLabel')}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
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
                              : subtleBtnCls
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </section>

                {/* Live Preview */}
                <section className={`border-t pt-5 ${dividerCls}`}>
                  <div className="mb-2.5 text-[11px] font-bold uppercase tracking-wider opacity-55">
                    {t('settings.preview.sectionTitle')}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {renderPreviewCard('video', previewVideoMode)}
                    {renderPreviewCard('webpage', previewWebMode)}
                  </div>
                </section>
              </div>
            )}

            {/* ═══ TAB 4: KEYBOARD SHORTCUTS ═══ */}
            {activeTab === 'shortcuts' && <ShortcutSettingsTab isDark={isDark} />}

            {/* ═══ TAB 5: DATA & LOCAL SERVICE ═══ */}
            {activeTab === 'system' && (
              <div className="space-y-7">
                {/* Persistent Standalone Config File */}
                <section>
                  <div className="mb-1 flex items-center justify-between">
                    <h3 className="text-[11px] font-bold uppercase tracking-wider opacity-55">
                      {t('settings.config.title')}
                    </h3>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        diskSynced
                          ? 'bg-emerald-500/15 text-emerald-500'
                          : 'bg-amber-500/15 text-amber-500'
                      }`}
                    >
                      {diskSynced
                        ? t('settings.config.diskSynced')
                        : t('settings.config.browserCache')}
                    </span>
                  </div>

                  <div className={`divide-y ${dividerCls}`}>
                    <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold">{t('settings.system.configPathLabel')}</div>
                        <div className="mt-0.5 truncate font-mono text-[11px] opacity-65">
                          {configFilePath || '~/.jotbrink/settings.json'}
                        </div>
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
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${subtleBtnCls}`}
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>{t('settings.config.exportBtn')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => importInputRef.current?.click()}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${subtleBtnCls}`}
                        >
                          <Upload className="h-3.5 w-3.5" />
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

                    <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold">{t('settings.system.fontsDirLabel')}</div>
                        <div className="mt-0.5 truncate font-mono text-[11px] opacity-65">
                          {fontsDir || '~/.jotbrink/fonts'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('appearance')}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${subtleBtnCls}`}
                      >
                        {t('settings.system.manageFontsBtn')}
                      </button>
                    </div>
                  </div>
                </section>

                {/* Desktop Runtime Service */}
                <section data-desktop-runtime-card>
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[11px] font-bold uppercase tracking-wider opacity-55">
                      {t('settings.runtime.sectionTitle')}
                    </h3>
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
                              ? 'bg-indigo-500/20 text-indigo-500'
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
                    <div
                      className={`mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-xs ${
                        isDark ? 'border-slate-800 bg-slate-900/60' : 'border-slate-200 bg-slate-50/70'
                      }`}
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Monitor className="h-3.5 w-3.5 text-indigo-500" />
                          <span className="font-semibold">
                            {runtimeStatus.mode === 'standalone'
                              ? t('settings.runtime.standaloneService')
                              : t('settings.runtime.devService')}
                          </span>
                          <span className="opacity-35">|</span>
                          <span className="font-mono text-[11px] opacity-75">
                            PID {runtimeStatus.pid}
                          </span>
                          <span className="opacity-35">|</span>
                          <span className="text-[11px] opacity-75">
                            {t('settings.runtime.uptimeLabel', {
                              uptime: formatUptime(runtimeStatus.uptimeMs),
                            })}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] opacity-60">{runtimeStatus.url}</div>
                      </div>

                      {runtimeStatus.canShutdown && (
                        <button
                          type="button"
                          data-stop-background-server
                          disabled={stoppingServer}
                          onClick={() => void handleStopBackgroundServer()}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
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
                    <div className="mb-3 text-xs opacity-60">{t('settings.runtime.offlineHint')}</div>
                  )}

                  <div className="grid gap-1.5 text-[11px] opacity-70 sm:grid-cols-2">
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
              </div>
            )}

            {/* ═══ TAB 5: PLUGINS & MARKETPLACE ═══ */}
            {activeTab === 'plugins' && (
              <PluginMarketplaceSection
                isDark={isDark}
                active={open && activeTab === 'plugins'}
                onCloseModal={onClose}
              />
            )}

            {/* ═══ TAB 6: ABOUT (F1 — Unified __APP_VERSION__, Clean OpenCode Layout) ═══ */}
            {activeTab === 'about' && (
              <div className="space-y-6" data-settings-about-section>
                {/* Brand Identity Hero Row */}
                <div
                  className={`flex flex-wrap items-center gap-4 rounded-2xl border p-5 ${
                    isDark ? 'border-slate-800 bg-slate-900/60' : 'border-slate-200/85 bg-slate-50/75'
                  }`}
                >
                  <img
                    src="/icons/icon-192.png"
                    alt="Jotbrink"
                    className="h-14 w-14 shrink-0 rounded-2xl shadow-md"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-bold tracking-tight">Jotbrink</h3>
                      <span
                        data-about-app-version
                        className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 font-mono text-xs font-bold text-indigo-500"
                      >
                        v{APP_VERSION}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed opacity-70">
                      {t('settings.about.tagline')}
                    </p>
                  </div>
                </div>

                {/* Software Update Card (F14) */}
                <AboutUpdateCard
                  isDark={isDark}
                  subtleBtnCls={subtleBtnCls}
                  active={open && activeTab === 'about'}
                />

                {/* Clean Key-Value Info Rows */}
                <div className={`divide-y ${dividerCls}`}>
                  <div className="flex items-center justify-between gap-4 py-3 text-xs">
                    <span className="shrink-0 whitespace-nowrap opacity-65">
                      {t('settings.about.versionLabel')}
                    </span>
                    <span className="font-mono font-semibold">v{APP_VERSION}</span>
                  </div>
                  <div className="flex items-center justify-between gap-4 py-3 text-xs">
                    <span className="shrink-0 whitespace-nowrap opacity-65">
                      {t('settings.about.runtimeLabel')}
                    </span>
                    <span className="truncate font-mono text-[11px] opacity-85">
                      {runtimeStatus
                        ? `${runtimeStatus.mode === 'standalone' ? t('settings.runtime.standaloneService') : t('settings.runtime.devService')} · ${runtimeStatus.url}`
                        : t('settings.about.browserOffline')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 py-3 text-xs">
                    <span className="shrink-0 whitespace-nowrap opacity-65">
                      {t('settings.about.licenseLabel')}
                    </span>
                    <span className="font-medium">AGPL-3.0 / Commercial Dual License</span>
                  </div>
                  <div className="flex items-center justify-between gap-4 py-3 text-xs">
                    <span className="shrink-0 whitespace-nowrap opacity-65">
                      {t('settings.about.dataDirLabel')}
                    </span>
                    <span className="min-w-0 truncate font-mono text-[11px] opacity-80">
                      {configFilePath
                        ? configFilePath.replace(/[\\/]settings\.json$/i, '')
                        : '~/.jotbrink'}
                    </span>
                  </div>
                </div>

                {/* Quick Community & Support Links */}
                <div className="grid gap-2 sm:grid-cols-2">
                  <a
                    href={docsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-3 transition ${subtleBtnCls}`}
                  >
                    <span className="flex items-center gap-2.5">
                      <BookOpen className="h-4 w-4 text-indigo-500" />
                      <span>
                        <span className="block text-xs font-semibold">
                          {t('settings.about.docsLink')}
                        </span>
                        <span className="block text-[10.5px] opacity-60">
                          {t('settings.about.docsDesc')}
                        </span>
                      </span>
                    </span>
                    <ExternalLink className="h-3.5 w-3.5 opacity-50" />
                  </a>

                  <a
                    href="https://github.com/Mosim-AI/jotbrink/issues"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-3 transition ${subtleBtnCls}`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Bug className="h-4 w-4 text-indigo-500" />
                      <span>
                        <span className="block text-xs font-semibold">
                          {t('settings.about.issuesLink')}
                        </span>
                        <span className="block text-[10.5px] opacity-60">
                          {t('settings.about.issuesDesc')}
                        </span>
                      </span>
                    </span>
                    <ExternalLink className="h-3.5 w-3.5 opacity-50" />
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
