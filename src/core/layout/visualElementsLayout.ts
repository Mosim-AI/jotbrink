import { t } from '../../i18n/messages';
import type { MindMapTheme } from '../themes';
import type { ControlPointOffset, LayoutNode, LayoutResult, Sheet } from '../types';

export interface BoundaryBox {
  id: string;
  topicId: string;
  title?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  strokeColor: string;
  fillColor: string;
  dashed: boolean;
}

export interface SummaryGeometry {
  id: string;
  parentTopicId: string;
  title: string;
  side: 'left' | 'right';
  bracePath: string;
  labelX: number;
  labelY: number;
  color: string;
}

export interface RelationshipGeometry {
  id: string;
  sourceTopicId: string;
  targetTopicId: string;
  title?: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  cp1x: number;
  cp1y: number;
  cp2x: number;
  cp2y: number;
  hasCustomCurve: boolean;
  path: string;
  midX: number;
  midY: number;
  arrowPoints: string;
  startArrowPoints: string;
  arrowMode: 'end' | 'both' | 'none';
  color: string;
  dashed: boolean;
  showBorder: boolean;
}

/**
 * MindNode 風格單一中央控點換算：
 * 給定起終點 (x1, y1)、(x2, y2) 與曲線中點目標座標 (midX, midY)，
 * 精確反推出三次貝茲曲線的對稱控制點偏移量（讓曲線 t=0.5 精準穿過游標，且 100% 相容既有 .xmind / SVG 結構）。
 */
export function computeMidpointToCubicOffsets(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  midX: number,
  midY: number
): { cp1Offset: ControlPointOffset; cp2Offset: ControlPointOffset } {
  const qx = 2 * midX - (x1 + x2) / 2;
  const qy = 2 * midY - (y1 + y2) / 2;
  return {
    cp1Offset: {
      dx: Math.round(((2 / 3) * (qx - x1)) * 10) / 10,
      dy: Math.round(((2 / 3) * (qy - y1)) * 10) / 10,
    },
    cp2Offset: {
      dx: Math.round(((2 / 3) * (qx - x2)) * 10) / 10,
      dy: Math.round(((2 / 3) * (qy - y2)) * 10) / 10,
    },
  };
}

/**
 * 計算節點邊框上朝向目標點 (targetX, targetY) 的最佳連線錨點。
 */
export function computeNodeEdgeAnchor(
  node: Pick<LayoutNode, 'x' | 'y' | 'width' | 'height'>,
  targetX: number,
  targetY: number
): { x: number; y: number } {
  const cx = node.x + node.width / 2;
  const cy = node.y + node.height / 2;
  const dx = targetX - cx;
  const dy = targetY - cy;
  if (Math.abs(dy) > Math.abs(dx) * 0.65) {
    return { x: cx, y: dy > 0 ? node.y + node.height : node.y };
  }
  return { x: dx > 0 ? node.x + node.width : node.x, y: cy };
}

export function computeDefaultRelationshipControlOffsets(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): { cp1Offset: ControlPointOffset; cp2Offset: ControlPointOffset } {
  const chordX = x2 - x1;
  const chordY = y2 - y1;
  const dist = Math.hypot(chordX, chordY) || 1;
  const bow = Math.min(110, Math.max(44, dist * 0.24));
  const nx = -chordY / dist;
  const ny = chordX / dist;
  const flip = ny > 0.35 ? -1 : 1;

  return {
    cp1Offset: {
      dx: chordX * 0.28 + nx * bow * flip,
      dy: chordY * 0.28 + ny * bow * flip,
    },
    cp2Offset: {
      dx: -chordX * 0.28 + nx * bow * flip,
      dy: -chordY * 0.28 + ny * bow * flip,
    },
  };
}

export function buildCubicRelationshipGeometry(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  cp1Offset: ControlPointOffset,
  cp2Offset: ControlPointOffset
): {
  cp1x: number;
  cp1y: number;
  cp2x: number;
  cp2y: number;
  path: string;
  midX: number;
  midY: number;
  arrowPoints: string;
  startArrowPoints: string;
} {
  const cp1x = x1 + cp1Offset.dx;
  const cp1y = y1 + cp1Offset.dy;
  const cp2x = x2 + cp2Offset.dx;
  const cp2y = y2 + cp2Offset.dy;

  const path = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;

  // Exact midpoint at t = 0.5 on Cubic Bezier
  const midX = 0.125 * x1 + 0.375 * cp1x + 0.375 * cp2x + 0.125 * x2;
  const midY = 0.125 * y1 + 0.375 * cp1y + 0.375 * cp2y + 0.125 * y2;

  const buildArrowAt = (tipX: number, tipY: number, fromX: number, fromY: number): string => {
    const tanX = tipX - fromX;
    const tanY = tipY - fromY;
    const angle = Math.atan2(tanY, tanX);
    const arrowLen = 10;
    const spread = Math.PI / 6.5;
    const ax1 = tipX - arrowLen * Math.cos(angle - spread);
    const ay1 = tipY - arrowLen * Math.sin(angle - spread);
    const ax2 = tipX - arrowLen * Math.cos(angle + spread);
    const ay2 = tipY - arrowLen * Math.sin(angle + spread);
    return `${tipX.toFixed(1)},${tipY.toFixed(1)} ${ax1.toFixed(1)},${ay1.toFixed(1)} ${ax2.toFixed(1)},${ay2.toFixed(1)}`;
  };

  // End arrow tangent at t = 1: P3 - P2 (fallback P3 - P1, P3 - P0)
  const endFrom =
    Math.hypot(x2 - cp2x, y2 - cp2y) >= 1
      ? { x: cp2x, y: cp2y }
      : Math.hypot(x2 - cp1x, y2 - cp1y) >= 1
        ? { x: cp1x, y: cp1y }
        : { x: x1, y: y1 };
  const arrowPoints = buildArrowAt(x2, y2, endFrom.x, endFrom.y);

  // Start arrow tangent at t = 0: P0 - P1 (fallback P0 - P2, P0 - P3)
  const startFrom =
    Math.hypot(x1 - cp1x, y1 - cp1y) >= 1
      ? { x: cp1x, y: cp1y }
      : Math.hypot(x1 - cp2x, y1 - cp2y) >= 1
        ? { x: cp2x, y: cp2y }
        : { x: x2, y: y2 };
  const startArrowPoints = buildArrowAt(x1, y1, startFrom.x, startFrom.y);

  return { cp1x, cp1y, cp2x, cp2y, path, midX, midY, arrowPoints, startArrowPoints };
}

function collectVisibleSubtreeNodes(
  sheet: Sheet,
  layout: LayoutResult,
  rootId: string
): LayoutNode[] {
  const result: LayoutNode[] = [];
  const stack = [rootId];
  const seen = new Set<string>();
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const lNode = layout.nodes[id];
    if (!lNode) continue;
    result.push(lNode);
    const topic = sheet.topics[id];
    if (!topic || topic.collapsed) continue;
    for (const cid of topic.childrenIds) {
      stack.push(cid);
    }
  }
  return result;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(99, 102, 241, ${alpha})`;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return `rgba(99, 102, 241, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function computeBoundariesLayout(
  sheet: Sheet,
  layout: LayoutResult,
  theme: MindMapTheme
): BoundaryBox[] {
  const items = sheet.boundaries ?? [];
  const boxes: BoundaryBox[] = [];

  for (const item of items) {
    const nodes = collectVisibleSubtreeNodes(sheet, layout, item.topicId);
    if (nodes.length === 0) continue;

    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    let colorIdx = 0;

    for (const n of nodes) {
      if (n.x < minX) minX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.x + n.width > maxX) maxX = n.x + n.width;
      if (n.y + n.height > maxY) maxY = n.y + n.height;
      if (n.id === item.topicId && n.branchColorIndex >= 0) {
        colorIdx = n.branchColorIndex;
      }
    }

    const baseColor =
      item.strokeColor || theme.branchColors[colorIdx % theme.branchColors.length] || '#6366F1';
    const padX = 16;
    const padTop = item.title ? 28 : 14;
    const padBottom = 14;

    boxes.push({
      id: item.id,
      topicId: item.topicId,
      title: item.title,
      x: minX - padX,
      y: minY - padTop,
      width: maxX - minX + padX * 2,
      height: maxY - minY + padTop + padBottom,
      strokeColor: baseColor,
      fillColor: item.fillColor || hexToRgba(baseColor, theme.isDark ? 0.12 : 0.07),
      dashed: item.dashed ?? true,
    });
  }

  return boxes;
}

/**
 * 產生 XMind 風格花括號 SVG 路徑（方向朝左或朝右）。
 */
function buildCurlyBracePath(
  edgeX: number,
  topY: number,
  bottomY: number,
  side: 'left' | 'right'
): { path: string; tipX: number; tipY: number } {
  const dir = side === 'right' ? 1 : -1;
  const h = Math.max(24, bottomY - topY);
  const midY = (topY + bottomY) / 2;
  const braceDepth = 18;
  const halfDepth = braceDepth / 2;
  const r = Math.min(10, h / 4);

  const startX = edgeX;
  const midX = edgeX + dir * halfDepth;
  const tipX = edgeX + dir * braceDepth;

  const path = [
    `M ${startX.toFixed(1)} ${topY.toFixed(1)}`,
    `Q ${midX.toFixed(1)} ${topY.toFixed(1)}, ${midX.toFixed(1)} ${(topY + r).toFixed(1)}`,
    `L ${midX.toFixed(1)} ${(midY - r).toFixed(1)}`,
    `Q ${midX.toFixed(1)} ${midY.toFixed(1)}, ${tipX.toFixed(1)} ${midY.toFixed(1)}`,
    `Q ${midX.toFixed(1)} ${midY.toFixed(1)}, ${midX.toFixed(1)} ${(midY + r).toFixed(1)}`,
    `L ${midX.toFixed(1)} ${(bottomY - r).toFixed(1)}`,
    `Q ${midX.toFixed(1)} ${bottomY.toFixed(1)}, ${startX.toFixed(1)} ${bottomY.toFixed(1)}`,
  ].join(' ');

  return { path, tipX, tipY: midY };
}

export function computeSummariesLayout(
  sheet: Sheet,
  layout: LayoutResult,
  theme: MindMapTheme
): SummaryGeometry[] {
  const items = sheet.summaries ?? [];
  const results: SummaryGeometry[] = [];

  for (const item of items) {
    const parent = sheet.topics[item.parentTopicId];
    if (!parent || parent.collapsed) continue;

    const [rawStart, rawEnd] = item.range;
    const start = Math.max(0, Math.min(rawStart, rawEnd));
    const end = Math.min(parent.childrenIds.length - 1, Math.max(rawStart, rawEnd));
    if (start > end || parent.childrenIds.length === 0) continue;

    const targetIds = parent.childrenIds.slice(start, end + 1);
    const nodes: LayoutNode[] = [];
    for (const tid of targetIds) {
      nodes.push(...collectVisibleSubtreeNodes(sheet, layout, tid));
    }
    if (nodes.length === 0) continue;

    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const n of nodes) {
      if (n.x < minX) minX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.x + n.width > maxX) maxX = n.x + n.width;
      if (n.y + n.height > maxY) maxY = n.y + n.height;
    }

    const firstLayout = layout.nodes[targetIds[0]];
    const side: 'left' | 'right' = firstLayout?.side === 'left' ? 'left' : 'right';
    const colorIdx = firstLayout && firstLayout.branchColorIndex >= 0 ? firstLayout.branchColorIndex : 0;
    const color = item.color || theme.branchColors[colorIdx % theme.branchColors.length] || '#6366F1';

    const gap = 14;
    const edgeX = side === 'right' ? maxX + gap : minX - gap;
    const { path, tipX, tipY } = buildCurlyBracePath(edgeX, minY + 4, maxY - 4, side);

    results.push({
      id: item.id,
      parentTopicId: item.parentTopicId,
      title: item.title || t('annotation.summary'),
      side,
      bracePath: path,
      labelX: side === 'right' ? tipX + 10 : tipX - 10,
      labelY: tipY,
      color,
    });
  }

  return results;
}

export function computeRelationshipsLayout(
  sheet: Sheet,
  layout: LayoutResult,
  theme: MindMapTheme
): RelationshipGeometry[] {
  const items = sheet.relationships ?? [];
  const results: RelationshipGeometry[] = [];

  for (const item of items) {
    const src = layout.nodes[item.sourceTopicId];
    const tgt = layout.nodes[item.targetTopicId];
    if (!src || !tgt || item.sourceTopicId === item.targetTopicId) continue;

    const sx = src.x + src.width / 2;
    const sy = src.y + src.height / 2;
    const tx = tgt.x + tgt.width / 2;
    const ty = tgt.y + tgt.height / 2;

    const dx = tx - sx;
    const dy = ty - sy;

    // Choose clean anchor on top/bottom or left/right perimeter
    let x1 = sx;
    let y1 = sy;
    let x2 = tx;
    let y2 = ty;

    if (Math.abs(dy) > Math.abs(dx) * 0.65) {
      y1 = dy > 0 ? src.y + src.height : src.y;
      y2 = dy > 0 ? tgt.y : tgt.y + tgt.height;
    } else {
      x1 = dx > 0 ? src.x + src.width : src.x;
      x2 = dx > 0 ? tgt.x : tgt.x + tgt.width;
    }

    const defaults = computeDefaultRelationshipControlOffsets(x1, y1, x2, y2);
    const cp1Offset = item.cp1Offset ?? defaults.cp1Offset;
    const cp2Offset = item.cp2Offset ?? defaults.cp2Offset;
    const hasCustomCurve = Boolean(item.cp1Offset || item.cp2Offset);

    const geom = buildCubicRelationshipGeometry(x1, y1, x2, y2, cp1Offset, cp2Offset);
    const color = item.color || (theme.isDark ? '#F59E0B' : '#EC4899');

    results.push({
      id: item.id,
      sourceTopicId: item.sourceTopicId,
      targetTopicId: item.targetTopicId,
      title: item.title,
      x1,
      y1,
      x2,
      y2,
      cp1x: geom.cp1x,
      cp1y: geom.cp1y,
      cp2x: geom.cp2x,
      cp2y: geom.cp2y,
      hasCustomCurve,
      path: geom.path,
      midX: geom.midX,
      midY: geom.midY,
      arrowPoints: geom.arrowPoints,
      startArrowPoints: geom.startArrowPoints,
      arrowMode: item.arrowMode ?? 'end',
      color,
      dashed: item.dashed ?? true,
      showBorder: item.showBorder ?? false,
    });
  }

  return results;
}
