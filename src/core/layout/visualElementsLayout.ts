import { t } from '../../i18n/messages';
import type { MindMapTheme } from '../themes';
import type {
  ControlPointOffset,
  LayoutNode,
  LayoutResult,
  RelationshipAnchorSide,
  Sheet,
} from '../types';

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
  sourceAnchor: RelationshipAnchorSide;
  targetAnchor: RelationshipAnchorSide;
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
 * 回傳節點指定側邊的中點錨點座標。
 */
export function getNodeSideAnchor(
  node: Pick<LayoutNode, 'x' | 'y' | 'width' | 'height'>,
  side: RelationshipAnchorSide
): { x: number; y: number } {
  const cx = node.x + node.width / 2;
  const cy = node.y + node.height / 2;
  if (side === 'top') return { x: cx, y: node.y };
  if (side === 'bottom') return { x: cx, y: node.y + node.height };
  if (side === 'left') return { x: node.x, y: cy };
  return { x: node.x + node.width, y: cy };
}

/**
 * MindNode 風格側邊吸附判定（幾何 Voronoi 區域）：
 * 無論寬扁標籤或高大推文卡片，皆依目標點朝向精準吸附至最自然的 top / bottom / left / right 側邊。
 */
export function computeNodeAnchorSide(
  node: Pick<LayoutNode, 'x' | 'y' | 'width' | 'height'>,
  targetX: number,
  targetY: number
): RelationshipAnchorSide {
  const cx = node.x + node.width / 2;
  const cy = node.y + node.height / 2;
  const halfW = Math.max(1, node.width / 2);
  const halfH = Math.max(1, node.height / 2);
  const dx = targetX - cx;
  const dy = targetY - cy;

  // Directly above/below horizontal footprint -> top/bottom
  if (Math.abs(dx) <= halfW && Math.abs(dy) > halfH) {
    return dy > 0 ? 'bottom' : 'top';
  }
  // Directly left/right of vertical footprint -> left/right
  if (Math.abs(dy) <= halfH && Math.abs(dx) > halfW) {
    return dx > 0 ? 'right' : 'left';
  }
  // Diagonal exterior quadrant -> closest box edge beyond the corner
  if (Math.abs(dx) > halfW && Math.abs(dy) > halfH) {
    const cornerDx = Math.abs(dx) - halfW;
    const cornerDy = Math.abs(dy) - halfH;
    if (cornerDy > cornerDx) {
      return dy > 0 ? 'bottom' : 'top';
    }
    return dx > 0 ? 'right' : 'left';
  }
  // Inside node box -> normalized ray to nearest edge
  if (Math.abs(dy) / halfH > Math.abs(dx) / halfW) {
    return dy >= 0 ? 'bottom' : 'top';
  }
  return dx >= 0 ? 'right' : 'left';
}

/**
 * 計算節點邊框上朝向目標點 (targetX, targetY) 的最佳連線錨點。
 */
export function computeNodeEdgeAnchor(
  node: Pick<LayoutNode, 'x' | 'y' | 'width' | 'height'>,
  targetX: number,
  targetY: number
): { x: number; y: number } {
  return getNodeSideAnchor(node, computeNodeAnchorSide(node, targetX, targetY));
}

/**
 * MindNode 動態吸附控點換算（B10）：
 * 拖動曲線中央控制點 (midX, midY) 時，即時依弧線張開方向（二次曲線頂點 Q）
 * 重新吸附起終兩端至最自然的側邊，同時保證曲線 t=0.5 精準通過 (midX, midY) 零跳動。
 */
export function computeDynamicMidpointRelationship(
  src: Pick<LayoutNode, 'x' | 'y' | 'width' | 'height'>,
  tgt: Pick<LayoutNode, 'x' | 'y' | 'width' | 'height'>,
  midX: number,
  midY: number
): {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  sourceAnchor: RelationshipAnchorSide;
  targetAnchor: RelationshipAnchorSide;
  cp1Offset: ControlPointOffset;
  cp2Offset: ControlPointOffset;
} {
  const sx = src.x + src.width / 2;
  const sy = src.y + src.height / 2;
  const tx = tgt.x + tgt.width / 2;
  const ty = tgt.y + tgt.height / 2;

  const qx = 2 * midX - (sx + tx) / 2;
  const qy = 2 * midY - (sy + ty) / 2;

  const sourceAnchor = computeNodeAnchorSide(src, qx, qy);
  const targetAnchor = computeNodeAnchorSide(tgt, qx, qy);
  const p1 = getNodeSideAnchor(src, sourceAnchor);
  const p2 = getNodeSideAnchor(tgt, targetAnchor);

  const { cp1Offset, cp2Offset } = computeMidpointToCubicOffsets(
    p1.x,
    p1.y,
    p2.x,
    p2.y,
    midX,
    midY
  );

  return {
    x1: p1.x,
    y1: p1.y,
    x2: p2.x,
    y2: p2.y,
    sourceAnchor,
    targetAnchor,
    cp1Offset,
    cp2Offset,
  };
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

    // B10: Resolve dynamic side anchors (explicit > curve direction > facing other node)
    const sourceAnchor: RelationshipAnchorSide =
      item.sourceAnchor ??
      (item.cp1Offset
        ? computeNodeAnchorSide(src, sx + item.cp1Offset.dx * 1.5, sy + item.cp1Offset.dy * 1.5)
        : computeNodeAnchorSide(src, tx, ty));
    const targetAnchor: RelationshipAnchorSide =
      item.targetAnchor ??
      (item.cp2Offset
        ? computeNodeAnchorSide(tgt, tx + item.cp2Offset.dx * 1.5, ty + item.cp2Offset.dy * 1.5)
        : computeNodeAnchorSide(tgt, sx, sy));

    const p1 = getNodeSideAnchor(src, sourceAnchor);
    const p2 = getNodeSideAnchor(tgt, targetAnchor);
    const x1 = p1.x;
    const y1 = p1.y;
    const x2 = p2.x;
    const y2 = p2.y;

    const defaults = computeDefaultRelationshipControlOffsets(x1, y1, x2, y2);
    const cp1Offset = item.cp1Offset ?? defaults.cp1Offset;
    const cp2Offset = item.cp2Offset ?? defaults.cp2Offset;
    const hasCustomCurve = Boolean(
      item.cp1Offset || item.cp2Offset || item.sourceAnchor || item.targetAnchor
    );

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
      sourceAnchor,
      targetAnchor,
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
