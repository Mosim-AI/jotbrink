import type { LookupAddress, LookupAllOptions } from 'node:dns';
import dns from 'node:dns/promises';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as transport from '../../server/linkPreviewTransport';
import {
  buildFacebookFallbackTitle,
  buildInstagramFallbackTitle,
  decodeHtmlEntities,
  extractFacebookInfo,
  extractInstagramInfo,
  extractThreadsInfo,
  formatFacebookPreviewTitle,
  formatInstagramPreviewTitle,
  isFacebookMetricOnlyTitle,
  parseHtmlMetadata,
  parseInstagramEmbedHtml,
  resolveLinkPreview,
} from '../../server/linkPreviewHandler';
import {
  DEFAULT_GLOBAL_SETTINGS,
  detectPreliminaryMediaType,
  isMetaSocialPreviewUrl,
  resolveLinkDisplayMode,
} from '../core/linkDisplay';
import type { GlobalSettings, WorkbookLinkSettings } from '../core/types';

// Keep the existing HTML and image fixtures offline, including the initial URL check.
function mockPreviewRequests(fixture: (url: string, options: transport.PreviewRequestOptions) => Response) {
  const resolver: { lookup(host: string, options: LookupAllOptions): Promise<LookupAddress[]> } = dns;
  vi.spyOn(resolver, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
  return vi.spyOn(transport, 'fetchPreviewResource').mockImplementation(async (url, options = {}) => {
    const response = fixture(url, options);
    return {
      url,
      status: response.status,
      ok: response.ok,
      headers: Object.fromEntries(response.headers),
      bytes: Buffer.from(await response.arrayBuffer()),
    };
  });
}

// Minimal valid 1x1 PNG buffer for deterministic preview tests
const TINY_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

describe('Wave 3 WP9 (F13) — Instagram / Facebook / Threads Link Preview', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('extracts Instagram post, reel, tv, story, share, and profile URLs', () => {
    expect(extractInstagramInfo(new URL('https://www.instagram.com/p/CmUv48DLvxd/?utm_source=ig'))).toEqual({
      kind: 'post',
      shortcode: 'CmUv48DLvxd',
    });
    expect(extractInstagramInfo(new URL('https://www.instagram.com/leomessi/p/CmUv48DLvxd/'))).toEqual({
      kind: 'post',
      username: 'leomessi',
      shortcode: 'CmUv48DLvxd',
    });
    expect(extractInstagramInfo(new URL('https://www.instagram.com/reel/C8xK2yRpx0U/'))).toEqual({
      kind: 'reel',
      shortcode: 'C8xK2yRpx0U',
    });
    expect(extractInstagramInfo(new URL('https://instagr.am/p/BsOGulcndj-/'))).toEqual({
      kind: 'post',
      shortcode: 'BsOGulcndj-',
    });
    expect(extractInstagramInfo(new URL('https://www.instagram.com/nasa/'))).toEqual({
      kind: 'profile',
      username: 'nasa',
    });
    expect(extractInstagramInfo(new URL('https://www.instagram.com/stories/nasa/123456/'))).toEqual({
      kind: 'story',
      username: 'nasa',
      shortcode: '123456',
    });
    expect(extractInstagramInfo(new URL('https://www.instagram.com/explore/'))).toEqual({
      kind: 'other',
    });
    expect(extractInstagramInfo(new URL('https://example.com/p/CmUv48DLvxd/'))).toBeNull();
  });

  it('extracts Facebook post, reel, watch, video, photo, group, share, and profile URLs while ignoring l.facebook.com', () => {
    expect(
      extractFacebookInfo(new URL('https://www.facebook.com/NASA/posts/pfbid02AAycZm3Jq4VDKq'))
    ).toEqual({
      kind: 'post',
      pageName: 'NASA',
      contentId: 'pfbid02AAycZm3Jq4VDKq',
    });
    expect(extractFacebookInfo(new URL('https://www.facebook.com/reel/3009630156042088/'))).toEqual({
      kind: 'reel',
      contentId: '3009630156042088',
    });
    expect(extractFacebookInfo(new URL('https://www.facebook.com/watch/?v=10153231379946729'))).toEqual({
      kind: 'video',
      contentId: '10153231379946729',
    });
    expect(extractFacebookInfo(new URL('https://fb.watch/abcDEF123/'))).toEqual({
      kind: 'video',
      contentId: 'abcDEF123',
      isShareLink: true,
    });
    expect(extractFacebookInfo(new URL('https://www.facebook.com/share/r/1XyZ987/'))).toEqual({
      kind: 'reel',
      contentId: '1XyZ987',
      isShareLink: true,
    });
    expect(extractFacebookInfo(new URL('https://www.facebook.com/photo/?fbid=775867294575313'))).toEqual({
      kind: 'photo',
      contentId: '775867294575313',
    });
    expect(
      extractFacebookInfo(new URL('https://m.facebook.com/groups/react/posts/99887766/'))
    ).toEqual({
      kind: 'group-post',
      pageName: 'react',
      contentId: '99887766',
    });
    expect(extractFacebookInfo(new URL('https://www.facebook.com/NASA'))).toEqual({
      kind: 'profile',
      pageName: 'NASA',
    });
    expect(
      extractFacebookInfo(new URL('https://l.facebook.com/l.php?u=https%3A%2F%2Fexample.com'))
    ).toBeNull();
  });

  it('extracts Threads URLs', () => {
    expect(extractThreadsInfo(new URL('https://www.threads.net/@zuck/post/C9abc123'))).toEqual({
      kind: 'post',
      username: 'zuck',
      shortcode: 'C9abc123',
    });
    expect(extractThreadsInfo(new URL('https://www.threads.com/@zuck'))).toEqual({
      kind: 'profile',
      username: 'zuck',
    });
  });

  it('formats Instagram titles cleanly and builds distinguishable fallbacks when login-gated', () => {
    const post = formatInstagramPreviewTitle({
      ogTitle: 'Leo Messi 在 Instagram: "CAMPEONES DEL MUNDO!!!!!!! 🌎🏆"',
      info: { kind: 'post', shortcode: 'CmUv48DLvxd', username: 'leomessi' },
    });
    expect(post.title).toBe('Leo Messi：CAMPEONES DEL MUNDO!!!!!!! 🌎🏆');
    expect(post.author).toBe('Leo Messi');

    const profile = formatInstagramPreviewTitle({
      ogTitle: 'NASA（@nasa）• Instagram 個人檔案',
      info: { kind: 'profile', username: 'nasa' },
    });
    expect(profile.title).toBe('NASA (@nasa)');
    expect(profile.username).toBe('nasa');

    // Login wall / deleted post fallback must NEVER be bare "Instagram"
    const gated = formatInstagramPreviewTitle({
      ogTitle: 'Instagram',
      titleTag: 'Instagram',
      info: { kind: 'reel', shortcode: 'C8xK2yRpx0U' },
    });
    expect(gated.title).toBe('Instagram Reel · C8xK2yRpx0U');
    expect(buildInstagramFallbackTitle({ kind: 'post', username: 'design', shortcode: 'AbCd123' })).toBe(
      '@design · Instagram Post (AbCd123)'
    );
  });

  it('parses Instagram /embed/captioned/ HTML and strips comment-count boilerplate', () => {
    const html = `
      <html><body>
        <span class="UsernameText">world_record_egg</span>
        <img class="EmbeddedMediaImage" src="https://scontent.cdninstagram.com/v/egg.jpg?a=1&amp;b=2" />
        <div class="Caption">
          <a class="CaptionUsername">world_record_egg</a>
          Let's set a world record together!
          <div class="CaptionComments">查看所有 3,756,599 則留言</div>
        </div>
      </body></html>
    `;
    const embed = parseInstagramEmbedHtml(html);
    expect(embed.username).toBe('world_record_egg');
    expect(embed.thumbnailUrl).toBe('https://scontent.cdninstagram.com/v/egg.jpg?a=1&b=2');
    expect(embed.caption).toBe("Let's set a world record together!");
    expect(embed.isVideo).toBe(false);
  });

  it('formats Facebook post captions, replaces metric-only reel og:title, and builds distinguishable fallbacks', () => {
    expect(isFacebookMetricOnlyTitle('26 萬次觀看 · 3,687 個心情')).toBe(true);
    expect(isFacebookMetricOnlyTitle('1.2M views · 5K reactions')).toBe(true);
    expect(isFacebookMetricOnlyTitle('NASA - National Aeronautics')).toBe(false);

    const post = formatFacebookPreviewTitle({
      ogTitle: 'NASA - National Aeronautics and Space Administration',
      description: 'Snapshots of 2026 from low Earth orbit 📸',
      info: { kind: 'post', pageName: 'NASA', contentId: 'pfbid02AA' },
    });
    expect(post.title).toBe('NASA：Snapshots of 2026 from low Earth orbit 📸');
    expect(post.siteName).toBe('Facebook · NASA - National Aeronautics and Space Administration');

    const reel = formatFacebookPreviewTitle({
      ogTitle: '26 萬次觀看 · 3,687 個心情',
      description: 'Our exploration of space and air expands our knowledge',
      info: { kind: 'reel', pageName: 'NASA', contentId: '3009630156042088' },
    });
    expect(reel.title).toBe('NASA：Our exploration of space and air expands our knowledge');
    expect(reel.siteName).toBe('Facebook · NASA');

    const gated = formatFacebookPreviewTitle({
      ogTitle: 'Facebook',
      titleTag: 'Error',
      info: { kind: 'photo', contentId: '775867294575313' },
    });
    expect(gated.title).toBe('Facebook Photo · 775867294575…');
    expect(buildFacebookFallbackTitle({ kind: 'post', pageName: 'NASA', contentId: '12345' })).toBe(
      'NASA · Facebook Post (12345)'
    );
  });

  it('decodes Meta HTML entities safely including out-of-range numeric entities and NBSP', () => {
    expect(decodeHtmlEntities('26&#xa0;&#x842c; &#064;nasa &#x1f95a;')).toBe('26 萬 @nasa 🥚');
    expect(decodeHtmlEntities('Bad &#99999999; entity')).toBe('Bad &#99999999; entity');
  });

  it('resolves Meta link preview end-to-end with mocked transport, rejecting HTML disguised as image', async () => {
    const fetchMock = mockPreviewRequests((url, init) => {
      const ua = init.headers?.['User-Agent'] ?? '';

      if (url === 'https://www.instagram.com/p/MockPost123/') {
        expect(ua).toContain('WhatsApp');
        const html = `<!doctype html><html><head>
          <meta property="og:title" content="Test Studio 在 Instagram: &quot;New minimalist lamp design&quot;" />
          <meta property="og:url" content="https://www.instagram.com/teststudio/p/MockPost123/" />
          <meta property="og:image" content="https://scontent.cdninstagram.com/v/mock-lamp.png" />
        </head><body></body></html>`;
        return new Response(html, { status: 200, headers: { 'content-type': 'text/html' } });
      }
      if (url === 'https://scontent.cdninstagram.com/v/mock-lamp.png') {
        return new Response(TINY_PNG_BYTES, { status: 200, headers: { 'content-type': 'image/png' } });
      }
      if (url === 'https://www.instagram.com/favicon.ico') {
        return new Response(TINY_PNG_BYTES, { status: 200, headers: { 'content-type': 'image/png' } });
      }
      // Simulate lookaside returning HTML error page instead of image
      if (url === 'https://www.facebook.com/TestPage/posts/pfbidMock1') {
        const html = `<!doctype html><html><head>
          <meta property="og:type" content="video.other" />
          <meta property="og:title" content="TestPage" />
          <meta property="og:description" content="Launch announcement for Jotbrink!" />
          <meta property="og:image" content="https://scontent.fbcdn.net/blocked-html" />
        </head><body></body></html>`;
        return new Response(html, { status: 200, headers: { 'content-type': 'text/html' } });
      }
      if (url === 'https://scontent.fbcdn.net/blocked-html') {
        return new Response('<html>Login required</html>', {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        });
      }
      if (url === 'https://www.facebook.com/favicon.ico') {
        return new Response(TINY_PNG_BYTES, { status: 200, headers: { 'content-type': 'image/png' } });
      }
      return new Response('Not Found', { status: 404 });
    });

    const igRes = await resolveLinkPreview('https://www.instagram.com/p/MockPost123/', {
      bypassCache: true,
    });
    expect(igRes.mediaType).toBe('webpage');
    expect(igRes.title).toBe('Test Studio：New minimalist lamp design');
    expect(igRes.siteName).toBe('Instagram · @teststudio');
    expect(igRes.thumbnailDataUrl?.startsWith('data:image/png;base64,')).toBe(true);
    expect(igRes.faviconDataUrl?.startsWith('data:image/png;base64,')).toBe(true);

    const fbRes = await resolveLinkPreview('https://www.facebook.com/TestPage/posts/pfbidMock1', {
      bypassCache: true,
    });
    // Must NOT misclassify regular Facebook post as video despite og:type="video.other"
    expect(fbRes.mediaType).toBe('webpage');
    expect(fbRes.title).toBe('TestPage：Launch announcement for Jotbrink!');
    // Must reject HTML response instead of corrupting it into data:image/jpeg
    expect(fbRes.thumbnailDataUrl).toBeUndefined();
    expect(fetchMock).toHaveBeenCalled();
  });

  it('ignores whitespace-only og:description so meta name=description is preserved, and falls back to IG embed when og:image fails download', async () => {
    const htmlWithBlankOgDesc = `<!doctype html><html><head>
      <meta property="og:description" content="     " />
      <meta name="description" content="Real fallback caption text" />
    </head><body></body></html>`;
    const parsed = parseHtmlMetadata(htmlWithBlankOgDesc, 'https://www.facebook.com/reel/123/');
    expect(parsed.description).toBe('Real fallback caption text');

    mockPreviewRequests((url) => {
      if (url === 'https://www.instagram.com/p/ExpiredThumb1/') {
        const html = `<!doctype html><html><head>
          <meta property="og:title" content="Maker 在 Instagram: &quot;Handcrafted desk&quot;" />
          <meta property="og:image" content="https://scontent.cdninstagram.com/v/expired.jpg" />
        </head><body></body></html>`;
        return new Response(html, { status: 200, headers: { 'content-type': 'text/html' } });
      }
      if (url === 'https://scontent.cdninstagram.com/v/expired.jpg') {
        return new Response('Forbidden', { status: 403 });
      }
      if (url === 'https://www.instagram.com/p/ExpiredThumb1/embed/captioned/') {
        const embedHtml = `<html><body>
          <span class="UsernameText">maker_studio</span>
          <img class="EmbeddedMediaImage" src="https://scontent.cdninstagram.com/v/working.png" />
        </body></html>`;
        return new Response(embedHtml, { status: 200, headers: { 'content-type': 'text/html' } });
      }
      if (url === 'https://scontent.cdninstagram.com/v/working.png') {
        return new Response(TINY_PNG_BYTES, { status: 200, headers: { 'content-type': 'image/png' } });
      }
      if (url === 'https://www.instagram.com/favicon.ico') {
        return new Response(TINY_PNG_BYTES, { status: 200, headers: { 'content-type': 'image/png' } });
      }
      return new Response('Not Found', { status: 404 });
    });

    const igRecovered = await resolveLinkPreview('https://www.instagram.com/p/ExpiredThumb1/', {
      bypassCache: true,
    });
    expect(igRecovered.title).toBe('Maker：Handcrafted desk');
    expect(igRecovered.siteName).toBe('Instagram · @maker_studio');
    expect(igRecovered.thumbnailDataUrl?.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('defaults IG/FB social links to thumbnail+title while honoring 3-tier overrides and reel video detection', () => {
    const inheritWb: WorkbookLinkSettings = { displayMode: 'inherit', thumbnailSize: 'inherit' };

    expect(isMetaSocialPreviewUrl('https://www.instagram.com/p/CmUv48DLvxd/')).toBe(true);
    expect(isMetaSocialPreviewUrl('https://www.facebook.com/NASA/posts/123')).toBe(true);
    expect(isMetaSocialPreviewUrl('https://fb.watch/xyz/')).toBe(true);
    expect(isMetaSocialPreviewUrl('https://www.threads.net/@zuck')).toBe(true);
    expect(isMetaSocialPreviewUrl('https://l.facebook.com/l.php?u=https://example.com')).toBe(false);
    expect(isMetaSocialPreviewUrl('https://github.com/Mosim-AI/jotbrink')).toBe(false);

    // Preliminary media type detects IG Reels & FB Reels/Watch as video
    expect(detectPreliminaryMediaType('https://www.instagram.com/reel/C8xK2yRpx0U/')).toBe('video');
    expect(detectPreliminaryMediaType('https://www.instagram.com/p/CmUv48DLvxd/')).toBe('webpage');
    expect(detectPreliminaryMediaType('https://www.facebook.com/reel/3009630156042088/')).toBe('video');
    expect(detectPreliminaryMediaType('https://fb.watch/abc123/')).toBe('video');
    expect(detectPreliminaryMediaType('https://www.facebook.com/NASA/posts/pfbid02AA')).toBe('webpage');

    // Under default separateMediaLinkRules, IG/FB posts get 'both' (Thumbnail + Title)
    expect(
      resolveLinkDisplayMode(
        {
          url: 'https://www.instagram.com/p/CmUv48DLvxd/',
          mediaType: 'webpage',
          displayModeOverride: 'inherit',
        },
        inheritWb,
        DEFAULT_GLOBAL_SETTINGS
      )
    ).toBe('both');

    // General webpages still stay compact 'title-only'
    expect(
      resolveLinkDisplayMode(
        {
          url: 'https://github.com/Mosim-AI/jotbrink',
          mediaType: 'webpage',
          displayModeOverride: 'inherit',
        },
        inheritWb,
        DEFAULT_GLOBAL_SETTINGS
      )
    ).toBe('title-only');

    // Single-node override still wins
    expect(
      resolveLinkDisplayMode(
        {
          url: 'https://www.instagram.com/p/CmUv48DLvxd/',
          mediaType: 'webpage',
          displayModeOverride: 'title-only',
        },
        inheritWb,
        DEFAULT_GLOBAL_SETTINGS
      )
    ).toBe('title-only');

    // Unified global mode wins when separateMediaLinkRules is disabled
    const unifiedGlobal: GlobalSettings = {
      ...DEFAULT_GLOBAL_SETTINGS,
      separateMediaLinkRules: false,
      defaultLinkDisplayMode: 'url-raw',
    };
    expect(
      resolveLinkDisplayMode(
        {
          url: 'https://www.facebook.com/NASA/posts/pfbid02AA',
          mediaType: 'webpage',
          displayModeOverride: 'inherit',
        },
        inheritWb,
        unifiedGlobal
      )
    ).toBe('url-raw');
  });
});
