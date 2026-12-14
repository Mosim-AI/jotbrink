export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export interface TouchPoint2D {
  x: number;
  y: number;
}

/**
 * 計算雙指捏合縮放（Pinch-to-Zoom）＋雙指同步平移的新畫布鏡頭狀態：
 * 保持兩指初始中點所對應的世界座標，在縮放與平移後精準貼合在目前兩指的新中點上。
 */
export function computePinchCamera(params: {
  startCamera: CameraState;
  startP1: TouchPoint2D;
  startP2: TouchPoint2D;
  currP1: TouchPoint2D;
  currP2: TouchPoint2D;
  minZoom?: number;
  maxZoom?: number;
}): CameraState {
  const { startCamera, startP1, startP2, currP1, currP2 } = params;
  const minZoom = params.minZoom ?? 0.25;
  const maxZoom = params.maxZoom ?? 2.4;

  const startMidX = (startP1.x + startP2.x) / 2;
  const startMidY = (startP1.y + startP2.y) / 2;
  const currMidX = (currP1.x + currP2.x) / 2;
  const currMidY = (currP1.y + currP2.y) / 2;

  const startDist = Math.hypot(startP2.x - startP1.x, startP2.y - startP1.y);
  const currDist = Math.hypot(currP2.x - currP1.x, currP2.y - currP1.y);

  const scaleRatio = startDist > 8 ? currDist / startDist : 1;
  const nextZoom = Math.min(maxZoom, Math.max(minZoom, startCamera.zoom * scaleRatio));

  // Keep world point under startMid anchored under currMid
  const worldAnchorX = (startMidX - startCamera.x) / startCamera.zoom;
  const worldAnchorY = (startMidY - startCamera.y) / startCamera.zoom;

  return {
    x: currMidX - worldAnchorX * nextZoom,
    y: currMidY - worldAnchorY * nextZoom,
    zoom: nextZoom,
  };
}
