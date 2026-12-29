import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  CopyPlus,
  Download,
  HardDrive,
  History,
  Loader2,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { MindMapTheme } from '../../core/themes';
import type { Workbook } from '../../core/types';
import {
  computeWorkbookDiff,
  formatRelativeTime,
  formatSnapshotClock,
  getSnapshotTriggerMeta,
  type WorkbookSnapshotMeta,
  type WorkbookSnapshotRecord,
} from '../../core/versionHistory';
import { exportWorkbookToJson } from '../../io/jsonCodec';
import { useI18n } from '../../i18n';
import {
  milestoneRetries,
  deleteWorkbookSnapshot,
  HistoryApiError,
  listWorkbookSnapshots,
  loadWorkbookSnapshot,
  updateWorkbookSnapshotMeta,
  type HistorySnapshotSource,
} from '../../store/historyClient';
import { useWorkbookStore } from '../../store/useWorkbookStore';

interface VersionHistoryDrawerProps {
  open: boolean;
  theme: MindMapTheme;
  onClose: () => void;
}

type HistoryFilter = 'all' | 'pinned' | 'agent' | 'auto';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export const VersionHistoryDrawer: React.FC<VersionHistoryDrawerProps> = ({
  open,
  theme,
  onClose,
}) => {
  const { t, locale, formatTime } = useI18n();
  const workbook = useWorkbookStore((s) => s.workbook);
  const historySeq = useWorkbookStore((s) => s.historySeq);
  const createSafetySnapshot = useWorkbookStore((s) => s.createSafetySnapshot);
  const restoreFromSnapshot = useWorkbookStore((s) => s.restoreFromSnapshot);
  const saveSnapshotAsNewWorkbook = useWorkbookStore((s) => s.saveSnapshotAsNewWorkbook);
  const showToast = useWorkbookStore((s) => s.showToast);

  const [snapshots, setSnapshots] = useState<WorkbookSnapshotMeta[]>([]);
  const [sources, setSources] = useState<Record<string, HistorySnapshotSource>>({});
  const [conflicts, setConflicts] = useState<string[]>([]);
  const [historyDir, setHistoryDir] = useState<string | null>(null);
  const [diskBacked, setDiskBacked] = useState(false);
  const [diskError, setDiskError] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState(false);

  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [milestoneLabel, setMilestoneLabel] = useState('');
  const [creatingMilestone, setCreatingMilestone] = useState(false);
  const retryRows = React.useSyncExternalStore(milestoneRetries.subscribe, milestoneRetries.getSnapshot);
  const retries = retryRows.filter((entry) => entry.workbookId === workbook.id);
  const activeRequest = useRef<symbol | null>(null);
  const current = () => useWorkbookStore.getState().workbook.id === workbook.id;

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<WorkbookSnapshotRecord | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [savingCopy, setSavingCopy] = useState(false);
  const [pendingSaveCopy, setPendingSaveCopy] = useState<{
    snapshotId: string;
    copy: Workbook;
    outcome: 'unknown' | 'dual-failed';
    error: string | null;
  } | null>(null);

  useEffect(() => {
    setPendingSaveCopy((prev) =>
      prev && prev.snapshotId === selectedId ? prev : null
    );
  }, [selectedId, workbook.id]);

  // Snapshot ids already shown for this workbook; null until its first list load.
  const seenSnapshotIdsRef = useRef<{ workbookId: string; ids: Set<string> } | null>(null);
  const refreshSeqRef = useRef(0);

  const isDark = theme.isDark;

  const refreshList = async () => {
    if (!current()) return;
    const seq = ++refreshSeqRef.current;
    setLoadingList(true);
    try {
      const res = await listWorkbookSnapshots(workbook.id);
      if (!current() || seq !== refreshSeqRef.current) return;
      setSnapshots(res.snapshots);
      setSources(res.sources);
      setConflicts(res.conflicts);
      // A manual milestone that arrived since the last load must be visible, whichever path created it.
      const seen = seenSnapshotIdsRef.current;
      if (
        seen &&
        seen.workbookId === workbook.id &&
        res.snapshots.some((s) => s.trigger === 'manual' && !seen.ids.has(s.id))
      ) {
        setFilter((current) => (current === 'agent' || current === 'auto' ? 'all' : current));
      }
      seenSnapshotIdsRef.current = {
        workbookId: workbook.id,
        ids: new Set(res.snapshots.map((s) => s.id)),
      };
      setHistoryDir(res.dir);
      setDiskBacked(res.diskBacked);
      setDiskError(res.diskError ?? null);
      setLocalError(res.localError ?? null);
      setSelectedId((prev) => {
        if (prev && res.snapshots.some((s) => s.id === prev)) return prev;
        return res.snapshots[0]?.id ?? null;
      });
    } catch (error) {
      if (current() && seq === refreshSeqRef.current) {
        setDiskError(error instanceof Error ? error.message : t('history.drawer.diskLoadFailed'));
      }
    } finally {
      if (seq === refreshSeqRef.current) setLoadingList(false);
    }
  };

  useEffect(() => {
    setSelectedRecord(null);
    setSelectedId(null);
    setSnapshots([]);
    setSources({});
    setMilestoneLabel('');
    setCreatingMilestone(false);
    setRestoring(false);
    return () => {
      activeRequest.current = null;
      refreshSeqRef.current++;
    };
  }, [workbook.id, open]);

  useEffect(() => {
    if (!open) return;
    setConfirmRestoreId(null);
    void refreshList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, workbook.id, historySeq]);

  // When a copy becomes active, the previous workbook's selection can survive
  // for one render. Only fetch a record listed for the active workbook.
  const ownsSelection = snapshots.some((s) => s.id === selectedId && s.workbookId === workbook.id);
  const selectedSource = selectedId ? sources[selectedId] : undefined;
  useEffect(() => {
    if (!open || !selectedId || !ownsSelection) {
      setLoadingDetail(false);
      setSelectedRecord(null);
      return;
    }
    let cancelled = false;
    setLoadingDetail(true);
    setConfirmRestoreId(null);
    void loadWorkbookSnapshot(workbook.id, selectedId, { source: selectedSource })
      .then((rec) => {
        if (!cancelled) setSelectedRecord(rec);
      })
      .catch(() => {
        if (!cancelled) setSelectedRecord(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, workbook.id, selectedId, selectedSource, ownsSelection]);

  const filteredSnapshots = useMemo(() => {
    return snapshots.filter((s) => {
      if (filter === 'pinned') return s.pinned || s.trigger === 'manual';
      if (filter === 'agent') return s.trigger === 'pre-agent' || s.trigger === 'pre-mcp';
      if (filter === 'auto') {
        return (
          s.trigger === 'auto-interval' ||
          s.trigger === 'pre-bulk-delete' ||
          s.trigger === 'pre-restore'
        );
      }
      return true;
    });
  }, [snapshots, filter]);

  const diff = useMemo(() => {
    if (!selectedRecord) return null;
    return computeWorkbookDiff(selectedRecord.workbook, workbook);
  }, [selectedRecord, workbook]);

  if (!open) return null;

  const handleCreateMilestone = async (retryKey?: string) => {
    if (activeRequest.current || !current()) return;
    const request = Symbol();
    activeRequest.current = request;
    setCreatingMilestone(true);
    try {
      const meta = retryKey
        ? await milestoneRetries.retry(workbook.id, retryKey)
        : await createSafetySnapshot('manual', milestoneLabel.trim() ||
            t('history.action.defaultMilestoneLabel', {
              time: formatTime(Date.now(), { hour: '2-digit', minute: '2-digit' }),
            }), { pinned: true });
      if (retryKey && meta) useWorkbookStore.getState().bumpHistorySeq();
      if (!current() || activeRequest.current !== request) return;
      if (meta) {
        if (retryKey) showToast(t('store.history.created', { label: meta.label }));
        else setMilestoneLabel('');
        setSelectedId(meta.id);
        setFilter((value) => value === 'agent' || value === 'auto' ? 'all' : value);
      } else if (retryKey) {
        showToast(t('history.drawer.retryUnavailable'));
      }
    } catch (error) {
      if (!current() || activeRequest.current !== request) return;
      showToast(error instanceof HistoryApiError && error.code !== 'SNAPSHOT_RESULT_UNKNOWN'
        ? t('store.history.createFailedDetail', { reason: error.message })
        : t('store.history.createUnconfirmed'));
    } finally {
      if (activeRequest.current === request) {
        activeRequest.current = null;
        setCreatingMilestone(false);
      }
    }
  };

  const handleTogglePin = async (snap: WorkbookSnapshotMeta) => {
    try {
      const res = await updateWorkbookSnapshotMeta(
        workbook.id,
        snap.id,
        { pinned: !snap.pinned },
        { source: sources[snap.id] }
      );
      if (!current()) return;
      if (res) {
        if (selectedRecord?.meta.id === snap.id) {
          setSelectedRecord({ ...selectedRecord, meta: res.meta });
        }
        await refreshList();
        if (!current()) return;
        showToast(res.meta.pinned ? t('history.toast.pinned') : t('history.toast.unpinned'));
      } else {
        showToast(t('history.toast.pinFailed'));
      }
    } catch (err) {
      await refreshList();
      if (!current()) return;
      if (err instanceof HistoryApiError && err.status === 403) {
        showToast(t('history.toast.pinForbidden'));
      } else {
        showToast(t('history.toast.pinFailed'));
      }
    }
  };

  const handleDelete = async (snap: WorkbookSnapshotMeta) => {
    try {
      await deleteWorkbookSnapshot(workbook.id, snap.id, { source: sources[snap.id] });
      if (!current()) return;
      if (selectedId === snap.id) setSelectedId(null);
      await refreshList();
      showToast(t('history.toast.deleted', { label: snap.label }));
    } catch (err) {
      await refreshList();
      showToast(
        err instanceof HistoryApiError && err.status === 403
          ? t('history.toast.deleteForbidden')
          : t('history.toast.deleteFailed')
      );
    }
  };

  const handleRestore = async () => {
    if (!selectedRecord || selectedRecord.meta.workbookId !== workbook.id || !current()) return;
    if (confirmRestoreId !== selectedRecord.meta.id) {
      setConfirmRestoreId(selectedRecord.meta.id);
      return;
    }
    setRestoring(true);
    try {
      await restoreFromSnapshot(selectedRecord);
      if (!current()) return;
      setConfirmRestoreId(null);
      await refreshList();
    } catch {
      if (current()) showToast(t('store.history.restoreSaveFailed'));
    } finally {
      if (current()) setRestoring(false);
    }
  };

  const handleSaveAsNew = async (reuseCopy?: Workbook) => {
    if (!selectedRecord || savingCopy) return;
    setSavingCopy(true);
    try {
      const res = await saveSnapshotAsNewWorkbook(
        selectedRecord,
        reuseCopy ? { reuseWorkbook: reuseCopy } : undefined
      );
      if (res.outcome === 'both-succeeded' || res.outcome === 'disk-only' || res.outcome === 'local-only') {
        setPendingSaveCopy(null);
        onClose();
        return;
      }
      // Dual failure or unconfirmed lost-ack: keep drawer open, preserve source snapshot & offer same-ID retry/export.
      setPendingSaveCopy({
        snapshotId: selectedRecord.meta.id,
        copy: res.workbook,
        outcome: res.outcome,
        error: res.error,
      });
    } finally {
      setSavingCopy(false);
    }
  };

  const panelCls = isDark
    ? 'border-slate-800 bg-slate-900/95 text-slate-100'
    : 'border-slate-200 bg-white/95 text-slate-800';
  const cardCls = isDark
    ? 'border-slate-800 bg-slate-950/60'
    : 'border-slate-200/80 bg-slate-50/70';
  const inputCls = isDark
    ? 'border-slate-700 bg-slate-900 text-slate-100 placeholder:text-slate-500'
    : 'border-slate-200 bg-white text-slate-800 placeholder:text-slate-400';

  const toneBadgeCls = (tone: string) => {
    switch (tone) {
      case 'amber':
        return isDark ? 'bg-amber-500/20 text-amber-300' : 'bg-amber-100 text-amber-800';
      case 'indigo':
        return isDark ? 'bg-indigo-500/20 text-indigo-300' : 'bg-indigo-100 text-indigo-800';
      case 'violet':
        return isDark ? 'bg-indigo-500/20 text-indigo-300' : 'bg-indigo-100 text-indigo-800';
      case 'rose':
        return isDark ? 'bg-rose-500/20 text-rose-300' : 'bg-rose-100 text-rose-800';
      case 'emerald':
        return isDark ? 'bg-emerald-500/20 text-emerald-300' : 'bg-emerald-100 text-emerald-800';
      default:
        return isDark ? 'bg-slate-500/20 text-slate-300' : 'bg-slate-200 text-slate-700';
    }
  };

  const pinnedCount = snapshots.filter((s) => s.pinned || s.trigger === 'manual').length;
  const agentCount = snapshots.filter(
    (s) => s.trigger === 'pre-agent' || s.trigger === 'pre-mcp'
  ).length;
  const autoCount = snapshots.filter(
    (s) =>
      s.trigger === 'auto-interval' ||
      s.trigger === 'pre-bulk-delete' ||
      s.trigger === 'pre-restore'
  ).length;

  const listSep = t('history.listSeparator');
  const hasListWarning = Boolean(diskError || localError || conflicts.length > 0);

  return (
    <aside
      data-history-drawer="open"
      className={`z-30 flex h-full w-[420px] max-w-[94vw] shrink-0 flex-col border-l shadow-2xl backdrop-blur-md ${panelCls}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-400/20 px-4 py-3">
        <div className="min-w-0 flex items-center gap-2">
          <History className="h-4.5 w-4.5 shrink-0 text-indigo-500" />
          <div className="min-w-0">
            <div className="text-sm font-bold leading-tight">{t('history.drawer.title')}</div>
            <div className="truncate text-[11px] opacity-65">{workbook.name}</div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            data-history-refresh
            onClick={() => void refreshList()}
            title={t('history.drawer.refreshTitle')}
            className="rounded-lg p-1.5 opacity-70 transition hover:bg-slate-500/15 hover:opacity-100"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingList ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onClose}
            title={t('history.drawer.closeTitle')}
            className="rounded-lg p-1.5 opacity-70 transition hover:bg-slate-500/15 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Top Controls: Storage Status + Manual Milestone Form + Filters */}
      <div className="space-y-2.5 border-b border-slate-400/20 p-3.5 text-xs">
        <div
          className={`rounded-xl border px-3 py-2 ${
            hasListWarning
              ? isDark
                ? 'border-amber-500/40 bg-amber-500/10'
                : 'border-amber-300 bg-amber-50'
              : cardCls
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
            <span className="flex items-center gap-1.5">
              {hasListWarning ? (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
              ) : (
                <HardDrive className="h-3.5 w-3.5 text-emerald-500" />
              )}
              <span>
                {diskBacked ? t('history.drawer.diskBacked') : t('history.drawer.browserCache')}
              </span>
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                hasListWarning
                  ? isDark
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-amber-100 text-amber-800'
                  : isDark
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {t('history.drawer.snapshotCount', { count: snapshots.length })}
            </span>
          </div>
          {hasListWarning && (
            <div data-history-incomplete className="mt-1 text-[10px] font-semibold text-amber-600">
              {t('history.drawer.incomplete')}
            </div>
          )}
          {(diskError || localError) && (
            <div
              role="alert"
              data-history-disk-error={diskError ? true : undefined}
              data-history-local-error={localError ? true : undefined}
              className={`mt-1.5 flex items-start justify-between gap-2 rounded-lg border px-2 py-1.5 text-[11px] ${
                isDark
                  ? 'border-amber-500/30 bg-amber-950/50 text-amber-200'
                  : 'border-amber-200 bg-amber-100/70 text-amber-900'
              }`}
            >
              <div className="min-w-0 flex-1">
                {diskError && (
                  <>
                    <div className="leading-snug">{t('history.drawer.diskLoadFailed')}</div>
                    <div className="mt-0.5 truncate font-mono text-[10px] opacity-80">{diskError}</div>
                  </>
                )}
                {localError && (
                  <>
                    <div className="mt-1 leading-snug">{t('history.drawer.localLoadFailed')}</div>
                    <div className="mt-0.5 truncate font-mono text-[10px] opacity-80">{localError}</div>
                  </>
                )}
              </div>
              <button
                type="button"
                data-history-retry
                disabled={loadingList}
                onClick={() => void refreshList()}
                className="shrink-0 rounded-md border border-amber-400/50 px-2 py-0.5 text-[10px] font-semibold"
              >
                {t('history.drawer.reloadList')}
              </button>
            </div>
          )}
          {conflicts.length > 0 && (
            <div
              role="alert"
              data-history-conflicts
              className="mt-1.5 rounded-lg border border-rose-400/40 bg-rose-500/10 px-2 py-1.5 text-[11px] text-rose-600"
            >
              <div>{t('history.drawer.snapshotConflict')}</div>
              <div className="mt-0.5 break-all font-mono text-[10px]">{conflicts.join(listSep)}</div>
            </div>
          )}
          <div className="mt-1 truncate font-mono text-[10px] opacity-65">
            {historyDir || `~/.jotbrink/history/${workbook.id}`}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[10px] opacity-65">
            <ShieldCheck className="h-3 w-3 shrink-0 text-indigo-500" />
            <span>{t('history.drawer.safetyNote')}</span>
          </div>
        </div>

        {/* Manual Milestone Creator */}
        {retries.length > 0 && (
          <div className="max-h-40 space-y-2 overflow-y-auto">
            {retries.map(({ key, label, expiresAt, busy }) => (
              <div key={key} role="status" className="rounded-lg border border-amber-400/40 bg-amber-500/10 p-2 text-xs">
                <div className="break-words">{t('history.drawer.retryOriginal', { label })}</div>
                <div className="mt-1 text-[11px] opacity-80">
                  {t('history.drawer.retryUntil', { time: formatTime(expiresAt, {
                    hour: '2-digit', minute: '2-digit', second: '2-digit',
                  }) })}
                </div>
                <button
                  type="button"
                  data-history-retry-create
                  disabled={busy || creatingMilestone}
                  onClick={() => void handleCreateMilestone(key)}
                  className="mt-1.5 flex items-center gap-1 rounded-md border border-amber-400/50 px-2 py-1 font-semibold disabled:opacity-60"
                >
                  <RefreshCw className={`h-3 w-3 ${busy ? 'animate-spin' : ''}`} />
                  {t('history.action.retryCreate')}
                </button>
              </div>
            ))}
          </div>
        )}
        <form onSubmit={(e) => { e.preventDefault(); void handleCreateMilestone(); }} className="flex gap-1.5">
          <input
            type="text"
            value={milestoneLabel}
            onChange={(e) => setMilestoneLabel(e.target.value)}
            placeholder={t('history.action.milestonePlaceholder')}
            className={`min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500 ${inputCls}`}
          />
          <button
            type="submit"
            data-create-milestone
            disabled={creatingMilestone}
            className="flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-60"
          >
            {creatingMilestone ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            <span>{t('history.action.createMilestone')}</span>
          </button>
        </form>

        {/* Filter Pills */}
        <div className="flex flex-wrap gap-1">
          {(
            [
              { id: 'all', label: t('history.filter.all', { count: snapshots.length }) },
              { id: 'pinned', label: t('history.filter.pinned', { count: pinnedCount }) },
              { id: 'agent', label: t('history.filter.agent', { count: agentCount }) },
              { id: 'auto', label: t('history.filter.auto', { count: autoCount }) },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                filter === f.id
                  ? 'bg-indigo-600 text-white'
                  : isDark
                    ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Snapshot List */}
      <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-2 text-xs">
        {filteredSnapshots.length === 0 ? (
          <div className={`rounded-xl border border-dashed p-6 text-center ${cardCls}`}>
            <Clock className="mx-auto mb-2 h-6 w-6 opacity-40" />
            <div className="font-semibold opacity-80">{t('history.empty.title')}</div>
            <p className="mt-1 text-[11px] opacity-60">{t('history.empty.desc')}</p>
          </div>
        ) : (
          filteredSnapshots.map((snap) => {
            const metaInfo = getSnapshotTriggerMeta(snap.trigger, locale);
            const isSelected = snap.id === selectedId;
            const source = sources[snap.id];
            return (
              <div
                key={snap.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedId(snap.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedId(snap.id);
                  }
                }}
                className={`cursor-pointer rounded-xl border p-2.5 transition ${
                  isSelected
                    ? 'border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500/30'
                    : `${cardCls} hover:border-indigo-500/40`
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${toneBadgeCls(metaInfo.tone)}`}
                      >
                        {(snap.trigger === 'pre-agent' || snap.trigger === 'pre-mcp') && (
                          <Bot className="h-2.5 w-2.5" />
                        )}
                        {snap.trigger === 'manual' && <Sparkles className="h-2.5 w-2.5" />}
                        {metaInfo.badge}
                      </span>
                      {snap.pinned && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                            isDark ? 'bg-amber-500/20 text-amber-300' : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {t('history.item.pinnedBadge')}
                        </span>
                      )}
                      {source && (
                        <span
                          data-history-source={source}
                          className="rounded bg-slate-500/15 px-1.5 py-0.5 text-[9px] font-semibold opacity-80"
                        >
                          {t(`history.source.${source}`)}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 truncate text-xs font-bold">{snap.label}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] opacity-65">
                      <span>{formatRelativeTime(snap.createdAt, undefined, locale)}</span>
                      <span className="font-mono">{formatSnapshotClock(snap.createdAt)}</span>
                      <span>{t('history.item.topicCount', { count: snap.topicCount })}</span>
                      {snap.sheetCount > 1 && (
                        <span>{t('history.item.sheetCount', { count: snap.sheetCount })}</span>
                      )}
                      <span>· {formatBytes(snap.sizeBytes)}</span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleTogglePin(snap);
                      }}
                      title={
                        snap.pinned ? t('history.item.unpinTitle') : t('history.item.pinTitle')
                      }
                      className={`rounded-md p-1 transition ${
                        snap.pinned
                          ? 'text-amber-500 hover:bg-amber-500/15'
                          : 'opacity-50 hover:bg-slate-500/15 hover:opacity-100'
                      }`}
                    >
                      {snap.pinned ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDelete(snap);
                      }}
                      title={t('history.item.deleteTitle')}
                      className="rounded-md p-1 text-rose-500 opacity-60 transition hover:bg-rose-500/15 hover:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Bottom Selected Snapshot Diff & Restore Panel */}
      {selectedId && (
        <div className="border-t border-slate-400/25 bg-slate-500/5 p-3.5 text-xs">
          {loadingDetail ? (
            <div className="flex items-center justify-center gap-2 py-4 opacity-70">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{t('history.diff.computing')}</span>
            </div>
          ) : selectedRecord && diff ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-bold">
                    {t('history.diff.heading', { label: selectedRecord.meta.label })}
                  </div>
                  <div className="text-[10px] opacity-65">
                    {t('history.diff.topicComparison', {
                      snapCount: diff.snapshotTopicCount,
                      currCount: diff.currentTopicCount,
                    })}
                    {diff.topicDelta !== 0 && (
                      <span
                        className={`ml-1 font-bold ${
                          diff.topicDelta > 0 ? 'text-indigo-500' : 'text-rose-500'
                        }`}
                      >
                        ({diff.topicDelta > 0 ? `+${diff.topicDelta}` : diff.topicDelta})
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {diff.identical ? (
                <div
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] font-medium ${
                    isDark
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>{t('history.diff.identical')}</span>
                </div>
              ) : (
                <div className="max-h-36 space-y-1.5 overflow-y-auto pr-0.5 text-[11px]">
                  {diff.removedTitles.length > 0 && (
                    <div
                      className={`rounded-lg border px-2.5 py-1.5 ${
                        isDark
                          ? 'border-emerald-500/30 bg-emerald-500/10'
                          : 'border-emerald-200 bg-emerald-50/90'
                      }`}
                    >
                      <div
                        className={`font-bold ${isDark ? 'text-emerald-300' : 'text-emerald-800'}`}
                      >
                        {t('history.diff.restoredHeading', { count: diff.removedTitles.length })}
                      </div>
                      <div className="mt-0.5 opacity-85">
                        {diff.removedTitles.slice(0, 6).join(listSep)}
                        {diff.removedTitles.length > 6 &&
                          t('history.diff.moreItems', { count: diff.removedTitles.length })}
                      </div>
                    </div>
                  )}

                  {diff.addedTitles.length > 0 && (
                    <div
                      className={`rounded-lg border px-2.5 py-1.5 ${
                        isDark
                          ? 'border-amber-500/30 bg-amber-500/10'
                          : 'border-amber-200 bg-amber-50/90'
                      }`}
                    >
                      <div className={`font-bold ${isDark ? 'text-amber-300' : 'text-amber-800'}`}>
                        {t('history.diff.revertedHeading', { count: diff.addedTitles.length })}
                      </div>
                      <div className="mt-0.5 opacity-85">
                        {diff.addedTitles.slice(0, 6).join(listSep)}
                        {diff.addedTitles.length > 6 &&
                          t('history.diff.moreItems', { count: diff.addedTitles.length })}
                      </div>
                    </div>
                  )}

                  {diff.modifiedTitles.length > 0 && (
                    <div
                      className={`rounded-lg border px-2.5 py-1.5 ${
                        isDark
                          ? 'border-indigo-500/30 bg-indigo-500/10'
                          : 'border-indigo-200 bg-indigo-50/90'
                      }`}
                    >
                      <div className={`font-bold ${isDark ? 'text-indigo-300' : 'text-indigo-800'}`}>
                        {t('history.diff.modifiedHeading', { count: diff.modifiedTitles.length })}
                      </div>
                      <div className="mt-0.5 space-y-0.5 opacity-85">
                        {diff.modifiedTitles.slice(0, 3).map((m, idx) => (
                          <div key={idx} className="truncate">
                            {t('history.diff.modifiedItem', {
                              before: m.before,
                              after: m.after,
                            })}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {diff.removedTitles.length === 0 &&
                    diff.addedTitles.length === 0 &&
                    diff.modifiedTitles.length === 0 && (
                      <div className="rounded-lg border border-slate-400/30 px-2.5 py-1.5 opacity-75">
                        {t('history.diff.nonTextDiff')}
                      </div>
                    )}
                </div>
              )}

              {pendingSaveCopy && pendingSaveCopy.snapshotId === selectedRecord.meta.id && (
                <div
                  role="alert"
                  data-save-copy-alert={pendingSaveCopy.outcome}
                  className={`rounded-lg border px-2.5 py-2 text-[11px] ${
                    pendingSaveCopy.outcome === 'unknown'
                      ? isDark
                        ? 'border-orange-500/40 bg-orange-950/40 text-orange-200'
                        : 'border-orange-300 bg-orange-50 text-orange-900'
                      : isDark
                        ? 'border-rose-500/40 bg-rose-950/40 text-rose-200'
                        : 'border-rose-300 bg-rose-50 text-rose-900'
                  }`}
                >
                  <div className="leading-snug font-medium">
                    {pendingSaveCopy.outcome === 'unknown'
                      ? t('history.drawer.saveCopyUnconfirmed')
                      : t('history.drawer.saveCopyFailed')}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      data-save-copy-retry
                      disabled={savingCopy}
                      onClick={() => void handleSaveAsNew(pendingSaveCopy.copy)}
                      className="flex items-center gap-1 rounded-md border border-current/40 px-2 py-1 text-[11px] font-semibold disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3 w-3 ${savingCopy ? 'animate-spin' : ''}`} />
                      <span>{t('history.action.retrySaveAsNew')}</span>
                    </button>
                    <button
                      type="button"
                      data-save-copy-export
                      onClick={() => exportWorkbookToJson(pendingSaveCopy.copy)}
                      className="flex items-center gap-1 rounded-md border border-current/40 px-2 py-1 text-[11px] font-semibold"
                    >
                      <Download className="h-3 w-3" />
                      <span>{t('history.action.exportCopyJson')}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="flex gap-2 pt-0.5">
                <button
                  type="button"
                  data-restore-snapshot
                  disabled={restoring || diff.identical}
                  onClick={() => void handleRestore()}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold text-white transition disabled:opacity-40 ${
                    confirmRestoreId === selectedRecord.meta.id
                      ? 'bg-amber-600 hover:bg-amber-500'
                      : 'bg-indigo-600 hover:bg-indigo-500'
                  }`}
                >
                  {restoring ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {confirmRestoreId === selectedRecord.meta.id
                      ? t('history.action.confirmRestore')
                      : t('history.action.restore')}
                  </span>
                </button>

                <button
                  type="button"
                  data-save-snapshot-copy
                  disabled={savingCopy}
                  onClick={() => void handleSaveAsNew(pendingSaveCopy?.copy)}
                  title={t('history.action.saveAsNewTitle')}
                  className={`flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                    isDark
                      ? 'border-slate-700 bg-slate-800 hover:bg-slate-700'
                      : 'border-slate-200 bg-white hover:bg-slate-100'
                  }`}
                >
                  {savingCopy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CopyPlus className="h-3.5 w-3.5" />
                  )}
                  <span>{t('history.action.saveAsNew')}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="py-2 text-center text-[11px] opacity-60">
              {t('history.diff.loadFailed')}
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
