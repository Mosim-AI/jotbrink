import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Grid,
  Moon,
  Pause,
  Play,
  Sun,
  X,
} from 'lucide-react';
import { buildPitchSlides, type PitchChildCard } from '../../core/pitchSlides';
import { handleExternalLinkClick } from '../../core/openExternalLink';
import { getMarkerLabel, MARKER_MAP } from '../../core/markers';
import type { MindMapTheme } from '../../core/themes';
import type { Sheet } from '../../core/types';
import { useI18n } from '../../i18n';

interface PitchModeOverlayProps {
  open: boolean;
  sheet: Sheet;
  theme: MindMapTheme;
  onClose: () => void;
}

export const PitchModeOverlay: React.FC<PitchModeOverlayProps> = ({
  open,
  sheet,
  theme,
  onClose,
}) => {
  const { t, locale } = useI18n();
  const slides = useMemo(() => (open ? buildPitchSlides(sheet, locale) : []), [open, sheet, locale]);
  const [index, setIndex] = useState(0);
  const [cinemaDark, setCinemaDark] = useState(true);
  const [showGrid, setShowGrid] = useState(false);
  const [autoPlay, setAutoPlay] = useState(false);

  useEffect(() => {
    if (open) {
      setIndex(0);
      setShowGrid(false);
      setAutoPlay(false);
    }
  }, [open, sheet.id]);

  // Auto-advance timer when enabled
  useEffect(() => {
    if (!open || !autoPlay || slides.length <= 1) return;
    const id = setInterval(() => {
      setIndex((curr) => (curr + 1 < slides.length ? curr + 1 : 0));
    }, 6000);
    return () => clearInterval(id);
  }, [open, autoPlay, slides.length]);

  // Keyboard presenter navigation (capture phase so keys never leak to canvas behind Pitch Mode)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (showGrid) setShowGrid(false);
        else onClose();
      } else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'Enter' || e.key === 'PageDown') {
        e.preventDefault();
        e.stopPropagation();
        setShowGrid(false);
        setIndex((i) => Math.min(slides.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        e.stopPropagation();
        setShowGrid(false);
        setIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        e.stopPropagation();
        setIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        e.stopPropagation();
        setIndex(Math.max(0, slides.length - 1));
      } else if (e.key.toLowerCase() === 'g') {
        e.preventDefault();
        e.stopPropagation();
        setShowGrid((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, slides.length, showGrid, onClose]);

  if (!open || slides.length === 0) return null;

  const slide = slides[Math.min(index, slides.length - 1)];
  const accentColor =
    slide.branchColorIndex >= 0
      ? theme.branchColors[slide.branchColorIndex % theme.branchColors.length]
      : '#6366F1';
  const progressPct = ((index + 1) / slides.length) * 100;

  const stageBg = cinemaDark
    ? 'bg-slate-950 text-slate-100'
    : 'bg-slate-50 text-slate-900';

  const cardSurface = cinemaDark
    ? 'border-slate-800 bg-slate-900/90 text-slate-100'
    : 'border-slate-200 bg-white text-slate-800';

  const renderChildCard = (item: PitchChildCard, idx: number) => {
    const itemColor =
      slide.kind === 'overview'
        ? theme.branchColors[idx % theme.branchColors.length]
        : accentColor;
    const hasThumb = Boolean(item.link?.thumbnailDataUrl || item.image?.dataUrl);
    const thumbSrc = item.link?.thumbnailDataUrl ?? item.image?.dataUrl;

    return (
      <div
        key={item.id}
        style={{ borderTopColor: itemColor }}
        className={`flex flex-col overflow-hidden rounded-2xl border border-t-4 p-4 shadow-lg transition hover:-translate-y-0.5 ${cardSurface}`}
      >
        {hasThumb && thumbSrc && (
          <div className="relative mb-3 aspect-video w-full overflow-hidden rounded-xl bg-slate-900/20">
            <img src={thumbSrc} alt={item.title} className="h-full w-full object-cover" />
            {item.link?.mediaType === 'video' && (
              <span className="absolute bottom-2 right-2 flex items-center gap-1 rounded-md bg-slate-950/85 px-2 py-0.5 text-[11px] font-semibold text-white">
                <Play className="h-3 w-3 fill-current" />
                {item.link.duration || t('pitch.videoBadge')}
              </span>
            )}
          </div>
        )}

        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2">
            {item.taskStatus === 'done' && (
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
                <Check className="h-3 w-3 stroke-[3]" />
              </span>
            )}
            {item.taskStatus === 'in-progress' && (
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-500/20 text-amber-500">
                <Clock className="h-3 w-3" />
              </span>
            )}
            <h3 className="text-base font-bold leading-snug">{item.title}</h3>
          </div>

          {item.link && (
            <a
              href={item.link.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => handleExternalLinkClick(e, item.link!.url)}
              className="shrink-0 rounded-lg p-1.5 opacity-70 hover:bg-slate-500/20 hover:opacity-100"
              title={t('pitch.openUrlTitle', { url: item.link.url })}
            >
              <ExternalLink className="h-4 w-4" />
            </a>
          )}
        </div>

        {(item.markers?.length || item.labels?.length) ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {(item.markers ?? []).map((mId) => {
              const def = MARKER_MAP[mId];
              if (!def) return null;
              return (
                <span
                  key={mId}
                  title={getMarkerLabel(mId, locale)}
                  style={{ backgroundColor: def.bgColor, color: def.color }}
                  className="inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-bold"
                >
                  {def.badgeText}
                </span>
              );
            })}
            {(item.labels ?? []).map((lbl) => (
              <span
                key={lbl}
                className="rounded-md bg-indigo-500/15 px-2 py-0.5 text-[11px] font-medium text-indigo-400"
              >
                #{lbl}
              </span>
            ))}
          </div>
        ) : null}

        {item.note?.trim() && (
          <p className="mt-2 line-clamp-2 text-xs leading-relaxed opacity-70">{item.note}</p>
        )}

        {item.subItems.length > 0 && (
          <ul className="mt-3 space-y-1 border-t border-slate-500/20 pt-2.5 text-xs opacity-80">
            {item.subItems.map((sub, sIdx) => (
              <li key={sIdx} className="flex items-start gap-2">
                <span
                  style={{ backgroundColor: itemColor }}
                  className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                />
                <span className="line-clamp-1">{sub}</span>
              </li>
            ))}
            {item.childCount > item.subItems.length && (
              <li className="pl-3.5 text-[11px] opacity-55">
                {t('pitch.moreSubitems', { count: item.childCount - item.subItems.length })}
              </li>
            )}
          </ul>
        )}
      </div>
    );
  };

  return (
    <div
      data-pitch-mode="open"
      className={`fixed inset-0 z-[100] flex flex-col overflow-hidden transition-colors duration-300 ${stageBg}`}
    >
      {/* Top Progress Bar */}
      <div className="h-1 w-full bg-slate-500/20">
        <div
          style={{ width: `${progressPct}%`, backgroundColor: accentColor }}
          className="h-full transition-all duration-300"
        />
      </div>

      {/* Header Controls */}
      <header className="flex shrink-0 items-center justify-between px-6 py-4">
        <div className="flex items-center gap-2 text-xs font-medium opacity-75">
          <span
            style={{ backgroundColor: `${accentColor}28`, color: accentColor }}
            className="rounded-full px-2.5 py-0.5 font-bold"
          >
            {t('pitch.modeBadge')}
          </span>
          {slide.breadcrumbs.length > 0 && (
            <span className="hidden truncate sm:inline">{slide.breadcrumbs.join('  ›  ')}</span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAutoPlay((v) => !v)}
            title={autoPlay ? t('pitch.pauseAutoPlayTitle') : t('pitch.startAutoPlayTitle')}
            className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
              autoPlay ? 'bg-indigo-600 text-white' : 'hover:bg-slate-500/20'
            }`}
          >
            {autoPlay ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">
              {autoPlay ? t('pitch.autoPlaying') : t('pitch.autoPlay')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowGrid((v) => !v)}
            title={t('pitch.gridOverviewTitle')}
            className={`rounded-lg p-2 transition ${
              showGrid ? 'bg-indigo-600 text-white' : 'hover:bg-slate-500/20'
            }`}
          >
            <Grid className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setCinemaDark((v) => !v)}
            title={t('pitch.toggleStageThemeTitle')}
            className="rounded-lg p-2 transition hover:bg-slate-500/20"
          >
            {cinemaDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onClose}
            title={t('pitch.exitTitle')}
            className="ml-1 flex items-center gap-1 rounded-lg bg-slate-500/20 px-3 py-1.5 text-xs font-semibold transition hover:bg-rose-500 hover:text-white"
          >
            <X className="h-4 w-4" />
            <span>{t('pitch.exitBtn')}</span>
          </button>
        </div>
      </header>

      {/* Main Stage or Slide Grid Overview */}
      {showGrid ? (
        <div className="flex-1 overflow-y-auto px-8 py-6">
          <div className="mx-auto grid max-w-6xl gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {slides.map((s, sIdx) => {
              const color =
                s.branchColorIndex >= 0
                  ? theme.branchColors[s.branchColorIndex % theme.branchColors.length]
                  : '#6366F1';
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setIndex(sIdx);
                    setShowGrid(false);
                  }}
                  style={{ borderLeftColor: color }}
                  className={`rounded-2xl border border-l-4 p-4 text-left transition hover:scale-[1.01] ${cardSurface} ${
                    sIdx === index ? 'ring-2 ring-indigo-500' : ''
                  }`}
                >
                  <div className="mb-1 text-[11px] font-bold opacity-55">
                    {t('pitch.slideNumber', { num: sIdx + 1 })} ·{' '}
                    {s.kind === 'cover'
                      ? t('pitch.kind.cover')
                      : s.kind === 'overview'
                        ? t('pitch.kind.overview')
                        : t('pitch.kind.branch')}
                  </div>
                  <div className="line-clamp-2 text-base font-bold">{s.title}</div>
                  <div className="mt-1.5 text-xs opacity-60">
                    {t('pitch.subitemCount', { count: s.items.length })}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <main className="flex flex-1 flex-col justify-center overflow-y-auto px-8 py-4 sm:px-14">
          <div key={slide.id} className="mx-auto w-full max-w-5xl">
            {slide.kind === 'cover' ? (
              <div className="flex flex-col items-center text-center">
                <div
                  style={{ backgroundColor: `${accentColor}22`, color: accentColor }}
                  className="mb-5 rounded-full px-4 py-1 text-xs font-bold tracking-wider uppercase"
                >
                  Jotbrink Presentation
                </div>
                <h1 className="max-w-4xl text-4xl font-extrabold tracking-tight sm:text-6xl">
                  {slide.title}
                </h1>
                {slide.subtitle && (
                  <p className="mt-5 max-w-2xl text-base leading-relaxed opacity-70 sm:text-lg">
                    {slide.subtitle}
                  </p>
                )}

                {slide.taskRollup && (
                  <div className="mt-6 inline-flex items-center gap-2 rounded-full bg-emerald-500/15 px-4 py-1.5 text-sm font-semibold text-emerald-400">
                    <Check className="h-4 w-4" />
                    <span>
                      {t('pitch.overallProgress', {
                        done: slide.taskRollup.done,
                        total: slide.taskRollup.total,
                        percent: slide.taskRollup.percent,
                      })}
                    </span>
                  </div>
                )}

                {slide.items.length > 0 && (
                  <div className="mt-10 flex flex-wrap justify-center gap-2.5">
                    {slide.items.map((item, idx) => (
                      <span
                        key={item.id}
                        style={{
                          borderColor: theme.branchColors[idx % theme.branchColors.length],
                        }}
                        className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${cardSurface}`}
                      >
                        {item.title}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div>
                <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-slate-500/20 pb-4">
                  <div>
                    <div
                      style={{ color: accentColor }}
                      className="mb-1 text-xs font-bold uppercase tracking-wider"
                    >
                      {slide.kind === 'overview'
                        ? t('pitch.agendaLabel')
                        : slide.breadcrumbs.join(' › ')}
                    </div>
                    <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
                      {slide.title}
                    </h2>
                    {slide.note?.trim() && (
                      <p className="mt-2 max-w-3xl text-sm leading-relaxed opacity-75">
                        {slide.note}
                      </p>
                    )}
                  </div>

                  {slide.taskRollup && (
                    <span className="rounded-full bg-indigo-500/15 px-3.5 py-1 text-xs font-bold text-indigo-400">
                      {t('pitch.branchProgress', {
                        done: slide.taskRollup.done,
                        total: slide.taskRollup.total,
                        percent: slide.taskRollup.percent,
                      })}
                    </span>
                  )}
                </div>

                {/* If spotlight node itself has a video link thumbnail */}
                {slide.link?.thumbnailDataUrl && (
                  <div className={`mb-6 flex flex-col gap-4 rounded-2xl border p-4 sm:flex-row ${cardSurface}`}>
                    <img
                      src={slide.link.thumbnailDataUrl}
                      alt={slide.title}
                      className="aspect-video w-full rounded-xl object-cover sm:w-72"
                    />
                    <div className="flex flex-1 flex-col justify-center">
                      <div className="text-xs font-semibold opacity-60">{slide.link.siteName}</div>
                      <div className="mt-1 text-lg font-bold">{slide.title}</div>
                      <a
                        href={slide.link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => handleExternalLinkClick(e, slide.link!.url)}
                        className="mt-3 inline-flex w-max items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        {t('pitch.openOriginalLink')}
                      </a>
                    </div>
                  </div>
                )}

                {slide.items.length > 0 ? (
                  <div
                    className={`grid gap-4 ${
                      slide.items.length === 1
                        ? 'grid-cols-1 max-w-2xl'
                        : slide.items.length === 2
                          ? 'sm:grid-cols-2'
                          : 'sm:grid-cols-2 lg:grid-cols-3'
                    }`}
                  >
                    {slide.items.map((item, idx) => renderChildCard(item, idx))}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-slate-500/30 p-8 text-center text-sm opacity-60">
                    {t('pitch.emptyBranch')}
                  </div>
                )}
              </div>
            )}
          </div>
        </main>
      )}

      {/* Footer Navigation */}
      <footer className="flex shrink-0 items-center justify-between px-6 py-4 text-xs">
        <span className="opacity-55">{t('pitch.footerHint')}</span>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-500/25 transition hover:bg-slate-500/20 disabled:opacity-30"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          <span className="min-w-[68px] text-center font-mono text-sm font-bold">
            {index + 1} / {slides.length}
          </span>

          <button
            type="button"
            disabled={index >= slides.length - 1}
            onClick={() => setIndex((i) => Math.min(slides.length - 1, i + 1))}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-500/25 transition hover:bg-slate-500/20 disabled:opacity-30"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      </footer>
    </div>
  );
};
