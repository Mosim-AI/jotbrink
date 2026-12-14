import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createSnapshotOnDisk,
  deleteSnapshotFromDisk,
  listSnapshotsFromDisk,
  readSnapshotFromDisk,
  updateSnapshotMetaOnDisk,
} from '../../server/historyHandler';
import {
  addChildTopic,
  createBlankWorkbook,
  createNewSheet,
  deleteTopic,
  getActiveSheet,
} from '../core/treeOps';
import {
  computeWorkbookContentHash,
  computeWorkbookDiff,
  countSubtreeTopics,
} from '../core/versionHistory';
import { useWorkbookStore } from '../store/useWorkbookStore';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
});

describe('Phase 6 — File-Level Version History & Pre-Agent Auto-Snapshots', () => {
  it('computeWorkbookContentHash ignores timestamps and computeWorkbookDiff detects added/removed/renamed nodes', () => {
    const wbA = createBlankWorkbook('測試專案');
    const sheetA = getActiveSheet(wbA);
    const keepId = addChildTopic(sheetA, sheetA.rootTopicId, { title: '保留分支' })!;
    const delId = addChildTopic(sheetA, sheetA.rootTopicId, { title: '將被刪除的舊分支' })!;
    const wbClone = structuredClone(wbA);
    wbClone.updatedAt = wbA.updatedAt + 99_999;

    // Timestamps ignored for content hash
    expect(computeWorkbookContentHash(wbA)).toBe(computeWorkbookContentHash(wbClone));
    expect(computeWorkbookDiff(wbA, wbClone).identical).toBe(true);

    // Mutate current workbook
    const wbB = structuredClone(wbA);
    const sheetB = getActiveSheet(wbB);
    sheetB.topics[keepId].title = '改名後的分支';
    deleteTopic(sheetB, delId);
    addChildTopic(sheetB, sheetB.rootTopicId, { title: 'Agent 新增分支' });
    wbB.sheets.push(createNewSheet('新畫布 2', 'tree-table', sheetB.themeId));

    const diff = computeWorkbookDiff(wbA, wbB);
    expect(diff.identical).toBe(false);
    expect(diff.addedTitles).toContain('Agent 新增分支');
    expect(diff.removedTitles).toContain('將被刪除的舊分支');
    expect(diff.modifiedTitles).toContainEqual({
      before: '保留分支',
      after: '改名後的分支',
    });
    expect(diff.addedSheets).toEqual(['新畫布 2']);
  });

  it('countSubtreeTopics accurately measures subtree size for bulk-delete auto-backup threshold', () => {
    const wb = createBlankWorkbook('子樹測試');
    const sheet = getActiveSheet(wb);
    const branchId = addChildTopic(sheet, sheet.rootTopicId, { title: '大分支' })!;
    const c1 = addChildTopic(sheet, branchId, { title: '子1' })!;
    addChildTopic(sheet, c1, { title: '孫1' });

    expect(countSubtreeTopics(sheet, branchId)).toBe(3);
    expect(countSubtreeTopics(sheet, c1)).toBe(2);
  });

  it('disk history repository persists snapshots, deduplicates unchanged auto-interval, and never prunes pinned milestones', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jotbrink-history-test-'));
    tempDirs.push(tmpDir);

    const wb = createBlankWorkbook('版控測試檔');
    const sheet = getActiveSheet(wb);

    // 1. Create pinned manual milestone
    const m1 = await createSnapshotOnDisk(
      { workbook: wb, trigger: 'manual', label: 'v1 里程碑', maxAutoSnapshots: 2 },
      tmpDir
    );
    expect(m1.skipped).toBe(false);
    expect(m1.meta.pinned).toBe(true);

    // 2. Unchanged auto-interval snapshot should be skipped
    const skippedAuto = await createSnapshotOnDisk(
      { workbook: wb, trigger: 'auto-interval', label: '定時備份', maxAutoSnapshots: 2 },
      tmpDir
    );
    expect(skippedAuto.skipped).toBe(true);

    // 3. Create 3 distinct auto snapshots with maxAutoSnapshots = 2 -> oldest auto pruned, pinned milestone preserved!
    for (let i = 1; i <= 3; i++) {
      addChildTopic(sheet, sheet.rootTopicId, { title: `自動變動 ${i}` });
      await createSnapshotOnDisk(
        {
          workbook: structuredClone(wb),
          trigger: i === 2 ? 'pre-mcp' : 'auto-interval',
          label: `自動點 ${i}`,
          maxAutoSnapshots: 2,
        },
        tmpDir
      );
    }

    const listed = await listSnapshotsFromDisk(wb.id, tmpDir);
    // 1 pinned milestone + 2 newest auto snapshots = 3 total
    expect(listed.snapshots.length).toBe(3);
    expect(listed.snapshots.some((s) => s.id === m1.meta.id && s.pinned)).toBe(true);
    expect(listed.snapshots.some((s) => s.label === '自動點 1')).toBe(false);
    expect(listed.snapshots.some((s) => s.label === '自動點 2')).toBe(true);
    expect(listed.snapshots.some((s) => s.label === '自動點 3')).toBe(true);

    // 4. Read full snapshot, update label & pin, and delete
    const full = await readSnapshotFromDisk(wb.id, m1.meta.id, tmpDir);
    expect(full?.workbook.name).toBe('版控測試檔');

    const patched = await updateSnapshotMetaOnDisk(
      wb.id,
      m1.meta.id,
      { label: 'v1 正式定稿' },
      tmpDir
    );
    expect(patched?.meta.label).toBe('v1 正式定稿');

    const afterDelete = await deleteSnapshotFromDisk(wb.id, m1.meta.id, tmpDir);
    expect(afterDelete.snapshots.length).toBe(2);
  });

  it('store restoreFromSnapshot rolls back workbook cleanly and keeps Undo reversible', async () => {
    const baseWb = createBlankWorkbook('還原驗證檔');
    const baseSheet = getActiveSheet(baseWb);
    addChildTopic(baseSheet, baseSheet.rootTopicId, { title: '原始重要分支' });

    const snapshotRecord = {
      meta: {
        id: 'snap_test_1',
        workbookId: baseWb.id,
        workbookName: baseWb.name,
        createdAt: Date.now() - 60_000,
        trigger: 'pre-agent' as const,
        label: 'Agent 寫入前備份',
        pinned: false,
        sheetCount: 1,
        topicCount: Object.keys(baseSheet.topics).length,
        linkCount: 0,
        sizeBytes: 512,
        contentHash: computeWorkbookContentHash(baseWb),
      },
      workbook: structuredClone(baseWb),
    };

    // Mutate current store state to simulate an unwanted Agent write
    const polluted = structuredClone(baseWb);
    const pollutedSheet = getActiveSheet(polluted);
    addChildTopic(pollutedSheet, pollutedSheet.rootTopicId, { title: '誤寫分支 A' });
    addChildTopic(pollutedSheet, pollutedSheet.rootTopicId, { title: '誤寫分支 B' });

    useWorkbookStore.setState({
      workbook: polluted,
      past: [],
      future: [],
      hasPendingSave: false,
      saveStatus: 'saved',
    });

    await useWorkbookStore.getState().restoreFromSnapshot(snapshotRecord);

    const restoredSheet = getActiveSheet(useWorkbookStore.getState().workbook);
    const titles = Object.values(restoredSheet.topics).map((t) => t.title);
    expect(titles).toContain('原始重要分支');
    expect(titles).not.toContain('誤寫分支 A');
    expect(useWorkbookStore.getState().past.length).toBe(1);

    // Undo brings back the pre-restore state if user changes their mind!
    useWorkbookStore.getState().undo();
    const undoneTitles = Object.values(getActiveSheet(useWorkbookStore.getState().workbook).topics).map(
      (t) => t.title
    );
    expect(undoneTitles).toContain('誤寫分支 A');
  });
});
