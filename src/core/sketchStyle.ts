/**
 * 手繪草圖風格（Hand-Drawn Sketch）確定性雜湊微抖演算法：
 * 針對同一節點／連線永遠產生穩定一致的手繪有機線條，重繪不閃動。
 */

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createPrng(seed: string): () => number {
  let state = hashSeed(seed) || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) % 10000) / 10000 - 0.5;
  };
}

/**
 * 將標準 SVG 路徑（M / C / Q / L）中的座標點施加極微幅有機抖動，呈現手繪筆觸感。
 */
export function sketchifySvgPath(d: string, seed: string, amplitude = 2.4): string {
  const rand = createPrng(seed);
  // Keep initial M point steady so branch stays attached cleanly to parent node
  let tokenIndex = 0;
  return d.replace(/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g, (_match, xStr: string, yStr: string) => {
    tokenIndex++;
    const x = Number.parseFloat(xStr);
    const y = Number.parseFloat(yStr);
    if (tokenIndex === 1) {
      return `${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    const jx = x + rand() * amplitude * 2;
    const jy = y + rand() * amplitude * 2;
    return `${jx.toFixed(1)} ${jy.toFixed(1)}`;
  });
}

/**
 * 產生手繪感圓角外框 SVG 路徑（供 SVG 匯出於手繪模式使用）。
 */
export function buildSketchyRectPath(
  x: number,
  y: number,
  w: number,
  h: number,
  rx: number,
  seed: string
): string {
  const rand = createPrng(seed);
  const j = (amp = 1.6) => rand() * amp;
  const r = Math.min(rx, w / 4, h / 4);
  const x2 = x + w;
  const y2 = y + h;
  const mx = x + w / 2;
  const my = y + h / 2;

  return [
    `M ${(x + r + j()).toFixed(1)} ${(y + j()).toFixed(1)}`,
    `Q ${(mx + j(2.5)).toFixed(1)} ${(y + j(2.2)).toFixed(1)}, ${(x2 - r + j()).toFixed(1)} ${(y + j()).toFixed(1)}`,
    `Q ${(x2 + j()).toFixed(1)} ${(y + j()).toFixed(1)}, ${(x2 + j()).toFixed(1)} ${(y + r + j()).toFixed(1)}`,
    `Q ${(x2 + j(2.2)).toFixed(1)} ${(my + j(2.5)).toFixed(1)}, ${(x2 + j()).toFixed(1)} ${(y2 - r + j()).toFixed(1)}`,
    `Q ${(x2 + j()).toFixed(1)} ${(y2 + j()).toFixed(1)}, ${(x2 - r + j()).toFixed(1)} ${(y2 + j()).toFixed(1)}`,
    `Q ${(mx + j(2.5)).toFixed(1)} ${(y2 + j(2.2)).toFixed(1)}, ${(x + r + j()).toFixed(1)} ${(y2 + j()).toFixed(1)}`,
    `Q ${(x + j()).toFixed(1)} ${(y2 + j()).toFixed(1)}, ${(x + j()).toFixed(1)} ${(y2 - r + j()).toFixed(1)}`,
    `Q ${(x + j(2.2)).toFixed(1)} ${(my + j(2.5)).toFixed(1)}, ${(x + j()).toFixed(1)} ${(y + r + j()).toFixed(1)}`,
    `Q ${(x + j()).toFixed(1)} ${(y + j()).toFixed(1)}, ${(x + r + j()).toFixed(1)} ${(y + j()).toFixed(1)}`,
    'Z',
  ].join(' ');
}
