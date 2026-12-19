/**
 * Jotbrink Visual Waterfall Plugin — Pure Data Classification, Filtering & Sorting Engine.
 *
 * Zero React/DOM/Node dependencies so it can be shared identically by the browser
 * plugin bundle, Vitest test suite, and future CLI/preview tools.
 */

export const WATERFALL_SOURCE_KINDS = [
  'x',
  'youtube',
  'instagram',
  'facebook',
  'image',
  'web',
] as const;

export type WaterfallSourceKind = (typeof WATERFALL_SOURCE_KINDS)[number];

/** Default enabled sources: all visual media cards on, general web links one-click toggleable. */
export const DEFAULT_WATERFALL_SOURCES: readonly WaterfallSourceKind[] = [
  'x',
  'youtube',
  'instagram',
  'facebook',
  'image',
] as const;

export type WaterfallScope = 'sheet' | 'workbook';

export type WaterfallTaskStatus = 'none' | 'todo' | 'in-progress' | 'done';

export type WaterfallMediaKind = 'photo' | 'video' | 'text-only' | 'quote';

export type WaterfallLabelMatchMode = 'and' | 'or';

export type WaterfallSortField =
  | 'publishedAt'
  | 'collectedAt'
  | 'priority'
  | 'taskStatus'
  | 'engagement'
  | 'canvasOrder';

export type WaterfallSortDirection = 'asc' | 'desc';

/** Sentinel priority value for topics without a P1–P7 marker. */
export const NO_PRIORITY_VALUE = 99 as const;

/** Twitter Snowflake epoch in milliseconds (2010-11-04T01:42:54.657Z). */
export const TWITTER_SNOWFLAKE_EPOCH_MS = 1288834974657n;

export const TASK_STATUS_SORT_WEIGHT: Record<WaterfallTaskStatus, number> = {
  todo: 0,
  'in-progress': 1,
  done: 2,
  none: 3,
};

export interface WaterfallTweetMediaLike {
  type: 'photo' | 'video' | 'gif';
  url: string;
  dataUrl?: string;
  altText?: string;
  width?: number;
  height?: number;
}

export interface WaterfallQuotedTweetLike {
  tweetId?: string;
  authorName: string;
  authorHandle: string;
  verified?: boolean;
  verifiedType?: 'blue' | 'gold' | 'gray' | 'none';
  avatarDataUrl?: string;
  text: string;
  createdAt?: string;
  url?: string;
}

export interface WaterfallTweetEmbedLike {
  tweetId: string;
  authorName: string;
  authorHandle: string;
  verified?: boolean;
  verifiedType?: 'blue' | 'gold' | 'gray' | 'none';
  avatarDataUrl?: string;
  text: string;
  createdAt?: string;
  createdTimestamp?: number;
  likes?: number;
  replies?: number;
  retweets?: number;
  views?: number;
  bookmarks?: number;
  media?: WaterfallTweetMediaLike[];
  quotedTweet?: WaterfallQuotedTweetLike;
  isNoteTweet?: boolean;
}

export interface WaterfallLinkLike {
  url: string;
  mediaType?: 'video' | 'webpage' | 'tweet' | string;
  fetchedTitle?: string;
  siteName?: string;
  faviconDataUrl?: string;
  thumbnailDataUrl?: string;
  duration?: string;
  author?: string;
  tweet?: WaterfallTweetEmbedLike;
  status?: 'loading' | 'ready' | 'error' | string;
  fetchedAt?: number;
}

export interface WaterfallImageLike {
  dataUrl: string;
  width?: number;
  height?: number;
  naturalWidth?: number;
  naturalHeight?: number;
  mimeType?: string;
  name?: string;
}

export interface WaterfallTopicLike {
  id: string;
  title: string;
  parentId: string | null;
  childrenIds: string[];
  link?: WaterfallLinkLike;
  image?: WaterfallImageLike;
  markers?: string[];
  taskStatus?: WaterfallTaskStatus;
  labels?: string[];
  note?: string;
  /** Optional creation timestamp added in Wave 2A for non-link image cards. */
  createdAt?: number;
}

export interface WaterfallFloatingTopicRefLike {
  topicId: string;
}

export interface WaterfallSheetLike {
  id: string;
  title: string;
  rootTopicId: string;
  topics: Record<string, WaterfallTopicLike>;
  floatingTopics?: WaterfallFloatingTopicRefLike[];
}

export interface WaterfallWorkbookLike {
  id: string;
  name: string;
  activeSheetId: string;
  sheets: WaterfallSheetLike[];
}

export type WaterfallSourceCounts = Record<WaterfallSourceKind, number>;

export interface WaterfallItem {
  /** Stable key across sheets: `${sheetId}:${topicId}` */
  key: string;
  topicId: string;
  sheetId: string;
  sheetTitle: string;
  source: WaterfallSourceKind;
  canvasOrder: number;
  title: string;
  topic: WaterfallTopicLike;
  url?: string;
  domain?: string;
  author?: string;
  authorHandle?: string;
  text: string;
  note: string;
  publishedAtMs: number | null;
  collectedAtMs: number | null;
  /** 1..7 for P1–P7, or 99 (NO_PRIORITY_VALUE) when unset. */
  priority: number;
  priorityMarkerId: string | null;
  taskStatus: WaterfallTaskStatus;
  taskWeight: number;
  markers: string[];
  symbolMarkers: string[];
  labels: string[];
  likes: number;
  views: number;
  retweets: number;
  replies: number;
  bookmarks: number;
  engagementScore: number;
  duration?: string;
  mediaKinds: WaterfallMediaKind[];
  hasImage: boolean;
  hasVideo: boolean;
  hasQuote: boolean;
  hasNote: boolean;
  /** Pre-lowercased composite search corpus for fast keyword filtering. */
  searchText: string;
}

export interface WaterfallFilterState {
  scope: WaterfallScope;
  query: string;
  sources: WaterfallSourceKind[];
  labels: string[];
  labelMatchMode: WaterfallLabelMatchMode;
  taskStatuses: WaterfallTaskStatus[];
  /** Selected priorities: 1..7 and/or 99 (NO_PRIORITY_VALUE). Empty = no filter. */
  priorities: number[];
  /** Selected symbol marker IDs (e.g. 'sym-star', 'sym-fire'). Empty = no filter. */
  symbolMarkers: string[];
  /** Selected media kinds ('photo' | 'video' | 'text-only' | 'quote'). Empty = no filter. */
  mediaKinds: WaterfallMediaKind[];
}

export interface WaterfallFacets {
  sourceCounts: WaterfallSourceCounts;
  labels: Array<{ label: string; count: number }>;
  taskStatusCounts: Record<WaterfallTaskStatus, number>;
  priorityCounts: Record<number, number>;
  symbolMarkerCounts: Record<string, number>;
  mediaKindCounts: Record<WaterfallMediaKind, number>;
}

const SNOWFLAKE_ID_REGEX = /^\d{10,20}$/;
const TWEET_URL_ID_REGEX = /\/status(?:es)?\/(\d{10,20})(?:[/?#]|$)/i;
const PRIORITY_MARKER_REGEX = /^priority-([1-7])$/;

const MAX_VALID_TIMESTAMP_MS = 4102444800000; // 2100-01-01T00:00:00Z

function normalizeEpochMs(raw: number | undefined): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) {
    return null;
  }
  const ms = raw > 1e12 ? raw : raw * 1000;
  if (!Number.isFinite(ms) || ms <= 0 || ms > MAX_VALID_TIMESTAMP_MS) {
    return null;
  }
  return Math.round(ms);
}

export function extractHostname(rawUrl: string | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const parsed = new URL(withScheme);
    return parsed.hostname.toLowerCase() || null;
  } catch {
    return null;
  }
}

function hostMatches(hostname: string | null, domains: readonly string[]): boolean {
  if (!hostname) return false;
  return domains.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
}

/**
 * Decodes a Twitter/X Snowflake ID into UTC epoch milliseconds:
 * `Number((BigInt(id) >> 22n) + 1288834974657n)`.
 */
export function snowflakeIdToTimestampMs(tweetId: string | undefined): number | null {
  if (!tweetId || typeof tweetId !== 'string') return null;
  const trimmed = tweetId.trim();
  if (!SNOWFLAKE_ID_REGEX.test(trimmed)) return null;
  try {
    const msBig = (BigInt(trimmed) >> 22n) + TWITTER_SNOWFLAKE_EPOCH_MS;
    const ms = Number(msBig);
    if (
      !Number.isFinite(ms) ||
      ms < Number(TWITTER_SNOWFLAKE_EPOCH_MS) ||
      ms > MAX_VALID_TIMESTAMP_MS
    ) {
      return null;
    }
    return ms;
  } catch {
    return null;
  }
}

export function extractTweetIdFromUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const match = rawUrl.match(TWEET_URL_ID_REGEX);
  return match?.[1] ?? null;
}

/**
 * Extracts X/Twitter post timestamp in milliseconds with strict fallback chain:
 * 1. `link.tweet.createdTimestamp` (auto-handles seconds vs milliseconds)
 * 2. `Date.parse(link.tweet.createdAt)`
 * 3. Twitter Snowflake bit-shift decode from `link.tweet.tweetId` or `link.url`
 */
export function extractTweetTimestampMs(link: WaterfallLinkLike | undefined): number | null {
  if (!link) return null;

  const fromNumeric = normalizeEpochMs(link.tweet?.createdTimestamp);
  if (fromNumeric !== null) {
    return fromNumeric;
  }

  if (typeof link.tweet?.createdAt === 'string' && link.tweet.createdAt.trim()) {
    const parsed = Date.parse(link.tweet.createdAt.trim());
    if (Number.isFinite(parsed) && parsed > 0 && parsed <= MAX_VALID_TIMESTAMP_MS) {
      return Math.round(parsed);
    }
  }

  const candidateId = link.tweet?.tweetId || extractTweetIdFromUrl(link.url) || undefined;
  return snowflakeIdToTimestampMs(candidateId);
}

/**
 * Classifies a topic into a mutually exclusive waterfall source kind in strict priority order:
 * 1. `x` -> tweet mediaType / tweet embed / x.com / twitter.com
 * 2. `youtube` -> youtube.com / youtu.be / music.youtube.com
 * 3. `instagram` -> instagram.com / instagr.am
 * 4. `facebook` -> facebook.com / fb.watch / fb.com / m.facebook.com
 * 5. `image` -> topic.image attachment
 * 6. `web` -> any other topic.link
 * Returns `null` if the topic has neither a link nor an image attachment.
 */
export function detectWaterfallSource(topic: WaterfallTopicLike): WaterfallSourceKind | null {
  const link = topic.link;
  const hostname = extractHostname(link?.url);

  if (link) {
    if (
      link.mediaType === 'tweet' ||
      Boolean(link.tweet) ||
      hostMatches(hostname, ['x.com', 'twitter.com'])
    ) {
      return 'x';
    }
    if (hostMatches(hostname, ['youtube.com', 'youtu.be'])) {
      return 'youtube';
    }
    if (hostMatches(hostname, ['instagram.com', 'instagr.am'])) {
      return 'instagram';
    }
    if (hostMatches(hostname, ['facebook.com', 'fb.watch', 'fb.com'])) {
      return 'facebook';
    }
  }

  if (topic.image && typeof topic.image.dataUrl === 'string' && topic.image.dataUrl.trim()) {
    return 'image';
  }

  if (link && typeof link.url === 'string' && link.url.trim()) {
    return 'web';
  }

  return null;
}

export function createEmptySourceCounts(): WaterfallSourceCounts {
  return {
    x: 0,
    youtube: 0,
    instagram: 0,
    facebook: 0,
    image: 0,
    web: 0,
  };
}

export function countWaterfallSources(items: readonly WaterfallItem[]): WaterfallSourceCounts {
  const counts = createEmptySourceCounts();
  for (const item of items) {
    counts[item.source] += 1;
  }
  return counts;
}

export function createDefaultWaterfallFilter(
  overrides: Partial<WaterfallFilterState> = {}
): WaterfallFilterState {
  return {
    scope: 'sheet',
    query: '',
    sources: [...DEFAULT_WATERFALL_SOURCES],
    labels: [],
    labelMatchMode: 'or',
    taskStatuses: [],
    priorities: [],
    symbolMarkers: [],
    mediaKinds: [],
    ...overrides,
  };
}

/**
 * Counts active filter dimensions (for narrow-column filter Popover badge display).
 * A non-default source selection counts as 1 active filter group.
 */
export function countActiveFilters(filter: WaterfallFilterState): number {
  let count = 0;
  if (filter.query.trim().length > 0) count += 1;

  const defaultSet = new Set(DEFAULT_WATERFALL_SOURCES);
  const currentSet = new Set(filter.sources);
  const sourcesDiffer =
    defaultSet.size !== currentSet.size || [...defaultSet].some((s) => !currentSet.has(s));
  if (sourcesDiffer) count += 1;

  if (filter.labels.length > 0) count += 1;
  if (filter.taskStatuses.length > 0) count += 1;
  if (filter.priorities.length > 0) count += 1;
  if (filter.symbolMarkers.length > 0) count += 1;
  if (filter.mediaKinds.length > 0) count += 1;
  return count;
}

function traverseSheetTopicsInCanvasOrder(sheet: WaterfallSheetLike): WaterfallTopicLike[] {
  const ordered: WaterfallTopicLike[] = [];
  const visited = new Set<string>();

  const visit = (topicId: string | undefined): void => {
    if (!topicId || visited.has(topicId)) return;
    const node = sheet.topics[topicId];
    if (!node) return;
    visited.add(topicId);
    ordered.push(node);
    if (Array.isArray(node.childrenIds)) {
      for (const childId of node.childrenIds) {
        visit(childId);
      }
    }
  };

  if (sheet.rootTopicId) {
    visit(sheet.rootTopicId);
  }

  if (Array.isArray(sheet.floatingTopics)) {
    for (const ref of sheet.floatingTopics) {
      visit(ref.topicId);
    }
  }

  // Fallback for any disconnected/orphan nodes still present in sheet.topics
  for (const id of Object.keys(sheet.topics)) {
    visit(id);
  }

  return ordered;
}

function extractPriorityFromMarkers(markers: readonly string[]): {
  priority: number;
  priorityMarkerId: string | null;
} {
  for (const marker of markers) {
    const match = PRIORITY_MARKER_REGEX.exec(marker);
    if (match) {
      return {
        priority: Number(match[1]),
        priorityMarkerId: marker,
      };
    }
  }
  return { priority: NO_PRIORITY_VALUE, priorityMarkerId: null };
}

function deriveMediaKinds(
  source: WaterfallSourceKind,
  topic: WaterfallTopicLike
): {
  mediaKinds: WaterfallMediaKind[];
  hasImage: boolean;
  hasVideo: boolean;
  hasQuote: boolean;
} {
  const link = topic.link;
  const tweet = link?.tweet;

  let hasImage = false;
  let hasVideo = false;
  const hasQuote = Boolean(tweet?.quotedTweet);

  if (source === 'image') {
    hasImage = true;
  } else if (source === 'x') {
    const media = tweet?.media ?? [];
    for (const m of media) {
      if (m.type === 'photo') hasImage = true;
      if (m.type === 'video' || m.type === 'gif') hasVideo = true;
    }
    if (!hasImage && !hasVideo && link?.thumbnailDataUrl) {
      hasImage = true;
    }
    if (topic.image?.dataUrl) {
      hasImage = true;
    }
  } else if (source === 'youtube') {
    hasVideo = true;
    if (link?.thumbnailDataUrl || topic.image?.dataUrl) {
      hasImage = true;
    }
  } else if (source === 'instagram' || source === 'facebook') {
    if (link?.mediaType === 'video' || Boolean(link?.duration)) {
      hasVideo = true;
    }
    if (link?.thumbnailDataUrl || topic.image?.dataUrl) {
      hasImage = true;
    }
  } else {
    // 'web'
    if (link?.mediaType === 'video' || Boolean(link?.duration)) {
      hasVideo = true;
    }
    if (link?.thumbnailDataUrl || topic.image?.dataUrl) {
      hasImage = true;
    }
  }

  const mediaKinds: WaterfallMediaKind[] = [];
  if (hasImage) mediaKinds.push('photo');
  if (hasVideo) mediaKinds.push('video');
  if (hasQuote) mediaKinds.push('quote');
  if (!hasImage && !hasVideo) mediaKinds.push('text-only');

  return { mediaKinds, hasImage, hasVideo, hasQuote };
}

function cleanDomain(hostname: string | null): string | undefined {
  if (!hostname) return undefined;
  return hostname.startsWith('www.') ? hostname.slice(4) : hostname;
}

/**
 * Extracts standardized waterfall items from either the active sheet or all sheets in a workbook.
 */
export function collectWaterfallItems(
  workbook: WaterfallWorkbookLike,
  scope: WaterfallScope = 'sheet',
  targetSheetId?: string
): WaterfallItem[] {
  const sheetsToScan: WaterfallSheetLike[] =
    scope === 'workbook'
      ? workbook.sheets
      : (() => {
          const desiredId = targetSheetId ?? workbook.activeSheetId;
          const found = workbook.sheets.find((s) => s.id === desiredId) ?? workbook.sheets[0];
          return found ? [found] : [];
        })();

  const items: WaterfallItem[] = [];
  let canvasOrder = 0;

  for (const sheet of sheetsToScan) {
    const orderedTopics = traverseSheetTopicsInCanvasOrder(sheet);

    for (const topic of orderedTopics) {
      const source = detectWaterfallSource(topic);
      if (!source) continue;

      const link = topic.link;
      const tweet = link?.tweet;
      const markers = Array.isArray(topic.markers) ? [...topic.markers] : [];
      const symbolMarkers = markers.filter((m) => m.startsWith('sym-'));
      const { priority, priorityMarkerId } = extractPriorityFromMarkers(markers);

      const taskStatus: WaterfallTaskStatus =
        topic.taskStatus && topic.taskStatus in TASK_STATUS_SORT_WEIGHT ? topic.taskStatus : 'none';
      const taskWeight = TASK_STATUS_SORT_WEIGHT[taskStatus];

      const labels = Array.isArray(topic.labels)
        ? topic.labels.map((l) => l.trim()).filter((l) => l.length > 0)
        : [];

      const collectedAtMs =
        normalizeEpochMs(link?.fetchedAt) ?? normalizeEpochMs(topic.createdAt) ?? null;

      const publishedAtMs =
        source === 'x'
          ? (extractTweetTimestampMs(link) ?? collectedAtMs)
          : collectedAtMs;

      const likes = typeof tweet?.likes === 'number' && Number.isFinite(tweet.likes) ? tweet.likes : 0;
      const views = typeof tweet?.views === 'number' && Number.isFinite(tweet.views) ? tweet.views : 0;
      const retweets =
        typeof tweet?.retweets === 'number' && Number.isFinite(tweet.retweets) ? tweet.retweets : 0;
      const replies =
        typeof tweet?.replies === 'number' && Number.isFinite(tweet.replies) ? tweet.replies : 0;
      const bookmarks =
        typeof tweet?.bookmarks === 'number' && Number.isFinite(tweet.bookmarks)
          ? tweet.bookmarks
          : 0;
      const engagementScore = likes + retweets * 2 + Math.floor(views / 1000);

      const hostname = extractHostname(link?.url);
      const domain = cleanDomain(hostname);
      const author = tweet?.authorName || link?.author || undefined;
      const authorHandle = tweet?.authorHandle || undefined;
      const text = tweet?.text ?? '';
      const note = topic.note ?? '';
      const title = topic.title?.trim() || link?.fetchedTitle?.trim() || topic.image?.name || '';

      const { mediaKinds, hasImage, hasVideo, hasQuote } = deriveMediaKinds(source, topic);

      const searchParts = [
        title,
        text,
        author ?? '',
        authorHandle ? `${authorHandle} @${authorHandle.replace(/^@/, '')}` : '',
        tweet?.quotedTweet?.text ?? '',
        tweet?.quotedTweet?.authorName ?? '',
        tweet?.quotedTweet?.authorHandle ?? '',
        link?.fetchedTitle ?? '',
        link?.siteName ?? '',
        domain ?? '',
        link?.url ?? '',
        note,
        ...labels,
      ];

      items.push({
        key: `${sheet.id}:${topic.id}`,
        topicId: topic.id,
        sheetId: sheet.id,
        sheetTitle: sheet.title,
        source,
        canvasOrder,
        title,
        topic,
        ...(link?.url ? { url: link.url } : {}),
        ...(domain ? { domain } : {}),
        ...(author ? { author } : {}),
        ...(authorHandle ? { authorHandle } : {}),
        text,
        note,
        publishedAtMs,
        collectedAtMs,
        priority,
        priorityMarkerId,
        taskStatus,
        taskWeight,
        markers,
        symbolMarkers,
        labels,
        likes,
        views,
        retweets,
        replies,
        bookmarks,
        engagementScore,
        ...(link?.duration ? { duration: link.duration } : {}),
        mediaKinds,
        hasImage,
        hasVideo,
        hasQuote,
        hasNote: note.trim().length > 0,
        searchText: searchParts.join(' ').toLowerCase(),
      });

      canvasOrder += 1;
    }
  }

  return items;
}

/**
 * Computes facet counts (sources, labels, task statuses, priorities, symbols, media kinds)
 * from a collected item array so the filter bar can show live badges.
 */
export function collectAvailableFacets(items: readonly WaterfallItem[]): WaterfallFacets {
  const sourceCounts = createEmptySourceCounts();
  const labelMap = new Map<string, { label: string; count: number }>();
  const taskStatusCounts: Record<WaterfallTaskStatus, number> = {
    none: 0,
    todo: 0,
    'in-progress': 0,
    done: 0,
  };
  const priorityCounts: Record<number, number> = {};
  const symbolMarkerCounts: Record<string, number> = {};
  const mediaKindCounts: Record<WaterfallMediaKind, number> = {
    photo: 0,
    video: 0,
    'text-only': 0,
    quote: 0,
  };

  for (const item of items) {
    sourceCounts[item.source] += 1;
    taskStatusCounts[item.taskStatus] += 1;
    priorityCounts[item.priority] = (priorityCounts[item.priority] ?? 0) + 1;

    for (const label of item.labels) {
      const key = label.toLowerCase();
      const existing = labelMap.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        labelMap.set(key, { label, count: 1 });
      }
    }

    for (const sym of item.symbolMarkers) {
      symbolMarkerCounts[sym] = (symbolMarkerCounts[sym] ?? 0) + 1;
    }

    for (const kind of item.mediaKinds) {
      mediaKindCounts[kind] += 1;
    }
  }

  const labels = [...labelMap.values()].sort(
    (a, b) => b.count - a.count || a.label.localeCompare(b.label)
  );

  return {
    sourceCounts,
    labels,
    taskStatusCounts,
    priorityCounts,
    symbolMarkerCounts,
    mediaKindCounts,
  };
}

/**
 * Applies 7-dimensional composite filtering:
 * 1. Keyword query (whitespace-separated AND tokens across tweet/author/domain/title/note/labels)
 * 2. Platform source multi-select (`x` / `youtube` / `instagram` / `facebook` / `image` / `web`)
 * 3. Labels multi-select (`AND` / `OR`)
 * 4. Task statuses multi-select
 * 5. Priorities multi-select (`1..7` and/or `99` for unset)
 * 6. Symbol markers multi-select (`sym-*`)
 * 7. Media kinds multi-select (`photo` / `video` / `text-only` / `quote`)
 */
export function filterWaterfallItems(
  items: readonly WaterfallItem[],
  filter: Partial<WaterfallFilterState>
): WaterfallItem[] {
  const tokens = (filter.query ?? '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 0);

  const sourceSet = Array.isArray(filter.sources) ? new Set(filter.sources) : null;
  const labelNeedles = Array.isArray(filter.labels)
    ? filter.labels.map((l) => l.trim().toLowerCase()).filter((l) => l.length > 0)
    : [];
  const labelMode: WaterfallLabelMatchMode = filter.labelMatchMode ?? 'or';
  const taskSet =
    Array.isArray(filter.taskStatuses) && filter.taskStatuses.length > 0
      ? new Set(filter.taskStatuses)
      : null;
  const prioritySet =
    Array.isArray(filter.priorities) && filter.priorities.length > 0
      ? new Set(filter.priorities)
      : null;
  const symbolSet =
    Array.isArray(filter.symbolMarkers) && filter.symbolMarkers.length > 0
      ? new Set(filter.symbolMarkers)
      : null;
  const mediaSet =
    Array.isArray(filter.mediaKinds) && filter.mediaKinds.length > 0
      ? new Set(filter.mediaKinds)
      : null;

  return items.filter((item) => {
    if (sourceSet !== null && !sourceSet.has(item.source)) {
      return false;
    }

    if (tokens.length > 0) {
      for (const token of tokens) {
        if (!item.searchText.includes(token)) {
          return false;
        }
      }
    }

    if (labelNeedles.length > 0) {
      const itemLabelsLower = new Set(item.labels.map((l) => l.toLowerCase()));
      if (labelMode === 'and') {
        if (!labelNeedles.every((needle) => itemLabelsLower.has(needle))) {
          return false;
        }
      } else {
        if (!labelNeedles.some((needle) => itemLabelsLower.has(needle))) {
          return false;
        }
      }
    }

    if (taskSet !== null && !taskSet.has(item.taskStatus)) {
      return false;
    }

    if (prioritySet !== null && !prioritySet.has(item.priority)) {
      return false;
    }

    if (symbolSet !== null) {
      if (!item.symbolMarkers.some((m) => symbolSet.has(m))) {
        return false;
      }
    }

    if (mediaSet !== null) {
      if (!item.mediaKinds.some((k) => mediaSet.has(k))) {
        return false;
      }
    }

    return true;
  });
}

function compareNullableTimestamp(
  a: number | null,
  b: number | null,
  dir: WaterfallSortDirection
): number {
  if (a === null && b === null) return 0;
  // Missing timestamps ALWAYS sink to the bottom regardless of asc/desc
  if (a === null) return 1;
  if (b === null) return -1;
  if (a === b) return 0;
  return dir === 'asc' ? a - b : b - a;
}

/**
 * Sorts waterfall items across 6 dimensions with stable `canvasOrder` tie-breaking.
 * Items missing timestamps or priorities always sink to the bottom regardless of direction.
 */
export function sortWaterfallItems(
  items: readonly WaterfallItem[],
  sortBy: WaterfallSortField = 'publishedAt',
  sortDir: WaterfallSortDirection = 'desc'
): WaterfallItem[] {
  const copy = [...items];

  copy.sort((a, b) => {
    let diff = 0;

    switch (sortBy) {
      case 'publishedAt': {
        diff = compareNullableTimestamp(a.publishedAtMs, b.publishedAtMs, sortDir);
        break;
      }
      case 'collectedAt': {
        diff = compareNullableTimestamp(a.collectedAtMs, b.collectedAtMs, sortDir);
        break;
      }
      case 'priority': {
        const aUnset = a.priority >= NO_PRIORITY_VALUE;
        const bUnset = b.priority >= NO_PRIORITY_VALUE;
        if (aUnset && bUnset) {
          diff = 0;
        } else if (aUnset) {
          diff = 1;
        } else if (bUnset) {
          diff = -1;
        } else {
          diff = sortDir === 'asc' ? a.priority - b.priority : b.priority - a.priority;
        }
        break;
      }
      case 'taskStatus': {
        const aNone = a.taskStatus === 'none';
        const bNone = b.taskStatus === 'none';
        if (aNone && bNone) {
          diff = 0;
        } else if (aNone) {
          diff = 1;
        } else if (bNone) {
          diff = -1;
        } else {
          diff = sortDir === 'asc' ? a.taskWeight - b.taskWeight : b.taskWeight - a.taskWeight;
        }
        break;
      }
      case 'engagement': {
        const likeDiff = sortDir === 'asc' ? a.likes - b.likes : b.likes - a.likes;
        if (likeDiff !== 0) {
          diff = likeDiff;
        } else {
          diff = sortDir === 'asc' ? a.views - b.views : b.views - a.views;
        }
        break;
      }
      case 'canvasOrder': {
        diff = sortDir === 'asc' ? a.canvasOrder - b.canvasOrder : b.canvasOrder - a.canvasOrder;
        break;
      }
    }

    if (diff !== 0) return diff;
    return a.canvasOrder - b.canvasOrder;
  });

  return copy;
}
