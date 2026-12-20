import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  Bold,
  Braces,
  Check,
  CheckSquare,
  ChevronRight,
  Columns2,
  Focus,
  GitFork,
  GripVertical,
  ImagePlus,
  Italic,
  Layers,
  Link2,
  Maximize2,
  MessageSquarePlus,
  Palette,
  PenTool,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Sparkles,
  SquareDashed,
  StickyNote,
  Tag,
  Trash2,
  Unlink2,
  X,
} from 'lucide-react';
import {
  resolveLocalizedExtensionText,
  toPluginViewMode,
  useInspectorSectionExtensions,
  useWorkspaceViewExtensions,
  type InspectorSectionContext,
} from '../../core/extensions';
import { PluginIcon } from '../Plugins/PluginWorkspaceHost';
import { compressImageFileToAttachment } from '../../core/imageUtils';
import { getLinkDisplayModeMeta } from '../../core/linkDisplay';
import {
  computeDescendantTaskRollup,
  getMarkerLabel,
  getTaskStatusMeta,
  NODE_FILL_SWATCHES,
  NODE_TEXT_SWATCHES,
  PRIORITY_MARKERS,
  SYMBOL_MARKERS,
} from '../../core/markers';
import { getThemeDisplayName } from '../../core/themes';
import {
  collectWorkbookLabelStats,
  getActiveSheet,
  isFloatingRoot,
  isLogicStructure,
  resolveLogicBranchOwnerId,
} from '../../core/treeOps';
import type {
  LinkDisplayMode,
  TaskStatus,
  ThumbnailSize,
  TopicShape,
  TweetCardWidth,
} from '../../core/types';
import {
  clearPersistedOrder,
  DEFAULT_INSPECTOR_SHEET_ORDER,
  DEFAULT_INSPECTOR_TOPIC_ORDER,
  isOrderEqual,
  loadPersistedOrder,
  reorderArrayByIds,
  resolveDragDropPosition,
  savePersistedOrder,
  UI_ORDER_CHANGED_EVENT,
  type DropInsertPosition,
  type InspectorSheetSectionId,
  type InspectorTopicSectionId,
} from '../../core/uiReorder';
import { useI18n } from '../../i18n';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useAllThemes, useUiChromeTheme } from '../../store/useTheme';
import { useWorkbookStore } from '../../store/useWorkbookStore';

interface InspectorPanelProps {
  onOpenCustomTheme?: (editThemeId?: string | null) => void;
  onOpenSettings?: () => void;
}

const INSPECTOR_SECTIONS_STORAGE_KEY = 'jotbrink:inspector-sections-v1';

const DEFAULT_INSPECTOR_SECTIONS: Record<string, boolean> = {
  annotations: false,
  task: false,
  markers: false,
  labels: false,
  style: true,
  image: false,
  link: true,
  'sheet-structure': true,
  'sheet-link': false,
  'sheet-handdrawn': false,
  'sheet-themes': true,
};

function loadInspectorSections(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(INSPECTOR_SECTIONS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_INSPECTOR_SECTIONS };
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return { ...DEFAULT_INSPECTOR_SECTIONS, ...parsed };
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_INSPECTOR_SECTIONS };
}

interface InspectorAccordionProps {
  id: string;
  open: boolean;
  onToggle: (id: string) => void;
  sectionCls: string;
  headerLeft: React.ReactNode;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
  isDragging?: boolean;
  dropPosition?: DropInsertPosition | null;
  dragHint?: string;
  onHeaderDragStart?: (e: React.DragEvent) => void;
  onSectionDragOver?: (e: React.DragEvent) => void;
  onSectionDragLeave?: (e: React.DragEvent) => void;
  onSectionDrop?: (e: React.DragEvent) => void;
  onSectionDragEnd?: () => void;
}

const InspectorAccordion: React.FC<InspectorAccordionProps> = ({
  id,
  open,
  onToggle,
  sectionCls,
  headerLeft,
  headerRight,
  children,
  isDragging = false,
  dropPosition = null,
  dragHint,
  onHeaderDragStart,
  onSectionDragOver,
  onSectionDragLeave,
  onSectionDrop,
  onSectionDragEnd,
}) => (
  <section
    data-inspector-section={id}
    data-drop-position={dropPosition ?? undefined}
    onDragOver={onSectionDragOver}
    onDragLeave={onSectionDragLeave}
    onDrop={onSectionDrop}
    onDragEnd={onSectionDragEnd}
    className={`relative rounded-xl border transition-colors ${sectionCls} ${
      isDragging ? 'opacity-45' : ''
    }`}
  >
    {dropPosition === 'before' && (
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-1.5 left-2 right-2 z-20 h-0.5 rounded-full bg-indigo-500 shadow-[0_0_6px_rgba(99,102,241,0.75)]"
      />
    )}
    {dropPosition === 'after' && (
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-1.5 left-2 right-2 z-20 h-0.5 rounded-full bg-indigo-500 shadow-[0_0_6px_rgba(99,102,241,0.75)]"
      />
    )}
    <div
      data-inspector-section-header={id}
      draggable={Boolean(onHeaderDragStart)}
      onDragStart={onHeaderDragStart}
      className="group/header flex items-center justify-between gap-2 px-3 py-2.5"
    >
      {onHeaderDragStart && (
        <span
          data-inspector-drag-handle={id}
          title={dragHint}
          className="-ml-1 flex shrink-0 cursor-grab items-center rounded p-0.5 opacity-30 transition group-hover/header:opacity-75 hover:!opacity-100 active:cursor-grabbing"
        >
          <GripVertical className="h-3.5 w-3.5" />
        </span>
      )}
      <button
        type="button"
        draggable={false}
        data-inspector-section-toggle={id}
        aria-expanded={open}
        onClick={() => onToggle(id)}
        className="flex min-w-0 flex-1 items-center gap-1.5 text-left font-bold"
      >
        <ChevronRight
          className={`h-3.5 w-3.5 shrink-0 opacity-60 transition-transform duration-150 ${
            open ? 'rotate-90' : ''
          }`}
        />
        <span className="flex min-w-0 items-center gap-1.5 truncate">{headerLeft}</span>
      </button>
      {headerRight && (
        <div
          draggable={false}
          className="flex shrink-0 items-center gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          {headerRight}
        </div>
      )}
    </div>
    {open && <div className="border-t border-slate-400/15 px-3 pb-3 pt-2.5">{children}</div>}
  </section>
);

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  onOpenCustomTheme,
  onOpenSettings,
}) => {
  const { t, locale } = useI18n();
  const inspectorSectionExtensions = useInspectorSectionExtensions();
  const workspaceViewExtensions = useWorkspaceViewExtensions();
  const inspectorOpen = useWorkbookStore((s) => s.inspectorOpen);
  const setInspectorOpen = useWorkbookStore((s) => s.setInspectorOpen);
  const workbook = useWorkbookStore((s) => s.workbook);
  const viewMode = useWorkbookStore((s) => s.viewMode);
  const splitMode = useWorkbookStore((s) => s.splitMode);
  const secondaryViewKind = useWorkbookStore((s) => s.secondaryViewKind);
  const setSplitMode = useWorkbookStore((s) => s.setSplitMode);
  const setSecondaryViewKind = useWorkbookStore((s) => s.setSecondaryViewKind);
  const selectedTopicId = useWorkbookStore((s) => s.selectedTopicId);
  const selectedTopicIds = useWorkbookStore((s) => s.selectedTopicIds);

  const selectSubtree = useWorkbookStore((s) => s.selectSubtree);
  const selectSiblings = useWorkbookStore((s) => s.selectSiblings);
  const clearMultiSelection = useWorkbookStore((s) => s.clearMultiSelection);
  const detachTopicAction = useWorkbookStore((s) => s.detachTopicAction);
  const updateTopicStyle = useWorkbookStore((s) => s.updateTopicStyle);
  const batchUpdateTopicStyle = useWorkbookStore((s) => s.batchUpdateTopicStyle);
  const resetTopicStyle = useWorkbookStore((s) => s.resetTopicStyle);
  const batchResetStyle = useWorkbookStore((s) => s.batchResetStyle);
  const toggleTopicMarker = useWorkbookStore((s) => s.toggleTopicMarker);
  const batchToggleMarker = useWorkbookStore((s) => s.batchToggleMarker);
  const setTopicTaskStatus = useWorkbookStore((s) => s.setTopicTaskStatus);
  const batchSetTaskStatus = useWorkbookStore((s) => s.batchSetTaskStatus);
  const addTopicLabel = useWorkbookStore((s) => s.addTopicLabel);
  const batchAddLabel = useWorkbookStore((s) => s.batchAddLabel);
  const removeTopicLabel = useWorkbookStore((s) => s.removeTopicLabel);
  const renameTopicLabel = useWorkbookStore((s) => s.renameTopicLabel);
  const renameLabelAcrossWorkbook = useWorkbookStore((s) => s.renameLabelAcrossWorkbook);
  const openNoteInSplit = useWorkbookStore((s) => s.openNoteInSplit);
  const setTopicImage = useWorkbookStore((s) => s.setTopicImage);
  const updateTopicImageWidth = useWorkbookStore((s) => s.updateTopicImageWidth);
  const batchUpdateTopicImageWidth = useWorkbookStore((s) => s.batchUpdateTopicImageWidth);
  const batchRemoveTopicImages = useWorkbookStore((s) => s.batchRemoveTopicImages);
  const setLightboxImage = useWorkbookStore((s) => s.setLightboxImage);
  const setTopicCallout = useWorkbookStore((s) => s.setTopicCallout);
  const toggleBoundary = useWorkbookStore((s) => s.toggleBoundary);
  const addSummaryForTopic = useWorkbookStore((s) => s.addSummaryForTopic);
  const startRelationshipLinking = useWorkbookStore((s) => s.startRelationshipLinking);
  const drillDownTopic = useWorkbookStore((s) => s.drillDownTopic);
  const exitDrillDown = useWorkbookStore((s) => s.exitDrillDown);
  const focusedTopicId = useWorkbookStore((s) => s.focusedTopicId);
  const setTopicLinkDisplayOverride = useWorkbookStore((s) => s.setTopicLinkDisplayOverride);
  const batchSetTopicLinkDisplayOverride = useWorkbookStore(
    (s) => s.batchSetTopicLinkDisplayOverride
  );
  const setTopicTweetWidth = useWorkbookStore((s) => s.setTopicTweetWidth);
  const batchSetTopicTweetWidth = useWorkbookStore((s) => s.batchSetTopicTweetWidth);
  const refreshTopicLink = useWorkbookStore((s) => s.refreshTopicLink);
  const batchRefreshTopicLinks = useWorkbookStore((s) => s.batchRefreshTopicLinks);
  const setTopicLinkCustomThumbnail = useWorkbookStore((s) => s.setTopicLinkCustomThumbnail);
  const detachTopicLink = useWorkbookStore((s) => s.detachTopicLink);
  const setStructure = useWorkbookStore((s) => s.setStructure);
  const setViewMode = useWorkbookStore((s) => s.setViewMode);
  const flipLogicBranchSide = useWorkbookStore((s) => s.flipLogicBranchSide);
  const setLogicLineStyle = useWorkbookStore((s) => s.setLogicLineStyle);
  const setTheme = useWorkbookStore((s) => s.setTheme);
  const toggleHandDrawn = useWorkbookStore((s) => s.toggleHandDrawn);
  const setWorkbookLinkDisplayMode = useWorkbookStore((s) => s.setWorkbookLinkDisplayMode);
  const setWorkbookThumbnailSize = useWorkbookStore((s) => s.setWorkbookThumbnailSize);
  const refreshAllLinksInSheet = useWorkbookStore((s) => s.refreshAllLinksInSheet);
  const showToast = useWorkbookStore((s) => s.showToast);
  const globalSettings = useSettingsStore((s) => s.settings);

  const [tab, setTab] = useState<'topic' | 'sheet'>('topic');
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(loadInspectorSections);
  const [topicSectionOrder, setTopicSectionOrder] = useState<InspectorTopicSectionId[]>(() =>
    loadPersistedOrder('inspectorTopic', DEFAULT_INSPECTOR_TOPIC_ORDER)
  );
  const [sheetSectionOrder, setSheetSectionOrder] = useState<InspectorSheetSectionId[]>(() =>
    loadPersistedOrder('inspectorSheet', DEFAULT_INSPECTOR_SHEET_ORDER)
  );
  const [draggingSection, setDraggingSection] = useState<{
    scope: 'topic' | 'sheet';
    id: string;
  } | null>(null);
  const [dropSectionTarget, setDropSectionTarget] = useState<{
    scope: 'topic' | 'sheet';
    id: string;
    position: DropInsertPosition;
  } | null>(null);
  const [tagInput, setTagInput] = useState('');

  useEffect(() => {
    const syncOrders = () => {
      setTopicSectionOrder(loadPersistedOrder('inspectorTopic', DEFAULT_INSPECTOR_TOPIC_ORDER));
      setSheetSectionOrder(loadPersistedOrder('inspectorSheet', DEFAULT_INSPECTOR_SHEET_ORDER));
    };
    window.addEventListener(UI_ORDER_CHANGED_EVENT, syncOrders);
    return () => window.removeEventListener(UI_ORDER_CHANGED_EVENT, syncOrders);
  }, []);

  const isTopicOrderCustomized = !isOrderEqual(topicSectionOrder, DEFAULT_INSPECTOR_TOPIC_ORDER);
  const isSheetOrderCustomized = !isOrderEqual(sheetSectionOrder, DEFAULT_INSPECTOR_SHEET_ORDER);
  const isCurrentTabOrderCustomized =
    tab === 'topic' ? isTopicOrderCustomized : isSheetOrderCustomized;

  const handleResetCurrentTabOrder = () => {
    if (tab === 'topic') {
      clearPersistedOrder('inspectorTopic');
      setTopicSectionOrder([...DEFAULT_INSPECTOR_TOPIC_ORDER]);
    } else {
      clearPersistedOrder('inspectorSheet');
      setSheetSectionOrder([...DEFAULT_INSPECTOR_SHEET_ORDER]);
    }
    showToast(t('inspector.order.resetDone'));
  };

  const getSectionDragProps = (scope: 'topic' | 'sheet', id: string) => {
    const mime =
      scope === 'topic'
        ? 'application/x-jotbrink-inspector-topic'
        : 'application/x-jotbrink-inspector-sheet';
    return {
      isDragging: draggingSection?.scope === scope && draggingSection.id === id,
      dropPosition:
        dropSectionTarget?.scope === scope && dropSectionTarget.id === id
          ? dropSectionTarget.position
          : null,
      dragHint: t('inspector.order.dragHint'),
      onHeaderDragStart: (e: React.DragEvent) => {
        setDraggingSection({ scope, id });
        setDropSectionTarget(null);
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData(mime, id);
        e.dataTransfer.setData('text/plain', id);
      },
      onSectionDragOver: (e: React.DragEvent) => {
        const sourceId =
          draggingSection?.scope === scope ? draggingSection.id : e.dataTransfer.getData(mime);
        if (!sourceId || sourceId === id) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const rect = e.currentTarget.getBoundingClientRect();
        const pos = resolveDragDropPosition(e.clientY, rect.top, rect.height);
        if (
          dropSectionTarget?.scope !== scope ||
          dropSectionTarget.id !== id ||
          dropSectionTarget.position !== pos
        ) {
          setDropSectionTarget({ scope, id, position: pos });
        }
      },
      onSectionDragLeave: (e: React.DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setDropSectionTarget((prev) =>
            prev?.scope === scope && prev.id === id ? null : prev
          );
        }
      },
      onSectionDrop: (e: React.DragEvent) => {
        e.preventDefault();
        const sourceId =
          (draggingSection?.scope === scope ? draggingSection.id : '') ||
          e.dataTransfer.getData(mime);
        const rect = e.currentTarget.getBoundingClientRect();
        const pos =
          dropSectionTarget?.scope === scope && dropSectionTarget.id === id
            ? dropSectionTarget.position
            : resolveDragDropPosition(e.clientY, rect.top, rect.height);
        setDraggingSection(null);
        setDropSectionTarget(null);
        if (!sourceId || sourceId === id) return;
        if (scope === 'topic') {
          const next = reorderArrayByIds(
            topicSectionOrder,
            sourceId as InspectorTopicSectionId,
            id as InspectorTopicSectionId,
            pos
          );
          if (!isOrderEqual(topicSectionOrder, next)) {
            setTopicSectionOrder(next);
            savePersistedOrder('inspectorTopic', next);
          }
        } else {
          const next = reorderArrayByIds(
            sheetSectionOrder,
            sourceId as InspectorSheetSectionId,
            id as InspectorSheetSectionId,
            pos
          );
          if (!isOrderEqual(sheetSectionOrder, next)) {
            setSheetSectionOrder(next);
            savePersistedOrder('inspectorSheet', next);
          }
        }
      },
      onSectionDragEnd: () => {
        setDraggingSection(null);
        setDropSectionTarget(null);
      },
    };
  };

  const toggleSection = (id: string) => {
    setOpenSections((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        localStorage.setItem(INSPECTOR_SECTIONS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };
  const [editingLabel, setEditingLabel] = useState<string | null>(null);
  const [editingLabelDraft, setEditingLabelDraft] = useState('');
  const [editingLabelScope, setEditingLabelScope] = useState<'all' | 'single'>('all');
  const imageInputRef = useRef<HTMLInputElement>(null);
  const linkThumbInputRef = useRef<HTMLInputElement>(null);

  const workbookLabelStats = useMemo(() => collectWorkbookLabelStats(workbook), [workbook]);

  useEffect(() => {
    setEditingLabel(null);
    setEditingLabelDraft('');
  }, [selectedTopicId]);

  const sheet = getActiveSheet(workbook);
  const theme = useUiChromeTheme(sheet.themeId);
  const allThemes = useAllThemes();

  if (!inspectorOpen) return null;

  const isDark = theme.isDark;
  const topic = selectedTopicId ? sheet.topics[selectedTopicId] ?? null : null;
  const rollup = topic ? computeDescendantTaskRollup(sheet, topic.id) : null;
  const isMulti = selectedTopicIds.length > 1;
  const isAlreadyFloating = topic ? isFloatingRoot(sheet, topic.id) : false;
  const selectedImageIds = isMulti
    ? selectedTopicIds.filter((id) => Boolean(sheet.topics[id]?.image?.dataUrl))
    : topic?.image?.dataUrl
      ? [topic.id]
      : [];
  const activeImageWidth =
    selectedImageIds.length > 0
      ? sheet.topics[selectedImageIds[0]]?.image?.width ?? 220
      : 220;
  const selectedLinkIds = isMulti
    ? selectedTopicIds.filter((id) => Boolean(sheet.topics[id]?.link))
    : topic?.link
      ? [topic.id]
      : [];
  const selectedTweetIds = selectedLinkIds.filter(
    (id) => sheet.topics[id]?.link?.mediaType === 'tweet'
  );
  const sharedLinkDisplayOverride: 'inherit' | LinkDisplayMode | '__mixed__' = (() => {
    if (selectedLinkIds.length === 0) return 'inherit';
    const first = sheet.topics[selectedLinkIds[0]]?.link?.displayModeOverride ?? 'inherit';
    for (let i = 1; i < selectedLinkIds.length; i++) {
      const mode = sheet.topics[selectedLinkIds[i]]?.link?.displayModeOverride ?? 'inherit';
      if (mode !== first) return '__mixed__';
    }
    return first;
  })();
  const sharedTweetWidth: TweetCardWidth | null = (() => {
    if (selectedTweetIds.length === 0) return null;
    const first = sheet.topics[selectedTweetIds[0]]?.link?.tweetWidth ?? 'md';
    for (let i = 1; i < selectedTweetIds.length; i++) {
      const width = sheet.topics[selectedTweetIds[i]]?.link?.tweetWidth ?? 'md';
      if (width !== first) return null;
    }
    return first;
  })();
  const isNodeDefaultBold = (id: string) => id === sheet.rootTopicId;
  const isBoldActive = isMulti
    ? selectedTopicIds.every((id) => sheet.topics[id]?.style?.bold === true)
    : (topic?.style?.bold ?? (topic ? isNodeDefaultBold(topic.id) : false));
  const isItalicActive = isMulti
    ? selectedTopicIds.every((id) => sheet.topics[id]?.style?.italic === true)
    : Boolean(topic?.style?.italic);

  const applyStyle = (patch: Parameters<typeof updateTopicStyle>[1]) => {
    if (!topic) return;
    if (isMulti) batchUpdateTopicStyle(selectedTopicIds, patch);
    else updateTopicStyle(topic.id, patch);
  };
  const applyResetStyle = () => {
    if (!topic) return;
    if (isMulti) batchResetStyle(selectedTopicIds);
    else resetTopicStyle(topic.id);
  };
  const applyTaskStatus = (st: TaskStatus) => {
    if (!topic) return;
    if (isMulti) batchSetTaskStatus(selectedTopicIds, st);
    else setTopicTaskStatus(topic.id, st);
  };
  const applyToggleMarker = (markerId: string) => {
    if (!topic) return;
    if (isMulti) batchToggleMarker(selectedTopicIds, markerId);
    else toggleTopicMarker(topic.id, markerId);
  };
  const applyAddLabel = (lbl: string) => {
    if (!topic) return;
    if (isMulti) batchAddLabel(selectedTopicIds, lbl);
    else addTopicLabel(topic.id, lbl);
  };

  const panelCls = isDark
    ? 'border-slate-800 mf-surface-glass text-slate-100'
    : 'border-slate-200 mf-surface-glass text-slate-800';

  const sectionCls = isDark
    ? 'border-slate-800 bg-slate-950/50'
    : 'border-slate-200/80 bg-slate-50/70';

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !topic) return;
    try {
      const attachment = await compressImageFileToAttachment(file);
      setTopicImage(topic.id, attachment);
      showToast(t('inspector.toast.imageAttached'));
    } catch {
      showToast(t('image.readFailed'));
    } finally {
      e.target.value = '';
    }
  };

  const handleUploadCustomLinkThumb = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !topic?.link) return;
    try {
      const attachment = await compressImageFileToAttachment(file, { maxDimension: 640 });
      setTopicLinkCustomThumbnail(topic.id, attachment.dataUrl);
    } catch {
      showToast(t('inspector.toast.customThumbFailed'));
    } finally {
      e.target.value = '';
    }
  };

  return (
    <aside
      className={`z-30 flex h-full w-80 shrink-0 flex-col border-l shadow-xl backdrop-blur-md ${panelCls}`}
    >
      {/* Header & Tabs */}
      <div className="flex items-center justify-between border-b border-slate-400/20 px-3.5 py-2.5">
        <div className="flex items-center gap-1 rounded-lg bg-slate-500/10 p-0.5 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('topic')}
            className={`rounded-md px-2.5 py-1 transition ${
              tab === 'topic'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'opacity-70 hover:opacity-100'
            }`}
          >
            {t('inspector.tab.topic')}
          </button>
          <button
            type="button"
            onClick={() => setTab('sheet')}
            className={`rounded-md px-2.5 py-1 transition ${
              tab === 'sheet'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'opacity-70 hover:opacity-100'
            }`}
          >
            {t('inspector.tab.sheet')}
          </button>
        </div>

        <div className="flex items-center gap-1">
          {isCurrentTabOrderCustomized && (
            <button
              type="button"
              data-inspector-reset-order
              onClick={handleResetCurrentTabOrder}
              title={t('inspector.order.resetTitle')}
              className="rounded-lg p-1 text-indigo-500 opacity-80 transition hover:bg-indigo-500/15 hover:opacity-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setInspectorOpen(false)}
            title={t('inspector.closeTitle')}
            className="rounded-lg p-1 opacity-65 transition hover:bg-slate-500/15 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 space-y-3.5 overflow-y-auto p-3.5 text-xs">
        {tab === 'topic' ? (
          topic ? (
          <>
            {/* Selected Topic / Multi-Select Summary & Quick Selection/Detach Tools */}
            {isMulti ? (
              <div
                data-inspector-batch-banner
                className={`rounded-xl border px-3 py-2.5 ${
                  isDark
                    ? 'border-indigo-500/40 bg-indigo-950/40 text-indigo-200'
                    : 'border-indigo-300 bg-indigo-50 text-indigo-900'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">
                    {t('inspector.batch.title', { count: selectedTopicIds.length })}
                  </span>
                  <button
                    type="button"
                    onClick={clearMultiSelection}
                    className="rounded-md bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-indigo-500"
                  >
                    {t('inspector.batch.clear')}
                  </button>
                </div>
                <div className="mt-1 text-[10px] opacity-80">
                  {t('inspector.batch.hint')}
                </div>
              </div>
            ) : (
              <div className={`space-y-2 rounded-xl border px-3 py-2 ${sectionCls}`}>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide opacity-55">
                    {isAlreadyFloating
                      ? t('inspector.selected.floating')
                      : t('inspector.selected.topic')}
                  </div>
                  <div className="mt-0.5 truncate text-sm font-bold">
                    {topic.title || t('topic.blank')}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-1 pt-0.5">
                  <button
                    type="button"
                    data-select-subtree
                    onClick={() => selectSubtree(topic.id)}
                    title={t('inspector.select.subtreeTitle')}
                    className={`flex items-center justify-center gap-1 rounded-lg border py-1 text-[10px] font-semibold transition ${
                      isDark
                        ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                        : 'border-slate-200 bg-white hover:bg-slate-100'
                    }`}
                  >
                    <GitFork className="h-3 w-3 text-indigo-500" />
                    <span>{t('inspector.select.subtree')}</span>
                  </button>
                  <button
                    type="button"
                    data-select-siblings
                    onClick={() => selectSiblings(topic.id)}
                    title={t('inspector.select.siblingsTitle')}
                    className={`flex items-center justify-center gap-1 rounded-lg border py-1 text-[10px] font-semibold transition ${
                      isDark
                        ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                        : 'border-slate-200 bg-white hover:bg-slate-100'
                    }`}
                  >
                    <Layers className="h-3 w-3 text-indigo-500" />
                    <span>{t('inspector.select.siblings')}</span>
                  </button>
                  <button
                    type="button"
                    data-detach-topic
                    disabled={topic.id === sheet.rootTopicId || isAlreadyFloating}
                    onClick={() => detachTopicAction(topic.id)}
                    title={t('inspector.select.detachTitle')}
                    className={`flex items-center justify-center gap-1 rounded-lg border py-1 text-[10px] font-semibold transition disabled:opacity-35 ${
                      isDark
                        ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                        : 'border-slate-200 bg-white hover:bg-slate-100'
                    }`}
                  >
                    <Unlink2 className="h-3 w-3 text-amber-500" />
                    <span>{t('inspector.select.detach')}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Reorderable Topic Sections (F7) */}
            {(() => {
              const topicSections: Record<InspectorTopicSectionId, React.ReactNode> = {
                link:
                  selectedLinkIds.length > 0 ? (
                    <InspectorAccordion
                      id="link"
                      open={Boolean(openSections.link)}
                      onToggle={toggleSection}
                      sectionCls={sectionCls}
                      {...getSectionDragProps('topic', 'link')}
                      headerLeft={
                        <>
                          <Link2 className="h-3.5 w-3.5 text-indigo-500" />
                          <span>
                            {isMulti
                              ? t('inspector.link.titleBatch', { count: selectedLinkIds.length })
                              : t('inspector.link.title')}
                          </span>
                        </>
                      }
                    >
                {!isMulti && topic.link && (
                  <div className="mb-2 truncate font-mono text-[10px] opacity-65">
                    {topic.link.url}
                  </div>
                )}
                <select
                  data-link-display-mode-select
                  value={isMulti ? sharedLinkDisplayOverride : (topic.link?.displayModeOverride ?? 'inherit')}
                  onChange={(e) => {
                    const nextMode = e.target.value as 'inherit' | LinkDisplayMode;
                    if (isMulti) batchSetTopicLinkDisplayOverride(selectedLinkIds, nextMode);
                    else setTopicLinkDisplayOverride(topic.id, nextMode);
                  }}
                  className={`mb-2 w-full rounded-lg border px-2 py-1.5 text-xs outline-none ${
                    isDark
                      ? 'border-slate-700 bg-slate-900 text-slate-100'
                      : 'border-slate-200 bg-white text-slate-800'
                  }`}
                >
                  {isMulti && sharedLinkDisplayOverride === '__mixed__' && (
                    <option value="__mixed__" disabled>
                      {t('inspector.link.mixed')}
                    </option>
                  )}
                  <option value="inherit">{t('inspector.link.inherit')}</option>
                  {(['both', 'title-only', 'thumbnail-only', 'url-raw'] as LinkDisplayMode[]).map(
                    (m) => (
                      <option key={m} value={m}>
                        {isMulti
                          ? t('inspector.link.batchAll', {
                              mode: getLinkDisplayModeMeta(m, locale).label,
                            })
                          : t('inspector.link.nodeOnly', {
                              mode: getLinkDisplayModeMeta(m, locale).label,
                            })}
                      </option>
                    )
                  )}
                </select>
                {selectedTweetIds.length > 0 && (
                  <div className="mb-2">
                    <div className="mb-1 text-[10.5px] font-semibold opacity-70">
                      {isMulti
                        ? t('inspector.link.tweetWidthBatch', { count: selectedTweetIds.length })
                        : t('inspector.link.tweetWidth')}
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'sm', label: t('inspector.link.tweetWidth.sm') },
                          { id: 'md', label: t('inspector.link.tweetWidth.md') },
                          { id: 'lg', label: t('inspector.link.tweetWidth.lg') },
                        ] as Array<{ id: TweetCardWidth; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          data-tweet-width-btn={opt.id}
                          onClick={() => {
                            if (isMulti) batchSetTopicTweetWidth(selectedTweetIds, opt.id);
                            else setTopicTweetWidth(topic.id, opt.id);
                          }}
                          className={`rounded-md border py-1 text-[11px] font-semibold transition ${
                            sharedTweetWidth === opt.id
                              ? 'border-indigo-500 bg-indigo-600 text-white'
                              : isDark
                                ? 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {isMulti && (
                  <button
                    type="button"
                    data-batch-refresh-links
                    onClick={() => batchRefreshTopicLinks(selectedLinkIds)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-indigo-500/40 py-1.5 font-semibold text-indigo-500 transition hover:bg-indigo-500/10"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>{t('inspector.link.refreshBatch', { count: selectedLinkIds.length })}</span>
                  </button>
                )}
                {!isMulti && topic.link && (
                  <>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => refreshTopicLink(topic.id)}
                        className="flex items-center justify-center gap-1 rounded-lg border border-indigo-500/40 py-1.5 font-semibold text-indigo-500 hover:bg-indigo-500/10"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>{t('inspector.link.refresh')}</span>
                      </button>
                      <button
                        type="button"
                        data-replace-link-thumb
                        onClick={() => linkThumbInputRef.current?.click()}
                        className={`flex items-center justify-center gap-1 rounded-lg border py-1.5 font-semibold transition ${
                          isDark
                            ? 'border-slate-700 text-slate-200 hover:bg-slate-800'
                            : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <ImagePlus className="h-3 w-3" />
                        <span>{t('inspector.link.replaceThumb')}</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => detachTopicLink(topic.id)}
                      className="mt-1.5 w-full rounded-lg border border-rose-500/40 py-1.5 font-semibold text-rose-500 hover:bg-rose-500/10"
                    >
                      {t('inspector.link.detach')}
                    </button>
                    <input
                      ref={linkThumbInputRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleUploadCustomLinkThumb(e)}
                      className="hidden"
                    />
                  </>
                )}
                    </InspectorAccordion>
                  ) : null,

                annotations: (
                  <InspectorAccordion
                    id="annotations"
                    open={Boolean(openSections.annotations)}
                    onToggle={toggleSection}
                    sectionCls={sectionCls}
                    {...getSectionDragProps('topic', 'annotations')}
                    headerLeft={<span>{t('inspector.section.annotations')}</span>}
                  >
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => toggleBoundary(topic.id)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[11px] font-semibold transition ${
                    sheet.boundaries?.some((b) => b.topicId === topic.id)
                      ? 'border-indigo-500 bg-indigo-600 text-white'
                      : isDark
                        ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                        : 'border-slate-200 bg-white hover:bg-slate-100'
                  }`}
                >
                  <SquareDashed className="h-3.5 w-3.5" />
                  <span>
                    {sheet.boundaries?.some((b) => b.topicId === topic.id)
                      ? t('inspector.annotation.removeBoundary')
                      : t('inspector.annotation.addBoundary')}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => addSummaryForTopic(topic.id)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[11px] font-semibold transition ${
                    isDark
                      ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                      : 'border-slate-200 bg-white hover:bg-slate-100'
                  }`}
                >
                  <Braces className="h-3.5 w-3.5 text-indigo-500" />
                  <span>{t('inspector.annotation.addSummary')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => startRelationshipLinking(topic.id)}
                  title={t('inspector.annotation.relationshipTitle')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[11px] font-semibold transition ${
                    isDark
                      ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                      : 'border-slate-200 bg-white hover:bg-slate-100'
                  }`}
                >
                  <ArrowRightLeft className="h-3.5 w-3.5 text-indigo-500" />
                  <span>{t('inspector.annotation.relationship')}</span>
                </button>

                <button
                  type="button"
                  disabled={topic.id === sheet.rootTopicId && !focusedTopicId}
                  onClick={() =>
                    focusedTopicId === topic.id ? exitDrillDown() : drillDownTopic(topic.id)
                  }
                  className={`flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[11px] font-semibold transition disabled:opacity-35 ${
                    focusedTopicId === topic.id
                      ? 'border-indigo-500 bg-indigo-600 text-white'
                      : isDark
                        ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                        : 'border-slate-200 bg-white hover:bg-slate-100'
                  }`}
                >
                  <Focus className="h-3.5 w-3.5 text-indigo-500" />
                  <span>
                    {focusedTopicId === topic.id
                      ? t('inspector.annotation.exitFocus')
                      : t('inspector.annotation.focusBranch')}
                  </span>
                </button>
              </div>

              {isLogicStructure(sheet.structure) &&
                Boolean(resolveLogicBranchOwnerId(sheet, topic.id)) && (() => {
                  const ownerId = resolveLogicBranchOwnerId(sheet, topic.id)!;
                  const ownerNode = sheet.topics[ownerId];
                  const defaultDir = sheet.structure === 'logic-left' ? 'left' : 'right';
                  const curDir = ownerNode?.logicSide ?? defaultDir;
                  return (
                    <button
                      type="button"
                      data-inspector-flip-branch-dir
                      onClick={() => flipLogicBranchSide()}
                      title={t('inspector.logic.flipBranchTitle')}
                      className={`mt-1.5 flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                        isDark
                          ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25'
                          : 'border-indigo-300 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        <ArrowRightLeft className="h-3.5 w-3.5" />
                        <span>{t('inspector.logic.flipBranch')}</span>
                      </span>
                      <span className="rounded bg-white/25 px-1.5 py-0.5 text-[10px]">
                        {curDir === 'left'
                          ? t('inspector.logic.currentLeft')
                          : t('inspector.logic.currentRight')}
                      </span>
                    </button>
                  );
                })()}

              {/* Callout Speech Bubble */}
              <div className="mt-2.5">
                <label className="mb-1 flex items-center gap-1 text-[11px] font-medium opacity-75">
                  <MessageSquarePlus className="h-3 w-3 text-indigo-500" />
                  <span>{t('inspector.callout.label')}</span>
                </label>
                <input
                  value={topic.callout?.text ?? ''}
                  onChange={(e) => setTopicCallout(topic.id, e.target.value)}
                  placeholder={t('inspector.callout.placeholder')}
                  className={`w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500 ${
                    isDark
                      ? 'border-slate-700 bg-slate-900 text-slate-100'
                      : 'border-slate-200 bg-white text-slate-800'
                  }`}
                />
              </div>
                  </InspectorAccordion>
                ),

                task: (
                  <InspectorAccordion
                    id="task"
                    open={Boolean(openSections.task)}
                    onToggle={toggleSection}
                    sectionCls={sectionCls}
                    {...getSectionDragProps('topic', 'task')}
                    headerLeft={
                      <>
                        <CheckSquare className="h-3.5 w-3.5 text-emerald-500" />
                        <span>{t('inspector.task.title')}</span>
                      </>
              }
              headerRight={
                rollup ? (
                  <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-semibold text-indigo-500">
                    {t('inspector.task.rollup', {
                      done: rollup.done,
                      total: rollup.total,
                      percent: rollup.percent,
                    })}
                  </span>
                ) : undefined
              }
            >
              <div className="grid grid-cols-4 gap-1">
                {(['none', 'todo', 'in-progress', 'done'] as TaskStatus[]).map((st) => {
                  const active = (topic.taskStatus ?? 'none') === st;
                  const meta = getTaskStatusMeta(st, locale);
                  return (
                    <button
                      key={st}
                      type="button"
                      title={meta.label}
                      onClick={() => applyTaskStatus(st)}
                      className={`truncate rounded-lg border px-1 py-1.5 text-[11px] font-semibold transition ${
                        active
                          ? 'border-indigo-500 bg-indigo-600 text-white'
                          : isDark
                            ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                            : 'border-slate-200 bg-white hover:bg-slate-100'
                      }`}
                    >
                      {meta.shortLabel}
                    </button>
                  );
                })}
              </div>
                  </InspectorAccordion>
                ),

                markers: (
                  <InspectorAccordion
                    id="markers"
                    open={Boolean(openSections.markers)}
                    onToggle={toggleSection}
                    sectionCls={sectionCls}
                    {...getSectionDragProps('topic', 'markers')}
                    headerLeft={<span>{t('inspector.markers.title')}</span>}
                  >
              <div className="mb-2 flex flex-wrap gap-1.5">
                {PRIORITY_MARKERS.map((m) => {
                  const active = topic.markers?.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      title={getMarkerLabel(m.id, locale)}
                      onClick={() => applyToggleMarker(m.id)}
                      style={{ backgroundColor: m.bgColor, color: m.color }}
                      className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold transition hover:scale-110 ${
                        active ? 'ring-2 ring-indigo-500 ring-offset-2' : 'opacity-75 hover:opacity-100'
                      }`}
                    >
                      {m.badgeText}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SYMBOL_MARKERS.map((m) => {
                  const active = topic.markers?.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      title={getMarkerLabel(m.id, locale)}
                      onClick={() => applyToggleMarker(m.id)}
                      style={{ backgroundColor: m.bgColor, color: m.color }}
                      className={`flex h-6 w-6 items-center justify-center rounded-full text-xs transition hover:scale-110 ${
                        active ? 'ring-2 ring-indigo-500 ring-offset-1' : 'opacity-75 hover:opacity-100'
                      }`}
                    >
                      {m.badgeText}
                    </button>
                  );
                })}
              </div>
                  </InspectorAccordion>
                ),

                labels: (
                  <InspectorAccordion
                    id="labels"
                    open={Boolean(openSections.labels)}
                    onToggle={toggleSection}
                    sectionCls={sectionCls}
                    {...getSectionDragProps('topic', 'labels')}
                    headerLeft={
                      <>
                        <Tag className="h-3.5 w-3.5 text-indigo-500" />
                        <span>{t('inspector.labels.title')}</span>
                </>
              }
              headerRight={
                topic.labels && topic.labels.length > 0 ? (
                  <span className="text-[10px] opacity-55">{t('inspector.labels.dblClickHint')}</span>
                ) : undefined
              }
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (tagInput.trim()) {
                    applyAddLabel(tagInput);
                    setTagInput('');
                  }
                }}
                className="flex gap-1.5"
              >
                <input
                  data-inspector-label-input
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  placeholder={t('inspector.labels.placeholder')}
                  className={`min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500 ${
                    isDark
                      ? 'border-slate-700 bg-slate-900 text-slate-100'
                      : 'border-slate-200 bg-white text-slate-800'
                  }`}
                />
                <button
                  type="submit"
                  data-inspector-label-add-btn
                  className="rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  {t('common.add')}
                </button>
              </form>

              {topic.labels && topic.labels.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {topic.labels.map((lbl) => (
                    <span
                      key={lbl}
                      data-inspector-label-pill={lbl}
                      onDoubleClick={() => {
                        setEditingLabel(lbl);
                        setEditingLabelDraft(lbl);
                        setEditingLabelScope('all');
                      }}
                      title={t('inspector.labels.pillTitle')}
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                        editingLabel === lbl
                          ? 'bg-indigo-600 text-white'
                          : 'bg-indigo-500/15 text-indigo-500 hover:bg-indigo-500/25'
                      }`}
                    >
                      <span>#{lbl}</span>
                      <button
                        type="button"
                        data-inspector-edit-label={lbl}
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingLabel(lbl);
                          setEditingLabelDraft(lbl);
                          setEditingLabelScope('all');
                        }}
                        title={t('inspector.labels.editTitle', { label: lbl })}
                        className="opacity-70 transition hover:opacity-100"
                      >
                        <Pencil className="h-2.5 w-2.5" />
                      </button>
                      <button
                        type="button"
                        data-inspector-remove-label={lbl}
                        onClick={(e) => {
                          e.stopPropagation();
                          removeTopicLabel(topic.id, lbl);
                          if (editingLabel === lbl) setEditingLabel(null);
                        }}
                        title={t('inspector.labels.removeTitle', { label: lbl })}
                        className="hover:text-rose-500"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {/* Inline Label Rename Box (Default: Sync Across Whole Workbook!) */}
              {editingLabel && topic.labels?.includes(editingLabel) && (() => {
                const statForEditing = workbookLabelStats.find((st) => st.label === editingLabel);
                const globalCount = statForEditing?.totalCount ?? 1;
                const normalizedDraft = editingLabelDraft.trim().replace(/^#/, '');
                const willMergeGlobal =
                  editingLabelScope === 'all' &&
                  Boolean(normalizedDraft) &&
                  normalizedDraft !== editingLabel &&
                  workbookLabelStats.some((st) => st.label === normalizedDraft);

                const commitLabelRename = () => {
                  if (normalizedDraft && normalizedDraft !== editingLabel) {
                    if (editingLabelScope === 'all') {
                      renameLabelAcrossWorkbook(editingLabel, normalizedDraft);
                    } else {
                      renameTopicLabel(topic.id, editingLabel, normalizedDraft);
                    }
                  }
                  setEditingLabel(null);
                  setEditingLabelDraft('');
                };

                return (
                  <form
                    data-inspector-label-edit-form
                    onSubmit={(e) => {
                      e.preventDefault();
                      commitLabelRename();
                    }}
                    className={`mt-2.5 space-y-2 rounded-lg border p-2 ${
                      isDark
                        ? 'border-indigo-500/40 bg-slate-900/90'
                        : 'border-indigo-200 bg-indigo-50/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-[10px]">
                      <span className="truncate font-semibold text-indigo-500">
                        {t('inspector.labels.editing', { label: editingLabel })}
                      </span>
                      <div
                        className={`inline-flex shrink-0 rounded-md p-0.5 ${
                          isDark ? 'bg-slate-800' : 'bg-white'
                        }`}
                      >
                        <button
                          type="button"
                          data-inspector-edit-scope="all"
                          onClick={() => setEditingLabelScope('all')}
                          className={`rounded px-1.5 py-0.5 font-semibold transition ${
                            editingLabelScope === 'all'
                              ? 'bg-indigo-600 text-white'
                              : 'opacity-70 hover:opacity-100'
                          }`}
                        >
                          {t('inspector.labels.scopeAll', { count: globalCount })}
                        </button>
                        <button
                          type="button"
                          data-inspector-edit-scope="single"
                          onClick={() => setEditingLabelScope('single')}
                          className={`rounded px-1.5 py-0.5 font-semibold transition ${
                            editingLabelScope === 'single'
                              ? 'bg-indigo-600 text-white'
                              : 'opacity-70 hover:opacity-100'
                          }`}
                        >
                          {t('inspector.labels.scopeSingle')}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <span className="font-mono text-xs font-bold text-indigo-500">#</span>
                      <input
                        autoFocus
                        data-inspector-label-edit-input
                        value={editingLabelDraft}
                        onChange={(e) => setEditingLabelDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            e.preventDefault();
                            setEditingLabel(null);
                            setEditingLabelDraft('');
                          }
                        }}
                        className={`min-w-0 flex-1 rounded-md border border-indigo-500 px-2 py-1 text-xs outline-none ${
                          isDark ? 'bg-slate-950 text-white' : 'bg-white text-slate-900'
                        }`}
                      />
                      <button
                        type="submit"
                        data-inspector-label-edit-confirm
                        title={t('inspector.labels.confirmRename')}
                        className="rounded-md bg-indigo-600 p-1 text-white transition hover:bg-indigo-500"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        data-inspector-label-edit-cancel
                        onClick={() => {
                          setEditingLabel(null);
                          setEditingLabelDraft('');
                        }}
                        title={t('common.cancel')}
                        className="rounded-md p-1 opacity-70 transition hover:bg-slate-500/15 hover:opacity-100"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <p
                      className={`text-[10px] leading-snug ${
                        willMergeGlobal ? 'font-semibold text-amber-500' : 'opacity-65'
                      }`}
                    >
                      {willMergeGlobal
                        ? t('inspector.labels.mergeWarning', { label: normalizedDraft })
                        : editingLabelScope === 'all'
                          ? t('inspector.labels.syncHint', { count: globalCount })
                          : t('inspector.labels.singleHint')}
                    </p>
                  </form>
                );
              })()}

              {/* Existing Workbook Labels Quick-Pick / Autocomplete */}
              {(() => {
                const q = tagInput.trim().replace(/^#/, '').toLowerCase();
                const currentSet = new Set(topic.labels ?? []);
                const quickLabels = workbookLabelStats
                  .filter((st) => (isMulti || !currentSet.has(st.label)))
                  .filter((st) => (!q ? true : st.label.toLowerCase().includes(q)))
                  .slice(0, 10);
                if (quickLabels.length === 0) return null;
                return (
                  <div className="mt-2.5 border-t border-slate-500/15 pt-2">
                    <div className="mb-1.5 text-[10px] font-medium opacity-60">
                      {t('inspector.labels.existingQuickPick')}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {quickLabels.map((st) => (
                        <button
                          key={st.label}
                          type="button"
                          data-inspector-quick-label={st.label}
                          onClick={() => {
                            applyAddLabel(st.label);
                            setTagInput('');
                          }}
                          className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10.5px] font-medium transition ${
                            isDark
                              ? 'border-slate-700 bg-slate-800/80 text-slate-200 hover:border-indigo-500 hover:text-indigo-300'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-400 hover:text-indigo-600'
                          }`}
                        >
                          <span>+#{st.label}</span>
                          <span className="font-mono text-[9.5px] opacity-55">{st.totalCount}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}
                  </InspectorAccordion>
                ),

                note: (() => {
                  const noteDrag = getSectionDragProps('topic', 'note');
                  return (
                    <section
                      data-inspector-section="note"
                      data-drop-position={noteDrag.dropPosition ?? undefined}
                      onDragOver={noteDrag.onSectionDragOver}
                      onDragLeave={noteDrag.onSectionDragLeave}
                      onDrop={noteDrag.onSectionDrop}
                      onDragEnd={noteDrag.onSectionDragEnd}
                      className={`relative rounded-xl border px-3 py-2.5 ${sectionCls} ${
                        noteDrag.isDragging ? 'opacity-45' : ''
                      }`}
                    >
                      {noteDrag.dropPosition === 'before' && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute -top-1.5 left-2 right-2 z-20 h-0.5 rounded-full bg-indigo-500 shadow-[0_0_6px_rgba(99,102,241,0.75)]"
                        />
                      )}
                      {noteDrag.dropPosition === 'after' && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute -bottom-1.5 left-2 right-2 z-20 h-0.5 rounded-full bg-indigo-500 shadow-[0_0_6px_rgba(99,102,241,0.75)]"
                        />
                      )}
                      <div
                        data-inspector-section-header="note"
                        draggable
                        onDragStart={noteDrag.onHeaderDragStart}
                        className="group/header flex items-center justify-between gap-2"
                      >
                        <div className="flex min-w-0 items-center gap-1.5 font-bold">
                          <span
                            data-inspector-drag-handle="note"
                            title={noteDrag.dragHint}
                            className="-ml-1 flex shrink-0 cursor-grab items-center rounded p-0.5 opacity-30 transition group-hover/header:opacity-75 hover:!opacity-100 active:cursor-grabbing"
                          >
                            <GripVertical className="h-3.5 w-3.5" />
                          </span>
                          <StickyNote className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                          <span className="truncate">{t('inspector.note.title')}</span>
                        </div>
                        <button
                          type="button"
                          draggable={false}
                          data-inspector-open-note-split
                          onClick={() => openNoteInSplit(topic.id, false)}
                          title={t('inspector.note.openSplitTitle')}
                          className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-indigo-500/15 px-2 py-1 text-[10.5px] font-semibold text-indigo-500 transition hover:bg-indigo-500/25"
                        >
                          <Columns2 className="h-3 w-3" />
                          <span>{t('inspector.note.openSplit')}</span>
                        </button>
                      </div>
                    </section>
                  );
                })(),

                style: (
                  <InspectorAccordion
                    id="style"
                    open={Boolean(openSections.style)}
                    onToggle={toggleSection}
                    sectionCls={sectionCls}
                    {...getSectionDragProps('topic', 'style')}
                    headerLeft={
                      <>
                        <Palette className="h-3.5 w-3.5 text-indigo-500" />
                        <span>{t('inspector.style.title')}</span>
                      </>
                    }
                    headerRight={
                <button
                  type="button"
                  onClick={applyResetStyle}
                  className="flex items-center gap-1 text-[11px] opacity-65 hover:opacity-100"
                >
                  <RotateCcw className="h-3 w-3" />
                  {isMulti ? t('inspector.style.batchReset') : t('common.reset')}
                </button>
              }
            >

              {/* Shape */}
              <div className="mb-2.5 grid grid-cols-5 gap-1">
                {(
                  [
                    { value: 'default', label: t('common.default') },
                    { value: 'rounded', label: t('inspector.style.shape.rounded') },
                    { value: 'pill', label: t('inspector.style.shape.pill') },
                    { value: 'rect', label: t('inspector.style.shape.rect') },
                    { value: 'underline', label: t('inspector.style.shape.underline') },
                  ] as { value: TopicShape; label: string }[]
                ).map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    data-inspector-shape={s.value}
                    onClick={() => applyStyle({ shape: s.value })}
                    className={`rounded-md border py-1 text-[11px] font-medium transition ${
                      !isMulti && (topic.style?.shape ?? 'default') === s.value
                        ? 'border-indigo-500 bg-indigo-600 text-white'
                        : isDark
                          ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                          : 'border-slate-200 bg-white hover:bg-slate-100'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              {/* Bold / Italic */}
              <div className="mb-2.5 flex gap-1.5">
                <button
                  type="button"
                  data-inspector-bold
                  onClick={() => applyStyle({ bold: !isBoldActive })}
                  className={`flex flex-1 items-center justify-center gap-1 rounded-lg border py-1.5 font-semibold transition ${
                    isBoldActive
                      ? 'border-indigo-500 bg-indigo-600 text-white'
                      : isDark
                        ? 'border-slate-700 bg-slate-900'
                        : 'border-slate-200 bg-white'
                  }`}
                >
                  <Bold className="h-3.5 w-3.5" />
                  {t('inspector.style.bold')}
                </button>
                <button
                  type="button"
                  data-inspector-italic
                  onClick={() => applyStyle({ italic: !isItalicActive })}
                  className={`flex flex-1 items-center justify-center gap-1 rounded-lg border py-1.5 font-semibold transition ${
                    isItalicActive
                      ? 'border-indigo-500 bg-indigo-600 text-white'
                      : isDark
                        ? 'border-slate-700 bg-slate-900'
                        : 'border-slate-200 bg-white'
                  }`}
                >
                  <Italic className="h-3.5 w-3.5" />
                  {t('inspector.style.italic')}
                </button>
              </div>

              {/* Fill color */}
              <div className="mb-1 text-[11px] font-medium opacity-70">
                {t('inspector.style.fillColor')}
              </div>
              <div className="mb-2.5 flex flex-wrap gap-1.5">
                {NODE_FILL_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => applyStyle({ bgColor: hex })}
                    style={{ backgroundColor: hex }}
                    className={`h-5 w-5 rounded-full border border-slate-400/50 transition hover:scale-110 ${
                      !isMulti && topic.style?.bgColor === hex ? 'ring-2 ring-indigo-500 ring-offset-1' : ''
                    }`}
                  />
                ))}
              </div>

              {/* Text color */}
              <div className="mb-1 text-[11px] font-medium opacity-70">
                {t('inspector.style.textColor')}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {NODE_TEXT_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => applyStyle({ textColor: hex })}
                    style={{ backgroundColor: hex }}
                    className={`h-5 w-5 rounded-full border border-slate-400/50 transition hover:scale-110 ${
                      topic.style?.textColor === hex ? 'ring-2 ring-indigo-500 ring-offset-1' : ''
                    }`}
                  />
                ))}
              </div>
                  </InspectorAccordion>
                ),

                image: (
                  <InspectorAccordion
                    id="image"
                    open={Boolean(openSections.image)}
                    onToggle={toggleSection}
                    sectionCls={sectionCls}
                    {...getSectionDragProps('topic', 'image')}
                    headerLeft={
                      <>
                        <ImagePlus className="h-3.5 w-3.5 text-indigo-500" />
                        <span>
                          {isMulti && selectedImageIds.length > 0
                            ? t('inspector.image.titleBatch', { count: selectedImageIds.length })
                      : t('inspector.image.title')}
                  </span>
                </>
              }
              headerRight={
                selectedImageIds.length > 0 ? (
                  <button
                    type="button"
                    onClick={() =>
                      isMulti
                        ? batchRemoveTopicImages(selectedImageIds)
                        : setTopicImage(topic.id, null)
                    }
                    className="flex items-center gap-1 text-[11px] text-rose-500 hover:underline"
                  >
                    <Trash2 className="h-3 w-3" />
                    {isMulti ? t('inspector.image.batchRemove') : t('common.remove')}
                  </button>
                ) : undefined
              }
            >

              {!isMulti && topic.image?.dataUrl && (
                <div
                  onClick={() => setLightboxImage(topic.image!)}
                  title={t('inspector.image.zoomTitle')}
                  className="group/prev relative mb-2.5 cursor-zoom-in overflow-hidden rounded-lg border border-slate-500/20"
                >
                  <img
                    src={topic.image.dataUrl}
                    alt={topic.image.name || 'node attachment'}
                    className="max-h-36 w-full bg-slate-950/5 object-contain"
                  />
                  <span className="absolute right-1.5 top-1.5 flex items-center gap-1 rounded bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-medium text-white opacity-0 transition group-hover/prev:opacity-100">
                    <Maximize2 className="h-2.5 w-2.5" />
                    {t('inspector.image.zoomBadge')}
                  </span>
                </div>
              )}

              {selectedImageIds.length > 0 && (
                <div className="mb-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="opacity-70">
                      {isMulti
                        ? t('inspector.image.widthBatch', { count: selectedImageIds.length })
                        : t('inspector.image.widthSingle')}
                    </span>
                    <span className="font-mono font-semibold text-indigo-500">
                      {activeImageWidth}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={64}
                    max={440}
                    step={4}
                    data-image-width-slider
                    value={activeImageWidth}
                    onChange={(e) => {
                      const nextW = Number(e.target.value);
                      if (isMulti) batchUpdateTopicImageWidth(selectedImageIds, nextW);
                      else updateTopicImageWidth(topic.id, nextW);
                    }}
                    className="w-full accent-indigo-600"
                  />
                  <div className="grid grid-cols-4 gap-1">
                    {[64, 140, 220, 320].map((w) => (
                      <button
                        key={w}
                        type="button"
                        data-image-width-preset={w}
                        onClick={() => {
                          if (isMulti) batchUpdateTopicImageWidth(selectedImageIds, w);
                          else updateTopicImageWidth(topic.id, w);
                        }}
                        className={`rounded-md border py-0.5 text-[10px] font-semibold transition ${
                          !isMulti && activeImageWidth === w
                            ? 'border-indigo-500 bg-indigo-500/15 text-indigo-500'
                            : isDark
                              ? 'border-slate-700 hover:bg-slate-800'
                              : 'border-slate-200 hover:bg-white'
                        }`}
                      >
                        {w}px
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {!isMulti && (
                <>
                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    className={`flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed py-2 text-xs font-medium transition ${
                      isDark
                        ? 'border-slate-700 hover:bg-slate-800'
                        : 'border-slate-300 hover:bg-white'
                    }`}
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    <span>
                      {topic.image ? t('inspector.image.replace') : t('inspector.image.upload')}
                    </span>
                  </button>
                  <div className="mt-1.5 text-center text-[10px] opacity-60">
                    {t('inspector.image.pastePrefix')}
                    <kbd className="rounded bg-slate-500/15 px-1 font-mono">Ctrl+V</kbd>
                    {t('inspector.image.pasteChild')}
                    <kbd className="rounded bg-slate-500/15 px-1 font-mono">Ctrl+Shift+V</kbd>
                    {t('inspector.image.pasteAttach')}
                  </div>
                </>
              )}
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleUploadImage(e)}
                className="hidden"
              />
                  </InspectorAccordion>
                ),
              };
              return topicSectionOrder.map((secId) => (
                <React.Fragment key={secId}>{topicSections[secId]}</React.Fragment>
              ));
            })()}

            {inspectorSectionExtensions.length > 0 &&
              (() => {
                const sectionCtx: InspectorSectionContext = {
                  workbook,
                  sheet,
                  theme,
                  locale,
                  selectedTopicId,
                  selectedTopicIds,
                  topic,
                  sectionCls,
                  isDark,
                };
                return inspectorSectionExtensions
                  .filter((ext) => ext.tab === 'topic' && (!ext.match || ext.match(sectionCtx)))
                  .map((ext) => (
                    <React.Fragment key={ext.id}>{ext.render(sectionCtx)}</React.Fragment>
                  ));
              })()}
          </>
          ) : (
            <div
              data-inspector-empty-selection="true"
              className={`rounded-xl border border-dashed px-4 py-8 text-center text-xs opacity-70 ${sectionCls}`}
            >
              {t('inspector.empty.noSelection')}
            </div>
          )
        ) : (
          /* Sheet & File Settings Tab (F7 Reorderable) */
          <>
            {(() => {
              const sheetSections: Record<InspectorSheetSectionId, React.ReactNode> = {
                'sheet-structure': (
                  <InspectorAccordion
                    id="sheet-structure"
                    open={Boolean(openSections['sheet-structure'])}
                    onToggle={toggleSection}
                    sectionCls={sectionCls}
                    {...getSectionDragProps('sheet', 'sheet-structure')}
                    headerLeft={
                      <>
                        <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-500" />
                        <span>{t('inspector.sheet.structure')}</span>
                      </>
                    }
                  >
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { value: 'mind-map', label: t('structure.mind-map') },
                    { value: 'logic-right', label: t('inspector.sheet.logicRight') },
                    { value: 'logic-left', label: t('inspector.sheet.logicLeft') },
                    { value: 'tree-chart', label: t('structure.tree-chart') },
                    { value: 'tree-table', label: t('structure.tree-table') },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    data-inspector-structure={s.value}
                    onClick={() => setStructure(s.value)}
                    className={`rounded-lg border py-2 text-xs font-semibold transition ${
                      viewMode === 'canvas' && sheet.structure === s.value
                        ? 'border-indigo-500 bg-indigo-600 text-white'
                        : isDark
                          ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                          : 'border-slate-200 bg-white hover:bg-slate-100'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
                <button
                  type="button"
                  data-inspector-structure="outliner"
                  onClick={() => setViewMode('outliner')}
                  title={t('toolbar.structure.outlinerTitle')}
                  className={`rounded-lg border py-2 text-xs font-semibold transition ${
                    viewMode === 'outliner'
                      ? 'border-indigo-500 bg-indigo-600 text-white'
                      : isDark
                        ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                        : 'border-slate-200 bg-white hover:bg-slate-100'
                  }`}
                >
                  {t('structure.outliner')}
                </button>
              </div>
              {workspaceViewExtensions.length > 0 && (
                <div
                  data-inspector-plugin-views
                  className="mt-2.5 border-t border-slate-400/15 pt-2.5"
                >
                  <div className="mb-1.5 text-[11px] font-semibold opacity-75">
                    {t('plugin.runtime.viewsHeading')}
                  </div>
                  <div className="space-y-1.5">
                    {workspaceViewExtensions.map((ext) => {
                      const modeKey = toPluginViewMode(ext.id);
                      const title = resolveLocalizedExtensionText(ext.title, locale, ext.id);
                      const isPrimaryActive = viewMode === modeKey;
                      const isSplitActive =
                        splitMode === 'view' && secondaryViewKind === modeKey;
                      return (
                        <div key={ext.id} className="flex items-center gap-1">
                          <button
                            type="button"
                            data-inspector-plugin-view={ext.id}
                            onClick={() => setViewMode(modeKey)}
                            className={`flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-left text-xs font-semibold transition ${
                              isPrimaryActive
                                ? 'border-indigo-500 bg-indigo-600 text-white'
                                : isDark
                                  ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                                  : 'border-slate-200 bg-white hover:bg-slate-100'
                            }`}
                          >
                            <PluginIcon icon={ext.icon} className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">{title}</span>
                          </button>
                          <button
                            type="button"
                            data-inspector-plugin-view-split={ext.id}
                            title={t('plugin.runtime.openInSplit')}
                            onClick={() => {
                              void setSplitMode('view', { keepNotePane: true }).then(() => {
                                setSecondaryViewKind(modeKey);
                              });
                            }}
                            className={`flex shrink-0 items-center justify-center rounded-lg border p-1.5 transition ${
                              isSplitActive
                                ? 'border-indigo-500 bg-indigo-500/15 text-indigo-500'
                                : isDark
                                  ? 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            <Columns2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              {viewMode === 'canvas' && isLogicStructure(sheet.structure) && (
                <div className="mt-2.5 border-t border-slate-400/15 pt-2.5">
                  <div className="mb-1.5 text-[11px] font-semibold opacity-75">
                    {t('inspector.sheet.logicLineStyle')}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { value: 'elbow', label: t('inspector.sheet.logicLineElbow') },
                        { value: 'curve', label: t('inspector.sheet.logicLineCurve') },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setLogicLineStyle(opt.value)}
                        className={`rounded-lg border px-1.5 py-1.5 text-[11px] font-semibold transition ${
                          (sheet.logicLineStyle ?? 'elbow') === opt.value
                            ? 'border-indigo-500 bg-indigo-500/15 text-indigo-500'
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
              )}
                  </InspectorAccordion>
                ),

                'sheet-link': (() => {
                  const fileLinkMode = workbook.linkSettings.displayMode;
                  const fileThumbSize = workbook.linkSettings.thumbnailSize;
                  const globalSummaryText = globalSettings.separateMediaLinkRules
                    ? t('toolbar.link.globalSeparateSummary', {
                        video: getLinkDisplayModeMeta(globalSettings.videoLinkDisplayMode, locale)
                          .shortLabel,
                        web: getLinkDisplayModeMeta(globalSettings.webpageLinkDisplayMode, locale)
                          .shortLabel,
                      })
                    : getLinkDisplayModeMeta(globalSettings.defaultLinkDisplayMode, locale)
                        .shortLabel;
                  const linkModeBadge =
                    fileLinkMode === 'inherit'
                      ? t('toolbar.link.followGlobal')
                      : getLinkDisplayModeMeta(fileLinkMode, locale).shortLabel;

                  return (
                    <InspectorAccordion
                      id="sheet-link"
                      open={Boolean(openSections['sheet-link'])}
                      onToggle={toggleSection}
                      sectionCls={sectionCls}
                      {...getSectionDragProps('sheet', 'sheet-link')}
                      headerLeft={
                        <>
                          <Link2 className="h-3.5 w-3.5 text-indigo-500" />
                          <span>{t('inspector.sheet.linkMode')}</span>
                        </>
                      }
                      headerRight={
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                            fileLinkMode !== 'inherit'
                              ? 'bg-indigo-500/15 text-indigo-500'
                              : isDark
                                ? 'bg-slate-800 text-slate-300'
                                : 'bg-slate-200/80 text-slate-600'
                          }`}
                        >
                          {linkModeBadge}
                        </span>
                      }
                    >
                      <select
                        data-inspector-file-link-mode
                        value={fileLinkMode}
                        onChange={(e) => {
                          const nextMode = e.target.value as 'inherit' | LinkDisplayMode;
                          setWorkbookLinkDisplayMode(nextMode);
                          if (nextMode === 'inherit') {
                            showToast(t('toolbar.link.toastFollowGlobal'));
                          } else {
                            showToast(
                              t('toolbar.link.toastSwitched', {
                                mode: getLinkDisplayModeMeta(nextMode, locale).label,
                              })
                            );
                          }
                        }}
                        className={`w-full rounded-lg border px-2.5 py-2 text-xs outline-none ${
                          isDark
                            ? 'border-slate-700 bg-slate-900 text-slate-100'
                            : 'border-slate-200 bg-white text-slate-800'
                        }`}
                      >
                        <option value="inherit">{t('inspector.sheet.linkModeInherit')}</option>
                        {(['both', 'title-only', 'thumbnail-only', 'url-raw'] as LinkDisplayMode[]).map(
                          (m) => (
                            <option key={m} value={m}>
                              {getLinkDisplayModeMeta(m, locale).label}
                            </option>
                          )
                        )}
                      </select>

                      <div
                        data-inspector-global-link-summary
                        className={`mt-2 rounded-lg border px-2.5 py-1.5 text-[11px] leading-snug ${
                          isDark
                            ? 'border-slate-800 bg-slate-900/70 text-slate-300'
                            : 'border-slate-200/80 bg-slate-50 text-slate-600'
                        }`}
                      >
                        {t('inspector.sheet.linkGlobalRule', { summary: globalSummaryText })}
                      </div>

                      <div className="mt-3">
                        <div className="mb-1.5 text-[11px] font-semibold opacity-75">
                          {t('toolbar.link.thumbSizeTitle')}
                        </div>
                        <div data-inspector-file-thumb-size className="grid grid-cols-5 gap-1">
                          {(
                            [
                              { value: 'inherit', label: t('toolbar.link.thumb.inherit') },
                              { value: 'xs', label: '64px' },
                              { value: 'sm', label: t('toolbar.link.thumb.sm') },
                              { value: 'md', label: t('toolbar.link.thumb.md') },
                              { value: 'lg', label: t('toolbar.link.thumb.lg') },
                            ] as { value: 'inherit' | ThumbnailSize; label: string }[]
                          ).map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              data-inspector-thumb-size={opt.value}
                              onClick={() => setWorkbookThumbnailSize(opt.value)}
                              className={`rounded-md py-1 text-xs font-medium transition ${
                                fileThumbSize === opt.value
                                  ? 'bg-indigo-600 text-white'
                                  : isDark
                                    ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <button
                        type="button"
                        data-batch-refresh-links
                        onClick={() => refreshAllLinksInSheet()}
                        className={`mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border py-1.5 text-xs font-semibold transition ${
                          isDark
                            ? 'border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-800'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <RefreshCw className="h-3.5 w-3.5 text-indigo-500" />
                        <span>{t('toolbar.link.batchRefresh')}</span>
                      </button>

                      {onOpenSettings && (
                        <button
                          type="button"
                          data-inspector-open-global-link-settings
                          onClick={onOpenSettings}
                          className="mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-indigo-500/30 py-1.5 text-xs font-semibold text-indigo-500 transition hover:bg-indigo-500/10"
                        >
                          <Settings className="h-3.5 w-3.5" />
                          <span>{t('toolbar.link.openGlobalSettings')}</span>
                        </button>
                      )}
                    </InspectorAccordion>
                  );
                })(),

                'sheet-handdrawn': (
                  <InspectorAccordion
                    id="sheet-handdrawn"
                    open={Boolean(openSections['sheet-handdrawn'])}
                    onToggle={toggleSection}
                    sectionCls={sectionCls}
                    {...getSectionDragProps('sheet', 'sheet-handdrawn')}
                    headerLeft={
                      <>
                        <PenTool className="h-3.5 w-3.5 text-indigo-500" />
                        <span>{t('inspector.sheet.handDrawn')}</span>
                      </>
                    }
              headerRight={
                <button
                  type="button"
                  data-toggle-hand-drawn
                  onClick={toggleHandDrawn}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                    sheet.handDrawn
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : isDark
                        ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                  }`}
                >
                  {sheet.handDrawn
                    ? t('inspector.sheet.handDrawnOn')
                    : t('inspector.sheet.handDrawnOff')}
                </button>
              }
            >
              <p className="text-[11px] leading-relaxed opacity-65">
                {t('inspector.sheet.handDrawnDesc')}
              </p>
                  </InspectorAccordion>
                ),

                'sheet-themes': (
                  <InspectorAccordion
                    id="sheet-themes"
                    open={Boolean(openSections['sheet-themes'])}
                    onToggle={toggleSection}
                    sectionCls={sectionCls}
                    {...getSectionDragProps('sheet', 'sheet-themes')}
                    headerLeft={<span>{t('inspector.sheet.themes')}</span>}
              headerRight={
                onOpenCustomTheme ? (
                  <button
                    type="button"
                    data-inspector-open-custom-theme
                    onClick={() => onOpenCustomTheme(null)}
                    className="flex items-center gap-1 rounded-md bg-indigo-500/15 px-2 py-0.5 text-[11px] font-semibold text-indigo-500 transition hover:bg-indigo-500/25"
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>{t('inspector.sheet.customPalette')}</span>
                  </button>
                ) : undefined
              }
            >
              <div className="space-y-1.5">
                {allThemes.map((themeItem) => (
                  <div
                    key={themeItem.id}
                    className={`flex items-center justify-between rounded-lg border transition ${
                      sheet.themeId === themeItem.id
                        ? 'border-indigo-500 bg-indigo-500/15 text-indigo-500'
                        : isDark
                          ? 'border-slate-800 bg-slate-900 hover:bg-slate-800'
                          : 'border-slate-200 bg-white hover:bg-slate-100'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setTheme(themeItem.id)}
                      className="flex min-w-0 flex-1 items-center justify-between gap-2 px-3 py-2 text-xs font-medium"
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate">{getThemeDisplayName(themeItem, locale)}</span>
                        {themeItem.isCustom && (
                          <span className="shrink-0 rounded bg-indigo-500/15 px-1 py-0.2 text-[9px] font-bold text-indigo-500">
                            {t('common.custom')}
                          </span>
                        )}
                      </span>
                      <div className="flex shrink-0 gap-1">
                        {themeItem.branchColors.slice(0, 4).map((c, idx) => (
                          <span
                            key={`${themeItem.id}-${idx}-${c}`}
                            className="h-3 w-3 rounded-full"
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </button>
                    {themeItem.isCustom && onOpenCustomTheme && (
                      <button
                        type="button"
                        onClick={() => onOpenCustomTheme(themeItem.id)}
                        title={t('inspector.sheet.editCustomTheme')}
                        className="mr-1.5 rounded p-1 opacity-55 transition hover:bg-slate-500/20 hover:opacity-100"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {onOpenCustomTheme && (
                <button
                  type="button"
                  onClick={() => onOpenCustomTheme(null)}
                  className={`mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed py-1.5 text-xs font-semibold transition ${
                    isDark
                      ? 'border-slate-700 text-indigo-400 hover:bg-slate-800'
                      : 'border-slate-300 text-indigo-600 hover:bg-slate-100'
                  }`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t('inspector.sheet.newThemeFromPalette')}</span>
                </button>
              )}
                  </InspectorAccordion>
                ),
              };
              return sheetSectionOrder.map((secId) => (
                <React.Fragment key={secId}>{sheetSections[secId]}</React.Fragment>
              ));
            })()}

            {inspectorSectionExtensions.length > 0 &&
              (() => {
                const sectionCtx: InspectorSectionContext = {
                  workbook,
                  sheet,
                  theme,
                  locale,
                  selectedTopicId,
                  selectedTopicIds,
                  topic,
                  sectionCls,
                  isDark,
                };
                return inspectorSectionExtensions
                  .filter((ext) => ext.tab === 'sheet' && (!ext.match || ext.match(sectionCtx)))
                  .map((ext) => (
                    <React.Fragment key={ext.id}>{ext.render(sectionCtx)}</React.Fragment>
                  ));
              })()}
          </>
        )}
      </div>
    </aside>
  );
};
