import { describe, expect, it } from 'vitest';
import {
  assertSafePublicUrl,
  decodeHtmlEntities,
  extractBilibiliBvid,
  extractVimeoId,
  extractYouTubeVideoId,
  formatDuration,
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
