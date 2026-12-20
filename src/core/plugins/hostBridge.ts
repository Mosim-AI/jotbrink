/**
 * Jotbrink Plugin Host SDK Bridge & React Singleton Runtime Exporter.
 *
 * Bridges sandboxed/dynamic ESM plugins to Jotbrink's stores, extension registry,
 * and plugin-scoped persistent settings with permission guards and automatic cleanup.
 */

import React from 'react';
import * as ReactDOMClient from 'react-dom/client';
import * as jsxRuntime from 'react/jsx-runtime';
import {
  isPluginViewMode,
  registerCommand,
  registerWorkspaceView,
  toPluginViewMode,
  type ExtensionUiContext,
  type WorkspaceViewContext,
} from '../extensions/registry';
import { cycleTaskStatus } from '../markers';
import { getThemeById } from '../themes';
import { getActiveSheet } from '../treeOps';
import type { MindMapTheme, TaskStatus, TopicImageAttachment } from '../types';
import { getActiveLocale, resolveLocale } from '../../i18n/core';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useWorkbookStore, type TopicBatchPatchInput } from '../../store/useWorkbookStore';
import { PLUGIN_API_VERSION, type JotbrinkPluginManifest, type PluginPermission } from './manifest';
import {
  JOTBRINK_PLUGIN_RUNTIME_GLOBAL_KEY,
  type JotbrinkPluginHostApi,
  type JotbrinkPluginRuntimeGlobal,
  type PluginAddLinkOptions,
  type PluginBatchUpdateItem,
  type PluginCommandRegistration,
  type PluginHostStateSnapshot,
  type PluginLocale,
  type PluginLocalizedText,
  type PluginOpenNoteOptions,
  type PluginOpenViewOptions,
  type PluginTopicPatch,
  type PluginTopicRef,
  type PluginWorkspaceViewContext,
  type PluginWorkspaceViewRegistration,
} from './sdkTypes';

export interface PluginHostBridgeHandle {
  readonly pluginId: string;
  readonly hostApi: JotbrinkPluginHostApi;
  readonly registeredViewIds: ReadonlySet<string>;
  updateConfigFromHost: (nextConfig: Record<string, unknown>) => void;
  dispose: () => void;
}

export interface CreatePluginHostBridgeOptions {
  manifest: JotbrinkPluginManifest;
  initialConfig?: Record<string, unknown>;
  /** Optional custom settings persistence handler (defaults to POST /api/plugins/config). */
  persistConfig?: (
    pluginId: string,
    config: Record<string, unknown>
  ) => Promise<Record<string, unknown>>;
}

/**
 * Exposes Host's single React / ReactDOMClient / jsx-runtime instance on
 * `globalThis.__JOTBRINK_PLUGIN_RUNTIME__` so dynamically loaded ESM plugins
 * share one React instance and never trigger duplicate-hook crashes.
 */
export function installPluginRuntimeGlobal(): JotbrinkPluginRuntimeGlobal {
  const g = globalThis as Record<string, unknown>;
  const existing = g[JOTBRINK_PLUGIN_RUNTIME_GLOBAL_KEY] as
    | JotbrinkPluginRuntimeGlobal
    | undefined;
  if (existing && existing.React === React && existing.jsxRuntime === jsxRuntime) {
    return existing;
  }
  const runtime: JotbrinkPluginRuntimeGlobal = {
    apiVersion: PLUGIN_API_VERSION,
    React,
    ReactDOMClient,
    jsxRuntime,
  };
  g[JOTBRINK_PLUGIN_RUNTIME_GLOBAL_KEY] = runtime;
  return runtime;
}

function resolveCurrentLocale(): PluginLocale {
  const pref = useSettingsStore.getState().settings.locale;
  if (pref && pref !== 'auto') {
    return resolveLocale(pref);
  }
  return getActiveLocale();
}

function resolveCurrentTheme(themeId: string): MindMapTheme {
  const settingsState = useSettingsStore.getState();
  if (settingsState.previewTheme) {
    return settingsState.previewTheme;
  }
  return getThemeById(themeId, settingsState.settings.customThemes);
}

function buildHostStateSnapshot(): PluginHostStateSnapshot {
  const wbState = useWorkbookStore.getState();
  const activeSheet = getActiveSheet(wbState.workbook);
  const theme = resolveCurrentTheme(activeSheet.themeId);
  return {
    workbook: wbState.workbook,
    activeSheet,
    sheets: wbState.workbook.sheets,
    theme,
    isDark: theme.isDark,
    locale: resolveCurrentLocale(),
    selectedTopicId: wbState.selectedTopicId,
    selectedTopicIds: wbState.selectedTopicIds,
    viewMode: wbState.viewMode,
    secondaryViewKind: wbState.secondaryViewKind,
  };
}

function resolveLocalizedWithI18n(
  value: PluginLocalizedText | undefined,
  i18nMap: Record<string, string> | undefined,
  locale: PluginLocale,
  fallback: string
): string {
  if (i18nMap) {
    const exact = i18nMap[locale];
    if (typeof exact === 'string' && exact.trim()) return exact;
    const lower = locale.toLowerCase();
    for (const [k, v] of Object.entries(i18nMap)) {
      if (k.toLowerCase() === lower && v.trim()) return v;
    }
    if (locale.startsWith('zh') && i18nMap['zh-TW']) return i18nMap['zh-TW'];
    if (i18nMap.en) return i18nMap.en;
  }
  if (typeof value === 'function') {
    return value(locale);
  }
  return value ?? fallback;
}

function normalizeTopicRef(target: string | PluginTopicRef): PluginTopicRef {
  if (typeof target === 'string') {
    return { topicId: target };
  }
  return {
    sheetId: target.sheetId,
    topicId: target.topicId,
  };
}

function resolveSheetIdForTopic(topicId: string, preferredSheetId?: string): string | null {
  const wb = useWorkbookStore.getState().workbook;
  if (preferredSheetId) {
    const explicit = wb.sheets.find((s) => s.id === preferredSheetId);
    if (explicit?.topics[topicId]) return explicit.id;
  }
  const active = getActiveSheet(wb);
  if (active.topics[topicId]) return active.id;
  for (const sheet of wb.sheets) {
    if (sheet.topics[topicId]) return sheet.id;
  }
  return null;
}

function qualifyContributionId(pluginId: string, rawId: string): string {
  const trimmed = rawId.trim();
  if (!trimmed) return pluginId;
  if (trimmed === pluginId || trimmed.startsWith(`${pluginId}:`)) {
    return trimmed;
  }
  return `${pluginId}:${trimmed}`;
}

function resolveDefaultConfigFromManifest(manifest: JotbrinkPluginManifest): Record<string, unknown> {
  const defaults: Record<string, unknown> = {};
  for (const field of manifest.settingsSchema ?? []) {
    if (field.default !== undefined) {
      defaults[field.key] = field.default;
    }
  }
  return defaults;
}

async function defaultPersistPluginConfig(
  pluginId: string,
  config: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const res = await fetch('/api/plugins/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pluginId, config }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    config?: Record<string, unknown>;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `Failed to save plugin config (HTTP ${res.status})`);
  }
  return data.config ?? config;
}

/**
 * Thin React wrapper used when a plugin registers a React `render` workspace view.
 * Automatically re-renders when the plugin's own settings change from SettingsModal
 * or `hostApi.updateSettings(...)`.
 */
const PluginSettingsReactiveView: React.FC<{
  hostApi: JotbrinkPluginHostApi;
  baseCtx: WorkspaceViewContext;
  renderFn: (ctx: PluginWorkspaceViewContext) => unknown;
}> = ({ hostApi, baseCtx, renderFn }) => {
  const [settings, setSettings] = React.useState<Readonly<Record<string, unknown>>>(() =>
    hostApi.getSettings()
  );

  React.useEffect(() => {
    setSettings(hostApi.getSettings());
    return hostApi.subscribeSettings((next) => {
      setSettings(next);
    });
  }, [hostApi]);

  const pluginCtx: PluginWorkspaceViewContext = {
    hostApi,
    workbook: baseCtx.workbook,
    sheet: baseCtx.sheet,
    theme: baseCtx.theme,
    isDark: baseCtx.isDark,
    locale: baseCtx.locale,
    pane: baseCtx.pane,
    isSecondaryView: baseCtx.isSecondaryView,
    isActivePane: baseCtx.isActivePane,
    selectedTopicId: baseCtx.selectedTopicId,
    selectedTopicIds: baseCtx.selectedTopicIds,
    settings,
    requestActivatePane: baseCtx.requestActivatePane,
  };

  return renderFn(pluginCtx) as React.ReactElement | null;
};

/**
 * Creates a permission-checked, auto-disposable Host API bridge for a single plugin instance.
 */
export function createPluginHostBridge(
  options: CreatePluginHostBridgeOptions
): PluginHostBridgeHandle {
  const { manifest, persistConfig = defaultPersistPluginConfig } = options;
  const pluginId = manifest.id;
  const permissionSet = new Set<PluginPermission>(manifest.permissions);
  const disposables = new Set<() => void>();
  const registeredViewIds = new Set<string>();
  const settingsListeners = new Set<(settings: Readonly<Record<string, unknown>>) => void>();

  let disposed = false;
  let currentConfig: Record<string, unknown> = {
    ...resolveDefaultConfigFromManifest(manifest),
    ...(options.initialConfig ?? {}),
  };

  const assertNotDisposed = () => {
    if (disposed) {
      throw new Error(`Plugin "${pluginId}" host bridge has already been disposed.`);
    }
  };

  const assertPermission = (permission: PluginPermission) => {
    if (!permissionSet.has(permission)) {
      throw new Error(
        `Plugin "${pluginId}" attempted an operation requiring permission "${permission}".`
      );
    }
  };

  const trackDisposable = (cleanup: () => void): (() => void) => {
    let called = false;
    const wrapped = () => {
      if (called) return;
      called = true;
      disposables.delete(wrapped);
      cleanup();
    };
    disposables.add(wrapped);
    return wrapped;
  };

  const emitSettingsChange = () => {
    const frozen = Object.freeze({ ...currentConfig });
    for (const listener of Array.from(settingsListeners)) {
      try {
        listener(frozen);
      } catch (err) {
        console.error(`[Jotbrink Plugin:${pluginId}] settings listener error:`, err);
      }
    }
  };

  const hostApi: JotbrinkPluginHostApi = {
    pluginId,
    manifest,
    apiVersion: PLUGIN_API_VERSION,

    hasPermission(permission: PluginPermission): boolean {
      return permissionSet.has(permission);
    },

    getState(): PluginHostStateSnapshot {
      assertPermission('workbook:read');
      return buildHostStateSnapshot();
    },

    getWorkbook() {
      assertPermission('workbook:read');
      return useWorkbookStore.getState().workbook;
    },

    getActiveSheet() {
      assertPermission('workbook:read');
      return getActiveSheet(useWorkbookStore.getState().workbook);
    },

    getSheets() {
      assertPermission('workbook:read');
      return useWorkbookStore.getState().workbook.sheets;
    },

    getTheme(): MindMapTheme {
      const sheet = getActiveSheet(useWorkbookStore.getState().workbook);
      return resolveCurrentTheme(sheet.themeId);
    },

    isDark(): boolean {
      return hostApi.getTheme().isDark;
    },

    getLocale(): PluginLocale {
      return resolveCurrentLocale();
    },

    subscribe(listener: (state: PluginHostStateSnapshot) => void): () => void {
      assertNotDisposed();
      assertPermission('workbook:read');

      let prevWb = useWorkbookStore.getState().workbook;
      let prevSel = useWorkbookStore.getState().selectedTopicId;
      let prevSelIds = useWorkbookStore.getState().selectedTopicIds;
      let prevView = useWorkbookStore.getState().viewMode;
      let prevSecondary = useWorkbookStore.getState().secondaryViewKind;
      let prevLocale = resolveCurrentLocale();
      let prevTheme = resolveCurrentTheme(getActiveSheet(prevWb).themeId);

      const notifyIfChanged = () => {
        if (disposed) return;
        const st = useWorkbookStore.getState();
        const activeSheet = getActiveSheet(st.workbook);
        const nextLocale = resolveCurrentLocale();
        const nextTheme = resolveCurrentTheme(activeSheet.themeId);
        if (
          st.workbook === prevWb &&
          st.selectedTopicId === prevSel &&
          st.selectedTopicIds === prevSelIds &&
          st.viewMode === prevView &&
          st.secondaryViewKind === prevSecondary &&
          nextLocale === prevLocale &&
          nextTheme === prevTheme
        ) {
          return;
        }
        prevWb = st.workbook;
        prevSel = st.selectedTopicId;
        prevSelIds = st.selectedTopicIds;
        prevView = st.viewMode;
        prevSecondary = st.secondaryViewKind;
        prevLocale = nextLocale;
        prevTheme = nextTheme;
        try {
          listener({
            workbook: st.workbook,
            activeSheet,
            sheets: st.workbook.sheets,
            theme: nextTheme,
            isDark: nextTheme.isDark,
            locale: nextLocale,
            selectedTopicId: st.selectedTopicId,
            selectedTopicIds: st.selectedTopicIds,
            viewMode: st.viewMode,
            secondaryViewKind: st.secondaryViewKind,
          });
        } catch (err) {
          console.error(`[Jotbrink Plugin:${pluginId}] state subscriber error:`, err);
        }
      };

      const unsubWb = useWorkbookStore.subscribe(notifyIfChanged);
      const unsubSettings = useSettingsStore.subscribe(notifyIfChanged);

      return trackDisposable(() => {
        unsubWb();
        unsubSettings();
      });
    },

    updateTopic(target: string | PluginTopicRef, patch: PluginTopicPatch): boolean {
      assertNotDisposed();
      assertPermission('workbook:write');
      const ref = normalizeTopicRef(target);
      const count = useWorkbookStore.getState().applyTopicsPatch([
        {
          sheetId: ref.sheetId,
          topicId: ref.topicId,
          patch,
        },
      ]);
      return count > 0;
    },

    batchUpdateTopics(
      targets: ReadonlyArray<string | PluginTopicRef>,
      patch: PluginTopicPatch
    ): number {
      assertNotDisposed();
      assertPermission('workbook:write');
      if (targets.length === 0) return 0;
      const items: TopicBatchPatchInput[] = targets.map((t) => {
        const ref = normalizeTopicRef(t);
        return {
          sheetId: ref.sheetId,
          topicId: ref.topicId,
          patch,
        };
      });
      return useWorkbookStore.getState().applyTopicsPatch(items);
    },

    batchUpdateItems(items: ReadonlyArray<PluginBatchUpdateItem>): number {
      assertNotDisposed();
      assertPermission('workbook:write');
      if (items.length === 0) return 0;
      return useWorkbookStore.getState().applyTopicsPatch(
        items.map((item) => ({
          sheetId: item.sheetId,
          topicId: item.topicId,
          patch: item.patch,
        }))
      );
    },

    cycleTopicTaskStatus(target: string | PluginTopicRef): TaskStatus | null {
      assertNotDisposed();
      assertPermission('workbook:write');
      const ref = normalizeTopicRef(target);
      const resolvedSheetId = resolveSheetIdForTopic(ref.topicId, ref.sheetId);
      if (!resolvedSheetId) return null;
      const sheet = useWorkbookStore
        .getState()
        .workbook.sheets.find((s) => s.id === resolvedSheetId);
      const node = sheet?.topics[ref.topicId];
      if (!node) return null;
      const nextStatus = cycleTaskStatus(node.taskStatus);
      useWorkbookStore.getState().applyTopicsPatch([
        {
          sheetId: resolvedSheetId,
          topicId: ref.topicId,
          patch: { taskStatus: nextStatus },
        },
      ]);
      return nextStatus;
    },

    toggleTopicMarker(target: string | PluginTopicRef, markerId: string): boolean {
      assertNotDisposed();
      assertPermission('workbook:write');
      const ref = normalizeTopicRef(target);
      return (
        useWorkbookStore.getState().applyTopicsPatch([
          {
            sheetId: ref.sheetId,
            topicId: ref.topicId,
            patch: { toggleMarkers: [markerId] },
          },
        ]) > 0
      );
    },

    setTopicPriority(target: string | PluginTopicRef, priority: number | null): boolean {
      assertNotDisposed();
      assertPermission('workbook:write');
      const ref = normalizeTopicRef(target);
      return (
        useWorkbookStore.getState().applyTopicsPatch([
          {
            sheetId: ref.sheetId,
            topicId: ref.topicId,
            patch: { priority },
          },
        ]) > 0
      );
    },

    addTopicLabel(target: string | PluginTopicRef, label: string): boolean {
      assertNotDisposed();
      assertPermission('workbook:write');
      const cleaned = label.trim().replace(/^#/, '');
      if (!cleaned) return false;
      const ref = normalizeTopicRef(target);
      return (
        useWorkbookStore.getState().applyTopicsPatch([
          {
            sheetId: ref.sheetId,
            topicId: ref.topicId,
            patch: { addLabels: [cleaned] },
          },
        ]) > 0
      );
    },

    removeTopicLabel(target: string | PluginTopicRef, label: string): boolean {
      assertNotDisposed();
      assertPermission('workbook:write');
      const cleaned = label.trim().replace(/^#/, '');
      if (!cleaned) return false;
      const ref = normalizeTopicRef(target);
      return (
        useWorkbookStore.getState().applyTopicsPatch([
          {
            sheetId: ref.sheetId,
            topicId: ref.topicId,
            patch: { removeLabels: [cleaned] },
          },
        ]) > 0
      );
    },

    addLinkTopics(urls: readonly string[], addOptions?: PluginAddLinkOptions): string[] {
      assertNotDisposed();
      assertPermission('workbook:write');
      const validUrls = urls.map((u) => u.trim()).filter((u) => /^https?:\/\//i.test(u));
      if (validUrls.length === 0) return [];
      return useWorkbookStore.getState().pasteUrls(validUrls, addOptions?.parentTopicId ?? null, {
        sheetId: addOptions?.sheetId,
      });
    },

    selectTopic(topicId: string | null, sheetId?: string): void {
      assertNotDisposed();
      const st = useWorkbookStore.getState();
      if (!topicId) {
        st.selectTopic(null);
        return;
      }
      const resolvedSheetId = resolveSheetIdForTopic(topicId, sheetId);
      if (resolvedSheetId && resolvedSheetId !== st.workbook.activeSheetId) {
        st.switchSheet(resolvedSheetId);
      }
      st.selectTopic(topicId);
    },

    focusTopicOnCanvas(topicId: string, sheetId?: string): void {
      assertNotDisposed();
      const resolvedSheetId = resolveSheetIdForTopic(topicId, sheetId);
      if (!resolvedSheetId) return;
      const st = useWorkbookStore.getState();
      st.jumpToMatch(resolvedSheetId, topicId);
      // If the primary pane itself is displaying a plugin view and there is no canvas pane
      // beside it, switch primary back to canvas so the focused node becomes visible.
      if (isPluginViewMode(st.viewMode) && st.splitMode !== 'view') {
        st.setViewMode('canvas');
      }
    },

    openNoteForTopic(topicId: string, noteOptions?: PluginOpenNoteOptions): void {
      assertNotDisposed();
      const st = useWorkbookStore.getState();
      const resolvedSheetId = resolveSheetIdForTopic(topicId, noteOptions?.sheetId);
      if (resolvedSheetId && resolvedSheetId !== st.workbook.activeSheetId) {
        st.switchSheet(resolvedSheetId);
      }
      useWorkbookStore.getState().openNoteInSplit(topicId, noteOptions?.pin ?? false);
    },

    openLightbox(image: TopicImageAttachment): void {
      assertNotDisposed();
      if (!image || typeof image.dataUrl !== 'string' || !image.dataUrl.trim()) return;
      useWorkbookStore.getState().setLightboxImage(image);
    },

    openWorkspaceView(viewId: string, viewOptions?: PluginOpenViewOptions): void {
      assertNotDisposed();
      const qualified = registeredViewIds.has(viewId)
        ? viewId
        : qualifyContributionId(pluginId, viewId);
      const mode = toPluginViewMode(qualified);
      const st = useWorkbookStore.getState();
      if (viewOptions?.target === 'secondary') {
        void st.setSplitMode('view', { keepNotePane: true }).then(() => {
          useWorkbookStore.getState().setSecondaryViewKind(mode);
        });
      } else {
        st.setViewMode(mode);
      }
    },

    showToast(message: string): void {
      assertNotDisposed();
      if (typeof message !== 'string' || !message.trim()) return;
      useWorkbookStore.getState().showToast(message);
    },

    getSettings<T extends Record<string, unknown> = Record<string, unknown>>(): T {
      return { ...currentConfig } as T;
    },

    async updateSettings(patch: Record<string, unknown>): Promise<Record<string, unknown>> {
      assertNotDisposed();
      assertPermission('settings:own');
      const next = { ...currentConfig, ...patch };
      const saved = await persistConfig(pluginId, next);
      currentConfig = {
        ...resolveDefaultConfigFromManifest(manifest),
        ...saved,
      };
      emitSettingsChange();
      return { ...currentConfig };
    },

    subscribeSettings(listener: (settings: Readonly<Record<string, unknown>>) => void): () => void {
      assertNotDisposed();
      settingsListeners.add(listener);
      return trackDisposable(() => {
        settingsListeners.delete(listener);
      });
    },

    registerWorkspaceView(view: PluginWorkspaceViewRegistration): () => void {
      assertNotDisposed();
      assertPermission('view:workspace');
      const qualifiedId = qualifyContributionId(pluginId, view.id);
      registeredViewIds.add(qualifiedId);

      const unregister = registerWorkspaceView({
        id: qualifiedId,
        pluginId,
        order: view.order,
        icon: view.icon,
        title: (locale) => resolveLocalizedWithI18n(view.title, view.titleI18n, locale, qualifiedId),
        render: view.render
          ? (baseCtx) =>
              React.createElement(PluginSettingsReactiveView, {
                hostApi,
                baseCtx,
                renderFn: view.render!,
              })
          : undefined,
        mount: view.mount
          ? (container, baseCtx) => {
              let latestBaseCtx = baseCtx;
              const buildPluginCtx = (ctx: WorkspaceViewContext): PluginWorkspaceViewContext => ({
                hostApi,
                workbook: ctx.workbook,
                sheet: ctx.sheet,
                theme: ctx.theme,
                isDark: ctx.isDark,
                locale: ctx.locale,
                pane: ctx.pane,
                isSecondaryView: ctx.isSecondaryView,
                isActivePane: ctx.isActivePane,
                selectedTopicId: ctx.selectedTopicId,
                selectedTopicIds: ctx.selectedTopicIds,
                settings: Object.freeze({ ...currentConfig }),
                requestActivatePane: ctx.requestActivatePane,
              });

              const mountResult = view.mount!(container, buildPluginCtx(latestBaseCtx));
              const unsubSettings = hostApi.subscribeSettings(() => {
                if (mountResult && typeof mountResult === 'object' && mountResult.update) {
                  mountResult.update(buildPluginCtx(latestBaseCtx));
                }
              });

              return {
                update: (nextBaseCtx) => {
                  latestBaseCtx = nextBaseCtx;
                  if (mountResult && typeof mountResult === 'object' && mountResult.update) {
                    mountResult.update(buildPluginCtx(nextBaseCtx));
                  }
                },
                unmount: () => {
                  unsubSettings();
                  if (typeof mountResult === 'function') {
                    mountResult();
                  } else if (mountResult && typeof mountResult === 'object' && mountResult.unmount) {
                    mountResult.unmount();
                  }
                },
              };
            }
          : undefined,
      });

      return trackDisposable(() => {
        registeredViewIds.delete(qualifiedId);
        unregister();
      });
    },

    registerCommand(command: PluginCommandRegistration): () => void {
      assertNotDisposed();
      assertPermission('ui:command');
      const qualifiedId = qualifyContributionId(pluginId, command.id);

      const toHostState = (extCtx: ExtensionUiContext): PluginHostStateSnapshot => {
        const st = useWorkbookStore.getState();
        return {
          workbook: extCtx.workbook,
          activeSheet: extCtx.sheet,
          sheets: extCtx.workbook.sheets,
          theme: extCtx.theme,
          isDark: extCtx.theme.isDark,
          locale: extCtx.locale,
          selectedTopicId: extCtx.selectedTopicId,
          selectedTopicIds: extCtx.selectedTopicIds,
          viewMode: st.viewMode,
          secondaryViewKind: st.secondaryViewKind,
        };
      };

      const unregister = registerCommand({
        id: qualifiedId,
        order: command.order,
        shortcut: command.shortcut,
        group: command.group
          ? (locale) => resolveLocalizedWithI18n(command.group, undefined, locale, manifest.name)
          : () => manifest.name,
        label: (locale) =>
          resolveLocalizedWithI18n(command.title, command.titleI18n, locale, qualifiedId),
        keywords: command.keywords
          ? (locale) => resolveLocalizedWithI18n(command.keywords, undefined, locale, manifest.name)
          : `${manifest.name} ${command.id}`,
        when: command.when ? (extCtx) => command.when!(toHostState(extCtx)) : undefined,
        run: (extCtx) => command.run(toHostState(extCtx)),
      });

      return trackDisposable(unregister);
    },
  };

  return {
    pluginId,
    hostApi,
    registeredViewIds,
    updateConfigFromHost(nextConfig: Record<string, unknown>) {
      if (disposed) return;
      currentConfig = {
        ...resolveDefaultConfigFromManifest(manifest),
        ...nextConfig,
      };
      emitSettingsChange();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const cleanup of Array.from(disposables)) {
        try {
          cleanup();
        } catch (err) {
          console.error(`[Jotbrink Plugin:${pluginId}] dispose error:`, err);
        }
      }
      disposables.clear();
      registeredViewIds.clear();
      settingsListeners.clear();
    },
  };
}
