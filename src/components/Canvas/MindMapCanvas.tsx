import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { nanoid } from 'nanoid';
import {
  ArrowLeftRight,
  BoxSelect,
  CheckSquare,
  Eye,
  EyeOff,
  GitBranch,
  Hand,
  ImagePlus,
  Magnet,
  PenTool,
  Plus,
  RotateCcw,
  Sparkles,
  Spline,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  compressImageFileToAttachment,
  extractImagesFromDataTransfer,
} from '../../core/imageUtils';
import {
  computeInkLayerLocalBounds,
  computeInkLayerWorldBounds,
  constrainShapeEndpoint,
  getInkLayerPivot,
  inkLayerLocalToWorld,
  isPointNearStroke,
  PEN_OPACITY,
  resolveSheetInkLayers,
  simplifyStrokePoints,
  worldPointToInkLayerLocal,
} from '../../core/inkStrokes';
import { extractUrlsFromPaste } from '../../core/linkDisplay';
import {
  computeReorderIndicatorGeometry,
  resolveTopicGapReorderTarget,
  type ReorderIndicatorGeometry,
} from '../../core/layout/dragDropResolver';
import { computeSheetLayout } from '../../core/layout/mindMapLayout';
import {
  computeVisibleWorldRect,
  cullLayoutForViewport,
} from '../../core/layout/viewportCulling';
import {
  buildCubicRelationshipGeometry,
  computeDefaultRelationshipControlOffsets,
  computeNodeEdgeAnchor,
} from '../../core/layout/visualElementsLayout';
import { computeDescendantTaskRollup, NODE_FILL_SWATCHES } from '../../core/markers';
import { matchesShortcutEvent } from '../../core/shortcuts';
import { computePinchCamera } from '../../core/touchGestures';
import {
  countDescendants,
  filterTopLevelTopicIds,
  findSpatialNeighbor,
  getActiveSheet,
  getFallbackTopicId,
  hasRootTopic,
  isDescendant,
  isFloatingRoot,
  isLogicStructure,
  projectFocusedSheet,
  resolveLogicBranchOwnerId,
  snapCoordinateToGrid,
  topicMatchesFilter,
} from '../../core/treeOps';
import type {
  InkArrowMode,
  LayoutResult,
  NodeSize,
  StrokeItem,
  StrokePoint,
  StrokeToolKind,
  StructureType,
  Workbook,
} from '../../core/types';
import { useI18n } from '../../i18n';
import { resolveLocalCollabIdentity, usePresenceStore } from '../../store/usePresenceStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useResolvedTheme } from '../../store/useTheme';
import { useWorkbookStore, type CanvasGroupMoveItem } from '../../store/useWorkbookStore';
import { AnnotationsLayer } from './AnnotationsLayer';
import { EdgeLayer } from './EdgeLayer';
import { InkFloatingToolbar } from './InkFloatingToolbar';
import { InkLayer, type InkLayerTransformOverride } from './InkLayer';
import { Minimap } from './Minimap';
import { PresenceOverlay } from './PresenceOverlay';
import {
  TopicNodeView,
  type DropPlacement,
  type RemoteTopicIndicator,
} from './TopicNodeView';

export interface MindMapCanvasHandle {
  fitToView: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetZoom: () => void;
  getLayout: () => LayoutResult;
}

export interface MindMapCanvasProps {
  paneId?: 'left' | 'right';
  isActivePane?: boolean;
  workbookOverride?: Workbook | null;
  structureOverride?: StructureType;
  onRequestActivatePane?: (selectTopicId?: string) => void;
  onZoomChange?: (zoom: number) => void;
  onVirtualizationStats?: (stats: { visible: number; total: number; active: boolean }) => void;
}

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 2.5;

export interface CachedCamera {
  x: number;
  y: number;
  zoom: number;
}

const PANE_CAMERA_CACHE = new Map<string, CachedCamera>();

export function buildCanvasCameraKey(
  paneId: 'left' | 'right',
  workbookId: string,
  sheetId: string,
  structure: StructureType,
  focusedTopicId: string | null
): string {
  return `${paneId}:${workbookId}:${sheetId}:${structure}:${focusedTopicId ?? 'root'}`;
}

export function clearCanvasCameraCache(): void {
  PANE_CAMERA_CACHE.clear();
}

export const MindMapCanvas = React.forwardRef<MindMapCanvasHandle, MindMapCanvasProps>(
  (
    {
      paneId = 'left',
      isActivePane = true,
      workbookOverride,
      structureOverride,
      onRequestActivatePane,
      onZoomChange,
      onVirtualizationStats,
    },
    ref
  ) => {
    const { t } = useI18n();
    const viewportRef = useRef<HTMLDivElement>(null);

    const storeWorkbook = useWorkbookStore((s) => s.workbook);
    const selectedTopicId = useWorkbookStore((s) => s.selectedTopicId);
    const selectedTopicIds = useWorkbookStore((s) => s.selectedTopicIds);
    const editingTopicId = useWorkbookStore((s) => s.editingTopicId);
    const storeMeasuredSizes = useWorkbookStore((s) => s.measuredSizes);
    const measureEpoch = useWorkbookStore((s) => s.measureEpoch);
    const search = useWorkbookStore((s) => s.search);
    const focusTopicSignal = useWorkbookStore((s) => s.focusTopicSignal);
    const selectedInkLayerId = useWorkbookStore((s) => s.selectedInkLayerId);
    const focusInkLayerSignal = useWorkbookStore((s) => s.focusInkLayerSignal);
    const editInkLayerSignal = useWorkbookStore((s) => s.editInkLayerSignal);
    const consumeFocusTopicSignal = useWorkbookStore((s) => s.consumeFocusTopicSignal);
    const consumeFocusInkLayerSignal = useWorkbookStore((s) => s.consumeFocusInkLayerSignal);
    const consumeEditInkLayerSignal = useWorkbookStore((s) => s.consumeEditInkLayerSignal);
    const lastConsumedFocusTopicSeqRef = useRef<number>(0);
    const lastConsumedFocusInkSeqRef = useRef<number>(0);
    const lastConsumedEditInkSeqRef = useRef<number>(0);
    const focusedTopicId = useWorkbookStore((s) => s.focusedTopicId);
    const linkingSourceId = useWorkbookStore((s) => s.linkingSourceId);
    const minimapOpen = useWorkbookStore((s) => s.minimapOpen);

    const selectTopic = useWorkbookStore((s) => s.selectTopic);
    const toggleTopicSelection = useWorkbookStore((s) => s.toggleTopicSelection);
    const setSelectedTopicIds = useWorkbookStore((s) => s.setSelectedTopicIds);
    const selectAllTopics = useWorkbookStore((s) => s.selectAllTopics);
    const clearMultiSelection = useWorkbookStore((s) => s.clearMultiSelection);
    const batchUpdateTopicStyle = useWorkbookStore((s) => s.batchUpdateTopicStyle);
    const batchSetTaskStatus = useWorkbookStore((s) => s.batchSetTaskStatus);
    const batchAddLabel = useWorkbookStore((s) => s.batchAddLabel);
    const batchRemoveTopics = useWorkbookStore((s) => s.batchRemoveTopics);
    const startEditing = useWorkbookStore((s) => s.startEditing);
    const stopEditing = useWorkbookStore((s) => s.stopEditing);
    const updateTopicTitle = useWorkbookStore((s) => s.updateTopicTitle);
    const addChild = useWorkbookStore((s) => s.addChild);
    const addSibling = useWorkbookStore((s) => s.addSibling);
    const createRootTopicAction = useWorkbookStore((s) => s.createRootTopicAction);
    const removeTopic = useWorkbookStore((s) => s.removeTopic);
    const moveTopicAction = useWorkbookStore((s) => s.moveTopicAction);
    const batchMoveTopicsToTarget = useWorkbookStore((s) => s.batchMoveTopicsToTarget);
    const batchMoveTopicsOnCanvas = useWorkbookStore((s) => s.batchMoveTopicsOnCanvas);
    const toggleLogicDirection = useWorkbookStore((s) => s.toggleLogicDirection);
    const flipLogicBranchSide = useWorkbookStore((s) => s.flipLogicBranchSide);
    const toggleLogicLineStyle = useWorkbookStore((s) => s.toggleLogicLineStyle);
    const reorderTopic = useWorkbookStore((s) => s.reorderTopic);
    const toggleTopicCollapse = useWorkbookStore((s) => s.toggleTopicCollapse);
    const cycleTopicTaskStatus = useWorkbookStore((s) => s.cycleTopicTaskStatus);
    const createFloatingTopic = useWorkbookStore((s) => s.createFloatingTopic);
    const moveFloatingTopic = useWorkbookStore((s) => s.moveFloatingTopic);
    const detachTopicAction = useWorkbookStore((s) => s.detachTopicAction);
    const setMainBranchFreeOffset = useWorkbookStore((s) => s.setMainBranchFreeOffset);
    const setRootFreeOffset = useWorkbookStore((s) => s.setRootFreeOffset);
    const resetAllBranchOffsets = useWorkbookStore((s) => s.resetAllBranchOffsets);
    const copySubtree = useWorkbookStore((s) => s.copySubtree);
    const cutSubtree = useWorkbookStore((s) => s.cutSubtree);
    const pasteSubtree = useWorkbookStore((s) => s.pasteSubtree);
    const pasteStructuredText = useWorkbookStore((s) => s.pasteStructuredText);
    const pasteImageAttachment = useWorkbookStore((s) => s.pasteImageAttachment);
    const setLightboxImage = useWorkbookStore((s) => s.setLightboxImage);
    const openSearch = useWorkbookStore((s) => s.openSearch);
    const setTagFilter = useWorkbookStore((s) => s.setTagFilter);
    const openNoteInSplit = useWorkbookStore((s) => s.openNoteInSplit);
    const removeTopicCallout = useWorkbookStore((s) => s.removeTopicCallout);
    const updateBoundary = useWorkbookStore((s) => s.updateBoundary);
    const removeBoundary = useWorkbookStore((s) => s.removeBoundary);
    const updateSummary = useWorkbookStore((s) => s.updateSummary);
    const removeSummary = useWorkbookStore((s) => s.removeSummary);
    const startRelationshipLinking = useWorkbookStore((s) => s.startRelationshipLinking);
    const completeRelationshipTo = useWorkbookStore((s) => s.completeRelationshipTo);
    const cancelRelationshipLinking = useWorkbookStore((s) => s.cancelRelationshipLinking);
    const updateRelationship = useWorkbookStore((s) => s.updateRelationship);
    const resetRelationshipCurve = useWorkbookStore((s) => s.resetRelationshipCurve);
    const removeRelationship = useWorkbookStore((s) => s.removeRelationship);
    const addStrokeToInkLayer = useWorkbookStore((s) => s.addStrokeToInkLayer);
    const removeStrokeFromInkLayer = useWorkbookStore((s) => s.removeStrokeFromInkLayer);
    const updateInkLayerTransform = useWorkbookStore((s) => s.updateInkLayerTransform);
    const selectInkLayer = useWorkbookStore((s) => s.selectInkLayer);
    const toggleInkLayerVisibility = useWorkbookStore((s) => s.toggleInkLayerVisibility);
    const toggleInkLayerLock = useWorkbookStore((s) => s.toggleInkLayerLock);
    const duplicateInkLayer = useWorkbookStore((s) => s.duplicateInkLayer);
    const removeInkLayer = useWorkbookStore((s) => s.removeInkLayer);
    const clearAllInkLayers = useWorkbookStore((s) => s.clearAllInkLayers);
    const collabClientId = useWorkbookStore((s) => s.collabClientId);
    const pasteUrls = useWorkbookStore((s) => s.pasteUrls);
    const attachLinkToTopic = useWorkbookStore((s) => s.attachLinkToTopic);
    const setTopicLinkDisplayOverride = useWorkbookStore((s) => s.setTopicLinkDisplayOverride);
    const refreshTopicLink = useWorkbookStore((s) => s.refreshTopicLink);
    const detachTopicLink = useWorkbookStore((s) => s.detachTopicLink);
    const undo = useWorkbookStore((s) => s.undo);
    const redo = useWorkbookStore((s) => s.redo);
    const reportNodeSize = useWorkbookStore((s) => s.reportNodeSize);
    const showToast = useWorkbookStore((s) => s.showToast);

    const globalSettings = useSettingsStore((s) => s.settings);
    const updateSettings = useSettingsStore((s) => s.updateSettings);
    const snapToGrid = globalSettings.snapToGrid ?? true;
    const gridSize = globalSettings.gridSize ?? 24;

    const workbook = workbookOverride ?? storeWorkbook;
    const isSameWorkbookAsStore = workbook.id === storeWorkbook.id;
    const effectiveFocusedId = isSameWorkbookAsStore ? focusedTopicId : null;

    const rawSheetBase = getActiveSheet(workbook);
    const rawSheet = useMemo(
      () =>
        structureOverride && rawSheetBase.structure !== structureOverride
          ? { ...rawSheetBase, structure: structureOverride }
          : rawSheetBase,
      [rawSheetBase, structureOverride]
    );
    const sheet = useMemo(
      () => projectFocusedSheet(rawSheet, effectiveFocusedId),
      [rawSheet, effectiveFocusedId]
    );
    const theme = useResolvedTheme(sheet.themeId);

    const useLocalSizes = !isSameWorkbookAsStore || Boolean(structureOverride);
    const [localMeasuredSizes, setLocalMeasuredSizes] = useState<Record<string, NodeSize>>({});
    const reportLocalNodeSize = useCallback((id: string, size: NodeSize) => {
      setLocalMeasuredSizes((prev) => {
        const cur = prev[id];
        if (cur && Math.abs(cur.width - size.width) < 1.5 && Math.abs(cur.height - size.height) < 1.5) {
          return prev;
        }
        return { ...prev, [id]: size };
      });
    }, []);
    const activeMeasuredSizes = useLocalSizes ? localMeasuredSizes : storeMeasuredSizes;
    const activeReportNodeSize = useLocalSizes ? reportLocalNodeSize : reportNodeSize;

    const [rootDragPreview, setRootDragPreview] = useState<{
      dx: number;
      dy: number;
      floatingPositions?: Record<string, { x: number; y: number }>;
    } | null>(null);

    const effectiveSheetForLayout = useMemo(() => {
      if (!rootDragPreview || !sheet.rootTopicId || !sheet.topics[sheet.rootTopicId]) return sheet;
      const rootNode = sheet.topics[sheet.rootTopicId];
      const nextTopics = {
        ...sheet.topics,
        [sheet.rootTopicId]: {
          ...rootNode,
          freeOffset: { dx: rootDragPreview.dx, dy: rootDragPreview.dy },
        },
      };
      const nextFloatings =
        rootDragPreview.floatingPositions && sheet.floatingTopics
          ? sheet.floatingTopics.map((ft) => {
              const override = rootDragPreview.floatingPositions?.[ft.topicId];
              return override ? { ...ft, x: override.x, y: override.y } : ft;
            })
          : sheet.floatingTopics;
      return {
        ...sheet,
        topics: nextTopics,
        floatingTopics: nextFloatings,
      };
    }, [sheet, rootDragPreview]);

    const layout = useMemo(
      () =>
        computeSheetLayout(
          effectiveSheetForLayout,
          activeMeasuredSizes,
          workbook.linkSettings,
          globalSettings
        ),
      [effectiveSheetForLayout, activeMeasuredSizes, workbook.linkSettings, globalSettings]
    );

    const cameraKey = buildCanvasCameraKey(
      paneId,
      workbook.id,
      sheet.id,
      sheet.structure,
      effectiveFocusedId
    );
    const cameraKeyRef = useRef(cameraKey);
    cameraKeyRef.current = cameraKey;
    const hasInitializedCameraRef = useRef(false);

    const [camera, setCamera] = useState<CachedCamera>(
      () => PANE_CAMERA_CACHE.get(cameraKey) ?? { x: 0, y: 0, zoom: 1 }
    );
    const [viewportSize, setViewportSize] = useState({ width: 1200, height: 760 });
    const [isPanning, setIsPanning] = useState(false);
    const [canvasTool, setCanvasTool] = useState<'pan' | 'select'>(
      () => globalSettings.defaultCanvasLeftDrag ?? 'select'
    );
    const [spacePanActive, setSpacePanActive] = useState(false);
    const spaceHeldRef = useRef(false);
    const spacePannedRef = useRef(false);
    const shiftHeldRef = useRef(false);
    const lastImagePasteRef = useRef<{ sig: string; ts: number } | null>(null);
    const dragGrabOffsetRef = useRef<{ x: number; y: number }>({ x: 60, y: 20 });
    const [canvasDropGhost, setCanvasDropGhost] = useState<{
      items: Array<{ x: number; y: number; width: number; height: number }>;
      mode: 'move-floating' | 'offset-main' | 'detach' | 'group-move';
      count: number;
    } | null>(null);
    const [marqueeRect, setMarqueeRect] = useState<{
      left: number;
      top: number;
      width: number;
      height: number;
    } | null>(null);
    const [selectedRelationshipId, setSelectedRelationshipId] = useState<string | null>(null);
    const [linkingCursorWorld, setLinkingCursorWorld] = useState<{ x: number; y: number } | null>(
      null
    );
    const [linkingHoverTopicId, setLinkingHoverTopicId] = useState<string | null>(null);
    const [reattachHoverTopicId, setReattachHoverTopicId] = useState<string | null>(null);
    const [draggingExternalImage, setDraggingExternalImage] = useState(false);
    const [batchTagDraft, setBatchTagDraft] = useState('');
    const [showBatchTagInput, setShowBatchTagInput] = useState(false);

    // Phase 11.1: PureRef-style World-Space Ink Whiteboard & Movable/Rotatable Layers State
    const [inkTool, setInkTool] = useState<'off' | 'pen' | 'line' | 'circle' | 'rect' | 'eraser'>('off');
    const lastDrawToolRef = useRef<'pen' | 'line' | 'circle' | 'rect'>('pen');
    const [ctrlEraseHeld, setCtrlEraseHeld] = useState(false);
    const [inkColor, setInkColor] = useState<string>('#EF4444');
    const [inkOpacity, setInkOpacity] = useState<number>(PEN_OPACITY);
    const [inkWidth, setInkWidth] = useState<number>(4.5);
    const [inkDashed, setInkDashed] = useState<boolean>(false);
    const [inkArrowMode, setInkArrowMode] = useState<InkArrowMode>('none');
    const [inkShapeFill, setInkShapeFill] = useState<boolean>(false);
    const [inkPopoverCloseSeq, setInkPopoverCloseSeq] = useState<number>(0);
    const [showInkLayer, setShowInkLayer] = useState<boolean>(true);
    const [activeInkLayerId, setActiveInkLayerId] = useState<string | null>(null);
    const setSelectedInkLayerId = selectInkLayer;
    const [inkTransformOverride, setInkTransformOverride] =
      useState<InkLayerTransformOverride | null>(null);
    const [activeDraftStroke, setActiveDraftStroke] = useState<StrokeItem | null>(null);
    const [hoveredEraseStrokeId, setHoveredEraseStrokeId] = useState<string | null>(null);

    const inkLayers = useMemo(
      () => resolveSheetInkLayers(sheet),
      [sheet.inkLayers, sheet.strokes]
    );
    const totalInkStrokeCount = useMemo(
      () => inkLayers.reduce((sum, l) => sum + l.strokes.length, 0),
      [inkLayers]
    );
    const effectiveInkTool =
      inkTool === 'off' ? 'off' : ctrlEraseHeld ? 'eraser' : inkTool;

    const enterInkMode = useCallback(
      (targetLayerId?: string) => {
        setSelectedInkLayerId(null);
        setSelectedRelationshipId(null);
        setShowInkLayer(true);
        setHoveredEraseStrokeId(null);
        setCtrlEraseHeld(false);
        setActiveInkLayerId(targetLayerId ?? `ink_layer_${nanoid(8)}`);
        setInkTool(lastDrawToolRef.current || 'pen');
      },
      []
    );

    const exitInkMode = useCallback(() => {
      const finishedLayerId = activeInkLayerId;
      setInkTool('off');
      setCtrlEraseHeld(false);
      setInkPopoverCloseSeq((seq) => seq + 1);
      setHoveredEraseStrokeId(null);
      setActiveInkLayerId(null);
      if (finishedLayerId) {
        const currentSheet = getActiveSheet(useWorkbookStore.getState().workbook);
        const layersNow = resolveSheetInkLayers(currentSheet);
        if (layersNow.some((l) => l.id === finishedLayerId && l.strokes.length > 0)) {
          setSelectedInkLayerId(finishedLayerId);
        }
      }
    }, [activeInkLayerId]);

    const startNewInkLayerSession = useCallback(() => {
      setActiveInkLayerId(`ink_layer_${nanoid(8)}`);
      showToast(t('canvas.ink.toastNewLayer'));
    }, [showToast, t]);

    // Clear selectedInkLayerId if that layer no longer exists (e.g. after Undo/Delete/Sheet switch)
    useEffect(() => {
      if (selectedInkLayerId && !inkLayers.some((l) => l.id === selectedInkLayerId)) {
        setSelectedInkLayerId(null);
      }
    }, [selectedInkLayerId, inkLayers, setSelectedInkLayerId]);

    // Phase 11.2: Center camera on an ink layer ONCE when selected from Left Sidebar Layers tab
    useEffect(() => {
      if (!isActivePane || !focusInkLayerSignal) return;
      if (lastConsumedFocusInkSeqRef.current === focusInkLayerSignal.seq) return;
      const el = viewportRef.current;
      const layer = inkLayers.find((l) => l.id === focusInkLayerSignal.layerId);
      if (!el || !layer) return;
      const bounds = computeInkLayerWorldBounds(layer);
      lastConsumedFocusInkSeqRef.current = focusInkLayerSignal.seq;
      consumeFocusInkLayerSignal(focusInkLayerSignal.seq);
      if (!bounds) return;
      setShowInkLayer(true);
      const rect = el.getBoundingClientRect();
      const centerX = (bounds.minX + bounds.maxX) / 2;
      const centerY = (bounds.minY + bounds.maxY) / 2;
      setCamera((prev) => ({
        ...prev,
        x: rect.width / 2 - centerX * prev.zoom,
        y: rect.height / 2 - centerY * prev.zoom,
      }));
    }, [isActivePane, focusInkLayerSignal, consumeFocusInkLayerSignal]); // eslint-disable-line react-hooks/exhaustive-deps

    // Phase 11.2: Enter Drawing Mode ONCE directly on a specific layer requested from Left Sidebar
    useEffect(() => {
      if (!isActivePane || !editInkLayerSignal) return;
      if (lastConsumedEditInkSeqRef.current === editInkLayerSignal.seq) return;
      lastConsumedEditInkSeqRef.current = editInkLayerSignal.seq;
      consumeEditInkLayerSignal(editInkLayerSignal.seq);
      if (editInkLayerSignal.layerId === '__new__') {
        enterInkMode();
        return;
      }
      const layer = inkLayers.find((l) => l.id === editInkLayerSignal.layerId);
      if (!layer) return;
      if (layer.locked) {
        showToast(t('canvas.ink.toastLayerLockedEdit'));
        return;
      }
      if (layer.visible === false) {
        toggleInkLayerVisibility(layer.id);
      }
      enterInkMode(layer.id);
    }, [isActivePane, editInkLayerSignal]); // eslint-disable-line react-hooks/exhaustive-deps

    const presencePeers = usePresenceStore((s) => s.peers);
    const presenceAgentPulses = usePresenceStore((s) => s.agentPulses);

    useEffect(() => {
      if (!isActivePane) return;
      const drawToolForPresence: StrokeToolKind | null =
        inkTool === 'pen' || inkTool === 'line' || inkTool === 'circle' || inkTool === 'rect'
          ? inkTool
          : null;
      usePresenceStore.getState().setLocalDrawingTool(drawToolForPresence);
      return () => {
        if (isActivePane) {
          usePresenceStore.getState().setLocalDrawingTool(null);
        }
      };
    }, [isActivePane, inkTool]);

    const remoteIndicatorsByTopicId = useMemo(() => {
      const map: Record<string, RemoteTopicIndicator[]> = {};
      const push = (tid: string, ind: RemoteTopicIndicator) => {
        if (!map[tid]) map[tid] = [];
        map[tid].push(ind);
      };
      for (const peer of Object.values(presencePeers)) {
        if (peer.workbookId !== workbook.id) continue;
        if (peer.sheetId && peer.sheetId !== sheet.id) continue;
        if (peer.editingTopicId) {
          push(peer.editingTopicId, {
            id: `edit-${peer.clientId}`,
            name: peer.name,
            color: peer.color,
            mode: 'editing',
          });
        } else if (peer.selectedTopicId) {
          push(peer.selectedTopicId, {
            id: `sel-${peer.clientId}`,
            name: peer.name,
            color: peer.color,
            mode: 'selected',
          });
        }
      }
      const now = Date.now();
      for (const pulse of presenceAgentPulses) {
        if (pulse.workbookId !== workbook.id || pulse.expiresAt <= now) continue;
        const tid = pulse.topicId || sheet.rootTopicId;
        push(tid, {
          id: pulse.id,
          name: pulse.agentName,
          color: pulse.color,
          mode: 'agent',
          label: pulse.actionLabel,
        });
      }
      return map;
    }, [presencePeers, presenceAgentPulses, workbook.id, sheet.id, sheet.rootTopicId]);

    useEffect(() => {
      if (!linkingSourceId) {
        setLinkingCursorWorld(null);
        setLinkingHoverTopicId(null);
      }
    }, [linkingSourceId]);

    useEffect(() => {
      if (globalSettings.defaultCanvasLeftDrag) {
        setCanvasTool(globalSettings.defaultCanvasLeftDrag);
      }
    }, [globalSettings.defaultCanvasLeftDrag]);

    const hasAnyBranchOffset = useMemo(
      () => Object.values(sheet.topics).some((topicItem) => Boolean(topicItem.freeOffset)),
      [sheet.topics]
    );

    useEffect(() => {
      if (hasInitializedCameraRef.current) {
        PANE_CAMERA_CACHE.set(cameraKeyRef.current, camera);
      }
      if (isActivePane) {
        onZoomChange?.(camera.zoom);
      }
    }, [camera, isActivePane, onZoomChange]);

    useEffect(() => {
      const el = viewportRef.current;
      if (!el) return;
      const update = () => {
        const r = el.getBoundingClientRect();
        setViewportSize({ width: r.width, height: r.height });
      };
      update();
      if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(update);
        ro.observe(el);
        return () => ro.disconnect();
      }
    }, []);
    const panStartRef = useRef<{ clientX: number; clientY: number; camX: number; camY: number } | null>(
      null
    );
    const touchGestureRef = useRef<
      | { mode: 'pan'; startX: number; startY: number; camX: number; camY: number; moved: boolean }
      | {
          mode: 'pinch';
          startCam: { x: number; y: number; zoom: number };
          startP1: { x: number; y: number };
          startP2: { x: number; y: number };
        }
      | null
    >(null);

    const [draggedTopicId, setDraggedTopicId] = useState<string | null>(null);
    const [dropState, setDropState] = useState<{
      targetId: string;
      placement: DropPlacement;
      sideHint?: 'left' | 'right';
      indicator?: ReorderIndicatorGeometry;
    } | null>(null);

    const fitToView = useCallback(() => {
      const el = viewportRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const { bounds } = layout;
      if (bounds.width <= 0 || bounds.height <= 0) {
        setCamera({ x: rect.width / 2, y: rect.height / 2, zoom: 1 });
        onZoomChange?.(1);
        return;
      }

      const hasSummary = (sheet.summaries?.length ?? 0) > 0;
      const extraRight = hasSummary ? 180 : 0;
      const extraLeft = hasSummary ? 60 : 0;
      const extraTop = 44;

      const effMinX = bounds.minX - extraLeft;
      const effMaxX = bounds.maxX + extraRight;
      const effMinY = bounds.minY - extraTop;
      const effMaxY = bounds.maxY + 24;
      const effW = effMaxX - effMinX;
      const effH = effMaxY - effMinY;

      const padding = 72;
      const scaleX = (rect.width - padding * 2) / effW;
      const scaleY = (rect.height - padding * 2) / effH;
      const nextZoom = Math.min(1.05, Math.max(MIN_ZOOM, Math.min(scaleX, scaleY)));

      const centerX = effMinX + effW / 2;
      const centerY = effMinY + effH / 2;

      const nextCam = {
        x: rect.width / 2 - centerX * nextZoom,
        y: rect.height / 2 - centerY * nextZoom,
        zoom: nextZoom,
      };
      hasInitializedCameraRef.current = true;
      PANE_CAMERA_CACHE.set(cameraKeyRef.current, nextCam);
      setCamera(nextCam);
    }, [layout, sheet.summaries?.length]);

    const fitToViewRef = useRef(fitToView);
    fitToViewRef.current = fitToView;

    // Smoothly center camera ONCE per focusTopicSignal (never re-trigger when moving nodes updates layout.nodes!)
    useEffect(() => {
      if (!isActivePane || !focusTopicSignal) return;
      if (lastConsumedFocusTopicSeqRef.current === focusTopicSignal.seq) return;
      const el = viewportRef.current;
      const node = layout.nodes[focusTopicSignal.topicId];
      if (!el || !node) return;
      lastConsumedFocusTopicSeqRef.current = focusTopicSignal.seq;
      consumeFocusTopicSignal(focusTopicSignal.seq);
      const rect = el.getBoundingClientRect();
      setCamera((prev) => ({
        ...prev,
        x: rect.width / 2 - (node.x + node.width / 2) * prev.zoom,
        y: rect.height / 2 - (node.y + node.height / 2) * prev.zoom,
      }));
    }, [isActivePane, focusTopicSignal, layout.nodes, consumeFocusTopicSignal]);

    // Preserve exact per-pane camera when returning to a visited workbook/structure; fit only on first visit!
    useEffect(() => {
      const cached = PANE_CAMERA_CACHE.get(cameraKey);
      if (cached) {
        hasInitializedCameraRef.current = true;
        setCamera(cached);
        return;
      }
      const rafId = requestAnimationFrame(() => fitToViewRef.current());
      const timerId = setTimeout(() => {
        if (!PANE_CAMERA_CACHE.has(cameraKey)) {
          fitToViewRef.current();
        }
      }, 120);
      return () => {
        cancelAnimationFrame(rafId);
        clearTimeout(timerId);
      };
    }, [cameraKey]);

    const zoomAroundCenter = useCallback(
      (factor: number) => {
        const el = viewportRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const cx = rect.width / 2;
        const cy = rect.height / 2;
        setCamera((prev) => {
          const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, prev.zoom * factor));
          const ratio = nextZoom / prev.zoom;
          return {
            x: cx - (cx - prev.x) * ratio,
            y: cy - (cy - prev.y) * ratio,
            zoom: nextZoom,
          };
        });
      },
      []
    );

    useImperativeHandle(
      ref,
      () => ({
        fitToView,
        zoomIn: () => zoomAroundCenter(1.18),
        zoomOut: () => zoomAroundCenter(1 / 1.18),
        resetZoom: () => {
          const el = viewportRef.current;
          if (!el) return;
          const rect = el.getBoundingClientRect();
          const { bounds } = layout;
          const centerX = bounds.minX + bounds.width / 2;
          const centerY = bounds.minY + bounds.height / 2;
          setCamera({
            x: rect.width / 2 - centerX,
            y: rect.height / 2 - centerY,
            zoom: 1,
          });
        },
        getLayout: () => layout,
      }),
      [fitToView, zoomAroundCenter, layout]
    );

    // B7: Wheel defaults to cursor-centered zoom (no Ctrl needed; right-click pans canvas)
    useEffect(() => {
      const el = viewportRef.current;
      if (!el) return;

      const handleWheel = (e: WheelEvent) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest('textarea, [data-allow-wheel-scroll="true"]')) {
          return;
        }
        e.preventDefault();
        if (e.shiftKey && !e.ctrlKey && !e.metaKey) {
          const dx = -e.deltaY - e.deltaX;
          setCamera((prev) => ({
            ...prev,
            x: prev.x + dx,
          }));
          return;
        }
        const rect = el.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const normalizedDelta =
          e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
        const clampedDelta = Math.max(-180, Math.min(180, normalizedDelta));
        const sensitivity = e.ctrlKey || e.metaKey ? 0.0024 : 0.0012;
        const zoomFactor = Math.exp(-clampedDelta * sensitivity);

        setCamera((prev) => {
          const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, prev.zoom * zoomFactor));
          const ratio = nextZoom / prev.zoom;
          return {
            x: mx - (mx - prev.x) * ratio,
            y: my - (my - prev.y) * ratio,
            zoom: nextZoom,
          };
        });
      };

      el.addEventListener('wheel', handleWheel, { passive: false });
      return () => el.removeEventListener('wheel', handleWheel);
    }, []);

    // Global Keyboard Flow (XMind Shortcuts — active pane only!)
    useEffect(() => {
      if (!isActivePane) return;
      const handleKeyDown = (e: KeyboardEvent) => {
        if (document.documentElement.dataset.mfRecordingShortcut === 'true') return;
        if (e.isComposing) return;
        // Ignore when inside form inputs / modals / editing textarea
        // B13: Never swallow Escape on range sliders or non-text controls while in Ink Mode!
        const target = e.target as HTMLElement | null;
        const isNonTextInput =
          target?.tagName === 'INPUT' &&
          ['range', 'button', 'checkbox', 'radio', 'color', 'submit', 'reset'].includes(
            ((target as HTMLInputElement).type || 'text').toLowerCase()
          );
        const isTextEntryTarget =
          Boolean(target) &&
          (target!.tagName === 'TEXTAREA' ||
            target!.tagName === 'SELECT' ||
            target!.isContentEditable ||
            (target!.tagName === 'INPUT' && !isNonTextInput));
        if (e.key === 'Escape' && inkTool !== 'off' && !isTextEntryTarget) {
          e.preventDefault();
          if (target && typeof target.blur === 'function') {
            target.blur();
          }
          exitInkMode();
          return;
        }
        if (
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
        ) {
          return;
        }
        if (editingTopicId) return;

        const isMod = e.ctrlKey || e.metaKey;
        const kb = useSettingsStore.getState().settings.customKeybindings;

        if (e.key === 'Escape') {
          if (inkTool !== 'off') {
            e.preventDefault();
            exitInkMode();
            return;
          }
          if (selectedInkLayerId) {
            e.preventDefault();
            setSelectedInkLayerId(null);
            return;
          }
          if (linkingSourceId) {
            e.preventDefault();
            cancelRelationshipLinking();
            return;
          }
          if (selectedRelationshipId) {
            e.preventDefault();
            setSelectedRelationshipId(null);
            return;
          }
          if (selectedTopicIds.length > 1) {
            e.preventDefault();
            clearMultiSelection();
            return;
          }
          if (selectedTopicId) {
            e.preventDefault();
            selectTopic(null);
            return;
          }
          if (canvasTool === 'select') {
            e.preventDefault();
            setCanvasTool('pan');
            return;
          }
        }

        // Phase 11.1 / Phase 15: Customizable Draw Mode toggle (default Ctrl+Shift+D / Alt+P)
        if (matchesShortcutEvent(e, 'ink.toggleMode', kb)) {
          e.preventDefault();
          e.stopPropagation();
          if (inkTool === 'off') {
            enterInkMode();
          } else {
            exitInkMode();
          }
          return;
        }

        // Hold Ctrl inside Drawing Mode -> temporary Eraser (PureRef style!)
        if (inkTool !== 'off' && e.key === 'Control' && !e.repeat) {
          setCtrlEraseHeld(true);
          return;
        }

        if (matchesShortcutEvent(e, 'edit.redo', kb)) {
          e.preventDefault();
          redo();
          return;
        }
        if (matchesShortcutEvent(e, 'edit.undo', kb)) {
          e.preventDefault();
          undo();
          return;
        }

        // Drawing tool switches while in Drawing Mode (customizable via shortcuts.ts)
        if (inkTool !== 'off') {
          if (matchesShortcutEvent(e, 'ink.toolPen', kb)) {
            e.preventDefault();
            lastDrawToolRef.current = 'pen';
            setInkTool('pen');
            setHoveredEraseStrokeId(null);
            return;
          }
          if (matchesShortcutEvent(e, 'ink.toolLine', kb)) {
            e.preventDefault();
            lastDrawToolRef.current = 'line';
            setInkTool('line');
            setHoveredEraseStrokeId(null);
            return;
          }
          if (matchesShortcutEvent(e, 'ink.toolCircle', kb)) {
            e.preventDefault();
            lastDrawToolRef.current = 'circle';
            setInkTool('circle');
            setHoveredEraseStrokeId(null);
            return;
          }
          if (matchesShortcutEvent(e, 'ink.toolRect', kb)) {
            e.preventDefault();
            lastDrawToolRef.current = 'rect';
            setInkTool('rect');
            setHoveredEraseStrokeId(null);
            return;
          }
          if (matchesShortcutEvent(e, 'ink.toolEraser', kb)) {
            e.preventDefault();
            setInkTool((cur) => (cur === 'eraser' ? lastDrawToolRef.current : 'eraser'));
            setHoveredEraseStrokeId(null);
            return;
          }
        }

        if (matchesShortcutEvent(e, 'app.search', kb)) {
          e.preventDefault();
          openSearch();
          return;
        }
        if (matchesShortcutEvent(e, 'topic.selectAll', kb)) {
          e.preventDefault();
          selectAllTopics();
          return;
        }
        if (matchesShortcutEvent(e, 'topic.startRelationship', kb)) {
          e.preventDefault();
          e.stopPropagation();
          const srcId = selectedTopicId && sheet.topics[selectedTopicId] ? selectedTopicId : null;
          if (srcId) {
            setSelectedRelationshipId(null);
            setSelectedInkLayerId(null);
            startRelationshipLinking(srcId);
          }
          return;
        }
        if (matchesShortcutEvent(e, 'topic.toggleLogicDirection', kb)) {
          if (isLogicStructure(sheet.structure)) {
            e.preventDefault();
            toggleLogicDirection();
          }
          return;
        }
        if (matchesShortcutEvent(e, 'topic.flipLogicSide', kb)) {
          if (isLogicStructure(sheet.structure)) {
            e.preventDefault();
            flipLogicBranchSide();
          }
          return;
        }
        if (matchesShortcutEvent(e, 'topic.detachFloating', kb)) {
          e.preventDefault();
          const currentId = selectedTopicId && sheet.topics[selectedTopicId] ? selectedTopicId : null;
          if (!currentId) return;
          const nodeL = layout.nodes[currentId];
          const rawX = (nodeL?.x ?? 220) + 48;
          const rawY = (nodeL?.y ?? 120) + 36;
          detachTopicAction(currentId, {
            x: snapToGrid ? snapCoordinateToGrid(rawX, gridSize) : rawX,
            y: snapToGrid ? snapCoordinateToGrid(rawY, gridSize) : rawY,
          });
          return;
        }
        if (isMod && e.key.toLowerCase() === 'c') {
          const currentId = selectedTopicId && sheet.topics[selectedTopicId] ? selectedTopicId : null;
          if (!currentId) return;
          const md = copySubtree(currentId);
          if (md) void navigator.clipboard?.writeText(md).catch(() => {});
          return;
        }
        if (isMod && e.key.toLowerCase() === 'x') {
          const currentId = selectedTopicId && sheet.topics[selectedTopicId] ? selectedTopicId : null;
          if (!currentId) return;
          const md = cutSubtree(currentId);
          if (md) void navigator.clipboard?.writeText(md).catch(() => {});
          return;
        }
        if (matchesShortcutEvent(e, 'view.fitCanvas', kb)) {
          e.preventDefault();
          fitToView();
          return;
        }
        if (matchesShortcutEvent(e, 'view.zoomIn', kb)) {
          e.preventDefault();
          zoomAroundCenter(1.15);
          return;
        }
        if (matchesShortcutEvent(e, 'view.zoomOut', kb)) {
          e.preventDefault();
          zoomAroundCenter(1 / 1.15);
          return;
        }

        const currentId = selectedTopicId && sheet.topics[selectedTopicId] ? selectedTopicId : null;

        if (matchesShortcutEvent(e, 'topic.addChild', kb)) {
          e.preventDefault();
          if (currentId) {
            addChild(currentId, true);
          } else if (!hasRootTopic(sheet)) {
            createRootTopicAction(undefined, true);
          }
          return;
        }

        if (matchesShortcutEvent(e, 'topic.addSibling', kb, { allowExtraShift: true })) {
          e.preventDefault();
          if (currentId) {
            addSibling(currentId, e.shiftKey ? 'before' : 'after', true);
          } else if (!hasRootTopic(sheet)) {
            createRootTopicAction(undefined, true);
          }
          return;
        }

        if (matchesShortcutEvent(e, 'topic.edit', kb)) {
          e.preventDefault();
          if (currentId) startEditing(currentId);
          return;
        }

        if (e.key === ' ') {
          e.preventDefault();
          if (!e.repeat) {
            spaceHeldRef.current = true;
            spacePannedRef.current = false;
            setSpacePanActive(true);
          }
          return;
        }

        if (matchesShortcutEvent(e, 'topic.delete', kb)) {
          if (selectedInkLayerId) {
            e.preventDefault();
            const targetLayer = inkLayers.find((l) => l.id === selectedInkLayerId);
            if (targetLayer?.locked) {
              showToast(t('canvas.ink.toastLayerLockedDelete'));
              return;
            }
            removeInkLayer(selectedInkLayerId);
            setSelectedInkLayerId(null);
            return;
          }
          if (selectedRelationshipId) {
            e.preventDefault();
            removeRelationship(selectedRelationshipId);
            setSelectedRelationshipId(null);
            return;
          }
          if (selectedTopicIds.length > 1) {
            e.preventDefault();
            batchRemoveTopics(selectedTopicIds);
            return;
          }
          if (currentId) {
            e.preventDefault();
            removeTopic(currentId);
          }
          return;
        }

        if (matchesShortcutEvent(e, 'topic.reorderUp', kb)) {
          e.preventDefault();
          if (currentId) reorderTopic(currentId, 'up');
          return;
        }
        if (matchesShortcutEvent(e, 'topic.reorderDown', kb)) {
          e.preventDefault();
          if (currentId) reorderTopic(currentId, 'down');
          return;
        }

        if (
          e.key === 'ArrowUp' ||
          e.key === 'ArrowDown' ||
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight'
        ) {
          e.preventDefault();
          if (!currentId) {
            const fallback = getFallbackTopicId(sheet);
            if (fallback) selectTopic(fallback);
            return;
          }
          const dir =
            e.key === 'ArrowUp'
              ? 'up'
              : e.key === 'ArrowDown'
                ? 'down'
                : e.key === 'ArrowLeft'
                  ? 'left'
                  : 'right';
          const nextId = findSpatialNeighbor(sheet, layout.nodes, currentId, dir);
          if (nextId) {
            selectTopic(nextId);
          }
          return;
        }

        if (matchesShortcutEvent(e, 'topic.toggleCollapse', kb)) {
          e.preventDefault();
          if (currentId) toggleTopicCollapse(currentId);
        }
      };

      const handleKeyUp = (e: KeyboardEvent) => {
        if (e.key === 'Shift') {
          shiftHeldRef.current = false;
        }
        if (e.key === 'Control') {
          setCtrlEraseHeld(false);
          setHoveredEraseStrokeId(null);
        }
        if (e.key === ' ' && spaceHeldRef.current) {
          spaceHeldRef.current = false;
          setSpacePanActive(false);
          if (!spacePannedRef.current && !editingTopicId) {
            const currentId =
              selectedTopicId && sheet.topics[selectedTopicId] ? selectedTopicId : null;
            if (currentId) startEditing(currentId);
          }
          spacePannedRef.current = false;
        }
      };

      const handleWindowBlur = () => {
        setCtrlEraseHeld(false);
        setHoveredEraseStrokeId(null);
      };

      const handleShiftDown = (e: KeyboardEvent) => {
        if (e.key === 'Shift') shiftHeldRef.current = true;
      };

      window.addEventListener('keydown', handleKeyDown);
      window.addEventListener('keydown', handleShiftDown);
      window.addEventListener('keyup', handleKeyUp);
      window.addEventListener('blur', handleWindowBlur);
      return () => {
        window.removeEventListener('keydown', handleKeyDown);
        window.removeEventListener('keydown', handleShiftDown);
        window.removeEventListener('keyup', handleKeyUp);
        window.removeEventListener('blur', handleWindowBlur);
      };
    }, [
      isActivePane,
      editingTopicId,
      selectedTopicId,
      selectedTopicIds,
      selectedRelationshipId,
      selectedInkLayerId,
      inkTool,
      enterInkMode,
      exitInkMode,
      removeInkLayer,
      canvasTool,
      snapToGrid,
      gridSize,
      sheet,
      layout.nodes,
      addChild,
      addSibling,
      createRootTopicAction,
      startEditing,
      removeTopic,
      batchRemoveTopics,
      clearMultiSelection,
      selectAllTopics,
      detachTopicAction,
      reorderTopic,
      selectTopic,
      toggleTopicCollapse,
      openSearch,
      linkingSourceId,
      startRelationshipLinking,
      cancelRelationshipLinking,
      removeRelationship,
      toggleLogicDirection,
      flipLogicBranchSide,
      copySubtree,
      cutSubtree,
      undo,
      redo,
      fitToView,
      zoomAroundCenter,
      t,
    ]);

    // Global Smart Paste: Clipboard Screenshots/Images, URLs, Subtree, or Markdown Outline
    useEffect(() => {
      if (!isActivePane) return;
      const handlePaste = (e: ClipboardEvent) => {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable)
        ) {
          return;
        }
        if (editingTopicId) return;

        const explicitSelectedId =
          selectedTopicId && sheet.topics[selectedTopicId] ? selectedTopicId : null;
        const sheetHasRoot = hasRootTopic(sheet);
        const isRootExplicitlySelected = Boolean(
          explicitSelectedId && sheetHasRoot && explicitSelectedId === sheet.rootTopicId
        );
        const fallbackTargetId = explicitSelectedId ?? (sheetHasRoot ? sheet.rootTopicId : undefined);

        // 1. Clipboard Images (Ctrl+V -> default child node or root on empty canvas; Ctrl+Shift+V -> attach directly to selected node)
        const pastedImages = extractImagesFromDataTransfer(e.clipboardData);
        if (pastedImages.length > 0) {
          e.preventDefault();
          const attachToSelected = shiftHeldRef.current;
          void (async () => {
            const seenDataUrls = new Set<string>();
            let pastedCount = 0;
            let activeTargetId = fallbackTargetId;
            for (let idx = 0; idx < pastedImages.length; idx++) {
              try {
                const attachment = await compressImageFileToAttachment(pastedImages[idx]);
                if (seenDataUrls.has(attachment.dataUrl)) continue;
                seenDataUrls.add(attachment.dataUrl);

                // Guard against duplicate OS/clipboard paste bursts firing within 300ms for the exact same bitmap
                const sig = `${attachment.dataUrl.length}:${attachment.dataUrl.slice(0, 64)}:${attachment.dataUrl.slice(-64)}`;
                const now = Date.now();
                if (
                  pastedCount === 0 &&
                  lastImagePasteRef.current &&
                  lastImagePasteRef.current.sig === sig &&
                  now - lastImagePasteRef.current.ts < 300
                ) {
                  continue;
                }
                lastImagePasteRef.current = { sig, ts: now };

                const createdId = pasteImageAttachment(attachment, activeTargetId, {
                  replaceExisting: attachToSelected && pastedCount === 0,
                  forceChild: !attachToSelected && pastedCount > 0,
                });
                if (!activeTargetId && createdId) {
                  activeTargetId = createdId;
                }
                pastedCount += 1;
              } catch {
                showToast(t('canvas.toast.clipboardImageFailed'));
              }
            }
          })();
          return;
        }

        const text = e.clipboardData?.getData('text/plain') ?? '';
        const urls = extractUrlsFromPaste(text);
        if (urls && urls.length > 0) {
          e.preventDefault();
          // Ctrl+V always inserts as child node(s) (or creates root on empty canvas); Ctrl+Shift+V with single URL attaches directly to selected node
          if (shiftHeldRef.current && urls.length === 1 && fallbackTargetId) {
            attachLinkToTopic(fallbackTargetId, urls[0]);
          } else {
            pasteUrls(urls, fallbackTargetId);
          }
          return;
        }

        const storeSnap = useWorkbookStore.getState();
        const trimmedText = text.trim();
        const matchesInternalSubtree =
          Boolean(storeSnap.clipboardSubtree) &&
          (trimmedText === '' ||
            (storeSnap.clipboardSubtreeMarkdown !== null &&
              trimmedText === storeSnap.clipboardSubtreeMarkdown.trim()) ||
            (storeSnap.clipboardSubtreeMarkdown === null && trimmedText.startsWith('#')));

        if (matchesInternalSubtree) {
          e.preventDefault();
          pasteSubtree(fallbackTargetId, { replaceRoot: isRootExplicitlySelected });
          return;
        }
        if (text.includes('\n') || (!sheetHasRoot && trimmedText.length > 0)) {
          e.preventDefault();
          pasteStructuredText(text, fallbackTargetId, { replaceRoot: isRootExplicitlySelected });
        }
      };

      window.addEventListener('paste', handlePaste);
      return () => window.removeEventListener('paste', handlePaste);
    }, [
      isActivePane,
      editingTopicId,
      selectedTopicId,
      sheet,
      pasteImageAttachment,
      attachLinkToTopic,
      showToast,
      pasteUrls,
      pasteSubtree,
      pasteStructuredText,
      t,
    ]);

    // B12: Commit pending inline edit draft before unmounting <textarea> on canvas/ink mousedown
    const commitActiveEditing = useCallback(() => {
      if (!editingTopicId) return;
      const activeEl = document.activeElement;
      if (
        activeEl instanceof HTMLTextAreaElement &&
        activeEl.dataset.topicEditId === editingTopicId
      ) {
        activeEl.blur();
        return;
      }
      const editTextarea = viewportRef.current?.querySelector<HTMLTextAreaElement>(
        `textarea[data-topic-edit-id="${CSS.escape(editingTopicId)}"]`
      );
      if (editTextarea) {
        const val = editTextarea.value.trim();
        const existing = sheet.topics[editingTopicId];
        updateTopicTitle(
          editingTopicId,
          val || existing?.title || existing?.link?.url || t('topic.blank'),
          true
        );
      }
      stopEditing();
    }, [editingTopicId, sheet.topics, updateTopicTitle, stopEditing, t]);

    const handleCommitEdit = useCallback(
      (id: string, value: string, actionAfter: 'none' | 'child' | 'sibling' = 'none') => {
        updateTopicTitle(id, value, true);
        stopEditing();
        if (actionAfter === 'child') {
          addChild(id, true);
        } else if (actionAfter === 'sibling') {
          addSibling(id, 'after', true);
        }
      },
      [updateTopicTitle, stopEditing, addChild, addSibling]
    );

    const handlePasteUrlsInEditor = useCallback(
      (topicId: string, urls: string[]) => {
        stopEditing();
        if (urls.length === 1) {
          attachLinkToTopic(topicId, urls[0]);
        } else {
          pasteUrls(urls, topicId);
        }
      },
      [stopEditing, attachLinkToTopic, pasteUrls]
    );

    const panCleanupRef = useRef<(() => void) | null>(null);

    const stopPanning = useCallback(() => {
      if (panCleanupRef.current) {
        panCleanupRef.current();
        panCleanupRef.current = null;
      }
      panStartRef.current = null;
      setIsPanning(false);
    }, []);

    useEffect(() => {
      return () => {
        if (panCleanupRef.current) {
          panCleanupRef.current();
          panCleanupRef.current = null;
        }
      };
    }, []);

    // Phase 11.1: PureRef World-Space Ink Drawing, Shape Creation, Ctrl-Eraser & Layer Move/Free-Rotate
    const findHitStrokeInLayers = useCallback(
      (wx: number, wy: number): { layerId: string; strokeId: string } | null => {
        const tol = Math.max(8, 12 / Math.max(0.35, camera.zoom));
        // If actively editing a specific layer, prioritize hits inside it first
        const ordered = [...inkLayers].reverse();
        if (activeInkLayerId) {
          const idx = ordered.findIndex((l) => l.id === activeInkLayerId);
          if (idx > 0) {
            const [picked] = ordered.splice(idx, 1);
            ordered.unshift(picked);
          }
        }
        for (const layer of ordered) {
          if (layer.visible === false || layer.locked || layer.strokes.length === 0) continue;
          const local = worldPointToInkLayerLocal(wx, wy, layer);
          for (let i = layer.strokes.length - 1; i >= 0; i--) {
            if (isPointNearStroke(local.x, local.y, layer.strokes[i], tol)) {
              return { layerId: layer.id, strokeId: layer.strokes[i].id };
            }
          }
        }
        return null;
      },
      [inkLayers, activeInkLayerId, camera.zoom]
    );

    const handleStartInkLayerMove = useCallback(
      (layerId: string, e: React.MouseEvent) => {
        if (!isActivePane) onRequestActivatePane?.();
        if (editingTopicId) commitActiveEditing();
        setSelectedRelationshipId(null);
        setSelectedInkLayerId(layerId);

        const targetLayer = inkLayers.find((l) => l.id === layerId);
        if (!targetLayer || targetLayer.locked) return;

        const startClientX = e.clientX;
        const startClientY = e.clientY;
        const origX = targetLayer.x;
        const origY = targetLayer.y;
        const origRot = targetLayer.rotation;
        let lastX = origX;
        let lastY = origY;
        let moved = false;

        const onMove = (ev: MouseEvent) => {
          const dx = (ev.clientX - startClientX) / camera.zoom;
          const dy = (ev.clientY - startClientY) / camera.zoom;
          if (!moved && Math.hypot(dx, dy) < 2) return;
          moved = true;
          lastX = origX + dx;
          lastY = origY + dy;
          setInkTransformOverride({
            layerId,
            x: lastX,
            y: lastY,
            rotation: origRot,
            isRotating: false,
          });
        };

        const onUp = () => {
          window.removeEventListener('mousemove', onMove, true);
          window.removeEventListener('mouseup', onUp, true);
          window.removeEventListener('blur', onUp);
          setInkTransformOverride(null);
          if (moved) {
            updateInkLayerTransform(layerId, { x: lastX, y: lastY });
          }
        };

        window.addEventListener('mousemove', onMove, true);
        window.addEventListener('mouseup', onUp, true);
        window.addEventListener('blur', onUp);
      },
      [
        isActivePane,
        onRequestActivatePane,
        editingTopicId,
        commitActiveEditing,
        inkLayers,
        camera.zoom,
        updateInkLayerTransform,
      ]
    );

    const handleStartInkLayerRotate = useCallback(
      (layerId: string, e: React.MouseEvent) => {
        if (!isActivePane) onRequestActivatePane?.();
        if (editingTopicId) commitActiveEditing();
        setSelectedRelationshipId(null);
        setSelectedInkLayerId(layerId);

        const el = viewportRef.current;
        const targetLayer = inkLayers.find((l) => l.id === layerId);
        if (!el || !targetLayer || targetLayer.locked) return;
        const bounds = computeInkLayerLocalBounds(targetLayer);
        const pivot = getInkLayerPivot(targetLayer, bounds);
        if (!pivot) return;

        const rect = el.getBoundingClientRect();
        const centerWorld = inkLayerLocalToWorld(pivot.cx, pivot.cy, targetLayer, bounds);
        const startWx = (e.clientX - rect.left - camera.x) / camera.zoom;
        const startWy = (e.clientY - rect.top - camera.y) / camera.zoom;
        const startAngleDeg =
          (Math.atan2(startWy - centerWorld.y, startWx - centerWorld.x) * 180) / Math.PI;
        const origRot = targetLayer.rotation;
        let lastRot = origRot;
        let rotated = false;

        setInkTransformOverride({
          layerId,
          x: targetLayer.x,
          y: targetLayer.y,
          rotation: origRot,
          isRotating: true,
        });

        const onMove = (ev: MouseEvent) => {
          const wx = (ev.clientX - rect.left - camera.x) / camera.zoom;
          const wy = (ev.clientY - rect.top - camera.y) / camera.zoom;
          const curAngleDeg =
            (Math.atan2(wy - centerWorld.y, wx - centerWorld.x) * 180) / Math.PI;
          const deltaDeg = curAngleDeg - startAngleDeg;
          // Pure free rotation (no angle snapping!)
          let nextRot = origRot + deltaDeg;
          nextRot = (((nextRot + 180) % 360) + 360) % 360 - 180;
          lastRot = Math.round(nextRot * 10) / 10;
          rotated = true;
          setInkTransformOverride({
            layerId,
            x: targetLayer.x,
            y: targetLayer.y,
            rotation: lastRot,
            isRotating: true,
          });
        };

        const onUp = () => {
          window.removeEventListener('mousemove', onMove, true);
          window.removeEventListener('mouseup', onUp, true);
          window.removeEventListener('blur', onUp);
          setInkTransformOverride(null);
          if (rotated) {
            updateInkLayerTransform(layerId, { rotation: lastRot });
          }
        };

        window.addEventListener('mousemove', onMove, true);
        window.addEventListener('mouseup', onUp, true);
        window.addEventListener('blur', onUp);
      },
      [
        isActivePane,
        onRequestActivatePane,
        editingTopicId,
        commitActiveEditing,
        inkLayers,
        camera.x,
        camera.y,
        camera.zoom,
        updateInkLayerTransform,
      ]
    );

    const handleInkOverlayMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
      // Right-click, middle-click, or Space+Left still pan the canvas seamlessly!
      if (e.button !== 0 || spaceHeldRef.current) {
        return;
      }
      e.stopPropagation();
      e.preventDefault();
      if (!isActivePane) onRequestActivatePane?.();
      if (editingTopicId) commitActiveEditing();
      setInkPopoverCloseSeq((seq) => seq + 1);

      const el = viewportRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const startWx = (e.clientX - rect.left - camera.x) / camera.zoom;
      const startWy = (e.clientY - rect.top - camera.y) / camera.zoom;

      // PureRef style: Eraser tool OR holding Ctrl while in Drawing Mode erases immediately!
      const isErasingNow = inkTool === 'eraser' || e.ctrlKey || ctrlEraseHeld;
      if (isErasingNow) {
        const erasedSet = new Set<string>();
        const tryEraseAt = (wx: number, wy: number) => {
          const hit = findHitStrokeInLayers(wx, wy);
          if (hit && !erasedSet.has(hit.strokeId)) {
            erasedSet.add(hit.strokeId);
            removeStrokeFromInkLayer(hit.layerId, hit.strokeId);
            setHoveredEraseStrokeId(null);
          }
        };
        tryEraseAt(startWx, startWy);

        const onEraseMove = (ev: MouseEvent) => {
          const wx = (ev.clientX - rect.left - camera.x) / camera.zoom;
          const wy = (ev.clientY - rect.top - camera.y) / camera.zoom;
          usePresenceStore.getState().transport.sendCursor(wx, wy);
          tryEraseAt(wx, wy);
        };
        const onEraseUp = () => {
          window.removeEventListener('mousemove', onEraseMove, true);
          window.removeEventListener('mouseup', onEraseUp, true);
          window.removeEventListener('blur', onEraseUp);
        };
        window.addEventListener('mousemove', onEraseMove, true);
        window.addEventListener('mouseup', onEraseUp, true);
        window.addEventListener('blur', onEraseUp);
        return;
      }

      // Drawing into current session InkLayer (creating a fresh ID if needed)
      const targetLayerId = activeInkLayerId ?? `ink_layer_${nanoid(8)}`;
      if (!activeInkLayerId) {
        setActiveInkLayerId(targetLayerId);
      }
      const existingLayer = inkLayers.find((l) => l.id === targetLayerId) ?? null;
      const toLayerLocal = (wx: number, wy: number): StrokePoint =>
        existingLayer ? worldPointToInkLayerLocal(wx, wy, existingLayer) : { x: wx, y: wy };

      const drawTool: StrokeToolKind =
        inkTool === 'line' || inkTool === 'circle' || inkTool === 'rect' ? inkTool : 'pen';
      const isShape = drawTool === 'line' || drawTool === 'circle' || drawTool === 'rect';
      const strokeId = `strk_${nanoid(10)}`;
      const identity = resolveLocalCollabIdentity(collabClientId, globalSettings);
      const startLocal = toLayerLocal(startWx, startWy);
      const rawPoints: StrokePoint[] = isShape ? [startLocal, startLocal] : [startLocal];

      const arrowModeToUse: InkArrowMode | undefined =
        (drawTool === 'line' || drawTool === 'pen') && inkArrowMode !== 'none'
          ? inkArrowMode
          : undefined;
      const fillOpacityToUse =
        (drawTool === 'circle' || drawTool === 'rect') && inkShapeFill ? 0.14 : undefined;

      const initialDraft: StrokeItem = {
        id: strokeId,
        tool: drawTool,
        color: inkColor,
        width: inkWidth,
        opacity: inkOpacity,
        points: [...rawPoints],
        dashed: inkDashed || undefined,
        arrowMode: arrowModeToUse,
        fillOpacity: fillOpacityToUse,
        authorName: identity.name,
        authorColor: identity.color,
        createdAt: Date.now(),
      };
      setShowInkLayer(true);
      setActiveDraftStroke(initialDraft);

      const emitLiveWorldPoints = (localPts: StrokePoint[]) => {
        const worldPts = existingLayer
          ? localPts.map((p) => inkLayerLocalToWorld(p.x, p.y, existingLayer))
          : localPts;
        usePresenceStore.getState().transport.sendLiveStroke({
          strokeId,
          workbookId: workbook.id,
          sheetId: sheet.id,
          tool: drawTool,
          color: inkColor,
          width: inkWidth,
          opacity: inkOpacity,
          points: worldPts,
          dashed: inkDashed || undefined,
          arrowMode: arrowModeToUse,
          fillOpacity: fillOpacityToUse,
        });
      };

      emitLiveWorldPoints(rawPoints);

      const onDrawMove = (ev: MouseEvent) => {
        const wx = (ev.clientX - rect.left - camera.x) / camera.zoom;
        const wy = (ev.clientY - rect.top - camera.y) / camera.zoom;
        usePresenceStore.getState().transport.sendCursor(wx, wy);

        const localPt = toLayerLocal(wx, wy);
        if (isShape) {
          const constrained = constrainShapeEndpoint(drawTool, startLocal, localPt, ev.shiftKey);
          rawPoints[1] = constrained;
        } else {
          const prev = rawPoints[rawPoints.length - 1];
          if (Math.hypot(localPt.x - prev.x, localPt.y - prev.y) < 1.8) return;
          rawPoints.push(localPt);
        }

        setActiveDraftStroke({
          ...initialDraft,
          points: [...rawPoints],
        });
        emitLiveWorldPoints(rawPoints);
      };

      const onDrawUp = () => {
        window.removeEventListener('mousemove', onDrawMove, true);
        window.removeEventListener('mouseup', onDrawUp, true);
        window.removeEventListener('blur', onDrawUp);
        setActiveDraftStroke(null);
        usePresenceStore.getState().transport.sendLiveStrokeEnd(workbook.id, strokeId);

        if (isShape) {
          const p0 = rawPoints[0];
          const p1 = rawPoints[1];
          if (Math.hypot(p1.x - p0.x, p1.y - p0.y) < 3) return;
          addStrokeToInkLayer(targetLayerId, {
            ...initialDraft,
            points: [
              { x: Math.round(p0.x * 10) / 10, y: Math.round(p0.y * 10) / 10 },
              { x: Math.round(p1.x * 10) / 10, y: Math.round(p1.y * 10) / 10 },
            ],
          });
        } else {
          const simplified = simplifyStrokePoints(rawPoints, 2.2);
          if (simplified.length > 0) {
            addStrokeToInkLayer(targetLayerId, {
              ...initialDraft,
              points: simplified,
            });
          }
        }
      };

      window.addEventListener('mousemove', onDrawMove, true);
      window.addEventListener('mouseup', onDrawUp, true);
      window.addEventListener('blur', onDrawUp);
    };

    // Phase 13: Single-Finger & Stylus Touch Drawing (two fingers gracefully fall through to Pinch-to-Zoom!)
    const handleInkOverlayTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
      if (e.touches.length !== 1) return;
      e.stopPropagation();
      if (!isActivePane) onRequestActivatePane?.();
      if (editingTopicId) commitActiveEditing();
      setInkPopoverCloseSeq((seq) => seq + 1);

      const el = viewportRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const firstTouch = e.touches[0];
      const startWx = (firstTouch.clientX - rect.left - camera.x) / camera.zoom;
      const startWy = (firstTouch.clientY - rect.top - camera.y) / camera.zoom;

      if (inkTool === 'eraser') {
        const erasedSet = new Set<string>();
        const tryEraseAt = (wx: number, wy: number) => {
          const hit = findHitStrokeInLayers(wx, wy);
          if (hit && !erasedSet.has(hit.strokeId)) {
            erasedSet.add(hit.strokeId);
            removeStrokeFromInkLayer(hit.layerId, hit.strokeId);
            setHoveredEraseStrokeId(null);
          }
        };
        tryEraseAt(startWx, startWy);

        const onTouchEraseMove = (ev: TouchEvent) => {
          if (ev.touches.length !== 1) {
            cleanup();
            return;
          }
          ev.preventDefault();
          const touch = ev.touches[0];
          const wx = (touch.clientX - rect.left - camera.x) / camera.zoom;
          const wy = (touch.clientY - rect.top - camera.y) / camera.zoom;
          tryEraseAt(wx, wy);
        };
        const cleanup = () => {
          window.removeEventListener('touchmove', onTouchEraseMove, true);
          window.removeEventListener('touchend', cleanup, true);
          window.removeEventListener('touchcancel', cleanup, true);
        };
        window.addEventListener('touchmove', onTouchEraseMove, { capture: true, passive: false });
        window.addEventListener('touchend', cleanup, true);
        window.addEventListener('touchcancel', cleanup, true);
        return;
      }

      const targetLayerId = activeInkLayerId ?? `ink_layer_${nanoid(8)}`;
      if (!activeInkLayerId) setActiveInkLayerId(targetLayerId);
      const existingLayer = inkLayers.find((l) => l.id === targetLayerId) ?? null;
      const toLayerLocal = (wx: number, wy: number): StrokePoint =>
        existingLayer ? worldPointToInkLayerLocal(wx, wy, existingLayer) : { x: wx, y: wy };

      const drawTool: StrokeToolKind =
        inkTool === 'line' || inkTool === 'circle' || inkTool === 'rect' ? inkTool : 'pen';
      const isShape = drawTool === 'line' || drawTool === 'circle' || drawTool === 'rect';
      const strokeId = `strk_${nanoid(10)}`;
      const identity = resolveLocalCollabIdentity(collabClientId, globalSettings);
      const startLocal = toLayerLocal(startWx, startWy);
      const rawPoints: StrokePoint[] = isShape ? [startLocal, startLocal] : [startLocal];
      const arrowModeToUse: InkArrowMode | undefined =
        (drawTool === 'line' || drawTool === 'pen') && inkArrowMode !== 'none'
          ? inkArrowMode
          : undefined;
      const fillOpacityToUse =
        (drawTool === 'circle' || drawTool === 'rect') && inkShapeFill ? 0.14 : undefined;

      const initialDraft: StrokeItem = {
        id: strokeId,
        tool: drawTool,
        color: inkColor,
        width: inkWidth,
        opacity: inkOpacity,
        points: [...rawPoints],
        dashed: inkDashed || undefined,
        arrowMode: arrowModeToUse,
        fillOpacity: fillOpacityToUse,
        authorName: identity.name,
        authorColor: identity.color,
        createdAt: Date.now(),
      };
      setShowInkLayer(true);
      setActiveDraftStroke(initialDraft);

      let cancelledByPinch = false;

      const onTouchDrawMove = (ev: TouchEvent) => {
        if (ev.touches.length !== 1) {
          cancelledByPinch = true;
          onTouchDrawEnd();
          return;
        }
        ev.preventDefault();
        const touch = ev.touches[0];
        const wx = (touch.clientX - rect.left - camera.x) / camera.zoom;
        const wy = (touch.clientY - rect.top - camera.y) / camera.zoom;
        const localPt = toLayerLocal(wx, wy);
        if (isShape) {
          rawPoints[1] = localPt;
        } else {
          const prev = rawPoints[rawPoints.length - 1];
          if (Math.hypot(localPt.x - prev.x, localPt.y - prev.y) < 1.8) return;
          rawPoints.push(localPt);
        }
        setActiveDraftStroke({ ...initialDraft, points: [...rawPoints] });
      };

      const onTouchDrawEnd = () => {
        window.removeEventListener('touchmove', onTouchDrawMove, true);
        window.removeEventListener('touchend', onTouchDrawEnd, true);
        window.removeEventListener('touchcancel', onTouchDrawEnd, true);
        setActiveDraftStroke(null);
        if (cancelledByPinch) return;

        if (isShape) {
          const p0 = rawPoints[0];
          const p1 = rawPoints[1];
          if (Math.hypot(p1.x - p0.x, p1.y - p0.y) < 4) return;
          addStrokeToInkLayer(targetLayerId, {
            ...initialDraft,
            points: [
              { x: Math.round(p0.x * 10) / 10, y: Math.round(p0.y * 10) / 10 },
              { x: Math.round(p1.x * 10) / 10, y: Math.round(p1.y * 10) / 10 },
            ],
          });
        } else {
          const simplified = simplifyStrokePoints(rawPoints, 2.2);
          if (simplified.length > 0) {
            addStrokeToInkLayer(targetLayerId, { ...initialDraft, points: simplified });
          }
        }
      };

      window.addEventListener('touchmove', onTouchDrawMove, { capture: true, passive: false });
      window.addEventListener('touchend', onTouchDrawEnd, true);
      window.addEventListener('touchcancel', onTouchDrawEnd, true);
    };

    // Phase 13: Native Single-Finger Pan + Two-Finger Pinch-to-Zoom for Android / Foldable Screens
    const handleCanvasTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
      const el = viewportRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();

      if (e.touches.length === 2) {
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        touchGestureRef.current = {
          mode: 'pinch',
          startCam: { ...camera },
          startP1: { x: t1.clientX - rect.left, y: t1.clientY - rect.top },
          startP2: { x: t2.clientX - rect.left, y: t2.clientY - rect.top },
        };
        setIsPanning(true);
        return;
      }

      if (e.touches.length === 1 && inkTool === 'off') {
        const touch = e.touches[0];
        touchGestureRef.current = {
          mode: 'pan',
          startX: touch.clientX,
          startY: touch.clientY,
          camX: camera.x,
          camY: camera.y,
          moved: false,
        };
      }
    };

    const handleCanvasTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
      const gesture = touchGestureRef.current;
      const el = viewportRef.current;
      if (!gesture || !el) return;

      if (e.touches.length === 2) {
        const rect = el.getBoundingClientRect();
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const currP1 = { x: t1.clientX - rect.left, y: t1.clientY - rect.top };
        const currP2 = { x: t2.clientX - rect.left, y: t2.clientY - rect.top };

        if (gesture.mode !== 'pinch') {
          touchGestureRef.current = {
            mode: 'pinch',
            startCam: { ...camera },
            startP1: currP1,
            startP2: currP2,
          };
          setIsPanning(true);
          return;
        }

        const nextCam = computePinchCamera({
          startCamera: gesture.startCam,
          startP1: gesture.startP1,
          startP2: gesture.startP2,
          currP1,
          currP2,
          minZoom: MIN_ZOOM,
          maxZoom: MAX_ZOOM,
        });
        setCamera(nextCam);
        return;
      }

      if (e.touches.length === 1 && gesture.mode === 'pan') {
        const touch = e.touches[0];
        const dx = touch.clientX - gesture.startX;
        const dy = touch.clientY - gesture.startY;
        if (!gesture.moved && Math.hypot(dx, dy) < 6) return;
        gesture.moved = true;
        setIsPanning(true);
        setCamera((prev) => ({
          ...prev,
          x: gesture.camX + dx,
          y: gesture.camY + dy,
        }));
      }
    };

    const handleCanvasTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
      if (e.touches.length === 0) {
        touchGestureRef.current = null;
        setIsPanning(false);
      } else if (e.touches.length === 1 && inkTool === 'off') {
        const touch = e.touches[0];
        touchGestureRef.current = {
          mode: 'pan',
          startX: touch.clientX,
          startY: touch.clientY,
          camX: camera.x,
          camY: camera.y,
          moved: true,
        };
      }
    };

    const handleCanvasMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.button !== 1 && e.button !== 2) return;
      if (editingTopicId) commitActiveEditing();
      if (selectedRelationshipId) setSelectedRelationshipId(null);
      if (selectedInkLayerId) setSelectedInkLayerId(null);
      stopPanning();

      // Default Gesture (建議 A):
      // - Right-button (2), Middle-button (1), or Space+Left-button -> Pan Canvas
      // - Left-button (0) in 'select' mode (default) or Shift+Left -> Marquee Multi-Select
      const isRightOrMiddle = e.button === 2 || e.button === 1;
      const isSpacePan = e.button === 0 && spaceHeldRef.current;
      const shouldMarquee =
        e.button === 0 &&
        !isSpacePan &&
        (e.shiftKey || canvasTool === 'select');

      if (shouldMarquee && isActivePane) {
        const el = viewportRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const startX = e.clientX - rect.left;
        const startY = e.clientY - rect.top;
        let currentBox = { left: startX, top: startY, width: 0, height: 0 };
        setMarqueeRect(currentBox);

        const onMarqueeMove = (ev: MouseEvent) => {
          const curX = ev.clientX - rect.left;
          const curY = ev.clientY - rect.top;
          currentBox = {
            left: Math.min(startX, curX),
            top: Math.min(startY, curY),
            width: Math.abs(curX - startX),
            height: Math.abs(curY - startY),
          };
          setMarqueeRect(currentBox);
        };

        const onMarqueeUp = () => {
          window.removeEventListener('mousemove', onMarqueeMove, true);
          window.removeEventListener('mouseup', onMarqueeUp, true);
          window.removeEventListener('blur', onMarqueeUp);
          setMarqueeRect(null);

          if (currentBox.width >= 6 || currentBox.height >= 6) {
            const worldLeft = (currentBox.left - camera.x) / camera.zoom;
            const worldTop = (currentBox.top - camera.y) / camera.zoom;
            const worldRight = (currentBox.left + currentBox.width - camera.x) / camera.zoom;
            const worldBottom = (currentBox.top + currentBox.height - camera.y) / camera.zoom;

            const hitIds = layout.nodeList
              .filter(
                (n) =>
                  n.x + n.width >= worldLeft &&
                  n.x <= worldRight &&
                  n.y + n.height >= worldTop &&
                  n.y <= worldBottom
              )
              .map((n) => n.id);

            if (hitIds.length > 0) {
              setSelectedTopicIds(hitIds);
            } else {
              selectTopic(null);
            }
          } else {
            // B2: Plain click on blank canvas clears selection
            selectTopic(null);
          }
        };

        window.addEventListener('mousemove', onMarqueeMove, true);
        window.addEventListener('mouseup', onMarqueeUp, true);
        window.addEventListener('blur', onMarqueeUp);
        return;
      }

      if (isSpacePan) {
        spacePannedRef.current = true;
      }

      const start = {
        clientX: e.clientX,
        clientY: e.clientY,
        camX: camera.x,
        camY: camera.y,
      };
      let panMoved = false;
      panStartRef.current = start;
      setIsPanning(true);

      const handleWindowMouseMove = (ev: MouseEvent) => {
        // Failsafe: left(1), right(2), middle(4) -> bitmask 7
        if ((ev.buttons & 7) === 0 && !isRightOrMiddle) {
          stopPanning();
          return;
        }
        if ((ev.buttons & 7) === 0) {
          stopPanning();
          return;
        }
        const deltaX = ev.clientX - start.clientX;
        const deltaY = ev.clientY - start.clientY;
        if (Math.abs(deltaX) >= 4 || Math.abs(deltaY) >= 4) {
          panMoved = true;
        }
        const nextX = start.camX + deltaX;
        const nextY = start.camY + deltaY;
        setCamera((prev) => ({
          ...prev,
          x: nextX,
          y: nextY,
        }));
      };

      const handleWindowMouseUp = () => {
        stopPanning();
        // B2: Plain left-click on blank canvas in pan mode also clears selection
        if (e.button === 0 && !isSpacePan && !panMoved && isActivePane) {
          selectTopic(null);
        }
      };

      // Attach synchronously in capture phase so fast clicks or toolbar mouseups can never be missed
      window.addEventListener('mousemove', handleWindowMouseMove, true);
      window.addEventListener('mouseup', handleWindowMouseUp, true);
      window.addEventListener('blur', handleWindowMouseUp);

      panCleanupRef.current = () => {
        window.removeEventListener('mousemove', handleWindowMouseMove, true);
        window.removeEventListener('mouseup', handleWindowMouseUp, true);
        window.removeEventListener('blur', handleWindowMouseUp);
      };
    };

    const getActiveDragGroupIds = useCallback(
      (anchorId: string | null): string[] => {
        if (!anchorId || anchorId === sheet.rootTopicId) return [];
        if (selectedTopicIds.length > 1 && selectedTopicIds.includes(anchorId)) {
          const topIds = filterTopLevelTopicIds(sheet, selectedTopicIds);
          if (topIds.length > 0) return topIds;
        }
        return [anchorId];
      },
      [sheet, selectedTopicIds]
    );

    const handleDragStartTopic = useCallback((id: string, grabOffsetX = 60, grabOffsetY = 20) => {
      dragGrabOffsetRef.current = { x: grabOffsetX, y: grabOffsetY };
      setDraggedTopicId(id);
    }, []);

    const handleDragHoverTopic = useCallback(
      (targetId: string, placement: DropPlacement, sideHint?: 'left' | 'right') => {
        if (!draggedTopicId || draggedTopicId === targetId) return;
        const groupIds = getActiveDragGroupIds(draggedTopicId);
        if (
          groupIds.includes(targetId) ||
          groupIds.some((srcId) => isDescendant(sheet, srcId, targetId))
        ) {
          setDropState(null);
          return;
        }
        const indicator =
          placement === 'before' || placement === 'after'
            ? (computeReorderIndicatorGeometry(sheet, layout, targetId, placement) ?? undefined)
            : undefined;
        setCanvasDropGhost(null);
        setDropState((prev) => {
          if (
            prev &&
            prev.targetId === targetId &&
            prev.placement === placement &&
            prev.sideHint === sideHint &&
            prev.indicator?.x === indicator?.x &&
            prev.indicator?.y === indicator?.y
          ) {
            return prev;
          }
          return { targetId, placement, sideHint, indicator };
        });
      },
      [draggedTopicId, getActiveDragGroupIds, sheet, layout]
    );

    const handleStartRootDrag = useCallback(
      (e: React.MouseEvent<HTMLDivElement>, onMoved?: () => void) => {
        if (e.button !== 0 || inkTool !== 'off' || linkingSourceId || editingTopicId) return;
        if (!isActivePane) onRequestActivatePane?.(sheet.rootTopicId);
        if (!sheet.rootTopicId || !sheet.topics[sheet.rootTopicId]) return;
        if (effectiveFocusedId) return;

        const rootNode = sheet.topics[sheet.rootTopicId];
        const startClientX = e.clientX;
        const startClientY = e.clientY;
        const initDx = rootNode.freeOffset?.dx ?? 0;
        const initDy = rootNode.freeOffset?.dy ?? 0;
        const safeZoom = Math.max(0.2, camera.zoom);

        const companionFloatings =
          selectedTopicIds.length > 1 && selectedTopicIds.includes(sheet.rootTopicId)
            ? (sheet.floatingTopics ?? [])
                .filter((ft) => selectedTopicIds.includes(ft.topicId))
                .map((ft) => ({ topicId: ft.topicId, x: ft.x, y: ft.y }))
            : [];

        let started = false;
        let finalDx = initDx;
        let finalDy = initDy;
        let finalFloatings: Record<string, { x: number; y: number }> | undefined;
        const prevBodyCursor = document.body.style.cursor;

        const onMove = (ev: MouseEvent) => {
          const dxScreen = ev.clientX - startClientX;
          const dyScreen = ev.clientY - startClientY;
          if (!started) {
            if (Math.hypot(dxScreen, dyScreen) < 4) return;
            started = true;
            onMoved?.();
            document.body.style.cursor = 'grabbing';
          }
          const rawDx = initDx + dxScreen / safeZoom;
          const rawDy = initDy + dyScreen / safeZoom;
          finalDx = snapToGrid ? snapCoordinateToGrid(rawDx, gridSize) : Math.round(rawDx);
          finalDy = snapToGrid ? snapCoordinateToGrid(rawDy, gridSize) : Math.round(rawDy);

          const deltaAppliedX = finalDx - initDx;
          const deltaAppliedY = finalDy - initDy;
          if (companionFloatings.length > 0) {
            const nextMap: Record<string, { x: number; y: number }> = {};
            for (const cf of companionFloatings) {
              nextMap[cf.topicId] = {
                x: Math.round(cf.x + deltaAppliedX),
                y: Math.round(cf.y + deltaAppliedY),
              };
            }
            finalFloatings = nextMap;
          }
          setRootDragPreview({
            dx: finalDx,
            dy: finalDy,
            floatingPositions: finalFloatings,
          });
        };

        const onUp = () => {
          window.removeEventListener('mousemove', onMove, true);
          window.removeEventListener('mouseup', onUp, true);
          window.removeEventListener('blur', onUp);
          document.body.style.cursor = prevBodyCursor;
          setRootDragPreview(null);
          if (!started) return;
          if (finalDx === initDx && finalDy === initDy) return;

          if (companionFloatings.length > 0 && finalFloatings) {
            const moves: CanvasGroupMoveItem[] = [
              {
                topicId: sheet.rootTopicId,
                kind: 'offset-root',
                freeOffset: { dx: finalDx, dy: finalDy },
              },
              ...companionFloatings.map((cf) => ({
                topicId: cf.topicId,
                kind: 'move-floating' as const,
                x: finalFloatings![cf.topicId].x,
                y: finalFloatings![cf.topicId].y,
              })),
            ];
            batchMoveTopicsOnCanvas(moves);
          } else {
            setRootFreeOffset({ dx: finalDx, dy: finalDy });
          }
        };

        window.addEventListener('mousemove', onMove, true);
        window.addEventListener('mouseup', onUp, true);
        window.addEventListener('blur', onUp);
      },
      [
        inkTool,
        linkingSourceId,
        editingTopicId,
        isActivePane,
        onRequestActivatePane,
        sheet,
        effectiveFocusedId,
        camera.zoom,
        selectedTopicIds,
        snapToGrid,
        gridSize,
        batchMoveTopicsOnCanvas,
        setRootFreeOffset,
      ]
    );

    const handleDropOnTopic = useCallback(
      (targetId: string, placement: DropPlacement, sideHint?: 'left' | 'right') => {
        if (draggedTopicId && draggedTopicId !== targetId) {
          const groupIds = getActiveDragGroupIds(draggedTopicId);
          if (groupIds.length > 1) {
            batchMoveTopicsToTarget(groupIds, targetId, placement, sideHint);
          } else {
            moveTopicAction(draggedTopicId, targetId, placement, sideHint);
          }
        }
        setDraggedTopicId(null);
        setDropState(null);
        setCanvasDropGhost(null);
      },
      [draggedTopicId, getActiveDragGroupIds, batchMoveTopicsToTarget, moveTopicAction]
    );

    const handleDragEndTopic = useCallback(() => {
      setDraggedTopicId(null);
      setDropState(null);
      setCanvasDropGhost(null);
    }, []);

    const handleCanvasDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.target !== e.currentTarget) return;
      if (!isActivePane) {
        onRequestActivatePane?.();
        return;
      }
      if (!hasRootTopic(sheet)) {
        createRootTopicAction(undefined, true);
        return;
      }
      const el = viewportRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const rawX = (e.clientX - rect.left - camera.x) / camera.zoom - 60;
      const rawY = (e.clientY - rect.top - camera.y) / camera.zoom - 20;
      createFloatingTopic(
        snapToGrid ? snapCoordinateToGrid(rawX, gridSize) : rawX,
        snapToGrid ? snapCoordinateToGrid(rawY, gridSize) : rawY
      );
    };

    const isFilterActive =
      isSameWorkbookAsStore &&
      (Boolean(search.query.trim()) || search.preset !== 'all' || Boolean(search.tagFilter));

    const handleDropImageOnTopic = useCallback(
      (targetTopicId: string, file: File) => {
        if (!isActivePane) onRequestActivatePane?.(targetTopicId);
        void compressImageFileToAttachment(file)
          .then((att) => {
            pasteImageAttachment(att, targetTopicId, { replaceExisting: true });
          })
          .catch(() => {
            showToast(t('canvas.toast.droppedImageFailed'));
          });
      },
      [isActivePane, onRequestActivatePane, pasteImageAttachment, showToast, t]
    );

    const computeCanvasDropMode = (
      topicId: string,
      altKey: boolean
    ): 'move-floating' | 'offset-main' | 'detach' => {
      if (isFloatingRoot(sheet, topicId)) return 'move-floating';
      const node = sheet.topics[topicId];
      if (
        (sheet.structure === 'mind-map' || isLogicStructure(sheet.structure)) &&
        node?.parentId === sheet.rootTopicId &&
        !altKey
      ) {
        return 'offset-main';
      }
      return 'detach';
    };

    const handleCanvasDragOver = (e: React.DragEvent<HTMLDivElement>) => {
      if (e.dataTransfer.types.includes('Files')) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        if (!draggingExternalImage) setDraggingExternalImage(true);
        return;
      }

      // Internal topic (single or multi-selected group!) dragged onto empty canvas or sibling gap (B8)
      if (draggedTopicId && draggedTopicId !== sheet.rootTopicId) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const el = viewportRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const cursorWorldX = (e.clientX - rect.left - camera.x) / camera.zoom;
        const cursorWorldY = (e.clientY - rect.top - camera.y) / camera.zoom;
        const groupIds = getActiveDragGroupIds(draggedTopicId);

        const gapTarget = resolveTopicGapReorderTarget(
          sheet,
          layout,
          draggedTopicId,
          groupIds,
          cursorWorldX,
          cursorWorldY,
          e.altKey
        );
        if (gapTarget) {
          setCanvasDropGhost(null);
          setDropState((prev) => {
            if (
              prev &&
              prev.targetId === gapTarget.targetId &&
              prev.placement === gapTarget.placement &&
              prev.sideHint === gapTarget.sideHint &&
              prev.indicator?.x === gapTarget.indicator?.x &&
              prev.indicator?.y === gapTarget.indicator?.y
            ) {
              return prev;
            }
            return gapTarget;
          });
          return;
        }

        setDropState(null);
        const rawX = cursorWorldX - dragGrabOffsetRef.current.x;
        const rawY = cursorWorldY - dragGrabOffsetRef.current.y;
        const targetX = snapToGrid ? snapCoordinateToGrid(rawX, gridSize) : Math.round(rawX);
        const targetY = snapToGrid ? snapCoordinateToGrid(rawY, gridSize) : Math.round(rawY);
        const anchorLayout = layout.nodes[draggedTopicId];

        if (groupIds.length > 1 && anchorLayout) {
          const deltaX = targetX - anchorLayout.x;
          const deltaY = targetY - anchorLayout.y;
          const items = groupIds
            .map((gid) => {
              const nl = layout.nodes[gid];
              if (!nl) return null;
              return {
                x: Math.round(nl.x + deltaX),
                y: Math.round(nl.y + deltaY),
                width: nl.width,
                height: nl.height,
              };
            })
            .filter((item): item is { x: number; y: number; width: number; height: number } =>
              Boolean(item)
            );
          setCanvasDropGhost({
            items,
            mode: 'group-move',
            count: items.length,
          });
        } else {
          const mode = computeCanvasDropMode(draggedTopicId, e.altKey);
          setCanvasDropGhost({
            items: [
              {
                x: targetX,
                y: targetY,
                width: anchorLayout?.width ?? 140,
                height: anchorLayout?.height ?? 44,
              },
            ],
            mode,
            count: 1,
          });
        }
      }
    };

    const handleCanvasDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
      if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget as Node | null)) {
        setDraggingExternalImage(false);
        setCanvasDropGhost(null);
      }
    };

    const handleCanvasDrop = (e: React.DragEvent<HTMLDivElement>) => {
      setDraggingExternalImage(false);
      setCanvasDropGhost(null);

      // 1. External image file dropped onto empty canvas
      const imageFiles = extractImagesFromDataTransfer(e.dataTransfer);
      if (imageFiles.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        if (!isActivePane) onRequestActivatePane?.();
        const el = viewportRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const rawX = (e.clientX - rect.left - camera.x) / camera.zoom - 110;
        const rawY = (e.clientY - rect.top - camera.y) / camera.zoom - 60;
        const dropX = snapToGrid ? snapCoordinateToGrid(rawX, gridSize) : rawX;
        const dropY = snapToGrid ? snapCoordinateToGrid(rawY, gridSize) : rawY;

        void compressImageFileToAttachment(imageFiles[0])
          .then((att) => {
            pasteImageAttachment(att, undefined, {
              floatingPos: { x: dropX, y: dropY },
            });
          })
          .catch(() => {
            showToast(t('canvas.toast.droppedImageFailed'));
          });
        return;
      }

      // 2. Internal topic (single or multi-selected group!) dropped onto empty canvas or sibling gap (B8)
      if (draggedTopicId && draggedTopicId !== sheet.rootTopicId) {
        e.preventDefault();
        e.stopPropagation();
        const el = viewportRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const cursorWorldX = (e.clientX - rect.left - camera.x) / camera.zoom;
        const cursorWorldY = (e.clientY - rect.top - camera.y) / camera.zoom;
        const groupIds = getActiveDragGroupIds(draggedTopicId);

        const gapTarget = resolveTopicGapReorderTarget(
          sheet,
          layout,
          draggedTopicId,
          groupIds,
          cursorWorldX,
          cursorWorldY,
          e.altKey
        );
        if (gapTarget) {
          handleDropOnTopic(gapTarget.targetId, gapTarget.placement, gapTarget.sideHint);
          return;
        }

        const rawX = cursorWorldX - dragGrabOffsetRef.current.x;
        const rawY = cursorWorldY - dragGrabOffsetRef.current.y;
        const dropX = snapToGrid ? snapCoordinateToGrid(rawX, gridSize) : Math.round(rawX);
        const dropY = snapToGrid ? snapCoordinateToGrid(rawY, gridSize) : Math.round(rawY);
        const anchorLayout = layout.nodes[draggedTopicId];

        const computeSingleMainOffsetMove = (
          tid: string,
          targetNodeX: number,
          targetNodeY: number
        ): CanvasGroupMoveItem | null => {
          const node = sheet.topics[tid];
          const currL = layout.nodes[tid];
          const rootL = layout.nodes[sheet.rootTopicId];
          if (!node || !currL || !rootL) return null;

          const baseX = currL.x - (node.freeOffset?.dx ?? 0);
          const baseY = currL.y - (node.freeOffset?.dy ?? 0);
          let nextDx = targetNodeX - baseX;
          const nextDy = targetNodeY - baseY;
          let sideOverride: 'left' | 'right' | undefined;
          let logicSideOverride: 'left' | 'right' | undefined;

          if (sheet.structure === 'mind-map') {
            const rootCenterX = rootL.x + rootL.width / 2;
            const dropCenterX = targetNodeX + currL.width / 2;
            const prevSide = node.side === 'left' ? 'left' : 'right';
            const nextSide: 'left' | 'right' = dropCenterX < rootCenterX ? 'left' : 'right';
            sideOverride = nextSide;
            if (nextSide !== prevSide) {
              const oppBaseX =
                nextSide === 'right'
                  ? rootL.x + rootL.width + 76
                  : rootL.x - 76 - currL.width;
              nextDx = targetNodeX - oppBaseX;
            }
          } else if (isLogicStructure(sheet.structure)) {
            const rootCenterX = rootL.x + rootL.width / 2;
            const dropCenterX = targetNodeX + currL.width / 2;
            const defaultDir = sheet.structure === 'logic-left' ? 'left' : 'right';
            const prevSide = node.logicSide ?? defaultDir;
            const nextSide: 'left' | 'right' = dropCenterX < rootCenterX ? 'left' : 'right';
            logicSideOverride = nextSide;
            if (nextSide !== prevSide) {
              const oppBaseX =
                nextSide === 'right'
                  ? rootL.x + rootL.width + 68
                  : rootL.x - 68 - currL.width;
              nextDx = targetNodeX - oppBaseX;
            }
          }

          return {
            topicId: tid,
            kind: 'offset-main',
            freeOffset: {
              dx: snapToGrid ? snapCoordinateToGrid(nextDx, gridSize) : Math.round(nextDx),
              dy: snapToGrid ? snapCoordinateToGrid(nextDy, gridSize) : Math.round(nextDy),
            },
            side: sideOverride,
            logicSide: logicSideOverride,
          };
        };

        if (groupIds.length > 1 && anchorLayout) {
          const deltaX = dropX - anchorLayout.x;
          const deltaY = dropY - anchorLayout.y;
          const moves: CanvasGroupMoveItem[] = [];

          for (const gid of groupIds) {
            const memberL = layout.nodes[gid];
            if (!memberL) continue;
            const mx = snapToGrid
              ? snapCoordinateToGrid(memberL.x + deltaX, gridSize)
              : Math.round(memberL.x + deltaX);
            const my = snapToGrid
              ? snapCoordinateToGrid(memberL.y + deltaY, gridSize)
              : Math.round(memberL.y + deltaY);
            const mode = computeCanvasDropMode(gid, e.altKey);

            if (mode === 'move-floating') {
              moves.push({ topicId: gid, kind: 'move-floating', x: mx, y: my });
            } else if (mode === 'offset-main') {
              const m = computeSingleMainOffsetMove(gid, mx, my);
              if (m) moves.push(m);
            } else {
              moves.push({ topicId: gid, kind: 'detach', x: mx, y: my });
            }
          }

          if (moves.length > 0) {
            batchMoveTopicsOnCanvas(moves);
          }
        } else {
          const mode = computeCanvasDropMode(draggedTopicId, e.altKey);
          if (mode === 'move-floating') {
            moveFloatingTopic(draggedTopicId, dropX, dropY);
            showToast(
              snapToGrid ? t('canvas.toast.floatingMovedSnap') : t('canvas.toast.floatingMoved')
            );
          } else if (mode === 'offset-main') {
            const m = computeSingleMainOffsetMove(draggedTopicId, dropX, dropY);
            if (m && m.freeOffset) {
              setMainBranchFreeOffset(draggedTopicId, m.freeOffset, m.side, m.logicSide);
              showToast(t('canvas.toast.mainBranchOffset'));
            }
          } else {
            detachTopicAction(draggedTopicId, { x: dropX, y: dropY });
          }
        }

        setDraggedTopicId(null);
        setDropState(null);
      }
    };

    const handleSelectTopic = useCallback(
      (id: string) => {
        if (editingTopicId && editingTopicId !== id) {
          commitActiveEditing();
        }
        setSelectedRelationshipId(null);
        setSelectedInkLayerId(null);
        if (!isActivePane) {
          onRequestActivatePane?.(id);
          if (isSameWorkbookAsStore) selectTopic(id);
          return;
        }
        if (linkingSourceId) {
          const createdId = completeRelationshipTo(id);
          if (createdId) {
            setSelectedRelationshipId(createdId);
          }
          setLinkingCursorWorld(null);
          setLinkingHoverTopicId(null);
          return;
        }
        selectTopic(id);
      },
      [
        editingTopicId,
        commitActiveEditing,
        isActivePane,
        isSameWorkbookAsStore,
        onRequestActivatePane,
        linkingSourceId,
        completeRelationshipTo,
        selectTopic,
      ]
    );

    const handleToggleMultiSelect = useCallback(
      (id: string) => {
        if (editingTopicId) {
          commitActiveEditing();
        }
        setSelectedRelationshipId(null);
        setSelectedInkLayerId(null);
        if (!isActivePane) {
          onRequestActivatePane?.(id);
        }
        toggleTopicSelection(id);
      },
      [editingTopicId, commitActiveEditing, isActivePane, onRequestActivatePane, toggleTopicSelection]
    );

    const handleJumpToWorld = useCallback(
      (worldX: number, worldY: number) => {
        setCamera((prev) => ({
          ...prev,
          x: viewportSize.width / 2 - worldX * prev.zoom,
          y: viewportSize.height / 2 - worldY * prev.zoom,
        }));
      },
      [viewportSize.width, viewportSize.height]
    );

    const culled = useMemo(() => {
      const visibleRect = computeVisibleWorldRect(camera, viewportSize, 300);
      return cullLayoutForViewport(layout, visibleRect, [
        hasRootTopic(sheet) ? sheet.rootTopicId : null,
        selectedTopicId,
        editingTopicId,
        draggedTopicId,
        linkingSourceId,
      ]);
    }, [
      layout,
      camera,
      viewportSize,
      sheet,
      selectedTopicId,
      editingTopicId,
      draggedTopicId,
      linkingSourceId,
    ]);

    useEffect(() => {
      onVirtualizationStats?.({
        visible: culled.visibleNodeCount,
        total: culled.totalNodeCount,
        active: culled.isVirtualized,
      });
    }, [culled.visibleNodeCount, culled.totalNodeCount, culled.isVirtualized, onVirtualizationStats]);

    return (
      <div
        ref={viewportRef}
        data-canvas-pane={paneId}
        data-camera-x={Math.round(camera.x)}
        data-camera-y={Math.round(camera.y)}
        data-camera-zoom={camera.zoom.toFixed(3)}
        onMouseDown={(e) => {
          if (!isActivePane) onRequestActivatePane?.();
          if (linkingSourceId && e.button === 0) {
            // Clicking empty canvas while linking cancels cleanly
            cancelRelationshipLinking();
            return;
          }
          handleCanvasMouseDown(e);
        }}
        onMouseMove={(e) => {
          if (!isActivePane) return;
          const el = viewportRef.current;
          if (!el) return;
          const rect = el.getBoundingClientRect();
          const wx = (e.clientX - rect.left - camera.x) / camera.zoom;
          const wy = (e.clientY - rect.top - camera.y) / camera.zoom;

          // Emit throttled world-space cursor for live multi-user presence
          usePresenceStore.getState().transport.sendCursor(wx, wy);

          if (effectiveInkTool === 'eraser') {
            setHoveredEraseStrokeId(findHitStrokeInLayers(wx, wy)?.strokeId ?? null);
          } else if (hoveredEraseStrokeId) {
            setHoveredEraseStrokeId(null);
          }

          if (!linkingSourceId) return;
          setLinkingCursorWorld({ x: wx, y: wy });

          let hovered: string | null = null;
          const pad = 8;
          for (const n of layout.nodeList) {
            if (n.id === linkingSourceId) continue;
            if (
              wx >= n.x - pad &&
              wx <= n.x + n.width + pad &&
              wy >= n.y - pad &&
              wy <= n.y + n.height + pad
            ) {
              hovered = n.id;
              break;
            }
          }
          setLinkingHoverTopicId(hovered);
        }}
        onContextMenu={(e) => {
          // Suppress browser menu on canvas so right-click drag panning works effortlessly
          e.preventDefault();
          if (linkingSourceId) {
            cancelRelationshipLinking();
          }
        }}
        onDragOver={handleCanvasDragOver}
        onDragLeave={handleCanvasDragLeave}
        onDrop={handleCanvasDrop}
        onDoubleClick={handleCanvasDoubleClick}
        onTouchStart={handleCanvasTouchStart}
        onTouchMove={handleCanvasTouchMove}
        onTouchEnd={handleCanvasTouchEnd}
        onTouchCancel={handleCanvasTouchEnd}
        style={{
          backgroundColor: theme.canvasBg,
          backgroundImage: `radial-gradient(${theme.canvasDotColor} 1.25px, transparent 1.25px)`,
          backgroundSize: `${Math.max(12, gridSize * camera.zoom)}px ${Math.max(12, gridSize * camera.zoom)}px`,
          backgroundPosition: `${camera.x}px ${camera.y}px`,
          touchAction: 'none',
        }}
        className={`relative h-full w-full overflow-hidden ${
          isPanning
            ? 'cursor-grabbing'
            : spacePanActive || canvasTool === 'pan'
              ? 'cursor-grab'
              : linkingSourceId || canvasTool === 'select'
                ? 'cursor-crosshair'
                : 'cursor-default'
        }`}
      >
        {/* Live Dragging Empty-Canvas Mode Hint Banner */}
        {canvasDropGhost && (
          <div className="pointer-events-none absolute left-1/2 top-3 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white shadow-lg">
            <span>
              {canvasDropGhost.mode === 'group-move'
                ? t('canvas.dropHint.groupMove', { count: canvasDropGhost.count })
                : canvasDropGhost.mode === 'move-floating'
                  ? t('canvas.dropHint.moveFloating')
                  : canvasDropGhost.mode === 'offset-main'
                    ? t('canvas.dropHint.offsetMain')
                    : t('canvas.dropHint.detach')}
            </span>
            {snapToGrid && (
              <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px]">
                {t('canvas.dropHint.snapGridBadge', { size: gridSize })}
              </span>
            )}
          </div>
        )}
        {/* Live Root Drag Hint Banner (B11) */}
        {rootDragPreview && (
          <div
            data-root-drag-hint
            className="pointer-events-none absolute left-1/2 top-3 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white shadow-lg"
          >
            <span>{t('canvas.dropHint.moveRoot')}</span>
            {snapToGrid && (
              <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px]">
                {t('canvas.dropHint.snapGridBadge', { size: gridSize })}
              </span>
            )}
          </div>
        )}
        {/* Live MindNode Reorder / Reparent Drop Hint Banner (B8) */}
        {!canvasDropGhost && !rootDragPreview && dropState && sheet.topics[dropState.targetId] && (
          <div
            data-reorder-drop-hint
            className="pointer-events-none absolute left-1/2 top-3 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white shadow-lg"
          >
            <span>
              {dropState.placement === 'before'
                ? t('canvas.dropHint.reorderBefore', {
                    title: sheet.topics[dropState.targetId].title.slice(0, 24) || t('topic.blank'),
                  })
                : dropState.placement === 'after'
                  ? t('canvas.dropHint.reorderAfter', {
                      title: sheet.topics[dropState.targetId].title.slice(0, 24) || t('topic.blank'),
                    })
                  : t('canvas.dropHint.reparentChild', {
                      title: sheet.topics[dropState.targetId].title.slice(0, 24) || t('topic.blank'),
                    })}
            </span>
          </div>
        )}
        {/* External Image Drag-Drop Overlay */}
        {draggingExternalImage && (
          <div className="pointer-events-none absolute inset-3 z-50 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-indigo-500 bg-indigo-500/15 backdrop-blur-[2px]">
            <ImagePlus className="mb-2 h-10 w-10 text-indigo-500" />
            <div className="rounded-full bg-indigo-600 px-4 py-1.5 text-xs font-bold text-white shadow-lg">
              {t('canvas.dropHint.externalImage')}
            </div>
          </div>
        )}

        {/* Marquee Multi-Select Rectangle */}
        {marqueeRect && (
          <div
            data-marquee-box
            style={{
              left: marqueeRect.left,
              top: marqueeRect.top,
              width: marqueeRect.width,
              height: marqueeRect.height,
            }}
            className="pointer-events-none absolute z-40 rounded-md border-[1.5px] border-indigo-500 bg-indigo-500/15 shadow-xs"
          />
        )}

        {/* Phase 11.1 + 13: Full-Viewport Ink Drawing / Erasing Capture Layer (Mouse + Touch + Stylus!) */}
        {isActivePane && inkTool !== 'off' && !spacePanActive && (
          <div
            data-ink-capture-overlay
            data-ink-effective-tool={effectiveInkTool}
            onMouseDown={handleInkOverlayMouseDown}
            onTouchStart={handleInkOverlayTouchStart}
            onDoubleClick={(e) => e.stopPropagation()}
            style={{ touchAction: 'none' }}
            className={`absolute inset-0 z-[28] ${
              effectiveInkTool === 'eraser' ? 'cursor-cell' : 'cursor-crosshair'
            }`}
          />
        )}

        {/* Phase 11.1 + Wave 3 F9: PureRef Minimalist Floating Ink Dock */}
        {isActivePane && inkTool !== 'off' && effectiveInkTool !== 'off' && (
          <InkFloatingToolbar
            inkTool={inkTool}
            effectiveInkTool={effectiveInkTool}
            ctrlEraseHeld={ctrlEraseHeld}
            inkColor={inkColor}
            inkOpacity={inkOpacity}
            inkWidth={inkWidth}
            inkDashed={inkDashed}
            inkArrowMode={inkArrowMode}
            inkShapeFill={inkShapeFill}
            showInkLayer={showInkLayer}
            inkLayerCount={inkLayers.length}
            totalInkStrokeCount={totalInkStrokeCount}
            theme={theme}
            closePopoversSeq={inkPopoverCloseSeq}
            onSelectDrawTool={(nextTool) => {
              lastDrawToolRef.current = nextTool;
              setInkTool(nextTool);
              setShowInkLayer(true);
              setHoveredEraseStrokeId(null);
            }}
            onToggleEraser={() => {
              setInkTool((cur) => (cur === 'eraser' ? lastDrawToolRef.current : 'eraser'));
              setShowInkLayer(true);
              setHoveredEraseStrokeId(null);
            }}
            onChangeColor={setInkColor}
            onChangeOpacity={setInkOpacity}
            onChangeWidth={setInkWidth}
            onChangeDashed={setInkDashed}
            onChangeArrowMode={setInkArrowMode}
            onToggleShapeFill={() => setInkShapeFill((v) => !v)}
            onStartNewLayer={startNewInkLayerSession}
            onToggleShowLayers={() => setShowInkLayer((v) => !v)}
            onClearAllLayers={clearAllInkLayers}
            onExit={exitInkMode}
          />
        )}

        {/* Active Canvas Mode Switcher Pill (Marquee Select default vs Pan + Ink Draw + Snap-to-Grid + Reset Offsets) */}
        {isActivePane && (
          <div
            onMouseDown={(e) => e.stopPropagation()}
            className={`absolute left-3 top-3 z-30 flex items-center gap-0.5 rounded-xl border p-0.5 text-[11px] font-semibold shadow-sm backdrop-blur-md ${
              theme.isDark
                ? 'border-slate-700/90 bg-slate-900/90 text-slate-300'
                : 'border-slate-200/90 bg-white/90 text-slate-600'
            }`}
          >
            <button
              type="button"
              data-canvas-tool="select"
              onClick={() => setCanvasTool('select')}
              title={t('canvas.mode.selectTitle')}
              className={`flex items-center gap-1 rounded-lg px-2 py-1 transition ${
                canvasTool === 'select'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'opacity-75 hover:opacity-100'
              }`}
            >
              <BoxSelect className="h-3 w-3" />
              <span>{t('canvas.mode.select')}</span>
            </button>
            <button
              type="button"
              data-canvas-tool="pan"
              onClick={() => setCanvasTool('pan')}
              title={t('canvas.mode.panTitle')}
              className={`flex items-center gap-1 rounded-lg px-2 py-1 transition ${
                canvasTool === 'pan'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'opacity-75 hover:opacity-100'
              }`}
            >
              <Hand className="h-3 w-3" />
              <span>{t('canvas.mode.pan')}</span>
            </button>
            <button
              type="button"
              data-canvas-tool="draw"
              onClick={() => {
                if (inkTool === 'off') enterInkMode();
                else exitInkMode();
              }}
              title={t('canvas.mode.drawTitle')}
              className={`flex items-center gap-1 rounded-lg px-2 py-1 transition ${
                inkTool !== 'off'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'opacity-75 hover:opacity-100'
              }`}
            >
              <PenTool className="h-3 w-3" />
              <span>{t('canvas.mode.draw')}</span>
              {inkLayers.length > 0 && (
                <span
                  className={`rounded-full px-1 text-[9.5px] font-bold ${
                    inkTool !== 'off' ? 'bg-white/25 text-white' : 'bg-indigo-500/15 text-indigo-500'
                  }`}
                >
                  {inkLayers.length}
                </span>
              )}
            </button>
            {inkTool === 'off' && inkLayers.length > 0 && (
              <>
                <button
                  type="button"
                  data-canvas-ink-visibility-pill
                  onClick={() => setShowInkLayer((v) => !v)}
                  title={showInkLayer ? t('canvas.mode.hideInkTitle') : t('canvas.mode.showInkTitle')}
                  className={`flex items-center rounded-lg px-1.5 py-1 transition ${
                    showInkLayer ? 'opacity-70 hover:opacity-100' : 'bg-amber-500/20 text-amber-600'
                  }`}
                >
                  {showInkLayer ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                </button>
                <button
                  type="button"
                  data-canvas-ai-organize-btn
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent('jotbrink:open-agent', {
                        detail: { task: 'organize-to-new-file' },
                      })
                    )
                  }
                  title={t('canvas.mode.aiOrganizeTitle')}
                  className="flex items-center gap-1 rounded-lg bg-indigo-600/12 px-2 py-1 text-[11px] font-semibold text-indigo-600 transition hover:bg-indigo-600/22 dark:bg-indigo-500/20 dark:text-indigo-300 dark:hover:bg-indigo-500/30"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>{t('canvas.mode.aiOrganize')}</span>
                </button>
              </>
            )}

            <div className="mx-0.5 h-4 w-px bg-slate-400/30" />

            <button
              type="button"
              data-toggle-snap-grid
              data-snap-enabled={snapToGrid ? 'true' : 'false'}
              onClick={() => {
                updateSettings({ snapToGrid: !snapToGrid });
                showToast(
                  !snapToGrid
                    ? t('canvas.mode.snapOnToast', { size: gridSize })
                    : t('canvas.mode.snapOffToast')
                );
              }}
              title={
                snapToGrid
                  ? t('canvas.mode.snapOnTitle', { size: gridSize })
                  : t('canvas.mode.snapOffTitle')
              }
              className={`flex items-center gap-1 rounded-lg px-2 py-1 transition ${
                snapToGrid
                  ? theme.isDark
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-emerald-50 text-emerald-700'
                  : 'opacity-65 hover:opacity-100'
              }`}
            >
              <Magnet className="h-3 w-3" />
              <span>{t('canvas.mode.snap')}</span>
            </button>

            <div className="mx-0.5 h-4 w-px bg-slate-400/30" />
            <button
              type="button"
              data-reset-branch-offsets
              data-has-offsets={hasAnyBranchOffset ? 'true' : 'false'}
              onClick={resetAllBranchOffsets}
              title={
                hasAnyBranchOffset
                  ? t('canvas.mode.resetOffsetsActiveTitle')
                  : t('canvas.mode.resetOffsetsIdleTitle')
              }
              className={`flex items-center gap-1 rounded-lg px-2 py-1 transition ${
                hasAnyBranchOffset
                  ? theme.isDark
                    ? 'bg-amber-500/20 text-amber-300 hover:bg-amber-500/30'
                    : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                  : 'opacity-45 hover:opacity-80'
              }`}
            >
              <RotateCcw className="h-3 w-3" />
              <span>{t('canvas.mode.resetOffsets')}</span>
            </button>

            {/* Logic Chart Dedicated Per-Branch Flip, Global Flip & Line Style Switcher */}
            {isLogicStructure(sheet.structure) && (() => {
              const hasBranchSelected =
                selectedTopicIds.some((id) => Boolean(resolveLogicBranchOwnerId(sheet, id))) ||
                Boolean(selectedTopicId && resolveLogicBranchOwnerId(sheet, selectedTopicId));
              return (
                <>
                  <div className="mx-0.5 h-4 w-px bg-slate-400/30" />
                  <button
                    type="button"
                    data-canvas-flip-branch-dir
                    onClick={() => flipLogicBranchSide()}
                    title={
                      hasBranchSelected
                        ? t('canvas.mode.flipBranchSelectedTitle')
                        : t('canvas.mode.flipBranchIdleTitle')
                    }
                    className={`flex items-center gap-1 rounded-lg px-2 py-1 transition ${
                      hasBranchSelected
                        ? theme.isDark
                          ? 'bg-indigo-500/20 text-indigo-300 hover:bg-indigo-500/30'
                          : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                        : 'opacity-55 hover:opacity-90'
                    }`}
                  >
                    <ArrowLeftRight className="h-3 w-3" />
                    <span>{t('canvas.mode.flipBranch')}</span>
                  </button>
                  <button
                    type="button"
                    data-canvas-toggle-logic-dir
                    onClick={toggleLogicDirection}
                    title={t('canvas.mode.flipAllLogicTitle')}
                    className={`flex items-center gap-1 rounded-lg px-2 py-1 transition ${
                      theme.isDark
                        ? 'bg-indigo-500/20 text-indigo-300 hover:bg-indigo-500/30'
                        : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                    }`}
                  >
                    <span>
                      {sheet.structure === 'logic-left'
                        ? t('canvas.mode.logicAllLeft')
                        : t('canvas.mode.logicAllRight')}
                    </span>
                  </button>
                  <button
                    type="button"
                    data-canvas-toggle-logic-line
                    onClick={toggleLogicLineStyle}
                    title={t('canvas.mode.logicLineStyleTitle')}
                    className={`flex items-center gap-1 rounded-lg px-2 py-1 transition ${
                      (sheet.logicLineStyle ?? 'elbow') === 'curve'
                        ? theme.isDark
                          ? 'bg-indigo-500/20 text-indigo-300 hover:bg-indigo-500/30'
                          : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                        : 'opacity-80 hover:bg-slate-500/10 hover:opacity-100'
                    }`}
                  >
                    {(sheet.logicLineStyle ?? 'elbow') === 'curve' ? (
                      <Spline className="h-3 w-3" />
                    ) : (
                      <GitBranch className="h-3 w-3" />
                    )}
                    <span>
                      {(sheet.logicLineStyle ?? 'elbow') === 'curve'
                        ? t('canvas.mode.lineCurve')
                        : t('canvas.mode.lineElbow')}
                    </span>
                  </button>
                </>
              );
            })()}
          </div>
        )}

        {/* Multi-Select Floating Batch Action Bar */}
        {isActivePane && isSameWorkbookAsStore && selectedTopicIds.length > 1 && (
          <div
            data-batch-action-bar
            onMouseDown={(e) => e.stopPropagation()}
            className={`absolute bottom-14 left-1/2 z-40 flex max-w-[96%] -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-2xl border px-2.5 py-1.5 text-xs shadow-2xl backdrop-blur-md ${
              theme.isDark
                ? 'border-slate-700 bg-slate-900/95 text-slate-100'
                : 'border-slate-200 bg-white/95 text-slate-800'
            }`}
          >
            <span className="rounded-lg bg-indigo-600 px-2 py-0.5 text-[11px] font-bold text-white">
              {t('canvas.batch.selectedCount', { count: selectedTopicIds.length })}
            </span>

            <div className="flex items-center gap-1">
              {NODE_FILL_SWATCHES.slice(0, 6).map((hex) => (
                <button
                  key={hex}
                  type="button"
                  data-batch-color={hex}
                  title={t('canvas.batch.fillTitle', { hex })}
                  onClick={() => batchUpdateTopicStyle(selectedTopicIds, { bgColor: hex })}
                  style={{ backgroundColor: hex }}
                  className="h-4.5 w-4.5 rounded-full border border-slate-400/50 transition hover:scale-115"
                />
              ))}
            </div>

            <div className="h-4 w-px bg-slate-400/25" />

            <button
              type="button"
              data-batch-task-todo
              onClick={() => batchSetTaskStatus(selectedTopicIds, 'todo')}
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold hover:bg-slate-500/15"
            >
              <CheckSquare className="h-3.5 w-3.5 text-indigo-500" />
              <span>{t('canvas.batch.setTodo')}</span>
            </button>

            <button
              type="button"
              data-batch-task-done
              onClick={() => batchSetTaskStatus(selectedTopicIds, 'done')}
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-emerald-600 hover:bg-emerald-500/15"
            >
              <span>{t('canvas.batch.setDone')}</span>
            </button>

            {showBatchTagInput ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (batchTagDraft.trim()) {
                    batchAddLabel(selectedTopicIds, batchTagDraft);
                    setBatchTagDraft('');
                    setShowBatchTagInput(false);
                  }
                }}
                className="flex items-center gap-1"
              >
                <input
                  autoFocus
                  value={batchTagDraft}
                  onChange={(e) => setBatchTagDraft(e.target.value)}
                  placeholder={t('canvas.batch.tagPlaceholder')}
                  className={`w-24 rounded-md border px-2 py-0.5 text-[11px] outline-none focus:border-indigo-500 ${
                    theme.isDark
                      ? 'border-slate-700 bg-slate-800 text-white'
                      : 'border-slate-300 bg-white text-slate-800'
                  }`}
                />
                <button
                  type="submit"
                  className="rounded-md bg-indigo-600 px-2 py-0.5 text-[11px] font-semibold text-white"
                >
                  {t('canvas.batch.addTagConfirm')}
                </button>
              </form>
            ) : (
              <button
                type="button"
                data-batch-add-tag
                onClick={() => setShowBatchTagInput(true)}
                className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold hover:bg-slate-500/15"
              >
                <Tag className="h-3.5 w-3.5 text-amber-500" />
                <span>{t('canvas.batch.addTag')}</span>
              </button>
            )}

            <button
              type="button"
              data-batch-delete
              onClick={() => batchRemoveTopics(selectedTopicIds)}
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-rose-500 hover:bg-rose-500/15"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t('canvas.batch.delete')}</span>
            </button>

            <button
              type="button"
              onClick={clearMultiSelection}
              title={t('canvas.batch.clearTitle')}
              className="rounded-lg p-1 opacity-65 hover:bg-slate-500/15 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        {linkingSourceId && (
          <div
            data-linking-banner
            className="absolute left-1/2 top-3 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white shadow-lg"
          >
            <span>{t('canvas.linking.banner')}</span>
            <button
              type="button"
              onClick={cancelRelationshipLinking}
              className="rounded-full bg-white/20 px-2 py-0.5 text-[11px] hover:bg-white/30"
            >
              {t('canvas.linking.cancel')}
            </button>
          </div>
        )}

        <div
          style={{
            transform: `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${camera.zoom})`,
            transformOrigin: '0 0',
            willChange: 'transform',
          }}
          className="absolute left-0 top-0"
        >
          <AnnotationsLayer
            sheet={effectiveSheetForLayout}
            layout={layout}
            theme={theme}
            cameraZoom={camera.zoom}
            selectedRelationshipId={isActivePane ? selectedRelationshipId : null}
            onSelectRelationship={(id) => {
              if (!isActivePane) onRequestActivatePane?.();
              setSelectedRelationshipId(id);
            }}
            onHoverReattachTopic={setReattachHoverTopicId}
            onUpdateBoundary={(id, title) => updateBoundary(id, { title })}
            onRemoveBoundary={removeBoundary}
            onUpdateSummary={(id, title) => updateSummary(id, { title })}
            onRemoveSummary={removeSummary}
            onUpdateRelationship={(id, patch) => updateRelationship(id, patch)}
            onUpdateRelationshipCurve={(id, cp1Offset, cp2Offset, sourceAnchor, targetAnchor) =>
              updateRelationship(id, { cp1Offset, cp2Offset, sourceAnchor, targetAnchor })
            }
            onReattachRelationship={(id, end, newTopicId, anchorSide) => {
              const existingRel = sheet.relationships?.find((r) => r.id === id);
              const isSameTopic =
                existingRel &&
                (end === 'source'
                  ? existingRel.sourceTopicId === newTopicId
                  : existingRel.targetTopicId === newTopicId);
              if (isSameTopic && anchorSide) {
                updateRelationship(id, {
                  ...(end === 'source'
                    ? { sourceAnchor: anchorSide }
                    : { targetAnchor: anchorSide }),
                  cp1Offset: undefined,
                  cp2Offset: undefined,
                });
                return;
              }
              updateRelationship(id, {
                ...(end === 'source'
                  ? {
                      sourceTopicId: newTopicId,
                      sourceAnchor: anchorSide,
                      targetAnchor: undefined,
                    }
                  : {
                      targetTopicId: newTopicId,
                      targetAnchor: anchorSide,
                      sourceAnchor: undefined,
                    }),
                cp1Offset: undefined,
                cp2Offset: undefined,
              });
              showToast(t('canvas.relationship.reattachedToast'));
            }}
            onResetRelationshipCurve={resetRelationshipCurve}
            onRemoveRelationship={removeRelationship}
          />

          {/* Live MindNode Rubber-Band Linking Preview Curve (Ctrl+L) */}
          {isActivePane && linkingSourceId && linkingCursorWorld && layout.nodes[linkingSourceId] && (() => {
            const srcNode = layout.nodes[linkingSourceId];
            const hoverNode = linkingHoverTopicId ? layout.nodes[linkingHoverTopicId] : null;
            const endPt = hoverNode
              ? computeNodeEdgeAnchor(
                  hoverNode,
                  srcNode.x + srcNode.width / 2,
                  srcNode.y + srcNode.height / 2
                )
              : linkingCursorWorld;
            const startPt = computeNodeEdgeAnchor(srcNode, endPt.x, endPt.y);
            const offsets = computeDefaultRelationshipControlOffsets(
              startPt.x,
              startPt.y,
              endPt.x,
              endPt.y
            );
            const geom = buildCubicRelationshipGeometry(
              startPt.x,
              startPt.y,
              endPt.x,
              endPt.y,
              offsets.cp1Offset,
              offsets.cp2Offset
            );
            const previewColor = theme.isDark ? '#F59E0B' : '#EC4899';
            return (
              <svg
                data-live-linking-preview
                className="pointer-events-none absolute left-0 top-0 overflow-visible"
                width="1"
                height="1"
                style={{ zIndex: 35 }}
              >
                <path
                  d={geom.path}
                  fill="none"
                  stroke={previewColor}
                  strokeWidth={2.5}
                  strokeDasharray="6 4"
                  strokeLinecap="round"
                />
                <polygon points={geom.arrowPoints} fill={previewColor} />
                <circle
                  cx={startPt.x}
                  cy={startPt.y}
                  r={4.5}
                  fill="#FFFFFF"
                  stroke={previewColor}
                  strokeWidth={2}
                />
              </svg>
            );
          })()}

          <EdgeLayer edges={culled.visibleEdges} theme={theme} handDrawn={Boolean(sheet.handDrawn)} />

          {/* Phase 11.1: PureRef-Style Movable & Free-Rotatable World-Space Ink Layers */}
          <InkLayer
            workbookId={workbook.id}
            sheetId={sheet.id}
            layers={inkLayers}
            activeEditingLayerId={activeInkLayerId}
            activeDraftStroke={activeDraftStroke}
            hoveredEraseStrokeId={effectiveInkTool === 'eraser' ? hoveredEraseStrokeId : null}
            selectedLayerId={isActivePane ? selectedInkLayerId : null}
            transformOverride={isActivePane ? inkTransformOverride : null}
            visible={showInkLayer}
            isDark={theme.isDark}
            isDrawingMode={inkTool !== 'off'}
            zoom={camera.zoom}
            onStartLayerMove={handleStartInkLayerMove}
            onStartLayerRotate={handleStartInkLayerRotate}
            onDoubleClickLayer={(layerId) => enterInkMode(layerId)}
            onResetLayerRotation={(layerId) => updateInkLayerTransform(layerId, { rotation: 0 })}
            onToggleLockLayer={(layerId) => toggleInkLayerLock(layerId)}
            onDuplicateLayer={(layerId) => {
              const dupId = duplicateInkLayer(layerId);
              if (dupId) setSelectedInkLayerId(dupId);
            }}
            onDeleteLayer={(layerId) => {
              removeInkLayer(layerId);
              setSelectedInkLayerId(null);
            }}
          />

          {/* Phase 11: Figma-Style Live Multi-User Presence Cursors */}
          <PresenceOverlay
            workbookId={workbook.id}
            sheetId={sheet.id}
            cameraZoom={camera.zoom}
          />

          {/* Snap-to-Grid Live Drop Ghost Preview (supports multi-node group drag!) */}
          {canvasDropGhost &&
            canvasDropGhost.items.map((item, idx) => (
              <div
                key={`ghost-${idx}`}
                data-snap-drop-ghost
                style={{
                  transform: `translate3d(${item.x}px, ${item.y}px, 0)`,
                  width: item.width,
                  height: item.height,
                }}
                className="pointer-events-none absolute left-0 top-0 z-30 rounded-xl border-2 border-dashed border-indigo-500 bg-indigo-500/15 shadow-sm"
              />
            ))}

          {/* MindNode-Style World-Space Sibling Reorder Insertion Bar (B8) */}
          {dropState &&
            (dropState.placement === 'before' || dropState.placement === 'after') &&
            dropState.indicator && (
              <div
                data-reorder-drop-indicator
                data-reorder-target={dropState.targetId}
                data-reorder-placement={dropState.placement}
                style={{
                  transform: `translate3d(${dropState.indicator.x}px, ${dropState.indicator.y}px, 0)`,
                  width: dropState.indicator.width,
                }}
                className="pointer-events-none absolute left-0 top-0 z-40 -translate-y-1/2"
              >
                <div className="relative flex items-center">
                  <span
                    className={`absolute h-2.5 w-2.5 rounded-full border-2 border-white bg-indigo-500 shadow-sm ${
                      dropState.indicator.dotSide === 'right' ? '-right-1.5' : '-left-1.5'
                    }`}
                  />
                  <div className="h-[3px] w-full rounded-full bg-indigo-500 shadow-[0_0_8px_rgba(99,102,241,0.55)]" />
                </div>
              </div>
            )}

          {culled.visibleNodes.map((nodeLayout) => {
            const topic = sheet.topics[nodeLayout.id];
            if (!topic) return null;
            const hiddenCount = topic.collapsed ? countDescendants(sheet, topic.id) : 0;
            const dropHighlight =
              dropState?.targetId === topic.id ? dropState.placement : null;
            const matches =
              !isFilterActive ||
              topicMatchesFilter(topic, search.query, search.preset, search.tagFilter);
            const rollup = computeDescendantTaskRollup(sheet, topic.id);

            return (
              <TopicNodeView
                key={topic.id}
                topic={topic}
                layout={nodeLayout}
                theme={theme}
                workbookLinkSettings={workbook.linkSettings}
                globalSettings={globalSettings}
                isSelected={isSameWorkbookAsStore && selectedTopicId === topic.id}
                isMultiSelected={
                  isSameWorkbookAsStore &&
                  selectedTopicIds.length > 1 &&
                  selectedTopicIds.includes(topic.id)
                }
                handDrawn={Boolean(sheet.handDrawn)}
                isEditing={isActivePane && isSameWorkbookAsStore && editingTopicId === topic.id}
                measureEpoch={measureEpoch}
                hiddenDescendantCount={hiddenCount}
                taskRollup={rollup}
                dimmed={isFilterActive && !matches}
                searchHighlighted={isFilterActive && matches}
                isLinkingMode={isActivePane && Boolean(linkingSourceId)}
                isLinkingSource={isActivePane && linkingSourceId === topic.id}
                isLinkingTargetHover={
                  isActivePane &&
                  (linkingHoverTopicId === topic.id || reattachHoverTopicId === topic.id)
                }
                remoteIndicators={remoteIndicatorsByTopicId[topic.id]}
                dropHighlight={dropHighlight}
                onSelect={handleSelectTopic}
                onToggleMultiSelect={handleToggleMultiSelect}
                onOpenImageLightbox={setLightboxImage}
                onDropImageOnTopic={handleDropImageOnTopic}
                onRemoveCallout={removeTopicCallout}
                onStartEdit={(id) => {
                  if (!isActivePane) {
                    onRequestActivatePane?.(id);
                    if (!isSameWorkbookAsStore) return;
                  }
                  startEditing(id);
                }}
                onCommitEdit={handleCommitEdit}
                onCancelEdit={stopEditing}
                onToggleCollapse={(id) => {
                  if (!isActivePane && !isSameWorkbookAsStore) {
                    onRequestActivatePane?.(id);
                    return;
                  }
                  toggleTopicCollapse(id);
                }}
                onCycleTask={(id) => {
                  if (!isActivePane && !isSameWorkbookAsStore) {
                    onRequestActivatePane?.(id);
                    return;
                  }
                  cycleTopicTaskStatus(id);
                }}
                onOpenNoteInspector={(id) => {
                  if (!isActivePane && !isSameWorkbookAsStore) {
                    onRequestActivatePane?.(id);
                    return;
                  }
                  openNoteInSplit(id, false);
                }}
                onClickTag={(tag) => {
                  openSearch();
                  setTagFilter(tag);
                }}
                onReportSize={activeReportNodeSize}
                onSetLinkOverride={setTopicLinkDisplayOverride}
                onRefreshLink={refreshTopicLink}
                onDetachLink={detachTopicLink}
                onPasteUrlsInEditor={handlePasteUrlsInEditor}
                onDeleteTopic={removeTopic}
                onDragStartTopic={handleDragStartTopic}
                onDragHoverTopic={handleDragHoverTopic}
                onDropOnTopic={handleDropOnTopic}
                onDragEndTopic={handleDragEndTopic}
                onStartRootDrag={
                  nodeLayout.depth === 0 && !nodeLayout.isFloatingRoot
                    ? handleStartRootDrag
                    : undefined
                }
                onLongPressTopic={(id) => {
                  window.dispatchEvent(
                    new CustomEvent('jotbrink:open-topic-sheet', { detail: { topicId: id } })
                  );
                }}
              />
            );
          })}
        </div>

        {isActivePane && Object.keys(sheet.topics).length === 0 && inkTool === 'off' && (
          <div
            data-empty-canvas-overlay
            className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-6"
          >
            <div
              onMouseDown={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              className={`pointer-events-auto flex max-w-sm flex-col items-center gap-3 rounded-2xl border px-7 py-6 text-center shadow-lg backdrop-blur-md ${
                theme.isDark
                  ? 'border-slate-700/80 bg-slate-900/85 text-slate-200'
                  : 'border-slate-200/90 bg-white/90 text-slate-700'
              }`}
            >
              <div
                className={`flex h-11 w-11 items-center justify-center rounded-xl ${
                  theme.isDark ? 'bg-indigo-500/20 text-indigo-300' : 'bg-indigo-50 text-indigo-600'
                }`}
              >
                <GitBranch className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold">{t('canvas.empty.title')}</p>
                <p className="text-xs leading-relaxed opacity-70">{t('canvas.empty.hint')}</p>
              </div>
              <button
                type="button"
                data-empty-canvas-create-root
                onClick={() => createRootTopicAction(undefined, true)}
                className="mt-1 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500 active:scale-[0.98]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t('canvas.empty.createRootBtn')}</span>
              </button>
            </div>
          </div>
        )}

        {isActivePane && minimapOpen && (
          <Minimap
            layout={layout}
            theme={theme}
            camera={camera}
            viewportSize={viewportSize}
            onJumpToWorld={handleJumpToWorld}
          />
        )}
      </div>
    );
  }
);

MindMapCanvas.displayName = 'MindMapCanvas';
