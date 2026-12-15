import dns from 'node:dns/promises';
import net from 'node:net';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type {
  LinkMediaType,
  QuotedTweetPreview,
  TweetEmbedData,
  TweetMediaItem,
} from '../src/core/types.ts';

export interface LinkPreviewResult {
  url: string;
  mediaType: LinkMediaType;
  title: string;
  siteName: string;
  thumbnailDataUrl?: string;
  faviconDataUrl?: string;
  duration?: string;
  author?: string;
  tweet?: TweetEmbedData;
}

interface CacheEntry {
  result: LinkPreviewResult;
  expiresAt: number;
}

const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_SIZE = 200;
const MAX_HTML_BYTES = 256 * 1024;
const MAX_THUMBNAIL_BYTES = 700 * 1024;
const MAX_FAVICON_BYTES = 64 * 1024;

const DEFAULT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const previewCache = new Map<string, CacheEntry>();

const KNOWN_VIDEO_DOMAINS = [
  'youtube.com',
  'youtu.be',
  'bilibili.com',
  'b23.tv',
  'vimeo.com',
  'twitch.tv',
  'tiktok.com',
  'dailymotion.com',
  'nicovideo.jp',
  'nico.ms',
];

export function isPrivateIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (version === 6) {
    const normalized = ip.toLowerCase();
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) {
      return true;
    }
    if (normalized.startsWith('::ffff:')) {
      return isPrivateIp(normalized.slice(7));
    }
    return false;
  }
  return true;
}

export async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS links are supported');
  }

  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Access to local or internal network addresses is not allowed');
  }

  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      throw new Error('Access to private IP addresses is not allowed');
    }
    return parsed;
  }

  let blockedError: Error | null = null;
  try {
    const records = await dns.lookup(host, { all: true });
    if (records.length === 0) {
      throw new Error('Unable to resolve domain name');
    }
    for (const rec of records) {
      if (isPrivateIp(rec.address)) {
        blockedError = new Error('Target domain resolves to a private network address; access blocked');
        break;
      }
    }
  } catch {
    // Allow fetch to surface network/DNS errors cleanly if lookup fails
  }
  if (blockedError) {
    throw blockedError;
  }

  return parsed;
}

export function decodeHtmlEntities(input: string): string {
  const named: Record<string, string> = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&apos;': "'",
    '&#39;': "'",
    '&nbsp;': ' ',
    '&mdash;': '—',
    '&ndash;': '–',
    '&hellip;': '…',
    '&copy;': '©',
    '&middot;': '·',
  };

  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&#([0-9]+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&[a-zA-Z0-9#]+;/g, (entity) => named[entity] ?? entity)
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatDuration(seconds: number): string | undefined {
  if (!Number.isFinite(seconds) || seconds <= 0) return undefined;
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (h > 0) {
    return `${h}:${pad(m)}:${pad(s)}`;
  }
  return `${m}:${pad(s)}`;
}

export function extractYouTubeVideoId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, '').replace(/^m\./, '').toLowerCase();
  if (host === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0];
    return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
  }
  if (host === 'youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
    const v = url.searchParams.get('v');
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
    const parts = url.pathname.split('/').filter(Boolean);
    if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && parts[1]) {
      const id = parts[1];
      if (/^[a-zA-Z0-9_-]{11}$/.test(id)) return id;
    }
  }
  return null;
}

export function extractBilibiliBvid(url: URL): string | null {
  const host = url.hostname.toLowerCase();
  if (!host.includes('bilibili.com')) return null;
  const match = url.pathname.match(/\/video\/(BV[0-9A-Za-z]+)/i);
  return match ? match[1] : null;
}

export function extractVimeoId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  if (host !== 'vimeo.com') return null;
  const match = url.pathname.match(/^\/(\d+)/);
  return match ? match[1] : null;
}

const TWEET_PREVIEW_HOSTS = new Set([
  'x.com',
  'twitter.com',
  'fxtwitter.com',
  'vxtwitter.com',
  'fixupx.com',
  'fixvx.com',
]);

export function extractTweetInfo(url: URL): { handle: string; tweetId: string } | null {
  const host = url.hostname
    .replace(/^www\./, '')
    .replace(/^mobile\./, '')
    .replace(/^m\./, '')
    .toLowerCase();
  if (!TWEET_PREVIEW_HOSTS.has(host)) return null;

  const match = url.pathname.match(
    /^\/(?:i\/web|([A-Za-z0-9_]{1,30}))\/status(?:es)?\/(\d{5,25})/i
  );
  if (match) {
    return { handle: match[1] || 'i', tweetId: match[2] };
  }
  const iMatch = url.pathname.match(/^\/i\/status(?:es)?\/(\d{5,25})/i);
  if (iMatch) {
    return { handle: 'i', tweetId: iMatch[1] };
  }
  return null;
}

export function computeTwitterSyndicationToken(tweetId: string): string {
  return ((Number(tweetId) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, '');
}

export function buildTweetSummaryTitle(authorName: string, handle: string, text: string): string {
  const cleanLine = text
    .replace(/https?:\/\/t\.co\/\S+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanLine) {
    return `${authorName || `@${handle}`}'s post`;
  }
  const snippet = cleanLine.length > 44 ? `${cleanLine.slice(0, 42)}…` : cleanLine;
  return authorName ? `${authorName}：${snippet}` : snippet;
}

function mapFxVerifiedType(raw?: string | null): 'blue' | 'gold' | 'gray' | 'none' {
  const low = (raw ?? '').toLowerCase();
  if (low === 'business' || low === 'organization' || low === 'gold') return 'gold';
  if (low === 'government' || low === 'gray') return 'gray';
  if (low === 'blue' || low === 'verified') return 'blue';
  return 'blue';
}

function stripHtmlTags(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function isKnownVideoUrl(url: URL): boolean {
  const host = url.hostname.replace(/^www\./, '').replace(/^m\./, '').toLowerCase();
  return KNOWN_VIDEO_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

export interface ParsedHtmlMeta {
  title?: string;
  siteName?: string;
  thumbnailUrl?: string;
  faviconUrl?: string;
  mediaType: 'video' | 'webpage';
}

function getAttr(tag: string, attrName: string): string | undefined {
  const regex = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` + '`]+))', 'i');
  const match = tag.match(regex);
  if (!match) return undefined;
  return match[1] ?? match[2] ?? match[3];
}

function resolveRelativeUrl(candidate: string | undefined, baseUrl: string): string | undefined {
  if (!candidate) return undefined;
  const trimmed = candidate.trim();
  if (!trimmed || trimmed.startsWith('data:')) return undefined;
  try {
    return new URL(trimmed, baseUrl).href;
  } catch {
    return undefined;
  }
}

export function parseHtmlMetadata(html: string, baseUrl: string): ParsedHtmlMeta {
  const headMatch = html.match(/<head[^>]*>([\s\S]*?)<\/head>/i);
  const scope = headMatch ? headMatch[1] : html.slice(0, 64 * 1024);

  const metaMap = new Map<string, string>();
  const metaTags = scope.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of metaTags) {
    const key = (getAttr(tag, 'property') ?? getAttr(tag, 'name') ?? '').toLowerCase().trim();
    const content = getAttr(tag, 'content');
    if (key && content && !metaMap.has(key)) {
      metaMap.set(key, decodeHtmlEntities(content));
    }
  }

  let titleTagText: string | undefined;
  const titleMatch = scope.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch?.[1]) {
    titleTagText = decodeHtmlEntities(titleMatch[1]);
  }

  let faviconCandidate: string | undefined;
  let imageSrcCandidate: string | undefined;
  const linkTags = scope.match(/<link\b[^>]*>/gi) ?? [];
  for (const tag of linkTags) {
    const rel = (getAttr(tag, 'rel') ?? '').toLowerCase();
    const href = getAttr(tag, 'href');
    if (!href) continue;
    if (rel === 'image_src' && !imageSrcCandidate) {
      imageSrcCandidate = href;
    } else if ((rel.includes('icon') || rel === 'shortcut icon') && !faviconCandidate) {
      faviconCandidate = href;
    }
  }

  const title = metaMap.get('og:title') ?? metaMap.get('twitter:title') ?? titleTagText;
  const siteName = metaMap.get('og:site_name');
  const rawThumb =
    metaMap.get('og:image:secure_url') ??
    metaMap.get('og:image') ??
    metaMap.get('twitter:image') ??
    metaMap.get('twitter:image:src') ??
    imageSrcCandidate;

  const ogType = (metaMap.get('og:type') ?? '').toLowerCase();
  const twitterCard = (metaMap.get('twitter:card') ?? '').toLowerCase();
  const parsedUrl = new URL(baseUrl);
  const mediaType: 'video' | 'webpage' =
    ogType.startsWith('video') || twitterCard === 'player' || isKnownVideoUrl(parsedUrl)
      ? 'video'
      : 'webpage';

  const originFavicon = `${parsedUrl.origin}/favicon.ico`;

  return {
    title: title || undefined,
    siteName: siteName || undefined,
    thumbnailUrl: resolveRelativeUrl(rawThumb, baseUrl),
    faviconUrl: resolveRelativeUrl(faviconCandidate, baseUrl) ?? originFavicon,
    mediaType,
  };
}

function resolveLinkPreviewLocale(): 'en' | 'zh-TW' | 'zh-CN' {
  const raw = (process.env.JOTBRINK_LOCALE ?? '').trim().toLowerCase().replace(/_/g, '-');
  if (
    raw === 'zh-tw' ||
    raw === 'zh-hk' ||
    raw === 'zh-mo' ||
    raw === 'zh-hant' ||
    raw.startsWith('zh-hant-')
  ) {
    return 'zh-TW';
  }
  if (
    raw === 'zh' ||
    raw === 'zh-cn' ||
    raw === 'zh-sg' ||
    raw === 'zh-hans' ||
    raw.startsWith('zh-hans-') ||
    raw.startsWith('zh-')
  ) {
    return 'zh-CN';
  }
  return 'en';
}

export function resolveAcceptLanguageHeader(): string {
  const locale = resolveLinkPreviewLocale();
  if (locale === 'zh-TW') return 'zh-TW,zh;q=0.9,en;q=0.8';
  if (locale === 'zh-CN') return 'zh-CN,zh;q=0.9,en;q=0.8';
  return 'en-US,en;q=0.9';
}

export function resolveSyndicationLang(): 'en' | 'zh-tw' | 'zh-cn' {
  const locale = resolveLinkPreviewLocale();
  if (locale === 'zh-TW') return 'zh-tw';
  if (locale === 'zh-CN') return 'zh-cn';
  return 'en';
}

async function fetchWithTimeout(
  url: string,
  options: { timeoutMs?: number; headers?: Record<string, string> } = {}
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 6000);
  try {
    return await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': DEFAULT_UA,
        'Accept-Language': resolveAcceptLanguageHeader(),
        ...options.headers,
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function readLimitedBuffer(response: Response, maxBytes: number): Promise<Buffer> {
  if (!response.body) {
    return Buffer.alloc(0);
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      received += value.byteLength;
      if (received > maxBytes) {
        const keep = value.byteLength - (received - maxBytes);
        if (keep > 0) chunks.push(value.subarray(0, keep));
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
    }
  }
  return Buffer.concat(chunks);
}

async function fetchImageAsDataUrl(
  imageUrl: string | undefined,
  maxBytes: number,
  referer?: string
): Promise<string | undefined> {
  if (!imageUrl) return undefined;
  try {
    await assertSafePublicUrl(imageUrl);
    const headers: Record<string, string> = {
      Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
    };
    if (referer) {
      headers.Referer = referer;
    }
    const res = await fetchWithTimeout(imageUrl, { timeoutMs: 4500, headers });
    if (!res.ok) return undefined;

    const contentTypeHeader = res.headers.get('content-type') ?? '';
    const mime = contentTypeHeader.split(';')[0].trim().toLowerCase();
    const contentLength = Number(res.headers.get('content-length') ?? '0');
    if (contentLength > maxBytes) return undefined;

    const buf = await readLimitedBuffer(res, maxBytes + 1);
    if (buf.length === 0 || buf.length > maxBytes) return undefined;

    const resolvedMime = mime.startsWith('image/')
      ? mime
      : imageUrl.toLowerCase().endsWith('.ico')
        ? 'image/x-icon'
        : imageUrl.toLowerCase().endsWith('.png')
          ? 'image/png'
          : imageUrl.toLowerCase().endsWith('.webp')
            ? 'image/webp'
            : 'image/jpeg';

    return `data:${resolvedMime};base64,${buf.toString('base64')}`;
  } catch {
    return undefined;
  }
}

async function resolveYouTube(url: URL, videoId: string): Promise<LinkPreviewResult> {
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  let title = `YouTube Video (${videoId})`;
  let author: string | undefined;
  let thumbUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`;
    const res = await fetchWithTimeout(oembedUrl, { timeoutMs: 5000 });
    if (res.ok) {
      const data = (await res.json()) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
      };
      if (data.title) title = data.title.trim();
      if (data.author_name) author = data.author_name.trim();
      if (data.thumbnail_url) thumbUrl = data.thumbnail_url;
    }
  } catch {
    // Fallback to direct ytimg thumbnail + HTML title
  }

  const [thumbnailDataUrl, faviconDataUrl] = await Promise.all([
    fetchImageAsDataUrl(thumbUrl, MAX_THUMBNAIL_BYTES),
    fetchImageAsDataUrl('https://www.youtube.com/favicon.ico', MAX_FAVICON_BYTES),
  ]);

  return {
    url: url.href,
    mediaType: 'video',
    title,
    siteName: author ? `YouTube · ${author}` : 'YouTube',
    thumbnailDataUrl,
    faviconDataUrl,
    author,
  };
}

async function resolveBilibili(url: URL, bvid: string): Promise<LinkPreviewResult | null> {
  try {
    const apiUrl = `https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bvid)}`;
    const res = await fetchWithTimeout(apiUrl, {
      timeoutMs: 5000,
      headers: { Referer: 'https://www.bilibili.com/' },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      code?: number;
      data?: {
        title?: string;
        pic?: string;
        duration?: number;
        owner?: { name?: string };
      };
    };
    if (json.code !== 0 || !json.data?.title) return null;

    const picUrl = json.data.pic?.startsWith('http://')
      ? json.data.pic.replace('http://', 'https://')
      : json.data.pic;

    const [thumbnailDataUrl, faviconDataUrl] = await Promise.all([
      fetchImageAsDataUrl(picUrl, MAX_THUMBNAIL_BYTES, 'https://www.bilibili.com/'),
      fetchImageAsDataUrl('https://www.bilibili.com/favicon.ico', MAX_FAVICON_BYTES),
    ]);

    const author = json.data.owner?.name;
    return {
      url: url.href,
      mediaType: 'video',
      title: json.data.title.trim(),
      siteName: author ? `Bilibili · ${author}` : 'Bilibili',
      thumbnailDataUrl,
      faviconDataUrl,
      duration: json.data.duration ? formatDuration(json.data.duration) : undefined,
      author,
    };
  } catch {
    return null;
  }
}

async function resolveVimeo(url: URL): Promise<LinkPreviewResult | null> {
  try {
    const oembedUrl = `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(url.href)}`;
    const res = await fetchWithTimeout(oembedUrl, { timeoutMs: 5000 });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      title?: string;
      thumbnail_url?: string;
      duration?: number;
      author_name?: string;
    };
    if (!data.title) return null;

    const [thumbnailDataUrl, faviconDataUrl] = await Promise.all([
      fetchImageAsDataUrl(data.thumbnail_url, MAX_THUMBNAIL_BYTES),
      fetchImageAsDataUrl('https://vimeo.com/favicon.ico', MAX_FAVICON_BYTES),
    ]);

    return {
      url: url.href,
      mediaType: 'video',
      title: data.title.trim(),
      siteName: data.author_name ? `Vimeo · ${data.author_name}` : 'Vimeo',
      thumbnailDataUrl,
      faviconDataUrl,
      duration: data.duration ? formatDuration(data.duration) : undefined,
      author: data.author_name,
    };
  } catch {
    return null;
  }
}

async function resolveTweet(
  url: URL,
  info: { handle: string; tweetId: string }
): Promise<LinkPreviewResult | null> {
  let tweet: TweetEmbedData | null = null;
  let avatarRawUrl: string | undefined;
  let quotedAvatarRawUrl: string | undefined;
  let rawMediaItems: Array<{
    type: 'photo' | 'video' | 'gif';
    url: string;
    thumbUrl: string;
    altText?: string;
    width?: number;
    height?: number;
  }> = [];

  // Tier 1: api.fxtwitter.com (supports full Note Tweets, quotes, media, counts, verification)
  try {
    const fxUrl = `https://api.fxtwitter.com/${encodeURIComponent(info.handle)}/status/${encodeURIComponent(info.tweetId)}`;
    const res = await fetchWithTimeout(fxUrl, {
      timeoutMs: 5500,
      headers: { Accept: 'application/json', 'User-Agent': 'Jotbrink/1.2 (+https://github.com/Mosim-AI/jotbrink)' },
    });
    if (res.ok) {
      const json = (await res.json()) as {
        code?: number;
        tweet?: {
          id?: string;
          text?: string;
          raw_text?: { text?: string };
          created_at?: string;
          created_timestamp?: number;
          likes?: number;
          replies?: number;
          retweets?: number;
          views?: number;
          bookmarks?: number;
          is_note_tweet?: boolean;
          author?: {
            name?: string;
            screen_name?: string;
            avatar_url?: string;
            verification?: { verified?: boolean; type?: string | null };
          };
          media?: {
            all?: Array<{
              type?: string;
              url?: string;
              thumbnail_url?: string;
              altText?: string;
              width?: number;
              height?: number;
            }>;
            photos?: Array<{ url?: string; altText?: string; width?: number; height?: number }>;
            videos?: Array<{
              type?: string;
              url?: string;
              thumbnail_url?: string;
              altText?: string;
              width?: number;
              height?: number;
            }>;
          };
          quote?: {
            id?: string;
            text?: string;
            created_at?: string;
            url?: string;
            author?: {
              name?: string;
              screen_name?: string;
              avatar_url?: string;
              verification?: { verified?: boolean; type?: string | null };
            };
          };
        };
      };

      const t = json.tweet;
      if (t && (t.text || t.raw_text?.text || t.author?.screen_name)) {
        const authorName = (t.author?.name || info.handle).trim();
        const authorHandle = (t.author?.screen_name || info.handle).replace(/^@/, '').trim();
        avatarRawUrl = t.author?.avatar_url;

        const fxMediaAll =
          t.media?.all ??
          [
            ...(t.media?.photos ?? []).map((p) => ({ ...p, type: 'photo', thumbnail_url: p.url })),
            ...(t.media?.videos ?? []),
          ];

        rawMediaItems = fxMediaAll
          .slice(0, 4)
          .filter((m) => Boolean(m.thumbnail_url || m.url))
          .map((m) => ({
            type: m.type === 'video' ? 'video' : m.type === 'gif' ? 'gif' : 'photo',
            url: m.url || m.thumbnail_url || '',
            thumbUrl: m.thumbnail_url || m.url || '',
            altText: m.altText || undefined,
            width: typeof m.width === 'number' ? m.width : undefined,
            height: typeof m.height === 'number' ? m.height : undefined,
          }));

        let quotedTweet: QuotedTweetPreview | undefined;
        if (t.quote && (t.quote.text || t.quote.author?.screen_name)) {
          quotedAvatarRawUrl = t.quote.author?.avatar_url;
          quotedTweet = {
            tweetId: t.quote.id,
            authorName: t.quote.author?.name || t.quote.author?.screen_name || 'X User',
            authorHandle: (t.quote.author?.screen_name || '').replace(/^@/, ''),
            verified: Boolean(t.quote.author?.verification?.verified),
            verifiedType: t.quote.author?.verification?.verified
              ? mapFxVerifiedType(t.quote.author?.verification?.type)
              : 'none',
            text: (t.quote.text || '').trim(),
            createdAt: t.quote.created_at,
            url: t.quote.url,
          };
        }

        tweet = {
          tweetId: t.id || info.tweetId,
          authorName,
          authorHandle,
          verified: Boolean(t.author?.verification?.verified),
          verifiedType: t.author?.verification?.verified
            ? mapFxVerifiedType(t.author?.verification?.type)
            : 'none',
          text: (t.text || t.raw_text?.text || '').trim(),
          createdAt: t.created_at,
          createdTimestamp: typeof t.created_timestamp === 'number' ? t.created_timestamp : undefined,
          likes: typeof t.likes === 'number' ? t.likes : undefined,
          replies: typeof t.replies === 'number' ? t.replies : undefined,
          retweets: typeof t.retweets === 'number' ? t.retweets : undefined,
          views: typeof t.views === 'number' ? t.views : undefined,
          bookmarks: typeof t.bookmarks === 'number' ? t.bookmarks : undefined,
          isNoteTweet: Boolean(t.is_note_tweet),
          quotedTweet,
          sourceProvider: 'fxtwitter',
        };
      }
    }
  } catch {
    // Fall through to Tier 2
  }

  // Tier 2: api.vxtwitter.com fallback
  if (!tweet) {
    try {
      const vxUrl = `https://api.vxtwitter.com/${encodeURIComponent(info.handle)}/status/${encodeURIComponent(info.tweetId)}`;
      const res = await fetchWithTimeout(vxUrl, {
        timeoutMs: 5500,
        headers: { Accept: 'application/json', 'User-Agent': 'Jotbrink/1.2' },
      });
      if (res.ok) {
        const vx = (await res.json()) as {
          tweetID?: string;
          text?: string;
          date?: string;
          date_epoch?: number;
          likes?: number;
          replies?: number;
          retweets?: number;
          user_name?: string;
          user_screen_name?: string;
          user_profile_image_url?: string;
          media_extended?: Array<{
            type?: string;
            url?: string;
            thumbnail_url?: string;
            altText?: string;
            size?: { width?: number; height?: number };
          }>;
          qrt?: {
            tweetID?: string;
            text?: string;
            date?: string;
            tweetURL?: string;
            user_name?: string;
            user_screen_name?: string;
            user_profile_image_url?: string;
          };
        };

        if (vx.text || vx.user_screen_name) {
          avatarRawUrl = vx.user_profile_image_url;
          rawMediaItems = (vx.media_extended ?? [])
            .slice(0, 4)
            .filter((m) => Boolean(m.thumbnail_url || m.url))
            .map((m) => ({
              type: m.type === 'video' ? 'video' : m.type === 'gif' ? 'gif' : 'photo',
              url: m.url || m.thumbnail_url || '',
              thumbUrl: m.thumbnail_url || m.url || '',
              altText: m.altText || undefined,
              width: m.size?.width,
              height: m.size?.height,
            }));

          let quotedTweet: QuotedTweetPreview | undefined;
          if (vx.qrt && (vx.qrt.text || vx.qrt.user_screen_name)) {
            quotedAvatarRawUrl = vx.qrt.user_profile_image_url;
            quotedTweet = {
              tweetId: vx.qrt.tweetID,
              authorName: vx.qrt.user_name || vx.qrt.user_screen_name || 'X User',
              authorHandle: (vx.qrt.user_screen_name || '').replace(/^@/, ''),
              text: (vx.qrt.text || '').trim(),
              createdAt: vx.qrt.date,
              url: vx.qrt.tweetURL,
            };
          }

          tweet = {
            tweetId: vx.tweetID || info.tweetId,
            authorName: (vx.user_name || info.handle).trim(),
            authorHandle: (vx.user_screen_name || info.handle).replace(/^@/, '').trim(),
            text: (vx.text || '').trim(),
            createdAt: vx.date,
            createdTimestamp: typeof vx.date_epoch === 'number' ? vx.date_epoch : undefined,
            likes: typeof vx.likes === 'number' ? vx.likes : undefined,
            replies: typeof vx.replies === 'number' ? vx.replies : undefined,
            retweets: typeof vx.retweets === 'number' ? vx.retweets : undefined,
            quotedTweet,
            sourceProvider: 'vxtwitter',
          };
        }
      }
    } catch {
      // Fall through to Tier 3
    }
  }

  // Tier 3A: X Official Syndication API (cdn.syndication.twimg.com)
  if (!tweet) {
    try {
      const token = computeTwitterSyndicationToken(info.tweetId);
      const synLang = resolveSyndicationLang();
      const synUrl = `https://cdn.syndication.twimg.com/tweet-result?id=${encodeURIComponent(info.tweetId)}&lang=${synLang}&token=${encodeURIComponent(token)}`;
      const res = await fetchWithTimeout(synUrl, {
        timeoutMs: 5500,
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        const syn = (await res.json()) as {
          id_str?: string;
          text?: string;
          created_at?: string;
          favorite_count?: number;
          conversation_count?: number;
          user?: {
            name?: string;
            screen_name?: string;
            profile_image_url_https?: string;
            is_blue_verified?: boolean;
            verified?: boolean;
            verified_type?: string;
          };
          photos?: Array<{ url?: string; width?: number; height?: number }>;
          quoted_tweet?: {
            id_str?: string;
            text?: string;
            created_at?: string;
            user?: { name?: string; screen_name?: string; profile_image_url_https?: string };
          };
        };

        if (syn.text || syn.user?.screen_name) {
          avatarRawUrl = syn.user?.profile_image_url_https;
          rawMediaItems = (syn.photos ?? [])
            .slice(0, 4)
            .filter((p) => Boolean(p.url))
            .map((p) => ({
              type: 'photo',
              url: p.url!,
              thumbUrl: p.url!,
              width: p.width,
              height: p.height,
            }));

          let quotedTweet: QuotedTweetPreview | undefined;
          if (syn.quoted_tweet && syn.quoted_tweet.text) {
            quotedAvatarRawUrl = syn.quoted_tweet.user?.profile_image_url_https;
            quotedTweet = {
              tweetId: syn.quoted_tweet.id_str,
              authorName: syn.quoted_tweet.user?.name || syn.quoted_tweet.user?.screen_name || 'X User',
              authorHandle: (syn.quoted_tweet.user?.screen_name || '').replace(/^@/, ''),
              text: syn.quoted_tweet.text.trim(),
              createdAt: syn.quoted_tweet.created_at,
            };
          }

          const verified = Boolean(syn.user?.is_blue_verified || syn.user?.verified);
          tweet = {
            tweetId: syn.id_str || info.tweetId,
            authorName: (syn.user?.name || info.handle).trim(),
            authorHandle: (syn.user?.screen_name || info.handle).replace(/^@/, '').trim(),
            verified,
            verifiedType: verified ? mapFxVerifiedType(syn.user?.verified_type) : 'none',
            text: (syn.text || '').trim(),
            createdAt: syn.created_at,
            likes: typeof syn.favorite_count === 'number' ? syn.favorite_count : undefined,
            replies: typeof syn.conversation_count === 'number' ? syn.conversation_count : undefined,
            quotedTweet,
            sourceProvider: 'syndication',
          };
        }
      }
    } catch {
      // Fall through to Tier 3B
    }
  }

  // Tier 3B: Official Twitter oEmbed fallback
  if (!tweet) {
    try {
      const canonical = `https://twitter.com/${info.handle}/status/${info.tweetId}`;
      const oembedUrl = `https://publish.twitter.com/oembed?url=${encodeURIComponent(canonical)}&omit_script=true`;
      const res = await fetchWithTimeout(oembedUrl, { timeoutMs: 5000 });
      if (res.ok) {
        const oe = (await res.json()) as {
          author_name?: string;
          author_url?: string;
          html?: string;
        };
        const pMatch = oe.html?.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
        const extractedText = pMatch ? stripHtmlTags(pMatch[1]) : stripHtmlTags(oe.html || '');
        const handleFromUrl =
          oe.author_url?.match(/(?:twitter|x)\.com\/([A-Za-z0-9_]+)/i)?.[1] || info.handle;
        tweet = {
          tweetId: info.tweetId,
          authorName: (oe.author_name || handleFromUrl).trim(),
          authorHandle: handleFromUrl.replace(/^@/, '').trim(),
          text: extractedText,
          sourceProvider: 'oembed',
        };
      }
    } catch {
      return null;
    }
  }

  if (!tweet) return null;

  // Fetch & cache author avatar, quoted avatar, and tweet media thumbnails locally as DataURLs
  const [avatarDataUrl, quotedAvatarDataUrl, mediaDataUrls] = await Promise.all([
    fetchImageAsDataUrl(avatarRawUrl, 96 * 1024),
    fetchImageAsDataUrl(quotedAvatarRawUrl, 96 * 1024),
    Promise.all(rawMediaItems.map((m) => fetchImageAsDataUrl(m.thumbUrl, MAX_THUMBNAIL_BYTES))),
  ]);

  if (avatarDataUrl) {
    tweet.avatarDataUrl = avatarDataUrl;
  }
  if (tweet.quotedTweet && quotedAvatarDataUrl) {
    tweet.quotedTweet.avatarDataUrl = quotedAvatarDataUrl;
  }
  if (rawMediaItems.length > 0) {
    const resolvedMedia: TweetMediaItem[] = rawMediaItems.map((m, idx) => ({
      type: m.type,
      url: m.url,
      dataUrl: mediaDataUrls[idx],
      altText: m.altText,
      width: m.width,
      height: m.height,
    }));
    tweet.media = resolvedMedia;
  }

  const firstMediaThumb = tweet.media?.find((m) => Boolean(m.dataUrl))?.dataUrl;
  const title = buildTweetSummaryTitle(tweet.authorName, tweet.authorHandle, tweet.text);

  return {
    url: url.href,
    mediaType: 'tweet',
    title,
    siteName: tweet.authorHandle ? `X · @${tweet.authorHandle}` : 'X',
    author: tweet.authorName,
    faviconDataUrl: avatarDataUrl,
    thumbnailDataUrl: firstMediaThumb,
    tweet,
  };
}

export async function resolveLinkPreview(
  rawUrl: string,
  options: { bypassCache?: boolean } = {}
): Promise<LinkPreviewResult> {
  const safeUrl = await assertSafePublicUrl(rawUrl.trim());
  const cacheKey = safeUrl.href;

  if (!options.bypassCache) {
    const cached = previewCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.result;
    }
  }

  let result: LinkPreviewResult | null = null;

  // 0. Fast-path: X / Twitter Tweet Embed Card (3-tier keyless resolver)
  const tweetInfo = extractTweetInfo(safeUrl);
  if (tweetInfo) {
    result = await resolveTweet(safeUrl, tweetInfo);
  }

  // 1. Fast-path: YouTube
  if (!result) {
    const ytId = extractYouTubeVideoId(safeUrl);
    if (ytId) {
      result = await resolveYouTube(safeUrl, ytId);
    }
  }

  // 2. Fast-path: Bilibili
  if (!result) {
    const bvid = extractBilibiliBvid(safeUrl);
    if (bvid) {
      result = await resolveBilibili(safeUrl, bvid);
    }
  }

  // 3. Fast-path: Vimeo
  if (!result && extractVimeoId(safeUrl)) {
    result = await resolveVimeo(safeUrl);
  }

  // 4. Generic HTML / OpenGraph scraping (also follows b23.tv short links)
  if (!result) {
    const res = await fetchWithTimeout(safeUrl.href, {
      timeoutMs: 6500,
      headers: {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });

    const finalUrl = res.url ? new URL(res.url) : safeUrl;
    await assertSafePublicUrl(finalUrl.href);

    // Check if redirect (e.g. t.co / b23.tv) landed on X/Twitter, YouTube, or Bilibili
    const redirectedTweet = extractTweetInfo(finalUrl);
    if (redirectedTweet) {
      result = await resolveTweet(finalUrl, redirectedTweet);
    } else {
      const redirectedYt = extractYouTubeVideoId(finalUrl);
      if (redirectedYt) {
        result = await resolveYouTube(finalUrl, redirectedYt);
      } else {
        const redirectedBvid = extractBilibiliBvid(finalUrl);
        if (redirectedBvid) {
          result = await resolveBilibili(finalUrl, redirectedBvid);
        }
      }
    }

    if (!result) {
      const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
      const cleanHost = finalUrl.hostname.replace(/^www\./, '');

      if (contentType.startsWith('image/')) {
        const imageDataUrl = await fetchImageAsDataUrl(finalUrl.href, MAX_THUMBNAIL_BYTES);
        result = {
          url: safeUrl.href,
          mediaType: 'webpage',
          title: decodeURIComponent(finalUrl.pathname.split('/').pop() || cleanHost),
          siteName: cleanHost,
          thumbnailDataUrl: imageDataUrl,
        };
      } else {
        const htmlBuf = await readLimitedBuffer(res, MAX_HTML_BYTES);
        const html = htmlBuf.toString('utf-8');
        const parsed = parseHtmlMetadata(html, finalUrl.href);

        const referer = finalUrl.origin + '/';
        const [thumbnailDataUrl, faviconDataUrl] = await Promise.all([
          fetchImageAsDataUrl(parsed.thumbnailUrl, MAX_THUMBNAIL_BYTES, referer),
          fetchImageAsDataUrl(parsed.faviconUrl, MAX_FAVICON_BYTES, referer),
        ]);

        result = {
          url: safeUrl.href,
          mediaType: parsed.mediaType,
          title: parsed.title || cleanHost,
          siteName: parsed.siteName || cleanHost,
          thumbnailDataUrl,
          faviconDataUrl,
        };
      }
    }
  }

  // Save in LRU cache
  if (previewCache.size >= MAX_CACHE_SIZE) {
    const oldestKey = previewCache.keys().next().value;
    if (oldestKey) previewCache.delete(oldestKey);
  }
  previewCache.set(cacheKey, {
    result,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });

  return result;
}

export async function handleLinkPreviewHttp(
  req: IncomingMessage,
  res: ServerResponse
): Promise<boolean> {
  const reqUrl = req.url ?? '';
  if (!reqUrl.startsWith('/api/link-preview')) {
    return false;
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return true;
  }

  try {
    const parsed = new URL(reqUrl, 'http://localhost');
    const targetUrl = parsed.searchParams.get('url');
    const bypassCache = parsed.searchParams.get('refresh') === '1';

    if (!targetUrl) {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: 'Missing url parameter' }));
      return true;
    }

    const data = await resolveLinkPreview(targetUrl, { bypassCache });
    res.statusCode = 200;
    res.end(JSON.stringify(data));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch link preview';
    res.statusCode = 422;
    res.end(JSON.stringify({ error: message }));
  }

  return true;
}
