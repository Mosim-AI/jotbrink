import React, { useEffect, useRef, useState } from 'react';
import {
  getMediaKindLabelKey,
  getSortFieldLabelKey,
  getSourceLabelKey,
  getTaskStatusLabelKey,
  type WaterfallTranslator,
} from './i18n';
import type { MasonryColumnMode } from './masonryLayout';
import {
  PlatformGlyph,
  WATERFALL_PRIORITY_ITEMS,
  WATERFALL_SYMBOL_ITEMS,
} from './WaterfallCard';
import {
  countActiveFilters,
  DEFAULT_WATERFALL_SOURCES,
  NO_PRIORITY_VALUE,
  WATERFALL_SOURCE_KINDS,
  type WaterfallFacets,
  type WaterfallFilterState,
  type WaterfallMediaKind,
  type WaterfallScope,
  type WaterfallSortDirection,
  type WaterfallSortField,
  type WaterfallSourceKind,
  type WaterfallTaskStatus,
} from './waterfallEngine';

const SORT_FIELDS: readonly WaterfallSortField[] = [
  'publishedAt',
  'collectedAt',
  'priority',
  'taskStatus',
  'engagement',
  'canvasOrder',
] as const;

const TASK_STATUSES: readonly WaterfallTaskStatus[] = [
  'todo',
  'in-progress',
  'done',
  'none',
] as const;

const MEDIA_KINDS: readonly WaterfallMediaKind[] = [
  'photo',
  'video',
  'text-only',
  'quote',
] as const;

const COLUMN_OPTIONS: readonly MasonryColumnMode[] = ['auto', 1, 2, 3, 4, 5, 6] as const;

type WidePopoverKey = 'labels' | 'task' | 'priority' | 'markers' | 'media' | null;

export interface WaterfallFilterBarProps {
  filter: WaterfallFilterState;
  facets: WaterfallFacets;
  sortBy: WaterfallSortField;
  sortDir: WaterfallSortDirection;
  columnMode: MasonryColumnMode;
  autoColumnCount: number;
  compactCards: boolean;
  isNarrow: boolean;
  shownCount: number;
  totalCount: number;
  sheetCount: number;
  t: WaterfallTranslator;
  onChangeFilter: (updater: (prev: WaterfallFilterState) => WaterfallFilterState) => void;
  onResetFilters: () => void;
  onChangeSortBy: (field: WaterfallSortField) => void;
  onToggleSortDir: () => void;
  onChangeColumnMode: (mode: MasonryColumnMode) => void;
  onToggleCompact: () => void;
}

function toggleArrayValue<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

export const WaterfallFilterBar: React.FC<WaterfallFilterBarProps> = ({
  filter,
  facets,
  sortBy,
  sortDir,
  columnMode,
  autoColumnCount,
  compactCards,
  isNarrow,
  shownCount,
  totalCount,
  sheetCount,
  t,
  onChangeFilter,
  onResetFilters,
  onChangeSortBy,
  onToggleSortDir,
  onChangeColumnMode,
  onToggleCompact,
}) => {
  const [narrowPopoverOpen, setNarrowPopoverOpen] = useState(false);
  const [widePopover, setWidePopover] = useState<WidePopoverKey>(null);
  const barRef = useRef<HTMLDivElement | null>(null);

  const activeFilterCount = countActiveFilters(filter);
  const narrowBadgeCount = activeFilterCount + (filter.scope === 'workbook' ? 1 : 0);

  useEffect(() => {
    if (!narrowPopoverOpen && !widePopover) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setNarrowPopoverOpen(false);
        setWidePopover(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNarrowPopoverOpen(false);
        setWidePopover(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [narrowPopoverOpen, widePopover]);

  useEffect(() => {
    if (isNarrow) {
      setWidePopover(null);
    } else {
      setNarrowPopoverOpen(false);
    }
  }, [isNarrow]);

  const setScope = (scope: WaterfallScope) => {
    onChangeFilter((prev) => ({ ...prev, scope }));
  };

  const toggleSource = (source: WaterfallSourceKind, solo: boolean) => {
    onChangeFilter((prev) => {
      if (solo) {
        const isAlreadySolo = prev.sources.length === 1 && prev.sources[0] === source;
        return {
          ...prev,
          sources: isAlreadySolo ? [...DEFAULT_WATERFALL_SOURCES] : [source],
        };
      }
      return {
        ...prev,
        sources: toggleArrayValue(prev.sources, source),
      };
    });
  };

  const renderScopeToggle = () => (
    <div className="jb-wf-segmented" role="group" aria-label={t('scope.label')}>
      <button
        type="button"
        className={`jb-wf-segmented-btn${filter.scope === 'sheet' ? ' jb-wf-segmented-btn--active' : ''}`}
        aria-pressed={filter.scope === 'sheet'}
        onClick={() => setScope('sheet')}
      >
        {t('scope.sheet')}
      </button>
      <button
        type="button"
        className={`jb-wf-segmented-btn${filter.scope === 'workbook' ? ' jb-wf-segmented-btn--active' : ''}`}
        aria-pressed={filter.scope === 'workbook'}
        onClick={() => setScope('workbook')}
      >
        {t('scope.workbook')}
        {sheetCount > 1 ? ` (${sheetCount})` : ''}
      </button>
    </div>
  );

  const renderSourceChips = () => (
    <div className="jb-wf-chips-group" role="group" aria-label={t('source.group')}>
      {WATERFALL_SOURCE_KINDS.map((source) => {
        const active = filter.sources.includes(source);
        const count = facets.sourceCounts[source] ?? 0;
        return (
          <button
            key={source}
            type="button"
            className={`jb-wf-chip${active ? ' jb-wf-chip--active' : ''}${count === 0 && !active ? ' jb-wf-chip--muted' : ''}`}
            aria-pressed={active}
            title={t('source.soloHint')}
            onClick={(e) => toggleSource(source, e.altKey)}
            onDoubleClick={(e) => {
              e.preventDefault();
              toggleSource(source, true);
            }}
          >
            <PlatformGlyph source={source} size={12} />
            <span>{t(getSourceLabelKey(source))}</span>
            <span className="jb-wf-chip-badge">{count}</span>
          </button>
        );
      })}
    </div>
  );

  const renderLabelsPanelContent = () => (
    <div className="jb-wf-popover-section">
      <div className="jb-wf-popover-section-head">
        <span className="jb-wf-popover-label">{t('filter.labels')}</span>
        <div className="jb-wf-segmented">
          <button
            type="button"
            className={`jb-wf-segmented-btn${filter.labelMatchMode === 'or' ? ' jb-wf-segmented-btn--active' : ''}`}
            onClick={() => onChangeFilter((prev) => ({ ...prev, labelMatchMode: 'or' }))}
          >
            OR
          </button>
          <button
            type="button"
            className={`jb-wf-segmented-btn${filter.labelMatchMode === 'and' ? ' jb-wf-segmented-btn--active' : ''}`}
            onClick={() => onChangeFilter((prev) => ({ ...prev, labelMatchMode: 'and' }))}
          >
            AND
          </button>
        </div>
      </div>
      {facets.labels.length === 0 ? (
        <span style={{ fontSize: 11.5, color: 'var(--jb-wf-text-muted)' }}>
          {t('filter.labelsEmpty')}
        </span>
      ) : (
        <div className="jb-wf-chips-group">
          {facets.labels.map((entry) => {
            const active = filter.labels.includes(entry.label);
            return (
              <button
                key={entry.label}
                type="button"
                className={`jb-wf-chip${active ? ' jb-wf-chip--active' : ''}`}
                aria-pressed={active}
                onClick={() =>
                  onChangeFilter((prev) => ({
                    ...prev,
                    labels: toggleArrayValue(prev.labels, entry.label),
                  }))
                }
              >
                <span>#{entry.label}</span>
                <span className="jb-wf-chip-badge">{entry.count}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  const renderTaskPanelContent = () => (
    <div className="jb-wf-popover-section">
      <span className="jb-wf-popover-label">{t('filter.task')}</span>
      <div className="jb-wf-chips-group">
        {TASK_STATUSES.map((status) => {
          const active = filter.taskStatuses.includes(status);
          const count = facets.taskStatusCounts[status] ?? 0;
          return (
            <button
              key={status}
              type="button"
              className={`jb-wf-chip${active ? ' jb-wf-chip--active' : ''}`}
              aria-pressed={active}
              onClick={() =>
                onChangeFilter((prev) => ({
                  ...prev,
                  taskStatuses: toggleArrayValue(prev.taskStatuses, status),
                }))
              }
            >
              <span>{t(getTaskStatusLabelKey(status))}</span>
              <span className="jb-wf-chip-badge">{count}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderPriorityPanelContent = () => (
    <div className="jb-wf-popover-section">
      <span className="jb-wf-popover-label">{t('filter.priority')}</span>
      <div className="jb-wf-chips-group">
        {WATERFALL_PRIORITY_ITEMS.map((p) => {
          const active = filter.priorities.includes(p.value);
          const count = facets.priorityCounts[p.value] ?? 0;
          return (
            <button
              key={p.value}
              type="button"
              className={`jb-wf-chip${active ? ' jb-wf-chip--active' : ''}`}
              aria-pressed={active}
              onClick={() =>
                onChangeFilter((prev) => ({
                  ...prev,
                  priorities: toggleArrayValue(prev.priorities, p.value),
                }))
              }
            >
              <span
                className="jb-wf-priority-badge"
                style={{ backgroundColor: p.bgColor, height: 16, fontSize: 10, padding: '0 4px' }}
              >
                {p.badge}
              </span>
              <span className="jb-wf-chip-badge">{count}</span>
            </button>
          );
        })}
        <button
          type="button"
          className={`jb-wf-chip${filter.priorities.includes(NO_PRIORITY_VALUE) ? ' jb-wf-chip--active' : ''}`}
          aria-pressed={filter.priorities.includes(NO_PRIORITY_VALUE)}
          onClick={() =>
            onChangeFilter((prev) => ({
              ...prev,
              priorities: toggleArrayValue(prev.priorities, NO_PRIORITY_VALUE),
            }))
          }
        >
          <span>{t('filter.priorityUnset')}</span>
          <span className="jb-wf-chip-badge">{facets.priorityCounts[NO_PRIORITY_VALUE] ?? 0}</span>
        </button>
      </div>
    </div>
  );

  const renderMarkersPanelContent = () => (
    <div className="jb-wf-popover-section">
      <span className="jb-wf-popover-label">{t('filter.markers')}</span>
      <div className="jb-wf-chips-group">
        {WATERFALL_SYMBOL_ITEMS.map((sym) => {
          const active = filter.symbolMarkers.includes(sym.id);
          const count = facets.symbolMarkerCounts[sym.id] ?? 0;
          return (
            <button
              key={sym.id}
              type="button"
              className={`jb-wf-chip${active ? ' jb-wf-chip--active' : ''}`}
              aria-pressed={active}
              title={t(sym.labelKey)}
              onClick={() =>
                onChangeFilter((prev) => ({
                  ...prev,
                  symbolMarkers: toggleArrayValue(prev.symbolMarkers, sym.id),
                }))
              }
            >
              <span>{sym.glyph}</span>
              <span className="jb-wf-chip-badge">{count}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderMediaPanelContent = () => (
    <div className="jb-wf-popover-section">
      <span className="jb-wf-popover-label">{t('filter.media')}</span>
      <div className="jb-wf-chips-group">
        {MEDIA_KINDS.map((kind) => {
          const active = filter.mediaKinds.includes(kind);
          const count = facets.mediaKindCounts[kind] ?? 0;
          return (
            <button
              key={kind}
              type="button"
              className={`jb-wf-chip${active ? ' jb-wf-chip--active' : ''}`}
              aria-pressed={active}
              onClick={() =>
                onChangeFilter((prev) => ({
                  ...prev,
                  mediaKinds: toggleArrayValue(prev.mediaKinds, kind),
                }))
              }
            >
              <span>{t(getMediaKindLabelKey(kind))}</span>
              <span className="jb-wf-chip-badge">{count}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderColumnSelect = () => (
    <select
      className="jb-wf-select"
      aria-label={t('columns.label')}
      title={t('columns.label')}
      value={String(columnMode)}
      onChange={(e) => {
        const val = e.target.value;
        onChangeColumnMode(val === 'auto' ? 'auto' : (Number(val) as MasonryColumnMode));
      }}
    >
      {COLUMN_OPTIONS.map((opt) => (
        <option key={String(opt)} value={String(opt)}>
          {opt === 'auto'
            ? t('columns.auto', { count: autoColumnCount })
            : t('columns.fixed', { count: opt })}
        </option>
      ))}
    </select>
  );

  const renderSortControls = (compact: boolean) => (
    <>
      <select
        className={`jb-wf-select${compact ? ' jb-wf-select--compact' : ''}`}
        aria-label={t('sort.label')}
        value={sortBy}
        onChange={(e) => onChangeSortBy(e.target.value as WaterfallSortField)}
      >
        {SORT_FIELDS.map((field) => (
          <option key={field} value={field}>
            {t(getSortFieldLabelKey(field))}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="jb-wf-icon-btn"
        title={sortDir === 'asc' ? t('sort.dirAsc') : t('sort.dirDesc')}
        aria-label={sortDir === 'asc' ? t('sort.dirAsc') : t('sort.dirDesc')}
        onClick={onToggleSortDir}
      >
        {sortDir === 'asc' ? (
          <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m3 8 4-4 4 4" />
            <path d="M7 4v16" />
            <path d="M11 12h4" />
            <path d="M11 16h7" />
            <path d="M11 20h10" />
          </svg>
        ) : (
          <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m3 16 4 4 4-4" />
            <path d="M7 20V4" />
            <path d="M11 4h10" />
            <path d="M11 8h7" />
            <path d="M11 12h4" />
          </svg>
        )}
      </button>
    </>
  );

  const renderSearchBox = (compact: boolean) => (
    <div className="jb-wf-search-wrap">
      <svg
        className="jb-wf-search-icon"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="11" cy="11" r="8" />
        <path d="m21 21-4.3-4.3" />
      </svg>
      <input
        type="text"
        className="jb-wf-search-input"
        value={filter.query}
        placeholder={compact ? t('search.placeholderShort') : t('search.placeholder')}
        onChange={(e) => {
          const query = e.target.value;
          onChangeFilter((prev) => ({ ...prev, query }));
        }}
      />
      {filter.query && (
        <button
          type="button"
          className="jb-wf-search-clear"
          aria-label={t('search.clear')}
          title={t('search.clear')}
          onClick={() => onChangeFilter((prev) => ({ ...prev, query: '' }))}
        >
          ×
        </button>
      )}
    </div>
  );

  // Narrow mode (< 680px): single compact row + scrollable Filter Popover
  if (isNarrow) {
    return (
      <div
        ref={barRef}
        className="jb-wf-filterbar jb-wf-filterbar--narrow"
        data-waterfall-filterbar="narrow"
      >
        <div className="jb-wf-filterbar-row jb-wf-filterbar-row--nowrap">
          {renderSearchBox(true)}
          {renderSortControls(true)}
          <button
            type="button"
            className={`jb-wf-icon-btn${narrowPopoverOpen || narrowBadgeCount > 0 ? ' jb-wf-icon-btn--active' : ''}`}
            aria-expanded={narrowPopoverOpen}
            aria-haspopup="dialog"
            data-waterfall-narrow-filter-trigger="true"
            onClick={() => setNarrowPopoverOpen((open) => !open)}
          >
            <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
            </svg>
            {narrowBadgeCount > 0 && <span className="jb-wf-badge-dot">{narrowBadgeCount}</span>}
          </button>
        </div>

        {narrowPopoverOpen && (
          <div
            className="jb-wf-popover--narrow-full"
            role="dialog"
            aria-label={t('filter.title')}
            data-waterfall-narrow-popover="true"
          >
            <div className="jb-wf-popover-header">
              <span className="jb-wf-popover-title">
                {t('filter.title')} · {t('filter.countSummary', { shown: shownCount, total: totalCount })}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    className="jb-wf-clear-link"
                    onClick={onResetFilters}
                  >
                    {t('filter.clearAll')}
                  </button>
                )}
                <button
                  type="button"
                  className="jb-wf-mini-icon-link"
                  aria-label={t('filter.close')}
                  onClick={() => setNarrowPopoverOpen(false)}
                >
                  ×
                </button>
              </div>
            </div>

            <div className="jb-wf-popover-section">
              <span className="jb-wf-popover-label">{t('scope.label')}</span>
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                {renderScopeToggle()}
                {renderColumnSelect()}
              </div>
            </div>

            <div className="jb-wf-popover-section">
              <div className="jb-wf-popover-section-head">
                <span className="jb-wf-popover-label">{t('source.group')}</span>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button
                    type="button"
                    className="jb-wf-clear-link"
                    onClick={() =>
                      onChangeFilter((prev) => ({
                        ...prev,
                        sources: [...DEFAULT_WATERFALL_SOURCES],
                      }))
                    }
                  >
                    {t('source.presetVisual')}
                  </button>
                  <button
                    type="button"
                    className="jb-wf-clear-link"
                    onClick={() =>
                      onChangeFilter((prev) => ({
                        ...prev,
                        sources: [...WATERFALL_SOURCE_KINDS],
                      }))
                    }
                  >
                    {t('source.presetAll')}
                  </button>
                </div>
              </div>
              {renderSourceChips()}
            </div>

            {renderTaskPanelContent()}
            {renderPriorityPanelContent()}
            {renderMarkersPanelContent()}
            {renderMediaPanelContent()}
            {renderLabelsPanelContent()}
          </div>
        )}
      </div>
    );
  }

  // Wide mode (>= 680px): clean 2-row filter bar
  return (
    <div ref={barRef} className="jb-wf-filterbar" data-waterfall-filterbar="wide">
      {/* Row 1: Scope, Search, Sort, Columns, Density, Count */}
      <div className="jb-wf-filterbar-row">
        {renderScopeToggle()}
        {renderSearchBox(false)}
        {renderSortControls(false)}
        {renderColumnSelect()}
        <button
          type="button"
          className={`jb-wf-icon-btn${compactCards ? ' jb-wf-icon-btn--active' : ''}`}
          title={compactCards ? t('density.compact') : t('density.comfortable')}
          aria-label={compactCards ? t('density.compact') : t('density.comfortable')}
          aria-pressed={compactCards}
          onClick={onToggleCompact}
        >
          <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="7" height="7" rx="1.5" />
            <rect x="14" y="4" width="7" height="7" rx="1.5" />
            <rect x="3" y="14" width="7" height="6" rx="1.5" />
            <rect x="14" y="14" width="7" height="6" rx="1.5" />
          </svg>
        </button>
        <span className="jb-wf-count-pill">
          {t('filter.countSummary', { shown: shownCount, total: totalCount })}
        </span>
      </div>

      {/* Row 2: Platform Source Chips (with live counts) + Facet Popovers + Clear */}
      <div className="jb-wf-filterbar-row">
        {renderSourceChips()}
        <span className="jb-wf-divider-v" aria-hidden="true" />

        {/* Labels Popover */}
        <div className="jb-wf-popover-anchor">
          <button
            type="button"
            className={`jb-wf-chip${filter.labels.length > 0 || widePopover === 'labels' ? ' jb-wf-chip--active' : ''}`}
            aria-expanded={widePopover === 'labels'}
            onClick={() => setWidePopover((p) => (p === 'labels' ? null : 'labels'))}
          >
            <span>#{t('filter.labels')}</span>
            {filter.labels.length > 0 && (
              <span className="jb-wf-chip-badge">{filter.labels.length}</span>
            )}
          </button>
          {widePopover === 'labels' && (
            <div className="jb-wf-popover">{renderLabelsPanelContent()}</div>
          )}
        </div>

        {/* Task Status Popover */}
        <div className="jb-wf-popover-anchor">
          <button
            type="button"
            className={`jb-wf-chip${filter.taskStatuses.length > 0 || widePopover === 'task' ? ' jb-wf-chip--active' : ''}`}
            aria-expanded={widePopover === 'task'}
            onClick={() => setWidePopover((p) => (p === 'task' ? null : 'task'))}
          >
            <span>{t('filter.task')}</span>
            {filter.taskStatuses.length > 0 && (
              <span className="jb-wf-chip-badge">{filter.taskStatuses.length}</span>
            )}
          </button>
          {widePopover === 'task' && (
            <div className="jb-wf-popover">{renderTaskPanelContent()}</div>
          )}
        </div>

        {/* Priority Popover */}
        <div className="jb-wf-popover-anchor">
          <button
            type="button"
            className={`jb-wf-chip${filter.priorities.length > 0 || widePopover === 'priority' ? ' jb-wf-chip--active' : ''}`}
            aria-expanded={widePopover === 'priority'}
            onClick={() => setWidePopover((p) => (p === 'priority' ? null : 'priority'))}
          >
            <span>{t('filter.priority')}</span>
            {filter.priorities.length > 0 && (
              <span className="jb-wf-chip-badge">{filter.priorities.length}</span>
            )}
          </button>
          {widePopover === 'priority' && (
            <div className="jb-wf-popover">{renderPriorityPanelContent()}</div>
          )}
        </div>

        {/* Symbol Markers Popover */}
        <div className="jb-wf-popover-anchor">
          <button
            type="button"
            className={`jb-wf-chip${filter.symbolMarkers.length > 0 || widePopover === 'markers' ? ' jb-wf-chip--active' : ''}`}
            aria-expanded={widePopover === 'markers'}
            onClick={() => setWidePopover((p) => (p === 'markers' ? null : 'markers'))}
          >
            <span>★ {t('filter.markers')}</span>
            {filter.symbolMarkers.length > 0 && (
              <span className="jb-wf-chip-badge">{filter.symbolMarkers.length}</span>
            )}
          </button>
          {widePopover === 'markers' && (
            <div className="jb-wf-popover jb-wf-popover--right">{renderMarkersPanelContent()}</div>
          )}
        </div>

        {/* Media Kind Popover */}
        <div className="jb-wf-popover-anchor">
          <button
            type="button"
            className={`jb-wf-chip${filter.mediaKinds.length > 0 || widePopover === 'media' ? ' jb-wf-chip--active' : ''}`}
            aria-expanded={widePopover === 'media'}
            onClick={() => setWidePopover((p) => (p === 'media' ? null : 'media'))}
          >
            <span>{t('filter.media')}</span>
            {filter.mediaKinds.length > 0 && (
              <span className="jb-wf-chip-badge">{filter.mediaKinds.length}</span>
            )}
          </button>
          {widePopover === 'media' && (
            <div className="jb-wf-popover jb-wf-popover--right">{renderMediaPanelContent()}</div>
          )}
        </div>

        {activeFilterCount > 0 && (
          <button type="button" className="jb-wf-clear-link" onClick={onResetFilters}>
            {t('filter.clearAll')}
          </button>
        )}
      </div>
    </div>
  );
};
