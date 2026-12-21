import type { LookupAddress, LookupAllOptions } from 'node:dns';
import dns from 'node:dns/promises';
import { EventEmitter } from 'node:events';
import http from 'node:http';
import https from 'node:https';
import { PassThrough, Readable } from 'node:stream';
import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchPreviewResource } from '../../server/linkPreviewTransport';
import {
  assertSafePublicUrl,
  decodeHtmlEntities,
  extractBilibiliBvid,
  extractVimeoId,
  extractYouTubeVideoId,
  formatDuration,
  handleLinkPreviewHttp,
  resolveLinkPreview,
  isPrivateIp,
  parseHtmlMetadata,
} from '../../server/linkPreviewHandler';

describe('server/linkPreviewHandler pure utilities', () => {
  it('extracts YouTube video IDs from watch, youtu.be, shorts, and embed URLs', () => {
    expect(extractYouTubeVideoId(new URL('https://www.youtube.com/watch?v=dQw4w9WgXcQ'))).toBe(
      'dQw4w9WgXcQ'
    );
    expect(extractYouTubeVideoId(new URL('https://youtu.be/dQw4w9WgXcQ?t=42'))).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId(new URL('https://www.youtube.com/shorts/abcDEF123_-'))).toBe(
      'abcDEF123_-'
    );
    expect(extractYouTubeVideoId(new URL('https://example.com/watch?v=dQw4w9WgXcQ'))).toBeNull();
  });

  it('extracts Bilibili BV ID and Vimeo ID', () => {
    expect(
      extractBilibiliBvid(new URL('https://www.bilibili.com/video/BV1GJ411x7h7/?p=1'))
    ).toBe('BV1GJ411x7h7');
    expect(extractVimeoId(new URL('https://vimeo.com/76979871'))).toBe('76979871');
  });

  it('parses OpenGraph & HTML metadata with relative URL resolution and entity decoding', () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <title>Fallback Title &amp; Docs</title>
          <meta property="og:title" content="Jotbrink &#x5FC3;&#x667A;&#x5716; &amp; 筆記" />
          <meta property="og:site_name" content="Jotbrink Blog" />
          <meta property="og:image" content="/assets/cover.png" />
          <meta property="og:type" content="article" />
          <link rel="icon" href="/favicon-32.png" />
        </head>
        <body>Hello</body>
      </html>
    `;

    const meta = parseHtmlMetadata(html, 'https://docs.example.com/guide/intro');
    expect(meta.title).toBe('Jotbrink 心智圖 & 筆記');
    expect(meta.siteName).toBe('Jotbrink Blog');
    expect(meta.thumbnailUrl).toBe('https://docs.example.com/assets/cover.png');
    expect(meta.faviconUrl).toBe('https://docs.example.com/favicon-32.png');
    expect(meta.mediaType).toBe('webpage');
  });

  it('decodes HTML entities and formats durations', () => {
    expect(decodeHtmlEntities('A &amp; B &mdash; &#39;Test&#39;')).toBe("A & B — 'Test'");
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(3661)).toBe('1:01:01');
  });

  it('blocks private IPs and localhost to prevent SSRF', async () => {
    expect(isPrivateIp('127.0.0.1')).toBe(true);
    expect(isPrivateIp('10.0.0.5')).toBe(true);
    expect(isPrivateIp('192.168.1.10')).toBe(true);
    expect(isPrivateIp('169.254.169.254')).toBe(true);
    expect(isPrivateIp('::1')).toBe(true);
    expect(isPrivateIp('8.8.8.8')).toBe(false);

    await expect(assertSafePublicUrl('http://localhost:5173')).rejects.toThrow();
    await expect(assertSafePublicUrl('http://127.0.0.1:8080/admin')).rejects.toThrow();
    await expect(assertSafePublicUrl('http://192.168.0.1')).rejects.toThrow();
    await expect(assertSafePublicUrl('file:///C:/Windows/System32')).rejects.toThrow();
  });
});

describe('Public preview destinations', () => {
  it.each([
    '0.0.0.0', '100.64.0.1', '172.31.255.255', '192.0.2.8', '198.18.0.1',
    '224.0.0.1', '240.0.0.1', '255.255.255.255',
    '::', '::1', '0:0:0:0:0:0:0:1', '::ffff:7f00:1', '::ffff:a9fe:a9fe',
    '::ffff:192.168.2.3', '0:0:0:0:0:ffff:0a00:0001', '::ffff:e000:0001',
    'fc00::1', 'fd12::1', 'fe80::1', 'febf::1', 'ff02::1', '64:ff9b::808:808',
    '64:ff9b:1::1', '2001:db8::1', '2002::1', '3fff::1', 'not-an-ip',
  ])('excludes non-public or invalid addresses (%s)', (address) => {
    expect(isPrivateIp(address)).toBe(true);
  });

  it.each(['8.8.8.8', '::ffff:808:808', '::ffff:8.8.8.8', '2606:4700:4700::1111'])(
    'accepts public unicast %s', (address) => {
      expect(isPrivateIp(address)).toBe(false);
    }
  );
});

const v4 = { address: '93.184.216.34', family: 4 };
const v6 = { address: '2606:4700:4700::1111', family: 6 };
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const image = { headers: { 'content-type': 'image/png' }, body: png };
const imageUrl = 'data:image/png;base64,' + png.toString('base64');
const origin = 'https://page.example';

interface Reply {
  status?: number;
  headers?: http.IncomingHttpHeaders;
  body?: Buffer | string | Readable;
}

describe('Preview requests with controlled DNS and HTTP responses', () => {
  const calls: { url: URL; options: http.RequestOptions; response: http.IncomingMessage }[] = [];
  let reply: (url: URL) => Reply;
  const lookup = vi.fn(async (_host: string) => [v4]);

  beforeEach(() => {
    calls.length = 0;
    reply = () => ({ body: 'ok' });
    lookup.mockReset().mockResolvedValue([v4]);
    // Vitest infers only the final overload of dns.lookup unless narrowed here.
    const resolver: { lookup(host: string, options: LookupAllOptions): Promise<LookupAddress[]> } = dns;
    vi.spyOn(resolver, 'lookup').mockImplementation(lookup);
    // No real sockets, DNS, or automatic redirects. Capture the transport's exact options.
    const request = (url: URL, options: http.RequestOptions, ready: (response: http.IncomingMessage) => void) => {
      const result = reply(url);
      const stream = result.body instanceof Readable ? result.body : Readable.from([Buffer.from(result.body ?? '')]);
      const response = Object.assign(stream, {
        statusCode: result.status ?? 200, headers: result.headers ?? {},
      }) as unknown as http.IncomingMessage;
      calls.push({ url, options, response });
      return Object.assign(new EventEmitter(), { end: () => ready(response) }) as unknown as http.ClientRequest;
    };
    vi.spyOn(http, 'request').mockImplementation(request as typeof http.request);
    vi.spyOn(https, 'request').mockImplementation(request as typeof https.request);
    vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Unexpected alternate transport'); }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([
    'http://localhost.', 'http://app.localhost', 'http://app.local.', 'https://app.internal',
    'http://user:pass@page.example', 'https://user@page.example', 'file:///test',
    'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'http://[::ffff:a9fe:a9fe]/',
    'http://[64:ff9b::1]/', 'http://[2001:db8::1]/',
  ])('rejects %s before resolving or connecting', async (url) => {
    await expect(fetchPreviewResource(url)).rejects.toThrow();
    expect(lookup).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
  });

  it('handles public IP literals without a DNS call', async () => {
    await expect(assertSafePublicUrl('https://[2606:4700:4700::1111]')).resolves.toBeInstanceOf(URL);
    await fetchPreviewResource('https://8.8.8.8/');
    expect(lookup).not.toHaveBeenCalled();
    expect(calls).toHaveLength(1);
  });

  it('applies identical IPv4 rules to mapped literals and DNS records', async () => {
    const mapped = await assertSafePublicUrl('https://[::ffff:8.8.8.8]/');
    expect(mapped.hostname).toBe('[::ffff:808:808]');
    lookup.mockResolvedValueOnce([{ address: '::ffff:808:808', family: 6 }])
      .mockResolvedValueOnce([{ address: '::ffff:a9fe:a9fe', family: 6 }]);
    await expect(fetchPreviewResource(origin)).resolves.toMatchObject({ status: 200 });
    await expect(fetchPreviewResource(origin)).rejects.toThrow(/Non-public/);
    expect(calls).toHaveLength(1);
  });

  it('rejects errors, empty, malformed or mixed DNS answers without a request', async () => {
    lookup.mockRejectedValueOnce(new Error('lookup failed'))
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ ...v4, family: 6 }])
      .mockResolvedValueOnce([v4, { address: '::ffff:7f00:1', family: 6 }]);
    for (let n = 0; n < 4; n++) await expect(fetchPreviewResource(origin)).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });

  it('expires a stalled DNS lookup without starting a late request', async () => {
    let finish!: (records: typeof v4[]) => void;
    lookup.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    await expect(fetchPreviewResource(origin, { timeoutMs: 30 })).rejects.toMatchObject({ name: 'TimeoutError' });
    finish([v4]);
    await Promise.resolve();
    expect(calls).toHaveLength(0);
  });

  it('uses exactly the approved DNS answers while retaining the HTTPS name', async () => {
    lookup.mockResolvedValueOnce([v4, v6]);
    await fetchPreviewResource(origin);
    const [{ url, options }] = calls;
    expect(url.hostname).toBe('page.example');
    expect(options.agent).toBe(false);
    const callback = vi.fn();
    options.lookup!(url.hostname, { all: true }, callback);
    expect(callback).toHaveBeenCalledWith(null, [v4, v6]);
    options.lookup!(url.hostname, {}, callback);
    expect(callback).toHaveBeenLastCalledWith(null, v4.address, 4);
    expect(lookup).toHaveBeenCalledExactlyOnceWith('page.example', { all: true });
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([301, 302, 303, 307, 308])('checks the next destination before following %i', async (status) => {
    reply = () => ({ status, headers: { location: 'http://127.0.0.1/' } });
    await expect(fetchPreviewResource(origin)).rejects.toThrow(/Non-public/);
    expect(calls).toHaveLength(1);
    expect(calls[0].response.destroyed).toBe(true);
  });

  it('revalidates even a relative redirect and stops on a changed DNS answer', async () => {
    reply = () => ({ status: 302, headers: { location: '/next' } });
    lookup.mockResolvedValueOnce([v4]).mockResolvedValueOnce([{ address: '10.0.0.1', family: 4 }]);
    await expect(fetchPreviewResource(origin)).rejects.toThrow(/Non-public/);
    expect(lookup).toHaveBeenCalledTimes(2);
    expect(calls).toHaveLength(1);
  });

  it.each(['', 'https://user@other.example', 'file:///test', 'http://host.internal'])(
    'refuses missing or disallowed Location %s', async (location) => {
      reply = () => ({ status: 302, headers: { location } });
      await expect(fetchPreviewResource(origin)).rejects.toThrow();
      expect(calls).toHaveLength(1);
    }
  );

  it.each([5, 6])('limits a chain of %i redirects to six requests', async (count) => {
    reply = (url) => {
      const n = Number(url.pathname.slice(1));
      return n < count ? { status: 302, headers: { location: './' + (n + 1) } } : { body: 'done' };
    };
    const result = fetchPreviewResource(origin + '/0');
    if (count === 5) await expect(result).resolves.toMatchObject({ url: origin + '/5' });
    else await expect(result).rejects.toThrow(/Too many/);
    expect(calls).toHaveLength(6);
    expect(new Set(calls.map((c) => c.options.signal)).size).toBe(1);
  });

  it.each([301, 302, 303, 307, 308])('applies the method and header policy on %i', async (status) => {
    reply = (url) => url.pathname === '/' ? { status, headers: { location: '/middle' } } :
      url.pathname === '/middle' ? { status: 307, headers: { location: 'https://cdn.example/end' } } : {};
    await fetchPreviewResource(origin, { method: 'POST', headers: {
      Authorization: 'test', Cookie: 'test', 'Proxy-Authorization': 'test', Referer: origin,
      'X-Api-Key': 'test', Accept: 'text/html', 'Content-Type': 'application/json',
    } });
    expect(calls[1].options.method).toBe(status >= 307 ? 'POST' : 'GET');
    expect(calls[1].options.headers).toHaveProperty('authorization', 'test');
    if (status < 307) expect(calls[1].options.headers).not.toHaveProperty('content-type');
    expect(calls[2].options.headers).toEqual({ accept: 'text/html', 'accept-encoding': 'gzip, deflate, br' });
  });

  it('preserves HEAD and bounds decoded bodies', async () => {
    reply = (url) => url.pathname === '/' ? { status: 303, headers: { location: '/end' } } :
      { body: gzipSync('preview text'), headers: { 'content-encoding': 'gzip' } };
    const head = await fetchPreviewResource(origin, { method: 'HEAD' });
    expect(calls[1].options.method).toBe('HEAD');
    expect(head.bytes.length).toBe(0);
    const response = await fetchPreviewResource(origin, { maxBytes: 7 });
    expect(response.bytes.toString()).toBe('preview');
  });

  it.each(['identity', 'gzip'])('aborts a stalled %s response body after headers', async (encoding) => {
    const body = new PassThrough();
    reply = () => ({ body, headers: { 'content-encoding': encoding } });
    await expect(fetchPreviewResource(origin, { timeoutMs: 60 })).rejects.toMatchObject({ name: 'AbortError' });
    expect(body.destroyed).toBe(true);
  });

  it('retries an unsuccessful preview instead of caching the error body', async () => {
    const page = origin + '/retry';
    reply = () => ({ status: 503, body: '<title>Upstream failure</title>' });
    await expect(resolveLinkPreview(page)).rejects.toThrow(/HTTP 503/);
    reply = () => image;
    expect((await resolveLinkPreview(page)).thumbnailDataUrl).toBe(imageUrl);
    expect(calls).toHaveLength(2);
  });

  it('uses the final page URL for relative metadata and caches only the completed result', async () => {
    reply = (url) => {
      if (url.hostname === 'page.example') return { status: 301, headers: { location: '//docs.example/news/post' } };
      if (url.pathname === '/news/post') return {
        body: '<title>News</title><meta property="og:image" content="cover.png"><link rel="icon" href="/icon.png">',
      };
      return image;
    };
    const page = origin + '/cache';
    const result = await resolveLinkPreview(page, { bypassCache: true });
    expect(result).toMatchObject({ title: 'News', siteName: 'docs.example', thumbnailDataUrl: imageUrl, faviconDataUrl: imageUrl });
    expect(calls.map((c) => c.url.href)).toEqual(expect.arrayContaining([
      'https://docs.example/news/cover.png', 'https://docs.example/icon.png',
    ]));
    expect(await resolveLinkPreview(page)).toEqual(result);
    expect(calls).toHaveLength(4);
  });

  it('omits disallowed thumbnails and icons while keeping the page preview', async () => {
    reply = (url) => url.pathname === '/images'
      ? { body: '<title>Safe page</title><meta property="og:image" content="/redirect">' }
      : { status: 302, headers: { location: 'http://[::1]/' } };
    const result = await resolveLinkPreview(origin + '/images', { bypassCache: true });
    expect(result.title).toBe('Safe page');
    expect(result.thumbnailDataUrl).toBeUndefined();
    expect(result.faviconDataUrl).toBeUndefined();
    expect(calls.map((c) => c.url.pathname).sort()).toEqual(['/favicon.ico', '/images', '/redirect']);
  });

  it('uses a single fetch for an image and rejects oversized decoded image data', async () => {
    reply = () => image;
    expect((await resolveLinkPreview(origin + '/photo.png', { bypassCache: true })).thumbnailDataUrl).toBe(imageUrl);
    expect(calls).toHaveLength(1);
    reply = () => ({
      body: gzipSync(Buffer.alloc(901 * 1024)),
      headers: { 'content-type': 'image/png', 'content-encoding': 'gzip' },
    });
    const oversized = await resolveLinkPreview(origin + '/large.png', { bypassCache: true });
    expect(oversized.thumbnailDataUrl).toBeUndefined();
  });

  it.each([
    ['https://youtu.be/dQw4w9WgXcQ', 'www.youtube.com'],
    ['https://vimeo.com/76979871', 'vimeo.com'],
    ['https://www.bilibili.com/video/BV1GJ411x7h7', 'api.bilibili.com'],
  ])('validates provider metadata, thumbnail and favicon for %s', async (url, api) => {
    reply = (target) => {
      if (target.hostname !== api || target.pathname.endsWith('.ico')) return image;
      const thumbnail = 'https://img.example/poster.png';
      return { body: JSON.stringify({
        title: 'Example video', thumbnail_url: thumbnail,
        code: 0, data: { title: 'Example video', pic: thumbnail },
      }) };
    };
    const result = await resolveLinkPreview(url, { bypassCache: true });
    expect(result).toMatchObject({ title: 'Example video', mediaType: 'video', thumbnailDataUrl: imageUrl, faviconDataUrl: imageUrl });
    expect(calls[0].url.hostname).toBe(api);
    expect(calls.some((c) => c.url.hostname === 'img.example')).toBe(true);
    expect(calls.every((c) => c.options.lookup && c.options.agent === false)).toBe(true);
  });

  it('keeps the video title when provider media DNS fails', async () => {
    lookup.mockImplementation(async (host) => host === 'img.example' ? [] : [v4]);
    reply = (url) => url.pathname.endsWith('.ico') ? image :
      { body: JSON.stringify({ title: 'Public title', thumbnail_url: 'https://img.example/image.jpg' }) };
    const preview = await resolveLinkPreview('https://vimeo.com/123456', { bypassCache: true });
    expect(preview.title).toBe('Public title');
    expect(preview.thumbnailDataUrl).toBeUndefined();
    expect(calls.every((c) => c.url.hostname === 'vimeo.com')).toBe(true);
  });

  it.each([
    'https://www.instagram.com/p/Demo123/',
    'https://www.facebook.com/example/posts/123456',
    'https://www.threads.net/@example/post/abc123',
  ])('uses validated media requests for %s', async (url) => {
    reply = (target) => target.hostname === 'img.example' || target.pathname.endsWith('.ico') ? image : {
      body: '<meta property="og:title" content="Demo post"><meta property="og:image" content="https://img.example/public.png">',
    };
    const preview = await resolveLinkPreview(url, { bypassCache: true });
    expect(preview.thumbnailDataUrl).toBe(imageUrl);
    expect(calls.every((c) => c.options.lookup && c.options.agent === false)).toBe(true);
  });

  it('checks avatar and media destinations on tweet cards', async () => {
    reply = (url) => url.hostname === 'api.fxtwitter.com'
      ? { body: JSON.stringify({ tweet: { text: 'Demo post', author: {
        name: 'Example', screen_name: 'demo', avatar_url: 'http://localhost/avatar',
      }, media: { photos: [{ url: 'https://img.example/photo.png' }] } } }) } : image;
    const preview = await resolveLinkPreview('https://x.com/demo/status/12345678', { bypassCache: true });
    expect(preview.mediaType).toBe('tweet');
    expect(calls.map((c) => c.url.hostname)).toEqual(['api.fxtwitter.com', 'img.example']);
  });

  async function invoke(headers: http.IncomingHttpHeaders, address = '127.0.0.1', method = 'GET') {
    const req = {
      method, url: '/api/link-preview?refresh=1&url=https%3A%2F%2Fpage.example%2Fendpoint',
      headers, socket: { remoteAddress: address },
    } as http.IncomingMessage;
    const end = vi.fn();
    const res = { setHeader: vi.fn(), end } as unknown as http.ServerResponse;
    const handled = await handleLinkPreviewHttp(req, res, async () => ['https://notes.example']);
    expect(handled).toBe(true);
    return { status: res.statusCode, data: JSON.parse(end.mock.calls[0][0]) };
  }

  it('enforces request origins and methods before DNS or cache access', async () => {
    const host = '127.0.0.1:5199';
    for (const headers of [
      { host, origin: 'null' }, { host, origin: 'https://elsewhere.example' },
      { host, 'sec-fetch-site': 'cross-site' },
      { host: 'unknown.example', origin: 'https://unknown.example', 'x-forwarded-proto': 'https' },
    ]) {
      expect(await invoke(headers)).toMatchObject({ status: 403, data: { code: 'INVALID_ORIGIN' } });
    }
    expect((await invoke({ host }, '127.0.0.1', 'POST')).status).toBe(405);
    expect(lookup).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
  });

  it('accepts ordinary reads, LAN and explicitly trusted HTTPS proxy origins', async () => {
    const host = '127.0.0.1:5199';
    reply = () => image;
    expect((await invoke({ host })).status).toBe(200);
    expect((await invoke({ host, origin: 'http://' + host })).status).toBe(200);
    expect((await invoke({ host: '192.0.2.10', origin: 'http://192.0.2.10' }, '192.0.2.11')).status).toBe(200);
    expect((await invoke({
      host, origin: 'https://notes.example', 'x-forwarded-host': 'notes.example', 'x-forwarded-proto': 'https',
    })).status).toBe(200);
  });

  it('returns a stable 422 response for upstream HTTP errors', async () => {
    reply = () => ({ status: 404, body: '<title>Unavailable</title>' });
    expect(await invoke({ host: 'localhost:5199' })).toEqual({
      status: 422, data: { error: 'Unable to preview this link' },
    });
    expect(calls).toHaveLength(1);
  });

  it('does not disclose resolver diagnostics in the API response', async () => {
    lookup.mockRejectedValueOnce(new Error('test resolver detail'));
    expect(await invoke({ host: 'localhost:5199' })).toEqual({
      status: 422, data: { error: 'Unable to preview this link' },
    });
    expect(calls).toHaveLength(0);
  });
});
