/**
 * 產生 XMind 風格的「漸細有機曲線（Tapered Bezier Ribbon）」閉合 SVG 路徑，
 * 用於中心主題 → 第一層主要主題的連線。
 */
export function buildTaperedBranchPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  startHalfWidth = 5.5,
  endHalfWidth = 1.6
): string {
  const dx = x2 - x1;
  const cp1x = x1 + dx * 0.42;
  const cp2x = x1 + dx * 0.62;

  const topStartY = y1 - startHalfWidth;
  const bottomStartY = y1 + startHalfWidth;
  const topEndY = y2 - endHalfWidth;
  const bottomEndY = y2 + endHalfWidth;

  return [
    `M ${x1.toFixed(1)} ${topStartY.toFixed(1)}`,
    `C ${cp1x.toFixed(1)} ${topStartY.toFixed(1)}, ${cp2x.toFixed(1)} ${topEndY.toFixed(1)}, ${x2.toFixed(1)} ${topEndY.toFixed(1)}`,
    `L ${x2.toFixed(1)} ${bottomEndY.toFixed(1)}`,
    `C ${cp2x.toFixed(1)} ${bottomEndY.toFixed(1)}, ${cp1x.toFixed(1)} ${bottomStartY.toFixed(1)}, ${x1.toFixed(1)} ${bottomStartY.toFixed(1)}`,
    'Z',
  ].join(' ');
}

/**
 * 產生平滑三次貝茲曲線，用於心智圖第二層以下節點連線。
 */
export function buildSmoothBezierPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): string {
  const dx = x2 - x1;
  const cp1x = x1 + dx * 0.48;
  const cp2x = x1 + dx * 0.52;
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${cp1x.toFixed(1)} ${y1.toFixed(1)}, ${cp2x.toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

/**
 * 產生樹狀圖（Tree Chart）俐落的圓角 L 型正交折線路徑。
 */
export function buildTreeElbowPath(
  trunkX: number,
  startY: number,
  endX: number,
  endY: number,
  radius = 10
): string {
  const dy = endY - startY;
  const r = Math.min(radius, Math.max(0, Math.abs(dy)), Math.max(0, Math.abs(endX - trunkX) / 2));
  const signY = dy >= 0 ? 1 : -1;
  const cornerY = endY - signY * r;
  return [
    `M ${trunkX.toFixed(1)} ${startY.toFixed(1)}`,
    `L ${trunkX.toFixed(1)} ${cornerY.toFixed(1)}`,
    `Q ${trunkX.toFixed(1)} ${endY.toFixed(1)}, ${(trunkX + r).toFixed(1)} ${endY.toFixed(1)}`,
    `L ${endX.toFixed(1)} ${endY.toFixed(1)}`,
  ].join(' ');
}

/**
 * 產生邏輯圖（Logic Chart）XMind 風格的圓角直交匯流折線：
 * 從父節點邊緣水平拉出 → 經共用匯流脊柱（spineX）圓角垂直分岔 → 水平接進子節點。
 */
export function buildLogicElbowPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  spineX: number,
  radius = 10
): string {
  const dy = y2 - y1;
  if (Math.abs(dy) < 1) {
    return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }

  const dir1 = spineX >= x1 ? 1 : -1;
  const dir2 = x2 >= spineX ? 1 : -1;
  const signY = dy >= 0 ? 1 : -1;
  const maxR1 = Math.max(0, Math.abs(spineX - x1));
  const maxR2 = Math.max(0, Math.abs(x2 - spineX));
  const maxRY = Math.max(0, Math.abs(dy) / 2);

  const r1 = Math.min(radius, maxR1, maxRY);
  const r2 = Math.min(radius, maxR2, maxRY);

  return [
    `M ${x1.toFixed(1)} ${y1.toFixed(1)}`,
    `L ${(spineX - dir1 * r1).toFixed(1)} ${y1.toFixed(1)}`,
    `Q ${spineX.toFixed(1)} ${y1.toFixed(1)}, ${spineX.toFixed(1)} ${(y1 + signY * r1).toFixed(1)}`,
    `L ${spineX.toFixed(1)} ${(y2 - signY * r2).toFixed(1)}`,
    `Q ${spineX.toFixed(1)} ${y2.toFixed(1)}, ${(spineX + dir2 * r2).toFixed(1)} ${y2.toFixed(1)}`,
    `L ${x2.toFixed(1)} ${y2.toFixed(1)}`,
  ].join(' ');
}
