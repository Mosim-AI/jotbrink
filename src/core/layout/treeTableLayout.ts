import type {
  GlobalSettings,
  LayoutNode,
  LayoutResult,
  Sheet,
  WorkbookLinkSettings,
} from '../types';
import { estimateTopicSize } from './mindMapLayout';

export interface TreeTableCell {
  topicId: string;
  depth: number; // 1-based column depth under root
  rowIndex: number;
  colIndex: number; // 0-based column index (= depth - 1)
  rowSpan: number;
  colSpan: number;
  branchColorIndex: number;
  isLeaf: boolean;
}

export interface TreeTableModel {
  rootTopicId: string;
  maxDepth: number; // total descendant columns (>= 1)
  rowCount: number;
  rows: TreeTableCell[][];
  cellsByTopicId: Record<string, TreeTableCell>;
}

/**
 * 將階層樹無損轉換為標準矩形樹狀表格矩陣（精確計算每格的 rowSpan 與 colSpan）。
 */
export function buildTreeTableModel(sheet: Sheet): TreeTableModel {
  const root = sheet.topics[sheet.rootTopicId];
  if (!root) {
    return {
      rootTopicId: sheet.rootTopicId,
      maxDepth: 1,
      rowCount: 0,
      rows: [],
      cellsByTopicId: {},
    };
  }

  // 1. Compute max visible depth under root
  let maxDepth = 0;
  const findMaxDepth = (id: string, depth: number) => {
    const node = sheet.topics[id];
    if (!node) return;
    if (depth > maxDepth) maxDepth = depth;
    if (node.collapsed) return;
    for (const cid of node.childrenIds) {
      if (sheet.topics[cid]) findMaxDepth(cid, depth + 1);
    }
  };
  findMaxDepth(root.id, 0);
  const totalCols = Math.max(1, maxDepth);

  // 2. Recursively build rows
  type DraftCell = Omit<TreeTableCell, 'rowIndex'>;

  const buildBranchRows = (
    topicId: string,
    depth: number,
    branchColorIndex: number
  ): DraftCell[][] => {
    const node = sheet.topics[topicId];
    if (!node) return [];

    const visibleChildren = node.collapsed
      ? []
      : node.childrenIds.filter((cid) => Boolean(sheet.topics[cid]));

    if (visibleChildren.length === 0) {
      return [
        [
          {
            topicId,
            depth,
            colIndex: depth - 1,
            rowSpan: 1,
            colSpan: Math.max(1, totalCols - depth + 1),
            branchColorIndex,
            isLeaf: true,
          },
        ],
      ];
    }

    const combinedRows: DraftCell[][] = [];
    for (const cid of visibleChildren) {
      const subRows = buildBranchRows(cid, depth + 1, branchColorIndex);
      combinedRows.push(...subRows);
    }

    const selfCell: DraftCell = {
      topicId,
      depth,
      colIndex: depth - 1,
      rowSpan: combinedRows.length,
      colSpan: 1,
      branchColorIndex,
      isLeaf: false,
    };

    combinedRows[0].unshift(selfCell);
    return combinedRows;
  };

  const allDraftRows: DraftCell[][] = [];
  const visibleMains = root.childrenIds.filter((cid) => Boolean(sheet.topics[cid]));

  visibleMains.forEach((mainId, idx) => {
    const branchRows = buildBranchRows(mainId, 1, idx);
    allDraftRows.push(...branchRows);
  });

  const cellsByTopicId: Record<string, TreeTableCell> = {};
  const rows: TreeTableCell[][] = allDraftRows.map((row, rowIndex) =>
    row.map((cell) => {
      const finalized: TreeTableCell = { ...cell, rowIndex };
      cellsByTopicId[cell.topicId] = finalized;
      return finalized;
    })
  );

  return {
    rootTopicId: root.id,
    maxDepth: totalCols,
    rowCount: rows.length,
    rows,
    cellsByTopicId,
  };
}

/**
 * 計算樹狀表格的確定性像素座標（供獨立向量 SVG / PNG 匯出使用）。
 */
export function computeTreeTableExportLayout(
  sheet: Sheet,
  workbookSettings: WorkbookLinkSettings,
  globalSettings: GlobalSettings
): LayoutResult {
  const model = buildTreeTableModel(sheet);
  const root = sheet.topics[sheet.rootTopicId];
  if (!root) {
    return {
      nodes: {},
      nodeList: [],
      edges: [],
      bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
    };
  }

  const colWidths = new Array<number>(model.maxDepth).fill(210);
  const rowHeights = new Array<number>(Math.max(1, model.rowCount)).fill(54);

  // Measure column widths & row heights from cell estimates
  for (const row of model.rows) {
    for (const cell of row) {
      const topic = sheet.topics[cell.topicId];
      if (!topic) continue;
      const est = estimateTopicSize(topic, cell.depth, workbookSettings, globalSettings);
      const cellW = est.width + 20;
      const cellH = est.height + 16;

      if (cell.colSpan === 1) {
        colWidths[cell.colIndex] = Math.max(colWidths[cell.colIndex], cellW);
      } else {
        const perCol = Math.ceil(cellW / cell.colSpan);
        for (let c = cell.colIndex; c < cell.colIndex + cell.colSpan; c++) {
          colWidths[c] = Math.max(colWidths[c], perCol);
        }
      }

      if (cell.rowSpan === 1) {
        rowHeights[cell.rowIndex] = Math.max(rowHeights[cell.rowIndex], cellH);
      } else {
        let currentSpanHeight = 0;
        for (let r = cell.rowIndex; r < cell.rowIndex + cell.rowSpan; r++) {
          currentSpanHeight += rowHeights[r];
        }
        if (cellH > currentSpanHeight) {
          const extra = Math.ceil((cellH - currentSpanHeight) / cell.rowSpan);
          for (let r = cell.rowIndex; r < cell.rowIndex + cell.rowSpan; r++) {
            rowHeights[r] += extra;
          }
        }
      }
    }
  }

  const totalWidth = Math.max(360, colWidths.reduce((a, b) => a + b, 0));
  const rootHeaderHeight = 62;

  const colOffsets: number[] = [];
  let accX = 0;
  for (const w of colWidths) {
    colOffsets.push(accX);
    accX += w;
  }

  const rowOffsets: number[] = [];
  let accY = rootHeaderHeight;
  for (const h of rowHeights) {
    rowOffsets.push(accY);
    accY += h;
  }

  const nodes: Record<string, LayoutNode> = {
    [root.id]: {
      id: root.id,
      x: 0,
      y: 0,
      width: totalWidth,
      height: rootHeaderHeight,
      depth: 0,
      side: 'center',
      branchColorIndex: -1,
      parentId: null,
    },
  };

  for (const row of model.rows) {
    for (const cell of row) {
      const x = colOffsets[cell.colIndex];
      let width = 0;
      for (let c = cell.colIndex; c < cell.colIndex + cell.colSpan; c++) {
        width += colWidths[c];
      }
      const y = rowOffsets[cell.rowIndex];
      let height = 0;
      for (let r = cell.rowIndex; r < cell.rowIndex + cell.rowSpan; r++) {
        height += rowHeights[r];
      }

      const topic = sheet.topics[cell.topicId];
      nodes[cell.topicId] = {
        id: cell.topicId,
        x,
        y,
        width,
        height,
        depth: cell.depth,
        side: 'right',
        branchColorIndex: cell.branchColorIndex,
        parentId: topic?.parentId ?? null,
      };
    }
  }

  const totalHeight = model.rowCount > 0 ? accY : rootHeaderHeight;
  const nodeList = Object.values(nodes);

  return {
    nodes,
    nodeList,
    edges: [],
    bounds: {
      minX: 0,
      minY: 0,
      maxX: totalWidth,
      maxY: totalHeight,
      width: totalWidth,
      height: totalHeight,
    },
  };
}
