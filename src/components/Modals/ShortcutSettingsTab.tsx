import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Keyboard, Lock, RotateCcw, Search, X } from 'lucide-react';
import {
  checkReservedBrowserCombo,
  detectMacPlatform,
  eventToCanonicalCombo,
  findShortcutConflicts,
  FIXED_SHORTCUT_REFERENCE,
  formatShortcutDisplay,
  getEffectiveShortcutCombo,
  isShortcutCustomized,
  SHORTCUT_CATEGORY_LABELS,
  SHORTCUT_DEFINITIONS,
  type ShortcutActionId,
  type ShortcutCategory,
  type ShortcutDefinition,
} from '../../core/shortcuts';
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
    showToast(`已更新「${def.label}」快捷鍵為 ${formatShortcutDisplay(combo, isMac)}`);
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

      const reservedReason = checkReservedBrowserCombo(combo);
      if (reservedReason) {
        setReservedWarning(
          `${formatShortcutDisplay(combo, isMac)} 無法指定：${reservedReason}，請改按其他組合鍵`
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
  }, [recordingId, customKeybindings, isMac]);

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
    showToast(`已將「${def.label}」還原預設（${formatShortcutDisplay(def.defaultCombo, isMac)}）`);
  };

  const handleResetAll = () => {
    updateSettings({ customKeybindings: {} });
    setRecordingId(null);
    setReservedWarning(null);
    setPendingConflict(null);
    showToast('已將全部快捷鍵還原為預設值');
  };

  const filteredDefs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SHORTCUT_DEFINITIONS.filter((def) => {
      if (categoryFilter !== 'all' && def.category !== categoryFilter) return false;
      if (!q) return true;
      const effective = getEffectiveShortcutCombo(def.id, customKeybindings);
      const disp = formatShortcutDisplay(effective, isMac).toLowerCase();
      return (
        def.label.toLowerCase().includes(q) ||
        def.description.toLowerCase().includes(q) ||
        effective.toLowerCase().includes(q) ||
        disp.includes(q)
      );
    });
  }, [query, categoryFilter, customKeybindings, isMac]);

  const groupedDefs = useMemo(() => {
    const categories: ShortcutCategory[] = ['editing', 'navigation', 'ink'];
    return categories
      .map((cat) => ({
        category: cat,
        title: SHORTCUT_CATEGORY_LABELS[cat],
        items: filteredDefs.filter((d) => d.category === cat),
      }))
      .filter((g) => g.items.length > 0);
  }, [filteredDefs]);

  const filteredFixed = useMemo(() => {
    if (categoryFilter !== 'all') return [];
    const q = query.trim().toLowerCase();
    if (!q) return FIXED_SHORTCUT_REFERENCE;
    return FIXED_SHORTCUT_REFERENCE.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.combo.toLowerCase().includes(q)
    );
  }, [query, categoryFilter]);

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
            <span className="text-xs font-bold">
              全部快捷鍵總表（點擊右側按鍵膠囊即可錄製新鍵位）
            </span>
            {customizedCount > 0 && (
              <span
                data-shortcuts-customized-count
                className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-bold text-indigo-500"
              >
                已自訂 {customizedCount} 項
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
              <span>全部還原預設</span>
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
              placeholder="搜尋功能名稱或按鍵（例如：塗鴉、Alt+O、翻轉、F5）"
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
                { id: 'all', label: `全部 (${SHORTCUT_DEFINITIONS.length})` },
                { id: 'editing', label: '節點編輯' },
                { id: 'navigation', label: '視圖面板' },
                { id: 'ink', label: '塗鴉模式' },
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
          • 支援實體鍵位跨平台比對（Windows <code>Ctrl</code> 自動對應 Mac <code>⌘</code>，並修復 Mac <code>⌥ Option</code> 組合鍵），設定會永久保存於 <code>~/.jotbrink/settings.json</code>。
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
                快捷鍵 <strong>{formatShortcutDisplay(pendingConflict.combo, isMac)}</strong> 與「
                {pendingConflict.conflicts.map((c) => c.label).join('、')}」衝突，是否覆蓋？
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
                確認覆蓋
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingConflict(null);
                  setRecordingId(null);
                }}
                className="rounded-md border border-slate-500/30 px-2 py-1 text-[11px] font-semibold hover:bg-slate-500/15"
              >
                取消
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
            <span className="text-[10px] font-medium opacity-60">{group.items.length} 項</span>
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
                      <span className="text-xs font-semibold">{def.label}</span>
                      {customized && (
                        <span className="rounded bg-indigo-500/15 px-1.5 py-0.2 text-[9.5px] font-bold text-indigo-500">
                          已自訂
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] opacity-60">{def.description}</div>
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
                      title="點擊後直接按下想設定的新快捷鍵（按 Esc 取消）"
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
                        ? '請按新按鍵…'
                        : formatShortcutDisplay(effectiveCombo, isMac)}
                    </button>

                    {customized && (
                      <button
                        type="button"
                        data-shortcut-reset-btn={def.id}
                        onClick={() => handleResetOne(def.id)}
                        title={`還原預設 (${formatShortcutDisplay(def.defaultCombo, isMac)})`}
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
          找不到符合「{query}」的快捷鍵項目
        </div>
      )}

      {/* Fixed / Reserved System Shortcuts Reference */}
      {filteredFixed.length > 0 && (
        <section className={`overflow-hidden rounded-xl border ${cardCls}`}>
          <div className="flex items-center justify-between border-b border-slate-500/15 px-3.5 py-2 text-xs font-bold">
            <span className="flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5 opacity-65" />
              <span>系統手勢與固定保留鍵（僅供查詢）</span>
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
