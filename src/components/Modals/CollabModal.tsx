import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Loader2,
  PenTool,
  Power,
  QrCode,
  Radio,
  RefreshCw,
  Shield,
  Smartphone,
  Terminal,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { COLLAB_USER_COLORS } from '../../core/inkStrokes';
import { usePwaStore } from '../../core/pwaSupport';
import { buildQrSvgGeometry } from '../../core/qrCode';
import type { MindMapTheme } from '../../core/themes';
import { useI18n } from '../../i18n';
import { resolveLocalCollabIdentity, usePresenceStore } from '../../store/usePresenceStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useWorkbookStore } from '../../store/useWorkbookStore';

interface CollabModalProps {
  open: boolean;
  theme: MindMapTheme;
  onClose: () => void;
}

type CannotSwitchLanReason = 'docker' | 'dev_mode' | 'no_shutdown_hook' | 'loopback_only' | null;
type TailscaleStatusKind =
  | 'not_installed'
  | 'not_logged_in'
  | 'stopped'
  | 'connected'
  | 'serving'
  | 'error';
type TunnelStateKind = 'not_installed' | 'idle' | 'starting' | 'running' | 'stopping' | 'error';

interface CollabRuntimeSnapshot {
  mode: 'standalone' | 'dev';
  pid: number;
  startedAt: number;
  host: string;
  port: number;
  lanMode: boolean;
  canSwitchLanMode: boolean;
  cannotSwitchReason: CannotSwitchLanReason;
  lanStartCommand: string;
  restartingToLanMode: boolean | null;
}

interface TailscaleControlSnapshot {
  installed: boolean;
  status: TailscaleStatusKind;
  backendState: string | null;
  tailnetName: string | null;
  dnsName: string | null;
  ips: string[];
  httpsSupported: boolean;
  serving: boolean;
  serveUrl: string | null;
  serveHttpsPort: number | null;
  port443OccupiedBy: string | null;
  directHttpUrls: string[];
  recommendedHttpsPort: number;
  error: string | null;
}

interface TunnelControlSnapshot {
  installed: boolean;
  state: TunnelStateKind;
  url: string | null;
  pid: number | null;
  startedAt: number | null;
  error: string | null;
  recentLogs: string[];
}

interface CollabNetworkInfo {
  lanUrls: string[];
  tailscaleUrls: string[];
  localUrl: string;
  port: string;
  cloudflaredCommand: string;
  activeWsPeers: number;
  canControl?: boolean;
  runtime?: CollabRuntimeSnapshot;
  tailscale?: TailscaleControlSnapshot;
  tunnel?: TunnelControlSnapshot;
}

function appendWorkbookDeepLink(
  baseUrl: string,
  workbookId: string,
  sheetId?: string
): string {
  if (!workbookId) return baseUrl;
  try {
    const parsed = new URL(baseUrl);
    parsed.searchParams.set('wb', workbookId);
    if (sheetId) {
      parsed.searchParams.set('sheet', sheetId);
    }
    return parsed.toString();
  } catch {
    return baseUrl;
  }
}

const InlineQrCard: React.FC<{ url: string; hint: string; isDark: boolean }> = ({
  url,
  hint,
  isDark,
}) => {
  const geom = useMemo(() => {
    try {
      return buildQrSvgGeometry(url, 2);
    } catch {
      return null;
    }
  }, [url]);

  if (!geom) return null;

  return (
    <div
      data-collab-qr-box={url}
      className={`mt-2 flex flex-col items-center gap-2 rounded-xl border p-3 sm:flex-row sm:items-center sm:gap-3.5 ${
        isDark ? 'border-slate-700/80 bg-slate-900/90' : 'border-slate-200 bg-white'
      }`}
    >
      <div className="shrink-0 rounded-lg border border-slate-200 bg-white p-2 shadow-2xs">
        <svg
          width={116}
          height={116}
          viewBox={`0 0 ${geom.viewBoxSize} ${geom.viewBoxSize}`}
          shapeRendering="crispEdges"
          role="img"
          aria-label={url}
          className="block"
        >
          <rect width={geom.viewBoxSize} height={geom.viewBoxSize} fill="#ffffff" />
          <path d={geom.pathData} fill="#0f172a" />
        </svg>
      </div>
      <div className="min-w-0 flex-1 space-y-1 text-center sm:text-left">
        <div className="break-all font-mono text-[11px] font-semibold">{url}</div>
        <div className="text-[10.5px] opacity-65">{hint}</div>
      </div>
    </div>
  );
};

export const CollabModal: React.FC<CollabModalProps> = ({ open, theme, onClose }) => {
  const { t } = useI18n();
  const settings = useSettingsStore((s) => s.settings);
  const updateSettings = useSettingsStore((s) => s.updateSettings);

  const clientId = useWorkbookStore((s) => s.collabClientId);
  const workbook = useWorkbookStore((s) => s.workbook);
  const collabStatus = useWorkbookStore((s) => s.collabStatus);
  const showToast = useWorkbookStore((s) => s.showToast);

  const wsConnected = usePresenceStore((s) => s.wsConnected);
  const peersMap = usePresenceStore((s) => s.peers);
  const canInstallPwa = usePwaStore((s) => s.canInstall);
  const isStandalonePwa = usePwaStore((s) => s.isStandalone);
  const promptInstallPwa = usePwaStore((s) => s.promptInstall);

  const identity = resolveLocalCollabIdentity(clientId, settings);
  const [nameDraft, setNameDraft] = useState(identity.name);
  const [networkInfo, setNetworkInfo] = useState<CollabNetworkInfo | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [activeQrUrl, setActiveQrUrl] = useState<string | null>(null);
  const [showTunnelCmd, setShowTunnelCmd] = useState(false);

  // Action states
  const [switchingLan, setSwitchingLan] = useState<{
    targetEnabled: boolean;
    targetHost: string;
    port: number;
  } | null>(null);
  const [lanError, setLanError] = useState<string | null>(null);
  const [tailscaleBusy, setTailscaleBusy] = useState<'start' | 'stop' | null>(null);
  const [tailscaleError, setTailscaleError] = useState<string | null>(null);
  const [tunnelBusy, setTunnelBusy] = useState<'start' | 'stop' | null>(null);
  const [tunnelError, setTunnelError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const reconnectTimerRef = useRef<number | null>(null);

  const clearReconnectTimer = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const fetchNetworkInfo = useCallback(async (forceRefresh = false) => {
    setRefreshing(true);
    try {
      const endpoint = forceRefresh ? '/api/collab/network?refresh=1' : '/api/collab/network';
      const res = await fetch(endpoint, { cache: 'no-store' });
      if (!res.ok) return null;
      const info = (await res.json()) as CollabNetworkInfo;
      if (mountedRef.current) {
        setNetworkInfo(info);
      }
      return info;
    } catch {
      return null;
    } finally {
      if (mountedRef.current) {
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearReconnectTimer();
    };
  }, [clearReconnectTimer]);

  useEffect(() => {
    if (!open) {
      clearReconnectTimer();
      setActiveQrUrl(null);
      return;
    }
    setNameDraft(resolveLocalCollabIdentity(clientId, settings).name);
    setLanError(null);
    setTailscaleError(null);
    setTunnelError(null);
    void fetchNetworkInfo(false);
  }, [open, clientId, settings, fetchNetworkInfo, clearReconnectTimer]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const pollUntilServerRestarted = useCallback(
    (oldPid: number, oldStartedAt: number, targetEnabled: boolean, targetHost: string, port: number) => {
      clearReconnectTimer();
      const deadline = Date.now() + 35_000;

      const tick = async () => {
        if (!mountedRef.current) return;
        if (Date.now() > deadline) {
          setSwitchingLan(null);
          setLanError(t('collab.ctrl.lan.reconnectTimeout'));
          return;
        }
        try {
          const res = await fetch('/api/runtime/status', { cache: 'no-store' });
          if (res.ok) {
            const data = (await res.json()) as {
              ok?: boolean;
              pid?: number;
              startedAt?: number;
              lanMode?: boolean;
            };
            const isNewInstance =
              Boolean(data?.ok) &&
              ((typeof data.pid === 'number' && data.pid !== oldPid) ||
                (typeof data.startedAt === 'number' && data.startedAt !== oldStartedAt));
            if (isNewInstance) {
              await fetchNetworkInfo(true);
              if (!mountedRef.current) return;
              setSwitchingLan(null);
              showToast(
                targetEnabled
                  ? t('collab.ctrl.lan.switchedOnToast', { port: String(port) })
                  : t('collab.ctrl.lan.switchedOffToast', { port: String(port) })
              );
              return;
            }
          }
        } catch {
          // Server is restarting; keep polling
        }
        if (mountedRef.current) {
          reconnectTimerRef.current = window.setTimeout(() => {
            void tick();
          }, 700);
        }
      };

      setSwitchingLan({ targetEnabled, targetHost, port });
      reconnectTimerRef.current = window.setTimeout(() => {
        void tick();
      }, 900);
    },
    [clearReconnectTimer, fetchNetworkInfo, showToast, t]
  );

  if (!open) return null;

  const isDark = theme.isDark;
  const panelCls = isDark
    ? 'border-slate-700 mf-surface text-slate-100'
    : 'border-slate-200 mf-surface text-slate-800';
  const cardCls = isDark
    ? 'border-slate-800 bg-slate-950/60'
    : 'border-slate-200/85 bg-slate-50/75';
  const subCardCls = isDark
    ? 'border-slate-800 bg-slate-900/70'
    : 'border-slate-200/90 bg-white';
  const urlRowCls = isDark
    ? 'border-slate-800 bg-slate-950/80'
    : 'border-slate-200 bg-slate-50';
  const inputCls = isDark
    ? 'border-slate-700 bg-slate-900 text-slate-100 focus:border-indigo-400'
    : 'border-slate-300 bg-white text-slate-800 focus:border-indigo-500';
  const subtleBtnCls = isDark
    ? 'border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-700'
    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100';

  const remotePeers = Object.values(peersMap).filter((p) => p.workbookId === workbook.id);
  const canControl = networkInfo?.canControl ?? true;
  const runtime = networkInfo?.runtime;
  const tailscale = networkInfo?.tailscale;
  const tunnel = networkInfo?.tunnel;
  const activePort = String(runtime?.port ?? networkInfo?.port ?? '4173');
  const lanEnabled = Boolean(runtime?.lanMode);
  const toShareUrl = (baseUrl: string) =>
    appendWorkbookDeepLink(baseUrl, workbook.id, workbook.activeSheetId);

  const handleCopy = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      showToast(t('collab.toast.copied', { label }));
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
    } catch {
      showToast(t('collab.toast.copyFailed'));
    }
  };

  const commitName = () => {
    const clean = nameDraft.trim().slice(0, 28);
    if (!clean) return;
    updateSettings({ collabUserName: clean });
    showToast(t('collab.toast.nameUpdated', { name: clean }));
  };

  const handleToggleLanMode = async (enabled: boolean) => {
    setLanError(null);
    const targetHost = enabled ? '0.0.0.0' : '127.0.0.1';
    const portNum = runtime?.port ?? Number(activePort) ?? 4173;
    setSwitchingLan({ targetEnabled: enabled, targetHost, port: portNum });

    try {
      const res = await fetch('/api/collab/lan-mode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        changed?: boolean;
        restarting?: boolean;
        oldPid?: number;
        oldStartedAt?: number;
        targetHost?: string;
        port?: number;
        error?: string;
      } | null;

      if (!res.ok || !data?.ok) {
        setSwitchingLan(null);
        setLanError(data?.error || `HTTP ${res.status}`);
        return;
      }

      if (data.restarting && typeof data.oldPid === 'number' && typeof data.oldStartedAt === 'number') {
        pollUntilServerRestarted(
          data.oldPid,
          data.oldStartedAt,
          enabled,
          data.targetHost || targetHost,
          data.port || portNum
        );
      } else {
        setSwitchingLan(null);
        await fetchNetworkInfo(true);
      }
    } catch (err) {
      setSwitchingLan(null);
      setLanError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleToggleTailscaleServe = async (action: 'start' | 'stop') => {
    setTailscaleError(null);
    setTailscaleBusy(action);
    try {
      const res = await fetch('/api/collab/tailscale-serve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        tailscale?: TailscaleControlSnapshot;
        error?: string;
      } | null;

      if (data?.tailscale && mountedRef.current) {
        setNetworkInfo((prev) => (prev ? { ...prev, tailscale: data.tailscale } : prev));
      }

      if (!res.ok || !data?.ok) {
        setTailscaleError(
          t('collab.ctrl.actionFailed', { reason: data?.error || `HTTP ${res.status}` })
        );
        return;
      }

      showToast(
        action === 'start' ? t('collab.ctrl.ts.startedToast') : t('collab.ctrl.ts.stoppedToast')
      );
      if (action === 'stop' && tailscale?.serveUrl && activeQrUrl === tailscale.serveUrl) {
        setActiveQrUrl(null);
      }
    } catch (err) {
      setTailscaleError(
        t('collab.ctrl.actionFailed', { reason: err instanceof Error ? err.message : String(err) })
      );
    } finally {
      if (mountedRef.current) setTailscaleBusy(null);
    }
  };

  const handleToggleTunnel = async (action: 'start' | 'stop') => {
    setTunnelError(null);
    setTunnelBusy(action);
    try {
      const res = await fetch('/api/collab/tunnel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        tunnel?: TunnelControlSnapshot;
        error?: string;
      } | null;

      if (data?.tunnel && mountedRef.current) {
        setNetworkInfo((prev) => (prev ? { ...prev, tunnel: data.tunnel } : prev));
      }

      if (!res.ok || !data?.ok) {
        setTunnelError(
          t('collab.ctrl.actionFailed', { reason: data?.error || `HTTP ${res.status}` })
        );
        return;
      }

      showToast(
        action === 'start' ? t('collab.ctrl.cf.startedToast') : t('collab.ctrl.cf.stoppedToast')
      );
      if (action === 'stop' && tunnel?.url && activeQrUrl === tunnel.url) {
        setActiveQrUrl(null);
      }
    } catch (err) {
      setTunnelError(
        t('collab.ctrl.actionFailed', { reason: err instanceof Error ? err.message : String(err) })
      );
    } finally {
      if (mountedRef.current) setTunnelBusy(null);
    }
  };

  const renderUrlRow = (opts: {
    url: string;
    copyKey: string;
    copyLabel: string;
    accent?: 'indigo' | 'emerald';
    inactiveTag?: string;
  }) => {
    const isQrOpen = activeQrUrl === opts.url;
    const copyBtnCls =
      opts.accent === 'emerald'
        ? 'bg-emerald-600 text-white hover:bg-emerald-500'
        : 'bg-indigo-600 text-white hover:bg-indigo-500';
    return (
      <div key={opts.copyKey} className="space-y-1">
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] ${urlRowCls} ${
            opts.inactiveTag ? 'opacity-60' : ''
          }`}
        >
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <span className="truncate">{opts.url}</span>
            {opts.inactiveTag && (
              <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 font-sans text-[9.5px] font-bold text-amber-500">
                {opts.inactiveTag}
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {!opts.inactiveTag && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveQrUrl((cur) => (cur === opts.url ? null : opts.url))}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-sans text-[10px] font-semibold transition ${
                    isQrOpen
                      ? 'border-indigo-500 bg-indigo-500/15 text-indigo-500'
                      : subtleBtnCls
                  }`}
                  title={isQrOpen ? t('collab.ctrl.qrHide') : t('collab.ctrl.qrBtn')}
                >
                  <QrCode className="h-3 w-3" />
                  <span>{isQrOpen ? t('collab.ctrl.qrHide') : t('collab.ctrl.qrBtn')}</span>
                </button>
                <a
                  href={opts.url}
                  target="_blank"
                  rel="noreferrer"
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-sans text-[10px] font-semibold transition ${subtleBtnCls}`}
                >
                  <ExternalLink className="h-3 w-3" />
                  <span>{t('collab.ctrl.openBtn')}</span>
                </a>
              </>
            )}
            <button
              type="button"
              onClick={() => void handleCopy(opts.copyKey, opts.url, opts.copyLabel)}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-sans text-[10px] font-semibold transition ${copyBtnCls}`}
            >
              {copiedKey === opts.copyKey ? (
                <Check className="h-3 w-3" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              <span>{t('common.copy')}</span>
            </button>
          </div>
        </div>
        {isQrOpen && !opts.inactiveTag && (
          <InlineQrCard url={opts.url} hint={t('collab.ctrl.qrHint')} isDark={isDark} />
        )}
      </div>
    );
  };

  // Status badge helper for Tailscale
  const renderTailscaleBadge = () => {
    if (!tailscale) return null;
    if (tailscale.status === 'serving') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-500">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          {t('collab.ctrl.ts.badgeServing')}
        </span>
      );
    }
    if (tailscale.status === 'connected') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-500">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
          {t('collab.ctrl.ts.badgeConnected')}
        </span>
      );
    }
    if (tailscale.status === 'not_logged_in') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-500">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
          {t('collab.ctrl.ts.badgeNotLoggedIn', { state: tailscale.backendState || 'NoState' })}
        </span>
      );
    }
    if (tailscale.status === 'stopped') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-500">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
          {t('collab.ctrl.ts.badgeStopped')}
        </span>
      );
    }
    if (tailscale.status === 'error') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-500">
          <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
          {t('collab.ctrl.ts.badgeError')}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-500/15 px-2 py-0.5 text-[10px] font-bold opacity-70">
        <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
        {t('collab.ctrl.ts.badgeNotInstalled')}
      </span>
    );
  };

  // Status badge helper for Cloudflare Quick Tunnel
  const renderTunnelBadge = () => {
    const state = tunnelBusy === 'start' ? 'starting' : tunnel?.state ?? 'idle';
    if (state === 'running') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-500">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          {t('collab.ctrl.cf.badgeRunning')}
        </span>
      );
    }
    if (state === 'starting' || state === 'stopping') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-bold text-indigo-500">
          <Loader2 className="h-2.5 w-2.5 animate-spin" />
          {t('collab.ctrl.cf.badgeStarting')}
        </span>
      );
    }
    if (state === 'error') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-500">
          <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
          {t('collab.ctrl.cf.badgeError')}
        </span>
      );
    }
    if (state === 'not_installed') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-500/15 px-2 py-0.5 text-[10px] font-bold opacity-70">
          <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
          {t('collab.ctrl.cf.badgeNotInstalled')}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-500/15 px-2 py-0.5 text-[10px] font-bold opacity-75">
        <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
        {t('collab.ctrl.cf.badgeIdle')}
      </span>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" data-collab-modal>
      <div className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs" onClick={onClose} />

      <div
        className={`relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border shadow-2xl ${panelCls}`}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-400/20 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-indigo-600 text-white shadow-sm">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold leading-tight">{t('collab.title')}</h2>
              <p className="text-xs opacity-65">{t('collab.subtitle')}</p>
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

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Section 1: Personal Presence Identity */}
          <section className={`rounded-xl border p-4 ${cardCls}`}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold">{t('collab.identity.title')}</span>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] opacity-60">{t('collab.identity.previewLabel')}</span>
                <span
                  style={{ backgroundColor: identity.color }}
                  className="inline-flex items-center gap-1 rounded-full border border-white/80 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-sm"
                >
                  <span>▸</span>
                  <span>{nameDraft.trim() || identity.name}</span>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="text"
                data-collab-name-input
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={commitName}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitName();
                  }
                }}
                placeholder={t('collab.identity.namePlaceholder')}
                className={`min-w-[180px] flex-1 rounded-lg border px-3 py-1.5 text-xs font-medium outline-none ${inputCls}`}
              />
              <div className="flex items-center gap-1.5">
                {COLLAB_USER_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    data-collab-color-swatch={hex}
                    onClick={() => updateSettings({ collabUserColor: hex })}
                    style={{ backgroundColor: hex }}
                    className={`h-6 w-6 rounded-full border border-white/70 shadow-2xs transition hover:scale-110 ${
                      identity.color.toUpperCase() === hex.toUpperCase()
                        ? 'ring-2 ring-indigo-500 ring-offset-2'
                        : ''
                    }`}
                    title={t('collab.identity.colorTooltip', { color: hex })}
                  />
                ))}
              </div>
            </div>
          </section>

          {/* Section 2: Active Peers & Realtime Connection Status */}
          <section className={`rounded-xl border p-4 ${cardCls}`}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold">
                <Radio
                  className={`h-4 w-4 ${wsConnected ? 'text-emerald-500' : 'text-amber-500'}`}
                />
                <span>{t('collab.peers.title', { name: workbook.name })}</span>
              </div>
              <span
                data-collab-ws-badge
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                  wsConnected
                    ? 'bg-emerald-500/15 text-emerald-500'
                    : 'bg-amber-500/15 text-amber-500'
                }`}
              >
                {wsConnected
                  ? t('collab.peers.wsConnected', { rev: workbook.revision ?? 0 })
                  : collabStatus.connected
                    ? t('collab.peers.sseFallback')
                    : t('collab.peers.offline')}
              </span>
            </div>

            <div className="space-y-1.5">
              {/* Self Row */}
              <div
                className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                  isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: identity.color }}
                  />
                  <span className="font-semibold">{identity.name}</span>
                  <span className="rounded bg-indigo-500/15 px-1.5 py-0.2 text-[10px] font-bold text-indigo-500">
                    {t('collab.peers.youBadge')}
                  </span>
                </div>
                <span className="text-[11px] opacity-65">{t('collab.peers.viewing')}</span>
              </div>

              {/* Remote Peers */}
              {remotePeers.map((peer) => (
                <div
                  key={peer.clientId}
                  data-collab-peer-row={peer.clientId}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                    isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: peer.color }}
                    />
                    <span className="font-semibold">{peer.name}</span>
                  </div>
                  <span className="flex items-center gap-1 text-[11px] opacity-75">
                    {peer.drawingTool ? (
                      <>
                        <PenTool className="h-3 w-3 text-rose-500" />
                        <span>{t('collab.peers.drawing')}</span>
                      </>
                    ) : peer.editingTopicId ? (
                      <span className="font-semibold text-amber-500">
                        {t('collab.peers.editing')}
                      </span>
                    ) : (
                      <span>{t('collab.peers.browsing')}</span>
                    )}
                  </span>
                </div>
              ))}

              {remotePeers.length === 0 && (
                <div className="rounded-lg border border-dashed border-slate-400/25 px-3 py-2.5 text-center text-[11px] opacity-65">
                  {t('collab.peers.empty')}
                </div>
              )}
            </div>

            <div className="mt-2.5 flex items-center gap-1.5 text-[11px] opacity-70">
              <Bot className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
              <span>{t('collab.peers.agentPresenceHint')}</span>
            </div>
          </section>

          {/* Section 3: Live 3-Mode Collaboration Access Control Panel */}
          <section className={`space-y-3 rounded-xl border p-4 ${cardCls}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-xs font-bold">
                  <Globe className="h-4 w-4 text-indigo-500" />
                  <span>{t('collab.share.title')}</span>
                </div>
                <div className="text-[10.5px] opacity-65">
                  {t('collab.ctrl.deepLinkHint', { name: workbook.name })}
                </div>
              </div>
              <button
                type="button"
                data-collab-refresh-btn
                disabled={refreshing || Boolean(switchingLan)}
                onClick={() => void fetchNetworkInfo(true)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${subtleBtnCls}`}
              >
                <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
                <span>{refreshing ? t('collab.ctrl.refreshing') : t('collab.ctrl.refreshBtn')}</span>
              </button>
            </div>

            {!canControl && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-600 dark:text-amber-400">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{t('collab.ctrl.readOnlyNotice')}</span>
              </div>
            )}

            {/* Card A: Same Wi-Fi / LAN Mode */}
            <div data-collab-lan-card className={`space-y-2.5 rounded-xl border p-3.5 ${subCardCls}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Wifi
                    className={`h-4 w-4 ${lanEnabled ? 'text-emerald-500' : 'text-indigo-500'}`}
                  />
                  <span className="text-xs font-bold">{t('collab.ctrl.lan.title')}</span>
                  {switchingLan ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-bold text-indigo-500">
                      <Loader2 className="h-2.5 w-2.5 animate-spin" />
                      {t('collab.ctrl.lan.badgeSwitching')}
                    </span>
                  ) : lanEnabled ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-500">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      {t('collab.ctrl.lan.badgeEnabled', { port: activePort })}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-500">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                      {t('collab.ctrl.lan.badgeLocalOnly', { port: activePort })}
                    </span>
                  )}
                </div>

                {canControl && runtime?.canSwitchLanMode && (
                  <button
                    type="button"
                    data-collab-lan-toggle
                    disabled={Boolean(switchingLan)}
                    onClick={() => void handleToggleLanMode(!lanEnabled)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${
                      lanEnabled
                        ? `border ${subtleBtnCls}`
                        : 'bg-indigo-600 text-white hover:bg-indigo-500'
                    }`}
                  >
                    {switchingLan ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Power className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {lanEnabled
                        ? t('collab.ctrl.lan.disableBtn')
                        : t('collab.ctrl.lan.enableBtn')}
                    </span>
                  </button>
                )}
              </div>

              {switchingLan && (
                <div className="flex items-center gap-2 rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-3 py-2 text-[11px] text-indigo-500">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                  <span>
                    {t('collab.ctrl.lan.reconnectingBanner', {
                      host: switchingLan.targetHost,
                      port: String(switchingLan.port),
                    })}
                  </span>
                </div>
              )}

              {lanError && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-500">
                  {lanError}
                </div>
              )}

              {!switchingLan && !lanEnabled && (
                <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-600 dark:text-amber-400">
                  {t('collab.ctrl.lan.disabledWarning', { port: activePort })}
                </div>
              )}

              {!switchingLan && lanEnabled && (
                <div className="text-[11px] opacity-75">{t('collab.ctrl.lan.enabledDesc')}</div>
              )}

              {networkInfo && networkInfo.lanUrls.length > 0 ? (
                <div className="space-y-1.5">
                  {networkInfo.lanUrls.slice(0, 3).map((rawUrl) => {
                    const url = toShareUrl(rawUrl);
                    return renderUrlRow({
                      url,
                      copyKey: `lan:${rawUrl}`,
                      copyLabel: t('collab.share.lanCopyLabel'),
                      accent: lanEnabled ? 'emerald' : 'indigo',
                      inactiveTag: !lanEnabled ? t('collab.ctrl.lan.urlInactiveTag') : undefined,
                    });
                  })}
                </div>
              ) : (
                <div className="text-[11px] opacity-65">{t('collab.share.lanNotDetected')}</div>
              )}

              {runtime && !runtime.canSwitchLanMode && runtime.cannotSwitchReason && runtime.cannotSwitchReason !== 'loopback_only' && (
                <div className="space-y-1 pt-1 text-[10.5px] opacity-75">
                  <div>
                    {runtime.cannotSwitchReason === 'docker'
                      ? t('collab.ctrl.lan.cannotSwitch.docker')
                      : runtime.cannotSwitchReason === 'dev_mode'
                        ? t('collab.ctrl.lan.cannotSwitch.dev_mode')
                        : t('collab.ctrl.lan.cannotSwitch.no_shutdown_hook')}
                  </div>
                  <div className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] ${urlRowCls}`}>
                    <span className="truncate">{runtime.lanStartCommand}</span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy('lan-cmd', runtime.lanStartCommand, t('collab.ctrl.lan.title'))
                      }
                      className="flex shrink-0 items-center gap-1 rounded-md bg-slate-700 px-2 py-0.5 font-sans text-[10px] font-semibold text-white hover:bg-slate-600"
                    >
                      {copiedKey === 'lan-cmd' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      <span>{t('collab.share.copyCmdBtn')}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Card B: Tailscale Private Remote HTTPS */}
            <div data-collab-tailscale-card className={`space-y-2.5 rounded-xl border p-3.5 ${subCardCls}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Shield
                    className={`h-4 w-4 ${
                      tailscale?.serving ? 'text-emerald-500' : 'text-indigo-500'
                    }`}
                  />
                  <span className="text-xs font-bold">{t('collab.ctrl.ts.title')}</span>
                  {renderTailscaleBadge()}
                </div>

                {canControl &&
                  tailscale &&
                  (tailscale.status === 'connected' || tailscale.status === 'serving') && (
                    <button
                      type="button"
                      data-collab-tailscale-toggle
                      disabled={Boolean(tailscaleBusy)}
                      onClick={() =>
                        void handleToggleTailscaleServe(tailscale.serving ? 'stop' : 'start')
                      }
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${
                        tailscale.serving
                          ? 'border border-rose-500/40 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20'
                          : 'bg-emerald-600 text-white hover:bg-emerald-500'
                      }`}
                    >
                      {tailscaleBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Power className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {tailscaleBusy === 'start'
                          ? t('collab.ctrl.ts.starting')
                          : tailscaleBusy === 'stop'
                            ? t('collab.ctrl.ts.stopping')
                            : tailscale.serving
                              ? t('collab.ctrl.ts.stopBtn')
                              : t('collab.ctrl.ts.startBtn')}
                      </span>
                    </button>
                  )}
              </div>

              {tailscaleError && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-500">
                  {tailscaleError}
                </div>
              )}

              {tailscale?.status === 'serving' && tailscale.serveUrl && (
                <>
                  <div className="text-[11px] opacity-75">{t('collab.ctrl.ts.servingDesc')}</div>
                  {renderUrlRow({
                    url: toShareUrl(tailscale.serveUrl),
                    copyKey: `ts:${tailscale.serveUrl}`,
                    copyLabel: t('collab.share.tailscaleCopyLabel'),
                    accent: 'emerald',
                  })}
                </>
              )}

              {tailscale?.status === 'connected' && (
                <div className="text-[11px] leading-relaxed opacity-75">
                  {t('collab.ctrl.ts.connectedDesc', {
                    dns: tailscale.dnsName || tailscale.ips[0] || 'tailnet',
                  })}
                </div>
              )}

              {tailscale?.port443OccupiedBy &&
                (tailscale.status === 'connected' || tailscale.status === 'serving') && (
                  <div className="rounded-lg border border-slate-400/25 bg-slate-500/10 px-2.5 py-1.5 text-[10.5px] opacity-80">
                    {t('collab.ctrl.ts.port443BusyNote', {
                      target: tailscale.port443OccupiedBy,
                      port: String(tailscale.serveHttpsPort ?? tailscale.recommendedHttpsPort),
                    })}
                  </div>
                )}

              {tailscale?.status === 'not_logged_in' && (
                <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-600 dark:text-amber-400">
                  {t('collab.ctrl.ts.notLoggedInDesc')}
                </div>
              )}

              {tailscale?.status === 'stopped' && (
                <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-600 dark:text-amber-400">
                  {t('collab.ctrl.ts.stoppedDesc')}
                </div>
              )}

              {tailscale?.status === 'not_installed' && (
                <div className="text-[11px] leading-relaxed opacity-70">
                  {t('collab.ctrl.ts.notInstalledDesc')}
                </div>
              )}

              {tailscale?.status === 'error' && tailscale.error && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-500">
                  {tailscale.error}
                </div>
              )}

              {/* Direct Tailscale IPv4 fallback (when LAN 0.0.0.0 is also active) */}
              {tailscale && tailscale.directHttpUrls.length > 0 && lanEnabled && !tailscale.serving && (
                <div className="space-y-1 pt-0.5">
                  <div className="text-[10.5px] opacity-65">{t('collab.ctrl.ts.directIpLabel')}</div>
                  {tailscale.directHttpUrls.slice(0, 1).map((rawUrl) =>
                    renderUrlRow({
                      url: toShareUrl(rawUrl),
                      copyKey: `ts-ip:${rawUrl}`,
                      copyLabel: t('collab.share.tailscaleCopyLabel'),
                      accent: 'indigo',
                    })
                  )}
                </div>
              )}
            </div>

            {/* Card C: Cloudflare Quick Tunnel */}
            <div data-collab-tunnel-card className={`space-y-2.5 rounded-xl border p-3.5 ${subCardCls}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Globe
                    className={`h-4 w-4 ${
                      tunnel?.state === 'running' ? 'text-emerald-500' : 'text-indigo-500'
                    }`}
                  />
                  <span className="text-xs font-bold">{t('collab.ctrl.cf.title')}</span>
                  {renderTunnelBadge()}
                </div>

                {canControl && tunnel?.installed !== false && (
                  <button
                    type="button"
                    data-collab-tunnel-toggle
                    disabled={Boolean(tunnelBusy) || tunnel?.state === 'starting' || tunnel?.state === 'stopping'}
                    onClick={() =>
                      void handleToggleTunnel(tunnel?.state === 'running' ? 'stop' : 'start')
                    }
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${
                      tunnel?.state === 'running'
                        ? 'border border-rose-500/40 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20'
                        : 'bg-indigo-600 text-white hover:bg-indigo-500'
                    }`}
                  >
                    {tunnelBusy || tunnel?.state === 'starting' || tunnel?.state === 'stopping' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Power className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {tunnelBusy === 'start' || tunnel?.state === 'starting'
                        ? t('collab.ctrl.cf.starting')
                        : tunnelBusy === 'stop' || tunnel?.state === 'stopping'
                          ? t('collab.ctrl.cf.stopping')
                          : tunnel?.state === 'running'
                            ? t('collab.ctrl.cf.stopBtn')
                            : t('collab.ctrl.cf.startBtn')}
                    </span>
                  </button>
                )}
              </div>

              {(tunnelError || (tunnel?.state === 'error' && tunnel.error)) && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-500">
                  {tunnelError || tunnel?.error}
                </div>
              )}

              {tunnel?.state === 'running' && tunnel.url ? (
                <>
                  {renderUrlRow({
                    url: toShareUrl(tunnel.url),
                    copyKey: `cf:${tunnel.url}`,
                    copyLabel: t('collab.ctrl.cf.urlCopyLabel'),
                    accent: 'emerald',
                  })}
                  <div className="flex items-start gap-1.5 text-[10.5px] leading-relaxed text-amber-600 dark:text-amber-400">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{t('collab.ctrl.cf.runningNote')}</span>
                  </div>
                </>
              ) : tunnel?.state === 'not_installed' ? (
                <div className="text-[11px] leading-relaxed opacity-75">
                  {t('collab.ctrl.cf.notInstalledDesc')}
                </div>
              ) : (
                <div className="text-[11px] leading-relaxed opacity-75">
                  {t('collab.ctrl.cf.idleDesc')}
                </div>
              )}

              {/* Compact Manual Command Toggle (always visible if not_installed, collapsible otherwise) */}
              <div className="pt-0.5">
                {tunnel?.state !== 'not_installed' && (
                  <button
                    type="button"
                    onClick={() => setShowTunnelCmd((v) => !v)}
                    className="inline-flex items-center gap-1 text-[10.5px] font-medium opacity-65 transition hover:opacity-100"
                  >
                    <Terminal className="h-3 w-3" />
                    <span>
                      {showTunnelCmd
                        ? t('collab.ctrl.hideManualCmd')
                        : t('collab.ctrl.showManualCmd')}
                    </span>
                    {showTunnelCmd ? (
                      <ChevronUp className="h-3 w-3" />
                    ) : (
                      <ChevronDown className="h-3 w-3" />
                    )}
                  </button>
                )}

                {(showTunnelCmd || tunnel?.state === 'not_installed') && (
                  <div className="mt-1.5 space-y-1">
                    <p className="break-words text-[11px] leading-relaxed opacity-80">
                      {t('collab.ctrl.cf.manualOrigin')}
                    </p>
                    <div
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] ${urlRowCls}`}
                    >
                      <span className="truncate">
                        {networkInfo?.cloudflaredCommand ||
                          `cloudflared tunnel --url http://127.0.0.1:${activePort}`}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(
                            'cf-cmd',
                            networkInfo?.cloudflaredCommand ||
                              `cloudflared tunnel --url http://127.0.0.1:${activePort}`,
                            t('collab.share.tunnelCopyLabel')
                          )
                        }
                        className="flex shrink-0 items-center gap-1 rounded-md bg-slate-700 px-2 py-0.5 font-sans text-[10px] font-semibold text-white hover:bg-slate-600"
                      >
                        {copiedKey === 'cf-cmd' ? (
                          <Check className="h-3 w-3" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{t('collab.share.copyCmdBtn')}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Section 4: Android / Foldable PWA Mobile Guide */}
          <section className={`space-y-2.5 rounded-xl border p-4 ${cardCls}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold">
                <Smartphone className="h-4 w-4 text-indigo-500" />
                <span>{t('collab.pwa.title')}</span>
              </div>
              {isStandalonePwa ? (
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-500">
                  {t('collab.pwa.installedBadge')}
                </span>
              ) : canInstallPwa ? (
                <button
                  type="button"
                  data-collab-install-pwa
                  onClick={() =>
                    void promptInstallPwa().then((res) => {
                      if (res === 'accepted') showToast(t('collab.toast.pwaInstalling'));
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-500"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{t('collab.pwa.installBtn')}</span>
                </button>
              ) : null}
            </div>
            <div className="space-y-1 text-[11px] leading-relaxed opacity-75">
              <div>
                • <strong>{t('collab.pwa.tip1Lead')}</strong>
                {t('collab.pwa.tip1Body1')}
                <strong>{t('collab.pwa.tip1Action1')}</strong>
                {t('collab.pwa.tip1Mid')}
                <strong>{t('collab.pwa.tip1Action2')}</strong>
                {t('collab.pwa.tip1Body2')}
              </div>
              <div>
                • <strong>{t('collab.pwa.tip2Lead')}</strong>
                {t('collab.pwa.tip2Body1')}
                <strong>{t('collab.pwa.tip2Mode1')}</strong>
                {t('collab.pwa.tip2Mid')}
                <strong>{t('collab.pwa.tip2Mode2')}</strong>
                {t('collab.pwa.tip2Body2')}
              </div>
              <div>
                • <strong>{t('collab.pwa.tip3Lead')}</strong>
                {t('collab.pwa.tip3Body1')}
                <code className="font-mono">deploy/docker-compose.yml</code>
                {t('collab.pwa.tip3Mid')}
                <code className="font-mono">deploy/MOBILE-REMOTE-GUIDE.md</code>
                {t('collab.pwa.tip3Body2')}
              </div>
            </div>
          </section>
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
