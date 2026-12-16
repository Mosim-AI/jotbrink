import { describe, expect, it } from 'vitest';
import { addChildTopic, createBlankWorkbook, getActiveSheet } from '../core/treeOps';
import { useWorkbookStore } from '../store/useWorkbookStore';

describe('B4: Batch Link Display Mode & Tweet Card Width', () => {
  it('batch updates displayModeOverride and tweetWidth across multiple selected link nodes only', () => {
    const wb = createBlankWorkbook('Batch Link Test');
    const sheet = getActiveSheet(wb);
    const tweetAId = addChildTopic(sheet, sheet.rootTopicId, { title: 'Tweet A' });
    expect(tweetAId).toBeTruthy();
    const tweetA = sheet.topics[tweetAId!];
    tweetA.link = {
      url: 'https://x.com/alice/status/1',
      fetchedTitle: 'Tweet A',
      mediaType: 'tweet',
      status: 'ready',
      displayModeOverride: 'inherit',
      tweetWidth: 'md',
    };
    const tweetBId = addChildTopic(sheet, sheet.rootTopicId, { title: 'Tweet B' });
    expect(tweetBId).toBeTruthy();
    const tweetB = sheet.topics[tweetBId!];
    tweetB.link = {
      url: 'https://x.com/bob/status/2',
      fetchedTitle: 'Tweet B',
      mediaType: 'tweet',
      status: 'ready',
      displayModeOverride: 'both',
      tweetWidth: 'sm',
    };
    const plainNodeId = addChildTopic(sheet, sheet.rootTopicId, { title: 'Plain Node' });
    expect(plainNodeId).toBeTruthy();
    const plainNode = sheet.topics[plainNodeId!];

    useWorkbookStore.setState({
      workbook: wb,
      selectedTopicId: tweetA.id,
      selectedTopicIds: [tweetA.id, tweetB.id, plainNode.id],
      measuredSizes: {
        [tweetA.id]: { width: 320, height: 180 },
        [tweetB.id]: { width: 260, height: 160 },
      },
      measureEpoch: 1,
    });

    const store = useWorkbookStore.getState();
    store.batchSetTopicLinkDisplayOverride([tweetA.id, tweetB.id, plainNode.id], 'title-only');

    let nextSheet = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(nextSheet.topics[tweetA.id].link?.displayModeOverride).toBe('title-only');
    expect(nextSheet.topics[tweetB.id].link?.displayModeOverride).toBe('title-only');
    expect(nextSheet.topics[plainNode.id].link).toBeUndefined();
    expect(useWorkbookStore.getState().measuredSizes[tweetA.id]).toBeUndefined();
    expect(useWorkbookStore.getState().measuredSizes[tweetB.id]).toBeUndefined();
    expect(useWorkbookStore.getState().measureEpoch).toBe(2);

    store.batchSetTopicTweetWidth([tweetA.id, tweetB.id, plainNode.id], 'lg');
    nextSheet = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(nextSheet.topics[tweetA.id].link?.tweetWidth).toBe('lg');
    expect(nextSheet.topics[tweetB.id].link?.tweetWidth).toBe('lg');
    expect(useWorkbookStore.getState().measureEpoch).toBe(3);

    // Batch refetch marks selected link nodes as loading while keeping plain nodes untouched
    tweetA.link.errorMessage = 'temporary failure';
    store.batchRefreshTopicLinks([tweetA.id, tweetB.id, plainNode.id]);
    nextSheet = getActiveSheet(useWorkbookStore.getState().workbook);
    expect(nextSheet.topics[tweetA.id].link?.status).toBe('loading');
    expect(nextSheet.topics[tweetA.id].link?.errorMessage).toBeUndefined();
    expect(nextSheet.topics[tweetB.id].link?.status).toBe('loading');
    expect(nextSheet.topics[plainNode.id].link).toBeUndefined();
  });
});
