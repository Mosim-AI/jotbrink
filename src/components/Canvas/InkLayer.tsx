import React, { useMemo } from 'react';
import { Copy, Lock, Pencil, RotateCcw, Trash2, Unlock } from 'lucide-react';
import {
  buildInkLayerSvgTransform,
  buildSmoothStrokeSvgPath,
  buildStrokeArrowHeadPaths,
  buildStrokeDashArray,
  computeInkLayerLocalBounds,
  computeInkLayerWorldBounds,
  getEllipseGeometryFromPoints,
  getLegacyInkLayerName,
  getRectGeometryFromPoints,
  inkLayerLocalToWorld,
} from '../../core/inkStrokes';
import type { InkLayerItem, StrokeItem } from '../../core/types';
import { useI18n } from '../../i18n';
import { usePresenceStore } from '../../store/usePresenceStore';

export interface InkLayerTransformOverride {
  layerId: string;
  x: number;
  y: number;
  rotation: number;
  isRotating?: boolean;
}

interface InkLayerProps {
  workbookId: string;
  sheetId: string;
  layers: InkLayerItem[];
  activeEditingLayerId: string | null;
  activeDraftStroke: StrokeItem | null;
  hoveredEraseStrokeId: string | null;
  selectedLayerId: string | null;
  transformOverride: InkLayerTransformOverride | null;
  visible: boolean;
  isDark: boolean;
  isDrawingMode: boolean;
  zoom: number;
  onStartLayerMove?: (layerId: string, e: React.MouseEvent) => void;
  onStartLayerRotate?: (layerId: string, e: React.MouseEvent) => void;
  onDoubleClickLayer?: (layerId: string) => void;
  onResetLayerRotation?: (layerId: string) => void;
  onToggleLockLayer?: (layerId: string) => void;
  onDuplicateLayer?: (layerId: string) => void;
  onDeleteLayer?: (layerId: string) => void;
}

function renderStrokeElement(
  st: Pick<
    StrokeItem,
    'id' | 'tool' | 'color' | 'width' | 'opacity' | 'points' | 'dashed' | 'arrowMode' | 'fillOpacity'
  >,
  options: {
    isEraseHover?: boolean;
    blendMode: 'screen' | 'multiply';
    dataAttrKey?: 'committed' | 'remote' | 'draft';
    isInteractive?: boolean;
  }
) {
  const { isEraseHover = false, blendMode, dataAttrKey = 'committed', isInteractive = false } = options;
  const dash = isEraseHover ? '6 6' : buildStrokeDashArray(st);
  const strokeOpacity = isEraseHover ? Math.max(0.18, st.opacity * 0.35) : st.opacity;
  const fillColor = (st.fillOpacity ?? 0) > 0 ? st.color : 'none';
  const fillOp = (st.fillOpacity ?? 0) > 0 ? Math.min(0.6, st.fillOpacity ?? 0) : undefined;
  const extraDataProps =
    dataAttrKey === 'committed'
      ? { 'data-stroke-id': st.id, 'data-stroke-tool': st.tool }
      : dataAttrKey === 'remote'
        ? { 'data-live-remote-stroke': st.id }
        : { 'data-active-draft-stroke': 'true' };

  const style: React.CSSProperties = {
    mixBlendMode: st.tool === 'highlighter' ? blendMode : undefined,
    transition: dataAttrKey === 'committed' ? 'stroke-opacity 120ms ease' : undefined,
  };

  if (st.tool === 'rect') {
    const rect = getRectGeometryFromPoints(st.points);
    if (!rect) return null;
    return (
      <g key={st.id} {...extraDataProps}>
        <rect
          x={rect.x}
          y={rect.y}
          width={rect.width}
          height={rect.height}
          rx={6}
          fill={fillColor}
          fillOpacity={fillOp}
          stroke={st.color}
          strokeWidth={st.width}
          strokeOpacity={strokeOpacity}
          strokeDasharray={dash}
          strokeLinejoin="round"
          style={style}
        />
        {isInteractive && (
          <rect
            x={rect.x}
            y={rect.y}
            width={rect.width}
            height={rect.height}
            rx={6}
            fill={fillColor === 'none' ? 'none' : 'transparent'}
            stroke="transparent"
            strokeWidth={Math.max(18, st.width + 12)}
            style={{ pointerEvents: fillColor === 'none' ? 'stroke' : 'all' }}
          />
        )}
      </g>
    );
  }

  if (st.tool === 'circle') {
    const ell = getEllipseGeometryFromPoints(st.points);
    if (!ell) return null;
    return (
      <g key={st.id} {...extraDataProps}>
        <ellipse
          cx={ell.cx}
          cy={ell.cy}
          rx={ell.rx}
          ry={ell.ry}
          fill={fillColor}
          fillOpacity={fillOp}
          stroke={st.color}
          strokeWidth={st.width}
          strokeOpacity={strokeOpacity}
          strokeDasharray={dash}
          style={style}
        />
        {isInteractive && (
          <ellipse
            cx={ell.cx}
            cy={ell.cy}
            rx={ell.rx}
            ry={ell.ry}
            fill={fillColor === 'none' ? 'none' : 'transparent'}
            stroke="transparent"
            strokeWidth={Math.max(18, st.width + 12)}
            style={{ pointerEvents: fillColor === 'none' ? 'stroke' : 'all' }}
          />
        )}
      </g>
    );
  }

  const d =
    st.tool === 'line' && st.points.length >= 2
      ? `M ${st.points[0].x.toFixed(1)} ${st.points[0].y.toFixed(1)} L ${st.points[st.points.length - 1].x.toFixed(1)} ${st.points[st.points.length - 1].y.toFixed(1)}`
      : buildSmoothStrokeSvgPath(st.points);
  if (!d) return null;

  const arrowPaths = buildStrokeArrowHeadPaths(st);

  return (
    <g key={st.id} {...extraDataProps}>
      <path
        d={d}
        fill="none"
        stroke={st.color}
        strokeWidth={st.width}
        strokeOpacity={strokeOpacity}
        strokeDasharray={dash}
        strokeLinecap="round"
        strokeLinejoin="round"
        style={style}
      />
      {arrowPaths.map((ad, idx) => (
        <path
          key={`${st.id}-arrow-${idx}`}
          d={ad}
          fill="none"
          stroke={st.color}
          strokeWidth={st.width}
          strokeOpacity={strokeOpacity}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
      {isInteractive && (
        <path
          d={d}
          fill="none"
          stroke="transparent"
          strokeWidth={Math.max(18, st.width + 12)}
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ pointerEvents: 'stroke' }}
        />
      )}
    </g>
  );
}

/**
 * PureRef 風格世界座標塗鴉圖層（Phase 11.1）：
 * - 每次塗鴉退出後自動打包為單一獨立圖層（支援移動、按住 Ctrl 自由旋轉、雙擊重新編輯）
 * - 支援自由畫筆、直線、圓圈、方格、虛線、單／雙向箭頭、任意透明度與可選淡填底
 * - 預留 groupId 供後續階段多圖層群組擴充
 */
export const InkLayer: React.FC<InkLayerProps> = React.memo(
  ({
    workbookId,
    sheetId,
    layers,
    activeEditingLayerId,
    activeDraftStroke,
    hoveredEraseStrokeId,
    selectedLayerId,
    transformOverride,
    visible,
    isDark,
    isDrawingMode,
    zoom,
    onStartLayerMove,
    onStartLayerRotate,
    onDoubleClickLayer,
    onResetLayerRotation,
    onToggleLockLayer,
    onDuplicateLayer,
    onDeleteLayer,
  }) => {
    const { t, locale } = useI18n();
    const liveStrokesMap = usePresenceStore((s) => s.liveStrokes);

    const remoteLiveStrokes = useMemo(
      () =>
        Object.values(liveStrokesMap).filter(
          (d) => d.workbookId === workbookId && (!d.sheetId || d.sheetId === sheetId)
        ),
      [liveStrokesMap, workbookId, sheetId]
    );

    if (!visible) return null;
    if (layers.length === 0 && !activeDraftStroke && remoteLiveStrokes.length === 0) {
      return null;
    }

    const blendMode = isDark ? 'screen' : 'multiply';
    const invScale = 1 / Math.max(0.35, Math.min(2.5, zoom));

    const effectiveLayers = layers.map((layer) => {
      if (transformOverride && transformOverride.layerId === layer.id) {
        return {
          ...layer,
          x: transformOverride.x,
          y: transformOverride.y,
          rotation: transformOverride.rotation,
        };
      }
      return layer;
    });

    const selectedLayer = !isDrawingMode && selectedLayerId
      ? effectiveLayers.find((l) => l.id === selectedLayerId && l.visible !== false) ?? null
      : null;
    const selectedLocalBounds = selectedLayer ? computeInkLayerLocalBounds(selectedLayer) : null;
    const selectedWorldBounds = selectedLayer ? computeInkLayerWorldBounds(selectedLayer) : null;
    const selectedTransform = selectedLayer
      ? buildInkLayerSvgTransform(selectedLayer, selectedLocalBounds)
      : undefined;

    const editingLayerForDraft =
      activeEditingLayerId && activeDraftStroke
        ? effectiveLayers.find((l) => l.id === activeEditingLayerId) ?? null
        : null;
    const editingLayerDraftTransform = editingLayerForDraft
      ? buildInkLayerSvgTransform(editingLayerForDraft)
      : undefined;

    const isRotatingSelected =
      Boolean(transformOverride?.isRotating) && transformOverride?.layerId === selectedLayer?.id;
    const rotateAngleLabel = selectedLayer ? `${Math.round(selectedLayer.rotation)}°` : '0°';

    // World position of selected layer's visual center for angle pill during rotation
    const selectedCenterWorld =
      selectedLayer && selectedLocalBounds
        ? inkLayerLocalToWorld(
            selectedLocalBounds.cx,
            selectedLocalBounds.cy,
            selectedLayer,
            selectedLocalBounds
          )
        : null;

    return (
      <>
        {/* 1. Persistent Ink Layers + Active Draft + Remote Live Strokes */}
        <svg
          data-ink-layer
          className="pointer-events-none absolute left-0 top-0 overflow-visible"
          width="1"
          height="1"
          style={{ zIndex: 34 }}
        >
          {effectiveLayers.map((layer) => {
            if (layer.visible === false || layer.strokes.length === 0) return null;
            const localBounds = computeInkLayerLocalBounds(layer);
            const transform = buildInkLayerSvgTransform(layer, localBounds);
            const isSelected = !isDrawingMode && selectedLayerId === layer.id;
            const isBeingEdited = isDrawingMode && activeEditingLayerId === layer.id;
            const isLocked = Boolean(layer.locked);
            const canInteract = !isDrawingMode && !isLocked;

            return (
              <g
                key={layer.id}
                data-ink-layer-id={layer.id}
                data-ink-layer-selected={isSelected ? 'true' : undefined}
                data-ink-layer-editing={isBeingEdited ? 'true' : undefined}
                data-ink-layer-locked={isLocked ? 'true' : undefined}
                transform={transform}
                className={canInteract ? 'cursor-move' : undefined}
                onMouseDown={
                  canInteract
                    ? (e) => {
                        if (e.button !== 0) return;
                        e.stopPropagation();
                        if (e.ctrlKey || e.metaKey) {
                          onStartLayerRotate?.(layer.id, e);
                        } else {
                          onStartLayerMove?.(layer.id, e);
                        }
                      }
                    : undefined
                }
                onDoubleClick={
                  canInteract
                    ? (e) => {
                        e.stopPropagation();
                        onDoubleClickLayer?.(layer.id);
                      }
                    : undefined
                }
              >
                {layer.strokes.map((st) =>
                  renderStrokeElement(st, {
                    isEraseHover: hoveredEraseStrokeId === st.id,
                    blendMode,
                    dataAttrKey: 'committed',
                    isInteractive: canInteract,
                  })
                )}
              </g>
            );
          })}

          {/* 2. Remote Collaborators' Live In-Progress Strokes */}
          {remoteLiveStrokes.map((draft) =>
            renderStrokeElement(
              {
                id: draft.strokeId,
                tool: draft.tool,
                color: draft.color,
                width: draft.width,
                opacity: draft.opacity,
                points: draft.points,
                dashed: draft.dashed,
                arrowMode: draft.arrowMode,
                fillOpacity: draft.fillOpacity,
              },
              { blendMode, dataAttrKey: 'remote' }
            )
          )}

          {/* 3. Local Active Drawing Stroke */}
          {activeDraftStroke && activeDraftStroke.points.length > 0 && (
            <g transform={editingLayerDraftTransform}>
              {renderStrokeElement(activeDraftStroke, {
                blendMode,
                dataAttrKey: 'draft',
              })}
            </g>
          )}
        </svg>

        {/* 2. Selected Ink Layer Selection Frame & Rotation Handle (only outside drawing mode) */}
        {selectedLayer && selectedLocalBounds && (
          <>
            <svg
              data-ink-selection-overlay={selectedLayer.id}
              className="pointer-events-none absolute left-0 top-0 overflow-visible"
              width="1"
              height="1"
              style={{ zIndex: 35 }}
            >
              <g transform={selectedTransform}>
                <rect
                  x={selectedLocalBounds.minX - 6}
                  y={selectedLocalBounds.minY - 6}
                  width={selectedLocalBounds.width + 12}
                  height={selectedLocalBounds.height + 12}
                  rx={6}
                  fill="none"
                  stroke={selectedLayer.locked ? '#F59E0B' : '#6366F1'}
                  strokeWidth={1.5 * invScale}
                  strokeDasharray={`${5 * invScale} ${4 * invScale}`}
                />
                {/* Corner markers */}
                {[
                  [selectedLocalBounds.minX - 6, selectedLocalBounds.minY - 6],
                  [selectedLocalBounds.maxX + 6, selectedLocalBounds.minY - 6],
                  [selectedLocalBounds.maxX + 6, selectedLocalBounds.maxY + 6],
                  [selectedLocalBounds.minX - 6, selectedLocalBounds.maxY + 6],
                ].map(([cx, cy], idx) => (
                  <circle
                    key={`corner-${idx}`}
                    cx={cx}
                    cy={cy}
                    r={3.2 * invScale}
                    fill="#FFFFFF"
                    stroke={selectedLayer.locked ? '#F59E0B' : '#6366F1'}
                    strokeWidth={1.5 * invScale}
                  />
                ))}
                {/* Top Rotation Stem & Draggable Handle (hidden when locked) */}
                {!selectedLayer.locked && (
                  <>
                    <line
                      x1={selectedLocalBounds.cx}
                      y1={selectedLocalBounds.minY - 6}
                      x2={selectedLocalBounds.cx}
                      y2={selectedLocalBounds.minY - 6 - 22 * invScale}
                      stroke="#6366F1"
                      strokeWidth={1.5 * invScale}
                    />
                    <circle
                      data-ink-rotate-handle={selectedLayer.id}
                      cx={selectedLocalBounds.cx}
                      cy={selectedLocalBounds.minY - 6 - 22 * invScale}
                      r={7 * invScale}
                      fill="#6366F1"
                      stroke="#FFFFFF"
                      strokeWidth={2 * invScale}
                      style={{ pointerEvents: 'all', cursor: 'grab' }}
                      onMouseDown={(e) => {
                        if (e.button !== 0) return;
                        e.stopPropagation();
                        onStartLayerRotate?.(selectedLayer.id, e);
                      }}
                    />
                  </>
                )}
              </g>
            </svg>

            {/* Live Rotation Degree Bubble */}
            {isRotatingSelected && selectedCenterWorld && (
              <div
                data-ink-rotation-badge
                className="pointer-events-none absolute rounded-full bg-indigo-600 px-2.5 py-1 font-mono text-xs font-bold text-white shadow-lg"
                style={{
                  left: selectedCenterWorld.x,
                  top: selectedCenterWorld.y,
                  transform: `translate(-50%, -50%) scale(${invScale})`,
                  zIndex: 39,
                }}
              >
                {rotateAngleLabel}
              </div>
            )}

            {/* Floating Upright Action Pill above Selected Ink Layer */}
            {selectedWorldBounds && !isRotatingSelected && (
              <div
                data-ink-layer-actionbar={selectedLayer.id}
                onMouseDown={(e) => e.stopPropagation()}
                className={`absolute flex items-center gap-1 rounded-xl border px-2 py-1 shadow-xl backdrop-blur-md ${
                  isDark
                    ? 'border-slate-700/90 bg-slate-900/95 text-slate-100'
                    : 'border-slate-200/90 bg-white/95 text-slate-800'
                }`}
                style={{
                  left: (selectedWorldBounds.minX + selectedWorldBounds.maxX) / 2,
                  top: selectedWorldBounds.minY - 14 * invScale,
                  transform: `translate(-50%, -100%) scale(${invScale})`,
                  transformOrigin: 'bottom center',
                  zIndex: 38,
                }}
              >
                <span
                  className={`whitespace-nowrap px-1 text-[10px] font-bold ${
                    selectedLayer.locked ? 'text-amber-500' : 'text-indigo-500'
                  }`}
                >
                  {selectedLayer.locked ? '🔒 ' : ''}
                  {selectedLayer.name || getLegacyInkLayerName(locale)} ({selectedLayer.strokes.length})
                </span>
                <span className="h-3.5 w-px bg-slate-400/25" />
                {selectedLayer.locked ? (
                  <button
                    type="button"
                    data-ink-layer-lock-btn
                    onClick={() => onToggleLockLayer?.(selectedLayer.id)}
                    title={t('canvas.inkLayer.unlockTitle')}
                    className="flex items-center gap-1 whitespace-nowrap rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-500 transition hover:bg-amber-500/25"
                  >
                    <Unlock className="h-3 w-3" />
                    <span>{t('canvas.inkLayer.unlock')}</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      data-ink-layer-edit-btn
                      onClick={() => onDoubleClickLayer?.(selectedLayer.id)}
                      title={t('canvas.inkLayer.editTitle')}
                      className="flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-semibold transition hover:bg-indigo-500/15 hover:text-indigo-500"
                    >
                      <Pencil className="h-3 w-3" />
                      <span>{t('common.edit')}</span>
                    </button>
                    {Math.abs(selectedLayer.rotation) > 0.5 && (
                      <button
                        type="button"
                        data-ink-layer-reset-rot-btn
                        onClick={() => onResetLayerRotation?.(selectedLayer.id)}
                        title={t('canvas.inkLayer.resetRotationTitle', { angle: rotateAngleLabel })}
                        className="flex items-center gap-0.5 whitespace-nowrap rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold transition hover:bg-amber-500/15 hover:text-amber-500"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>{rotateAngleLabel}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      data-ink-layer-lock-btn
                      onClick={() => onToggleLockLayer?.(selectedLayer.id)}
                      title={t('canvas.inkLayer.lockTitle')}
                      className="rounded-md p-1 transition hover:bg-amber-500/15 hover:text-amber-500"
                    >
                      <Lock className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      data-ink-layer-dup-btn
                      onClick={() => onDuplicateLayer?.(selectedLayer.id)}
                      title={t('canvas.inkLayer.duplicateTitle')}
                      className="rounded-md p-1 transition hover:bg-slate-500/15"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      data-ink-layer-del-btn
                      onClick={() => onDeleteLayer?.(selectedLayer.id)}
                      title={t('canvas.inkLayer.deleteTitle')}
                      className="rounded-md p-1 text-rose-500 transition hover:bg-rose-500/15"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                    <span className="hidden whitespace-nowrap pl-1 text-[9px] opacity-55 sm:inline">
                      {t('canvas.inkLayer.dragRotateHint')}
                    </span>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </>
    );
  }
);

InkLayer.displayName = 'InkLayer';
