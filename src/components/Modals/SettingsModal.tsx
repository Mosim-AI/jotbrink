import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  FileText,
  Globe,
  HardDrive,
  Keyboard,
  Link2,
  Monitor,
  Palette,
  Play,
  Power,
  RotateCcw,
  Settings,
  Sparkles,
  Upload,
  Video,
  X,
} from 'lucide-react';
import {
  LINK_DISPLAY_MODE_LABELS,
  resolveLinkDisplayMode,
  resolveThumbnailSize,
} from '../../core/linkDisplay';
import { usePwaStore } from '../../core/pwaSupport';
import { SHORTCUT_DEFINITIONS, isShortcutCustomized } from '../../core/shortcuts';
import type { MindMapTheme } from '../../core/themes';
import type { GlobalSettings, LinkDisplayMode, ThumbnailSize } from '../../core/types';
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
  const importInputRef = useRef<HTMLInputElement>(null);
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

  const customizedShortcutCount = SHORTCUT_DEFINITIONS.filter((d) =>
    isShortcutCustomized(d.id, settings.customKeybindings)
  ).length;

  useEffect(() => {
    if (!open) {
      setConfirmStopServer(false);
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
        showToast('Jotbrink 背景服務正在安全關閉，可隨時關閉此視窗');
        setRuntimeStatus(null);
      } else {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        showToast(data?.error ?? '無法關閉背景服務');
      }
    } catch {
      showToast('已送出關閉指令（若需再次啟動請雙擊桌面 Jotbrink 圖示）');
    } finally {
      setStoppingServer(false);
      setConfirmStopServer(false);
    }
  };

  const formatUptime = (ms: number): string => {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    if (totalSec < 60) return `${totalSec} 秒`;
    const mins = Math.floor(totalSec / 60);
    if (mins < 60) return `${mins} 分 ${totalSec % 60} 秒`;
    const hrs = Math.floor(mins / 60);
    return `${hrs} 小時 ${mins % 60} 分`;
  };

  const isDark = theme.isDark;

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
      ? 'XMind 高效心智圖思考法：10 分鐘掌握結構化整理'
      : 'TypeScript 5.7 官方文件 — Handbook';
    const url = isVideo
      ? 'https://www.youtube.com/watch?v=jotbrink_demo'
      : 'https://www.typescriptlang.org/docs/';
    const site = isVideo ? 'YouTube · 知識頻道' : 'typescriptlang.org';

    return (
      <div
        className={`rounded-xl border p-2.5 shadow-xs ${
          isDark ? 'border-slate-700 bg-slate-900' : 'border-slate-200 bg-white'
        }`}
      >
        <div className="mb-2 flex items-center justify-between text-[11px] font-semibold opacity-70">
          <span className="flex items-center gap-1">
            {isVideo ? <Video className="h-3 w-3 text-rose-500" /> : <Globe className="h-3 w-3 text-sky-500" />}
            {isVideo ? '影片連結預覽' : '一般網頁預覽'}
          </span>
          <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] text-indigo-500">
            {LINK_DISPLAY_MODE_LABELS[mode].shortLabel}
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
                <div className="mt-0.5 text-[10px] opacity-60">{site} · 64×36 精巧橫排</div>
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
                {previewThumbSize === 'xs' ? '64px' : '網頁封面預覽圖'}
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
              <h2 className="text-base font-bold">全局偏好、外觀與快捷鍵設定</h2>
              <p className="text-xs opacity-65">
                管理智慧連結、整體 UI 配色連動、畫布互動手感與完整快捷鍵總表
              </p>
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

        {/* Settings Top Tabs (一般與外觀設定 | 快捷鍵總表) */}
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
            <span>一般與外觀設定</span>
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
            <span>快捷鍵總表</span>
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
          {/* Persistent Standalone Config File Banner */}
          <section className={`rounded-xl border p-3.5 ${cardCls}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold">
                <HardDrive className="h-4 w-4 text-emerald-500" />
                <span>獨立本機設定檔（更新程式不遺失）</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    diskSynced
                      ? 'bg-emerald-500/15 text-emerald-500'
                      : 'bg-amber-500/15 text-amber-500'
                  }`}
                >
                  {diskSynced ? '已同步至磁碟' : '瀏覽器快取'}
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
                    showToast('已匯出獨立設定檔 jotbrink-settings.json');
                  }}
                  className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                    isDark
                      ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                      : 'border-slate-200 bg-white hover:bg-slate-100'
                  }`}
                >
                  <Download className="h-3 w-3" />
                  <span>匯出設定</span>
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
                  <span>匯入設定</span>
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
                      showToast('已匯入並同步全局設定檔！');
                    } catch {
                      showToast('設定檔 JSON 格式無效');
                    } finally {
                      e.target.value = '';
                    }
                  }}
                  className="hidden"
                />
              </div>
            </div>
            <div className="mt-1.5 truncate font-mono text-[11px] opacity-70">
              檔案位置：{configFilePath || '~/.jotbrink/settings.json'}
            </div>
            {onOpenCustomTheme && (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-400/15 pt-2.5">
                <div className="flex items-center gap-1.5 text-xs">
                  <Palette className="h-3.5 w-3.5 text-indigo-500" />
                  <span className="font-semibold">自訂色票主題</span>
                  <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-bold text-indigo-500">
                    已存 {(settings.customThemes ?? []).length} 套
                  </span>
                </div>
                <button
                  type="button"
                  data-settings-open-custom-theme
                  onClick={onOpenCustomTheme}
                  className="flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-indigo-500"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>開啟色票主題產生器</span>
                </button>
              </div>
            )}

            {/* Phase 15 (Option 1): Full-UI Chrome Theme Sync / Lock Control */}
            <div
              className="mt-2.5 space-y-2 border-t border-slate-400/15 pt-2.5"
              data-ui-chrome-theme-control
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold">整體 UI 介面配色連動</div>
                  <div className="text-[11px] opacity-65">
                    開啟後，工具列、側邊欄、檢查器、按鈕強調色與彈窗會自動跟隨目前畫布主題一體換色
                  </div>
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
                    隨畫布連動（預設）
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
                    鎖定固定介面
                  </button>
                </div>
              </div>

              {!(settings.syncUiChromeWithTheme ?? true) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-500/20 px-2.5 py-2 text-xs">
                  <span className="text-[11px] font-medium opacity-75">
                    鎖定的外圍介面主題（開不同畫布時外殼維持此配色）：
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
                    {allThemes.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                        {t.isDark ? '（深色）' : '（淺色）'}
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
                <span>全局連結設定（套用於所有「跟隨全局」的檔案）</span>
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
                <span>恢復預設</span>
              </button>
            </div>

            <div className="space-y-4">
              {/* Auto-fetch toggle */}
              <label className="flex cursor-pointer items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold">貼上連結時自動擷取網頁標題與縮圖</div>
                  <div className="text-[11px] opacity-65">
                    透過本機解析服務自動抓取 YouTube / Bilibili / 一般網頁資訊，免 CORS 封鎖
                  </div>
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
                  <div className="text-xs font-semibold">區分「影片連結」與「一般網頁」的顯示規則</div>
                  <div className="text-[11px] opacity-65">
                    開啟後可設定影片顯示縮圖＋標題、一般網頁僅顯示標題（推薦）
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
                      <span>影片連結全局預設</span>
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
                          {LINK_DISPLAY_MODE_LABELS[m].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold">
                      <Globe className="h-3.5 w-3.5 text-sky-500" />
                      <span>一般網頁全局預設</span>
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
                          {LINK_DISPLAY_MODE_LABELS[m].label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold">
                    全局統一顯示模式（影片與網頁皆套用）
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
                        {LINK_DISPLAY_MODE_LABELS[m].shortLabel}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Default Thumbnail Size */}
              <div>
                <div className="mb-1.5 text-xs font-semibold">全局預設縮圖尺寸</div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(
                    [
                      { value: 'xs', label: '極小（橫排 64px）' },
                      { value: 'sm', label: '小（精巧 164px）' },
                      { value: 'md', label: '中（標準 224px）' },
                      { value: 'lg', label: '大（劇院 288px）' },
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
                <span>目前檔案專屬設定：「{workbook.name}」</span>
              </div>
              <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-500">
                優先於全局
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {(
                [
                  { value: 'inherit', label: '跟隨全局' },
                  { value: 'both', label: '縮圖＋標題' },
                  { value: 'title-only', label: '僅標題' },
                  { value: 'thumbnail-only', label: '僅縮圖' },
                  { value: 'url-raw', label: '原網址' },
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
              <span className="text-xs font-medium opacity-75">本檔縮圖尺寸覆寫：</span>
              <div className="flex gap-1.5">
                {(
                  [
                    { value: 'inherit', label: '跟隨全局' },
                    { value: 'xs', label: '極小 64px' },
                    { value: 'sm', label: '小' },
                    { value: 'md', label: '中' },
                    { value: 'lg', label: '大' },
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
            <div className="text-sm font-bold">畫布互動、貼圖與網格吸附偏好</div>

            {/* Image Paste Default Behavior */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold">Ctrl+V 貼上圖片預設行為</div>
                <div className="text-[11px] opacity-65">
                  隨時可按 Ctrl+Shift+V 或將圖片拖曳至節點上直接附掛
                </div>
              </div>
              <div className="flex gap-1.5">
                {(
                  [
                    { value: 'child', label: '新增為子節點（建議）' },
                    { value: 'attach', label: '附掛於選中節點' },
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
                <div className="text-xs font-semibold">空白畫布「左鍵直接拖曳」手勢</div>
                <div className="text-[11px] opacity-65">
                  右鍵／中鍵／按住 Space+左鍵 隨時都可平移畫布
                </div>
              </div>
              <div className="flex gap-1.5">
                {(
                  [
                    { value: 'select', label: '框選多選（建議）' },
                    { value: 'pan', label: '平移畫布' },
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
                <div className="text-xs font-semibold">自由移動節點時自動吸附背景網格</div>
                <div className="text-[11px] opacity-65">
                  拖曳自由主題與第一層主分支偏移時對齊網格，維持畫面整潔
                </div>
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
                  {(settings.snapToGrid ?? true) ? '🧲 已開啟' : '已關閉'}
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

            {/* Phase 11.1: Optional Floating Ctrl+F Search Bar Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-400/15 pt-3">
              <div>
                <div className="text-xs font-semibold">啟用頂端 Ctrl+F 浮動搜尋條</div>
                <div className="text-[11px] opacity-65">
                  預設關閉（由左側綱要側邊欄承擔即時過濾與跨畫布搜尋）；開啟後按 Ctrl+F 改顯示畫布頂端浮動搜尋列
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
                {settings.enableFloatingSearchBar ? '已開啟' : '已關閉（預設）'}
              </button>
            </div>
          </section>

          {/* Section 3: Live Preview */}
          <section>
            <div className="mb-2 text-xs font-bold opacity-75">
              目前檔案即時效果預覽（依上方三層規則計算）
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {renderPreviewCard('video', previewVideoMode)}
              {renderPreviewCard('webpage', previewWebMode)}
            </div>
          </section>

          {/* Section 4: Phase 14 Desktop Standalone Window & Background Runtime */}
          <section className={`rounded-xl border p-4 ${cardCls}`} data-desktop-runtime-card>
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Monitor className="h-4 w-4 text-indigo-500" />
                <span className="text-xs font-bold">桌面獨立視窗與背景服務（Phase 14）</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    isStandaloneWindow
                      ? 'bg-emerald-500/15 text-emerald-500'
                      : 'bg-slate-500/15 opacity-75'
                  }`}
                >
                  {isStandaloneWindow ? '獨立 App 視窗模式' : '一般瀏覽器分頁'}
                </span>
                {runtimeStatus && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      runtimeStatus.lanMode
                        ? 'bg-sky-500/15 text-sky-500'
                        : 'bg-indigo-500/15 text-indigo-500'
                    }`}
                  >
                    {runtimeStatus.lanMode ? '區網共享 0.0.0.0' : '本機 127.0.0.1'} · :{runtimeStatus.port}
                  </span>
                )}
              </div>
            </div>

            {runtimeStatus ? (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-500/20 px-3 py-2 text-[11px]">
                <div className="space-y-0.5">
                  <div>
                    <span className="font-semibold">
                      {runtimeStatus.mode === 'standalone' ? '無黑框背景正式服務' : 'Vite 開發模式服務'}
                    </span>
                    <span className="mx-1.5 opacity-40">|</span>
                    <span className="font-mono opacity-80">PID {runtimeStatus.pid}</span>
                    <span className="mx-1.5 opacity-40">|</span>
                    <span className="opacity-80">已運行 {formatUptime(runtimeStatus.uptimeMs)}</span>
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
                      ? '關閉中…'
                      : confirmStopServer
                        ? '再點一次確認關閉服務'
                        : '關閉背景服務'}
                  </button>
                )}
              </div>
            ) : (
              <div className="mb-3 text-[11px] opacity-65">
                未偵測到本機背景服務執行狀態（離線或開發快取模式）。
              </div>
            )}

            <div className="grid gap-1.5 text-[11px] opacity-75 sm:grid-cols-2">
              <div>
                • 靜默獨立視窗：<code className="rounded bg-slate-500/15 px-1 py-0.5 font-mono text-[10px]">Jotbrink.vbs</code>
              </div>
              <div>
                • 手機區網靜默版：<code className="rounded bg-slate-500/15 px-1 py-0.5 font-mono text-[10px]">Jotbrink-LAN.vbs</code>
              </div>
              <div>
                • 建立桌面捷徑：<code className="rounded bg-slate-500/15 px-1 py-0.5 font-mono text-[10px]">install-desktop-shortcut.bat</code>
              </div>
              <div>
                • 一鍵停止服務：<code className="rounded bg-slate-500/15 px-1 py-0.5 font-mono text-[10px]">stop-jotbrink.bat</code>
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
            完成
          </button>
        </div>
      </div>
    </div>
  );
};
