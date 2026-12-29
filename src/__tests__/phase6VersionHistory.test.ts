import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createSnapshotOnDisk,
  deleteSnapshotFromDisk,
  listSnapshotsFromDisk,
  readSnapshotFromDisk,
  updateSnapshotMetaOnDisk,
} from '../../server/historyHandler';
import {
  createWorkbookSnapshot,
  HistoryApiError,
  milestoneRetries,
} from '../store/historyClient';
import {
  addChildTopic,
  addFloatingTopic,
  createBlankWorkbook,
  createNewSheet,
  deleteTopic,
  getActiveSheet,
} from '../core/treeOps';
import {
  computeWorkbookContentHash,
  computeWorkbookDiff,
  countSubtreeTopics,
  type WorkbookSnapshotRecord,
} from '../core/versionHistory';
import { t } from '../i18n/messages';
import { bindWorkbookUnload, useWorkbookStore } from '../store/useWorkbookStore';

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

    // Explicit restore fixture: confirmed safety snapshot response + successful restore push/PUT write.
    const origFetch = globalThis.fetch;
    const jsonHeaders = { 'Content-Type': 'application/json' };
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.includes('/api/history/') && method === 'POST') {
        const payload = JSON.parse(String(init?.body ?? '{}')) as {
          workbook: ReturnType<typeof createBlankWorkbook>;
          trigger?: string;
          label?: string;
          pinned?: boolean;
        };
        const sheet = getActiveSheet(payload.workbook);
        const meta = {
          id: 'snap_restore_safety_fixture',
          workbookId: payload.workbook.id,
          workbookName: payload.workbook.name,
          createdAt: Date.now(),
          trigger: payload.trigger ?? 'pre-restore',
          label: payload.label ?? 'Safety backup before restore',
          pinned: Boolean(payload.pinned),
          sheetCount: payload.workbook.sheets.length,
          topicCount: Object.keys(sheet.topics).length,
          linkCount: 0,
          sizeBytes: 128,
          contentHash: computeWorkbookContentHash(payload.workbook),
        };
        return new Response(
          JSON.stringify({ ok: true, skipped: false, meta, snapshots: [meta], dir: '/tmp/jotbrink-restore-fixture/history' }),
          { status: 200, headers: jsonHeaders }
        );
      }
      if (url.includes('/api/bridge/push') && method === 'POST') {
        const payload = JSON.parse(String(init?.body ?? '{}')) as {
          workbook: ReturnType<typeof createBlankWorkbook>;
          baseRevision?: number;
        };
        return new Response(
          JSON.stringify({
            ok: true,
            merged: false,
            revision: (payload.baseRevision ?? payload.workbook.revision ?? 0) + 1,
            workbook: payload.workbook,
            deliveredPeers: 0,
          }),
          { status: 200, headers: jsonHeaders }
        );
      }
      if (url.includes('/api/workbooks/') && method === 'PUT') {
        return new Response(JSON.stringify({ dir: '/tmp/jotbrink-restore-fixture/workbooks' }), {
          status: 200,
          headers: jsonHeaders,
        });
      }
      return new Response(JSON.stringify({ error: `unexpected ${method} ${url}` }), {
        status: 500,
        headers: jsonHeaders,
      });
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    try {
      await useWorkbookStore.getState().restoreFromSnapshot(snapshotRecord);

      const restoredSheet = getActiveSheet(useWorkbookStore.getState().workbook);
      const titles = Object.values(restoredSheet.topics).map((t) => t.title);
      expect(titles).toContain('原始重要分支');
      expect(titles).not.toContain('誤寫分支 A');
      expect(useWorkbookStore.getState().past.length).toBe(1);
      expect(useWorkbookStore.getState().saveStatus).toBe('saved');
      expect(useWorkbookStore.getState().diskSynced).toBe(true);

      // Undo brings back the pre-restore state if user changes their mind!
      useWorkbookStore.getState().undo();
      const undoneTitles = Object.values(getActiveSheet(useWorkbookStore.getState().workbook).topics).map(
        (t) => t.title
      );
      expect(undoneTitles).toContain('誤寫分支 A');
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});

describe('W1 — restore safety point and restore write failure guards', () => {
  const originalFetch = globalThis.fetch;

  const jsonResponse = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });

  function makeRestoreRecord(
    wb: ReturnType<typeof createBlankWorkbook>,
    id: string,
    label: string
  ): WorkbookSnapshotRecord {
    const sheet = getActiveSheet(wb);
    return {
      meta: {
        id,
        workbookId: wb.id,
        workbookName: wb.name,
        createdAt: Date.now() - 60_000,
        trigger: 'manual',
        label,
        pinned: true,
        sheetCount: wb.sheets.length,
        topicCount: Object.keys(sheet.topics).length,
        linkCount: 0,
        sizeBytes: 512,
        contentHash: computeWorkbookContentHash(wb),
      },
      workbook: structuredClone(wb),
    };
  }

  function createCurrentAndSnapshotWorkbooks() {
    const current = createBlankWorkbook('Restore Guard Workbook');
    const currentSheet = getActiveSheet(current);
    addChildTopic(currentSheet, currentSheet.rootTopicId, {
      title: 'CURRENT-CANVAS-MUST-STAY',
    });

    const oldSnapshotWb = createBlankWorkbook('Restore Guard Workbook');
    oldSnapshotWb.id = current.id;
    const oldSheet = getActiveSheet(oldSnapshotWb);
    addChildTopic(oldSheet, oldSheet.rootTopicId, {
      title: 'OLD-SNAPSHOT-MUST-NOT-APPLY',
    });

    return { current, oldSnapshotWb };
  }

  function seedRestoreStore(current: ReturnType<typeof createBlankWorkbook>) {
    useWorkbookStore.setState({
      workbook: current,
      openWorkbooks: { [current.id]: structuredClone(current) },
      workbookList: [],
      past: [],
      future: [],
      hasPendingSave: false,
      saveStatus: 'saved',
      diskSynced: false,
      syncedBaseWorkbooks: { [current.id]: structuredClone(current) },
      historySeq: 10,
      toastMessage: null,
    });
  }

  function expectCanvasStillCurrent() {
    const titles = Object.values(
      getActiveSheet(useWorkbookStore.getState().workbook).topics
    ).map((topic) => topic.title);
    expect(titles).toContain('CURRENT-CANVAS-MUST-STAY');
    expect(titles).not.toContain('OLD-SNAPSHOT-MUST-NOT-APPLY');
    expect(useWorkbookStore.getState().past).toEqual([]);
  }

  function restoredFailureCalls(fetchMock: ReturnType<typeof vi.fn>) {
    return fetchMock.mock.calls
      .map(([input, init]) => ({
        url: typeof input === 'string' ? input : String(input),
        method: (init as RequestInit | undefined)?.method ?? 'GET',
      }))
      .filter(
        (call) =>
          call.url.includes('/api/bridge/push') ||
          (call.method === 'PUT' && call.url.includes('/api/workbooks/'))
      );
  }

  function expectNoRestoredSuccessToast(snapshot: WorkbookSnapshotRecord) {
    const toast = useWorkbookStore.getState().toastMessage;
    expect(toast).not.toBe(
      t('store.history.restored', { label: snapshot.meta.label })
    );
    expect(toast ?? '').not.toMatch(/Restored to|已還原至/);
  }

  it('restoreFromSnapshot blocks restore when the safety snapshot returns null', async () => {
    const { current, oldSnapshotWb } = createCurrentAndSnapshotWorkbooks();
    const snapshot = makeRestoreRecord(oldSnapshotWb, 'snap_target_null', 'TARGET-NULL');
    seedRestoreStore(current);
    const originalCreateSafetySnapshot = useWorkbookStore.getState().createSafetySnapshot;
    const fetchMock = vi.fn(async () => jsonResponse({ error: 'unexpected request' }, 500));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    useWorkbookStore.setState({ createSafetySnapshot: async () => null });

    try {
      await useWorkbookStore.getState().restoreFromSnapshot(snapshot).catch(() => undefined);

      expectCanvasStillCurrent();
      expect(fetchMock).not.toHaveBeenCalled();
      expectNoRestoredSuccessToast(snapshot);
    } finally {
      useWorkbookStore.setState({ createSafetySnapshot: originalCreateSafetySnapshot });
      globalThis.fetch = originalFetch;
    }
  });

  it('restoreFromSnapshot blocks restore when the safety snapshot rejects', async () => {
    const { current, oldSnapshotWb } = createCurrentAndSnapshotWorkbooks();
    const snapshot = makeRestoreRecord(oldSnapshotWb, 'snap_target_reject', 'TARGET-REJECT');
    seedRestoreStore(current);
    const originalCreateSafetySnapshot = useWorkbookStore.getState().createSafetySnapshot;
    const fetchMock = vi.fn(async () => jsonResponse({ error: 'unexpected request' }, 500));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    useWorkbookStore.setState({
      createSafetySnapshot: async () => {
        throw new Error('safety snapshot result unknown');
      },
    });

    try {
      await useWorkbookStore.getState().restoreFromSnapshot(snapshot).catch(() => undefined);

      expectCanvasStillCurrent();
      expect(fetchMock).not.toHaveBeenCalled();
      expectNoRestoredSuccessToast(snapshot);
    } finally {
      useWorkbookStore.setState({ createSafetySnapshot: originalCreateSafetySnapshot });
      globalThis.fetch = originalFetch;
    }
  });

  it('restoreFromSnapshot blocks restore when the safety snapshot POST returns HTTP 500', async () => {
    const { current, oldSnapshotWb } = createCurrentAndSnapshotWorkbooks();
    const snapshot = makeRestoreRecord(oldSnapshotWb, 'snap_target_500', 'TARGET-500');
    seedRestoreStore(current);
    const fetchMock = vi.fn(async (input: RequestInfo | URL) =>
      jsonResponse({ error: `failed ${String(input)}` }, 500)
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    try {
      await useWorkbookStore.getState().restoreFromSnapshot(snapshot).catch(() => undefined);

      expectCanvasStillCurrent();
      expect(restoredFailureCalls(fetchMock)).toEqual([]);
      expectNoRestoredSuccessToast(snapshot);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('restoreFromSnapshot blocks restore when the safety snapshot network fails and IndexedDB is unavailable', async () => {
    const { current, oldSnapshotWb } = createCurrentAndSnapshotWorkbooks();
    const snapshot = makeRestoreRecord(oldSnapshotWb, 'snap_target_offline', 'TARGET-OFFLINE');
    seedRestoreStore(current);
    vi.stubGlobal('indexedDB', undefined);
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('/api/history/')) {
        throw new TypeError('Failed to fetch');
      }
      return jsonResponse({ error: `unexpected ${String(input)}` }, 500);
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    try {
      await useWorkbookStore.getState().restoreFromSnapshot(snapshot).catch(() => undefined);

      expectCanvasStillCurrent();
      expect(restoredFailureCalls(fetchMock)).toEqual([]);
      expectNoRestoredSuccessToast(snapshot);
    } finally {
      vi.unstubAllGlobals();
      globalThis.fetch = originalFetch;
    }
  });

  it('restoreFromSnapshot blocks restore when the safety snapshot response is malformed (unknown result)', async () => {
    const { current, oldSnapshotWb } = createCurrentAndSnapshotWorkbooks();
    const snapshot = makeRestoreRecord(oldSnapshotWb, 'snap_target_unknown', 'TARGET-UNKNOWN');
    seedRestoreStore(current);
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('/api/history/')) {
        return new Response('{partial-json', {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return jsonResponse({ error: `unexpected ${String(input)}` }, 500);
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    try {
      await useWorkbookStore.getState().restoreFromSnapshot(snapshot).catch(() => undefined);

      expectCanvasStillCurrent();
      expect(restoredFailureCalls(fetchMock)).toEqual([]);
      expectNoRestoredSuccessToast(snapshot);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('restoreFromSnapshot does not report saved or restored success when push returns 500 after a safety snapshot, without falling back to PUT', async () => {
    const { current, oldSnapshotWb } = createCurrentAndSnapshotWorkbooks();
    const snapshot = makeRestoreRecord(oldSnapshotWb, 'snap_target_write_fail', 'TARGET-WRITE-FAIL');
    seedRestoreStore(current);
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.includes('/api/history/') && method === 'POST') {
        const payload = JSON.parse(String(init?.body ?? '{}')) as {
          workbook: ReturnType<typeof createBlankWorkbook>;
          trigger?: string;
          label?: string;
          pinned?: boolean;
        };
        const sheet = getActiveSheet(payload.workbook);
        const meta = {
          id: 'snap_pre_restore_confirmed',
          workbookId: payload.workbook.id,
          workbookName: payload.workbook.name,
          createdAt: Date.now(),
          trigger: 'pre-restore',
          label: payload.label ?? '',
          pinned: Boolean(payload.pinned),
          sheetCount: payload.workbook.sheets.length,
          topicCount: Object.keys(sheet.topics).length,
          linkCount: 0,
          sizeBytes: 128,
          contentHash: computeWorkbookContentHash(payload.workbook),
        };
        return jsonResponse({ ok: true, skipped: false, meta, snapshots: [meta], dir: '/tmp/history' });
      }
      if (url.includes('/api/bridge/push')) {
        return jsonResponse({ error: 'push failed' }, 500);
      }
      if (url.includes('/api/workbooks/')) {
        return jsonResponse({ error: 'workbook PUT failed' }, 500);
      }
      return jsonResponse({ error: `unexpected ${method} ${url}` }, 500);
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    try {
      await useWorkbookStore.getState().restoreFromSnapshot(snapshot).catch(() => undefined);

      const historyPost = fetchMock.mock.calls.find(([input, init]) => {
        return (
          String(input).includes('/api/history/') &&
          (init as RequestInit | undefined)?.method === 'POST'
        );
      });
      expect(historyPost).toBeDefined();
      const savedPayload = JSON.parse(
        String((historyPost![1] as RequestInit).body)
      ) as { trigger?: string; label?: string; workbook: ReturnType<typeof createBlankWorkbook> };
      expect(savedPayload.trigger).toBe('pre-restore');
      expect(savedPayload.label).toContain(snapshot.meta.label);
      const safetyTitles = Object.values(getActiveSheet(savedPayload.workbook).topics).map(
        (topic) => topic.title
      );
      expect(safetyTitles).toContain('CURRENT-CANVAS-MUST-STAY');

      const writes = restoredFailureCalls(fetchMock);
      expect(writes.filter(({ url }) => url.includes('/api/bridge/push'))).toEqual([
        { method: 'POST', url: '/api/bridge/push' },
      ]);
      expect(writes.filter(({ method }) => method === 'PUT')).toEqual([]);
      expect(useWorkbookStore.getState().saveStatus).not.toBe('saved');
      expect(useWorkbookStore.getState().diskSynced).toBe(false);
      expectNoRestoredSuccessToast(snapshot);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

// --- Regression: a newly created manual milestone must be visible in the history list ---
// Drives the real VersionHistoryDrawer + CommandPalette in headless Chrome (isolated temp profile).

type CdpMessage = { id?: number; result?: any; error?: { message: string }; method?: string };

class Cdp {
  private ws: WebSocket;
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data)) as CdpMessage;
      if (msg.id && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id)!;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message));
        else p.resolve(msg.result);
      }
    });
  }
  static connect(url: string): Promise<Cdp> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.addEventListener('open', () => resolve(new Cdp(ws)));
      ws.addEventListener('error', () => reject(new Error('CDP websocket failed: ' + url)));
    });
  }
  send(method: string, params: Record<string, unknown> = {}): Promise<any> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate<T = unknown>(expression: string): Promise<T> {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(
        'Page evaluation failed: ' +
          (res.exceptionDetails.exception?.description ?? res.exceptionDetails.text)
      );
    }
    return res.result?.value as T;
  }
  close() {
    this.ws.close();
  }
}

const HARNESS_SOURCE = [
  "import React, { useState } from 'react';",
  "import { createRoot } from 'react-dom/client';",
  "import { VersionHistoryDrawer } from '@src/components/History/VersionHistoryDrawer';",
  "import { CommandPalette } from '@src/components/Modals/CommandPalette';",
  "import { BUILTIN_THEMES } from '@src/core/themes';",
  "import { useWorkbookStore } from '@src/store/useWorkbookStore';",
  "const theme = BUILTIN_THEMES[0];",
  "const noop = () => {};",
  "function Harness() {",
  "  const [open, setOpen] = useState(true);",
  "  (window as any).__setHistoryOpen = setOpen;",
  "  (window as any).__store = useWorkbookStore;",
  "  return (",
  "    <>",
  "      <VersionHistoryDrawer open={open} theme={theme} onClose={() => setOpen(false)} />",
  "      <CommandPalette theme={theme} onStartPitch={noop} onOpenAgent={noop} onOpenHistory={noop}",
  "        onOpenTemplates={noop} onOpenExport={noop} onOpenSettings={noop} onOpenCustomTheme={noop}",
  "        onOpenInsertLink={noop} />",
  "    </>",
  "  );",
  "}",
  "createRoot(document.getElementById('root')!).render(<Harness />);",
].join('\n');

function findChrome(): string {
  for (const name of ['CHROME_PATH', 'PUPPETEER_EXECUTABLE_PATH']) {
    const override = process.env[name]?.trim();
    if (!override) continue;
    if (!fs.existsSync(override)) {
      throw new Error(name + ' points to a missing browser executable: ' + override);
    }
    return override;
  }
  const candidates =
    process.platform === 'win32'
      ? [
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        ]
      : process.platform === 'darwin'
        ? [
            '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            '/Applications/Chromium.app/Contents/MacOS/Chromium',
          ]
        : [
            '/usr/bin/google-chrome',
            '/usr/bin/google-chrome-stable',
            '/usr/bin/chromium',
            '/usr/bin/chromium-browser',
            '/snap/bin/chromium',
          ];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    throw new Error(
      'No Chrome/Chromium found for the browser regression test on ' +
        process.platform +
        '. Install Chrome/Chromium or set CHROME_PATH. Checked: ' +
        candidates.join(', ')
    );
  }
  return found;
}

function killBrowser(child: ChildProcess): void {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  // The browser was started detached as its own process group leader; kill the whole group.
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    try {
      child.kill('SIGKILL');
    } catch {
      // already exited
    }
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('Version history drawer shows newly created manual milestones regardless of active filter', () => {
  const tempDirs: string[] = [];
  const children: ChildProcess[] = [];

  afterEach(() => {
    for (const child of children.splice(0)) {
      if (child.pid && child.exitCode === null) {
        killBrowser(child);
      }
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  });

  async function openHarness(): Promise<Cdp> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jotbrink-history-ui-'));
    tempDirs.push(dir);
    const entry = path.join(dir, 'harness.tsx');
    fs.writeFileSync(entry, HARNESS_SOURCE, 'utf-8');
    const bundle = path.join(dir, 'harness.js');
    await esbuild.build({
      entryPoints: [entry],
      bundle: true,
      outfile: bundle,
      format: 'iife',
      platform: 'browser',
      jsx: 'automatic',
      alias: { '@src': path.resolve(process.cwd(), 'src') },
      nodePaths: [path.resolve(process.cwd(), 'node_modules')],
      define: { 'process.env.NODE_ENV': '"development"' },
      logLevel: 'silent',
    });
    const html = path.join(dir, 'index.html');
    fs.writeFileSync(
      html,
      '<!doctype html><html><head><script>' +
        // Count settled /api/history list requests so the test can wait for the first list load.
        'window.__historyLoads = 0;' +
        '(() => { const orig = window.fetch; if (!orig) return;' +
        ' window.fetch = function (...args) {' +
        ' const url = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || "";' +
        ' const done = () => { if (String(url).includes("/api/history/")) window.__historyLoads++; };' +
        ' return orig.apply(this, args).then((r) => { done(); return r; }, (e) => { done(); throw e; });' +
        ' }; })();' +
        '<\/script></head><body><div id="root"></div><script src="harness.js"><\/script></body></html>',
      'utf-8'
    );

    const profile = path.join(dir, 'chrome-profile');
    const child = spawn(
      findChrome(),
      [
        '--headless=new',
        '--disable-gpu',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        '--remote-debugging-port=0',
        '--user-data-dir=' + profile,
        pathToFileURL(html).href,
      ],
      {
        stdio: 'ignore',
        // Unix: own process group so killBrowser can stop Chrome and its child processes together.
        detached: process.platform !== 'win32',
        // Windows only: Chrome refuses remote debugging when USERPROFILE is not the OS profile dir
        // (the isolated test runner overrides it). The browser still uses its own temp --user-data-dir.
        env:
          process.platform === 'win32'
            ? { ...process.env, USERPROFILE: os.userInfo().homedir }
            : process.env,
      }
    );
    children.push(child);

    const portFile = path.join(profile, 'DevToolsActivePort');
    let port = 0;
    for (let i = 0; i < 200 && !port; i++) {
      if (fs.existsSync(portFile)) {
        const first = fs.readFileSync(portFile, 'utf-8').split('\n')[0].trim();
        port = Number(first) || 0;
      }
      if (!port) await sleep(100);
    }
    if (!port) throw new Error('Headless browser did not expose DevToolsActivePort');

    let pageUrl = '';
    for (let i = 0; i < 100 && !pageUrl; i++) {
      try {
        const res = await fetch('http://127.0.0.1:' + port + '/json/list');
        const targets = (await res.json()) as Array<{ type: string; url: string; webSocketDebuggerUrl: string }>;
        const page = targets.find((t) => t.type === 'page' && t.url.startsWith('file:'));
        if (page) pageUrl = page.webSocketDebuggerUrl;
      } catch {
        // browser still starting
      }
      if (!pageUrl) await sleep(100);
    }
    if (!pageUrl) throw new Error('Headless browser page target not found');
    const cdp = await Cdp.connect(pageUrl);
    await cdp.send('Runtime.enable');

    // Wait until the drawer rendered and finished its first list load.
    await waitForPage(
      cdp,
      "!!document.querySelector('[data-history-drawer=\"open\"]') && !!document.querySelector('[data-create-milestone]')"
    );
    // Wait until the snapshot list container exists and the first history list request has settled.
    await waitForPage(
      cdp,
      "!!document.querySelector('[data-history-drawer=\"open\"] .overflow-y-auto.p-3.space-y-2') && window.__historyLoads >= 1"
    );
    return cdp;
  }

  async function waitForPage(cdp: Cdp, condition: string, timeoutMs = 10000): Promise<void> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (await cdp.evaluate<boolean>('Boolean(' + condition + ')')) return;
      await sleep(50);
    }
    throw new Error('Timed out waiting for: ' + condition);
  }

  const LIST = "document.querySelector('[data-history-drawer=\"open\"] .overflow-y-auto.p-3.space-y-2')";

  async function listText(cdp: Cdp): Promise<string> {
    return cdp.evaluate<string>('(' + LIST + ' || {}).textContent || ""');
  }

  async function clickFilter(cdp: Cdp, kind: 'agent' | 'auto'): Promise<void> {
    const needle = kind === 'agent' ? 'Agent/MCP' : '(Safety\\/Auto|安全\\/自動)';
    const clicked = await cdp.evaluate<boolean>(
      "(() => { const re = new RegExp(" +
        JSON.stringify(needle) +
        "); const btn = [...document.querySelectorAll('[data-history-drawer=\"open\"] button')].find((b) => re.test(b.textContent || '')); if (!btn) return false; btn.click(); return true; })()"
    );
    expect(clicked, 'filter pill ' + kind + ' should exist').toBe(true);
    await sleep(100);
  }

  async function createViaDrawer(cdp: Cdp, label: string): Promise<void> {
    await cdp.evaluate(
      "(() => { const input = document.querySelector('[data-history-drawer=\"open\"] form input');" +
        " const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;" +
        ' setter.call(input, ' +
        JSON.stringify(label) +
        "); input.dispatchEvent(new Event('input', { bubbles: true }));" +
        " input.form.requestSubmit(); return true; })()"
    );
  }

  async function createViaPalette(cdp: Cdp): Promise<void> {
    await cdp.evaluate("(() => { window.__store.getState().setCommandPaletteOpen(true); return true; })()");
    await waitForPage(cdp, "[...document.querySelectorAll('input')].some((i) => !i.closest('[data-history-drawer]'))");
    const clicked = await cdp.evaluate<boolean>(
      "(() => { const re = /(Create Pinned Manual Milestone|立即建立手動里程碑|立即建立手动里程碑)/;" +
        " const btn = [...document.querySelectorAll('button')].find((b) => !b.closest('[data-history-drawer]') && re.test(b.textContent || ''));" +
        ' if (!btn) return false; btn.click(); return true; })()'
    );
    expect(clicked, 'palette create-milestone command should exist').toBe(true);
  }

  async function waitForListToContain(cdp: Cdp, needle: RegExp | string, timeoutMs = 5000): Promise<string> {
    const start = Date.now();
    let text = '';
    while (Date.now() - start < timeoutMs) {
      text = await listText(cdp);
      if (typeof needle === 'string' ? text.includes(needle) : needle.test(text)) return text;
      await sleep(100);
    }
    return text;
  }

  const milestoneText = /(Manual Milestone|手動里程碑|手动里程碑)[^\d]{0,8}\d{1,2}:\d{2}/;

  it('drawer button: milestone appears in the visible list while the auto filter is active', async () => {
    const cdp = await openHarness();
    try {
      await clickFilter(cdp, 'auto');
      const label = 'REGRESSION-DRAWER-MILESTONE';
      await createViaDrawer(cdp, label);
      const text = await waitForListToContain(cdp, label);
      expect(text).toContain(label);
    } finally {
      cdp.close();
    }
  }, 60000);

  it('command palette: milestone appears in the visible list while the auto filter is active', async () => {
    const cdp = await openHarness();
    try {
      await clickFilter(cdp, 'auto');
      await createViaPalette(cdp);
      const text = await waitForListToContain(cdp, milestoneText);
      expect(text).toMatch(milestoneText);
    } finally {
      cdp.close();
    }
  }, 60000);

  it('command palette: milestone appears in the visible list while the agent filter is active', async () => {
    const cdp = await openHarness();
    try {
      await clickFilter(cdp, 'agent');
      await createViaPalette(cdp);
      const text = await waitForListToContain(cdp, milestoneText);
      expect(text).toMatch(milestoneText);
    } finally {
      cdp.close();
    }
  }, 60000);

  it('PATCH 403 keeps the local pin unchanged and surfaces a permission-denied toast', async () => {
    const cdp = await openHarness();
    try {
      const label = 'PATCH-DENIED-UI-TEST';
      await createViaDrawer(cdp, label);
      const text = await waitForListToContain(cdp, label);
      expect(text).toContain(label);

      // Mirror the real local milestone in the disk list so the drawer routes the edit to both.
      const readLocal = () => cdp.evaluate<{
        index: WorkbookSnapshotRecord['meta'];
        record: WorkbookSnapshotRecord['meta'];
      }>(`(async () => {
        const wbId = window.__store.getState().workbook.id;
        const result = (req) => new Promise((resolve, reject) => {
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        const db = await result(indexedDB.open('jotbrink-history-db', 1));
        try {
          const kv = db.transaction('kv', 'readonly').objectStore('kv');
          const list = await result(kv.get('jotbrink:history:index:' + wbId));
          const index = list.find((s) => s.label === ${JSON.stringify(label)});
          const record = await result(kv.get('jotbrink:history:snap:' + wbId + ':' + index.id));
          return { index, record: record.meta };
        } finally {
          db.close();
        }
      })()`);
      const local = await readLocal();
      expect(local.index.pinned).toBe(true);
      expect(local.record).toEqual(local.index);
      const listUrl = `/api/history/${encodeURIComponent(local.index.workbookId)}`;
      await cdp.evaluate(`(() => {
        const original = window.fetch;
        const listUrl = ${JSON.stringify(listUrl)};
        window.__pinRequests = [];
        window.fetch = async (input, init) => {
          const method = init?.method ?? 'GET';
          if (input === listUrl && method === 'GET') {
            return Response.json({ snapshots: [${JSON.stringify(local.index)}] });
          }
          if (method === 'PATCH' && String(input).startsWith(listUrl + '/')) {
            const res = Response.json(
              { code: 'INVALID_ORIGIN', error: 'Cross-origin request rejected' },
              { status: 403 }
            );
            window.__pinRequests.push({ url: input, patch: JSON.parse(init.body), status: res.status });
            return res;
          }
          return original.call(window, input, init);
        };
        document.querySelector('[data-history-refresh]').click();
      })()`);
      await waitForPage(cdp, `document.querySelector('[data-history-source="both"]')`);

      const clicked = await cdp.evaluate<boolean>(
        "(() => {" +
          " const card = [...document.querySelectorAll('[data-history-drawer=\"open\"] [role=\"button\"]')]" +
          "   .find((el) => (el.textContent || '').includes(" +
          JSON.stringify(label) +
          '));' +
          ' if (!card) return false;' +
          " const btn = [...card.querySelectorAll('button')]" +
          "   .find((b) => /(unpin|取消釘選|取消固定)/i.test(b.title || ''));" +
          ' if (!btn) return false; btn.click(); return true;' +
          '})()'
      );
      expect(clicked, 'unpin button should exist on the created milestone').toBe(true);

      let toast = '';
      for (let i = 0; i < 30; i++) {
        toast = await cdp.evaluate<string>("window.__store.getState().toastMessage || ''");
        if (/403/.test(toast) || /(unpinned|取消釘選|取消固定)/i.test(toast)) break;
        await sleep(100);
      }

      expect(await cdp.evaluate('window.__pinRequests')).toEqual([
        { url: `${listUrl}/${encodeURIComponent(local.index.id)}`, patch: { pinned: false }, status: 403 },
      ]);
      expect(await readLocal()).toEqual(local);
      expect(toast).toMatch(/403/);
      expect(toast).toMatch(/permission|權限|权限/i);
    } finally {
      cdp.close();
    }
  }, 60000);
});

describe('P0 Regression — Milestone Save Hang & Open-Tab Switch Unblock', () => {
  it('createWorkbookSnapshot aborts a stalled /api/history POST with SNAPSHOT_RESULT_UNKNOWN, writes nothing locally, and retries with the same key/body', async () => {
    const wb = createBlankWorkbook('逾時里程碑測試');
    const origFetch = globalThis.fetch;
    let aborted = false;
    const capturedPosts: Array<{ url: string; method: string; headerKey: string | null; body: string | null }> = [];
    const idbOpen = vi.fn(() => {
      throw new Error('IndexedDB must not be used as a silent fallback');
    });
    vi.stubGlobal('indexedDB', { open: idbOpen });

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      capturedPosts.push({
        url: String(input),
        method: init?.method ?? 'GET',
        headerKey: headers.get('Idempotency-Key'),
        body: typeof init?.body === 'string' ? init.body : null,
      });
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          aborted = true;
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    try {
      const started = Date.now();
      let caught: unknown;
      try {
        await createWorkbookSnapshot({
          workbook: wb,
          trigger: 'manual',
          label: '逾時里程碑測試',
          timeoutMs: 80,
        });
      } catch (err) {
        caught = err;
      }
      const elapsed = Date.now() - started;

      expect(aborted).toBe(true);
      expect(elapsed).toBeLessThan(2000);
      expect(caught).toBeInstanceOf(HistoryApiError);
      expect(caught).toMatchObject({ name: 'HistoryApiError', code: 'SNAPSHOT_RESULT_UNKNOWN' });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(idbOpen).not.toHaveBeenCalled();
      expect(capturedPosts).toHaveLength(1);
      const firstPost = capturedPosts[0];
      expect(firstPost).toBeDefined();
      expect(firstPost.url).toBe('/api/history/' + encodeURIComponent(wb.id));
      expect(firstPost.method).toBe('POST');
      expect(firstPost.headerKey).toMatch(/^[a-f0-9]{32}$/);
      expect(firstPost.body).not.toBeNull();
      if (firstPost.body === null) {
        throw new Error('Expected POST body to be captured as a string');
      }
      const originalBody = firstPost.body;
      expect(JSON.parse(originalBody)).toMatchObject({
        workbook: { id: wb.id },
        trigger: 'manual',
        label: '逾時里程碑測試',
      });

      // The same operation key/body is retained for a bounded manual retry, and no local fallback was written.
      expect(milestoneRetries.hasOutstanding()).toBe(true);
      const rows = milestoneRetries.getSnapshot().filter((row) => row.workbookId === wb.id);
      expect(rows).toHaveLength(1);
      const key = rows[0].key;
      expect(key).toBe(firstPost.headerKey);

      let replay: { method: string; headerKey: string | null; body: string | null; url: string } | null = null;
      globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        if (method === 'GET') {
          return new Response(JSON.stringify({ snapshots: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (method === 'POST') {
          const headers = new Headers(init?.headers);
          replay = {
            method,
            headerKey: headers.get('Idempotency-Key'),
            body: typeof init?.body === 'string' ? init.body : null,
            url,
          };
          const meta = {
            id: `snap_op_${key}`,
            workbookId: wb.id,
            workbookName: wb.name,
            createdAt: Date.now(),
            trigger: 'manual',
            label: '逾時里程碑測試',
            pinned: true,
            sheetCount: wb.sheets.length,
            topicCount: Object.keys(getActiveSheet(wb).topics).length,
            linkCount: 0,
            sizeBytes: originalBody.length,
            contentHash: computeWorkbookContentHash(wb),
          };
          return new Response(
            JSON.stringify({ ok: true, skipped: false, meta, snapshots: [meta], dir: null }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response('{}', { status: 404 });
      }) as unknown as typeof fetch;

      const retried = await milestoneRetries.retry(wb.id, key);
      expect(retried?.id).toBe(`snap_op_${key}`);
      expect(replay).toEqual({
        method: 'POST',
        headerKey: key,
        body: originalBody,
        url: '/api/history/' + encodeURIComponent(wb.id),
      });
      expect(milestoneRetries.hasOutstanding()).toBe(false);
      expect(milestoneRetries.getSnapshot().filter((row) => row.workbookId === wb.id)).toEqual([]);
    } finally {
      milestoneRetries.clear(wb.id);
      globalThis.fetch = origFetch;
      vi.unstubAllGlobals();
    }
  });

  it('switchWorkbookTab switches immediately between already-open tabs even when save fetch hangs', async () => {
    const wbA = createBlankWorkbook('檔案 A');
    const wbB = createBlankWorkbook('檔案 B');
    const origFetch = globalThis.fetch;

    // Simulate a stalled local server where /api/bridge/push and /api/workbooks/* never resolve until aborted
    globalThis.fetch = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    }) as typeof fetch;

    try {
      useWorkbookStore.setState({
        workbook: wbA,
        openWorkbookIds: [wbA.id, wbB.id],
        openWorkbooks: { [wbA.id]: wbA, [wbB.id]: wbB },
        hasPendingSave: true,
        saveStatus: 'saving',
        splitMode: 'off',
      });

      const started = Date.now();
      await useWorkbookStore.getState().switchWorkbookTab(wbB.id);
      const elapsed = Date.now() - started;

      expect(elapsed).toBeLessThan(300);
      expect(useWorkbookStore.getState().workbook.id).toBe(wbB.id);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('createSnapshotOnDisk retries transient Windows EBUSY/EPERM rename errors without leaving tmp files', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jotbrink-rename-retry-'));
    tempDirs.push(tmpDir);
    const wb = createBlankWorkbook('Windows 鎖檔重試');

    const origRename = fs.promises.rename.bind(fs.promises);
    let failCount = 0;
    const renameSpy = vi.spyOn(fs.promises, 'rename').mockImplementation(async (oldPath, newPath) => {
      if (failCount < 2) {
        failCount += 1;
        const err = new Error('EBUSY: resource busy or locked') as NodeJS.ErrnoException;
        err.code = failCount === 1 ? 'EBUSY' : 'EPERM';
        throw err;
      }
      return origRename(oldPath, newPath);
    });

    try {
      const created = await createSnapshotOnDisk(
        { workbook: wb, trigger: 'manual', label: '重試成功里程碑' },
        tmpDir
      );
      expect(created.skipped).toBe(false);
      expect(failCount).toBe(2);

      const files = fs.readdirSync(path.join(tmpDir, wb.id));
      expect(files.some((f) => f.endsWith('.tmp'))).toBe(false);
    } finally {
      renameSpy.mockRestore();
    }
  });
});

describe('W5-4 — pending-save warnings, stale responses, split panes, tab lifecycle and partial responses', () => {
  const jsonResponse = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });

  const waitFor = async (condition: () => boolean, timeoutMs = 2000) => {
    const started = Date.now();
    while (!condition()) {
      if (Date.now() - started > timeoutMs) throw new Error('Timed out waiting for condition');
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  };

  function makeSeedWorkbook(id: string, name: string, baseTitle: string) {
    const wb = createBlankWorkbook(name);
    wb.id = id;
    const sheet = getActiveSheet(wb);
    addChildTopic(sheet, sheet.rootTopicId, { title: baseTitle });
    return wb;
  }

  function seedStore(active: ReturnType<typeof makeSeedWorkbook>, others: ReturnType<typeof makeSeedWorkbook>[]) {
    const all = [active, ...others];
    const openWorkbooks = Object.fromEntries(all.map((wb) => [wb.id, structuredClone(wb)]));
    const syncedBaseWorkbooks = Object.fromEntries(all.map((wb) => [wb.id, structuredClone(wb)]));
    useWorkbookStore.setState({
      workbook: active,
      openWorkbookIds: all.map((wb) => wb.id),
      openWorkbooks,
      syncedBaseWorkbooks,
      workbookList: [],
      workbookRuntimes: {},
      splitMode: 'off',
      activePane: 'left',
      leftWorkbookId: active.id,
      rightWorkbookId: null,
      collabClientId: 'test-tab',
      past: [],
      future: [],
      selectedTopicId: getActiveSheet(active).rootTopicId,
      selectedTopicIds: [getActiveSheet(active).rootTopicId],
      hasPendingSave: false,
      saveStatus: 'saved',
      diskSynced: true,
      toastMessage: null,
      historySeq: 0,
    });
  }

  function rootTitles(wb: ReturnType<typeof makeSeedWorkbook>): string[] {
    return Object.values(getActiveSheet(wb).topics).map((topic) => topic.title);
  }

  // Earlier restore tests in this file intentionally leave a failed push pending so the unload
  // warning stays visible. Flush any inherited pending entries with a synthetic success first so
  // each W5-4 case starts from a clean pending map and timer set.
  beforeEach(async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/bridge/push' && init?.method === 'POST') {
        const payload = JSON.parse(String(init.body ?? '{}')) as {
          workbook: { id: string; revision?: number };
          baseRevision?: number;
        };
        const revision = (payload.baseRevision ?? 0) + 1;
        return jsonResponse({
          ok: true,
          merged: false,
          revision,
          workbook: { ...payload.workbook, revision },
          deliveredPeers: 0,
        });
      }
      return jsonResponse({ ok: true });
    }) as unknown as typeof fetch;
    try {
      await useWorkbookStore.getState().flushPendingSave(true);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('keeps the latest canvas when editing during the IndexedDB confirmation of an older save', async () => {
    const wb = makeSeedWorkbook('wb_ack_race', 'original', 'root');
    wb.revision = 1;
    seedStore(wb, []);
    const state = useWorkbookStore.getState;
    const storage = await import('../store/storage');
    const seen: string[] = [];
    const cache = vi.spyOn(storage, 'cacheWorkbook').mockImplementation(async (value, meta) => {
      if (value.name === 'first' && meta?.status === 'synced') state().renameWorkbook('second');
      return true;
    });
    const push = vi.spyOn(storage, 'pushWorkbookToCollabServerDetailed').mockImplementation(async (req) => {
      seen.push(state().workbook.name);
      const revision = (req.baseRevision ?? 0) + 1;
      return { kind: 'ok', result: { ok: true, merged: false, revision, deliveredPeers: 0,
        workbook: { ...req.workbook, revision } } };
    });
    try {
      state().renameWorkbook('first');
      await state().flushPendingSave();
      expect(seen).toEqual(['first', 'second']);
      expect(state().workbook.name).toBe('second');
    } finally {
      cache.mockRestore();
      push.mockRestore();
    }
  });

  it.each(['late', 'early', 'existing', 'false', 'missing', 'large', 'budget', 'lost-ack'] as const)(
    'W5-R1 — unload order %s keeps B on disk and in the bridge after reopening',
    async (mode) => {
      const disk = await import('../../server/workbooksHandler');
      const bridge = await import('../../server/mcpBridgeHandler');
      const workbooksDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jotbrink-r1-'));
      tempDirs.push(workbooksDir);
      bridge.resetBridgeCoordinatorForTests();
      const wb = makeSeedWorkbook('wb_r1', 'seed', 'root');
      wb.revision = 1;
      if (mode === 'large') {
        const sheet = getActiveSheet(wb);
        sheet.topics[sheet.rootTopicId].note = '圖'.repeat(30000);
      }
      const other = makeSeedWorkbook('wb_other', 'other', 'other');
      other.revision = 1;
      if (mode === 'budget') {
        // Each UTF-8 request (workbook + base) fits separately but not together.
        for (const book of [wb, other]) {
          const sheet = getActiveSheet(book);
          const child = sheet.topics[sheet.rootTopicId].childrenIds[0];
          sheet.topics[child].note = '圖'.repeat(6000);
        }
      }
      await disk.writeWorkbookToDisk(wb, workbooksDir);
      await disk.writeWorkbookToDisk(other, workbooksDir);
      seedStore(wb, [other]);
      const state = useWorkbookStore.getState;
      const server = http.createServer((req, res) => {
        void (async () => {
          if (await disk.handleWorkbooksHttp(req, res, undefined, { workbooksDir })) return;
          if (await bridge.handleMcpBridgeHttp(req, res, undefined, { workbooksDir })) return;
          res.writeHead(404).end();
        })().catch(() => res.writeHead(500).end());
      });
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject).listen(0, '127.0.0.1', resolve);
      });
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Missing loopback address');
      const origin = 'http://127.0.0.1:' + address.port;
      const nativeFetch = globalThis.fetch;
      const request = (url: string, init?: RequestInit) => nativeFetch(origin + url, {
        ...init, headers: { origin, 'Content-Type': 'application/json' },
      });
      const queue: Blob[] = [];
      const sendBeacon = vi.fn((_url: string, body: Blob) => {
        if (mode === 'false' || body.size > 65536) return false;
        queue.push(body);
        return true;
      });
      const releaseBeacons = async () => {
        for (const body of queue.splice(0)) {
          const response = await request('/api/workbooks/beacon', { method: 'POST', body });
          await response.text();
          expect(response.status).toBe(422);
        }
      };
      let release!: () => void;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      let started = false;
      let lost = false;
      let rejected = false;
      const recovery = new Map<string, typeof wb>();
      const storage = await import('../store/storage');
      const cache = vi.spyOn(storage, 'cacheWorkbook');
      if (mode === 'large' || mode === 'false') {
        cache.mockImplementation(async (value) => {
          recovery.set(value.id, structuredClone(value));
          return true;
        });
      }
      const unexpected: string[] = [];
      const transports = new Map<string, boolean>();
      vi.stubGlobal('navigator', { onLine: true, sendBeacon: mode === 'missing' ? undefined : sendBeacon });
      vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
        if (url !== '/api/bridge/push' || init.method !== 'POST') {
          unexpected.push(url);
          return jsonResponse({}, 500);
        }
        const { workbook } = JSON.parse(String(init.body));
        transports.set(workbook.id, !!init.keepalive);
        if (workbook.id === wb.id && workbook.name === 'A') started = true;
        // Hold both workbooks until every unload signal has joined the same saves.
        await gate;
        if ((mode === 'large' || mode === 'false') && workbook.name === 'B' && !rejected) {
          rejected = true;
          throw new TypeError('Synthetic transport rejection');
        }
        const response = await request(url, init);
        if (mode === 'lost-ack' && workbook.id === other.id && !lost && response.ok) {
          await response.text();
          lost = true;
          throw new TypeError('Receipt lost after disk write');
        }
        return response;
      });
      const read = () => disk.readWorkbookFromDisk(wb.id, workbooksDir);
      vi.stubGlobal('window', new EventTarget());
      vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'hidden' }));
      const unbind = bindWorkbookUnload();
      const closeEvent = () => Object.defineProperty(new Event('beforeunload', { cancelable: true }),
        'returnValue', { writable: true, value: '' });
      try {
        state().renameWorkbook('A');
        const sheet = getActiveSheet(other);
        state().updateNoteOnTarget({
          workbookId: other.id, sheetId: sheet.id, topicId: sheet.rootTopicId,
        }, 'background');
        const first = mode === 'existing' ? state().flushPendingSave() : undefined;
        if (first) await waitFor(() => started);
        document.dispatchEvent(new Event('visibilitychange'));
        expect(started).toBe(true);
        window.dispatchEvent(new Event('pagehide'));
        expect(window.dispatchEvent(closeEvent())).toBe(false);
        const joined = state().flushPendingSave(true);
        expect(state()).toMatchObject({ hasPendingSave: true, diskSynced: false });
        expect(transports.get(wb.id)).toBe(mode !== 'large' && mode !== 'existing');
        expect(transports.get(other.id)).toBe(mode !== 'budget');
        // Replay what the previous client queued, even after new clients
        // stop sending beacons. This keeps the original A/1 → B/3 race live.
        const queued = queue.length;
        if (mode === 'late' || mode === 'early' || mode === 'lost-ack') {
          queue.push(new Blob([JSON.stringify(state().workbook)]));
        }
        if (mode === 'early') await releaseBeacons();
        if (mode === 'large' || mode === 'false') state().renameWorkbook('B');
        release();
        await Promise.all([first, joined]);
        expect(await read()).toMatchObject({ name: 'A', revision: 2 });
        const background = await disk.readWorkbookFromDisk(other.id, workbooksDir);
        expect(background?.revision).toBe(2);
        expect(getActiveSheet(background!).topics[sheet.rootTopicId].note).toBe('background');
        if (mode === 'large' || mode === 'false') {
          // Reject a large ordinary fetch or a small keepalive request.
          // A local save alone must never clear the warning or trigger a PUT.
          expect(rejected).toBe(true);
          expect(state()).toMatchObject({
            hasPendingSave: true, diskSynced: false, workbook: { name: 'B', revision: 2 },
          });
          expect(recovery.get(wb.id)).toMatchObject({ name: 'B', revision: 2 });
          expect(transports.get(wb.id)).toBe(mode !== 'large');
          expect(window.dispatchEvent(closeEvent())).toBe(false);
          await state().flushPendingSave(true);
        } else {
          state().renameWorkbook('B');
          await state().flushPendingSave();
        }
        expect(await read()).toMatchObject({ name: 'B', revision: 3 });
        expect(state().workbook).toMatchObject({ id: wb.id, name: 'B', revision: 3 });
        expect(state()).toMatchObject({ hasPendingSave: mode === 'lost-ack', diskSynced: mode !== 'lost-ack' });
        if (mode !== 'early') await releaseBeacons();
        expect(sendBeacon).not.toHaveBeenCalled();
        const after = await read();
        const hot = (await (await request('/api/bridge/state?workbookId=' + wb.id)).json()).snapshot;
        bridge.resetBridgeCoordinatorForTests();
        const reopened = (await (await request('/api/workbooks/' + wb.id)).json()).workbook;
        const cold = (await bridge.listOpenWorkbooksStatus(workbooksDir)).workbooks.find(x => x.workbookId === wb.id);
        console.info('[W5-R1]', mode, 'queued', queued, 'before B/3 after', after?.name, after?.revision,
          'hot', hot?.workbookName, hot?.revision, 'reopen', reopened.name, reopened.revision,
          'pending', state().hasPendingSave);
        expect(hot).toMatchObject({ workbookName: 'B', revision: 3 });
        expect(after).toMatchObject({ name: 'B', revision: 3 });
        expect(reopened).toEqual(after);
        expect(cold).toMatchObject({ workbookName: 'B', revision: 3 });
        expect(await disk.readWorkbookFromDisk(other.id, workbooksDir)).toEqual(background);
        expect(unexpected).toEqual([]);
        if (mode === 'lost-ack') {
          expect(lost).toBe(true);
          expect(window.dispatchEvent(closeEvent())).toBe(false);
          await state().flushPendingSave(true);
          expect(state()).toMatchObject({ hasPendingSave: false, diskSynced: true });
          const retried = await disk.readWorkbookFromDisk(other.id, workbooksDir);
          expect(getActiveSheet(retried!).topics[sheet.rootTopicId].note).toBe('background');
        }
        expect(window.dispatchEvent(closeEvent())).toBe(true);
        if (mode === 'late') {
          // A fallback PUT or legacy POST must not bypass the guard, even
          // with an identical revision or with a larger client timestamp.
          const url = '/api/workbooks/' + wb.id;
          const stale = JSON.stringify({ ...after, name: 'A', updatedAt: Date.now() + 5000 });
          const post = async (path: string, body: string, method = 'POST') => {
            const res = await request(path, { method, body });
            await res.text();
            return res.status;
          };
          for (const method of ['PUT', 'POST']) {
            expect(await post(url, stale, method)).toBe(422);
            expect(await post(url, JSON.stringify(after), method)).toBe(200);
          }
          const beacon = '/api/workbooks/beacon';
          expect(await post(beacon, stale)).toBe(422);
          expect(await read()).toEqual(after);
          // Concurrent first creates have exactly one winner. Check its content.
          const fresh = { ...wb, id: 'wb_first' };
          const pair = await Promise.all(['left', 'right'].map(name =>
            post(beacon, JSON.stringify({ ...fresh, name }))));
          expect([...pair].sort()).toEqual([200, 422]);
          expect((await disk.readWorkbookFromDisk(fresh.id, workbooksDir))?.name)
            .toBe(pair[0] === 200 ? 'left' : 'right');

          const status = '/api/bridge/state?workbookId=' + wb.id;
          expect((await (await request(status)).json()).snapshot.revision).toBe(3);
          expect((await request(url, { method: 'DELETE' })).status).toBe(200);
          expect((await (await request(status)).json()).available).toBe(false);
          bridge.resetBridgeCoordinatorForTests();
          expect(await post(beacon, stale)).toBe(422);
          expect(await post(url, stale, 'PUT')).toBe(422);
          expect(await post('/api/bridge/push', JSON.stringify({ workbook: after, baseRevision: 3 }))).toBe(500);
          const file = disk.getWorkbookFilePath(wb.id, workbooksDir);
          expect(fs.existsSync(file)).toBe(false);
          expect(fs.statSync(file + '.deleted').size).toBe(0);
          expect(await read()).toBeNull();
          expect((await bridge.listOpenWorkbooksStatus(workbooksDir)).workbooks.some(x => x.workbookId === wb.id)).toBe(false);
        }
      } finally {
        release();
        cache.mockRestore();
        unbind();
        vi.unstubAllGlobals();
        server.closeAllConnections();
        await new Promise<void>((resolve) => server.close(() => resolve()));
        bridge.resetBridgeCoordinatorForTests();
      }
    },
  );

  it('rejects truncated bodies and responses missing required fields with SNAPSHOT_RESULT_UNKNOWN, keeps retries, and never writes IndexedDB', async () => {
    const wbA = makeSeedWorkbook('wb_partial_a', '半截回應 A', 'A');
    const wbB = makeSeedWorkbook('wb_partial_b', '缺欄位 B', 'B');
    const origFetch = globalThis.fetch;
    const idbOpen = vi.fn(() => {
      throw new Error('IndexedDB must not be used as fallback');
    });
    vi.stubGlobal('indexedDB', { open: idbOpen });
    const keyHeaders: Array<string | null> = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      keyHeaders.push(new Headers(init?.headers).get('Idempotency-Key'));
      if (url.includes(wbA.id)) {
        // Truncated JSON body, as if the connection ended mid-document.
        return new Response('{"ok":true,"meta":{"id":"snap_op_', {
          status: 200,
          headers: {},
        });
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;

    try {
      for (const wb of [wbA, wbB]) {
        let caught: unknown;
        try {
          await createWorkbookSnapshot({
            workbook: wb,
            trigger: 'manual',
            label: `部分失敗 ${wb.id}`,
            timeoutMs: 500,
          });
        } catch (err) {
          caught = err;
        }
        expect(caught).toBeInstanceOf(HistoryApiError);
        expect(caught).toMatchObject({ code: 'SNAPSHOT_RESULT_UNKNOWN' });
      }
      expect(keyHeaders).toHaveLength(2);
      expect(keyHeaders[0]).toMatch(/^[a-f0-9]{32}$/);
      expect(keyHeaders[1]).toMatch(/^[a-f0-9]{32}$/);
      expect(keyHeaders[0]).not.toBe(keyHeaders[1]);
      expect(idbOpen).not.toHaveBeenCalled();
      expect(milestoneRetries.hasOutstanding()).toBe(true);
      for (const wb of [wbA, wbB]) {
        const rows = milestoneRetries.getSnapshot().filter((row) => row.workbookId === wb.id);
        expect(rows).toHaveLength(1);
        expect(rows[0].label).toBe(`部分失敗 ${wb.id}`);
      }
    } finally {
      milestoneRetries.clear(wbA.id);
      milestoneRetries.clear(wbB.id);
      globalThis.fetch = origFetch;
      vi.unstubAllGlobals();
    }
  });

  it('switching A -> B and back while A is saving keeps the newest A edit and never lets a late response overwrite active B', async () => {
    const wbA = makeSeedWorkbook('wb_stale_a', '檔案 A', 'A 基礎');
    const wbB = makeSeedWorkbook('wb_stale_b', '檔案 B', 'B 基礎');
    seedStore(wbA, [wbB]);
    const origFetch = globalThis.fetch;
    type Push = {
      workbookId: string;
      revision: number;
      titles: string[];
      workbook: ReturnType<typeof makeSeedWorkbook>;
      resolve: (res: Response) => void;
    };
    const pushes: Push[] = [];
    let firstA: Push | null = null;
    globalThis.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/bridge/push' && init?.method === 'POST') {
        const payload = JSON.parse(String(init.body ?? '{}')) as {
          workbook: ReturnType<typeof makeSeedWorkbook>;
          baseRevision?: number;
        };
        const revision = (payload.baseRevision ?? 0) + 1;
        return new Promise<Response>((resolve) => {
          const push: Push = {
            workbookId: payload.workbook.id,
            revision,
            titles: rootTitles(payload.workbook),
            workbook: payload.workbook,
            resolve,
          };
          pushes.push(push);
          if (payload.workbook.id === wbA.id && !firstA) {
            firstA = push;
          } else {
            resolve(
              jsonResponse({
                ok: true,
                merged: false,
                revision,
                workbook: { ...payload.workbook, revision },
                deliveredPeers: 0,
              })
            );
          }
        });
      }
      return Promise.resolve(jsonResponse({ error: 'unexpected ' + url }, 500));
    }) as unknown as typeof fetch;

    try {
      const rootA = getActiveSheet(wbA).rootTopicId;
      useWorkbookStore.getState().updateTopicTitle(rootA, 'A 編輯一');
      const flushStarted = useWorkbookStore.getState().flushPendingSave();
      await waitFor(() => firstA !== null);
      expect(firstA!.titles).toContain('A 編輯一');

      // A newer edit arrives while the first push is still in flight.
      useWorkbookStore.getState().updateTopicTitle(rootA, 'A 編輯二');
      const startedSwitch = Date.now();
      await useWorkbookStore.getState().switchWorkbookTab(wbB.id);
      expect(Date.now() - startedSwitch).toBeLessThan(300);
      expect(useWorkbookStore.getState().workbook.id).toBe(wbB.id);
      expect(rootTitles(useWorkbookStore.getState().workbook)).toContain('B 基礎');

      // The first (stale) acknowledgement finally arrives after the switch.
      const stalePush = firstA!;
      stalePush.resolve(
        jsonResponse({
          ok: true,
          merged: false,
          revision: stalePush.revision,
          workbook: { ...stalePush.workbook, revision: stalePush.revision },
          deliveredPeers: 0,
        })
      );
      await flushStarted;
      await waitFor(() => pushes.length >= 2);
      await new Promise((resolve) => setTimeout(resolve, 20));

      // Active B was never overwritten; A's newer edit won over the late acknowledgement.
      expect(useWorkbookStore.getState().workbook.id).toBe(wbB.id);
      const activeTitlesAfterLate = rootTitles(useWorkbookStore.getState().workbook);
      expect(activeTitlesAfterLate).toContain('B 基礎');
      expect(activeTitlesAfterLate).not.toContain('A 編輯一');
      expect(activeTitlesAfterLate).not.toContain('A 編輯二');
      const openedA = useWorkbookStore.getState().openWorkbooks[wbA.id];
      expect(openedA).toBeDefined();
      expect(rootTitles(openedA)).toContain('A 編輯二');
      expect(rootTitles(openedA)).not.toContain('A 編輯一');
      expect(pushes.some((push) => push.workbookId === wbA.id && push.titles.includes('A 編輯二'))).toBe(true);
      expect(useWorkbookStore.getState().hasPendingSave).toBe(false);
      expect(useWorkbookStore.getState().saveStatus).toBe('saved');

      await useWorkbookStore.getState().switchWorkbookTab(wbA.id);
      expect(rootTitles(useWorkbookStore.getState().workbook)).toContain('A 編輯二');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('switches split panes across three workbooks and returns to the left workbook when closing the split', async () => {
    const wbA = makeSeedWorkbook('wb_split_a', '分割 A', 'A');
    const wbB = makeSeedWorkbook('wb_split_b', '分割 B', 'B');
    const wbC = makeSeedWorkbook('wb_split_c', '分割 C', 'C');
    seedStore(wbA, [wbB, wbC]);
    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => jsonResponse({ ok: true })) as unknown as typeof fetch;
    try {
      await useWorkbookStore.getState().setSplitMode('workbook');
      expect(useWorkbookStore.getState()).toMatchObject({
        splitMode: 'workbook',
        activePane: 'left',
        leftWorkbookId: wbA.id,
        rightWorkbookId: wbB.id,
        workbook: { id: wbA.id },
      });

      await useWorkbookStore.getState().setActivePane('right');
      expect(useWorkbookStore.getState()).toMatchObject({
        splitMode: 'workbook',
        activePane: 'right',
        leftWorkbookId: wbA.id,
        rightWorkbookId: wbB.id,
        workbook: { id: wbB.id },
      });

      await useWorkbookStore.getState().setRightWorkbookId(wbC.id);
      expect(useWorkbookStore.getState()).toMatchObject({
        splitMode: 'workbook',
        activePane: 'right',
        leftWorkbookId: wbA.id,
        rightWorkbookId: wbC.id,
        workbook: { id: wbC.id },
      });

      await useWorkbookStore.getState().setActivePane('left');
      expect(useWorkbookStore.getState()).toMatchObject({
        splitMode: 'workbook',
        activePane: 'left',
        leftWorkbookId: wbA.id,
        rightWorkbookId: wbC.id,
        workbook: { id: wbA.id },
      });

      await useWorkbookStore.getState().setSplitMode('off');
      expect(useWorkbookStore.getState().splitMode).toBe('off');
      expect(useWorkbookStore.getState().activePane).toBe('left');
      expect(useWorkbookStore.getState().workbook.id).toBe(wbA.id);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('flushes a dirty tab before closing, falls back to the previous tab, and refuses to close the last tab', async () => {
    const wbA = makeSeedWorkbook('wb_close_a', '關閉 A', 'A');
    const wbB = makeSeedWorkbook('wb_close_b', '關閉 B', 'B');
    seedStore(wbA, [wbB]);
    const origFetch = globalThis.fetch;
    const pushedTitles: string[][] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === '/api/bridge/push' && init?.method === 'POST') {
        const payload = JSON.parse(String(init.body ?? '{}')) as {
          workbook: ReturnType<typeof makeSeedWorkbook>;
          baseRevision?: number;
        };
        pushedTitles.push(rootTitles(payload.workbook));
        return jsonResponse({
          ok: true,
          merged: false,
          revision: (payload.baseRevision ?? 0) + 1,
          workbook: { ...payload.workbook, revision: (payload.baseRevision ?? 0) + 1 },
          deliveredPeers: 0,
        });
      }
      return jsonResponse({ ok: true });
    }) as unknown as typeof fetch;
    try {
      const rootA = getActiveSheet(wbA).rootTopicId;
      useWorkbookStore.getState().updateTopicTitle(rootA, '關閉前儲存');
      await useWorkbookStore.getState().closeWorkbookTab(wbA.id);
      expect(pushedTitles.some((titles) => titles.includes('關閉前儲存'))).toBe(true);
      expect(useWorkbookStore.getState().openWorkbookIds).toEqual([wbB.id]);
      expect(useWorkbookStore.getState().workbook.id).toBe(wbB.id);

      // Closing the only remaining tab is refused with a warning toast.
      useWorkbookStore.setState({
        openWorkbookIds: [wbB.id],
        openWorkbooks: { [wbB.id]: useWorkbookStore.getState().workbook },
      });
      useWorkbookStore.getState().showToast('old');
      await useWorkbookStore.getState().closeWorkbookTab(wbB.id);
      expect(useWorkbookStore.getState().openWorkbookIds).toEqual([wbB.id]);
      expect(useWorkbookStore.getState().toastMessage).toBe(t('store.workbook.keepOneTab'));
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('removeWorkbook clears outstanding milestone retries and removes the workbook from tabs without touching the active workbook', async () => {
    const wbA = makeSeedWorkbook('wb_remove_a', '移除保留 A', 'A');
    const wbB = makeSeedWorkbook('wb_remove_b', '移除 B', 'B');
    seedStore(wbA, [wbB]);
    const origFetch = globalThis.fetch;
    // Start with a failed manual snapshot so B has a pending retry row.
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('/api/history/')) return Promise.reject(new TypeError('Failed to fetch'));
      return jsonResponse({ ok: true });
    }) as unknown as typeof fetch;
    try {
      let caught: unknown;
      try {
        await createWorkbookSnapshot({ workbook: wbB, trigger: 'manual', label: 'B 待重試' });
      } catch (err) {
        caught = err;
      }
      expect((caught as HistoryApiError | undefined)?.code).toBe('SNAPSHOT_RESULT_UNKNOWN');
      expect(milestoneRetries.getSnapshot().filter((row) => row.workbookId === wbB.id)).toHaveLength(1);

      globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        if (url.startsWith('/api/workbooks?summary=1') && method === 'GET') {
          return jsonResponse({
            dir: '/tmp/test-workbooks',
            summaries: [
              {
                id: wbA.id,
                name: wbA.name,
                updatedAt: wbA.updatedAt,
                topicCount: Object.keys(getActiveSheet(wbA).topics).length,
                sheetCount: wbA.sheets.length,
                structure: getActiveSheet(wbA).structure,
                linkDisplayMode: 'inherit',
              },
            ],
          });
        }
        if (url === `/api/workbooks/${encodeURIComponent(wbB.id)}` && method === 'DELETE') {
          return jsonResponse({ ok: true });
        }
        return jsonResponse({ ok: true });
      }) as unknown as typeof fetch;

      await useWorkbookStore.getState().removeWorkbook(wbB.id);
      expect(milestoneRetries.getSnapshot().filter((row) => row.workbookId === wbB.id)).toEqual([]);
      expect(milestoneRetries.hasOutstanding()).toBe(false);
      expect(useWorkbookStore.getState().openWorkbookIds).toEqual([wbA.id]);
      expect(useWorkbookStore.getState().workbook.id).toBe(wbA.id);
      expect(rootTitles(useWorkbookStore.getState().workbook)).toContain('A');
    } finally {
      milestoneRetries.clear(wbA.id);
      milestoneRetries.clear(wbB.id);
      globalThis.fetch = origFetch;
    }
  });

  it('keeps pending-save warning flags after a push failure, preserves the local edit, and clears them only after a successful save', async () => {
    const wbA = makeSeedWorkbook('wb_warn_a', '待存警告 A', 'A');
    seedStore(wbA, []);
    const origFetch = globalThis.fetch;
    let mode: 'fail' | 'ok' = 'fail';
    const pushBodies: Array<ReturnType<typeof rootTitles>> = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === '/api/bridge/push' && init?.method === 'POST') {
        const payload = JSON.parse(String(init.body ?? '{}')) as {
          workbook: ReturnType<typeof makeSeedWorkbook>;
          baseRevision?: number;
        };
        pushBodies.push(rootTitles(payload.workbook));
        if (mode === 'fail') {
          return jsonResponse({ error: 'disk locked permanently' }, 500);
        }
        return jsonResponse({
          ok: true,
          merged: false,
          revision: (payload.baseRevision ?? 0) + 1,
          workbook: { ...payload.workbook, revision: (payload.baseRevision ?? 0) + 1 },
          deliveredPeers: 0,
        });
      }
      return jsonResponse({ ok: true });
    }) as unknown as typeof fetch;
    try {
      const rootA = getActiveSheet(wbA).rootTopicId;
      useWorkbookStore.getState().updateTopicTitle(rootA, '尚未存檔的編輯');
      await useWorkbookStore.getState().flushPendingSave();
      expect(pushBodies).toHaveLength(1);
      expect(useWorkbookStore.getState()).toMatchObject({
        hasPendingSave: true,
        saveStatus: 'idle',
        diskSynced: false,
      });
      expect(rootTitles(useWorkbookStore.getState().workbook)).toContain('尚未存檔的編輯');
      expect(useWorkbookStore.getState().toastMessage).toBeNull();

      mode = 'ok';
      await useWorkbookStore.getState().flushPendingSave();
      expect(pushBodies.length).toBeGreaterThanOrEqual(2);
      expect(pushBodies[1]).toContain('尚未存檔的編輯');
      expect(useWorkbookStore.getState()).toMatchObject({
        hasPendingSave: false,
        saveStatus: 'saved',
        diskSynced: true,
      });
      expect(rootTitles(useWorkbookStore.getState().workbook)).toContain('尚未存檔的編輯');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('flushes every pending workbook on unload and keeps A warning after B saves successfully', async () => {
    const wbA = makeSeedWorkbook('wb_warn_a2', '警告 A 背景', 'A');
    const wbB = makeSeedWorkbook('wb_warn_b2', '警告 B 背景', 'B');
    seedStore(wbA, [wbB]);
    const origFetch = globalThis.fetch;
    const pushBodies: Array<{ workbookId: string; titles: string[] }> = [];
    let failA = true;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === '/api/bridge/push' && init?.method === 'POST') {
        const payload = JSON.parse(String(init.body ?? '{}')) as {
          workbook: ReturnType<typeof makeSeedWorkbook>;
          baseRevision?: number;
        };
        pushBodies.push({ workbookId: payload.workbook.id, titles: rootTitles(payload.workbook) });
        if (payload.workbook.id === wbA.id && failA) {
          return jsonResponse({ error: 'disk locked permanently' }, 500);
        }
        const revision = (payload.baseRevision ?? 0) + 1;
        return jsonResponse({
          ok: true,
          merged: false,
          revision,
          workbook: { ...payload.workbook, revision },
          deliveredPeers: 0,
        });
      }
      return jsonResponse({ ok: true });
    }) as unknown as typeof fetch;
    try {
      const rootA = getActiveSheet(wbA).rootTopicId;
      useWorkbookStore.getState().updateTopicTitle(rootA, 'A 尚未存檔');
      await useWorkbookStore.getState().flushPendingSave();
      expect(useWorkbookStore.getState()).toMatchObject({
        hasPendingSave: true,
        saveStatus: 'idle',
        diskSynced: false,
      });

      await useWorkbookStore.getState().switchWorkbookTab(wbB.id);
      expect(useWorkbookStore.getState().workbook.id).toBe(wbB.id);
      const rootB = getActiveSheet(wbB).rootTopicId;
      useWorkbookStore.getState().updateTopicTitle(rootB, 'B 儲存成功');

      // Unload/beacon-style flush must attempt every pending workbook, not only the active B.
      await useWorkbookStore.getState().flushPendingSave(true);
      expect(pushBodies.some((item) => item.workbookId === wbB.id && item.titles.includes('B 儲存成功'))).toBe(true);
      expect(useWorkbookStore.getState()).toMatchObject({
        hasPendingSave: true,
        saveStatus: 'idle',
        diskSynced: false,
      });
      expect(rootTitles(useWorkbookStore.getState().openWorkbooks[wbB.id])).toContain('B 儲存成功');
      expect(rootTitles(useWorkbookStore.getState().openWorkbooks[wbA.id])).toContain('A 尚未存檔');
      expect(rootTitles(useWorkbookStore.getState().workbook)).toContain('B 儲存成功');

      failA = false;
      await useWorkbookStore.getState().flushPendingSave(true);
      expect(pushBodies.some((item) => item.workbookId === wbA.id && item.titles.includes('A 尚未存檔'))).toBe(true);
      expect(useWorkbookStore.getState()).toMatchObject({
        hasPendingSave: false,
        saveStatus: 'saved',
        diskSynced: true,
      });
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('times out responses with no headers or only headers, rejects as SNAPSHOT_RESULT_UNKNOWN, and keeps retry keys without IDB fallback', async () => {
    for (const mode of ['no-headers', 'headers-only'] as const) {
      const wb = makeSeedWorkbook(`wb_stall_${mode.replace('-', '_')}`, `停滯 ${mode}`, mode);
      const origFetch = globalThis.fetch;
      const idbOpen = vi.fn(() => {
        throw new Error('IndexedDB must not be used as a fallback');
      });
      vi.stubGlobal('indexedDB', { open: idbOpen });
      let aborted = false;
      let sentKey: string | null = null;
      globalThis.fetch = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        sentKey = new Headers(init?.headers).get('Idempotency-Key');
        init?.signal?.addEventListener('abort', () => {
          aborted = true;
        });
        if (mode === 'no-headers') {
          return new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError'))
            );
          });
        }
        const stalled = new ReadableStream({
          start() {
            // Headers arrive, but the body never finishes and never emits a byte.
          },
        });
        return Promise.resolve(
          new Response(stalled, {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        );
      }) as unknown as typeof fetch;

      try {
        const started = Date.now();
        let caught: unknown;
        try {
          await createWorkbookSnapshot({
            workbook: wb,
            trigger: 'manual',
            label: `停滯操作 ${mode}`,
            timeoutMs: 70,
          });
        } catch (err) {
          caught = err;
        }
        const elapsed = Date.now() - started;
        expect(elapsed).toBeLessThan(1500);
        expect(aborted).toBe(true);
        expect(caught).toBeInstanceOf(HistoryApiError);
        expect(caught).toMatchObject({ code: 'SNAPSHOT_RESULT_UNKNOWN' });
        expect(idbOpen).not.toHaveBeenCalled();
        const rows = milestoneRetries.getSnapshot().filter((row) => row.workbookId === wb.id);
        expect(rows).toHaveLength(1);
        expect(sentKey).toMatch(/^[a-f0-9]{32}$/);
        expect(rows[0]).toMatchObject({
          key: sentKey,
          label: `停滯操作 ${mode}`,
        });
      } finally {
        milestoneRetries.clear(wb.id);
        globalThis.fetch = origFetch;
        vi.unstubAllGlobals();
      }
    }
  });

  it('bounds a stalled IndexedDB open when offline without reporting a fake success', async () => {
    const wb = createBlankWorkbook('IDB 阻塞離線');
    const openMock = vi.fn(() => new Promise<never>(() => {}));
    vi.doMock('idb', () => ({ openDB: openMock }));
    vi.stubGlobal('indexedDB', {});
    vi.stubGlobal('navigator', { onLine: false });
    vi.resetModules();
    try {
      const freshHistory = await import('../store/historyClient');
      const started = Date.now();
      let caught: unknown;
      try {
        await freshHistory.createWorkbookSnapshot({
          workbook: wb,
          trigger: 'manual',
          label: 'IDB 阻塞',
          timeoutMs: 60,
        });
      } catch (err) {
        caught = err;
      }
      const elapsed = Date.now() - started;
      expect(elapsed).toBeLessThan(1500);
      expect(openMock).toHaveBeenCalledTimes(1);
      expect(caught).toBeInstanceOf(Error);
      expect((caught as Error).message).toMatch(/timed out/i);
      expect(freshHistory.milestoneRetries.hasOutstanding()).toBe(false);
      expect(freshHistory.milestoneRetries.getSnapshot()).toEqual([]);
    } finally {
      vi.doUnmock('idb');
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });
});

// W5-4 — reproducible real-browser performance entry for W5-5 (run this same test file via DEV-ISO).
// It mounts the real WorkbookTabBar + WorkspacePane/MindMapCanvas, clicks real tab DOM nodes, and
// measures from the click until the target canvas node is rendered, visible, and selects on mousedown.

const PERF_HARNESS_SOURCE = `
import React from 'react';
import { createRoot } from 'react-dom/client';
import { WorkbookTabBar } from '@src/components/Toolbar/WorkbookTabBar';
import { WorkspacePane } from '@src/components/Split/WorkspacePane';
import { BUILTIN_THEMES } from '@src/core/themes';
import { useWorkbookStore } from '@src/store/useWorkbookStore';
import { createBlankWorkbook, addChildTopic, getActiveSheet } from '@src/core/treeOps';
import { computeWorkbookContentHash, countWorkbookTopics } from '@src/core/versionHistory';

const theme = BUILTIN_THEMES[0];
const IMAGE_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lQnH3wAAAABJRU5ErkJggg==';

function makeLargeWorkbook(id, name, accent) {
  const wb = createBlankWorkbook(name);
  wb.id = id;
  const sheet = getActiveSheet(wb);
  const root = sheet.rootTopicId;
  sheet.topics[root].title = accent + '｜目標畫布｜' + name;
  sheet.topics[root].image = {
    dataUrl: IMAGE_DATA_URL,
    width: 24,
    height: 24,
    naturalWidth: 1,
    naturalHeight: 1,
    mimeType: 'image/png',
    name: name + '-icon.png',
  };
  const markers = [];
  for (let m = 0; m < 2; m++) {
    const markerId = addChildTopic(sheet, root, { title: accent + ' 畫布標記 ' + m + ' ' + name });
    if (markerId) markers.push(markerId);
  }
  for (let branch = 0; branch < 12; branch++) {
    const branchId = addChildTopic(sheet, root, { title: accent + ' 大型分支 ' + branch + ' 中文主題' });
    if (!branchId) continue;
    if (sheet.topics[branchId]) {
      sheet.topics[branchId].link = {
        url: 'https://example.invalid/w5/' + id + '/' + branch,
        mediaType: 'webpage',
        status: 'ready',
        fetchedTitle: accent + ' 合成網址 ' + branch,
        displayModeOverride: 'title-only',
        fetchedAt: Date.now(),
      };
    }
    for (let leaf = 0; leaf < 12; leaf++) {
      addChildTopic(sheet, branchId, {
        title: accent + ' 節點 ' + branch + '-' + leaf + ' 含中文與圖片內容',
        note: '合成內容 ' + branch + '-' + leaf,
        labels: ['w5-perf', 'branch-' + branch],
        createdAt: Date.now() + branch * 100 + leaf,
      });
    }
  }
  return { wb: wb, rootId: root, markerIds: markers };
}

const reopenRaw = localStorage.getItem('__w54_perf_reopen');
const reopen = reopenRaw ? JSON.parse(reopenRaw) : null;
let workbooks = [];
const roots = {};
const markers = {};
if (reopen) {
  const restored = reopen.workbook;
  workbooks = [restored];
  const sheet = getActiveSheet(restored);
  roots[restored.id] = sheet.rootTopicId;
  markers[restored.id] = [];
} else {
  for (let i = 0; i < 5; i++) {
    const accent = 'W54-' + (i + 1);
    const name = '合成大型工作簿 ' + (i + 1) + ' 中文';
    const made = makeLargeWorkbook('perf_wb_' + (i + 1), name, accent);
    workbooks.push(made.wb);
    roots[made.wb.id] = made.rootId;
    markers[made.wb.id] = made.markerIds;
  }
}
const initialOpen = reopen ? [workbooks[0].id] : workbooks.slice(0, 2).map((wb) => wb.id);
const openWorkbooks = {};
const syncedBaseWorkbooks = {};
for (const wb of workbooks) {
  if (!initialOpen.includes(wb.id)) continue;
  openWorkbooks[wb.id] = wb;
  syncedBaseWorkbooks[wb.id] = structuredClone(wb);
}
useWorkbookStore.setState({
  workbook: workbooks[0],
  openWorkbookIds: initialOpen,
  openWorkbooks: openWorkbooks,
  syncedBaseWorkbooks: syncedBaseWorkbooks,
  workbookList: [],
  workbookRuntimes: {},
  splitMode: 'off',
  activePane: 'left',
  leftWorkbookId: workbooks[0].id,
  rightWorkbookId: null,
  selectedTopicId: roots[workbooks[0].id],
  selectedTopicIds: [roots[workbooks[0].id]],
  editingTopicId: null,
  collabClientId: 'perf-client',
  collabStatus: { connected: false, connectedClients: 0, sameWorkbookPeers: 0 },
  past: [],
  future: [],
  measuredSizes: {},
  measureEpoch: 0,
  saveStatus: 'saved',
  hasPendingSave: false,
  diskSynced: true,
  diskWorkbooksDir: '/tmp/perf',
  toastMessage: null,
  historySeq: 0,
  viewMode: 'canvas',
  zenMode: false,
  focusedTopicId: null,
});

function PerfHarness() {
  const workbook = useWorkbookStore((s) => s.workbook);
  const splitMode = useWorkbookStore((s) => s.splitMode);
  const activePane = useWorkbookStore((s) => s.activePane);
  const leftWorkbookId = useWorkbookStore((s) => s.leftWorkbookId);
  const rightWorkbookId = useWorkbookStore((s) => s.rightWorkbookId);
  const openWorkbooksState = useWorkbookStore((s) => s.openWorkbooks);
  const leftWorkbook = splitMode === 'workbook' ? (openWorkbooksState[leftWorkbookId] || workbook) : workbook;
  const rightWorkbook = splitMode === 'workbook' ? (openWorkbooksState[rightWorkbookId] || null) : null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: '100vw', height: '100vh', overflow: 'hidden' }}>
      <WorkbookTabBar theme={theme} />
      <div style={{ display: 'flex', flex: 1, minHeight: 0, minWidth: 0, overflow: 'hidden' }}>
        <div style={{ display: 'flex', flex: 1, minWidth: 0, minHeight: 0, height: '100%', overflow: 'hidden' }}>
          <WorkspacePane
            pane="left"
            workbook={leftWorkbook}
            isActivePane={splitMode !== 'workbook' || activePane === 'left'}
            splitMode={splitMode}
            onActivate={() => {}}
            onCloseSplit={() => {}}
          />
        </div>
        {splitMode === 'workbook' && rightWorkbook && (
          <div style={{ display: 'flex', flex: 1, minWidth: 0, minHeight: 0, height: '100%', overflow: 'hidden' }}>
            <WorkspacePane
              pane="right"
              workbook={rightWorkbook}
              isActivePane={activePane === 'right'}
              splitMode={splitMode}
              onActivate={() => {}}
              onCloseSplit={() => {}}
            />
          </div>
        )}
      </div>
    </div>
  );
}

window.__perf = {
  store: useWorkbookStore,
  workbooks: workbooks,
  roots: roots,
  markers: markers,
  reopen: Boolean(reopen),
  snapshotMeta: (wbId) => {
    const st = useWorkbookStore.getState();
    const wb = st.openWorkbooks[wbId] || st.workbook;
    const sheet = getActiveSheet(wb);
    return {
      id: wb.id,
      name: wb.name,
      nodeCount: countWorkbookTopics(wb),
      contentHash: computeWorkbookContentHash(wb),
      revision: wb.revision || 0,
      rootTitle: sheet.topics[sheet.rootTopicId].title,
      updatedAt: wb.updatedAt,
    };
  },
  openAll: () => {
    const ids = workbooks.map((wb) => wb.id);
    const nextOpen = {};
    const nextSynced = {};
    for (const wb of workbooks) {
      nextOpen[wb.id] = wb;
      nextSynced[wb.id] = structuredClone(wb);
    }
    useWorkbookStore.setState({
      openWorkbookIds: ids,
      openWorkbooks: nextOpen,
      syncedBaseWorkbooks: nextSynced,
    });
    return ids;
  },
};

window.__perfHelpers = {
  waitFor: async function (predicate, timeoutMs) {
    const deadline = performance.now() + (timeoutMs || 5000);
    while (performance.now() < deadline) {
      if (predicate()) return true;
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    return Boolean(predicate());
  },
  measureSwitch: async function (targetId) {
    const start = performance.now();
    const stateBefore = window.__perf.store.getState();
    const targetWb = stateBefore.openWorkbooks[targetId];
    if (!targetWb) return { ok: false, targetId: targetId, elapsedMs: performance.now() - start, failure: 'target workbook not open' };
    const tab = document.querySelector('[data-workbook-tab="' + targetId + '"]');
    if (!tab) return { ok: false, targetId: targetId, elapsedMs: performance.now() - start, failure: 'tab missing' };
    tab.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, button: 0 }));
    const deadline = start + 2500;
    return await new Promise((resolve) => {
      const fail = (reason) => resolve({ ok: false, targetId: targetId, elapsedMs: performance.now() - start, failure: reason });
      const poll = () => {
        try {
          const st = window.__perf.store.getState();
          if (st.workbook.id !== targetId || st.activePane !== 'left') {
            if (performance.now() >= deadline) return fail('active workbook/pane mismatch: ' + st.workbook.id + '/' + st.activePane);
            return requestAnimationFrame(poll);
          }
          const pane = document.querySelector('[data-workspace-pane="left"][data-active-pane="left"]');
          const canvas = pane && pane.querySelector('[data-canvas-pane="left"]');
          if (!canvas) {
            if (performance.now() >= deadline) return fail('active target canvas missing');
            return requestAnimationFrame(poll);
          }
          const canvasRect = canvas.getBoundingClientRect();
          if (canvasRect.width <= 0 || canvasRect.height <= 0) {
            if (performance.now() >= deadline) return fail('active target canvas has zero size: ' + canvasRect.width + 'x' + canvasRect.height);
            return requestAnimationFrame(poll);
          }
          const rootId = window.__perf.roots[targetId];
          let rootNode = canvas.querySelector('[data-topic-node-id="' + rootId + '"]');
          if (!rootNode || !(rootNode.textContent || '').includes('目標畫布') || !(rootNode.textContent || '').includes(targetWb.name)) {
            if (performance.now() >= deadline) return fail('target root canvas title/content missing');
            return requestAnimationFrame(poll);
          }
          let rootRect = rootNode.getBoundingClientRect();
          const rootVisible = rootRect.width > 0 && rootRect.height > 0 &&
            rootRect.right > canvasRect.left && rootRect.left < canvasRect.right &&
            rootRect.bottom > canvasRect.top && rootRect.top < canvasRect.bottom;
          if (!rootVisible) {
            if (performance.now() >= deadline) {
              return fail('target root node not visible inside canvas; canvasRect=' + JSON.stringify([Math.round(canvasRect.left), Math.round(canvasRect.top), Math.round(canvasRect.width), Math.round(canvasRect.height)]) + ' rootRect=' + JSON.stringify([Math.round(rootRect.left), Math.round(rootRect.top), Math.round(rootRect.width), Math.round(rootRect.height)]));
            }
            return requestAnimationFrame(poll);
          }
          // Pick any visible, unselected topic node that belongs to the target workbook and click
          // it through the real DOM event handler; this proves the target canvas is interactive.
          const targetSheet = targetWb.sheets.find((s) => s.id === targetWb.activeSheetId) || targetWb.sheets[0];
          const targetTopics = targetSheet.topics;
          const domNodes = canvas.querySelectorAll('[data-topic-node-id]');
          let chosen = null;
          let node = null;
          for (let i = 0; i < domNodes.length; i++) {
            const el = domNodes[i];
            const id = el.getAttribute('data-topic-node-id');
            if (!id || !targetTopics[id] || id === st.selectedTopicId) continue;
            const r = el.getBoundingClientRect();
            const visible = r.width > 0 && r.height > 0 &&
              r.right > canvasRect.left && r.left < canvasRect.right &&
              r.bottom > canvasRect.top && r.top < canvasRect.bottom;
            if (!visible) continue;
            chosen = id;
            node = el;
            break;
          }
          if (!chosen || !node) {
            if (performance.now() >= deadline) return fail('no visible unselected target canvas node; selected=' + st.selectedTopicId + ' domNodes=' + domNodes.length);
            return requestAnimationFrame(poll);
          }
          const clickable = node.querySelector('[draggable]') || node.firstElementChild || node;
          const rect = node.getBoundingClientRect();
          const opts = {
            bubbles: true,
            cancelable: true,
            view: window,
            button: 0,
            buttons: 1,
            clientX: rect.left + rect.width / 2,
            clientY: rect.top + rect.height / 2,
          };
          clickable.dispatchEvent(new MouseEvent('mousedown', opts));
          clickable.dispatchEvent(new MouseEvent('mouseup', opts));
          clickable.dispatchEvent(new MouseEvent('click', opts));
          const after = window.__perf.store.getState();
          if (after.selectedTopicId !== chosen) {
            if (performance.now() >= deadline) return fail('node mousedown did not select target topic');
            return requestAnimationFrame(poll);
          }
          resolve({ ok: true, targetId: targetId, elapsedMs: performance.now() - start, selectedId: chosen });
        } catch (err) {
          fail('exception: ' + String((err && err.message) || err));
        }
      };
      requestAnimationFrame(poll);
    });
  },
  runSwitches: async function (ids, count) {
    const samplesMs = [];
    const failures = [];
    let currentId = window.__perf.store.getState().workbook.id;
    let currentIndex = ids.indexOf(currentId);
    if (currentIndex < 0) currentIndex = 0;
    for (let i = 0; i < count; i++) {
      const targetId = ids[(currentIndex + 1) % ids.length];
      const res = await window.__perfHelpers.measureSwitch(targetId);
      samplesMs.push(res.elapsedMs);
      if (!res.ok) failures.push({ index: i, targetId: targetId, elapsedMs: res.elapsedMs, failure: res.failure });
      const nowId = window.__perf.store.getState().workbook.id;
      const nowIndex = ids.indexOf(nowId);
      if (nowIndex >= 0) currentIndex = nowIndex;
    }
    return { requested: count, samplesMs: samplesMs, failures: failures };
  },
  addNodesViaCanvas: async function (count) {
    const beforeCount = countWorkbookTopics(window.__perf.store.getState().workbook);
    const latenciesMs = [];
    const failures = [];
    const editorSelector = 'textarea[data-topic-edit-id]';
    for (let i = 0; i < count; i++) {
      const st0 = window.__perf.store.getState();
      if (st0.editingTopicId) {
        const editEl = document.querySelector(editorSelector);
        if (editEl) {
          editEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        }
        const stopped = await window.__perfHelpers.waitFor(
          () => !window.__perf.store.getState().editingTopicId && !document.querySelector('[data-topic-edit-id]'),
          1000
        );
        if (!stopped) {
          failures.push({ index: i, failure: 'could not exit previous edit mode' });
          continue;
        }
      }
      const before = countWorkbookTopics(window.__perf.store.getState().workbook);
      const start = performance.now();
      const key = i === 0 ? 'Tab' : 'Enter';
      window.dispatchEvent(new KeyboardEvent('keydown', { key: key, bubbles: true, cancelable: true }));
      const outcome = await new Promise((resolve) => {
        const deadline = performance.now() + 2500;
        const poll = () => {
          try {
            const st = window.__perf.store.getState();
            const sheet = getActiveSheet(st.workbook);
            const after = Object.keys(sheet.topics).length;
            if (after === before + 1) {
              const newId = st.selectedTopicId;
              const pane = document.querySelector('[data-workspace-pane="left"][data-active-pane="left"]');
              const canvas = pane && pane.querySelector('[data-canvas-pane="left"]');
              const newNode = newId && canvas && canvas.querySelector('[data-topic-node-id="' + newId + '"]');
              const newEditor = newId && canvas && canvas.querySelector('textarea[data-topic-edit-id="' + newId + '"]');
              const rect = newNode && newNode.getBoundingClientRect();
              if (newNode && newEditor && rect && rect.width > 0 && rect.height > 0) {
                resolve({ ok: true, elapsedMs: performance.now() - start, newId: newId, nodeCount: after });
                return;
              }
            }
          } catch (err) {
            resolve({ ok: false, elapsedMs: performance.now() - start, failure: 'exception: ' + String((err && err.message) || err) });
            return;
          }
          if (performance.now() >= deadline) {
            const st = window.__perf.store.getState();
            resolve({ ok: false, elapsedMs: performance.now() - start, failure: 'timeout waiting for added node/editor; selected=' + st.selectedTopicId + ' editing=' + st.editingTopicId });
            return;
          }
          requestAnimationFrame(poll);
        };
        requestAnimationFrame(poll);
      });
      latenciesMs.push(outcome.elapsedMs);
      if (!outcome.ok) failures.push({ index: i, elapsedMs: outcome.elapsedMs, failure: outcome.failure });
    }
    const stEnd = window.__perf.store.getState();
    const sheetEnd = getActiveSheet(stEnd.workbook);
    const lastAddedId = stEnd.selectedTopicId;
    return {
      requested: count,
      added: countWorkbookTopics(stEnd.workbook) - beforeCount,
      nodeCountBefore: beforeCount,
      nodeCountAfter: countWorkbookTopics(stEnd.workbook),
      lastAddedId: lastAddedId,
      lastAddedTitle: lastAddedId && sheetEnd.topics[lastAddedId] ? sheetEnd.topics[lastAddedId].title : null,
      latenciesMs: latenciesMs,
      failures: failures,
    };
  },
};

createRoot(document.getElementById('root')).render(<PerfHarness />);
window.__perfReady = true;
`;

const PERF_CSS = `
* { box-sizing: border-box; }
html, body, #root { width: 100%; height: 100%; margin: 0; }
.flex { display: flex; } .flex-col { flex-direction: column; } .flex-1 { flex: 1 1 0%; }
.h-full { height: 100%; } .w-full { width: 100%; } .min-h-0 { min-height: 0; } .min-w-0 { min-width: 0; }
.relative { position: relative; } .absolute { position: absolute; } .left-0 { left: 0; } .top-0 { top: 0; }
.w-max { width: max-content; } .whitespace-pre-wrap { white-space: pre-wrap; } .break-words { overflow-wrap: break-word; }
.overflow-hidden { overflow: hidden; } .overflow-x-auto { overflow-x: auto; } .shrink-0 { flex-shrink: 0; }
.items-center { align-items: center; } .justify-between { justify-content: space-between; } .gap-2 { gap: 8px; }
.select-none { user-select: none; } .z-30 { z-index: 30; } .z-20 { z-index: 20; } .z-10 { z-index: 10; }
.h-9 { height: 36px; } .h-7 { height: 28px; } .w-0\\.5 { width: 2px; } .text-xs { font-size: 12px; }
.font-semibold { font-weight: 600; } .cursor-pointer { cursor: pointer; } .rounded-lg { border-radius: 8px; }
.border-b { border-bottom: 1px solid #cbd5e1; } .bg-slate-100 { background: #f1f5f9; } .text-slate-700 { color: #334155; }
.px-2\\.5 { padding-left: 10px; padding-right: 10px; } .gap-1 { gap: 4px; } .gap-1\\.5 { gap: 6px; }
[data-workspace-pane] {
  display: flex; flex-direction: column; flex: 1 1 0%; width: 100%; height: 100%;
  min-height: 0; min-width: 0; position: relative; overflow: hidden;
}
[data-workspace-pane] > div.relative {
  display: flex; flex-direction: column; flex: 1 1 0%; min-height: 0; position: relative; overflow: hidden;
}
[data-canvas-pane] { position: relative; width: 100%; height: 100%; overflow: hidden; }
[data-workbook-tabbar] {
  display: flex; align-items: center; height: 36px; flex-shrink: 0; gap: 8px; padding: 0 10px;
  overflow: hidden; border-bottom: 1px solid #cbd5e1; background: #f1f5f9; color: #334155; font-size: 12px;
}
[data-workbook-tabbar] > div { display: flex; align-items: center; gap: 4px; overflow-x: auto; }
[data-workbook-tab] {
  display: inline-flex; align-items: center; gap: 4px; height: 28px; padding: 0 8px;
  white-space: nowrap; cursor: pointer; border: 1px solid #cbd5e1; border-radius: 8px; background: #fff;
}
`;

const PERF_INLINE_SCRIPT = `
window.__perfInFlight = 0;
window.__perfInFlightMax = 0;
window.__perfPushLog = [];
window.__perfErrors = [];
window.__perfPersistPush = false;
window.addEventListener('unhandledrejection', function (e) {
  window.__perfErrors.push('unhandledrejection: ' + String((e.reason && e.reason.message) || e.reason));
});
window.addEventListener('error', function (e) {
  window.__perfErrors.push('error: ' + e.message);
});
const realFetch = window.fetch.bind(window);
window.fetch = async function (input, init) {
  const url = typeof input === 'string' ? input : ((input && input.url) || '');
  const method = String((init && init.method) || 'GET').toUpperCase();
  if (!url.startsWith('/api/')) return realFetch(input, init);
  window.__perfInFlight++;
  if (window.__perfInFlight > window.__perfInFlightMax) window.__perfInFlightMax = window.__perfInFlight;
  const headers = { 'Content-Type': 'application/json' };
  try {
    if (url === '/api/bridge/push' && method === 'POST') {
      const payload = JSON.parse((init && init.body) || '{}');
      const revision = (payload.baseRevision || 0) + 1;
      const returned = Object.assign({}, payload.workbook, { revision: revision });
      const activeTopics = Object.keys((returned.sheets[0] || {}).topics || {}).length;
      window.__perfPushLog.push({
        workbookId: payload.workbook.id,
        revision: revision,
        firstSheetTopicCount: activeTopics,
        bodyLength: String((init && init.body) || '').length,
      });
      if (window.__perfPersistPush) {
        localStorage.setItem('__w54_perf_persist', JSON.stringify({
          workbook: returned,
          revision: revision,
          pushedAt: Date.now(),
        }));
      }
      return new Response(JSON.stringify({
        ok: true, merged: false, revision: revision, workbook: returned, deliveredPeers: 0,
      }), { status: 200, headers: headers });
    }
    if (url.startsWith('/api/history/')) {
      if (method === 'GET') {
        return new Response(JSON.stringify({ dir: '/tmp/perf-history', snapshots: [] }), { status: 200, headers: headers });
      }
      if (method === 'POST') {
        const payload = JSON.parse((init && init.body) || '{}');
        const meta = {
          id: 'snap_perf_' + Date.now(), workbookId: payload.workbook.id,
          workbookName: payload.workbook.name, createdAt: Date.now(),
          trigger: payload.trigger || 'manual', label: payload.label || 'perf',
          pinned: Boolean(payload.pinned), sheetCount: payload.workbook.sheets.length,
          topicCount: Object.keys(payload.workbook.sheets[0].topics).length,
          linkCount: 0, sizeBytes: String((init && init.body) || '').length, contentHash: 'perf',
        };
        return new Response(JSON.stringify({
          ok: true, skipped: false, meta: meta, snapshots: [meta], dir: '/tmp/perf-history',
        }), { status: 200, headers: headers });
      }
    }
    if (url.startsWith('/api/workbooks')) {
      if (method === 'GET') {
        return new Response(JSON.stringify({ dir: '/tmp/perf-workbooks', summaries: [] }), { status: 200, headers: headers });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: headers });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: headers });
  } finally {
    window.__perfInFlight--;
  }
};
`;

describe('W5-4 — browser performance measurement (reproducible entry for W5-5)', () => {
  const tempDirs: string[] = [];
  const children: ChildProcess[] = [];
  const servers: http.Server[] = [];

  afterEach(async () => {
    for (const child of children.splice(0)) {
      if (child.pid && child.exitCode === null) killBrowser(child);
    }
    for (const server of servers.splice(0)) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  });

  async function openPerfHarness(): Promise<Cdp> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jotbrink-w54-perf-'));
    tempDirs.push(dir);
    const entry = path.join(dir, 'perfHarness.tsx');
    fs.writeFileSync(entry, PERF_HARNESS_SOURCE, 'utf-8');
    const bundle = path.join(dir, 'perfHarness.js');
    await esbuild.build({
      entryPoints: [entry],
      bundle: true,
      outfile: bundle,
      format: 'iife',
      platform: 'browser',
      jsx: 'automatic',
      alias: { '@src': path.resolve(process.cwd(), 'src') },
      nodePaths: [path.resolve(process.cwd(), 'node_modules')],
      define: { 'process.env.NODE_ENV': '"production"' },
      logLevel: 'silent',
    });
    const html =
      '<!doctype html><html><head><meta charset="utf-8"><style>' +
      PERF_CSS +
      '</style><script>' +
      PERF_INLINE_SCRIPT +
      '</script></head><body><div id="root"></div><script src="/perfHarness.js"></script></body></html>';
    fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf-8');

    const server = http.createServer((req, res) => {
      const file = (req.url || '/').split('?')[0];
      if (file === '/' || file === '/index.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(fs.readFileSync(path.join(dir, 'index.html')));
        return;
      }
      if (file === '/perfHarness.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
        res.end(fs.readFileSync(bundle));
        return;
      }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('not found');
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Could not allocate loopback port for perf harness');
    const origin = 'http://127.0.0.1:' + address.port;

    const profile = path.join(dir, 'chrome-profile');
    const child = spawn(
      findChrome(),
      [
        '--headless=new',
        '--disable-gpu',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        '--window-size=1440,900',
        '--remote-debugging-port=0',
        '--user-data-dir=' + profile,
        origin + '/',
      ],
      {
        stdio: 'ignore',
        detached: process.platform !== 'win32',
        env: process.platform === 'win32' ? { ...process.env, USERPROFILE: os.userInfo().homedir } : process.env,
      }
    );
    children.push(child);

    const portFile = path.join(profile, 'DevToolsActivePort');
    let port = 0;
    for (let i = 0; i < 200 && !port; i++) {
      if (fs.existsSync(portFile)) {
        port = Number(fs.readFileSync(portFile, 'utf-8').split('\n')[0].trim()) || 0;
      }
      if (!port) await sleep(100);
    }
    if (!port) throw new Error('Headless browser did not expose DevToolsActivePort');

    let pageUrl = '';
    for (let i = 0; i < 100 && !pageUrl; i++) {
      try {
        const res = await fetch('http://127.0.0.1:' + port + '/json/list');
        const targets = (await res.json()) as Array<{ type: string; url: string; webSocketDebuggerUrl: string }>;
        pageUrl = targets.find((target) => target.type === 'page' && target.url.startsWith(origin))?.webSocketDebuggerUrl ?? '';
      } catch {
        // browser still starting
      }
      if (!pageUrl) await sleep(100);
    }
    if (!pageUrl) throw new Error('Headless browser page target not found');
    const cdp = await Cdp.connect(pageUrl);
    await cdp.send('Runtime.enable');
    await waitForPage(
      cdp,
      "window.__perfReady === true && !!window.__perf && !!document.querySelector('[data-workbook-tab]') && !!document.querySelector('[data-workspace-pane=\\\"left\\\"][data-active-pane=\\\"left\\\"]') && !!document.querySelector('[data-canvas-pane=\\\"left\\\"] [data-topic-node-id]')"
    );
    return cdp;
  }

  async function waitForPage(cdp: Cdp, condition: string, timeoutMs = 10000): Promise<void> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (await cdp.evaluate<boolean>('Boolean(' + condition + ')')) return;
      await sleep(50);
    }
    throw new Error('Timed out waiting for: ' + condition);
  }

  const round3 = (n: number) => Number(n.toFixed(3));
  const p95From30 = (samples: number[]) => [...samples].sort((a, b) => a - b)[28];

  it('measures real canvas tab switches (2 and 5 large workbooks x 30), 100 canvas node additions, and browser reopen', async () => {
    const cdp = await openPerfHarness();
    try {
      const baseMeta = await cdp.evaluate<{
        ids: string[];
        nodes: number;
        hasChinese: boolean;
        hasImage: boolean;
        hasLink: boolean;
      }>(`(() => {
        const ids = window.__perf.workbooks.map((wb) => wb.id);
        const wb = window.__perf.workbooks[0];
        const sheet = wb.sheets.find((s) => s.id === wb.activeSheetId) || wb.sheets[0];
        const topics = Object.values(sheet.topics);
        return {
          ids: ids,
          nodes: topics.length,
          hasChinese: topics.some((t) => /[\\u4e00-\\u9fff]/.test(t.title || '')) && /[\\u4e00-\\u9fff]/.test(wb.name),
          hasImage: topics.some((t) => Boolean(t.image && t.image.dataUrl && t.image.dataUrl.startsWith('data:image/png;base64,'))),
          hasLink: topics.some((t) => Boolean(t.link && t.link.url && t.link.status === 'ready')),
        };
      })()`);
      expect(baseMeta.ids).toEqual(['perf_wb_1', 'perf_wb_2', 'perf_wb_3', 'perf_wb_4', 'perf_wb_5']);
      expect(baseMeta.nodes).toBeGreaterThan(150);
      expect(baseMeta.hasChinese).toBe(true);
      expect(baseMeta.hasImage).toBe(true);
      expect(baseMeta.hasLink).toBe(true);

      // Strategy 1: two open large workbooks, 30 real DOM tab clicks.
      const twoRaw = await cdp.evaluate<{ requested: number; samplesMs: number[]; failures: Array<Record<string, unknown>> }>(
        'window.__perfHelpers.runSwitches(["perf_wb_1", "perf_wb_2"], 30)'
      );
      const twoSamples = twoRaw.samplesMs.map(round3);
      const twoP95 = p95From30(twoSamples);

      // Strategy 2: open all five large workbooks, 30 real DOM tab clicks.
      const fiveIds = await cdp.evaluate<string[]>('window.__perf.openAll()');
      await waitForPage(cdp, "document.querySelectorAll('[data-workbook-tab]').length === 5");
      const fiveRaw = await cdp.evaluate<{ requested: number; samplesMs: number[]; failures: Array<Record<string, unknown>> }>(
        'window.__perfHelpers.runSwitches(' + JSON.stringify(fiveIds) + ', 30)'
      );
      const fiveSamples = fiveRaw.samplesMs.map(round3);
      const fiveP95 = p95From30(fiveSamples);

      // 100 sequential node additions via real canvas keyboard handlers (Tab creates the first child; then Escape + Enter adds siblings under the same root).
      const addRaw = await cdp.evaluate<{
        requested: number;
        added: number;
        nodeCountBefore: number;
        nodeCountAfter: number;
        lastAddedId: string | null;
        lastAddedTitle: string | null;
        latenciesMs: number[];
        failures: Array<Record<string, unknown>>;
      }>('window.__perfHelpers.addNodesViaCanvas(100)');
      const addLatencies = addRaw.latenciesMs.map(round3);

      // Persist the latest push and wait for autosave to drain with zero pending/in-flight requests.
      await cdp.evaluate('window.__perfPersistPush = true; true');
      await waitForPage(
        cdp,
        "(() => { const st = window.__perf.store.getState(); return !st.hasPendingSave && st.saveStatus === 'saved' && window.__perfInFlight === 0 && !!localStorage.getItem('__w54_perf_persist'); })()",
        10000
      );
      const persisted = await cdp.evaluate<{
        revision: number;
        nodeCount: number;
        workbookId: string;
        currentRevision: number;
        currentContentHash: string;
        currentNodeCount: number;
        currentUpdatedAt: number;
        inFlight: number;
        hasPendingSave: boolean;
        saveStatus: string;
        pushLog: Array<{ workbookId: string; revision: number; firstSheetTopicCount: number; bodyLength: number }>;
        openIds: string[];
      }>(`(() => {
        const raw = JSON.parse(localStorage.getItem('__w54_perf_persist'));
        const wb = raw.workbook;
        const sheet = wb.sheets.find((s) => s.id === wb.activeSheetId) || wb.sheets[0];
        const st = window.__perf.store.getState();
        const current = st.workbook;
        const currentMeta = window.__perf.snapshotMeta(current.id);
        return {
          revision: raw.revision,
          nodeCount: Object.keys(sheet.topics).length,
          workbookId: current.id,
          currentRevision: current.revision || 0,
          currentContentHash: currentMeta.contentHash,
          currentNodeCount: currentMeta.nodeCount,
          currentUpdatedAt: current.updatedAt,
          inFlight: window.__perfInFlight,
          hasPendingSave: st.hasPendingSave,
          saveStatus: st.saveStatus,
          pushLog: window.__perfPushLog,
          openIds: st.openWorkbookIds,
        };
      })()`);
      // Compute the persisted content hash inside the page using the same canonical hash as recovery checks.
      const persistedHash = await cdp.evaluate<string>(`(() => {
        const raw = JSON.parse(localStorage.getItem('__w54_perf_persist'));
        const wb = raw.workbook;
        const canonical = JSON.stringify({
          name: wb.name, activeSheetId: wb.activeSheetId, linkSettings: wb.linkSettings, sheets: wb.sheets,
        });
        let hash = 2166136261;
        for (let i = 0; i < canonical.length; i++) {
          hash ^= canonical.charCodeAt(i);
          hash = Math.imul(hash, 16777619);
        }
        return 'fnv1a_' + (hash >>> 0).toString(16).padStart(8, '0') + '_' + canonical.length;
      })()`);
      expect(persistedHash).toBe(persisted.currentContentHash);
      const pageErrorsBeforeReopen = await cdp.evaluate<string[]>('window.__perfErrors.slice()');
      const unhandledBeforeReopen = pageErrorsBeforeReopen.filter(
        (message) => !message.includes('ResizeObserver loop')
      );
      const resizeObserverWarningsBeforeReopen = pageErrorsBeforeReopen.filter((message) =>
        message.includes('ResizeObserver loop')
      );

      const latestPush = persisted.pushLog[persisted.pushLog.length - 1] ?? null;
      const latestVersion = {
        persistedRevision: persisted.revision,
        currentRevision: persisted.currentRevision,
        lastPush: latestPush,
        contentHash: persisted.currentContentHash,
        lastAddedId: addRaw.lastAddedId,
        lastAddedTitle: addRaw.lastAddedTitle,
        updatedAt: persisted.currentUpdatedAt,
      };

      const summaryPrefix = '[W5-4 PERF SUMMARY] ';
      const summaryBase = {
        platform: process.platform,
        browser: findChrome(),
        reactBuild: 'production',
        viewport: '1440x900',
        workload: {
          workbookCount: 5,
          baseNodesPerWorkbook: baseMeta.nodes,
          hasChinese: baseMeta.hasChinese,
          hasImage: baseMeta.hasImage,
          hasLink: baseMeta.hasLink,
        },
        p95Method: 'sort ascending, take 29th sample (index 28) of 30; threshold <300 ms',
        strategies: {
          twoWorkbooks: {
            switchCount: twoRaw.requested,
            samplesMs: twoSamples,
            sortedMs: [...twoSamples].sort((a, b) => a - b),
            p95Ms: twoP95,
            maxMs: Math.max(...twoSamples),
            failures: twoRaw.failures,
          },
          fiveWorkbooks: {
            switchCount: fiveRaw.requested,
            samplesMs: fiveSamples,
            sortedMs: [...fiveSamples].sort((a, b) => a - b),
            p95Ms: fiveP95,
            maxMs: Math.max(...fiveSamples),
            failures: fiveRaw.failures,
          },
        },
        addNodes: {
          ...addRaw,
          latenciesMs: addLatencies,
          p95Ms: [...addLatencies].sort((a, b) => a - b)[Math.ceil(addLatencies.length * 0.95) - 1] ?? null,
          maxMs: addLatencies.length ? Math.max(...addLatencies) : null,
          latestVersion,
          persistedNodeCount: persisted.nodeCount,
          outstandingRequestsBeforeReopen: persisted.inFlight,
          inFlightMax: await cdp.evaluate<number>('window.__perfInFlightMax'),
          pushCount: persisted.pushLog.length,
        },
      };

      // Reopen the browser page with the last pushed payload and verify persisted content is restored.
      await cdp.evaluate(`(() => {
        const raw = localStorage.getItem('__w54_perf_persist');
        localStorage.setItem('__w54_perf_reopen', JSON.stringify({
          workbook: JSON.parse(raw).workbook,
          revision: JSON.parse(raw).revision,
          lastAddedId: ${JSON.stringify(addRaw.lastAddedId)},
        }));
        return true;
      })()`);
      await cdp.send('Page.enable');
      await cdp.send('Page.reload', { ignoreCache: true });
      let reopenedReady = false;
      for (let i = 0; i < 200; i++) {
        try {
          reopenedReady = await cdp.evaluate<boolean>(
            "window.__perfReady === true && !!window.__perf && window.__perf.reopen === true && !!document.querySelector('[data-canvas-pane=\\\"left\\\"] [data-topic-node-id]')"
          );
        } catch {
          reopenedReady = false;
        }
        if (reopenedReady) break;
        await sleep(50);
      }
      expect(reopenedReady).toBe(true);
      await waitForPage(
        cdp,
        "!!document.querySelector('[data-workspace-pane=\\\"left\\\"][data-active-pane=\\\"left\\\"] [data-canvas-pane=\\\"left\\\"]')"
      );
      const reopened = await cdp.evaluate<{
        id: string;
        name: string;
        nodeCount: number;
        contentHash: string;
        revision: number;
        rootTitle: string;
        updatedAt: number;
        inFlight: number;
        lastAddedPresent: boolean;
        lastAddedTitle: string | null;
        domRootPresent: boolean;
        unhandledErrors: string[];
      }>(`(() => {
        const st = window.__perf.store.getState();
        const wb = st.workbook;
        const meta = window.__perf.snapshotMeta(wb.id);
        const sheet = wb.sheets.find((s) => s.id === wb.activeSheetId) || wb.sheets[0];
        const lastId = ${JSON.stringify(addRaw.lastAddedId)};
        const rootNode = document.querySelector('[data-canvas-pane="left"] [data-topic-node-id="' + sheet.rootTopicId + '"]');
        return {
          ...meta,
          inFlight: window.__perfInFlight,
          lastAddedPresent: Boolean(lastId && sheet.topics[lastId]),
          lastAddedTitle: lastId && sheet.topics[lastId] ? sheet.topics[lastId].title : null,
          domRootPresent: Boolean(rootNode && (rootNode.textContent || '').includes('目標畫布')),
          unhandledErrors: window.__perfErrors.slice(),
        };
      })()`);

      const summary = {
        ...summaryBase,
        reopen: {
          id: reopened.id,
          nodeCount: reopened.nodeCount,
          contentHash: reopened.contentHash,
          revision: reopened.revision,
          rootTitle: reopened.rootTitle,
          lastAddedPresent: reopened.lastAddedPresent,
          lastAddedTitle: reopened.lastAddedTitle,
          domRootPresent: reopened.domRootPresent,
          outstandingRequests: reopened.inFlight,
          unhandledErrors: reopened.unhandledErrors,
        },
        pageErrorsBeforeReopen: pageErrorsBeforeReopen,
        unhandledExceptionsBeforeReopen: unhandledBeforeReopen,
        resizeObserverWarningsBeforeReopen: resizeObserverWarningsBeforeReopen,
      };
      const summaryLine = summaryPrefix + JSON.stringify(summary);
      console.log(summaryLine);
      // Also write directly to the process stream so DEV-ISO's default Vitest reporter prints the
      // summary even when every test passes (the reporter only replays captured console output on failure).
      if (typeof process.stdout?.write === 'function') {
        process.stdout.write(summaryLine + '\n');
      }

      // Assertions: retain the whole measurements in output before any failure exits the test.
      expect(twoRaw.requested).toBe(30);
      expect(twoSamples).toHaveLength(30);
      expect(twoRaw.failures).toEqual([]);
      expect(twoP95).toBeLessThan(300);
      expect(fiveRaw.requested).toBe(30);
      expect(fiveSamples).toHaveLength(30);
      expect(fiveRaw.failures).toEqual([]);
      expect(fiveP95).toBeLessThan(300);
      expect(addRaw.requested).toBe(100);
      expect(addRaw.added).toBe(100);
      expect(addLatencies).toHaveLength(100);
      expect(addRaw.failures).toEqual([]);
      expect(addRaw.nodeCountAfter).toBe(addRaw.nodeCountBefore + 100);
      expect(persisted.nodeCount).toBe(addRaw.nodeCountAfter);
      expect(persistedHash).toBe(persisted.currentContentHash);
      expect(persisted.revision).toBe(persisted.currentRevision);
      expect(latestPush?.firstSheetTopicCount).toBe(addRaw.nodeCountAfter);
      expect(persisted.inFlight).toBe(0);
      expect(persisted.hasPendingSave).toBe(false);
      expect(persisted.saveStatus).toBe('saved');
      expect(reopened.id).toBe(persisted.workbookId);
      expect(reopened.nodeCount).toBe(addRaw.nodeCountAfter);
      expect(reopened.contentHash).toBe(persistedHash);
      expect(reopened.revision).toBe(persisted.revision);
      expect(reopened.rootTitle).toContain('目標畫布');
      expect(reopened.lastAddedPresent).toBe(true);
      expect(reopened.lastAddedTitle).toBe(addRaw.lastAddedTitle);
      expect(reopened.domRootPresent).toBe(true);
      expect(reopened.inFlight).toBe(0);
      expect(reopened.unhandledErrors.filter((m) => !m.includes('ResizeObserver loop'))).toEqual([]);
      expect(unhandledBeforeReopen).toEqual([]);
    } finally {
      cdp.close();
    }
  }, 180000);
});

// Core storage regression suite (R1 reopen recovery, R2 wide-screen TopToolbar, R3 milestone save-as-new & creation paths).
// Uses real isolated Chromium (--user-data-dir) with persistent IndexedDB across Page.reload and a real local HTTP server.

const CORE_SAVE_HARNESS_CSS = `
*, *::before, *::after { box-sizing: border-box; }
html, body, #root { width: 100%; height: 100%; margin: 0; padding: 0; font-family: system-ui, sans-serif; }
.hidden { display: none; }
.flex { display: flex; }
.inline-flex { display: inline-flex; }
.items-center { align-items: center; }
.justify-between { justify-content: space-between; }
.shrink-0 { flex-shrink: 0; }
.rounded-full { border-radius: 9999px; }
.px-2 { padding-left: 0.5rem; padding-right: 0.5rem; }
.py-0\\.5 { padding-top: 0.125rem; padding-bottom: 0.125rem; }
.text-\\[11px\\] { font-size: 11px; }
.font-medium { font-weight: 500; }
.bg-emerald-50 { background-color: rgb(236, 253, 245); }
.text-emerald-600 { color: rgb(5, 150, 105); }
.bg-emerald-500\\/15 { background-color: rgba(16, 185, 129, 0.15); }
.text-emerald-400 { color: rgb(52, 211, 153); }
.bg-amber-500\\/15 { background-color: rgba(245, 158, 11, 0.15); }
.text-amber-500 { color: rgb(245, 158, 11); }
.text-amber-600 { color: rgb(217, 119, 6); }
.text-amber-400 { color: rgb(251, 191, 36); }
.bg-amber-50 { background-color: rgb(255, 251, 235); }
.text-amber-700 { color: rgb(180, 83, 9); }
.bg-orange-50 { background-color: rgb(255, 247, 237); }
.text-orange-700 { color: rgb(194, 65, 12); }
.bg-orange-500\\/15 { background-color: rgba(249, 115, 22, 0.15); }
.text-orange-400 { color: rgb(251, 146, 60); }
.bg-sky-50 { background-color: rgb(240, 249, 255); }
.text-sky-700 { color: rgb(3, 105, 161); }
.bg-sky-500\\/15 { background-color: rgba(14, 165, 233, 0.15); }
.text-sky-400 { color: rgb(56, 189, 248); }
.bg-rose-50 { background-color: rgb(255, 241, 242); }
.text-rose-700 { color: rgb(190, 18, 60); }
.bg-rose-500\\/15 { background-color: rgba(244, 63, 94, 0.15); }
.text-rose-400 { color: rgb(251, 113, 133); }
.bg-slate-100 { background-color: rgb(241, 245, 249); }
.text-slate-600 { color: rgb(71, 85, 105); }
.bg-slate-500\\/15 { background-color: rgba(100, 116, 139, 0.15); }
.text-slate-300 { color: rgb(203, 213, 225); }
@media (min-width: 1536px) {
  .\\32xl\\:inline-flex { display: inline-flex; }
}
`;

const CORE_SAVE_HARNESS_SOURCE = `
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { TopToolbar } from '@src/components/Toolbar/TopToolbar';
import { VersionHistoryDrawer } from '@src/components/History/VersionHistoryDrawer';
import { BUILTIN_THEMES } from '@src/core/themes';
import { useWorkbookStore } from '@src/store/useWorkbookStore';
import { addChildTopic, createBlankWorkbook, getActiveSheet } from '@src/core/treeOps';
import { computeWorkbookContentHash } from '@src/core/versionHistory';
import { t } from '@src/i18n/messages';

const theme = BUILTIN_THEMES[0];

window.__coreErrors = [];
window.addEventListener('error', (e) => window.__coreErrors.push('error: ' + e.message));
window.addEventListener('unhandledrejection', (e) =>
  window.__coreErrors.push('unhandledrejection: ' + String((e.reason && e.reason.message) || e.reason))
);

// Intercept JSON download triggers so tests can verify export fallback without OS file dialogs.
window.__coreExports = [];
const origCreateObjectURL = URL.createObjectURL.bind(URL);
URL.createObjectURL = (blob) => {
  if (blob instanceof Blob) {
    void blob.text().then((text) => window.__coreExports.push({ size: blob.size, text }));
  }
  return origCreateObjectURL(blob);
};

// Optional IndexedDB failure injector for testing disk-only / dual-failure paths.
window.__coreFailIdbWrites = false;
const origTransaction = IDBDatabase.prototype.transaction;
IDBDatabase.prototype.transaction = function (storeNames, mode, options) {
  if (window.__coreFailIdbWrites && mode === 'readwrite') {
    throw new DOMException('Simulated IndexedDB write quota/blocked error', 'QuotaExceededError');
  }
  return origTransaction.call(this, storeNames, mode, options);
};

import { useMcpBridgeSync } from '@src/store/useMcpBridgeSync';
function TestBridge() {
  useMcpBridgeSync();
  React.useEffect(() => { window.__bridgeReady = true; }, []);
  return null;
}
window.__enableBridge = () => {
  window.EventSource = undefined;
  createRoot(document.createElement('div')).render(<TestBridge />);
};

function CoreHarness() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  window.__setDrawerOpen = setDrawerOpen;
  window.__isDrawerOpen = () => drawerOpen;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: '100vw', height: '100vh' }}>
      <TopToolbar
        agentOpen={false}
        onToggleAgent={() => {}}
        onStartPitch={() => {}}
        onOpenFiles={() => {}}
        onOpenSettings={() => {}}
      />
      <div style={{ flex: 1, display: 'flex', justifyContent: 'flex-end', minHeight: 0 }}>
        {drawerOpen && (
          <VersionHistoryDrawer
            open={drawerOpen}
            theme={theme}
            onClose={() => setDrawerOpen(false)}
          />
        )}
      </div>
    </div>
  );
}

window.__core = {
  store: useWorkbookStore,
  createBlankWorkbook,
  addChildTopic,
  getActiveSheet,
  computeWorkbookContentHash,
  t,
  putRawIdbWorkbook: (wb) =>
    new Promise((resolve, reject) => {
      const req = indexedDB.open('jotbrink-db', 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('workbooks')) {
          db.createObjectStore('workbooks', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      };
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('workbooks', 'readwrite');
        tx.objectStore('workbooks').put(wb);
        tx.oncomplete = () => { db.close(); resolve(true); };
        tx.onerror = () => { db.close(); reject(tx.error); };
      };
    }),
  readRawIdbWorkbook: (id) =>
    new Promise((resolve, reject) => {
      const req = indexedDB.open('jotbrink-db', 1);
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('workbooks')) {
          db.close();
          resolve(null);
          return;
        }
        const tx = db.transaction('workbooks', 'readonly');
        const getReq = tx.objectStore('workbooks').get(id);
        getReq.onsuccess = () => { const v = getReq.result ?? null; db.close(); resolve(v); };
        getReq.onerror = () => { db.close(); reject(getReq.error); };
      };
    }),
  readSaveBadge: () => {
    const header = document.querySelector('header');
    if (!header) return null;
    const explicit = header.querySelector('[data-toolbar-save-status]');
    const fallback = Array.from(header.querySelectorAll('span')).find((el) => {
      const txt = (el.textContent || '').trim();
      return txt.length > 0 && el.className.includes('rounded-full');
    });
    const el = explicit || fallback;
    if (!el) return null;
    const cs = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return {
      text: (el.textContent || '').trim(),
      statusAttr: el.getAttribute('data-toolbar-save-status'),
      display: cs.display,
      color: cs.color,
      backgroundColor: cs.backgroundColor,
      width: rect.width,
      height: rect.height,
    };
  },
  listRawIdbWorkbookIds: () =>
    new Promise((resolve, reject) => {
      const req = indexedDB.open('jotbrink-db', 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('workbooks')) db.createObjectStore('workbooks', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      };
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('workbooks')) {
          db.close();
          resolve([]);
          return;
        }
        const tx = db.transaction('workbooks', 'readonly');
        const allReq = tx.objectStore('workbooks').getAllKeys();
        allReq.onsuccess = () => { const keys = allReq.result.map(String); db.close(); resolve(keys); };
        allReq.onerror = () => { db.close(); reject(allReq.error); };
      };
    }),
};

const rootEl = document.getElementById('root');
createRoot(rootEl).render(<CoreHarness />);
window.__coreReady = true;
`;

describe('Core storage — R1 reopen recovery, R2 wide TopToolbar, R3 save-as-new & creation paths', () => {
  const tempDirs: string[] = [];
  const children: ChildProcess[] = [];
  const servers: http.Server[] = [];

  afterEach(async () => {
    for (const child of children.splice(0)) {
      if (child.pid && child.exitCode === null) killBrowser(child);
    }
    for (const server of servers.splice(0)) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  });

  type DiskFaultRule = 'ok' | 'offline-500' | 'lost-ack-write' | 'drop-no-write' | 'delay-500' | 'conflict-409';

  interface CoreHarnessServer {
    origin: string;
    diskWorkbooks: Map<string, ReturnType<typeof createBlankWorkbook>>;
    deletedIds: Set<string>;
    snapshotsByWb: Map<string, WorkbookSnapshotRecord[]>;
    pushLog: Array<{ workbookId: string; baseRevision: number; rootTitle: string }>;
    putLog: Array<{ workbookId: string; rootTitle: string }>;
    setPushMode: (wbId: string, mode: DiskFaultRule) => void;
    setPutMode: (wbId: string, mode: DiskFaultRule) => void;
    setAllPutMode: (mode: DiskFaultRule | null) => void;
    setListMode: (mode: 'ok' | 'error-503') => void;
    setGetMode: (wbId: string, mode: 'ok' | 'error-503') => void;
    setDiskOffline: (offline: boolean) => void;
    pausePushFor: (wbId: string) => Promise<{ release: () => void; payload: { workbook: ReturnType<typeof createBlankWorkbook>; baseRevision: number } }>;
  }

  async function startCoreHarness(): Promise<{ cdp: Cdp; srv: CoreHarnessServer }> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jotbrink-core-save-'));
    tempDirs.push(dir);
    const entry = path.join(dir, 'coreHarness.tsx');
    fs.writeFileSync(entry, CORE_SAVE_HARNESS_SOURCE, 'utf-8');
    const bundle = path.join(dir, 'coreHarness.js');
    await esbuild.build({
      entryPoints: [entry],
      bundle: true,
      outfile: bundle,
      format: 'iife',
      platform: 'browser',
      jsx: 'automatic',
      alias: { '@src': path.resolve(process.cwd(), 'src') },
      nodePaths: [path.resolve(process.cwd(), 'node_modules')],
      define: { 'process.env.NODE_ENV': '"production"' },
      logLevel: 'silent',
    });
    const html =
      '<!doctype html><html><head><meta charset="utf-8"><style>' +
      CORE_SAVE_HARNESS_CSS +
      '</style></head><body><div id="root"></div>' +
      // The badge assertions use Traditional Chinese, including offline reloads.
      // Set the test browser locale before the app detects it on module load.
      '<script>Object.defineProperties(navigator, {' +
      'language: {value: "zh-TW"}, languages: {value: ["zh-TW"]}' +
      '});</script>' +
      '<script src="/coreHarness.js"></script></body></html>';
    fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf-8');

    const diskWorkbooks = new Map<string, ReturnType<typeof createBlankWorkbook>>();
    const deletedIds = new Set<string>();
    const snapshotsByWb = new Map<string, WorkbookSnapshotRecord[]>();
    const pushLog: Array<{ workbookId: string; baseRevision: number; rootTitle: string }> = [];
    const putLog: Array<{ workbookId: string; rootTitle: string }> = [];
    const pushModes = new Map<string, DiskFaultRule>();
    const putModes = new Map<string, DiskFaultRule>();
    const getModes = new Map<string, 'ok' | 'error-503'>();
    let listMode: 'ok' | 'error-503' = 'ok';
    let allPutMode: DiskFaultRule | null = null;
    let diskOffline = false;
    const pausedPushWaiters = new Map<
      string,
      (v: { release: () => void; payload: { workbook: ReturnType<typeof createBlankWorkbook>; baseRevision: number } }) => void
    >();

    const summarize = (wb: ReturnType<typeof createBlankWorkbook>) => {
      const sheet = getActiveSheet(wb);
      return {
        id: wb.id,
        name: wb.name,
        updatedAt: wb.updatedAt,
        topicCount: Object.keys(sheet.topics).length,
        sheetCount: wb.sheets.length,
        structure: sheet.structure,
        linkDisplayMode: wb.linkSettings?.displayMode ?? 'inherit',
      };
    };

    const readBody = (req: http.IncomingMessage) =>
      new Promise<string>((resolve) => {
        const chunks: Buffer[] = [];
        req.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
      });

    const server = http.createServer(async (req, res) => {
      const parsed = new URL(req.url || '/', 'http://127.0.0.1');
      const pathname = parsed.pathname;
      const method = (req.method || 'GET').toUpperCase();

      if (pathname === '/' || pathname === '/index.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(fs.readFileSync(path.join(dir, 'index.html')));
        return;
      }
      if (pathname === '/coreHarness.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
        res.end(fs.readFileSync(bundle));
        return;
      }

      if (diskOffline && pathname.startsWith('/api/')) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'simulated offline' }));
        return;
      }

      if (pathname === '/api/bridge/status' && method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ activeWorkbookId: null }));
        return;
      }

      if (pathname === '/api/workbooks' && method === 'GET') {
        if (listMode === 'error-503') {
          res.writeHead(503, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Workbooks list temporarily unavailable' }));
          return;
        }
        const summaries = Array.from(diskWorkbooks.values())
          .filter((wb) => !deletedIds.has(wb.id))
          .map(summarize)
          .sort((a, b) => b.updatedAt - a.updatedAt);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ dir: '/synthetic-disk/workbooks', summaries }));
        return;
      }

      const wbMatch = pathname.match(/^\/api\/workbooks\/([^/]+)$/);
      if (wbMatch) {
        const id = decodeURIComponent(wbMatch[1]);
        if (method === 'GET') {
          if (getModes.get(id) === 'error-503') {
            res.writeHead(503, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Workbook file locked or corrupt' }));
            return;
          }
          if (deletedIds.has(id) || !diskWorkbooks.has(id)) {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Workbook file not found' }));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ workbook: diskWorkbooks.get(id) }));
          return;
        }
        if (method === 'PUT' || method === 'POST') {
          const raw = await readBody(req);
          const wb = JSON.parse(raw) as ReturnType<typeof createBlankWorkbook>;
          const sheet = getActiveSheet(wb);
          putLog.push({ workbookId: id, rootTitle: sheet.topics[sheet.rootTopicId]?.title ?? '' });
          if (deletedIds.has(id)) {
            res.writeHead(422, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Workbook deleted' }));
            return;
          }
          const mode = putModes.get(id) ?? allPutMode ?? 'ok';
          if (mode === 'offline-500') {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'disk write rejected' }));
            return;
          }
          if (mode === 'drop-no-write') {
            req.socket.destroy();
            return;
          }
          if (mode === 'lost-ack-write') {
            const existing = diskWorkbooks.get(id);
            if (!existing) {
              diskWorkbooks.set(id, structuredClone({ ...wb, revision: wb.revision ?? 1 }));
            }
            req.socket.destroy();
            return;
          }
          const existing = diskWorkbooks.get(id);
          if (existing && computeWorkbookContentHash(existing) !== computeWorkbookContentHash(wb)) {
            res.writeHead(422, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Existing workbook requires versioned push' }));
            return;
          }
          if (!existing) {
            diskWorkbooks.set(id, structuredClone({ ...wb, revision: wb.revision ?? 1 }));
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, dir: '/synthetic-disk/workbooks' }));
          return;
        }
        if (method === 'DELETE') {
          deletedIds.add(id);
          diskWorkbooks.delete(id);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true }));
          return;
        }
      }

      if (pathname === '/api/bridge/push' && method === 'POST') {
        const raw = await readBody(req);
        const payload = JSON.parse(raw) as {
          workbook: ReturnType<typeof createBlankWorkbook>;
          baseRevision?: number;
        };
        const wb = payload.workbook;
        const sheet = getActiveSheet(wb);
        pushLog.push({
          workbookId: wb.id,
          baseRevision: payload.baseRevision ?? 0,
          rootTitle: sheet.topics[sheet.rootTopicId]?.title ?? '',
        });
        if (deletedIds.has(wb.id)) {
          res.writeHead(422, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Workbook deleted' }));
          return;
        }
        const waiter = pausedPushWaiters.get(wb.id);
        if (waiter) {
          pausedPushWaiters.delete(wb.id);
          await new Promise<void>((release) => {
            waiter({ release, payload: { workbook: wb, baseRevision: payload.baseRevision ?? 0 } });
          });
        }
        const mode = pushModes.get(wb.id) ?? 'ok';
        if (mode === 'conflict-409') {
          res.writeHead(409, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Workbook push conflict', code: 'PUSH_CONFLICT' }));
          return;
        }
        if (mode === 'offline-500') {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'disk push rejected' }));
          return;
        }
        if (mode === 'drop-no-write') {
          req.socket.destroy();
          return;
        }
        const current = diskWorkbooks.get(wb.id);
        const nextRev = Math.max(current?.revision ?? 0, payload.baseRevision ?? 0, wb.revision ?? 0) + 1;
        const saved = structuredClone({ ...wb, revision: nextRev });
        diskWorkbooks.set(wb.id, saved);
        if (mode === 'lost-ack-write') {
          req.socket.destroy();
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, merged: false, revision: nextRev, workbook: saved, deliveredPeers: 0 }));
        return;
      }

      const histListMatch = pathname.match(/^\/api\/history\/([^/]+)$/);
      if (histListMatch && method === 'GET') {
        const wbId = decodeURIComponent(histListMatch[1]);
        const list = (snapshotsByWb.get(wbId) ?? []).map((r) => r.meta);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ dir: '/synthetic-disk/history/' + wbId, snapshots: list }));
        return;
      }

      const histDetailMatch = pathname.match(/^\/api\/history\/([^/]+)\/([^/]+)$/);
      if (histDetailMatch && method === 'GET') {
        const wbId = decodeURIComponent(histDetailMatch[1]);
        const snapId = decodeURIComponent(histDetailMatch[2]);
        const rec = (snapshotsByWb.get(wbId) ?? []).find((r) => r.meta.id === snapId);
        if (!rec) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Not found' }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ snapshot: rec }));
        return;
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Could not bind core harness server');
    const origin = 'http://127.0.0.1:' + address.port;

    const profile = path.join(dir, 'chrome-profile');
    const child = spawn(
      findChrome(),
      [
        '--headless=new',
        '--disable-gpu',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        '--window-size=1600,900',
        '--disable-popup-blocking',
        '--remote-debugging-port=0',
        '--user-data-dir=' + profile,
        origin + '/',
      ],
      {
        stdio: 'ignore',
        detached: process.platform !== 'win32',
        env: process.platform === 'win32' ? { ...process.env, USERPROFILE: os.userInfo().homedir } : process.env,
      }
    );
    children.push(child);

    const portFile = path.join(profile, 'DevToolsActivePort');
    let port = 0;
    for (let i = 0; i < 200 && !port; i++) {
      if (fs.existsSync(portFile)) {
        port = Number(fs.readFileSync(portFile, 'utf-8').split('\n')[0].trim()) || 0;
      }
      if (!port) await sleep(100);
    }
    if (!port) throw new Error('Headless browser did not expose DevToolsActivePort');

    let pageUrl = '';
    for (let i = 0; i < 100 && !pageUrl; i++) {
      try {
        const res = await fetch('http://127.0.0.1:' + port + '/json/list');
        const targets = (await res.json()) as Array<{ type: string; url: string; webSocketDebuggerUrl: string }>;
        pageUrl = targets.find((target) => target.type === 'page' && target.url.startsWith(origin))?.webSocketDebuggerUrl ?? '';
      } catch {
        // starting
      }
      if (!pageUrl) await sleep(100);
    }
    if (!pageUrl) throw new Error('Headless browser page target not found');
    const cdp = await Cdp.connect(pageUrl);
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    for (let i = 0; i < 100; i++) {
      if (await cdp.evaluate<boolean>('Boolean(window.__coreReady)')) break;
      await sleep(50);
    }

    const srv: CoreHarnessServer = {
      origin,
      diskWorkbooks,
      deletedIds,
      snapshotsByWb,
      pushLog,
      putLog,
      setPushMode: (wbId, mode) => { pushModes.set(wbId, mode); },
      setPutMode: (wbId, mode) => { putModes.set(wbId, mode); },
      setAllPutMode: (mode) => { allPutMode = mode; },
      setListMode: (mode) => { listMode = mode; },
      setGetMode: (wbId, mode) => { getModes.set(wbId, mode); },
      setDiskOffline: (offline) => { diskOffline = offline; },
      pausePushFor: (wbId) =>
        new Promise((resolve) => {
          pausedPushWaiters.set(wbId, resolve);
        }),
    };
    return { cdp, srv };
  }

  async function reloadCorePage(cdp: Cdp): Promise<void> {
    await cdp.send('Page.reload', { ignoreCache: true });
    for (let i = 0; i < 200; i++) {
      try {
        if (await cdp.evaluate<boolean>('Boolean(window.__coreReady)')) return;
      } catch {
        // reloading
      }
      await sleep(50);
    }
    throw new Error('Core harness page did not become ready after reload');
  }

  it('checks the disk before accepting legacy broadcasts and preserves drafts on a lost DELETE receipt', async () => {
    const { cdp, srv } = await startCoreHarness();
    try {
      const wb = { ...createBlankWorkbook('base'), id: 'wb_old_tab', revision: 1 };
      srv.diskWorkbooks.set(wb.id, wb);
      srv.setPushMode(wb.id, 'offline-500');
      const result = await cdp.evaluate(`(async () => {
        const st = window.__core.store.getState;
        await st().initApp();
        window.__enableBridge();
        for (let i = 0; i < 100 && !window.__bridgeReady; i++) await new Promise(r => setTimeout(r, 10));
        st().renameWorkbook('rejected');
        await st().flushPendingSave();
        const original = window.fetch;
        let reads = 0;
        window.fetch = async (url, opts) => {
          const response = await original(url, opts);
          if (opts?.method === 'DELETE') throw new TypeError('lost receipt');
          if (url === '/api/workbooks/wb_old_tab') reads++;
          return response;
        };
        const channel = new BroadcastChannel('jotbrink-sync-v1');
        channel.postMessage({ type: 'workbook_updated', originClientId: 'old', workbook: st().workbook });
        for (let i = 0; i < 100 && !reads; i++) await new Promise(r => setTimeout(r, 10));
        await new Promise(r => setTimeout(r, 50));
        channel.close();
        const pending = st().hasPendingSave;
        await st().removeWorkbook('wb_old_tab');
        window.fetch = original;
        return [reads, pending, st().workbook.name, st().hasPendingSave,
          (await window.__core.readRawIdbWorkbook('wb_old_tab'))?.name];
      })()`);
      expect(result).toEqual([1, true, 'rejected', true, 'rejected']);
      expect(srv.deletedIds.has(wb.id)).toBe(true);
      const count = srv.pushLog.length;
      await reloadCorePage(cdp);
      expect(await cdp.evaluate(`(async () => {
        const st = window.__core.store.getState;
        await st().initApp();
        await st().flushPendingSave();
        return [st().workbook.name, st().workbookSaveStates.wb_old_tab?.deletedOnDisk];
      })()`)).toEqual(['rejected', true]);
      expect(srv.pushLog).toHaveLength(count);
    } finally { cdp.close(); }
  }, 30000);

  it('keeps peer floating coordinates, extensions and creation time when rebasing a pending rename', async () => {
    const { cdp, srv } = await startCoreHarness();
    try {
      const wb = { ...createBlankWorkbook('base'), id: 'wb_peer_move', revision: 1, extensions: { a: 1 } };
      const sheet = getActiveSheet(wb);
      const topicId = addFloatingTopic(sheet, 10, 20, 'floating');
      sheet.extensions = { b: 2 };
      sheet.topics[topicId].extensions = { c: 3 };
      srv.diskWorkbooks.set(wb.id, wb);
      await cdp.evaluate('window.__core.store.getState().initApp()');
      const peer = structuredClone(wb);
      peer.revision = 2;
      getActiveSheet(peer).floatingTopics![0].x = 80;
      srv.diskWorkbooks.set(wb.id, peer);
      await cdp.evaluate(`(async () => {
        const st = window.__core.store.getState;
        st().renameWorkbook('new name');
        st().applyRemoteWorkbookSync(${JSON.stringify(peer)});
        await st().flushPendingSave();
      })()`);
      const saved = srv.diskWorkbooks.get(wb.id)!;
      expect(saved.name).toBe('new name');
      expect(getActiveSheet(saved).floatingTopics).toEqual(getActiveSheet(peer).floatingTopics);
      expect(saved.extensions).toEqual(wb.extensions);
      expect(getActiveSheet(saved).extensions).toEqual(sheet.extensions);
      expect(getActiveSheet(saved).topics[topicId]).toEqual(sheet.topics[topicId]);
    } finally { cdp.close(); }
  }, 30000);

  it('reconciles a closed pending draft when deleting the only open workbook', async () => {
    const { cdp, srv } = await startCoreHarness();
    try {
      const a = { ...createBlankWorkbook('active'), id: 'wb_delete_a', revision: 1 };
      const b = { ...createBlankWorkbook('base'), id: 'wb_delete_b', revision: 1 };
      srv.diskWorkbooks.set(a.id, a);
      srv.diskWorkbooks.set(b.id, b);
      srv.setPushMode(b.id, 'offline-500');
      await cdp.evaluate(`(async () => {
        const st = window.__core.store.getState;
        await st().initApp();
        await st().openWorkbook('wb_delete_a');
        await st().openWorkbook('wb_delete_b');
        st().renameWorkbook('pending B');
        await st().flushPendingSave();
        await st().closeWorkbookTab('wb_delete_b');
      })()`);
      await reloadCorePage(cdp);
      const peer = { ...b, revision: 2, name: 'peer B' };
      const restored = await cdp.evaluate(`(async () => {
        const st = window.__core.store.getState;
        await st().initApp();
        const ids = st().openWorkbookIds;
        await st().removeWorkbook('wb_delete_a');
        const before = [st().workbook.name, st().hasPendingSave, st().diskSynced];
        st().applyRemoteWorkbookSync(${JSON.stringify(peer)});
        return [ids, before, st().workbook.name, st().workbookSaveStates.wb_delete_b?.status];
      })()`);
      expect(restored).toEqual([[a.id], ['pending B', true, false], 'pending B', 'conflict']);
    } finally { cdp.close(); }
  }, 30000);

  it('protects a failed draft from a clean second window and repeated conflicts after reopening', async () => {
    const { cdp, srv } = await startCoreHarness();
    try {
      const wb = { ...createBlankWorkbook('base'), id: 'wb_two_windows', revision: 1 };
      srv.diskWorkbooks.set(wb.id, wb);
      srv.setPushMode(wb.id, 'offline-500');
      await cdp.evaluate(`(async () => {
        const st = window.__core.store.getState;
        await st().initApp();
        window.peer = window.open(location.href, '_blank');
        for (let i = 0; i < 100 && !peer?.__coreReady; i++) await new Promise(r => setTimeout(r, 30));
        await peer.__core.store.getState().initApp();
        st().renameWorkbook('draft');
        await st().flushPendingSave();
      })()`);
      const remote = { ...wb, name: 'remote', revision: 2 };
      srv.diskWorkbooks.set(wb.id, remote);
      const cached = await cdp.evaluate(`(async () => {
        peer.__core.store.getState().applyRemoteWorkbookSync(${JSON.stringify(remote)});
        await new Promise(r => setTimeout(r, 100));
        peer.close();
        return (await window.__core.readRawIdbWorkbook('wb_two_windows')).name;
      })()`);
      expect.soft(cached).toBe('draft');
      await cdp.evaluate(`(async () => {
        const st = window.__core.store.getState;
        st().applyRemoteWorkbookSync(${JSON.stringify(remote)});
        st().applyRemoteWorkbookSync(${JSON.stringify(remote)});
        st().renameWorkbook('latest draft');
        await new Promise(r => setTimeout(r, 100));
      })()`);
      const before = srv.pushLog.length;
      await reloadCorePage(cdp);
      const restored = await cdp.evaluate(`(async () => {
        const st = window.__core.store.getState;
        await st().initApp();
        await st().flushPendingSave();
        const entry = st().workbookSaveStates.wb_two_windows;
        return [st().workbook.name, entry?.status, entry?.conflictRemoteWorkbook?.name];
      })()`);
      expect(restored).toEqual(['latest draft', 'conflict', 'remote']);
      expect(srv.pushLog).toHaveLength(before);
    } finally { cdp.close(); }
  }, 30000);

  it('keeps edits made during a rejected push, including the recovery copy on reload', async () => {
    const { cdp, srv } = await startCoreHarness();
    try {
      const wb = { ...createBlankWorkbook('base'), id: 'wb_409_edit', revision: 1 };
      srv.diskWorkbooks.set(wb.id, wb);
      srv.setPushMode(wb.id, 'conflict-409');
      const gate = srv.pausePushFor(wb.id);
      await cdp.evaluate(`(async () => {
        const st = window.__core.store.getState;
        await st().initApp();
        st().renameWorkbook('first');
        window.flushing = st().flushPendingSave();
      })()`);
      const { release } = await gate;
      try {
        srv.diskWorkbooks.set(wb.id, { ...wb, name: 'remote', revision: 2 });
        await cdp.evaluate("window.__core.store.getState().renameWorkbook('latest')");
      } finally { release(); }
      await cdp.evaluate('window.flushing');
      await reloadCorePage(cdp);
      expect(await cdp.evaluate(`(async () => {
        const st = window.__core.store.getState;
        await st().initApp();
        return [st().workbook.name, st().workbookSaveStates.wb_409_edit?.status];
      })()`)).toEqual(['latest', 'conflict']);
    } finally { cdp.close(); }
  }, 30000);

  it('preserves drafts on rejected delete and reports failures on import, Markdown and last-file replacement', async () => {
    const { cdp, srv } = await startCoreHarness();
    try {
      const wb = { ...createBlankWorkbook('base'), id: 'wb_rejected_delete', revision: 1 };
      srv.diskWorkbooks.set(wb.id, wb);
      srv.setPushMode(wb.id, 'offline-500');
      const kept = await cdp.evaluate(`(async () => {
        const st = window.__core.store.getState;
        await st().initApp();
        st().renameWorkbook('draft');
        await st().flushPendingSave();
        const original = window.fetch;
        window.fetch = (url, opts) => opts?.method === 'DELETE'
          ? Promise.resolve(new Response('{}', {status: 403})) : original(url, opts);
        await st().removeWorkbook('wb_rejected_delete');
        window.fetch = original;
        return [st().workbook.name, st().hasPendingSave,
          (await window.__core.readRawIdbWorkbook('wb_rejected_delete'))?.name];
      })()`);
      expect.soft(kept).toEqual(['draft', true, 'draft']);
      srv.setAllPutMode('offline-500');
      const results = await cdp.evaluate(`(async () => {
        const st = window.__core.store.getState;
        window.__coreFailIdbWrites = true;
        await st().importWorkbookObject(window.__core.createBlankWorkbook('import'));
        const imported = st().workbook.name;
        await st().createWorkbookFromMarkdown('markdown', '# Heading');
        const markdown = st().workbook.name;
        window.__coreFailIdbWrites = false;
        await st().removeWorkbook('wb_rejected_delete');
        return [imported, markdown, st().workbookSaveStates[st().workbook.id]?.status];
      })()`);
      expect(results).toEqual(['draft', 'draft', 'local-only']);
    } finally { cdp.close(); }
  }, 30000);

  it('R1: preserves unconfirmed active, background, and later-opened edits across real IndexedDB reopen, handles lost-ack, deletion, legacy cache, and preserves both conflict versions', async () => {
    const { cdp, srv } = await startCoreHarness();
    try {
      const baseTime = 1_750_000_000_000;
      const makeDiskWb = (id: string, name: string, rootTitle: string, rev = 1, updatedAt = baseTime) => {
        const wb = createBlankWorkbook(name);
        wb.id = id;
        wb.revision = rev;
        wb.createdAt = updatedAt;
        wb.updatedAt = updatedAt;
        const sheet = getActiveSheet(wb);
        sheet.topics[sheet.rootTopicId].title = rootTitle;
        return wb;
      };

      const wbMain = makeDiskWb('wb_r1_main', '主檔 A1', '磁碟原稿 A1', 1);
      const wbBg = makeDiskWb('wb_r1_bg', '背景檔 A2', '磁碟原稿 A2', 1);
      const wbLater = makeDiskWb('wb_r1_later', '後開檔 A3', '磁碟原稿 A3', 1);
      const wbLostAck = makeDiskWb('wb_r1_lostack', '失回執 A4', '磁碟原稿 A4', 1);
      const wbDeleted = makeDiskWb('wb_r1_deleted', '刪檔 A5', '磁碟原稿 A5', 1);
      const wbLegacyDisk = makeDiskWb('wb_r1_legacy', '舊快取 A6', '磁碟新版 C6', 2, baseTime + 5000);
      const wbLegacyOld = makeDiskWb('wb_r1_legacy', '舊快取 A6', '舊 IDB 快取 A6', 1, baseTime + 9000);

      for (const wb of [wbMain, wbBg, wbLater, wbLostAck, wbDeleted, wbLegacyDisk]) {
        srv.diskWorkbooks.set(wb.id, structuredClone(wb));
      }

      // Session 1: initialize app and open main + bg + lostack + deleted tabs; edit later-opened then close it.
      await cdp.evaluate(`(async () => {
        const st = window.__core.store.getState();
        await st.initApp();
        await st.openWorkbook('wb_r1_later');
        await st.openWorkbook('wb_r1_bg');
        await st.openWorkbook('wb_r1_lostack');
        await st.openWorkbook('wb_r1_deleted');
        await st.openWorkbook('wb_r1_main');
        return true;
      })()`);

      // Inject faults for each scenario before editing.
      srv.setPushMode('wb_r1_main', 'offline-500');
      srv.setPushMode('wb_r1_bg', 'offline-500');
      srv.setPushMode('wb_r1_later', 'offline-500');
      srv.setPushMode('wb_r1_lostack', 'lost-ack-write');
      srv.setPushMode('wb_r1_deleted', 'offline-500');

      await cdp.evaluate(`(async () => {
        const st = window.__core.store.getState();
        const editRoot = (title) => {
          const wb = window.__core.store.getState().workbook;
          const sheet = window.__core.getActiveSheet(wb);
          window.__core.store.getState().updateTopicTitle(sheet.rootTopicId, title, true);
        };
        // Edit later-opened file, flush (fails disk, saves IDB), then close tab so it is reopened lazily.
        await st.openWorkbook('wb_r1_later');
        editRoot('本機未確認 B3');
        await window.__core.store.getState().flushPendingSave();
        // Force equal timestamp on disk vs IDB check after reload (we will mirror IDB updatedAt onto disk below).
        await window.__core.store.getState().closeWorkbookTab('wb_r1_later');

        // Edit background tab
        await st.openWorkbook('wb_r1_bg');
        editRoot('本機未確認 B2');
        await window.__core.store.getState().flushPendingSave();

        // Edit lost-ack tab (server writes rev 2 then drops socket)
        await st.openWorkbook('wb_r1_lostack');
        editRoot('已落盤失回執 B4');
        await window.__core.store.getState().flushPendingSave();

        // Edit soon-to-be-deleted tab
        await st.openWorkbook('wb_r1_deleted');
        editRoot('刪檔前本機稿 B5');
        await window.__core.store.getState().flushPendingSave();

        // Edit active main tab
        await st.openWorkbook('wb_r1_main');
        editRoot('本機未確認 B1');
        await window.__core.store.getState().flushPendingSave();

        // Seed legacy IDB cache without any sync-meta record
        await window.__core.putRawIdbWorkbook(${JSON.stringify(wbLegacyOld)});
        return true;
      })()`);

      // Match timestamp of disk wb_r1_later to its IDB copy so timestamp comparison alone cannot distinguish them!
      const laterIdbUpdatedAt = await cdp.evaluate<number>(`(async () => {
        const wb = await window.__core.readRawIdbWorkbook('wb_r1_later');
        return wb ? wb.updatedAt : 0;
      })()`);
      expect(laterIdbUpdatedAt).toBeGreaterThan(0);
      srv.diskWorkbooks.get('wb_r1_later')!.updatedAt = laterIdbUpdatedAt;

      // Delete wb_r1_deleted on disk while browser is closed.
      srv.deletedIds.add('wb_r1_deleted');
      srv.diskWorkbooks.delete('wb_r1_deleted');

      // Server is back online for normal requests after reload.
      srv.setPushMode('wb_r1_main', 'ok');
      srv.setPushMode('wb_r1_bg', 'ok');
      srv.setPushMode('wb_r1_later', 'ok');
      srv.setPushMode('wb_r1_lostack', 'ok');
      srv.setPushMode('wb_r1_deleted', 'ok');
      srv.pushLog.length = 0;
      srv.putLog.length = 0;

      // Reload same browser profile (preserves real IndexedDB!) and run initApp().
      await reloadCorePage(cdp);
      const afterReload = await cdp.evaluate<{
        mainTitle: string;
        bgTitle: string;
        lostAckTitle: string;
        lostAckRev: number;
        hasPendingSave: boolean;
        diskSynced: boolean;
        mainState: string | null;
        bgState: string | null;
        lostAckState: string | null;
        deletedState: string | null;
        deletedTitle: string | null;
      }>(`(async () => {
        await window.__core.store.getState().initApp();
        const st = window.__core.store.getState();
        const titleOf = (wb) => wb ? window.__core.getActiveSheet(wb).topics[window.__core.getActiveSheet(wb).rootTopicId].title : null;
        const states = st.workbookSaveStates || {};
        return {
          mainTitle: titleOf(st.workbook),
          bgTitle: titleOf(st.openWorkbooks['wb_r1_bg']),
          lostAckTitle: titleOf(st.openWorkbooks['wb_r1_lostack']),
          lostAckRev: st.openWorkbooks['wb_r1_lostack']?.revision ?? 0,
          hasPendingSave: st.hasPendingSave,
          diskSynced: st.diskSynced,
          mainState: states['wb_r1_main']?.status ?? null,
          bgState: states['wb_r1_bg']?.status ?? null,
          lostAckState: states['wb_r1_lostack']?.status ?? null,
          deletedState: states['wb_r1_deleted']?.status ?? null,
          deletedTitle: titleOf(st.openWorkbooks['wb_r1_deleted']),
        };
      })()`);

      expect(afterReload.mainTitle).toBe('本機未確認 B1');
      expect(afterReload.bgTitle).toBe('本機未確認 B2');
      expect(afterReload.lostAckTitle).toBe('已落盤失回執 B4');
      expect(afterReload.lostAckRev).toBeGreaterThanOrEqual(2);
      expect(afterReload.hasPendingSave).toBe(true);
      expect(afterReload.diskSynced).toBe(false);
      expect(afterReload.mainState).not.toBe('saved');
      expect(afterReload.bgState).not.toBe('saved');
      expect(afterReload.lostAckState).toBe('saved');
      // Deleted workbook must NOT be resurrected on disk, while its local draft remains recoverable.
      expect(srv.diskWorkbooks.has('wb_r1_deleted')).toBe(false);
      expect(srv.pushLog.filter((p) => p.workbookId === 'wb_r1_deleted')).toHaveLength(0);
      expect(srv.putLog.filter((p) => p.workbookId === 'wb_r1_deleted')).toHaveLength(0);
      expect(afterReload.deletedTitle).toBe('刪檔前本機稿 B5');
      expect(afterReload.deletedState).toBe('failed');

      // Open later-opened file (wb_r1_later) and legacy-cache file (wb_r1_legacy).
      const afterLater = await cdp.evaluate<{
        laterTitle: string;
        laterState: string | null;
        legacyTitle: string;
        legacyHasBackup: boolean;
      }>(`(async () => {
        await window.__core.store.getState().openWorkbook('wb_r1_later');
        const st1 = window.__core.store.getState();
        const laterTitle = window.__core.getActiveSheet(st1.workbook).topics[window.__core.getActiveSheet(st1.workbook).rootTopicId].title;
        const laterState = (st1.workbookSaveStates || {})['wb_r1_later']?.status ?? null;

        await window.__core.store.getState().openWorkbook('wb_r1_legacy');
        const st2 = window.__core.store.getState();
        const legacyTitle = window.__core.getActiveSheet(st2.workbook).topics[window.__core.getActiveSheet(st2.workbook).rootTopicId].title;
        const legacyState = (st2.workbookSaveStates || {})['wb_r1_legacy'];
        const legacyHasBackup = Boolean(legacyState?.conflictLocalWorkbook || legacyState?.conflictRemoteWorkbook);
        return { laterTitle, laterState, legacyTitle, legacyHasBackup };
      })()`);

      expect(afterLater.laterTitle).toBe('本機未確認 B3');
      expect(afterLater.laterState).not.toBe('saved');
      expect(afterLater.legacyTitle).toBe('磁碟新版 C6');
      expect(afterLater.legacyHasBackup).toBe(true);
      expect(srv.pushLog.filter((p) => p.workbookId === 'wb_r1_legacy')).toHaveLength(0);

      // Peer / MCP sends:
      // 1) Non-overlapping update C1 on wb_r1_main (adds a new child branch) -> safe 3-way merge keeps BOTH B1 and C1!
      const peerC1 = structuredClone(srv.diskWorkbooks.get('wb_r1_main')!);
      peerC1.revision = 2;
      peerC1.updatedAt = Date.now() + 1000;
      addChildTopic(getActiveSheet(peerC1), getActiveSheet(peerC1).rootTopicId, { title: 'MCP 新增分支 C1' });
      srv.diskWorkbooks.set('wb_r1_main', structuredClone(peerC1));

      // 2) Conflicting update C2 on wb_r1_bg (modifies the SAME root topic title!) -> MUST preserve both B2 and C2, no blind push!
      const peerC2 = structuredClone(srv.diskWorkbooks.get('wb_r1_bg')!);
      peerC2.revision = 2;
      peerC2.updatedAt = Date.now() + 2000;
      getActiveSheet(peerC2).topics[getActiveSheet(peerC2).rootTopicId].title = '他視窗衝突改名 C2';
      srv.diskWorkbooks.set('wb_r1_bg', structuredClone(peerC2));

      const afterPeers = await cdp.evaluate<{
        mainTitles: string[];
        bgLocalTitle: string;
        bgStatus: string | null;
        bgConflictRemoteTitle: string | null;
      }>(`(async () => {
        const st = window.__core.store.getState();
        st.applyRemoteWorkbookSync(${JSON.stringify(peerC1)}, { source: 'MCP Agent', isAgentOp: true });
        st.applyRemoteWorkbookSync(${JSON.stringify(peerC2)}, { source: 'Other Window', isAgentOp: false });
        await st.openWorkbook('wb_r1_main');
        await window.__core.store.getState().flushPendingSave();
        const fresh = window.__core.store.getState();
        const mainSheet = window.__core.getActiveSheet(fresh.openWorkbooks['wb_r1_main']);
        const bgSheet = window.__core.getActiveSheet(fresh.openWorkbooks['wb_r1_bg']);
        const bgState = (fresh.workbookSaveStates || {})['wb_r1_bg'];
        const remote = bgState?.conflictRemoteWorkbook;
        const remoteTitle = remote
          ? window.__core.getActiveSheet(remote).topics[window.__core.getActiveSheet(remote).rootTopicId].title
          : null;
        return {
          mainTitles: Object.values(mainSheet.topics).map((t) => t.title),
          bgLocalTitle: bgSheet.topics[bgSheet.rootTopicId].title,
          bgStatus: bgState?.status ?? null,
          bgConflictRemoteTitle: remoteTitle,
        };
      })()`);

      expect(afterPeers.mainTitles).toContain('本機未確認 B1');
      expect(afterPeers.mainTitles).toContain('MCP 新增分支 C1');
      // Disk read-back of wb_r1_main must confirm both edits!
      const diskMainFinal = srv.diskWorkbooks.get('wb_r1_main')!;
      const diskMainTitles = Object.values(getActiveSheet(diskMainFinal).topics).map((n) => n.title);
      expect(diskMainTitles).toContain('本機未確認 B1');
      expect(diskMainTitles).toContain('MCP 新增分支 C1');

      // Conflict on wb_r1_bg: local B2 preserved, disk C2 untouched (no blind push), both versions recoverable!
      expect(afterPeers.bgLocalTitle).toBe('本機未確認 B2');
      expect(afterPeers.bgStatus).toBe('conflict');
      expect(afterPeers.bgConflictRemoteTitle).toBe('他視窗衝突改名 C2');
      const diskBgFinal = srv.diskWorkbooks.get('wb_r1_bg')!;
      expect(getActiveSheet(diskBgFinal).topics[getActiveSheet(diskBgFinal).rootTopicId].title).toBe('他視窗衝突改名 C2');
      expect(srv.pushLog.filter((p) => p.workbookId === 'wb_r1_bg')).toHaveLength(0);

      // Preserve both conflict versions via explicit Save Local as New + Adopt Disk, and verify older remote rev is ignored!
      const olderPeer = structuredClone(wbMain);
      olderPeer.revision = 1;
      getActiveSheet(olderPeer).topics[getActiveSheet(olderPeer).rootTopicId].title = '過時舊版不應覆蓋';
      const conflictResolved = await cdp.evaluate<{
        savedNewId: string | null;
        adoptedBgTitle: string;
        mainTitleAfterOlderPeer: string;
      }>(`(async () => {
        const st = window.__core.store.getState();
        const savedRes = await st.saveConflictLocalAsNew('wb_r1_bg');
        await st.adoptConflictRemoteWorkbook('wb_r1_bg');
        st.applyRemoteWorkbookSync(${JSON.stringify(olderPeer)}, { source: 'Stale Peer', isAgentOp: false });
        const fresh = window.__core.store.getState();
        const bgSheet = window.__core.getActiveSheet(fresh.openWorkbooks['wb_r1_bg']);
        const mainSheet = window.__core.getActiveSheet(fresh.openWorkbooks['wb_r1_main']);
        return {
          savedNewId: savedRes ? savedRes.workbookId : null,
          adoptedBgTitle: bgSheet.topics[bgSheet.rootTopicId].title,
          mainTitleAfterOlderPeer: mainSheet.topics[mainSheet.rootTopicId].title,
        };
      })()`);
      expect(conflictResolved.savedNewId).toBeTruthy();
      expect(srv.diskWorkbooks.has(conflictResolved.savedNewId!)).toBe(true);
      expect(
        getActiveSheet(srv.diskWorkbooks.get(conflictResolved.savedNewId!)!).topics[
          getActiveSheet(srv.diskWorkbooks.get(conflictResolved.savedNewId!)!).rootTopicId
        ].title
      ).toBe('本機未確認 B2');
      expect(conflictResolved.adoptedBgTitle).toBe('他視窗衝突改名 C2');
      expect(conflictResolved.mainTitleAfterOlderPeer).toBe('本機未確認 B1');
    } finally {
      cdp.close();
    }
  }, 90000);

  it('R3: verifies milestone save-as-new across all 5 outcomes by its own ID (with retry dedup, export, and reopen read-back) and same-pattern creation paths', async () => {
    const { cdp, srv } = await startCoreHarness();
    try {
      const srcWb = createBlankWorkbook('來源工作簿');
      srcWb.id = 'wb_r3_src';
      srcWb.revision = 3;
      const srcSheet = getActiveSheet(srcWb);
      srcSheet.topics[srcSheet.rootTopicId].title = '來源主節點';
      srv.diskWorkbooks.set(srcWb.id, structuredClone(srcWb));

      const snapWb = structuredClone(srcWb);
      getActiveSheet(snapWb).topics[getActiveSheet(snapWb).rootTopicId].title = '快照節點內容';
      const snapRecord: WorkbookSnapshotRecord = {
        meta: {
          id: 'snap_r3_01',
          workbookId: srcWb.id,
          workbookName: srcWb.name,
          createdAt: Date.now() - 5000,
          trigger: 'manual',
          label: '里程碑 V1',
          pinned: true,
          sheetCount: 1,
          topicCount: 1,
          linkCount: 0,
          sizeBytes: 512,
          contentHash: computeWorkbookContentHash(snapWb),
        },
        workbook: snapWb,
      };
      srv.snapshotsByWb.set(srcWb.id, [snapRecord]);

      await cdp.evaluate(`(async () => {
        await window.__core.store.getState().initApp();
        return true;
      })()`);

      // Outcome 1: Dual failure (disk 500 + IDB failure) — MUST NOT inherit source diskSynced, MUST keep drawer open & offer retry/export.
      srv.setAllPutMode('offline-500');
      const dualFail = await cdp.evaluate<{
        clickedSaveAsNew: boolean;
        drawerStillOpen: boolean;
        activeId: string;
        toast: string | null;
        hasRetryBtn: boolean;
        hasExportBtn: boolean;
        exportWorked: boolean;
        diskSynced: boolean;
      }>(`(async () => {
        window.__coreFailIdbWrites = true;
        window.__coreExports.length = 0;
        window.__setDrawerOpen(true);
        await new Promise((r) => setTimeout(r, 200));
        const item = document.querySelector('[data-history-drawer="open"] [role="button"]');
        if (item) item.click();
        await new Promise((r) => setTimeout(r, 250));
        const btn = document.querySelector('[data-save-snapshot-copy]');
        const clickedSaveAsNew = Boolean(btn);
        if (btn) btn.click();
        await new Promise((r) => setTimeout(r, 250));
        const exportBtn = document.querySelector('[data-save-copy-export]');
        if (exportBtn) exportBtn.click();
        await new Promise((r) => setTimeout(r, 150));
        const st = window.__core.store.getState();
        return {
          clickedSaveAsNew,
          drawerStillOpen: window.__isDrawerOpen(),
          activeId: st.workbook.id,
          toast: st.toastMessage,
          hasRetryBtn: Boolean(document.querySelector('[data-save-copy-retry]')),
          hasExportBtn: Boolean(exportBtn),
          exportWorked: window.__coreExports.length > 0 && window.__coreExports[0].text.includes('快照節點內容'),
          diskSynced: st.diskSynced,
        };
      })()`);
      expect(dualFail.clickedSaveAsNew).toBe(true);
      expect(dualFail.drawerStillOpen).toBe(true);
      expect(dualFail.activeId).toBe('wb_r3_src');
      expect(dualFail.hasRetryBtn).toBe(true);
      expect(dualFail.hasExportBtn).toBe(true);
      expect(dualFail.exportWorked).toBe(true);
      expect(dualFail.toast).not.toContain('已將快照另存為新檔案');

      // Outcome 2: Lost-ack (disk actually writes the new ID, then drops socket!) — retry MUST reconcile same ID without creating a 2nd disk file!
      srv.setAllPutMode('lost-ack-write');
      srv.putLog.length = 0;
      const lostAckStep = await cdp.evaluate<{
        drawerStillOpen: boolean;
        activeId: string;
        diskIdsCount: number;
      }>(`(async () => {
        window.__coreFailIdbWrites = false;
        const retryBtn = document.querySelector('[data-save-copy-retry]');
        if (retryBtn) retryBtn.click();
        await new Promise((r) => setTimeout(r, 300));
        return {
          drawerStillOpen: window.__isDrawerOpen(),
          activeId: window.__core.store.getState().workbook.id,
          diskIdsCount: 0,
        };
      })()`);
      expect(lostAckStep.drawerStillOpen).toBe(true);
      expect(lostAckStep.activeId).toBe('wb_r3_src');
      const createdIdsAfterLostAck = Array.from(srv.diskWorkbooks.keys()).filter((id) => id !== 'wb_r3_src');
      expect(createdIdsAfterLostAck).toHaveLength(1);
      const lostAckNewId = createdIdsAfterLostAck[0];

      // Retry again now that server responds normally: MUST reconcile existing disk file (0 extra disk files!).
      srv.setAllPutMode('ok');
      const afterLostAckRetry = await cdp.evaluate<{
        drawerOpen: boolean;
        activeId: string;
        diskSynced: boolean;
      }>(`(async () => {
        const retryBtn = document.querySelector('[data-save-copy-retry]');
        if (retryBtn) retryBtn.click();
        await new Promise((r) => setTimeout(r, 300));
        const st = window.__core.store.getState();
        return { drawerOpen: window.__isDrawerOpen(), activeId: st.workbook.id, diskSynced: st.diskSynced };
      })()`);
      expect(afterLostAckRetry.drawerOpen).toBe(false);
      expect(afterLostAckRetry.activeId).toBe(lostAckNewId);
      expect(afterLostAckRetry.diskSynced).toBe(true);
      const allCreatedAfterRetry = Array.from(srv.diskWorkbooks.keys()).filter((id) => id !== 'wb_r3_src');
      expect(allCreatedAfterRetry).toEqual([lostAckNewId]);

      // Outcome 3: Local-only (disk 500, IDB succeeds) — must NOT inherit source diskSynced=true, toolbar shows local-only,
      // reopen from same IDB retains it as local-only, and retry writes the SAME new ID without duplication!
      srv.setAllPutMode('offline-500');
      const localOnly = await cdp.evaluate<{
        newId: string;
        diskSynced: boolean;
        hasPendingSave: boolean;
        badgeText: string;
        badgeColor: string;
      }>(`(async () => {
        window.__coreFailIdbWrites = false;
        await window.__core.store.getState().openWorkbook('wb_r3_src');
        await window.__core.store.getState().saveSnapshotAsNewWorkbook(${JSON.stringify(snapRecord)});
        const st = window.__core.store.getState();
        const badge = window.__core.readSaveBadge();
        return {
          newId: st.workbook.id,
          diskSynced: st.diskSynced,
          hasPendingSave: st.hasPendingSave,
          badgeText: badge ? badge.text : '',
          badgeColor: badge ? badge.color : '',
        };
      })()`);
      expect(localOnly.newId).not.toBe('wb_r3_src');
      expect(localOnly.diskSynced).toBe(false);
      expect(localOnly.hasPendingSave).toBe(true);
      expect(localOnly.badgeText).toBe('僅本機');
      expect(localOnly.badgeColor).toBe('rgb(3, 105, 161)');
      expect(srv.diskWorkbooks.has(localOnly.newId)).toBe(false);

      // Reload same browser profile -> local-only new workbook is retained & still flagged local-only; retrying writes SAME ID!
      await reloadCorePage(cdp);
      const localOnlyReopened = await cdp.evaluate<{
        activeId: string;
        rootTitle: string;
        badgeText: string;
        diskSynced: boolean;
      }>(`(async () => {
        await window.__core.store.getState().initApp();
        const st = window.__core.store.getState();
        const sheet = window.__core.getActiveSheet(st.workbook);
        const badge = window.__core.readSaveBadge();
        return {
          activeId: st.workbook.id,
          rootTitle: sheet.topics[sheet.rootTopicId].title,
          badgeText: badge ? badge.text : '',
          diskSynced: st.diskSynced,
        };
      })()`);
      expect(localOnlyReopened.activeId).toBe(localOnly.newId);
      expect(localOnlyReopened.rootTitle).toBe('快照節點內容');
      expect(localOnlyReopened.badgeText).toBe('僅本機');
      expect(localOnlyReopened.diskSynced).toBe(false);

      // Now disk recovers -> retry saves the EXACT SAME localOnly.newId without creating a duplicate!
      srv.setAllPutMode('ok');
      const diskCountBeforeRetry = srv.diskWorkbooks.size;
      const localOnlyRetried = await cdp.evaluate<{ ok: boolean; diskSynced: boolean; badgeText: string }>(`(async () => {
        const ok = await window.__core.store.getState().retryPendingSave(${JSON.stringify(localOnly.newId)});
        const st = window.__core.store.getState();
        const badge = window.__core.readSaveBadge();
        return { ok, diskSynced: st.diskSynced, badgeText: badge ? badge.text : '' };
      })()`);
      expect(localOnlyRetried.ok).toBe(true);
      expect(localOnlyRetried.diskSynced).toBe(true);
      expect(localOnlyRetried.badgeText).toBe('已儲存');
      expect(srv.diskWorkbooks.has(localOnly.newId)).toBe(true);
      expect(srv.diskWorkbooks.size).toBe(diskCountBeforeRetry + 1);

      // Outcome 4: Disk-only (disk 200, IDB fails) — disk has the new file, reopen from disk reads it back cleanly!
      srv.setAllPutMode('ok');
      const diskOnly = await cdp.evaluate<{ newId: string; toast: string | null; outcome: string }>(`(async () => {
        await window.__core.store.getState().openWorkbook('wb_r3_src');
        window.__coreFailIdbWrites = true;
        const res = await window.__core.store.getState().saveSnapshotAsNewWorkbook(${JSON.stringify(snapRecord)});
        window.__coreFailIdbWrites = false;
        const st = window.__core.store.getState();
        return { newId: st.workbook.id, toast: st.toastMessage, outcome: res.outcome };
      })()`);
      expect(diskOnly.newId).not.toBe('wb_r3_src');
      expect(diskOnly.outcome).toBe('disk-only');
      expect(srv.diskWorkbooks.has(diskOnly.newId)).toBe(true);
      expect(diskOnly.toast).toContain('瀏覽器本機快取寫入失敗');

      // Outcome 5: Both succeed — disk and IDB both match the new ID, toolbar green!
      const bothOk = await cdp.evaluate<{ newId: string; outcome: string; idbExists: boolean; badgeText: string }>(`(async () => {
        await window.__core.store.getState().openWorkbook('wb_r3_src');
        const res = await window.__core.store.getState().saveSnapshotAsNewWorkbook(${JSON.stringify(snapRecord)});
        const idbWb = await window.__core.readRawIdbWorkbook(res.workbookId);
        const badge = window.__core.readSaveBadge();
        return {
          newId: res.workbookId,
          outcome: res.outcome,
          idbExists: Boolean(idbWb && idbWb.id === res.workbookId),
          badgeText: badge ? badge.text : '',
        };
      })()`);
      expect(bothOk.outcome).toBe('both-succeeded');
      expect(bothOk.idbExists).toBe(true);
      expect(bothOk.badgeText).toBe('已儲存');
      expect(srv.diskWorkbooks.has(bothOk.newId)).toBe(true);

      // Same-pattern creation paths (createNewWorkbook, createWorkbookFromTemplate, duplicateWorkbook) under disk failure:
      // NONE of them may inherit source diskSynced=true!
      srv.setAllPutMode('offline-500');
      const creationChecks = await cdp.evaluate<{
        newWbDiskSynced: boolean;
        tplDiskSynced: boolean;
        dupDiskSynced: boolean;
      }>(`(async () => {
        const st = window.__core.store.getState();
        await st.openWorkbook('wb_r3_src');
        await st.createNewWorkbook('新建失敗測試');
        const newWbDiskSynced = window.__core.store.getState().diskSynced;
        await st.openWorkbook('wb_r3_src');
        await st.createWorkbookFromTemplate('project-roadmap');
        const tplDiskSynced = window.__core.store.getState().diskSynced;
        await st.openWorkbook('wb_r3_src');
        await st.duplicateWorkbook('wb_r3_src');
        const dupDiskSynced = window.__core.store.getState().diskSynced;
        return { newWbDiskSynced, tplDiskSynced, dupDiskSynced };
      })()`);
      expect(creationChecks.newWbDiskSynced).toBe(false);
      expect(creationChecks.tplDiskSynced).toBe(false);
      expect(creationChecks.dupDiskSynced).toBe(false);
    } finally {
      cdp.close();
    }
  }, 90000);

  it('R2: verifies wide-screen TopToolbar visible text & computed color across idle/saving/local-only/unconfirmed/failed/saved, cross-workbook warning persistence, and stale-response protection', async () => {
    const { cdp, srv } = await startCoreHarness();
    try {
      const wbA = createBlankWorkbook('工具列檔案 A');
      wbA.id = 'wb_r2_a';
      wbA.revision = 1;
      const wbB = createBlankWorkbook('工具列檔案 B');
      wbB.id = 'wb_r2_b';
      wbB.revision = 1;
      srv.diskWorkbooks.set(wbA.id, structuredClone(wbA));
      srv.diskWorkbooks.set(wbB.id, structuredClone(wbB));

      // 1. Before init (saveStatus === 'idle'): badge MUST be visible on 1600px wide screen and MUST NOT show green "已儲存"!
      const idleBadge = await cdp.evaluate<{
        text: string;
        display: string;
        color: string;
        width: number;
      } | null>(`(() => {
        window.__core.store.setState({ saveStatus: 'idle', hasPendingSave: false, diskSynced: false });
        return window.__core.readSaveBadge();
      })()`);
      expect(idleBadge).not.toBeNull();
      expect(idleBadge!.display).not.toBe('none');
      expect(idleBadge!.width).toBeGreaterThan(0);
      expect(idleBadge!.text).not.toBe('已儲存');
      expect(idleBadge!.text).not.toBe('Saved');
      expect(idleBadge!.color).not.toBe('rgb(5, 150, 105)');

      // 2. Init cleanly -> green "已儲存"
      const savedBadge = await cdp.evaluate<{ text: string; color: string } | null>(`(async () => {
        await window.__core.store.getState().initApp();
        await window.__core.store.getState().openWorkbook('wb_r2_b');
        await window.__core.store.getState().openWorkbook('wb_r2_a');
        return window.__core.readSaveBadge();
      })()`);
      expect(savedBadge!.text).toBe('已儲存');
      expect(savedBadge!.color).toBe('rgb(5, 150, 105)');

      // 3. Workbook A fails push (local-only / failed) -> badge MUST NOT be green "已儲存"
      srv.setPushMode('wb_r2_a', 'offline-500');
      const failedABadge = await cdp.evaluate<{ text: string; color: string; statusAttr: string | null } | null>(`(async () => {
        const wb = window.__core.store.getState().workbook;
        const sheet = window.__core.getActiveSheet(wb);
        window.__core.store.getState().updateTopicTitle(sheet.rootTopicId, 'A 失敗編輯', true);
        await window.__core.store.getState().flushPendingSave();
        return window.__core.readSaveBadge();
      })()`);
      expect(failedABadge!.text).not.toBe('已儲存');
      expect(failedABadge!.color).not.toBe('rgb(5, 150, 105)');

      // 4. Switch to Workbook B and save B successfully -> B's success MUST NOT clear A's warning!
      srv.setPushMode('wb_r2_b', 'ok');
      const afterBSaveBadge = await cdp.evaluate<{ text: string; color: string; hasPendingSave: boolean }>(`(async () => {
        await window.__core.store.getState().openWorkbook('wb_r2_b');
        const wb = window.__core.store.getState().workbook;
        const sheet = window.__core.getActiveSheet(wb);
        window.__core.store.getState().updateTopicTitle(sheet.rootTopicId, 'B 成功編輯', true);
        await window.__core.store.getState().flushPendingSave();
        const badge = window.__core.readSaveBadge();
        return {
          text: badge ? badge.text : '',
          color: badge ? badge.color : '',
          hasPendingSave: window.__core.store.getState().hasPendingSave,
        };
      })()`);
      expect(afterBSaveBadge.hasPendingSave).toBe(true);
      expect(afterBSaveBadge.text).not.toBe('已儲存');
      expect(afterBSaveBadge.color).not.toBe('rgb(5, 150, 105)');

      // 5. Workbook A encounters lost-ack -> badge distinguishes unconfirmed (未確認) with distinct orange color
      srv.setPushMode('wb_r2_a', 'lost-ack-write');
      const unconfirmedBadge = await cdp.evaluate<{ text: string; color: string; statusAttr: string | null } | null>(`(async () => {
        await window.__core.store.getState().openWorkbook('wb_r2_a');
        await window.__core.store.getState().flushPendingSave();
        return window.__core.readSaveBadge();
      })()`);
      expect(unconfirmedBadge!.statusAttr).toBe('unconfirmed');
      expect(unconfirmedBadge!.text).toBe('未確認');
      expect(unconfirmedBadge!.color).toBe('rgb(194, 65, 12)');
      expect(unconfirmedBadge!.color).not.toBe('rgb(5, 150, 105)');

      // 6. Stale response from older generation of A arrives AFTER a newer edit on A fails -> MUST NOT clear warning!
      srv.setPushMode('wb_r2_a', 'ok');
      const paused = srv.pausePushFor('wb_r2_a');
      const stalePromise = cdp.evaluate<void>(`(async () => {
        const wb = window.__core.store.getState().workbook;
        const sheet = window.__core.getActiveSheet(wb);
        window.__core.store.getState().updateTopicTitle(sheet.rootTopicId, 'A 舊世代編輯', true);
        void window.__core.store.getState().flushPendingSave();
      })()`);
      const pausedReq = await paused;
      await stalePromise;
      // While older push is in-flight, make a newer edit on A and reject the next push!
      srv.setPushMode('wb_r2_a', 'offline-500');
      await cdp.evaluate(`(() => {
        const wb = window.__core.store.getState().workbook;
        const sheet = window.__core.getActiveSheet(wb);
        window.__core.store.getState().updateTopicTitle(sheet.rootTopicId, 'A 新世代待存', true);
        return true;
      })()`);
      // Release the older push response (succeeds for old generation), then wait for newer generation to fail!
      pausedReq.release();
      await sleep(500);
      const afterStaleBadge = await cdp.evaluate<{ text: string; color: string; hasPendingSave: boolean }>(`(() => {
        const badge = window.__core.readSaveBadge();
        return {
          text: badge ? badge.text : '',
          color: badge ? badge.color : '',
          hasPendingSave: window.__core.store.getState().hasPendingSave,
        };
      })()`);
      expect(afterStaleBadge.hasPendingSave).toBe(true);
      expect(afterStaleBadge.text).not.toBe('已儲存');
      expect(afterStaleBadge.color).not.toBe('rgb(5, 150, 105)');

      // 7. Retry A succeeds -> warning clears and toolbar turns green "已儲存", disk read-back matches latest edit!
      srv.setPushMode('wb_r2_a', 'ok');
      const recoveredBadge = await cdp.evaluate<{ text: string; color: string; hasPendingSave: boolean }>(`(async () => {
        await window.__core.store.getState().flushPendingSave(true);
        const badge = window.__core.readSaveBadge();
        return {
          text: badge ? badge.text : '',
          color: badge ? badge.color : '',
          hasPendingSave: window.__core.store.getState().hasPendingSave,
        };
      })()`);
      expect(recoveredBadge.hasPendingSave).toBe(false);
      expect(recoveredBadge.text).toBe('已儲存');
      expect(recoveredBadge.color).toBe('rgb(5, 150, 105)');
      const diskA = srv.diskWorkbooks.get('wb_r2_a')!;
      expect(getActiveSheet(diskA).topics[getActiveSheet(diskA).rootTopicId].title).toBe('A 新世代待存');
    } finally {
      cdp.close();
    }
  }, 90000);

  it('Backend-return A: list failure preserves synced cache & unconfirmed drafts, never creates a local welcome workbook without cache, keeps retryable failure, and keeps normal empty list behavior', async () => {
    // Subcase 1: No cache + 503 list failure -> MUST NOT write a welcome workbook to IDB or disk; keeps retryable failure; recovers cleanly when list succeeds.
    {
      const { cdp, srv } = await startCoreHarness();
      try {
        const realDiskWb = createBlankWorkbook('真實磁碟檔案');
        realDiskWb.id = 'wb_list_real';
        realDiskWb.revision = 2;
        getActiveSheet(realDiskWb).topics[getActiveSheet(realDiskWb).rootTopicId].title = '真實磁碟根節點';
        srv.diskWorkbooks.set(realDiskWb.id, structuredClone(realDiskWb));
        srv.setListMode('error-503');

        const onListFail = await cdp.evaluate<{
          idbKeys: string[];
          listCount: number;
          listLoadError: string | null;
          saveState: string;
          diskSynced: boolean;
          badgeText: string;
        }>(`(async () => {
          await window.__core.store.getState().initApp();
          const st = window.__core.store.getState();
          const idbKeys = await window.__core.listRawIdbWorkbookIds();
          const badge = window.__core.readSaveBadge();
          return {
            idbKeys,
            listCount: st.workbookList.length,
            listLoadError: st.listLoadError ?? null,
            saveState: st.saveState,
            diskSynced: st.diskSynced,
            badgeText: badge ? badge.text : '',
          };
        })()`);

        expect(onListFail.idbKeys).toEqual([]);
        expect(onListFail.listCount).toBe(0);
        expect(onListFail.listLoadError).toBeTruthy();
        expect(onListFail.saveState).toBe('failed');
        expect(onListFail.diskSynced).toBe(false);
        expect(onListFail.badgeText).toBe('儲存失敗');
        expect(srv.putLog).toHaveLength(0);
        expect(srv.pushLog).toHaveLength(0);

        // Disk list recovers -> retry loads real disk workbook cleanly!
        srv.setListMode('ok');
        const afterRetry = await cdp.evaluate<{
          activeId: string;
          rootTitle: string;
          listLoadError: string | null;
          diskSynced: boolean;
          badgeText: string;
        }>(`(async () => {
          await window.__core.store.getState().retryPendingSave();
          const st = window.__core.store.getState();
          const sheet = window.__core.getActiveSheet(st.workbook);
          const badge = window.__core.readSaveBadge();
          return {
            activeId: st.workbook.id,
            rootTitle: sheet.topics[sheet.rootTopicId].title,
            listLoadError: st.listLoadError ?? null,
            diskSynced: st.diskSynced,
            badgeText: badge ? badge.text : '',
          };
        })()`);
        expect(afterRetry.activeId).toBe('wb_list_real');
        expect(afterRetry.rootTitle).toBe('真實磁碟根節點');
        expect(afterRetry.listLoadError).toBeNull();
        expect(afterRetry.diskSynced).toBe(true);
        expect(afterRetry.badgeText).toBe('已儲存');
      } finally {
        cdp.close();
      }
    }

    // Subcase 2: Synced cache + unconfirmed draft both exist in IndexedDB -> reload under 503 list & single-file read failure preserves BOTH!
    {
      const { cdp, srv } = await startCoreHarness();
      try {
        const wbSynced = createBlankWorkbook('已同步快取檔');
        wbSynced.id = 'wb_list_synced';
        wbSynced.revision = 1;
        getActiveSheet(wbSynced).topics[getActiveSheet(wbSynced).rootTopicId].title = '已同步內容 S1';
        const wbDirty = createBlankWorkbook('未確認草稿檔');
        wbDirty.id = 'wb_list_dirty';
        wbDirty.revision = 1;
        getActiveSheet(wbDirty).topics[getActiveSheet(wbDirty).rootTopicId].title = '原始內容 D0';
        srv.diskWorkbooks.set(wbSynced.id, structuredClone(wbSynced));
        srv.diskWorkbooks.set(wbDirty.id, structuredClone(wbDirty));

        await cdp.evaluate(`(async () => {
          const st = window.__core.store.getState();
          await st.initApp();
          await st.openWorkbook('wb_list_synced');
          await st.openWorkbook('wb_list_dirty');
          return true;
        })()`);

        srv.setPushMode('wb_list_dirty', 'offline-500');
        await cdp.evaluate(`(async () => {
          const wb = window.__core.store.getState().workbook;
          const sheet = window.__core.getActiveSheet(wb);
          window.__core.store.getState().updateTopicTitle(sheet.rootTopicId, '未確認草稿 D1', true);
          await window.__core.store.getState().flushPendingSave();
          return true;
        })()`);

        // Now server list AND file reads fail with 503 (e.g. locked/corrupt/unreadable directory).
        srv.setListMode('error-503');
        srv.setGetMode('wb_list_synced', 'error-503');
        srv.setGetMode('wb_list_dirty', 'error-503');

        await reloadCorePage(cdp);
        const on503Reload = await cdp.evaluate<{
          summaryIds: string[];
          syncedTitle: string | null;
          dirtyTitle: string | null;
          listLoadError: string | null;
          diskSynced: boolean;
          idbKeys: string[];
        }>(`(async () => {
          await window.__core.store.getState().initApp();
          const st = window.__core.store.getState();
          const titleOf = (wb) => wb ? window.__core.getActiveSheet(wb).topics[window.__core.getActiveSheet(wb).rootTopicId].title : null;
          return {
            summaryIds: st.workbookList.map((w) => w.id).sort(),
            syncedTitle: titleOf(st.openWorkbooks['wb_list_synced']),
            dirtyTitle: titleOf(st.openWorkbooks['wb_list_dirty']),
            listLoadError: st.listLoadError ?? null,
            diskSynced: st.diskSynced,
            idbKeys: (await window.__core.listRawIdbWorkbookIds()).sort(),
          };
        })()`);

        expect(on503Reload.summaryIds).toEqual(['wb_list_dirty', 'wb_list_synced']);
        expect(on503Reload.syncedTitle).toBe('已同步內容 S1');
        expect(on503Reload.dirtyTitle).toBe('未確認草稿 D1');
        expect(on503Reload.listLoadError).toBeTruthy();
        expect(on503Reload.diskSynced).toBe(false);
        expect(on503Reload.idbKeys).toEqual(['wb_list_dirty', 'wb_list_synced']);
      } finally {
        cdp.close();
      }
    }

    // Subcase 3: Normal complete empty list (200 summaries: []) keeps existing welcome-workbook initialization behavior.
    {
      const { cdp, srv } = await startCoreHarness();
      try {
        const emptyOk = await cdp.evaluate<{
          listCount: number;
          diskSynced: boolean;
          listLoadError: string | null;
          badgeText: string;
        }>(`(async () => {
          await window.__core.store.getState().initApp();
          const st = window.__core.store.getState();
          const badge = window.__core.readSaveBadge();
          return {
            listCount: st.workbookList.length,
            diskSynced: st.diskSynced,
            listLoadError: st.listLoadError ?? null,
            badgeText: badge ? badge.text : '',
          };
        })()`);
        expect(emptyOk.listCount).toBe(1);
        expect(emptyOk.diskSynced).toBe(true);
        expect(emptyOk.listLoadError).toBeNull();
        expect(emptyOk.badgeText).toBe('已儲存');
        expect(srv.diskWorkbooks.size).toBe(1);
      } finally {
        cdp.close();
      }
    }
  }, 90000);

  it('Backend-return B: unconfirmed read-error pauses push, pendingCreate lost-ack divergent read preserves both versions, same-rev without base never blind-pushes, 409 PUSH_CONFLICT preserves both + toast, exact content required for saved, and deleted stays non-resurrected', async () => {
    const { cdp, srv } = await startCoreHarness();
    try {
      const wb1 = createBlankWorkbook('失回執讀失敗檔');
      wb1.id = 'wb_ret_b1';
      wb1.revision = 1;
      getActiveSheet(wb1).topics[getActiveSheet(wb1).rootTopicId].title = '原稿 B1-0';
      const wb409 = createBlankWorkbook('衝突 409 檔');
      wb409.id = 'wb_ret_409';
      wb409.revision = 1;
      getActiveSheet(wb409).topics[getActiveSheet(wb409).rootTopicId].title = '原稿 409-0';
      const wbDel = createBlankWorkbook('刪檔失回執');
      wbDel.id = 'wb_ret_del';
      wbDel.revision = 1;
      getActiveSheet(wbDel).topics[getActiveSheet(wbDel).rootTopicId].title = '原稿 Del-0';

      for (const wb of [wb1, wb409, wbDel]) {
        srv.diskWorkbooks.set(wb.id, structuredClone(wb));
      }

      await cdp.evaluate(`(async () => {
        const st = window.__core.store.getState();
        await st.initApp();
        await st.openWorkbook('wb_ret_409');
        await st.openWorkbook('wb_ret_del');
        await st.openWorkbook('wb_ret_b1');
        return true;
      })()`);

      // B1: Unconfirmed lost-ack write -> retry encounters GET 503 read failure -> MUST keep draft & unconfirmed, ZERO blind push!
      srv.setPushMode('wb_ret_b1', 'drop-no-write');
      await cdp.evaluate(`(async () => {
        const wb = window.__core.store.getState().workbook;
        const sheet = window.__core.getActiveSheet(wb);
        window.__core.store.getState().updateTopicTitle(sheet.rootTopicId, '未確認草稿 B1-1', true);
        await window.__core.store.getState().flushPendingSave();
        return true;
      })()`);

      srv.pushLog.length = 0;
      srv.putLog.length = 0;
      srv.setPushMode('wb_ret_b1', 'ok');
      srv.setGetMode('wb_ret_b1', 'error-503');
      const b1ReadFail = await cdp.evaluate<{
        retryOk: boolean;
        status: string | null;
        rootTitle: string;
        badgeText: string;
      }>(`(async () => {
        const retryOk = await window.__core.store.getState().retryPendingSave('wb_ret_b1');
        const st = window.__core.store.getState();
        const sheet = window.__core.getActiveSheet(st.openWorkbooks['wb_ret_b1']);
        const badge = window.__core.readSaveBadge();
        return {
          retryOk,
          status: st.workbookSaveStates['wb_ret_b1']?.status ?? null,
          rootTitle: sheet.topics[sheet.rootTopicId].title,
          badgeText: badge ? badge.text : '',
        };
      })()`);
      expect(b1ReadFail.retryOk).toBe(false);
      expect(b1ReadFail.status).toBe('unconfirmed');
      expect(b1ReadFail.rootTitle).toBe('未確認草稿 B1-1');
      expect(b1ReadFail.badgeText).toBe('未確認');
      expect(srv.pushLog.filter((p) => p.workbookId === 'wb_ret_b1')).toHaveLength(0);
      expect(srv.putLog.filter((p) => p.workbookId === 'wb_ret_b1')).toHaveLength(0);

      // B5a: Disk holds same topic title EXCEPT different workbook.extensions -> MUST NOT falsely mark saved!
      srv.setGetMode('wb_ret_b1', 'ok');
      const diskDiffExt = structuredClone(srv.diskWorkbooks.get('wb_ret_b1')!);
      getActiveSheet(diskDiffExt).topics[getActiveSheet(diskDiffExt).rootTopicId].title = '未確認草稿 B1-1';
      diskDiffExt.extensions = { otherWindow: { flag: true } };
      diskDiffExt.revision = 2;
      srv.diskWorkbooks.set('wb_ret_b1', diskDiffExt);
      srv.pushLog.length = 0;
      const b5DiffExt = await cdp.evaluate<{
        status: string | null;
        hasRemoteConflict: boolean;
      }>(`(async () => {
        await window.__core.store.getState().retryPendingSave('wb_ret_b1');
        const st = window.__core.store.getState();
        const entry = st.workbookSaveStates['wb_ret_b1'];
        return {
          status: entry?.status ?? null,
          hasRemoteConflict: Boolean(entry?.conflictRemoteWorkbook),
        };
      })()`);
      expect(b5DiffExt.status).not.toBe('saved');
      expect(b5DiffExt.status).toBe('conflict');
      expect(b5DiffExt.hasRemoteConflict).toBe(true);
      expect(srv.pushLog.filter((p) => p.workbookId === 'wb_ret_b1')).toHaveLength(0);
      // Clean up wb_ret_b1 by adopting disk so subsequent badge assertions stay focused
      await cdp.evaluate(`window.__core.store.getState().adoptConflictRemoteWorkbook('wb_ret_b1')`);

      // B2: pendingCreate lost-ack -> another window edits that new file on disk (even at SAME revision=1!) -> retry MUST preserve BOTH versions in conflict, NEVER push with draft revision!
      srv.setAllPutMode('lost-ack-write');
      const createdUnconfirmed = await cdp.evaluate<{
        newId: string;
        outcome: string;
        status: string | null;
      }>(`(async () => {
        const res = await window.__core.store.getState().createNewWorkbook('新建失回執 V1');
        const st = window.__core.store.getState();
        return {
          newId: res.workbookId,
          outcome: res.outcome,
          status: st.workbookSaveStates[res.workbookId]?.status ?? null,
        };
      })()`);
      expect(createdUnconfirmed.outcome).toBe('unknown');
      expect(createdUnconfirmed.status).toBe('unconfirmed');
      const newId = createdUnconfirmed.newId;
      expect(srv.diskWorkbooks.has(newId)).toBe(true);

      // Another window modifies disk copy of newId at SAME revision=1!
      const otherWindowWb = structuredClone(srv.diskWorkbooks.get(newId)!);
      otherWindowWb.revision = 1;
      getActiveSheet(otherWindowWb).topics[getActiveSheet(otherWindowWb).rootTopicId].title = '別窗先寫入內容 V2';
      srv.diskWorkbooks.set(newId, otherWindowWb);

      srv.setAllPutMode('ok');
      srv.pushLog.length = 0;
      srv.putLog.length = 0;
      const b2Conflict = await cdp.evaluate<{
        retryOk: boolean;
        status: string | null;
        localName: string | null;
        remoteTitle: string | null;
        toast: string | null;
      }>(`(async () => {
        const retryOk = await window.__core.store.getState().retryPendingSave(${JSON.stringify(newId)});
        const st = window.__core.store.getState();
        const entry = st.workbookSaveStates[${JSON.stringify(newId)}];
        const remote = entry?.conflictRemoteWorkbook;
        return {
          retryOk,
          status: entry?.status ?? null,
          localName: entry?.conflictLocalWorkbook?.name ?? null,
          remoteTitle: remote ? window.__core.getActiveSheet(remote).topics[window.__core.getActiveSheet(remote).rootTopicId].title : null,
          toast: st.toastMessage,
        };
      })()`);
      expect(b2Conflict.retryOk).toBe(false);
      expect(b2Conflict.status).toBe('conflict');
      expect(b2Conflict.localName).toBe('新建失回執 V1');
      expect(b2Conflict.remoteTitle).toBe('別窗先寫入內容 V2');
      // Disk MUST NOT have been overwritten by V1!
      expect(srv.pushLog.filter((p) => p.workbookId === newId)).toHaveLength(0);
      expect(srv.putLog.filter((p) => p.workbookId === newId)).toHaveLength(0);
      expect(
        getActiveSheet(srv.diskWorkbooks.get(newId)!).topics[
          getActiveSheet(srv.diskWorkbooks.get(newId)!).rootTopicId
        ].title
      ).toBe('別窗先寫入內容 V2');

      // Reload SAME isolated browser profile -> BOTH versions of newId STILL preserved as conflict!
      await reloadCorePage(cdp);
      const b2AfterReload = await cdp.evaluate<{
        status: string | null;
        localName: string | null;
        remoteTitle: string | null;
      }>(`(async () => {
        await window.__core.store.getState().initApp();
        await window.__core.store.getState().openWorkbook(${JSON.stringify(newId)});
        const st = window.__core.store.getState();
        const entry = st.workbookSaveStates[${JSON.stringify(newId)}];
        const remote = entry?.conflictRemoteWorkbook;
        return {
          status: entry?.status ?? null,
          localName: entry?.conflictLocalWorkbook?.name ?? null,
          remoteTitle: remote ? window.__core.getActiveSheet(remote).topics[window.__core.getActiveSheet(remote).rootTopicId].title : null,
        };
      })()`);
      expect(b2AfterReload.status).toBe('conflict');
      expect(b2AfterReload.localName).toBe('新建失回執 V1');
      expect(b2AfterReload.remoteTitle).toBe('別窗先寫入內容 V2');
      await cdp.evaluate(`window.__core.store.getState().adoptConflictRemoteWorkbook(${JSON.stringify(newId)})`);

      // B3: Same revision (rev 1), different content, NO trusted syncedBaseWorkbooks -> MUST NOT blind-push with draft revision; preserves both versions!
      const wbSameRevDisk = createBlankWorkbook('同版無基準磁碟');
      wbSameRevDisk.id = 'wb_ret_samerev';
      wbSameRevDisk.revision = 1;
      getActiveSheet(wbSameRevDisk).topics[getActiveSheet(wbSameRevDisk).rootTopicId].title = '磁碟同版內容 R1-Disk';
      srv.diskWorkbooks.set(wbSameRevDisk.id, structuredClone(wbSameRevDisk));

      const wbSameRevDraft = structuredClone(wbSameRevDisk);
      getActiveSheet(wbSameRevDraft).topics[getActiveSheet(wbSameRevDraft).rootTopicId].title = '本機同版異稿 R1-Draft';
      srv.pushLog.length = 0;
      srv.putLog.length = 0;
      const b3Res = await cdp.evaluate<{
        status: string | null;
        localTitle: string | null;
        remoteTitle: string | null;
      }>(`(async () => {
        const st = window.__core.store;
        const draft = ${JSON.stringify(wbSameRevDraft)};
        // Seed draft with revision=1 and NO syncedBaseWorkbooks entry!
        const nextBase = { ...st.getState().syncedBaseWorkbooks };
        delete nextBase[draft.id];
        st.setState({
          workbook: draft,
          openWorkbooks: { ...st.getState().openWorkbooks, [draft.id]: draft },
          openWorkbookIds: [...st.getState().openWorkbookIds, draft.id],
          syncedBaseWorkbooks: nextBase,
          hasPendingSave: true,
          diskSynced: false,
        });
        await st.getState().flushPendingSave();
        const fresh = st.getState();
        const entry = fresh.workbookSaveStates[draft.id];
        const remote = entry?.conflictRemoteWorkbook;
        const local = entry?.conflictLocalWorkbook;
        return {
          status: entry?.status ?? null,
          localTitle: local ? window.__core.getActiveSheet(local).topics[window.__core.getActiveSheet(local).rootTopicId].title : null,
          remoteTitle: remote ? window.__core.getActiveSheet(remote).topics[window.__core.getActiveSheet(remote).rootTopicId].title : null,
        };
      })()`);
      expect(b3Res.status).toBe('conflict');
      expect(b3Res.localTitle).toBe('本機同版異稿 R1-Draft');
      expect(b3Res.remoteTitle).toBe('磁碟同版內容 R1-Disk');
      expect(srv.pushLog.filter((p) => p.workbookId === 'wb_ret_samerev')).toHaveLength(0);
      expect(srv.putLog.filter((p) => p.workbookId === 'wb_ret_samerev')).toHaveLength(0);
      expect(
        getActiveSheet(srv.diskWorkbooks.get('wb_ret_samerev')!).topics[
          getActiveSheet(srv.diskWorkbooks.get('wb_ret_samerev')!).rootTopicId
        ].title
      ).toBe('磁碟同版內容 R1-Disk');
      await cdp.evaluate(`window.__core.store.getState().adoptConflictRemoteWorkbook('wb_ret_samerev')`);

      // B4: Receiving 409 PUSH_CONFLICT on /api/bridge/push preserves local draft + fetches competing disk copy + shows conflict toast & toolbar state!
      const disk409New = structuredClone(srv.diskWorkbooks.get('wb_ret_409')!);
      disk409New.revision = 2;
      getActiveSheet(disk409New).topics[getActiveSheet(disk409New).rootTopicId].title = '磁碟新版 409-C';
      srv.diskWorkbooks.set('wb_ret_409', disk409New);
      srv.setPushMode('wb_ret_409', 'conflict-409');

      const b4Res = await cdp.evaluate<{
        status: string | null;
        localTitle: string;
        remoteTitle: string | null;
        toast: string | null;
        badgeText: string;
      }>(`(async () => {
        await window.__core.store.getState().openWorkbook('wb_ret_409');
        const wb = window.__core.store.getState().workbook;
        const sheet = window.__core.getActiveSheet(wb);
        window.__core.store.getState().updateTopicTitle(sheet.rootTopicId, '本機稿 409-B', true);
        await window.__core.store.getState().flushPendingSave();
        const st = window.__core.store.getState();
        const entry = st.workbookSaveStates['wb_ret_409'];
        const remote = entry?.conflictRemoteWorkbook;
        const badge = window.__core.readSaveBadge();
        return {
          status: entry?.status ?? null,
          localTitle: window.__core.getActiveSheet(st.workbook).topics[window.__core.getActiveSheet(st.workbook).rootTopicId].title,
          remoteTitle: remote ? window.__core.getActiveSheet(remote).topics[window.__core.getActiveSheet(remote).rootTopicId].title : null,
          toast: st.toastMessage,
          badgeText: badge ? badge.text : '',
        };
      })()`);
      expect(b4Res.status).toBe('conflict');
      expect(b4Res.localTitle).toBe('本機稿 409-B');
      expect(b4Res.remoteTitle).toBe('磁碟新版 409-C');
      expect(b4Res.toast).toContain('同步衝突');
      expect(b4Res.badgeText).toBe('同步衝突');

      // B5b: Deleted workbook during lost-ack retry MUST NOT be resurrected!
      srv.setPushMode('wb_ret_del', 'drop-no-write');
      await cdp.evaluate(`(async () => {
        await window.__core.store.getState().openWorkbook('wb_ret_del');
        const wb = window.__core.store.getState().workbook;
        const sheet = window.__core.getActiveSheet(wb);
        window.__core.store.getState().updateTopicTitle(sheet.rootTopicId, '刪檔前未確認稿', true);
        await window.__core.store.getState().flushPendingSave();
        return true;
      })()`);
      srv.deletedIds.add('wb_ret_del');
      srv.diskWorkbooks.delete('wb_ret_del');
      srv.pushLog.length = 0;
      srv.putLog.length = 0;
      const b5Del = await cdp.evaluate<{
        deletedOnDisk: boolean;
        status: string | null;
      }>(`(async () => {
        await window.__core.store.getState().retryPendingSave('wb_ret_del');
        const entry = window.__core.store.getState().workbookSaveStates['wb_ret_del'];
        return {
          deletedOnDisk: Boolean(entry?.deletedOnDisk),
          status: entry?.status ?? null,
        };
      })()`);
      expect(b5Del.deletedOnDisk).toBe(true);
      expect(b5Del.status).toBe('failed');
      expect(srv.diskWorkbooks.has('wb_ret_del')).toBe(false);
      expect(srv.pushLog.filter((p) => p.workbookId === 'wb_ret_del')).toHaveLength(0);
      expect(srv.putLog.filter((p) => p.workbookId === 'wb_ret_del')).toHaveLength(0);
    } finally {
      cdp.close();
    }
  }, 90000);
});
