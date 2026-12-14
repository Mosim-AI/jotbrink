import { useEffect, useState } from 'react';

export type ViewportProfile = 'phone' | 'foldable-tablet' | 'desktop';

export interface ViewportState {
  width: number;
  height: number;
  profile: ViewportProfile;
  isPhone: boolean;
  isFoldableTablet: boolean;
  isCompact: boolean; // phone or foldable-tablet (< 1180px)
  isFoldableSquare: boolean; // unfolded foldable inner display (near-square >= 768px)
  isCoarsePointer: boolean;
}

/**
 * 依據螢幕寬高與指標型態分類裝置模式（純函式，方便單元測試）：
 * - < 768px：直屏手機模式（一般手機與摺疊機外屏）
 * - 768px ~ 1179px：摺疊屏內屏／平板模式（近方形大內屏與平板）
 * - >= 1180px：桌面完整雙側欄工作站
 */
export function classifyViewportProfile(
  width: number,
  height: number,
  isCoarsePointer = false
): ViewportState {
  const safeW = Math.max(320, Math.round(width || 1440));
  const safeH = Math.max(320, Math.round(height || 900));

  let profile: ViewportProfile = 'desktop';
  if (safeW < 768) {
    profile = 'phone';
  } else if (safeW < 1180) {
    profile = 'foldable-tablet';
  }

  const aspect = Math.min(safeW, safeH) / Math.max(safeW, safeH);
  const isFoldableSquare = profile === 'foldable-tablet' && aspect >= 0.7;

  return {
    width: safeW,
    height: safeH,
    profile,
    isPhone: profile === 'phone',
    isFoldableTablet: profile === 'foldable-tablet',
    isCompact: profile !== 'desktop',
    isFoldableSquare,
    isCoarsePointer,
  };
}

function readBrowserViewport(): ViewportState {
  if (typeof window === 'undefined') {
    return classifyViewportProfile(1440, 900, false);
  }
  const coarse =
    window.matchMedia?.('(pointer: coarse)')?.matches === true ||
    navigator.maxTouchPoints > 0;
  return classifyViewportProfile(window.innerWidth, window.innerHeight, coarse);
}

/**
 * 即時追蹤視窗尺寸與摺疊屏展開／收合狀態變化。
 */
export function useViewportMode(): ViewportState {
  const [state, setState] = useState<ViewportState>(() => readBrowserViewport());

  useEffect(() => {
    const update = () => {
      const next = readBrowserViewport();
      setState((prev) =>
        prev.width === next.width &&
        prev.height === next.height &&
        prev.profile === next.profile &&
        prev.isCoarsePointer === next.isCoarsePointer
          ? prev
          : next
      );
    };
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return state;
}
