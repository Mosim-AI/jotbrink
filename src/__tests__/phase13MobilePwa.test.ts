import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { computePinchCamera } from '../core/touchGestures';
import { classifyViewportProfile } from '../core/useViewportMode';

const ROOT_DIR = path.resolve(process.cwd());

describe('Phase 13: Mobile / Foldable PWA, Adaptive Viewport & Touch Pinch-Zoom', () => {
  it('starts the production image using the locked local TypeScript loader without npm', async () => {
    const read = (file: string) => fs.readFile(path.join(ROOT_DIR, file), 'utf8');
    const pkg = JSON.parse(await read('package.json'));
    const lock = JSON.parse(await read('package-lock.json'));
    expect(pkg.dependencies.tsx).toBeTruthy();
    expect(lock.packages[''].dependencies.tsx).toBe(pkg.dependencies.tsx);
    expect(lock.packages['node_modules/tsx'].dev).not.toBe(true);

    const dockerfile = await read('deploy/Dockerfile');
    expect(dockerfile).toContain('npm ci --omit=dev');
    expect(dockerfile).not.toContain('npm install tsx');
    expect(dockerfile).toContain('CMD ["node", "--import", "tsx", "server/serve.ts"]');
    expect(dockerfile).not.toContain('COPY . .');
  });

  it('classifies portrait phone, unfolded foldable/tablet, and desktop accurately', () => {
    const phonePortrait = classifyViewportProfile(390, 844, true);
    expect(phonePortrait.profile).toBe('phone');
    expect(phonePortrait.isPhone).toBe(true);
    expect(phonePortrait.isCompact).toBe(true);
    expect(phonePortrait.isFoldableSquare).toBe(false);

    const foldableCover = classifyViewportProfile(384, 840, true);
    expect(foldableCover.profile).toBe('phone');

    const foldableUnfolded = classifyViewportProfile(840, 900, true);
    expect(foldableUnfolded.profile).toBe('foldable-tablet');
    expect(foldableUnfolded.isFoldableTablet).toBe(true);
    expect(foldableUnfolded.isCompact).toBe(true);
    expect(foldableUnfolded.isFoldableSquare).toBe(true);

    const desktop = classifyViewportProfile(1440, 900, false);
    expect(desktop.profile).toBe('desktop');
    expect(desktop.isCompact).toBe(false);
    expect(desktop.isPhone).toBe(false);
  });

  it('computes two-finger pinch-to-zoom and pan while preserving the exact world midpoint anchor', () => {
    const startCam = { x: 200, y: 150, zoom: 1.0 };
    const startP1 = { x: 300, y: 400 };
    const startP2 = { x: 400, y: 400 };
    // Midpoint starts at (350, 400) -> world anchor is ((350-200)/1, (400-150)/1) = (150, 250)

    // Spread fingers 2x apart AND pan midpoint to (380, 440)
    const next = computePinchCamera({
      startCamera: startCam,
      startP1,
      startP2,
      currP1: { x: 280, y: 440 },
      currP2: { x: 480, y: 440 },
    });

    expect(next.zoom).toBeCloseTo(2.0, 4);
    // World anchor (150, 250) must map to new screen midpoint (380, 440):
    expect(150 * next.zoom + next.x).toBeCloseTo(380, 2);
    expect(250 * next.zoom + next.y).toBeCloseTo(440, 2);

    // Clamping check at maxZoom & minZoom
    const clampedMax = computePinchCamera({
      startCamera: startCam,
      startP1,
      startP2,
      currP1: { x: 0, y: 400 },
      currP2: { x: 1000, y: 400 },
      maxZoom: 2.4,
    });
    expect(clampedMax.zoom).toBe(2.4);

    const clampedMin = computePinchCamera({
      startCamera: startCam,
      startP1: { x: 0, y: 400 },
      startP2: { x: 1000, y: 400 },
      currP1: { x: 495, y: 400 },
      currP2: { x: 505, y: 400 },
      minZoom: 0.25,
    });
    expect(clampedMin.zoom).toBe(0.25);
  });

  it('ships valid installable PWA manifest, PNG/SVG icons, safe service worker, and Docker deploy files', async () => {
    const manifestPath = path.join(ROOT_DIR, 'public', 'manifest.webmanifest');
    const manifestRaw = await fs.readFile(manifestPath, 'utf-8');
    const manifest = JSON.parse(manifestRaw) as {
      name: string;
      display: string;
      icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
    };

    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.some((i) => i.sizes === '192x192' && i.type === 'image/png')).toBe(true);
    expect(manifest.icons.some((i) => i.sizes === '512x512' && i.type === 'image/png')).toBe(true);
    expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);

    // Every icon file referenced in manifest must exist on disk
    for (const icon of manifest.icons) {
      const rel = icon.src.replace(/^\/+/, '');
      const full = path.join(ROOT_DIR, 'public', rel);
      const stat = await fs.stat(full);
      expect(stat.size).toBeGreaterThan(200);
    }

    // Service Worker must bypass /api/ and /ws/ so live sync/MCP stays untouched
    const swRaw = await fs.readFile(path.join(ROOT_DIR, 'public', 'sw.js'), 'utf-8');
    expect(swRaw).toContain("'/api/'");
    expect(swRaw).toContain("'/ws/'");
    expect(swRaw).toContain('jotbrink-pwa-v1');

    // Remote deploy templates exist
    const composeRaw = await fs.readFile(path.join(ROOT_DIR, 'deploy', 'docker-compose.yml'), 'utf-8');
    expect(composeRaw).toContain('JOTBRINK_CONFIG_DIR=/data');
  });
});
