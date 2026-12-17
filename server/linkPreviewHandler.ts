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
const MAX_META_HTML_BYTES = 384 * 1024;
const MAX_EMBED_HTML_BYTES = 384 * 1024;
const MAX_THUMBNAIL_BYTES = 900 * 1024;
const MAX_FAVICON_BYTES = 64 * 1024;

const DEFAULT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const META_PREVIEW_UA = 'WhatsApp/2.23.20.0';
const META_FB_BOT_UA =
  'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';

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
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : _;
    })
    .replace(/&#([0-9]+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : _;
    })
    .replace(/&[a-zA-Z0-9#]+;/g, (entity) => named[entity] ?? entity)
    .replace(/[\s\u00a0]+/g, ' ')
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

export interface InstagramUrlInfo {
  kind: 'post' | 'reel' | 'tv' | 'story' | 'share' | 'profile' | 'other';
  shortcode?: string;
  username?: string;
}

export interface FacebookUrlInfo {
  kind: 'post' | 'reel' | 'video' | 'photo' | 'group-post' | 'share' | 'profile' | 'other';
  pageName?: string;
  contentId?: string;
  isShareLink?: boolean;
}

export interface ThreadsUrlInfo {
  kind: 'post' | 'profile' | 'other';
  username?: string;
  shortcode?: string;
}

const INSTAGRAM_HOSTS = new Set(['instagram.com', 'instagr.am']);
const INSTAGRAM_RESERVED_PATHS = new Set([
  'p',
  'reel',
  'reels',
  'tv',
  'stories',
  'share',
  'explore',
  'accounts',
  'direct',
  'about',
  'legal',
  'developer',
  'developers',
  'api',
  'oauth',
  'privacy',
  'terms',
  'directory',
  'nametag',
  'challenge',
  'session',
  'web',
]);

export function extractInstagramInfo(url: URL): InstagramUrlInfo | null {
  const host = url.hostname
    .replace(/^www\./, '')
    .replace(/^m\./, '')
    .replace(/^mobile\./, '')
    .toLowerCase();
  if (!INSTAGRAM_HOSTS.has(host)) return null;

  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length === 0) {
    return { kind: 'other' };
  }

  const p0 = parts[0].toLowerCase();
  if (p0 === 'p' && parts[1]) {
    return { kind: 'post', shortcode: parts[1] };
  }
  if ((p0 === 'reel' || p0 === 'reels') && parts[1]) {
    return { kind: 'reel', shortcode: parts[1] };
  }
  if (p0 === 'tv' && parts[1]) {
    return { kind: 'tv', shortcode: parts[1] };
  }
  if (p0 === 'stories' && parts[1]) {
    return { kind: 'story', username: parts[1], shortcode: parts[2] };
  }
  if (p0 === 'share') {
    const sub = parts[1]?.toLowerCase();
    if ((sub === 'reel' || sub === 'p') && parts[2]) {
      return { kind: sub === 'reel' ? 'reel' : 'post', shortcode: parts[2] };
    }
    return { kind: 'share', shortcode: parts[1] };
  }

  // /<username>/p/<shortcode> or /<username>/reel/<shortcode>
  if (!INSTAGRAM_RESERVED_PATHS.has(p0) && parts.length >= 3) {
    const p1 = parts[1].toLowerCase();
    if (p1 === 'p' && parts[2]) {
      return { kind: 'post', username: parts[0], shortcode: parts[2] };
    }
    if ((p1 === 'reel' || p1 === 'reels') && parts[2]) {
      return { kind: 'reel', username: parts[0], shortcode: parts[2] };
    }
    if (p1 === 'tv' && parts[2]) {
      return { kind: 'tv', username: parts[0], shortcode: parts[2] };
    }
  }

  if (!INSTAGRAM_RESERVED_PATHS.has(p0) && /^[A-Za-z0-9._]{1,40}$/.test(parts[0])) {
    return { kind: 'profile', username: parts[0] };
  }

  return { kind: 'other' };
}

const FACEBOOK_HOSTS = new Set(['facebook.com', 'fb.com', 'fb.watch']);
const FACEBOOK_RESERVED_PATHS = new Set([
  'watch',
  'reel',
  'reels',
  'share',
  'photo',
  'photo.php',
  'photos',
  'permalink.php',
  'story.php',
  'video.php',
  'videos',
  'login',
  'login.php',
  'sharer',
  'sharer.php',
  'plugins',
  'groups',
  'events',
  'marketplace',
  'gaming',
  'help',
  'privacy',
  'policies',
  'profile.php',
  'people',
  'pages',
  'hashtag',
  'search',
  'notifications',
  'messages',
  'friends',
  'bookmarks',
  'settings',
]);

export function extractFacebookInfo(url: URL): FacebookUrlInfo | null {
  const rawHost = url.hostname.toLowerCase();
  if (rawHost === 'l.facebook.com' || rawHost === 'lm.facebook.com') {
    return null;
  }
  const host = rawHost
    .replace(/^www\./, '')
    .replace(/^m\./, '')
    .replace(/^mbasic\./, '')
    .replace(/^mobile\./, '')
    .replace(/^web\./, '')
    .replace(/^touch\./, '');
  if (!FACEBOOK_HOSTS.has(host)) return null;

  const parts = url.pathname.split('/').filter(Boolean);
  if (host === 'fb.watch') {
    return { kind: 'video', contentId: parts[0], isShareLink: true };
  }
  if (parts.length === 0) {
    return { kind: 'other' };
  }

  const p0 = parts[0].toLowerCase();
  if ((p0 === 'reel' || p0 === 'reels') && parts[1]) {
    return { kind: 'reel', contentId: parts[1] };
  }
  if (p0 === 'watch') {
    const vid = url.searchParams.get('v') || parts[1];
    return { kind: 'video', contentId: vid || undefined };
  }
  if (p0 === 'videos' && parts[1]) {
    return { kind: 'video', contentId: parts[1] };
  }
  if (p0 === 'video.php') {
    return { kind: 'video', contentId: url.searchParams.get('v') || undefined };
  }
  if (p0 === 'share') {
    const sub = parts[1]?.toLowerCase();
    if (sub === 'r' && parts[2]) {
      return { kind: 'reel', contentId: parts[2], isShareLink: true };
    }
    if (sub === 'v' && parts[2]) {
      return { kind: 'video', contentId: parts[2], isShareLink: true };
    }
    if (sub === 'p' && parts[2]) {
      return { kind: 'post', contentId: parts[2], isShareLink: true };
    }
    return { kind: 'share', contentId: parts[2] || parts[1], isShareLink: true };
  }
  if (p0 === 'photo' || p0 === 'photo.php') {
    return { kind: 'photo', contentId: url.searchParams.get('fbid') || undefined };
  }
  if (p0 === 'permalink.php' || p0 === 'story.php') {
    return {
      kind: 'post',
      contentId: url.searchParams.get('story_fbid') || url.searchParams.get('id') || undefined,
    };
  }
  if (p0 === 'groups' && parts[1]) {
    const p2 = parts[2]?.toLowerCase();
    if ((p2 === 'posts' || p2 === 'permalink') && parts[3]) {
      return { kind: 'group-post', pageName: decodeSafeSegment(parts[1]), contentId: parts[3] };
    }
    return { kind: 'profile', pageName: decodeSafeSegment(parts[1]) };
  }
  if (p0 === 'profile.php') {
    return { kind: 'profile', contentId: url.searchParams.get('id') || undefined };
  }
  if (p0 === 'people' && parts[1]) {
    return { kind: 'profile', pageName: decodeSafeSegment(parts[1]), contentId: parts[2] };
  }

  if (!FACEBOOK_RESERVED_PATHS.has(p0)) {
    const pageName = decodeSafeSegment(parts[0]);
    const p1 = parts[1]?.toLowerCase();
    if (p1 === 'posts' && parts[2]) {
      return { kind: 'post', pageName, contentId: parts[2] };
    }
    if (p1 === 'videos' && parts[2]) {
      return { kind: 'video', pageName, contentId: parts[3] || parts[2] };
    }
    if (p1 === 'photos' && parts[2]) {
      return { kind: 'photo', pageName, contentId: parts[parts.length - 1] };
    }
    if (p1 === 'reel' && parts[2]) {
      return { kind: 'reel', pageName, contentId: parts[2] };
    }
    return { kind: 'profile', pageName };
  }

  return { kind: 'other' };
}

const THREADS_HOSTS = new Set(['threads.net', 'threads.com']);

export function extractThreadsInfo(url: URL): ThreadsUrlInfo | null {
  const host = url.hostname.replace(/^www\./, '').replace(/^m\./, '').toLowerCase();
  if (!THREADS_HOSTS.has(host)) return null;

  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length === 0) return { kind: 'other' };
  if (parts[0] === 't' && parts[1]) {
    return { kind: 'post', shortcode: parts[1] };
  }
  if (parts[0].startsWith('@') && parts[0].length > 1) {
    const username = parts[0].slice(1);
    if (parts[1]?.toLowerCase() === 'post' && parts[2]) {
      return { kind: 'post', username, shortcode: parts[2] };
    }
    return { kind: 'profile', username };
  }
  return { kind: 'other' };
}

function decodeSafeSegment(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export interface ParsedHtmlMeta {
  title?: string;
  siteName?: string;
  thumbnailUrl?: string;
  faviconUrl?: string;
  mediaType: 'video' | 'webpage';
  description?: string;
  canonicalUrl?: string;
  ogTitle?: string;
  twitterTitle?: string;
  titleTag?: string;
  ogType?: string;
  hasOgVideo?: boolean;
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
  const scope = headMatch ? headMatch[1] : html.slice(0, MAX_META_HTML_BYTES);

  const metaMap = new Map<string, string>();
  const metaTags = scope.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of metaTags) {
    const key = (getAttr(tag, 'property') ?? getAttr(tag, 'name') ?? '').toLowerCase().trim();
    const content = getAttr(tag, 'content');
    if (key && content && !metaMap.has(key)) {
      const decoded = decodeHtmlEntities(content);
      if (decoded) {
        metaMap.set(key, decoded);
      }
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
  const description =
    metaMap.get('og:description') ?? metaMap.get('twitter:description') ?? metaMap.get('description');
  const canonicalUrl = resolveRelativeUrl(metaMap.get('og:url'), baseUrl);
  const rawThumb =
    metaMap.get('og:image:secure_url') ??
    metaMap.get('og:image') ??
    metaMap.get('twitter:image') ??
    metaMap.get('twitter:image:src') ??
    imageSrcCandidate;

  const ogType = (metaMap.get('og:type') ?? '').toLowerCase();
  const hasOgVideo = Boolean(
    metaMap.get('og:video') ?? metaMap.get('og:video:url') ?? metaMap.get('og:video:secure_url')
  );
  const twitterCard = (metaMap.get('twitter:card') ?? '').toLowerCase();
  const parsedUrl = new URL(baseUrl);
  const mediaType: 'video' | 'webpage' =
    ogType.startsWith('video') ||
    hasOgVideo ||
    twitterCard === 'player' ||
    isKnownVideoUrl(parsedUrl)
      ? 'video'
      : 'webpage';

  const originFavicon = `${parsedUrl.origin}/favicon.ico`;

  return {
    title: title || undefined,
    siteName: siteName || undefined,
    thumbnailUrl: resolveRelativeUrl(rawThumb, baseUrl),
    faviconUrl: resolveRelativeUrl(faviconCandidate, baseUrl) ?? originFavicon,
    mediaType,
    description: description || undefined,
    canonicalUrl,
    ogTitle: metaMap.get('og:title') || undefined,
    twitterTitle: metaMap.get('twitter:title') || undefined,
    titleTag: titleTagText || undefined,
    ogType: ogType || undefined,
    hasOgVideo,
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

function detectImageMimeFromBytes(buf: Buffer): string | null {
  if (buf.length < 4) return null;
  // PNG: 89 50 4E 47
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // GIF: GIF8
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) {
    return 'image/gif';
  }
  // WEBP: RIFF....WEBP
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'image/webp';
  }
  // ICO: 00 00 01 00
  if (buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00) {
    return 'image/x-icon';
  }
  // AVIF / HEIC ftyp box
  if (buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('ascii');
    if (brand === 'avif' || brand === 'avis' || brand === 'mif1') {
      return 'image/avif';
    }
  }
  // SVG text header
  const headText = buf.subarray(0, 128).toString('utf-8').trimStart().toLowerCase();
  if (headText.startsWith('<svg') || (headText.startsWith('<?xml') && headText.includes('<svg'))) {
    return 'image/svg+xml';
  }
  return null;
}

async function fetchImageAsDataUrl(
  imageUrl: string | undefined,
  maxBytes: number,
  referer?: string,
  userAgent?: string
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
    if (userAgent) {
      headers['User-Agent'] = userAgent;
    }
    const res = await fetchWithTimeout(imageUrl, { timeoutMs: 5000, headers });
    if (!res.ok) return undefined;
    if (res.url) {
      await assertSafePublicUrl(res.url);
    }

    const contentTypeHeader = res.headers.get('content-type') ?? '';
    const mime = contentTypeHeader.split(';')[0].trim().toLowerCase();
    // Reject HTML/JSON/text error pages so login walls are never encoded as broken image DataURLs
    if (mime && !mime.startsWith('image/') && mime !== 'application/octet-stream') {
      return undefined;
    }

    const contentLength = Number(res.headers.get('content-length') ?? '0');
    if (contentLength > maxBytes) return undefined;

    const buf = await readLimitedBuffer(res, maxBytes + 1);
    if (buf.length === 0 || buf.length > maxBytes) return undefined;

    const sniffedMime = detectImageMimeFromBytes(buf);
    if (!mime.startsWith('image/') && !sniffedMime) {
      return undefined;
    }

    const resolvedMime = mime.startsWith('image/')
      ? mime
      : sniffedMime ??
        (imageUrl.toLowerCase().endsWith('.ico')
          ? 'image/x-icon'
          : imageUrl.toLowerCase().endsWith('.png')
            ? 'image/png'
            : imageUrl.toLowerCase().endsWith('.webp')
              ? 'image/webp'
              : 'image/jpeg');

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

function truncateClean(text: string, maxChars: number): string {
  const clean = text.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(8, maxChars - 1)).trimEnd()}…`;
}

function stripOuterQuotes(text: string): string {
  return text
    .trim()
    .replace(/^["""「『']+/, '')
    .replace(/["""」』']+$/, '')
    .trim();
}

function isGenericInstagramTitle(raw?: string): boolean {
  if (!raw) return true;
  const low = raw.trim().toLowerCase();
  return (
    low === '' ||
    low === 'instagram' ||
    low === 'login • instagram' ||
    low === 'log in • instagram' ||
    low === '登入 • instagram' ||
    low === '登录 • instagram' ||
    low === 'page not found • instagram' ||
    low === '找不到頁面 • instagram'
  );
}

export interface ParsedInstagramEmbed {
  thumbnailUrl?: string;
  username?: string;
  caption?: string;
  isVideo: boolean;
}

export function parseInstagramEmbedHtml(html: string): ParsedInstagramEmbed {
  const imgTagMatch = html.match(/<img\b[^>]*class=["'][^"']*EmbeddedMediaImage[^"']*["'][^>]*>/i)?.[0];
  const rawImgSrc = imgTagMatch ? getAttr(imgTagMatch, 'src') : undefined;
  const thumbnailUrl = rawImgSrc ? decodeHtmlEntities(rawImgSrc) : undefined;

  const userMatch = html.match(/class=["'][^"']*UsernameText[^"']*["'][^>]*>([^<]+)</i)?.[1];
  const username = userMatch ? decodeHtmlEntities(userMatch).replace(/^@/, '').trim() : undefined;

  let caption: string | undefined;
  const captionBlock = html.match(/class=["'][^"']*Caption["'][^>]*>([\s\S]{0,1600})<\/div>/i)?.[1];
  if (captionBlock) {
    // Strip username link & comment-count boilerplate inside embed caption
    const cleaned = captionBlock
      .replace(/<a\b[^>]*class=["'][^"']*(?:CaptionUsername|CaptionComments)[^"']*["'][^>]*>[\s\S]*?<\/a>/gi, ' ')
      .replace(/<div\b[^>]*class=["'][^"']*CaptionComments[^"']*["'][^>]*>[\s\S]*?<\/div>/gi, ' ')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]+>/g, ' ');
    const text = decodeHtmlEntities(cleaned)
      .replace(/(?:查看所有|檢視全部|View all)\s*[\d,.]+\s*(?:則留言|条评论|comments)/gi, '')
      .replace(/(?:View more on Instagram|在 Instagram 查看更多)/gi, '')
      .trim();
    if (text.length >= 2) {
      caption = truncateClean(text, 90);
    }
  }

  const isVideo = /EmbeddedMediaVideo|video_url|WatchOnInstagram|video-play-icon/i.test(html);
  return { thumbnailUrl, username, caption, isVideo };
}

export function buildInstagramFallbackTitle(info: InstagramUrlInfo): string {
  const kindLabel =
    info.kind === 'reel'
      ? 'Reel'
      : info.kind === 'tv'
        ? 'Video'
        : info.kind === 'story'
          ? 'Story'
          : info.kind === 'post'
            ? 'Post'
            : info.kind === 'share'
              ? 'Share'
              : null;

  const shortId = info.shortcode
    ? info.shortcode.length > 14
      ? `${info.shortcode.slice(0, 12)}…`
      : info.shortcode
    : undefined;

  if (info.username && kindLabel && shortId) {
    return `@${info.username} · Instagram ${kindLabel} (${shortId})`;
  }
  if (info.username && kindLabel) {
    return `@${info.username} · Instagram ${kindLabel}`;
  }
  if (info.username) {
    return `@${info.username} · Instagram`;
  }
  if (kindLabel && shortId) {
    return `Instagram ${kindLabel} · ${shortId}`;
  }
  if (shortId) {
    return `Instagram · ${shortId}`;
  }
  return 'Instagram';
}

export function formatInstagramPreviewTitle(params: {
  ogTitle?: string;
  twitterTitle?: string;
  titleTag?: string;
  description?: string;
  embedCaption?: string;
  info: InstagramUrlInfo;
}): { title: string; author?: string; username?: string } {
  const { ogTitle, twitterTitle, titleTag, description, embedCaption, info } = params;
  let username = info.username;
  let author: string | undefined;

  const rawPrimary = [ogTitle, twitterTitle, titleTag].find((t) => !isGenericInstagramTitle(t));

  if (rawPrimary) {
    // Pattern 1: "Leo Messi 在 Instagram: \"CAMPEONES...\"" or "Leo Messi on Instagram: \"...\""
    const postMatch = rawPrimary.match(
      /^(.+?)\s*(?:在\s*Instagram\s*[:：]|on\s*Instagram\s*[:：]|在\s*Instagram\s*上發布了(?:一則|.*?)\s*[:：]?)\s*([\s\S]*)$/i
    );
    if (postMatch) {
      author = postMatch[1].trim();
      const caption = stripOuterQuotes(postMatch[2]);
      if (caption) {
        return {
          title: `${author}：${truncateClean(caption, 86)}`,
          author,
          username,
        };
      }
    }

    // Pattern 2: Profile title "NASA（@nasa）• Instagram 個人檔案" / "NASA (@nasa) • Instagram photos and videos"
    const profileMatch = rawPrimary.match(
      /^(.+?)\s*[（(]@([A-Za-z0-9._]+)[）)]\s*[•·\-|].*Instagram/i
    );
    if (profileMatch) {
      author = profileMatch[1].trim();
      username = username || profileMatch[2].trim();
      return {
        title: `${author} (@${username})`,
        author,
        username,
      };
    }

    // Pattern 3: Any non-generic title (strip trailing "• Instagram ...")
    const cleaned = rawPrimary
      .replace(/\s*[•·]\s*Instagram(?:\s+(?:photos and videos|相片與影片|相片和影片|個人檔案|个人主页))?\s*$/i, '')
      .trim();
    if (cleaned && !isGenericInstagramTitle(cleaned)) {
      return { title: truncateClean(cleaned, 96), author, username };
    }
  }

  // Try extracting caption from og:description: "74M likes, 2M comments - leomessi 於 ... : \"...\""
  if (description) {
    const descMatch = description.match(/-\s*([A-Za-z0-9._]+)\s+[^:：]{2,45}[:：]\s*([\s\S]+)$/);
    if (descMatch) {
      username = username || descMatch[1].trim();
      const cap = stripOuterQuotes(descMatch[2]);
      if (cap) {
        return {
          title: `@${username}：${truncateClean(cap, 86)}`,
          author: author || `@${username}`,
          username,
        };
      }
    }
  }

  if (embedCaption) {
    const prefix = author || (username ? `@${username}` : undefined);
    return {
      title: prefix ? `${prefix}：${truncateClean(embedCaption, 86)}` : truncateClean(embedCaption, 96),
      author: author || (username ? `@${username}` : undefined),
      username,
    };
  }

  return {
    title: buildInstagramFallbackTitle({ ...info, username }),
    author: author || (username ? `@${username}` : undefined),
    username,
  };
}

function isGenericFacebookTitle(raw?: string): boolean {
  if (!raw) return true;
  const low = raw.trim().toLowerCase();
  return (
    low === '' ||
    low === 'facebook' ||
    low === 'error' ||
    low === 'watch' ||
    low === 'reels' ||
    low === 'facebook watch' ||
    low.startsWith('log in or sign up') ||
    low.startsWith('log into facebook') ||
    low.startsWith('登入或註冊') ||
    low.startsWith('登入 facebook') ||
    low.startsWith('登录或注册') ||
    low.startsWith('登录 facebook')
  );
}

export function isFacebookMetricOnlyTitle(raw?: string): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  return /^[\d.,]+\s*(?:[kmbKMB]|[萬万億亿])?\s*(?:(?:views?|reactions?|likes?|comments?|shares?)\b|次觀看|次观看|個心情|个心情|個讚|个赞)/i.test(
    trimmed
  );
}

function isFacebookFollowerBoilerplate(desc?: string): boolean {
  if (!desc) return true;
  const trimmed = desc.trim();
  if (!trimmed) return true;
  // e.g. "NASA 。 28,739,237 位粉絲 · 227,409 人正在談論這個" or "Meta. 107,104,199 likes · 203,926 talking about this."
  return /(?:位粉絲|位粉丝|個讚|个赞|likes\s*·\s*[\d,]+\s*talking about|人正在談論|人正在讨论)/i.test(
    trimmed
  );
}

export function buildFacebookFallbackTitle(info: FacebookUrlInfo): string {
  const kindLabel =
    info.kind === 'reel'
      ? 'Reel'
      : info.kind === 'video'
        ? 'Video'
        : info.kind === 'photo'
          ? 'Photo'
          : info.kind === 'group-post'
            ? 'Group Post'
            : info.kind === 'post'
              ? 'Post'
              : info.kind === 'share'
                ? 'Share'
                : null;

  const shortId = info.contentId
    ? info.contentId.length > 14
      ? `${info.contentId.slice(0, 12)}…`
      : info.contentId
    : undefined;

  if (info.pageName && kindLabel && shortId) {
    return `${info.pageName} · Facebook ${kindLabel} (${shortId})`;
  }
  if (info.pageName && kindLabel) {
    return `${info.pageName} · Facebook ${kindLabel}`;
  }
  if (info.pageName) {
    return `${info.pageName} · Facebook`;
  }
  if (kindLabel && shortId) {
    return `Facebook ${kindLabel} · ${shortId}`;
  }
  if (shortId) {
    return `Facebook · ${shortId}`;
  }
  return 'Facebook';
}

export function formatFacebookPreviewTitle(params: {
  ogTitle?: string;
  titleTag?: string;
  description?: string;
  info: FacebookUrlInfo;
}): { title: string; siteName: string; author?: string } {
  const { ogTitle, titleTag, description, info } = params;

  const cleanTag = titleTag?.replace(/\s*[|\-–]\s*Facebook\s*$/i, '').trim();
  const cleanOgTitle = ogTitle?.replace(/\s*[|\-–]\s*Facebook\s*$/i, '').trim();
  const cleanDesc = description?.trim();

  let pageAuthor = info.pageName;

  // Case 1: Metric-only og:title (e.g. "282 萬次觀看 · 1,325 個心情 | How to share with just friends. | Facebook")
  if (cleanOgTitle && isFacebookMetricOnlyTitle(cleanOgTitle)) {
    // Check if pipe-delimited real title exists after the metrics
    const segments = cleanOgTitle
      .split('|')
      .map((s) => s.trim())
      .filter((s) => s && !isFacebookMetricOnlyTitle(s) && !isGenericFacebookTitle(s));
    const metricCaption =
      (cleanDesc && !isFacebookFollowerBoilerplate(cleanDesc) ? cleanDesc : undefined) ??
      (cleanTag && !isGenericFacebookTitle(cleanTag) && !isFacebookMetricOnlyTitle(cleanTag)
        ? cleanTag
        : undefined) ??
      segments[0];

    // Try extracting creator from "Reel 創作者 <Name>" or "by <Name>"
    if (!pageAuthor) {
      const creatorMatch = cleanOgTitle.match(/(?:Reel\s*創作者|Reel\s*创作者|Reel\s*by)\s+(.+)$/i);
      if (creatorMatch?.[1] && !isGenericFacebookTitle(creatorMatch[1])) {
        pageAuthor = creatorMatch[1].trim();
      }
    }

    if (metricCaption) {
      const siteName = pageAuthor ? `Facebook · ${pageAuthor}` : 'Facebook';
      const title =
        pageAuthor && !metricCaption.toLowerCase().startsWith(pageAuthor.toLowerCase())
          ? `${pageAuthor}：${truncateClean(metricCaption, 86)}`
          : truncateClean(metricCaption, 96);
      return { title, siteName, author: pageAuthor };
    }
  }

  // Case 2: Post / Photo / Group Post where og:title is the Page name and og:description holds the real caption
  const isIndividualContent =
    info.kind === 'post' ||
    info.kind === 'photo' ||
    info.kind === 'group-post' ||
    info.kind === 'reel' ||
    info.kind === 'video';

  if (
    isIndividualContent &&
    cleanOgTitle &&
    !isGenericFacebookTitle(cleanOgTitle) &&
    !isFacebookMetricOnlyTitle(cleanOgTitle)
  ) {
    if (cleanDesc && !isFacebookFollowerBoilerplate(cleanDesc)) {
      const shortAuthor =
        cleanOgTitle.length > 26 && info.pageName && info.pageName.length < cleanOgTitle.length
          ? info.pageName
          : cleanOgTitle;
      pageAuthor = cleanOgTitle;
      return {
        title: `${shortAuthor}：${truncateClean(cleanDesc, 84)}`,
        siteName: `Facebook · ${cleanOgTitle}`,
        author: cleanOgTitle,
      };
    }

    // If cleanTag has more post text than bare page name (e.g. "Snap... - NASA")
    if (cleanTag && !isGenericFacebookTitle(cleanTag) && cleanTag !== cleanOgTitle) {
      return {
        title: truncateClean(cleanTag, 96),
        siteName: `Facebook · ${cleanOgTitle}`,
        author: cleanOgTitle,
      };
    }

    return {
      title: truncateClean(cleanOgTitle, 96),
      siteName: pageAuthor ? `Facebook · ${pageAuthor}` : 'Facebook',
      author: cleanOgTitle,
    };
  }

  // Case 3: Profile / Page or general non-generic title
  const bestTitle = [cleanOgTitle, cleanTag].find(
    (t) => t && !isGenericFacebookTitle(t) && !isFacebookMetricOnlyTitle(t)
  );
  if (bestTitle) {
    return {
      title: truncateClean(bestTitle, 96),
      siteName: info.kind === 'profile' ? 'Facebook' : pageAuthor ? `Facebook · ${pageAuthor}` : 'Facebook',
      author: bestTitle,
    };
  }

  if (cleanDesc && !isFacebookFollowerBoilerplate(cleanDesc)) {
    const siteName = pageAuthor ? `Facebook · ${pageAuthor}` : 'Facebook';
    return {
      title: pageAuthor
        ? `${pageAuthor}：${truncateClean(cleanDesc, 86)}`
        : truncateClean(cleanDesc, 96),
      siteName,
      author: pageAuthor,
    };
  }

  return {
    title: buildFacebookFallbackTitle(info),
    siteName: pageAuthor ? `Facebook · ${pageAuthor}` : 'Facebook',
    author: pageAuthor,
  };
}

function extractFacebookPreloadOrJsonThumbnail(
  html: string,
  expectedContentId?: string
): string | undefined {
  if (!expectedContentId) return undefined;
  const escapedId = expectedContentId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const idPattern = new RegExp(`media_id=${escapedId}(?:&|$)`, 'i');

  const preloadTags = html.match(/<link\b[^>]*rel=["']preload["'][^>]*>/gi) ?? [];
  for (const tag of preloadTags) {
    const asAttr = (getAttr(tag, 'as') ?? '').toLowerCase();
    if (asAttr !== 'image') continue;
    const href = getAttr(tag, 'href');
    if (!href) continue;
    const decoded = decodeHtmlEntities(href);
    if (/lookaside\.fbsbx\.com\/lookaside\/crawler\/media/i.test(decoded) && idPattern.test(decoded)) {
      return decoded;
    }
  }
  return undefined;
}

async function resolveInstagram(
  url: URL,
  initialInfo: InstagramUrlInfo
): Promise<LinkPreviewResult> {
  let info: InstagramUrlInfo = { ...initialInfo };
  let parsed: ParsedHtmlMeta | null = null;
  let finalUrl = url;

  // Tier 1: Official OpenGraph via social preview User-Agent (WhatsApp)
  try {
    const res = await fetchWithTimeout(url.href, {
      timeoutMs: 6500,
      headers: {
        'User-Agent': META_PREVIEW_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });
    if (res.url) {
      finalUrl = new URL(res.url);
      await assertSafePublicUrl(finalUrl.href);
    }
    if (res.ok) {
      const htmlBuf = await readLimitedBuffer(res, MAX_META_HTML_BYTES);
      const html = htmlBuf.toString('utf-8');
      parsed = parseHtmlMetadata(html, finalUrl.href);

      const redirectedInfo = extractInstagramInfo(finalUrl);
      if (redirectedInfo) {
        info = {
          kind: redirectedInfo.kind !== 'other' ? redirectedInfo.kind : info.kind,
          shortcode: redirectedInfo.shortcode ?? info.shortcode,
          username: redirectedInfo.username ?? info.username,
        };
      }
      if (parsed.canonicalUrl) {
        try {
          const canonInfo = extractInstagramInfo(new URL(parsed.canonicalUrl));
          if (canonInfo) {
            info = {
              kind: info.kind === 'reel' ? 'reel' : canonInfo.kind !== 'other' ? canonInfo.kind : info.kind,
              shortcode: canonInfo.shortcode ?? info.shortcode,
              username: canonInfo.username ?? info.username,
            };
          }
        } catch {
          // ignore malformed canonical URL
        }
      }
    }
  } catch {
    // Fall through to Tier 2 / graceful fallback
  }

  let thumbnailUrl = parsed?.thumbnailUrl;
  let embedCaption: string | undefined;
  let embedIsVideo = false;
  let triedEmbed = false;

  const tryInstagramEmbed = async (): Promise<void> => {
    if (triedEmbed || !info.shortcode) return;
    if (info.kind !== 'post' && info.kind !== 'reel' && info.kind !== 'tv') return;
    triedEmbed = true;
    try {
      const seg = info.kind === 'reel' ? 'reel' : info.kind === 'tv' ? 'tv' : 'p';
      const embedUrl = `https://www.instagram.com/${seg}/${encodeURIComponent(info.shortcode)}/embed/captioned/`;
      const embedRes = await fetchWithTimeout(embedUrl, {
        timeoutMs: 6000,
        headers: {
          'User-Agent': META_PREVIEW_UA,
          Accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
        },
      });
      if (embedRes.ok) {
        const embedBuf = await readLimitedBuffer(embedRes, MAX_EMBED_HTML_BYTES);
        const embedParsed = parseInstagramEmbedHtml(embedBuf.toString('utf-8'));
        if (embedParsed.thumbnailUrl) {
          thumbnailUrl = embedParsed.thumbnailUrl;
        }
        if (embedParsed.username && !info.username) {
          info.username = embedParsed.username;
        }
        if (embedParsed.caption) {
          embedCaption = embedParsed.caption;
        }
        embedIsVideo = embedParsed.isVideo;
      }
    } catch {
      // Graceful fallback below
    }
  };

  // Tier 2: Official /embed/captioned/ fallback when Tier 1 lacks thumbnail or useful title
  if (!thumbnailUrl || isGenericInstagramTitle(parsed?.ogTitle ?? parsed?.title)) {
    await tryInstagramEmbed();
  }

  let [thumbnailDataUrl, faviconDataUrl] = await Promise.all([
    fetchImageAsDataUrl(thumbnailUrl, MAX_THUMBNAIL_BYTES, 'https://www.instagram.com/', META_PREVIEW_UA),
    fetchImageAsDataUrl(
      parsed?.faviconUrl || 'https://www.instagram.com/favicon.ico',
      MAX_FAVICON_BYTES,
      'https://www.instagram.com/',
      META_PREVIEW_UA
    ),
  ]);

  // If Tier 1's og:image URL failed to download (e.g. expired CDN signature), retry via /embed/captioned/
  if (!thumbnailDataUrl && !triedEmbed && info.shortcode) {
    const prevThumb = thumbnailUrl;
    await tryInstagramEmbed();
    if (thumbnailUrl && thumbnailUrl !== prevThumb) {
      thumbnailDataUrl = await fetchImageAsDataUrl(
        thumbnailUrl,
        MAX_THUMBNAIL_BYTES,
        'https://www.instagram.com/',
        META_PREVIEW_UA
      );
    }
  }

  if (!faviconDataUrl && parsed?.faviconUrl && parsed.faviconUrl !== 'https://www.instagram.com/favicon.ico') {
    faviconDataUrl = await fetchImageAsDataUrl(
      'https://www.instagram.com/favicon.ico',
      MAX_FAVICON_BYTES,
      'https://www.instagram.com/',
      META_PREVIEW_UA
    );
  }

  const formatted = formatInstagramPreviewTitle({
    ogTitle: parsed?.ogTitle,
    twitterTitle: parsed?.twitterTitle,
    titleTag: parsed?.titleTag,
    description: parsed?.description,
    embedCaption,
    info,
  });

  const resolvedUsername = formatted.username || info.username;
  const mediaType: LinkMediaType =
    info.kind === 'reel' ||
    info.kind === 'tv' ||
    Boolean(parsed?.ogType?.startsWith('video')) ||
    Boolean(parsed?.hasOgVideo) ||
    embedIsVideo
      ? 'video'
      : 'webpage';

  return {
    url: url.href,
    mediaType,
    title: formatted.title,
    siteName: resolvedUsername ? `Instagram · @${resolvedUsername}` : 'Instagram',
    author: formatted.author,
    thumbnailDataUrl,
    faviconDataUrl,
  };
}

async function resolveFacebook(
  url: URL,
  initialInfo: FacebookUrlInfo
): Promise<LinkPreviewResult> {
  let info: FacebookUrlInfo = { ...initialInfo };
  let parsed: ParsedHtmlMeta | null = null;
  let finalUrl = url;
  let fallbackHtmlThumb: string | undefined;

  const mergeUrlInfo = (candidateUrl: string) => {
    try {
      const next = extractFacebookInfo(new URL(candidateUrl));
      if (!next) return;
      info = {
        kind:
          next.kind === 'reel' || next.kind === 'video'
            ? next.kind
            : info.kind === 'share' || info.kind === 'other'
              ? next.kind
              : info.kind,
        pageName: next.pageName ?? info.pageName,
        contentId: next.contentId ?? info.contentId,
        isShareLink: info.isShareLink,
      };
    } catch {
      // ignore invalid URL
    }
  };

  // Tier 1: WhatsApp preview UA (serves compact OpenGraph + direct scontent.*.fbcdn.net images)
  try {
    const res = await fetchWithTimeout(url.href, {
      timeoutMs: 6500,
      headers: {
        'User-Agent': META_PREVIEW_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });
    if (res.url) {
      finalUrl = new URL(res.url);
      await assertSafePublicUrl(finalUrl.href);
      mergeUrlInfo(finalUrl.href);
    }
    if (res.ok) {
      const htmlBuf = await readLimitedBuffer(res, MAX_META_HTML_BYTES);
      const html = htmlBuf.toString('utf-8');
      parsed = parseHtmlMetadata(html, finalUrl.href);
      if (parsed.canonicalUrl) {
        mergeUrlInfo(parsed.canonicalUrl);
      }
    }
  } catch {
    // Fall through to Tier 2
  }

  // Tier 2: facebookexternalhit UA when Tier 1 lacks image, has generic/metric-only title, or misses post caption
  const isIndividualFbContent =
    info.kind === 'post' ||
    info.kind === 'photo' ||
    info.kind === 'group-post' ||
    info.kind === 'reel' ||
    info.kind === 'video';
  const tier1NeedsMore =
    !parsed ||
    !parsed.thumbnailUrl ||
    isGenericFacebookTitle(parsed.ogTitle ?? parsed.titleTag) ||
    (isFacebookMetricOnlyTitle(parsed.ogTitle) &&
      (!parsed.description || isFacebookFollowerBoilerplate(parsed.description)) &&
      isGenericFacebookTitle(parsed.titleTag)) ||
    (isIndividualFbContent &&
      (!parsed.description || isFacebookFollowerBoilerplate(parsed.description)));

  if (tier1NeedsMore) {
    try {
      const res2 = await fetchWithTimeout(finalUrl.href, {
        timeoutMs: 6500,
        headers: {
          'User-Agent': META_FB_BOT_UA,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
      });
      if (res2.url) {
        const res2Url = new URL(res2.url);
        await assertSafePublicUrl(res2Url.href);
        mergeUrlInfo(res2Url.href);
      }
      if (res2.ok) {
        const htmlBuf2 = await readLimitedBuffer(res2, MAX_META_HTML_BYTES);
        const html2 = htmlBuf2.toString('utf-8');
        const parsed2 = parseHtmlMetadata(html2, finalUrl.href);
        if (parsed2.canonicalUrl) {
          mergeUrlInfo(parsed2.canonicalUrl);
        }
        if (!parsed) {
          parsed = parsed2;
        } else {
          parsed = {
            ...parsed,
            thumbnailUrl: parsed.thumbnailUrl || parsed2.thumbnailUrl,
            faviconUrl: parsed.faviconUrl || parsed2.faviconUrl,
            ogTitle:
              !isGenericFacebookTitle(parsed.ogTitle) && !isFacebookMetricOnlyTitle(parsed.ogTitle)
                ? parsed.ogTitle
                : parsed2.ogTitle || parsed.ogTitle,
            titleTag: !isGenericFacebookTitle(parsed.titleTag)
              ? parsed.titleTag
              : parsed2.titleTag || parsed.titleTag,
            description:
              parsed.description && !isFacebookFollowerBoilerplate(parsed.description)
                ? parsed.description
                : parsed2.description || parsed.description,
            hasOgVideo: parsed.hasOgVideo || parsed2.hasOgVideo,
          };
        }
        if (!parsed.thumbnailUrl) {
          fallbackHtmlThumb = extractFacebookPreloadOrJsonThumbnail(html2, info.contentId);
        }
      }
    } catch {
      // Continue with Tier 1 data or graceful fallback
    }
  }

  const formatted = formatFacebookPreviewTitle({
    ogTitle: parsed?.ogTitle,
    titleTag: parsed?.titleTag,
    description: parsed?.description,
    info,
  });

  // Note: Facebook sets og:type="video.other" even on regular photo posts and pages,
  // so classify as 'video' only from explicit video/reel URL shapes or og:video.
  const mediaType: LinkMediaType =
    info.kind === 'reel' || info.kind === 'video' || Boolean(parsed?.hasOgVideo)
      ? 'video'
      : 'webpage';

  const thumbUrl = parsed?.thumbnailUrl || fallbackHtmlThumb;
  const thumbUa =
    thumbUrl && /lookaside\.fbsbx\.com/i.test(thumbUrl) ? META_FB_BOT_UA : META_PREVIEW_UA;

  const [thumbnailDataUrl, faviconDataUrl] = await Promise.all([
    fetchImageAsDataUrl(thumbUrl, MAX_THUMBNAIL_BYTES, 'https://www.facebook.com/', thumbUa),
    fetchImageAsDataUrl(
      'https://www.facebook.com/favicon.ico',
      MAX_FAVICON_BYTES,
      'https://www.facebook.com/',
      META_PREVIEW_UA
    ),
  ]);

  return {
    url: url.href,
    mediaType,
    title: formatted.title,
    siteName: formatted.siteName,
    author: formatted.author,
    thumbnailDataUrl,
    faviconDataUrl,
  };
}

async function resolveThreads(url: URL, info: ThreadsUrlInfo): Promise<LinkPreviewResult> {
  let parsed: ParsedHtmlMeta | null = null;
  let finalUrl = url;

  try {
    const res = await fetchWithTimeout(url.href, {
      timeoutMs: 6500,
      headers: {
        'User-Agent': META_PREVIEW_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });
    if (res.url) {
      finalUrl = new URL(res.url);
      await assertSafePublicUrl(finalUrl.href);
    }
    if (res.ok) {
      const htmlBuf = await readLimitedBuffer(res, MAX_HTML_BYTES);
      parsed = parseHtmlMetadata(htmlBuf.toString('utf-8'), finalUrl.href);
    }
  } catch {
    // Graceful fallback
  }

  const rawTitle = parsed?.ogTitle || parsed?.titleTag;
  const isGeneric = !rawTitle || rawTitle.trim().toLowerCase() === 'threads';
  const cleanTitle = !isGeneric
    ? truncateClean(rawTitle.replace(/\s*[•·]\s*Threads.*$/i, '').trim() || rawTitle, 96)
    : info.username
      ? info.shortcode
        ? `@${info.username} · Threads (${info.shortcode.slice(0, 12)})`
        : `@${info.username} · Threads`
      : info.shortcode
        ? `Threads · ${info.shortcode.slice(0, 12)}`
        : 'Threads';

  const [thumbnailDataUrl, faviconDataUrl] = await Promise.all([
    fetchImageAsDataUrl(parsed?.thumbnailUrl, MAX_THUMBNAIL_BYTES, 'https://www.threads.com/', META_PREVIEW_UA),
    fetchImageAsDataUrl(
      'https://www.threads.com/favicon.ico',
      MAX_FAVICON_BYTES,
      'https://www.threads.com/',
      META_PREVIEW_UA
    ),
  ]);

  return {
    url: url.href,
    mediaType: parsed?.hasOgVideo ? 'video' : 'webpage',
    title: cleanTitle,
    siteName: info.username ? `Threads · @${info.username}` : 'Threads',
    author: info.username ? `@${info.username}` : undefined,
    thumbnailDataUrl,
    faviconDataUrl,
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

  // 0.5. Fast-path: Meta family (Instagram / Facebook / Threads) via preview bot OpenGraph + embed fallback
  if (!result) {
    const igInfo = extractInstagramInfo(safeUrl);
    if (igInfo) {
      result = await resolveInstagram(safeUrl, igInfo);
    }
  }
  if (!result) {
    const fbInfo = extractFacebookInfo(safeUrl);
    if (fbInfo) {
      result = await resolveFacebook(safeUrl, fbInfo);
    }
  }
  if (!result) {
    const threadsInfo = extractThreadsInfo(safeUrl);
    if (threadsInfo) {
      result = await resolveThreads(safeUrl, threadsInfo);
    }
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

  // 4. Generic HTML / OpenGraph scraping (also follows b23.tv / bit.ly short links)
  if (!result) {
    const res = await fetchWithTimeout(safeUrl.href, {
      timeoutMs: 6500,
      headers: {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });

    const finalUrl = res.url ? new URL(res.url) : safeUrl;
    await assertSafePublicUrl(finalUrl.href);

    // Check if redirect (e.g. t.co / b23.tv / bit.ly / l.facebook.com) landed on a specialized platform
    const redirectedTweet = extractTweetInfo(finalUrl);
    if (redirectedTweet) {
      result = await resolveTweet(finalUrl, redirectedTweet);
    } else {
      const redirectedIg = extractInstagramInfo(finalUrl);
      if (redirectedIg) {
        result = await resolveInstagram(finalUrl, redirectedIg);
      } else {
        const redirectedFb = extractFacebookInfo(finalUrl);
        if (redirectedFb) {
          result = await resolveFacebook(finalUrl, redirectedFb);
        } else {
          const redirectedThreads = extractThreadsInfo(finalUrl);
          if (redirectedThreads) {
            result = await resolveThreads(finalUrl, redirectedThreads);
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
