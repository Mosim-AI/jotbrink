import type { JotbrinkLanguagePack } from '../i18n/packSchema';

export type StructureType =
  | 'mind-map'
  | 'logic-right'
  | 'logic-left'
  | 'tree-chart'
  | 'tree-table';

export type LogicLineStyle = 'elbow' | 'curve';

export type PluginViewMode = `plugin:${string}`;

export type ViewMode = 'canvas' | 'outliner' | PluginViewMode;

export type SecondaryViewKind =
  | 'mind-map'
  | 'logic-right'
  | 'logic-left'
  | 'tree-chart'
  | 'tree-table'
  | 'outliner'
  | PluginViewMode;

export type LinkDisplayMode = 'both' | 'title-only' | 'thumbnail-only' | 'url-raw';

export type ThumbnailSize = 'xs' | 'sm' | 'md' | 'lg';

export type TopicShape = 'default' | 'rounded' | 'pill' | 'rect' | 'underline';

export type TaskStatus = 'none' | 'todo' | 'in-progress' | 'done';

export interface TopicStyleOverride {
  bgColor?: string;
  textColor?: string;
  borderColor?: string;
  bold?: boolean;
  italic?: boolean;
  shape?: TopicShape;
}

export interface TopicImageAttachment {
  dataUrl: string;
  /** 節點內預設顯示寬度（px，可於檢查器微調） */
  width?: number;
  height?: number;
  /** 原始壓縮後像素尺寸（供燈箱與比例計算） */
  naturalWidth?: number;
  naturalHeight?: number;
  mimeType?: string;
  name?: string;
}

export interface TopicCallout {
  text: string;
  bgColor?: string;
  textColor?: string;
}

export interface BoundaryItem {
  id: string;
  /** 被外框框住的根主題 ID（自動涵蓋其完整展開子樹） */
  topicId: string;
  title?: string;
  strokeColor?: string;
  fillColor?: string;
  dashed?: boolean;
}

export interface SummaryItem {
  id: string;
  /** 所屬父節點 ID */
  parentTopicId: string;
  /** 涵蓋 parentTopic.childrenIds 的起始與結束索引 [start, end]（含頭尾） */
  range: [number, number];
  /** 概要文字（或指向概要內容） */
  title: string;
  color?: string;
}

export interface ControlPointOffset {
  dx: number;
  dy: number;
}

export type StrokeToolKind = 'pen' | 'highlighter' | 'line' | 'circle' | 'rect';

export type InkArrowMode = 'none' | 'end' | 'both';

export interface StrokePoint {
  x: number;
  y: number;
}

export interface StrokeItem {
  id: string;
  tool: StrokeToolKind;
  color: string;
  /** 世界座標筆跡粗細（px） */
  width: number;
  /** 筆跡透明度（0.05 ~ 1） */
  opacity: number;
  /** 世界座標採樣點陣列（自由筆跡為多點，直線／圓圈／方格為 [起點, 終點]） */
  points: StrokePoint[];
  /** 是否虛線模式 */
  dashed?: boolean;
  /** 箭頭模式（自由畫筆與直線適用） */
  arrowMode?: InkArrowMode;
  /** 圓圈／方格可選淡填底透明度（0 或 undefined 表示鏤空線框） */
  fillOpacity?: number;
  authorName?: string;
  authorColor?: string;
  createdAt: number;
}

export interface InkLayerItem {
  id: string;
  name?: string;
  /** 預留欄位：後續階段支援將多選塗鴉圖層組成群組 */
  groupId?: string;
  /** 圖層相對於原始繪製座標之位移量（px） */
  x: number;
  y: number;
  /** 繞圖層中心自由旋轉角度（度數 deg） */
  rotation: number;
  /** 旋轉錨定中心（首次旋轉時固定，確保後續補畫／擦除不偏移既有旋轉筆跡） */
  pivot?: { cx: number; cy: number };
  visible?: boolean;
  locked?: boolean;
  strokes: StrokeItem[];
  createdAt: number;
  updatedAt: number;
}

export interface PeerPresence {
  clientId: string;
  name: string;
  color: string;
  workbookId: string;
  sheetId: string;
  worldX: number | null;
  worldY: number | null;
  selectedTopicId: string | null;
  editingTopicId: string | null;
  drawingTool?: StrokeToolKind | null;
  lastActiveAt: number;
  lastCursorMoveAt: number;
}

export interface LiveStrokeDraft {
  strokeId: string;
  clientId: string;
  authorName: string;
  authorColor: string;
  workbookId: string;
  sheetId: string;
  tool: StrokeToolKind;
  color: string;
  width: number;
  opacity: number;
  points: StrokePoint[];
  dashed?: boolean;
  arrowMode?: InkArrowMode;
  fillOpacity?: number;
  updatedAt: number;
}

export interface AgentActivityPulse {
  id: string;
  agentName: string;
  workbookId: string;
  sheetId?: string;
  topicId?: string | null;
  actionLabel: string;
  color: string;
  timestamp: number;
  expiresAt: number;
}

export type RelationshipAnchorSide = 'top' | 'bottom' | 'left' | 'right';

export interface RelationshipItem {
  id: string;
  sourceTopicId: string;
  targetTopicId: string;
  title?: string;
  /** 是否在關聯文字外圍顯示外框（預設 false，僅顯示純文字） */
  showBorder?: boolean;
  color?: string;
  dashed?: boolean;
  /** 箭頭模式：'end' 單向箭頭（預設）、'both' 雙向箭頭、'none' 無箭頭 */
  arrowMode?: 'end' | 'both' | 'none';
  /** 三次貝茲曲線控制點 1（相對起點錨點偏移量，節點移動仍保持自然弧度） */
  cp1Offset?: ControlPointOffset;
  /** 三次貝茲曲線控制點 2（相對終點錨點偏移量） */
  cp2Offset?: ControlPointOffset;
  /** MindNode 動態吸附起點側邊（未指定時依曲線／目標方向自動計算） */
  sourceAnchor?: RelationshipAnchorSide;
  /** MindNode 動態吸附終點側邊（未指定時依曲線／起點方向自動計算） */
  targetAnchor?: RelationshipAnchorSide;
}

export type AgentProfileKind = 'cli' | 'http-openai' | 'gui-handoff';

export interface AgentProfile {
  id: string;
  name: string;
  kind: AgentProfileKind;
  description?: string;
  /** CLI 模式：執行檔或指令名稱（如 codex / opencode / dsh / claude / gemini / hermes / workbuddy / agy） */
  command?: string;
  /** CLI 模式：參數陣列，支援 {{prompt}} 佔位符；若未包含則由 stdin 傳入 prompt */
  args?: string[];
  /** CLI 模式：是否由 stdin 傳入 prompt */
  passPromptViaStdin?: boolean;
  /** HTTP OpenAI 相容模式：API Base URL（例如火山方舟豆包 https://ark.cn-beijing.volces.com/api/v3） */
  baseUrl?: string;
  /** HTTP 模式：Model 或 Endpoint ID */
  model?: string;
  /** HTTP 模式：API Key（儲存於獨立本機設定檔 ~/.jotbrink/settings.json） */
  apiKey?: string;
  /** 自訂系統提示詞補充 */
  systemPrompt?: string;
  /** 建議優先接入方式（避免誤把純 GUI 桌面版 .exe 填進 CLI） */
  recommendedChannel?: 'cli' | 'mcp' | 'gui';
  /** 自動掃描偵測到的 CLI 版本號（僅供顯示） */
  detectedVersion?: string;
}

export interface MindMapTheme {
  id: string;
  name: string;
  isDark: boolean;
  canvasBg: string;
  canvasDotColor: string;
  rootBg: string;
  rootText: string;
  rootBorder: string;
  branchColors: string[];
  nodeBg: string;
  nodeText: string;
  nodeSubText: string;
  nodeBorder: string;
  selectionRing: string;
  /** Phase 15: 全介面外圍強調主色（工具列按鈕／選中態／核取框，預設跟隨 selectionRing） */
  uiAccent?: string;
  /** Phase 15: 全介面外殼面板底色（工具列／側邊欄／檢查器／彈窗） */
  uiSurface?: string;
  /** Phase 15: 全介面灰階色溫基底（決定 slate-* 邊框與次要底色的冷暖色相） */
  uiSurfaceTint?: string;
  /** Phase 10: 自訂色票主題標記（內建主題為 undefined / false） */
  isCustom?: boolean;
  /** Phase 10: 產生此主題時的原始色票陣列（供再次微調或切換淺／深基底） */
  sourcePalette?: string[];
  createdAt?: number;
  updatedAt?: number;
}

export type CustomFontFormat = 'woff2' | 'woff' | 'ttf' | 'otf';

export interface CustomFontRecord {
  id: string;
  name: string;
  family: string;
  filename: string;
  format: CustomFontFormat;
  sizeBytes: number;
  uploadedAt: number;
  url: string;
}

export interface GlobalSettings {
  schemaVersion?: number;
  /** v1.2.1: UI language preference ('auto' detects browser locale: zh-TW/HK/Hant -> zh-TW, zh-CN/Hans -> zh-CN, custom pack match, else en) */
  locale?: 'auto' | 'en' | 'zh-TW' | 'zh-CN' | (string & {});
  /** v1.2.1: User-imported custom JSON Language Packs (persisted in ~/.jotbrink/settings.json) */
  customLanguagePacks?: JotbrinkLanguagePack[];
  uiMode: 'light' | 'dark';
  autoFetchLinkOnPaste: boolean;
  /** 全局統一顯示模式（當 separateMediaLinkRules 為 false 時生效） */
  defaultLinkDisplayMode: LinkDisplayMode;
  /** 是否針對「影片連結」與「一般網頁」套用不同預設顯示規則 */
  separateMediaLinkRules: boolean;
  /** 影片連結全局預設（使用者偏好預設：縮圖＋標題） */
  videoLinkDisplayMode: LinkDisplayMode;
  /** 一般網頁全局預設（預設：僅標題） */
  webpageLinkDisplayMode: LinkDisplayMode;
  defaultThumbnailSize: ThumbnailSize;
  /** Ctrl+V 貼上圖片預設行為：'child' 新增為選中節點子節點（預設），'attach' 附掛於選中節點 */
  imagePasteBehavior?: 'child' | 'attach';
  /** 畫布空白處左鍵直接拖曳預設行為：'select' 框選多選（建議預設，右鍵/中鍵/Space 平移），'pan' 平移畫布 */
  defaultCanvasLeftDrag?: 'select' | 'pan';
  /** 自由移動節點／主分支時是否自動吸附背景點狀網格 */
  snapToGrid?: boolean;
  /** 背景網格吸附間距（px，預設 24） */
  gridSize?: number;
  /** 選配 AI Agent 設定清單與預設啟用 ID */
  activeAgentProfileId?: string;
  agentProfiles?: AgentProfile[];
  /** Phase 10: 使用者自訂色票主題（永久存於 ~/.jotbrink/settings.json） */
  customThemes?: MindMapTheme[];
  /** Phase 11: 多人即時協作個人暱稱與代表色（永久存於 ~/.jotbrink/settings.json） */
  collabUserName?: string;
  collabUserColor?: string;
  /** Phase 11.1: PureRef 風格畫筆記錄顏色色票槽（永久存於 ~/.jotbrink/settings.json） */
  inkSavedColors?: string[];
  /** Phase 11.1: 是否啟用頂端 Ctrl+F 浮動搜尋條（預設 false 改由左側綱要側邊欄承擔） */
  enableFloatingSearchBar?: boolean;
  /** Phase 15 (選項 1): 外圍 UI 介面配色是否跟隨目前畫布主題自動連動（預設 true） */
  syncUiChromeWithTheme?: boolean;
  /** Phase 15: 當 syncUiChromeWithTheme 為 false 時鎖定使用的外圍介面主題 ID */
  lockedUiThemeId?: string;
  /** Phase 15: 使用者自訂快捷鍵覆寫表（僅儲存有異動的 actionId -> combo 字串） */
  customKeybindings?: Record<string, string>;
  /** Wave 3 F3: 全局字體偏好（'preset:<id>' | 'system:<family>' | 'custom:<id>'） */
  fontPreference?: string;
  /** Wave 3 F3: 自訂／系統字體的 CSS family 顯示名稱快取（避免載入延遲閃爍） */
  fontCustomFamilyName?: string;
}

export interface WorkbookLinkSettings {
  /** 'inherit' 代表跟隨全局設定；其他值代表此檔案獨立指定顯示模式 */
  displayMode: 'inherit' | LinkDisplayMode;
  thumbnailSize: 'inherit' | ThumbnailSize;
}

export type LinkMediaType = 'video' | 'webpage' | 'tweet';

export type TweetCardWidth = 'sm' | 'md' | 'lg';

export interface TweetMediaItem {
  type: 'photo' | 'video' | 'gif';
  url: string;
  dataUrl?: string;
  altText?: string;
  width?: number;
  height?: number;
}

export interface QuotedTweetPreview {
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

export interface TweetEmbedData {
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
  media?: TweetMediaItem[];
  quotedTweet?: QuotedTweetPreview;
  isNoteTweet?: boolean;
  sourceProvider?: 'fxtwitter' | 'vxtwitter' | 'syndication' | 'oembed';
}

export interface LinkAttachment {
  url: string;
  mediaType: LinkMediaType;
  fetchedTitle?: string;
  siteName?: string;
  faviconDataUrl?: string;
  thumbnailDataUrl?: string;
  duration?: string;
  author?: string;
  /** Phase 16: 原生 X / Twitter 嵌入推文完整快取資料（永久離線隨檔保存） */
  tweet?: TweetEmbedData;
  /** Phase 16: 單一節點推文卡片寬度設定（預設 'md' = 352px） */
  tweetWidth?: TweetCardWidth;
  status: 'loading' | 'ready' | 'error';
  errorMessage?: string;
  fetchedAt?: number;
  /** 單一節點覆寫（預設 'inherit' 跟隨檔案／全局設定） */
  displayModeOverride?: 'inherit' | LinkDisplayMode;
}

export interface TopicNode {
  id: string;
  title: string;
  titleManuallyEdited?: boolean;
  parentId: string | null;
  childrenIds: string[];
  collapsed?: boolean;
  /** 僅心智圖模式第一層主分支使用 */
  side?: 'left' | 'right';
  /** 邏輯圖模式個別主分支／自由主題的獨立展開方向覆寫（不影響心智圖 side） */
  logicSide?: 'left' | 'right';
  /** 心智圖／邏輯圖第一層主分支自由拖曳微調偏移量（相對自動排版基準點） */
  freeOffset?: { dx: number; dy: number };
  link?: LinkAttachment;
  style?: TopicStyleOverride;
  markers?: string[];
  taskStatus?: TaskStatus;
  labels?: string[];
  note?: string;
  image?: TopicImageAttachment;
  callout?: TopicCallout;
  /** Optional node creation epoch (ms) for time-based views such as waterfall plugins. */
  createdAt?: number;
  /** Generic namespaced metadata bag for registered extensions (JSON-serializable). */
  extensions?: Record<string, unknown>;
}

export interface FloatingTopicRef {
  topicId: string;
  x: number;
  y: number;
}

export interface Sheet {
  id: string;
  title: string;
  rootTopicId: string;
  topics: Record<string, TopicNode>;
  floatingTopics?: FloatingTopicRef[];
  boundaries?: BoundaryItem[];
  summaries?: SummaryItem[];
  relationships?: RelationshipItem[];
  /** Phase 11: 世界座標腦暴畫筆塗鴉圖層（舊版扁平陣列，完整向下相容） */
  strokes?: StrokeItem[];
  /** Phase 11.1: PureRef 風格可移動與自由旋轉之獨立塗鴉圖層（預留 groupId 供群組擴充） */
  inkLayers?: InkLayerItem[];
  structure: StructureType;
  /** 邏輯圖連線風格：'elbow' 經典圓角直交折線（預設）、'curve' 單向柔和曲線 */
  logicLineStyle?: LogicLineStyle;
  themeId: string;
  /** 手繪草圖筆觸風格（有機微抖連線與手繪外框） */
  handDrawn?: boolean;
  /** Generic namespaced metadata bag for registered extensions (JSON-serializable). */
  extensions?: Record<string, unknown>;
}

export interface Workbook {
  id: string;
  name: string;
  schemaVersion: 1;
  /** L2 協同同步單調遞增版本號（供多視窗樂觀鎖與 3-Way 合併使用） */
  revision?: number;
  createdAt: number;
  updatedAt: number;
  linkSettings: WorkbookLinkSettings;
  activeSheetId: string;
  sheets: Sheet[];
  /** Generic namespaced metadata bag for registered extensions (JSON-serializable). */
  extensions?: Record<string, unknown>;
}

export interface NodeSize {
  width: number;
  height: number;
}

export interface LayoutNode {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
  side: 'center' | 'left' | 'right';
  branchColorIndex: number;
  parentId: string | null;
  isFloatingRoot?: boolean;
}

export interface LayoutEdge {
  id: string;
  fromId: string;
  toId: string;
  fromDepth: number;
  side: 'left' | 'right';
  branchColorIndex: number;
  kind: 'tapered' | 'bezier' | 'tree-elbow';
  path: string;
}

export interface LayoutResult {
  nodes: Record<string, LayoutNode>;
  nodeList: LayoutNode[];
  edges: LayoutEdge[];
  bounds: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    width: number;
    height: number;
  };
}

export type FilterPreset = 'all' | 'has-link' | 'has-video' | 'has-task' | 'task-todo' | 'has-note';

export interface SearchFilterState {
  open: boolean;
  query: string;
  preset: FilterPreset;
  tagFilter: string | null;
  activeMatchIndex: number;
}
