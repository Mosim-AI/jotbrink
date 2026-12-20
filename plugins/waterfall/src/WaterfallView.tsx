import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  PluginTopicRef,
  PluginWorkspaceViewContext,
  TaskStatus,
} from '../../../src/core/plugins/sdkTypes';
import { createWaterfallTranslator } from './i18n';
import {
  distributeToMasonryColumns,
  estimateWaterfallCardHeight,
  isNarrowFilterBar,
  MASONRY_BREAKPOINTS,
  resolveAutoColumnCount,
  resolveColumnCount,
  type MasonryColumnMode,
} from './masonryLayout';
import {
  WaterfallCard,
  WATERFALL_PRIORITY_ITEMS,
  WATERFALL_SYMBOL_ITEMS,
} from './WaterfallCard';
import { WaterfallFilterBar } from './WaterfallFilterBar';
import {
  collectAvailableFacets,
  collectWaterfallItems,
  createDefaultWaterfallFilter,
  DEFAULT_WATERFALL_SOURCES,
  detectWaterfallSource,
  filterWaterfallItems,
  sortWaterfallItems,
  WATERFALL_SOURCE_KINDS,
  type WaterfallFilterState,
  type WaterfallItem,
  type WaterfallScope,
  type WaterfallSortDirection,
  type WaterfallSortField,
  type WaterfallSourceKind,
} from './waterfallEngine';

const URL_EXTRACT_REGEX = /https?:\/\/[^\s<>"'`)\]]+/gi;

const VALID_SORT_FIELDS = new Set<WaterfallSortField>([
  'publishedAt',
  'collectedAt',
  'priority',
  'taskStatus',
  'engagement',
  'canvasOrder',
]);

function parseColumnModeSetting(raw: unknown): MasonryColumnMode {
  if (raw === 'auto') return 'auto';
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= 6) {
    return raw as MasonryColumnMode;
  }
  if (typeof raw === 'string' && /^[1-6]$/.test(raw.trim())) {
    return Number(raw.trim()) as MasonryColumnMode;
  }
  return 'auto';
}

function parseScopeSetting(raw: unknown): WaterfallScope {
  return raw === 'workbook' ? 'workbook' : 'sheet';
}

function parseSortFieldSetting(raw: unknown): WaterfallSortField {
  if (typeof raw === 'string' && VALID_SORT_FIELDS.has(raw as WaterfallSortField)) {
    return raw as WaterfallSortField;
  }
  return 'publishedAt';
}

function extractHttpUrlsFromText(text: string): string[] {
  const matches = text.match(URL_EXTRACT_REGEX);
  if (!matches) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of matches) {
    const cleaned = raw.replace(/[.,;:!?]+$/, '').trim();
    if (!cleaned || seen.has(cleaned)) continue;
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        seen.add(cleaned);
        out.push(cleaned);
      }
    } catch {
      // ignore malformed URLs
    }
  }
  return out;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"]'));
}

export interface WaterfallViewProps {
  ctx: PluginWorkspaceViewContext;
}

export const WaterfallView: React.FC<WaterfallViewProps> = ({ ctx }) => {
  const { hostApi, workbook, sheet, isDark, locale: rawLocale, settings, isActivePane } = ctx;
  const { locale, t } = useMemo(() => createWaterfallTranslator(rawLocale), [rawLocale]);

  const initialSources = useMemo<WaterfallSourceKind[]>(
    () =>
      settings.includeWebByDefault === true
        ? [...WATERFALL_SOURCE_KINDS]
        : [...DEFAULT_WATERFALL_SOURCES],
    [settings.includeWebByDefault]
  );

  const [filter, setFilter] = useState<WaterfallFilterState>(() =>
    createDefaultWaterfallFilter({
      scope: parseScopeSetting(settings.defaultScope),
      sources:
        settings.includeWebByDefault === true
          ? [...WATERFALL_SOURCE_KINDS]
          : [...DEFAULT_WATERFALL_SOURCES],
    })
  );
  const [sortBy, setSortBy] = useState<WaterfallSortField>(() =>
    parseSortFieldSetting(settings.defaultSortBy)
  );
  const [sortDir, setSortDir] = useState<WaterfallSortDirection>('desc');
  const [columnMode, setColumnMode] = useState<MasonryColumnMode>(() =>
    parseColumnModeSetting(settings.defaultColumnMode)
  );
  const [compactCards, setCompactCards] = useState<boolean>(() => Boolean(settings.compactCards));
  const [containerWidth, setContainerWidth] = useState<number>(920);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [batchLabelInput, setBatchLabelInput] = useState('');
  const [flashTopicId, setFlashTopicId] = useState<string | null>(null);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const prevSettingsRef = useRef(settings);

  // Sync live settings changes from SettingsModal without clobbering unrelated local UI state
  useEffect(() => {
    const prev = prevSettingsRef.current;
    if (prev === settings) return;
    prevSettingsRef.current = settings;

    if (prev.defaultColumnMode !== settings.defaultColumnMode) {
      setColumnMode(parseColumnModeSetting(settings.defaultColumnMode));
    }
    if (prev.defaultScope !== settings.defaultScope) {
      setFilter((f) => ({ ...f, scope: parseScopeSetting(settings.defaultScope) }));
    }
    if (prev.defaultSortBy !== settings.defaultSortBy) {
      setSortBy(parseSortFieldSetting(settings.defaultSortBy));
    }
    if (prev.compactCards !== settings.compactCards) {
      setCompactCards(Boolean(settings.compactCards));
    }
    if (prev.includeWebByDefault !== settings.includeWebByDefault) {
      setFilter((f) => {
        if (settings.includeWebByDefault === true) {
          return f.sources.includes('web') ? f : { ...f, sources: [...f.sources, 'web'] };
        }
        return { ...f, sources: f.sources.filter((s) => s !== 'web') };
      });
    }
  }, [settings]);

  // Container-width driven responsive layout via ResizeObserver (never window.innerWidth)
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    const updateWidth = (nextWidth: number) => {
      if (typeof nextWidth === 'number' && Number.isFinite(nextWidth) && nextWidth > 0) {
        setContainerWidth((prev) => (Math.abs(prev - nextWidth) >= 2 ? nextWidth : prev));
      }
    };

    updateWidth(el.getBoundingClientRect().width);

    if (typeof ResizeObserver === 'undefined') {
      return;
    }

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        updateWidth(entry.contentRect.width);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const showEngagementMetrics = settings.showEngagementMetrics !== false;
  const narrowFilterBar = isNarrowFilterBar(containerWidth);
  const isSingleColNarrow = containerWidth < MASONRY_BREAKPOINTS.col2MinWidth;
  const autoColumnCount = resolveAutoColumnCount(containerWidth);
  const effectiveColumnCount = resolveColumnCount(containerWidth, columnMode);

  // Data pipeline: collect -> facets -> 7D filter -> 6D sort -> shortest-column masonry
  const allItems = useMemo(
    () => collectWaterfallItems(workbook, filter.scope, sheet.id),
    [workbook, filter.scope, sheet.id]
  );

  const facets = useMemo(() => collectAvailableFacets(allItems), [allItems]);

  const filteredItems = useMemo(
    () => filterWaterfallItems(allItems, filter),
    [allItems, filter]
  );

  const sortedItems = useMemo(
    () => sortWaterfallItems(filteredItems, sortBy, sortDir),
    [filteredItems, sortBy, sortDir]
  );

  const estimatedColumnWidth = useMemo(() => {
    const horizontalPad = isSingleColNarrow ? 20 : 28;
    const gap = compactCards ? 10 : 12;
    const usable = Math.max(220, containerWidth - horizontalPad - gap * (effectiveColumnCount - 1));
    return Math.floor(usable / effectiveColumnCount);
  }, [containerWidth, effectiveColumnCount, compactCards, isSingleColNarrow]);

  const masonryColumns = useMemo(
    () =>
      distributeToMasonryColumns(
        sortedItems,
        effectiveColumnCount,
        (item) =>
          estimateWaterfallCardHeight(item, {
            compact: compactCards,
            columnWidth: estimatedColumnWidth,
          }),
        { gap: compactCards ? 10 : 12 }
      ),
    [sortedItems, effectiveColumnCount, compactCards, estimatedColumnWidth]
  );

  // Keep selectedKeys pruned against current visible/available items
  const itemByKey = useMemo(() => {
    const map = new Map<string, WaterfallItem>();
    for (const item of allItems) {
      map.set(item.key, item);
    }
    return map;
  }, [allItems]);

  useEffect(() => {
    setSelectedKeys((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      for (const k of prev) {
        if (itemByKey.has(k)) {
          next.add(k);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [itemByKey]);

  // Scroll to and highlight newly pasted topic card
  useEffect(() => {
    if (!flashTopicId) return;
    const rootEl = rootRef.current;
    if (rootEl) {
      const target = rootEl.querySelector<HTMLElement>(
        `[data-waterfall-topic-id="${CSS.escape(flashTopicId)}"]`
      );
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
    const timer = window.setTimeout(() => {
      setFlashTopicId((curr) => (curr === flashTopicId ? null : curr));
    }, 2400);
    return () => window.clearTimeout(timer);
  }, [flashTopicId, sortedItems]);

  const handlePasteUrls = useCallback(
    (clipboardText: string): boolean => {
      const urls = extractHttpUrlsFromText(clipboardText);
      if (urls.length === 0) return false;

      const createdIds = hostApi.addLinkTopics(urls, { sheetId: sheet.id });
      if (createdIds.length === 0) return false;

      // Ensure pasted URL source platform is visible so user sees the newly created card immediately
      const pastedSources = new Set<WaterfallSourceKind>();
      for (const url of urls) {
        const detected = detectWaterfallSource({
          id: '__paste__',
          title: '',
          parentId: null,
          childrenIds: [],
          link: { url },
        });
        if (detected) pastedSources.add(detected);
      }

      if (pastedSources.size > 0) {
        setFilter((prev) => {
          const missing = [...pastedSources].filter((s) => !prev.sources.includes(s));
          if (missing.length === 0) return prev;
          return { ...prev, sources: [...prev.sources, ...missing] };
        });
      }

      setFlashTopicId(createdIds[0]);
      hostApi.showToast(t('paste.addedToast', { count: createdIds.length }));
      return true;
    },
    [hostApi, sheet.id, t]
  );

  // Global Ctrl+V listener while this waterfall pane is active (ignores text inputs)
  useEffect(() => {
    if (!isActivePane) return;
    const onWindowPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented) return;
      if (isEditableElement(e.target)) return;
      const text = e.clipboardData?.getData('text/plain') ?? '';
      if (!text.trim()) return;
      if (handlePasteUrls(text)) {
        e.preventDefault();
      }
    };
    window.addEventListener('paste', onWindowPaste);
    return () => window.removeEventListener('paste', onWindowPaste);
  }, [isActivePane, handlePasteUrls]);

  const handleContainerPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (isEditableElement(e.target)) return;
    const text = e.clipboardData?.getData('text/plain') ?? '';
    if (!text.trim()) return;
    if (handlePasteUrls(text)) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const handleResetFilters = useCallback(() => {
    setFilter((prev) =>
      createDefaultWaterfallFilter({
        scope: prev.scope,
        sources: [...initialSources],
      })
    );
  }, [initialSources]);

  const handleToggleSelect = useCallback((itemKey: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(itemKey)) {
        next.delete(itemKey);
      } else {
        next.add(itemKey);
      }
      return next;
    });
  }, []);

  const handleCardClick = useCallback(
    (item: WaterfallItem) => {
      ctx.requestActivatePane(item.topicId);
      hostApi.selectTopic(item.topicId, item.sheetId);
    },
    [ctx, hostApi]
  );

  const selectedTargets = useMemo<PluginTopicRef[]>(() => {
    const refs: PluginTopicRef[] = [];
    for (const key of selectedKeys) {
      const item = itemByKey.get(key);
      if (item) {
        refs.push({ sheetId: item.sheetId, topicId: item.topicId });
      }
    }
    return refs;
  }, [selectedKeys, itemByKey]);

  const handleBatchAddLabel = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = batchLabelInput.trim().replace(/^#/, '');
    if (!cleaned || selectedTargets.length === 0) return;
    const count = hostApi.batchUpdateTopics(selectedTargets, { addLabels: [cleaned] });
    setBatchLabelInput('');
    if (count > 0) {
      hostApi.showToast(t('batch.updatedToast', { count }));
    }
  };

  const handleBatchPriorityChange = (rawValue: string) => {
    if (!rawValue || selectedTargets.length === 0) return;
    const priority = rawValue === 'clear' ? null : Number(rawValue);
    const count = hostApi.batchUpdateTopics(selectedTargets, { priority });
    if (count > 0) {
      hostApi.showToast(t('batch.updatedToast', { count }));
    }
  };

  const handleBatchTaskChange = (rawValue: string) => {
    if (!rawValue || selectedTargets.length === 0) return;
    const count = hostApi.batchUpdateTopics(selectedTargets, {
      taskStatus: rawValue as TaskStatus,
    });
    if (count > 0) {
      hostApi.showToast(t('batch.updatedToast', { count }));
    }
  };

  const handleBatchMarkerToggle = (markerId: string) => {
    if (!markerId || selectedTargets.length === 0) return;
    const count = hostApi.batchUpdateTopics(selectedTargets, {
      toggleMarkers: [markerId],
    });
    if (count > 0) {
      hostApi.showToast(t('batch.updatedToast', { count }));
    }
  };

  const hiddenWebCount =
    !filter.sources.includes('web') ? facets.sourceCounts.web : 0;

  return (
    <div
      ref={rootRef}
      tabIndex={0}
      className="jb-wf-root"
      data-theme={isDark ? 'dark' : 'light'}
      data-narrow={isSingleColNarrow ? 'true' : 'false'}
      data-compact={compactCards ? 'true' : 'false'}
      data-columns={effectiveColumnCount}
      onMouseDown={() => ctx.requestActivatePane()}
      onPaste={handleContainerPaste}
    >
      <WaterfallFilterBar
        filter={filter}
        facets={facets}
        sortBy={sortBy}
        sortDir={sortDir}
        columnMode={columnMode}
        autoColumnCount={autoColumnCount}
        compactCards={compactCards}
        isNarrow={narrowFilterBar}
        shownCount={sortedItems.length}
        totalCount={allItems.length}
        sheetCount={workbook.sheets.length}
        t={t}
        onChangeFilter={setFilter}
        onResetFilters={handleResetFilters}
        onChangeSortBy={setSortBy}
        onToggleSortDir={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
        onChangeColumnMode={setColumnMode}
        onToggleCompact={() => setCompactCards((c) => !c)}
      />

      <div
        className={`jb-wf-scroll${selectedTargets.length > 0 ? ' jb-wf-scroll--with-batch' : ''}`}
      >
        {allItems.length === 0 ? (
          <div className="jb-wf-empty" data-waterfall-empty="scope">
            <div className="jb-wf-empty-icon" aria-hidden="true">
              <svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="7" height="9" rx="2" />
                <rect x="14" y="3" width="7" height="5" rx="2" />
                <rect x="14" y="12" width="7" height="9" rx="2" />
                <rect x="3" y="16" width="7" height="5" rx="2" />
              </svg>
            </div>
            <h3 className="jb-wf-empty-title">{t('empty.noItemsTitle')}</h3>
            <p className="jb-wf-empty-desc">{t('empty.noItemsDesc')}</p>
            {filter.scope === 'sheet' && workbook.sheets.length > 1 && (
              <div className="jb-wf-empty-actions">
                <button
                  type="button"
                  className="jb-wf-btn jb-wf-btn--primary"
                  onClick={() => setFilter((prev) => ({ ...prev, scope: 'workbook' }))}
                >
                  {t('empty.switchToWorkbook')}
                </button>
              </div>
            )}
          </div>
        ) : sortedItems.length === 0 ? (
          <div className="jb-wf-empty" data-waterfall-empty="filtered">
            <div className="jb-wf-empty-icon" aria-hidden="true">
              <svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
              </svg>
            </div>
            <h3 className="jb-wf-empty-title">{t('empty.noMatchesTitle')}</h3>
            <p className="jb-wf-empty-desc">{t('empty.noMatchesDesc')}</p>
            <div className="jb-wf-empty-actions">
              <button
                type="button"
                className="jb-wf-btn jb-wf-btn--primary"
                onClick={handleResetFilters}
              >
                {t('filter.clearAll')}
              </button>
              {hiddenWebCount > 0 && (
                <button
                  type="button"
                  className="jb-wf-btn"
                  onClick={() =>
                    setFilter((prev) => ({
                      ...prev,
                      sources: prev.sources.includes('web')
                        ? prev.sources
                        : [...prev.sources, 'web'],
                    }))
                  }
                >
                  {t('empty.enableWeb', { count: hiddenWebCount })}
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            <div
              className="jb-wf-masonry"
              data-waterfall-masonry="true"
              data-column-count={effectiveColumnCount}
            >
              {masonryColumns.map((colItems, colIdx) => (
                <div key={`col-${colIdx}`} className="jb-wf-column">
                  {colItems.map((item) => (
                    <WaterfallCard
                      key={item.key}
                      item={item}
                      hostApi={hostApi}
                      locale={locale}
                      t={t}
                      showSheetBadge={filter.scope === 'workbook'}
                      showEngagementMetrics={showEngagementMetrics}
                      isSelected={selectedKeys.has(item.key)}
                      isFocused={ctx.selectedTopicId === item.topicId}
                      isFlashing={flashTopicId === item.topicId}
                      onToggleSelect={handleToggleSelect}
                      onCardClick={handleCardClick}
                    />
                  ))}
                </div>
              ))}
            </div>
            <div className="jb-wf-paste-footer">{t('paste.hint')}</div>
          </>
        )}
      </div>

      {/* Multi-Select Floating Batch Toolbar */}
      {selectedTargets.length > 0 && (
        <div className="jb-wf-batch-bar" role="region" data-waterfall-batch-bar="true">
          <span className="jb-wf-batch-count">
            {t('batch.selectedCount', { count: selectedTargets.length })}
          </span>

          <button
            type="button"
            className="jb-wf-clear-link"
            onClick={() => setSelectedKeys(new Set(sortedItems.map((i) => i.key)))}
          >
            {t('batch.selectAll')}
          </button>

          <button
            type="button"
            className="jb-wf-clear-link"
            onClick={() => setSelectedKeys(new Set())}
          >
            {t('batch.clear')}
          </button>

          <form className="jb-wf-batch-form" onSubmit={handleBatchAddLabel}>
            <input
              type="text"
              className="jb-wf-inline-input"
              placeholder={t('batch.addLabelPlaceholder')}
              value={batchLabelInput}
              onChange={(e) => setBatchLabelInput(e.target.value)}
            />
            <button type="submit" className="jb-wf-inline-btn jb-wf-inline-btn--primary">
              {t('batch.apply')}
            </button>
          </form>

          <select
            className="jb-wf-select"
            value=""
            aria-label={t('batch.priorityPlaceholder')}
            onChange={(e) => handleBatchPriorityChange(e.target.value)}
          >
            <option value="">{t('batch.priorityPlaceholder')}</option>
            {WATERFALL_PRIORITY_ITEMS.map((p) => (
              <option key={p.value} value={String(p.value)}>
                {p.badge}
              </option>
            ))}
            <option value="clear">{t('card.clearPriority')}</option>
          </select>

          <select
            className="jb-wf-select"
            value=""
            aria-label={t('batch.taskPlaceholder')}
            onChange={(e) => handleBatchTaskChange(e.target.value)}
          >
            <option value="">{t('batch.taskPlaceholder')}</option>
            <option value="todo">{t('task.todo')}</option>
            <option value="in-progress">{t('task.in-progress')}</option>
            <option value="done">{t('task.done')}</option>
            <option value="none">{t('task.none')}</option>
          </select>

          <select
            className="jb-wf-select"
            value=""
            aria-label={t('batch.markerPlaceholder')}
            onChange={(e) => handleBatchMarkerToggle(e.target.value)}
          >
            <option value="">{t('batch.markerPlaceholder')}</option>
            {WATERFALL_SYMBOL_ITEMS.map((sym) => (
              <option key={sym.id} value={sym.id}>
                {sym.glyph} {t(sym.labelKey)}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
};
