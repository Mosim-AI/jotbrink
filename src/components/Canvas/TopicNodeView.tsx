import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  Link2,
  Loader2,
  Maximize2,
  Pencil,
  Play,
  RefreshCw,
  Trash2,
  Type,
  Unlink,
  Video,
} from 'lucide-react';
import { useNodeCardRenderers } from '../../core/extensions';
import { extractImagesFromDataTransfer } from '../../core/imageUtils';
import { resolveNodeDropPlacement } from '../../core/layout/dragDropResolver';
import {
  extractUrlsFromPaste,
  getLinkDisplayModeMeta,
  resolveLinkDisplayMode,
  resolveThumbnailSize,
  THUMBNAIL_DIMENSIONS,
} from '../../core/linkDisplay';
import { handleExternalLinkClick } from '../../core/openExternalLink';
import type { TaskRollup } from '../../core/markers';
import type { MindMapTheme } from '../../core/themes';
import type {
  GlobalSettings,
  LayoutNode,
  LinkDisplayMode,
  TopicImageAttachment,
  TopicNode,
  WorkbookLinkSettings,
} from '../../core/types';
import { useI18n } from '../../i18n';
import { RichTopicTitle } from '../Shared/RichTopicTitle';
import { TopicInlineBadges, TopicLabelPills } from '../Shared/TopicDecorations';
import { TweetEmbedCard } from './TweetEmbedCard';

export type DropPlacement = 'before' | 'after' | 'child';

export interface RemoteTopicIndicator {
  id: string;
  name: string;
  color: string;
  mode: 'editing' | 'selected' | 'agent';
  label?: string;
}

interface TopicNodeViewProps {
  topic: TopicNode;
  layout: LayoutNode;
  theme: MindMapTheme;
  workbookLinkSettings: WorkbookLinkSettings;
  globalSettings: GlobalSettings;
  isSelected: boolean;
  isMultiSelected?: boolean;
  handDrawn?: boolean;
  isEditing: boolean;
  measureEpoch: number;
  hiddenDescendantCount: number;
  taskRollup: TaskRollup | null;
  dimmed: boolean;
  searchHighlighted: boolean;
  isLinkingMode: boolean;
  isLinkingSource: boolean;
  isLinkingTargetHover?: boolean;
  remoteIndicators?: RemoteTopicIndicator[];
  dropHighlight: DropPlacement | null;
  onSelect: (id: string) => void;
  onToggleMultiSelect?: (id: string) => void;
  onOpenImageLightbox?: (image: TopicImageAttachment) => void;
  onDropImageOnTopic?: (targetId: string, file: File) => void;
  onRemoveCallout: (id: string) => void;
  onStartEdit: (id: string) => void;
  onCommitEdit: (id: string, value: string, actionAfter?: 'none' | 'child' | 'sibling') => void;
  onCancelEdit: () => void;
  onToggleCollapse: (id: string) => void;
  onCycleTask: (id: string) => void;
  onOpenNoteInspector: (id: string) => void;
  onClickTag: (tag: string) => void;
  onReportSize: (id: string, size: { width: number; height: number }) => void;
  onSetLinkOverride: (id: string, mode: 'inherit' | LinkDisplayMode) => void;
  onRefreshLink: (id: string) => void;
  onDetachLink: (id: string) => void;
  onPasteUrlsInEditor: (id: string, urls: string[]) => void;
  onDeleteTopic: (id: string) => void;
  onDragStartTopic: (id: string, grabOffsetX?: number, grabOffsetY?: number) => void;
  onDragHoverTopic: (targetId: string, placement: DropPlacement, sideHint?: 'left' | 'right') => void;
  onDropOnTopic: (targetId: string, placement: DropPlacement, sideHint?: 'left' | 'right') => void;
  onDragEndTopic: () => void;
  onStartRootDrag?: (e: React.MouseEvent<HTMLDivElement>, onMoved?: () => void) => void;
  onLongPressTopic?: (id: string) => void;
}

export const TopicNodeView: React.FC<TopicNodeViewProps> = React.memo(
  ({
    topic,
    layout,
    theme,
    workbookLinkSettings,
    globalSettings,
    isSelected,
    isMultiSelected = false,
    handDrawn = false,
    isEditing,
    measureEpoch,
    hiddenDescendantCount,
    taskRollup,
    dimmed,
    searchHighlighted,
    isLinkingMode,
    isLinkingSource,
    isLinkingTargetHover = false,
    remoteIndicators,
    dropHighlight,
    onSelect,
    onToggleMultiSelect,
    onOpenImageLightbox,
    onDropImageOnTopic,
    onRemoveCallout,
    onStartEdit,
    onCommitEdit,
    onCancelEdit,
    onToggleCollapse,
    onCycleTask,
    onOpenNoteInspector,
    onClickTag,
    onReportSize,
    onSetLinkOverride,
    onRefreshLink,
    onDetachLink,
    onPasteUrlsInEditor,
    onDeleteTopic,
    onDragStartTopic,
    onDragHoverTopic,
    onDropOnTopic,
    onDragEndTopic,
    onStartRootDrag,
    onLongPressTopic,
  }) => {
    const { t, locale } = useI18n();
    const nodeCardRenderers = useNodeCardRenderers();
    const containerRef = useRef<HTMLDivElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const isComposingRef = useRef(false);
    const deferSelectOnClickRef = useRef(false);
    const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const longPressOriginRef = useRef<{ x: number; y: number } | null>(null);
    const [draftTitle, setDraftTitle] = useState(topic.title);

    useEffect(() => {
      return () => {
        if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
      };
    }, []);
    const [showNodeOverrideMenu, setShowNodeOverrideMenu] = useState(false);

    useEffect(() => {
      if (isEditing) {
        setDraftTitle(topic.title);
        setShowNodeOverrideMenu(false);
        requestAnimationFrame(() => {
          const el = textareaRef.current;
          if (el) {
            el.focus();
            el.select();
            el.style.height = 'auto';
            el.style.height = `${el.scrollHeight}px`;
          }
        });
      }
    }, [isEditing, topic.title]);

    useEffect(() => {
      if (!isSelected) {
        setShowNodeOverrideMenu(false);
      }
    }, [isSelected]);

    // Measure actual rendered card dimensions for zero-overlap re-layout
    useLayoutEffect(() => {
      const el = containerRef.current;
      if (!el) return;

      const report = () => {
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        if (w > 16 && h > 16) {
          onReportSize(topic.id, { width: w, height: h });
        }
      };

      report();
      if (typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(() => report());
        observer.observe(el);
        return () => observer.disconnect();
      }
    }, [
      topic.id,
      topic.title,
      topic.markers?.length,
      topic.labels?.length,
      topic.taskStatus,
      topic.image?.dataUrl,
      topic.image?.width,
      topic.style?.shape,
      topic.style?.bold,
      topic.link?.status,
      topic.link?.thumbnailDataUrl,
      topic.link?.displayModeOverride,
      topic.link?.tweet?.tweetId,
      topic.link?.tweetWidth,
      workbookLinkSettings.displayMode,
      workbookLinkSettings.thumbnailSize,
      globalSettings.defaultLinkDisplayMode,
      globalSettings.separateMediaLinkRules,
      globalSettings.videoLinkDisplayMode,
      globalSettings.webpageLinkDisplayMode,
      globalSettings.defaultThumbnailSize,
      measureEpoch,
      onReportSize,
    ]);

    const isRoot = layout.depth === 0;
    const isMain = layout.depth === 1;
    const resolvedTextColor =
      topic.style?.textColor ?? (isRoot ? theme.rootText : theme.nodeText);
    const resolvedFontWeight =
      topic.style?.bold === true
        ? 800
        : topic.style?.bold === false
          ? 400
          : isRoot
            ? 700
            : isMain
              ? 600
              : 400;
    const resolvedFontStyle = topic.style?.italic ? 'italic' : 'normal';
    const branchColor =
      layout.branchColorIndex >= 0
        ? theme.branchColors[layout.branchColorIndex % theme.branchColors.length]
        : theme.rootBorder;

    const resolvedMode: LinkDisplayMode | null = topic.link
      ? resolveLinkDisplayMode(topic.link, workbookLinkSettings, globalSettings)
      : null;
    const thumbSize = resolveThumbnailSize(workbookLinkSettings, globalSettings);
    const thumbDim = THUMBNAIL_DIMENSIONS[thumbSize];

    const handleKeyDownEditor = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      e.stopPropagation();
      // 完整保護中文注音 / 倉頡 IME 組字過程
      if (isComposingRef.current || e.nativeEvent.isComposing || e.keyCode === 229) {
        return;
      }

      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        onCommitEdit(topic.id, draftTitle.trim() || topic.title || t('topic.blank'), 'none');
      } else if (e.key === 'Tab') {
        e.preventDefault();
        onCommitEdit(topic.id, draftTitle.trim() || topic.title || t('topic.blank'), 'child');
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onCancelEdit();
      }
    };

    const computeDropTarget = (
      e: React.DragEvent<HTMLDivElement>
    ): { placement: DropPlacement; sideHint?: 'left' | 'right' } => {
      const rect = e.currentTarget.getBoundingClientRect();
      const relY = (e.clientY - rect.top) / Math.max(1, rect.height);
      const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
      return resolveNodeDropPlacement(isRoot, relX, relY);
    };

    const hasChildren = topic.childrenIds.length > 0;
    const collapseOnLeft = layout.side === 'left';

    const renderLinkCardContent = () => {
      const link = topic.link!;
      const mode = resolvedMode ?? 'both';
      const displayTitle = topic.title || link.fetchedTitle || link.url;
      const isLoading = link.status === 'loading';
      const isError = link.status === 'error';
      const hasThumb = Boolean(link.thumbnailDataUrl);

      if (isEditing) {
        return (
          <div className="p-2.5" style={{ width: Math.max(220, thumbDim.width) }}>
            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-medium opacity-70">
              <Link2 className="h-3 w-3" />
              <span className="truncate">{link.url}</span>
            </div>
            <textarea
              ref={textareaRef}
              data-topic-edit-id={topic.id}
              value={draftTitle}
              rows={2}
              onChange={(e) => {
                setDraftTitle(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${e.target.scrollHeight}px`;
              }}
              onCompositionStart={() => {
                isComposingRef.current = true;
              }}
              onCompositionEnd={() => {
                isComposingRef.current = false;
              }}
              onKeyDown={handleKeyDownEditor}
              onBlur={(e) =>
                onCommitEdit(topic.id, e.currentTarget.value.trim() || topic.title || link.url, 'none')
              }
              className="w-full resize-none rounded-md border border-indigo-400/60 bg-transparent px-2 py-1 text-sm font-medium outline-none"
              style={{ color: isRoot ? theme.rootText : theme.nodeText }}
            />
          </div>
        );
      }

      // Phase 16: Native X / Twitter Embedded Tweet Card (when mode is 'both' or 'thumbnail-only')
      if (link.mediaType === 'tweet' && (mode === 'both' || mode === 'thumbnail-only')) {
        return (
          <TweetEmbedCard
            link={link}
            isDark={theme.isDark}
            onOpenImageLightbox={onOpenImageLightbox}
          />
        );
      }

      // Mode: 僅顯示縮圖 (thumbnail-only)
      if (mode === 'thumbnail-only') {
        const isXs = thumbSize === 'xs';
        return (
          <div
            className={`group/card relative overflow-hidden rounded-[10px] ${isXs ? 'p-1' : 'p-1.5'}`}
            style={{ width: thumbDim.width + (isXs ? 8 : 12) }}
            title={`${displayTitle}\n${link.url}`}
          >
            {isLoading ? (
              <div
                className="animate-pulse-subtle flex flex-col items-center justify-center gap-1 rounded-lg bg-slate-500/15"
                style={{ width: thumbDim.width, height: thumbDim.height }}
              >
                <Loader2 className={`${isXs ? 'h-3.5 w-3.5' : 'h-5 w-5'} animate-spin opacity-60`} />
                {!isXs && (
                  <span className="max-w-[85%] truncate text-[11px] opacity-70">{displayTitle}</span>
                )}
              </div>
            ) : hasThumb ? (
              <div
                className={`relative overflow-hidden ${isXs ? 'rounded-md' : 'rounded-lg'} bg-slate-900/10`}
                style={{ width: thumbDim.width, height: thumbDim.height }}
              >
                <img
                  src={link.thumbnailDataUrl}
                  alt={displayTitle}
                  draggable={false}
                  className="h-full w-full object-cover"
                />
                {link.mediaType === 'video' && (
                  isXs ? (
                    <div className="absolute bottom-0.5 right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-slate-950/75 text-white">
                      <Play className="h-2 w-2 fill-current" />
                    </div>
                  ) : (
                    <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded bg-slate-950/80 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
                      <Play className="h-2.5 w-2.5 fill-current" />
                      <span>{link.duration || t('canvas.node.videoBadge')}</span>
                    </div>
                  )
                )}
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => handleExternalLinkClick(e, link.url)}
                  title={t('canvas.node.openLinkTitle')}
                  className={`absolute right-1 top-1 flex items-center justify-center rounded-md bg-slate-950/70 text-white opacity-0 transition-opacity hover:bg-slate-950 group-hover/card:opacity-100 ${
                    isXs ? 'h-4.5 w-4.5' : 'h-6 w-6'
                  }`}
                >
                  <ExternalLink className={isXs ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5'} />
                </a>
                {!isXs && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/80 via-slate-950/35 to-transparent px-2 pb-1.5 pt-5 opacity-0 transition-opacity group-hover/card:opacity-100">
                    <div className="line-clamp-1 text-[11px] font-medium text-white">
                      {displayTitle}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2 px-2 py-2">
                {link.faviconDataUrl ? (
                  <img
                    src={link.faviconDataUrl}
                    alt=""
                    className="h-4 w-4 shrink-0 rounded-xs object-contain"
                  />
                ) : (
                  <Globe className="h-4 w-4 shrink-0 opacity-60" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="line-clamp-1 text-xs font-medium">{displayTitle}</div>
                  <div className="text-[10px] opacity-55">{t('canvas.node.noThumbnail')}</div>
                </div>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => handleExternalLinkClick(e, link.url)}
                  className="shrink-0 rounded p-1 opacity-60 hover:bg-slate-500/15 hover:opacity-100"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            )}
          </div>
        );
      }

      // Mode: 縮圖＋標題 (both)
      if (mode === 'both') {
        // 超小 64px 專用：左圖 64×36 ＋ 右側標題精巧橫排
        if (thumbSize === 'xs') {
          return (
            <div
              className="group/card flex w-max min-w-[196px] max-w-[320px] items-center gap-2.5 p-1.5"
              title={`${displayTitle}\n${link.url}`}
            >
              {(isLoading || hasThumb) && (
                <div
                  className="relative shrink-0 overflow-hidden rounded-md bg-slate-500/10"
                  style={{ width: thumbDim.width, height: thumbDim.height }}
                >
                  {isLoading ? (
                    <div className="animate-pulse-subtle flex h-full w-full items-center justify-center">
                      <Loader2 className="h-3.5 w-3.5 animate-spin opacity-55" />
                    </div>
                  ) : (
                    <>
                      <img
                        src={link.thumbnailDataUrl}
                        alt={displayTitle}
                        draggable={false}
                        className="h-full w-full object-cover"
                      />
                      {link.mediaType === 'video' && (
                        <div className="absolute bottom-0.5 right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-slate-950/75 text-white">
                          <Play className="h-2 w-2 fill-current" />
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div
                  className="line-clamp-2 text-[12.5px] leading-tight break-words"
                  style={{
                    color: resolvedTextColor,
                    fontWeight: topic.style?.bold === true ? 800 : topic.style?.bold === false ? 400 : 600,
                    fontStyle: resolvedFontStyle,
                  }}
                >
                  {displayTitle}
                </div>
                <div
                  className="mt-0.5 flex items-center gap-1 text-[10px]"
                  style={{ color: isRoot ? 'rgba(255,255,255,0.75)' : theme.nodeSubText }}
                >
                  {isLoading ? (
                    <Loader2 className="h-2.5 w-2.5 shrink-0 animate-spin" />
                  ) : isError ? (
                    <AlertCircle className="h-2.5 w-2.5 shrink-0 text-amber-500" />
                  ) : link.faviconDataUrl ? (
                    <img
                      src={link.faviconDataUrl}
                      alt=""
                      className="h-3 w-3 shrink-0 rounded-xs object-contain"
                    />
                  ) : link.mediaType === 'video' ? (
                    <Video className="h-2.5 w-2.5 shrink-0 opacity-75" />
                  ) : (
                    <Globe className="h-2.5 w-2.5 shrink-0 opacity-75" />
                  )}
                  <span className="truncate">
                    {isError
                      ? link.errorMessage || t('canvas.node.fetchFailedShort')
                      : link.siteName || new URL(link.url).hostname}
                  </span>
                </div>
              </div>

              <a
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => handleExternalLinkClick(e, link.url)}
                title={t('canvas.node.openUrlTitle', { url: link.url })}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md opacity-60 transition hover:bg-slate-500/15 hover:opacity-100"
                style={{ color: isRoot ? theme.rootText : theme.nodeSubText }}
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          );
        }

        const cardWidth = Math.max(thumbDim.width + 16, 210);
        return (
          <div className="group/card overflow-hidden p-2" style={{ width: cardWidth }}>
            {(isLoading || hasThumb) && (
              <div
                className="relative mb-2 overflow-hidden rounded-lg bg-slate-500/10"
                style={{ width: cardWidth - 16, height: thumbDim.height }}
              >
                {isLoading ? (
                  <div className="animate-pulse-subtle flex h-full w-full flex-col items-center justify-center gap-1.5">
                    <Loader2 className="h-5 w-5 animate-spin opacity-55" />
                    <span className="text-[11px] opacity-60">{t('canvas.node.fetchingLink')}</span>
                  </div>
                ) : (
                  <>
                    <img
                      src={link.thumbnailDataUrl}
                      alt={displayTitle}
                      draggable={false}
                      className="h-full w-full object-cover"
                    />
                    {link.mediaType === 'video' && (
                      <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded bg-slate-950/80 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                        <Play className="h-2.5 w-2.5 fill-current" />
                        <span>{link.duration || t('canvas.node.videoBadge')}</span>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            <div className="flex items-start gap-2 px-0.5">
              <div className="min-w-0 flex-1">
                <div
                  className="line-clamp-2 text-[13px] leading-snug break-words"
                  style={{
                    color: resolvedTextColor,
                    fontWeight: topic.style?.bold === true ? 800 : topic.style?.bold === false ? 400 : 600,
                    fontStyle: resolvedFontStyle,
                  }}
                >
                  {displayTitle}
                </div>
                <div
                  className="mt-1 flex items-center gap-1.5 text-[11px]"
                  style={{ color: isRoot ? 'rgba(255,255,255,0.75)' : theme.nodeSubText }}
                >
                  {isLoading ? (
                    <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                  ) : isError ? (
                    <AlertCircle className="h-3 w-3 shrink-0 text-amber-500" />
                  ) : link.faviconDataUrl ? (
                    <img
                      src={link.faviconDataUrl}
                      alt=""
                      className="h-3.5 w-3.5 shrink-0 rounded-xs object-contain"
                    />
                  ) : link.mediaType === 'video' ? (
                    <Video className="h-3 w-3 shrink-0 opacity-75" />
                  ) : (
                    <Globe className="h-3 w-3 shrink-0 opacity-75" />
                  )}
                  <span className="truncate">
                    {isError
                      ? link.errorMessage || t('canvas.node.fetchFailedRetry')
                      : link.siteName || new URL(link.url).hostname}
                  </span>
                </div>
              </div>

              <a
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => handleExternalLinkClick(e, link.url)}
                title={t('canvas.node.openUrlTitle', { url: link.url })}
                className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md opacity-65 transition hover:bg-slate-500/15 hover:opacity-100"
                style={{ color: isRoot ? theme.rootText : theme.nodeSubText }}
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        );
      }

      // Mode: 僅標題 (title-only) 或 原始網址 (url-raw)
      const isRaw = mode === 'url-raw';
      const labelText = isRaw ? link.url : displayTitle;

      return (
        <div
          className="flex w-max min-w-[116px] max-w-[320px] items-center gap-2 px-3 py-2"
          title={`${displayTitle}\n${link.url}`}
        >
          {isLoading ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin opacity-65" />
          ) : isError ? (
            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
          ) : link.faviconDataUrl ? (
            <img
              src={link.faviconDataUrl}
              alt=""
              className="h-4 w-4 shrink-0 rounded-xs object-contain"
            />
          ) : link.mediaType === 'video' ? (
            <Video className="h-4 w-4 shrink-0" style={{ color: branchColor }} />
          ) : (
            <Link2 className="h-4 w-4 shrink-0" style={{ color: branchColor }} />
          )}

          <span
            className={`line-clamp-2 text-[13.5px] leading-snug ${
              isRaw ? 'break-all font-mono text-[12px] underline decoration-dotted' : 'break-words'
            }`}
            style={{
              color: isRaw ? branchColor : resolvedTextColor,
              fontWeight: resolvedFontWeight,
              fontStyle: resolvedFontStyle,
            }}
          >
            {labelText}
          </span>

          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => handleExternalLinkClick(e, link.url)}
            title={t('canvas.node.openNewTabTitle')}
            className="ml-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md opacity-60 transition hover:bg-slate-500/15 hover:opacity-100"
            style={{ color: isRoot ? theme.rootText : theme.nodeSubText }}
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      );
    };

    const resolvedBgColor =
      topic.style?.shape === 'underline'
        ? 'transparent'
        : (topic.style?.bgColor ?? (isRoot ? theme.rootBg : theme.nodeBg));

    const shapeClass = (() => {
      const s = topic.style?.shape ?? 'default';
      if (s === 'pill') return 'rounded-full border-[1.5px]';
      if (s === 'rect') return 'rounded-xs border-[1.5px]';
      if (s === 'rounded') return 'rounded-xl border-[1.5px]';
      if (s === 'underline') return 'rounded-none border-0 border-b-2';
      return isRoot
        ? 'rounded-2xl border-2'
        : topic.link
          ? 'rounded-xl border-[1.5px]'
          : isMain
            ? 'rounded-xl border-2'
            : 'rounded-lg border';
    })();

    const renderPlainTopicContent = () => {
      if (isEditing) {
        return (
          <div className={isRoot ? 'px-5 py-3' : isMain ? 'px-4 py-2' : 'px-3.5 py-1.5'}>
            <textarea
              ref={textareaRef}
              data-topic-edit-id={topic.id}
              value={draftTitle}
              rows={1}
              onChange={(e) => {
                setDraftTitle(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${e.target.scrollHeight}px`;
              }}
              onCompositionStart={() => {
                isComposingRef.current = true;
              }}
              onCompositionEnd={() => {
                isComposingRef.current = false;
              }}
              onKeyDown={handleKeyDownEditor}
              onPaste={(e) => {
                const text = e.clipboardData.getData('text/plain');
                const urls = extractUrlsFromPaste(text);
                if (urls && urls.length > 0) {
                  const el = e.currentTarget;
                  const allSelected =
                    el.selectionStart === 0 && el.selectionEnd === el.value.length;
                  if (allSelected || el.value.trim() === '') {
                    e.preventDefault();
                    e.stopPropagation();
                    onPasteUrlsInEditor(topic.id, urls);
                  }
                }
              }}
              onBlur={(e) =>
                onCommitEdit(topic.id, e.currentTarget.value.trim() || topic.title || t('topic.blank'), 'none')
              }
              className={`min-w-[80px] max-w-[300px] resize-none bg-transparent text-center outline-none ${
                isRoot ? 'text-[17px] font-bold' : isMain ? 'text-[14.5px] font-semibold' : 'text-[13.5px] font-medium'
              }`}
              style={{ color: resolvedTextColor }}
            />
          </div>
        );
      }

      return (
        <div
          className={`w-max max-w-[460px] whitespace-pre-wrap break-words leading-snug ${
            isRoot
              ? 'min-w-[160px] px-6 py-3.5 text-[17px] tracking-tight'
              : isMain
                ? 'min-w-[92px] px-4 py-2.5 text-[14.5px]'
                : 'min-w-[72px] px-3 py-2 text-[13.5px]'
          }`}
          style={{
            color: resolvedTextColor,
            fontWeight: resolvedFontWeight,
            fontStyle: resolvedFontStyle,
          }}
        >
          {topic.image?.dataUrl && (
            <div
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onOpenImageLightbox?.(topic.image!);
              }}
              style={{ width: topic.image.width ?? 220 }}
              title={t('canvas.node.openLightboxTitle')}
              data-topic-image-preview={topic.id}
              className="group/img relative mx-auto mb-2 max-w-full cursor-zoom-in overflow-hidden rounded-lg border border-slate-500/20 bg-slate-950/5"
            >
              <img
                src={topic.image.dataUrl}
                alt={topic.image.name || topic.title}
                draggable={false}
                className="block max-h-64 w-full object-contain"
              />
              <span className="pointer-events-none absolute right-1.5 top-1.5 flex items-center gap-0.5 rounded-md bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-medium text-white opacity-0 transition group-hover/img:opacity-100">
                <Maximize2 className="h-2.5 w-2.5" />
                {t('canvas.node.zoomBadge')}
              </span>
            </div>
          )}
          <div className="flex items-center justify-center gap-1.5">
            <TopicInlineBadges
              topic={topic}
              rollup={taskRollup}
              compact
              onCycleTask={() => onCycleTask(topic.id)}
              onClickNote={() => onOpenNoteInspector(topic.id)}
            />
            <RichTopicTitle
              text={topic.title || t('topic.blank')}
              className={topic.taskStatus === 'done' ? 'line-through opacity-65' : ''}
            />
          </div>
          <div className="flex justify-center">
            <TopicLabelPills labels={topic.labels} isDark={theme.isDark} onClickTag={onClickTag} />
          </div>
        </div>
      );
    };

    const currentNodeOverride = topic.link?.displayModeOverride ?? 'inherit';

    return (
      <div
        data-topic-node-id={topic.id}
        style={{
          transform: `translate3d(${layout.x}px, ${layout.y}px, 0)`,
          zIndex: isSelected ? 30 : isEditing ? 40 : 10,
          opacity: dimmed ? 0.24 : 1,
        }}
        className="absolute left-0 top-0 w-max select-none transition-all duration-150 ease-out"
      >
        {/* Callout Speech Bubble (Phase 3) */}
        {topic.callout?.text && (
          <div
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              backgroundColor: topic.callout.bgColor || '#FEF3C7',
              color: topic.callout.textColor || '#92400E',
            }}
            className="group/co absolute -top-9 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-full border border-amber-400/70 px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap shadow-sm"
          >
            <span>{topic.callout.text}</span>
            <button
              type="button"
              onClick={() => onRemoveCallout(topic.id)}
              title={t('canvas.node.removeCalloutTitle')}
              className="ml-0.5 rounded-full px-1 opacity-60 hover:bg-black/10 hover:opacity-100"
            >
              ×
            </button>
            <span
              style={{ backgroundColor: topic.callout.bgColor || '#FEF3C7' }}
              className="absolute -bottom-1 left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 border-b border-r border-amber-400/70"
            />
          </div>
        )}

        {/* 單一節點連結浮動快速工具列 */}
        {isSelected && !isEditing && topic.link && (
          <div
            onMouseDown={(e) => e.stopPropagation()}
            className={`absolute ${topic.callout?.text ? '-top-20' : '-top-11'} left-1/2 z-50 flex -translate-x-1/2 items-center gap-0.5 rounded-lg border px-1.5 py-1 shadow-lg backdrop-blur-md ${
              theme.isDark
                ? 'border-slate-700 bg-slate-900/95 text-slate-200'
                : 'border-slate-200 bg-white/95 text-slate-700'
            }`}
          >
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowNodeOverrideMenu((v) => !v)}
                className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition ${
                  theme.isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                }`}
                title={t('canvas.node.linkOverrideTitle')}
              >
                {resolvedMode === 'thumbnail-only' ? (
                  <ImageIcon className="h-3.5 w-3.5 text-indigo-500" />
                ) : resolvedMode === 'title-only' ? (
                  <Type className="h-3.5 w-3.5 text-indigo-500" />
                ) : (
                  <Link2 className="h-3.5 w-3.5 text-indigo-500" />
                )}
                <span className="whitespace-nowrap">
                  {currentNodeOverride === 'inherit'
                    ? t('canvas.node.linkFollowFile', {
                        mode: getLinkDisplayModeMeta(resolvedMode ?? 'both', locale).shortLabel,
                      })
                    : t('canvas.node.linkCustom', {
                        mode: getLinkDisplayModeMeta(currentNodeOverride, locale).shortLabel,
                      })}
                </span>
              </button>

              {showNodeOverrideMenu && (
                <div
                  className={`absolute left-0 top-full mt-1.5 w-44 rounded-lg border p-1 shadow-xl ${
                    theme.isDark
                      ? 'border-slate-700 bg-slate-900 text-slate-200'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  {(
                    [
                      { value: 'inherit', label: t('canvas.node.linkFollowFileOption') },
                      { value: 'both', label: getLinkDisplayModeMeta('both', locale).label },
                      { value: 'title-only', label: getLinkDisplayModeMeta('title-only', locale).label },
                      {
                        value: 'thumbnail-only',
                        label: getLinkDisplayModeMeta('thumbnail-only', locale).label,
                      },
                      { value: 'url-raw', label: getLinkDisplayModeMeta('url-raw', locale).label },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        onSetLinkOverride(topic.id, opt.value);
                        setShowNodeOverrideMenu(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs transition ${
                        currentNodeOverride === opt.value
                          ? 'bg-indigo-500/15 font-semibold text-indigo-500'
                          : theme.isDark
                            ? 'hover:bg-slate-800'
                            : 'hover:bg-slate-100'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {currentNodeOverride === opt.value && <span>✓</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="mx-0.5 h-4 w-px bg-slate-400/30" />

            <button
              type="button"
              onClick={() => onRefreshLink(topic.id)}
              title={t('canvas.node.refreshLinkTitle')}
              className={`rounded p-1 transition ${
                theme.isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
              }`}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${topic.link.status === 'loading' ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => onStartEdit(topic.id)}
              title={t('canvas.node.editTitleTooltip')}
              className={`rounded p-1 transition ${
                theme.isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
              }`}
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => onDetachLink(topic.id)}
              title={t('canvas.node.detachLinkTitle')}
              className={`rounded p-1 transition ${
                theme.isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
              }`}
            >
              <Unlink className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => onDeleteTopic(topic.id)}
              title={t('canvas.node.deleteTopicTitle')}
              className="rounded p-1 text-rose-500 transition hover:bg-rose-500/15"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Node Card Body */}
        <div
          ref={containerRef}
          draggable={!isRoot && !isEditing}
          data-drop-highlight={dropHighlight ?? undefined}
          onDragStart={(e) => {
            deferSelectOnClickRef.current = false;
            if (isRoot || isEditing) {
              e.preventDefault();
              return;
            }
            const rect = e.currentTarget.getBoundingClientRect();
            const scale = rect.width / Math.max(1, e.currentTarget.offsetWidth);
            const grabX = (e.clientX - rect.left) / Math.max(0.1, scale);
            const grabY = (e.clientY - rect.top) / Math.max(0.1, scale);
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', topic.id);
            onDragStartTopic(topic.id, grabX, grabY);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const { placement, sideHint } = computeDropTarget(e);
            onDragHoverTopic(topic.id, placement, sideHint);
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const imageFiles = extractImagesFromDataTransfer(e.dataTransfer);
            if (imageFiles.length > 0 && onDropImageOnTopic) {
              onDropImageOnTopic(topic.id, imageFiles[0]);
              onDragEndTopic();
              return;
            }
            const { placement, sideHint } = computeDropTarget(e);
            onDropOnTopic(topic.id, placement, sideHint);
          }}
          onDragEnd={() => {
            deferSelectOnClickRef.current = false;
            onDragEndTopic();
          }}
          onMouseDown={(e) => {
            // Allow right-button or middle-button drag to bubble cleanly for canvas panning!
            if (e.button !== 0) return;
            e.stopPropagation();
            if (isLinkingMode) {
              deferSelectOnClickRef.current = false;
              onSelect(topic.id);
              return;
            }
            if ((e.ctrlKey || e.metaKey) && onToggleMultiSelect) {
              deferSelectOnClickRef.current = false;
              onToggleMultiSelect(topic.id);
              return;
            }
            // Preserve multi-selection on mousedown so user can drag the entire selected group!
            if (isMultiSelected) {
              deferSelectOnClickRef.current = true;
              if (isRoot && !isEditing && onStartRootDrag) {
                onStartRootDrag(e, () => {
                  deferSelectOnClickRef.current = false;
                });
              }
              return;
            }
            deferSelectOnClickRef.current = false;
            onSelect(topic.id);
            if (isRoot && !isEditing && onStartRootDrag) {
              onStartRootDrag(e);
            }
          }}
          onClick={(e) => {
            e.stopPropagation();
            if (deferSelectOnClickRef.current) {
              deferSelectOnClickRef.current = false;
              onSelect(topic.id);
            }
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onStartEdit(topic.id);
          }}
          onTouchStart={(e) => {
            if (isEditing || e.touches.length !== 1 || !onLongPressTopic) return;
            const touch = e.touches[0];
            longPressOriginRef.current = { x: touch.clientX, y: touch.clientY };
            if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
            longPressTimerRef.current = setTimeout(() => {
              longPressTimerRef.current = null;
              if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                try {
                  navigator.vibrate(18);
                } catch {
                  // ignore
                }
              }
              onSelect(topic.id);
              onLongPressTopic(topic.id);
            }, 500);
          }}
          onTouchMove={(e) => {
            if (!longPressTimerRef.current || !longPressOriginRef.current || e.touches.length !== 1) {
              if (longPressTimerRef.current) {
                clearTimeout(longPressTimerRef.current);
                longPressTimerRef.current = null;
              }
              return;
            }
            const touch = e.touches[0];
            if (
              Math.hypot(touch.clientX - longPressOriginRef.current.x, touch.clientY - longPressOriginRef.current.y) >
              10
            ) {
              clearTimeout(longPressTimerRef.current);
              longPressTimerRef.current = null;
            }
          }}
          onTouchEnd={() => {
            if (longPressTimerRef.current) {
              clearTimeout(longPressTimerRef.current);
              longPressTimerRef.current = null;
            }
          }}
          onTouchCancel={() => {
            if (longPressTimerRef.current) {
              clearTimeout(longPressTimerRef.current);
              longPressTimerRef.current = null;
            }
          }}
          style={{
            backgroundColor: resolvedBgColor,
            borderColor:
              dropHighlight === 'child'
                ? '#4F46E5'
                : searchHighlighted
                  ? '#F59E0B'
                  : isSelected
                    ? theme.selectionRing
                    : isMultiSelected
                      ? '#0EA5E9'
                      : topic.style?.borderColor ??
                        (isRoot ? theme.rootBorder : isMain ? branchColor : theme.nodeBorder),
            boxShadow:
              topic.style?.shape === 'underline'
                ? isSelected
                  ? `0 3px 0 0 ${theme.selectionRing}`
                  : 'none'
                : isLinkingSource || isLinkingTargetHover
                  ? '0 0 0 2.5px #FFFFFF, 0 0 0 5.5px #EC4899, 0 10px 24px -6px rgba(236,72,153,0.45)'
                  : searchHighlighted
                    ? `0 0 0 2.5px ${theme.isDark ? '#0B1120' : '#FFFFFF'}, 0 0 0 5.5px #F59E0B, 0 10px 24px -6px rgba(245,158,11,0.45)`
                    : isSelected
                      ? `0 0 0 2.5px ${theme.isDark ? '#0B1120' : '#FFFFFF'}, 0 0 0 5.5px ${theme.selectionRing}, 0 12px 28px -6px ${theme.selectionRing}59`
                      : isMultiSelected
                        ? `0 0 0 2px ${theme.isDark ? '#0B1120' : '#FFFFFF'}, 0 0 0 4.5px #0EA5E9, 0 8px 20px -6px rgba(14,165,233,0.38)`
                        : dropHighlight === 'child'
                          ? '0 0 0 3px rgba(79,70,229,0.45)'
                          : theme.isDark
                            ? '0 4px 14px -4px rgba(0,0,0,0.45)'
                            : '0 2px 10px -3px rgba(15,23,42,0.09)',
            transform: isSelected && !isEditing ? 'scale(1.015)' : undefined,
          }}
          data-selected-primary={isSelected ? 'true' : undefined}
          data-multi-selected={isMultiSelected ? 'true' : undefined}
          data-floating-root={layout.isFloatingRoot ? 'true' : undefined}
          className={`relative transition-all duration-150 ${
            isRoot && !isEditing && !isLinkingMode
              ? 'cursor-grab active:cursor-grabbing'
              : 'cursor-pointer'
          } ${shapeClass} ${
            handDrawn ? 'mf-hand-drawn-node' : ''
          } ${
            isLinkingMode && !isLinkingSource ? 'hover:ring-2 hover:ring-indigo-500' : ''
          }`}
        >
          {/* MindNode-style Left/Right Midpoint Selection Handles (B1: avoid overlapping collapse pill) */}
          {isSelected && !isEditing && (
            <div data-selection-handles="primary" className="pointer-events-none">
              {!(!isRoot && hasChildren && collapseOnLeft) && (
                <span
                  data-selection-handle="left"
                  style={{ borderColor: theme.selectionRing }}
                  className="absolute -left-1.5 top-1/2 z-30 h-2.5 w-2.5 -translate-y-1/2 rounded-full border-2 bg-white shadow-xs"
                />
              )}
              {!(!isRoot && hasChildren && !collapseOnLeft) && (
                <span
                  data-selection-handle="right"
                  style={{ borderColor: theme.selectionRing }}
                  className="absolute -right-1.5 top-1/2 z-30 h-2.5 w-2.5 -translate-y-1/2 rounded-full border-2 bg-white shadow-xs"
                />
              )}
            </div>
          )}

          {/* Multi-Selected Member Check Badge */}
          {isMultiSelected && !isSelected && !isEditing && (
            <span
              data-multi-badge="true"
              className="pointer-events-none absolute -right-2 -top-2 z-30 flex h-4.5 w-4.5 items-center justify-center rounded-full border-2 border-white bg-indigo-500 text-[9px] font-bold text-white shadow-sm"
            >
              ✓
            </span>
          )}

          {/* Phase 11: Remote Collaborator Editing Lock & AI Agent Live Presence Badges */}
          {remoteIndicators && remoteIndicators.length > 0 && (
            <div
              data-remote-indicators={topic.id}
              className="pointer-events-none absolute -top-6 right-0 z-40 flex items-center gap-1"
            >
              {remoteIndicators.slice(0, 3).map((ind) => (
                <span
                  key={ind.id}
                  data-remote-indicator-mode={ind.mode}
                  style={{ backgroundColor: ind.color }}
                  className={`inline-flex items-center gap-1 rounded-full border border-white/85 px-2 py-0.5 text-[10px] font-bold whitespace-nowrap text-white shadow-md ${
                    ind.mode === 'agent' || ind.mode === 'editing' ? 'animate-pulse' : ''
                  }`}
                >
                  {ind.mode === 'agent' ? (
                    <>
                      <span>🤖</span>
                      <span>
                        {ind.name} {ind.label || t('canvas.presence.agentWriting')}
                      </span>
                    </>
                  ) : ind.mode === 'editing' ? (
                    <>
                      <span className="h-1.5 w-1.5 rounded-full bg-white" />
                      <span>{t('canvas.presence.editingBy', { name: ind.name })}</span>
                    </>
                  ) : (
                    <span>{ind.name}</span>
                  )}
                </span>
              ))}
            </div>
          )}
          {topic.link ? (
            <>
              {renderLinkCardContent()}
              {((topic.markers && topic.markers.length > 0) ||
                (topic.labels && topic.labels.length > 0) ||
                (topic.taskStatus && topic.taskStatus !== 'none') ||
                Boolean(topic.note?.trim()) ||
                Boolean(taskRollup)) && (
                <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-400/15 px-2.5 py-1.5">
                  <TopicInlineBadges
                    topic={topic}
                    rollup={taskRollup}
                    compact
                    onCycleTask={() => onCycleTask(topic.id)}
                    onClickNote={() => onOpenNoteInspector(topic.id)}
                  />
                  <TopicLabelPills
                    labels={topic.labels}
                    isDark={theme.isDark}
                    onClickTag={onClickTag}
                  />
                </div>
              )}
            </>
          ) : (
            renderPlainTopicContent()
          )}
          {nodeCardRenderers.length > 0 &&
            (() => {
              const cardCtx = {
                topic,
                layout,
                theme,
                isSelected,
                isEditing,
                locale,
              };
              const matched = nodeCardRenderers.filter((ext) => ext.match(cardCtx));
              if (matched.length === 0) return null;
              return matched.map((ext) => (
                <React.Fragment key={ext.id}>{ext.render(cardCtx)}</React.Fragment>
              ));
            })()}
        </div>

        {/* Collapse / Expand Pill */}
        {!isRoot && hasChildren && (
          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onToggleCollapse(topic.id);
            }}
            title={
              topic.collapsed
                ? t('canvas.node.expandDescendantsTitle', { count: hiddenDescendantCount })
                : t('canvas.node.collapseBranchTitle')
            }
            style={{
              borderColor: branchColor,
              backgroundColor: topic.collapsed ? branchColor : theme.nodeBg,
              color: topic.collapsed ? '#FFFFFF' : branchColor,
            }}
            className={`absolute top-1/2 z-20 flex h-5 min-w-5 -translate-y-1/2 items-center justify-center rounded-full border-[1.5px] px-1 text-[10px] font-bold shadow-xs transition hover:scale-110 ${
              collapseOnLeft ? '-left-3' : '-right-3'
            }`}
          >
            {topic.collapsed ? `+${hiddenDescendantCount}` : '−'}
          </button>
        )}
      </div>
    );
  }
);

TopicNodeView.displayName = 'TopicNodeView';
