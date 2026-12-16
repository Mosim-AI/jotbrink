import { t } from '../../i18n/messages';
import {
  DEFAULT_GLOBAL_SETTINGS,
  resolveLinkDisplayMode,
  resolveThumbnailSize,
  THUMBNAIL_DIMENSIONS,
  TWEET_CARD_WIDTH_PX,
} from '../linkDisplay';
import type {
  GlobalSettings,
  LayoutEdge,
  LayoutNode,
  LayoutResult,
  NodeSize,
  Sheet,
  TopicNode,
  WorkbookLinkSettings,
} from '../types';
import {
  buildLogicElbowPath,
  buildSmoothBezierPath,
  buildTaperedBranchPath,
  buildTreeElbowPath,
} from './curves';

const MIND_MAP_H_GAP_ROOT = 76;
const MIND_MAP_H_GAP_SUB = 54;
const MIND_MAP_V_GAP_MAIN = 28;
const MIND_MAP_V_GAP_SUB = 16;

const TREE_INDENT_STEP = 54;
const TREE_V_GAP = 14;
const TREE_MAIN_EXTRA_GAP = 8;

function estimateTextUnits(text: string): number {
  let units = 0;
  for (const ch of text) {
    // CJK / full-width characters take ~1.85 ASCII widths
    const code = ch.codePointAt(0) ?? 0;
    if (
      (code >= 0x2e80 && code <= 0x9fff) ||
      (code >= 0xac00 && code <= 0xd7af) ||
      (code >= 0xff00 && code <= 0xffef)
    ) {
      units += 1.85;
    } else {
      units += 1;
    }
  }
  return units;
}

/**
 * 在 DOM 尚未完成真實量測前（以及單元測試環境中）提供精準的節點尺寸預估。
 */
export function estimateTopicSize(
  topic: TopicNode,
  depth: number,
  workbookSettings: WorkbookLinkSettings,
  globalSettings: GlobalSettings
): NodeSize {
  if (topic.link) {
    const mode = resolveLinkDisplayMode(topic.link, workbookSettings, globalSettings);
    const thumbSize = resolveThumbnailSize(workbookSettings, globalSettings);
    const dim = THUMBNAIL_DIMENSIONS[thumbSize];
    const hasThumb = Boolean(topic.link.thumbnailDataUrl) || topic.link.status === 'loading';

    if (topic.link.mediaType === 'tweet' && (mode === 'both' || mode === 'thumbnail-only')) {
      const cardWidth = TWEET_CARD_WIDTH_PX[topic.link.tweetWidth ?? 'md'];
      const tweet = topic.link.tweet;
      if (!tweet) {
        return { width: cardWidth, height: 96 };
      }
      const charsPerLine = Math.max(22, Math.floor((cardWidth - 28) / 7.5));
      const rawLines = tweet.text
        .split('\n')
        .reduce((acc, ln) => acc + Math.max(1, Math.ceil(estimateTextUnits(ln) / charsPerLine)), 0);
      const visibleLines = Math.min(6, Math.max(1, rawLines));
      const textHeight = visibleLines * 21 + (rawLines > 6 ? 22 : 0);
      const mediaCount = (tweet.media ?? []).length;
      const mediaHeight = mediaCount === 0 ? 0 : mediaCount === 1 ? 186 : 124;
      const quoteHeight = tweet.quotedTweet ? 88 : 0;
      const chromeHeight = 52 + 88; // header + timestamp + engagement + bottom pill
      return {
        width: cardWidth,
        height: Math.max(140, chromeHeight + textHeight + mediaHeight + quoteHeight),
      };
    }

    if (mode === 'thumbnail-only') {
      if (hasThumb) {
        return { width: dim.width + 12, height: dim.height + 12 };
      }
      // 無縮圖時退回精簡卡片
      return { width: Math.max(180, dim.width), height: 48 };
    }

    if (mode === 'both') {
      const displayTitle = topic.title || topic.link.fetchedTitle || topic.link.url;
      const units = estimateTextUnits(displayTitle);
      if (thumbSize === 'xs') {
        // 64px 精巧橫排：左圖 64×36 ＋ 右側標題
        const rawWidth = Math.ceil(units * 7.6) + (hasThumb ? 64 + 46 : 44);
        const cardWidth = Math.min(320, Math.max(196, rawWidth));
        return {
          width: cardWidth,
          height: 52,
        };
      }
      const cardWidth = Math.max(dim.width + 16, 200);
      const charsPerLine = Math.max(18, Math.floor((cardWidth - 28) / 7.8));
      const lines = Math.min(3, Math.max(1, Math.ceil(units / charsPerLine)));
      const textAreaHeight = 16 + lines * 20 + 20; // padding + title + site row
      const thumbHeight = hasThumb ? dim.height + 10 : 0;
      return {
        width: cardWidth,
        height: Math.max(46, thumbHeight + textAreaHeight),
      };
    }

    // 'title-only' or 'url-raw'
    const text =
      mode === 'url-raw'
        ? topic.link.url
        : topic.title || topic.link.fetchedTitle || topic.link.url;
    const units = estimateTextUnits(text);
    const maxWidth = 310;
    const rawWidth = Math.ceil(units * 7.8) + 64; // favicon + external icon + padding
    const width = Math.min(maxWidth, Math.max(132, rawWidth));
    const lines = Math.min(3, Math.max(1, Math.ceil((units * 7.8) / (width - 56))));
    const height = Math.max(40, 18 + lines * 21);
    return { width, height };
  }

  const fontSize = depth === 0 ? 18 : depth === 1 ? 15 : 14;
  const charPx = fontSize * 0.56;
  const padX = depth === 0 ? 48 : depth === 1 ? 34 : 28;
  const padY = depth === 0 ? 28 : depth === 1 ? 20 : 16;
  const maxWidth = depth === 0 ? 340 : 280;
  const minWidth = depth === 0 ? 150 : depth === 1 ? 104 : 84;

  const text = topic.title.trim() || t('topic.blank');
  const explicitLines = text.split('\n');
  let maxLinePx = 0;
  let totalLines = 0;
  for (const line of explicitLines) {
    const px = estimateTextUnits(line) * charPx;
    maxLinePx = Math.max(maxLinePx, px);
    const wrapped = Math.max(1, Math.ceil(px / (maxWidth - padX)));
    totalLines += wrapped;
  }

  const width = Math.min(maxWidth, Math.max(minWidth, Math.ceil(maxLinePx + padX)));
  const lineHeight = Math.round(fontSize * 1.45);
  let extraHeight = 0;
  if (topic.image?.dataUrl) {
    extraHeight += Math.min(264, Math.max(88, (topic.image.height ?? 130) + 12));
  }
  if (topic.labels && topic.labels.length > 0) extraHeight += 24;
  const height = Math.max(depth === 0 ? 54 : 38, totalLines * lineHeight + padY + extraHeight);
  const finalWidth = topic.image?.dataUrl
    ? Math.max(width, (topic.image.width ?? 220) + 28)
    : width;
  return { width: finalWidth, height };
}

function getSize(
  topic: TopicNode,
  depth: number,
  measuredSizes: Record<string, NodeSize>,
  workbookSettings: WorkbookLinkSettings,
  globalSettings: GlobalSettings
): NodeSize {
  const measured = measuredSizes[topic.id];
  if (measured && measured.width > 16 && measured.height > 16) {
    return measured;
  }
  return estimateTopicSize(topic, depth, workbookSettings, globalSettings);
}

function computeBounds(nodes: LayoutNode[]): LayoutResult['bounds'] {
  if (nodes.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }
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
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

function computeMindMapLayout(
  sheet: Sheet,
  measuredSizes: Record<string, NodeSize>,
  workbookSettings: WorkbookLinkSettings,
  globalSettings: GlobalSettings
): LayoutResult {
  const root = sheet.rootTopicId ? sheet.topics[sheet.rootTopicId] : undefined;
  const floatings = sheet.floatingTopics ?? [];
  if (!root && floatings.length === 0) {
    return { nodes: {}, nodeList: [], edges: [], bounds: computeBounds([]) };
  }

  const nodes: Record<string, LayoutNode> = {};
  const edges: LayoutEdge[] = [];
  const sizeCache = new Map<string, NodeSize>();
  const subtreeHeights = new Map<string, number>();

  const measureSubtree = (id: string, depth: number): number => {
    const topic = sheet.topics[id];
    if (!topic) return 0;
    const size = getSize(topic, depth, measuredSizes, workbookSettings, globalSettings);
    sizeCache.set(id, size);

    if (topic.collapsed || topic.childrenIds.length === 0) {
      subtreeHeights.set(id, size.height);
      return size.height;
    }

    const vGap = depth === 0 ? MIND_MAP_V_GAP_MAIN : MIND_MAP_V_GAP_SUB;
    let childrenTotal = 0;
    let visibleCount = 0;
    for (const childId of topic.childrenIds) {
      if (!sheet.topics[childId]) continue;
      childrenTotal += measureSubtree(childId, depth + 1);
      visibleCount += 1;
    }
    if (visibleCount > 1) {
      childrenTotal += vGap * (visibleCount - 1);
    }

    const total = Math.max(size.height, childrenTotal);
    subtreeHeights.set(id, total);
    return total;
  };

  const rightMainIds: { id: string; colorIndex: number }[] = [];
  const leftMainIds: { id: string; colorIndex: number }[] = [];

  const placeSubtree = (
    id: string,
    depth: number,
    side: 'left' | 'right',
    branchColorIndex: number,
    anchorX: number,
    topY: number
  ) => {
    const topic = sheet.topics[id];
    const size = sizeCache.get(id);
    const blockHeight = subtreeHeights.get(id) ?? size?.height ?? 40;
    if (!topic || !size) return;

    const x = side === 'right' ? anchorX : anchorX - size.width;
    const y = topY + (blockHeight - size.height) / 2;

    nodes[id] = {
      id,
      x,
      y,
      width: size.width,
      height: size.height,
      depth,
      side,
      branchColorIndex,
      parentId: topic.parentId,
    };

    if (topic.collapsed || topic.childrenIds.length === 0) return;

    const visibleChildren = topic.childrenIds.filter((cid) => Boolean(sheet.topics[cid]));
    if (visibleChildren.length === 0) return;

    const vGap = MIND_MAP_V_GAP_SUB;
    let childrenBlockHeight = 0;
    for (const cid of visibleChildren) {
      childrenBlockHeight += subtreeHeights.get(cid) ?? 40;
    }
    childrenBlockHeight += vGap * (visibleChildren.length - 1);

    let cursorY = topY + (blockHeight - childrenBlockHeight) / 2;
    const childAnchorX =
      side === 'right' ? x + size.width + MIND_MAP_H_GAP_SUB : x - MIND_MAP_H_GAP_SUB;

    for (const cid of visibleChildren) {
      const ch = subtreeHeights.get(cid) ?? 40;
      placeSubtree(cid, depth + 1, side, branchColorIndex, childAnchorX, cursorY);

      const childLayout = nodes[cid];
      if (childLayout) {
        const fromX = side === 'right' ? x + size.width : x;
        const fromY = y + size.height / 2;
        const toX = side === 'right' ? childLayout.x : childLayout.x + childLayout.width;
        const toY = childLayout.y + childLayout.height / 2;

        edges.push({
          id: `${id}->${cid}`,
          fromId: id,
          toId: cid,
          fromDepth: depth,
          side,
          branchColorIndex,
          kind: 'bezier',
          path: buildSmoothBezierPath(fromX, fromY, toX, toY),
        });
      }
      cursorY += ch + vGap;
    }
  };

  if (root) {
    // Measure root and both sides separately
    const rootSize = getSize(root, 0, measuredSizes, workbookSettings, globalSettings);
    sizeCache.set(root.id, rootSize);

    const rootOffsetX = root.freeOffset?.dx ?? 0;
    const rootOffsetY = root.freeOffset?.dy ?? 0;
    const rootX = -rootSize.width / 2 + rootOffsetX;
    const rootY = -rootSize.height / 2 + rootOffsetY;

    nodes[root.id] = {
      id: root.id,
      x: rootX,
      y: rootY,
      width: rootSize.width,
      height: rootSize.height,
      depth: 0,
      side: 'center',
      branchColorIndex: -1,
      parentId: null,
    };

    root.childrenIds.forEach((childId, idx) => {
      const child = sheet.topics[childId];
      if (!child) return;
      measureSubtree(childId, 1);
      if (child.side === 'left') {
        leftMainIds.push({ id: childId, colorIndex: idx });
      } else {
        rightMainIds.push({ id: childId, colorIndex: idx });
      }
    });

    const placeSideGroup = (
      items: { id: string; colorIndex: number }[],
      side: 'left' | 'right'
    ) => {
      if (items.length === 0) return;
      let totalHeight = 0;
      for (const item of items) {
        totalHeight += subtreeHeights.get(item.id) ?? 40;
      }
      totalHeight += MIND_MAP_V_GAP_MAIN * (items.length - 1);

      let cursorY = -totalHeight / 2 + rootOffsetY;
      const anchorX =
        side === 'right'
          ? rootX + rootSize.width + MIND_MAP_H_GAP_ROOT
          : rootX - MIND_MAP_H_GAP_ROOT;

      for (const item of items) {
        const blockH = subtreeHeights.get(item.id) ?? 40;
        const mainTopic = sheet.topics[item.id];
        const offsetX = mainTopic?.freeOffset?.dx ?? 0;
        const offsetY = mainTopic?.freeOffset?.dy ?? 0;
        placeSubtree(item.id, 1, side, item.colorIndex, anchorX + offsetX, cursorY + offsetY);

        const childLayout = nodes[item.id];
        if (childLayout) {
          const fromX = side === 'right' ? rootX + rootSize.width - 6 : rootX + 6;
          const fromY = rootY + rootSize.height / 2;
          const toX = side === 'right' ? childLayout.x + 2 : childLayout.x + childLayout.width - 2;
          const toY = childLayout.y + childLayout.height / 2;

          edges.push({
            id: `${root.id}->${item.id}`,
            fromId: root.id,
            toId: item.id,
            fromDepth: 0,
            side,
            branchColorIndex: item.colorIndex,
            kind: 'tapered',
            path: buildTaperedBranchPath(fromX, fromY, toX, toY),
          });
        }

        cursorY += blockH + MIND_MAP_V_GAP_MAIN;
      }
    };

    placeSideGroup(rightMainIds, 'right');
    placeSideGroup(leftMainIds, 'left');
  }

  // Floating topics & their mini subtrees (still rendered even on rootless canvas)
  floatings.forEach((ft, fIdx) => {
    const fTopic = sheet.topics[ft.topicId];
    if (!fTopic) return;
    const fSize = getSize(fTopic, 1, measuredSizes, workbookSettings, globalSettings);
    sizeCache.set(ft.topicId, fSize);
    const colorIndex = (rightMainIds.length + leftMainIds.length + fIdx) % 6;

    nodes[ft.topicId] = {
      id: ft.topicId,
      x: ft.x,
      y: ft.y,
      width: fSize.width,
      height: fSize.height,
      depth: 1,
      side: 'right',
      branchColorIndex: colorIndex,
      parentId: null,
      isFloatingRoot: true,
    };

    if (!fTopic.collapsed && fTopic.childrenIds.length > 0) {
      const visibleKids = fTopic.childrenIds.filter((cid) => Boolean(sheet.topics[cid]));
      let kidsBlockH = 0;
      for (const cid of visibleKids) {
        kidsBlockH += measureSubtree(cid, 2);
      }
      if (visibleKids.length > 1) kidsBlockH += MIND_MAP_V_GAP_SUB * (visibleKids.length - 1);

      let curY = ft.y + fSize.height / 2 - kidsBlockH / 2;
      const childAnchorX = ft.x + fSize.width + MIND_MAP_H_GAP_SUB;
      for (const cid of visibleKids) {
        const ch = subtreeHeights.get(cid) ?? 40;
        placeSubtree(cid, 2, 'right', colorIndex, childAnchorX, curY);
        const childLayout = nodes[cid];
        if (childLayout) {
          edges.push({
            id: `${ft.topicId}->${cid}`,
            fromId: ft.topicId,
            toId: cid,
            fromDepth: 1,
            side: 'right',
            branchColorIndex: colorIndex,
            kind: 'bezier',
            path: buildSmoothBezierPath(
              ft.x + fSize.width,
              ft.y + fSize.height / 2,
              childLayout.x,
              childLayout.y + childLayout.height / 2
            ),
          });
        }
        curY += ch + MIND_MAP_V_GAP_SUB;
      }
    }
  });

  const nodeList = Object.values(nodes);
  return {
    nodes,
    nodeList,
    edges,
    bounds: computeBounds(nodeList),
  };
}

function computeTreeChartLayout(
  sheet: Sheet,
  measuredSizes: Record<string, NodeSize>,
  workbookSettings: WorkbookLinkSettings,
  globalSettings: GlobalSettings
): LayoutResult {
  const root = sheet.rootTopicId ? sheet.topics[sheet.rootTopicId] : undefined;
  const floatings = sheet.floatingTopics ?? [];
  if (!root && floatings.length === 0) {
    return { nodes: {}, nodeList: [], edges: [], bounds: computeBounds([]) };
  }

  const nodes: Record<string, LayoutNode> = {};
  const edges: LayoutEdge[] = [];
  let cursorY = 0;

  const visit = (
    id: string,
    depth: number,
    branchColorIndex: number,
    originX = 0,
    isFloatingRoot = false
  ) => {
    const topic = sheet.topics[id];
    if (!topic) return;

    const size = getSize(topic, depth, measuredSizes, workbookSettings, globalSettings);
    const x = originX + depth * TREE_INDENT_STEP;
    const y = cursorY;

    nodes[id] = {
      id,
      x,
      y,
      width: size.width,
      height: size.height,
      depth,
      side: depth === 0 && !isFloatingRoot ? 'center' : 'right',
      branchColorIndex,
      parentId: topic.parentId,
      isFloatingRoot: isFloatingRoot || undefined,
    };

    cursorY += size.height + TREE_V_GAP;

    if (topic.collapsed || topic.childrenIds.length === 0) return;

    const trunkX = x + 22;
    const trunkStartY = y + size.height;

    topic.childrenIds.forEach((childId, idx) => {
      if (!sheet.topics[childId]) return;
      const colorIdx = depth === 0 && !isFloatingRoot ? idx : branchColorIndex;
      if (depth === 0 && !isFloatingRoot && idx > 0) {
        cursorY += TREE_MAIN_EXTRA_GAP;
      }
      visit(childId, depth + 1, colorIdx, originX, false);

      const childLayout = nodes[childId];
      if (childLayout) {
        const endX = childLayout.x;
        const endY = childLayout.y + childLayout.height / 2;
        edges.push({
          id: `${id}->${childId}`,
          fromId: id,
          toId: childId,
          fromDepth: depth,
          side: 'right',
          branchColorIndex: colorIdx,
          kind: 'tree-elbow',
          path: buildTreeElbowPath(trunkX, trunkStartY, endX, endY, 10),
        });
      }
    });
  };

  if (root) {
    const rootOffsetX = root.freeOffset?.dx ?? 0;
    const rootOffsetY = root.freeOffset?.dy ?? 0;
    cursorY = rootOffsetY;
    visit(root.id, 0, -1, rootOffsetX, false);
  }

  // Floating topics & their complete subtrees (preserved across Mind Map <-> Tree Chart!)
  const rootChildCount = root?.childrenIds.length ?? 0;
  floatings.forEach((ft, fIdx) => {
    if (!sheet.topics[ft.topicId] || nodes[ft.topicId]) return;
    const colorIndex = (rootChildCount + fIdx) % 6;
    cursorY = ft.y;
    visit(ft.topicId, 1, colorIndex, ft.x - TREE_INDENT_STEP, true);
  });

  const nodeList = Object.values(nodes);
  return {
    nodes,
    nodeList,
    edges,
    bounds: computeBounds(nodeList),
  };
}

function computeLogicChartLayout(
  sheet: Sheet,
  measuredSizes: Record<string, NodeSize>,
  workbookSettings: WorkbookLinkSettings,
  globalSettings: GlobalSettings,
  defaultDirection: 'right' | 'left'
): LayoutResult {
  const root = sheet.rootTopicId ? sheet.topics[sheet.rootTopicId] : undefined;
  const floatings = sheet.floatingTopics ?? [];
  if (!root && floatings.length === 0) {
    return { nodes: {}, nodeList: [], edges: [], bounds: computeBounds([]) };
  }

  const useCurve = sheet.logicLineStyle === 'curve';
  const hGapRoot = 68;
  const hGapSub = 56;
  const vGapMain = 26;
  const vGapSub = 16;

  const nodes: Record<string, LayoutNode> = {};
  const edges: LayoutEdge[] = [];
  const sizeCache = new Map<string, NodeSize>();
  const subtreeHeights = new Map<string, number>();

  const measureSubtree = (id: string, depth: number): number => {
    const topic = sheet.topics[id];
    if (!topic) return 0;
    const size = getSize(topic, depth, measuredSizes, workbookSettings, globalSettings);
    sizeCache.set(id, size);

    if (topic.collapsed || topic.childrenIds.length === 0) {
      subtreeHeights.set(id, size.height);
      return size.height;
    }

    const vGap = depth === 0 ? vGapMain : vGapSub;
    let childrenTotal = 0;
    let visibleCount = 0;
    for (const childId of topic.childrenIds) {
      if (!sheet.topics[childId]) continue;
      childrenTotal += measureSubtree(childId, depth + 1);
      visibleCount += 1;
    }
    if (visibleCount > 1) {
      childrenTotal += vGap * (visibleCount - 1);
    }

    const total = Math.max(size.height, childrenTotal);
    subtreeHeights.set(id, total);
    return total;
  };

  const rightMainIds: { id: string; colorIndex: number }[] = [];
  const leftMainIds: { id: string; colorIndex: number }[] = [];

  const buildLogicEdge = (
    fromId: string,
    toId: string,
    fromDepth: number,
    side: 'left' | 'right',
    branchColorIndex: number,
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    spineX: number
  ): LayoutEdge => {
    if (useCurve) {
      return {
        id: `${fromId}->${toId}`,
        fromId,
        toId,
        fromDepth,
        side,
        branchColorIndex,
        kind: 'bezier',
        path: buildSmoothBezierPath(fromX, fromY, toX, toY),
      };
    }
    return {
      id: `${fromId}->${toId}`,
      fromId,
      toId,
      fromDepth,
      side,
      branchColorIndex,
      kind: 'tree-elbow',
      path: buildLogicElbowPath(fromX, fromY, toX, toY, spineX, 10),
    };
  };

  const placeSubtree = (
    id: string,
    depth: number,
    side: 'left' | 'right',
    branchColorIndex: number,
    anchorX: number,
    topY: number
  ) => {
    const topic = sheet.topics[id];
    const size = sizeCache.get(id);
    const blockHeight = subtreeHeights.get(id) ?? size?.height ?? 40;
    if (!topic || !size) return;

    const dirSign = side === 'right' ? 1 : -1;
    const x = side === 'right' ? anchorX : anchorX - size.width;
    const y = topY + (blockHeight - size.height) / 2;

    nodes[id] = {
      id,
      x,
      y,
      width: size.width,
      height: size.height,
      depth,
      side,
      branchColorIndex,
      parentId: topic.parentId,
    };

    if (topic.collapsed || topic.childrenIds.length === 0) return;

    const visibleChildren = topic.childrenIds.filter((cid) => Boolean(sheet.topics[cid]));
    if (visibleChildren.length === 0) return;

    let childrenBlockHeight = 0;
    for (const cid of visibleChildren) {
      childrenBlockHeight += subtreeHeights.get(cid) ?? 40;
    }
    childrenBlockHeight += vGapSub * (visibleChildren.length - 1);

    let cursorY = topY + (blockHeight - childrenBlockHeight) / 2;
    const childAnchorX = side === 'right' ? x + size.width + hGapSub : x - hGapSub;
    const fromX = side === 'right' ? x + size.width : x;
    const fromY = y + size.height / 2;
    const spineX = fromX + dirSign * Math.round(hGapSub * 0.44);

    for (const cid of visibleChildren) {
      const ch = subtreeHeights.get(cid) ?? 40;
      placeSubtree(cid, depth + 1, side, branchColorIndex, childAnchorX, cursorY);

      const childLayout = nodes[cid];
      if (childLayout) {
        const toX = side === 'right' ? childLayout.x : childLayout.x + childLayout.width;
        const toY = childLayout.y + childLayout.height / 2;
        edges.push(
          buildLogicEdge(id, cid, depth, side, branchColorIndex, fromX, fromY, toX, toY, spineX)
        );
      }
      cursorY += ch + vGapSub;
    }
  };

  if (root) {
    const rootSize = getSize(root, 0, measuredSizes, workbookSettings, globalSettings);
    sizeCache.set(root.id, rootSize);

    const rootOffsetX = root.freeOffset?.dx ?? 0;
    const rootOffsetY = root.freeOffset?.dy ?? 0;
    const rootX = -rootSize.width / 2 + rootOffsetX;
    const rootY = -rootSize.height / 2 + rootOffsetY;

    nodes[root.id] = {
      id: root.id,
      x: rootX,
      y: rootY,
      width: rootSize.width,
      height: rootSize.height,
      depth: 0,
      side: 'center',
      branchColorIndex: -1,
      parentId: null,
    };

    // Partition level-1 main branches by per-branch logicSide override (falls back to sheet defaultDirection)
    root.childrenIds.forEach((childId, idx) => {
      const child = sheet.topics[childId];
      if (!child) return;
      measureSubtree(childId, 1);
      const effectiveSide = child.logicSide ?? defaultDirection;
      if (effectiveSide === 'left') {
        leftMainIds.push({ id: childId, colorIndex: idx });
      } else {
        rightMainIds.push({ id: childId, colorIndex: idx });
      }
    });

    const placeLogicSideGroup = (
      items: { id: string; colorIndex: number }[],
      side: 'left' | 'right'
    ) => {
      if (items.length === 0) return;
      const dirSign = side === 'right' ? 1 : -1;
      let totalHeight = 0;
      for (const item of items) {
        totalHeight += subtreeHeights.get(item.id) ?? 40;
      }
      totalHeight += vGapMain * (items.length - 1);

      let cursorY = -totalHeight / 2 + rootOffsetY;
      const anchorX =
        side === 'right' ? rootX + rootSize.width + hGapRoot : rootX - hGapRoot;
      const rootFromX = side === 'right' ? rootX + rootSize.width : rootX;
      const rootFromY = rootY + rootSize.height / 2;
      const rootSpineX = rootFromX + dirSign * Math.round(hGapRoot * 0.44);

      for (const item of items) {
        const blockH = subtreeHeights.get(item.id) ?? 40;
        const mainTopic = sheet.topics[item.id];
        const offsetX = mainTopic?.freeOffset?.dx ?? 0;
        const offsetY = mainTopic?.freeOffset?.dy ?? 0;

        placeSubtree(item.id, 1, side, item.colorIndex, anchorX + offsetX, cursorY + offsetY);

        const childLayout = nodes[item.id];
        if (childLayout) {
          const toX = side === 'right' ? childLayout.x : childLayout.x + childLayout.width;
          const toY = childLayout.y + childLayout.height / 2;
          const localSpineX =
            offsetX !== 0 ? rootFromX + (toX - rootFromX) * 0.44 : rootSpineX;
          edges.push(
            buildLogicEdge(
              root.id,
              item.id,
              0,
              side,
              item.colorIndex,
              rootFromX,
              rootFromY,
              toX,
              toY,
              localSpineX
            )
          );
        }
        cursorY += blockH + vGapMain;
      }
    };

    placeLogicSideGroup(rightMainIds, 'right');
    placeLogicSideGroup(leftMainIds, 'left');
  }

  // Floating topics & their subtrees support per-floating-root logicSide override too!
  const totalMainCount = rightMainIds.length + leftMainIds.length;
  floatings.forEach((ft, fIdx) => {
    const fTopic = sheet.topics[ft.topicId];
    if (!fTopic || nodes[ft.topicId]) return;
    const fSize = getSize(fTopic, 1, measuredSizes, workbookSettings, globalSettings);
    sizeCache.set(ft.topicId, fSize);
    const colorIndex = (totalMainCount + fIdx) % 6;
    const ftSide = fTopic.logicSide ?? defaultDirection;
    const dirSign = ftSide === 'right' ? 1 : -1;

    nodes[ft.topicId] = {
      id: ft.topicId,
      x: ft.x,
      y: ft.y,
      width: fSize.width,
      height: fSize.height,
      depth: 1,
      side: ftSide,
      branchColorIndex: colorIndex,
      parentId: null,
      isFloatingRoot: true,
    };

    if (!fTopic.collapsed && fTopic.childrenIds.length > 0) {
      const visibleKids = fTopic.childrenIds.filter((cid) => Boolean(sheet.topics[cid]));
      let kidsBlockH = 0;
      for (const cid of visibleKids) {
        kidsBlockH += measureSubtree(cid, 2);
      }
      if (visibleKids.length > 1) kidsBlockH += vGapSub * (visibleKids.length - 1);

      let curY = ft.y + fSize.height / 2 - kidsBlockH / 2;
      const childAnchorX =
        ftSide === 'right' ? ft.x + fSize.width + hGapSub : ft.x - hGapSub;
      const fromX = ftSide === 'right' ? ft.x + fSize.width : ft.x;
      const fromY = ft.y + fSize.height / 2;
      const spineX = fromX + dirSign * Math.round(hGapSub * 0.44);

      for (const cid of visibleKids) {
        const ch = subtreeHeights.get(cid) ?? 40;
        placeSubtree(cid, 2, ftSide, colorIndex, childAnchorX, curY);
        const childLayout = nodes[cid];
        if (childLayout) {
          const toX = ftSide === 'right' ? childLayout.x : childLayout.x + childLayout.width;
          const toY = childLayout.y + childLayout.height / 2;
          edges.push(
            buildLogicEdge(ft.topicId, cid, 1, ftSide, colorIndex, fromX, fromY, toX, toY, spineX)
          );
        }
        curY += ch + vGapSub;
      }
    }
  });

  const nodeList = Object.values(nodes);
  return {
    nodes,
    nodeList,
    edges,
    bounds: computeBounds(nodeList),
  };
}

export function computeSheetLayout(
  sheet: Sheet,
  measuredSizes: Record<string, NodeSize> = {},
  workbookSettings: WorkbookLinkSettings = { displayMode: 'inherit', thumbnailSize: 'inherit' },
  globalSettings: GlobalSettings = DEFAULT_GLOBAL_SETTINGS
): LayoutResult {
  if (sheet.structure === 'tree-chart') {
    return computeTreeChartLayout(sheet, measuredSizes, workbookSettings, globalSettings);
  }
  if (sheet.structure === 'logic-right') {
    return computeLogicChartLayout(sheet, measuredSizes, workbookSettings, globalSettings, 'right');
  }
  if (sheet.structure === 'logic-left') {
    return computeLogicChartLayout(sheet, measuredSizes, workbookSettings, globalSettings, 'left');
  }
  return computeMindMapLayout(sheet, measuredSizes, workbookSettings, globalSettings);
}
