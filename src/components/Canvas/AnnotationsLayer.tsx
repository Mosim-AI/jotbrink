import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, ArrowRight, Minus, RotateCcw, X } from 'lucide-react';
import {
  buildCubicRelationshipGeometry,
  computeBoundariesLayout,
  computeDefaultRelationshipControlOffsets,
  computeDynamicMidpointRelationship,
  computeMidpointToCubicOffsets,
  computeNodeAnchorSide,
  computeNodeEdgeAnchor,
  computeRelationshipsLayout,
  computeSummariesLayout,
  getNodeSideAnchor,
  type RelationshipGeometry,
} from '../../core/layout/visualElementsLayout';
import type { MindMapTheme } from '../../core/themes';
import type {
  ControlPointOffset,
  LayoutResult,
  RelationshipAnchorSide,
  RelationshipItem,
  Sheet,
} from '../../core/types';
import { useI18n } from '../../i18n';

interface AnnotationsLayerProps {
  sheet: Sheet;
  layout: LayoutResult;
  theme: MindMapTheme;
  cameraZoom?: number;
  selectedRelationshipId?: string | null;
  onSelectRelationship?: (id: string | null) => void;
  onHoverReattachTopic?: (topicId: string | null) => void;
  onUpdateBoundary: (id: string, title: string) => void;
  onRemoveBoundary: (id: string) => void;
  onUpdateSummary: (id: string, title: string) => void;
  onRemoveSummary: (id: string) => void;
  onUpdateRelationship: (id: string, patch: Partial<Omit<RelationshipItem, 'id'>>) => void;
  onUpdateRelationshipCurve?: (
    id: string,
    cp1Offset: ControlPointOffset,
    cp2Offset: ControlPointOffset,
    sourceAnchor?: RelationshipAnchorSide,
    targetAnchor?: RelationshipAnchorSide
  ) => void;
  onReattachRelationship?: (
    id: string,
    end: 'source' | 'target',
    newTopicId: string,
    anchorSide?: RelationshipAnchorSide
  ) => void;
  onResetRelationshipCurve?: (id: string) => void;
  onRemoveRelationship: (id: string) => void;
}

interface ActiveMidpointDrag {
  kind: 'midpoint';
  relId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  sourceAnchor: RelationshipAnchorSide;
  targetAnchor: RelationshipAnchorSide;
  cp1Offset: ControlPointOffset;
  cp2Offset: ControlPointOffset;
}

interface ActiveEndpointDrag {
  kind: 'endpoint';
  relId: string;
  end: 'source' | 'target';
  worldX: number;
  worldY: number;
  hoverTopicId: string | null;
  snappedAnchor?: RelationshipAnchorSide;
}

type ActiveRelDrag = ActiveMidpointDrag | ActiveEndpointDrag;

export const AnnotationsLayer: React.FC<AnnotationsLayerProps> = React.memo(
  ({
    sheet,
    layout,
    theme,
    cameraZoom = 1,
    selectedRelationshipId = null,
    onSelectRelationship,
    onHoverReattachTopic,
    onUpdateBoundary,
    onRemoveBoundary,
    onUpdateSummary,
    onRemoveSummary,
    onUpdateRelationship,
    onUpdateRelationshipCurve,
    onReattachRelationship,
    onResetRelationshipCurve,
    onRemoveRelationship,
  }) => {
    const { t } = useI18n();
    const boundaries = useMemo(
      () => computeBoundariesLayout(sheet, layout, theme),
      [sheet, layout, theme]
    );
    const summaries = useMemo(
      () => computeSummariesLayout(sheet, layout, theme),
      [sheet, layout, theme]
    );
    const baseRelationships = useMemo(
      () => computeRelationshipsLayout(sheet, layout, theme),
      [sheet, layout, theme]
    );

    const [editing, setEditing] = useState<{
      kind: 'boundary' | 'summary' | 'relationship';
      id: string;
      draft: string;
    } | null>(null);

    const [activeDrag, setActiveDrag] = useState<ActiveRelDrag | null>(null);

    // Merge transient 60fps MindNode midpoint or endpoint drag state onto relationship geometry
    const relationships: RelationshipGeometry[] = useMemo(() => {
      if (!activeDrag) return baseRelationships;
      return baseRelationships.map((r) => {
        if (r.id !== activeDrag.relId) return r;

        if (activeDrag.kind === 'midpoint') {
          const geom = buildCubicRelationshipGeometry(
            activeDrag.x1,
            activeDrag.y1,
            activeDrag.x2,
            activeDrag.y2,
            activeDrag.cp1Offset,
            activeDrag.cp2Offset
          );
          return {
            ...r,
            x1: activeDrag.x1,
            y1: activeDrag.y1,
            x2: activeDrag.x2,
            y2: activeDrag.y2,
            sourceAnchor: activeDrag.sourceAnchor,
            targetAnchor: activeDrag.targetAnchor,
            cp1x: geom.cp1x,
            cp1y: geom.cp1y,
            cp2x: geom.cp2x,
            cp2y: geom.cp2y,
            hasCustomCurve: true,
            path: geom.path,
            midX: geom.midX,
            midY: geom.midY,
            arrowPoints: geom.arrowPoints,
            startArrowPoints: geom.startArrowPoints,
          };
        }

        // Endpoint drag preview (MindNode re-attach + same-node 4-side dynamic snap)
        const fixedNode =
          activeDrag.end === 'source'
            ? layout.nodes[r.targetTopicId]
            : layout.nodes[r.sourceTopicId];
        const hoveredNode = activeDrag.hoverTopicId ? layout.nodes[activeDrag.hoverTopicId] : null;

        let x1 = r.x1;
        let y1 = r.y1;
        let x2 = r.x2;
        let y2 = r.y2;

        if (activeDrag.end === 'source') {
          const movingPoint = hoveredNode
            ? activeDrag.snappedAnchor
              ? getNodeSideAnchor(hoveredNode, activeDrag.snappedAnchor)
              : computeNodeEdgeAnchor(
                  hoveredNode,
                  fixedNode ? fixedNode.x + fixedNode.width / 2 : r.x2,
                  fixedNode ? fixedNode.y + fixedNode.height / 2 : r.y2
                )
            : { x: activeDrag.worldX, y: activeDrag.worldY };
          const fixedAnchor = fixedNode
            ? computeNodeEdgeAnchor(fixedNode, movingPoint.x, movingPoint.y)
            : { x: r.x2, y: r.y2 };
          x1 = movingPoint.x;
          y1 = movingPoint.y;
          x2 = fixedAnchor.x;
          y2 = fixedAnchor.y;
        } else {
          const movingPoint = hoveredNode
            ? activeDrag.snappedAnchor
              ? getNodeSideAnchor(hoveredNode, activeDrag.snappedAnchor)
              : computeNodeEdgeAnchor(
                  hoveredNode,
                  fixedNode ? fixedNode.x + fixedNode.width / 2 : r.x1,
                  fixedNode ? fixedNode.y + fixedNode.height / 2 : r.y1
                )
            : { x: activeDrag.worldX, y: activeDrag.worldY };
          const fixedAnchor = fixedNode
            ? computeNodeEdgeAnchor(fixedNode, movingPoint.x, movingPoint.y)
            : { x: r.x1, y: r.y1 };
          x1 = fixedAnchor.x;
          y1 = fixedAnchor.y;
          x2 = movingPoint.x;
          y2 = movingPoint.y;
        }

        const defaults = computeDefaultRelationshipControlOffsets(x1, y1, x2, y2);
        const geom = buildCubicRelationshipGeometry(
          x1,
          y1,
          x2,
          y2,
          defaults.cp1Offset,
          defaults.cp2Offset
        );
        return {
          ...r,
          x1,
          y1,
          x2,
          y2,
          cp1x: geom.cp1x,
          cp1y: geom.cp1y,
          cp2x: geom.cp2x,
          cp2y: geom.cp2y,
          path: geom.path,
          midX: geom.midX,
          midY: geom.midY,
          arrowPoints: geom.arrowPoints,
          startArrowPoints: geom.startArrowPoints,
        };
      });
    }, [baseRelationships, activeDrag, layout.nodes]);

    const commitEdit = () => {
      if (!editing) return;
      const val = editing.draft.trim();
      if (editing.kind === 'boundary') onUpdateBoundary(editing.id, val);
      else if (editing.kind === 'summary') onUpdateSummary(editing.id, val || t('annotation.summary'));
      else onUpdateRelationship(editing.id, { title: val });
      setEditing(null);
    };

    /**
     * MindNode 單一中央控點拖曳：
     * 拖動中央圓點或直接拖動線段／標籤，整條弧線 1:1 順滑跟隨游標彎曲。
     */
    const startMidpointDrag = (
      e: React.MouseEvent,
      rel: RelationshipGeometry,
      requireThreshold = false
    ) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      if (!requireThreshold) e.preventDefault();
      onSelectRelationship?.(rel.id);

      const startClientX = e.clientX;
      const startClientY = e.clientY;
      const startMidX = rel.midX;
      const startMidY = rel.midY;
      const safeZoom = Math.max(0.2, cameraZoom);
      const srcNode = layout.nodes[rel.sourceTopicId];
      const tgtNode = layout.nodes[rel.targetTopicId];

      const computeStep = (mx: number, my: number) => {
        if (srcNode && tgtNode) {
          return computeDynamicMidpointRelationship(srcNode, tgtNode, mx, my);
        }
        const offsets = computeMidpointToCubicOffsets(rel.x1, rel.y1, rel.x2, rel.y2, mx, my);
        return {
          x1: rel.x1,
          y1: rel.y1,
          x2: rel.x2,
          y2: rel.y2,
          sourceAnchor: rel.sourceAnchor,
          targetAnchor: rel.targetAnchor,
          cp1Offset: offsets.cp1Offset,
          cp2Offset: offsets.cp2Offset,
        };
      };

      let started = !requireThreshold;
      let latest = computeStep(startMidX, startMidY);

      if (started) {
        setActiveDrag({
          kind: 'midpoint',
          relId: rel.id,
          ...latest,
        });
      }

      const onMove = (ev: MouseEvent) => {
        const dxScreen = ev.clientX - startClientX;
        const dyScreen = ev.clientY - startClientY;
        if (!started) {
          if (Math.hypot(dxScreen, dyScreen) < 4) return;
          started = true;
        }
        const nextMidX = startMidX + dxScreen / safeZoom;
        const nextMidY = startMidY + dyScreen / safeZoom;
        latest = computeStep(nextMidX, nextMidY);
        setActiveDrag({
          kind: 'midpoint',
          relId: rel.id,
          ...latest,
        });
      };

      const onUp = () => {
        window.removeEventListener('mousemove', onMove, true);
        window.removeEventListener('mouseup', onUp, true);
        window.removeEventListener('blur', onUp);
        setActiveDrag(null);
        if (started) {
          onUpdateRelationshipCurve?.(
            rel.id,
            latest.cp1Offset,
            latest.cp2Offset,
            latest.sourceAnchor,
            latest.targetAnchor
          );
        }
      };

      window.addEventListener('mousemove', onMove, true);
      window.addEventListener('mouseup', onUp, true);
      window.addEventListener('blur', onUp);
    };

    /**
     * MindNode 起點／終點錨點拖曳改接：
     * 按住起點或終點小圓點拖曳到其他節點上方放開，直接重接關聯線，免刪重畫。
     */
    const startEndpointDrag = (
      e: React.MouseEvent,
      rel: RelationshipGeometry,
      end: 'source' | 'target'
    ) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      onSelectRelationship?.(rel.id);

      const startClientX = e.clientX;
      const startClientY = e.clientY;
      const startWorldX = end === 'source' ? rel.x1 : rel.x2;
      const startWorldY = end === 'source' ? rel.y1 : rel.y2;
      const currentEndId = end === 'source' ? rel.sourceTopicId : rel.targetTopicId;
      const currentAnchorSide = end === 'source' ? rel.sourceAnchor : rel.targetAnchor;
      const fixedTopicId = end === 'source' ? rel.targetTopicId : rel.sourceTopicId;
      const fixedNode = layout.nodes[fixedTopicId];
      const safeZoom = Math.max(0.2, cameraZoom);

      let latestHoverId: string | null = currentEndId;
      let latestSnappedAnchor: RelationshipAnchorSide | undefined = currentAnchorSide;

      const hitTestTopic = (wx: number, wy: number): string | null => {
        const pad = 16;
        for (const n of layout.nodeList) {
          if (n.id === fixedTopicId) continue;
          if (
            wx >= n.x - pad &&
            wx <= n.x + n.width + pad &&
            wy >= n.y - pad &&
            wy <= n.y + n.height + pad
          ) {
            return n.id;
          }
        }
        return null;
      };

      const resolveHoveredAnchor = (
        hoverId: string | null,
        wx: number,
        wy: number
      ): RelationshipAnchorSide | undefined => {
        if (!hoverId) return undefined;
        const hoveredNode = layout.nodes[hoverId];
        if (!hoveredNode) return undefined;
        if (hoverId === currentEndId) {
          return computeNodeAnchorSide(hoveredNode, wx, wy);
        }
        // When hovering another node: if near perimeter snap to cursor side; if in inner core snap toward fixed node
        const cx = hoveredNode.x + hoveredNode.width / 2;
        const cy = hoveredNode.y + hoveredNode.height / 2;
        const inInnerCore =
          Math.abs(wx - cx) < hoveredNode.width * 0.25 &&
          Math.abs(wy - cy) < hoveredNode.height * 0.25;
        if (inInnerCore && fixedNode) {
          return computeNodeAnchorSide(
            hoveredNode,
            fixedNode.x + fixedNode.width / 2,
            fixedNode.y + fixedNode.height / 2
          );
        }
        return computeNodeAnchorSide(hoveredNode, wx, wy);
      };

      setActiveDrag({
        kind: 'endpoint',
        relId: rel.id,
        end,
        worldX: startWorldX,
        worldY: startWorldY,
        hoverTopicId: currentEndId,
        snappedAnchor: currentAnchorSide,
      });

      const onMove = (ev: MouseEvent) => {
        const wx = startWorldX + (ev.clientX - startClientX) / safeZoom;
        const wy = startWorldY + (ev.clientY - startClientY) / safeZoom;
        const hoverId = hitTestTopic(wx, wy);
        const snappedAnchor = resolveHoveredAnchor(hoverId, wx, wy);
        if (hoverId !== latestHoverId) {
          latestHoverId = hoverId;
          onHoverReattachTopic?.(hoverId && hoverId !== currentEndId ? hoverId : null);
        }
        latestSnappedAnchor = snappedAnchor;
        setActiveDrag({
          kind: 'endpoint',
          relId: rel.id,
          end,
          worldX: wx,
          worldY: wy,
          hoverTopicId: hoverId,
          snappedAnchor,
        });
      };

      const onUp = () => {
        window.removeEventListener('mousemove', onMove, true);
        window.removeEventListener('mouseup', onUp, true);
        window.removeEventListener('blur', onUp);
        setActiveDrag(null);
        onHoverReattachTopic?.(null);
        if (latestHoverId && latestHoverId !== fixedTopicId) {
          if (latestHoverId !== currentEndId) {
            onReattachRelationship?.(rel.id, end, latestHoverId, latestSnappedAnchor);
          } else if (latestSnappedAnchor && latestSnappedAnchor !== currentAnchorSide) {
            onReattachRelationship?.(rel.id, end, currentEndId, latestSnappedAnchor);
          }
        }
      };

      window.addEventListener('mousemove', onMove, true);
      window.addEventListener('mouseup', onUp, true);
      window.addEventListener('blur', onUp);
    };

    const cycleArrowMode = (rel: RelationshipGeometry) => {
      const next: 'end' | 'both' | 'none' =
        rel.arrowMode === 'end' ? 'both' : rel.arrowMode === 'both' ? 'none' : 'end';
      onUpdateRelationship(rel.id, { arrowMode: next });
    };

    return (
      <>
        {/* 1. Boundaries (Behind edges & nodes) */}
        <div className="pointer-events-none absolute left-0 top-0" style={{ zIndex: 1 }}>
          {boundaries.map((b) => {
            const isEditingThis = editing?.kind === 'boundary' && editing.id === b.id;
            return (
              <div
                key={b.id}
                data-boundary-id={b.id}
                style={{
                  transform: `translate3d(${b.x}px, ${b.y}px, 0)`,
                  width: b.width,
                  height: b.height,
                  backgroundColor: b.fillColor,
                  borderColor: b.strokeColor,
                  borderStyle: b.dashed ? 'dashed' : 'solid',
                }}
                className="absolute left-0 top-0 rounded-2xl border-2 transition-all duration-150"
              >
                {/* Editable Boundary Title Pill */}
                <div
                  onMouseDown={(e) => e.stopPropagation()}
                  className="pointer-events-auto group/bnd absolute -top-3.5 left-3 inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-white shadow-xs"
                  style={{ backgroundColor: b.strokeColor }}
                >
                  {isEditingThis ? (
                    <input
                      autoFocus
                      value={editing.draft}
                      onChange={(e) => setEditing({ ...editing, draft: e.target.value })}
                      onBlur={commitEdit}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === 'Enter') commitEdit();
                        else if (e.key === 'Escape') setEditing(null);
                      }}
                      className="w-24 bg-transparent text-[11px] font-semibold text-white outline-none"
                    />
                  ) : (
                    <span
                      onDoubleClick={() =>
                        setEditing({ kind: 'boundary', id: b.id, draft: b.title ?? '' })
                      }
                      title={t('canvas.annotation.editBoundaryTitle')}
                      className="cursor-pointer select-none"
                    >
                      {b.title || t('canvas.annotation.boundaryShort')}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onRemoveBoundary(b.id)}
                    title={t('canvas.annotation.deleteBoundaryTitle')}
                    className="rounded p-0.5 opacity-70 transition hover:bg-black/20 hover:opacity-100"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* 2. Summaries SVG Braces & Interactive Pills */}
        {summaries.length > 0 && (
          <>
            <svg
              className="pointer-events-none absolute left-0 top-0 overflow-visible"
              width="1"
              height="1"
              style={{ zIndex: 12 }}
            >
              {summaries.map((s) => (
                <path
                  key={s.id}
                  d={s.bracePath}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={2.2}
                  strokeLinecap="round"
                />
              ))}
            </svg>

            <div className="pointer-events-none absolute left-0 top-0" style={{ zIndex: 18 }}>
              {summaries.map((s) => {
                const isEditingThis = editing?.kind === 'summary' && editing.id === s.id;
                return (
                  <div
                    key={s.id}
                    data-summary-id={s.id}
                    onMouseDown={(e) => e.stopPropagation()}
                    style={{
                      transform:
                        s.side === 'right'
                          ? `translate3d(${s.labelX}px, ${s.labelY}px, 0) translateY(-50%)`
                          : `translate3d(${s.labelX}px, ${s.labelY}px, 0) translate(-100%, -50%)`,
                      borderColor: s.color,
                      backgroundColor: theme.nodeBg,
                      color: theme.nodeText,
                    }}
                    className="pointer-events-auto group/sum absolute left-0 top-0 flex w-max max-w-[200px] items-center gap-1.5 rounded-lg border-[1.5px] px-3 py-1.5 text-xs font-semibold shadow-sm"
                  >
                    {isEditingThis ? (
                      <input
                        autoFocus
                        value={editing.draft}
                        onChange={(e) => setEditing({ ...editing, draft: e.target.value })}
                        onBlur={commitEdit}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === 'Enter') commitEdit();
                          else if (e.key === 'Escape') setEditing(null);
                        }}
                        className="w-28 bg-transparent text-xs font-semibold outline-none"
                      />
                    ) : (
                      <span
                        onDoubleClick={() =>
                          setEditing({ kind: 'summary', id: s.id, draft: s.title })
                        }
                        title={t('canvas.annotation.editSummaryTitle')}
                        className="cursor-pointer select-none"
                      >
                        {s.title}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => onRemoveSummary(s.id)}
                      title={t('canvas.annotation.removeSummaryTitle')}
                      className="rounded p-0.5 opacity-0 transition hover:bg-rose-500/15 hover:text-rose-500 group-hover/sum:opacity-100"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* 3. Relationships — MindNode Single Midpoint Curve Handle + Draggable Re-attach Endpoints */}
        {relationships.length > 0 && (
          <>
            <svg
              className="pointer-events-none absolute left-0 top-0 overflow-visible"
              width="1"
              height="1"
              style={{ zIndex: 22 }}
            >
              {relationships.map((r) => {
                const isSelectedRel = selectedRelationshipId === r.id;
                return (
                  <g
                    key={r.id}
                    data-relationship-id={r.id}
                    data-relationship-selected={isSelectedRel ? 'true' : undefined}
                  >
                    {/* Wide invisible hit target: click to select, drag directly to bend MindNode-style */}
                    <path
                      d={r.path}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={18}
                      style={{ pointerEvents: 'stroke' }}
                      className="cursor-grab active:cursor-grabbing"
                      onMouseDown={(e) => startMidpointDrag(e, r, true)}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        onSelectRelationship?.(r.id);
                        setEditing({ kind: 'relationship', id: r.id, draft: r.title ?? '' });
                      }}
                    />

                    {/* Soft outer glow when selected */}
                    {isSelectedRel && (
                      <path
                        d={r.path}
                        fill="none"
                        stroke={r.color}
                        strokeWidth={7}
                        opacity={0.18}
                        strokeLinecap="round"
                      />
                    )}

                    {/* Actual Smooth Relationship Curve */}
                    <path
                      d={r.path}
                      fill="none"
                      stroke={r.color}
                      strokeWidth={isSelectedRel ? 2.8 : 2}
                      strokeDasharray={r.dashed ? '6 4' : undefined}
                      strokeLinecap="round"
                    />

                    {/* Arrowheads (end / both / none) */}
                    {r.arrowMode !== 'none' && <polygon points={r.arrowPoints} fill={r.color} />}
                    {r.arrowMode === 'both' && (
                      <polygon points={r.startArrowPoints} fill={r.color} />
                    )}
                  </g>
                );
              })}
            </svg>

            {/* Elevated Top-Layer SVG for Selected Relationship Handles (zIndex 36 > selected TopicNodeView zIndex 30!) */}
            {relationships.some((r) => selectedRelationshipId === r.id) && (
              <svg
                data-relationship-handles-layer
                className="pointer-events-none absolute left-0 top-0 overflow-visible"
                width="1"
                height="1"
                style={{ zIndex: 36 }}
              >
                {relationships
                  .filter((r) => selectedRelationshipId === r.id)
                  .map((r) => (
                    <g key={`handles-${r.id}`}>
                      {/* Start Endpoint Re-attach Handle (Generous Hit Ring + Visible Anchor, always above selected nodes) */}
                      <g
                        data-rel-endpoint="source"
                        data-rel-id={r.id}
                        style={{ pointerEvents: 'all' }}
                        className="cursor-move"
                        onMouseDown={(e) => startEndpointDrag(e, r, 'source')}
                      >
                        <title>{t('canvas.annotation.reattachSourceTitle')}</title>
                        <circle cx={r.x1} cy={r.y1} r={14} fill="transparent" />
                        <circle cx={r.x1} cy={r.y1} r={9.5} fill={r.color} opacity={0.18} />
                        <circle
                          cx={r.x1}
                          cy={r.y1}
                          r={6.5}
                          fill="#FFFFFF"
                          stroke={r.color}
                          strokeWidth={2.5}
                        />
                        <circle cx={r.x1} cy={r.y1} r={2.2} fill={r.color} />
                      </g>

                      {/* End Endpoint Re-attach Handle (Generous Hit Ring + Visible Anchor, always above selected nodes) */}
                      <g
                        data-rel-endpoint="target"
                        data-rel-id={r.id}
                        style={{ pointerEvents: 'all' }}
                        className="cursor-move"
                        onMouseDown={(e) => startEndpointDrag(e, r, 'target')}
                      >
                        <title>{t('canvas.annotation.reattachTargetTitle')}</title>
                        <circle cx={r.x2} cy={r.y2} r={14} fill="transparent" />
                        <circle cx={r.x2} cy={r.y2} r={9.5} fill={r.color} opacity={0.18} />
                        <circle
                          cx={r.x2}
                          cy={r.y2}
                          r={6.5}
                          fill="#FFFFFF"
                          stroke={r.color}
                          strokeWidth={2.5}
                        />
                        <circle cx={r.x2} cy={r.y2} r={2.2} fill={r.color} />
                      </g>

                      {/* MindNode Single Center Curve Handle */}
                      <g
                        data-rel-handle="midpoint"
                        data-rel-id={r.id}
                        style={{ pointerEvents: 'all' }}
                        className="cursor-grab active:cursor-grabbing"
                        onMouseDown={(e) => startMidpointDrag(e, r, false)}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          onResetRelationshipCurve?.(r.id);
                        }}
                      >
                        <title>{t('canvas.annotation.midpointHandleTitle')}</title>
                        <circle cx={r.midX} cy={r.midY} r={14} fill="transparent" />
                        <circle
                          cx={r.midX}
                          cy={r.midY}
                          r={8}
                          fill={r.color}
                          stroke="#FFFFFF"
                          strokeWidth={2.5}
                        />
                      </g>
                    </g>
                  ))}
              </svg>
            )}

            <div className="pointer-events-none absolute left-0 top-0" style={{ zIndex: 37 }}>
              {relationships.map((r) => {
                const isEditingThis = editing?.kind === 'relationship' && editing.id === r.id;
                const isSelectedRel = selectedRelationshipId === r.id;
                const trimmedTitle = (r.title ?? '').trim();
                const hasTitle = trimmedTitle.length > 0;
                if (!isEditingThis && !isSelectedRel && !hasTitle) {
                  return null;
                }
                const showChromeBox = isSelectedRel || isEditingThis || r.showBorder;
                return (
                  <div
                    key={r.id}
                    data-relationship-pill={r.id}
                    data-relationship-border={r.showBorder ? 'true' : 'false'}
                    onMouseDown={(e) => {
                      if (isEditingThis) {
                        e.stopPropagation();
                        return;
                      }
                      startMidpointDrag(e, r, true);
                    }}
                    style={{
                      transform: isSelectedRel
                        ? `translate3d(${r.midX}px, ${r.midY - 24}px, 0) translate(-50%, -50%)`
                        : `translate3d(${r.midX}px, ${r.midY}px, 0) translate(-50%, -50%)`,
                      borderColor: showChromeBox ? r.color : 'transparent',
                      backgroundColor: showChromeBox ? theme.nodeBg : `${theme.canvasBg}E6`,
                      color: r.color,
                      boxShadow: isSelectedRel ? `0 0 0 2.5px ${r.color}44` : undefined,
                    }}
                    className={`pointer-events-auto group/rel absolute left-0 top-0 flex w-max items-center gap-1 text-[11px] font-semibold transition-shadow ${
                      showChromeBox
                        ? 'rounded-full border px-2.5 py-0.5 shadow-sm'
                        : 'rounded px-1.5 py-0.5'
                    }`}
                  >
                    {isEditingThis ? (
                      <input
                        autoFocus
                        value={editing.draft}
                        placeholder={t('canvas.annotation.labelInputPlaceholder')}
                        onChange={(e) => setEditing({ ...editing, draft: e.target.value })}
                        onBlur={commitEdit}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === 'Enter') commitEdit();
                          else if (e.key === 'Escape') setEditing(null);
                        }}
                        className="w-24 bg-transparent text-center text-[11px] font-semibold outline-none"
                      />
                    ) : hasTitle ? (
                      <span
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setEditing({ kind: 'relationship', id: r.id, draft: r.title ?? '' });
                        }}
                        title={t('canvas.annotation.relationshipLabelTitle')}
                        className="cursor-grab select-none active:cursor-grabbing"
                      >
                        {trimmedTitle}
                      </span>
                    ) : (
                      <button
                        type="button"
                        data-rel-add-label={r.id}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditing({ kind: 'relationship', id: r.id, draft: '' });
                        }}
                        title={t('canvas.annotation.relationshipLabelTitle')}
                        className="rounded-full px-1 text-[10px] font-medium opacity-75 transition hover:bg-slate-500/15 hover:opacity-100"
                      >
                        {t('canvas.annotation.addLabelShort')}
                      </button>
                    )}

                    {isSelectedRel && (
                      <>
                        <button
                          type="button"
                          data-rel-arrow-toggle={r.id}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            cycleArrowMode(r);
                          }}
                          title={t('canvas.annotation.cycleArrowTitle')}
                          className="rounded-full p-0.5 opacity-80 transition hover:bg-slate-500/15 hover:opacity-100"
                        >
                          {r.arrowMode === 'both' ? (
                            <ArrowLeftRight className="h-2.5 w-2.5" />
                          ) : r.arrowMode === 'none' ? (
                            <Minus className="h-2.5 w-2.5" />
                          ) : (
                            <ArrowRight className="h-2.5 w-2.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          data-rel-dash-toggle={r.id}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateRelationship(r.id, { dashed: !r.dashed });
                          }}
                          title={
                            r.dashed
                              ? t('canvas.annotation.switchSolidTitle')
                              : t('canvas.annotation.switchDashedTitle')
                          }
                          className="rounded-full px-1 text-[9.5px] font-bold opacity-80 transition hover:bg-slate-500/15 hover:opacity-100"
                        >
                          {r.dashed ? t('canvas.annotation.dashedShort') : t('canvas.annotation.solidShort')}
                        </button>
                        <button
                          type="button"
                          data-rel-border-toggle={r.id}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateRelationship(r.id, { showBorder: !r.showBorder });
                          }}
                          title={
                            r.showBorder
                              ? t('canvas.annotation.hideBorderTitle')
                              : t('canvas.annotation.showBorderTitle')
                          }
                          className={`rounded-full px-1 text-[9.5px] font-bold transition hover:bg-slate-500/15 hover:opacity-100 ${
                            r.showBorder ? 'opacity-100 underline' : 'opacity-75'
                          }`}
                        >
                          {r.showBorder
                            ? t('canvas.annotation.borderOnShort')
                            : t('canvas.annotation.borderOffShort')}
                        </button>
                      </>
                    )}

                    {isSelectedRel && r.hasCustomCurve && (
                      <button
                        type="button"
                        data-rel-reset={r.id}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onResetRelationshipCurve?.(r.id);
                        }}
                        title={t('canvas.annotation.resetCurveTitle')}
                        className="rounded-full p-0.5 opacity-80 transition hover:bg-slate-500/15 hover:opacity-100"
                      >
                        <RotateCcw className="h-2.5 w-2.5" />
                      </button>
                    )}

                    {isSelectedRel && (
                      <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (selectedRelationshipId === r.id) onSelectRelationship?.(null);
                          onRemoveRelationship(r.id);
                        }}
                        title={t('canvas.annotation.deleteRelationshipTitle')}
                        className="rounded-full p-0.5 opacity-60 transition hover:bg-rose-500/15 hover:text-rose-500 hover:opacity-100"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </>
    );
  }
);

AnnotationsLayer.displayName = 'AnnotationsLayer';
