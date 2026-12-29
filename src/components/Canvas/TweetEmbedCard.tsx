import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  ExternalLink,
  Heart,
  Link2,
  Loader2,
  MessageCircle,
  Play,
  Repeat2,
} from 'lucide-react';
import { TWEET_CARD_WIDTH_PX } from '../../core/linkDisplay';
import { handleExternalLinkClick, openExternalLink } from '../../core/openExternalLink';
import type { LinkAttachment, TopicImageAttachment } from '../../core/types';
import { getActiveLocale, toIntlLocaleTag, useI18n, type ResolvedLocale } from '../../i18n';

interface TweetEmbedCardProps {
  link: LinkAttachment;
  isDark: boolean;
  onOpenImageLightbox?: (image: TopicImageAttachment) => void;
}

export function formatCompactMetric(n?: number): string | null {
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) return null;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(Math.floor(n));
}

export function formatTweetTimestamp(
  createdTimestamp?: number,
  createdAt?: string,
  locale?: ResolvedLocale
): string | null {
  let d: Date | null = null;
  if (typeof createdTimestamp === 'number' && Number.isFinite(createdTimestamp)) {
    const ms = createdTimestamp > 1e12 ? createdTimestamp : createdTimestamp * 1000;
    d = new Date(ms);
  } else if (createdAt) {
    const parsed = new Date(createdAt);
    if (!Number.isNaN(parsed.getTime())) d = parsed;
  }
  if (!d || Number.isNaN(d.getTime())) return createdAt?.trim() || null;

  try {
    const intlTag = toIntlLocaleTag(locale ?? getActiveLocale());
    const timeStr = d.toLocaleTimeString(intlTag, {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    const dateStr = d.toLocaleDateString(intlTag, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    return `${timeStr} · ${dateStr}`;
  } catch {
    return d.toISOString().slice(0, 16).replace('T', ' ');
  }
}

const XBrandLogo: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor" className={className}>
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
);

const VerifiedBadge: React.FC<{
  type?: 'blue' | 'gold' | 'gray' | 'none';
  ariaLabel: string;
}> = ({ type = 'blue', ariaLabel }) => {
  if (type === 'none') return null;
  const color =
    type === 'gold' ? '#E2B719' : type === 'gray' ? '#8B98A5' : '#1D9BF0';
  return (
    <svg
      viewBox="0 0 22 22"
      aria-label={ariaLabel}
      className="h-3.5 w-3.5 shrink-0"
      style={{ color }}
      fill="currentColor"
    >
      <path d="M20.396 11c-.018-.646-.215-1.275-.57-1.816-.354-.54-.852-.972-1.438-1.246.223-.607.27-1.264.14-1.897-.131-.634-.437-1.218-.882-1.687-.47-.445-1.053-.75-1.687-.882-.633-.13-1.29-.083-1.897.14-.273-.587-.704-1.086-1.245-1.44S11.647 1.62 11 1.604c-.646.017-1.273.213-1.813.568s-.969.854-1.24 1.44c-.608-.223-1.267-.272-1.902-.14-.635.13-1.22.436-1.69.882-.445.47-.749 1.055-.878 1.688-.13.633-.08 1.29.144 1.896-.587.274-1.087.705-1.443 1.245-.356.54-.555 1.17-.574 1.817.02.647.218 1.276.574 1.817.356.54.856.972 1.443 1.245-.224.606-.274 1.263-.144 1.896.13.634.433 1.218.877 1.688.47.443 1.054.747 1.687.878.633.132 1.29.084 1.897-.136.274.586.705 1.084 1.246 1.439.54.354 1.17.551 1.816.569.647-.016 1.276-.213 1.817-.567s.972-.854 1.245-1.44c.604.239 1.266.296 1.903.164.636-.132 1.22-.447 1.68-.907.46-.46.776-1.044.908-1.681s.075-1.299-.165-1.903c.586-.274 1.084-.705 1.439-1.246.354-.54.551-1.17.569-1.816zM9.662 14.85l-3.429-3.428 1.293-1.302 2.072 2.072 4.4-4.794 1.347 1.246z" />
    </svg>
  );
};

function renderHighlightedTweetText(text: string): React.ReactNode[] {
  const tokenRegex = /(https?:\/\/[^\s]+|@[A-Za-z0-9_]{1,30}|#[^\s#@.,!?;:()[\]{}]+)/g;
  const parts = text.split(tokenRegex);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (/^https?:\/\//i.test(part)) {
      const display = part.replace(/^https?:\/\//i, '');
      const clipped = display.length > 36 ? `${display.slice(0, 34)}…` : display;
      return (
        <a
          key={`lnk-${idx}`}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => handleExternalLinkClick(e, part)}
          className="text-[#1D9BF0] hover:underline"
        >
          {clipped}
        </a>
      );
    }
    if (part.startsWith('@') || part.startsWith('#')) {
      return (
        <span key={`tok-${idx}`} className="text-[#1D9BF0]">
          {part}
        </span>
      );
    }
    return <React.Fragment key={`txt-${idx}`}>{part}</React.Fragment>;
  });
}

export const TweetEmbedCard: React.FC<TweetEmbedCardProps> = ({
  link,
  isDark,
  onOpenImageLightbox,
}) => {
  const { t, locale } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  const widthPx = TWEET_CARD_WIDTH_PX[link.tweetWidth ?? 'md'];
  const tweet = link.tweet;

  const isLongText = useMemo(() => {
    if (!tweet?.text) return false;
    const lines = tweet.text.split('\n').length;
    return tweet.text.length > 210 || lines > 6;
  }, [tweet?.text]);

  const cardBg = isDark ? '#15202B' : '#FFFFFF';
  const cardText = isDark ? '#F7F9F9' : '#0F1419';
  const mutedText = isDark ? '#8B98A5' : '#536471';
  const dividerColor = isDark ? 'rgba(139, 152, 165, 0.24)' : 'rgba(15, 20, 25, 0.12)';
  const quoteBg = isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(15, 20, 25, 0.025)';

  // Loading skeleton state
  if (link.status === 'loading' && !tweet) {
    return (
      <div
        data-tweet-embed-card="loading"
        style={{ width: widthPx, backgroundColor: cardBg, color: cardText }}
        className="overflow-hidden rounded-[12px] p-3.5 text-left"
      >
        <div className="mb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 animate-pulse rounded-full bg-slate-500/25" />
            <div className="space-y-1.5">
              <div className="h-3 w-24 animate-pulse rounded bg-slate-500/25" />
              <div className="h-2.5 w-16 animate-pulse rounded bg-slate-500/20" />
            </div>
          </div>
          <XBrandLogo className="h-4 w-4 opacity-55" />
        </div>
        <div className="flex items-center gap-2 py-2 text-xs" style={{ color: mutedText }}>
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1D9BF0]" />
          <span>{t('canvas.tweet.loading')}</span>
        </div>
      </div>
    );
  }

  // Fallback error card (still preserves clickable link cleanly)
  if (!tweet) {
    return (
      <div
        data-tweet-embed-card="fallback"
        style={{ width: widthPx, backgroundColor: cardBg, color: cardText }}
        className="overflow-hidden rounded-[12px] p-3 text-left"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <XBrandLogo className="h-4 w-4 shrink-0" />
            <span className="truncate text-xs font-semibold">
              {link.fetchedTitle || link.url}
            </span>
          </div>
          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => handleExternalLinkClick(e, link.url)}
            className="shrink-0 rounded-md p-1 opacity-70 hover:opacity-100"
            title={t('canvas.tweet.openOnX')}
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
        {link.status === 'error' && (
          <div className="mt-1.5 flex items-center gap-1 text-[11px] text-amber-500">
            <AlertCircle className="h-3 w-3 shrink-0" />
            <span className="truncate">{link.errorMessage || t('canvas.tweet.fetchError')}</span>
          </div>
        )}
      </div>
    );
  }

  const timestampText = formatTweetTimestamp(tweet.createdTimestamp, tweet.createdAt, locale);
  const likesStr = formatCompactMetric(tweet.likes);
  const repliesStr = formatCompactMetric(tweet.replies);
  const retweetsStr = formatCompactMetric(tweet.retweets);
  const mediaList = (tweet.media ?? []).filter((m) => Boolean(m.dataUrl || m.url)).slice(0, 4);

  const handleCopyTweetLink = (e: React.MouseEvent) => {
    e.stopPropagation();
    void navigator.clipboard
      ?.writeText(link.url)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      })
      .catch(() => {});
  };

  const authorInitial = (tweet.authorName || tweet.authorHandle || 'X').trim().slice(0, 1).toUpperCase();

  return (
    <div
      data-tweet-embed-card="ready"
      data-tweet-id={tweet.tweetId}
      style={{ width: widthPx, backgroundColor: cardBg, color: cardText }}
      className="overflow-hidden rounded-[12px] p-3.5 text-left select-text"
    >
      {/* Header: Avatar + Name + Verified + @handle + Follow + X Logo */}
      <div className="mb-2.5 flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {tweet.avatarDataUrl ? (
            <img
              src={tweet.avatarDataUrl}
              alt={tweet.authorName}
              draggable={false}
              className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-slate-500/20"
            />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1D9BF0]/20 text-sm font-bold text-[#1D9BF0]">
              {authorInitial}
            </div>
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-1">
              <span className="truncate text-[13.5px] font-bold leading-tight">
                {tweet.authorName}
              </span>
              {tweet.verified && (
                <VerifiedBadge
                  type={tweet.verifiedType ?? 'blue'}
                  ariaLabel={t('canvas.tweet.verifiedAria')}
                />
              )}
            </div>
            <div
              className="flex items-center gap-1 truncate text-[12px] leading-tight"
              style={{ color: mutedText }}
            >
              <span className="truncate">@{tweet.authorHandle}</span>
              <span>·</span>
              <a
                href={`https://x.com/${tweet.authorHandle}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => handleExternalLinkClick(e, `https://x.com/${tweet.authorHandle}`)}
                className="font-semibold text-[#1D9BF0] hover:underline"
              >
                {t('canvas.tweet.follow')}
              </a>
            </div>
          </div>
        </div>

        <a
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => handleExternalLinkClick(e, link.url)}
          title={t('canvas.tweet.openOriginal')}
          className="shrink-0 rounded-md p-1 opacity-85 transition hover:bg-slate-500/15 hover:opacity-100"
          style={{ color: cardText }}
        >
          <XBrandLogo className="h-4 w-4" />
        </a>
      </div>

      {/* Main Tweet Text */}
      {tweet.text && (
        <div className="text-[13.5px] leading-[1.52] whitespace-pre-wrap break-words">
          <div className={!expanded && isLongText ? 'line-clamp-6' : ''}>
            {renderHighlightedTweetText(tweet.text)}
          </div>
          {isLongText && (
            <button
              type="button"
              data-tweet-expand-toggle
              onClick={(e) => {
                e.stopPropagation();
                setExpanded((v) => !v);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              className="mt-1 text-[12px] font-semibold text-[#1D9BF0] hover:underline"
            >
              {expanded ? t('canvas.tweet.showLess') : t('canvas.tweet.showMore')}
            </button>
          )}
        </div>
      )}

      {/* Tweet Media Grid (1 to 4 cached photos / video posters, clickable for Lightbox) */}
      {mediaList.length > 0 && (
        <div
          className={`mt-2.5 grid overflow-hidden rounded-xl border ${
            mediaList.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
          } gap-0.5`}
          style={{ borderColor: dividerColor }}
        >
          {mediaList.map((m, idx) => {
            const imgSrc = m.dataUrl || m.url;
            return (
              <div
                key={`media-${idx}`}
                onClick={(e) => {
                  e.stopPropagation();
                  if (m.dataUrl && onOpenImageLightbox) {
                    onOpenImageLightbox({
                      dataUrl: m.dataUrl,
                      name: `${tweet.authorHandle}_${idx + 1}.jpg`,
                      width: m.width ?? 640,
                      height: m.height ?? 360,
                    });
                  } else {
                    void openExternalLink(link.url);
                  }
                }}
                onPointerDown={(e) => e.stopPropagation()}
                className="group/img relative cursor-zoom-in overflow-hidden bg-slate-900/20"
              >
                <img
                  src={imgSrc}
                  alt={m.altText || t('canvas.tweet.mediaAlt', { index: idx + 1 })}
                  draggable={false}
                  className={`w-full object-cover transition duration-200 group-hover/img:scale-[1.02] ${
                    mediaList.length === 1 ? 'max-h-56' : 'h-28'
                  }`}
                />
                {(m.type === 'video' || m.type === 'gif') && (
                  <div className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded bg-slate-950/80 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    <Play className="h-2.5 w-2.5 fill-current" />
                    <span>{m.type === 'gif' ? 'GIF' : t('canvas.node.videoBadge')}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Quoted Tweet Nested Box */}
      {tweet.quotedTweet && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            if (tweet.quotedTweet?.url) {
              void openExternalLink(tweet.quotedTweet.url);
            }
          }}
          onPointerDown={(e) => e.stopPropagation()}
          style={{ borderColor: dividerColor, backgroundColor: quoteBg }}
          className={`mt-2.5 rounded-xl border p-2.5 text-[12px] ${
            tweet.quotedTweet.url ? 'cursor-pointer hover:opacity-95' : ''
          }`}
        >
          <div className="mb-1 flex items-center gap-1.5">
            {tweet.quotedTweet.avatarDataUrl && (
              <img
                src={tweet.quotedTweet.avatarDataUrl}
                alt=""
                draggable={false}
                className="h-4 w-4 shrink-0 rounded-full object-cover"
              />
            )}
            <span className="truncate font-bold">{tweet.quotedTweet.authorName}</span>
            {tweet.quotedTweet.verified && (
              <VerifiedBadge
                type={tweet.quotedTweet.verifiedType ?? 'blue'}
                ariaLabel={t('canvas.tweet.verifiedAria')}
              />
            )}
            {tweet.quotedTweet.authorHandle && (
              <span className="truncate text-[11px]" style={{ color: mutedText }}>
                @{tweet.quotedTweet.authorHandle}
              </span>
            )}
          </div>
          <div className="line-clamp-3 leading-snug whitespace-pre-wrap break-words opacity-90">
            {tweet.quotedTweet.text}
          </div>
        </div>
      )}

      {/* Timestamp Row */}
      {timestampText && (
        <div className="mt-2.5 text-[11.5px]" style={{ color: mutedText }}>
          {timestampText}
        </div>
      )}

      {/* Engagement Footer */}
      <div
        className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-[11.5px] font-semibold"
        style={{ borderColor: dividerColor, color: mutedText }}
      >
        <div className="flex items-center gap-3.5">
          {likesStr && (
            <span className="inline-flex items-center gap-1">
              <Heart className="h-3.5 w-3.5 fill-[#F91880] text-[#F91880]" />
              <span>{likesStr}</span>
            </span>
          )}
          {repliesStr && (
            <span className="inline-flex items-center gap-1">
              <MessageCircle className="h-3.5 w-3.5 text-[#1D9BF0]" />
              <span>{repliesStr}</span>
            </span>
          )}
          {retweetsStr && (
            <span className="inline-flex items-center gap-1">
              <Repeat2 className="h-3.5 w-3.5 text-emerald-500" />
              <span>{retweetsStr}</span>
            </span>
          )}
        </div>

        <button
          type="button"
          data-tweet-copy-link
          onClick={handleCopyTweetLink}
          onPointerDown={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 transition hover:bg-slate-500/15"
          style={{ color: copied ? '#10B981' : mutedText }}
          title={t('canvas.tweet.copyLinkTitle')}
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
          <span>{copied ? t('common.copied') : t('canvas.tweet.copyLink')}</span>
        </button>
      </div>

      {/* Bottom Open-on-X / Read Replies Pill */}
      <a
        href={link.url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => handleExternalLinkClick(e, link.url)}
        onPointerDown={(e) => e.stopPropagation()}
        style={{ borderColor: dividerColor }}
        className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-full border py-1 text-[11.5px] font-bold text-[#1D9BF0] transition hover:bg-[#1D9BF0]/10"
      >
        <span>
          {repliesStr && Number(tweet.replies ?? 0) > 0
            ? t('canvas.tweet.viewRepliesOnX', { count: repliesStr })
            : t('canvas.tweet.openOriginal')}
        </span>
        <ExternalLink className="h-3 w-3" />
      </a>
    </div>
  );
};
