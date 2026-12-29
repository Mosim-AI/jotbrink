import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  GitBranch,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { APP_VERSION } from '../../core/appVersion';
import { useI18n } from '../../i18n';
import { useWorkbookStore } from '../../store/useWorkbookStore';

type UpdateStatusKind = 'update_available' | 'up_to_date' | 'ahead' | 'unknown';
type InstallType = 'git' | 'docker' | 'archive';
export type CannotApplyReason =
  | 'docker'
  | 'dev_mode'
  | 'not_git'
  | 'unsupported_node'
  | 'detached_head'
  | 'no_upstream'
  | 'git_status_failed'
  | 'dirty_worktree'
  | 'no_shutdown_hook'
  | null;

export type RollbackStepStatus = 'skipped' | 'success' | 'failed';

export type UpdateJobPhase =
  | 'idle'
  | 'preflight'
  | 'pulling'
  | 'installing'
  | 'building'
  | 'restarting'
  | 'up_to_date'
  | 'done'
  | 'error';

export interface UpdateEnvironmentInfo {
  mode: 'standalone' | 'dev';
  installType: InstallType;
  platform: string;
  nodeVersion?: string;
  branch: string | null;
  upstream: string | null;
  commitShort: string | null;
  dirty: boolean;
  dirtyCount: number;
  aheadCount: number | null;
  behindCount: number | null;
  canOneClickUpdate: boolean;
  cannotApplyReason: CannotApplyReason;
  manualCommand: string | null;
}

export interface UpdateJobSnapshot {
  id: string | null;
  phase: UpdateJobPhase;
  running: boolean;
  startedAt: number | null;
  finishedAt: number | null;
  fromVersion: string | null;
  toVersion: string | null;
  fromCommit: string | null;
  toCommit: string | null;
  depsInstalled: boolean;
  rolledBack: boolean;
  codeRolledBack?: boolean;
  depsRollback?: RollbackStepStatus;
  distRollback?: RollbackStepStatus;
  oldPid: number | null;
  oldStartedAt: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  logs: string[];
}

export interface UpdateCheckResponse {
  ok: boolean;
  checkedAt: number;
  cached: boolean;
  repo: string;
  releasesUrl: string;
  currentVersion: string;
  runningVersion: string;
  latestVersion: string | null;
  latestTag: string | null;
  latestSource: 'release' | 'tag' | null;
  releaseName: string | null;
  releaseUrl: string | null;
  publishedAt: string | null;
  releaseNotes: string | null;
  status: UpdateStatusKind;
  updateAvailable: boolean;
  restartRecommended: boolean;
  rateLimited: boolean;
  retryAfterSec: number | null;
  checkError: string | null;
  environment: UpdateEnvironmentInfo;
  job: UpdateJobSnapshot;
}

interface AboutUpdateCardProps {
  isDark: boolean;
  subtleBtnCls: string;
  active: boolean;
  initialCheckData?: UpdateCheckResponse | null;
  initialJob?: UpdateJobSnapshot | null;
}

const DEFAULT_RELEASES_URL = 'https://github.com/Mosim-AI/jotbrink/releases';
const NODEJS_DOWNLOAD_URL = 'https://nodejs.org/';
const PIPELINE_STEPS: Array<{
  phase: 'preflight' | 'pulling' | 'installing' | 'building' | 'restarting';
  labelKey:
    | 'settings.update.step.preflight'
    | 'settings.update.step.pulling'
    | 'settings.update.step.installing'
    | 'settings.update.step.building'
    | 'settings.update.step.restarting';
}> = [
  { phase: 'preflight', labelKey: 'settings.update.step.preflight' },
  { phase: 'pulling', labelKey: 'settings.update.step.pulling' },
  { phase: 'installing', labelKey: 'settings.update.step.installing' },
  { phase: 'building', labelKey: 'settings.update.step.building' },
  { phase: 'restarting', labelKey: 'settings.update.step.restarting' },
];

function getStepIndex(phase: UpdateJobPhase): number {
  switch (phase) {
    case 'preflight':
      return 0;
    case 'pulling':
      return 1;
    case 'installing':
      return 2;
    case 'building':
      return 3;
    case 'restarting':
      return 4;
    case 'done':
      return 5;
    default:
      return -1;
  }
}

export const AboutUpdateCard: React.FC<AboutUpdateCardProps> = ({
  isDark,
  subtleBtnCls,
  active,
  initialCheckData = null,
  initialJob = null,
}) => {
  const { t } = useI18n();
  const showToast = useWorkbookStore((s) => s.showToast);

  const [checking, setChecking] = useState(false);
  const [checkData, setCheckData] = useState<UpdateCheckResponse | null>(initialCheckData);
  const [loopbackBlocked, setLoopbackBlocked] = useState(false);
  const [serverOffline, setServerOffline] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const [confirmApply, setConfirmApply] = useState(false);
  const [startingApply, setStartingApply] = useState(false);
  const [job, setJob] = useState<UpdateJobSnapshot | null>(initialJob ?? initialCheckData?.job ?? null);
  const [reconnecting, setReconnecting] = useState(false);
  const [reconnectError, setReconnectError] = useState<string | null>(null);
  const [showReleaseNotes, setShowReleaseNotes] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const mountedRef = useRef(true);
  const pollTimerRef = useRef<number | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const oldIdentityRef = useRef<{ pid: number | null; startedAt: number | null }>({
    pid: null,
    startedAt: null,
  });

  const clearTimers = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimers();
    };
  }, [clearTimers]);

  const startReconnectLoop = useCallback(() => {
    if (!mountedRef.current) return;
    clearTimers();
    setReconnecting(true);
    setReconnectError(null);
    const deadline = Date.now() + 45_000;

    const tick = async () => {
      if (!mountedRef.current) return;
      if (Date.now() > deadline) {
        setReconnecting(false);
        setJob(null);
        setReconnectError(t('settings.update.reconnectTimeout'));
        return;
      }
      try {
        const res = await fetch('/api/runtime/update/status', { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as {
            ok?: boolean;
            pid?: number;
            startedAt?: number;
            job?: UpdateJobSnapshot;
          };
          if (!mountedRef.current) return;
          const prev = oldIdentityRef.current;
          const isNewInstance =
            Boolean(data?.ok) &&
            ((prev.pid !== null && typeof data.pid === 'number' && data.pid !== prev.pid) ||
              (prev.startedAt !== null &&
                typeof data.startedAt === 'number' &&
                data.startedAt !== prev.startedAt));
          if (!isNewInstance && data.job?.phase === 'error') {
            setJob(data.job);
            setReconnecting(false);
            setShowLogs(true);
            return;
          }
          if (isNewInstance) {
            showToast(t('settings.update.reloadedToast'));
            window.setTimeout(() => {
              window.location.reload();
            }, 350);
            return;
          }
        }
      } catch {
        // Server is restarting; keep polling
      }
      if (mountedRef.current) {
        reconnectTimerRef.current = window.setTimeout(() => {
          void tick();
        }, 800);
      }
    };

    reconnectTimerRef.current = window.setTimeout(() => {
      void tick();
    }, 900);
  }, [clearTimers, showToast, t]);

  const startJobPollLoop = useCallback(() => {
    if (!mountedRef.current) return;
    clearTimers();

    const poll = async () => {
      if (!mountedRef.current) return;
      try {
        const res = await fetch('/api/runtime/update/status', { cache: 'no-store' });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as {
          ok?: boolean;
          pid?: number;
          startedAt?: number;
          job?: UpdateJobSnapshot;
        };
        if (!mountedRef.current) return;
        if (data.job) {
          setJob(data.job);
          if (data.job.oldPid !== null || data.job.oldStartedAt !== null) {
            oldIdentityRef.current = {
              pid: data.job.oldPid,
              startedAt: data.job.oldStartedAt,
            };
          }
          if (data.job.phase === 'restarting') {
            startReconnectLoop();
            return;
          }
          if (!data.job.running) {
            if (data.job.phase === 'error') {
              setShowLogs(true);
            }
            return;
          }
        }
      } catch {
        // Server may have already closed to begin restarting
        if (mountedRef.current && oldIdentityRef.current.pid !== null) {
          startReconnectLoop();
          return;
        }
      }

      if (mountedRef.current) {
        pollTimerRef.current = window.setTimeout(() => {
          void poll();
        }, 750);
      }
    };

    pollTimerRef.current = window.setTimeout(() => {
      void poll();
    }, 500);
  }, [clearTimers, startReconnectLoop]);

  const checkForUpdates = useCallback(
    async (force: boolean) => {
      setChecking(true);
      setLocalError(null);
      setLoopbackBlocked(false);
      setServerOffline(false);
      setConfirmApply(false);

      try {
        const url = force ? '/api/runtime/update/check?force=1' : '/api/runtime/update/check';
        const res = await fetch(url, { cache: 'no-store' });
        if (!mountedRef.current) return;

        if (res.status === 403) {
          const errBody = (await res.json().catch(() => null)) as { code?: string } | null;
          if (errBody?.code === 'LOOPBACK_ONLY') {
            setLoopbackBlocked(true);
            return;
          }
        }

        if (!res.ok) {
          const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
          setLocalError(errBody?.error ?? `HTTP ${res.status}`);
          return;
        }

        const data = (await res.json()) as UpdateCheckResponse;
        if (!mountedRef.current) return;
        setCheckData(data);
        if (data.job && data.job.phase !== 'idle') {
          setJob(data.job);
          if (data.job.oldPid !== null || data.job.oldStartedAt !== null) {
            oldIdentityRef.current = {
              pid: data.job.oldPid,
              startedAt: data.job.oldStartedAt,
            };
          }
          if (data.job.phase === 'restarting') {
            startReconnectLoop();
          } else if (data.job.running) {
            startJobPollLoop();
          }
        }
      } catch {
        if (!mountedRef.current) return;
        setServerOffline(true);
      } finally {
        if (mountedRef.current) {
          setChecking(false);
        }
      }
    },
    [startJobPollLoop, startReconnectLoop]
  );

  // Auto-check using 5-min server cache when About tab becomes active
  useEffect(() => {
    if (!active) return;
    if (!checkData && !checking && !loopbackBlocked && !serverOffline) {
      void checkForUpdates(false);
    }
  }, [active, checkData, checking, loopbackBlocked, serverOffline, checkForUpdates]);

  const handleApplyUpdate = async () => {
    setStartingApply(true);
    setReconnectError(null);
    setLocalError(null);
    try {
      const res = await fetch('/api/runtime/update/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        job?: UpdateJobSnapshot;
      } | null;

      if (!mountedRef.current) return;

      if (!res.ok || !body?.ok) {
        setLocalError(body?.error ?? `HTTP ${res.status}`);
        setConfirmApply(false);
        void checkForUpdates(false);
        return;
      }

      setConfirmApply(false);
      if (body.job) {
        setJob(body.job);
        oldIdentityRef.current = {
          pid: body.job.oldPid,
          startedAt: body.job.oldStartedAt,
        };
      }
      startJobPollLoop();
    } catch (err) {
      if (!mountedRef.current) return;
      setLocalError(err instanceof Error ? err.message : 'Network error');
    } finally {
      if (mountedRef.current) {
        setStartingApply(false);
      }
    }
  };

  const handleCopyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(true);
      showToast(t('settings.update.copiedToast'));
      window.setTimeout(() => {
        if (mountedRef.current) setCopiedCmd(false);
      }, 1800);
    } catch {
      showToast(cmd);
    }
  };

  const isBusy = checking || startingApply || Boolean(job?.running) || reconnecting;
  const releasesUrl = checkData?.releaseUrl || checkData?.releasesUrl || DEFAULT_RELEASES_URL;
  const env = checkData?.environment ?? null;
  const activeStepIdx = job ? getStepIndex(job.phase) : -1;

  const renderCannotApplyReason = (reason: Exclude<CannotApplyReason, null>) => {
    if (reason === 'dirty_worktree') {
      return t('settings.update.reason.dirty_worktree', {
        count: String(env?.dirtyCount ?? 1),
      });
    }
    if (reason === 'unsupported_node') {
      const normalizedNode = env?.nodeVersion
        ? `v${env.nodeVersion.replace(/^v/i, '')}`
        : 'unknown';
      return t('settings.update.reason.unsupported_node', {
        version: normalizedNode,
      });
    }
    return t(`settings.update.reason.${reason}` as const);
  };

  return (
    <section
      data-about-update-card
      className={`rounded-2xl border p-4 ${
        isDark ? 'border-slate-800 bg-slate-900/50' : 'border-slate-200/85 bg-white'
      }`}
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-xs font-bold tracking-tight">{t('settings.update.title')}</h4>
            {checkData?.status === 'up_to_date' && !reconnecting && (
              <span
                data-update-status-badge="up_to_date"
                className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-500"
              >
                <CheckCircle2 className="h-3 w-3" />
                {t('settings.update.upToDateBadge')}
              </span>
            )}
            {checkData?.status === 'update_available' && checkData.latestVersion && (
              <span
                data-update-status-badge="update_available"
                className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-indigo-500"
              >
                <ArrowUpCircle className="h-3 w-3" />
                {t('settings.update.availableBadge', { version: checkData.latestVersion })}
              </span>
            )}
            {checkData?.status === 'ahead' && (
              <span
                data-update-status-badge="ahead"
                className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-indigo-500"
              >
                {t('settings.update.aheadBadge')}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[11px] opacity-65">{t('settings.update.subtitle')}</p>
        </div>

        <button
          type="button"
          data-check-updates-btn
          disabled={isBusy}
          onClick={() => void checkForUpdates(true)}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${subtleBtnCls}`}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
          {checking ? t('settings.update.checking') : t('settings.update.checkBtn')}
        </button>
      </div>

      {/* Loopback Security Restriction */}
      {loopbackBlocked && (
        <div
          data-update-loopback-notice
          className={`mt-3 flex items-start gap-2 rounded-xl border px-3 py-2.5 text-[11.5px] ${
            isDark
              ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
              : 'border-amber-300 bg-amber-50 text-amber-800'
          }`}
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{t('settings.update.loopbackOnly')}</span>
        </div>
      )}

      {/* Server Offline / Browser-only Fallback */}
      {serverOffline && (
        <div
          data-update-offline-notice
          className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-[11.5px] ${
            isDark
              ? 'border-slate-800 bg-slate-900/70 text-slate-300'
              : 'border-slate-200 bg-slate-50 text-slate-700'
          }`}
        >
          <span>{t('settings.update.offlineHint')}</span>
          <a
            href={DEFAULT_RELEASES_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-indigo-500 hover:underline"
          >
            {t('settings.update.openReleases')}
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      )}

      {/* Rate Limit / GitHub Network Error */}
      {checkData && (checkData.rateLimited || checkData.checkError) && (
        <div
          data-update-error-notice
          className={`mt-3 flex flex-wrap items-start justify-between gap-2 rounded-xl border px-3 py-2.5 text-[11.5px] ${
            isDark
              ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
              : 'border-amber-300 bg-amber-50 text-amber-800'
          }`}
        >
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              {checkData.rateLimited
                ? t('settings.update.rateLimited', {
                    seconds: String(checkData.retryAfterSec ?? 60),
                  })
                : t('settings.update.checkFailed', {
                    reason: checkData.checkError ?? 'Unknown error',
                  })}
            </span>
          </div>
          <a
            href={releasesUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-1 font-semibold underline"
          >
            {t('settings.update.openReleases')}
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      )}

      {/* Local Request Error */}
      {localError && (
        <div
          className={`mt-3 flex items-start gap-2 rounded-xl border px-3 py-2.5 text-[11.5px] ${
            isDark
              ? 'border-rose-500/35 bg-rose-500/10 text-rose-300'
              : 'border-rose-300 bg-rose-50 text-rose-700'
          }`}
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 break-words">{localError}</span>
        </div>
      )}

      {/* Disk vs Running Version Notice */}
      {checkData?.restartRecommended && (
        <div
          className={`mt-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] ${
            isDark
              ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
              : 'border-amber-300 bg-amber-50 text-amber-800'
          }`}
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {t('settings.update.restartRecommended', {
              disk: checkData.currentVersion,
              running: checkData.runningVersion,
            })}
          </span>
        </div>
      )}

      {/* Up-to-date or Ahead Summary */}
      {checkData && (checkData.status === 'up_to_date' || checkData.status === 'ahead') && (
        <div
          className={`mt-3 rounded-xl border px-3 py-2.5 text-[11.5px] ${
            isDark ? 'border-slate-800 bg-slate-950/40' : 'border-slate-200/80 bg-slate-50/70'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="opacity-85">
              {checkData.status === 'up_to_date'
                ? t('settings.update.upToDateDesc', {
                    version: checkData.currentVersion || APP_VERSION,
                  })
                : t('settings.update.aheadDesc', {
                    current: checkData.currentVersion || APP_VERSION,
                    latest: checkData.latestVersion ?? APP_VERSION,
                  })}
            </span>
            <a
              href={releasesUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-500 hover:underline"
            >
              {t('settings.update.openReleases')}
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      )}

      {/* Update Available Card */}
      {checkData?.status === 'update_available' && checkData.latestVersion && (
        <div
          data-update-available-panel
          className={`mt-3 space-y-3 rounded-xl border p-3.5 ${
            isDark
              ? 'border-indigo-500/35 bg-indigo-500/10'
              : 'border-indigo-200 bg-indigo-50/70'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold">
                {t('settings.update.availableDesc', {
                  latest: checkData.latestVersion,
                  current: checkData.currentVersion,
                })}
              </div>
              {checkData.publishedAt && (
                <div className="mt-0.5 text-[10.5px] opacity-65">
                  {new Date(checkData.publishedAt).toLocaleDateString()}
                </div>
              )}
            </div>
            <a
              href={releasesUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-500 hover:underline"
            >
              {t('settings.update.viewRelease')}
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          {/* Collapsible Release Notes */}
          {checkData.releaseNotes && (
            <div>
              <button
                type="button"
                onClick={() => setShowReleaseNotes((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-500 hover:underline"
              >
                {t('settings.update.releaseNotesToggle')}
                {showReleaseNotes ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
              </button>
              {showReleaseNotes && (
                <pre
                  className={`mt-1.5 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg border p-2.5 font-sans text-[11px] leading-relaxed ${
                    isDark
                      ? 'border-slate-800 bg-slate-950/70 text-slate-300'
                      : 'border-slate-200 bg-white/90 text-slate-700'
                  }`}
                >
                  {checkData.releaseNotes}
                </pre>
              )}
            </div>
          )}

          {/* Action Area: Safe One-Click Update OR Graceful Degradation Guide */}
          {env?.canOneClickUpdate ? (
            !job?.running && !reconnecting && (
              <div className="space-y-2">
                {!confirmApply ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-apply-update-btn
                      disabled={startingApply}
                      onClick={() => setConfirmApply(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-500 disabled:opacity-50"
                    >
                      <ArrowUpCircle className="h-3.5 w-3.5" />
                      {t('settings.update.applyBtn')}
                    </button>
                    <span className="inline-flex items-center gap-1 text-[10.5px] opacity-70">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                      {t('settings.update.dataSafeNote')}
                    </span>
                  </div>
                ) : (
                  <div
                    data-apply-update-confirm
                    className={`rounded-xl border p-3 text-xs ${
                      isDark
                        ? 'border-indigo-500/40 bg-slate-950/70'
                        : 'border-indigo-200 bg-white'
                    }`}
                  >
                    <div className="font-semibold">
                      {t('settings.update.confirmTitle', {
                        version: checkData.latestVersion,
                      })}
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed opacity-75">
                      {t('settings.update.confirmDesc')}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        data-confirm-apply-update-btn
                        disabled={startingApply}
                        onClick={() => void handleApplyUpdate()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
                      >
                        {startingApply ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ArrowUpCircle className="h-3.5 w-3.5" />
                        )}
                        {t('settings.update.confirmBtn')}
                      </button>
                      <button
                        type="button"
                        disabled={startingApply}
                        onClick={() => setConfirmApply(false)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${subtleBtnCls}`}
                      >
                        {t('common.cancel')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )
          ) : (
            env?.cannotApplyReason && (
              <div
                data-update-degraded-guide={env.cannotApplyReason}
                className={`space-y-2 rounded-xl border p-3 text-[11.5px] ${
                  isDark
                    ? 'border-amber-500/30 bg-slate-950/60 text-amber-200'
                    : 'border-amber-300/90 bg-white/95 text-amber-900'
                }`}
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                  <div className="space-y-1.5">
                    <span>{renderCannotApplyReason(env.cannotApplyReason)}</span>
                    {env.cannotApplyReason === 'unsupported_node' && (
                      <div>
                        <a
                          href={NODEJS_DOWNLOAD_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-nodejs-download-link
                          className="inline-flex items-center gap-1 font-semibold text-indigo-500 hover:underline"
                        >
                          {t('settings.update.downloadNodeLink')}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    )}
                  </div>
                </div>
                {env.manualCommand && (
                  <div
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] ${
                      isDark
                        ? 'border-slate-800 bg-slate-900 text-slate-200'
                        : 'border-slate-200 bg-slate-50 text-slate-800'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-1.5 truncate">
                      <Terminal className="h-3.5 w-3.5 shrink-0 opacity-60" />
                      <code className="truncate">{env.manualCommand}</code>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyCommand(env.manualCommand!)}
                      className={`inline-flex shrink-0 items-center gap-1 rounded px-2 py-0.5 text-[10.5px] font-sans font-semibold transition ${subtleBtnCls}`}
                    >
                      {copiedCmd ? (
                        <Check className="h-3 w-3 text-emerald-500" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      {t('settings.update.copyCmd')}
                    </button>
                  </div>
                )}
              </div>
            )
          )}
        </div>
      )}

      {/* Live Job Progress & Reconnect Panel */}
      {(job && job.phase !== 'idle') || reconnecting || reconnectError ? (
        <div
          data-update-progress-panel
          className={`mt-3 space-y-2.5 rounded-xl border p-3.5 text-xs ${
            isDark ? 'border-slate-800 bg-slate-950/60' : 'border-slate-200 bg-slate-50/80'
          }`}
        >
          {(job?.running || reconnecting) && (
            <div className="flex items-center gap-2 font-semibold text-indigo-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>
                {reconnecting
                  ? t('settings.update.reconnectingBanner')
                  : t('settings.update.inProgressBanner')}
              </span>
            </div>
          )}

          {job?.phase === 'up_to_date' && (
            <div className="flex items-center gap-2 font-semibold text-emerald-500">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{t('settings.update.branchUpToDate')}</span>
            </div>
          )}

          {job?.phase === 'error' && (() => {
            const hasRollbackFailure =
              !job.rolledBack &&
              (job.codeRolledBack ||
                (job.errorCode !== 'RESTART_FAILED' && job.fromCommit && job.toCommit && job.fromCommit !== job.toCommit) ||
                job.depsRollback === 'success' || job.distRollback === 'success' ||
                job.depsRollback === 'failed' ||
                job.distRollback === 'failed' ||
                job.errorCode === 'GIT_HEAD_FAILED');
            const codeChangedOrUnknown =
              job.errorCode === 'GIT_HEAD_FAILED' ||
              Boolean(job.fromCommit && job.toCommit && job.fromCommit !== job.toCommit);
            const rollbackItems: Array<{ ok: boolean; label: string }> = [];
            if (hasRollbackFailure) {
              if (job.codeRolledBack) {
                rollbackItems.push({ ok: true, label: t('settings.update.rollbackItem.codeSuccess') });
              } else if (codeChangedOrUnknown) {
                rollbackItems.push({ ok: false, label: t('settings.update.rollbackItem.codeFailed') });
              }
              if (job.depsRollback === 'success') {
                rollbackItems.push({ ok: true, label: t('settings.update.rollbackItem.depsSuccess') });
              } else if (job.depsRollback === 'failed') {
                rollbackItems.push({ ok: false, label: t('settings.update.rollbackItem.depsFailed') });
              }
              if (job.distRollback === 'success') {
                rollbackItems.push({ ok: true, label: t('settings.update.rollbackItem.distSuccess') });
              } else if (job.distRollback === 'failed') {
                rollbackItems.push({ ok: false, label: t('settings.update.rollbackItem.distFailed') });
              }
            }

            return (
              <div className="space-y-2" data-update-error-panel>
                <div className="flex flex-wrap items-center gap-2 font-semibold text-rose-500">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>{t('settings.update.failedTitle')}</span>
                  {job.rolledBack && (
                    <span
                      data-update-rolled-back-badge
                      className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-500"
                    >
                      {t('settings.update.rolledBackBadge')}
                    </span>
                  )}
                  {hasRollbackFailure && (
                    <span
                      data-update-partial-rollback-badge
                      className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-500"
                    >
                      {t('settings.update.partialRollbackBadge')}
                    </span>
                  )}
                </div>

                {job.errorCode === 'UNSUPPORTED_NODE' && (
                  <div className="space-y-1 text-[11px]" data-post-pull-unsupported-node>
                    <p className="opacity-85">{t('settings.update.postPullUnsupportedNode')}</p>
                    <a
                      href={NODEJS_DOWNLOAD_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-indigo-500 hover:underline"
                    >
                      {t('settings.update.downloadNodeLink')}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                )}

                {job.errorCode === 'NODE_CHECK_FAILED' && (
                  <p className="text-[11px] opacity-85" data-node-check-failed-hint>
                    {t('settings.update.nodeCheckFailedHint')}
                  </p>
                )}

                {job.errorMessage && (
                  <p className="text-[11px] break-words opacity-80">{job.errorMessage}</p>
                )}

                {hasRollbackFailure && (
                  <div
                    data-partial-rollback-details
                    className={`space-y-1.5 rounded-lg border p-2.5 text-[11px] ${
                      isDark
                        ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                        : 'border-amber-300 bg-amber-50/80 text-amber-900'
                    }`}
                  >
                    <div className="font-semibold">
                      {t('settings.update.partialRollbackTitle')}
                    </div>
                    {rollbackItems.length > 0 && (
                      <ul className="space-y-0.5 pl-4 list-disc">
                        {rollbackItems.map((item, idx) => (
                          <li
                            key={idx}
                            className={item.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}
                          >
                            {item.label}
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="opacity-85">{t('settings.update.partialRollbackHint')}</p>
                  </div>
                )}
              </div>
            );
          })()}

          {reconnectError && (
            <div className="flex items-start gap-2 text-[11.5px] text-rose-500">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{reconnectError}</span>
            </div>
          )}

          {/* Step Checklist */}
          {(job?.running || reconnecting || job?.phase === 'restarting') && (
            <ol className="space-y-1.5 pt-0.5">
              {PIPELINE_STEPS.map((step, idx) => {
                const isDone = activeStepIdx > idx;
                const isCurrent =
                  activeStepIdx === idx || (reconnecting && step.phase === 'restarting');
                return (
                  <li
                    key={step.phase}
                    className={`flex items-center gap-2 text-[11px] ${
                      isDone
                        ? 'text-emerald-500'
                        : isCurrent
                          ? 'font-semibold text-indigo-500'
                          : 'opacity-45'
                    }`}
                  >
                    {isDone ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    ) : isCurrent ? (
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                    ) : (
                      <span className="inline-block h-3.5 w-3.5 shrink-0 rounded-full border border-current opacity-40" />
                    )}
                    <span>{t(step.labelKey)}</span>
                  </li>
                );
              })}
            </ol>
          )}

          {/* Expandable Logs */}
          {job && job.logs.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setShowLogs((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-medium opacity-70 hover:opacity-100"
              >
                {showLogs
                  ? t('settings.update.hideLogs')
                  : t('settings.update.showLogs', { count: String(job.logs.length) })}
                {showLogs ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
              </button>
              {showLogs && (
                <pre
                  className={`mt-1.5 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg border p-2.5 font-mono text-[10.5px] leading-relaxed ${
                    isDark
                      ? 'border-slate-800 bg-slate-950 text-slate-300'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  {job.logs.join('\n')}
                </pre>
              )}
            </div>
          )}
        </div>
      ) : null}

      {/* Compact Environment Footer Metadata */}
      {env && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[10.5px] opacity-60">
          {env.installType === 'git' && env.branch && (
            <span className="inline-flex items-center gap-1 font-mono">
              <GitBranch className="h-3 w-3" />
              {t('settings.update.metaBranch', { branch: env.branch })}
              {env.commitShort ? ` (${env.commitShort})` : ''}
            </span>
          )}
          {env.installType === 'git' && (
            <span>
              ·{' '}
              {env.dirty
                ? t('settings.update.metaDirty', { count: String(env.dirtyCount) })
                : t('settings.update.metaClean')}
            </span>
          )}
          {env.installType === 'docker' && <span className="font-mono">Docker</span>}
          {env.installType === 'archive' && <span className="font-mono">Archive</span>}
          {checkData?.cached && <span>· {t('settings.update.metaCached')}</span>}
        </div>
      )}
    </section>
  );
};
