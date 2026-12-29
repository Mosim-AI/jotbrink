import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PluginErrorBoundary } from '../components/Plugins/PluginErrorBoundary';
import { PluginWorkspaceHost } from '../components/Plugins/PluginWorkspaceHost';
import {
  getExtensionRegistrySnapshot,
  getWorkspaceViewById,
  isPluginViewMode,
  parsePluginViewId,
  registerWorkspaceView,
  resetExtensionRegistry,
  toPluginViewMode,
  type WorkspaceViewContext,
} from '../core/extensions';
import { createPluginHostBridge, installPluginRuntimeGlobal } from '../core/plugins/hostBridge';
import type { JotbrinkPluginManifest } from '../core/plugins/manifest';
import {
  activatePlugin,
  deactivatePlugin,
  disablePluginFromHost,
  getPluginLoaderSnapshot,
  handlePluginChangeEvent,
  initPluginLoader,
  isSafePluginAssetUrl,
  PLUGINS_CHANGED_EVENT,
  resetPluginLoaderForTests,
  syncPluginsFromServer,
} from '../core/plugins/pluginLoader';
import {
  JOTBRINK_PLUGIN_RUNTIME_GLOBAL_KEY,
  type JotbrinkPluginHostApi,
  type PluginInstallInfoSnapshot,
} from '../core/plugins/sdkTypes';
import { BUILTIN_THEMES } from '../core/themes';
import {
  addChildTopic,
  addFloatingTopic,
  addSiblingTopic,
  createBlankWorkbook,
  createNewSheet,
  createRootTopic,
  getActiveSheet,
} from '../core/treeOps';
import { setActiveLocale, type ResolvedLocale } from '../i18n';
import { useSettingsStore } from '../store/useSettingsStore';
import { useWorkbookStore } from '../store/useWorkbookStore';

const ORIGINAL_INITIAL_LOCALE = useSettingsStore.getInitialState().settings.locale;

function setTestLocale(locale: ResolvedLocale): void {
  setActiveLocale(locale);
  const current = useSettingsStore.getState();
  useSettingsStore.setState({
    settings: { ...current.settings, locale },
  });
  useSettingsStore.getInitialState().settings.locale = locale;
}

function makeTestManifest(overrides: Partial<JotbrinkPluginManifest> = {}): JotbrinkPluginManifest {
  return {
    id: 'demo-waterfall',
    name: 'Demo Waterfall',
    version: '1.0.0',
    apiVersion: '1',
    description: 'Test plugin for Wave 2A runtime verification',
    author: 'Jotbrink Test',
    entry: 'index.mjs',
    styles: ['styles.css'],
    permissions: [
      'workbook:read',
      'workbook:write',
      'view:workspace',
      'ui:command',
      'settings:own',
    ],
    settingsSchema: [
      {
        key: 'defaultColumns',
        type: 'select',
        label: 'Columns',
        default: 'auto',
        options: [
          { value: 'auto', label: 'Auto' },
          { value: '2', label: '2' },
        ],
      },
      {
        key: 'compactMode',
        type: 'boolean',
        label: 'Compact',
        default: false,
      },
    ],
    ...overrides,
  };
}

function makeInstallInfo(
  manifest: JotbrinkPluginManifest,
  overrides: Partial<PluginInstallInfoSnapshot> = {}
): PluginInstallInfoSnapshot {
  return {
    id: manifest.id,
    manifest,
    enabled: true,
    sourceType: 'official',
    installedAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
    config: { defaultColumns: 'auto', compactMode: false },
    assetsBaseUrl: `/api/plugins/assets/${manifest.id}/`,
    entryUrl: `/api/plugins/assets/${manifest.id}/index.mjs`,
    styleUrls: [`/api/plugins/assets/${manifest.id}/styles.css`],
    ...overrides,
  };
}

function resetWorkbookWithTwoSheets() {
  const wb = createBlankWorkbook('Plugin Runtime Test');
  const secondSheet = createNewSheet('Second Sheet');
  wb.sheets.push(secondSheet);
  const sheet1 = wb.sheets[0];
  useWorkbookStore.setState({
    workbook: wb,
    openWorkbookIds: [wb.id],
    openWorkbooks: { [wb.id]: wb },
    leftWorkbookId: wb.id,
    rightWorkbookId: null,
    splitMode: 'off',
    notePaneOpen: false,
    inspectorOpen: true,
    viewMode: 'canvas',
    secondaryViewKind: 'tree-table',
    selectedTopicId: sheet1.rootTopicId,
    selectedTopicIds: [sheet1.rootTopicId],
    lightboxImage: null,
    toastMessage: null,
    past: [],
    future: [],
  });
  return { wb, sheet1, sheet2: secondSheet };
}

beforeEach(() => {
  resetExtensionRegistry();
  setTestLocale('en');
});

afterEach(async () => {
  await resetPluginLoaderForTests();
  resetExtensionRegistry();
  setActiveLocale(null);
  useSettingsStore.getInitialState().settings.locale = ORIGINAL_INITIAL_LOCALE;
  vi.restoreAllMocks();
});

describe('Wave 2A: Plugin SDK Runtime, Host Bridge, Dynamic Loader & Workspace Host', () => {
  it('exposes Host React singleton on globalThis and stamps createdAt on newly created topics', () => {
    const runtime = installPluginRuntimeGlobal();
    const globalRuntime = (globalThis as Record<string, unknown>)[
      JOTBRINK_PLUGIN_RUNTIME_GLOBAL_KEY
    ];
    expect(globalRuntime).toBe(runtime);
    expect(runtime.apiVersion).toBe('1');
    expect(runtime.React).toBe(React);

    const wb = createBlankWorkbook('Timestamp Check');
    const sheet = getActiveSheet(wb);
    const root = sheet.topics[sheet.rootTopicId];
    expect(typeof root.createdAt).toBe('number');
    expect(root.createdAt).toBeGreaterThan(0);

    const childId = addChildTopic(sheet, sheet.rootTopicId, { title: 'Child' })!;
    const sibId = addSiblingTopic(sheet, childId, 'after', { title: 'Sibling' })!;
    const floatId = addFloatingTopic(sheet, 100, 120, 'Floating');
    expect(typeof sheet.topics[childId].createdAt).toBe('number');
    expect(typeof sheet.topics[sibId].createdAt).toBe('number');
    expect(typeof sheet.topics[floatId].createdAt).toBe('number');

    const emptySheet = createNewSheet('Empty');
    emptySheet.topics = {};
    emptySheet.rootTopicId = '';
    const newRootId = createRootTopic(emptySheet, { title: 'Fresh Root' });
    expect(typeof emptySheet.topics[newRootId].createdAt).toBe('number');
  });

  it('registers, sorts, resolves, and cleans up WorkspaceViewExtension slot', () => {
    expect(isPluginViewMode('canvas')).toBe(false);
    expect(isPluginViewMode('outliner')).toBe(false);
    expect(isPluginViewMode('plugin:')).toBe(false);
    expect(isPluginViewMode('plugin:demo:waterfall')).toBe(true);
    expect(parsePluginViewId('plugin:demo:waterfall')).toBe('demo:waterfall');
    expect(parsePluginViewId('canvas')).toBeNull();
    expect(toPluginViewMode('demo:waterfall')).toBe('plugin:demo:waterfall');
    expect(toPluginViewMode('plugin:demo:waterfall')).toBe('plugin:demo:waterfall');

    const unregB = registerWorkspaceView({
      id: 'b-view',
      pluginId: 'b',
      title: 'B View',
      order: 20,
      render: () => React.createElement('div', null, 'B'),
    });
    const unregA = registerWorkspaceView({
      id: 'a-view',
      pluginId: 'a',
      title: (loc) => (loc === 'zh-TW' ? 'A 視圖' : 'A View'),
      order: 10,
      render: () => React.createElement('div', null, 'A'),
    });

    const snap = getExtensionRegistrySnapshot();
    expect(snap.workspaceViews.map((v) => v.id)).toEqual(['a-view', 'b-view']);
    expect(getWorkspaceViewById('a-view')?.pluginId).toBe('a');

    unregA();
    expect(getExtensionRegistrySnapshot().workspaceViews.map((v) => v.id)).toEqual(['b-view']);
    unregB();
    expect(getExtensionRegistrySnapshot().workspaceViews).toEqual([]);
  });

  it('enforces manifest permissions and supports cross-sheet undoable mutations + 4-pane coordination', async () => {
    const { sheet1, sheet2 } = resetWorkbookWithTwoSheets();
    const topic1 = sheet1.topics[sheet1.rootTopicId].childrenIds[0];
    const topic2 = sheet2.topics[sheet2.rootTopicId].childrenIds[0];

    // Permission guard test: read-only manifest cannot write or register workspace views
    const roBridge = createPluginHostBridge({
      manifest: makeTestManifest({
        id: 'readonly-plugin',
        permissions: ['workbook:read'],
      }),
    });
    expect(roBridge.hostApi.hasPermission('workbook:read')).toBe(true);
    expect(roBridge.hostApi.hasPermission('workbook:write')).toBe(false);
    expect(() => roBridge.hostApi.updateTopic(topic1, { title: 'Blocked' })).toThrow(
      /workbook:write/
    );
    expect(() =>
      roBridge.hostApi.registerWorkspaceView({ id: 'v', title: 'V' })
    ).toThrow(/view:workspace/);
    expect(() =>
      roBridge.hostApi.registerCommand({ id: 'c', title: 'C', run: () => {} })
    ).toThrow(/ui:command/);
    await expect(roBridge.hostApi.updateSettings({ a: 1 })).rejects.toThrow(/settings:own/);
    roBridge.dispose();

    // Full-permission bridge
    const persistedCalls: Array<{ id: string; cfg: Record<string, unknown> }> = [];
    const bridge = createPluginHostBridge({
      manifest: makeTestManifest(),
      initialConfig: { compactMode: false },
      persistConfig: async (id, cfg) => {
        persistedCalls.push({ id, cfg });
        return cfg;
      },
    });
    const api = bridge.hostApi;

    // Cross-sheet batch update in a single undoable commit
    const updatedCount = api.batchUpdateTopics(
      [
        { sheetId: sheet1.id, topicId: topic1 },
        { sheetId: sheet2.id, topicId: topic2 },
      ],
      {
        addLabels: ['#reading', 'waterfall'],
        priority: 2,
        taskStatus: 'in-progress',
      }
    );
    expect(updatedCount).toBe(2);

    const wbAfter = api.getWorkbook();
    expect(wbAfter.sheets[0].topics[topic1].labels).toEqual(['reading', 'waterfall']);
    expect(wbAfter.sheets[0].topics[topic1].markers).toEqual(['priority-2']);
    expect(wbAfter.sheets[0].topics[topic1].taskStatus).toBe('in-progress');
    expect(wbAfter.sheets[1].topics[topic2].labels).toEqual(['reading', 'waterfall']);
    expect(wbAfter.sheets[1].topics[topic2].markers).toEqual(['priority-2']);

    // Single Undo rolls back the entire cross-sheet batch atomically
    useWorkbookStore.getState().undo();
    expect(api.getWorkbook().sheets[0].topics[topic1].labels).toBeUndefined();
    expect(api.getWorkbook().sheets[1].topics[topic2].labels).toBeUndefined();

    // Task status cycle + priority + label helpers
    expect(api.cycleTopicTaskStatus(topic1)).toBe('todo');
    expect(api.cycleTopicTaskStatus(topic1)).toBe('in-progress');
    expect(api.setTopicPriority(topic1, 1)).toBe(true);
    expect(api.addTopicLabel(topic1, 'x-post')).toBe(true);
    expect(api.removeTopicLabel(topic1, 'x-post')).toBe(true);
    expect(api.getActiveSheet().topics[topic1].markers).toEqual(['priority-1']);

    // Opening MD Note from plugin MUST NOT close the right Inspector!
    expect(useWorkbookStore.getState().inspectorOpen).toBe(true);
    api.openNoteForTopic(topic2, { sheetId: sheet2.id, pin: true });
    expect(useWorkbookStore.getState().notePaneOpen).toBe(true);
    expect(useWorkbookStore.getState().inspectorOpen).toBe(true);
    expect(useWorkbookStore.getState().workbook.activeSheetId).toBe(sheet2.id);
    expect(useWorkbookStore.getState().notePinnedTarget).toEqual({
      workbookId: wbAfter.id,
      sheetId: sheet2.id,
      topicId: topic2,
    });

    // Focus topic switches sheet and emits focus signal
    api.focusTopicOnCanvas(topic1, sheet1.id);
    expect(useWorkbookStore.getState().workbook.activeSheetId).toBe(sheet1.id);
    expect(useWorkbookStore.getState().selectedTopicId).toBe(topic1);
    expect(useWorkbookStore.getState().focusTopicSignal?.topicId).toBe(topic1);

    // Lightbox & Toast
    api.openLightbox({ dataUrl: 'data:image/png;base64,AA==', name: 'pic.png' });
    expect(useWorkbookStore.getState().lightboxImage?.name).toBe('pic.png');
    api.showToast('Saved!');
    expect(useWorkbookStore.getState().toastMessage).toBe('Saved!');

    // Settings persistence & live listener
    const receivedSettings: Array<Readonly<Record<string, unknown>>> = [];
    api.subscribeSettings((s) => receivedSettings.push(s));
    const saved = await api.updateSettings({ compactMode: true });
    expect(saved.compactMode).toBe(true);
    expect(persistedCalls).toHaveLength(1);
    expect(receivedSettings).toHaveLength(1);
    expect(receivedSettings[0].compactMode).toBe(true);

    // Extension registrations are cleaned up on dispose
    api.registerWorkspaceView({
      id: 'waterfall',
      title: 'Waterfall',
      titleI18n: { 'zh-TW': '瀑布流' },
      icon: 'layout-grid',
      render: () => React.createElement('div', null, 'WF'),
    });
    api.registerCommand({
      id: 'open-wf',
      title: 'Open Waterfall',
      run: () => {},
    });
    expect(getExtensionRegistrySnapshot().workspaceViews.map((v) => v.id)).toEqual([
      'demo-waterfall:waterfall',
    ]);
    expect(getExtensionRegistrySnapshot().commands.map((c) => c.id)).toEqual([
      'demo-waterfall:open-wf',
    ]);

    bridge.dispose();
    expect(getExtensionRegistrySnapshot().workspaceViews).toEqual([]);
    expect(getExtensionRegistrySnapshot().commands).toEqual([]);
  });

  it('validates plugin asset URLs strictly and manages hot activate / config / deactivate lifecycle', async () => {
    resetWorkbookWithTwoSheets();

    expect(isSafePluginAssetUrl('/api/plugins/assets/demo-waterfall/index.mjs', 'demo-waterfall')).toBe(true);
    expect(isSafePluginAssetUrl('/api/plugins/assets/other-plugin/index.mjs', 'demo-waterfall')).toBe(false);
    expect(isSafePluginAssetUrl('/api/plugins/assets/demo-waterfall/../secret.js', 'demo-waterfall')).toBe(false);
    expect(isSafePluginAssetUrl('https://evil.example/index.mjs', 'demo-waterfall')).toBe(false);
    expect(isSafePluginAssetUrl('//evil.example/index.mjs', 'demo-waterfall')).toBe(false);

    const manifest = makeTestManifest();
    const info = makeInstallInfo(manifest);
    const disposedSpy = vi.fn();
    const deactivatedSpy = vi.fn();
    let capturedApi: JotbrinkPluginHostApi | null = null;
    const settingsUpdates: Array<Record<string, unknown>> = [];

    const ok = await activatePlugin(info, {
      importModuleImpl: async () => ({
        activate(hostApi: JotbrinkPluginHostApi) {
          capturedApi = hostApi;
          hostApi.subscribeSettings((s) => settingsUpdates.push({ ...s }));
          hostApi.registerWorkspaceView({
            id: 'waterfall',
            title: 'Waterfall',
            render: (ctx) =>
              React.createElement(
                'div',
                { 'data-compact': String(ctx.settings.compactMode) },
                `Topics:${Object.keys(ctx.sheet.topics).length}`
              ),
          });
          return () => disposedSpy();
        },
        deactivate() {
          deactivatedSpy();
        },
      }),
    });

    expect(ok).toBe(true);
    expect(capturedApi).not.toBeNull();
    expect(getPluginLoaderSnapshot().plugins['demo-waterfall']?.status).toBe('active');
    expect(getWorkspaceViewById('demo-waterfall:waterfall')).toBeDefined();

    // Activate view in both primary and secondary panes
    useWorkbookStore.getState().setViewMode('plugin:demo-waterfall:waterfall');
    useWorkbookStore.getState().setSecondaryViewKind('plugin:demo-waterfall:waterfall');

    // Hot config update via marketplace event (no reload!)
    await handlePluginChangeEvent({
      action: 'config',
      pluginId: 'demo-waterfall',
      plugin: { ...info, config: { defaultColumns: '2', compactMode: true } },
    });
    expect(settingsUpdates).toHaveLength(1);
    expect(settingsUpdates[0].compactMode).toBe(true);
    expect(disposedSpy).not.toHaveBeenCalled();

    // Hot deactivate cleans up extensions and safely falls back active views
    await deactivatePlugin('demo-waterfall');
    expect(disposedSpy).toHaveBeenCalledTimes(1);
    expect(deactivatedSpy).toHaveBeenCalledTimes(1);
    expect(getWorkspaceViewById('demo-waterfall:waterfall')).toBeUndefined();
    expect(useWorkbookStore.getState().viewMode).toBe('canvas');
    expect(useWorkbookStore.getState().secondaryViewKind).toBe('tree-table');
    expect(getPluginLoaderSnapshot().plugins['demo-waterfall']?.status).toBe('disabled');
  });

  it('rolls back cleanly when a plugin throws during activate and supports disablePluginFromHost', async () => {
    resetWorkbookWithTwoSheets();
    const manifest = makeTestManifest({ id: 'broken-plugin', name: 'Broken Plugin' });
    const info = makeInstallInfo(manifest);
    const consoleErrSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const ok = await activatePlugin(info, {
      importModuleImpl: async () => ({
        activate(hostApi: JotbrinkPluginHostApi) {
          // Registers a view then crashes before finishing activation
          hostApi.registerWorkspaceView({ id: 'partial', title: 'Partial' });
          throw new Error('Simulated init boom');
        },
      }),
    });

    expect(ok).toBe(false);
    expect(getWorkspaceViewById('broken-plugin:partial')).toBeUndefined();
    expect(getPluginLoaderSnapshot().plugins['broken-plugin']?.status).toBe('error');
    expect(getPluginLoaderSnapshot().plugins['broken-plugin']?.error).toContain('Simulated init boom');
    consoleErrSpy.mockRestore();

    // Test syncPluginsFromServer + disablePluginFromHost
    const goodManifest = makeTestManifest({ id: 'sync-plugin', name: 'Sync Plugin' });
    const goodInfo = makeInstallInfo(goodManifest);
    const fetchMock = vi.fn(async (url: RequestInfo | URL) => {
      const urlStr = String(url);
      if (urlStr === '/api/plugins/installed') {
        return new Response(JSON.stringify({ ok: true, plugins: [goodInfo] }), { status: 200 });
      }
      if (urlStr === '/api/plugins/toggle') {
        return new Response(
          JSON.stringify({ ok: true, plugin: { ...goodInfo, enabled: false } }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 404 });
    });

    await syncPluginsFromServer({
      fetchImpl: fetchMock as unknown as typeof fetch,
      importModuleImpl: async () => ({
        activate(hostApi: JotbrinkPluginHostApi) {
          hostApi.registerWorkspaceView({ id: 'main', title: 'Sync View' });
        },
      }),
    });

    expect(getPluginLoaderSnapshot().initialized).toBe(true);
    expect(getPluginLoaderSnapshot().plugins['sync-plugin']?.status).toBe('active');
    expect(getWorkspaceViewById('sync-plugin:main')).toBeDefined();

    const persisted = await disablePluginFromHost('sync-plugin', {
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(persisted).toBe(true);
    expect(getWorkspaceViewById('sync-plugin:main')).toBeUndefined();
    expect(getPluginLoaderSnapshot().plugins['sync-plugin']?.status).toBe('disabled');
  });

  it('renders PluginWorkspaceHost with active view, unavailable fallback, and PluginErrorBoundary', () => {
    const { wb, sheet1 } = resetWorkbookWithTwoSheets();
    const theme = BUILTIN_THEMES[0];
    const baseCtx: WorkspaceViewContext = {
      workbook: wb,
      sheet: sheet1,
      theme,
      isDark: false,
      locale: 'en',
      pane: 'right',
      isSecondaryView: true,
      isActivePane: false,
      selectedTopicId: sheet1.rootTopicId,
      selectedTopicIds: [sheet1.rootTopicId],
      requestActivatePane: () => {},
    };

    // Unavailable view renders friendly fallback
    const missingHtml = renderToStaticMarkup(
      React.createElement(PluginWorkspaceHost, {
        viewId: 'nonexistent:view',
        ctx: baseCtx,
        onFallbackToCanvas: () => {},
      })
    );
    expect(missingHtml).toContain('data-plugin-view-unavailable="nonexistent:view"');
    expect(missingHtml).toContain('Plugin view unavailable');
    expect(missingHtml).toContain('Return to Canvas');

    // Registered React view renders inside PluginWorkspaceHost
    const unreg = registerWorkspaceView({
      id: 'demo:board',
      pluginId: 'demo',
      title: 'Demo Board',
      icon: 'layout-grid',
      render: (ctx) =>
        React.createElement('div', { 'data-demo-board': ctx.sheet.id }, 'Hello Waterfall'),
    });
    const renderedHtml = renderToStaticMarkup(
      React.createElement(PluginWorkspaceHost, {
        viewId: 'demo:board',
        ctx: baseCtx,
        onFallbackToCanvas: () => {},
      })
    );
    expect(renderedHtml).toContain('data-plugin-workspace-host="demo:board"');
    expect(renderedHtml).toContain('Hello Waterfall');
    // Secondary split pane already has its own WorkspacePane header close button
    expect(renderedHtml).not.toContain('data-plugin-primary-close="demo:board"');

    // Primary pane includes subtle floating close button returning to canvas
    const primaryHtml = renderToStaticMarkup(
      React.createElement(PluginWorkspaceHost, {
        viewId: 'demo:board',
        ctx: { ...baseCtx, pane: 'left', isSecondaryView: false },
        onFallbackToCanvas: () => {},
      })
    );
    expect(primaryHtml).toContain('Hello Waterfall');
    expect(primaryHtml).toContain('data-plugin-primary-close="demo:board"');
    unreg();

    // PluginErrorBoundary renders children when healthy and exposes error state structure
    const healthyHtml = renderToStaticMarkup(
      React.createElement(
        PluginErrorBoundary,
        { pluginId: 'demo', pluginName: 'Demo Plugin', isDark: false },
        React.createElement('span', null, 'Safe Content')
      )
    );
    expect(healthyHtml).toContain('Safe Content');
    const derived = PluginErrorBoundary.getDerivedStateFromError(new Error('Boom!'));
    expect(derived).toEqual({ hasError: true, errorMessage: 'Boom!' });
  });

  it('keeps plugins-changed listener active across React StrictMode double initPluginLoader()', async () => {
    const fakeWindow = new EventTarget();
    const prevWindow = (globalThis as Record<string, unknown>).window;
    (globalThis as Record<string, unknown>).window = fakeWindow;

    const activateSpy = vi.fn((hostApi: JotbrinkPluginHostApi) => {
      hostApi.registerWorkspaceView({
        id: 'waterfall',
        title: 'Waterfall',
        render: () => null,
      });
    });

    const overrides = {
      fetchImpl: vi.fn(async () =>
        new Response(JSON.stringify({ ok: true, plugins: [] }), { status: 200 })
      ) as unknown as typeof fetch,
      importModuleImpl: vi.fn(async () => ({ activate: activateSpy })),
    };

    try {
      const dispose1 = await initPluginLoader(overrides);
      const dispose2 = await initPluginLoader(overrides);
      // Simulate StrictMode unmounting the first mount while the second stays mounted
      dispose1();

      const info = makeInstallInfo(makeTestManifest({ permissions: ['view:workspace'] }));
      fakeWindow.dispatchEvent(
        new CustomEvent(PLUGINS_CHANGED_EVENT, {
          detail: { action: 'install', pluginId: info.id, plugin: info },
        })
      );

      // Flush async activation triggered by the event listener
      await vi.waitFor(() => {
        expect(activateSpy).toHaveBeenCalledTimes(1);
      });
      expect(getWorkspaceViewById(`${info.id}:waterfall`)).toBeDefined();

      // Calling dispose1 twice must not decrement refcount below dispose2
      dispose1();
      expect(getPluginLoaderSnapshot().plugins[info.id]?.status).toBe('active');

      // Disposing the last mount cleanly detaches the listener
      dispose2();
      activateSpy.mockClear();
      fakeWindow.dispatchEvent(
        new CustomEvent(PLUGINS_CHANGED_EVENT, {
          detail: { action: 'install', pluginId: info.id, plugin: info },
        })
      );
      await new Promise((r) => setTimeout(r, 15));
      expect(activateSpy).not.toHaveBeenCalled();
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = prevWindow;
      }
    }
  });
});
