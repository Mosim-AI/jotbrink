import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GLOBAL_SETTINGS,
  detectPreliminaryMediaType,
  extractUrlsFromPaste,
  resolveLinkDisplayMode,
  resolveThumbnailSize,
} from '../core/linkDisplay';
import type { GlobalSettings, WorkbookLinkSettings } from '../core/types';

describe('linkDisplay rules & URL detection', () => {
  it('defaults to video=both and webpage=title-only under global settings', () => {
    const wbSettings: WorkbookLinkSettings = { displayMode: 'inherit', thumbnailSize: 'inherit' };

    expect(
      resolveLinkDisplayMode({ mediaType: 'video' }, wbSettings, DEFAULT_GLOBAL_SETTINGS)
    ).toBe('both');
    expect(
      resolveLinkDisplayMode({ mediaType: 'webpage' }, wbSettings, DEFAULT_GLOBAL_SETTINGS)
    ).toBe('title-only');
  });

  it('applies unified global mode when separateMediaLinkRules is disabled', () => {
    const wbSettings: WorkbookLinkSettings = { displayMode: 'inherit', thumbnailSize: 'inherit' };
    const globalSettings: GlobalSettings = {
      ...DEFAULT_GLOBAL_SETTINGS,
      separateMediaLinkRules: false,
      defaultLinkDisplayMode: 'thumbnail-only',
    };

    expect(resolveLinkDisplayMode({ mediaType: 'video' }, wbSettings, globalSettings)).toBe(
      'thumbnail-only'
    );
    expect(resolveLinkDisplayMode({ mediaType: 'webpage' }, wbSettings, globalSettings)).toBe(
      'thumbnail-only'
    );
  });

  it('respects 3-tier override priority: node > workbook > global', () => {
    const wbSettings: WorkbookLinkSettings = {
      displayMode: 'thumbnail-only',
      thumbnailSize: 'lg',
    };

    // Workbook overrides global for both video and webpage
    expect(
      resolveLinkDisplayMode(
        { mediaType: 'webpage', displayModeOverride: 'inherit' },
        wbSettings,
        DEFAULT_GLOBAL_SETTINGS
      )
    ).toBe('thumbnail-only');

    // Single node override beats workbook override
    expect(
      resolveLinkDisplayMode(
        { mediaType: 'video', displayModeOverride: 'url-raw' },
        wbSettings,
        DEFAULT_GLOBAL_SETTINGS
      )
    ).toBe('url-raw');

    expect(resolveThumbnailSize(wbSettings, DEFAULT_GLOBAL_SETTINGS)).toBe('lg');
  });

  it('extracts single or multi-line URLs from clipboard text and rejects prose', () => {
    expect(extractUrlsFromPaste('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toEqual([
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    ]);

    expect(
      extractUrlsFromPaste(
        '  https://youtu.be/dQw4w9WgXcQ \n\n https://github.com/facebook/react  '
      )
    ).toEqual(['https://youtu.be/dQw4w9WgXcQ', 'https://github.com/facebook/react']);

    expect(extractUrlsFromPaste('這是一段普通筆記 https://example.com')).toBeNull();
    expect(extractUrlsFromPaste('not a url')).toBeNull();
  });

  it('detects video platforms accurately before network fetch completes', () => {
    expect(detectPreliminaryMediaType('https://www.youtube.com/watch?v=abc12345678')).toBe('video');
    expect(detectPreliminaryMediaType('https://youtu.be/abc12345678')).toBe('video');
    expect(detectPreliminaryMediaType('https://www.bilibili.com/video/BV1xx411c7mD')).toBe('video');
    expect(detectPreliminaryMediaType('https://vimeo.com/123456789')).toBe('video');
    expect(detectPreliminaryMediaType('https://github.com/vitejs/vite')).toBe('webpage');
  });
});
