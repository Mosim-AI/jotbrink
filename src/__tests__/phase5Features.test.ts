import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  deleteWorkbookFromDisk,
  getWorkbookFilePath,
  listWorkbooksFromDisk,
  readWorkbookFromDisk,
  writeWorkbookToDisk,
} from '../../server/workbooksHandler';
import {
  addChildTopic,
  collapseAllTopics,
  createBlankWorkbook,
  expandAllTopics,
  expandTopicsToDepth,
  getActiveSheet,
  hasAnyCollapsedTopic,
} from '../core/treeOps';
import { useWorkbookStore } from '../store/useWorkbookStore';

describe('Phase 5: Expand / Collapse All & Depth-level folding', () => {
  it('collapses all, expands all, and folds precisely by depth level (1/2/3)', () => {
    const wb = createBlankWorkbook('展開收合測試');
    const sheet = getActiveSheet(wb);
    const [m1, m2] = sheet.topics[sheet.rootTopicId].childrenIds;

    const d2 = addChildTopic(sheet, m1, { title: '第 2 層 A' })!;
    const d3 = addChildTopic(sheet, d2, { title: '第 3 層 A1' })!;
    addChildTopic(sheet, d3, { title: '第 4 層 葉節點' });
    addChildTopic(sheet, m2, { title: '第 2 層 B' });

    expect(hasAnyCollapsedTopic(sheet)).toBe(false);

    // 1. Collapse all non-root parents
    const collapsedCount = collapseAllTopics(sheet);
    expect(collapsedCount).toBe(4); // m1, d2, d3, m2
    expect(sheet.topics[sheet.rootTopicId].collapsed).toBeFalsy();
    expect(sheet.topics[m1].collapsed).toBe(true);
    expect(sheet.topics[d2].collapsed).toBe(true);
    expect(sheet.topics[d3].collapsed).toBe(true);
    expect(sheet.topics[m2].collapsed).toBe(true);
    expect(hasAnyCollapsedTopic(sheet)).toBe(true);

    // 2. Expand all
    const expandedCount = expandAllTopics(sheet);
    expect(expandedCount).toBe(4);
    expect(hasAnyCollapsedTopic(sheet)).toBe(false);

    // 3. Expand to depth 1 (root + main branches visible, main branches collapsed)
    expandTopicsToDepth(sheet, 1);
    expect(sheet.topics[m1].collapsed).toBe(true);
    expect(sheet.topics[m2].collapsed).toBe(true);

    // 4. Expand to depth 2 (main branches open, depth-2 nodes with children collapsed)
    expandTopicsToDepth(sheet, 2);
    expect(sheet.topics[m1].collapsed).toBe(false);
    expect(sheet.topics[m2].collapsed).toBe(false);
    expect(sheet.topics[d2].collapsed).toBe(true);
    expect(sheet.topics[d3].collapsed).toBe(true);

    // 5. Expand to depth 3
    expandTopicsToDepth(sheet, 3);
    expect(sheet.topics[d2].collapsed).toBe(false);
    expect(sheet.topics[d3].collapsed).toBe(true);
  });

  it('supports store toggleExpandCollapseAll with Undo and tracks active agent tasks', () => {
    const store = useWorkbookStore.getState();
    store.expandAllTopicsAction();
    expect(hasAnyCollapsedTopic(getActiveSheet(useWorkbookStore.getState().workbook))).toBe(false);

    // Toggle once -> collapses all branches with children
    useWorkbookStore.getState().toggleExpandCollapseAll();
    expect(hasAnyCollapsedTopic(getActiveSheet(useWorkbookStore.getState().workbook))).toBe(true);

    // Undo restores expanded state
    useWorkbookStore.getState().undo();
    expect(hasAnyCollapsedTopic(getActiveSheet(useWorkbookStore.getState().workbook))).toBe(false);

    // Agent task counter for smart beforeunload protection
    useWorkbookStore.getState().beginAgentTask();
    expect(useWorkbookStore.getState().activeAgentTasksCount).toBe(1);
    useWorkbookStore.getState().endAgentTask();
    expect(useWorkbookStore.getState().activeAgentTasksCount).toBe(0);
  });
});

describe('Phase 5: Disk dual-write workbooks persistence (~/.jotbrink/workbooks/)', () => {
  it('writes, lists, reads, and deletes workbooks atomically on disk', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jotbrink-workbooks-test-'));
    try {
      const wb1 = createBlankWorkbook('工作簿一號');
      wb1.updatedAt = 1000;
      const wb2 = createBlankWorkbook('工作簿二號');
      wb2.updatedAt = 2000;

      await writeWorkbookToDisk(wb1, tmpDir);
      await writeWorkbookToDisk(wb2, tmpDir);

      const listed = await listWorkbooksFromDisk(tmpDir);
      expect(listed.workbooks.map((w) => w.id)).toEqual([wb2.id, wb1.id]);

      const readBack = await readWorkbookFromDisk(wb1.id, tmpDir);
      expect(readBack?.name).toBe('工作簿一號');

      const deleted = await deleteWorkbookFromDisk(wb1.id, tmpDir);
      expect(deleted).toBe(true);
      const afterDelete = await listWorkbooksFromDisk(tmpDir);
      expect(afterDelete.workbooks.length).toBe(1);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('sanitizes workbook IDs against path traversal', () => {
    const safePath = getWorkbookFilePath('../../etc/passwd', path.join(os.tmpdir(), 'jb_safe'));
    expect(path.basename(safePath)).toBe('etcpasswd.jotbrink.json');
  });
});
