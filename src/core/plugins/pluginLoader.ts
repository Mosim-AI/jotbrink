/**
 * Jotbrink Dynamic Plugin Loader & Hot-Lifecycle Manager.
 *
 * Loads enabled frontend ESM plugins from `/api/plugins/installed` & `/api/plugins/assets/...`,
 * manages scoped `<link>` stylesheets, enforces clean hot-activation / hot-deactivation
 * (zero app restart), and listens to `jotbrink:plugins-changed` events from SettingsModal.
 */

import { useSyncExternalStore } from 'react';
import { parsePluginViewId } from '../extensions/registry';
import { useWorkbookStore } from '../../store/useWorkbookStore';
import {
  createPluginHostBridge,
  installPluginRuntimeGlobal,
  type PluginHostBridgeHandle,
} from './hostBridge';
import { PLUGIN_API_VERSION, type JotbrinkPluginManifest } from './manifest';
import type {
  JotbrinkPluginModule,
  PluginActivationResult,
  PluginInstallInfoSnapshot,
} from './sdkTypes';

export const PLUGINS_CHANGED_EVENT = 'jotbrink:plugins-changed';

export type PluginRuntimeStatus = 'idle' | 'loading' | 'active' | 'disabled' | 'error';

export interface LoadedPluginRuntimeState {
  id: string;
  manifest: JotbrinkPluginManifest;
  enabled: boolean;
  status: PluginRuntimeStatus;
  error?: string;
  config: Record<string, unknown>;
  registeredViewIds: readonly string[];
}

export interface PluginLoaderSnapshot {
  initialized: boolean;
  loading: boolean;
  plugins: Readonly<Record<string, LoadedPluginRuntimeState>>;
}

export interface PluginChangeEventDetail {
  action: 'install' | 'toggle' | 'config' | 'uninstall';
  pluginId: string;
  plugin?: PluginInstallInfoSnapshot;
}

export interface PluginLoaderOverrides {
  fetchImpl?: typeof fetch;
  importModuleImpl?: (url: string) => Promise<unknown>;
  persistConfigImpl?: (
    pluginId: string,
    config: Record<string, unknown>
  ) => Promise<Record<string, unknown>>;
}

interface ActivePluginRecord {
  info: PluginInstallInfoSnapshot;
  bridge: PluginHostBridgeHandle;
  disposeFn: (() => void | Promise<void>) | null;
  deactivateFn: (() => void | Promise<void>) | null;
}

const activeRuntimes = new Map<string, ActivePluginRecord>();
const runtimeStates = new Map<string, LoadedPluginRuntimeState>();
const listeners = new Set<() => void>();

let initialized = false;
let loading = false;
let loadNonce = 0;
let windowEventBound = false;
let initRefCount = 0;
let currentOverrides: PluginLoaderOverrides = {};

function buildSnapshot(): PluginLoaderSnapshot {
  const pluginsObj: Record<string, LoadedPluginRuntimeState> = {};
  for (const [id, st] of runtimeStates.entries()) {
    pluginsObj[id] = st;
  }
  return Object.freeze({
    initialized,
    loading,
    plugins: Object.freeze(pluginsObj),
  });
}

let cachedSnapshot: PluginLoaderSnapshot = buildSnapshot();

function emitSnapshot(): void {
  cachedSnapshot = buildSnapshot();
  for (const listener of listeners) {
    listener();
  }
}

export function subscribePluginLoader(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPluginLoaderSnapshot(): PluginLoaderSnapshot {
  return cachedSnapshot;
}

export function usePluginLoaderSnapshot(): PluginLoaderSnapshot {
  return useSyncExternalStore(
    subscribePluginLoader,
    getPluginLoaderSnapshot,
    getPluginLoaderSnapshot
  );
}

/**
 * Validates that a plugin asset URL points strictly to the same-origin
 * `/api/plugins/assets/<pluginId>/...` static endpoint with no traversal.
 */
export function isSafePluginAssetUrl(url: string, pluginId: string): boolean {
  if (typeof url !== 'string' || !url.startsWith('/api/plugins/assets/')) {
    return false;
  }
  if (url.includes('..') || url.includes('\\') || /[\x00-\x1f\x7f]/.test(url)) {
    return false;
  }
  const encodedPrefix = `/api/plugins/assets/${encodeURIComponent(pluginId)}/`;
  const rawPrefix = `/api/plugins/assets/${pluginId}/`;
  return url.startsWith(encodedPrefix) || url.startsWith(rawPrefix);
}

function appendCacheBuster(url: string, version: string, nonce: number): string {
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}v=${encodeURIComponent(version)}&t=${nonce}`;
}

function mountPluginStyles(pluginId: string, styleUrls: readonly string[], version: string, nonce: number): void {
  if (typeof document === 'undefined' || !document.head) return;
  unmountPluginStyles(pluginId);
  for (const rawUrl of styleUrls) {
    if (!isSafePluginAssetUrl(rawUrl, pluginId)) {
      console.warn(`[Jotbrink PluginLoader] Rejected unsafe style URL for "${pluginId}":`, rawUrl);
      continue;
    }
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = appendCacheBuster(rawUrl, version, nonce);
    link.dataset.jotbrinkPluginStyle = pluginId;
    document.head.appendChild(link);
  }
}

function unmountPluginStyles(pluginId: string): void {
  if (typeof document === 'undefined' || !document.head) return;
  const nodes = document.head.querySelectorAll(
    `link[data-jotbrink-plugin-style="${CSS.escape(pluginId)}"]`
  );
  nodes.forEach((node) => node.remove());
}

function resolvePluginModuleExports(rawModule: unknown): JotbrinkPluginModule | null {
  if (!rawModule || typeof rawModule !== 'object') return null;
  const mod = rawModule as Record<string, unknown>;
  if (typeof mod.activate === 'function') {
    return {
      activate: mod.activate as JotbrinkPluginModule['activate'],
      deactivate: typeof mod.deactivate === 'function' ? (mod.deactivate as JotbrinkPluginModule['deactivate']) : undefined,
    };
  }
  const def = mod.default;
  if (def && typeof def === 'object') {
    const defObj = def as Record<string, unknown>;
    if (typeof defObj.activate === 'function') {
      return {
        activate: defObj.activate as JotbrinkPluginModule['activate'],
        deactivate:
          typeof defObj.deactivate === 'function'
            ? (defObj.deactivate as JotbrinkPluginModule['deactivate'])
            : undefined,
      };
    }
  }
  return null;
}

function extractDisposeFn(result: PluginActivationResult): (() => void | Promise<void>) | null {
  if (typeof result === 'function') {
    return result;
  }
  if (result && typeof result === 'object' && typeof result.dispose === 'function') {
    return () => result.dispose();
  }
  return null;
}

function fallbackViewIfOwnedByPlugin(viewIds: ReadonlySet<string>): void {
  if (viewIds.size === 0) return;
  const st = useWorkbookStore.getState();
  const activeViewId = parsePluginViewId(st.viewMode);
  if (activeViewId && viewIds.has(activeViewId)) {
    st.setViewMode('canvas');
  }
  const secondaryViewId = parsePluginViewId(st.secondaryViewKind);
  if (secondaryViewId && viewIds.has(secondaryViewId)) {
    st.setSecondaryViewKind('tree-table');
  }
}

async function defaultDynamicImport(url: string): Promise<unknown> {
  return import(/* @vite-ignore */ url);
}

/**
 * Deactivates a running plugin, runs its disposables, removes its `<link>` styles,
 * and falls back any active workspace view owned by it.
 */
export async function deactivatePlugin(pluginId: string): Promise<void> {
  const active = activeRuntimes.get(pluginId);
  if (active) {
    activeRuntimes.delete(pluginId);
    const ownedViews = new Set(active.bridge.registeredViewIds);

    if (active.disposeFn) {
      try {
        await active.disposeFn();
      } catch (err) {
        console.error(`[Jotbrink PluginLoader] Error in dispose() for "${pluginId}":`, err);
      }
    }
    if (active.deactivateFn) {
      try {
        await active.deactivateFn();
      } catch (err) {
        console.error(`[Jotbrink PluginLoader] Error in deactivate() for "${pluginId}":`, err);
      }
    }

    active.bridge.dispose();
    fallbackViewIfOwnedByPlugin(ownedViews);
  }

  unmountPluginStyles(pluginId);

  const prevState = runtimeStates.get(pluginId);
  if (prevState) {
    runtimeStates.set(pluginId, {
      ...prevState,
      enabled: false,
      status: 'disabled',
      error: undefined,
      registeredViewIds: [],
    });
    emitSnapshot();
  }
}

/**
 * Dynamically imports and activates a single enabled plugin.
 * Safely cleans up and records an error state if activation throws.
 */
export async function activatePlugin(
  info: PluginInstallInfoSnapshot,
  overrides: PluginLoaderOverrides = currentOverrides
): Promise<boolean> {
  const pluginId = info.id;

  if (!info.enabled) {
    await deactivatePlugin(pluginId);
    runtimeStates.set(pluginId, {
      id: pluginId,
      manifest: info.manifest,
      enabled: false,
      status: 'disabled',
      config: { ...(info.config ?? {}) },
      registeredViewIds: [],
    });
    emitSnapshot();
    return false;
  }

  if (info.manifest.apiVersion !== PLUGIN_API_VERSION) {
    const error = `Unsupported plugin apiVersion "${info.manifest.apiVersion}" (expected "${PLUGIN_API_VERSION}").`;
    runtimeStates.set(pluginId, {
      id: pluginId,
      manifest: info.manifest,
      enabled: true,
      status: 'error',
      error,
      config: { ...(info.config ?? {}) },
      registeredViewIds: [],
    });
    emitSnapshot();
    return false;
  }

  if (!isSafePluginAssetUrl(info.entryUrl, pluginId)) {
    const error = `Rejected unsafe plugin entry URL "${info.entryUrl}".`;
    runtimeStates.set(pluginId, {
      id: pluginId,
      manifest: info.manifest,
      enabled: true,
      status: 'error',
      error,
      config: { ...(info.config ?? {}) },
      registeredViewIds: [],
    });
    emitSnapshot();
    return false;
  }

  // Ensure any previous instance of this plugin is cleanly unloaded before re-activating.
  if (activeRuntimes.has(pluginId)) {
    await deactivatePlugin(pluginId);
  }

  installPluginRuntimeGlobal();

  runtimeStates.set(pluginId, {
    id: pluginId,
    manifest: info.manifest,
    enabled: true,
    status: 'loading',
    config: { ...(info.config ?? {}) },
    registeredViewIds: [],
  });
  emitSnapshot();

  const nonce = ++loadNonce;
  const bridge = createPluginHostBridge({
    manifest: info.manifest,
    initialConfig: info.config ?? {},
    persistConfig: overrides.persistConfigImpl,
  });

  try {
    mountPluginStyles(pluginId, info.styleUrls ?? [], info.manifest.version, nonce);
    const importFn = overrides.importModuleImpl ?? defaultDynamicImport;
    const moduleUrl = appendCacheBuster(info.entryUrl, info.manifest.version, nonce);
    const rawMod = await importFn(moduleUrl);
    const pluginMod = resolvePluginModuleExports(rawMod);

    if (!pluginMod) {
      throw new Error(`Plugin "${pluginId}" entry does not export an activate(hostApi) function.`);
    }

    const activationResult = await pluginMod.activate(bridge.hostApi);
    const disposeFn = extractDisposeFn(activationResult);

    activeRuntimes.set(pluginId, {
      info,
      bridge,
      disposeFn,
      deactivateFn: pluginMod.deactivate ?? null,
    });

    runtimeStates.set(pluginId, {
      id: pluginId,
      manifest: info.manifest,
      enabled: true,
      status: 'active',
      config: bridge.hostApi.getSettings(),
      registeredViewIds: Array.from(bridge.registeredViewIds),
    });
    emitSnapshot();
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[Jotbrink PluginLoader] Failed to activate plugin "${pluginId}":`, err);
    const ownedViews = new Set(bridge.registeredViewIds);
    bridge.dispose();
    fallbackViewIfOwnedByPlugin(ownedViews);
    unmountPluginStyles(pluginId);

    runtimeStates.set(pluginId, {
      id: pluginId,
      manifest: info.manifest,
      enabled: true,
      status: 'error',
      error: message,
      config: { ...(info.config ?? {}) },
      registeredViewIds: [],
    });
    emitSnapshot();
    return false;
  }
}

/**
 * Handles live change events emitted by PluginMarketplaceSection (`jotbrink:plugins-changed`).
 */
export async function handlePluginChangeEvent(
  detail: PluginChangeEventDetail,
  overrides: PluginLoaderOverrides = currentOverrides
): Promise<void> {
  const { action, pluginId, plugin } = detail;

  if (action === 'uninstall') {
    await deactivatePlugin(pluginId);
    runtimeStates.delete(pluginId);
    emitSnapshot();
    return;
  }

  if (action === 'config') {
    const active = activeRuntimes.get(pluginId);
    const nextConfig = plugin?.config;
    if (active && nextConfig) {
      active.bridge.updateConfigFromHost(nextConfig);
      active.info = plugin;
      const prevState = runtimeStates.get(pluginId);
      if (prevState) {
        runtimeStates.set(pluginId, {
          ...prevState,
          config: active.bridge.hostApi.getSettings(),
        });
        emitSnapshot();
      }
      return;
    }
    await syncPluginsFromServer(overrides);
    return;
  }

  if (action === 'toggle') {
    if (plugin) {
      if (plugin.enabled) {
        await activatePlugin(plugin, overrides);
      } else {
        await deactivatePlugin(pluginId);
        runtimeStates.set(pluginId, {
          id: pluginId,
          manifest: plugin.manifest,
          enabled: false,
          status: 'disabled',
          config: { ...(plugin.config ?? {}) },
          registeredViewIds: [],
        });
        emitSnapshot();
      }
      return;
    }
    await syncPluginsFromServer(overrides);
    return;
  }

  if (action === 'install') {
    if (plugin) {
      await activatePlugin(plugin, overrides);
      return;
    }
    await syncPluginsFromServer(overrides);
  }
}

/**
 * Fetches `/api/plugins/installed` and reconciles running plugins with server state.
 */
export async function syncPluginsFromServer(
  overrides: PluginLoaderOverrides = currentOverrides
): Promise<void> {
  const fetchFn = overrides.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  if (!fetchFn) {
    initialized = true;
    emitSnapshot();
    return;
  }

  loading = true;
  emitSnapshot();

  try {
    const res = await fetchFn('/api/plugins/installed');
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      ok?: boolean;
      plugins?: PluginInstallInfoSnapshot[];
    };
    if (!data.ok || !Array.isArray(data.plugins)) {
      return;
    }

    const serverMap = new Map<string, PluginInstallInfoSnapshot>();
    for (const p of data.plugins) {
      serverMap.set(p.id, p);
    }

    // 1. Deactivate plugins that were removed or disabled on the server.
    for (const activeId of Array.from(activeRuntimes.keys())) {
      const serverItem = serverMap.get(activeId);
      if (!serverItem || !serverItem.enabled) {
        await deactivatePlugin(activeId);
      }
    }
    for (const stateId of Array.from(runtimeStates.keys())) {
      if (!serverMap.has(stateId)) {
        runtimeStates.delete(stateId);
      }
    }

    // 2. Activate enabled plugins (or hot-update config if same version is already active).
    for (const item of data.plugins) {
      const existing = activeRuntimes.get(item.id);
      if (!item.enabled) {
        runtimeStates.set(item.id, {
          id: item.id,
          manifest: item.manifest,
          enabled: false,
          status: 'disabled',
          config: { ...(item.config ?? {}) },
          registeredViewIds: [],
        });
        continue;
      }

      if (
        existing &&
        existing.info.manifest.version === item.manifest.version &&
        existing.info.entryUrl === item.entryUrl
      ) {
        existing.bridge.updateConfigFromHost(item.config ?? {});
        existing.info = item;
        runtimeStates.set(item.id, {
          id: item.id,
          manifest: item.manifest,
          enabled: true,
          status: 'active',
          config: existing.bridge.hostApi.getSettings(),
          registeredViewIds: Array.from(existing.bridge.registeredViewIds),
        });
      } else {
        await activatePlugin(item, overrides);
      }
    }
  } catch (err) {
    // Offline or standalone static build without local plugin backend: fail gracefully.
    console.warn('[Jotbrink PluginLoader] Could not fetch installed plugins:', err);
  } finally {
    loading = false;
    initialized = true;
    emitSnapshot();
  }
}

/**
 * Disables a misbehaving plugin immediately in-memory (and persists via `/api/plugins/toggle`),
 * typically triggered by `PluginErrorBoundary`'s "Disable this plugin" fallback action.
 */
export async function disablePluginFromHost(
  pluginId: string,
  overrides: PluginLoaderOverrides = currentOverrides
): Promise<boolean> {
  await deactivatePlugin(pluginId);

  const fetchFn = overrides.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  let persistedPlugin: PluginInstallInfoSnapshot | undefined;
  let persistedOk = false;

  if (fetchFn) {
    try {
      const res = await fetchFn('/api/plugins/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pluginId, enabled: false }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        plugin?: PluginInstallInfoSnapshot;
      };
      if (res.ok && data.ok) {
        persistedOk = true;
        persistedPlugin = data.plugin;
      }
    } catch (err) {
      console.warn(`[Jotbrink PluginLoader] Failed to persist disable for "${pluginId}":`, err);
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<PluginChangeEventDetail>(PLUGINS_CHANGED_EVENT, {
        detail: {
          action: 'toggle',
          pluginId,
          plugin: persistedPlugin,
        },
      })
    );
  }

  return persistedOk;
}

const onWindowPluginsChanged = (ev: Event) => {
  const detail = (ev as CustomEvent<PluginChangeEventDetail>).detail;
  if (!detail || !detail.pluginId || !detail.action) return;
  void handlePluginChangeEvent(detail);
};

/**
 * Initializes the global plugin runtime, attaches the `jotbrink:plugins-changed`
 * listener, and loads all enabled plugins once on app startup.
 */
export async function initPluginLoader(
  overrides?: PluginLoaderOverrides
): Promise<() => void> {
  if (overrides) {
    currentOverrides = overrides;
  }
  installPluginRuntimeGlobal();

  initRefCount += 1;
  if (typeof window !== 'undefined' && !windowEventBound) {
    window.addEventListener(PLUGINS_CHANGED_EVENT, onWindowPluginsChanged);
    windowEventBound = true;
  }

  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    initRefCount = Math.max(0, initRefCount - 1);
    if (initRefCount === 0 && typeof window !== 'undefined' && windowEventBound) {
      window.removeEventListener(PLUGINS_CHANGED_EVENT, onWindowPluginsChanged);
      windowEventBound = false;
    }
  };

  await syncPluginsFromServer(currentOverrides);

  return dispose;
}

/**
 * Resets all active plugins and loader state (intended for automated tests).
 */
export async function resetPluginLoaderForTests(): Promise<void> {
  for (const id of Array.from(activeRuntimes.keys())) {
    await deactivatePlugin(id);
  }
  runtimeStates.clear();
  initialized = false;
  loading = false;
  initRefCount = 0;
  currentOverrides = {};
  if (typeof window !== 'undefined' && windowEventBound) {
    window.removeEventListener(PLUGINS_CHANGED_EVENT, onWindowPluginsChanged);
    windowEventBound = false;
  }
  emitSnapshot();
}
