import type { LayoutEdge, LayoutNode, LayoutResult } from '../types';

export interface WorldRect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface CulledLayoutResult {
  visibleNodes: LayoutNode[];
  visibleEdges: LayoutEdge[];
  totalNodeCount: number;
  visibleNodeCount: number;
  isVirtualized: boolean;
}

/** 節點總數超過此門檻時自動啟用視口虛擬化裁剪（維持千點 60 FPS） */
export const VIRTUALIZATION_THRESHOLD = 80;

export function computeVisibleWorldRect(
  camera: { x: number; y: number; zoom: number },
  viewportSize: { width: number; height: number },
  overscanPx = 280
): WorldRect {
  const safeZoom = Math.max(0.1, camera.zoom);
  const padWorld = overscanPx / safeZoom;
  const minX = -camera.x / safeZoom - padWorld;
  const minY = -camera.y / safeZoom - padWorld;
  const maxX = (viewportSize.width - camera.x) / safeZoom + padWorld;
  const maxY = (viewportSize.height - camera.y) / safeZoom + padWorld;
  return { minX, minY, maxX, maxY };
}

function nodeIntersectsRect(node: LayoutNode, rect: WorldRect): boolean {
  return !(
    node.x + node.width < rect.minX ||
    node.x > rect.maxX ||
    node.y + node.height < rect.minY ||
    node.y > rect.maxY
  );
}

function edgeBoundsIntersectsRect(
  from: LayoutNode | undefined,
  to: LayoutNode | undefined,
  rect: WorldRect
): boolean {
  if (!from || !to) return false;
  const minX = Math.min(from.x, to.x);
  const minY = Math.min(from.y, to.y);
  const maxX = Math.max(from.x + from.width, to.x + to.width);
  const maxY = Math.max(from.y + from.height, to.y + to.height);
  return !(maxX < rect.minX || minX > rect.maxX || maxY < rect.minY || minY > rect.maxY);
}

/**
 * 空間視口虛擬化裁剪：僅渲染可見視口（含安全緩衝區）與固定釘選節點（選取／編輯／拖曳中）。
 */
export function cullLayoutForViewport(
  layout: LayoutResult,
  visibleRect: WorldRect,
  pinnedIds: Iterable<string | null | undefined>,
  threshold = VIRTUALIZATION_THRESHOLD
): CulledLayoutResult {
  const totalNodeCount = layout.nodeList.length;
  if (totalNodeCount <= threshold) {
    return {
      visibleNodes: layout.nodeList,
      visibleEdges: layout.edges,
      totalNodeCount,
      visibleNodeCount: totalNodeCount,
      isVirtualized: false,
    };
  }

  const pinned = new Set<string>();
  for (const id of pinnedIds) {
    if (id) pinned.add(id);
  }

  const visibleNodeIds = new Set<string>();
  const visibleNodes: LayoutNode[] = [];

  for (const node of layout.nodeList) {
    if (pinned.has(node.id) || nodeIntersectsRect(node, visibleRect)) {
      visibleNodeIds.add(node.id);
      visibleNodes.push(node);
    }
  }

  const visibleEdges: LayoutEdge[] = [];
  for (const edge of layout.edges) {
    if (
      visibleNodeIds.has(edge.fromId) ||
      visibleNodeIds.has(edge.toId) ||
      edgeBoundsIntersectsRect(layout.nodes[edge.fromId], layout.nodes[edge.toId], visibleRect)
    ) {
      visibleEdges.push(edge);
    }
  }

  return {
    visibleNodes,
    visibleEdges,
    totalNodeCount,
    visibleNodeCount: visibleNodes.length,
    isVirtualized: true,
  };
}
