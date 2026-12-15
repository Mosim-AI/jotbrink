import React, { useEffect, useState } from 'react';
import { Download, Maximize2, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { TopicImageAttachment } from '../../core/types';
import { useI18n } from '../../i18n';

interface ImageLightboxModalProps {
  image: TopicImageAttachment | null;
  onClose: () => void;
}

export const ImageLightboxModal: React.FC<ImageLightboxModalProps> = ({ image, onClose }) => {
  const { t } = useI18n();
  const [scale, setScale] = useState(1);

  useEffect(() => {
    setScale(1);
  }, [image?.dataUrl]);

  useEffect(() => {
    if (!image) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === '+' || e.key === '=') {
        setScale((s) => Math.min(3, +(s + 0.25).toFixed(2)));
      } else if (e.key === '-') {
        setScale((s) => Math.max(0.5, +(s - 0.25).toFixed(2)));
      } else if (e.key === '0') {
        setScale(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [image, onClose]);

  if (!image) return null;

  const handleDownload = () => {
    const a = document.createElement('a');
    a.href = image.dataUrl;
    a.download = image.name || 'jotbrink-image.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div
      data-image-lightbox="open"
      onClick={onClose}
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-slate-950/85 p-6 backdrop-blur-sm"
    >
      {/* Top Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="mb-4 flex w-full max-w-4xl items-center justify-between rounded-xl border border-white/15 bg-slate-900/90 px-4 py-2 text-xs text-slate-200 shadow-2xl"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate font-semibold">{image.name || t('lightbox.defaultTitle')}</span>
          {image.naturalWidth && image.naturalHeight && (
            <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
              {image.naturalWidth} × {image.naturalHeight}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.5, +(s - 0.25).toFixed(2)))}
            title={t('lightbox.zoomOut')}
            className="rounded-lg p-1.5 hover:bg-white/10"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="w-11 text-center font-mono text-[11px] font-semibold">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(3, +(s + 0.25).toFixed(2)))}
            title={t('lightbox.zoomIn')}
            className="rounded-lg p-1.5 hover:bg-white/10"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setScale(1)}
            title={t('lightbox.resetZoom')}
            className="rounded-lg p-1.5 hover:bg-white/10"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          <div className="mx-1 h-4 w-px bg-white/15" />
          <button
            type="button"
            onClick={handleDownload}
            title={t('lightbox.downloadTitle')}
            className="flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-500"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{t('common.download')}</span>
          </button>
          <button
            type="button"
            data-lightbox-close
            onClick={onClose}
            title={t('lightbox.closeTitle')}
            className="ml-1 rounded-lg p-1.5 hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Image Canvas */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[82vh] max-w-[92vw] items-center justify-center overflow-auto rounded-2xl border border-white/10 bg-black/40 p-3 shadow-2xl"
      >
        <img
          src={image.dataUrl}
          alt={image.name || 'lightbox preview'}
          style={{
            transform: `scale(${scale})`,
            transformOrigin: 'center center',
          }}
          className="max-h-[76vh] max-w-[86vw] rounded-lg object-contain transition-transform duration-150"
        />
      </div>
    </div>
  );
};
