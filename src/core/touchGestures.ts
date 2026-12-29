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

export interface WheelCameraInput {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  ctrlKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  buttons?: number;
  anchorX: number;
  anchorY: number;
  minZoom?: number;
  maxZoom?: number;
}

const WHEEL_LINE_PX = 16;
const WHEEL_PAGE_PX = 400;
const WHEEL_CLAMP_PX = 180;

export function normalizeWheelDelta(delta: number, deltaMode: number): number {
  const scaled =
    deltaMode === 1 ? delta * WHEEL_LINE_PX : deltaMode === 2 ? delta * WHEEL_PAGE_PX : delta;
  return Math.max(-WHEEL_CLAMP_PX, Math.min(WHEEL_CLAMP_PX, scaled));
}

/**
 * 計算畫布滾輪事件的新鏡頭狀態：
 * - 僅按 Ctrl（無 Shift/Meta/Alt 且未按住滑鼠中鍵）：垂直平移（向下滾 → 內容上移，camera.y 減少）
 * - 僅按 Shift（無 Ctrl/Meta/Alt 且未按住滑鼠中鍵）：水平平移（只改 camera.x）
 * - 其餘情況（普通滾輪、Meta、複合修飾鍵、滑鼠中鍵按下）：以游標位置為中心縮放
 */
export function computeWheelCamera(prev: CameraState, input: WheelCameraInput): CameraState {
  const isMiddleButtonPressed = ((input.buttons ?? 0) & 4) !== 0;
  const isCtrlOnly =
    input.ctrlKey && !input.shiftKey && !input.metaKey && !input.altKey && !isMiddleButtonPressed;
  const isShiftOnly =
    input.shiftKey && !input.ctrlKey && !input.metaKey && !input.altKey && !isMiddleButtonPressed;

  if (isCtrlOnly) {
    const dy = -normalizeWheelDelta(input.deltaY, input.deltaMode);
    return {
      ...prev,
      y: prev.y + dy,
    };
  }

  if (isShiftOnly) {
    const dx =
      -normalizeWheelDelta(input.deltaY, input.deltaMode) -
      normalizeWheelDelta(input.deltaX, input.deltaMode);
    return {
      ...prev,
      x: prev.x + dx,
    };
  }

  const minZoom = input.minZoom ?? 0.25;
  const maxZoom = input.maxZoom ?? 2.5;
  const clampedDelta = normalizeWheelDelta(input.deltaY, input.deltaMode);
  const sensitivity = input.ctrlKey || input.metaKey ? 0.0024 : 0.0012;
  const zoomFactor = Math.exp(-clampedDelta * sensitivity);
  const nextZoom = Math.min(maxZoom, Math.max(minZoom, prev.zoom * zoomFactor));
  const ratio = nextZoom / prev.zoom;

  return {
    x: input.anchorX - (input.anchorX - prev.x) * ratio,
    y: input.anchorY - (input.anchorY - prev.y) * ratio,
    zoom: nextZoom,
  };
}
