import { describe, expect, it } from 'vitest';
import { computeConstrainedDimensions } from '../core/imageUtils';
import { computeSheetLayout } from '../core/layout/mindMapLayout';
import {
  buildCubicRelationshipGeometry,
  computeRelationshipsLayout,
} from '../core/layout/visualElementsLayout';
import {
  hasLatexMath,
  renderTextWithMathToHtml,
  tokenizeMathText,
} from '../core/mathRender';
import { buildSketchyRectPath, sketchifySvgPath } from '../core/sketchStyle';
import { DEFAULT_GLOBAL_SETTINGS } from '../core/linkDisplay';
import { getThemeById } from '../core/themes';
import { createWelcomeWorkbook, getActiveSheet } from '../core/treeOps';
import { generateSvgString } from '../io/exportSvg';
import { exportWorkbookToXmindBlob, importXmindArchive } from '../io/xmindCodec';

const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('Phase 9: Image Paste, Cubic Bezier Relationships, LaTeX Math & Hand-Drawn Sketch', () => {
  it('constrains oversized 4K screenshots proportionally while preserving compact card display dimensions', () => {
    const dims4k = computeConstrainedDimensions(3840, 2160, 1280, 240);
    expect(dims4k.naturalWidth).toBe(1280);
    expect(dims4k.naturalHeight).toBe(720);
    expect(dims4k.displayWidth).toBe(240);
    expect(dims4k.displayHeight).toBe(135);

    const dimsSmall = computeConstrainedDimensions(100, 50, 1280, 240);
    expect(dimsSmall.naturalWidth).toBe(100);
    expect(dimsSmall.naturalHeight).toBe(50);
    expect(dimsSmall.displayWidth).toBe(120);
  });

  it('computes cubic Bezier relationship curves with custom control point offsets and reflects them in SVG & XMind export', async () => {
    const wb = createWelcomeWorkbook();
    const sheet = getActiveSheet(wb);
    const [b1, b2] = sheet.topics[sheet.rootTopicId].childrenIds;

    sheet.relationships = [
      {
        id: 'rel_custom_1',
        sourceTopicId: b1,
        targetTopicId: b2,
        title: '雙向依賴',
        dashed: true,
        cp1Offset: { dx: 180, dy: -140 },
        cp2Offset: { dx: -160, dy: -120 },
      },
    ];
    sheet.topics[b1].image = {
      dataUrl: TINY_PNG_DATA_URL,
      width: 220,
      height: 120,
      name: 'demo.png',
    };

    const theme = getThemeById(sheet.themeId);
    const layout = computeSheetLayout(sheet, {}, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    const rels = computeRelationshipsLayout(sheet, layout, theme);

    expect(rels).toHaveLength(1);
    expect(rels[0].hasCustomCurve).toBe(true);
    expect(rels[0].path).toContain(' C ');
    expect(rels[0].cp1x).toBeCloseTo(rels[0].x1 + 180, 1);
    expect(rels[0].cp1y).toBeCloseTo(rels[0].y1 - 140, 1);
    expect(rels[0].cp2x).toBeCloseTo(rels[0].x2 - 160, 1);
    expect(rels[0].cp2y).toBeCloseTo(rels[0].y2 - 120, 1);

    // Direct cubic midpoint verification at t = 0.5
    const checkGeom = buildCubicRelationshipGeometry(0, 0, 100, 0, { dx: 0, dy: -80 }, { dx: 0, dy: -80 });
    expect(checkGeom.midX).toBeCloseTo(50, 1);
    expect(checkGeom.midY).toBeCloseTo(-60, 1);

    // SVG export includes both custom cubic curve AND embedded topic image
    const svg = generateSvgString(sheet, layout, theme, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    expect(svg).toContain(rels[0].path);
    expect(svg).toContain(TINY_PNG_DATA_URL);

    // XMind round-trip preserves custom relationship controlPoints & embedded image width
    const blob = await exportWorkbookToXmindBlob(wb);
    const ab = await blob.arrayBuffer();
    const reimported = await importXmindArchive(ab, 'curve-test.xmind');
    const reSheet = getActiveSheet(reimported);
    expect(reSheet.relationships).toHaveLength(1);
    expect(reSheet.relationships![0].cp1Offset).toEqual({ dx: 180, dy: -140 });
    expect(reSheet.relationships![0].cp2Offset).toEqual({ dx: -160, dy: -120 });
    const reImgTopic = Object.values(reSheet.topics).find((t) => Boolean(t.image?.dataUrl));
    expect(reImgTopic?.image?.width).toBe(220);
  });

  it('parses and renders LaTeX inline/display formulas with KaTeX while ignoring currency amounts', () => {
    expect(hasLatexMath('質能守恆 $E = mc^2$ 公式')).toBe(true);
    expect(hasLatexMath('總和：$$\\sum_{i=1}^{n} i$$')).toBe(true);
    expect(hasLatexMath('價格 \\$100 與 \\$200 方案')).toBe(false);
    expect(hasLatexMath('預算 $100 與 $200 比較')).toBe(false);

    const tokens = tokenizeMathText('公式 $a^2 + b^2 = c^2$ 完成');
    expect(tokens).toEqual([
      { type: 'text', content: '公式 ' },
      { type: 'inline-math', content: 'a^2 + b^2 = c^2' },
      { type: 'text', content: ' 完成' },
    ]);

    const html = renderTextWithMathToHtml('歐拉公式 $e^{i\\pi} + 1 = 0$');
    expect(html).toContain('katex');
    expect(html).toContain('歐拉公式 ');
  });

  it('generates deterministic hand-drawn sketch SVG paths and exports hand-drawn sheet outlines cleanly', () => {
    const basePath = 'M 10.0 20.0 C 40.0 20.0, 60.0 80.0, 100.0 80.0';
    const sketchA = sketchifySvgPath(basePath, 'edge-1', 2.4);
    const sketchB = sketchifySvgPath(basePath, 'edge-1', 2.4);
    const sketchOther = sketchifySvgPath(basePath, 'edge-2', 2.4);

    expect(sketchA).toBe(sketchB);
    expect(sketchA).not.toBe(basePath);
    expect(sketchA).not.toBe(sketchOther);

    const rectSketch = buildSketchyRectPath(0, 0, 160, 48, 10, 'topic-1');
    expect(rectSketch.startsWith('M ')).toBe(true);
    expect(rectSketch.endsWith(' Z')).toBe(true);

    const wb = createWelcomeWorkbook();
    const sheet = getActiveSheet(wb);
    sheet.handDrawn = true;
    const theme = getThemeById(sheet.themeId);
    const layout = computeSheetLayout(sheet, {}, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    const svg = generateSvgString(sheet, layout, theme, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    expect(svg).toContain('data-topic-id');
    // Hand-drawn mode uses <path d="M ... Q ... Z"> for nodes instead of plain <rect>
    expect(svg).toContain(' Z" fill=');
  });
});
