import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  JotbrinkPluginHostApi,
  TopicImageAttachment,
} from '../../../src/core/plugins/sdkTypes';
import {
  formatCardTimestamp,
  formatCompactCount,
  formatFullTimestamp,
  getSourceLabelKey,
  getTaskStatusLabelKey,
  type WaterfallLocale,
  type WaterfallMessageKey,
  type WaterfallTranslator,
} from './i18n';
import {
  NO_PRIORITY_VALUE,
  type WaterfallItem,
  type WaterfallSourceKind,
} from './waterfallEngine';

export interface WaterfallPriorityMeta {
  readonly value: number;
  readonly markerId: string;
  readonly badge: string;
  readonly bgColor: string;
}

export const WATERFALL_PRIORITY_ITEMS: readonly WaterfallPriorityMeta[] = [
  { value: 1, markerId: 'priority-1', badge: 'P1', bgColor: '#EF4444' },
  { value: 2, markerId: 'priority-2', badge: 'P2', bgColor: '#F97316' },
  { value: 3, markerId: 'priority-3', badge: 'P3', bgColor: '#EAB308' },
  { value: 4, markerId: 'priority-4', badge: 'P4', bgColor: '#22C55E' },
  { value: 5, markerId: 'priority-5', badge: 'P5', bgColor: '#3B82F6' },
  { value: 6, markerId: 'priority-6', badge: 'P6', bgColor: '#8B5CF6' },
  { value: 7, markerId: 'priority-7', badge: 'P7', bgColor: '#64748B' },
] as const;

export interface WaterfallSymbolMeta {
  readonly id: string;
  readonly glyph: string;
  readonly labelKey: WaterfallMessageKey;
}

export const WATERFALL_SYMBOL_ITEMS: readonly WaterfallSymbolMeta[] = [
  { id: 'sym-star', glyph: '★', labelKey: 'marker.sym-star' },
  { id: 'sym-flag', glyph: '⚑', labelKey: 'marker.sym-flag' },
  { id: 'sym-idea', glyph: '💡', labelKey: 'marker.sym-idea' },
  { id: 'sym-fire', glyph: '🔥', labelKey: 'marker.sym-fire' },
  { id: 'sym-check', glyph: '✓', labelKey: 'marker.sym-check' },
  { id: 'sym-warn', glyph: '⚠', labelKey: 'marker.sym-warn' },
  { id: 'sym-pin', glyph: '📌', labelKey: 'marker.sym-pin' },
  { id: 'sym-heart', glyph: '♥', labelKey: 'marker.sym-heart' },
] as const;

const PRIORITY_BY_VALUE = new Map<number, WaterfallPriorityMeta>(
  WATERFALL_PRIORITY_ITEMS.map((p) => [p.value, p])
);

const SYMBOL_BY_ID = new Map<string, WaterfallSymbolMeta>(
  WATERFALL_SYMBOL_ITEMS.map((s) => [s.id, s])
);

export const PlatformGlyph: React.FC<{ source: WaterfallSourceKind; size?: number }> = ({
  source,
  size = 12,
}) => {
  switch (source) {
    case 'x':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      );
    case 'youtube':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31.2 31.2 0 0 0 0 12a31.2 31.2 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31.2 31.2 0 0 0 24 12a31.2 31.2 0 0 0-.5-5.8ZM9.6 15.6V8.4l6.3 3.6-6.3 3.6Z" />
        </svg>
      );
    case 'instagram':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="2.5" y="2.5" width="19" height="19" rx="5" />
          <circle cx="12" cy="12" r="4.2" />
          <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'facebook':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M13.5 21.5v-8.1h2.7l.4-3.2h-3.1V8.1c0-.9.3-1.6 1.6-1.6h1.7V3.7c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.3H7.4v3.2h2.7v8.1h3.4Z" />
        </svg>
      );
    case 'image':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="3" y="4" width="18" height="16" rx="2.5" />
          <circle cx="8.5" cy="9.5" r="1.5" />
          <path d="m21 15.5-4.6-4.6a1.5 1.5 0 0 0-2.1 0L6 19" />
        </svg>
      );
    case 'web':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9.5" />
          <path d="M2.8 12h18.4" />
          <path d="M12 2.5a14 14 0 0 1 0 19 14 14 0 0 1 0-19Z" />
        </svg>
      );
  }
};

const VerifiedIcon: React.FC<{
  type?: 'blue' | 'gold' | 'gray' | 'none';
  ariaLabel: string;
}> = ({ type = 'blue', ariaLabel }) => {
  if (type === 'none') return null;
  const color = type === 'gold' ? '#E2B719' : type === 'gray' ? '#8B98A5' : '#1D9BF0';
  return (
    <svg
      width={14}
      height={14}
      viewBox="0 0 22 22"
      fill="currentColor"
      aria-label={ariaLabel}
      style={{ color, flexShrink: 0 }}
    >
      <path d="M20.396 11c-.018-.646-.215-1.275-.57-1.816-.354-.54-.852-.972-1.438-1.246.223-.607.27-1.264.14-1.897-.131-.634-.437-1.218-.882-1.687-.47-.445-1.053-.75-1.687-.882-.633-.13-1.29-.083-1.897.14-.273-.587-.704-1.086-1.245-1.44S11.647 1.62 11 1.604c-.646.017-1.273.213-1.813.568s-.969.854-1.24 1.44c-.608-.223-1.267-.272-1.902-.14-.635.13-1.22.436-1.69.882-.445.47-.749 1.055-.878 1.688-.13.633-.08 1.29.144 1.896-.587.274-1.087.705-1.443 1.245-.356.54-.555 1.17-.574 1.817.02.647.218 1.276.574 1.817.356.54.856.972 1.443 1.245-.224.606-.274 1.263-.144 1.896.13.634.433 1.218.877 1.688.47.443 1.054.747 1.687.878.633.132 1.29.084 1.897-.136.274.586.705 1.084 1.246 1.439.54.354 1.17.551 1.816.569.647-.016 1.276-.213 1.817-.567s.972-.854 1.245-1.44c.604.239 1.266.296 1.903.164.636-.132 1.22-.447 1.68-.907.46-.46.776-1.044.908-1.681s.075-1.299-.165-1.903c.586-.274 1.084-.705 1.439-1.246.354-.54.551-1.17.569-1.816zM9.662 14.85l-3.429-3.428 1.293-1.302 2.072 2.072 4.4-4.794 1.347 1.246z" />
    </svg>
  );
};

function isSafeHttpUrl(url: string | undefined): url is string {
  return typeof url === 'string' && /^https?:\/\//i.test(url.trim());
}

function stripMarkdownPreview(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function renderTweetRichText(text: string): React.ReactNode[] {
  const tokenRegex = /(https?:\/\/[^\s]+|@[A-Za-z0-9_]{1,30}|#[^\s#@.,!?;:()[\]{}]+)/g;
  const parts = text.split(tokenRegex);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (/^https?:\/\//i.test(part)) {
      const display = part.replace(/^https?:\/\//i, '');
      const clipped = display.length > 36 ? `${display.slice(0, 34)}...` : display;
      return (
        <a
          key={`lnk-${idx}`}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="jb-wf-x-token"
        >
          {clipped}
        </a>
      );
    }
    if (part.startsWith('@') || part.startsWith('#')) {
      return (
        <span key={`tok-${idx}`} className="jb-wf-x-token">
          {part}
        </span>
      );
    }
    return <React.Fragment key={`txt-${idx}`}>{part}</React.Fragment>;
  });
}

export interface WaterfallCardProps {
  item: WaterfallItem;
  hostApi: JotbrinkPluginHostApi;
  locale: WaterfallLocale;
  t: WaterfallTranslator;
  showSheetBadge: boolean;
  showEngagementMetrics: boolean;
  isSelected: boolean;
  isFocused: boolean;
  isFlashing: boolean;
  onToggleSelect: (itemKey: string) => void;
  onCardClick: (item: WaterfallItem) => void;
}

export const WaterfallCard: React.FC<WaterfallCardProps> = ({
  item,
  hostApi,
  locale,
  t,
  showSheetBadge,
  showEngagementMetrics,
  isSelected,
  isFocused,
  isFlashing,
  onToggleSelect,
  onCardClick,
}) => {
  const [expandedText, setExpandedText] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(item.topic.title);
  const [addingLabel, setAddingLabel] = useState(false);
  const [draftLabel, setDraftLabel] = useState('');
  const [openPicker, setOpenPicker] = useState<'priority' | 'markers' | null>(null);
  const [copied, setCopied] = useState(false);
  const footerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDraftTitle(item.topic.title);
  }, [item.topic.title]);

  useEffect(() => {
    if (!openPicker) return;
    const handleOutside = (e: MouseEvent) => {
      if (footerRef.current && !footerRef.current.contains(e.target as Node)) {
        setOpenPicker(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenPicker(null);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [openPicker]);

  const topicRef = useMemo(
    () => ({ sheetId: item.sheetId, topicId: item.topicId }),
    [item.sheetId, item.topicId]
  );

  const link = item.topic.link;
  const tweet = link?.tweet;

  const isLongTweet = useMemo(() => {
    if (!tweet?.text) return false;
    return tweet.text.length > 230 || tweet.text.split('\n').length > 6;
  }, [tweet?.text]);

  const displayTime = formatCardTimestamp(item.publishedAtMs ?? item.collectedAtMs, locale);
  const timeTooltip = useMemo(() => {
    const parts: string[] = [];
    const pub = formatFullTimestamp(item.publishedAtMs, locale);
    const col = formatFullTimestamp(item.collectedAtMs, locale);
    if (pub) parts.push(t('card.timePublished', { time: pub }));
    if (col && col !== pub) parts.push(t('card.timeCollected', { time: col }));
    return parts.join('\n');
  }, [item.publishedAtMs, item.collectedAtMs, locale, t]);

  const priorityMeta =
    item.priority < NO_PRIORITY_VALUE ? PRIORITY_BY_VALUE.get(item.priority) ?? null : null;

  const noteSnippet = useMemo(
    () => (item.hasNote ? stripMarkdownPreview(item.note) : ''),
    [item.hasNote, item.note]
  );

  const openImagePreview = (image: TopicImageAttachment) => {
    hostApi.openLightbox(image);
  };

  const handleSaveTitle = () => {
    const cleaned = draftTitle.trim();
    setEditingTitle(false);
    if (!cleaned || cleaned === item.topic.title) {
      setDraftTitle(item.topic.title);
      return;
    }
    hostApi.updateTopic(topicRef, { title: cleaned, titleManuallyEdited: true });
  };

  const handleAddLabelSubmit = () => {
    const cleaned = draftLabel.trim().replace(/^#/, '');
    if (cleaned) {
      hostApi.addTopicLabel(topicRef, cleaned);
    }
    setDraftLabel('');
    setAddingLabel(false);
  };

  const handleCopyLink = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!item.url) return;
    void navigator.clipboard
      ?.writeText(item.url)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => {});
  };

  const taskBtnClass =
    item.taskStatus === 'done'
      ? 'jb-wf-action-btn jb-wf-action-btn--task-done'
      : item.taskStatus === 'in-progress'
        ? 'jb-wf-action-btn jb-wf-action-btn--task-progress'
        : 'jb-wf-action-btn jb-wf-action-btn--task-todo';

  const cardClassName = [
    'jb-wf-card',
    isFocused ? 'jb-wf-card--focused' : '',
    isSelected ? 'jb-wf-card--selected' : '',
    isFlashing ? 'jb-wf-card--flash' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const renderEditableTitle = (subtle = false) => {
    if (editingTitle) {
      return (
        <div
          className="jb-wf-title-editor"
          onClick={(e) => e.stopPropagation()}
        >
          <input
            type="text"
            className="jb-wf-inline-input"
            value={draftTitle}
            placeholder={t('card.titlePlaceholder')}
            autoFocus
            onChange={(e) => setDraftTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSaveTitle();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setDraftTitle(item.topic.title);
                setEditingTitle(false);
              }
            }}
            onBlur={handleSaveTitle}
          />
          <button
            type="button"
            className="jb-wf-inline-btn jb-wf-inline-btn--primary"
            onMouseDown={(e) => {
              e.preventDefault();
              handleSaveTitle();
            }}
          >
            {t('card.saveTitle')}
          </button>
        </div>
      );
    }

    if (!item.title && subtle) return null;

    return (
      <div className="jb-wf-card-title-row">
        <h4
          className={`jb-wf-card-title${subtle ? ' jb-wf-card-title--subtle' : ''}`}
          onDoubleClick={(e) => {
            e.stopPropagation();
            setEditingTitle(true);
          }}
        >
          {item.title || item.domain || item.url}
        </h4>
        <button
          type="button"
          className="jb-wf-mini-icon-link"
          title={t('card.editTitle')}
          aria-label={t('card.editTitle')}
          onClick={(e) => {
            e.stopPropagation();
            setEditingTitle(true);
          }}
        >
          <svg
            width={12}
            height={12}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
          </svg>
        </button>
      </div>
    );
  };

  const renderXBody = () => {
    if (link?.status === 'loading' && !tweet) {
      return (
        <>
          <div className="jb-wf-loading-pulse">{t('card.loadingTweet')}</div>
          {renderEditableTitle(true)}
        </>
      );
    }

    if (!tweet) {
      return (
        <>
          {renderEditableTitle(false)}
          {link?.thumbnailDataUrl && (
            <button
              type="button"
              className="jb-wf-visual-frame"
              aria-label={t('card.openLightbox')}
              onClick={(e) => {
                e.stopPropagation();
                openImagePreview({
                  dataUrl: link.thumbnailDataUrl!,
                  name: item.title || 'X preview',
                });
              }}
            >
              <img src={link.thumbnailDataUrl} alt={item.title || 'X'} loading="lazy" />
            </button>
          )}
          {link?.status === 'error' && (
            <div className="jb-wf-site-row">{t('card.fetchFailed')}</div>
          )}
        </>
      );
    }

    const authorInitial = (tweet.authorName || tweet.authorHandle || 'X')
      .trim()
      .slice(0, 1)
      .toUpperCase();
    const mediaList = (tweet.media ?? [])
      .filter((m) => Boolean(m.dataUrl || m.url))
      .slice(0, 4);

    const repliesText = formatCompactCount(tweet.replies);
    const retweetsText = formatCompactCount(tweet.retweets);
    const likesText = formatCompactCount(tweet.likes);
    const viewsText = formatCompactCount(tweet.views);
    const hasAnyMetric =
      showEngagementMetrics &&
      Boolean(
        (tweet.replies ?? 0) > 0 ||
          (tweet.retweets ?? 0) > 0 ||
          (tweet.likes ?? 0) > 0 ||
          (tweet.views ?? 0) > 0
      );

    const customTopicTitleDiffers =
      Boolean(item.topic.title.trim()) &&
      !tweet.text.startsWith(item.topic.title.trim()) &&
      item.topic.title.trim() !== `@${tweet.authorHandle}` &&
      item.topic.title.trim() !== tweet.authorName;

    return (
      <>
        <div className="jb-wf-x-author">
          {tweet.avatarDataUrl ? (
            <img
              src={tweet.avatarDataUrl}
              alt={tweet.authorName}
              className="jb-wf-x-avatar"
              loading="lazy"
            />
          ) : (
            <div className="jb-wf-x-avatar-fallback" aria-hidden="true">
              {authorInitial}
            </div>
          )}
          <div className="jb-wf-x-author-meta">
            <div className="jb-wf-x-name-row">
              <span className="jb-wf-x-name">{tweet.authorName}</span>
              {tweet.verified && (
                <VerifiedIcon
                  type={tweet.verifiedType ?? 'blue'}
                  ariaLabel={t('card.verifiedAria')}
                />
              )}
            </div>
            <div className="jb-wf-x-handle">@{tweet.authorHandle.replace(/^@/, '')}</div>
          </div>
          {!editingTitle && !customTopicTitleDiffers && (
            <button
              type="button"
              className="jb-wf-mini-icon-link"
              title={t('card.editTitle')}
              aria-label={t('card.editTitle')}
              onClick={(e) => {
                e.stopPropagation();
                setEditingTitle(true);
              }}
            >
              <svg
                width={12}
                height={12}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
            </button>
          )}
        </div>

        {(editingTitle || customTopicTitleDiffers) && renderEditableTitle(true)}

        {tweet.text && (
          <>
            <p className={`jb-wf-x-text${isLongTweet && !expandedText ? ' jb-wf-x-text--clamped' : ''}`}>
              {renderTweetRichText(tweet.text)}
            </p>
            {isLongTweet && (
              <button
                type="button"
                className="jb-wf-text-toggle"
                onClick={(e) => {
                  e.stopPropagation();
                  setExpandedText((prev) => !prev);
                }}
              >
                {expandedText ? t('card.showLess') : t('card.showMore')}
              </button>
            )}
          </>
        )}

        {mediaList.length > 0 && (
          <div className={`jb-wf-media-grid jb-wf-media-grid--${mediaList.length}`}>
            {mediaList.map((m, idx) => {
              const src = m.dataUrl || m.url;
              return (
                <button
                  key={`media-${idx}`}
                  type="button"
                  className="jb-wf-media-tile"
                  aria-label={t('card.openLightbox')}
                  onClick={(e) => {
                    e.stopPropagation();
                    openImagePreview({
                      dataUrl: src,
                      naturalWidth: m.width,
                      naturalHeight: m.height,
                      name: m.altText || `${tweet.authorName} (${idx + 1})`,
                    });
                  }}
                >
                  <img
                    src={src}
                    alt={m.altText || tweet.authorName}
                    loading="lazy"
                    draggable={false}
                  />
                  {m.type === 'video' && (
                    <span className="jb-wf-media-badge">▶ {t('card.videoBadge')}</span>
                  )}
                  {m.type === 'gif' && (
                    <span className="jb-wf-media-badge">{t('card.gifBadge')}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {tweet.quotedTweet && (
          <div className="jb-wf-quote-box">
            <div className="jb-wf-quote-head">
              <span className="jb-wf-quote-author">{tweet.quotedTweet.authorName}</span>
              {tweet.quotedTweet.verified && (
                <VerifiedIcon
                  type={tweet.quotedTweet.verifiedType ?? 'blue'}
                  ariaLabel={t('card.verifiedAria')}
                />
              )}
              <span className="jb-wf-quote-handle">
                @{tweet.quotedTweet.authorHandle.replace(/^@/, '')}
              </span>
            </div>
            <p className="jb-wf-quote-text">{tweet.quotedTweet.text}</p>
          </div>
        )}

        {hasAnyMetric && (
          <div className="jb-wf-metrics">
            {repliesText && (tweet.replies ?? 0) > 0 && (
              <span className="jb-wf-metric-item" title={t('card.metricReplies')}>
                <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M21 11.5a8.4 8.4 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 12.5 3h.5a8.5 8.5 0 0 1 8 8.5Z" />
                </svg>
                {repliesText}
              </span>
            )}
            {retweetsText && (tweet.retweets ?? 0) > 0 && (
              <span className="jb-wf-metric-item" title={t('card.metricRetweets')}>
                <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="m17 2 4 4-4 4" />
                  <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
                  <path d="m7 22-4-4 4-4" />
                  <path d="M21 13v1a4 4 0 0 1-4 4H3" />
                </svg>
                {retweetsText}
              </span>
            )}
            {likesText && (tweet.likes ?? 0) > 0 && (
              <span className="jb-wf-metric-item" title={t('card.metricLikes')}>
                <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z" />
                </svg>
                {likesText}
              </span>
            )}
            {viewsText && (tweet.views ?? 0) > 0 && (
              <span className="jb-wf-metric-item" title={t('card.metricViews')}>
                <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
                {viewsText}
              </span>
            )}
          </div>
        )}
      </>
    );
  };

  const renderYouTubeBody = () => {
    const thumb = link?.thumbnailDataUrl || item.topic.image?.dataUrl;
    const safeUrl = isSafeHttpUrl(item.url) ? item.url : undefined;

    return (
      <>
        {safeUrl ? (
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="jb-wf-yt-thumb"
            onClick={(e) => e.stopPropagation()}
          >
            {thumb ? (
              <img src={thumb} alt={item.title || 'YouTube'} loading="lazy" draggable={false} />
            ) : (
              <div className="jb-wf-yt-placeholder">
                <PlatformGlyph source="youtube" size={34} />
              </div>
            )}
            <span className="jb-wf-yt-play-pill" aria-hidden="true">
              <svg width={14} height={14} viewBox="0 0 24 24" fill="currentColor">
                <path d="M8 5v14l11-7z" />
              </svg>
            </span>
            {item.duration && <span className="jb-wf-duration-badge">{item.duration}</span>}
          </a>
        ) : (
          <div className="jb-wf-yt-thumb">
            {thumb ? (
              <img src={thumb} alt={item.title || 'YouTube'} loading="lazy" draggable={false} />
            ) : (
              <div className="jb-wf-yt-placeholder">
                <PlatformGlyph source="youtube" size={34} />
              </div>
            )}
            {item.duration && <span className="jb-wf-duration-badge">{item.duration}</span>}
          </div>
        )}
        {renderEditableTitle(false)}
        {(item.author || item.domain) && (
          <div className="jb-wf-site-row">
            {item.author && <strong style={{ color: 'var(--jb-wf-text-secondary)' }}>{item.author}</strong>}
            {item.author && item.domain && <span>·</span>}
            {item.domain && <span className="jb-wf-domain-text">{item.domain}</span>}
          </div>
        )}
      </>
    );
  };

  const renderSocialPreviewBody = () => {
    const thumb = link?.thumbnailDataUrl || item.topic.image?.dataUrl;
    return (
      <>
        {thumb && (
          <button
            type="button"
            className="jb-wf-visual-frame"
            aria-label={t('card.openLightbox')}
            onClick={(e) => {
              e.stopPropagation();
              openImagePreview({
                dataUrl: thumb,
                name: item.title || item.author || item.source,
              });
            }}
          >
            <img src={thumb} alt={item.title || item.source} loading="lazy" draggable={false} />
            {item.duration && <span className="jb-wf-duration-badge">{item.duration}</span>}
          </button>
        )}
        {renderEditableTitle(false)}
        {(item.author || item.domain) && (
          <div className="jb-wf-site-row">
            {item.author && <strong style={{ color: 'var(--jb-wf-text-secondary)' }}>{item.author}</strong>}
            {item.author && item.domain && <span>·</span>}
            {item.domain && <span className="jb-wf-domain-text">{item.domain}</span>}
          </div>
        )}
      </>
    );
  };

  const renderImageBody = () => {
    const img = item.topic.image;
    return (
      <>
        {img?.dataUrl && (
          <button
            type="button"
            className="jb-wf-pure-image-wrap"
            aria-label={t('card.openLightbox')}
            onClick={(e) => {
              e.stopPropagation();
              openImagePreview({
                dataUrl: img.dataUrl,
                width: img.width,
                height: img.height,
                naturalWidth: img.naturalWidth,
                naturalHeight: img.naturalHeight,
                mimeType: img.mimeType,
                name: img.name || item.title,
              });
            }}
          >
            <img
              src={img.dataUrl}
              alt={item.title || img.name || 'Image'}
              loading="lazy"
              draggable={false}
            />
          </button>
        )}
        {renderEditableTitle(true)}
      </>
    );
  };

  const renderWebBody = () => {
    const thumb = link?.thumbnailDataUrl || item.topic.image?.dataUrl;
    return (
      <>
        {thumb && (
          <button
            type="button"
            className="jb-wf-web-banner"
            aria-label={t('card.openLightbox')}
            onClick={(e) => {
              e.stopPropagation();
              openImagePreview({
                dataUrl: thumb,
                name: item.title || item.domain || 'Web',
              });
            }}
          >
            <img src={thumb} alt={item.title || item.domain || 'Web'} loading="lazy" draggable={false} />
          </button>
        )}
        <div className="jb-wf-site-row">
          {link?.faviconDataUrl ? (
            <img src={link.faviconDataUrl} alt="" className="jb-wf-favicon" />
          ) : (
            <PlatformGlyph source="web" size={13} />
          )}
          <span className="jb-wf-domain-text">
            {link?.siteName || item.domain || item.url}
          </span>
        </div>
        {renderEditableTitle(false)}
      </>
    );
  };

  const renderCardBody = () => {
    switch (item.source) {
      case 'x':
        return renderXBody();
      case 'youtube':
        return renderYouTubeBody();
      case 'instagram':
      case 'facebook':
        return renderSocialPreviewBody();
      case 'image':
        return renderImageBody();
      case 'web':
        return renderWebBody();
    }
  };

  return (
    <article
      className={cardClassName}
      data-waterfall-card={item.key}
      data-waterfall-topic-id={item.topicId}
      data-waterfall-source={item.source}
      onClick={() => onCardClick(item)}
    >
      {/* Top Meta Bar */}
      <div className="jb-wf-card-header">
        <div className="jb-wf-card-header-left">
          <input
            type="checkbox"
            className="jb-wf-checkbox"
            checked={isSelected}
            aria-label={t('card.selectAria')}
            onClick={(e) => e.stopPropagation()}
            onChange={() => onToggleSelect(item.key)}
          />
          <span className={`jb-wf-source-pill jb-wf-source-pill--${item.source}`}>
            <PlatformGlyph source={item.source} size={11} />
            <span>{t(getSourceLabelKey(item.source))}</span>
          </span>
          {showSheetBadge && (
            <span className="jb-wf-sheet-pill" title={item.sheetTitle}>
              {item.sheetTitle}
            </span>
          )}
        </div>

        <div className="jb-wf-card-header-right">
          {displayTime && (
            <span className="jb-wf-timestamp" title={timeTooltip || undefined}>
              {displayTime}
            </span>
          )}
          {item.url && (
            <button
              type="button"
              className="jb-wf-mini-icon-link"
              title={copied ? t('card.copied') : t('card.copyLink')}
              aria-label={copied ? t('card.copied') : t('card.copyLink')}
              onClick={handleCopyLink}
            >
              {copied ? (
                <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              ) : (
                <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                  <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                </svg>
              )}
            </button>
          )}
          {isSafeHttpUrl(item.url) && (
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="jb-wf-mini-icon-link"
              title={t('card.openExternal')}
              aria-label={t('card.openExternal')}
              onClick={(e) => e.stopPropagation()}
            >
              <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                <polyline points="15 3 21 3 21 9" />
                <line x1="10" y1="14" x2="21" y2="3" />
              </svg>
            </a>
          )}
        </div>
      </div>

      {/* Platform Visual Body */}
      <div className="jb-wf-card-body">
        {renderCardBody()}

        {/* Active Priority, Symbol Markers, and Inline Label Pills */}
        {(priorityMeta || item.symbolMarkers.length > 0 || item.labels.length > 0 || addingLabel) && (
          <div className="jb-wf-meta-strip" onClick={(e) => e.stopPropagation()}>
            {priorityMeta && (
              <span
                className="jb-wf-priority-badge"
                style={{ backgroundColor: priorityMeta.bgColor }}
              >
                {priorityMeta.badge}
              </span>
            )}
            {item.symbolMarkers.map((markerId) => {
              const sym = SYMBOL_BY_ID.get(markerId);
              if (!sym) return null;
              return (
                <span
                  key={markerId}
                  className="jb-wf-symbol-badge"
                  title={t(sym.labelKey)}
                >
                  {sym.glyph}
                </span>
              );
            })}
            {item.labels.map((label) => (
              <span key={label} className="jb-wf-label-pill">
                <span className="jb-wf-label-pill-text">#{label}</span>
                <button
                  type="button"
                  className="jb-wf-label-remove"
                  aria-label={t('card.removeLabel', { label })}
                  title={t('card.removeLabel', { label })}
                  onClick={() => hostApi.removeTopicLabel(topicRef, label)}
                >
                  ×
                </button>
              </span>
            ))}
            {addingLabel && (
              <input
                type="text"
                className="jb-wf-inline-input"
                style={{ width: 96, height: 22, fontSize: 11 }}
                placeholder={t('card.labelPlaceholder')}
                value={draftLabel}
                autoFocus
                onChange={(e) => setDraftLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddLabelSubmit();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setDraftLabel('');
                    setAddingLabel(false);
                  }
                }}
                onBlur={handleAddLabelSubmit}
              />
            )}
          </div>
        )}

        {/* Markdown Note Preview (Click to open independent middle NoteSplitPane) */}
        {item.hasNote && noteSnippet && (
          <button
            type="button"
            className="jb-wf-note-preview"
            title={t('card.openNote')}
            onClick={(e) => {
              e.stopPropagation();
              hostApi.openNoteForTopic(item.topicId, { sheetId: item.sheetId });
            }}
          >
            <svg
              width={13}
              height={13}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ flexShrink: 0, marginTop: 1 }}
              aria-hidden="true"
            >
              <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
              <polyline points="14 2 14 8 20 8" />
            </svg>
            <span className="jb-wf-note-preview-text">{noteSnippet}</span>
          </button>
        )}
      </div>

      {/* Shared Editor Action Bar */}
      <div
        ref={footerRef}
        className="jb-wf-card-footer"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="jb-wf-card-actions-group">
          {/* Task Status One-Click Cycle */}
          <button
            type="button"
            className={taskBtnClass}
            title={t('card.cycleTask', { status: t(getTaskStatusLabelKey(item.taskStatus)) })}
            aria-label={t('card.cycleTask', { status: t(getTaskStatusLabelKey(item.taskStatus)) })}
            onClick={() => hostApi.cycleTopicTaskStatus(topicRef)}
          >
            {item.taskStatus === 'done' ? (
              <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9.5" />
                <path d="m8.5 12.2 2.4 2.4 4.8-5.1" />
              </svg>
            ) : item.taskStatus === 'in-progress' ? (
              <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <circle cx="12" cy="12" r="9.5" />
                <path d="M12 2.5a9.5 9.5 0 0 1 0 19z" fill="currentColor" stroke="none" />
              </svg>
            ) : item.taskStatus === 'todo' ? (
              <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <circle cx="12" cy="12" r="9.5" />
              </svg>
            ) : (
              <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="3 3" aria-hidden="true">
                <circle cx="12" cy="12" r="9.5" />
              </svg>
            )}
          </button>

          {/* Priority Quick-Picker */}
          <div className="jb-wf-popover-anchor">
            <button
              type="button"
              className={`jb-wf-action-btn${priorityMeta ? ' jb-wf-action-btn--active' : ''}`}
              title={t('card.setPriority')}
              aria-label={t('card.setPriority')}
              aria-expanded={openPicker === 'priority'}
              onClick={() => setOpenPicker((p) => (p === 'priority' ? null : 'priority'))}
            >
              <span>{priorityMeta ? priorityMeta.badge : 'P'}</span>
            </button>
            {openPicker === 'priority' && (
              <div className="jb-wf-card-picker" role="menu">
                {WATERFALL_PRIORITY_ITEMS.map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    className={`jb-wf-picker-chip${item.priority === p.value ? ' jb-wf-picker-chip--active' : ''}`}
                    style={{
                      backgroundColor: p.bgColor,
                      borderColor: p.bgColor,
                      color: '#ffffff',
                    }}
                    onClick={() => {
                      hostApi.setTopicPriority(topicRef, item.priority === p.value ? null : p.value);
                      setOpenPicker(null);
                    }}
                  >
                    {p.badge}
                  </button>
                ))}
                {priorityMeta && (
                  <button
                    type="button"
                    className="jb-wf-picker-chip"
                    onClick={() => {
                      hostApi.setTopicPriority(topicRef, null);
                      setOpenPicker(null);
                    }}
                  >
                    {t('card.clearPriority')}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Symbol Marker Quick-Picker */}
          <div className="jb-wf-popover-anchor">
            <button
              type="button"
              className={`jb-wf-action-btn${item.symbolMarkers.length > 0 ? ' jb-wf-action-btn--active' : ''}`}
              title={t('card.toggleMarkers')}
              aria-label={t('card.toggleMarkers')}
              aria-expanded={openPicker === 'markers'}
              onClick={() => setOpenPicker((p) => (p === 'markers' ? null : 'markers'))}
            >
              <span aria-hidden="true">★</span>
            </button>
            {openPicker === 'markers' && (
              <div className="jb-wf-card-picker" role="menu">
                {WATERFALL_SYMBOL_ITEMS.map((sym) => {
                  const active = item.symbolMarkers.includes(sym.id);
                  return (
                    <button
                      key={sym.id}
                      type="button"
                      className={`jb-wf-picker-chip${active ? ' jb-wf-picker-chip--active' : ''}`}
                      title={t(sym.labelKey)}
                      aria-label={t(sym.labelKey)}
                      onClick={() => hostApi.toggleTopicMarker(topicRef, sym.id)}
                    >
                      {sym.glyph}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Inline Label Add Button */}
          <button
            type="button"
            className="jb-wf-action-btn"
            title={t('card.addLabel')}
            aria-label={t('card.addLabel')}
            onClick={() => setAddingLabel(true)}
          >
            <span>#</span>
          </button>
        </div>

        <div className="jb-wf-card-actions-group">
          {/* Open Middle MD Note Pane (never closes Inspector) */}
          <button
            type="button"
            className={`jb-wf-action-btn${item.hasNote ? ' jb-wf-action-btn--active' : ''}`}
            title={t('card.openNote')}
            onClick={() => hostApi.openNoteForTopic(item.topicId, { sheetId: item.sheetId })}
          >
            <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
              <polyline points="14 2 14 8 20 8" />
            </svg>
            <span>{t('card.note')}</span>
          </button>

          {/* Focus & Center on Left Mind Map Canvas */}
          <button
            type="button"
            className="jb-wf-action-btn"
            title={t('card.locateTooltip')}
            onClick={() => hostApi.focusTopicOnCanvas(item.topicId, item.sheetId)}
          >
            <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="7" />
              <circle cx="12" cy="12" r="2" />
              <line x1="12" y1="2" x2="12" y2="5" />
              <line x1="12" y1="19" x2="12" y2="22" />
              <line x1="2" y1="12" x2="5" y2="12" />
              <line x1="19" y1="12" x2="22" y2="12" />
            </svg>
            <span>{t('card.locate')}</span>
          </button>
        </div>
      </div>
    </article>
  );
};
