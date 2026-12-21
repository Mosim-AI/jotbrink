import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import {
  getExtensionRegistrySnapshot,
  registerCommand,
  registerExportFormat,
  registerInspectorSection,
  registerJotbrinkExtension,
  registerNodeCardRenderer,
  registerOverlay,
  registerSidePanel,
  registerToolbarAction,
  resetExtensionRegistry,
  resolveLocalizedExtensionText,
  subscribeExtensionRegistry,
} from '../core/extensions';
import { createBlankWorkbook } from '../core/treeOps';
import { parseWorkbookFromJson } from '../io/jsonCodec';
import {
  normalizeServerPlugins,
  runPluginShutdownHooks,
  type ServerPlugin,
} from '../../server/pluginHooks';
import { createJotbrinkServer } from '../../server/serve';

describe('Stage 5A — Frontend Extension Registry & Workbook Extension Metadata', () => {
  afterEach(() => {
    resetExtensionRegistry();
  });

  it('maintains snapshot referential stability and notifies subscribers on mutations', () => {
    const listener = vi.fn();
    const unsub = subscribeExtensionRegistry(listener);

    const snap1 = getExtensionRegistrySnapshot();
    const snap2 = getExtensionRegistrySnapshot();
    expect(snap1).toBe(snap2);
    expect(snap1.nodeCardRenderers).toHaveLength(0);

    const dispose = registerOverlay({
      id: 'sample-overlay',
      render: () => null,
    });

    const snap3 = getExtensionRegistrySnapshot();
    expect(snap3).not.toBe(snap1);
    expect(snap3.overlays).toHaveLength(1);
    expect(listener).toHaveBeenCalledTimes(1);

    dispose();
    const snap4 = getExtensionRegistrySnapshot();
    expect(snap4).not.toBe(snap3);
    expect(snap4.overlays).toHaveLength(0);
    expect(listener).toHaveBeenCalledTimes(2);

    unsub();
  });

  it('sorts extensions deterministically by order then id and protects overwritten entries on stale dispose', () => {
    const disposeB = registerToolbarAction({ id: 'b-action', order: 20, render: () => null });
    const disposeA = registerToolbarAction({ id: 'a-action', order: 20, render: () => null });
    const disposeFirst = registerToolbarAction({ id: 'z-first', order: 5, render: () => null });

    expect(getExtensionRegistrySnapshot().toolbarActions.map((x) => x.id)).toEqual([
      'z-first',
      'a-action',
      'b-action',
    ]);

    // Overwrite same id with a newer implementation; old disposer must not remove the new entry
    const replacementRender = () => null;
    const disposeBReplacement = registerToolbarAction({
      id: 'b-action',
      order: 1,
      render: replacementRender,
    });
    disposeB();
    expect(getExtensionRegistrySnapshot().toolbarActions.map((x) => x.id)).toEqual([
      'b-action',
      'z-first',
      'a-action',
    ]);

    disposeBReplacement();
    disposeA();
    disposeFirst();
    expect(getExtensionRegistrySnapshot().toolbarActions).toHaveLength(0);
  });

  it('registers all 7 slots via registerJotbrinkExtension bundle and tears down cleanly once', () => {
    const onMount = vi.fn();
    const onUnmount = vi.fn();

    const dispose = registerJotbrinkExtension({
      id: 'bundle-demo',
      name: 'Demo Bundle',
      version: '1.0.0',
      nodeCardRenderers: [{ id: 'card-1', match: () => true, render: () => null }],
      overlays: [{ id: 'overlay-1', render: () => null }],
      sidePanels: [{ id: 'panel-1', render: () => null }],
      toolbarActions: [{ id: 'toolbar-1', render: () => null }],
      inspectorSections: [{ id: 'inspector-1', tab: 'topic', render: () => null }],
      exportFormats: [{ id: 'export-1', label: 'Demo Export', export: () => {} }],
      commands: [{ id: 'cmd-1', label: 'Demo Command', run: () => {} }],
      onMount,
      onUnmount,
    });

    expect(onMount).toHaveBeenCalledTimes(1);
    const snap = getExtensionRegistrySnapshot();
    expect(snap.extensions).toEqual([{ id: 'bundle-demo', name: 'Demo Bundle', version: '1.0.0' }]);
    expect(snap.nodeCardRenderers).toHaveLength(1);
    expect(snap.overlays).toHaveLength(1);
    expect(snap.sidePanels).toHaveLength(1);
    expect(snap.toolbarActions).toHaveLength(1);
    expect(snap.inspectorSections).toHaveLength(1);
    expect(snap.exportFormats).toHaveLength(1);
    expect(snap.commands).toHaveLength(1);

    // Individual helpers also work alongside bundles
    const d1 = registerNodeCardRenderer({ id: 'card-2', match: () => false, render: () => null });
    const d2 = registerSidePanel({ id: 'panel-2', render: () => null });
    const d3 = registerInspectorSection({ id: 'inspector-2', tab: 'sheet', render: () => null });
    const d4 = registerExportFormat({ id: 'export-2', label: 'Ex 2', export: () => {} });
    const d5 = registerCommand({ id: 'cmd-2', label: 'Cmd 2', run: () => {} });
    expect(getExtensionRegistrySnapshot().commands).toHaveLength(2);

    dispose();
    // Second call must be a no-op
    dispose();
    expect(onUnmount).toHaveBeenCalledTimes(1);
    expect(getExtensionRegistrySnapshot().extensions).toHaveLength(0);
    expect(getExtensionRegistrySnapshot().commands.map((c) => c.id)).toEqual(['cmd-2']);

    d1();
    d2();
    d3();
    d4();
    d5();
    expect(getExtensionRegistrySnapshot().commands).toHaveLength(0);
  });

  it('resolves localized extension text across en, zh-TW, and zh-CN', () => {
    const labelFn = (locale: string) =>
      locale === 'zh-TW' ? '擴充動作' : locale === 'zh-CN' ? '扩展动作' : 'Extension Action';

    expect(resolveLocalizedExtensionText(labelFn, 'en')).toBe('Extension Action');
    expect(resolveLocalizedExtensionText(labelFn, 'zh-TW')).toBe('擴充動作');
    expect(resolveLocalizedExtensionText(labelFn, 'zh-CN')).toBe('扩展动作');
    expect(resolveLocalizedExtensionText('Static Label', 'en')).toBe('Static Label');
    expect(resolveLocalizedExtensionText(undefined, 'en', 'Fallback')).toBe('Fallback');
  });

  it('preserves TopicNode, Sheet, and Workbook extensions through JSON round-trip', () => {
    const wb = createBlankWorkbook('Extension Roundtrip');
    wb.extensions = { 'org.demo.wb': { pinned: true } };
    const sheet = wb.sheets[0];
    sheet.extensions = { 'org.demo.sheet': { gridSnap: 16 } };
    sheet.topics[sheet.rootTopicId].extensions = {
      'org.demo.node': { tagCount: 3, metadata: { source: 'unit-test' } },
    };

    const roundTripped = parseWorkbookFromJson(JSON.stringify(wb));
    expect(roundTripped.extensions).toEqual({ 'org.demo.wb': { pinned: true } });
    expect(roundTripped.sheets[0].extensions).toEqual({ 'org.demo.sheet': { gridSnap: 16 } });
    expect(roundTripped.sheets[0].topics[roundTripped.sheets[0].rootTopicId].extensions).toEqual({
      'org.demo.node': { tagCount: 3, metadata: { source: 'unit-test' } },
    });
  });
});

describe('Stage 5A — Backend Server Plugin Hooks & createJotbrinkServer', () => {
  it('deduplicates plugins by id and isolates failing shutdown hooks', async () => {
    const normalized = normalizeServerPlugins([
      { id: 'dup', version: '1.0.0' },
      { id: 'other', version: '1.0.0' },
      { id: 'dup', version: '2.0.0' },
    ]);
    expect(normalized).toHaveLength(2);
    expect(normalized.find((p) => p.id === 'dup')?.version).toBe('2.0.0');

    const secondShutdown = vi.fn();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await runPluginShutdownHooks(
        [
          {
            id: 'failing',
            onShutdown: () => {
              throw new Error('simulated failure');
            },
          },
          {
            id: 'healthy',
            onShutdown: secondShutdown,
          },
        ],
        'test',
        {
          mode: 'standalone',
          projectRoot: process.cwd(),
          getHost: () => '127.0.0.1',
          getPort: () => 0,
        }
      );
      expect(secondShutdown).toHaveBeenCalledTimes(1);
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('serves pre-core/post-core HTTP plugin routes, custom WebSocket upgrades, and lifecycle hooks alongside core APIs', async () => {
    const onServerReady = vi.fn();
    const onShutdown = vi.fn();
    const echoWss = new WebSocketServer({ noServer: true });
    echoWss.on('connection', (ws) => {
      ws.on('message', (data) => {
        ws.send(`echo:${data.toString()}`);
      });
    });

    const prePlugin: ServerPlugin = {
      id: 'pre-ext',
      phase: 'pre-core',
      handleHttp(req, res) {
        if (req.url === '/api/ext/pre') {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ ok: true, phase: 'pre-core' }));
          return true;
        }
        return false;
      },
    };

    const postPlugin: ServerPlugin = {
      id: 'demo-ext',
      phase: 'post-core',
      onServerReady,
      handleHttp(req, res, ctx) {
        if (req.url === '/api/ext/ping') {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ ok: true, plugin: 'demo-ext', port: ctx.getPort() }));
          return true;
        }
        return false;
      },
      handleWsUpgrade(req, socket, head) {
        const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
        if (pathname !== '/ws/ext/echo') return false;
        echoWss.handleUpgrade(req, socket, head, (ws) => {
          echoWss.emit('connection', ws, req);
        });
        return true;
      },
      onShutdown(reason) {
        onShutdown(reason);
        echoWss.close();
      },
    };

    const instance = createJotbrinkServer({
      host: '127.0.0.1',
      port: 0,
      skipPidFile: true,
      skipLegacyMigration: true,
      registerProcessSignals: false,
      exitProcessOnShutdown: false,
      plugins: [prePlugin, postPlugin],
    });

    const { port, url } = await instance.start();
    try {
      expect(port).toBeGreaterThan(0);
      expect(onServerReady).toHaveBeenCalledTimes(1);

      // 1. Core runtime status still works and reports active plugin ids
      const statusRes = await fetch(`${url}/api/runtime/status`);
      expect(statusRes.status).toBe(200);
      const statusJson = (await statusRes.json()) as { ok: boolean; port: number; plugins?: string[] };
      expect(statusJson.ok).toBe(true);
      expect(statusJson.port).toBe(port);
      expect(statusJson.plugins).toEqual(['pre-ext', 'demo-ext']);

      // 2. Pre-core plugin route works
      const preRes = await fetch(`${url}/api/ext/pre`);
      expect(preRes.status).toBe(200);
      expect(await preRes.json()).toEqual({ ok: true, phase: 'pre-core' });

      // 3. Post-core plugin route works and receives live port from ctx
      const pingRes = await fetch(`${url}/api/ext/ping`);
      expect(pingRes.status).toBe(200);
      expect(await pingRes.json()).toEqual({ ok: true, plugin: 'demo-ext', port });

      // 4. Plugin WebSocket upgrade works on /ws/ext/echo
      const echoReply = await new Promise<string>((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/ext/echo`);
        ws.once('error', reject);
        ws.once('open', () => ws.send('hello'));
        ws.once('message', (msg) => {
          ws.close();
          resolve(msg.toString());
        });
      });
      expect(echoReply).toBe('echo:hello');

      // 5. Core realtime collaboration WebSocket still works on /ws/collab simultaneously
      const collabConnected = await new Promise<boolean>((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/collab`, { origin: url });
        ws.once('error', reject);
        ws.once('open', () => {
          ws.close();
          resolve(true);
        });
      });
      expect(collabConnected).toBe(true);
    } finally {
      await instance.close('test-close');
    }

    expect(onShutdown).toHaveBeenCalledWith('test-close');
  });
});
