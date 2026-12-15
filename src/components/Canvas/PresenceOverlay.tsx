import React, { useEffect, useState } from 'react';
import { PenTool } from 'lucide-react';
import { useI18n } from '../../i18n';
import { usePresenceStore } from '../../store/usePresenceStore';

interface PresenceOverlayProps {
  workbookId: string;
  sheetId: string;
  cameraZoom: number;
}

const IDLE_FADE_MS = 5000;

/**
 * Figma 風格多人即時浮動箭頭指標圖層：
 * - 固定於世界座標系統，與心智圖縮放平移完全鎖定對齊
 * - 透過反向縮放維持游標與名稱氣泡恆定清晰尺寸
 * - 帶 CSS 平滑插值緩動；靜止超過 5 秒自動淡出不擋視線
 */
export const PresenceOverlay: React.FC<PresenceOverlayProps> = React.memo(
  ({ workbookId, sheetId, cameraZoom }) => {
    const { t } = useI18n();
    const peersMap = usePresenceStore((s) => s.peers);
    const [now, setNow] = useState(() => Date.now());

    const activePeers = Object.values(peersMap).filter(
      (p) =>
        p.workbookId === workbookId &&
        (!p.sheetId || p.sheetId === sheetId) &&
        typeof p.worldX === 'number' &&
        typeof p.worldY === 'number'
    );

    useEffect(() => {
      if (activePeers.length === 0) return;
      const timer = setInterval(() => setNow(Date.now()), 800);
      return () => clearInterval(timer);
    }, [activePeers.length]);

    if (activePeers.length === 0) return null;

    const invScale = 1 / Math.max(0.25, Math.min(2.5, cameraZoom));

    return (
      <div
        data-presence-cursors-layer
        className="pointer-events-none absolute left-0 top-0"
        style={{ zIndex: 48 }}
      >
        {activePeers.map((peer) => {
          const idleMs = now - peer.lastCursorMoveAt;
          const isIdle = idleMs > IDLE_FADE_MS;
          const isDeepIdle = idleMs > IDLE_FADE_MS + 3500;
          const opacity = isDeepIdle ? 0 : isIdle ? 0.22 : 1;

          return (
            <div
              key={peer.clientId}
              data-peer-cursor={peer.clientId}
              data-peer-name={peer.name}
              style={{
                transform: `translate3d(${peer.worldX}px, ${peer.worldY}px, 0) scale(${invScale})`,
                transformOrigin: '0 0',
                opacity,
                transition: 'transform 85ms linear, opacity 450ms ease',
              }}
              className="absolute left-0 top-0 will-change-transform"
            >
              {/* Crisp Figma-style Arrow Pointer */}
              <svg
                width="20"
                height="22"
                viewBox="0 0 20 22"
                fill="none"
                className="drop-shadow-[0_2px_4px_rgba(15,23,42,0.35)]"
              >
                <path
                  d="M2.2 1.8L17.4 10.6L10.3 12.2L7.3 19.3L2.2 1.8Z"
                  fill={peer.color}
                  stroke="#FFFFFF"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
              </svg>

              {/* Collaborator Name Pill */}
              <div
                style={{ backgroundColor: peer.color }}
                className="ml-3.5 -mt-1.5 inline-flex items-center gap-1 rounded-full border border-white/85 px-2 py-0.5 text-[11px] font-bold whitespace-nowrap text-white shadow-md"
              >
                {peer.drawingTool && <PenTool className="h-2.5 w-2.5 shrink-0" />}
                <span>{peer.name}</span>
                {peer.editingTopicId && (
                  <span className="rounded bg-black/20 px-1 text-[9px]">
                    {t('canvas.presence.editingShort')}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  }
);

PresenceOverlay.displayName = 'PresenceOverlay';
