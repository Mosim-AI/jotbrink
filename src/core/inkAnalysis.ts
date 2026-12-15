import { nanoid } from 'nanoid';
import { getActiveLocale, isChineseLocale, type ResolvedLocale } from '../i18n/core';
import { t, type TranslationKey } from '../i18n/messages';
import {
  computeInkLayerLocalBounds,
  computeInkLayerWorldBounds,
  getLegacyInkLayerName,
  inkLayerLocalToWorld,
  resolveSheetInkLayers,
} from './inkStrokes.ts';
import { computeSheetLayout } from './layout/mindMapLayout.ts';
import type {
  InkLayerItem,
  LayoutNode,
  LayoutResult,
  Sheet,
  StrokeItem,
  StrokePoint,
} from './types.ts';

export interface TopicSpatialRef {
  id: string;
  title: string;
}

export interface InkArrowBinding {
  strokeId: string;
  from: TopicSpatialRef;
  to: TopicSpatialRef;
  bidirectional: boolean;
  color: string;
}

export interface InkEnclosureBinding {
  strokeId: string;
  shape: 'circle' | 'rect' | 'freehand';
  color: string;
  topics: TopicSpatialRef[];
}

export interface InkLayerSemanticSummary {
  layerId: string;
  name: string;
  visible: boolean;
  locked: boolean;
  strokeCount: number;
  rotation: number;
  strokeBreakdown: Record<string, number>;
  worldBounds: { minX: number; minY: number; maxX: number; maxY: number } | null;
  enclosures: InkEnclosureBinding[];
  arrows: InkArrowBinding[];
  nearbyTopics: TopicSpatialRef[];
}

export interface SheetInkAnalysisReport {
  sheetId: string;
  sheetTitle: string;
  totalLayers: number;
  visibleLayers: number;
  totalStrokes: number;
  layers: InkLayerSemanticSummary[];
}

function pointToRectDistance(px: number, py: number, node: LayoutNode): number {
  const dx = Math.max(node.x - px, 0, px - (node.x + node.width));
  const dy = Math.max(node.y - py, 0, py - (node.y + node.height));
  return Math.hypot(dx, dy);
}

function rectsOverlap(
  a: { minX: number; minY: number; maxX: number; maxY: number },
  node: LayoutNode,
  margin = 16
): boolean {
  return (
    a.maxX + margin >= node.x &&
    a.minX - margin <= node.x + node.width &&
    a.maxY + margin >= node.y &&
    a.minY - margin <= node.y + node.height
  );
}

function findNearestNode(
  pt: StrokePoint,
  nodes: LayoutNode[],
  maxDist = 180
): LayoutNode | null {
  let best: LayoutNode | null = null;
  let bestDist = maxDist;
  for (const node of nodes) {
    const d = pointToRectDistance(pt.x, pt.y, node);
    if (d <= bestDist) {
      bestDist = d;
      best = node;
    }
  }
  return best;
}

function getWorldPointsForStroke(
  stroke: StrokeItem,
  layer: InkLayerItem,
  localBounds: ReturnType<typeof computeInkLayerLocalBounds>
): StrokePoint[] {
  return stroke.points.map((p) => inkLayerLocalToWorld(p.x, p.y, layer, localBounds));
}

function getPointsBounds(points: StrokePoint[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

/**
 * 空間幾何語意分析器（純 TypeScript，瀏覽器與 Node MCP 共用）：
 * 自動分析畫布上每個塗鴉圖層的圈選範圍（圓圈／方格／手繪圈）與箭頭起終點對應到哪些心智圖節點，
 * 讓多模態與純文字 AI Agent 都能精準理解手繪批註意圖。
 */
export function analyzeSheetInkAnnotations(
  sheet: Sheet,
  layoutInput?: LayoutResult
): SheetInkAnalysisReport {
  const layout = layoutInput ?? computeSheetLayout(sheet);
  const allNodes = layout.nodeList;
  const layers = resolveSheetInkLayers(sheet);

  const toRef = (node: LayoutNode): TopicSpatialRef => ({
    id: node.id,
    title: sheet.topics[node.id]?.title || t('topic.blank'),
  });

  const summaries: InkLayerSemanticSummary[] = [];
  let visibleCount = 0;
  let totalStrokes = 0;

  for (const layer of layers) {
    const isVisible = layer.visible !== false;
    if (isVisible) visibleCount += 1;
    totalStrokes += layer.strokes.length;

    const localBounds = computeInkLayerLocalBounds(layer);
    const worldBounds = computeInkLayerWorldBounds(layer);

    const strokeBreakdown: Record<string, number> = {};
    const enclosures: InkEnclosureBinding[] = [];
    const arrows: InkArrowBinding[] = [];
    const nearbyMap = new Map<string, TopicSpatialRef>();

    for (const stroke of layer.strokes) {
      strokeBreakdown[stroke.tool] = (strokeBreakdown[stroke.tool] ?? 0) + 1;
      if (!isVisible || stroke.points.length === 0) continue;

      const worldPts = getWorldPointsForStroke(stroke, layer, localBounds);
      const sb = getPointsBounds(worldPts);
      const firstPt = worldPts[0];
      const lastPt = worldPts[worldPts.length - 1];
      const endToEndDist = Math.hypot(lastPt.x - firstPt.x, lastPt.y - firstPt.y);
      const diag = Math.hypot(sb.width, sb.height);

      // 1. Directional arrows or straight connectors between two topics
      const isArrow =
        stroke.arrowMode === 'end' ||
        stroke.arrowMode === 'both' ||
        (stroke.tool === 'line' && endToEndDist >= 48);

      if (isArrow && worldPts.length >= 2) {
        const fromNode = findNearestNode(firstPt, allNodes, 180);
        const toNode = findNearestNode(lastPt, allNodes, 180);
        if (fromNode && toNode && fromNode.id !== toNode.id) {
          arrows.push({
            strokeId: stroke.id,
            from: toRef(fromNode),
            to: toRef(toNode),
            bidirectional: stroke.arrowMode === 'both',
            color: stroke.color,
          });
          continue;
        }
      }

      // 2. Circle / Rect / Closed Freehand Pen Enclosure
      const isClosedFreehand =
        (stroke.tool === 'pen' || stroke.tool === 'highlighter') &&
        worldPts.length >= 6 &&
        sb.width >= 44 &&
        sb.height >= 28 &&
        diag > 0 &&
        endToEndDist <= diag * 0.55;

      if (stroke.tool === 'circle' || stroke.tool === 'rect' || isClosedFreehand) {
        const enclosed = allNodes
          .filter((node) => rectsOverlap(sb, node, 16))
          .map(toRef);
        if (enclosed.length > 0) {
          enclosures.push({
            strokeId: stroke.id,
            shape:
              stroke.tool === 'circle'
                ? 'circle'
                : stroke.tool === 'rect'
                  ? 'rect'
                  : 'freehand',
            color: stroke.color,
            topics: enclosed,
          });
          continue;
        }
      }

      // 3. Fallback: general nearby annotation (underline, checkmark, emphasis next to node)
      const hitNodes = allNodes
        .filter((node) => rectsOverlap(sb, node, 28))
        .slice(0, 4);
      if (hitNodes.length > 0) {
        for (const n of hitNodes) nearbyMap.set(n.id, toRef(n));
      } else {
        const midPt = worldPts[Math.floor(worldPts.length / 2)];
        const nearest = findNearestNode(midPt, allNodes, 130);
        if (nearest) nearbyMap.set(nearest.id, toRef(nearest));
      }
    }

    summaries.push({
      layerId: layer.id,
      name: layer.name || getLegacyInkLayerName(),
      visible: isVisible,
      locked: Boolean(layer.locked),
      strokeCount: layer.strokes.length,
      rotation: layer.rotation,
      strokeBreakdown,
      worldBounds: worldBounds
        ? {
            minX: Math.round(worldBounds.minX),
            minY: Math.round(worldBounds.minY),
            maxX: Math.round(worldBounds.maxX),
            maxY: Math.round(worldBounds.maxY),
          }
        : null,
      enclosures,
      arrows,
      nearbyTopics: Array.from(nearbyMap.values()),
    });
  }

  return {
    sheetId: sheet.id,
    sheetTitle: sheet.title,
    totalLayers: layers.length,
    visibleLayers: visibleCount,
    totalStrokes,
    layers: summaries,
  };
}

const INK_TOOL_KEYS: Record<string, TranslationKey> = {
  pen: 'ink.tool.pen',
  line: 'ink.tool.line',
  circle: 'ink.tool.circle',
  rect: 'ink.tool.rect',
  highlighter: 'ink.tool.highlighter',
};

/**
 * 將塗鴉空間語意分析轉為清晰、可直接餵給 AI Agent 的 Markdown 摘要。
 */
export function formatInkAnalysisMarkdown(
  report: SheetInkAnalysisReport,
  locale: ResolvedLocale = getActiveLocale()
): string {
  if (report.totalLayers === 0 || report.totalStrokes === 0) {
    return t('ink.analysis.empty', undefined, locale);
  }

  const sep = isChineseLocale(locale) ? '、' : ', ';
  const formatTopic = (item: TopicSpatialRef) =>
    locale === 'zh-TW'
      ? `「${item.title}」(${item.id})`
      : locale === 'zh-CN'
        ? `“${item.title}”(${item.id})`
        : `"${item.title}" (${item.id})`;

  const lines: string[] = [
    t(
      'ink.analysis.header',
      {
        totalLayers: report.totalLayers,
        visibleLayers: report.visibleLayers,
        totalStrokes: report.totalStrokes,
      },
      locale
    ),
  ];

  for (const layer of report.layers) {
    if (!layer.visible) {
      lines.push(
        t('ink.analysis.hiddenLayer', { name: layer.name, count: layer.strokeCount }, locale)
      );
      continue;
    }

    const breakdownText = Object.entries(layer.strokeBreakdown)
      .map(([k, count]) => {
        const key = INK_TOOL_KEYS[k];
        const label = key ? t(key, undefined, locale) : k;
        return `${label}×${count}`;
      })
      .join(sep);

    lines.push(
      t(
        'ink.analysis.layerHeading',
        { name: layer.name, count: layer.strokeCount, breakdown: breakdownText },
        locale
      )
    );

    for (const enc of layer.enclosures) {
      const shapeLabel =
        enc.shape === 'circle'
          ? t('ink.analysis.shapeCircle', undefined, locale)
          : enc.shape === 'rect'
            ? t('ink.analysis.shapeRect', undefined, locale)
            : t('ink.analysis.shapeFreehand', undefined, locale);
      const topicNames = enc.topics.map(formatTopic).join(sep);
      lines.push(
        t(
          'ink.analysis.enclosure',
          { shape: shapeLabel, color: enc.color, topics: topicNames },
          locale
        )
      );
    }

    for (const arr of layer.arrows) {
      const arrowSym = arr.bidirectional ? '⇄' : '→';
      lines.push(
        t(
          'ink.analysis.arrow',
          {
            color: arr.color,
            fromTitle: arr.from.title,
            fromId: arr.from.id,
            arrow: arrowSym,
            toTitle: arr.to.title,
            toId: arr.to.id,
          },
          locale
        )
      );
    }

    if (layer.nearbyTopics.length > 0) {
      const nearNames = layer.nearbyTopics.map(formatTopic).join(sep);
      lines.push(t('ink.analysis.nearby', { topics: nearNames }, locale));
    }

    if (
      layer.enclosures.length === 0 &&
      layer.arrows.length === 0 &&
      layer.nearbyTopics.length === 0
    ) {
      lines.push(t('ink.analysis.freeSketch', undefined, locale));
    }
  }

  return lines.join('\n');
}

/**
 * 供 AI Agent 透過 MCP 在畫布上自動繪製結構化重點標註塗鴉圖層（方框／圓圈圈選節點，或箭頭連接兩節點）。
 */
export function buildAiAnnotationInkLayer(
  sheet: Sheet,
  params: {
    name?: string;
    shape?: 'rect' | 'circle' | 'arrow';
    topicIds?: string[];
    fromTopicId?: string;
    toTopicId?: string;
    color?: string;
    dashed?: boolean;
    arrowMode?: 'none' | 'end' | 'both';
    fillOpacity?: number;
    authorName?: string;
  }
): InkLayerItem | null {
  const layout = computeSheetLayout(sheet);
  const now = Date.now();
  const color = params.color?.trim() || '#EF4444';
  const shape = params.shape ?? (params.fromTopicId && params.toTopicId ? 'arrow' : 'rect');
  const strokes: StrokeItem[] = [];

  if (shape === 'arrow' && params.fromTopicId && params.toTopicId) {
    const fromNode = layout.nodes[params.fromTopicId];
    const toNode = layout.nodes[params.toTopicId];
    if (!fromNode || !toNode) return null;

    const p1: StrokePoint = {
      x: fromNode.x + fromNode.width / 2,
      y: fromNode.y + fromNode.height / 2,
    };
    const p2: StrokePoint = {
      x: toNode.x + toNode.width / 2,
      y: toNode.y + toNode.height / 2,
    };
    strokes.push({
      id: `strk_${nanoid(8)}`,
      tool: 'line',
      color,
      width: 4,
      opacity: 0.92,
      points: [p1, p2],
      dashed: Boolean(params.dashed),
      arrowMode: params.arrowMode ?? 'end',
      authorName: params.authorName ?? 'AI Agent',
      authorColor: '#8B5CF6',
      createdAt: now,
    });
  } else {
    const ids = (params.topicIds ?? []).filter((id) => Boolean(layout.nodes[id]));
    if (ids.length === 0) return null;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const id of ids) {
      const n = layout.nodes[id];
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + n.width);
      maxY = Math.max(maxY, n.y + n.height);
    }
    const pad = 16;
    strokes.push({
      id: `strk_${nanoid(8)}`,
      tool: shape === 'circle' ? 'circle' : 'rect',
      color,
      width: 3.5,
      opacity: 0.9,
      points: [
        { x: minX - pad, y: minY - pad },
        { x: maxX + pad, y: maxY + pad },
      ],
      dashed: Boolean(params.dashed),
      fillOpacity: typeof params.fillOpacity === 'number' ? params.fillOpacity : 0.08,
      authorName: params.authorName ?? 'AI Agent',
      authorColor: '#8B5CF6',
      createdAt: now,
    });
  }

  return {
    id: `ink_layer_${nanoid(8)}`,
    name: params.name?.trim() || t('ink.aiAnnotationLayer'),
    x: 0,
    y: 0,
    rotation: 0,
    visible: true,
    locked: false,
    strokes,
    createdAt: now,
    updatedAt: now,
  };
}
