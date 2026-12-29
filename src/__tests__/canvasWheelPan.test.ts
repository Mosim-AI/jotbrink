import { describe, expect, it } from 'vitest';
import { computeWheelCamera, normalizeWheelDelta, type CameraState } from '../core/touchGestures';
import { t } from '../i18n/messages';

const BASE_CAMERA: CameraState = { x: 120, y: 240, zoom: 1.25 };

function wheelInput(overrides: Partial<Parameters<typeof computeWheelCamera>[1]> = {}) {
  return {
    deltaX: 0,
    deltaY: 100,
    deltaMode: 0,
    ctrlKey: false,
    shiftKey: false,
    metaKey: false,
    altKey: false,
    buttons: 0,
    anchorX: 400,
    anchorY: 300,
    minZoom: 0.25,
    maxZoom: 2.5,
    ...overrides,
  };
}

describe('Canvas wheel interaction (Task 01)', () => {
  it('pans vertically with Ctrl+wheel alone: down moves content up (decreases Y), X and zoom unchanged', () => {
    const down = computeWheelCamera(BASE_CAMERA, wheelInput({ ctrlKey: true, deltaY: 100 }));
    expect(down.x).toBe(BASE_CAMERA.x);
    expect(down.zoom).toBe(BASE_CAMERA.zoom);
    expect(down.y).toBe(BASE_CAMERA.y - 100);

    const up = computeWheelCamera(BASE_CAMERA, wheelInput({ ctrlKey: true, deltaY: -80 }));
    expect(up.x).toBe(BASE_CAMERA.x);
    expect(up.zoom).toBe(BASE_CAMERA.zoom);
    expect(up.y).toBe(BASE_CAMERA.y + 80);
  });

  it('pans horizontally with Shift+wheel alone: only X changes, Y and zoom unchanged', () => {
    const right = computeWheelCamera(BASE_CAMERA, wheelInput({ shiftKey: true, deltaY: 90 }));
    expect(right.y).toBe(BASE_CAMERA.y);
    expect(right.zoom).toBe(BASE_CAMERA.zoom);
    expect(right.x).toBe(BASE_CAMERA.x - 90);

    const withDeltaX = computeWheelCamera(
      BASE_CAMERA,
      wheelInput({ shiftKey: true, deltaX: 40, deltaY: -20 })
    );
    expect(withDeltaX.y).toBe(BASE_CAMERA.y);
    expect(withDeltaX.zoom).toBe(BASE_CAMERA.zoom);
    expect(withDeltaX.x).toBe(BASE_CAMERA.x - 20);
  });

  it('zooms around cursor position on plain wheel without changing world anchor under cursor', () => {
    const anchorX = 420;
    const anchorY = 280;
    const worldXBefore = (anchorX - BASE_CAMERA.x) / BASE_CAMERA.zoom;
    const worldYBefore = (anchorY - BASE_CAMERA.y) / BASE_CAMERA.zoom;

    const next = computeWheelCamera(
      BASE_CAMERA,
      wheelInput({ deltaY: -100, anchorX, anchorY })
    );
    expect(next.zoom).toBeGreaterThan(BASE_CAMERA.zoom);

    const worldXAfter = (anchorX - next.x) / next.zoom;
    const worldYAfter = (anchorY - next.y) / next.zoom;
    expect(worldXAfter).toBeCloseTo(worldXBefore, 6);
    expect(worldYAfter).toBeCloseTo(worldYBefore, 6);
  });

  it('preserves zoom behavior for Meta, composite modifiers, and middle mouse button press', () => {
    const cases = [
      { metaKey: true },
      { ctrlKey: true, shiftKey: true },
      { ctrlKey: true, altKey: true },
      { shiftKey: true, altKey: true },
      { ctrlKey: true, metaKey: true },
      { shiftKey: true, metaKey: true },
      { ctrlKey: true, buttons: 4 },
      { shiftKey: true, buttons: 4 },
    ];

    for (const mod of cases) {
      const next = computeWheelCamera(BASE_CAMERA, wheelInput({ deltaY: -100, ...mod }));
      expect(next.zoom).toBeGreaterThan(BASE_CAMERA.zoom);
    }
  });

  it('normalizes pixel, line, and page wheel delta modes and clamps extreme bursts', () => {
    expect(normalizeWheelDelta(100, 0)).toBe(100);
    expect(normalizeWheelDelta(3, 1)).toBe(48);
    expect(normalizeWheelDelta(1, 2)).toBe(180);
    expect(normalizeWheelDelta(-1, 2)).toBe(-180);
    expect(normalizeWheelDelta(500, 0)).toBe(180);

    const linePan = computeWheelCamera(
      BASE_CAMERA,
      wheelInput({ ctrlKey: true, deltaY: 3, deltaMode: 1 })
    );
    expect(linePan.y).toBe(BASE_CAMERA.y - 48);
    expect(linePan.x).toBe(BASE_CAMERA.x);
    expect(linePan.zoom).toBe(BASE_CAMERA.zoom);

    const pagePan = computeWheelCamera(
      BASE_CAMERA,
      wheelInput({ ctrlKey: true, deltaY: 1, deltaMode: 2 })
    );
    expect(pagePan.y).toBe(BASE_CAMERA.y - 180);

    const lineHorizontal = computeWheelCamera(
      BASE_CAMERA,
      wheelInput({ shiftKey: true, deltaY: 4, deltaMode: 1 })
    );
    expect(lineHorizontal.x).toBe(BASE_CAMERA.x - 64);
  });

  it('clamps zoom to [minZoom, maxZoom]', () => {
    const zoomedOut = computeWheelCamera(
      { x: 0, y: 0, zoom: 0.25 },
      wheelInput({ deltaY: 180 })
    );
    expect(zoomedOut.zoom).toBe(0.25);

    const zoomedIn = computeWheelCamera(
      { x: 0, y: 0, zoom: 2.5 },
      wheelInput({ deltaY: -180 })
    );
    expect(zoomedIn.zoom).toBe(2.5);
  });

  it('updates zoom/pan shortcut labels consistently across en, zh-TW, and zh-CN', () => {
    expect(t('toolbar.shortcuts.zoom.keys', undefined, 'en')).toContain('Ctrl');
    expect(t('toolbar.shortcuts.zoom.keys', undefined, 'en')).toContain('Shift');
    expect(t('toolbar.shortcuts.zoom.keys', undefined, 'en')).toContain('0');
    expect(t('toolbar.shortcuts.zoom.desc', undefined, 'en')).toContain('Pan Y');

    expect(t('toolbar.shortcuts.zoom.keys', undefined, 'zh-TW')).toContain('Ctrl');
    expect(t('toolbar.shortcuts.zoom.keys', undefined, 'zh-TW')).toContain('Shift');
    expect(t('toolbar.shortcuts.zoom.keys', undefined, 'zh-TW')).toContain('0');
    expect(t('toolbar.shortcuts.zoom.desc', undefined, 'zh-TW')).toContain('縱移');

    expect(t('toolbar.shortcuts.zoom.keys', undefined, 'zh-CN')).toContain('Ctrl');
    expect(t('toolbar.shortcuts.zoom.keys', undefined, 'zh-CN')).toContain('Shift');
    expect(t('toolbar.shortcuts.zoom.keys', undefined, 'zh-CN')).toContain('0');
    expect(t('toolbar.shortcuts.zoom.desc', undefined, 'zh-CN')).toContain('纵移');
  });
});
