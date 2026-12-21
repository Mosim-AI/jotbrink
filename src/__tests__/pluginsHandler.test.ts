import fs from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import JSZip from 'jszip';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  resolvePluginsDir,
  resolvePluginsStateFilePath,
} from '../../server/dataPaths';
import {
  assertSafePluginHttpsUrl,
  computeSha256Hex,
  createPluginsHandler,
  extractAndValidatePluginArchive,
  PluginApiError,
  type PluginFetchFn,
  type PluginFetchResponse,
} from '../../server/pluginsHandler';
import { OFFICIAL_PLUGIN_REGISTRY_URL } from '../core/plugins/registrySchema';

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

async function makeTempPluginsDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'jotbrink-plugins-test-'));
  tempDirs.push(dir);
  return dir;
}

function makeSampleManifest(overrides: Record<string, unknown> = {}) {
  return {
    id: 'demo-waterfall',
    name: 'Demo Waterfall',
    version: '1.0.0',
    apiVersion: '1',
    minAppVersion: '1.4.0',
    description: 'A sample plugin for backend manager tests.',
    author: 'Test Author',
    license: 'MIT',
    repository: 'example-org/demo-waterfall',
    entry: 'index.mjs',
    styles: ['styles.css'],
    permissions: ['workbook:read', 'view:workspace', 'settings:own'],
    settingsSchema: [
      {
        key: 'compactMode',
        type: 'boolean',
        label: 'Compact Mode',
        default: false,
      },
      {
        key: 'maxColumns',
        type: 'number',
        label: 'Max Columns',
        default: 4,
        min: 1,
        max: 6,
      },
      {
        key: 'layoutMode',
        type: 'select',
        label: 'Layout Mode',
        default: 'auto',
        options: [
          { value: 'auto', label: 'Auto' },
          { value: 'grid', label: 'Grid' },
        ],
      },
    ],
    ...overrides,
  };
}

async function buildPluginZip(options?: {
  manifest?: Record<string, unknown>;
  prefix?: string;
  extraFiles?: Record<string, string | Buffer>;
  omitEntry?: boolean;
  entryContent?: string;
  styleContent?: string;
  symlinks?: Array<{ name: string; target: string }>;
}): Promise<Buffer> {
  const zip = new JSZip();
  const prefix = options?.prefix ?? '';
  const manifest = makeSampleManifest(options?.manifest);

  zip.file(`${prefix}jotbrink-plugin.json`, JSON.stringify(manifest, null, 2));
  if (!options?.omitEntry) {
    zip.file(
      `${prefix}${String(manifest.entry ?? 'index.mjs')}`,
      options?.entryContent ?? 'export function activate() { return () => {}; }\n'
    );
  }
  const styles = Array.isArray(manifest.styles) ? (manifest.styles as string[]) : [];
  for (const s of styles) {
    zip.file(`${prefix}${s}`, options?.styleContent ?? '.jb-demo { color: inherit; }\n');
  }

  for (const [filePath, content] of Object.entries(options?.extraFiles ?? {})) {
    zip.file(filePath, content);
  }

  for (const sym of options?.symlinks ?? []) {
    zip.file(sym.name, sym.target, { unixPermissions: 0o120777 });
  }

  return zip.generateAsync({
    type: 'nodebuffer',
    ...(options?.symlinks?.length ? { platform: 'UNIX' } : {}),
  });
}

interface MockHttpOpts {
  method: string;
  url: string;
  body?: unknown;
  rawBody?: Buffer;
  headers?: Record<string, string>;
  remoteAddress?: string;
  origin?: string;
}

async function invoke(
  handler: (req: IncomingMessage, res: ServerResponse) => Promise<boolean>,
  opts: MockHttpOpts
): Promise<{
  handled: boolean;
  statusCode: number;
  headers: Record<string, string>;
  raw: Buffer;
  json: any;
}> {
  const payloadBuf =
    opts.rawBody !== undefined
      ? opts.rawBody
      : opts.body !== undefined
        ? Buffer.from(JSON.stringify(opts.body), 'utf8')
        : Buffer.alloc(0);

  const stream = Readable.from(payloadBuf.length > 0 ? [payloadBuf] : []);
  const reqHeaders: Record<string, string> = { host: '127.0.0.1:4173' };
  for (const [k, v] of Object.entries(opts.headers ?? {})) {
    reqHeaders[k.toLowerCase()] = v;
  }
  if (opts.origin) {
    reqHeaders.origin = opts.origin;
  }

  const req = Object.assign(stream, {
    method: opts.method,
    url: opts.url,
    headers: reqHeaders,
    socket: { remoteAddress: opts.remoteAddress ?? '127.0.0.1' },
  }) as unknown as IncomingMessage;

  let statusCode = 200;
  const resHeaders: Record<string, string> = {};
  const chunks: Buffer[] = [];

  const res = {
    get statusCode() {
      return statusCode;
    },
    set statusCode(code: number) {
      statusCode = code;
    },
    setHeader(name: string, val: string | number | readonly string[]) {
      resHeaders[name.toLowerCase()] = Array.isArray(val) ? val.join(', ') : String(val);
    },
    end(chunk?: string | Buffer) {
      if (chunk !== undefined) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, 'utf8'));
      }
    },
  } as unknown as ServerResponse;

  const handled = await handler(req, res);
  const raw = Buffer.concat(chunks);
  let json: any = null;
  if (
    raw.length > 0 &&
    (resHeaders['content-type'] ?? '').includes('application/json')
  ) {
    json = JSON.parse(raw.toString('utf8'));
  }

  return { handled, statusCode, headers: resHeaders, raw, json };
}

function mockFetchResponse(spec: {
  status: number;
  json?: unknown;
  buffer?: Buffer;
  headers?: Record<string, string>;
}): PluginFetchResponse {
  const lowerHeaders = new Map<string, string>();
  for (const [k, v] of Object.entries(spec.headers ?? {})) {
    lowerHeaders.set(k.toLowerCase(), v);
  }
  const textPayload = spec.json !== undefined ? JSON.stringify(spec.json) : '';
  const bufPayload = spec.buffer ?? Buffer.from(textPayload, 'utf8');
  return {
    ok: spec.status >= 200 && spec.status < 300,
    status: spec.status,
    headers: {
      get(name: string) {
        return lowerHeaders.get(name.toLowerCase()) ?? null;
      },
    },
    async json() {
      return spec.json;
    },
    async text() {
      return textPayload;
    },
    async arrayBuffer() {
      return bufPayload.buffer.slice(
        bufPayload.byteOffset,
        bufPayload.byteOffset + bufPayload.byteLength
      ) as ArrayBuffer;
    },
  };
}

describe('Plugin static assets', () => {
  const pluginId = 'demo-waterfall';
  const base = `/api/plugins/assets/${pluginId}/`;
  const origin = 'http://127.0.0.1:5173';
  const csp = "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox";
  const code = [
    ['index.mjs?v=1.0.0', 'application/javascript; charset=utf-8'],
    ['nested/chunk.JS?cache=1', 'application/javascript; charset=utf-8'],
    ['styles.css?v=1.0.0', 'text/css; charset=utf-8'],
    ['index.%6Djs', 'application/javascript; charset=utf-8'],
    ['nested/view.CsS', 'text/css; charset=utf-8'],
  ];
  const passive = [
    ['icon.svg', 'image/svg+xml'], ['card.SVG', 'image/svg+xml'],
    ['info.txt', 'text/plain; charset=utf-8'], ['README.md', 'text/markdown; charset=utf-8'],
    ['data.json', 'application/json; charset=utf-8'], ['a.png', 'image/png'],
    ['a.jpg', 'image/jpeg'], ['a.jpeg', 'image/jpeg'], ['a.webp', 'image/webp'],
    ['a.gif', 'image/gif'], ['a.woff', 'font/woff'], ['a.woff2', 'font/woff2'],
  ];

  async function fixture(enabled: boolean) {
    const pluginsDir = await makeTempPluginsDir();
    const handler = createPluginsHandler({ pluginsDir });
    const post = (route: string, body: unknown) => invoke(handler, {
      method: 'POST', url: '/api/plugins/' + route, origin, headers: { host: '127.0.0.1:5173' }, body,
    });
    const extraFiles: Record<string, string> = {
      'nested/chunk.JS': 'export const value = 42;',
      'nested/view.CsS': '.demo { display: block; }',
      'notes.html': 'unsupported',
    };
    for (const [name] of passive) {
      extraFiles[name] = name === 'data.json' ? '{"demo":true}' : 'fixture-' + name;
    }
    const zip = await buildPluginZip({ extraFiles });
    const installed = await post('install', {
      source: 'zip', dataBase64: zip.toString('base64'), enable: enabled,
    });
    expect(installed.statusCode).toBe(200);
    expect(installed.json.plugin.enabled).toBe(enabled);
    const asset = (name: string, method = 'GET') => invoke(handler, { method, url: base + name });
    const toggle = async (on: boolean) => {
      const response = await post('toggle', { pluginId, enabled: on });
      expect(response.statusCode).toBe(200);
      expect(response.json.plugin.enabled).toBe(on);
    };
    return { pluginsDir, handler, post, asset, toggle, extraFiles };
  }

  it.each(code)('checks the current state before serving %s', async (name, mime) => {
    const { asset, toggle, post, handler } = await fixture(false);
    for (const enabled of [false, true, false, true]) {
      await toggle(enabled);
      for (const method of ['GET', 'HEAD']) {
        const result = await asset(name, method);
        expect(result.statusCode).toBe(enabled ? 200 : 403);
        expect(result.headers['x-content-type-options']).toBe('nosniff');
        expect(result.headers['cache-control']).toBe('no-store');
        if (enabled) {
          expect(result.headers['content-type']).toBe(mime);
          expect(result.headers['content-security-policy']).toBeUndefined();
          const size = Number(result.headers['content-length']);
          expect(size).toBeGreaterThan(0);
          expect(result.raw.length).toBe(method === 'HEAD' ? 0 : size);
        } else if (method === 'GET') {
          expect(result.json).toMatchObject({ ok: false, code: 'PLUGIN_DISABLED' });
        }
      }
    }
    const remote = await invoke(handler, { method: 'GET', url: base + name, remoteAddress: '192.0.2.4' });
    expect(remote.statusCode).toBe(200);
    expect((await post('uninstall', { pluginId })).statusCode).toBe(200);
    const gone = await asset(name);
    expect(gone.statusCode).toBe(403);
    expect(gone.json.code).toBe('PLUGIN_DISABLED');
  });

  it.each(passive)('serves %s with its original MIME and sandbox policy', async (name, mime) => {
    const { asset, toggle, extraFiles } = await fixture(true);
    for (const enabled of [true, false]) {
      if (!enabled) await toggle(false);
      for (const method of ['GET', 'HEAD']) {
        const result = await asset(name + '?v=1', method);
        expect(result.statusCode).toBe(200);
        expect(result.headers).toMatchObject({
          'content-type': mime, 'content-security-policy': csp, 'x-content-type-options': 'nosniff',
          'cache-control': 'no-cache', 'content-length': String(Buffer.byteLength(extraFiles[name])),
        });
        expect(result.raw.toString()).toBe(method === 'GET' ? extraFiles[name] : '');
      }
    }
  });

  it.each(['missing state', 'broken state', 'missing record', 'invalid flag', 'missing manifest',
    'invalid manifest', 'mismatched manifest'])('fails closed for %s without changing disk state', async (mode) => {
    const { pluginsDir, asset } = await fixture(true);
    const state = path.join(pluginsDir, 'state.json');
    const manifest = path.join(pluginsDir, pluginId, 'jotbrink-plugin.json');
    const files = [state, manifest];
    const snapshot = () => Promise.all(files.map((file) => fs.readFile(file, 'utf8').catch(() => null)));
    switch (mode) {
      case 'missing state': await fs.unlink(state); break;
      case 'broken state': await fs.writeFile(state, '{'); break;
      case 'missing record': await fs.writeFile(state, '{"plugins":{}}'); break;
      case 'invalid flag': await fs.writeFile(state, '{"plugins":{"demo-waterfall":{"enabled":"true"}}}'); break;
      case 'missing manifest': await fs.unlink(manifest); break;
      case 'invalid manifest': await fs.writeFile(manifest, '{"id":"demo-waterfall"}'); break;
      case 'mismatched manifest':
        await fs.writeFile(manifest, JSON.stringify(makeSampleManifest({ id: 'different-plugin' })));
        break;
    }
    const before = await snapshot();
    for (const [name] of code) {
      const result = await asset(name);
      expect(result.statusCode).toBe(403);
      expect(result.json.code).toBe('PLUGIN_DISABLED');
    }
    expect(await snapshot()).toEqual(before);
  });

  it('preserves missing-file, method, path and unsupported-type errors', async () => {
    const { asset } = await fixture(true);
    expect((await asset('missing.js')).statusCode).toBe(404);
    expect((await asset('missing.svg')).statusCode).toBe(404);
    expect((await asset('index.mjs', 'POST')).statusCode).toBe(405);
    expect((await asset('bad%2fname.css')).statusCode).toBe(400);
    expect((await asset('notes.html')).json.code).toBe('UNSUPPORTED_ASSET_TYPE');
  });

  it('rejects resolved directory and file type aliases', async () => {
    const { pluginsDir, asset } = await fixture(false);
    const root = path.join(pluginsDir, pluginId);
    const realpath = vi.spyOn(fs, 'realpath');
    try {
      realpath.mockResolvedValueOnce(pluginsDir).mockResolvedValueOnce(path.join(pluginsDir, 'different-plugin'));
      expect((await asset('icon.svg')).statusCode).toBe(403);
      realpath.mockResolvedValueOnce(pluginsDir).mockResolvedValueOnce(root)
        .mockResolvedValueOnce(path.join(root, 'index.mjs'));
      expect((await asset('info.txt')).statusCode).toBe(403);
    } finally {
      realpath.mockRestore();
    }
  });

  it('returns bodyless HEAD responses over loopback before and after disabling', async () => {
    const { handler, toggle } = await fixture(true);
    const server = createServer((req, res) => { void handler(req, res); });
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
      });
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Missing test address');
      const url = `http://127.0.0.1:${address.port}${base}`;
      for (const enabled of [true, false]) {
        if (!enabled) await toggle(false);
        const script = await fetch(url + 'index.mjs?v=1', { method: 'HEAD' });
        expect(script.status).toBe(enabled ? 200 : 403);
        expect(await script.text()).toBe('');
        const icon = await fetch(url + 'icon.svg', { method: 'HEAD' });
        expect(icon.status).toBe(200);
        expect(icon.headers.get('content-security-policy')).toBe(csp);
        expect(await icon.text()).toBe('');
      }
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe('Wave 1B: Plugin Manager Backend & Security APIs (/api/plugins/*)', () => {
  it('resolves plugins directory and state.json path from JOTBRINK_CONFIG_DIR and homedir', () => {
    const customEnv = { JOTBRINK_CONFIG_DIR: path.join(os.tmpdir(), 'custom-jb-cfg') };
    expect(resolvePluginsDir(customEnv)).toBe(path.resolve(customEnv.JOTBRINK_CONFIG_DIR, 'plugins'));
    expect(resolvePluginsStateFilePath(customEnv)).toBe(
      path.resolve(customEnv.JOTBRINK_CONFIG_DIR, 'plugins', 'state.json')
    );

    const fakeHome = path.join(os.tmpdir(), 'fake-home');
    expect(resolvePluginsDir({}, fakeHome)).toBe(path.join(fakeHome, '.jotbrink', 'plugins'));
  });

  it('enforces loopback-only and same-origin guards on all write endpoints', async () => {
    const pluginsDir = await makeTempPluginsDir();
    const handler = createPluginsHandler({ pluginsDir });

    const writeRoutes: MockHttpOpts[] = [
      { method: 'POST', url: '/api/plugins/install', body: { source: 'zip', dataBase64: '' } },
      { method: 'POST', url: '/api/plugins/toggle', body: { pluginId: 'demo-waterfall', enabled: true } },
      { method: 'POST', url: '/api/plugins/config', body: { pluginId: 'demo-waterfall', config: {} } },
      { method: 'POST', url: '/api/plugins/uninstall', body: { pluginId: 'demo-waterfall' } },
      { method: 'POST', url: '/api/plugins/registries', body: { action: 'add', url: 'https://example.com/r.json' } },
    ];

    for (const reqSpec of writeRoutes) {
      const remoteRes = await invoke(handler, { ...reqSpec, remoteAddress: '198.51.100.42' });
      expect(remoteRes.handled).toBe(true);
      expect(remoteRes.statusCode).toBe(403);
      expect(remoteRes.json?.code).toBe('LOOPBACK_ONLY');

      const csrfRes = await invoke(handler, {
        ...reqSpec,
        remoteAddress: '127.0.0.1',
        origin: 'https://evil.example',
      });
      expect(csrfRes.handled).toBe(true);
      expect(csrfRes.statusCode).toBe(403);
      expect(csrfRes.json?.code).toBe('INVALID_ORIGIN');

      for (const headers of [
        { 'cf-connecting-ip': '192.0.2.1' },
        { 'tailscale-user-login': 'example' },
        { host: 'collab.example' },
      ] as Record<string, string>[]) {
        const proxy = await invoke(handler, {
          ...reqSpec, headers, origin: 'http://127.0.0.1:4173',
        });
        expect(proxy.statusCode).toBe(403);
        expect(proxy.json.code).toBe('LOOPBACK_ONLY');
      }
      for (const origin of [undefined, 'null', 'http://127.0.0.1:9999']) {
        const invalid = await invoke(handler, { ...reqSpec, origin });
        expect(invalid.statusCode).toBe(403);
        expect(invalid.json.code).toBe('INVALID_ORIGIN');
      }
    }
    expect(await fs.readdir(pluginsDir)).toEqual([]);
  });

  it.each([4096, 4097])('checks signed HTTPS URLs of exactly %i characters', async (length) => {
    const url = 'https://release-assets.githubusercontent.com/asset?sig='.padEnd(length, 'a');
    expect(url).toHaveLength(length);
    const result = assertSafePluginHttpsUrl(url, { skipDns: true });
    if (length === 4096) {
      await expect(result).resolves.toMatchObject({ href: url });
    } else {
      await expect(result).rejects.toMatchObject({ code: 'INVALID_URL' });
    }
  });

  it('blocks SSRF targets (non-HTTPS, localhost, private IPs, credentials, redirect to private IP)', async () => {
    const badUrls = [
      'http://raw.githubusercontent.com/Mosim-AI/jotbrink-plugins/main/registry.json',
      'https://localhost/registry.json',
      'https://127.0.0.1/registry.json',
      'https://169.254.169.254/latest/meta-data',
      'https://10.0.0.5/registry.json',
      'https://192.168.1.10/registry.json',
      'https://[::1]/registry.json',
      'https://user:pass@example.com/registry.json',
      'https://printer.local/registry.json',
      'https://metadata.internal/registry.json',
    ];

    for (const url of badUrls) {
      await expect(assertSafePluginHttpsUrl(url, { skipDns: true })).rejects.toThrow(PluginApiError);
    }

    // Redirect from public HTTPS URL to AWS metadata / localhost must be blocked
    const pluginsDir = await makeTempPluginsDir();
    const fetchMock: PluginFetchFn = vi.fn(async () =>
      mockFetchResponse({
        status: 302,
        headers: { location: 'https://169.254.169.254/latest/meta-data' },
      })
    );
    const handler = createPluginsHandler({
      pluginsDir,
      fetchImpl: fetchMock,
      assertSafeUrl: (url) => assertSafePluginHttpsUrl(url, { skipDns: true }),
    });

    const res = await invoke(handler, {
      method: 'POST',
      url: '/api/plugins/install',
      origin: 'http://127.0.0.1:4173',
      body: {
        source: 'registry',
        downloadUrl: 'https://plugins.example.com/redirect.jbplugin',
        sha256: 'a'.repeat(64),
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json?.code).toBe('SSRF_BLOCKED');

    // Signed CDN redirect URLs (e.g. GitHub Releases -> release-assets.githubusercontent.com)
    // routinely exceed 512 characters and must be allowed up to 4096 chars.
    const longSignedUrl =
      'https://release-assets.githubusercontent.com/github-production-release-asset/123456/asset?sig=' +
      'a'.repeat(900);
    await expect(assertSafePluginHttpsUrl(longSignedUrl, { skipDns: true })).resolves.toBeInstanceOf(URL);

    // Overly long URLs (> 4096 chars) should still be rejected.
    const tooLongUrl = 'https://release-assets.githubusercontent.com/asset?sig=' + 'a'.repeat(4100);
    await expect(assertSafePluginHttpsUrl(tooLongUrl, { skipDns: true })).rejects.toMatchObject({
      code: 'INVALID_URL',
    });
  });

  it('blocks Zip-Slip traversal, symlinks, SHA-256 mismatch, and missing manifest entry files', async () => {
    // 1. POSIX Zip-Slip (`../evil.txt`)
    const slipZip = await buildPluginZip({
      extraFiles: { '../escape.txt': 'pwned' },
    });
    await expect(extractAndValidatePluginArchive(slipZip)).rejects.toMatchObject({
      code: 'ZIP_SLIP_DETECTED',
    });

    // 2. Windows backslash traversal (`..\\evil.txt`)
    const winSlipZip = await buildPluginZip({
      extraFiles: { '..\\escape.txt': 'pwned' },
    });
    await expect(extractAndValidatePluginArchive(winSlipZip)).rejects.toMatchObject({
      code: 'ZIP_SLIP_DETECTED',
    });

    // 3. URL-encoded traversal (`%2e%2e/escape.txt`)
    const encodedSlipZip = await buildPluginZip({
      extraFiles: { '%2e%2e/escape.txt': 'pwned' },
    });
    await expect(extractAndValidatePluginArchive(encodedSlipZip)).rejects.toMatchObject({
      code: 'ZIP_SLIP_DETECTED',
    });

    // 4. Symlink entry inside archive
    const symlinkZip = await buildPluginZip({
      symlinks: [{ name: 'link.mjs', target: '/etc/passwd' }],
    });
    await expect(extractAndValidatePluginArchive(symlinkZip)).rejects.toMatchObject({
      code: 'ZIP_SYMLINK_REJECTED',
    });

    // 5. SHA-256 mismatch rejected before extraction
    const validZip = await buildPluginZip();
    await expect(
      extractAndValidatePluginArchive(validZip, { expectedSha256: '0'.repeat(64) })
    ).rejects.toMatchObject({
      code: 'SHA256_MISMATCH',
    });

    // 6. Missing declared entry file
    const missingEntryZip = await buildPluginZip({ omitEntry: true });
    await expect(extractAndValidatePluginArchive(missingEntryZip)).rejects.toMatchObject({
      code: 'MISSING_ENTRY_FILE',
    });
  });

  it('supports full local zip install -> asset serving -> toggle -> config -> upgrade -> uninstall lifecycle', async () => {
    const pluginsDir = await makeTempPluginsDir();
    const handler = createPluginsHandler({ pluginsDir });

    const zipV1 = await buildPluginZip({
      manifest: { version: '1.0.0' },
      entryContent: 'export const VERSION = "1.0.0";\n',
      styleContent: '.jb-demo { opacity: 1; }\n',
    });
    const shaV1 = computeSha256Hex(zipV1);

    // 1. Install via base64 JSON payload
    const installRes = await invoke(handler, {
      method: 'POST',
      url: '/api/plugins/install',
      origin: 'http://127.0.0.1:4173',
      body: {
        source: 'zip',
        filename: 'demo-waterfall-1.0.0.jbplugin',
        dataBase64: zipV1.toString('base64'),
        sha256: shaV1,
      },
    });
    expect(installRes.statusCode).toBe(200);
    expect(installRes.json?.ok).toBe(true);
    expect(installRes.json?.upgraded).toBe(false);
    expect(installRes.json?.plugin?.id).toBe('demo-waterfall');
    expect(installRes.json?.plugin?.enabled).toBe(true);
    expect(installRes.json?.plugin?.sha256).toBe(shaV1);
    expect(installRes.json?.plugin?.config).toEqual({
      compactMode: false,
      maxColumns: 4,
      layoutMode: 'auto',
    });

    // 2. GET /api/plugins/installed
    const listRes = await invoke(handler, { method: 'GET', url: '/api/plugins/installed' });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json?.plugins).toHaveLength(1);
    expect(listRes.json?.plugins[0].entryUrl).toBe(
      '/api/plugins/assets/demo-waterfall/index.mjs?v=1.0.0'
    );

    // 3. Safe static asset hosting (JS & CSS + traversal rejection)
    const jsAsset = await invoke(handler, {
      method: 'GET',
      url: '/api/plugins/assets/demo-waterfall/index.mjs?v=1.0.0',
    });
    expect(jsAsset.statusCode).toBe(200);
    expect(jsAsset.headers['content-type']).toBe('application/javascript; charset=utf-8');
    expect(jsAsset.headers['x-content-type-options']).toBe('nosniff');
    expect(jsAsset.raw.toString('utf8')).toContain('VERSION = "1.0.0"');

    const cssAsset = await invoke(handler, {
      method: 'GET',
      url: '/api/plugins/assets/demo-waterfall/styles.css',
    });
    expect(cssAsset.statusCode).toBe(200);
    expect(cssAsset.headers['content-type']).toBe('text/css; charset=utf-8');

    const traversalAsset = await invoke(handler, {
      method: 'GET',
      url: '/api/plugins/assets/demo-waterfall/%2e%2e/state.json',
    });
    expect(traversalAsset.statusCode).toBe(400);
    expect(traversalAsset.json?.code).toBe('INVALID_ASSET_PATH');

    // 4. Toggle enabled -> false
    const toggleRes = await invoke(handler, {
      method: 'POST',
      url: '/api/plugins/toggle',
      origin: 'http://127.0.0.1:4173',
      body: { pluginId: 'demo-waterfall', enabled: false },
    });
    expect(toggleRes.statusCode).toBe(200);
    expect(toggleRes.json?.plugin?.enabled).toBe(false);

    // 5. Config validation & persistence
    const badCfgRes = await invoke(handler, {
      method: 'POST',
      url: '/api/plugins/config',
      origin: 'http://127.0.0.1:4173',
      body: { pluginId: 'demo-waterfall', config: { maxColumns: 99 } },
    });
    expect(badCfgRes.statusCode).toBe(400);
    expect(badCfgRes.json?.code).toBe('INVALID_CONFIG_VALUE');

    const goodCfgRes = await invoke(handler, {
      method: 'POST',
      url: '/api/plugins/config',
      origin: 'http://127.0.0.1:4173',
      body: {
        pluginId: 'demo-waterfall',
        config: { compactMode: true, maxColumns: 2, layoutMode: 'grid' },
      },
    });
    expect(goodCfgRes.statusCode).toBe(200);
    expect(goodCfgRes.json?.config).toEqual({
      compactMode: true,
      maxColumns: 2,
      layoutMode: 'grid',
    });

    // 6. Upgrade via raw binary upload preserves enabled=false and saved config
    const zipV2 = await buildPluginZip({
      manifest: { version: '1.1.0' },
      entryContent: 'export const VERSION = "1.1.0";\n',
    });
    const upgradeRes = await invoke(handler, {
      method: 'POST',
      url: '/api/plugins/install?source=zip&filename=demo-waterfall-1.1.0.jbplugin',
      origin: 'http://127.0.0.1:4173',
      headers: { 'content-type': 'application/zip' },
      rawBody: zipV2,
    });
    expect(upgradeRes.statusCode).toBe(200);
    expect(upgradeRes.json?.upgraded).toBe(true);
    expect(upgradeRes.json?.plugin?.manifest?.version).toBe('1.1.0');
    expect(upgradeRes.json?.plugin?.enabled).toBe(false);
    const upgradedEntry = await invoke(handler, { method: 'GET', url: upgradeRes.json.plugin.entryUrl });
    expect(upgradedEntry.statusCode).toBe(403);
    expect(upgradedEntry.json.code).toBe('PLUGIN_DISABLED');
    expect(upgradeRes.json?.plugin?.config).toEqual({
      compactMode: true,
      maxColumns: 2,
      layoutMode: 'grid',
    });

    // 7. Uninstall removes plugin dir and state
    const uninstallRes = await invoke(handler, {
      method: 'POST',
      url: '/api/plugins/uninstall',
      origin: 'http://127.0.0.1:4173',
      body: { pluginId: 'demo-waterfall' },
    });
    expect(uninstallRes.statusCode).toBe(200);
    expect(uninstallRes.json?.uninstalled).toBe(true);

    const afterUninstall = await invoke(handler, { method: 'GET', url: '/api/plugins/installed' });
    expect(afterUninstall.json?.plugins).toEqual([]);
  });

  it('fetches, caches, and installs plugins from official & custom registries with mandatory SHA-256 check', async () => {
    const pluginsDir = await makeTempPluginsDir();
    const pkgV1 = await buildPluginZip({ manifest: { id: 'jotbrink-waterfall', version: '1.0.0' } });
    const shaV1 = computeSha256Hex(pkgV1);

    const officialRegistryJson = {
      schemaVersion: 1,
      registryId: 'mosim-official',
      name: 'Jotbrink Official Plugin Registry',
      updatedAt: '2026-12-20T00:00:00Z',
      plugins: [
        {
          id: 'jotbrink-waterfall',
          name: 'Visual Waterfall Editor',
          summary: 'Masonry viewer for X, YouTube, IG, FB, images, and links.',
          author: 'Mosim-AI',
          repository: 'Mosim-AI/jotbrink-plugins',
          latestVersion: '1.0.0',
          downloadUrl: 'https://github.com/Mosim-AI/jotbrink-plugins/releases/download/v1.0.0/waterfall.jbplugin',
          sha256: shaV1,
          category: 'views',
          tags: ['waterfall', 'x', 'youtube'],
          permissions: ['workbook:read', 'view:workspace', 'settings:own'],
          minAppVersion: '1.4.0',
          updatedAt: '2026-12-20T00:00:00Z',
        },
      ],
    };

    const customRegistryUrl = 'https://community.example.com/jotbrink-registry.json';
    const customRegistryJson = {
      schemaVersion: 1,
      name: 'Community Registry',
      updatedAt: '2026-12-20T00:00:00Z',
      plugins: [
        {
          id: 'community-helper',
          name: 'Community Helper',
          summary: 'Helpful community tool.',
          author: 'Community',
          repository: 'community/helper',
          latestVersion: '0.2.0',
          downloadUrl: 'https://community.example.com/helper.jbplugin',
          sha256: 'b'.repeat(64),
          category: 'utilities',
          tags: ['helper'],
          permissions: ['workbook:read'],
          minAppVersion: '1.4.0',
          updatedAt: '2026-12-20T00:00:00Z',
        },
      ],
    };

    let currentNow = 1_700_000_000_000;
    const fetchMock: PluginFetchFn = vi.fn(async (url: string) => {
      if (url === OFFICIAL_PLUGIN_REGISTRY_URL) {
        return mockFetchResponse({ status: 200, json: officialRegistryJson });
      }
      if (url === customRegistryUrl) {
        return mockFetchResponse({ status: 200, json: customRegistryJson });
      }
      if (url === 'https://github.com/Mosim-AI/jotbrink-plugins/releases/download/v1.0.0/waterfall.jbplugin') {
        return mockFetchResponse({
          status: 302,
          headers: { location: 'https://objects.githubusercontent.com/waterfall.jbplugin' },
        });
      }
      if (url === 'https://objects.githubusercontent.com/waterfall.jbplugin') {
        return mockFetchResponse({ status: 200, buffer: pkgV1 });
      }
      if (url === 'https://community.example.com/helper.jbplugin') {
        // Tampered payload whose SHA-256 will NOT match 'b'.repeat(64)
        return mockFetchResponse({ status: 200, buffer: pkgV1 });
      }
      return mockFetchResponse({ status: 404 });
    });

    const handler = createPluginsHandler({
      pluginsDir,
      fetchImpl: fetchMock,
      assertSafeUrl: (url) => assertSafePluginHttpsUrl(url, { skipDns: true }),
      now: () => currentNow,
    });

    // 1. Fetch catalog (fresh)
    const cat1 = await invoke(handler, { method: 'GET', url: '/api/plugins/catalog' });
    expect(cat1.statusCode).toBe(200);
    expect(cat1.json?.cached).toBe(false);
    expect(cat1.json?.plugins).toHaveLength(1);
    expect(cat1.json?.plugins[0].id).toBe('jotbrink-waterfall');

    // 2. Second fetch within 5 min uses cache
    const callsAfterFirst = (fetchMock as ReturnType<typeof vi.fn>).mock.calls.length;
    const cat2 = await invoke(handler, { method: 'GET', url: '/api/plugins/catalog' });
    expect(cat2.json?.cached).toBe(true);
    expect((fetchMock as ReturnType<typeof vi.fn>).mock.calls.length).toBe(callsAfterFirst);

    // 3. Add custom registry
    const addReg = await invoke(handler, {
      method: 'POST',
      url: '/api/plugins/registries',
      origin: 'http://127.0.0.1:4173',
      body: { action: 'add', url: customRegistryUrl },
    });
    expect(addReg.statusCode).toBe(200);
    expect(addReg.json?.registries).toHaveLength(1);
    expect(addReg.json?.added?.name).toBe('Community Registry');

    // 4. Catalog now includes both official and custom plugins
    const cat3 = await invoke(handler, { method: 'GET', url: '/api/plugins/catalog' });
    expect(cat3.json?.plugins.map((p: any) => p.id)).toEqual([
      'jotbrink-waterfall',
      'community-helper',
    ]);

    // 5. Install official plugin by pluginId (follows 302 redirect & verifies SHA-256)
    const regInstall = await invoke(handler, {
      method: 'POST',
      url: '/api/plugins/install',
      origin: 'http://127.0.0.1:4173',
      body: { source: 'registry', pluginId: 'jotbrink-waterfall' },
    });
    expect(regInstall.statusCode).toBe(200);
    expect(regInstall.json?.plugin?.id).toBe('jotbrink-waterfall');
    expect(regInstall.json?.plugin?.sourceType).toBe('official');

    // 6. Tampered archive from custom registry is rejected due to SHA-256 mismatch
    const tamperedInstall = await invoke(handler, {
      method: 'POST',
      url: '/api/plugins/install',
      origin: 'http://127.0.0.1:4173',
      body: { source: 'registry', pluginId: 'community-helper' },
    });
    expect(tamperedInstall.statusCode).toBe(400);
    expect(tamperedInstall.json?.code).toBe('SHA256_MISMATCH');

    // 7. Remove custom registry (and confirm official registry cannot be removed)
    const rmOfficial = await invoke(handler, {
      method: 'POST',
      url: '/api/plugins/registries',
      origin: 'http://127.0.0.1:4173',
      body: { action: 'remove', url: OFFICIAL_PLUGIN_REGISTRY_URL },
    });
    expect(rmOfficial.statusCode).toBe(400);
    expect(rmOfficial.json?.code).toBe('CANNOT_REMOVE_OFFICIAL');

    const rmCustom = await invoke(handler, {
      method: 'POST',
      url: '/api/plugins/registries',
      origin: 'http://127.0.0.1:4173',
      body: { action: 'remove', url: customRegistryUrl },
    });
    expect(rmCustom.statusCode).toBe(200);
    expect(rmCustom.json?.registries).toEqual([]);
  });

  it('supports GitHub direct install from release .jbplugin asset and zipball dist/ fallback', async () => {
    const pluginsDir = await makeTempPluginsDir();
    const releasePkg = await buildPluginZip({
      manifest: { id: 'gh-release-plugin', version: '2.0.0', repository: 'alice/gh-release-plugin' },
    });
    const zipballPkg = await buildPluginZip({
      prefix: 'bob-gh-zipball-plugin-abcdef1/dist/',
      manifest: { id: 'gh-zipball-plugin', version: '0.5.0', repository: 'bob/gh-zipball-plugin' },
    });

    const fetchMock: PluginFetchFn = vi.fn(async (url: string) => {
      if (url === 'https://api.github.com/repos/alice/gh-release-plugin/releases/tags/v2.0.0') {
        return mockFetchResponse({
          status: 200,
          json: {
            tag_name: 'v2.0.0',
            assets: [
              {
                name: 'gh-release-plugin-2.0.0.jbplugin',
                browser_download_url:
                  'https://github.com/alice/gh-release-plugin/releases/download/v2.0.0/gh-release-plugin-2.0.0.jbplugin',
              },
            ],
          },
        });
      }
      if (
        url ===
        'https://github.com/alice/gh-release-plugin/releases/download/v2.0.0/gh-release-plugin-2.0.0.jbplugin'
      ) {
        return mockFetchResponse({ status: 200, buffer: releasePkg });
      }
      if (url === 'https://api.github.com/repos/bob/gh-zipball-plugin/releases/latest') {
        return mockFetchResponse({ status: 404, json: { message: 'Not Found' } });
      }
      if (url === 'https://api.github.com/repos/bob/gh-zipball-plugin/zipball') {
        return mockFetchResponse({ status: 200, buffer: zipballPkg });
      }
      return mockFetchResponse({ status: 404 });
    });

    const handler = createPluginsHandler({
      pluginsDir,
      fetchImpl: fetchMock,
      assertSafeUrl: (url) => assertSafePluginHttpsUrl(url, { skipDns: true }),
    });

    // 1. Release asset install with `@v2.0.0` ref
    const res1 = await invoke(handler, {
      method: 'POST',
      url: '/api/plugins/install',
      origin: 'http://127.0.0.1:4173',
      body: { source: 'github', repo: 'alice/gh-release-plugin@v2.0.0' },
    });
    expect(res1.statusCode).toBe(200);
    expect(res1.json?.plugin?.id).toBe('gh-release-plugin');
    expect(res1.json?.plugin?.sourceType).toBe('github');
    expect(res1.json?.plugin?.repository).toBe('alice/gh-release-plugin');
    expect(res1.json?.plugin?.gitRef).toBe('v2.0.0');

    // 2. Fallback to repo zipball with `dist/jotbrink-plugin.json`
    const res2 = await invoke(handler, {
      method: 'POST',
      url: '/api/plugins/install',
      origin: 'http://127.0.0.1:4173',
      body: { source: 'github', repo: 'https://github.com/bob/gh-zipball-plugin' },
    });
    expect(res2.statusCode).toBe(200);
    expect(res2.json?.plugin?.id).toBe('gh-zipball-plugin');
    expect(res2.json?.plugin?.sourceType).toBe('github');
    expect(res2.json?.plugin?.repository).toBe('bob/gh-zipball-plugin');

    // 3. Invalid GitHub spec rejected
    const badSpec = await invoke(handler, {
      method: 'POST',
      url: '/api/plugins/install',
      origin: 'http://127.0.0.1:4173',
      body: { source: 'github', repo: 'https://gitlab.com/evil/repo' },
    });
    expect(badSpec.statusCode).toBe(400);
    expect(badSpec.json?.code).toBe('INVALID_GITHUB_SPEC');
  });
});
