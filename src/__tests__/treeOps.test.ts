import { describe, expect, it } from 'vitest';
import {
  addChildTopic,
  addSiblingTopic,
  countDescendants,
  createBlankWorkbook,
  deleteTopic,
  getActiveSheet,
  moveTopic,
  reorderSibling,
} from '../core/treeOps';

describe('core/treeOps', () => {
  it('balances sides when adding root children and supports sibling insertion', () => {
    const wb = createBlankWorkbook('測試');
    const sheet = getActiveSheet(wb);
    const root = sheet.topics[sheet.rootTopicId];
    expect(root.childrenIds.length).toBe(3);

    // Currently 2 right, 1 left -> next should go left to balance
    const newMainId = addChildTopic(sheet, sheet.rootTopicId, { title: '主分支 4' });
    expect(newMainId).toBeTruthy();
    expect(sheet.topics[newMainId!].side).toBe('left');

    const firstMain = root.childrenIds[0];
    const sibBefore = addSiblingTopic(sheet, firstMain, 'before', { title: '前置同級' });
    expect(sibBefore).toBeTruthy();
    expect(root.childrenIds[0]).toBe(sibBefore);
  });

  it('allows deleting root to empty canvas and recursively removes descendant subtrees', () => {
    const wb = createBlankWorkbook('測試');
    const sheet = getActiveSheet(wb);
    const rootId = sheet.rootTopicId;

    const mainId = sheet.topics[rootId].childrenIds[0];
    const childId = addChildTopic(sheet, mainId, { title: '子層' })!;
    const grandChildId = addChildTopic(sheet, childId, { title: '孫層' })!;

    expect(countDescendants(sheet, mainId)).toBe(2);

    const res = deleteTopic(sheet, mainId);
    expect(res).not.toBeNull();
    expect(sheet.topics[mainId]).toBeUndefined();
    expect(sheet.topics[childId]).toBeUndefined();
    expect(sheet.topics[grandChildId]).toBeUndefined();

    // B5: Deleting the root topic clears the main tree to a valid 0-node canvas
    const rootDel = deleteTopic(sheet, rootId);
    expect(rootDel).toEqual({ nextSelectedId: null });
    expect(sheet.rootTopicId).toBe('');
    expect(Object.keys(sheet.topics)).toHaveLength(0);
  });

  it('moves topics across parents and prevents cyclic reparenting', () => {
    const wb = createBlankWorkbook('測試');
    const sheet = getActiveSheet(wb);
    const [m1, m2] = sheet.topics[sheet.rootTopicId].childrenIds;
    const child = addChildTopic(sheet, m1, { title: '子層' })!;
    const grand = addChildTopic(sheet, child, { title: '孫層' })!;

    // Cannot move ancestor into its own descendant
    expect(moveTopic(sheet, m1, grand, 'child')).toBe(false);

    // Move child under m2
    expect(moveTopic(sheet, child, m2, 'child')).toBe(true);
    expect(sheet.topics[child].parentId).toBe(m2);
    expect(sheet.topics[m1].childrenIds).not.toContain(child);
    expect(sheet.topics[m2].childrenIds).toContain(child);
  });

  it('reorders siblings up and down cleanly', () => {
    const wb = createBlankWorkbook('測試');
    const sheet = getActiveSheet(wb);
    const m1 = sheet.topics[sheet.rootTopicId].childrenIds[0];
    const c1 = addChildTopic(sheet, m1, { title: 'A' })!;
    const c2 = addChildTopic(sheet, m1, { title: 'B' })!;
    const c3 = addChildTopic(sheet, m1, { title: 'C' })!;

    expect(reorderSibling(sheet, c2, 'up')).toBe(true);
    expect(sheet.topics[m1].childrenIds).toEqual([c2, c1, c3]);

    expect(reorderSibling(sheet, c2, 'up')).toBe(false);
    expect(reorderSibling(sheet, c2, 'down')).toBe(true);
    expect(sheet.topics[m1].childrenIds).toEqual([c1, c2, c3]);
  });
});
