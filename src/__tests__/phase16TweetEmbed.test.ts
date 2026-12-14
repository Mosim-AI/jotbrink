import { describe, expect, it } from 'vitest';
import {
  buildTweetSummaryTitle,
  computeTwitterSyndicationToken,
  extractTweetInfo,
} from '../../server/linkPreviewHandler';
import {
  DEFAULT_GLOBAL_SETTINGS,
  detectPreliminaryMediaType,
  extractTweetUrlInfo,
  resolveLinkDisplayMode,
} from '../core/linkDisplay';
import { computeSheetLayout, estimateTopicSize } from '../core/layout/mindMapLayout';
import { BUILTIN_THEMES } from '../core/themes';
import { createBlankWorkbook, getActiveSheet, topicMatchesFilter } from '../core/treeOps';
import type { TopicNode, WorkbookLinkSettings } from '../core/types';
import { generateSvgString } from '../io/exportSvg';
import { exportSheetToMarkdown } from '../io/markdownCodec';

describe('Phase 16 — Native X / Twitter Embedded Tweet Cards', () => {
  it('detects all X / Twitter status URL variants and ignores profile-only URLs', () => {
    expect(extractTweetUrlInfo('https://x.com/JeffreyCalm/status/1900123456789012345')).toEqual({
      handle: 'JeffreyCalm',
      tweetId: '1900123456789012345',
    });
    expect(extractTweetUrlInfo('https://twitter.com/vercel/status/1683920951807971329?s=20')).toEqual({
      handle: 'vercel',
      tweetId: '1683920951807971329',
    });
    expect(extractTweetUrlInfo('https://mobile.x.com/i/web/status/1683920951807971329')).toEqual({
      handle: 'i',
      tweetId: '1683920951807971329',
    });
    expect(extractTweetUrlInfo('https://fxtwitter.com/OpenAI/status/1635687373060317185')).toEqual({
      handle: 'OpenAI',
      tweetId: '1635687373060317185',
    });
    expect(extractTweetUrlInfo('https://x.com/vercel')).toBeNull();

    expect(detectPreliminaryMediaType('https://x.com/vercel/status/1683920951807971329')).toBe('tweet');
    expect(extractTweetInfo(new URL('https://x.com/vercel/status/1683920951807971329'))?.tweetId).toBe(
      '1683920951807971329'
    );
    expect(computeTwitterSyndicationToken('1683920951807971329').length).toBeGreaterThan(4);
    expect(buildTweetSummaryTitle('Vercel', 'vercel', 'Introducing react-tweet!')).toContain(
      'Vercel：Introducing react-tweet!'
    );
  });

  it('defaults tweet links to embedded card mode even when webpages default to title-only, while respecting overrides', () => {
    const inheritWb: WorkbookLinkSettings = { displayMode: 'inherit', thumbnailSize: 'inherit' };
    expect(
      resolveLinkDisplayMode(
        { mediaType: 'webpage', displayModeOverride: 'inherit' },
        inheritWb,
        DEFAULT_GLOBAL_SETTINGS
      )
    ).toBe('title-only');

    // Tweet automatically shows full embedded card instead of collapsing to webpage title-only!
    expect(
      resolveLinkDisplayMode(
        { mediaType: 'tweet', displayModeOverride: 'inherit' },
        inheritWb,
        DEFAULT_GLOBAL_SETTINGS
      )
    ).toBe('both');

    // Per-node override still allows collapsing any single tweet to title-only or url-raw
    expect(
      resolveLinkDisplayMode(
        { mediaType: 'tweet', displayModeOverride: 'title-only' },
        inheritWb,
        DEFAULT_GLOBAL_SETTINGS
      )
    ).toBe('title-only');
  });

  it('estimates card dimensions, indexes tweet body in search, exports to Markdown for AI, and renders native SVG tweet card', () => {
    const wb = createBlankWorkbook('推文收集測試');
    const sheet = getActiveSheet(wb);
    const tweetTopic: TopicNode = {
      id: 'topic_tw_1',
      title: 'Vercel：Introducing react-tweet',
      parentId: sheet.rootTopicId,
      childrenIds: [],
      link: {
        url: 'https://x.com/vercel/status/1683920951807971329',
        mediaType: 'tweet',
        siteName: 'X · @vercel',
        status: 'ready',
        tweetWidth: 'md',
        tweet: {
          tweetId: '1683920951807971329',
          authorName: 'Vercel',
          authorHandle: 'vercel',
          verified: true,
          verifiedType: 'gold',
          text: 'Introducing react-tweet:\n35x less client-side JavaScript than the Twitter iframe!',
          likes: 1697,
          replies: 67,
          retweets: 194,
          sourceProvider: 'fxtwitter',
        },
      },
    };
    sheet.topics[tweetTopic.id] = tweetTopic;
    sheet.topics[sheet.rootTopicId].childrenIds.push(tweetTopic.id);

    // 1. Layout estimation honors tweetWidth (sm=296, md=352, lg=428)
    const mdSize = estimateTopicSize(tweetTopic, 1, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    expect(mdSize.width).toBe(352);
    expect(mdSize.height).toBeGreaterThanOrEqual(140);

    tweetTopic.link!.tweetWidth = 'lg';
    const lgSize = estimateTopicSize(tweetTopic, 1, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    expect(lgSize.width).toBe(428);

    // 2. Full-text search indexes tweet body & author handle
    expect(topicMatchesFilter(tweetTopic, '35x less client-side', 'all', null)).toBe(true);
    expect(topicMatchesFilter(tweetTopic, 'vercel', 'all', null)).toBe(true);
    expect(topicMatchesFilter(tweetTopic, 'nonexistent-keyword', 'all', null)).toBe(false);

    // 3. Markdown export (also powers MCP & AI Agent) includes full tweet body
    const md = exportSheetToMarkdown(sheet);
    expect(md).toContain('𝕏 Vercel (@vercel):');
    expect(md).toContain('35x less client-side JavaScript');

    // 4. SVG export renders native tweet card with author, handle, X mark & metrics
    const layout = computeSheetLayout(sheet, {}, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    const svg = generateSvgString(
      sheet,
      layout,
      BUILTIN_THEMES[3],
      wb.linkSettings,
      DEFAULT_GLOBAL_SETTINGS
    );
    expect(svg).toContain('@vercel');
    expect(svg).toContain('𝕏');
    expect(svg).toContain('1697');
  });
});
