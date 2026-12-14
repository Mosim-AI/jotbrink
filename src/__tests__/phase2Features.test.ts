import { describe, expect, it } from 'vitest';
import { computeDescendantTaskRollup, toggleMarkerList } from '../core/markers';
import {
  addChildTopic,
  addFloatingTopic,
  cloneSubtreeData,
  createBlankWorkbook,
  createNewSheet,
  getActiveSheet,
  indentTopic,
  insertSubtreeUnder,
  moveTopic,
  outdentTopic,
  searchWorkbookMatches,
} from '../core/treeOps';

describe('Phase 2 productivity features', () => {
  it('computes automatic parent task progress rollup across nested descendants', () => {
    const wb = createBlankWorkbook('專案追蹤');
    const sheet = getActiveSheet(wb);
    const m1 = sheet.topics[sheet.rootTopicId].childrenIds[0];

    expect(computeDescendantTaskRollup(sheet, m1)).toBeNull();

    const t1 = addChildTopic(sheet, m1, { title: '任務 1' })!;
    const t2 = addChildTopic(sheet, m1, { title: '任務 2' })!;
    const t3 = addChildTopic(sheet, t2, { title: '子任務 2.1' })!;
    sheet.topics[t1].taskStatus = 'done';
    sheet.topics[t2].taskStatus = 'in-progress';
    sheet.topics[t3].taskStatus = 'todo';

    const rollup = computeDescendantTaskRollup(sheet, m1)!;
    expect(rollup.total).toBe(3);
    expect(rollup.done).toBe(1);
    expect(rollup.inProgress).toBe(1);
    // (1 + 0.5) / 3 = 50%
    expect(rollup.percent).toBe(50);
  });

  it('enforces mutual exclusivity for priority markers while allowing symbol stacking', () => {
    let markers = toggleMarkerList(undefined, 'priority-1');
    expect(markers).toEqual(['priority-1']);

    markers = toggleMarkerList(markers, 'sym-star');
    expect(markers).toEqual(['priority-1', 'sym-star']);

    markers = toggleMarkerList(markers, 'priority-3');
    expect(markers).toEqual(['priority-3', 'sym-star']);

    markers = toggleMarkerList(markers, 'priority-3');
    expect(markers).toEqual(['sym-star']);
  });

  it('supports Outliner indent/outdent and deep subtree cloning', () => {
    const wb = createBlankWorkbook('大綱測試');
    const sheet = getActiveSheet(wb);
    const [m1, m2] = sheet.topics[sheet.rootTopicId].childrenIds;

    // Indent m2 under m1
    expect(indentTopic(sheet, m2)).toBe(true);
    expect(sheet.topics[m2].parentId).toBe(m1);

    // Outdent m2 back after m1
    expect(outdentTopic(sheet, m2)).toBe(true);
    expect(sheet.topics[m2].parentId).toBe(sheet.rootTopicId);

    // Clone & paste subtree
    const child = addChildTopic(sheet, m1, { title: '保留筆記子節點' })!;
    sheet.topics[child].note = '重要備忘';
    const cloned = cloneSubtreeData(sheet, m1)!;
    const pastedId = insertSubtreeUnder(sheet, m2, cloned)!;
    expect(pastedId).not.toBe(m1);
    const pastedChildId = sheet.topics[pastedId].childrenIds[0];
    expect(sheet.topics[pastedChildId].note).toBe('重要備忘');
  });

  it('searches across multiple sheets with presets & tags and attaches floating topics', () => {
    const wb = createBlankWorkbook('多畫布專案');
    const s1 = getActiveSheet(wb);
    const m1 = s1.topics[s1.rootTopicId].childrenIds[0];
    s1.topics[m1].labels = ['必看'];
    s1.topics[m1].link = {
      url: 'https://www.youtube.com/watch?v=abc12345678',
      mediaType: 'video',
      fetchedTitle: '系統設計教學',
      status: 'ready',
    };

    const s2 = createNewSheet('第二畫布');
    const s2m1 = s2.topics[s2.rootTopicId].childrenIds[0];
    s2.topics[s2m1].title = '系統設計筆記';
    s2.topics[s2m1].note = '架構整理重點';
    wb.sheets.push(s2);

    // Cross-sheet text search
    const textMatches = searchWorkbookMatches(wb, '系統設計', 'all', null);
    expect(textMatches.length).toBe(2);
    expect(textMatches.map((m) => m.sheetId)).toEqual([s1.id, s2.id]);

    // Preset + tag filter
    const videoTagMatches = searchWorkbookMatches(wb, '', 'has-video', '必看');
    expect(videoTagMatches.length).toBe(1);
    expect(videoTagMatches[0].topicId).toBe(m1);

    // Floating topic creation and attachment into main tree
    const ftId = addFloatingTopic(s1, 320, 180, '臨時靈感');
    expect(s1.floatingTopics?.length).toBe(1);
    expect(moveTopic(s1, ftId, m1, 'child')).toBe(true);
    expect(s1.floatingTopics?.length).toBe(0);
    expect(s1.topics[ftId].parentId).toBe(m1);
  });
});
