import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Keyboard, Lock, RotateCcw, Search, X } from 'lucide-react';
import {
  checkReservedBrowserCombo,
  detectMacPlatform,
  eventToCanonicalCombo,
  findShortcutConflicts,
  formatShortcutDisplay,
  getEffectiveShortcutCombo,
  getFixedShortcutReference,
  getShortcutCategoryLabel,
  getShortcutDescription,
  getShortcutLabel,
  isShortcutCustomized,
  SHORTCUT_DEFINITIONS,
  type ShortcutActionId,
  type ShortcutCategory,
  type ShortcutDefinition,
} from '../../core/shortcuts';
import { useI18n } from '../../i18n';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useWorkbookStore } from '../../store/useWorkbookStore';

interface ShortcutSettingsTabProps {
  isDark: boolean;
}

interface PendingConflict {
  actionId: ShortcutActionId;
  combo: string;
  conflicts: ShortcutDefinition[];
}

export const ShortcutSettingsTab: React.FC<ShortcutSettingsTabProps> = ({ isDark }) => {
  const { t, locale } = useI18n();
  const settings = useSettingsStore((s) => s.settings);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const showToast = useWorkbookStore((s) => s.showToast);

  const customKeybindings = settings.customKeybindings ?? {};
  const isMac = useMemo(() => detectMacPlatform(), []);

  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ShortcutCategory>('all');
  const [recordingId, setRecordingId] = useState<ShortcutActionId | null>(null);
  const [reservedWarning, setReservedWarning] = useState<string | null>(null);
  const [pendingConflict, setPendingConflict] = useState<PendingConflict | null>(null);

  const customizedCount = useMemo(
    () =>
      SHORTCUT_DEFINITIONS.filter((def) => isShortcutCustomized(def.id, customKeybindings)).length,
    [customKeybindings]
  );

  // Signal global shortcut handlers to pause while recording a new binding
  useEffect(() => {
    if (recordingId) {
      document.documentElement.dataset.mfRecordingShortcut = 'true';
    } else {
      delete document.documentElement.dataset.mfRecordingShortcut;
    }
    return () => {
      delete document.documentElement.dataset.mfRecordingShortcut;
    };
  }, [recordingId]);

  const commitKeybinding = (
    actionId: ShortcutActionId,
    combo: string,
    clearConflictIds: ShortcutActionId[] = []
  ) => {
    const def = SHORTCUT_DEFINITIONS.find((d) => d.id === actionId);
    if (!def) return;

    const next = { ...customKeybindings };
    for (const cid of clearConflictIds) {
      delete next[cid];
    }
    if (combo === def.defaultCombo) {
      delete next[actionId];
    } else {
      next[actionId] = combo;
    }

    updateSettings({ customKeybindings: next });
    setRecordingId(null);
    setReservedWarning(null);
    setPendingConflict(null);
    showToast(
      t('shortcutsTab.toast.updated', {
        label: getShortcutLabel(def.id, locale),
        combo: formatShortcutDisplay(combo, isMac),
      })
    );
  };

  useEffect(() => {
    if (!recordingId) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape') {
        setRecordingId(null);
        setReservedWarning(null);
        setPendingConflict(null);
        return;
      }

      const combo = eventToCanonicalCombo(e);
      if (!combo) return; // Modifier-only press (Ctrl / Shift / Alt / Meta alone)

      const reservedReason = checkReservedBrowserCombo(combo, locale);
      if (reservedReason) {
        setReservedWarning(
          t('shortcutsTab.warning.reserved', {
            combo: formatShortcutDisplay(combo, isMac),
            reason: reservedReason,
          })
        );
        setPendingConflict(null);
        return;
      }

      const conflicts = findShortcutConflicts(recordingId, combo, customKeybindings);
      if (conflicts.length > 0) {
        setReservedWarning(null);
        setPendingConflict({
          actionId: recordingId,
          combo,
          conflicts,
        });
        return;
      }

      commitKeybinding(recordingId, combo);
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recordingId, customKeybindings, isMac, locale, t]);

  const handleResetOne = (actionId: ShortcutActionId) => {
    const def = SHORTCUT_DEFINITIONS.find((d) => d.id === actionId);
    if (!def) return;
    const next = { ...customKeybindings };
    delete next[actionId];
    updateSettings({ customKeybindings: next });
    if (recordingId === actionId) {
      setRecordingId(null);
      setReservedWarning(null);
      setPendingConflict(null);
    }
    showToast(
      t('shortcutsTab.toast.resetOne', {
        label: getShortcutLabel(def.id, locale),
        combo: formatShortcutDisplay(def.defaultCombo, isMac),
      })
    );
  };

  const handleResetAll = () => {
    updateSettings({ customKeybindings: {} });
    setRecordingId(null);
    setReservedWarning(null);
    setPendingConflict(null);
    showToast(t('shortcutsTab.toast.resetAll'));
  };

  const filteredDefs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SHORTCUT_DEFINITIONS.filter((def) => {
      if (categoryFilter !== 'all' && def.category !== categoryFilter) return false;
      if (!q) return true;
      const effective = getEffectiveShortcutCombo(def.id, customKeybindings);
      const disp = formatShortcutDisplay(effective, isMac).toLowerCase();
      const labelCurrent = getShortcutLabel(def.id, locale).toLowerCase();
      const descCurrent = getShortcutDescription(def.id, locale).toLowerCase();
      const labelEn = getShortcutLabel(def.id, 'en').toLowerCase();
      const labelZhTW = getShortcutLabel(def.id, 'zh-TW').toLowerCase();
      const labelZhCN = getShortcutLabel(def.id, 'zh-CN').toLowerCase();
      const descEn = getShortcutDescription(def.id, 'en').toLowerCase();
      const descZhTW = getShortcutDescription(def.id, 'zh-TW').toLowerCase();
      const descZhCN = getShortcutDescription(def.id, 'zh-CN').toLowerCase();
      return (
        labelCurrent.includes(q) ||
        descCurrent.includes(q) ||
        labelEn.includes(q) ||
        labelZhTW.includes(q) ||
        labelZhCN.includes(q) ||
        descEn.includes(q) ||
        descZhTW.includes(q) ||
        descZhCN.includes(q) ||
        effective.toLowerCase().includes(q) ||
        disp.includes(q)
      );
    });
  }, [query, categoryFilter, customKeybindings, isMac, locale]);

  const groupedDefs = useMemo(() => {
    const categories: ShortcutCategory[] = ['editing', 'navigation', 'ink'];
    return categories
      .map((cat) => ({
        category: cat,
        title: getShortcutCategoryLabel(cat, locale),
        items: filteredDefs.filter((d) => d.category === cat),
      }))
      .filter((g) => g.items.length > 0);
  }, [filteredDefs, locale]);

  const filteredFixed = useMemo(() => {
    if (categoryFilter !== 'all') return [];
    const fixedItems = getFixedShortcutReference(locale);
    const q = query.trim().toLowerCase();
    if (!q) return fixedItems;
    return fixedItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.combo.toLowerCase().includes(q)
    );
  }, [query, categoryFilter, locale]);

  const cardCls = isDark
    ? 'border-slate-800 bg-slate-950/60'
    : 'border-slate-200/80 bg-slate-50/70';

  return (
    <div className="space-y-4" data-shortcuts-settings-tab>
      {/* Intro & Search Controls */}
      <section className={`space-y-3 rounded-xl border p-3.5 ${cardCls}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-indigo-500" />
            <span className="text-xs font-bold">{t('shortcutsTab.title')}</span>
            {customizedCount > 0 && (
              <span
                data-shortcuts-customized-count
                className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-bold text-indigo-500"
              >
                {t('shortcutsTab.customizedCount', { count: customizedCount })}
              </span>
            )}
          </div>
          {customizedCount > 0 && (
            <button
              type="button"
              data-shortcuts-reset-all
              onClick={handleResetAll}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-500/25 px-2.5 py-1 text-[11px] font-semibold transition hover:bg-slate-500/15"
            >
              <RotateCcw className="h-3 w-3" />
              <span>{t('shortcutsTab.resetAll')}</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 opacity-50" />
            <input
              type="text"
              data-shortcuts-search-input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('shortcutsTab.searchPlaceholder')}
              className={`w-full rounded-lg border py-1.5 pl-8 pr-7 text-xs outline-none transition ${
                isDark
                  ? 'border-slate-700 bg-slate-900 text-slate-100 focus:border-indigo-400'
                  : 'border-slate-300 bg-white text-slate-800 focus:border-indigo-500'
              }`}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 opacity-60 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1">
            {(
              [
                {
                  id: 'all',
                  label: t('shortcutsTab.filter.all', { count: SHORTCUT_DEFINITIONS.length }),
                },
                { id: 'editing', label: t('shortcutsTab.filter.editing') },
                { id: 'navigation', label: t('shortcutsTab.filter.navigation') },
                { id: 'ink', label: t('shortcutsTab.filter.ink') },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryFilter(tab.id)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                  categoryFilter === tab.id
                    ? 'border-indigo-500 bg-indigo-600 text-white'
                    : isDark
                      ? 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="text-[11px] opacity-65">
          {t('shortcutsTab.platformHint1')} <code>Ctrl</code> {t('shortcutsTab.platformHint2')}{' '}
          <code>⌘</code>
          {t('shortcutsTab.platformHint3')} <code>⌥ Option</code> {t('shortcutsTab.platformHint4')}{' '}
          <code>~/.jotbrink/settings.json</code>.
        </div>

        {reservedWarning && (
          <div
            data-shortcut-reserved-warning
            className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/12 px-3 py-2 text-xs text-amber-600 dark:text-amber-300"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{reservedWarning}</span>
            </div>
            <button
              type="button"
              onClick={() => setReservedWarning(null)}
              className="rounded p-0.5 hover:bg-amber-500/20"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {pendingConflict && (
          <div
            data-shortcut-conflict-banner
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-500/12 px-3 py-2 text-xs"
          >
            <div className="flex items-center gap-2 text-rose-600 dark:text-rose-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                {t('shortcutsTab.conflict.prefix')}{' '}
                <strong>{formatShortcutDisplay(pendingConflict.combo, isMac)}</strong>{' '}
                {t('shortcutsTab.conflict.suffix', {
                  targets: pendingConflict.conflicts
                    .map((c) => getShortcutLabel(c.id, locale))
                    .join(t('shortcutsTab.conflict.separator')),
                })}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-shortcut-conflict-confirm
                onClick={() =>
                  commitKeybinding(
                    pendingConflict.actionId,
                    pendingConflict.combo,
                    pendingConflict.conflicts.map((c) => c.id)
                  )
                }
                className="rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-500"
              >
                {t('shortcutsTab.conflict.confirm')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingConflict(null);
                  setRecordingId(null);
                }}
                className="rounded-md border border-slate-500/30 px-2 py-1 text-[11px] font-semibold hover:bg-slate-500/15"
              >
                {t('common.cancel')}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Customizable Shortcut Groups */}
      {groupedDefs.map((group) => (
        <section key={group.category} className={`overflow-hidden rounded-xl border ${cardCls}`}>
          <div className="flex items-center justify-between border-b border-slate-500/15 px-3.5 py-2 text-xs font-bold">
            <span>{group.title}</span>
            <span className="text-[10px] font-medium opacity-60">
              {t('shortcutsTab.groupCount', { count: group.items.length })}
            </span>
          </div>

          <div className="divide-y divide-slate-500/10">
            {group.items.map((def) => {
              const effectiveCombo = getEffectiveShortcutCombo(def.id, customKeybindings);
              const customized = isShortcutCustomized(def.id, customKeybindings);
              const isRecording = recordingId === def.id;

              return (
                <div
                  key={def.id}
                  data-shortcut-row={def.id}
                  className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 transition ${
                    isRecording ? 'bg-indigo-500/10' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold">
                        {getShortcutLabel(def.id, locale)}
                      </span>
                      {customized && (
                        <span className="rounded bg-indigo-500/15 px-1.5 py-0.2 text-[9.5px] font-bold text-indigo-500">
                          {t('shortcutsTab.customizedBadge')}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] opacity-60">
                      {getShortcutDescription(def.id, locale)}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      data-shortcut-record-btn={def.id}
                      onClick={() => {
                        setReservedWarning(null);
                        setPendingConflict(null);
                        setRecordingId((cur) => (cur === def.id ? null : def.id));
                      }}
                      title={t('shortcutsTab.recordTooltip')}
                      className={`min-w-[96px] rounded-lg border px-2.5 py-1 text-center font-mono text-[11px] font-bold transition ${
                        isRecording
                          ? 'animate-pulse border-indigo-500 bg-indigo-600 text-white shadow-sm ring-2 ring-indigo-500/35'
                          : customized
                            ? 'border-indigo-500/60 bg-indigo-500/12 text-indigo-500 hover:bg-indigo-500/20'
                            : isDark
                              ? 'border-slate-700 bg-slate-900 text-slate-200 hover:border-indigo-400 hover:text-indigo-300'
                              : 'border-slate-300 bg-white text-slate-700 hover:border-indigo-500 hover:text-indigo-600'
                      }`}
                    >
                      {isRecording
                        ? t('shortcutsTab.recordingPrompt')
                        : formatShortcutDisplay(effectiveCombo, isMac)}
                    </button>

                    {customized && (
                      <button
                        type="button"
                        data-shortcut-reset-btn={def.id}
                        onClick={() => handleResetOne(def.id)}
                        title={t('shortcutsTab.resetOneTooltip', {
                          combo: formatShortcutDisplay(def.defaultCombo, isMac),
                        })}
                        className="rounded-lg p-1.5 opacity-65 transition hover:bg-slate-500/15 hover:opacity-100"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}

      {groupedDefs.length === 0 && filteredFixed.length === 0 && (
        <div className="py-8 text-center text-xs opacity-60">
          {t('shortcutsTab.noResults', { query })}
        </div>
      )}

      {/* Fixed / Reserved System Shortcuts Reference */}
      {filteredFixed.length > 0 && (
        <section className={`overflow-hidden rounded-xl border ${cardCls}`}>
          <div className="flex items-center justify-between border-b border-slate-500/15 px-3.5 py-2 text-xs font-bold">
            <span className="flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5 opacity-65" />
              <span>{t('shortcutsTab.fixedTitle')}</span>
            </span>
          </div>
          <div className="divide-y divide-slate-500/10">
            {filteredFixed.map((item) => (
              <div
                key={item.combo}
                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 opacity-80"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold">{item.label}</div>
                  <div className="text-[11px] opacity-65">{item.description}</div>
                </div>
                <span className="rounded-md border border-slate-500/25 bg-slate-500/10 px-2 py-0.5 font-mono text-[10.5px] font-semibold">
                  {item.combo.includes('Mod+')
                    ? item.combo
                        .split(' / ')
                        .map((part) => formatShortcutDisplay(part, isMac))
                        .join(' / ')
                    : item.combo}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
