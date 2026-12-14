import { describe, expect, it } from 'vitest';
import { mergeWorkbooksThreeWay } from '../core/collabSync';
import {
  buildStrokeArrowHeadPaths,
  buildStrokeDashArray,
  constrainShapeEndpoint,
  hexToHsv,
  hitTestInkLayer,
  hsvToHex,
  inkLayerLocalToWorld,
  isPointNearStroke,
  parseFlexibleColorInput,
  resolveSheetInkLayers,
  worldPointToInkLayerLocal,
} from '../core/inkStrokes';
import { computeSheetLayout } from '../core/layout/mindMapLayout';
import { DEFAULT_GLOBAL_SETTINGS, mergeGlobalSettings } from '../core/linkDisplay';
import { getThemeById } from '../core/themes';
import { createBlankWorkbook, getActiveSheet } from '../core/treeOps';
import type { InkLayerItem, StrokeItem } from '../core/types';
import { generateSvgString } from '../io/exportSvg';
import { useSettingsStore } from '../store/useSettingsStore';
import { useWorkbookStore } from '../store/useWorkbookStore';

describe('Phase 11.1: PureRef color parser, saved swatches, geometry, and rotated hit-testing', () => {
  it('parses flexible hex, rgb/rgba, hsl/hsla, bare rgb, and CSS named colors with alpha sync', () => {
    expect(parseFlexibleColorInput('#f80')).toEqual({ hex: '#FF8800' });
    expect(parseFlexibleColorInput('2563eb')).toEqual({ hex: '#2563EB' });
    expect(parseFlexibleColorInput('#FF550080')).toMatchObject({ hex: '#FF5500' });
    expect(parseFlexibleColorInput('#FF550080')?.alpha).toBeCloseTo(128 / 255, 2);

    expect(parseFlexibleColorInput('rgb(34, 197, 94)')).toEqual({ hex: '#22C55E', alpha: undefined });
    expect(parseFlexibleColorInput('rgba(239, 68, 68, 0.45)')).toEqual({
      hex: '#EF4444',
      alpha: 0.45,
    });
    expect(parseFlexibleColorInput('hsl(240, 100%, 50%)')).toEqual({
      hex: '#0000FF',
      alpha: undefined,
    });
    expect(parseFlexibleColorInput('coral')).toEqual({ hex: '#FF7F50' });
    expect(parseFlexibleColorInput('dodgerblue')).toEqual({ hex: '#1E90FF' });
    expect(parseFlexibleColorInput('255, 128, 0')).toEqual({ hex: '#FF8000' });
    expect(parseFlexibleColorInput('not-a-color')).toBeNull();

    const hsv = hexToHsv('#3B82F6');
    expect(hsvToHex(hsv.h, hsv.s, hsv.v)).toBe('#3B82F6');

    const merged = mergeGlobalSettings({
      inkSavedColors: ['#112233', 'invalid', '#aabbcc'],
    });
    expect(merged.inkSavedColors).toEqual(['#112233', '#AABBCC']);
    expect(merged.enableFloatingSearchBar).toBe(false);
  });

  it('builds dashed/arrow geometry, constrains shapes with Shift, and hit-tests rotated layers accurately', () => {
    // Shift constraint: line snaps to 45 deg, circle/rect constrain to equal width & height
    const snappedLine = constrainShapeEndpoint('line', { x: 0, y: 0 }, { x: 100, y: 92 }, true);
    expect(Math.abs(snappedLine.x - snappedLine.y)).toBeLessThan(1);

    const sqRect = constrainShapeEndpoint('rect', { x: 10, y: 20 }, { x: 110, y: 60 }, true);
    expect(Math.abs(sqRect.x - 10)).toBe(Math.abs(sqRect.y - 20));

    const lineStroke: StrokeItem = {
      id: 'st_line',
      tool: 'line',
      color: '#2563EB',
      width: 4,
      opacity: 0.9,
      dashed: true,
      arrowMode: 'both',
      points: [
        { x: 0, y: 0 },
        { x: 120, y: 0 },
      ],
      createdAt: 100,
    };
    expect(buildStrokeDashArray(lineStroke)).toBeDefined();
    expect(buildStrokeArrowHeadPaths(lineStroke).length).toBe(2);

    const rectStroke: StrokeItem = {
      id: 'st_rect',
      tool: 'rect',
      color: '#10B981',
      width: 4,
      opacity: 0.9,
      points: [
        { x: 0, y: 0 },
        { x: 200, y: 120 },
      ],
      createdAt: 101,
    };
    // Hollow rect hits border, misses empty middle so underlying mind-map nodes stay clickable!
    expect(isPointNearStroke(100, 2, rectStroke, 8)).toBe(true);
    expect(isPointNearStroke(100, 60, rectStroke, 8)).toBe(false);
    // Filled rect hits interior too
    expect(isPointNearStroke(100, 60, { ...rectStroke, fillOpacity: 0.14 }, 8)).toBe(true);

    const circleStroke: StrokeItem = {
      id: 'st_circle',
      tool: 'circle',
      color: '#EF4444',
      width: 4,
      opacity: 0.9,
      points: [
        { x: 0, y: 0 },
        { x: 160, y: 160 },
      ],
      createdAt: 102,
    };
    // Hollow circle hits perimeter (x=160, y=80), misses center hole (x=80, y=80)
    expect(isPointNearStroke(160, 80, circleStroke, 8)).toBe(true);
    expect(isPointNearStroke(80, 80, circleStroke, 8)).toBe(false);

    // Layer world <-> local inverse transform & free-rotated hit-test
    const layer: InkLayerItem = {
      id: 'layer_rot',
      name: '旋轉圖層',
      x: 150,
      y: -60,
      rotation: 37.5,
      strokes: [lineStroke],
      createdAt: 100,
      updatedAt: 100,
    };
    const worldMid = inkLayerLocalToWorld(60, 0, layer);
    const backToLocal = worldPointToInkLayerLocal(worldMid.x, worldMid.y, layer);
    expect(backToLocal.x).toBeCloseTo(60, 2);
    expect(backToLocal.y).toBeCloseTo(0, 2);
    expect(hitTestInkLayer(worldMid.x, worldMid.y, layer, 8)).toBe(true);
    expect(hitTestInkLayer(worldMid.x + 250, worldMid.y + 250, layer, 8)).toBe(false);
  });
});

describe('Phase 11.1: Ink layer store lifecycle, free rotation, 3-way merge, SVG export & Outline/Ctrl+F routing', () => {
  it('creates movable/rotatable single layers, freezes pivot on rotate, supports Undo/Duplicate/Merge/SVG export', () => {
    const wb = createBlankWorkbook('圖層測試');
    useWorkbookStore.setState({ workbook: wb, past: [], future: [] });

    const s1: StrokeItem = {
      id: 'st_1',
      tool: 'line',
      color: '#EF4444',
      width: 4.5,
      opacity: 0.85,
      dashed: true,
      arrowMode: 'end',
      points: [
        { x: 20, y: 30 },
        { x: 180, y: 30 },
      ],
      createdAt: 1000,
    };
    const s2: StrokeItem = {
      id: 'st_2',
      tool: 'rect',
      color: '#2563EB',
      width: 4,
      opacity: 0.9,
      fillOpacity: 0.14,
      points: [
        { x: 40, y: 60 },
        { x: 160, y: 140 },
      ],
      createdAt: 1001,
    };
    const s3: StrokeItem = {
      id: 'st_3',
      tool: 'circle',
      color: '#10B981',
      width: 3,
      opacity: 0.7,
      points: [
        { x: 200, y: 40 },
        { x: 280, y: 120 },
      ],
      createdAt: 1002,
    };

    useWorkbookStore.getState().addStrokeToInkLayer('layer_alpha', s1);
    useWorkbookStore.getState().addStrokeToInkLayer('layer_alpha', s2);
    useWorkbookStore.getState().addStrokeToInkLayer('layer_alpha', s3);

    let layers = resolveSheetInkLayers(getActiveSheet(useWorkbookStore.getState().workbook));
    expect(layers.length).toBe(1);
    expect(layers[0].strokes.length).toBe(3);

    // Move & free-rotate (un-snapped arbitrary degree 23.4°)
    useWorkbookStore.getState().updateInkLayerTransform('layer_alpha', { x: 95, y: -40 });
    useWorkbookStore.getState().updateInkLayerTransform('layer_alpha', { rotation: 23.4 });

    layers = resolveSheetInkLayers(getActiveSheet(useWorkbookStore.getState().workbook));
    expect(layers[0].x).toBe(95);
    expect(layers[0].y).toBe(-40);
    expect(layers[0].rotation).toBe(23.4);
    expect(layers[0].pivot).toBeDefined();

    // Undo restores rotation back to 0° while keeping translation
    useWorkbookStore.getState().undo();
    layers = resolveSheetInkLayers(getActiveSheet(useWorkbookStore.getState().workbook));
    expect(layers[0].rotation).toBe(0);
    expect(layers[0].x).toBe(95);
    useWorkbookStore.getState().redo();

    // Duplicate & delete layer
    const dupId = useWorkbookStore.getState().duplicateInkLayer('layer_alpha');
    expect(dupId).toBeTruthy();
    expect(resolveSheetInkLayers(getActiveSheet(useWorkbookStore.getState().workbook)).length).toBe(2);

    // SVG export includes translated/rotated layer + rect + ellipse + dashed + arrow
    const sheetNow = getActiveSheet(useWorkbookStore.getState().workbook);
    const theme = getThemeById(sheetNow.themeId);
    const layout = computeSheetLayout(
      sheetNow,
      {},
      useWorkbookStore.getState().workbook.linkSettings,
      DEFAULT_GLOBAL_SETTINGS
    );
    const svg = generateSvgString(
      sheetNow,
      layout,
      theme,
      useWorkbookStore.getState().workbook.linkSettings,
      DEFAULT_GLOBAL_SETTINGS
    );
    expect(svg).toContain('data-ink-layer-id="layer_alpha"');
    expect(svg).toContain('translate(95.0 -40.0)');
    expect(svg).toContain('rotate(23.40');
    expect(svg).toContain('<rect data-stroke-id="st_2"');
    expect(svg).toContain('<ellipse data-stroke-id="st_3"');
    expect(svg).toContain('stroke-dasharray=');

    // 3-way concurrent merge keeps layers drawn by two different peers simultaneously
    const base = createBlankWorkbook('併發圖層');
    const localWb = structuredClone(base);
    const remoteWb = structuredClone(base);
    getActiveSheet(localWb).inkLayers = [
      { id: 'layer_local', x: 10, y: 0, rotation: 12, strokes: [s1], createdAt: 1, updatedAt: 1 },
    ];
    getActiveSheet(remoteWb).inkLayers = [
      { id: 'layer_remote', x: -20, y: 30, rotation: -15, strokes: [s2], createdAt: 2, updatedAt: 2 },
    ];
    const merged = mergeWorkbooksThreeWay(base, localWb, remoteWb);
    const mergedLayerIds = (getActiveSheet(merged.merged).inkLayers ?? []).map((l) => l.id).sort();
    expect(mergedLayerIds).toEqual(['layer_local', 'layer_remote']);

    // Delete layer & undo
    useWorkbookStore.getState().removeInkLayer(dupId!);
    expect(resolveSheetInkLayers(getActiveSheet(useWorkbookStore.getState().workbook)).length).toBe(1);
    useWorkbookStore.getState().undo();
    expect(resolveSheetInkLayers(getActiveSheet(useWorkbookStore.getState().workbook)).length).toBe(2);
  });

  it('defaults Left Outline Sidebar open & routes Ctrl+F to Outline by default or Floating bar when enabled', () => {
    const wb = createBlankWorkbook('綱要路由測試');
    useSettingsStore.setState({
      settings: mergeGlobalSettings({ enableFloatingSearchBar: false }),
    });
    useWorkbookStore.setState({
      workbook: wb,
      viewMode: 'canvas',
      zenMode: false,
      outlineSidebarOpen: false,
      outlineSearchFocusSeq: 0,
      search: { open: false, query: '', preset: 'all', tagFilter: null, activeMatchIndex: 0 },
    });

    // With enableFloatingSearchBar=false, openSearch() opens & focuses Left Outline Sidebar
    useWorkbookStore.getState().openSearch();
    expect(useWorkbookStore.getState().outlineSidebarOpen).toBe(true);
    expect(useWorkbookStore.getState().outlineSearchFocusSeq).toBe(1);
    expect(useWorkbookStore.getState().search.open).toBe(false);

    // Enabling enableFloatingSearchBar=true routes openSearch() to floating SearchFilterBar
    useSettingsStore.setState({
      settings: mergeGlobalSettings({ enableFloatingSearchBar: true }),
    });
    useWorkbookStore.getState().openSearch();
    expect(useWorkbookStore.getState().search.open).toBe(true);
  });
});
