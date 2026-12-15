import React, { useRef } from 'react';
import type { MindMapTheme } from '../../core/themes';
import type { LayoutResult } from '../../core/types';
import { useI18n } from '../../i18n';

interface MinimapProps {
  layout: LayoutResult;
  theme: MindMapTheme;
  camera: { x: number; y: number; zoom: number };
  viewportSize: { width: number; height: number };
  onJumpToWorld: (worldX: number, worldY: number) => void;
}

const MAP_W = 200;
const MAP_H = 128;
const PAD = 60;

export const Minimap: React.FC<MinimapProps> = ({
  layout,
  theme,
  camera,
  viewportSize,
  onJumpToWorld,
}) => {
  const { t } = useI18n();
  const draggingRef = useRef(false);
  const svgRef = useRef<SVGSVGElement>(null);

  const { bounds, nodeList } = layout;
  const worldMinX = bounds.minX - PAD;
  const worldMinY = bounds.minY - PAD;
  const worldW = Math.max(300, bounds.width + PAD * 2);
  const worldH = Math.max(200, bounds.height + PAD * 2);

  const scale = Math.min((MAP_W - 12) / worldW, (MAP_H - 12) / worldH);
  const offsetX = (MAP_W - worldW * scale) / 2;
  const offsetY = (MAP_H - worldH * scale) / 2;

  const toMiniX = (wx: number) => offsetX + (wx - worldMinX) * scale;
  const toMiniY = (wy: number) => offsetY + (wy - worldMinY) * scale;

  // Current visible world viewport rectangle
  const viewWorldX = -camera.x / camera.zoom;
  const viewWorldY = -camera.y / camera.zoom;
  const viewWorldW = viewportSize.width / camera.zoom;
  const viewWorldH = viewportSize.height / camera.zoom;

  const vpX = toMiniX(viewWorldX);
  const vpY = toMiniY(viewWorldY);
  const vpW = Math.max(14, viewWorldW * scale);
  const vpH = Math.max(10, viewWorldH * scale);

  const handlePointer = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    const wx = (mx - offsetX) / scale + worldMinX;
    const wy = (my - offsetY) / scale + worldMinY;
    onJumpToWorld(wx, wy);
  };

  return (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      className={`pointer-events-auto absolute bottom-14 right-4 z-30 overflow-hidden rounded-xl border shadow-xl backdrop-blur-md ${
        theme.isDark
          ? 'border-slate-700/80 bg-slate-900/90'
          : 'border-slate-200/90 bg-white/90'
      }`}
    >
      <svg
        ref={svgRef}
        aria-label={t('canvas.minimap.ariaLabel')}
        width={MAP_W}
        height={MAP_H}
        onMouseDown={(e) => {
          draggingRef.current = true;
          handlePointer(e.clientX, e.clientY);
        }}
        onMouseMove={(e) => {
          if (draggingRef.current) handlePointer(e.clientX, e.clientY);
        }}
        onMouseUp={() => {
          draggingRef.current = false;
        }}
        onMouseLeave={() => {
          draggingRef.current = false;
        }}
        className="block cursor-crosshair"
      >
        {nodeList.map((n) => {
          const fill =
            n.depth === 0
              ? theme.rootBg
              : theme.branchColors[Math.abs(n.branchColorIndex) % theme.branchColors.length] ??
                theme.selectionRing;
          return (
            <rect
              key={n.id}
              x={toMiniX(n.x)}
              y={toMiniY(n.y)}
              width={Math.max(4, n.width * scale)}
              height={Math.max(2.5, n.height * scale)}
              rx={1.5}
              fill={fill}
              opacity={n.depth === 0 ? 0.95 : 0.72}
            />
          );
        })}

        <rect
          x={vpX}
          y={vpY}
          width={vpW}
          height={vpH}
          rx={3}
          fill="rgba(99, 102, 241, 0.14)"
          stroke="#6366F1"
          strokeWidth={1.5}
        />
      </svg>
    </div>
  );
};
