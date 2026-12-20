import { produce } from 'immer';
import { nanoid } from 'nanoid';
import { create } from 'zustand';
import {
  computeInkLayerLocalBounds,
  getDefaultInkLayerName,
  getLegacyInkLayerName,
  LEGACY_STROKES_LAYER_ID,
} from '../core/inkStrokes';
import {
  detectPreliminaryMediaType,
  formatUrlFallbackTitle,
} from '../core/linkDisplay';
import { cycleTaskStatus, toggleMarkerList } from '../core/markers';
import { getJotbrinkTemplateById, JOTBRINK_TEMPLATES } from '../core/templates';
import {
  addChildTopic,
  addFloatingTopic,
  addSiblingTopic,
  clearSheetTopics,
  cloneSubtreeData,
  collapseAllTopics,
  collectSiblingIds,
  collectSubtreeIds,
  createBlankWorkbook,
  createNewSheet,
  createRootTopic,
  createSheetId,
  createWelcomeWorkbook,
  createWorkbookId,
  deleteTopic,
  detachTopicToFloating,
  expandAllTopics,
  expandAncestors,
  expandTopicsToDepth,
  filterTopLevelTopicIds,
  getActiveSheet,
  getFallbackTopicId,
  hasAnyCollapsedTopic,
  hasRootTopic,
  indentTopic,
  insertParsedForestUnder,
  insertSubtreeUnder,
  isLogicStructure,
  moveTopic,
  outdentTopic,
  reorderSibling,
  replaceRootWithParsedBranch,
  replaceRootWithSubtree,
  resolveLogicBranchOwnerId,
  searchWorkbookMatches,
  toggleCollapse,
  type SerializedSubtree,
} from '../core/treeOps';
import type {
  BoundaryItem,
  FilterPreset,
  InkLayerItem,
  LinkDisplayMode,
  LogicLineStyle,
  NodeSize,
  RelationshipItem,
  SearchFilterState,
  SecondaryViewKind,
  StrokeItem,
  StructureType,
  SummaryItem,
  TaskStatus,
  ThumbnailSize,
  TopicImageAttachment,
  TopicStyleOverride,
  TweetCardWidth,
  ViewMode,
  Workbook,
} from '../core/types';
import {
  isOrderEqual,
  reorderArrayByIds,
  reorderItemsByIds,
  type DropInsertPosition,
} from '../core/uiReorder';
import { exportSheetToMarkdown, parseMarkdownToForest } from '../io/markdownCodec';
import {
  countSubtreeTopics,
  type SnapshotTrigger,
  type WorkbookSnapshotMeta,
  type WorkbookSnapshotRecord,
} from '../core/versionHistory';
import { mergeWorkbooksThreeWay } from '../core/collabSync';
import { createWorkbookSnapshot } from './historyClient';
import { fetchLinkPreview } from './linkFetcher';
import {
  deleteWorkbookFromDb,
  fetchHostActiveWorkbookId,
  flushWorkbookBeacon,
  getLastDiskWorkbooksDir,
  listWorkbookSummaries,
  loadLastWorkbookId,
  loadOpenWorkbookIds,
  loadWorkbook,
  pushWorkbookToCollabServer,
  saveLastWorkbookId,
  saveOpenWorkbookIds,
  saveWorkbook,
  saveWorkbookLocalCache,
} from './storage';
import { getActiveLocale, isChineseLocale } from '../i18n/core';
import { t } from '../i18n/messages';
import { useSettingsStore } from './useSettingsStore';

const MAX_HISTORY = 60;
const PLACEHOLDER_TITLES = new Set([
  '主要主題',
  '子主題',
  '分支主題',
  '空白主題',
  '自由主題',
  '主要主题',
  '子主题',
  '分支主题',
  '空白主题',
  '自由主题',
  'Main Topic',
  'Subtopic',
  'Branch Topic',
  'Blank Topic',
  'Floating Topic',
  '',
]);

export type SplitMode = 'off' | 'workbook' | 'view' | 'note';
export type { SecondaryViewKind };

export interface TopicBatchPatchInput {
  sheetId?: string;
  topicId: string;
  patch: {
    title?: string;
    titleManuallyEdited?: boolean;
    labels?: string[];
    addLabels?: string[];
    removeLabels?: string[];
    taskStatus?: TaskStatus;
    markers?: string[];
    toggleMarkers?: string[];
    priority?: number | null;
    note?: string;
  };
}

export interface CanvasGroupMoveItem {
  topicId: string;
  kind: 'move-floating' | 'offset-main' | 'offset-root' | 'detach';
  x?: number;
  y?: number;
  freeOffset?: { dx: number; dy: number } | null;
  side?: 'left' | 'right';
  logicSide?: 'left' | 'right';
}

export interface NotePinTarget {
  workbookId: string;
  sheetId: string;
  topicId: string;
}

export interface WorkspacePaneLayout {
  leftPercent: number;
  notePercent: number;
  rightPercent: number;
}

const NOTE_PANE_RATIO_STORAGE_KEY = 'jotbrink:notePaneRatio';
const MIN_PANE_RATIO = 0.18;

function readInitialNotePaneRatio(): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 0.3;
    const raw = Number(window.localStorage.getItem(NOTE_PANE_RATIO_STORAGE_KEY));
    if (Number.isFinite(raw) && raw >= MIN_PANE_RATIO && raw <= 0.65) {
      return raw;
    }
  } catch {
    // Ignore storage read failures
  }
  return 0.3;
}

function persistNotePaneRatio(ratio: number): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(NOTE_PANE_RATIO_STORAGE_KEY, String(ratio));
    }
  } catch {
    // Ignore storage write failures
  }
}

export function computeWorkspacePaneLayout(
  splitRatio: number,
  notePaneRatio: number,
  hasNote: boolean,
  hasSecondary: boolean
): WorkspacePaneLayout {
  if (!hasNote && !hasSecondary) {
    return { leftPercent: 100, notePercent: 0, rightPercent: 0 };
  }
  if (hasNote && !hasSecondary) {
    const note = Math.min(0.65, Math.max(MIN_PANE_RATIO, notePaneRatio));
    return { leftPercent: (1 - note) * 100, notePercent: note * 100, rightPercent: 0 };
  }
  if (!hasNote && hasSecondary) {
    const left = Math.min(0.78, Math.max(0.22, splitRatio));
    return { leftPercent: left * 100, notePercent: 0, rightPercent: (1 - left) * 100 };
  }
  const note = Math.min(0.55, Math.max(MIN_PANE_RATIO, notePaneRatio));
  const rem = 1 - note;
  const clampedSplit = Math.min(0.78, Math.max(0.22, splitRatio));
  let left = rem * clampedSplit;
  let right = rem * (1 - clampedSplit);
  if (left < MIN_PANE_RATIO) {
    left = MIN_PANE_RATIO;
    right = Math.max(MIN_PANE_RATIO, 1 - note - left);
  } else if (right < MIN_PANE_RATIO) {
    right = MIN_PANE_RATIO;
    left = Math.max(MIN_PANE_RATIO, 1 - note - right);
  }
  const adjustedNote = Math.max(MIN_PANE_RATIO, 1 - left - right);
  const sum = left + adjustedNote + right;
  return {
    leftPercent: (left / sum) * 100,
    notePercent: (adjustedNote / sum) * 100,
    rightPercent: (right / sum) * 100,
  };
}

interface PerWorkbookRuntime {
  past: Workbook[];
  future: Workbook[];
  selectedTopicId: string | null;
  focusedTopicId: string | null;
  viewMode: ViewMode;
}

export interface WorkbookSummary {
  id: string;
  name: string;
  updatedAt: number;
  topicCount: number;
  sheetCount: number;
  structure: StructureType;
  linkDisplayMode: 'inherit' | LinkDisplayMode;
}

function summarizeWorkbook(wb: Workbook): WorkbookSummary {
  const sheet = getActiveSheet(wb);
  const totalTopics = wb.sheets.reduce((sum, s) => sum + Object.keys(s.topics).length, 0);
  return {
    id: wb.id,
    name: wb.name,
    updatedAt: wb.updatedAt,
    topicCount: totalTopics,
    sheetCount: wb.sheets.length,
    structure: sheet.structure,
    linkDisplayMode: wb.linkSettings.displayMode,
  };
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
const SYNC_CHANNEL_NAME = 'jotbrink-sync-v1';

function broadcastWorkbookOverChannel(originClientId: string, wb: Workbook): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
    ch.postMessage({
      type: 'workbook_updated',
      originClientId,
      workbookId: wb.id,
      revision: wb.revision ?? 1,
      workbook: wb,
    });
    ch.close();
  } catch {
    // ignore BroadcastChannel errors
  }
}

export interface CollabStatusState {
  connected: boolean;
  connectedClients: number;
  sameWorkbookPeers: number;
}

const INITIAL_SEARCH_STATE: SearchFilterState = {
  open: false,
  query: '',
  preset: 'all',
  tagFilter: null,
  activeMatchIndex: 0,
};

interface WorkbookState {
  initialized: boolean;
  workbook: Workbook;
  workbookList: WorkbookSummary[];
  /** 多檔案頂部分頁常駐開啟中的檔案 ID 與快取 */
  openWorkbookIds: string[];
  openWorkbooks: Record<string, Workbook>;
  workbookRuntimes: Record<string, PerWorkbookRuntime>;
  /** 左右並排 Split View 與獨立 MD 備註分頁狀態（四區並存：左畫布 + 中 MD 備註 + 右副視圖/插件 + 最右檢查器） */
  splitMode: SplitMode;
  splitRatio: number;
  /** 獨立開關的 MD 備註欄（不與 splitMode='view'/'workbook' 或 inspectorOpen 互斥） */
  notePaneOpen: boolean;
  /** MD 備註欄寬度比例（0.18 ~ 0.65，預設 0.30） */
  notePaneRatio: number;
  activePane: 'left' | 'right';
  leftWorkbookId: string;
  rightWorkbookId: string | null;
  secondaryViewKind: SecondaryViewKind;
  notePinnedTarget: NotePinTarget | null;
  selectedTopicId: string | null;
  /** 多選節點 ID 陣列（框選或 Ctrl+Click 批次操作） */
  selectedTopicIds: string[];
  editingTopicId: string | null;
  /** 全域圖片燈箱預覽 */
  lightboxImage: TopicImageAttachment | null;
  viewMode: ViewMode;
  inspectorOpen: boolean;
  /** Phase 11.1: XMind 風格左側可收合綱要導覽面板（預設開啟） */
  outlineSidebarOpen: boolean;
  outlineSearchFocusSeq: number;
  zenMode: boolean;
  minimapOpen: boolean;
  commandPaletteOpen: boolean;
  focusedTopicId: string | null;
  linkingSourceId: string | null;
  search: SearchFilterState;
  focusTopicSignal: { topicId: string; seq: number } | null;
  /** Phase 11.2: 塗鴉圖層選取／定位／編輯信號（與左側圖層面板雙向同步） */
  selectedInkLayerId: string | null;
  focusInkLayerSignal: { layerId: string; seq: number } | null;
  editInkLayerSignal: { layerId: string; seq: number } | null;
  clipboardSubtree: SerializedSubtree | null;
  clipboardSubtreeMarkdown: string | null;
  past: Workbook[];
  future: Workbook[];
  measuredSizes: Record<string, NodeSize>;
  measureEpoch: number;
  saveStatus: 'idle' | 'saving' | 'saved';
  hasPendingSave: boolean;
  diskSynced: boolean;
  diskWorkbooksDir: string | null;
  activeAgentTasksCount: number;
  historySeq: number;
  /** L2 多視窗與多 Agent 協同同步狀態 */
  collabClientId: string;
  collabStatus: CollabStatusState;
  syncedBaseWorkbooks: Record<string, Workbook>;
  toastMessage: string | null;

  // Lifecycle, Persistence & Files
  initApp: () => Promise<void>;
  flushPendingSave: (useBeacon?: boolean) => Promise<void>;
  setCollabStatus: (patch: Partial<CollabStatusState>) => void;
  applyRemoteWorkbookSync: (
    remoteWb: Workbook,
    options?: {
      source?: string;
      isAgentOp?: boolean;
      summary?: string;
      addedLinks?: Array<{ sheetId: string; topicId: string; url: string }>;
    }
  ) => void;
  beginAgentTask: () => void;
  endAgentTask: () => void;
  createSafetySnapshot: (
    trigger: SnapshotTrigger,
    label: string,
    options?: { pinned?: boolean; silent?: boolean; workbookOverride?: Workbook }
  ) => Promise<WorkbookSnapshotMeta | null>;
  restoreFromSnapshot: (snapshot: WorkbookSnapshotRecord) => Promise<void>;
  saveSnapshotAsNewWorkbook: (snapshot: WorkbookSnapshotRecord) => Promise<void>;
  bumpHistorySeq: () => void;
  createNewWorkbook: (name?: string) => Promise<void>;
  openWorkbook: (id: string) => Promise<void>;
  switchWorkbookTab: (id: string) => Promise<void>;
  closeWorkbookTab: (id: string) => Promise<void>;
  reorderWorkbookTabs: (sourceId: string, targetId: string, position: DropInsertPosition) => void;
  renameWorkbook: (name: string) => void;
  duplicateWorkbook: (id: string) => Promise<void>;
  removeWorkbook: (id: string) => Promise<void>;
  importWorkbookObject: (wb: Workbook) => Promise<void>;
  createWorkbookFromMarkdown: (
    name: string,
    markdown: string,
    options?: {
      structure?: StructureType;
      logicLineStyle?: LogicLineStyle;
      themeId?: string;
      sheetTitle?: string;
    }
  ) => Promise<Workbook>;
  registerRemoteCreatedWorkbook: (
    wb: Workbook,
    options?: { source?: string; openInUi?: boolean }
  ) => void;
  createWorkbookFromTemplate: (templateId: string) => Promise<void>;

  // Multi-Pane Split View & Independent Markdown Note Split
  setSplitMode: (mode: SplitMode, options?: { keepNotePane?: boolean }) => Promise<void>;
  setNotePaneOpen: (open: boolean) => void;
  toggleNotePane: () => void;
  setNotePaneRatio: (ratio: number) => void;
  openNoteInSplit: (topicId?: string, pin?: boolean) => void;
  setNotePinnedTarget: (target: NotePinTarget | null) => void;
  setSplitRatio: (ratio: number) => void;
  setSecondaryViewKind: (kind: SecondaryViewKind) => void;
  setRightWorkbookId: (workbookId: string) => Promise<void>;
  setActivePane: (pane: 'left' | 'right', selectTopicId?: string) => Promise<void>;
  updateNoteOnTarget: (target: NotePinTarget, note: string) => void;
  copySelectedBranchToOtherPane: () => Promise<boolean>;

  // Multi-Sheet Tabs
  switchSheet: (sheetId: string) => void;
  addSheet: (title?: string) => void;
  renameSheet: (sheetId: string, title: string) => void;
  duplicateSheet: (sheetId: string) => void;
  removeSheet: (sheetId: string) => void;
  reorderSheets: (sourceId: string, targetId: string, position: DropInsertPosition) => void;

  // View Mode, Inspector, Structure, Theme & Per-File Link Settings
  setViewMode: (mode: ViewMode) => void;
  setInspectorOpen: (open: boolean) => void;
  toggleInspector: () => void;
  setOutlineSidebarOpen: (open: boolean) => void;
  toggleOutlineSidebar: () => void;
  focusOutlineSearch: () => void;
  toggleZenMode: () => void;
  setZenMode: (open: boolean) => void;
  toggleMinimap: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  drillDownTopic: (topicId: string) => void;
  exitDrillDown: () => void;
  setStructure: (structure: StructureType) => void;
  toggleLogicDirection: () => void;
  flipLogicBranchSide: (topicIds?: string[]) => number;
  setLogicLineStyle: (style: LogicLineStyle) => void;
  toggleLogicLineStyle: () => void;
  setTheme: (themeId: string) => void;
  toggleHandDrawn: () => void;
  setWorkbookLinkDisplayMode: (mode: 'inherit' | LinkDisplayMode) => void;
  setWorkbookThumbnailSize: (size: 'inherit' | ThumbnailSize) => void;

  // Topic Editing, Multi-Select & Tree Ops
  selectTopic: (id: string | null) => void;
  toggleTopicSelection: (id: string) => void;
  setSelectedTopicIds: (ids: string[]) => void;
  selectSubtree: (topicId: string) => void;
  selectSiblings: (topicId: string) => void;
  selectAllTopics: () => void;
  clearMultiSelection: () => void;
  batchUpdateTopicStyle: (ids: string[], patch: Partial<TopicStyleOverride>) => void;
  batchResetStyle: (ids: string[]) => void;
  batchToggleMarker: (ids: string[], markerId: string) => void;
  batchSetTaskStatus: (ids: string[], status: TaskStatus) => void;
  batchAddLabel: (ids: string[], label: string) => void;
  batchRemoveTopics: (ids: string[]) => void;
  startEditing: (id: string) => void;
  stopEditing: () => void;
  updateTopicTitle: (id: string, title: string, manual?: boolean) => void;
  addChild: (parentId?: string, enterEdit?: boolean) => string | null;
  addSibling: (targetId?: string, position?: 'after' | 'before', enterEdit?: boolean) => string | null;
  createRootTopicAction: (title?: string, enterEdit?: boolean) => string;
  clearCanvasTopics: () => void;
  removeTopic: (topicId: string) => void;
  moveTopicAction: (
    sourceId: string,
    targetId: string,
    placement: 'child' | 'before' | 'after',
    preferredSide?: 'left' | 'right'
  ) => void;
  batchMoveTopicsToTarget: (
    topicIds: string[],
    targetId: string,
    placement: 'child' | 'before' | 'after',
    preferredSide?: 'left' | 'right'
  ) => number;
  batchMoveTopicsOnCanvas: (moves: CanvasGroupMoveItem[]) => number;
  reorderTopic: (topicId: string, direction: 'up' | 'down') => void;
  indentTopicAction: (topicId: string) => void;
  outdentTopicAction: (topicId: string) => void;
  toggleTopicCollapse: (topicId: string) => void;
  expandAllTopicsAction: () => void;
  collapseAllTopicsAction: () => void;
  toggleExpandCollapseAll: () => void;
  expandToDepthAction: (maxDepth: number) => void;

  // Floating Topics & Free Branch Offsets
  createFloatingTopic: (x: number, y: number, title?: string) => string;
  moveFloatingTopic: (topicId: string, x: number, y: number) => void;
  detachTopicAction: (topicId: string, worldPos?: { x: number; y: number }) => boolean;
  setMainBranchFreeOffset: (
    topicId: string,
    offset: { dx: number; dy: number } | null,
    sideOverride?: 'left' | 'right',
    logicSideOverride?: 'left' | 'right'
  ) => void;
  setRootFreeOffset: (offset: { dx: number; dy: number } | null) => void;
  resetAllBranchOffsets: () => void;

  // Styles, Markers, Tasks, Tags, Notes & Images
  updateTopicStyle: (topicId: string, patch: Partial<TopicStyleOverride>) => void;
  resetTopicStyle: (topicId: string) => void;
  toggleTopicMarker: (topicId: string, markerId: string) => void;
  setTopicTaskStatus: (topicId: string, status: TaskStatus) => void;
  cycleTopicTaskStatus: (topicId: string) => void;
  addTopicLabel: (topicId: string, label: string) => void;
  removeTopicLabel: (topicId: string, label: string) => void;
  renameTopicLabel: (topicId: string, oldLabel: string, newLabel: string) => boolean;
  renameLabelAcrossWorkbook: (
    oldLabel: string,
    newLabel: string
  ) => { updatedTopics: number; merged: boolean };
  deleteLabelAcrossWorkbook: (label: string) => number;
  setTopicNote: (topicId: string, note: string) => void;
  setTopicImage: (topicId: string, image: TopicImageAttachment | null) => void;
  pasteImageAttachment: (
    image: TopicImageAttachment,
    targetTopicId?: string,
    options?: {
      forceChild?: boolean;
      floatingPos?: { x: number; y: number };
      replaceExisting?: boolean;
    }
  ) => string | null;
  updateTopicImageWidth: (topicId: string, width: number) => void;
  batchUpdateTopicImageWidth: (ids: string[], width: number) => void;
  batchRemoveTopicImages: (ids: string[]) => void;
  setLightboxImage: (image: TopicImageAttachment | null) => void;
  setTopicCallout: (topicId: string, text: string, bgColor?: string) => void;
  removeTopicCallout: (topicId: string) => void;

  // Visual Elements: Boundary, Summary, Relationship
  toggleBoundary: (topicId: string, title?: string) => void;
  updateBoundary: (boundaryId: string, patch: Partial<Omit<BoundaryItem, 'id' | 'topicId'>>) => void;
  removeBoundary: (boundaryId: string) => void;
  addSummaryForTopic: (parentTopicId: string, title?: string) => void;
  updateSummary: (summaryId: string, patch: Partial<Omit<SummaryItem, 'id' | 'parentTopicId'>>) => void;
  removeSummary: (summaryId: string) => void;
  startRelationshipLinking: (sourceTopicId: string) => void;
  cancelRelationshipLinking: () => void;
  completeRelationshipTo: (targetTopicId: string) => string | null;
  updateRelationship: (relId: string, patch: Partial<Omit<RelationshipItem, 'id'>>) => void;
  resetRelationshipCurve: (relId: string) => void;
  removeRelationship: (relId: string) => void;

  // Phase 11, 11.1 & 11.2: World-Space Freehand Ink Strokes & PureRef Ink Layer Manager
  addStrokeAction: (stroke: StrokeItem) => void;
  removeStrokeAction: (strokeId: string) => void;
  clearStrokesAction: () => void;
  selectInkLayer: (layerId: string | null) => void;
  focusInkLayer: (layerId: string) => void;
  requestEditInkLayer: (layerId: string) => void;
  consumeFocusTopicSignal: (seq: number) => void;
  consumeFocusInkLayerSignal: (seq: number) => void;
  consumeEditInkLayerSignal: (seq: number) => void;
  addStrokeToInkLayer: (layerId: string, stroke: StrokeItem, layerName?: string) => void;
  removeStrokeFromInkLayer: (layerId: string, strokeId: string) => void;
  updateInkLayerTransform: (
    layerId: string,
    patch: { x?: number; y?: number; rotation?: number }
  ) => void;
  renameInkLayer: (layerId: string, name: string) => void;
  toggleInkLayerVisibility: (layerId: string) => void;
  toggleInkLayerLock: (layerId: string) => void;
  reorderInkLayer: (layerId: string, direction: 'up' | 'down') => void;
  moveInkLayerByDrag: (sourceId: string, targetId: string, visualPosition: DropInsertPosition) => void;
  duplicateInkLayer: (layerId: string) => string | null;
  removeInkLayer: (layerId: string) => void;
  clearAllInkLayers: () => void;

  // Subtree Clipboard & Structured Text Paste
  copySubtree: (topicId?: string) => string | null;
  cutSubtree: (topicId?: string) => string | null;
  pasteSubtree: (targetParentId?: string | null, options?: { replaceRoot?: boolean }) => boolean;
  pasteStructuredText: (
    text: string,
    targetParentId?: string | null,
    options?: { replaceRoot?: boolean }
  ) => boolean;

  // Search & Filter
  openSearch: () => void;
  closeSearch: () => void;
  setSearchQuery: (query: string) => void;
  setFilterPreset: (preset: FilterPreset) => void;
  setTagFilter: (tag: string | null) => void;
  stepSearchMatch: (delta: 1 | -1) => void;
  jumpToMatch: (sheetId: string, topicId: string) => void;

  // Smart Link Paste & Card Controls
  pasteUrls: (
    urls: string[],
    targetTopicId?: string | null,
    options?: { sheetId?: string }
  ) => string[];
  applyTopicsPatch: (items: TopicBatchPatchInput[]) => number;
  attachLinkToTopic: (topicId: string, url: string) => void;
  setTopicLinkDisplayOverride: (topicId: string, mode: 'inherit' | LinkDisplayMode) => void;
  batchSetTopicLinkDisplayOverride: (ids: string[], mode: 'inherit' | LinkDisplayMode) => void;
  setTopicTweetWidth: (topicId: string, width: TweetCardWidth) => void;
  batchSetTopicTweetWidth: (ids: string[], width: TweetCardWidth) => void;
  refreshTopicLink: (topicId: string) => void;
  batchRefreshTopicLinks: (ids: string[]) => void;
  refreshAllLinksInSheet: () => void;
  setTopicLinkCustomThumbnail: (topicId: string, thumbnailDataUrl: string) => void;
  detachTopicLink: (topicId: string) => void;

  // History & Layout Measurement
  undo: () => void;
  redo: () => void;
  reportNodeSize: (id: string, size: NodeSize) => void;
  clearMeasuredSizes: () => void;
  showToast: (message: string) => void;
}

const initialWb = createWelcomeWorkbook(getActiveLocale());

export const useWorkbookStore = create<WorkbookState>((set, get) => {
  const performSaveNow = async (wb: Workbook) => {
    await saveWorkbookLocalCache(wb);
    const { collabClientId, syncedBaseWorkbooks } = get();
    const baseWb = syncedBaseWorkbooks[wb.id] ?? null;
    const baseRevision = baseWb?.revision ?? wb.revision ?? 0;

    // Prefer L2 authoritative push (serial queue + 3-way merge + targeted SSE notify to same-workbook peers)
    const pushed = await pushWorkbookToCollabServer({
      clientId: collabClientId,
      workbook: wb,
      baseRevision,
      baseWorkbook: baseWb,
    });

    let finalWb = wb;
    let diskSynced = false;

    if (pushed?.ok) {
      finalWb = pushed.workbook;
      diskSynced = true;
      await saveWorkbookLocalCache(finalWb);
      broadcastWorkbookOverChannel(collabClientId, finalWb);
    } else {
      const res = await saveWorkbook(wb);
      diskSynced = res.diskSynced;
      broadcastWorkbookOverChannel(collabClientId, wb);
    }

    set((state) => {
      const summary = summarizeWorkbook(finalWb);
      const others = state.workbookList.filter((item) => item.id !== finalWb.id);
      const isCurrentActive = state.workbook.id === finalWb.id;
      const shouldAdoptMerged = Boolean(pushed?.merged);
      const nextActiveWb = isCurrentActive
        ? shouldAdoptMerged
          ? finalWb
          : { ...state.workbook, revision: finalWb.revision }
        : state.workbook;
      const nextOpenWb = shouldAdoptMerged
        ? finalWb
        : state.openWorkbooks[finalWb.id]
          ? { ...state.openWorkbooks[finalWb.id], revision: finalWb.revision }
          : finalWb;

      return {
        workbook: nextActiveWb,
        openWorkbooks: { ...state.openWorkbooks, [finalWb.id]: nextOpenWb },
        syncedBaseWorkbooks: {
          ...state.syncedBaseWorkbooks,
          [finalWb.id]: structuredClone(finalWb),
        },
        saveStatus: 'saved',
        hasPendingSave: false,
        diskSynced: diskSynced || state.diskSynced,
        diskWorkbooksDir: getLastDiskWorkbooksDir() ?? state.diskWorkbooksDir,
        workbookList: [summary, ...others].sort((a, b) => b.updatedAt - a.updatedAt),
        ...(shouldAdoptMerged && isCurrentActive
          ? { measureEpoch: state.measureEpoch + 1 }
          : {}),
      };
    });

    if (pushed?.merged) {
      get().showToast(t('store.sync.autoMerged', { rev: pushed.revision }));
    }
  };

  const scheduleSave = (wb: Workbook) => {
    set({ saveStatus: 'saving', hasPendingSave: true });
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void performSaveNow(wb);
    }, 300);
  };

  let nextFocusSignalSeq = 1;
  const allocateFocusSignalSeq = () => nextFocusSignalSeq++;

  const commit = (
    updater: (draft: Workbook) => void,
    options: { recordHistory?: boolean; extraState?: Partial<WorkbookState> } = {}
  ) => {
    const { recordHistory = true, extraState = {} } = options;
    const prev = get().workbook;
    const next = produce(prev, (draft) => {
      updater(draft);
      draft.updatedAt = Date.now();
    });

    if (next === prev) {
      if (Object.keys(extraState).length > 0) set(extraState);
      return;
    }

    set((state) => ({
      ...extraState,
      workbook: next,
      openWorkbooks: { ...state.openWorkbooks, [next.id]: next },
      past: recordHistory ? [...state.past.slice(-(MAX_HISTORY - 1)), prev] : state.past,
      future: recordHistory ? [] : state.future,
    }));

    scheduleSave(next);
  };

  const snapshotCurrentRuntime = (state: WorkbookState): PerWorkbookRuntime => ({
    past: state.past,
    future: state.future,
    selectedTopicId: state.selectedTopicId,
    focusedTopicId: state.focusedTopicId,
    viewMode: state.viewMode,
  });

  const activateWorkbookInState = (
    targetWb: Workbook,
    options: {
      forcePane?: 'left' | 'right';
      selectTopicId?: string;
      extraState?: Partial<WorkbookState>;
    } = {}
  ) => {
    set((state) => {
      const prevWb = state.workbook;
      const nextRuntimes: Record<string, PerWorkbookRuntime> = {
        ...state.workbookRuntimes,
        [prevWb.id]: snapshotCurrentRuntime(state),
      };
      const nextOpenWorkbooks: Record<string, Workbook> = {
        ...state.openWorkbooks,
        [prevWb.id]: prevWb,
        [targetWb.id]: targetWb,
      };
      const nextOpenIds = state.openWorkbookIds.includes(targetWb.id)
        ? state.openWorkbookIds
        : [...state.openWorkbookIds, targetWb.id];
      void saveOpenWorkbookIds(nextOpenIds);

      const restoredRt = nextRuntimes[targetWb.id];
      const activeSheet = getActiveSheet(targetWb);
      const validSelected =
        options.selectTopicId && activeSheet.topics[options.selectTopicId]
          ? options.selectTopicId
          : restoredRt?.selectedTopicId && activeSheet.topics[restoredRt.selectedTopicId]
            ? restoredRt.selectedTopicId
            : hasRootTopic(activeSheet)
              ? activeSheet.rootTopicId
              : null;
      const validFocused =
        restoredRt?.focusedTopicId && activeSheet.topics[restoredRt.focusedTopicId]
          ? restoredRt.focusedTopicId
          : null;

      const targetPane = options.forcePane ?? state.activePane;
      const nextLeftId =
        state.splitMode === 'workbook'
          ? targetPane === 'left'
            ? targetWb.id
            : state.leftWorkbookId
          : targetWb.id;
      const nextRightId =
        state.splitMode === 'workbook' && targetPane === 'right'
          ? targetWb.id
          : state.rightWorkbookId;

      return {
        ...options.extraState,
        workbook: targetWb,
        openWorkbookIds: nextOpenIds,
        openWorkbooks: nextOpenWorkbooks,
        syncedBaseWorkbooks: {
          ...state.syncedBaseWorkbooks,
          [targetWb.id]: state.syncedBaseWorkbooks[targetWb.id] ?? structuredClone(targetWb),
        },
        workbookRuntimes: nextRuntimes,
        activePane: targetPane,
        leftWorkbookId: nextLeftId,
        rightWorkbookId: nextRightId,
        selectedTopicId: validSelected,
        selectedTopicIds: validSelected ? [validSelected] : [],
        focusedTopicId: validFocused,
        viewMode: restoredRt?.viewMode ?? 'canvas',
        past: restoredRt?.past ?? [],
        future: restoredRt?.future ?? [],
        editingTopicId: null,
        linkingSourceId: null,
        measuredSizes: {},
        measureEpoch: state.measureEpoch + 1,
        saveStatus: 'saved',
        hasPendingSave: false,
      };
    });
  };

  const triggerMetadataFetch = (
    workbookId: string,
    sheetId: string,
    topicId: string,
    url: string,
    refresh = false
  ) => {
    const autoFetch = useSettingsStore.getState().settings.autoFetchLinkOnPaste;
    if (!autoFetch && !refresh) return;

    void fetchLinkPreview(url, { refresh })
      .then((preview) => {
        const curr = get().workbook;
        if (curr.id !== workbookId) return;
        const sheet = curr.sheets.find((s) => s.id === sheetId);
        const topic = sheet?.topics[topicId];
        if (!topic?.link || topic.link.url !== url) return;

        commit(
          (draft) => {
            const draftSheet = draft.sheets.find((s) => s.id === sheetId);
            const draftTopic = draftSheet?.topics[topicId];
            if (!draftTopic?.link || draftTopic.link.url !== url) return;

            draftTopic.link.mediaType = preview.mediaType;
            draftTopic.link.fetchedTitle = preview.title;
            draftTopic.link.siteName = preview.siteName;
            draftTopic.link.thumbnailDataUrl = preview.thumbnailDataUrl;
            draftTopic.link.faviconDataUrl = preview.faviconDataUrl;
            draftTopic.link.duration = preview.duration;
            draftTopic.link.author = preview.author;
            draftTopic.link.tweet = preview.tweet;
            draftTopic.link.status = 'ready';
            draftTopic.link.errorMessage = undefined;
            draftTopic.link.fetchedAt = Date.now();

            if (!draftTopic.titleManuallyEdited) {
              draftTopic.title = preview.title;
            }
          },
          { recordHistory: false }
        );

        // Trigger layout re-measure so rich cards (especially embedded tweets) expand smoothly
        set((state) => {
          const nextSizes = { ...state.measuredSizes };
          delete nextSizes[topicId];
          return { measuredSizes: nextSizes, measureEpoch: state.measureEpoch + 1 };
        });
      })
      .catch((err) => {
        const curr = get().workbook;
        if (curr.id !== workbookId) return;
        const sheet = curr.sheets.find((s) => s.id === sheetId);
        const topic = sheet?.topics[topicId];
        if (!topic?.link || topic.link.url !== url) return;

        const message = err instanceof Error ? err.message : t('store.link.fetchFailed');
        commit(
          (draft) => {
            const draftSheet = draft.sheets.find((s) => s.id === sheetId);
            const draftTopic = draftSheet?.topics[topicId];
            if (!draftTopic?.link || draftTopic.link.url !== url) return;
            draftTopic.link.status = 'error';
            draftTopic.link.errorMessage = message;
          },
          { recordHistory: false }
        );
      });
  };

  return {
    initialized: false,
    workbook: initialWb,
    workbookList: [summarizeWorkbook(initialWb)],
    openWorkbookIds: [initialWb.id],
    openWorkbooks: { [initialWb.id]: initialWb },
    workbookRuntimes: {},
    splitMode: 'off',
    splitRatio: 0.5,
    notePaneOpen: false,
    notePaneRatio: readInitialNotePaneRatio(),
    activePane: 'left',
    leftWorkbookId: initialWb.id,
    rightWorkbookId: null,
    secondaryViewKind: 'tree-table',
    notePinnedTarget: null,
    selectedTopicId: hasRootTopic(getActiveSheet(initialWb))
      ? getActiveSheet(initialWb).rootTopicId
      : null,
    selectedTopicIds: hasRootTopic(getActiveSheet(initialWb))
      ? [getActiveSheet(initialWb).rootTopicId]
      : [],
    editingTopicId: null,
    lightboxImage: null,
    viewMode: 'canvas',
    inspectorOpen: false,
    outlineSidebarOpen: true,
    outlineSearchFocusSeq: 0,
    zenMode: false,
    minimapOpen: false,
    commandPaletteOpen: false,
    focusedTopicId: null,
    linkingSourceId: null,
    search: { ...INITIAL_SEARCH_STATE },
    focusTopicSignal: null,
    selectedInkLayerId: null,
    focusInkLayerSignal: null,
    editInkLayerSignal: null,
    clipboardSubtree: null,
    clipboardSubtreeMarkdown: null,
    past: [],
    future: [],
    measuredSizes: {},
    measureEpoch: 0,
    saveStatus: 'idle',
    hasPendingSave: false,
    diskSynced: false,
    diskWorkbooksDir: null,
    activeAgentTasksCount: 0,
    historySeq: 0,
    collabClientId: `client_${nanoid(8)}`,
    collabStatus: { connected: false, connectedClients: 0, sameWorkbookPeers: 0 },
    syncedBaseWorkbooks: { [initialWb.id]: structuredClone(initialWb) },
    toastMessage: null,

    setCollabStatus: (patch) =>
      set((state) => ({
        collabStatus: { ...state.collabStatus, ...patch },
      })),

    applyRemoteWorkbookSync: (remoteWb, options = {}) => {
      const state = get();
      const isCurrentActive = state.workbook.id === remoteWb.id;
      const isOpenInTab = isCurrentActive || Boolean(state.openWorkbooks[remoteWb.id]);
      if (!isOpenInTab) return;

      const currentLocal = isCurrentActive
        ? state.workbook
        : state.openWorkbooks[remoteWb.id];
      const currentRev = currentLocal?.revision ?? 0;
      const incomingRev = remoteWb.revision ?? 0;

      // Ignore stale revisions unless explicitly forced by a newer op
      if (incomingRev > 0 && incomingRev <= currentRev) {
        return;
      }

      let adoptedWb = remoteWb;
      let mergedWithLocal = false;

      // If this tab has unsaved local edits in flight for the SAME workbook, run 3-way topic merge!
      if (isCurrentActive && state.hasPendingSave && currentLocal) {
        const baseWb = state.syncedBaseWorkbooks[remoteWb.id] ?? null;
        const mergedRes = mergeWorkbooksThreeWay(baseWb, currentLocal, remoteWb);
        adoptedWb = { ...mergedRes.merged, revision: incomingRev || mergedRes.merged.revision };
        mergedWithLocal = mergedRes.hadConflictMerge;
      }

      void saveWorkbookLocalCache(adoptedWb);

      set((s) => {
        const summary = summarizeWorkbook(adoptedWb);
        const others = s.workbookList.filter((item) => item.id !== adoptedWb.id);
        const nextActiveSheet = getActiveSheet(adoptedWb);
        const sheetSwitched = isCurrentActive && s.workbook.activeSheetId !== adoptedWb.activeSheetId;
        const validSelected =
          isCurrentActive &&
          !sheetSwitched &&
          s.selectedTopicId &&
          nextActiveSheet.topics[s.selectedTopicId]
            ? s.selectedTopicId
            : hasRootTopic(nextActiveSheet)
              ? nextActiveSheet.rootTopicId
              : null;

        return {
          workbook: isCurrentActive ? adoptedWb : s.workbook,
          openWorkbooks: { ...s.openWorkbooks, [adoptedWb.id]: adoptedWb },
          syncedBaseWorkbooks: {
            ...s.syncedBaseWorkbooks,
            [adoptedWb.id]: structuredClone(remoteWb),
          },
          workbookList: [summary, ...others].sort((a, b) => b.updatedAt - a.updatedAt),
          ...(isCurrentActive
            ? {
                selectedTopicId: validSelected,
                ...(sheetSwitched
                  ? { selectedTopicIds: validSelected ? [validSelected] : [], measuredSizes: {} }
                  : {}),
                past: options.isAgentOp
                  ? [...s.past.slice(-(MAX_HISTORY - 1)), s.workbook]
                  : s.past,
                future: options.isAgentOp ? [] : s.future,
                measureEpoch: s.measureEpoch + 1,
                historySeq: options.isAgentOp ? s.historySeq + 1 : s.historySeq,
              }
            : {}),
        };
      });

      // Trigger link metadata fetching for any links added by MCP Agents
      if (options.addedLinks && options.addedLinks.length > 0) {
        for (const item of options.addedLinks) {
          triggerMetadataFetch(adoptedWb.id, item.sheetId, item.topicId, item.url);
        }
      }

      if (isCurrentActive) {
        if (options.isAgentOp) {
          const src = options.source || 'MCP Agent';
          const detail = options.summary
            ? isChineseLocale(getActiveLocale())
              ? `：${options.summary}`
              : `: ${options.summary}`
            : '';
          get().showToast(
            t('store.sync.agentAdopted', {
              source: src,
              detail,
              rev: incomingRev || adoptedWb.revision || 1,
            })
          );
        } else if (mergedWithLocal) {
          get().showToast(t('store.sync.mergedPeer', { rev: incomingRev }));
        } else if (options.source) {
          get().showToast(
            t('store.sync.syncedSource', { source: options.source, rev: incomingRev })
          );
        }
      }
    },

    flushPendingSave: async (useBeacon = false) => {
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
      }
      const { hasPendingSave, saveStatus, workbook } = get();
      if (!hasPendingSave && saveStatus !== 'saving') return;

      if (useBeacon) {
        flushWorkbookBeacon(workbook);
      }
      await performSaveNow(workbook);
    },

    beginAgentTask: () =>
      set((state) => ({ activeAgentTasksCount: state.activeAgentTasksCount + 1 })),

    endAgentTask: () =>
      set((state) => ({ activeAgentTasksCount: Math.max(0, state.activeAgentTasksCount - 1) })),

    bumpHistorySeq: () => set((state) => ({ historySeq: state.historySeq + 1 })),

    createSafetySnapshot: async (trigger, label, options = {}) => {
      // Synchronously clone BEFORE any await so pre-write backups capture exact pre-mutation state
      const targetWb = structuredClone(options.workbookOverride ?? get().workbook);
      try {
        const res = await createWorkbookSnapshot({
          workbook: targetWb,
          trigger,
          label,
          pinned: options.pinned,
        });
        if (!res.skipped) {
          set((state) => ({ historySeq: state.historySeq + 1 }));
        }
        if (!options.silent) {
          get().showToast(
            res.skipped
              ? t('store.history.unchanged')
              : t('store.history.created', { label: res.meta.label })
          );
        }
        return res.meta;
      } catch {
        if (!options.silent) {
          get().showToast(t('store.history.createFailed'));
        }
        return null;
      }
    },

    restoreFromSnapshot: async (snapshot) => {
      await get().flushPendingSave();
      const currentWb = get().workbook;
      // Always capture a pre-restore safety point so restoration itself is 100% reversible
      await get().createSafetySnapshot(
        'pre-restore',
        t('store.history.preRestoreLabel', { label: snapshot.meta.label }),
        { silent: true, workbookOverride: currentWb }
      );

      const restored: Workbook = {
        ...structuredClone(snapshot.workbook),
        id: currentWb.id,
        revision: currentWb.revision ?? 0,
        updatedAt: Date.now(),
      };
      const targetSheet = getActiveSheet(restored);

      const restoredSelectedId = hasRootTopic(targetSheet) ? targetSheet.rootTopicId : null;
      set((state) => ({
        workbook: restored,
        openWorkbooks: { ...state.openWorkbooks, [restored.id]: restored },
        past: [...state.past.slice(-(MAX_HISTORY - 1)), currentWb],
        future: [],
        selectedTopicId: restoredSelectedId,
        selectedTopicIds: restoredSelectedId ? [restoredSelectedId] : [],
        editingTopicId: null,
        focusedTopicId: null,
        linkingSourceId: null,
        measuredSizes: {},
        measureEpoch: state.measureEpoch + 1,
        historySeq: state.historySeq + 1,
      }));

      await performSaveNow(restored);
      get().showToast(t('store.history.restored', { label: snapshot.meta.label }));
    },

    saveSnapshotAsNewWorkbook: async (snapshot) => {
      await get().flushPendingSave();
      const now = Date.now();
      const copy: Workbook = {
        ...structuredClone(snapshot.workbook),
        id: createWorkbookId(),
        name: t('workbook.snapshotCopyName', { name: snapshot.workbook.name }),
        createdAt: now,
        updatedAt: now,
      };
      const saveRes = await saveWorkbook(copy);
      await saveLastWorkbookId(copy.id);
      activateWorkbookInState(copy, {
        extraState: {
          workbookList: [summarizeWorkbook(copy), ...get().workbookList],
          diskSynced: saveRes.diskSynced || get().diskSynced,
          diskWorkbooksDir: getLastDiskWorkbooksDir() ?? get().diskWorkbooksDir,
        },
      });
      get().showToast(t('store.history.savedAsNew', { name: copy.name }));
    },

    showToast: (message) => {
      set({ toastMessage: message });
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        set({ toastMessage: null });
      }, 2600);
    },

    initApp: async () => {
      await useSettingsStore.getState().hydrateSettings();

      // Read optional deep-link query params (?wb=<workbookId>&sheet=<sheetId>) from shared URL / QR code
      let urlWbId: string | null = null;
      let urlSheetId: string | null = null;
      let isRemoteHost = false;
      if (typeof window !== 'undefined' && window.location) {
        try {
          const params = new URLSearchParams(window.location.search);
          const rawWb = params.get('wb')?.trim();
          const rawSheet = params.get('sheet')?.trim();
          if (rawWb) urlWbId = rawWb;
          if (rawSheet) urlSheetId = rawSheet;
          const h = window.location.hostname.toLowerCase();
          isRemoteHost = h !== '' && h !== 'localhost' && h !== '127.0.0.1' && h !== '::1' && h !== '[::1]';
        } catch {
          // ignore URL parse error
        }
      }

      // Lightweight startup (~4 KB summaries + bridge active ID instead of downloading tens of MB)
      const [{ summaries, diskAvailable, diskIds }, hostActiveId, lastId, persistedTabIds] =
        await Promise.all([
          listWorkbookSummaries(),
          fetchHostActiveWorkbookId(),
          loadLastWorkbookId(),
          loadOpenWorkbookIds(),
        ]);

      if (summaries.length === 0) {
        const welcome = createWelcomeWorkbook(getActiveLocale());
        // Only persist welcome workbook to disk when server is confirmed online with 0 files
        const saveRes = diskAvailable
          ? await saveWorkbook(welcome)
          : (await saveWorkbookLocalCache(welcome), { diskSynced: false });
        if (diskAvailable) {
          await saveLastWorkbookId(welcome.id);
          await saveOpenWorkbookIds([welcome.id]);
        }
        set({
          initialized: true,
          workbook: welcome,
          workbookList: [summarizeWorkbook(welcome)],
          openWorkbookIds: [welcome.id],
          openWorkbooks: { [welcome.id]: welcome },
          syncedBaseWorkbooks: { [welcome.id]: structuredClone(welcome) },
          workbookRuntimes: {},
          leftWorkbookId: welcome.id,
          rightWorkbookId: null,
          activePane: 'left',
          selectedTopicId: getActiveSheet(welcome).rootTopicId,
          editingTopicId: null,
          past: [],
          future: [],
          measuredSizes: {},
          measureEpoch: get().measureEpoch + 1,
          saveStatus: 'saved',
          hasPendingSave: false,
          diskSynced: saveRes.diskSynced,
          diskWorkbooksDir: getLastDiskWorkbooksDir(),
        });
        return;
      }

      const summaryById = new Map(summaries.map((s) => [s.id, s]));
      const hasValidId = (id: string | null | undefined): id is string =>
        Boolean(id && summaryById.has(id));

      // Smart target workbook resolution:
      // 1. Explicit deep-link `?wb=<id>` from CollabModal share link / QR code (always wins)
      // 2. Host's currently active workbook when this is a fresh device, a remote device with no/stale local tab,
      //    or local `lastId` does not exist on the server
      // 3. Previously active local `lastId`
      // 4. Most recently updated workbook (`summaries[0]`)
      let targetId: string | null = null;
      if (urlWbId) {
        targetId = urlWbId;
      } else if (
        hasValidId(hostActiveId) &&
        (!hasValidId(lastId) ||
          (diskAvailable && !diskIds.has(lastId)) ||
          isRemoteHost)
      ) {
        targetId = hostActiveId;
      } else if (hasValidId(lastId)) {
        targetId = lastId;
      } else {
        targetId = summaries[0].id;
      }

      let active = targetId ? await loadWorkbook(targetId) : null;
      if (!active && hasValidId(hostActiveId) && hostActiveId !== targetId) {
        active = await loadWorkbook(hostActiveId);
      }
      if (!active) {
        for (const s of summaries) {
          if (s.id === targetId) continue;
          const candidate = await loadWorkbook(s.id);
          if (candidate) {
            active = candidate;
            break;
          }
        }
      }
      if (!active) {
        active = createWelcomeWorkbook(getActiveLocale());
      }

      // Apply optional `?sheet=<sheetId>` deep-link target if it exists in this workbook
      if (urlSheetId && active.sheets.some((s) => s.id === urlSheetId)) {
        active = { ...active, activeSheetId: urlSheetId };
      }

      // Cache loaded active workbook in IDB for fast offline availability
      void saveWorkbookLocalCache(active);

      // B6: Restore previously open workbook tabs across Ctrl+R / browser restarts (load on demand)
      const restoredTabCandidates = persistedTabIds.filter(
        (id) => id !== active!.id && summaryById.has(id)
      );
      const loadedOtherTabs = await Promise.all(
        restoredTabCandidates.slice(0, 8).map((id) => loadWorkbook(id))
      );

      const restoredOpenIds: string[] = [active.id];
      const restoredOpenWorkbooks: Record<string, Workbook> = {
        [active.id]: active,
      };
      const restoredSyncedBase: Record<string, Workbook> = {
        [active.id]: structuredClone(active),
      };
      for (const tabWb of loadedOtherTabs) {
        if (tabWb && !restoredOpenWorkbooks[tabWb.id]) {
          restoredOpenIds.push(tabWb.id);
          restoredOpenWorkbooks[tabWb.id] = tabWb;
          restoredSyncedBase[tabWb.id] = structuredClone(tabWb);
        }
      }

      // Preserve exact original tab order when active was already among persisted tabs
      if (persistedTabIds.includes(active.id)) {
        const ordered = persistedTabIds.filter((id) => Boolean(restoredOpenWorkbooks[id]));
        for (const id of restoredOpenIds) {
          if (!ordered.includes(id)) ordered.push(id);
        }
        restoredOpenIds.splice(0, restoredOpenIds.length, ...ordered);
      }

      const finalWorkbookList: WorkbookSummary[] = summaryById.has(active.id)
        ? summaries
        : [summarizeWorkbook(active), ...summaries];

      await saveLastWorkbookId(active.id);
      await saveOpenWorkbookIds(restoredOpenIds);
      const initSelectedId = hasRootTopic(getActiveSheet(active))
        ? getActiveSheet(active).rootTopicId
        : null;
      set({
        initialized: true,
        workbook: active,
        workbookList: finalWorkbookList,
        openWorkbookIds: restoredOpenIds,
        openWorkbooks: restoredOpenWorkbooks,
        syncedBaseWorkbooks: restoredSyncedBase,
        workbookRuntimes: {},
        leftWorkbookId: active.id,
        rightWorkbookId: null,
        activePane: 'left',
        selectedTopicId: initSelectedId,
        selectedTopicIds: initSelectedId ? [initSelectedId] : [],
        editingTopicId: null,
        past: [],
        future: [],
        measuredSizes: {},
        measureEpoch: get().measureEpoch + 1,
        saveStatus: 'saved',
        hasPendingSave: false,
        diskSynced: Boolean(getLastDiskWorkbooksDir()),
        diskWorkbooksDir: getLastDiskWorkbooksDir(),
      });
    },

    createNewWorkbook: async (name) => {
      await get().flushPendingSave();
      const wb = createBlankWorkbook(
        name || t('workbook.untitledNumbered', { index: get().workbookList.length + 1 })
      );
      const saveRes = await saveWorkbook(wb);
      await saveLastWorkbookId(wb.id);
      activateWorkbookInState(wb, {
        extraState: {
          workbookList: [summarizeWorkbook(wb), ...get().workbookList],
          diskSynced: saveRes.diskSynced || get().diskSynced,
          diskWorkbooksDir: getLastDiskWorkbooksDir() ?? get().diskWorkbooksDir,
        },
      });
      get().showToast(t('store.workbook.created', { name: wb.name }));
    },

    createWorkbookFromTemplate: async (templateId) => {
      await get().flushPendingSave();
      const tpl =
        getJotbrinkTemplateById(templateId, getActiveLocale()) ??
        JOTBRINK_TEMPLATES.find((item) => item.id === templateId);
      if (!tpl) return;
      const wb = tpl.build();
      const saveRes = await saveWorkbook(wb);
      await saveLastWorkbookId(wb.id);
      activateWorkbookInState(wb, {
        extraState: {
          workbookList: [summarizeWorkbook(wb), ...get().workbookList],
          viewMode: 'canvas',
          diskSynced: saveRes.diskSynced || get().diskSynced,
          diskWorkbooksDir: getLastDiskWorkbooksDir() ?? get().diskWorkbooksDir,
        },
      });
      get().showToast(t('store.workbook.createdFromTemplate', { name: wb.name }));
    },

    openWorkbook: async (id) => {
      await get().flushPendingSave();
      const state = get();
      if (state.workbook.id === id) return;
      const cached = state.openWorkbooks[id];
      const loaded = cached ?? (await loadWorkbook(id));
      if (!loaded) return;
      await saveLastWorkbookId(loaded.id);
      activateWorkbookInState(loaded);
    },

    switchWorkbookTab: async (id) => {
      const state = get();
      if (state.splitMode === 'workbook') {
        if (state.leftWorkbookId === id) {
          await get().setActivePane('left');
          return;
        }
        if (state.rightWorkbookId === id) {
          await get().setActivePane('right');
          return;
        }
      }
      await get().openWorkbook(id);
    },

    reorderWorkbookTabs: (sourceId, targetId, position) => {
      const state = get();
      if (state.openWorkbookIds.length <= 1) return;
      const nextIds = reorderArrayByIds(state.openWorkbookIds, sourceId, targetId, position);
      if (isOrderEqual(state.openWorkbookIds, nextIds)) return;
      set({ openWorkbookIds: nextIds });
      void saveOpenWorkbookIds(nextIds);
    },

    closeWorkbookTab: async (id) => {
      const state = get();
      if (state.openWorkbookIds.length <= 1) {
        get().showToast(t('store.workbook.keepOneTab'));
        return;
      }
      if (state.workbook.id === id) {
        await get().flushPendingSave();
      }
      const nextIds = state.openWorkbookIds.filter((item) => item !== id);
      const nextOpenWorkbooks = { ...state.openWorkbooks };
      delete nextOpenWorkbooks[id];
      const nextRuntimes = { ...state.workbookRuntimes };
      delete nextRuntimes[id];

      const fallbackId = nextIds[Math.max(0, state.openWorkbookIds.indexOf(id) - 1)] ?? nextIds[0];
      const fallbackWb = nextOpenWorkbooks[fallbackId] ?? (await loadWorkbook(fallbackId));
      if (!fallbackWb) return;

      let nextSplitMode = state.splitMode;
      let nextLeftId = state.leftWorkbookId === id ? fallbackWb.id : state.leftWorkbookId;
      let nextRightId = state.rightWorkbookId;

      if (state.rightWorkbookId === id) {
        const another = nextIds.find((oid) => oid !== nextLeftId) ?? null;
        if (another) {
          nextRightId = another;
        } else {
          nextRightId = null;
          if (nextSplitMode === 'workbook') nextSplitMode = 'off';
        }
      }

      if (state.workbook.id === id) {
        await saveLastWorkbookId(fallbackWb.id);
        await saveOpenWorkbookIds(nextIds);
        const rt = nextRuntimes[fallbackWb.id];
        const sheet = getActiveSheet(fallbackWb);
        set({
          workbook: fallbackWb,
          openWorkbookIds: nextIds,
          openWorkbooks: { ...nextOpenWorkbooks, [fallbackWb.id]: fallbackWb },
          workbookRuntimes: nextRuntimes,
          splitMode: nextSplitMode,
          leftWorkbookId: nextLeftId,
          rightWorkbookId: nextRightId,
          activePane: nextSplitMode === 'workbook' && nextRightId === fallbackWb.id ? 'right' : 'left',
          selectedTopicId:
            rt?.selectedTopicId && sheet.topics[rt.selectedTopicId]
              ? rt.selectedTopicId
              : hasRootTopic(sheet)
                ? sheet.rootTopicId
                : null,
          selectedTopicIds: (() => {
            const sel =
              rt?.selectedTopicId && sheet.topics[rt.selectedTopicId]
                ? rt.selectedTopicId
                : hasRootTopic(sheet)
                  ? sheet.rootTopicId
                  : null;
            return sel ? [sel] : [];
          })(),
          focusedTopicId:
            rt?.focusedTopicId && sheet.topics[rt.focusedTopicId] ? rt.focusedTopicId : null,
          viewMode: rt?.viewMode ?? 'canvas',
          past: rt?.past ?? [],
          future: rt?.future ?? [],
          editingTopicId: null,
          measuredSizes: {},
          measureEpoch: state.measureEpoch + 1,
        });
      } else {
        await saveOpenWorkbookIds(nextIds);
        set({
          openWorkbookIds: nextIds,
          openWorkbooks: nextOpenWorkbooks,
          workbookRuntimes: nextRuntimes,
          splitMode: nextSplitMode,
          leftWorkbookId: nextLeftId,
          rightWorkbookId: nextRightId,
        });
      }
    },

    // Multi-Pane Split View & Independent Markdown Note Split
    setSplitMode: async (mode, options) => {
      const state = get();
      if (mode === 'off') {
        const nextNotePaneOpen = options?.keepNotePane ? state.notePaneOpen : false;
        if (state.splitMode === 'workbook' && state.activePane === 'right') {
          const leftWb = state.openWorkbooks[state.leftWorkbookId] ?? state.workbook;
          activateWorkbookInState(leftWb, {
            forcePane: 'left',
            extraState: { splitMode: 'off', notePaneOpen: nextNotePaneOpen },
          });
        } else {
          set({ splitMode: 'off', notePaneOpen: nextNotePaneOpen, activePane: 'left' });
        }
        return;
      }

      if (mode === 'note') {
        // Legacy compatibility: opening MD note toggles notePaneOpen independently
        // without closing inspectorOpen or clobbering an active view/workbook split.
        set({
          notePaneOpen: true,
        });
        return;
      }

      if (mode === 'view') {
        const sheet = getActiveSheet(state.workbook);
        const suggested: SecondaryViewKind =
          state.viewMode === 'outliner'
            ? 'mind-map'
            : sheet.structure === 'tree-table'
              ? 'mind-map'
              : 'tree-table';
        set({
          splitMode: 'view',
          activePane: 'left',
          leftWorkbookId: state.workbook.id,
          secondaryViewKind: suggested,
        });
        return;
      }

      // mode === 'workbook' (Dual-Workbook Split View)
      await get().flushPendingSave();
      const freshState = get();
      const leftId = freshState.workbook.id;
      let targetRightId =
        freshState.rightWorkbookId && freshState.rightWorkbookId !== leftId
          ? freshState.rightWorkbookId
          : freshState.openWorkbookIds.find((oid) => oid !== leftId) ?? null;

      if (!targetRightId) {
        const otherSummary = freshState.workbookList.find((w) => w.id !== leftId);
        if (otherSummary) {
          const loaded =
            freshState.openWorkbooks[otherSummary.id] ?? (await loadWorkbook(otherSummary.id));
          if (loaded) {
            targetRightId = loaded.id;
            set((s) => ({
              openWorkbookIds: s.openWorkbookIds.includes(loaded.id)
                ? s.openWorkbookIds
                : [...s.openWorkbookIds, loaded.id],
              openWorkbooks: { ...s.openWorkbooks, [loaded.id]: loaded },
            }));
          }
        }
      }

      set((s) => ({
        splitMode: 'workbook',
        activePane: 'left',
        leftWorkbookId: leftId,
        rightWorkbookId: targetRightId,
        openWorkbooks: { ...s.openWorkbooks, [freshState.workbook.id]: freshState.workbook },
      }));
    },

    setNotePaneOpen: (open) => {
      set((state) => ({
        notePaneOpen: open,
        splitMode: !open && state.splitMode === 'note' ? 'off' : state.splitMode,
      }));
    },

    toggleNotePane: () => {
      const state = get();
      const isOpen = state.notePaneOpen || state.splitMode === 'note';
      set({
        notePaneOpen: !isOpen,
        splitMode: isOpen && state.splitMode === 'note' ? 'off' : state.splitMode,
      });
    },

    setNotePaneRatio: (ratio) => {
      const clamped = Math.min(0.65, Math.max(MIN_PANE_RATIO, ratio));
      persistNotePaneRatio(clamped);
      set({ notePaneRatio: clamped });
    },

    openNoteInSplit: (topicId, pin = false) => {
      const state = get();
      const sheet = getActiveSheet(state.workbook);
      const targetId =
        topicId && sheet.topics[topicId]
          ? topicId
          : state.selectedTopicId && sheet.topics[state.selectedTopicId]
            ? state.selectedTopicId
            : getFallbackTopicId(sheet);

      set({
        selectedTopicId: targetId,
        selectedTopicIds: targetId ? [targetId] : [],
        notePaneOpen: true,
        notePinnedTarget:
          pin && targetId
            ? { workbookId: state.workbook.id, sheetId: sheet.id, topicId: targetId }
            : null,
      });
    },

    setNotePinnedTarget: (target) => set({ notePinnedTarget: target }),

    setSplitRatio: (ratio) => {
      const clamped = Math.min(0.78, Math.max(0.22, ratio));
      set({ splitRatio: clamped });
    },

    setSecondaryViewKind: (kind) => set({ secondaryViewKind: kind }),

    setRightWorkbookId: async (workbookId) => {
      const state = get();
      const loaded = state.openWorkbooks[workbookId] ?? (await loadWorkbook(workbookId));
      if (!loaded) return;
      set((s) => ({
        openWorkbookIds: s.openWorkbookIds.includes(loaded.id)
          ? s.openWorkbookIds
          : [...s.openWorkbookIds, loaded.id],
        openWorkbooks: { ...s.openWorkbooks, [loaded.id]: loaded },
        rightWorkbookId: loaded.id,
      }));
      if (get().activePane === 'right') {
        await saveLastWorkbookId(loaded.id);
        activateWorkbookInState(loaded, { forcePane: 'right' });
      }
    },

    setActivePane: async (pane, selectTopicId) => {
      const state = get();
      if (state.splitMode !== 'workbook') {
        set({
          activePane: pane,
          ...(selectTopicId ? { selectedTopicId: selectTopicId } : {}),
        });
        return;
      }

      const targetId = pane === 'left' ? state.leftWorkbookId : state.rightWorkbookId;
      if (!targetId) {
        set({ activePane: pane });
        return;
      }

      if (state.workbook.id === targetId) {
        set({
          activePane: pane,
          ...(selectTopicId ? { selectedTopicId: selectTopicId } : {}),
        });
        return;
      }

      await get().flushPendingSave();
      const freshState = get();
      const targetWb = freshState.openWorkbooks[targetId] ?? (await loadWorkbook(targetId));
      if (!targetWb) return;
      await saveLastWorkbookId(targetWb.id);
      activateWorkbookInState(targetWb, { forcePane: pane, selectTopicId });
    },

    updateNoteOnTarget: (target, note) => {
      const state = get();
      if (target.workbookId === state.workbook.id) {
        commit((draft) => {
          const sheet = draft.sheets.find((s) => s.id === target.sheetId);
          const topic = sheet?.topics[target.topicId];
          if (!topic) return;
          topic.note = note.trim() ? note : undefined;
        });
        return;
      }

      const otherWb = state.openWorkbooks[target.workbookId];
      if (!otherWb) return;
      const updated = produce(otherWb, (draft) => {
        const sheet = draft.sheets.find((s) => s.id === target.sheetId);
        const topic = sheet?.topics[target.topicId];
        if (!topic) return;
        topic.note = note.trim() ? note : undefined;
        draft.updatedAt = Date.now();
      });
      if (updated === otherWb) return;

      set((s) => ({
        openWorkbooks: { ...s.openWorkbooks, [updated.id]: updated },
      }));
      void saveWorkbook(updated);
    },

    copySelectedBranchToOtherPane: async () => {
      const state = get();
      if (state.splitMode !== 'workbook') return false;
      const sourceWb = state.workbook;
      const targetWbId =
        state.activePane === 'left' ? state.rightWorkbookId : state.leftWorkbookId;
      if (!targetWbId || targetWbId === sourceWb.id) {
        get().showToast(t('store.workbook.splitCopyNeedTwo'));
        return false;
      }

      const sourceSheet = getActiveSheet(sourceWb);
      const sourceTopicId = state.selectedTopicId ?? getFallbackTopicId(sourceSheet);
      const sourceTopic = sourceTopicId ? sourceSheet.topics[sourceTopicId] : undefined;
      if (!sourceTopic || !sourceTopicId) return false;

      const subtree = cloneSubtreeData(sourceSheet, sourceTopicId);
      if (!subtree) return false;

      const targetWb = state.openWorkbooks[targetWbId] ?? (await loadWorkbook(targetWbId));
      if (!targetWb) return false;

      const targetRt = state.workbookRuntimes[targetWbId];
      const nextTarget = produce(targetWb, (draft) => {
        const tSheet = getActiveSheet(draft);
        const parentId =
          targetRt?.selectedTopicId && tSheet.topics[targetRt.selectedTopicId]
            ? targetRt.selectedTopicId
            : hasRootTopic(tSheet)
              ? tSheet.rootTopicId
              : null;
        if (!parentId) {
          replaceRootWithSubtree(tSheet, subtree);
        } else {
          insertSubtreeUnder(tSheet, parentId, subtree);
        }
        draft.updatedAt = Date.now();
      });

      set((s) => {
        const prevRt = s.workbookRuntimes[targetWbId];
        const summary = summarizeWorkbook(nextTarget);
        const others = s.workbookList.filter((item) => item.id !== nextTarget.id);
        const nextTargetSheet = getActiveSheet(nextTarget);
        return {
          openWorkbooks: { ...s.openWorkbooks, [nextTarget.id]: nextTarget },
          workbookRuntimes: {
            ...s.workbookRuntimes,
            [targetWbId]: {
              past: [...(prevRt?.past ?? []).slice(-(MAX_HISTORY - 1)), targetWb],
              future: [],
              selectedTopicId:
                prevRt?.selectedTopicId && nextTargetSheet.topics[prevRt.selectedTopicId]
                  ? prevRt.selectedTopicId
                  : hasRootTopic(nextTargetSheet)
                    ? nextTargetSheet.rootTopicId
                    : null,
              focusedTopicId: prevRt?.focusedTopicId ?? null,
              viewMode: prevRt?.viewMode ?? 'canvas',
            },
          },
          workbookList: [summary, ...others].sort((a, b) => b.updatedAt - a.updatedAt),
        };
      });

      await saveWorkbook(nextTarget);
      get().showToast(
        t('store.workbook.splitCopied', { topic: sourceTopic.title, target: nextTarget.name })
      );
      return true;
    },

    renameWorkbook: (name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      commit((draft) => {
        draft.name = trimmed;
      });
    },

    duplicateWorkbook: async (id) => {
      const source = get().openWorkbooks[id] ?? (await loadWorkbook(id));
      if (!source) return;
      const now = Date.now();
      const copy: Workbook = {
        ...structuredClone(source),
        id: createWorkbookId(),
        name: t('workbook.copyName', { name: source.name }),
        createdAt: now,
        updatedAt: now,
      };
      await saveWorkbook(copy);
      await saveLastWorkbookId(copy.id);
      activateWorkbookInState(copy, {
        extraState: {
          workbookList: [summarizeWorkbook(copy), ...get().workbookList],
        },
      });
      get().showToast(t('store.workbook.duplicated', { name: copy.name }));
    },

    removeWorkbook: async (id) => {
      await deleteWorkbookFromDb(id);
      const { summaries } = await listWorkbookSummaries();
      const remaining = summaries.filter((w) => w.id !== id);
      if (remaining.length === 0) {
        const fresh = createBlankWorkbook(t('workbook.myMindMap'));
        await saveWorkbook(fresh);
        await saveLastWorkbookId(fresh.id);
        await saveOpenWorkbookIds([fresh.id]);
        set((state) => ({
          workbook: fresh,
          workbookList: [summarizeWorkbook(fresh)],
          openWorkbookIds: [fresh.id],
          openWorkbooks: { [fresh.id]: fresh },
          workbookRuntimes: {},
          splitMode: state.splitMode === 'workbook' ? 'off' : state.splitMode,
          leftWorkbookId: fresh.id,
          rightWorkbookId: null,
          activePane: 'left',
          selectedTopicId: getActiveSheet(fresh).rootTopicId,
          editingTopicId: null,
          past: [],
          future: [],
          measuredSizes: {},
          measureEpoch: state.measureEpoch + 1,
        }));
        return;
      }

      const currentState = get();
      const nextOpenIds = currentState.openWorkbookIds.filter((oid) => oid !== id);
      const nextOpenWorkbooks = { ...currentState.openWorkbooks };
      delete nextOpenWorkbooks[id];
      const nextRuntimes = { ...currentState.workbookRuntimes };
      delete nextRuntimes[id];

      const currentDeleted = currentState.workbook.id === id;
      if (currentDeleted) {
        const nextId = nextOpenIds[0] ?? remaining[0].id;
        const next =
          nextOpenWorkbooks[nextId] ??
          (await loadWorkbook(nextId)) ??
          createBlankWorkbook(t('workbook.myMindMap'));
        await saveLastWorkbookId(next.id);
        const ensuredIds = nextOpenIds.includes(next.id) ? nextOpenIds : [next.id, ...nextOpenIds];
        await saveOpenWorkbookIds(ensuredIds);
        const nextSelectedId = hasRootTopic(getActiveSheet(next))
          ? getActiveSheet(next).rootTopicId
          : null;
        set((state) => ({
          workbook: next,
          workbookList: remaining,
          openWorkbookIds: ensuredIds,
          openWorkbooks: { ...nextOpenWorkbooks, [next.id]: next },
          workbookRuntimes: nextRuntimes,
          splitMode: state.splitMode === 'workbook' ? 'off' : state.splitMode,
          leftWorkbookId: next.id,
          rightWorkbookId: state.rightWorkbookId === id ? null : state.rightWorkbookId,
          activePane: 'left',
          selectedTopicId: nextSelectedId,
          selectedTopicIds: nextSelectedId ? [nextSelectedId] : [],
          editingTopicId: null,
          past: [],
          future: [],
          measuredSizes: {},
          measureEpoch: state.measureEpoch + 1,
        }));
      } else {
        const remainingIds = nextOpenIds.length > 0 ? nextOpenIds : [currentState.workbook.id];
        await saveOpenWorkbookIds(remainingIds);
        set((state) => ({
          workbookList: remaining,
          openWorkbookIds: remainingIds,
          openWorkbooks: nextOpenWorkbooks,
          workbookRuntimes: nextRuntimes,
          splitMode: state.rightWorkbookId === id && state.splitMode === 'workbook' ? 'off' : state.splitMode,
          rightWorkbookId: state.rightWorkbookId === id ? null : state.rightWorkbookId,
        }));
      }
      get().showToast(t('store.workbook.deleted'));
    },

    importWorkbookObject: async (wb) => {
      const now = Date.now();
      const imported: Workbook = {
        ...wb,
        id: createWorkbookId(),
        updatedAt: now,
        createdAt: wb.createdAt || now,
        linkSettings: wb.linkSettings ?? { displayMode: 'inherit', thumbnailSize: 'inherit' },
      };
      await saveWorkbook(imported);
      await saveLastWorkbookId(imported.id);
      activateWorkbookInState(imported, {
        extraState: {
          workbookList: [summarizeWorkbook(imported), ...get().workbookList],
        },
      });
      get().showToast(t('store.workbook.imported', { name: imported.name }));
    },

    createWorkbookFromMarkdown: async (name, markdown, options = {}) => {
      const currentSheet = getActiveSheet(get().workbook);
      const structure = options.structure ?? currentSheet.structure ?? 'mind-map';
      const cleanName = name.trim() || t('workbook.aiOrganized');
      const wb = createBlankWorkbook(cleanName, structure);
      wb.revision = 1;
      const newSheet = getActiveSheet(wb);
      if (options.sheetTitle?.trim()) newSheet.title = options.sheetTitle.trim();
      if (options.themeId?.trim()) newSheet.themeId = options.themeId.trim();
      else newSheet.themeId = currentSheet.themeId;
      if (options.logicLineStyle) newSheet.logicLineStyle = options.logicLineStyle;
      else if (currentSheet.logicLineStyle) newSheet.logicLineStyle = currentSheet.logicLineStyle;

      const trimmedMd = markdown.trim();
      if (trimmedMd) {
        const forest = parseMarkdownToForest(trimmedMd);
        if (forest.length > 0) {
          const root = newSheet.topics[newSheet.rootTopicId];
          for (const cid of [...root.childrenIds]) {
            delete newSheet.topics[cid];
          }
          root.childrenIds = [];
          if (forest.length === 1 && forest[0].children.length > 0) {
            root.title = forest[0].title || cleanName;
            if (forest[0].noteLines.length > 0) root.note = forest[0].noteLines.join('\n');
            if (forest[0].labels?.length) root.labels = forest[0].labels;
            insertParsedForestUnder(newSheet, root.id, forest[0].children, true);
          } else {
            insertParsedForestUnder(newSheet, root.id, forest, true);
          }
        }
      }

      await saveWorkbook(wb);
      await saveLastWorkbookId(wb.id);
      activateWorkbookInState(wb, {
        extraState: {
          workbookList: [
            summarizeWorkbook(wb),
            ...get().workbookList.filter((item) => item.id !== wb.id),
          ],
          syncedBaseWorkbooks: {
            ...get().syncedBaseWorkbooks,
            [wb.id]: structuredClone(wb),
          },
        },
      });
      get().showToast(t('store.workbook.aiCreatedAndOpened', { name: wb.name }));
      return wb;
    },

    registerRemoteCreatedWorkbook: (wb, options = {}) => {
      const summary = summarizeWorkbook(wb);
      const source = options.source || 'MCP Agent';
      const openInUi = options.openInUi !== false;
      void saveWorkbookLocalCache(wb);

      if (openInUi) {
        activateWorkbookInState(wb, {
          extraState: {
            workbookList: [
              summary,
              ...get().workbookList.filter((item) => item.id !== wb.id),
            ],
            syncedBaseWorkbooks: {
              ...get().syncedBaseWorkbooks,
              [wb.id]: structuredClone(wb),
            },
          },
        });
        get().showToast(t('store.workbook.externalCreatedOpened', { source, name: wb.name }));
      } else {
        set((state) => ({
          workbookList: [
            summary,
            ...state.workbookList.filter((item) => item.id !== wb.id),
          ],
          syncedBaseWorkbooks: {
            ...state.syncedBaseWorkbooks,
            [wb.id]: structuredClone(wb),
          },
        }));
        get().showToast(t('store.workbook.externalCreated', { source, name: wb.name }));
      }
    },

    // Multi-Sheet Tabs
    switchSheet: (sheetId) => {
      const target = get().workbook.sheets.find((s) => s.id === sheetId);
      if (!target || target.id === get().workbook.activeSheetId) return;
      commit(
        (draft) => {
          draft.activeSheetId = sheetId;
        },
        {
          recordHistory: false,
          extraState: {
            selectedTopicId: hasRootTopic(target) ? target.rootTopicId : null,
            selectedTopicIds: hasRootTopic(target) ? [target.rootTopicId] : [],
            editingTopicId: null,
            focusedTopicId: null,
            linkingSourceId: null,
            selectedInkLayerId: null,
            measuredSizes: {},
            measureEpoch: get().measureEpoch + 1,
          },
        }
      );
    },

    addSheet: (title) => {
      const currentSheet = getActiveSheet(get().workbook);
      const nextNum = get().workbook.sheets.length + 1;
      const newSheet = createNewSheet(
        title || t('sheet.numbered', { index: nextNum }),
        currentSheet.structure,
        currentSheet.themeId
      );
      commit(
        (draft) => {
          draft.sheets.push(newSheet);
          draft.activeSheetId = newSheet.id;
        },
        {
          extraState: {
            selectedTopicId: newSheet.rootTopicId,
            editingTopicId: null,
            measuredSizes: {},
            measureEpoch: get().measureEpoch + 1,
          },
        }
      );
      get().showToast(t('store.sheet.added', { title: newSheet.title }));
    },

    renameSheet: (sheetId, title) => {
      const trimmed = title.trim();
      if (!trimmed) return;
      commit((draft) => {
        const s = draft.sheets.find((item) => item.id === sheetId);
        if (s) s.title = trimmed;
      });
    },

    duplicateSheet: (sheetId) => {
      const src = get().workbook.sheets.find((s) => s.id === sheetId);
      if (!src) return;
      const copy = structuredClone(src);
      copy.id = createSheetId();
      copy.title = t('workbook.copyName', { name: src.title });
      commit(
        (draft) => {
          const idx = draft.sheets.findIndex((s) => s.id === sheetId);
          draft.sheets.splice(idx + 1, 0, copy);
          draft.activeSheetId = copy.id;
        },
        {
          extraState: {
            selectedTopicId: hasRootTopic(copy) ? copy.rootTopicId : null,
            selectedTopicIds: hasRootTopic(copy) ? [copy.rootTopicId] : [],
            editingTopicId: null,
            measuredSizes: {},
            measureEpoch: get().measureEpoch + 1,
          },
        }
      );
      get().showToast(t('store.sheet.duplicated', { title: copy.title }));
    },

    removeSheet: (sheetId) => {
      const wb = get().workbook;
      if (wb.sheets.length <= 1) {
        get().showToast(t('store.sheet.keepOne'));
        return;
      }
      const idx = wb.sheets.findIndex((s) => s.id === sheetId);
      if (idx === -1) return;
      const remaining = wb.sheets.filter((s) => s.id !== sheetId);
      const nextActive = remaining[Math.max(0, idx - 1)] ?? remaining[0];
      commit(
        (draft) => {
          draft.sheets = draft.sheets.filter((s) => s.id !== sheetId);
          if (draft.activeSheetId === sheetId) {
            draft.activeSheetId = nextActive.id;
          }
        },
        {
          extraState: {
            selectedTopicId: hasRootTopic(nextActive) ? nextActive.rootTopicId : null,
            selectedTopicIds: hasRootTopic(nextActive) ? [nextActive.rootTopicId] : [],
            editingTopicId: null,
            measuredSizes: {},
            measureEpoch: get().measureEpoch + 1,
          },
        }
      );
      get().showToast(t('store.sheet.deleted'));
    },

    reorderSheets: (sourceId, targetId, position) => {
      const currentSheets = get().workbook.sheets;
      if (currentSheets.length <= 1 || sourceId === targetId) return;
      const currentIds = currentSheets.map((s) => s.id);
      const nextIds = reorderArrayByIds(currentIds, sourceId, targetId, position);
      if (isOrderEqual(currentIds, nextIds)) return;
      commit((draft) => {
        draft.sheets = reorderItemsByIds(draft.sheets, sourceId, targetId, position);
      });
    },

    // View Mode, Inspector, Structure, Theme & Link Settings
    setViewMode: (viewMode) => {
      set((state) => ({
        viewMode,
        editingTopicId: null,
        measureEpoch: state.measureEpoch + 1,
      }));
    },

    setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),

    toggleInspector: () => set((state) => ({ inspectorOpen: !state.inspectorOpen })),

    setOutlineSidebarOpen: (outlineSidebarOpen) => set({ outlineSidebarOpen }),

    toggleOutlineSidebar: () =>
      set((state) => ({ outlineSidebarOpen: !state.outlineSidebarOpen })),

    focusOutlineSearch: () =>
      set((state) => ({
        outlineSidebarOpen: true,
        outlineSearchFocusSeq: state.outlineSearchFocusSeq + 1,
      })),

    toggleZenMode: () =>
      set((state) => ({
        zenMode: !state.zenMode,
        inspectorOpen: !state.zenMode ? false : state.inspectorOpen,
      })),

    setZenMode: (zenMode) =>
      set((state) => ({
        zenMode,
        inspectorOpen: zenMode ? false : state.inspectorOpen,
      })),

    toggleMinimap: () => set((state) => ({ minimapOpen: !state.minimapOpen })),

    setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),

    drillDownTopic: (topicId) => {
      const sheet = getActiveSheet(get().workbook);
      if (!sheet.topics[topicId]) return;
      if (topicId === sheet.rootTopicId) {
        set({ focusedTopicId: null });
        return;
      }
      set((state) => ({
        focusedTopicId: topicId,
        selectedTopicId: topicId,
        editingTopicId: null,
        measureEpoch: state.measureEpoch + 1,
      }));
      get().showToast(t('store.drillDown.entered', { title: sheet.topics[topicId].title }));
    },

    exitDrillDown: () => {
      if (!get().focusedTopicId) return;
      set((state) => ({
        focusedTopicId: null,
        measureEpoch: state.measureEpoch + 1,
      }));
      get().showToast(t('store.drillDown.exited'));
    },

    setStructure: (structure) => {
      commit(
        (draft) => {
          const sheet = getActiveSheet(draft);
          sheet.structure = structure;
        },
        {
          extraState: {
            viewMode: 'canvas',
            measuredSizes: {},
            measureEpoch: get().measureEpoch + 1,
          },
        }
      );
    },

    toggleLogicDirection: () => {
      const current = getActiveSheet(get().workbook).structure;
      const next: StructureType = current === 'logic-right' ? 'logic-left' : 'logic-right';
      commit(
        (draft) => {
          const sheet = getActiveSheet(draft);
          sheet.structure = next;
          // Clear per-branch overrides when unifying global direction so all branches align cleanly
          for (const topic of Object.values(sheet.topics)) {
            if (topic.logicSide) delete topic.logicSide;
          }
        },
        {
          extraState: {
            viewMode: 'canvas',
            measuredSizes: {},
            measureEpoch: get().measureEpoch + 1,
          },
        }
      );
      get().showToast(
        next === 'logic-right' ? t('store.logic.unifiedRight') : t('store.logic.unifiedLeft')
      );
    },

    flipLogicBranchSide: (topicIds) => {
      const state = get();
      const sheetNow = getActiveSheet(state.workbook);
      const rawIds =
        topicIds && topicIds.length > 0
          ? topicIds
          : state.selectedTopicIds.length > 0
            ? state.selectedTopicIds
            : state.selectedTopicId
              ? [state.selectedTopicId]
              : [];

      const owners = Array.from(
        new Set(
          rawIds
            .map((id) => resolveLogicBranchOwnerId(sheetNow, id))
            .filter((id): id is string => Boolean(id))
        )
      );

      // If no specific branch (e.g. center root selected), fall back to global logic direction flip!
      if (owners.length === 0) {
        get().toggleLogicDirection();
        return 0;
      }

      const defaultDir: 'left' | 'right' =
        sheetNow.structure === 'logic-left' ? 'left' : 'right';
      let lastNextDir: 'left' | 'right' = defaultDir;

      commit(
        (draft) => {
          const sheet = getActiveSheet(draft);
          if (!isLogicStructure(sheet.structure)) {
            sheet.structure = 'logic-right';
          }
          for (const ownerId of owners) {
            const node = sheet.topics[ownerId];
            if (!node) continue;
            const currentDir = node.logicSide ?? defaultDir;
            const nextDir: 'left' | 'right' = currentDir === 'right' ? 'left' : 'right';
            lastNextDir = nextDir;
            if (nextDir === defaultDir) {
              delete node.logicSide;
            } else {
              node.logicSide = nextDir;
            }
            if (node.freeOffset) {
              delete node.freeOffset;
            }
          }
        },
        {
          extraState: {
            viewMode: 'canvas',
            measureEpoch: state.measureEpoch + 1,
          },
        }
      );

      get().showToast(
        owners.length === 1
          ? lastNextDir === 'left'
            ? t('store.logic.flippedSingleLeft')
            : t('store.logic.flippedSingleRight')
          : t('store.logic.flippedMulti', { count: owners.length })
      );
      return owners.length;
    },

    setLogicLineStyle: (style) => {
      commit(
        (draft) => {
          const sheet = getActiveSheet(draft);
          sheet.logicLineStyle = style;
        },
        { extraState: { measureEpoch: get().measureEpoch + 1 } }
      );
      get().showToast(
        style === 'curve' ? t('store.logic.lineCurve') : t('store.logic.lineOrthogonal')
      );
    },

    toggleLogicLineStyle: () => {
      const sheet = getActiveSheet(get().workbook);
      const current = sheet.logicLineStyle ?? 'elbow';
      const next: LogicLineStyle = current === 'elbow' ? 'curve' : 'elbow';
      if (!isLogicStructure(sheet.structure)) {
        get().setStructure('logic-right');
      }
      get().setLogicLineStyle(next);
    },

    setTheme: (themeId) => {
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        sheet.themeId = themeId;
      });
    },

    toggleHandDrawn: () => {
      const next = !getActiveSheet(get().workbook).handDrawn;
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        sheet.handDrawn = next;
      });
      get().showToast(next ? t('store.handDrawn.on') : t('store.handDrawn.off'));
    },

    setWorkbookLinkDisplayMode: (mode) => {
      commit(
        (draft) => {
          draft.linkSettings.displayMode = mode;
        },
        { extraState: { measuredSizes: {}, measureEpoch: get().measureEpoch + 1 } }
      );
    },

    setWorkbookThumbnailSize: (size) => {
      commit(
        (draft) => {
          draft.linkSettings.thumbnailSize = size;
        },
        { extraState: { measuredSizes: {}, measureEpoch: get().measureEpoch + 1 } }
      );
    },

    // Topic Editing, Multi-Select & Tree Ops
    selectTopic: (id) => {
      set({ selectedTopicId: id, selectedTopicIds: id ? [id] : [] });
    },

    toggleTopicSelection: (id) => {
      const curr = get().selectedTopicIds;
      const exists = curr.includes(id);
      const next = exists ? curr.filter((x) => x !== id) : [...curr, id];
      const nextPrimary =
        next.length > 0
          ? exists && get().selectedTopicId === id
            ? next[next.length - 1]
            : id
          : null;
      set({
        selectedTopicIds: next,
        selectedTopicId: nextPrimary,
        editingTopicId: null,
      });
    },

    setSelectedTopicIds: (ids) => {
      const unique = Array.from(new Set(ids));
      if (unique.length === 0) {
        set({ selectedTopicIds: [], selectedTopicId: null, editingTopicId: null });
        return;
      }
      set({
        selectedTopicIds: unique,
        selectedTopicId: unique[unique.length - 1],
        editingTopicId: null,
      });
    },

    selectSubtree: (topicId) => {
      const sheet = getActiveSheet(get().workbook);
      const ids = collectSubtreeIds(sheet, topicId);
      if (ids.length === 0) return;
      set({ selectedTopicIds: ids, selectedTopicId: topicId, editingTopicId: null });
      get().showToast(t('store.select.subtree', { count: ids.length }));
    },

    selectSiblings: (topicId) => {
      const sheet = getActiveSheet(get().workbook);
      const ids = collectSiblingIds(sheet, topicId);
      if (ids.length === 0) return;
      set({ selectedTopicIds: ids, selectedTopicId: topicId, editingTopicId: null });
      get().showToast(t('store.select.siblings', { count: ids.length }));
    },

    selectAllTopics: () => {
      const sheet = getActiveSheet(get().workbook);
      const ids = Object.keys(sheet.topics);
      if (ids.length === 0) return;
      const primarySel =
        get().selectedTopicId && sheet.topics[get().selectedTopicId!]
          ? get().selectedTopicId
          : getFallbackTopicId(sheet);
      set({
        selectedTopicIds: ids,
        selectedTopicId: primarySel,
        editingTopicId: null,
      });
      get().showToast(t('store.select.all', { count: ids.length }));
    },

    clearMultiSelection: () => {
      const primary = get().selectedTopicId;
      set({ selectedTopicIds: primary ? [primary] : [] });
    },

    batchUpdateTopicStyle: (ids, patch) => {
      if (ids.length === 0) return;
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        for (const id of ids) {
          const node = sheet.topics[id];
          if (!node) continue;
          node.style = { ...node.style, ...patch };
        }
      });
      set((state) => ({ measureEpoch: state.measureEpoch + 1 }));
      get().showToast(t('store.batch.styleApplied', { count: ids.length }));
    },

    batchResetStyle: (ids) => {
      if (ids.length === 0) return;
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        for (const id of ids) {
          const node = sheet.topics[id];
          if (node) delete node.style;
        }
      });
      set((state) => ({ measureEpoch: state.measureEpoch + 1 }));
      get().showToast(t('store.batch.styleReset', { count: ids.length }));
    },

    batchToggleMarker: (ids, markerId) => {
      if (ids.length === 0) return;
      const sheet = getActiveSheet(get().workbook);
      const allHave = ids.every((id) => sheet.topics[id]?.markers?.includes(markerId));
      commit((draft) => {
        const s = getActiveSheet(draft);
        for (const id of ids) {
          const node = s.topics[id];
          if (!node) continue;
          const has = node.markers?.includes(markerId);
          if (allHave) {
            if (has) node.markers = toggleMarkerList(node.markers, markerId);
          } else if (!has) {
            node.markers = toggleMarkerList(node.markers, markerId);
          }
        }
      });
      set((state) => ({ measureEpoch: state.measureEpoch + 1 }));
    },

    batchSetTaskStatus: (ids, status) => {
      if (ids.length === 0) return;
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        for (const id of ids) {
          const node = sheet.topics[id];
          if (!node) continue;
          node.taskStatus = status;
        }
      });
      get().showToast(t('store.batch.taskUpdated', { count: ids.length }));
    },

    batchAddLabel: (ids, label) => {
      const clean = label.trim().replace(/^#/, '');
      if (!clean || ids.length === 0) return;
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        for (const id of ids) {
          const node = sheet.topics[id];
          if (!node) continue;
          const setLabels = new Set(node.labels ?? []);
          setLabels.add(clean);
          node.labels = Array.from(setLabels);
        }
      });
      set((state) => ({ measureEpoch: state.measureEpoch + 1 }));
      get().showToast(t('store.batch.labelAdded', { count: ids.length, label: clean }));
    },

    batchRemoveTopics: (ids) => {
      const wb = get().workbook;
      const sheet = getActiveSheet(wb);
      const deletable = ids.filter((id) => Boolean(sheet.topics[id]));
      if (deletable.length === 0) return;

      const totalImpacted = deletable.reduce((acc, id) => acc + countSubtreeTopics(sheet, id), 0);
      if (deletable.length >= 2 || totalImpacted >= 3) {
        void get().createSafetySnapshot(
          'pre-bulk-delete',
          t('store.batch.preDeleteLabel', { count: deletable.length }),
          { silent: true, workbookOverride: wb }
        );
      }

      let nextSelected: string | null = null;
      let clearFocused = false;
      const currFocused = get().focusedTopicId;
      commit((draft) => {
        const s = getActiveSheet(draft);
        for (const id of deletable) {
          if (s.topics[id]) {
            deleteTopic(s, id);
          }
        }
        nextSelected = hasRootTopic(s) ? s.rootTopicId : null;
        if (currFocused && !s.topics[currFocused]) {
          clearFocused = true;
        }
      });
      set((state) => ({
        selectedTopicId: nextSelected,
        selectedTopicIds: nextSelected ? [nextSelected] : [],
        editingTopicId: null,
        focusedTopicId: clearFocused ? null : state.focusedTopicId,
        measuredSizes: {},
        measureEpoch: state.measureEpoch + 1,
      }));
      get().showToast(t('store.batch.deleted', { count: deletable.length }));
    },

    startEditing: (id) => {
      set({ selectedTopicId: id, editingTopicId: id });
    },

    stopEditing: () => {
      set({ editingTopicId: null });
    },

    updateTopicTitle: (id, title, manual = true) => {
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        const topic = sheet.topics[id];
        if (!topic) return;
        topic.title = title;
        if (manual && topic.link) {
          topic.titleManuallyEdited = true;
        }
      });
    },

    addChild: (parentId, enterEdit = true) => {
      const activeSheet = getActiveSheet(get().workbook);
      const targetParentId =
        parentId && activeSheet.topics[parentId]
          ? parentId
          : get().selectedTopicId && activeSheet.topics[get().selectedTopicId!]
            ? get().selectedTopicId!
            : hasRootTopic(activeSheet)
              ? activeSheet.rootTopicId
              : null;
      if (!targetParentId) {
        return get().createRootTopicAction(undefined, enterEdit);
      }
      let createdId: string | null = null;
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        createdId = addChildTopic(sheet, targetParentId);
      });
      if (createdId) {
        set({
          selectedTopicId: createdId,
          selectedTopicIds: [createdId],
          editingTopicId: enterEdit ? createdId : null,
        });
      }
      return createdId;
    },

    addSibling: (targetId, position = 'after', enterEdit = true) => {
      const activeSheet = getActiveSheet(get().workbook);
      const refId =
        targetId && activeSheet.topics[targetId]
          ? targetId
          : get().selectedTopicId && activeSheet.topics[get().selectedTopicId!]
            ? get().selectedTopicId!
            : hasRootTopic(activeSheet)
              ? activeSheet.rootTopicId
              : null;
      if (!refId) {
        return get().createRootTopicAction(undefined, enterEdit);
      }
      let createdId: string | null = null;
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        createdId = addSiblingTopic(sheet, refId, position);
      });
      if (createdId) {
        set({
          selectedTopicId: createdId,
          selectedTopicIds: [createdId],
          editingTopicId: enterEdit ? createdId : null,
        });
      }
      return createdId;
    },

    createRootTopicAction: (title, enterEdit = true) => {
      let createdId = '';
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        createdId = createRootTopic(sheet, { title: title ?? t('topic.central') });
      });
      set((state) => ({
        selectedTopicId: createdId,
        selectedTopicIds: [createdId],
        editingTopicId: enterEdit ? createdId : null,
        measuredSizes: {},
        measureEpoch: state.measureEpoch + 1,
      }));
      return createdId;
    },

    clearCanvasTopics: () => {
      const currWb = get().workbook;
      const currSheet = getActiveSheet(currWb);
      const total = Object.keys(currSheet.topics).length;
      if (total === 0) return;

      if (total >= 3) {
        void get().createSafetySnapshot(
          'pre-bulk-delete',
          t('store.canvas.preClearLabel', { count: total }),
          { silent: true, workbookOverride: currWb }
        );
      }

      commit((draft) => {
        const sheet = getActiveSheet(draft);
        clearSheetTopics(sheet);
      });
      set((state) => ({
        selectedTopicId: null,
        selectedTopicIds: [],
        editingTopicId: null,
        focusedTopicId: null,
        linkingSourceId: null,
        measuredSizes: {},
        measureEpoch: state.measureEpoch + 1,
      }));
      get().showToast(t('store.canvas.cleared', { count: total }));
    },

    removeTopic: (topicId) => {
      const currWb = get().workbook;
      const currSheet = getActiveSheet(currWb);
      const targetTopic = currSheet.topics[topicId];
      if (!targetTopic) return;

      const subtreeCount = countSubtreeTopics(currSheet, topicId);
      if (subtreeCount >= 3) {
        void get().createSafetySnapshot(
          'pre-bulk-delete',
          t('store.topic.preDeleteSubtreeLabel', {
            title: targetTopic.title.slice(0, 18) || t('topic.branchFallback'),
            count: subtreeCount,
          }),
          { silent: true, workbookOverride: currWb }
        );
      }

      let deleted = false;
      let nextSelected: string | null = null;
      let clearFocused = false;
      const currFocused = get().focusedTopicId;
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        const res = deleteTopic(sheet, topicId);
        if (res) {
          deleted = true;
          nextSelected = res.nextSelectedId;
          if (currFocused && !sheet.topics[currFocused]) {
            clearFocused = true;
          }
        }
      });
      if (deleted) {
        set((state) => ({
          selectedTopicId: nextSelected,
          selectedTopicIds: nextSelected ? [nextSelected] : [],
          editingTopicId: null,
          focusedTopicId: clearFocused ? null : state.focusedTopicId,
          linkingSourceId: state.linkingSourceId === topicId ? null : state.linkingSourceId,
        }));
      }
    },

    moveTopicAction: (sourceId, targetId, placement, preferredSide) => {
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        moveTopic(sheet, sourceId, targetId, placement, preferredSide);
      });
    },

    reorderTopic: (topicId, direction) => {
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        reorderSibling(sheet, topicId, direction);
      });
    },

    indentTopicAction: (topicId) => {
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        indentTopic(sheet, topicId);
      });
    },

    outdentTopicAction: (topicId) => {
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        outdentTopic(sheet, topicId);
      });
    },

    toggleTopicCollapse: (topicId) => {
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        toggleCollapse(sheet, topicId);
      });
    },

    expandAllTopicsAction: () => {
      let count = 0;
      commit(
        (draft) => {
          count = expandAllTopics(getActiveSheet(draft));
        },
        { extraState: { measureEpoch: get().measureEpoch + 1 } }
      );
      get().showToast(
        count > 0
          ? t('store.collapse.expandedCount', { count })
          : t('store.collapse.allAlreadyExpanded')
      );
    },

    collapseAllTopicsAction: () => {
      let count = 0;
      commit(
        (draft) => {
          count = collapseAllTopics(getActiveSheet(draft));
        },
        { extraState: { measureEpoch: get().measureEpoch + 1 } }
      );
      get().showToast(
        count > 0
          ? t('store.collapse.collapsedCount', { count })
          : t('store.collapse.allAlreadyCollapsed')
      );
    },

    toggleExpandCollapseAll: () => {
      const sheet = getActiveSheet(get().workbook);
      if (hasAnyCollapsedTopic(sheet)) {
        get().expandAllTopicsAction();
      } else {
        get().collapseAllTopicsAction();
      }
    },

    expandToDepthAction: (maxDepth) => {
      commit(
        (draft) => {
          expandTopicsToDepth(getActiveSheet(draft), maxDepth);
        },
        { extraState: { measureEpoch: get().measureEpoch + 1 } }
      );
      get().showToast(t('store.collapse.expandedToLevel', { level: maxDepth }));
    },

    // Floating Topics & Free Branch Offsets
    createFloatingTopic: (x, y, title) => {
      const resolvedTitle = title ?? t('topic.floating');
      let createdId = '';
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        createdId = addFloatingTopic(sheet, Math.round(x), Math.round(y), resolvedTitle);
      });
      set({
        selectedTopicId: createdId,
        selectedTopicIds: [createdId],
        editingTopicId: createdId,
      });
      return createdId;
    },

    moveFloatingTopic: (topicId, x, y) => {
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        const ref = sheet.floatingTopics?.find((f) => f.topicId === topicId);
        if (ref) {
          ref.x = Math.round(x);
          ref.y = Math.round(y);
        }
      });
    },

    batchMoveTopicsToTarget: (topicIds, targetId, placement, preferredSide) => {
      const sheetNow = getActiveSheet(get().workbook);
      const topIds = filterTopLevelTopicIds(sheetNow, topicIds).filter((id) => id !== targetId);
      if (topIds.length === 0 || !sheetNow.topics[targetId]) return 0;

      let movedCount = 0;
      const movedIds: string[] = [];
      commit(
        (draft) => {
          const sheet = getActiveSheet(draft);
          // For 'after', preserve original visual order by reversing insertion or stepping anchor
          let anchorId = targetId;
          for (const sourceId of topIds) {
            const ok = moveTopic(sheet, sourceId, anchorId, placement, preferredSide);
            if (ok) {
              movedCount += 1;
              movedIds.push(sourceId);
              if (placement === 'after') {
                anchorId = sourceId;
              }
            }
          }
        },
        {
          extraState: {
            measuredSizes: {},
            measureEpoch: get().measureEpoch + 1,
          },
        }
      );

      if (movedCount > 0) {
        set({
          selectedTopicId: movedIds[0],
          selectedTopicIds: movedIds,
          editingTopicId: null,
        });
        get().showToast(t('store.move.groupMoved', { count: movedCount }));
      }
      return movedCount;
    },

    batchMoveTopicsOnCanvas: (moves) => {
      if (moves.length === 0) return 0;
      let movedCount = 0;
      let detachedCount = 0;
      const affectedIds: string[] = [];

      commit((draft) => {
        const sheet = getActiveSheet(draft);
        for (const item of moves) {
          const node = sheet.topics[item.topicId];
          if (!node) continue;

          if (item.kind === 'offset-root') {
            if (!sheet.rootTopicId || item.topicId !== sheet.rootTopicId) continue;
            if (
              !item.freeOffset ||
              (Math.abs(item.freeOffset.dx) < 1 && Math.abs(item.freeOffset.dy) < 1)
            ) {
              delete node.freeOffset;
            } else {
              node.freeOffset = {
                dx: Math.round(item.freeOffset.dx),
                dy: Math.round(item.freeOffset.dy),
              };
            }
            movedCount += 1;
            affectedIds.push(item.topicId);
            continue;
          }

          if (item.topicId === sheet.rootTopicId) continue;

          if (item.kind === 'move-floating' && typeof item.x === 'number' && typeof item.y === 'number') {
            const ref = sheet.floatingTopics?.find((f) => f.topicId === item.topicId);
            if (ref) {
              ref.x = Math.round(item.x);
              ref.y = Math.round(item.y);
              movedCount += 1;
              affectedIds.push(item.topicId);
            }
          } else if (item.kind === 'offset-main') {
            if (node.parentId === sheet.rootTopicId) {
              if (item.side) node.side = item.side;
              if (item.logicSide) {
                const defaultDir = sheet.structure === 'logic-left' ? 'left' : 'right';
                if (item.logicSide === defaultDir) delete node.logicSide;
                else node.logicSide = item.logicSide;
              }
              if (
                !item.freeOffset ||
                (Math.abs(item.freeOffset.dx) < 1 && Math.abs(item.freeOffset.dy) < 1)
              ) {
                delete node.freeOffset;
              } else {
                node.freeOffset = {
                  dx: Math.round(item.freeOffset.dx),
                  dy: Math.round(item.freeOffset.dy),
                };
              }
              movedCount += 1;
              affectedIds.push(item.topicId);
            }
          } else if (item.kind === 'detach' && typeof item.x === 'number' && typeof item.y === 'number') {
            const ok = detachTopicToFloating(sheet, item.topicId, item.x, item.y);
            if (ok) {
              movedCount += 1;
              detachedCount += 1;
              affectedIds.push(item.topicId);
            }
          }
        }
      });

      if (movedCount > 0) {
        set({
          selectedTopicId: affectedIds[0],
          selectedTopicIds: affectedIds,
          editingTopicId: null,
        });
        if (detachedCount === movedCount && detachedCount > 1) {
          get().showToast(t('store.move.groupDetached', { count: detachedCount }));
        } else if (movedCount > 1) {
          get().showToast(t('store.move.groupSelectedMoved', { count: movedCount }));
        }
      }
      return movedCount;
    },

    detachTopicAction: (topicId, worldPos) => {
      const sheet = getActiveSheet(get().workbook);
      if (topicId === sheet.rootTopicId || !sheet.topics[topicId]) {
        get().showToast(t('store.floating.cannotDetachRoot'));
        return false;
      }
      const fallbackX = worldPos?.x ?? 260;
      const fallbackY = worldPos?.y ?? 160;
      let detached = false;
      commit((draft) => {
        detached = detachTopicToFloating(getActiveSheet(draft), topicId, fallbackX, fallbackY);
      });
      if (detached) {
        set({ selectedTopicId: topicId, selectedTopicIds: [topicId], editingTopicId: null });
        get().showToast(t('store.floating.detached'));
      }
      return detached;
    },

    setMainBranchFreeOffset: (topicId, offset, sideOverride, logicSideOverride) => {
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        const node = sheet.topics[topicId];
        if (!node || node.parentId !== sheet.rootTopicId) return;
        if (sideOverride) node.side = sideOverride;
        if (logicSideOverride) {
          const defaultDir = sheet.structure === 'logic-left' ? 'left' : 'right';
          if (logicSideOverride === defaultDir) delete node.logicSide;
          else node.logicSide = logicSideOverride;
        }
        if (!offset || (Math.abs(offset.dx) < 1 && Math.abs(offset.dy) < 1)) {
          delete node.freeOffset;
        } else {
          node.freeOffset = { dx: Math.round(offset.dx), dy: Math.round(offset.dy) };
        }
      });
    },

    setRootFreeOffset: (offset) => {
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        const root = sheet.rootTopicId ? sheet.topics[sheet.rootTopicId] : undefined;
        if (!root) return;
        if (!offset || (Math.abs(offset.dx) < 1 && Math.abs(offset.dy) < 1)) {
          delete root.freeOffset;
        } else {
          root.freeOffset = { dx: Math.round(offset.dx), dy: Math.round(offset.dy) };
        }
      });
    },

    resetAllBranchOffsets: () => {
      let cleared = 0;
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        for (const topic of Object.values(sheet.topics)) {
          if (topic.freeOffset) {
            delete topic.freeOffset;
            cleared++;
          }
        }
      });
      get().showToast(
        cleared > 0
          ? t('store.layout.resetFreeOffsets', { count: cleared })
          : t('store.layout.alreadyAligned')
      );
    },

    // Styles, Markers, Tasks, Tags, Notes & Images
    updateTopicStyle: (topicId, patch) => {
      commit((draft) => {
        const node = getActiveSheet(draft).topics[topicId];
        if (!node) return;
        node.style = { ...(node.style ?? {}), ...patch };
      });
      set((state) => {
        const nextSizes = { ...state.measuredSizes };
        delete nextSizes[topicId];
        return { measuredSizes: nextSizes, measureEpoch: state.measureEpoch + 1 };
      });
    },

    resetTopicStyle: (topicId) => {
      commit((draft) => {
        const node = getActiveSheet(draft).topics[topicId];
        if (!node) return;
        delete node.style;
      });
      set((state) => {
        const nextSizes = { ...state.measuredSizes };
        delete nextSizes[topicId];
        return { measuredSizes: nextSizes, measureEpoch: state.measureEpoch + 1 };
      });
    },

    toggleTopicMarker: (topicId, markerId) => {
      commit((draft) => {
        const node = getActiveSheet(draft).topics[topicId];
        if (!node) return;
        const next = toggleMarkerList(node.markers, markerId);
        node.markers = next.length > 0 ? next : undefined;
      });
      set((state) => {
        const nextSizes = { ...state.measuredSizes };
        delete nextSizes[topicId];
        return { measuredSizes: nextSizes, measureEpoch: state.measureEpoch + 1 };
      });
    },

    setTopicTaskStatus: (topicId, status) => {
      commit((draft) => {
        const node = getActiveSheet(draft).topics[topicId];
        if (!node) return;
        node.taskStatus = status === 'none' ? undefined : status;
      });
      set((state) => ({ measureEpoch: state.measureEpoch + 1 }));
    },

    cycleTopicTaskStatus: (topicId) => {
      const node = getActiveSheet(get().workbook).topics[topicId];
      if (!node) return;
      get().setTopicTaskStatus(topicId, cycleTaskStatus(node.taskStatus));
    },

    addTopicLabel: (topicId, rawLabel) => {
      const label = rawLabel.trim().replace(/^#/, '');
      if (!label) return;
      commit((draft) => {
        const node = getActiveSheet(draft).topics[topicId];
        if (!node) return;
        const list = node.labels ?? [];
        if (!list.includes(label)) {
          node.labels = [...list, label];
        }
      });
      set((state) => {
        const nextSizes = { ...state.measuredSizes };
        delete nextSizes[topicId];
        return { measuredSizes: nextSizes, measureEpoch: state.measureEpoch + 1 };
      });
    },

    removeTopicLabel: (topicId, label) => {
      commit((draft) => {
        const node = getActiveSheet(draft).topics[topicId];
        if (!node?.labels) return;
        const next = node.labels.filter((l) => l !== label);
        node.labels = next.length > 0 ? next : undefined;
      });
      set((state) => {
        const nextSizes = { ...state.measuredSizes };
        delete nextSizes[topicId];
        return { measuredSizes: nextSizes, measureEpoch: state.measureEpoch + 1 };
      });
    },

    renameTopicLabel: (topicId, rawOldLabel, rawNewLabel) => {
      const oldLabel = rawOldLabel.trim().replace(/^#/, '');
      const newLabel = rawNewLabel.trim().replace(/^#/, '');
      if (!oldLabel || !newLabel || oldLabel === newLabel) return false;

      let changed = false;
      commit((draft) => {
        const node = getActiveSheet(draft).topics[topicId];
        if (!node?.labels || !node.labels.includes(oldLabel)) return;
        const next: string[] = [];
        const seen = new Set<string>();
        for (const lbl of node.labels) {
          const mapped = lbl === oldLabel ? newLabel : lbl;
          if (!seen.has(mapped)) {
            seen.add(mapped);
            next.push(mapped);
          }
        }
        node.labels = next;
        changed = true;
      });

      if (changed) {
        set((state) => {
          const nextSizes = { ...state.measuredSizes };
          delete nextSizes[topicId];
          return { measuredSizes: nextSizes, measureEpoch: state.measureEpoch + 1 };
        });
        get().showToast(t('store.label.renamedSingle', { oldLabel, newLabel }));
      }
      return changed;
    },

    renameLabelAcrossWorkbook: (rawOldLabel, rawNewLabel) => {
      const oldLabel = rawOldLabel.trim().replace(/^#/, '');
      const newLabel = rawNewLabel.trim().replace(/^#/, '');
      if (!oldLabel || !newLabel || oldLabel === newLabel) {
        return { updatedTopics: 0, merged: false };
      }

      const wb = get().workbook;
      let alreadyHasTarget = false;
      for (const s of wb.sheets) {
        for (const topic of Object.values(s.topics)) {
          if (topic.labels?.includes(newLabel)) {
            alreadyHasTarget = true;
            break;
          }
        }
        if (alreadyHasTarget) break;
      }

      let updatedTopics = 0;
      const touchedActiveTopicIds: string[] = [];
      const activeSheetId = wb.activeSheetId;

      commit((draft) => {
        for (const sheet of draft.sheets) {
          for (const topic of Object.values(sheet.topics)) {
            if (!topic.labels || !topic.labels.includes(oldLabel)) continue;
            const next: string[] = [];
            const seen = new Set<string>();
            for (const lbl of topic.labels) {
              const mapped = lbl === oldLabel ? newLabel : lbl;
              if (!seen.has(mapped)) {
                seen.add(mapped);
                next.push(mapped);
              }
            }
            topic.labels = next;
            updatedTopics += 1;
            if (sheet.id === activeSheetId) {
              touchedActiveTopicIds.push(topic.id);
            }
          }
        }
      });

      if (updatedTopics > 0) {
        set((state) => {
          const nextSizes = { ...state.measuredSizes };
          for (const id of touchedActiveTopicIds) delete nextSizes[id];
          const nextSearch =
            state.search.tagFilter === oldLabel
              ? { ...state.search, tagFilter: newLabel, activeMatchIndex: 0 }
              : state.search;
          return {
            measuredSizes: nextSizes,
            measureEpoch: state.measureEpoch + 1,
            search: nextSearch,
          };
        });
        get().showToast(
          alreadyHasTarget
            ? t('store.label.mergedWorkbook', { oldLabel, newLabel, count: updatedTopics })
            : t('store.label.renamedWorkbook', { oldLabel, newLabel, count: updatedTopics })
        );
      }

      return { updatedTopics, merged: alreadyHasTarget };
    },

    deleteLabelAcrossWorkbook: (rawLabel) => {
      const targetLabel = rawLabel.trim().replace(/^#/, '');
      if (!targetLabel) return 0;

      let updatedTopics = 0;
      const touchedActiveTopicIds: string[] = [];
      const activeSheetId = get().workbook.activeSheetId;

      commit((draft) => {
        for (const sheet of draft.sheets) {
          for (const topic of Object.values(sheet.topics)) {
            if (!topic.labels || !topic.labels.includes(targetLabel)) continue;
            const next = topic.labels.filter((l) => l !== targetLabel);
            topic.labels = next.length > 0 ? next : undefined;
            updatedTopics += 1;
            if (sheet.id === activeSheetId) {
              touchedActiveTopicIds.push(topic.id);
            }
          }
        }
      });

      if (updatedTopics > 0) {
        set((state) => {
          const nextSizes = { ...state.measuredSizes };
          for (const id of touchedActiveTopicIds) delete nextSizes[id];
          const nextSearch =
            state.search.tagFilter === targetLabel
              ? { ...state.search, tagFilter: null, activeMatchIndex: 0 }
              : state.search;
          return {
            measuredSizes: nextSizes,
            measureEpoch: state.measureEpoch + 1,
            search: nextSearch,
          };
        });
        get().showToast(
          t('store.label.deletedWorkbook', { label: targetLabel, count: updatedTopics })
        );
      }

      return updatedTopics;
    },

    setTopicNote: (topicId, note) => {
      commit((draft) => {
        const node = getActiveSheet(draft).topics[topicId];
        if (!node) return;
        node.note = note.trim() ? note : undefined;
      });
    },

    setTopicImage: (topicId, image) => {
      commit((draft) => {
        const node = getActiveSheet(draft).topics[topicId];
        if (!node) return;
        node.image = image ?? undefined;
      });
      set((state) => {
        const nextSizes = { ...state.measuredSizes };
        delete nextSizes[topicId];
        return { measuredSizes: nextSizes, measureEpoch: state.measureEpoch + 1 };
      });
    },

    pasteImageAttachment: (image, targetTopicId, options = {}) => {
      const sheet = getActiveSheet(get().workbook);
      let resultingId: string | null = null;

      if (options.floatingPos) {
        const cleanTitle =
          image.name?.replace(/\.[^.]+$/, '').slice(0, 32) || t('topic.pastedImage');
        commit((draft) => {
          const s = getActiveSheet(draft);
          const newId = addFloatingTopic(
            s,
            options.floatingPos!.x,
            options.floatingPos!.y,
            cleanTitle
          );
          if (s.topics[newId]) {
            s.topics[newId].image = image;
          }
          resultingId = newId;
        });
      } else {
        const resolvedTargetId =
          targetTopicId && sheet.topics[targetTopicId]
            ? targetTopicId
            : get().selectedTopicId && sheet.topics[get().selectedTopicId!]
              ? get().selectedTopicId!
              : hasRootTopic(sheet)
                ? sheet.rootTopicId
                : null;
        if (!resolvedTargetId) {
          const cleanTitle =
            image.name?.replace(/\.[^.]+$/, '').slice(0, 32) || t('topic.imageNode');
          commit((draft) => {
            const s = getActiveSheet(draft);
            const newId = createRootTopic(s, { title: cleanTitle });
            if (s.topics[newId]) {
              s.topics[newId].image = image;
              resultingId = newId;
            }
          });
        } else {
          const targetNode = sheet.topics[resolvedTargetId];
          const defaultBehavior = useSettingsStore.getState().settings.imagePasteBehavior ?? 'child';
          const shouldCreateChild =
            options.forceChild ||
            (!options.replaceExisting &&
              (defaultBehavior === 'child' ||
                resolvedTargetId === sheet.rootTopicId ||
                Boolean(targetNode?.image?.dataUrl)));

          if (shouldCreateChild) {
            const cleanTitle =
              image.name?.replace(/\.[^.]+$/, '').slice(0, 32) || t('topic.imageNode');
            commit((draft) => {
              const s = getActiveSheet(draft);
              const newId = addChildTopic(s, resolvedTargetId, { title: cleanTitle });
              if (newId && s.topics[newId]) {
                s.topics[newId].image = image;
                resultingId = newId;
              }
            });
          } else {
            commit((draft) => {
              const node = getActiveSheet(draft).topics[resolvedTargetId];
              if (!node) return;
              node.image = image;
              resultingId = resolvedTargetId;
            });
          }
        }
      }

      if (resultingId) {
        set((state) => {
          const nextSizes = { ...state.measuredSizes };
          delete nextSizes[resultingId!];
          return {
            selectedTopicId: resultingId,
            selectedTopicIds: [resultingId!],
            measuredSizes: nextSizes,
            measureEpoch: state.measureEpoch + 1,
          };
        });
        get().showToast(
          t('store.image.pasted', { name: image.name || t('topic.imageFallback') })
        );
      }
      return resultingId;
    },

    updateTopicImageWidth: (topicId, width) => {
      const clamped = Math.max(64, Math.min(560, Math.round(width)));
      commit((draft) => {
        const node = getActiveSheet(draft).topics[topicId];
        if (!node?.image) return;
        node.image.width = clamped;
        if (node.image.naturalWidth && node.image.naturalHeight) {
          node.image.height = Math.max(
            36,
            Math.round((clamped / node.image.naturalWidth) * node.image.naturalHeight)
          );
        }
      });
      set((state) => {
        const nextSizes = { ...state.measuredSizes };
        delete nextSizes[topicId];
        return { measuredSizes: nextSizes, measureEpoch: state.measureEpoch + 1 };
      });
    },

    batchUpdateTopicImageWidth: (ids, width) => {
      const clamped = Math.max(64, Math.min(560, Math.round(width)));
      let updatedCount = 0;
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        for (const id of ids) {
          const node = sheet.topics[id];
          if (!node?.image?.dataUrl) continue;
          node.image.width = clamped;
          if (node.image.naturalWidth && node.image.naturalHeight) {
            node.image.height = Math.max(
              36,
              Math.round((clamped / node.image.naturalWidth) * node.image.naturalHeight)
            );
          }
          updatedCount++;
        }
      });
      if (updatedCount > 0) {
        set((state) => {
          const nextSizes = { ...state.measuredSizes };
          for (const id of ids) delete nextSizes[id];
          return { measuredSizes: nextSizes, measureEpoch: state.measureEpoch + 1 };
        });
        get().showToast(
          t('store.image.batchResized', { count: updatedCount, width: clamped })
        );
      }
    },

    batchRemoveTopicImages: (ids) => {
      let removedCount = 0;
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        for (const id of ids) {
          const node = sheet.topics[id];
          if (node?.image) {
            delete node.image;
            removedCount++;
          }
        }
      });
      if (removedCount > 0) {
        set((state) => {
          const nextSizes = { ...state.measuredSizes };
          for (const id of ids) delete nextSizes[id];
          return { measuredSizes: nextSizes, measureEpoch: state.measureEpoch + 1 };
        });
        get().showToast(t('store.image.batchRemoved', { count: removedCount }));
      }
    },

    setLightboxImage: (lightboxImage) => set({ lightboxImage }),

    setTopicCallout: (topicId, text, bgColor) => {
      const trimmed = text.trim();
      commit((draft) => {
        const node = getActiveSheet(draft).topics[topicId];
        if (!node) return;
        if (!trimmed) {
          delete node.callout;
        } else {
          node.callout = {
            text: trimmed,
            bgColor: bgColor ?? node.callout?.bgColor,
          };
        }
      });
    },

    removeTopicCallout: (topicId) => {
      commit((draft) => {
        const node = getActiveSheet(draft).topics[topicId];
        if (!node) return;
        delete node.callout;
      });
    },

    // Visual Elements: Boundary, Summary, Relationship
    toggleBoundary: (topicId, title) => {
      const sheet = getActiveSheet(get().workbook);
      if (!sheet.topics[topicId]) return;
      const existing = (sheet.boundaries ?? []).find((b) => b.topicId === topicId);
      if (existing) {
        commit((draft) => {
          const s = getActiveSheet(draft);
          s.boundaries = (s.boundaries ?? []).filter((b) => b.id !== existing.id);
        });
        get().showToast(t('store.boundary.removed'));
        return;
      }
      commit((draft) => {
        const s = getActiveSheet(draft);
        if (!s.boundaries) s.boundaries = [];
        s.boundaries.push({
          id: `bnd_${nanoid(8)}`,
          topicId,
          title: title ?? t('annotation.boundary'),
          dashed: true,
        });
      });
      get().showToast(t('store.boundary.added'));
    },

    updateBoundary: (boundaryId, patch) => {
      commit((draft) => {
        const s = getActiveSheet(draft);
        const item = s.boundaries?.find((b) => b.id === boundaryId);
        if (item) Object.assign(item, patch);
      });
    },

    removeBoundary: (boundaryId) => {
      commit((draft) => {
        const s = getActiveSheet(draft);
        if (s.boundaries) {
          s.boundaries = s.boundaries.filter((b) => b.id !== boundaryId);
        }
      });
    },

    addSummaryForTopic: (parentTopicId, title) => {
      const resolvedTitle = title ?? t('annotation.stageSummary');
      const sheet = getActiveSheet(get().workbook);
      const node = sheet.topics[parentTopicId];
      if (!node) return;

      // 若選取的是無子節點的葉節點，自動改為對其父節點下的同級範圍建立概要
      let targetParentId = parentTopicId;
      let range: [number, number] = [0, Math.max(0, node.childrenIds.length - 1)];

      if (node.childrenIds.length === 0) {
        if (!node.parentId || !sheet.topics[node.parentId]) {
          get().showToast(t('store.summary.noChildren'));
          return;
        }
        const parent = sheet.topics[node.parentId];
        targetParentId = parent.id;
        range = [0, Math.max(0, parent.childrenIds.length - 1)];
      }

      commit((draft) => {
        const s = getActiveSheet(draft);
        if (!s.summaries) s.summaries = [];
        s.summaries.push({
          id: `sum_${nanoid(8)}`,
          parentTopicId: targetParentId,
          range,
          title: resolvedTitle,
        });
      });
      get().showToast(t('store.summary.added'));
    },

    updateSummary: (summaryId, patch) => {
      commit((draft) => {
        const s = getActiveSheet(draft);
        const item = s.summaries?.find((x) => x.id === summaryId);
        if (item) Object.assign(item, patch);
      });
    },

    removeSummary: (summaryId) => {
      commit((draft) => {
        const s = getActiveSheet(draft);
        if (s.summaries) {
          s.summaries = s.summaries.filter((x) => x.id !== summaryId);
        }
      });
    },

    startRelationshipLinking: (sourceTopicId) => {
      const sheet = getActiveSheet(get().workbook);
      if (!sheet.topics[sourceTopicId]) return;
      set({ linkingSourceId: sourceTopicId, editingTopicId: null });
      get().showToast(t('store.relationship.pickTarget'));
    },

    cancelRelationshipLinking: () => {
      set({ linkingSourceId: null });
    },

    completeRelationshipTo: (targetTopicId) => {
      const srcId = get().linkingSourceId;
      if (!srcId || srcId === targetTopicId) {
        set({ linkingSourceId: null });
        return null;
      }
      const newRelId = `rel_${nanoid(8)}`;
      commit(
        (draft) => {
          const s = getActiveSheet(draft);
          if (!s.relationships) s.relationships = [];
          s.relationships.push({
            id: newRelId,
            sourceTopicId: srcId,
            targetTopicId,
            title: '',
            showBorder: false,
            dashed: true,
            arrowMode: 'end',
          });
        },
        { extraState: { linkingSourceId: null } }
      );
      get().showToast(t('store.relationship.created'));
      return newRelId;
    },

    updateRelationship: (relId, patch) => {
      commit((draft) => {
        const s = getActiveSheet(draft);
        const item = s.relationships?.find((r) => r.id === relId);
        if (item) {
          Object.assign(item, patch);
          if ('cp1Offset' in patch && patch.cp1Offset === undefined) delete item.cp1Offset;
          if ('cp2Offset' in patch && patch.cp2Offset === undefined) delete item.cp2Offset;
          if ('sourceAnchor' in patch && patch.sourceAnchor === undefined) delete item.sourceAnchor;
          if ('targetAnchor' in patch && patch.targetAnchor === undefined) delete item.targetAnchor;
        }
      });
    },

    resetRelationshipCurve: (relId) => {
      commit((draft) => {
        const s = getActiveSheet(draft);
        const item = s.relationships?.find((r) => r.id === relId);
        if (item) {
          delete item.cp1Offset;
          delete item.cp2Offset;
          delete item.sourceAnchor;
          delete item.targetAnchor;
        }
      });
      get().showToast(t('store.relationship.resetCurve'));
    },

    removeRelationship: (relId) => {
      commit((draft) => {
        const s = getActiveSheet(draft);
        if (s.relationships) {
          s.relationships = s.relationships.filter((r) => r.id !== relId);
        }
      });
      get().showToast(t('store.relationship.removed'));
    },

    // Phase 11 & 11.1: World-Space Freehand Ink Strokes & PureRef Ink Layers
    addStrokeAction: (stroke) => {
      if (!stroke.points || stroke.points.length === 0) return;
      commit((draft) => {
        const s = getActiveSheet(draft);
        if (!s.strokes) s.strokes = [];
        s.strokes.push(stroke);
      });
    },

    removeStrokeAction: (strokeId) => {
      commit((draft) => {
        const s = getActiveSheet(draft);
        if (s.strokes) {
          s.strokes = s.strokes.filter((st) => st.id !== strokeId);
        }
        if (s.inkLayers) {
          for (const layer of s.inkLayers) {
            layer.strokes = layer.strokes.filter((st) => st.id !== strokeId);
          }
          s.inkLayers = s.inkLayers.filter((l) => l.strokes.length > 0);
        }
      });
    },

    clearStrokesAction: () => {
      const sheetNow = getActiveSheet(get().workbook);
      const flatCount = (sheetNow.strokes ?? []).length;
      const layerStrokeCount = (sheetNow.inkLayers ?? []).reduce((sum, l) => sum + l.strokes.length, 0);
      const total = flatCount + layerStrokeCount;
      if (total === 0) return;
      commit((draft) => {
        const s = getActiveSheet(draft);
        s.strokes = [];
        s.inkLayers = [];
      });
      set({ selectedInkLayerId: null });
      get().showToast(t('store.ink.clearedAll', { count: total }));
    },

    selectInkLayer: (layerId) => {
      set({ selectedInkLayerId: layerId });
    },

    focusInkLayer: (layerId) => {
      set({
        selectedInkLayerId: layerId,
        focusInkLayerSignal: {
          layerId,
          seq: allocateFocusSignalSeq(),
        },
      });
    },

    requestEditInkLayer: (layerId) => {
      set({
        selectedInkLayerId: layerId === '__new__' ? null : layerId,
        editInkLayerSignal: {
          layerId,
          seq: allocateFocusSignalSeq(),
        },
      });
    },

    consumeFocusTopicSignal: (seq) => {
      set((state) => (state.focusTopicSignal?.seq === seq ? { focusTopicSignal: null } : state));
    },

    consumeFocusInkLayerSignal: (seq) => {
      set((state) =>
        state.focusInkLayerSignal?.seq === seq ? { focusInkLayerSignal: null } : state
      );
    },

    consumeEditInkLayerSignal: (seq) => {
      set((state) =>
        state.editInkLayerSignal?.seq === seq ? { editInkLayerSignal: null } : state
      );
    },

    addStrokeToInkLayer: (layerId, stroke, layerName) => {
      if (!stroke.points || stroke.points.length === 0) return;
      commit((draft) => {
        const s = getActiveSheet(draft);
        if (!s.inkLayers) s.inkLayers = [];
        // Migrate legacy flat strokes if user edits the virtual legacy layer
        if (layerId === LEGACY_STROKES_LAYER_ID && s.strokes && s.strokes.length > 0) {
          s.inkLayers.unshift({
            id: LEGACY_STROKES_LAYER_ID,
            name: getLegacyInkLayerName(),
            x: 0,
            y: 0,
            rotation: 0,
            strokes: [...s.strokes],
            createdAt: s.strokes[0]?.createdAt ?? Date.now(),
            updatedAt: Date.now(),
          });
          s.strokes = [];
        }
        const existing = s.inkLayers.find((l) => l.id === layerId);
        if (existing) {
          existing.strokes.push(stroke);
          existing.updatedAt = Date.now();
        } else {
          const nextNum = s.inkLayers.length + 1;
          const newLayer: InkLayerItem = {
            id: layerId,
            name: layerName || getDefaultInkLayerName(nextNum),
            x: 0,
            y: 0,
            rotation: 0,
            strokes: [stroke],
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
          s.inkLayers.push(newLayer);
        }
      });
    },

    removeStrokeFromInkLayer: (layerId, strokeId) => {
      commit((draft) => {
        const s = getActiveSheet(draft);
        if (layerId === LEGACY_STROKES_LAYER_ID && s.strokes && s.strokes.length > 0) {
          s.strokes = s.strokes.filter((st) => st.id !== strokeId);
          return;
        }
        if (!s.inkLayers) return;
        const target = s.inkLayers.find((l) => l.id === layerId);
        if (!target) return;
        target.strokes = target.strokes.filter((st) => st.id !== strokeId);
        target.updatedAt = Date.now();
        if (target.strokes.length === 0) {
          s.inkLayers = s.inkLayers.filter((l) => l.id !== layerId);
        }
      });
    },

    updateInkLayerTransform: (layerId, patch) => {
      commit((draft) => {
        const s = getActiveSheet(draft);
        if (!s.inkLayers) s.inkLayers = [];
        if (layerId === LEGACY_STROKES_LAYER_ID && s.strokes && s.strokes.length > 0) {
          s.inkLayers.unshift({
            id: LEGACY_STROKES_LAYER_ID,
            name: getLegacyInkLayerName(),
            x: 0,
            y: 0,
            rotation: 0,
            strokes: [...s.strokes],
            createdAt: s.strokes[0]?.createdAt ?? Date.now(),
            updatedAt: Date.now(),
          });
          s.strokes = [];
        }
        const target = s.inkLayers.find((l) => l.id === layerId);
        if (!target) return;
        if (typeof patch.x === 'number' && Number.isFinite(patch.x)) {
          target.x = Math.round(patch.x * 10) / 10;
        }
        if (typeof patch.y === 'number' && Number.isFinite(patch.y)) {
          target.y = Math.round(patch.y * 10) / 10;
        }
        if (typeof patch.rotation === 'number' && Number.isFinite(patch.rotation)) {
          // Freeze rotation pivot on first rotation so future edits inside this layer never drift!
          if (!target.pivot) {
            const lb = computeInkLayerLocalBounds(target);
            if (lb) target.pivot = { cx: lb.cx, cy: lb.cy };
          }
          // Normalize rotation to [-180, 180]
          let norm = ((patch.rotation + 180) % 360 + 360) % 360 - 180;
          if (Math.abs(norm) < 0.05) norm = 0;
          target.rotation = Math.round(norm * 10) / 10;
        }
        target.updatedAt = Date.now();
      });
    },

    renameInkLayer: (layerId, rawName) => {
      const name = rawName.trim();
      if (!name) return;
      commit((draft) => {
        const s = getActiveSheet(draft);
        if (!s.inkLayers) s.inkLayers = [];
        if (layerId === LEGACY_STROKES_LAYER_ID && s.strokes && s.strokes.length > 0) {
          s.inkLayers.unshift({
            id: LEGACY_STROKES_LAYER_ID,
            name: getLegacyInkLayerName(),
            x: 0,
            y: 0,
            rotation: 0,
            strokes: s.strokes.map((st) => ({
              ...st,
              points: st.points.map((p) => ({ x: p.x, y: p.y })),
            })),
            createdAt: s.strokes[0]?.createdAt ?? Date.now(),
            updatedAt: Date.now(),
          });
          s.strokes = [];
        }
        const target = s.inkLayers.find((l) => l.id === layerId);
        if (!target) return;
        target.name = name;
        target.updatedAt = Date.now();
      });
    },

    toggleInkLayerVisibility: (layerId) => {
      let nextVisible: boolean | null = null;
      commit((draft) => {
        const s = getActiveSheet(draft);
        if (!s.inkLayers) s.inkLayers = [];
        if (layerId === LEGACY_STROKES_LAYER_ID && s.strokes && s.strokes.length > 0) {
          s.inkLayers.unshift({
            id: LEGACY_STROKES_LAYER_ID,
            name: getLegacyInkLayerName(),
            x: 0,
            y: 0,
            rotation: 0,
            strokes: s.strokes.map((st) => ({
              ...st,
              points: st.points.map((p) => ({ x: p.x, y: p.y })),
            })),
            createdAt: s.strokes[0]?.createdAt ?? Date.now(),
            updatedAt: Date.now(),
          });
          s.strokes = [];
        }
        const target = s.inkLayers.find((l) => l.id === layerId);
        if (!target) return;
        const currentlyVisible = target.visible !== false;
        target.visible = !currentlyVisible;
        target.updatedAt = Date.now();
        nextVisible = target.visible;
      });
      if (nextVisible !== null) {
        get().showToast(nextVisible ? t('store.ink.layerShown') : t('store.ink.layerHidden'));
      }
    },

    toggleInkLayerLock: (layerId) => {
      let nextLocked: boolean | null = null;
      commit((draft) => {
        const s = getActiveSheet(draft);
        if (!s.inkLayers) s.inkLayers = [];
        if (layerId === LEGACY_STROKES_LAYER_ID && s.strokes && s.strokes.length > 0) {
          s.inkLayers.unshift({
            id: LEGACY_STROKES_LAYER_ID,
            name: getLegacyInkLayerName(),
            x: 0,
            y: 0,
            rotation: 0,
            strokes: s.strokes.map((st) => ({
              ...st,
              points: st.points.map((p) => ({ x: p.x, y: p.y })),
            })),
            createdAt: s.strokes[0]?.createdAt ?? Date.now(),
            updatedAt: Date.now(),
          });
          s.strokes = [];
        }
        const target = s.inkLayers.find((l) => l.id === layerId);
        if (!target) return;
        target.locked = !Boolean(target.locked);
        target.updatedAt = Date.now();
        nextLocked = target.locked;
      });
      if (nextLocked !== null) {
        get().showToast(nextLocked ? t('store.ink.layerLocked') : t('store.ink.layerUnlocked'));
      }
    },

    reorderInkLayer: (layerId, direction) => {
      let moved = false;
      commit((draft) => {
        const s = getActiveSheet(draft);
        if (!s.inkLayers) s.inkLayers = [];
        if (s.strokes && s.strokes.length > 0) {
          const alreadyMigrated = s.inkLayers.some((l) => l.id === LEGACY_STROKES_LAYER_ID);
          if (!alreadyMigrated) {
            s.inkLayers.unshift({
              id: LEGACY_STROKES_LAYER_ID,
              name: getLegacyInkLayerName(),
              x: 0,
              y: 0,
              rotation: 0,
              strokes: s.strokes.map((st) => ({
                ...st,
                points: st.points.map((p) => ({ x: p.x, y: p.y })),
              })),
              createdAt: s.strokes[0]?.createdAt ?? Date.now(),
              updatedAt: Date.now(),
            });
          }
          s.strokes = [];
        }
        const idx = s.inkLayers.findIndex((l) => l.id === layerId);
        if (idx === -1) return;
        // SVG paints later array elements on top: 'up' moves toward end (higher z-order), 'down' moves toward 0.
        const nextIdx = direction === 'up' ? idx + 1 : idx - 1;
        if (nextIdx < 0 || nextIdx >= s.inkLayers.length) return;
        const [item] = s.inkLayers.splice(idx, 1);
        s.inkLayers.splice(nextIdx, 0, item);
        moved = true;
      });
      if (moved) {
        get().showToast(direction === 'up' ? t('store.ink.layerMovedUp') : t('store.ink.layerMovedDown'));
      }
    },

    moveInkLayerByDrag: (sourceId, targetId, visualPosition) => {
      if (sourceId === targetId) return;
      commit((draft) => {
        const s = getActiveSheet(draft);
        if (!s.inkLayers) s.inkLayers = [];
        if (s.strokes && s.strokes.length > 0) {
          const alreadyMigrated = s.inkLayers.some((l) => l.id === LEGACY_STROKES_LAYER_ID);
          if (!alreadyMigrated) {
            s.inkLayers.unshift({
              id: LEGACY_STROKES_LAYER_ID,
              name: getLegacyInkLayerName(),
              x: 0,
              y: 0,
              rotation: 0,
              strokes: s.strokes.map((st) => ({
                ...st,
                points: st.points.map((p) => ({ x: p.x, y: p.y })),
              })),
              createdAt: s.strokes[0]?.createdAt ?? Date.now(),
              updatedAt: Date.now(),
            });
          }
          s.strokes = [];
        }
        if (s.inkLayers.length <= 1) return;
        // Sidebar displays layers in reverse order (top of list = highest z-order = end of array).
        // So visual 'before' maps to array 'after', and visual 'after' maps to array 'before'.
        const arrayPosition: DropInsertPosition = visualPosition === 'before' ? 'after' : 'before';
        const prevIds = s.inkLayers.map((l) => l.id);
        const nextLayers = reorderItemsByIds(s.inkLayers, sourceId, targetId, arrayPosition);
        const nextIds = nextLayers.map((l) => l.id);
        if (isOrderEqual(prevIds, nextIds)) return;
        s.inkLayers = nextLayers;
      });
    },

    duplicateInkLayer: (layerId) => {
      let createdId: string | null = null;
      commit((draft) => {
        const s = getActiveSheet(draft);
        if (!s.inkLayers) s.inkLayers = [];
        let source = s.inkLayers.find((l) => l.id === layerId);
        if (!source && layerId === LEGACY_STROKES_LAYER_ID && s.strokes && s.strokes.length > 0) {
          source = {
            id: LEGACY_STROKES_LAYER_ID,
            name: getLegacyInkLayerName(),
            x: 0,
            y: 0,
            rotation: 0,
            strokes: [...s.strokes],
            createdAt: s.strokes[0]?.createdAt ?? Date.now(),
            updatedAt: Date.now(),
          };
          s.inkLayers.unshift(source);
          s.strokes = [];
        }
        if (!source || source.strokes.length === 0) return;
        const newId = `ink_layer_${nanoid(8)}`;
        const now = Date.now();
        const copy: InkLayerItem = {
          id: newId,
          name: t('ink.layerCopyName', { name: source.name || getLegacyInkLayerName() }),
          groupId: source.groupId,
          x: source.x + 28,
          y: source.y + 28,
          rotation: source.rotation,
          pivot: source.pivot ? { cx: source.pivot.cx, cy: source.pivot.cy } : undefined,
          visible: source.visible,
          locked: source.locked,
          strokes: source.strokes.map((st) => ({
            id: `strk_${nanoid(8)}`,
            tool: st.tool,
            color: st.color,
            width: st.width,
            opacity: st.opacity,
            points: st.points.map((p) => ({ x: p.x, y: p.y })),
            dashed: st.dashed,
            arrowMode: st.arrowMode,
            fillOpacity: st.fillOpacity,
            authorName: st.authorName,
            authorColor: st.authorColor,
            createdAt: now,
          })),
          createdAt: now,
          updatedAt: now,
        };
        s.inkLayers.push(copy);
        createdId = newId;
      });
      if (createdId) {
        get().showToast(t('store.ink.layerDuplicated'));
      }
      return createdId;
    },

    removeInkLayer: (layerId) => {
      commit((draft) => {
        const s = getActiveSheet(draft);
        if (layerId === LEGACY_STROKES_LAYER_ID) {
          s.strokes = [];
        }
        if (s.inkLayers) {
          s.inkLayers = s.inkLayers.filter((l) => l.id !== layerId);
        }
      });
      if (get().selectedInkLayerId === layerId) {
        set({ selectedInkLayerId: null });
      }
      get().showToast(t('store.ink.layerDeleted'));
    },

    clearAllInkLayers: () => {
      get().clearStrokesAction();
    },

    // Subtree Clipboard & Markdown Paste
    copySubtree: (topicId) => {
      const sheet = getActiveSheet(get().workbook);
      const id = topicId ?? get().selectedTopicId;
      if (!id || !sheet.topics[id]) return null;
      const cloned = cloneSubtreeData(sheet, id);
      if (!cloned) return null;

      // Generate plain Markdown string for system clipboard interoperability
      const tempSheet = {
        ...sheet,
        rootTopicId: cloned.rootId,
        topics: cloned.topics,
        floatingTopics: [],
      };
      const md = exportSheetToMarkdown(tempSheet);
      set({ clipboardSubtree: cloned, clipboardSubtreeMarkdown: md });
      get().showToast(t('store.clipboard.copiedSubtree', { title: sheet.topics[id].title }));
      return md;
    },

    cutSubtree: (topicId) => {
      const sheet = getActiveSheet(get().workbook);
      const id = topicId ?? get().selectedTopicId;
      if (!id || !sheet.topics[id]) return null;
      const md = get().copySubtree(id);
      if (md !== null) {
        get().removeTopic(id);
        get().showToast(t('store.clipboard.cutBranch'));
      }
      return md;
    },

    pasteSubtree: (targetParentId, options = {}) => {
      const sub = get().clipboardSubtree;
      if (!sub) return false;
      const wb = get().workbook;
      const sheet = getActiveSheet(wb);
      const hadRoot = hasRootTopic(sheet);
      const explicitTargetId =
        targetParentId && sheet.topics[targetParentId]
          ? targetParentId
          : get().selectedTopicId && sheet.topics[get().selectedTopicId!]
            ? get().selectedTopicId!
            : hadRoot
              ? sheet.rootTopicId
              : null;

      const shouldReplaceRoot =
        !hadRoot ||
        Boolean(options.replaceRoot && explicitTargetId && explicitTargetId === sheet.rootTopicId);

      if (shouldReplaceRoot && hadRoot) {
        const oldRootCount = countSubtreeTopics(sheet, sheet.rootTopicId);
        if (oldRootCount >= 3) {
          void get().createSafetySnapshot(
            'pre-bulk-delete',
            t('store.topic.preDeleteSubtreeLabel', {
              title: sheet.topics[sheet.rootTopicId]?.title.slice(0, 18) || t('topic.central'),
              count: oldRootCount,
            }),
            { silent: true, workbookOverride: wb }
          );
        }
      }

      let newRootId: string | null = null;
      commit((draft) => {
        const draftSheet = getActiveSheet(draft);
        if (shouldReplaceRoot) {
          newRootId = replaceRootWithSubtree(draftSheet, sub);
        } else if (explicitTargetId) {
          newRootId = insertSubtreeUnder(draftSheet, explicitTargetId, sub);
        }
      });
      if (newRootId) {
        set((state) => ({
          selectedTopicId: newRootId,
          selectedTopicIds: [newRootId!],
          editingTopicId: null,
          ...(shouldReplaceRoot
            ? { focusedTopicId: null, measuredSizes: {}, measureEpoch: state.measureEpoch + 1 }
            : {}),
        }));
        get().showToast(
          !hadRoot
            ? t('store.clipboard.pastedAsRoot')
            : shouldReplaceRoot
              ? t('store.clipboard.replacedRootSubtree')
              : t('store.clipboard.pastedSubtree')
        );
        return true;
      }
      return false;
    },

    pasteStructuredText: (text, targetParentId, options = {}) => {
      const forest = parseMarkdownToForest(text);
      if (forest.length === 0) return false;
      const wb = get().workbook;
      const sheet = getActiveSheet(wb);
      const hadRoot = hasRootTopic(sheet);
      const explicitTargetId =
        targetParentId && sheet.topics[targetParentId]
          ? targetParentId
          : get().selectedTopicId && sheet.topics[get().selectedTopicId!]
            ? get().selectedTopicId!
            : hadRoot
              ? sheet.rootTopicId
              : null;
      const autoFetch = useSettingsStore.getState().settings.autoFetchLinkOnPaste;

      const shouldReplaceRootWithSingle =
        forest.length === 1 &&
        (!hadRoot ||
          Boolean(options.replaceRoot && explicitTargetId && explicitTargetId === sheet.rootTopicId));

      if (shouldReplaceRootWithSingle && hadRoot) {
        const oldRootCount = countSubtreeTopics(sheet, sheet.rootTopicId);
        if (oldRootCount >= 3) {
          void get().createSafetySnapshot(
            'pre-bulk-delete',
            t('store.topic.preDeleteSubtreeLabel', {
              title: sheet.topics[sheet.rootTopicId]?.title.slice(0, 18) || t('topic.central'),
              count: oldRootCount,
            }),
            { silent: true, workbookOverride: wb }
          );
        }
      }

      let result: { createdIds: string[]; linkPairs: Array<{ topicId: string; url: string }> } = {
        createdIds: [],
        linkPairs: [],
      };
      let nextSelectedId: string | null = null;

      commit((draft) => {
        const draftSheet = getActiveSheet(draft);
        if (shouldReplaceRootWithSingle) {
          const replaced = replaceRootWithParsedBranch(draftSheet, forest[0], autoFetch);
          result = { createdIds: replaced.createdIds, linkPairs: replaced.linkPairs };
          nextSelectedId = replaced.rootId;
        } else if (!hadRoot) {
          const rootId = createRootTopic(draftSheet, {
            title: draftSheet.title || t('topic.central'),
          });
          const inserted = insertParsedForestUnder(draftSheet, rootId, forest, autoFetch);
          result = {
            createdIds: [rootId, ...inserted.createdIds],
            linkPairs: inserted.linkPairs,
          };
          nextSelectedId = rootId;
        } else if (explicitTargetId) {
          result = insertParsedForestUnder(draftSheet, explicitTargetId, forest, autoFetch);
          nextSelectedId =
            result.createdIds.length > 0 ? result.createdIds[result.createdIds.length - 1] : null;
        }
      });

      if (result.createdIds.length > 0 && nextSelectedId) {
        const createdAsRoot = !hadRoot || shouldReplaceRootWithSingle;
        set((state) => ({
          selectedTopicId: nextSelectedId,
          selectedTopicIds: [nextSelectedId!],
          editingTopicId: null,
          ...(createdAsRoot
            ? { focusedTopicId: null, measuredSizes: {}, measureEpoch: state.measureEpoch + 1 }
            : {}),
        }));
        get().showToast(
          !hadRoot
            ? t('store.clipboard.pastedOutlineAsRoot', { count: result.createdIds.length })
            : shouldReplaceRootWithSingle
              ? t('store.clipboard.replacedRootOutline', { count: result.createdIds.length })
              : t('store.clipboard.pastedOutline', { count: result.createdIds.length })
        );
        if (autoFetch) {
          for (const pair of result.linkPairs) {
            triggerMetadataFetch(wb.id, sheet.id, pair.topicId, pair.url);
          }
        }
        return true;
      }
      return false;
    },

    // Search & Filter (respects global enableFloatingSearchBar setting)
    openSearch: () => {
      const enableFloating = Boolean(useSettingsStore.getState().settings.enableFloatingSearchBar);
      const st = get();
      if (enableFloating || st.viewMode === 'outliner' || st.zenMode) {
        set((state) => ({
          search: { ...state.search, open: true },
        }));
      } else {
        set((state) => ({
          outlineSidebarOpen: true,
          outlineSearchFocusSeq: state.outlineSearchFocusSeq + 1,
        }));
      }
    },

    closeSearch: () =>
      set({
        search: { ...INITIAL_SEARCH_STATE },
      }),

    setSearchQuery: (query) => {
      set((state) => ({
        search: { ...state.search, query, activeMatchIndex: 0 },
      }));
      const st = get();
      const matches = searchWorkbookMatches(
        st.workbook,
        query,
        st.search.preset,
        st.search.tagFilter
      );
      if (matches.length > 0) {
        get().jumpToMatch(matches[0].sheetId, matches[0].topicId);
      }
    },

    setFilterPreset: (preset) => {
      set((state) => ({
        search: { ...state.search, preset, activeMatchIndex: 0 },
      }));
    },

    setTagFilter: (tagFilter) => {
      set((state) => ({
        search: { ...state.search, tagFilter, activeMatchIndex: 0 },
      }));
    },

    stepSearchMatch: (delta) => {
      const st = get();
      const matches = searchWorkbookMatches(
        st.workbook,
        st.search.query,
        st.search.preset,
        st.search.tagFilter
      );
      if (matches.length === 0) return;
      const nextIdx = (st.search.activeMatchIndex + delta + matches.length) % matches.length;
      set((state) => ({
        search: { ...state.search, activeMatchIndex: nextIdx },
      }));
      get().jumpToMatch(matches[nextIdx].sheetId, matches[nextIdx].topicId);
    },

    jumpToMatch: (sheetId, topicId) => {
      const wb = get().workbook;
      const targetSheet = wb.sheets.find((s) => s.id === sheetId);
      if (!targetSheet || !targetSheet.topics[topicId]) return;

      const needsSheetSwitch = wb.activeSheetId !== sheetId;
      commit(
        (draft) => {
          draft.activeSheetId = sheetId;
          const draftSheet = draft.sheets.find((s) => s.id === sheetId);
          if (draftSheet) {
            expandAncestors(draftSheet, topicId);
          }
        },
        {
          recordHistory: false,
          extraState: {
            selectedTopicId: topicId,
            editingTopicId: null,
            ...(needsSheetSwitch
              ? { measuredSizes: {}, measureEpoch: get().measureEpoch + 1 }
              : {}),
            focusTopicSignal: { topicId, seq: allocateFocusSignalSeq() },
          },
        }
      );
    },

    // Smart Link Paste & Card Controls
    // Inserts pasted URL(s) as child node(s) under the selected topic (or creates root on an empty canvas).
    pasteUrls: (urls, targetTopicId, options) => {
      if (urls.length === 0) return [];
      const autoFetch = useSettingsStore.getState().settings.autoFetchLinkOnPaste;
      const wb = get().workbook;
      const targetSheet =
        (options?.sheetId ? wb.sheets.find((s) => s.id === options.sheetId) : undefined) ??
        getActiveSheet(wb);
      const isTargetActiveSheet = targetSheet.id === wb.activeSheetId;
      const selectedId =
        targetTopicId && targetSheet.topics[targetTopicId]
          ? targetTopicId
          : isTargetActiveSheet && get().selectedTopicId && targetSheet.topics[get().selectedTopicId!]
            ? get().selectedTopicId!
            : hasRootTopic(targetSheet)
              ? targetSheet.rootTopicId
              : null;

      const createdPairs: { topicId: string; url: string }[] = [];

      commit((draft) => {
        const sheet =
          draft.sheets.find((s) => s.id === targetSheet.id) ?? getActiveSheet(draft);
        const parentId =
          selectedId && sheet.topics[selectedId]
            ? selectedId
            : hasRootTopic(sheet)
              ? sheet.rootTopicId
              : null;

        if (!parentId) {
          if (urls.length === 1) {
            const url = urls[0];
            const rootId = createRootTopic(sheet, {
              title: formatUrlFallbackTitle(url),
              link: {
                url,
                mediaType: detectPreliminaryMediaType(url),
                status: autoFetch ? 'loading' : 'ready',
                displayModeOverride: 'inherit',
              },
            });
            createdPairs.push({ topicId: rootId, url });
            return;
          }
          const rootId = createRootTopic(sheet, {
            title: sheet.title || t('topic.central'),
          });
          for (const url of urls) {
            const newId = addChildTopic(sheet, rootId, {
              title: formatUrlFallbackTitle(url),
              link: {
                url,
                mediaType: detectPreliminaryMediaType(url),
                status: autoFetch ? 'loading' : 'ready',
                displayModeOverride: 'inherit',
              },
            });
            if (newId) {
              createdPairs.push({ topicId: newId, url });
            }
          }
          return;
        }

        for (const url of urls) {
          const newId = addChildTopic(sheet, parentId, {
            title: formatUrlFallbackTitle(url),
            link: {
              url,
              mediaType: detectPreliminaryMediaType(url),
              status: autoFetch ? 'loading' : 'ready',
              displayModeOverride: 'inherit',
            },
          });
          if (newId) {
            createdPairs.push({ topicId: newId, url });
          }
        }
      });

      if (createdPairs.length > 0) {
        const last = createdPairs[createdPairs.length - 1];
        if (isTargetActiveSheet) {
          set({
            selectedTopicId: last.topicId,
            selectedTopicIds: [last.topicId],
            editingTopicId: null,
          });
        }
        if (autoFetch) {
          get().showToast(
            createdPairs.length === 1
              ? t('store.link.pastedSingle')
              : t('store.link.pastedBatch', { count: createdPairs.length })
          );
          for (const pair of createdPairs) {
            triggerMetadataFetch(wb.id, targetSheet.id, pair.topicId, pair.url);
          }
        }
      }
      return createdPairs.map((pair) => pair.topicId);
    },

    applyTopicsPatch: (items) => {
      if (!Array.isArray(items) || items.length === 0) return 0;
      const updatedTopicIds = new Set<string>();

      commit((draft) => {
        for (const item of items) {
          const sheet =
            (item.sheetId ? draft.sheets.find((s) => s.id === item.sheetId) : undefined) ??
            getActiveSheet(draft);
          const node = sheet.topics[item.topicId];
          if (!node) continue;

          const { patch } = item;
          let changed = false;

          if (typeof patch.title === 'string') {
            if (node.title !== patch.title) {
              node.title = patch.title;
              changed = true;
            }
            const nextManual = patch.titleManuallyEdited ?? true;
            if (node.titleManuallyEdited !== nextManual) {
              node.titleManuallyEdited = nextManual;
              changed = true;
            }
          }

          if (patch.taskStatus !== undefined) {
            const nextStatus = patch.taskStatus === 'none' ? undefined : patch.taskStatus;
            if (node.taskStatus !== nextStatus) {
              node.taskStatus = nextStatus;
              changed = true;
            }
          }

          if (patch.note !== undefined) {
            const nextNote = patch.note.trim().length > 0 ? patch.note : undefined;
            if (node.note !== nextNote) {
              node.note = nextNote;
              changed = true;
            }
          }

          if (Array.isArray(patch.labels)) {
            const cleaned = Array.from(
              new Set(
                patch.labels
                  .map((l) => l.trim().replace(/^#/, ''))
                  .filter((l) => l.length > 0)
              )
            );
            node.labels = cleaned.length > 0 ? cleaned : undefined;
            changed = true;
          } else {
            let labels = [...(node.labels ?? [])];
            let labelsChanged = false;
            if (Array.isArray(patch.addLabels) && patch.addLabels.length > 0) {
              for (const raw of patch.addLabels) {
                const label = raw.trim().replace(/^#/, '');
                if (label && !labels.includes(label)) {
                  labels.push(label);
                  labelsChanged = true;
                }
              }
            }
            if (Array.isArray(patch.removeLabels) && patch.removeLabels.length > 0) {
              const removeSet = new Set(
                patch.removeLabels
                  .map((l) => l.trim().replace(/^#/, ''))
                  .filter((l) => l.length > 0)
              );
              const filtered = labels.filter((l) => !removeSet.has(l));
              if (filtered.length !== labels.length) {
                labels = filtered;
                labelsChanged = true;
              }
            }
            if (labelsChanged) {
              node.labels = labels.length > 0 ? labels : undefined;
              changed = true;
            }
          }

          if (Array.isArray(patch.markers)) {
            const cleaned = Array.from(
              new Set(patch.markers.map((m) => m.trim()).filter((m) => m.length > 0))
            );
            node.markers = cleaned.length > 0 ? cleaned : undefined;
            changed = true;
          } else {
            let markers = [...(node.markers ?? [])];
            let markersChanged = false;
            if (patch.priority !== undefined) {
              const withoutPriority = markers.filter((m) => !m.startsWith('priority-'));
              if (
                patch.priority !== null &&
                Number.isInteger(patch.priority) &&
                patch.priority >= 1 &&
                patch.priority <= 7
              ) {
                markers = [`priority-${patch.priority}`, ...withoutPriority];
              } else {
                markers = withoutPriority;
              }
              markersChanged = true;
            }
            if (Array.isArray(patch.toggleMarkers) && patch.toggleMarkers.length > 0) {
              for (const markerId of patch.toggleMarkers) {
                markers = toggleMarkerList(markers, markerId);
              }
              markersChanged = true;
            }
            if (markersChanged) {
              node.markers = markers.length > 0 ? markers : undefined;
              changed = true;
            }
          }

          if (changed) {
            updatedTopicIds.add(node.id);
          }
        }
      });

      if (updatedTopicIds.size > 0) {
        set((state) => {
          const nextSizes = { ...state.measuredSizes };
          for (const id of updatedTopicIds) {
            delete nextSizes[id];
          }
          return {
            measuredSizes: nextSizes,
            measureEpoch: state.measureEpoch + 1,
          };
        });
      }

      return updatedTopicIds.size;
    },

    attachLinkToTopic: (topicId, url) => {
      const wb = get().workbook;
      const activeSheet = getActiveSheet(wb);
      const autoFetch = useSettingsStore.getState().settings.autoFetchLinkOnPaste;
      let resolvedTopicId = topicId;
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        let node = resolvedTopicId ? sheet.topics[resolvedTopicId] : undefined;
        if (!node && !hasRootTopic(sheet)) {
          resolvedTopicId = createRootTopic(sheet, { title: formatUrlFallbackTitle(url) });
          node = sheet.topics[resolvedTopicId];
        }
        if (!node) return;
        const isPlaceholder = PLACEHOLDER_TITLES.has(node.title.trim());
        if (isPlaceholder) {
          node.title = formatUrlFallbackTitle(url);
          node.titleManuallyEdited = false;
        }
        node.link = {
          url,
          mediaType: detectPreliminaryMediaType(url),
          status: autoFetch ? 'loading' : 'ready',
          displayModeOverride: 'inherit',
        };
      });
      if (resolvedTopicId && !activeSheet.topics[resolvedTopicId]) {
        set({ selectedTopicId: resolvedTopicId, selectedTopicIds: [resolvedTopicId] });
      }
      if (autoFetch && resolvedTopicId) {
        triggerMetadataFetch(wb.id, activeSheet.id, resolvedTopicId, url);
      }
    },

    setTopicLinkDisplayOverride: (topicId, mode) => {
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        const node = sheet.topics[topicId];
        if (!node?.link) return;
        node.link.displayModeOverride = mode;
      });
      set((state) => {
        const nextSizes = { ...state.measuredSizes };
        delete nextSizes[topicId];
        return { measuredSizes: nextSizes, measureEpoch: state.measureEpoch + 1 };
      });
    },

    batchSetTopicLinkDisplayOverride: (ids, mode) => {
      const uniqueIds = Array.from(new Set(ids));
      if (uniqueIds.length === 0) return;
      const updatedIds: string[] = [];
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        for (const id of uniqueIds) {
          const node = sheet.topics[id];
          if (!node?.link) continue;
          node.link.displayModeOverride = mode;
          updatedIds.push(id);
        }
      });
      if (updatedIds.length === 0) return;
      set((state) => {
        const nextSizes = { ...state.measuredSizes };
        for (const id of updatedIds) delete nextSizes[id];
        return { measuredSizes: nextSizes, measureEpoch: state.measureEpoch + 1 };
      });
    },

    setTopicTweetWidth: (topicId, width) => {
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        const node = sheet.topics[topicId];
        if (!node?.link) return;
        node.link.tweetWidth = width;
      });
      set((state) => {
        const nextSizes = { ...state.measuredSizes };
        delete nextSizes[topicId];
        return { measuredSizes: nextSizes, measureEpoch: state.measureEpoch + 1 };
      });
    },

    batchSetTopicTweetWidth: (ids, width) => {
      const uniqueIds = Array.from(new Set(ids));
      if (uniqueIds.length === 0) return;
      const updatedIds: string[] = [];
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        for (const id of uniqueIds) {
          const node = sheet.topics[id];
          if (!node?.link) continue;
          node.link.tweetWidth = width;
          updatedIds.push(id);
        }
      });
      if (updatedIds.length === 0) return;
      set((state) => {
        const nextSizes = { ...state.measuredSizes };
        for (const id of updatedIds) delete nextSizes[id];
        return { measuredSizes: nextSizes, measureEpoch: state.measureEpoch + 1 };
      });
    },

    refreshTopicLink: (topicId) => {
      const wb = get().workbook;
      const sheet = getActiveSheet(wb);
      const node = sheet.topics[topicId];
      if (!node?.link) return;
      const url = node.link.url;
      commit(
        (draft) => {
          const draftNode = getActiveSheet(draft).topics[topicId];
          if (!draftNode?.link) return;
          draftNode.link.status = 'loading';
          draftNode.link.errorMessage = undefined;
          draftNode.titleManuallyEdited = false;
        },
        { recordHistory: false }
      );
      triggerMetadataFetch(wb.id, sheet.id, topicId, url, true);
    },

    batchRefreshTopicLinks: (ids) => {
      const uniqueIds = Array.from(new Set(ids));
      if (uniqueIds.length === 0) return;
      const wb = get().workbook;
      const sheet = getActiveSheet(wb);
      const linkTargets: Array<{ id: string; url: string }> = [];
      for (const id of uniqueIds) {
        const url = sheet.topics[id]?.link?.url;
        if (url) linkTargets.push({ id, url });
      }
      if (linkTargets.length === 0) {
        get().showToast(t('store.link.noneToRefresh'));
        return;
      }
      commit(
        (draft) => {
          const draftSheet = getActiveSheet(draft);
          for (const target of linkTargets) {
            const dn = draftSheet.topics[target.id];
            if (dn?.link) {
              dn.link.status = 'loading';
              dn.link.errorMessage = undefined;
            }
          }
        },
        { recordHistory: false }
      );
      for (const target of linkTargets) {
        triggerMetadataFetch(wb.id, sheet.id, target.id, target.url, true);
      }
      get().showToast(t('store.link.refreshingBatch', { count: linkTargets.length }));
    },

    refreshAllLinksInSheet: () => {
      const wb = get().workbook;
      const sheet = getActiveSheet(wb);
      const linkTargets = Object.values(sheet.topics).filter((topic) => Boolean(topic.link?.url));
      if (linkTargets.length === 0) {
        get().showToast(t('store.link.noneToRefresh'));
        return;
      }
      commit(
        (draft) => {
          const draftSheet = getActiveSheet(draft);
          for (const topic of linkTargets) {
            const dn = draftSheet.topics[topic.id];
            if (dn?.link) {
              dn.link.status = 'loading';
              dn.link.errorMessage = undefined;
            }
          }
        },
        { recordHistory: false }
      );
      for (const topic of linkTargets) {
        if (topic.link?.url) {
          triggerMetadataFetch(wb.id, sheet.id, topic.id, topic.link.url, true);
        }
      }
      get().showToast(t('store.link.refreshingBatch', { count: linkTargets.length }));
    },

    setTopicLinkCustomThumbnail: (topicId, thumbnailDataUrl) => {
      commit((draft) => {
        const node = getActiveSheet(draft).topics[topicId];
        if (!node?.link) return;
        node.link.thumbnailDataUrl = thumbnailDataUrl;
        node.link.status = 'ready';
        node.link.errorMessage = undefined;
      });
      set((state) => {
        const nextSizes = { ...state.measuredSizes };
        delete nextSizes[topicId];
        return { measuredSizes: nextSizes, measureEpoch: state.measureEpoch + 1 };
      });
      get().showToast(t('store.link.thumbnailUpdated'));
    },

    detachTopicLink: (topicId) => {
      commit((draft) => {
        const sheet = getActiveSheet(draft);
        const node = sheet.topics[topicId];
        if (!node) return;
        delete node.link;
        node.titleManuallyEdited = undefined;
      });
      set((state) => {
        const nextSizes = { ...state.measuredSizes };
        delete nextSizes[topicId];
        return { measuredSizes: nextSizes, measureEpoch: state.measureEpoch + 1 };
      });
    },

    // History & Layout Measurement
    undo: () => {
      const { past, workbook, future, measureEpoch, openWorkbooks, selectedTopicId, focusedTopicId } =
        get();
      if (past.length === 0) return;
      const previous = past[past.length - 1];
      const prevSheet = getActiveSheet(previous);
      const nextSelected =
        selectedTopicId && prevSheet.topics[selectedTopicId]
          ? selectedTopicId
          : hasRootTopic(prevSheet)
            ? prevSheet.rootTopicId
            : null;
      set({
        workbook: previous,
        openWorkbooks: { ...openWorkbooks, [previous.id]: previous },
        past: past.slice(0, -1),
        future: [workbook, ...future.slice(0, MAX_HISTORY - 1)],
        selectedTopicId: nextSelected,
        selectedTopicIds: nextSelected ? [nextSelected] : [],
        focusedTopicId: focusedTopicId && prevSheet.topics[focusedTopicId] ? focusedTopicId : null,
        editingTopicId: null,
        measuredSizes: {},
        measureEpoch: measureEpoch + 1,
      });
      scheduleSave(previous);
    },

    redo: () => {
      const { past, workbook, future, measureEpoch, openWorkbooks, selectedTopicId, focusedTopicId } =
        get();
      if (future.length === 0) return;
      const next = future[0];
      const nextSheet = getActiveSheet(next);
      const nextSelected =
        selectedTopicId && nextSheet.topics[selectedTopicId]
          ? selectedTopicId
          : hasRootTopic(nextSheet)
            ? nextSheet.rootTopicId
            : null;
      set({
        workbook: next,
        openWorkbooks: { ...openWorkbooks, [next.id]: next },
        past: [...past.slice(-(MAX_HISTORY - 1)), workbook],
        future: future.slice(1),
        selectedTopicId: nextSelected,
        selectedTopicIds: nextSelected ? [nextSelected] : [],
        focusedTopicId: focusedTopicId && nextSheet.topics[focusedTopicId] ? focusedTopicId : null,
        editingTopicId: null,
        measuredSizes: {},
        measureEpoch: measureEpoch + 1,
      });
      scheduleSave(next);
    },

    reportNodeSize: (id, size) => {
      const prev = get().measuredSizes[id];
      if (
        prev &&
        Math.abs(prev.width - size.width) < 1.5 &&
        Math.abs(prev.height - size.height) < 1.5
      ) {
        return;
      }
      set((state) => ({
        measuredSizes: {
          ...state.measuredSizes,
          [id]: size,
        },
      }));
    },

    clearMeasuredSizes: () => {
      set((state) => ({ measuredSizes: {}, measureEpoch: state.measureEpoch + 1 }));
    },
  };
});
