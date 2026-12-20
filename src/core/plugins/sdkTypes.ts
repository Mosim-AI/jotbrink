/**
 * Jotbrink Plugin SDK v1 — Shared Pure TypeScript Contract.
 *
 * Strictly type-only / zero runtime dependency on React, Zustand, or Node.
 * Both the Jotbrink Host and external/official plugins (e.g. `plugins/waterfall`)
 * can safely `import type` from this module.
 */

import type {
  LinkAttachment,
  MindMapTheme,
  PluginViewMode,
  SecondaryViewKind,
  Sheet,
  TaskStatus,
  TopicImageAttachment,
  TopicNode,
  TweetEmbedData,
  ViewMode,
  Workbook,
} from '../types';
import type {
  JotbrinkPluginManifest,
  PluginApiVersion,
  PluginPermission,
} from './manifest';

export type {
  JotbrinkPluginManifest,
  LinkAttachment,
  MindMapTheme,
  PluginApiVersion,
  PluginPermission,
  PluginViewMode,
  SecondaryViewKind,
  Sheet,
  TaskStatus,
  TopicImageAttachment,
  TopicNode,
  TweetEmbedData,
  ViewMode,
  Workbook,
};

/** Resolved locale code passed from the Jotbrink Host (e.g. 'en', 'zh-TW', 'zh-CN', or custom pack code). */
export type PluginLocale = 'en' | 'zh-TW' | 'zh-CN' | (string & {});

export type PluginLocalizedText = string | ((locale: PluginLocale) => string);

/** Reference to a specific topic node (supports cross-sheet operations when `sheetId` is provided). */
export interface PluginTopicRef {
  sheetId?: string;
  topicId: string;
}

/** Patch payload for updating one or more fields on a topic node. */
export interface PluginTopicPatch {
  title?: string;
  titleManuallyEdited?: boolean;
  /** Replaces the entire label list on the topic. */
  labels?: string[];
  /** Appends labels without removing existing ones (ignored if `labels` is set). */
  addLabels?: string[];
  /** Removes matching labels (ignored if `labels` is set). */
  removeLabels?: string[];
  /** Sets task progress (`'none'` clears the task checkbox). */
  taskStatus?: TaskStatus;
  /** Replaces the entire marker list on the topic. */
  markers?: string[];
  /** Toggles each marker ID in sequence (ignored if `markers` is set). */
  toggleMarkers?: string[];
  /** Convenience priority setter: `1..7` sets `priority-1`..`priority-7`; `null` clears priority. */
  priority?: number | null;
  /** Sets or clears (when empty) the Markdown note content. */
  note?: string;
}

export interface PluginBatchUpdateItem extends PluginTopicRef {
  patch: PluginTopicPatch;
}

/** Read-only snapshot of relevant Jotbrink host state. */
export interface PluginHostStateSnapshot {
  workbook: Workbook;
  activeSheet: Sheet;
  sheets: readonly Sheet[];
  theme: MindMapTheme;
  isDark: boolean;
  locale: PluginLocale;
  selectedTopicId: string | null;
  selectedTopicIds: readonly string[];
  viewMode: ViewMode;
  secondaryViewKind: SecondaryViewKind;
}

/** Context passed into a plugin workspace view's `render` or `mount` entrypoint. */
export interface PluginWorkspaceViewContext {
  hostApi: JotbrinkPluginHostApi;
  workbook: Workbook;
  sheet: Sheet;
  theme: MindMapTheme;
  isDark: boolean;
  locale: PluginLocale;
  pane: 'left' | 'right';
  isSecondaryView: boolean;
  isActivePane: boolean;
  selectedTopicId: string | null;
  selectedTopicIds: readonly string[];
  settings: Readonly<Record<string, unknown>>;
  requestActivatePane: (topicId?: string) => void;
}

export type PluginWorkspaceViewMountHandle =
  | void
  | (() => void)
  | {
      update?: (ctx: PluginWorkspaceViewContext) => void;
      unmount?: () => void;
    };

export interface PluginWorkspaceViewRegistration {
  /** Contribution ID (must match manifest or be unique within the plugin). */
  id: string;
  title: PluginLocalizedText;
  titleI18n?: Record<string, string>;
  /** Lucide icon slug (e.g. `'layout-grid'`) or custom React node. */
  icon?: string;
  order?: number;
  /**
   * React render callback (uses Host's React singleton via `__JOTBRINK_PLUGIN_RUNTIME__`).
   * Return value is a ReactNode (`unknown` here so `sdkTypes.ts` stays zero-React).
   */
  render?: (ctx: PluginWorkspaceViewContext) => unknown;
  /**
   * Imperative DOM mount callback for framework-agnostic (vanilla TS/DOM) plugins.
   * May return a cleanup function or `{ update, unmount }` lifecycle handle.
   */
  mount?: (
    container: HTMLElement,
    ctx: PluginWorkspaceViewContext
  ) => PluginWorkspaceViewMountHandle;
}

export interface PluginCommandRegistration {
  id: string;
  title: PluginLocalizedText;
  titleI18n?: Record<string, string>;
  group?: PluginLocalizedText;
  keywords?: PluginLocalizedText;
  shortcut?: string;
  icon?: string;
  order?: number;
  when?: (state: PluginHostStateSnapshot) => boolean;
  run: (state: PluginHostStateSnapshot) => void | Promise<void>;
}

export interface PluginAddLinkOptions {
  parentTopicId?: string | null;
  sheetId?: string;
}

export interface PluginOpenNoteOptions {
  sheetId?: string;
  pin?: boolean;
}

export interface PluginOpenViewOptions {
  /** `'primary'` replaces the main workspace view; `'secondary'` opens in the right split pane. */
  target?: 'primary' | 'secondary';
}

export interface PluginInstallInfoSnapshot {
  id: string;
  manifest: JotbrinkPluginManifest;
  enabled: boolean;
  sourceType: 'official' | 'github' | 'custom' | 'local';
  sourceRef?: string;
  repository?: string;
  gitRef?: string;
  sha256?: string;
  installedAt: string;
  updatedAt: string;
  config: Record<string, unknown>;
  assetsBaseUrl: string;
  entryUrl: string;
  styleUrls: string[];
  updateAvailable?: boolean;
  latestVersion?: string | null;
}

/**
 * Standard Host API injected into `activate(hostApi)` for every enabled Jotbrink plugin.
 */
export interface JotbrinkPluginHostApi {
  readonly pluginId: string;
  readonly manifest: JotbrinkPluginManifest;
  readonly apiVersion: PluginApiVersion;

  hasPermission(permission: PluginPermission): boolean;

  // ── State Reading & Subscription ──
  getState(): PluginHostStateSnapshot;
  getWorkbook(): Workbook;
  getActiveSheet(): Sheet;
  getSheets(): readonly Sheet[];
  getTheme(): MindMapTheme;
  isDark(): boolean;
  getLocale(): PluginLocale;
  subscribe(listener: (state: PluginHostStateSnapshot) => void): () => void;

  // ── Topic Editing & Batch Mutations (Undo-safe & cross-sheet capable) ──
  updateTopic(target: string | PluginTopicRef, patch: PluginTopicPatch): boolean;
  batchUpdateTopics(targets: ReadonlyArray<string | PluginTopicRef>, patch: PluginTopicPatch): number;
  batchUpdateItems(items: ReadonlyArray<PluginBatchUpdateItem>): number;
  cycleTopicTaskStatus(target: string | PluginTopicRef): TaskStatus | null;
  toggleTopicMarker(target: string | PluginTopicRef, markerId: string): boolean;
  setTopicPriority(target: string | PluginTopicRef, priority: number | null): boolean;
  addTopicLabel(target: string | PluginTopicRef, label: string): boolean;
  removeTopicLabel(target: string | PluginTopicRef, label: string): boolean;
  /** Inserts URL(s) as link topic nodes and triggers metadata/tweet fetch; returns created topic IDs. */
  addLinkTopics(urls: readonly string[], options?: PluginAddLinkOptions): string[];

  // ── Workspace & Canvas Coordination ──
  selectTopic(topicId: string | null, sheetId?: string): void;
  /** Switches to the target sheet (if needed), expands ancestors, selects and centers the node on canvas. */
  focusTopicOnCanvas(topicId: string, sheetId?: string): void;
  /** Opens the independent middle Markdown Note pane targeting this topic without closing Inspector. */
  openNoteForTopic(topicId: string, options?: PluginOpenNoteOptions): void;
  openLightbox(image: TopicImageAttachment): void;
  openWorkspaceView(viewId: string, options?: PluginOpenViewOptions): void;
  showToast(message: string): void;

  // ── Plugin-Scoped Persistent Settings ──
  getSettings<T extends Record<string, unknown> = Record<string, unknown>>(): T;
  updateSettings(patch: Record<string, unknown>): Promise<Record<string, unknown>>;
  subscribeSettings(listener: (settings: Readonly<Record<string, unknown>>) => void): () => void;

  // ── Extension Registration (auto-disposed when plugin deactivates) ──
  registerWorkspaceView(view: PluginWorkspaceViewRegistration): () => void;
  registerCommand(command: PluginCommandRegistration): () => void;
}

export type PluginActivationResult =
  | void
  | (() => void)
  | { dispose: () => void };

export interface JotbrinkPluginModule {
  activate: (hostApi: JotbrinkPluginHostApi) => PluginActivationResult | Promise<PluginActivationResult>;
  deactivate?: () => void | Promise<void>;
}

/**
 * Host React singleton exposed on `globalThis.__JOTBRINK_PLUGIN_RUNTIME__`.
 * Bundled React plugins map `react`, `react-dom/client`, and `react/jsx-runtime`
 * to this singleton so hooks never crash due to duplicate React instances.
 */
export interface JotbrinkPluginRuntimeGlobal {
  apiVersion: PluginApiVersion;
  React: unknown;
  ReactDOMClient: unknown;
  jsxRuntime: unknown;
}

export const JOTBRINK_PLUGIN_RUNTIME_GLOBAL_KEY = '__JOTBRINK_PLUGIN_RUNTIME__' as const;
