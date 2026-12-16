import { isDescendant } from '../treeOps';
import type { LayoutNode, LayoutResult, Sheet } from '../types';

export type ResolvedDropPlacement = 'before' | 'after' | 'child';

export interface ReorderIndicatorGeometry {
  x: number;
  y: number;
  width: number;
  dotSide: 'left' | 'right';
}

export interface ResolvedCanvasDropTarget {
  targetId: string;
  placement: ResolvedDropPlacement;
  sideHint?: 'left' | 'right';
  indicator?: ReorderIndicatorGeometry;
}

/**
 * Resolve placement when hovering directly over a topic card.
 * Uses generous top/bottom 32% strips for effortless MindNode-style sibling reordering,
 * while reserving the middle 36% for reparenting as a child.
 */
export function resolveNodeDropPlacement(
  isRoot: boolean,
  relX: number,
  relY: number
): { placement: ResolvedDropPlacement; sideHint?: 'left' | 'right' } {
  if (isRoot) {
    return { placement: 'child', sideHint: relX < 0.5 ? 'left' : 'right' };
  }
  if (relY < 0.32) return { placement: 'before' };
  if (relY > 0.68) return { placement: 'after' };
  return { placement: 'child' };
}

function getEffectiveMainSide(
  sheet: Sheet,
  topicId: string
): 'left' | 'right' {
  const topic = sheet.topics[topicId];
  if (sheet.structure === 'logic-left') {
    return topic?.logicSide ?? 'left';
  }
  if (sheet.structure === 'logic-right') {
    return topic?.logicSide ?? 'right';
  }
  return topic?.side === 'left' ? 'left' : 'right';
}

function getVisualSiblingGroup(
  sheet: Sheet,
  layout: LayoutResult,
  targetId: string
): LayoutNode[] {
  const target = sheet.topics[targetId];
  if (!target || !target.parentId) return [];
  const parent = sheet.topics[target.parentId];
  if (!parent) return [];

  const isRootParent = Boolean(sheet.rootTopicId) && parent.id === sheet.rootTopicId;
  const splitBySide =
    isRootParent &&
    (sheet.structure === 'mind-map' ||
      sheet.structure === 'logic-right' ||
      sheet.structure === 'logic-left');
  const targetSide = splitBySide ? getEffectiveMainSide(sheet, targetId) : null;

  const siblings: LayoutNode[] = [];
  for (const cid of parent.childrenIds) {
    const ln = layout.nodes[cid];
    if (!ln) continue;
    if (splitBySide && getEffectiveMainSide(sheet, cid) !== targetSide) continue;
    siblings.push(ln);
  }
  siblings.sort((a, b) => a.y + a.height / 2 - (b.y + b.height / 2));
  return siblings;
}

/**
 * Checks whether inserting `draggedId` before/after `targetId` would leave the visual sibling order unchanged.
 */
function isNoOpSiblingReorder(
  sheet: Sheet,
  draggedIds: string[],
  targetId: string,
  placement: 'before' | 'after',
  visualSiblings: LayoutNode[]
): boolean {
  if (draggedIds.length !== 1) return false;
  const draggedId = draggedIds[0];
  const draggedNode = sheet.topics[draggedId];
  const targetNode = sheet.topics[targetId];
  if (!draggedNode || !targetNode) return false;
  if (draggedNode.parentId !== targetNode.parentId) return false;

  const isRootParent = Boolean(sheet.rootTopicId) && targetNode.parentId === sheet.rootTopicId;
  if (
    isRootParent &&
    (sheet.structure === 'mind-map' ||
      sheet.structure === 'logic-right' ||
      sheet.structure === 'logic-left')
  ) {
    if (getEffectiveMainSide(sheet, draggedId) !== getEffectiveMainSide(sheet, targetId)) {
      return false;
    }
  }

  const dragIdx = visualSiblings.findIndex((s) => s.id === draggedId);
  const targetIdx = visualSiblings.findIndex((s) => s.id === targetId);
  if (dragIdx === -1 || targetIdx === -1) return false;

  if (placement === 'before' && dragIdx === targetIdx - 1) return true;
  if (placement === 'after' && dragIdx === targetIdx + 1) return true;
  return false;
}

/**
 * Computes the world-space MindNode insertion bar geometry positioned right inside the gap
 * before/after `targetId`.
 */
export function computeReorderIndicatorGeometry(
  sheet: Sheet,
  layout: LayoutResult,
  targetId: string,
  placement: 'before' | 'after'
): ReorderIndicatorGeometry | null {
  const targetL = layout.nodes[targetId];
  if (!targetL) return null;

  const siblings = getVisualSiblingGroup(sheet, layout, targetId);
  const idx = siblings.findIndex((s) => s.id === targetId);
  const dotSide: 'left' | 'right' = targetL.side === 'left' ? 'right' : 'left';

  let barY: number;
  if (placement === 'before') {
    const prev = idx > 0 ? siblings[idx - 1] : null;
    if (prev) {
      const gap = targetL.y - (prev.y + prev.height);
      barY = gap > 2 && gap <= 72 ? prev.y + prev.height + gap / 2 : targetL.y - 8;
    } else {
      barY = targetL.y - 10;
    }
  } else {
    const next = idx !== -1 && idx < siblings.length - 1 ? siblings[idx + 1] : null;
    if (next) {
      const gap = next.y - (targetL.y + targetL.height);
      barY = gap > 2 && gap <= 72 ? targetL.y + targetL.height + gap / 2 : targetL.y + targetL.height + 8;
    } else {
      barY = targetL.y + targetL.height + 10;
    }
  }

  return {
    x: targetL.x,
    y: Math.round(barY),
    width: Math.max(84, targetL.width),
    dotSide,
  };
}

/**
 * MindNode-style vertical reorder gap resolver (B8):
 * When dragging topic A into the vertical gap below B (or above/between siblings within a column corridor),
 * automatically resolves to `{ targetId: B, placement: 'after' }` (or `'before'`) instead of detaching.
 */
export function resolveTopicGapReorderTarget(
  sheet: Sheet,
  layout: LayoutResult,
  draggedTopicId: string,
  dragGroupIds: string[],
  worldX: number,
  worldY: number,
  altKey: boolean
): ResolvedCanvasDropTarget | null {
  if (altKey) return null;
  if (!draggedTopicId || (sheet.rootTopicId && draggedTopicId === sheet.rootTopicId)) {
    return null;
  }

  const activeIds = dragGroupIds.length > 0 ? dragGroupIds : [draggedTopicId];
  const activeSet = new Set(activeIds);

  const isInvalidTarget = (candidateId: string): boolean => {
    if (activeSet.has(candidateId)) return true;
    for (const srcId of activeIds) {
      if (isDescendant(sheet, srcId, candidateId)) return true;
    }
    return false;
  };

  // Group all visible non-root child nodes into visual sibling columns:
  // key = `${parentId}::${sideGroup}`
  const groups = new Map<
    string,
    {
      parentId: string;
      sideHint?: 'left' | 'right';
      allSiblings: LayoutNode[];
      validSiblings: LayoutNode[];
    }
  >();

  for (const nodeL of layout.nodeList) {
    const topic = sheet.topics[nodeL.id];
    if (!topic || !topic.parentId) continue;
    if (sheet.rootTopicId && nodeL.id === sheet.rootTopicId) continue;

    const isRootParent = Boolean(sheet.rootTopicId) && topic.parentId === sheet.rootTopicId;
    const splitBySide =
      isRootParent &&
      (sheet.structure === 'mind-map' ||
        sheet.structure === 'logic-right' ||
        sheet.structure === 'logic-left');
    const sideHint = splitBySide ? getEffectiveMainSide(sheet, nodeL.id) : undefined;
    const key = `${topic.parentId}::${sideHint ?? 'all'}`;

    let group = groups.get(key);
    if (!group) {
      group = {
        parentId: topic.parentId,
        sideHint,
        allSiblings: [],
        validSiblings: [],
      };
      groups.set(key, group);
    }
    group.allSiblings.push(nodeL);
    if (!isInvalidTarget(nodeL.id)) {
      group.validSiblings.push(nodeL);
    }
  }

  const HORIZONTAL_PAD = 24;
  const VERTICAL_OUTER_PAD = 56;

  let bestCandidate: {
    score: number;
    result: ResolvedCanvasDropTarget;
  } | null = null;

  for (const group of groups.values()) {
    if (group.validSiblings.length === 0) continue;

    group.allSiblings.sort((a, b) => a.y + a.height / 2 - (b.y + b.height / 2));
    group.validSiblings.sort((a, b) => a.y + a.height / 2 - (b.y + b.height / 2));

    let colMinX = Number.POSITIVE_INFINITY;
    let colMaxX = Number.NEGATIVE_INFINITY;
    for (const s of group.validSiblings) {
      if (s.x < colMinX) colMinX = s.x;
      if (s.x + s.width > colMaxX) colMaxX = s.x + s.width;
    }

    if (worldX < colMinX - HORIZONTAL_PAD || worldX > colMaxX + HORIZONTAL_PAD) {
      continue;
    }

    const first = group.validSiblings[0];
    const last = group.validSiblings[group.validSiblings.length - 1];
    if (worldY < first.y - VERTICAL_OUTER_PAD || worldY > last.y + last.height + VERTICAL_OUTER_PAD) {
      continue;
    }

    // Check MindNode vertical slot:
    // If above the first valid sibling's vertical midpoint -> 'before' first.
    // Otherwise -> 'after' the last valid sibling whose vertical midpoint <= worldY.
    let targetNode: LayoutNode;
    let placement: 'before' | 'after';

    if (worldY < first.y + first.height / 2) {
      targetNode = first;
      placement = 'before';
    } else {
      let anchor = first;
      let anchorIdx = 0;
      for (let i = 0; i < group.validSiblings.length; i++) {
        const s = group.validSiblings[i];
        if (worldY >= s.y + s.height / 2) {
          anchor = s;
          anchorIdx = i;
        } else {
          break;
        }
      }
      // If between anchor and next sibling, attach indicator visually to whichever node edge is closer,
      // keeping the exact same resulting insertion index.
      const next = anchorIdx < group.validSiblings.length - 1 ? group.validSiblings[anchorIdx + 1] : null;
      if (next) {
        const distFromAnchor = Math.abs(worldY - (anchor.y + anchor.height));
        const distFromNext = Math.abs(next.y - worldY);
        if (distFromNext < distFromAnchor) {
          targetNode = next;
          placement = 'before';
        } else {
          targetNode = anchor;
          placement = 'after';
        }
      } else {
        targetNode = anchor;
        placement = 'after';
      }
    }

    // Do not hijack a no-op reorder when the user is dragging a node inside its own current slot
    // (lets level-1 main branches still apply slight freeOffset nudges cleanly)
    if (isNoOpSiblingReorder(sheet, activeIds, targetNode.id, placement, group.allSiblings)) {
      continue;
    }

    // Horizontal & vertical distance from the resolved target node for tie-breaking (important in tree-chart!)
    const clampedX = Math.max(targetNode.x, Math.min(worldX, targetNode.x + targetNode.width));
    const hDist = Math.abs(worldX - clampedX);
    const targetEdgeY =
      placement === 'before' ? targetNode.y : targetNode.y + targetNode.height;
    const vDist = Math.abs(worldY - targetEdgeY);

    // Require proximity to the target edge (avoid catching huge empty gaps > 120px away from any sibling)
    if (vDist > 120 && group.validSiblings.length === 1) continue;

    // Prioritize sibling column horizontally aligned with cursor (hDist * 2.5 + vDist)
    const score = hDist * 2.5 + vDist;

    const indicator =
      computeReorderIndicatorGeometry(sheet, layout, targetNode.id, placement) ?? undefined;

    if (!bestCandidate || score < bestCandidate.score) {
      bestCandidate = {
        score,
        result: {
          targetId: targetNode.id,
          placement,
          sideHint: group.sideHint,
          indicator,
        },
      };
    }
  }

  return bestCandidate?.result ?? null;
}
