import { getActiveLocale, normalizeLocalePreference, type ResolvedLocale } from '../i18n/core';
import { EN_MESSAGES, t, type TranslationKey } from '../i18n/messages';
import { sanitizeCustomLanguagePacks } from '../i18n/packSchema';
import { DEFAULT_FONT_PREFERENCE, normalizeFontPreference } from './fonts';
import { sanitizeCustomThemes } from './themes';
import type {
  AgentProfile,
  GlobalSettings,
  LinkAttachment,
  LinkDisplayMode,
  LinkMediaType,
  ThumbnailSize,
  TweetCardWidth,
  WorkbookLinkSettings,
} from './types';

export const TWEET_CARD_WIDTH_PX: Record<TweetCardWidth, number> = {
  sm: 296,
  md: 352,
  lg: 428,
};

export const THUMBNAIL_DIMENSIONS: Record<ThumbnailSize, { width: number; height: number }> = {
  xs: { width: 64, height: 36 },
  sm: { width: 164, height: 92 },
  md: { width: 224, height: 126 },
  lg: { width: 288, height: 162 },
};

export const LINK_DISPLAY_MODE_LABELS: Record<LinkDisplayMode, { label: string; shortLabel: string; description: string }> = {
  both: {
    label: '縮圖＋標題',
    shortLabel: '縮圖＋標題',
    description: '同時顯示影片縮圖／網頁封面與自動抓取的標題',
  },
  'title-only': {
    label: '僅顯示標題',
    shortLabel: '僅標題',
    description: '精簡顯示網頁／影片標題與網站圖示，節省畫布空間',
  },
  'thumbnail-only': {
    label: '僅顯示縮圖',
    shortLabel: '僅縮圖',
    description: '純視覺縮圖卡片，滑鼠懸停可檢視完整標題與連結',
  },
  'url-raw': {
    label: '原始網址',
    shortLabel: '原網址',
    description: '保留原始貼上的 URL 文字並維持可點擊狀態',
  },
};

const LINK_DISPLAY_MODE_KEYS: Record<
  LinkDisplayMode,
  { label: TranslationKey; shortLabel: TranslationKey; description: TranslationKey }
> = {
  both: {
    label: 'linkMode.both.label',
    shortLabel: 'linkMode.both.short',
    description: 'linkMode.both.desc',
  },
  'title-only': {
    label: 'linkMode.title-only.label',
    shortLabel: 'linkMode.title-only.short',
    description: 'linkMode.title-only.desc',
  },
  'thumbnail-only': {
    label: 'linkMode.thumbnail-only.label',
    shortLabel: 'linkMode.thumbnail-only.short',
    description: 'linkMode.thumbnail-only.desc',
  },
  'url-raw': {
    label: 'linkMode.url-raw.label',
    shortLabel: 'linkMode.url-raw.short',
    description: 'linkMode.url-raw.desc',
  },
};

export function getLinkDisplayModeMeta(
  mode: LinkDisplayMode,
  locale: ResolvedLocale = getActiveLocale()
): { label: string; shortLabel: string; description: string } {
  const keys = LINK_DISPLAY_MODE_KEYS[mode] ?? LINK_DISPLAY_MODE_KEYS.both;
  return {
    label: t(keys.label, undefined, locale),
    shortLabel: t(keys.shortLabel, undefined, locale),
    description: t(keys.description, undefined, locale),
  };
}

const BUILTIN_AGENT_PROFILE_KEYS: Record<
  string,
  { name: TranslationKey; desc: TranslationKey }
> = {
  'cli-codex': { name: 'agentProfile.cli-codex.name', desc: 'agentProfile.cli-codex.desc' },
  'cli-opencode': { name: 'agentProfile.cli-opencode.name', desc: 'agentProfile.cli-opencode.desc' },
  'cli-claude': { name: 'agentProfile.cli-claude.name', desc: 'agentProfile.cli-claude.desc' },
  'cli-gemini': { name: 'agentProfile.cli-gemini.name', desc: 'agentProfile.cli-gemini.desc' },
  'cli-hermes': { name: 'agentProfile.cli-hermes.name', desc: 'agentProfile.cli-hermes.desc' },
  'cli-kimi': { name: 'agentProfile.cli-kimi.name', desc: 'agentProfile.cli-kimi.desc' },
  'cli-grok': { name: 'agentProfile.cli-grok.name', desc: 'agentProfile.cli-grok.desc' },
  'cli-agy': { name: 'agentProfile.cli-agy.name', desc: 'agentProfile.cli-agy.desc' },
  'cli-dsh': { name: 'agentProfile.cli-dsh.name', desc: 'agentProfile.cli-dsh.desc' },
  'cli-workbuddy': {
    name: 'agentProfile.cli-workbuddy.name',
    desc: 'agentProfile.cli-workbuddy.desc',
  },
  'http-custom': { name: 'agentProfile.http-custom.name', desc: 'agentProfile.http-custom.desc' },
  'http-deepseek': {
    name: 'agentProfile.http-deepseek.name',
    desc: 'agentProfile.http-deepseek.desc',
  },
  'http-doubao': { name: 'agentProfile.http-doubao.name', desc: 'agentProfile.http-doubao.desc' },
  'gui-handoff': { name: 'agentProfile.gui-handoff.name', desc: 'agentProfile.gui-handoff.desc' },
};

export function getAgentProfileDisplayName(
  profile: Pick<AgentProfile, 'id' | 'name'>,
  locale: ResolvedLocale = getActiveLocale()
): string {
  const keys = BUILTIN_AGENT_PROFILE_KEYS[profile.id];
  if (!keys) return profile.name;
  const trimmed = profile.name.trim();
  const zhDefault = t(keys.name, undefined, 'zh-TW');
  const zhCnDefault = t(keys.name, undefined, 'zh-CN');
  const enDefault = t(keys.name, undefined, 'en');
  if (!trimmed || trimmed === zhDefault || trimmed === zhCnDefault || trimmed === enDefault) {
    return t(keys.name, undefined, locale);
  }
  return profile.name;
}

export function getAgentProfileDescription(
  profile: Pick<AgentProfile, 'id' | 'description'>,
  locale: ResolvedLocale = getActiveLocale()
): string {
  const keys = BUILTIN_AGENT_PROFILE_KEYS[profile.id];
  if (!keys) return profile.description ?? '';
  const trimmed = (profile.description ?? '').trim();
  const zhDefault = t(keys.desc, undefined, 'zh-TW');
  const zhCnDefault = t(keys.desc, undefined, 'zh-CN');
  const enDefault = t(keys.desc, undefined, 'en');
  const defMatch = DEFAULT_AGENT_PROFILES.find((p) => p.id === profile.id)?.description?.trim();
  if (
    !trimmed ||
    trimmed === zhDefault ||
    trimmed === zhCnDefault ||
    trimmed === enDefault ||
    (defMatch && trimmed === defMatch)
  ) {
    return t(keys.desc, undefined, locale);
  }
  return profile.description ?? '';
}

const VIDEO_HOST_PATTERNS = [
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

const TWEET_HOSTS = new Set([
  'x.com',
  'twitter.com',
  'fxtwitter.com',
  'vxtwitter.com',
  'fixupx.com',
  'fixvx.com',
]);

const META_SOCIAL_HOSTS = new Set([
  'instagram.com',
  'instagr.am',
  'facebook.com',
  'fb.com',
  'fb.watch',
  'threads.net',
  'threads.com',
]);

function normalizeSocialHost(hostname: string): string {
  return hostname
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/^m\./, '')
    .replace(/^mbasic\./, '')
    .replace(/^mobile\./, '')
    .replace(/^web\./, '')
    .replace(/^touch\./, '');
}

/**
 * 辨識 Instagram / Facebook / Threads 等以視覺封面為主的社群連結（不含 l.facebook.com 外連跳轉頁）。
 */
export function isMetaSocialPreviewUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    const rawHost = parsed.hostname.toLowerCase();
    if (rawHost === 'l.facebook.com' || rawHost === 'lm.facebook.com') return false;
    return META_SOCIAL_HOSTS.has(normalizeSocialHost(rawHost));
  } catch {
    return false;
  }
}

function isMetaVideoOrReelUrl(parsed: URL): boolean {
  const rawHost = parsed.hostname.toLowerCase();
  if (rawHost === 'l.facebook.com' || rawHost === 'lm.facebook.com') return false;
  const host = normalizeSocialHost(rawHost);
  const path = parsed.pathname.toLowerCase();

  if (host === 'fb.watch') return true;
  if (host === 'instagram.com' || host === 'instagr.am') {
    return /^\/(?:[^/]+\/)?(?:reel|reels|tv)\/[^/]+/i.test(path) || /^\/share\/reel\/[^/]+/i.test(path);
  }
  if (host === 'facebook.com' || host === 'fb.com') {
    return (
      /^\/(?:[^/]+\/)?(?:reel|reels|videos)\/[^/]+/i.test(path) ||
      /^\/watch(?:\/|$)/i.test(path) ||
      /^\/video\.php$/i.test(path) ||
      /^\/share\/[rv]\/[^/]+/i.test(path)
    );
  }
  return false;
}

/**
 * 辨識 X / Twitter 推文網址並擷取推文 ID 與作者 handle。
 * 支援 x.com / twitter.com / mobile.x.com / fxtwitter.com / vxtwitter.com 與 /i/web/status/<id>。
 */
export function extractTweetUrlInfo(rawUrl: string): { handle: string; tweetId: string } | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname
      .replace(/^www\./, '')
      .replace(/^mobile\./, '')
      .replace(/^m\./, '')
      .toLowerCase();
    if (!TWEET_HOSTS.has(host)) return null;

    const match = parsed.pathname.match(
      /^\/(?:i\/web|([A-Za-z0-9_]{1,30}))\/status(?:es)?\/(\d{5,25})/i
    );
    if (!match) {
      const iStatusMatch = parsed.pathname.match(/^\/i\/status(?:es)?\/(\d{5,25})/i);
      if (iStatusMatch) {
        return { handle: 'i', tweetId: iStatusMatch[1] };
      }
      return null;
    }
    return {
      handle: match[1] || 'i',
      tweetId: match[2],
    };
  } catch {
    return null;
  }
}

export function resolveLinkDisplayMode(
  link: Pick<LinkAttachment, 'mediaType' | 'displayModeOverride'> & { url?: string },
  workbookSettings: WorkbookLinkSettings,
  globalSettings: GlobalSettings
): LinkDisplayMode {
  // 1. 單一節點覆寫優先
  if (link.displayModeOverride && link.displayModeOverride !== 'inherit') {
    return link.displayModeOverride;
  }
  // 2. 單一檔案設定優先於全局設定
  if (workbookSettings.displayMode !== 'inherit') {
    return workbookSettings.displayMode;
  }
  // 3. X / Twitter 推文連結預設直接以完整嵌入推文卡片呈現（不受一般網頁僅標題規則壓縮）
  if (link.mediaType === 'tweet') {
    return 'both';
  }
  // 4. 全局設定（支援區分影片／社群視覺卡片與一般網頁）
  if (globalSettings.separateMediaLinkRules) {
    return link.mediaType === 'video' || isMetaSocialPreviewUrl(link.url)
      ? globalSettings.videoLinkDisplayMode
      : globalSettings.webpageLinkDisplayMode;
  }
  return globalSettings.defaultLinkDisplayMode;
}

export function resolveThumbnailSize(
  workbookSettings: WorkbookLinkSettings,
  globalSettings: GlobalSettings
): ThumbnailSize {
  if (workbookSettings.thumbnailSize !== 'inherit') {
    return workbookSettings.thumbnailSize;
  }
  return globalSettings.defaultThumbnailSize;
}

export function isValidHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  try {
    const u = new URL(trimmed);
    return (u.protocol === 'http:' || u.protocol === 'https:') && Boolean(u.hostname);
  } catch {
    return false;
  }
}

/**
 * 若剪貼簿內容為單一或多行純網址，回傳網址陣列；否則回傳 null。
 */
export function extractUrlsFromPaste(text: string): string[] | null {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) return null;
  if (lines.every((line) => isValidHttpUrl(line))) {
    return lines;
  }
  return null;
}

export function detectPreliminaryMediaType(rawUrl: string): LinkMediaType {
  if (extractTweetUrlInfo(rawUrl)) return 'tweet';
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./, '').replace(/^m\./, '').toLowerCase();
    if (VIDEO_HOST_PATTERNS.some((domain) => host === domain || host.endsWith(`.${domain}`))) {
      return 'video';
    }
    if (isMetaVideoOrReelUrl(parsed)) {
      return 'video';
    }
    if (/\.(mp4|webm|mov|m3u8)(\?|$)/i.test(parsed.pathname)) {
      return 'video';
    }
  } catch {
    // ignore
  }
  return 'webpage';
}

export function formatUrlFallbackTitle(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./, '');
    const path = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
    const combined = `${host}${path}`;
    return combined.length > 48 ? `${combined.slice(0, 45)}…` : combined;
  } catch {
    return rawUrl;
  }
}

export const DEFAULT_AGENT_PROFILES: AgentProfile[] = [
  {
    id: 'cli-codex',
    name: 'Codex CLI',
    kind: 'cli',
    description: '透過本機 codex exec 非互動模式執行，沿用本機登入額度',
    command: 'codex',
    args: ['exec', '-'],
    passPromptViaStdin: true,
    recommendedChannel: 'cli',
  },
  {
    id: 'cli-opencode',
    name: 'OpenCode CLI',
    kind: 'cli',
    description: '透過本機 opencode run 執行推理與分支展開',
    command: 'opencode',
    args: ['run', '{{prompt}}'],
    passPromptViaStdin: false,
    recommendedChannel: 'cli',
  },
  {
    id: 'cli-claude',
    name: 'Claude Code CLI',
    kind: 'cli',
    description: '呼叫本機 claude -p 非互動模式',
    command: 'claude',
    args: ['-p', '{{prompt}}'],
    passPromptViaStdin: false,
    recommendedChannel: 'cli',
  },
  {
    id: 'cli-gemini',
    name: 'Gemini CLI',
    kind: 'cli',
    description: '呼叫本機 gemini -p 非互動模式',
    command: 'gemini',
    args: ['-p', '{{prompt}}'],
    passPromptViaStdin: false,
    recommendedChannel: 'cli',
  },
  {
    id: 'cli-hermes',
    name: 'Hermes Agent CLI',
    kind: 'cli',
    description: '呼叫本機 hermes chat -q -Q 安靜非互動模式',
    command: 'hermes',
    args: ['chat', '-q', '{{prompt}}', '-Q'],
    passPromptViaStdin: false,
    recommendedChannel: 'cli',
  },
  {
    id: 'cli-agy',
    name: 'Antigravity',
    kind: 'cli',
    description: '支援 agy CLI，亦最推薦使用「MCP 反向接入」直接讓 Antigravity 編輯畫布',
    command: 'agy',
    args: ['-p', '{{prompt}}'],
    passPromptViaStdin: false,
    recommendedChannel: 'mcp',
  },
  {
    id: 'cli-dsh',
    name: 'DSH (DeepSeek Harness)',
    kind: 'cli',
    description: '支援本機 CLI 或透過「MCP 反向接入」直接讀寫心智圖',
    command: 'dsh',
    args: ['-p', '{{prompt}}'],
    passPromptViaStdin: false,
    recommendedChannel: 'mcp',
  },
  {
    id: 'cli-workbuddy',
    name: '騰訊 WorkBuddy',
    kind: 'cli',
    description: '桌面版建議使用「MCP 反向接入」或「GUI 協作交接」（勿填桌面 GUI .exe）',
    command: 'workbuddy',
    args: ['-p', '{{prompt}}'],
    passPromptViaStdin: false,
    recommendedChannel: 'mcp',
  },
  {
    id: 'http-custom',
    name: '自訂 OpenAI 相容端點',
    kind: 'http-openai',
    description: '連接 OpenCode Server、OneAPI、DeepSeek API 或任意本地代理',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    apiKey: '',
  },
  {
    id: 'http-doubao',
    name: '豆包（火山方舟 Ark API）',
    kind: 'http-openai',
    description: '連接火山引擎豆包 OpenAI 相容端點（請填入 Endpoint ID 與 API Key）',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    model: 'doubao-1-5-pro-32k-250115',
    apiKey: '',
  },
  {
    id: 'gui-handoff',
    name: 'GUI 協作交接（任意 AI 對話視窗）',
    kind: 'gui-handoff',
    description: '一鍵複製帶上下文與 Markdown 格式規範的任務包，貼回回覆即時預覽長分支',
  },
];

export const DEFAULT_GLOBAL_SETTINGS: GlobalSettings = {
  schemaVersion: 2,
  locale: 'auto',
  customLanguagePacks: [],
  uiMode: 'light',
  autoFetchLinkOnPaste: true,
  defaultLinkDisplayMode: 'both',
  separateMediaLinkRules: true,
  videoLinkDisplayMode: 'both',
  webpageLinkDisplayMode: 'title-only',
  defaultThumbnailSize: 'md',
  imagePasteBehavior: 'child',
  defaultCanvasLeftDrag: 'select',
  snapToGrid: true,
  gridSize: 24,
  activeAgentProfileId: 'gui-handoff',
  agentProfiles: DEFAULT_AGENT_PROFILES,
  customThemes: [],
  collabUserName: '',
  collabUserColor: '#4F46E5',
  inkSavedColors: [
    '#EF4444',
    '#F59E0B',
    '#10B981',
    '#2563EB',
    '#8B5CF6',
    '#EC4899',
    '#1E293B',
    '#F8FAFC',
  ],
  enableFloatingSearchBar: false,
  syncUiChromeWithTheme: true,
  lockedUiThemeId: 'rainbow-light',
  customKeybindings: {},
  fontPreference: DEFAULT_FONT_PREFERENCE,
  fontCustomFamilyName: '',
};

/**
 * 智慧合併舊版設定與最新預設值，確保後續程式升級不會遺失既有設定也不缺新欄位。
 */
export function mergeGlobalSettings(saved?: Partial<GlobalSettings> | null): GlobalSettings {
  if (!saved || typeof saved !== 'object') {
    return {
      ...DEFAULT_GLOBAL_SETTINGS,
      agentProfiles: DEFAULT_AGENT_PROFILES.map((p) => ({ ...p })),
      customThemes: [],
    };
  }

  // Merge user-customized profiles with any newly introduced built-in profiles
  const savedProfiles = Array.isArray(saved.agentProfiles) ? saved.agentProfiles : [];
  const mergedProfiles: AgentProfile[] = [];
  const seenIds = new Set<string>();

  for (const sp of savedProfiles) {
    if (sp && typeof sp.id === 'string' && typeof sp.name === 'string') {
      seenIds.add(sp.id);
      mergedProfiles.push(sp);
    }
  }
  for (const def of DEFAULT_AGENT_PROFILES) {
    if (!seenIds.has(def.id)) {
      mergedProfiles.push({ ...def });
    }
  }

  const customThemes = sanitizeCustomThemes(saved.customThemes);
  const customLanguagePacks = sanitizeCustomLanguagePacks(saved.customLanguagePacks, EN_MESSAGES);
  const inkSavedColors = Array.isArray(saved.inkSavedColors)
    ? saved.inkSavedColors
        .filter((c): c is string => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c.trim()))
        .map((c) => c.trim().toUpperCase())
        .slice(0, 24)
    : DEFAULT_GLOBAL_SETTINGS.inkSavedColors;

  const rawKeybindings =
    saved.customKeybindings && typeof saved.customKeybindings === 'object'
      ? Object.fromEntries(
          Object.entries(saved.customKeybindings).filter(
            ([k, v]) => typeof k === 'string' && typeof v === 'string' && k.trim() && v.trim()
          )
        )
      : {};

  return {
    ...DEFAULT_GLOBAL_SETTINGS,
    ...saved,
    schemaVersion: 2,
    locale: normalizeLocalePreference(saved.locale),
    customLanguagePacks,
    agentProfiles: mergedProfiles,
    customThemes,
    inkSavedColors,
    enableFloatingSearchBar:
      typeof saved.enableFloatingSearchBar === 'boolean'
        ? saved.enableFloatingSearchBar
        : DEFAULT_GLOBAL_SETTINGS.enableFloatingSearchBar,
    syncUiChromeWithTheme:
      typeof saved.syncUiChromeWithTheme === 'boolean'
        ? saved.syncUiChromeWithTheme
        : DEFAULT_GLOBAL_SETTINGS.syncUiChromeWithTheme,
    lockedUiThemeId:
      typeof saved.lockedUiThemeId === 'string' && saved.lockedUiThemeId.trim()
        ? saved.lockedUiThemeId.trim()
        : DEFAULT_GLOBAL_SETTINGS.lockedUiThemeId,
    customKeybindings: rawKeybindings,
    fontPreference: normalizeFontPreference(saved.fontPreference),
    fontCustomFamilyName:
      typeof saved.fontCustomFamilyName === 'string'
        ? saved.fontCustomFamilyName.trim().slice(0, 120)
        : '',
    activeAgentProfileId:
      saved.activeAgentProfileId && mergedProfiles.some((p) => p.id === saved.activeAgentProfileId)
        ? saved.activeAgentProfileId
        : DEFAULT_GLOBAL_SETTINGS.activeAgentProfileId,
  };
}
