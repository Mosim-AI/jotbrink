import { t } from '../i18n/messages';

/**
 * 將心智圖（含塗鴉圖層）SVG 字串即時轉繪為高解析 PNG Data URL（供多模態 AI Agent 與 MCP 視覺快照使用）。
 */
export async function renderSvgToPngDataUrl(
  svgString: string,
  options: { scale?: number; maxDimension?: number } = {}
): Promise<string> {
  const baseScale = options.scale ?? 2;
  const maxDim = options.maxDimension ?? 2048;
  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(t('io.pngSnapshotFailed')));
      image.src = url;
    });

    const natW = Math.max(1, img.naturalWidth || 1200);
    const natH = Math.max(1, img.naturalHeight || 800);
    const maxScale = Math.min(baseScale, maxDim / Math.max(natW, natH));
    const effectiveScale = Math.max(0.5, maxScale);
    const width = Math.max(1, Math.round(natW * effectiveScale));
    const height = Math.max(1, Math.round(natH * effectiveScale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error(t('io.canvas2dFailed'));
    }

    ctx.scale(effectiveScale, effectiveScale);
    ctx.drawImage(img, 0, 0);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function exportSvgToPng(
  svgString: string,
  filename: string,
  scale = 2
): Promise<void> {
  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(t('io.pngConvertFailed')));
      image.src = url;
    });

    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error(t('io.canvas2dFailed'));
    }

    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error(t('io.pngExportFailed')));
      }, 'image/png');
    });

    const downloadUrl = URL.createObjectURL(pngBlob);
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(downloadUrl);
  } finally {
    URL.revokeObjectURL(url);
  }
}
