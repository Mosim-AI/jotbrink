import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import JSZip from 'jszip';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { resetBridgeCoordinatorForTests } from '../../server/mcpBridgeHandler';
import { createJotbrinkServer } from '../../server/serve';
import { computeSheetLayout } from '../core/layout/mindMapLayout';
import { getThemeById } from '../core/themes';
import { addChildTopic, createBlankWorkbook, getActiveSheet } from '../core/treeOps';
import { generateHtmlString } from '../io/exportHtml';
import { generateSvgString } from '../io/exportSvg';
import { parseWorkbookFromJson } from '../io/jsonCodec';

// Replace the resolver before the server or preview transport is imported.
const lookup = vi.hoisted(() => vi.fn(async (host: string) => {
  if (host !== 'preview.example') throw new Error('Unexpected DNS lookup');
  return [{ address: '8.8.8.8', family: 4 }];
}));
vi.mock('node:dns/promises', () => ({ default: { lookup }, lookup }));

const tunnel = {
  host: 'map.example', origin: 'https://map.example', 'cf-connecting-ip': '192.0.2.10',
};
const serve = {
  origin: 'https://team.example:8443', 'tailscale-user-login': 'test',
  'x-forwarded-host': 'team.example:8443', 'x-forwarded-proto': 'https', 'x-forwarded-port': '8443',
};
type Headers = Record<string, string>;

// The client always connects to our ephemeral server, even when the preview
// transport is replaced or the request carries a different Host header.
const loopbackRequest = http.request.bind(http);

describe('SEC2 cross-module regression', () => {
  let root: string;
  let server: ReturnType<typeof createJotbrinkServer>;
  let url: string;
  let local: Headers;

  beforeEach(async () => {
    lookup.mockClear();
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'jotbrink-sec2-'));
    vi.stubEnv('JOTBRINK_CONFIG_DIR', root);
    vi.stubEnv('JOTBRINK_TRUSTED_PROXY_ORIGINS', [tunnel.origin, serve.origin].join(','));
    server = createJotbrinkServer({
      host: '127.0.0.1', port: 0, skipPidFile: true, skipLegacyMigration: true,
      registerProcessSignals: false, exitProcessOnShutdown: false,
    });
    url = (await server.start()).url;
    local = { origin: url };
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    try {
      await server.close('test');
    } finally {
      resetBridgeCoordinatorForTests();
      vi.unstubAllEnvs();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  function request(method: string, route: string, headers: Headers, body?: unknown) {
    return new Promise<{ status: number; data: any; headers: http.IncomingHttpHeaders }>((resolve, reject) => {
      const req = loopbackRequest(url + route, {
        method, headers: { 'content-type': 'application/json', ...headers }, agent: false,
      }, (res) => {
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { raw += chunk; });
        res.on('error', reject);
        res.on('end', () => {
          try {
            const data = res.headers['content-type']?.includes('application/json') ? JSON.parse(raw) : raw;
            resolve({ status: res.statusCode!, data, headers: res.headers });
          } catch (error) {
            reject(error);
          }
        });
      });
      req.setTimeout(3000, () => req.destroy(new Error(`Timeout: ${route}`)));
      req.on('error', reject);
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
  }

  function upgrade(headers: Headers) {
    return new Promise<number>((resolve, reject) => {
      const ws = new WebSocket(url.replace('http:', 'ws:') + '/ws/collab?client=sec2', {
        headers, handshakeTimeout: 2500,
      });
      ws.once('error', reject);
      ws.once('unexpected-response', (_req, res) => {
        res.resume();
        resolve(res.statusCode!);
      });
      ws.once('open', () => { ws.close(); resolve(101); });
    });
  }

  it.each<Headers>([
    tunnel, serve, { host: 'other.example', origin: 'http://other.example' },
    { 'cf-connecting-ip': '192.0.2.10' }, { 'tailscale-user-login': 'test' },
  ])(
    'keeps host controls private even with a matching origin (%#)',
    async (overrides) => {
      const headers = { ...local, ...overrides };
      for (const [method, route] of [
        ['POST', '/api/agent/test'], ['POST', '/api/plugins/toggle'],
        ['PUT', '/api/settings'], ['POST', '/api/bridge/command'], ['POST', '/api/runtime/shutdown'],
      ]) {
        expect(await request(method, route, headers, {}), route).toMatchObject({
          status: 403, data: { code: 'LOOPBACK_ONLY' },
        });
      }
      expect(server.server.listening).toBe(true);
      expect(await fs.readdir(root)).toEqual([]);
    }
  );

  it.each(['https://evil.example', 'null'])('rejects Origin %s across writes and upgrades', async (origin) => {
    const wb = createBlankWorkbook('Not saved');
    const headers = { origin };
    for (const [method, route, body] of [
      ['PUT', '/api/settings', { uiMode: 'dark' }],
      ['POST', '/api/workbooks/beacon', wb],
      ['POST', '/api/history/' + wb.id, { workbook: wb }],
      ['POST', '/api/bridge/command', {}],
    ] as const) {
      expect(await request(method, route, headers, body), route).toMatchObject({
        status: 403, data: { code: 'INVALID_ORIGIN' },
      });
    }
    expect(await upgrade(headers)).toBe(403);
    expect(await fs.readdir(root)).toEqual([]);
  });

  it.each<Headers>([tunnel, serve])('protects host settings across a collaboration session on $origin', async (headers) => {
    const secret = 'host-only-fixture';
    const file = path.join(root, 'settings.json');
    const saved = await request('PUT', '/api/settings', local, {
      uiMode: 'dark', agentProfiles: [{ id: 'fixture', name: 'Demo', kind: 'http-openai', apiKey: secret }],
    });
    expect(saved).toMatchObject({ status: 200, data: { filePath: file } });
    const original = await fs.readFile(file, 'utf8');
    expect(original).toContain(secret);

    const shared = await request('GET', '/api/settings', headers);
    expect(shared).toMatchObject({
      status: 200, data: { filePath: null, settings: { agentProfiles: [], uiMode: 'dark' } },
    });
    expect(JSON.stringify(shared.data)).not.toMatch(/host-only-fixture|apiKey|settings\.json/);
    expect(await upgrade(headers)).toBe(101);
    const wb = createBlankWorkbook('Shared');
    const beacon = '/api/workbooks/beacon';
    const history = '/api/history/' + wb.id;
    expect(await request('POST', beacon, headers, wb)).toMatchObject({
      status: 200, data: { ok: true, filePath: null, dir: null },
    });
    const created = await request('POST', history, headers, { workbook: wb });
    expect(created).toMatchObject({ status: 200, data: { ok: true, dir: null } });
    const snapshot = history + '/' + created.data.meta.id;

    // A different trusted origin is still not the target of this request.
    const wrongOrigin = headers.origin === tunnel.origin ? serve.origin : tunnel.origin;
    for (const origin of [wrongOrigin, 'https://evil.example', 'null']) {
      const other = { ...headers, origin };
      expect((await request('POST', beacon, other, { ...wb, name: 'Changed' })).status).toBe(403);
      expect((await request('DELETE', snapshot, other)).status).toBe(403);
      expect(await upgrade(other)).toBe(403);
    }
    expect((await request('GET', '/api/workbooks/' + wb.id, headers)).data.workbook.name).toBe('Shared');
    expect((await request('GET', snapshot, headers)).data.snapshot.workbook.id).toBe(wb.id);
    expect((await request('PUT', '/api/settings', headers, { uiMode: 'light' })).status).toBe(403);
    expect(await fs.readFile(file, 'utf8')).toBe(original);
  });

  it.each([
    { ...serve, 'x-forwarded-port': '443' },
    { ...serve, 'x-forwarded-proto': 'http' },
    { ...serve, 'x-forwarded-host': 'team.example' },
  ])('matches the full trusted target for HTTP and WebSocket (%#)', async (headers) => {
    const wb = createBlankWorkbook('Original');
    const beacon = '/api/workbooks/beacon';
    expect((await request('POST', beacon, serve, wb)).status).toBe(200);
    expect((await request('POST', beacon, headers, { ...wb, name: 'Changed' })).status).toBe(403);
    expect(await upgrade(headers)).toBe(403);
    expect((await request('GET', '/api/workbooks/' + wb.id, serve)).data.workbook.name).toBe('Original');
  });

  it('checks the preview origin before DNS and rejects private targets before connecting', async () => {
    const page = 'https://preview.example/redirect';
    const safe = 'https://preview.example/safe';
    const image = 'https://preview.example/card.png';
    const plain = vi.spyOn(http, 'request').mockImplementation(() => {
      throw new Error('Unexpected HTTP egress');
    });
    const redirect = (target: URL, _opts: https.RequestOptions, ready: (res: http.IncomingMessage) => void) => {
      const reply = target.href === image
        ? { statusCode: 200, headers: { 'content-type': 'image/png' } }
        : { statusCode: 302, headers: { location: target.href === safe ? image : 'http://127.0.0.1/' } };
      const body = target.href === image ? [Buffer.from('iVBORw0KGgo=', 'base64')] : [];
      const res = Object.assign(Readable.from(body), reply) as unknown as http.IncomingMessage;
      return Object.assign(new EventEmitter(), { end: () => ready(res) }) as unknown as http.ClientRequest;
    };
    const secure = vi.spyOn(https, 'request').mockImplementation(redirect as typeof https.request);
    const preview = (target: string, headers: Headers) =>
      request('GET', '/api/link-preview?refresh=1&url=' + encodeURIComponent(target), headers);
    expect((await preview(page, { ...serve, origin: 'null' })).status).toBe(403);
    expect(lookup).not.toHaveBeenCalled();
    const rejected = { status: 422, data: { error: 'Unable to preview this link' } };
    for (const target of ['http://[::1]:4173', 'http://[::ffff:127.0.0.1]']) {
      expect(await preview(target, tunnel)).toMatchObject(rejected);
    }
    expect(lookup).not.toHaveBeenCalled();
    expect(secure).not.toHaveBeenCalled();
    expect(await preview(page, serve)).toMatchObject(rejected);
    expect(lookup).toHaveBeenCalledWith('preview.example', { all: true });
    expect(secure).toHaveBeenCalledOnce();
    expect(String(secure.mock.calls[0][0])).toBe(page);
    expect(plain).not.toHaveBeenCalled();

    // A working redirect on the same transport distinguishes a policy denial
    // from a blanket 422 caused by a broken fixture.
    expect(await preview(safe, serve)).toMatchObject({ status: 200, data: { title: 'card.png' } });
    expect(secure.mock.calls.map(([target]) => String(target))).toEqual([page, safe, image]);
    expect(plain).not.toHaveBeenCalled();
  });

  it('keeps imported workbook values inert after a collaborative save and history restore', async () => {
    const font = 'fixture-font</style><script type="text/plain">fixture</script>';
    const settings = { fontPreference: 'custom:fixture', fontCustomFamilyName: font };
    expect((await request('PUT', '/api/settings', local, settings)).status).toBe(200);
    const wb = createBlankWorkbook('匯出 & Demo');
    const sheet = getActiveSheet(wb);
    const childId = addChildTopic(sheet, sheet.rootTopicId, { title: '語言 & Notes' })!;
    const marker = '" onload="fixture" data-test="';
    sheet.topics[sheet.rootTopicId].style = { bgColor: '#fff' + marker };
    sheet.topics[childId].image = { dataUrl: 'data:image/png;base64,AAAA' + marker };
    const imported = parseWorkbookFromJson(JSON.stringify(wb));
    expect((await request('POST', '/api/workbooks/beacon', tunnel, imported)).status).toBe(200);
    const saved = await request('GET', '/api/workbooks/' + wb.id, serve);
    const history = '/api/history/' + wb.id;
    const created = await request('POST', history, serve, { workbook: saved.data.workbook });
    expect(created.status).toBe(200);
    const item = await request('GET', history + '/' + created.data.meta.id, tunnel);
    const restored = parseWorkbookFromJson(JSON.stringify(item.data.snapshot.workbook));
    const active = getActiveSheet(restored);
    expect(active.topics[active.rootTopicId].style?.bgColor).toContain(marker);
    expect(active.topics[childId].image?.dataUrl).toContain(marker);
    const shared = (await request('GET', '/api/settings', serve)).data.settings;
    expect(shared).toMatchObject(settings);
    const layout = computeSheetLayout(active, {}, restored.linkSettings, shared);
    const args = [active, layout, getThemeById(active.themeId), restored.linkSettings, shared] as const;
    const svg = generateSvgString(...args);
    const html = generateHtmlString(restored.name, ...args);
    expect(svg).toContain('語言 &amp; Notes');
    expect(svg).not.toMatch(/<script\b|<image\b/i);
    expect(html).toContain(svg);
    expect(html.match(/<script\b/gi)).toHaveLength(1);
    // Pin the reviewed interaction block from WP4-A. Recheck its behavior
    // before updating the digest when exportHtml.ts intentionally changes.
    const script = html.match(/<script>[\s\S]*?<\/script>/)?.[0].replace(/\r\n/g, '\n') ?? '';
    expect(script.match(/addEventListener\('click'/g)).toHaveLength(3);
    expect(createHash('sha256').update(script).digest('hex')).toBe(
      'c14485d589c07e29bc9ebd81614d37a618bc05e042fd68f6229f27eff1eb213b'
    );
    expect(html).not.toMatch(/fixture-font|onload=|data-test=|<script type=/i);
  });

  it('updates access to issued plugin URLs only after a permitted local toggle', async () => {
    const pluginId = 'sec2-demo';
    const zip = new JSZip();
    zip.file('jotbrink-plugin.json', JSON.stringify({
      id: pluginId, name: 'Demo', version: '1.0.0', apiVersion: '1', description: 'Test fixture',
      author: 'Test', permissions: [], entry: 'index.mjs', styles: ['theme.css'],
    }));
    zip.file('index.mjs', 'export function activate() {}');
    zip.file('theme.css', '.example { color: navy; }');
    const icon = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"/>';
    zip.file('icon.svg', icon);
    const installed = await request('POST', '/api/plugins/install', local, {
      source: 'zip', dataBase64: await zip.generateAsync({ type: 'base64' }), enable: true,
    });
    expect(installed.status).toBe(200);
    const { entryUrl, styleUrls, assetsBaseUrl } = installed.data.plugin;
    const toggle = (headers: Headers, enabled: boolean) =>
      request('POST', '/api/plugins/toggle', headers, { pluginId, enabled });
    expect((await toggle(serve, false)).status).toBe(403);
    for (const route of [entryUrl, styleUrls[0]]) {
      expect((await request('GET', route, tunnel)).status).toBe(200);
    }
    expect((await toggle(local, false)).status).toBe(200);
    expect((await toggle(tunnel, true)).status).toBe(403);
    for (const route of [entryUrl, styleUrls[0]]) {
      expect(await request('GET', route, serve)).toMatchObject({ status: 403, data: { code: 'PLUGIN_DISABLED' } });
    }
    expect(await request('GET', assetsBaseUrl + '/icon.svg', serve)).toMatchObject({
      status: 200, data: icon, headers: {
        'content-type': 'image/svg+xml', 'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
      },
    });
    expect((await toggle(local, true)).status).toBe(200);
    expect((await request('GET', entryUrl, tunnel)).status).toBe(200);
  });
});
