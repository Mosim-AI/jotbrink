import { t } from '../i18n/messages';
import type { TopicImageAttachment } from './types';

export interface ConstrainedImageDimensions {
  naturalWidth: number;
  naturalHeight: number;
  displayWidth: number;
  displayHeight: number;
}

/**
 * 計算壓縮後的最大像素尺寸與卡片預設顯示尺寸（確保 4K 截圖不膨脹且畫布比例美觀）。
 */
export function computeConstrainedDimensions(
  rawWidth: number,
  rawHeight: number,
  maxDimension = 1280,
  defaultMaxCardWidth = 240
): ConstrainedImageDimensions {
  const safeW = Math.max(1, Math.round(rawWidth || 320));
  const safeH = Math.max(1, Math.round(rawHeight || 200));

  let naturalWidth = safeW;
  let naturalHeight = safeH;

  if (safeW > maxDimension || safeH > maxDimension) {
    const scale = Math.min(maxDimension / safeW, maxDimension / safeH);
    naturalWidth = Math.max(1, Math.round(safeW * scale));
    naturalHeight = Math.max(1, Math.round(safeH * scale));
  }

  const displayWidth = Math.min(defaultMaxCardWidth, Math.max(120, naturalWidth));
  const displayHeight = Math.max(48, Math.round((displayWidth / naturalWidth) * naturalHeight));

  return { naturalWidth, naturalHeight, displayWidth, displayHeight };
}

/**
 * 從瀏覽器剪貼簿（Ctrl+V 截圖／複製圖片）或拖曳事件擷取圖片檔案。
 * 修正 Windows Chromium 同時提供 dt.items 與 dt.files 且各自產生不同 lastModified 時間戳造成重複貼 2 張的問題。
 */
export function extractImagesFromDataTransfer(dt: DataTransfer | null | undefined): File[] {
  if (!dt) return [];
  const results: File[] = [];
  const seen = new Set<string>();

  const pushFile = (file: File | null) => {
    if (!file) return;
    const isImage =
      file.type.startsWith('image/') ||
      /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(file.name);
    if (!isImage) return;
    // Do NOT include file.lastModified — Chromium synthesizes Date.now() per call for clipboard screenshots!
    const key = `${file.name}:${file.size}:${file.type}`;
    if (seen.has(key)) return;
    seen.add(key);
    results.push(file);
  };

  // Prefer dt.items exclusively when it yields image files (dt.files is a duplicate view of the same payload)
  if (dt.items && dt.items.length > 0) {
    for (const item of Array.from(dt.items)) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        pushFile(item.getAsFile());
      }
    }
  }

  if (results.length === 0 && dt.files && dt.files.length > 0) {
    for (const file of Array.from(dt.files)) {
      pushFile(file);
    }
  }

  return results;
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error(t('image.readFailed')));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(t('image.decodeFailed')));
    img.src = src;
  });
}

/**
 * 將剪貼簿截圖或本機拖入圖片自動縮放並壓縮為輕量 DataURL（避免工作簿 JSON 過大），
 * 同時保留足夠解析度供圖片燈箱放大檢視。
 */
export async function compressImageFileToAttachment(
  file: File | Blob,
  options: {
    maxDimension?: number;
    quality?: number;
    name?: string;
    defaultMaxCardWidth?: number;
  } = {}
): Promise<TopicImageAttachment> {
  const maxDimension = options.maxDimension ?? 1280;
  const quality = options.quality ?? 0.84;
  const defaultMaxCardWidth = options.defaultMaxCardWidth ?? 240;
  const rawName =
    options.name ||
    (file instanceof File && file.name
      ? file.name
      : `${t('image.screenshotPrefix')}${new Date().toTimeString().slice(0, 8).replace(/:/g, '')}.png`);

  const rawDataUrl = await readBlobAsDataUrl(file);
  const mime = file.type || 'image/png';

  // Keep SVG & animated GIF intact without canvas rasterization
  if (mime === 'image/svg+xml' || mime === 'image/gif' || typeof document === 'undefined') {
    return {
      dataUrl: rawDataUrl,
      width: defaultMaxCardWidth,
      mimeType: mime,
      name: rawName,
    };
  }

  try {
    const img = await loadImageElement(rawDataUrl);
    const dims = computeConstrainedDimensions(
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      maxDimension,
      defaultMaxCardWidth
    );

    const canvas = document.createElement('canvas');
    canvas.width = dims.naturalWidth;
    canvas.height = dims.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        dataUrl: rawDataUrl,
        width: dims.displayWidth,
        height: dims.displayHeight,
        naturalWidth: dims.naturalWidth,
        naturalHeight: dims.naturalHeight,
        mimeType: mime,
        name: rawName,
      };
    }

    ctx.drawImage(img, 0, 0, dims.naturalWidth, dims.naturalHeight);

    // Prefer WebP (supports transparency + small size); fallback to JPEG or PNG
    let outputMime = mime === 'image/png' ? 'image/webp' : 'image/jpeg';
    let encoded = canvas.toDataURL(outputMime, quality);
    if (!encoded.startsWith(`data:${outputMime}`)) {
      outputMime = mime === 'image/png' ? 'image/png' : 'image/jpeg';
      encoded = canvas.toDataURL(outputMime, quality);
    }

    // If original was already smaller and didn't exceed maxDimension, keep whichever is lighter
    const needsResize =
      (img.naturalWidth || 0) > maxDimension || (img.naturalHeight || 0) > maxDimension;
    const finalDataUrl = !needsResize && rawDataUrl.length < encoded.length ? rawDataUrl : encoded;
    const finalMime = finalDataUrl === rawDataUrl ? mime : outputMime;

    return {
      dataUrl: finalDataUrl,
      width: dims.displayWidth,
      height: dims.displayHeight,
      naturalWidth: dims.naturalWidth,
      naturalHeight: dims.naturalHeight,
      mimeType: finalMime,
      name: rawName,
    };
  } catch {
    return {
      dataUrl: rawDataUrl,
      width: defaultMaxCardWidth,
      mimeType: mime,
      name: rawName,
    };
  }
}
