import { describe, expect, it } from 'vitest';
import {
  collectAvailableFacets,
  collectWaterfallItems,
  countActiveFilters,
  countWaterfallSources,
  createDefaultWaterfallFilter,
  DEFAULT_WATERFALL_SOURCES,
  detectWaterfallSource,
  extractTweetTimestampMs,
  filterWaterfallItems,
  NO_PRIORITY_VALUE,
  snowflakeIdToTimestampMs,
  sortWaterfallItems,
  TWITTER_SNOWFLAKE_EPOCH_MS,
  type WaterfallTopicLike,
  type WaterfallWorkbookLike,
} from '../../plugins/waterfall/src/waterfallEngine';
import {
  distributeToMasonryColumns,
  estimateWaterfallCardHeight,
  isNarrowFilterBar,
  resolveAutoColumnCount,
  resolveColumnCount,
} from '../../plugins/waterfall/src/masonryLayout';

const SCHEME = ['https', '://'].join('');
const buildUrl = (hostParts: string[], pathPart: string): string =>
  `${SCHEME}${hostParts.join('.')}${pathPart}`;

function makeSnowflakeForMs(epochMs: number): string {
  const offset = BigInt(epochMs) - TWITTER_SNOWFLAKE_EPOCH_MS;
  return ((offset << 22n) | 12345n).toString();
}

function makeTopic(overrides: Partial<WaterfallTopicLike> & { id: string }): WaterfallTopicLike {
  return {
    title: `Topic ${overrides.id}`,
    parentId: 'root',
    childrenIds: [],
    ...overrides,
  };
}

function buildSampleWorkbook(): WaterfallWorkbookLike {
  const sfJan = makeSnowflakeForMs(Date.UTC(2026, 0, 15, 10, 0, 0));
  const sfMar = makeSnowflakeForMs(Date.UTC(2026, 2, 20, 12, 0, 0));

  const sheet1Topics: Record<string, WaterfallTopicLike> = {
    root: makeTopic({
      id: 'root',
      parentId: null,
      title: 'Research Hub',
      childrenIds: ['t-x-1', 't-x-2', 't-yt', 't-ig', 't-fb', 't-img', 't-web', 't-plain'],
    }),
    't-x-1': makeTopic({
      id: 't-x-1',
      title: 'Agent Architecture Thread',
      labels: ['AI', 'Research'],
      taskStatus: 'todo',
      markers: ['priority-1', 'sym-star', 'sym-fire'],
      note: 'Key breakdown of MCP orchestration',
      link: {
        url: buildUrl(['x', 'com'], `/alice_dev/status/${sfMar}`),
        mediaType: 'tweet',
        fetchedAt: Date.UTC(2026, 3, 1, 9, 0, 0),
        tweet: {
          tweetId: sfMar,
          authorName: 'Alice Dev',
          authorHandle: 'alice_dev',
          text: 'Building local-first AI agents with structured workflows.',
          // Seconds timestamp -> auto-normalized to ms
          createdTimestamp: Math.floor(Date.UTC(2026, 2, 20, 12, 0, 0) / 1000),
          likes: 1200,
          views: 50000,
          media: [{ type: 'photo', url: buildUrl(['media', 'example', 'invalid'], '/1.jpg') }],
        },
      },
    }),
    't-x-2': makeTopic({
      id: 't-x-2',
      title: 'Snowflake Fallback Tweet',
      labels: ['AI', 'Design'],
      taskStatus: 'done',
      markers: ['priority-3', 'sym-idea'],
      link: {
        url: buildUrl(['twitter', 'com'], `/bob_ui/status/${sfJan}`),
        mediaType: 'tweet',
        fetchedAt: Date.UTC(2026, 3, 5, 9, 0, 0),
        tweet: {
          tweetId: sfJan,
          authorName: 'Bob UI',
          authorHandle: 'bob_ui',
          text: 'Minimalist waterfall grid notes without media attachments.',
          likes: 350,
          views: 12000,
          quotedTweet: {
            authorName: 'Carol',
            authorHandle: 'carol_ux',
            text: 'Quoted layout principle',
          },
        },
      },
    }),
    't-yt': makeTopic({
      id: 't-yt',
      title: 'TypeScript Compiler Deep Dive',
      labels: ['Dev', 'Research'],
      taskStatus: 'in-progress',
      markers: ['priority-2', 'sym-pin'],
      link: {
        url: buildUrl(['youtu', 'be'], '/dQw4w9WgXcQ'),
        mediaType: 'video',
        fetchedTitle: 'TypeScript Compiler Deep Dive',
        author: 'TS Channel',
        duration: '24:15',
        thumbnailDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        fetchedAt: Date.UTC(2026, 3, 3, 8, 0, 0),
      },
    }),
    't-ig': makeTopic({
      id: 't-ig',
      title: 'Ceramic Palette Moodboard',
      labels: ['Design'],
      taskStatus: 'none',
      markers: ['sym-heart'],
      link: {
        url: buildUrl(['www', 'instagram', 'com'], '/p/C9abc12345/'),
        mediaType: 'webpage',
        author: 'studio.ceramics',
        thumbnailDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        fetchedAt: Date.UTC(2026, 3, 2, 15, 0, 0),
      },
    }),
    't-fb': makeTopic({
      id: 't-fb',
      title: 'Local Workshop Clip',
      labels: ['Event'],
      taskStatus: 'todo',
      markers: ['priority-5', 'sym-flag'],
      link: {
        url: buildUrl(['fb', 'watch'], '/xyz98765/'),
        mediaType: 'video',
        author: 'Design Guild',
        thumbnailDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        fetchedAt: Date.UTC(2026, 3, 4, 18, 0, 0),
      },
    }),
    't-img': makeTopic({
      id: 't-img',
      title: 'Wireframe Sketch',
      labels: ['Design'],
      taskStatus: 'none',
      markers: ['sym-star'],
      image: {
        dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        naturalWidth: 1200,
        naturalHeight: 1600,
        name: 'wireframe.png',
      },
      // No link & no createdAt -> tests null timestamp sinking to bottom
    }),
    't-web': makeTopic({
      id: 't-web',
      title: 'Spec Document',
      labels: ['Research'],
      taskStatus: 'none',
      link: {
        url: buildUrl(['docs', 'example', 'invalid'], '/waterfall-spec'),
        mediaType: 'webpage',
        siteName: 'Example Docs',
        fetchedAt: Date.UTC(2026, 3, 6, 11, 0, 0),
      },
    }),
    't-plain': makeTopic({
      id: 't-plain',
      title: 'Plain Text Node (Excluded)',
    }),
  };

  const sheet2Topics: Record<string, WaterfallTopicLike> = {
    root2: makeTopic({
      id: 'root2',
      parentId: null,
      title: 'Archive Sheet',
      childrenIds: ['t-s2-img', 't-s2-yt'],
    }),
    't-s2-img': makeTopic({
      id: 't-s2-img',
      title: 'Timestamped Image Card',
      labels: ['Archive'],
      createdAt: Date.UTC(2026, 3, 10, 10, 0, 0),
      image: {
        dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        naturalWidth: 800,
        naturalHeight: 600,
      },
    }),
    't-s2-yt': makeTopic({
      id: 't-s2-yt',
      title: 'Music Stream',
      link: {
        url: buildUrl(['music', 'youtube', 'com'], '/watch?v=abc123'),
        mediaType: 'video',
        fetchedAt: Date.UTC(2026, 2, 1, 0, 0, 0),
      },
    }),
  };

  return {
    id: 'wb-test',
    name: 'Test Workbook',
    activeSheetId: 'sheet-1',
    sheets: [
      { id: 'sheet-1', title: 'Main Canvas', rootTopicId: 'root', topics: sheet1Topics },
      { id: 'sheet-2', title: 'Archive', rootTopicId: 'root2', topics: sheet2Topics },
    ],
  };
}

describe('Wave 3A: Waterfall Platform Detection, Snowflake Decoding & Collection', () => {
  it('classifies x, youtube, instagram, facebook, image, and web in strict priority order', () => {
    expect(
      detectWaterfallSource(
        makeTopic({
          id: '1',
          link: {
            url: buildUrl(['x', 'com'], '/user/status/1800000000000000000'),
            mediaType: 'webpage',
          },
          image: { dataUrl: 'data:image/png;base64,AAA=' },
        })
      )
    ).toBe('x');

    expect(
      detectWaterfallSource(
        makeTopic({
          id: '2',
          link: { url: buildUrl(['music', 'youtube', 'com'], '/watch?v=123') },
        })
      )
    ).toBe('youtube');

    expect(
      detectWaterfallSource(
        makeTopic({
          id: '3',
          link: { url: buildUrl(['instagr', 'am'], '/p/abc') },
        })
      )
    ).toBe('instagram');

    expect(
      detectWaterfallSource(
        makeTopic({
          id: '4',
          link: { url: buildUrl(['m', 'facebook', 'com'], '/story.php?story_fbid=1') },
        })
      )
    ).toBe('facebook');

    // Topic with both image attachment and generic web link classifies as image (priority 5 > web 6)
    expect(
      detectWaterfallSource(
        makeTopic({
          id: '5',
          image: { dataUrl: 'data:image/png;base64,AAA=' },
          link: { url: buildUrl(['example', 'invalid'], '/article') },
        })
      )
    ).toBe('image');

    expect(
      detectWaterfallSource(
        makeTopic({
          id: '6',
          link: { url: buildUrl(['threads', 'net'], '/@user/post/123') },
        })
      )
    ).toBe('web');

    expect(detectWaterfallSource(makeTopic({ id: '7', title: 'Plain node' }))).toBeNull();
  });

  it('decodes Twitter Snowflake IDs and resolves sec/ms createdTimestamp and createdAt fallback', () => {
    const targetMs = Date.UTC(2026, 5, 15, 8, 30, 0);
    const snowflake = makeSnowflakeForMs(targetMs);
    expect(snowflakeIdToTimestampMs(snowflake)).toBe(targetMs);
    expect(snowflakeIdToTimestampMs('12345')).toBeNull();
    expect(snowflakeIdToTimestampMs('not-a-number')).toBeNull();

    // 1. createdTimestamp in seconds
    expect(
      extractTweetTimestampMs({
        url: buildUrl(['x', 'com'], `/u/status/${snowflake}`),
        tweet: {
          tweetId: snowflake,
          authorName: 'A',
          authorHandle: 'a',
          text: 'hi',
          createdTimestamp: 1700000000,
        },
      })
    ).toBe(1700000000000);

    // 2. createdTimestamp in milliseconds
    expect(
      extractTweetTimestampMs({
        url: buildUrl(['x', 'com'], `/u/status/${snowflake}`),
        tweet: {
          tweetId: snowflake,
          authorName: 'A',
          authorHandle: 'a',
          text: 'hi',
          createdTimestamp: 1700000000123,
        },
      })
    ).toBe(1700000000123);

    // 3. Date.parse(createdAt)
    expect(
      extractTweetTimestampMs({
        url: buildUrl(['x', 'com'], `/u/status/${snowflake}`),
        tweet: {
          tweetId: snowflake,
          authorName: 'A',
          authorHandle: 'a',
          text: 'hi',
          createdAt: '2025-11-01T12:00:00Z',
        },
      })
    ).toBe(Date.UTC(2025, 10, 1, 12, 0, 0));

    // 4. Snowflake fallback directly from URL even without tweet embed object
    expect(
      extractTweetTimestampMs({
        url: buildUrl(['x', 'com'], `/u/status/${snowflake}?s=20`),
      })
    ).toBe(targetMs);
  });

  it('collects items across active sheet or full workbook and counts sources accurately', () => {
    const wb = buildSampleWorkbook();
    const sheetItems = collectWaterfallItems(wb, 'sheet');
    expect(sheetItems.map((i) => i.topicId)).toEqual([
      't-x-1',
      't-x-2',
      't-yt',
      't-ig',
      't-fb',
      't-img',
      't-web',
    ]);

    expect(countWaterfallSources(sheetItems)).toEqual({
      x: 2,
      youtube: 1,
      instagram: 1,
      facebook: 1,
      image: 1,
      web: 1,
    });

    const allItems = collectWaterfallItems(wb, 'workbook');
    expect(allItems.length).toBe(9);
    expect(countWaterfallSources(allItems)).toEqual({
      x: 2,
      youtube: 2,
      instagram: 1,
      facebook: 1,
      image: 2,
      web: 1,
    });

    const facets = collectAvailableFacets(sheetItems);
    expect(facets.sourceCounts.x).toBe(2);
    expect(facets.labels[0]).toEqual({ label: 'Design', count: 3 });
    expect(facets.labels[1]).toEqual({ label: 'Research', count: 3 });
    expect(facets.priorityCounts[1]).toBe(1);
    expect(facets.priorityCounts[NO_PRIORITY_VALUE]).toBe(3);
  });
});

describe('Wave 3A: 7-Dimensional Filtering & Dual-Timeline Sorting', () => {
  it('defaults to current sheet and visual media sources (excluding web until toggled)', () => {
    const wb = buildSampleWorkbook();
    const sheetItems = collectWaterfallItems(wb, 'sheet');
    const defaultFilter = createDefaultWaterfallFilter();

    expect(defaultFilter.scope).toBe('sheet');
    expect(defaultFilter.sources).toEqual([...DEFAULT_WATERFALL_SOURCES]);
    expect(countActiveFilters(defaultFilter)).toBe(0);

    const visible = filterWaterfallItems(sheetItems, defaultFilter);
    expect(visible.map((i) => i.topicId)).toEqual([
      't-x-1',
      't-x-2',
      't-yt',
      't-ig',
      't-fb',
      't-img',
    ]);

    const withWeb = filterWaterfallItems(sheetItems, {
      ...defaultFilter,
      sources: [...DEFAULT_WATERFALL_SOURCES, 'web'],
    });
    expect(withWeb.length).toBe(7);
    expect(
      countActiveFilters({
        ...defaultFilter,
        sources: [...DEFAULT_WATERFALL_SOURCES, 'web'],
      })
    ).toBe(1);
  });

  it('supports keyword, label AND/OR, task status, priority (including unset), symbol markers, and media filters', () => {
    const wb = buildSampleWorkbook();
    const items = collectWaterfallItems(wb, 'sheet');

    // Keyword matches @handle, note, domain, and multi-token AND
    expect(
      filterWaterfallItems(items, { query: '@alice_dev orchestration' }).map((i) => i.topicId)
    ).toEqual(['t-x-1']);
    expect(
      filterWaterfallItems(items, { query: 'docs.example.invalid' }).map((i) => i.topicId)
    ).toEqual(['t-web']);

    // Labels OR vs AND
    expect(
      filterWaterfallItems(items, { labels: ['AI', 'Design'], labelMatchMode: 'or' }).map(
        (i) => i.topicId
      )
    ).toEqual(['t-x-1', 't-x-2', 't-ig', 't-img']);
    expect(
      filterWaterfallItems(items, { labels: ['AI', 'Design'], labelMatchMode: 'and' }).map(
        (i) => i.topicId
      )
    ).toEqual(['t-x-2']);

    // Priority multi-select including NO_PRIORITY_VALUE (99)
    expect(filterWaterfallItems(items, { priorities: [1, 2] }).map((i) => i.topicId)).toEqual([
      't-x-1',
      't-yt',
    ]);
    expect(
      filterWaterfallItems(items, { priorities: [NO_PRIORITY_VALUE] }).map((i) => i.topicId)
    ).toEqual(['t-ig', 't-img', 't-web']);

    // Task status + symbol marker composite
    expect(
      filterWaterfallItems(items, {
        taskStatuses: ['todo', 'in-progress'],
        symbolMarkers: ['sym-pin', 'sym-fire'],
      }).map((i) => i.topicId)
    ).toEqual(['t-x-1', 't-yt']);

    // Media kinds: quote, video, text-only
    expect(filterWaterfallItems(items, { mediaKinds: ['quote'] }).map((i) => i.topicId)).toEqual([
      't-x-2',
    ]);
    expect(filterWaterfallItems(items, { mediaKinds: ['video'] }).map((i) => i.topicId)).toEqual([
      't-yt',
      't-fb',
    ]);
    expect(
      filterWaterfallItems(items, { mediaKinds: ['text-only'] }).map((i) => i.topicId)
    ).toEqual(['t-x-2', 't-web']);
  });

  it('sorts across dual timelines, priority, taskStatus, engagement, and canvasOrder with missing values sinking last', () => {
    const wb = buildSampleWorkbook();
    const items = collectWaterfallItems(wb, 'sheet');

    // Published time desc: web(Apr6) > fb(Apr4) > yt(Apr3) > ig(Apr2) > x-1(Mar20) > x-2(Jan15) > img(null)
    const pubDesc = sortWaterfallItems(items, 'publishedAt', 'desc');
    expect(pubDesc.map((i) => i.topicId)).toEqual([
      't-web',
      't-fb',
      't-yt',
      't-ig',
      't-x-1',
      't-x-2',
      't-img',
    ]);

    // Published time asc: x-2(Jan15) -> ... -> web(Apr6), and null img STILL sinks to bottom!
    const pubAsc = sortWaterfallItems(items, 'publishedAt', 'asc');
    expect(pubAsc[0].topicId).toBe('t-x-2');
    expect(pubAsc[pubAsc.length - 1].topicId).toBe('t-img');

    // Collected time desc differs from published time (t-x-2 fetched Apr5 > t-x-1 fetched Apr1)
    const colDesc = sortWaterfallItems(items, 'collectedAt', 'desc');
    expect(colDesc.map((i) => i.topicId)).toEqual([
      't-web',
      't-x-2',
      't-fb',
      't-yt',
      't-ig',
      't-x-1',
      't-img',
    ]);

    // Workbook scope includes timestamped pure image card via TopicNode.createdAt
    const allItems = collectWaterfallItems(wb, 'workbook');
    const allColDesc = sortWaterfallItems(allItems, 'collectedAt', 'desc');
    expect(allColDesc[0].topicId).toBe('t-s2-img');
    expect(allColDesc[allColDesc.length - 1].topicId).toBe('t-img');

    // Priority asc (P1 -> P5, unset 99 last in canvas order)
    const prioAsc = sortWaterfallItems(items, 'priority', 'asc');
    expect(prioAsc.map((i) => i.topicId)).toEqual([
      't-x-1',
      't-yt',
      't-x-2',
      't-fb',
      't-ig',
      't-img',
      't-web',
    ]);

    // Priority desc (P5 -> P1, unset 99 still last)
    const prioDesc = sortWaterfallItems(items, 'priority', 'desc');
    expect(prioDesc.slice(0, 4).map((i) => i.topicId)).toEqual([
      't-fb',
      't-x-2',
      't-yt',
      't-x-1',
    ]);
    expect(prioDesc.slice(4).map((i) => i.topicId)).toEqual(['t-ig', 't-img', 't-web']);

    // Task status asc (todo -> in-progress -> done -> none)
    const taskAsc = sortWaterfallItems(items, 'taskStatus', 'asc');
    expect(taskAsc.map((i) => i.topicId)).toEqual([
      't-x-1',
      't-fb',
      't-yt',
      't-x-2',
      't-ig',
      't-img',
      't-web',
    ]);

    // Engagement desc (likes primary, then views)
    const engDesc = sortWaterfallItems(items, 'engagement', 'desc');
    expect(engDesc[0].topicId).toBe('t-x-1');
    expect(engDesc[1].topicId).toBe('t-x-2');

    // Canvas order desc reverses original canvas order
    const canvasDesc = sortWaterfallItems(items, 'canvasOrder', 'desc');
    expect(canvasDesc.map((i) => i.topicId)).toEqual([
      't-web',
      't-img',
      't-fb',
      't-ig',
      't-yt',
      't-x-2',
      't-x-1',
    ]);
  });
});

describe('Wave 3A: Container-Driven Responsive Masonry Layout', () => {
  it('resolves 1–6 columns strictly by container width and detects narrow filter bar (< 680px)', () => {
    expect(resolveAutoColumnCount(340)).toBe(1);
    expect(resolveAutoColumnCount(519)).toBe(1);
    expect(resolveAutoColumnCount(520)).toBe(2);
    expect(resolveAutoColumnCount(839)).toBe(2);
    expect(resolveAutoColumnCount(840)).toBe(3);
    expect(resolveAutoColumnCount(1159)).toBe(3);
    expect(resolveAutoColumnCount(1160)).toBe(4);
    expect(resolveAutoColumnCount(1499)).toBe(4);
    expect(resolveAutoColumnCount(1500)).toBe(5);
    expect(resolveAutoColumnCount(1839)).toBe(5);
    expect(resolveAutoColumnCount(1840)).toBe(6);
    expect(resolveAutoColumnCount(2400)).toBe(6);

    // Manual override clamps cleanly and supports string values from settingsSchema select
    expect(resolveColumnCount(340, 'auto')).toBe(1);
    expect(resolveColumnCount(340, '3')).toBe(3);
    expect(resolveColumnCount(1600, 2)).toBe(2);

    expect(isNarrowFilterBar(340)).toBe(true);
    expect(isNarrowFilterBar(679)).toBe(true);
    expect(isNarrowFilterBar(680)).toBe(false);
  });

  it('distributes items Left-to-Right into shortest columns and keeps 1-column order intact', () => {
    const cards = [
      { id: 'a', h: 300 },
      { id: 'b', h: 100 },
      { id: 'c', h: 150 },
      { id: 'd', h: 120 },
      { id: 'e', h: 100 },
      { id: 'f', h: 100 },
    ];

    // Narrow 340px pane -> 1 column preserving exact chronological order
    const narrowCols = distributeToMasonryColumns(cards, resolveAutoColumnCount(340), (c) => c.h);
    expect(narrowCols.length).toBe(1);
    expect(narrowCols[0].map((c) => c.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);

    // 3 columns: row 1 fills left-to-right [a(300), b(100), c(150)]
    // Next item d(120) goes to col 1 (112) -> col 1 becomes 244
    // Next item e(100) goes to col 2 (162) -> col 2 becomes 274
    // Next item f(100) goes to col 1 (244) -> col 1 becomes 356
    const threeCols = distributeToMasonryColumns(cards, 3, (c) => c.h, { gap: 12 });
    expect(threeCols.map((col) => col.map((c) => c.id))).toEqual([
      ['a'],
      ['b', 'd', 'f'],
      ['c', 'e'],
    ]);

    // Wide 1900px screen -> 6 columns
    const wb = buildSampleWorkbook();
    const items = collectWaterfallItems(wb, 'workbook');
    const wideCols = distributeToMasonryColumns(
      items,
      resolveAutoColumnCount(1900),
      (item) => estimateWaterfallCardHeight(item, { columnWidth: 290 })
    );
    expect(wideCols.length).toBe(6);
    // First 6 items populate columns 0..5 left-to-right
    expect(wideCols.map((col) => col[0].topicId)).toEqual(items.slice(0, 6).map((i) => i.topicId));
    expect(wideCols.reduce((sum, col) => sum + col.length, 0)).toBe(items.length);
  });
});
