import fs from 'node:fs/promises';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { createJotbrinkServer } from '../../server/serve';
import { createJotbrinkLocalApiPlugin } from '../../server/vitePlugin';
import * as collab from '../../server/collabControlHandler';
import { handleWorkbooksHttp } from '../../server/workbooksHandler';
import { handleSettingsHttp } from '../../server/settingsHandler';
import { resetBridgeCoordinatorForTests } from '../../server/mcpBridgeHandler';
import { createBlankWorkbook } from '../core/treeOps';
import * as storage from '../store/storage';
import { useSettingsStore } from '../store/useSettingsStore';

type Headers = http.OutgoingHttpHeaders;
const tunnel = {
  origin: 'https://demo.trycloudflare.com',
  host: 'demo.trycloudflare.com',
  'cf-connecting-ip': '192.0.2.11',
};
const serve = {
  origin: 'https://team.example:8443',
  'x-forwarded-host': 'team.example:8443',
  'x-forwarded-proto': 'https',
  'tailscale-user-login': 'test',
};

describe('Endpoint permissions across HTTP, bridge and realtime collaboration', () => {
  let root: string;
  let instance: ReturnType<typeof createJotbrinkServer>;
  let url: string;
  let local: Headers;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'jotbrink-endpoints-'));
    vi.stubEnv('JOTBRINK_CONFIG_DIR', root);
    vi.stubEnv('JOTBRINK_TRUSTED_PROXY_ORIGINS', [tunnel.origin, serve.origin].join(','));
    instance = createJotbrinkServer({
      host: '127.0.0.1', port: 0, skipPidFile: true, skipLegacyMigration: true,
      registerProcessSignals: false, exitProcessOnShutdown: false,
    });
    url = (await instance.start()).url;
    local = { origin: url };
  });

  afterEach(async () => {
    await instance.close('test');
    resetBridgeCoordinatorForTests();
    vi.unstubAllEnvs();
    await fs.rm(root, { recursive: true, force: true });
  });

  // Always connect to the ephemeral loopback server. External hosts are header fixtures.
  function request(method: string, route: string, headers: Headers = {}, body?: unknown) {
    return new Promise<{ status: number; data: any; bytes: Buffer }>((resolve, reject) => {
      const req = http.request(url + route, {
        method, headers: { 'content-type': 'application/json', ...headers }, agent: false,
      }, (res) => {
        const chunks: Buffer[] = [];
        if (res.headers['content-type']?.startsWith('text/event-stream')) {
          res.destroy();
          reject(new Error('Unexpected SSE subscription'));
          return;
        }
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('error', reject);
        res.on('end', () => {
          const bytes = Buffer.concat(chunks);
          const json = res.headers['content-type']?.includes('application/json');
          resolve({ status: res.statusCode!, data: json ? JSON.parse(bytes.toString()) : null, bytes });
        });
      });
      req.setTimeout(3000, () => req.destroy(new Error('HTTP request timed out')));
      req.on('error', reject);
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
  }

  it('keeps settings GET read-only when the file is missing or unreadable', async () => {
    const file = path.join(root, 'settings.json');
    expect((await request('GET', '/api/settings')).status).toBe(200);
    expect(await fs.readdir(root)).toEqual([]);
    await fs.writeFile(file, '{incomplete');
    for (const headers of [local, tunnel]) {
      expect((await request('GET', '/api/settings', headers)).status).toBe(200);
      expect(await fs.readFile(file, 'utf8')).toBe('{incomplete');
    }
  });

  it('does not extend the development port exception to local management writes', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    // Host and Origin are simulated. The socket always points to our ephemeral test server.
    const headers = { host: '127.0.0.1:4173', origin: 'http://127.0.0.1:5173' };
    for (const [method, route] of [
      ['POST', '/api/settings'], ['PUT', '/api/settings'], ['POST', '/api/fonts'],
      ['DELETE', '/api/fonts/fnt_example'], ['POST', '/api/bridge/command'],
      ['POST', '/api/bridge/workbook/create'], ['POST', '/api/bridge/theme/palette'],
      ...['install', 'toggle', 'config', 'uninstall', 'registries'].map((op) => ['POST', '/api/plugins/' + op]),
    ]) {
      expect(await request(method, route, headers)).toMatchObject({
        status: 403, data: { code: 'INVALID_ORIGIN' },
      });
    }
    expect(await fs.readdir(root)).toEqual([]);
  });

  it('shares UI preferences without creating a file or disclosing host profiles, paths or unknown fields', async () => {
    const file = path.join(root, 'settings.json');
    const initial = await request('GET', '/api/settings', tunnel);
    expect(initial.data.filePath).toBeNull();
    expect(await fs.readdir(root)).toEqual([]);
    const settings = {
      uiMode: 'dark', locale: 'zh-TW', fontCustomFamilyName: 'UI Font',
      agentProfiles: [
        { id: 'agent-a', name: 'HTTP', kind: 'http', apiKey: 'private-token' },
        { id: 'agent-b', name: 'CLI', kind: 'cli', command: 'private-binary' },
      ],
      activeAgentProfileId: 'agent-a',
      unrecognized: 'private-field',
    };
    for (const method of ['PUT', 'POST']) {
      expect((await request(method, '/api/settings', local, settings)).status).toBe(200);
    }
    const before = await fs.readFile(file, 'utf8');
    expect((await request('GET', '/api/settings')).data.filePath).toBe(file);
    expect(before).toContain('private-token');
    for (const headers of [tunnel, serve, { 'x-real-ip': '192.0.2.5' }, { host: 'remote.example' }]) {
      const { data, status, bytes } = await request('GET', '/api/settings', headers);
      expect(status).toBe(200);
      expect(data).toMatchObject({ filePath: null, settings: {
        uiMode: 'dark', locale: 'zh-TW', fontCustomFamilyName: 'UI Font',
        customThemes: [], customLanguagePacks: [], agentProfiles: [],
      } });
      expect(data.settings).not.toHaveProperty('activeAgentProfileId');
      expect(bytes.toString()).not.toMatch(/private-|agent-a|agent-b|apiKey/);
      for (const method of ['PUT', 'POST']) {
        const denied = await request(method, '/api/settings', headers, { uiMode: 'light' });
        expect(denied).toMatchObject({ status: 403, data: { code: 'LOOPBACK_ONLY' } });
      }
    }
    expect(await fs.readFile(file, 'utf8')).toBe(before);
  });

  it('limits font mutation to a local browser while preserving remote font rendering', async () => {
    const bytes = Buffer.from('wOF2abcdefgh');
    const body = { filename: 'sample.woff2', dataBase64: bytes.toString('base64') };
    const upload = await request('POST', '/api/fonts', local, body);
    expect(upload.status).toBe(201);
    const font = upload.data.font;
    const item = '/api/fonts/' + font.id;
    for (const headers of [serve, tunnel]) {
      expect((await request('POST', '/api/fonts', headers, body)).status).toBe(403);
      expect((await request('DELETE', item, headers)).status).toBe(403);
      expect((await request('GET', '/api/fonts', headers)).data).toEqual({
        ok: true, fontsDir: null, fonts: [font],
      });
      expect((await request('GET', font.url, headers)).bytes).toEqual(bytes);
    }
    expect((await request('GET', '/api/fonts')).data.fontsDir).toBe(path.join(root, 'fonts'));
    expect((await request('DELETE', item, local)).status).toBe(200);
    expect((await request('GET', font.url, tunnel)).status).toBe(404);
  });

  it.each([
    ['PUT', '/api/settings'], ['POST', '/api/settings'],
    ['POST', '/api/fonts'], ['DELETE', '/api/fonts/fnt_example'],
    ['PUT', '/api/workbooks/example'], ['POST', '/api/workbooks/example'],
    ['DELETE', '/api/workbooks/example'], ['POST', '/api/workbooks/beacon'],
    ['POST', '/api/history/example'], ['PATCH', '/api/history/example/item'],
    ['DELETE', '/api/history/example/item'], ['POST', '/api/bridge/sync'],
    ['POST', '/api/bridge/push'], ['POST', '/api/bridge/canvas-preview'],
  ])('rejects invalid or absent browser origins before processing %s %s', async (method, route) => {
    for (const headers of [{ origin: 'null' }, { origin: 'https://other.example' }, {}, {
      ...local, 'sec-fetch-site': 'cross-site',
    }]) {
      const body = method === 'DELETE' ? undefined : createBlankWorkbook();
      const denied = await request(method, route, headers, body);
      expect(denied).toMatchObject({ status: 403, data: { code: 'INVALID_ORIGIN' } });
    }
    expect(await fs.readdir(root)).toEqual([]);
  });

  it('checks origin on reads including event streams before registering clients', async () => {
    for (const route of ['/api/settings', '/api/fonts', '/api/workbooks', '/api/history/example',
      '/api/bridge/events', '/api/bridge/snapshot', '/api/bridge/health']) {
      for (const headers of [{ origin: 'null' }, { 'sec-fetch-site': 'cross-site' }]) {
        expect((await request('GET', route, headers)).status).toBe(403);
      }
    }
    expect((await request('GET', '/api/bridge/health')).data.connectedClients).toBe(0);
    expect(await fs.readdir(root)).toEqual([]);
  });

  it.each([tunnel, serve])('supports collaborative saves and history via $origin with no host paths', async (headers) => {
    const wb = createBlankWorkbook('Demo');
    const item = '/api/workbooks/' + wb.id;
    const history = '/api/history/' + wb.id;
    for (const [method, route] of [['POST', '/api/workbooks/beacon'], ['PUT', item], ['POST', item]]) {
      expect((await request(method, route, headers, wb)).data).toEqual({ ok: true, dir: null, filePath: null });
    }
    expect((await request('GET', item, headers)).data.workbook.id).toBe(wb.id);
    for (const route of ['/api/workbooks', '/api/workbooks?summary=1']) {
      expect((await request('GET', route, headers)).data.dir).toBeNull();
      expect((await request('GET', route)).data.dir).toBe(path.join(root, 'workbooks'));
    }
    const created = await request('POST', history, headers, { workbook: wb });
    expect(created.data.dir).toBeNull();
    const snapshot = history + '/' + created.data.meta.id;
    expect((await request('GET', history, headers)).data.dir).toBeNull();
    expect((await request('GET', snapshot, headers)).data.snapshot.workbook.id).toBe(wb.id);
    expect((await request('PATCH', snapshot, headers, { label: 'new' })).data.meta.label).toBe('new');
    for (const route of [item, snapshot]) {
      expect((await request('DELETE', route, { ...headers, origin: 'https://other.example' })).status).toBe(403);
      expect((await request('GET', route, headers)).status).toBe(200);
      expect((await request('DELETE', route, headers)).status).toBe(200);
      expect((await request('GET', route, headers)).status).toBe(404);
    }
  });

  it('masks bridge status and keeps remote previews in memory, with direct local export still available', async () => {
    const wb = createBlankWorkbook('Preview');
    const payload = {
      workbookId: wb.id, sheetId: wb.activeSheetId,
      pngDataUrl: 'data:image/png;base64,YWJj', saveToDisk: true, revision: 100,
    };
    const snapshot = '/api/bridge/snapshot?saveToDisk=true&workbookId=' + wb.id;
    const preview = '/api/bridge/canvas-preview';
    const dir = path.join(root, 'exports');
    expect((await request('POST', '/api/bridge/push', serve, { workbook: wb })).data.ok).toBe(true);
    expect((await request('POST', '/api/bridge/sync', tunnel, { clientId: 'browser' })).status).toBe(200);
    for (const headers of [tunnel, serve]) {
      expect((await request('GET', '/api/bridge/status', headers)).data).toMatchObject({
        projectRoot: null, mcpServerPath: null, bundledMcpServerPath: null,
      });
      expect((await request('GET', '/api/bridge/health', headers)).data.exportsDir).toBeNull();
      for (const saveToDisk of [undefined, true, false]) {
        const response = await request('POST', preview, headers, { ...payload, saveToDisk });
        expect(response.data).toEqual({ ok: true, savedPath: null });
        const route = snapshot.replace('saveToDisk=true&', saveToDisk === undefined ? '' : `saveToDisk=${saveToDisk}&`);
        expect((await request('GET', route, headers)).data).toMatchObject({
          ok: true, pngBase64: 'YWJj', svgPath: null, pngPath: null,
        });
      }
    }
    expect((await request('GET', snapshot, { 'sec-fetch-site': 'same-origin' })).data.svgPath).toBeNull();
    expect(await fs.readdir(root)).not.toContain('exports');
    const saved = (await request('POST', preview, local, payload)).data.savedPath;
    expect(path.dirname(saved)).toBe(dir);
    expect(await fs.readFile(saved, 'utf8')).toBe('abc');
    const localSnapshot = (await request('GET', snapshot)).data;
    expect(path.dirname(localSnapshot.svgPath)).toBe(dir);
    expect(path.dirname(localSnapshot.pngPath)).toBe(dir);
  });

  it('preserves successful originless MCP creation, commands and palette changes', async () => {
    const headers = { 'sec-fetch-mode': 'cors' };
    const created = await request('POST', '/api/bridge/workbook/create', headers, { openInUi: false });
    const { workbookId, rootTopicId } = created.data;
    expect(workbookId).toBeTruthy();
    const command = {
      workbookId, type: 'add_markdown_branches',
      payload: { parentTopicId: rootTopicId, markdown: '- Test' },
    };
    const applied = await request('POST', '/api/bridge/command', headers, command);
    expect(applied.data).toMatchObject({ ok: true, appliedOnServer: true });
    const palette = { workbookId, palette: ['#023E8A', '#0077B6', '#0096C7', '#F48C06'] };
    const route = '/api/bridge/theme/palette';
    expect((await request('POST', route, tunnel, palette)).status).toBe(403);
    expect(await fs.readdir(root)).not.toContain('settings.json');
    expect((await request('POST', route, headers, palette)).data.ok).toBe(true);
    expect((await request('GET', '/api/settings', tunnel)).data.settings.customThemes).toHaveLength(1);
  });

  it.each(['command', 'workbook/create', 'theme/palette'])('restricts MCP %s to local callers', async (op) => {
    const route = '/api/bridge/' + op;
    for (const headers of [serve, tunnel, { 'x-forwarded-for': '192.0.2.3' }]) {
      expect((await request('POST', route, headers, {})).status).toBe(403);
    }
    for (const headers of [{ origin: 'null' }, { origin: 'https://other.example' }, { 'sec-fetch-site': 'same-origin' }]) {
      expect((await request('POST', route, headers, {})).data.code).toBe('INVALID_ORIGIN');
    }
    expect(await fs.readdir(root)).toEqual([]);
    for (const headers of [local, { 'sec-fetch-mode': 'cors' }]) {
      const result = await request('POST', route, headers, { openInUi: false });
      expect(result.status).toBe(op === 'workbook/create' ? 200 : 400);
    }
  });

  function handshake(headers: Headers) {
    return new Promise<number>((resolve, reject) => {
      const ws = new WebSocket(url.replace('http:', 'ws:') + '/ws/collab?client=test', {
        headers, handshakeTimeout: 2500,
      });
      ws.once('unexpected-response', (_req, res) => {
        res.resume();
        resolve(res.statusCode!);
      });
      ws.once('error', reject);
      ws.once('open', () => { ws.close(); resolve(101); });
    });
  }

  it.each(['standalone', 'configureServer', 'configurePreviewServer'] as const)(
    'uses the actual %s port for dynamic Serve HTTP and WebSocket decisions',
    async (hookName) => {
      const hostname = 'demo.tail00000.ts.net';
      let config: unknown;
      let serveExit = 0;
      let statusExit = 0;
      const original = collab.createCollabControlHandler;
      const factory = vi.spyOn(collab, 'createCollabControlHandler').mockImplementation((opts) => original({
        ...opts,
        tailscaleCacheTtlMs: 0,
        resolveBinary: () => 'mock',
        execCommand: async (_cmd, args) => {
          const status = { BackendState: 'Running', Self: { DNSName: hostname }, CertDomains: [hostname] };
          const isStatus = args[0] === 'status';
          return {
            exitCode: isStatus ? statusExit : serveExit,
            stdout: JSON.stringify(isStatus ? status : config), stderr: '',
          };
        },
      }));
      let server: http.Server | undefined;
      try {
        if (hookName === 'standalone') {
          await instance.close('replace test instance');
          instance = createJotbrinkServer({
            host: '127.0.0.1', port: 0, skipPidFile: true, skipLegacyMigration: true,
            registerProcessSignals: false, exitProcessOnShutdown: false,
          });
          url = (await instance.start()).url;
        } else {
          const hook = createJotbrinkLocalApiPlugin()[hookName];
          if (typeof hook !== 'function') throw new Error('Vite hook unavailable');
          const listener = http.createServer();
          server = listener;
          Reflect.apply(hook, {}, [{
            config: { server: { port: 5173 } },
            httpServer: listener,
            middlewares: { use: (handler: http.RequestListener) => listener.on('request', handler) },
          }]);
          await new Promise<void>((resolve, reject) => {
            listener.once('error', reject);
            listener.listen(0, '127.0.0.1', resolve);
          });
          const address = listener.address();
          if (!address || typeof address === 'string') throw new Error('No test listener');
          url = `http://127.0.0.1:${address.port}`;
        }
        expect(factory).toHaveBeenCalledOnce();
        const verify = async (port: number, allowed: boolean) => {
          const host = port === 443 ? hostname : `${hostname}:${port}`;
          const headers = { host, origin: `https://${host}`, 'tailscale-user-login': 'test' };
          expect((await request('POST', '/api/bridge/sync', headers, {})).status).toBe(allowed ? 200 : 403);
          expect(await handshake(headers)).toBe(allowed ? 101 : 403);
        };
        const mapping = (port: string, listener: object, target = url) => ({
          TCP: { [port]: listener },
          Web: { [hostname + ':' + port]: { Handlers: { '/': { Proxy: target } } } },
        });
        config = mapping('443', { HTTPS: true });
        await verify(443, true);
        config = mapping('443', { HTTP: true });
        await verify(443, false);
        config = mapping('443', {});
        await verify(443, false);
        config = { ...mapping('bad', {}), TCP: { '443': { HTTPS: true } } };
        await verify(443, false);
        config = mapping('443', { HTTPS: true }, 'http://localhost:1');
        await verify(443, false);
        config = mapping('8443', { HTTPS: true });
        await verify(8443, true);
        serveExit = 1;
        await verify(8443, false);
        serveExit = 0;
        statusExit = 1;
        await verify(8443, false);
        statusExit = 0;
        config = {};
        await verify(8443, false);
        expect((await request('POST', '/api/bridge/sync', serve, {})).status).toBe(200);
        expect(await handshake(serve)).toBe(101);
      } finally {
        factory.mockRestore();
        if (server) {
          const listener = server;
          listener.closeAllConnections();
          await new Promise<void>((resolve) => listener.close(() => resolve()));
        }
      }
    }
  );

  it('checks the WebSocket origin before upgrade, including configured proxy origins', async () => {
    for (const headers of [local, tunnel, serve]) expect(await handshake(headers)).toBe(101);
    for (const headers of [{}, { origin: 'null' }, { origin: 'https://other.example' },
      { ...serve, origin: 'https://team.example' }, { ...tunnel, origin: 'https://other.example' },
      { ...local, 'sec-fetch-site': 'cross-site' }]) {
      expect(await handshake(headers)).toBe(403);
    }
  });

  it('permits same-origin LAN collaboration without granting management rights', async () => {
    const wb = createBlankWorkbook('LAN');
    const headers = { host: '192.0.2.5:5199', origin: 'http://192.0.2.5:5199' };
    const invoke = async (settings: boolean, origin: string) => {
      const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(wb))]), {
        socket: { remoteAddress: '192.0.2.20' }, method: 'PUT', headers: { ...headers, origin },
        url: settings ? '/api/settings' : '/api/workbooks/' + wb.id,
      }) as unknown as IncomingMessage;
      const end = vi.fn();
      const res = { setHeader: vi.fn(), end } as unknown as ServerResponse;
      await (settings ? handleSettingsHttp : handleWorkbooksHttp)(req, res);
      return { status: res.statusCode, data: JSON.parse(end.mock.calls[0][0]) };
    };
    expect(await invoke(true, headers.origin)).toMatchObject({ status: 403, data: { code: 'LOOPBACK_ONLY' } });
    expect((await invoke(false, 'http://192.0.2.5:5200')).status).toBe(403);
    expect(await invoke(false, headers.origin)).toEqual({ status: 200, data: { ok: true, dir: null, filePath: null } });
  });
});

describe('Remote settings in the browser', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    useSettingsStore.setState(useSettingsStore.getInitialState(), true);
  });

  it('resumes host writes after a confirmed local hydration', async () => {
    const filePath = '/test/settings.json';
    const fetchMock = vi.fn(async (route: string, init?: RequestInit) => {
      if (init?.method === 'PUT') return Response.json({ ok: true, filePath });
      return Response.json(route === '/api/fonts' ? { fonts: [] } :
        { filePath, settings: { uiMode: 'light' } });
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(storage, 'saveGlobalSettings').mockResolvedValue();
    await useSettingsStore.getState().hydrateSettings();
    useSettingsStore.getState().updateSettings({ uiMode: 'dark' });
    expect(fetchMock).toHaveBeenCalledWith('/api/settings', expect.objectContaining({ method: 'PUT' }));
    expect(useSettingsStore.getState().configFilePath).toBe(filePath);
  });

  it('saves dark mode locally, shows no alert on 403, and restores the preference after reload', async () => {
    const alert = vi.fn();
    vi.stubGlobal('alert', alert);
    const save = vi.spyOn(storage, 'saveGlobalSettings').mockResolvedValue();
    const cached = vi.spyOn(storage, 'loadStoredSettings').mockResolvedValue(undefined);
    const fetchMock = vi.fn(async (route: string, init?: RequestInit) => {
      if (init?.method === 'PUT') return new Response(null, { status: 403 });
      return Response.json(route === '/api/fonts' ? { fonts: [], fontsDir: null } :
        { filePath: null, settings: { uiMode: 'light', agentProfiles: [] } });
    });
    vi.stubGlobal('fetch', fetchMock);
    const store = useSettingsStore.getState();
    store.updateSettings({ uiMode: 'dark' });
    expect(fetchMock).not.toHaveBeenCalled();
    // Even if an earlier local response is stale, a denied write is silent.
    useSettingsStore.setState({ configFilePath: '/test/settings.json', diskSynced: true });
    store.updateSettings({ uiMode: 'dark' });
    await vi.waitFor(() => expect(useSettingsStore.getState().configFilePath).toBeNull());
    expect(useSettingsStore.getState().diskSynced).toBe(false);
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ uiMode: 'dark' }));
    expect(fetchMock).toHaveBeenCalledWith('/api/settings', expect.objectContaining({ method: 'PUT' }));
    store.updateSettings({ uiMode: 'light' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await store.hydrateSettings();
    expect(useSettingsStore.getState().diskSynced).toBe(false);
    fetchMock.mockClear();
    store.updateSettings({ uiMode: 'dark' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledTimes(4);
    cached.mockResolvedValue({ uiMode: 'dark' });
    await store.hydrateSettings();
    expect(useSettingsStore.getState().settings.uiMode).toBe('dark');
    expect(alert).not.toHaveBeenCalled();
  });
});
