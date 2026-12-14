import React from 'react';
import { sketchifySvgPath } from '../../core/sketchStyle';
import type { MindMapTheme } from '../../core/themes';
import type { LayoutEdge } from '../../core/types';

interface EdgeLayerProps {
  edges: LayoutEdge[];
  theme: MindMapTheme;
  handDrawn?: boolean;
}

export const EdgeLayer: React.FC<EdgeLayerProps> = React.memo(
  ({ edges, theme, handDrawn = false }) => {
    return (
      <svg
        className="pointer-events-none absolute left-0 top-0 overflow-visible"
        width="1"
        height="1"
      >
        {edges.map((edge) => {
          const color =
            theme.branchColors[Math.abs(edge.branchColorIndex) % theme.branchColors.length] ??
            theme.branchColors[0];
          const pathData = handDrawn ? sketchifySvgPath(edge.path, edge.id, 2.3) : edge.path;

          if (edge.kind === 'tapered') {
            return (
              <path
                key={edge.id}
                d={pathData}
                fill={color}
                stroke={handDrawn ? color : undefined}
                strokeWidth={handDrawn ? 0.9 : undefined}
                opacity={0.92}
                className="transition-all duration-150"
              />
            );
          }

          return (
            <path
              key={edge.id}
              d={pathData}
              fill="none"
              stroke={color}
              strokeWidth={handDrawn ? 2.5 : edge.kind === 'tree-elbow' ? 2 : 2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={0.88}
              className="transition-all duration-150"
            />
          );
        })}
      </svg>
    );
  }
);

EdgeLayer.displayName = 'EdgeLayer';
