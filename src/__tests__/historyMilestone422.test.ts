import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import zlib from 'node:zlib';
import * as esbuild from 'esbuild';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  createSnapshotOnDisk,
  getWorkbookHistoryDir,
  handleHistoryHttp,
  listSnapshotsFromDisk,
  MAX_HISTORY_POST_PAYLOAD_BYTES,
  MAX_SNAPSHOT_PAYLOAD_BYTES,
  readSnapshotFromDisk,
  updateSnapshotMetaOnDisk,
} from '../../server/historyHandler';
import { computeWorkbookContentHash } from '../core/versionHistory';
import {
  handleWorkbooksHttp, MAX_WORKBOOK_PAYLOAD_BYTES, PayloadTooLargeError, sendPayloadTooLarge,
} from '../../server/workbooksHandler';
import { handleMcpBridgeHttp } from '../../server/mcpBridgeHandler';
import { createBlankWorkbook, addChildTopic, deleteTopic, getActiveSheet } from '../core/treeOps';
import type { Workbook } from '../core/types';
import { exceedsUtf8Limit } from '../core/workbookPayload';
import { createWorkbookSnapshot, HistoryApiError, milestoneRetries } from '../store/historyClient';
import { createWorkbookOnDiskDetailed, pushWorkbookToCollabServerDetailed } from '../store/storage';
import { useWorkbookStore } from '../store/useWorkbookStore';

it('checks UTF-8 request bytes across encoder chunk boundaries', () => {
  const text = 'x'.repeat(65535) + '🌍漢字';
  const bytes = Buffer.byteLength(text);
  expect(exceedsUtf8Limit(text, bytes)).toBe(false);
  expect(exceedsUtf8Limit(text, bytes - 1)).toBe(true);
});

it('rejects an oversized milestone before transport without offering an impossible retry', async () => {
  const workbook = createBlankWorkbook('Oversize');
  const sheet = getActiveSheet(workbook);
  sheet.topics[sheet.rootTopicId].title = 'x'.repeat(MAX_WORKBOOK_PAYLOAD_BYTES);
  const request = vi.fn();
  globalThis.fetch = request;
  await expect(createWorkbookSnapshot({
    workbook, label: 'Test', trigger: 'manual',
  })).rejects.toMatchObject({ code: 'PAYLOAD_TOO_LARGE', status: 413, maxBytes: MAX_WORKBOOK_PAYLOAD_BYTES });
  expect(request).not.toHaveBeenCalled();
  expect(milestoneRetries.getSnapshot().some(row => row.workbookId === workbook.id)).toBe(false);
});

it('retains a valid large milestone for reconciliation after a lost response', async () => {
  const workbook = createBlankWorkbook('Large retry');
  globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
  const sheet = getActiveSheet(workbook);
  sheet.topics[sheet.rootTopicId].title = 'x'.repeat(65 * 1024 * 1024);
  const label = 'Retry';
  try {
    await expect(createWorkbookSnapshot({ workbook, label, trigger: 'manual' }))
      .rejects.toMatchObject({ code: 'SNAPSHOT_RESULT_UNKNOWN' });
    expect(milestoneRetries.getSnapshot().some(row => row.workbookId === workbook.id)).toBe(true);
  } finally {
    milestoneRetries.clear(workbook.id);
  }
});

it('does not dispatch an oversized single workbook even when it fits the two-version budget', async () => {
  const workbook = createBlankWorkbook('Oversize save');
  const sheet = getActiveSheet(workbook);
  sheet.topics[sheet.rootTopicId].title = 'x'.repeat(MAX_WORKBOOK_PAYLOAD_BYTES);
  const request = vi.fn();
  globalThis.fetch = request;
  await expect(createWorkbookOnDiskDetailed(workbook)).resolves.toMatchObject({
    status: 'failed', httpStatus: 413, code: 'PAYLOAD_TOO_LARGE',
  });
  await expect(pushWorkbookToCollabServerDetailed({ workbook, baseRevision: 0, clientId: 'oversize' }))
    .resolves.toMatchObject({ kind: 'failed', status: 413, code: 'PAYLOAD_TOO_LARGE', unknown: false });
  expect(request).not.toHaveBeenCalled();
});

const tempDirs: string[] = [];
const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
});

function createMockReq(options: {
  method: string;
  url: string;
  body: string;
  headers?: Record<string, string>;
}): http.IncomingMessage {
  const req = Readable.from([Buffer.from(options.body, 'utf-8')]) as unknown as http.IncomingMessage;
  req.method = options.method;
  req.url = options.url;
  req.headers = {
    host: '127.0.0.1:4173',
    origin: 'http://127.0.0.1:4173',
    'content-type': 'application/json',
    ...options.headers,
  };
  req.socket = { remoteAddress: '127.0.0.1' } as http.IncomingMessage['socket'];
  return req;
}

function createMockRes() {
  const headers = new Map<string, string>();
  let body = '';
  const res = {
    statusCode: 200,
    setHeader(name: string, value: string | number | readonly string[]) {
      headers.set(name.toLowerCase(), String(value));
      return this;
    },
    getHeader(name: string) {
      return headers.get(name.toLowerCase());
    },
    end(chunk?: string | Buffer) {
      if (chunk) body += Buffer.isBuffer(chunk) ? chunk.toString('utf-8') : chunk;
      return this;
    },
  };
  return {
    res: res as unknown as http.ServerResponse,
    getStatus: () => res.statusCode,
    getHeader: (name: string) => headers.get(name.toLowerCase()),
    getJson: () => JSON.parse(body) as Record<string, unknown>,
  };
}

function createTransactionalHistoryIdbFixture(options: {
  initial?: Record<string, unknown>;
  failPut?: (key: string, value: unknown) => Error | null;
} = {}) {
  const committed = new Map<string, unknown>();
  for (const [key, value] of Object.entries(options.initial ?? {})) {
    committed.set(key, structuredClone(value));
  }
  const attemptedPutKeys: string[] = [];
  const failedPutKeys: string[] = [];
  const transactions: Array<{
    storeName: string;
    mode: string;
    aborted: boolean;
    committed: boolean;
  }> = [];

  const db = {
    transaction(storeName: string, mode: string) {
      if (storeName !== 'kv') {
        throw new Error(`Unexpected history IDB store: ${storeName}`);
      }
      if (mode !== 'readwrite') {
        throw new Error(`Unexpected history IDB transaction mode: ${mode}`);
      }
      const working = new Map<string, unknown>();
      for (const [key, value] of committed) {
        working.set(key, structuredClone(value));
      }
      const txState = { storeName, mode, aborted: false, committed: false };
      transactions.push(txState);
      let finished = false;
      let commitTimer: ReturnType<typeof setTimeout> | undefined;
      let resolveDone!: () => void;
      let rejectDone!: (err: unknown) => void;
      const done = new Promise<void>((resolve, reject) => {
        resolveDone = resolve;
        rejectDone = reject;
      });
      const ensureActive = () => {
        if (finished) {
          throw new DOMException('Transaction has finished or aborted', 'TransactionInactiveError');
        }
      };
      const abort = () => {
        if (finished) {
          throw new DOMException('Transaction has finished or aborted', 'InvalidStateError');
        }
        finished = true;
        txState.aborted = true;
        if (commitTimer !== undefined) {
          clearTimeout(commitTimer);
          commitTimer = undefined;
        }
        rejectDone(new DOMException('Transaction aborted', 'AbortError'));
      };
      const store = {
        get: async (key: string) => {
          ensureActive();
          return working.get(key);
        },
        put: async (value: unknown, key: string) => {
          ensureActive();
          attemptedPutKeys.push(key);
          const failure = options.failPut?.(key, value) ?? null;
          if (failure) {
            failedPutKeys.push(key);
            throw failure;
          }
          working.set(key, structuredClone(value));
          return key;
        },
        delete: async (key: string) => {
          ensureActive();
          working.delete(key);
        },
      };
      commitTimer = setTimeout(() => {
        if (finished) return;
        finished = true;
        txState.committed = true;
        committed.clear();
        for (const [key, value] of working) {
          committed.set(key, structuredClone(value));
        }
        resolveDone();
      }, 0);
      return {
        objectStore(name: string) {
          if (name !== 'kv') {
            throw new Error(`Unexpected history IDB object store: ${name}`);
          }
          return store;
        },
        abort,
        done,
      };
    },
  };

  return { db, committed, attemptedPutKeys, failedPutKeys, transactions };
}

describe('P0-2: Large workbook milestone POST 413/422 handling & no silent IndexedDB fallback', () => {
  it('server returns 413 PAYLOAD_TOO_LARGE with Connection: close and writes nothing to disk when payload exceeds limit', async () => {
    expect(MAX_SNAPSHOT_PAYLOAD_BYTES).toBe(25 * 1024 * 1024);
    // W3: history POST moved to the 128 MiB workbook limit; the legacy 25 MiB constant stays
    // for the metadata PATCH route and for the structured-413 contract assertions below.
    expect(MAX_HISTORY_POST_PAYLOAD_BYTES).toBe(128 * 1024 * 1024);
    expect(MAX_HISTORY_POST_PAYLOAD_BYTES).toBe(MAX_WORKBOOK_PAYLOAD_BYTES);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jotbrink-p0-2-'));
    tempDirs.push(tmpDir);

    const wb = createBlankWorkbook('Oversized Workbook');
    const payload = JSON.stringify({
      workbook: wb,
      trigger: 'manual',
      label: 'Big Milestone',
      pinned: true,
      padding: 'x'.repeat(2048),
    });

    // Streaming request without Content-Length exceeding maxBodyBytes
    const req = createMockReq({
      method: 'POST',
      url: `/api/history/${encodeURIComponent(wb.id)}`,
      body: payload,
    });
    const mockRes = createMockRes();

    const handled = await handleHistoryHttp(req, mockRes.res, undefined, {
      maxBodyBytes: 1024,
      historyBaseDir: tmpDir,
    });

    expect(handled).toBe(true);
    expect(mockRes.getStatus()).toBe(413);
    expect(mockRes.getHeader('connection')).toBe('close');
    expect(mockRes.getJson()).toMatchObject({
      code: 'PAYLOAD_TOO_LARGE',
      maxBytes: 1024,
    });

    const onDisk = await listSnapshotsFromDisk(wb.id, tmpDir);
    expect(onDisk.snapshots).toHaveLength(0);
  });

  it.each(['complete', 'peer-close', 'deadline'])('bounds 413 socket lifetime: %s', (scenario) => {
    vi.useFakeTimers();
    try {
      const socket = { pause: vi.fn(), destroy: vi.fn() };
      const req = { complete: scenario === 'complete', pause: vi.fn() };
      const res = Object.assign(new EventEmitter(), {
        socket, setHeader: vi.fn(), write: vi.fn(), end: vi.fn(),
      });
      const before = vi.getTimerCount();
      sendPayloadTooLarge(
        req as unknown as http.IncomingMessage, res as unknown as http.ServerResponse, new PayloadTooLargeError(4096)
      );
      if (req.complete) {
        expect(socket.pause).not.toHaveBeenCalled();
        expect(res.end).toHaveBeenCalledOnce();
      } else {
        expect(req.pause).toHaveBeenCalledOnce();
        expect(socket.pause).toHaveBeenCalledOnce();
        expect(res.write).toHaveBeenCalledOnce();
        expect(res.setHeader).toHaveBeenCalledWith('Content-Length', Buffer.byteLength(res.write.mock.calls[0][0]));
        expect(vi.getTimerCount()).toBe(before + 1);
        vi.advanceTimersByTime(49);
        expect(res.end).not.toHaveBeenCalled();
        if (scenario === 'peer-close') {
          res.emit('close');
          expect(vi.getTimerCount()).toBe(before);
          vi.advanceTimersByTime(1);
          expect(res.end).not.toHaveBeenCalled();
        } else {
          vi.advanceTimersByTime(1);
          expect(res.end).toHaveBeenCalledOnce();
          expect(socket.destroy).toHaveBeenCalledOnce();
        }
      }
      expect(vi.getTimerCount()).toBe(before);
    } finally {
      vi.useRealTimers();
    }
  });

  it('server returns 413 early when Content-Length exceeds limit', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jotbrink-p0-2-cl-'));
    tempDirs.push(tmpDir);

    const wb = createBlankWorkbook('Content-Length Exceeded');
    // W3: history POST now accepts up to MAX_HISTORY_POST_PAYLOAD_BYTES (128 MiB) — one byte more is rejected early.
    const req = createMockReq({
      method: 'POST',
      url: `/api/history/${encodeURIComponent(wb.id)}`,
      body: '{}',
      headers: { 'content-length': String(MAX_HISTORY_POST_PAYLOAD_BYTES + 1) },
    });
    const mockRes = createMockRes();

    await handleHistoryHttp(req, mockRes.res, undefined, { historyBaseDir: tmpDir });

    expect(mockRes.getStatus()).toBe(413);
    expect(mockRes.getHeader('connection')).toBe('close');
    expect(mockRes.getJson()).toMatchObject({
      code: 'PAYLOAD_TOO_LARGE',
      maxBytes: MAX_HISTORY_POST_PAYLOAD_BYTES,
      error: 'Snapshot payload exceeds limit (128MB)',
    });
    // A declared Content-Length of 25 MiB + 1 (the old ceiling + 1) is no longer rejected by history POST.
    const withinOld = createMockReq({
      method: 'POST',
      url: `/api/history/${encodeURIComponent(wb.id)}`,
      body: JSON.stringify({ workbook: wb, trigger: 'manual', label: 'old ceiling lifted' }),
      headers: { 'content-length': String(MAX_SNAPSHOT_PAYLOAD_BYTES + 1) },
    });
    const withinOldRes = createMockRes();
    await handleHistoryHttp(withinOld, withinOldRes.res, undefined, { historyBaseDir: tmpDir });
    expect(withinOldRes.getStatus()).toBe(200);
    expect((await listSnapshotsFromDisk(wb.id, tmpDir)).snapshots).toHaveLength(1);
  });

  it('server still returns 422 for malformed JSON bodies', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jotbrink-p0-2-json-'));
    tempDirs.push(tmpDir);

    const req = createMockReq({
      method: 'POST',
      url: '/api/history/wb_bad_json',
      body: '{not-valid-json',
    });
    const mockRes = createMockRes();

    await handleHistoryHttp(req, mockRes.res, undefined, { historyBaseDir: tmpDir });

    expect(mockRes.getStatus()).toBe(422);
    expect(typeof mockRes.getJson().error).toBe('string');
  });

  it('createWorkbookSnapshot throws HistoryApiError on HTTP 422 instead of silently falling back to IndexedDB', async () => {
    const wb = createBlankWorkbook('Large 422 Test');
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'Snapshot payload exceeds limit (25MB)' }), {
        status: 422,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    await expect(
      createWorkbookSnapshot({
        workbook: wb,
        trigger: 'manual',
        label: 'Milestone 422',
        pinned: true,
      })
    ).rejects.toSatisfy((err: unknown) => {
      return (
        err instanceof HistoryApiError &&
        err.status === 422 &&
        err.code === 'PAYLOAD_TOO_LARGE' &&
        err.message.includes('25MB')
      );
    });
  });

  it('createWorkbookSnapshot throws HistoryApiError on HTTP 413 with structured code and maxBytes', async () => {
    const wb = createBlankWorkbook('Large 413 Test');
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: 'Snapshot payload exceeds limit (25MB)',
          code: 'PAYLOAD_TOO_LARGE',
          maxBytes: 25 * 1024 * 1024,
        }),
        {
          status: 413,
          headers: { 'Content-Type': 'application/json' },
        }
      )
    );

    await expect(
      createWorkbookSnapshot({
        workbook: wb,
        trigger: 'manual',
        label: 'Milestone 413',
        pinned: true,
      })
    ).rejects.toSatisfy((err: unknown) => {
      return (
        err instanceof HistoryApiError &&
        err.status === 413 &&
        err.code === 'PAYLOAD_TOO_LARGE' &&
        err.maxBytes === 25 * 1024 * 1024
      );
    });
  });

  it('createWorkbookSnapshot uses IndexedDB without dispatch when already offline', async () => {
    const wb = createBlankWorkbook('Offline Fallback Test');
    vi.stubGlobal('navigator', { onLine: false });
    globalThis.fetch = vi.fn();

    // Explicit in-test IndexedDB fixture: a readwrite transaction must commit both record and index puts.
    const idbFixture = createTransactionalHistoryIdbFixture();
    vi.resetModules();
    vi.stubGlobal('indexedDB', { open: vi.fn() });
    vi.doMock('idb', () => ({
      openDB: async () => idbFixture.db,
    }));

    try {
      const freshHistoryClient = await import('../store/historyClient');
      const res = await freshHistoryClient.createWorkbookSnapshot({
        workbook: wb,
        trigger: 'manual',
        label: 'Offline Milestone',
        pinned: true,
      });

      expect(globalThis.fetch).not.toHaveBeenCalled();
      expect(res.diskBacked).toBe(false);
      expect(res.skipped).toBe(false);
      expect(res.meta.label).toBe('Offline Milestone');

      const snapshotKey = `jotbrink:history:snap:${wb.id}:${res.meta.id}`;
      const indexKey = `jotbrink:history:index:${wb.id}`;
      expect(idbFixture.attemptedPutKeys).toContain(snapshotKey);
      expect(idbFixture.attemptedPutKeys).toContain(indexKey);
      expect(idbFixture.failedPutKeys).toEqual([]);
      expect(idbFixture.transactions).toEqual([
        expect.objectContaining({
          storeName: 'kv',
          mode: 'readwrite',
          committed: true,
          aborted: false,
        }),
      ]);
      expect(idbFixture.committed.has(snapshotKey)).toBe(true);
      expect(idbFixture.committed.has(indexKey)).toBe(true);
      const storedRecord = idbFixture.committed.get(snapshotKey) as
        | { meta?: { id?: string; label?: string }; workbook?: { id?: string } }
        | undefined;
      expect(storedRecord?.meta?.id).toBe(res.meta.id);
      expect(storedRecord?.meta?.label).toBe('Offline Milestone');
      expect(storedRecord?.workbook?.id).toBe(wb.id);
      const storedIndex = idbFixture.committed.get(indexKey) as
        | Array<{ id?: string; label?: string }>
        | undefined;
      expect(storedIndex).toEqual([
        expect.objectContaining({ id: res.meta.id, label: 'Offline Milestone' }),
      ]);
    } finally {
      vi.doUnmock('idb');
      vi.resetModules();
      vi.unstubAllGlobals();
    }
  });

  it('store.createSafetySnapshot returns null, does not bump historySeq, and shows a clear error toast on 422/413', async () => {
    const wb = createBlankWorkbook('Store Error Toast Test');
    useWorkbookStore.setState({
      workbook: wb,
      historySeq: 10,
      toastMessage: null,
    });

    // Case 1: 422 with payload limit message
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'Snapshot payload exceeds limit (25MB)' }), {
        status: 422,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const meta1 = await useWorkbookStore
      .getState()
      .createSafetySnapshot('manual', 'Should Fail 422', { pinned: true });

    expect(meta1).toBeNull();
    expect(useWorkbookStore.getState().historySeq).toBe(10);
    const toast1 = useWorkbookStore.getState().toastMessage ?? '';
    expect(toast1).toContain('25MB');
    expect(toast1).not.toContain('Should Fail 422');

    // Case 2: 422 with generic server disk error
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'EACCES: permission denied' }), {
        status: 422,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const meta2 = await useWorkbookStore
      .getState()
      .createSafetySnapshot('manual', 'Should Fail EACCES', { pinned: true });

    expect(meta2).toBeNull();
    expect(useWorkbookStore.getState().historySeq).toBe(10);
    const toast2 = useWorkbookStore.getState().toastMessage ?? '';
    expect(toast2).toContain('EACCES: permission denied');
    expect(toast2).not.toContain('Should Fail EACCES');
  });
});

describe('W1 — POST 500 / local fallback failure must not report false success', () => {
  it('createWorkbookSnapshot throws HistoryApiError on HTTP 500 instead of silently falling back to IndexedDB', async () => {
    const wb = createBlankWorkbook('Server 500 Test');
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'Disk write failed' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    globalThis.fetch = fetchMock as typeof fetch;

    await expect(
      createWorkbookSnapshot({
        workbook: wb,
        trigger: 'manual',
        label: 'Milestone 500',
        pinned: true,
      })
    ).rejects.toSatisfy((err: unknown) => {
      return (
        err instanceof HistoryApiError &&
        err.status === 500 &&
        err.message.includes('Disk write failed')
      );
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('createWorkbookSnapshot rejects an unparseable 200 response instead of treating it as a local success', async () => {
    const wb = createBlankWorkbook('Malformed 200 Test');
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response('{not-valid-json', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    let caught: unknown;
    try {
      await createWorkbookSnapshot({
        workbook: wb,
        trigger: 'manual',
        label: 'Milestone Unknown Result',
        pinned: true,
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeDefined();
  });

  it('store.createSafetySnapshot returns null and does not show a success toast on HTTP 500', async () => {
    const wb = createBlankWorkbook('Store 500 Test');
    useWorkbookStore.setState({
      workbook: wb,
      historySeq: 20,
      toastMessage: null,
    });
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'Disk write failed' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const meta = await useWorkbookStore
      .getState()
      .createSafetySnapshot('manual', 'SHOULD-NOT-SUCCEED-500', { pinned: true });

    expect(meta).toBeNull();
    expect(useWorkbookStore.getState().historySeq).toBe(20);
    const toast = useWorkbookStore.getState().toastMessage ?? '';
    expect(toast).toBeTruthy();
    expect(toast).not.toContain('SHOULD-NOT-SUCCEED-500');
  });

  it('store.createSafetySnapshot does not report local-only success when offline and IndexedDB is unavailable', async () => {
    const wb = createBlankWorkbook('IDB Unavailable Test');
    useWorkbookStore.setState({
      workbook: wb,
      historySeq: 30,
      toastMessage: null,
    });
    vi.stubGlobal('indexedDB', undefined);
    vi.stubGlobal('navigator', { onLine: false });

    try {
      const meta = await useWorkbookStore
        .getState()
        .createSafetySnapshot('manual', 'SHOULD-NOT-SUCCEED-NO-IDB', { pinned: true });

      expect(meta).toBeNull();
      expect(useWorkbookStore.getState().historySeq).toBe(30);
      const toast = useWorkbookStore.getState().toastMessage ?? '';
      expect(toast).toBeTruthy();
      expect(toast).not.toContain('SHOULD-NOT-SUCCEED-NO-IDB');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('store.createSafetySnapshot does not report local-only success when offline and IndexedDB throws QuotaExceededError', async () => {
    const wb = createBlankWorkbook('IDB Quota Test');
    const oldIndexKey = `jotbrink:history:index:${wb.id}`;
    const oldMeta = {
      id: 'snap_existing_before_quota',
      workbookId: wb.id,
      workbookName: wb.name,
      createdAt: Date.now() - 60_000,
      trigger: 'manual' as const,
      label: 'Existing Milestone Before Quota',
      pinned: true,
      sheetCount: 1,
      topicCount: 1,
      linkCount: 0,
      sizeBytes: 128,
      contentHash: 'existing-before-quota-hash',
    };
    const oldRecordKey = `jotbrink:history:snap:${wb.id}:${oldMeta.id}`;
    const oldRecord = { meta: oldMeta, workbook: wb };
    const quotaError = new DOMException(
      'Quota exceeded while writing snapshot',
      'QuotaExceededError'
    );
    const idbFixture = createTransactionalHistoryIdbFixture({
      initial: {
        [oldIndexKey]: [oldMeta],
        [oldRecordKey]: oldRecord,
      },
      // Fail the index put after the record put was staged inside the same transaction.
      failPut: (key) => (key === oldIndexKey ? quotaError : null),
    });

    vi.resetModules();
    vi.stubGlobal('indexedDB', { open: vi.fn() });
    vi.doMock('idb', () => ({
      openDB: async () => idbFixture.db,
    }));

    try {
      const freshStoreModule = await import('../store/useWorkbookStore');
      const freshStore = freshStoreModule.useWorkbookStore;
      freshStore.setState({
        workbook: wb,
        historySeq: 40,
        toastMessage: null,
      });
      vi.stubGlobal('navigator', { onLine: false });

      const meta = await freshStore
        .getState()
        .createSafetySnapshot('manual', 'SHOULD-NOT-SUCCEED-QUOTA', { pinned: true });

      expect(meta).toBeNull();
      expect(freshStore.getState().historySeq).toBe(40);
      const toast = freshStore.getState().toastMessage ?? '';
      expect(toast).toBeTruthy();
      expect(toast).not.toContain('SHOULD-NOT-SUCCEED-QUOTA');

      // QuotaExceeded came from the transaction's index put; the whole transaction aborted atomically.
      expect(idbFixture.failedPutKeys).toEqual([oldIndexKey]);
      expect(idbFixture.attemptedPutKeys).toContain(oldIndexKey);
      expect(
        idbFixture.attemptedPutKeys.some(
          (key) =>
            key.startsWith(`jotbrink:history:snap:${wb.id}:`) && key !== oldRecordKey
        )
      ).toBe(true);
      expect(idbFixture.transactions).toEqual([
        expect.objectContaining({
          storeName: 'kv',
          mode: 'readwrite',
          committed: false,
          aborted: true,
        }),
      ]);
      expect(idbFixture.committed.get(oldIndexKey)).toEqual([oldMeta]);
      expect(idbFixture.committed.get(oldRecordKey)).toEqual(oldRecord);
      expect(
        [...idbFixture.committed.keys()].filter(
          (key) =>
            key.startsWith(`jotbrink:history:snap:${wb.id}:`) && key !== oldRecordKey
        )
      ).toEqual([]);
    } finally {
      vi.doUnmock('idb');
      vi.resetModules();
      vi.unstubAllGlobals();
    }
  });
});

describe('W4-1 — online POST 404 text/html must not silently fall back to IndexedDB', () => {
  it('createWorkbookSnapshot throws HistoryApiError(404) instead of writing to IndexedDB when online and POST returns 404 text/html', async () => {
    const wb = createBlankWorkbook('Online 404 HTML Client Test');
    const oldIndexKey = `jotbrink:history:index:${wb.id}`;
    const oldMeta = {
      id: 'snap_existing_before_404_client',
      workbookId: wb.id,
      workbookName: wb.name,
      createdAt: Date.now() - 60_000,
      trigger: 'manual' as const,
      label: 'Existing Milestone Before 404 Client',
      pinned: true,
      sheetCount: 1,
      topicCount: 1,
      linkCount: 0,
      sizeBytes: 128,
      contentHash: 'existing-before-404-client-hash',
    };
    const oldRecordKey = `jotbrink:history:snap:${wb.id}:${oldMeta.id}`;
    const oldRecord = { meta: oldMeta, workbook: wb };
    const idbFixture = createTransactionalHistoryIdbFixture({
      initial: {
        [oldIndexKey]: [oldMeta],
        [oldRecordKey]: oldRecord,
      },
    });
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('<!doctype html><html><body>404 Not Found</body></html>', {
        status: 404,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      })
    );

    vi.resetModules();
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('indexedDB', { open: vi.fn() });
    globalThis.fetch = fetchMock as typeof fetch;
    vi.doMock('idb', () => ({
      openDB: async () => idbFixture.db,
    }));

    try {
      const freshHistoryClient = await import('../store/historyClient');
      let caught: unknown;
      let resolved: unknown;
      try {
        resolved = await freshHistoryClient.createWorkbookSnapshot({
          workbook: wb,
          trigger: 'manual',
          label: 'SHOULD-NOT-FALLBACK-404-HTML',
          pinned: true,
        });
      } catch (err) {
        caught = err;
      }

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(String(fetchMock.mock.calls[0]?.[0] ?? '')).toBe(
        `/api/history/${encodeURIComponent(wb.id)}`
      );
      expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST');
      expect(resolved).toBeUndefined();
      expect(caught).toBeInstanceOf(freshHistoryClient.HistoryApiError);
      expect((caught as InstanceType<typeof freshHistoryClient.HistoryApiError>).status).toBe(404);
      expect(idbFixture.attemptedPutKeys).toEqual([]);
      expect(idbFixture.committed.get(oldIndexKey)).toEqual([oldMeta]);
      expect(idbFixture.committed.get(oldRecordKey)).toEqual(oldRecord);
      expect(
        [...idbFixture.committed.keys()].filter(
          (key) =>
            key.startsWith(`jotbrink:history:snap:${wb.id}:`) && key !== oldRecordKey
        )
      ).toEqual([]);
    } finally {
      vi.doUnmock('idb');
      vi.resetModules();
      vi.unstubAllGlobals();
    }
  });

  it('store.createSafetySnapshot returns null, keeps historySeq and existing IndexedDB snapshots unchanged, and shows no success toast on 404 text/html', async () => {
    const wb = createBlankWorkbook('Online 404 HTML Store Test');
    const oldIndexKey = `jotbrink:history:index:${wb.id}`;
    const oldMeta = {
      id: 'snap_existing_before_404_store',
      workbookId: wb.id,
      workbookName: wb.name,
      createdAt: Date.now() - 60_000,
      trigger: 'manual' as const,
      label: 'Existing Milestone Before 404 Store',
      pinned: true,
      sheetCount: 1,
      topicCount: 1,
      linkCount: 0,
      sizeBytes: 128,
      contentHash: 'existing-before-404-store-hash',
    };
    const oldRecordKey = `jotbrink:history:snap:${wb.id}:${oldMeta.id}`;
    const oldRecord = { meta: oldMeta, workbook: wb };
    const idbFixture = createTransactionalHistoryIdbFixture({
      initial: {
        [oldIndexKey]: [oldMeta],
        [oldRecordKey]: oldRecord,
      },
    });
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('<!doctype html><html><body>404 Not Found</body></html>', {
        status: 404,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      })
    );

    vi.resetModules();
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('indexedDB', { open: vi.fn() });
    globalThis.fetch = fetchMock as typeof fetch;
    vi.doMock('idb', () => ({
      openDB: async () => idbFixture.db,
    }));

    try {
      const freshStoreModule = await import('../store/useWorkbookStore');
      const freshStore = freshStoreModule.useWorkbookStore;
      freshStore.setState({
        workbook: wb,
        historySeq: 50,
        toastMessage: null,
      });

      const meta = await freshStore
        .getState()
        .createSafetySnapshot('manual', 'SHOULD-NOT-SUCCEED-404-HTML', { pinned: true });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(String(fetchMock.mock.calls[0]?.[0] ?? '')).toBe(
        `/api/history/${encodeURIComponent(wb.id)}`
      );
      expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST');
      expect(meta).toBeNull();
      expect(freshStore.getState().historySeq).toBe(50);
      const toast = freshStore.getState().toastMessage ?? '';
      expect(toast).toContain('404');
      expect(toast).not.toContain('SHOULD-NOT-SUCCEED-404-HTML');
      expect(toast).not.toContain('browser-only');
      expect(toast).not.toContain('僅限瀏覽器');
      expect(idbFixture.attemptedPutKeys).toEqual([]);
      expect(idbFixture.committed.get(oldIndexKey)).toEqual([oldMeta]);
      expect(idbFixture.committed.get(oldRecordKey)).toEqual(oldRecord);
      expect(
        [...idbFixture.committed.keys()].filter(
          (key) =>
            key.startsWith(`jotbrink:history:snap:${wb.id}:`) && key !== oldRecordKey
        )
      ).toEqual([]);
    } finally {
      vi.doUnmock('idb');
      vi.resetModules();
      vi.unstubAllGlobals();
    }
  });
});

describe('W5-4 — snapshot JSON format compatibility (compact new writes, legacy pretty reads/restores)', () => {
  it('writes compact JSON for new and updated snapshot records while preserving Chinese, images, nodes and content', async () => {
    const historyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jotbrink-format-compact-'));
    tempDirs.push(historyDir);
    const wbId = 'wb_format_compact';
    const wb = w3MakeWorkbook(wbId, '格式相容：精簡快照', 7);
    const png = w3MakeNoisePng(48, 32, 0x1234abcd);
    w3AttachImage(wb, png, '格式圖片.png', -1);

    const created = await createSnapshotOnDisk(
      { workbook: wb, trigger: 'manual', label: '精簡新建' },
      historyDir
    );
    const wbDir = getWorkbookHistoryDir(wbId, historyDir);
    const recordPath = path.join(wbDir, `${created.meta.id}.snapshot.json`);
    const createdRaw = fs.readFileSync(recordPath, 'utf-8');
    expect(createdRaw.includes('\n')).toBe(false);
    expect(createdRaw).toBe(JSON.stringify(JSON.parse(createdRaw)));
    expect(createdRaw).not.toContain(': ');
    expect(createdRaw).not.toMatch(/^\s+/);

    const updated = await updateSnapshotMetaOnDisk(
      wbId,
      created.meta.id,
      { label: '精簡更新', pinned: true },
      historyDir
    );
    expect(updated?.meta.label).toBe('精簡更新');
    const updatedRaw = fs.readFileSync(recordPath, 'utf-8');
    expect(updatedRaw.includes('\n')).toBe(false);
    expect(updatedRaw).toBe(JSON.stringify(JSON.parse(updatedRaw)));
    expect(updatedRaw).not.toContain(': ');

    const read = await readSnapshotFromDisk(wbId, created.meta.id, historyDir);
    expect(read?.meta.label).toBe('精簡更新');
    expect(read?.meta.pinned).toBe(true);
    expect(read?.workbook.name).toBe('格式相容：精簡快照');
    const sheet = getActiveSheet(read!.workbook);
    expect(Object.keys(sheet.topics)).toHaveLength(8);
    expect(Object.values(sheet.topics).map((topic) => topic.title)).toContain('專案總覽 1 號節點');
    expect(sheet.topics[sheet.rootTopicId].image?.dataUrl).toBe(
      `data:image/png;base64,${png.toString('base64')}`
    );
    expect(sheet.topics[sheet.rootTopicId].image?.name).toBe('格式圖片.png');
    expect(sheet.topics[sheet.rootTopicId].image?.width).toBe(640);
  });

  it('reads and restores legacy pretty-printed snapshot JSON with Chinese, images and all nodes intact', async () => {
    const historyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jotbrink-format-legacy-'));
    tempDirs.push(historyDir);
    const wbId = 'wb_format_legacy';
    const wb = w3MakeWorkbook(wbId, '舊版格式快照：中文與圖片', 9);
    const png = w3MakeNoisePng(40, 24, 0x5a5a1234);
    w3AttachImage(wb, png, '舊版圖片.png', -1);
    const created = await createSnapshotOnDisk(
      { workbook: wb, trigger: 'manual', label: '舊版格式' },
      historyDir
    );
    const wbDir = getWorkbookHistoryDir(wbId, historyDir);
    const recordPath = path.join(wbDir, `${created.meta.id}.snapshot.json`);
    const indexPath = path.join(wbDir, 'index.json');

    // Rewrite both files in the legacy pretty format (2-space indentation + trailing newline).
    const record = JSON.parse(fs.readFileSync(recordPath, 'utf-8'));
    const index = JSON.parse(fs.readFileSync(indexPath, 'utf-8'));
    const prettyRecord = JSON.stringify(record, null, 2) + '\n';
    const prettyIndex = JSON.stringify(index, null, 2) + '\n';
    fs.writeFileSync(recordPath, prettyRecord, 'utf-8');
    fs.writeFileSync(indexPath, prettyIndex, 'utf-8');
    expect(fs.readFileSync(recordPath, 'utf-8')).toContain('\n  "meta"');
    expect(fs.readFileSync(indexPath, 'utf-8')).toContain('\n  {');

    const listed = await listSnapshotsFromDisk(wbId, historyDir);
    expect(listed.snapshots.map((s) => s.id)).toEqual([created.meta.id]);
    const loaded = await readSnapshotFromDisk(wbId, created.meta.id, historyDir);
    expect(loaded).not.toBeNull();
    expect(loaded!.meta.label).toBe('舊版格式');
    expect(loaded!.workbook.name).toBe('舊版格式快照：中文與圖片');
    const legacySheet = getActiveSheet(loaded!.workbook);
    expect(Object.keys(legacySheet.topics)).toHaveLength(10);
    expect(Object.values(legacySheet.topics).map((topic) => topic.title)).toEqual(
      expect.arrayContaining(['專案總覽 1 號節點', '需求分析 2 號節點'])
    );
    expect(legacySheet.topics[legacySheet.rootTopicId].image?.dataUrl).toBe(
      `data:image/png;base64,${png.toString('base64')}`
    );

    // Restore the legacy record through the real store with a synthetic safety snapshot/push response.
    const current = createBlankWorkbook('目前畫布');
    current.id = wbId;
    addChildTopic(getActiveSheet(current), getActiveSheet(current).rootTopicId, {
      title: '目前未還原節點',
    });
    useWorkbookStore.setState({
      workbook: current,
      openWorkbooks: { [current.id]: current },
      openWorkbookIds: [current.id],
      syncedBaseWorkbooks: { [current.id]: structuredClone(current) },
      past: [],
      future: [],
      hasPendingSave: false,
      saveStatus: 'saved',
      diskSynced: true,
      toastMessage: null,
      historySeq: 0,
    });
    const origFetch = globalThis.fetch;
    const jsonHeaders = { 'Content-Type': 'application/json' };
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : String(input);
      const method = init?.method ?? 'GET';
      if (url.includes('/api/history/') && method === 'POST') {
        const payload = JSON.parse(String(init?.body ?? '{}')) as {
          workbook: Workbook;
          trigger?: string;
          label?: string;
          pinned?: boolean;
        };
        const payloadSheet = getActiveSheet(payload.workbook);
        const meta = {
          id: 'snap_pre_restore_legacy_fixture',
          workbookId: payload.workbook.id,
          workbookName: payload.workbook.name,
          createdAt: Date.now(),
          trigger: payload.trigger ?? 'pre-restore',
          label: payload.label ?? '',
          pinned: Boolean(payload.pinned),
          sheetCount: payload.workbook.sheets.length,
          topicCount: Object.keys(payloadSheet.topics).length,
          linkCount: 0,
          sizeBytes: 128,
          contentHash: computeWorkbookContentHash(payload.workbook),
        };
        return new Response(
          JSON.stringify({
            ok: true,
            skipped: false,
            meta,
            snapshots: [meta],
            dir: historyDir,
          }),
          { status: 200, headers: jsonHeaders }
        );
      }
      if (url.includes('/api/bridge/push') && method === 'POST') {
        const payload = JSON.parse(String(init?.body ?? '{}')) as {
          workbook: Workbook;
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
      return new Response(JSON.stringify({ error: `unexpected ${method} ${url}` }), {
        status: 500,
        headers: jsonHeaders,
      });
    }) as unknown as typeof fetch;

    try {
      await useWorkbookStore.getState().restoreFromSnapshot(loaded!);
      const restoredWb = useWorkbookStore.getState().workbook;
      expect(restoredWb.name).toBe('舊版格式快照：中文與圖片');
      expect(restoredWb.sheets).toEqual(loaded!.workbook.sheets);
      const restoredSheet = getActiveSheet(restoredWb);
      expect(Object.keys(restoredSheet.topics)).toHaveLength(10);
      expect(Object.values(restoredSheet.topics).map((topic) => topic.title)).not.toContain(
        '目前未還原節點'
      );
      expect(restoredSheet.topics[restoredSheet.rootTopicId].image?.dataUrl).toBe(
        `data:image/png;base64,${png.toString('base64')}`
      );
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});

// ---------------------------------------------------------------------------
// W3 — real loopback HTTP capacity for the 128 MiB workbook limit.
//
// Everything below talks to a REAL Node HTTP server running in a child process on an ephemeral
// 127.0.0.1 port (never 5173 / 4174 / 4173). The child bundles the production handlers
// (workbooksHandler, historyHandler, mcpBridgeHandler) and stores everything under a synthetic temp
// directory (JOTBRINK_CONFIG_DIR + injected dirs), so no real data directory is touched.
//
// Memory: the child samples process.memoryUsage() every 20 ms and keeps RSS / heapUsed peaks. Each
// measured case resets the peak first; the peaks and elapsed time are printed as
// "[W3 capacity]" lines so the reviewer sees real numbers for real request sizes.
// ---------------------------------------------------------------------------
const W3_MIB = 1024 * 1024;
const W3_SINGLE_MIN_BYTES = 26_889_387;
const W3_OLD_LIMIT = 25 * W3_MIB;
const W3_NEW_LIMIT = 128 * W3_MIB;
const W3_PUSH_LIMIT = 256 * W3_MIB;

const W3_SERVER_SOURCE = `
import http from 'node:http';
import { AsyncLocalStorage, createHook } from 'node:async_hooks';
import fs from 'node:fs/promises';
import { getWorkbookFilePath, handleWorkbooksHttp } from '@w3server/workbooksHandler';
import { handleHistoryHttp } from '@w3server/historyHandler';
import { handleMcpBridgeHttp } from '@w3server/mcpBridgeHandler';

const limits = JSON.parse(process.env.JOTBRINK_W3_LIMITS ?? '{}');
const dirs = JSON.parse(process.env.JOTBRINK_W3_DIRS);
const faultTarget = getWorkbookFilePath('wb_w4_failed_push', dirs.workbooks);
const writeFault = new AsyncLocalStorage();
const { readFile, rename } = fs;
const workbookStamp = ({ id, name, revision }) => ({ id, name, revision });

// Observe the actual confirmed read and fail the final rename for this request only.
fs.readFile = async (file, ...args) => {
  const contents = await readFile(file, ...args);
  const fault = writeFault.getStore();
  if (fault && file === faultTarget) fault.confirmed = workbookStamp(JSON.parse(contents));
  return contents;
};
fs.rename = async (from, to) => {
  const fault = writeFault.getStore();
  if (!fault || to !== faultTarget || !from.startsWith(to + '.') || !from.endsWith('.tmp')) {
    return rename(from, to);
  }
  const staged = workbookStamp(JSON.parse(await readFile(from, 'utf8')));
  const code = 'EIO';
  fault.res.setHeader('x-w4-write-fault-hit', JSON.stringify({ stage: 'rename', code, confirmed: fault.confirmed, staged }));
  throw Object.assign(new Error('Synthetic workbook rename failure'), { code });
};

let peak = process.memoryUsage();
function sample() {
  const m = process.memoryUsage();
  if (m.rss > peak.rss) peak.rss = m.rss;
  if (m.heapUsed > peak.heapUsed) peak.heapUsed = m.heapUsed;
}
const sampler = setInterval(sample, 20);
sampler.unref?.();

// Only the separate resource probe enables GC and timer accounting.
const timers = new Map();
if (global.gc) createHook({
  init(id, type, trigger, resource) {
    if (type === 'Timeout') timers.set(id, { ms: resource._idleTimeout, dateCache: resource._onTimeout?.name === 'resetCache' });
  },
  destroy(id) { timers.delete(id); },
}).enable();
const pendingCloses = new Set();
let nextSeq = null;
const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
  // Only the synthetic browser probe opts in. Let the real handler finish the write
  // before dropping the acknowledgement or leaving it pending for the client to abort.
  if (pathname === '/__test/browser') {
    res.setHeader('Content-Type', 'text/html');
    res.end('<!doctype html><title>W4</title>');
    return;
  }
  if (req.method === 'POST' && req.headers['x-w4-response']) {
    const end = res.end.bind(res);
    res.end = (...args) => {
      if (res.statusCode !== 200) return end(...args);
      if (req.headers['x-w4-response'] === 'drop') res.destroy();
      return res;
    };
  }
  if (pathname === '/__test/resources' && global.gc) {
    // The incoming probe cancels its own keep-alive timer. Its async_hooks
    // destroy event is deferred until after the current request callback.
    const beforeTurn = [...timers.values()];
    await new Promise(resolve => setImmediate(resolve));
    global.gc();
    const { rss, heapUsed, arrayBuffers } = process.memoryUsage();
    // Sending the first Date header creates Node's cache timer. Include it
    // in every sample, even the baseline, without excluding any timers.
    res.flushHeaders();
    server.getConnections((err, sockets) => {
      if (err) throw err;
      res.end(JSON.stringify({ sockets, timers: timers.size, beforeTurn, active: [...timers.values()], rss, heapUsed, arrayBuffers }));
    });
    return;
  }
  if (pathname === '/__test/metrics') {
    if (req.method === 'POST') {
      peak = process.memoryUsage();
      nextSeq = new URL(req.url, 'http://127.0.0.1').searchParams.get('seq');
    }
    sample();
    const now = process.memoryUsage();
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ peakRss: peak.rss, peakHeapUsed: peak.heapUsed, rss: now.rss, heapUsed: now.heapUsed, pid: process.pid, node: process.version }));
    return;
  }
  if (pathname === '/__test/closed') {
    await Promise.all(pendingCloses);
    res.end('{}');
    return;
  }
  const seq = nextSeq;
  nextSeq = null;
  try {
    if (await handleWorkbooksHttp(req, res, undefined, { maxBodyBytes: limits.workbooks, workbooksDir: dirs.workbooks })) return;
    if (await handleHistoryHttp(req, res, undefined, { maxBodyBytes: limits.history, historyBaseDir: dirs.history })) return;
    const handleBridge = () => handleMcpBridgeHttp(req, res, undefined, {
      maxBodyBytes: limits.push, workbooksDir: dirs.workbooks,
    });
    const injectFault = pathname === '/api/bridge/push' && req.method === 'POST' && req.headers['x-w4-write-fault'] === '1';
    if (await (injectFault ? writeFault.run({ res }, handleBridge) : handleBridge())) return;
    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'no test route' }));
  } catch (err) {
    res.statusCode = 500;
    res.end(JSON.stringify({ error: 'test server failure' }));
  } finally {
    if (seq !== null && res.statusCode === 413) {
      const socket = req.socket;
      const at = process.hrtime.bigint();
      const read = socket.bytesRead;
      const state = 'seq=' + seq + ' sent=' + res.headersSent + ' finished=' + res.writableFinished +
        ' requestComplete=' + req.complete + ' at=' + at;
      const closed = new Promise(resolve => socket.once('close', resolve));
      pendingCloses.add(closed);
      closed.then(() => {
        pendingCloses.delete(closed);
        process.stderr.write('[W3 http] server ' + state + ' closeAt=' + process.hrtime.bigint() +
          ' readDelta=' + (socket.bytesRead - read) + ' finalFinish=' + res.writableFinished + '\\n');
      });
    }
  }
});
server.listen(0, '127.0.0.1', () => {
  process.stdout.write(JSON.stringify({ port: server.address().port }) + '\\n');
});
`;

interface W3Server {
  port: number;
  origin: string;
  child: ChildProcess;
  stderr: () => string;
}

interface W3Response {
  status: number;
  headers: http.IncomingHttpHeaders;
  complete: boolean;
  reusedSocket: boolean;
  elapsedMs: number;
  buffer: Buffer;
}

interface W3Metrics {
  peakRss: number;
  peakHeapUsed: number;
  rss: number;
  heapUsed: number;
  pid: number;
  node: string;
}

const w3Measurements: string[] = [];

function w3Mb(bytes: number): string {
  return `${(bytes / W3_MIB).toFixed(1)}MiB`;
}

function w3Sha256(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

const W3_PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const W3_CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function w3Crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = W3_CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function w3PngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typed = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(w3Crc32(typed), 0);
  return Buffer.concat([length, typed, crc]);
}

/** Deterministic, structurally valid RGB PNG holding incompressible noise (so its size is predictable). */
function w3MakeNoisePng(width: number, height: number, seed: number): Buffer {
  const raw = Buffer.alloc(height * (1 + width * 3));
  let x = (seed >>> 0) || 1;
  for (let offset = 0; offset + 4 <= raw.length; offset += 4) {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    raw.writeUInt32LE(x, offset);
  }
  for (let y = 0; y < height; y++) raw[y * (1 + width * 3)] = 0; // filter type 0 per scanline
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour RGB
  const idat = zlib.deflateSync(raw, { level: 0 });
  return Buffer.concat([W3_PNG_SIGNATURE, w3PngChunk('IHDR', ihdr), w3PngChunk('IDAT', idat), w3PngChunk('IEND', Buffer.alloc(0))]);
}

/** Independent structural check: signature, every chunk CRC, and the inflated pixel stream length. */
function w3ValidatePng(png: Buffer): { width: number; height: number; idatBytes: number } {
  expect(png.subarray(0, 8).equals(W3_PNG_SIGNATURE)).toBe(true);
  let offset = 8;
  let width = 0;
  let height = 0;
  const idatParts: Buffer[] = [];
  let sawEnd = false;
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const typed = png.subarray(offset + 4, offset + 8 + length);
    expect(png.readUInt32BE(offset + 8 + length)).toBe(w3Crc32(typed));
    const type = typed.subarray(0, 4).toString('ascii');
    const data = typed.subarray(4);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
    } else if (type === 'IDAT') {
      idatParts.push(Buffer.from(data));
    } else if (type === 'IEND') {
      sawEnd = true;
    }
    offset += 12 + length;
  }
  expect(sawEnd).toBe(true);
  expect(offset).toBe(png.length);
  const idat = Buffer.concat(idatParts);
  expect(zlib.inflateSync(idat).length).toBe(height * (1 + width * 3));
  return { width, height, idatBytes: idat.length };
}

const W3_ZH_TITLES = ['專案總覽', '需求分析', '系統設計', '資料模型', '介面流程', '測試計畫', '部署方案', '風險評估', '效能調校', '文件整理'];

function w3AttachImage(wb: Workbook, png: Buffer, name: string, topicIndex = -1): void {
  const sheet = getActiveSheet(wb);
  const topic =
    topicIndex < 0
      ? sheet.topics[sheet.rootTopicId]
      : Object.values(sheet.topics).filter((t) => t.id !== sheet.rootTopicId)[topicIndex];
  const { width, height } = w3ValidatePng(png);
  topic.image = {
    dataUrl: `data:image/png;base64,${png.toString('base64')}`,
    width: 640,
    height: Math.round((640 * height) / width),
    naturalWidth: width,
    naturalHeight: height,
    mimeType: 'image/png',
    name,
  };
}

/** Synthetic workbook: exactly `topics` Chinese child topics under the root (+ the root itself). */
function w3MakeWorkbook(id: string, name: string, topics: number): Workbook {
  const wb = createBlankWorkbook(name);
  wb.id = id;
  const sheet = getActiveSheet(wb);
  // Drop the three starter topics so the node count is exact (132 requested means 132 nodes).
  for (const starterId of [...sheet.topics[sheet.rootTopicId].childrenIds]) {
    deleteTopic(sheet, starterId);
  }
  expect(Object.keys(sheet.topics).length).toBe(1);
  for (let i = 0; i < topics; i++) {
    addChildTopic(sheet, sheet.rootTopicId, { title: `${W3_ZH_TITLES[i % W3_ZH_TITLES.length]} ${i + 1} 號節點` });
  }
  expect(Object.keys(sheet.topics).length).toBe(topics + 1);
  return wb;
}

function w3CompactBytes(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), 'utf-8');
}

/** Content identity: everything except the server-owned revision / updatedAt bookkeeping fields. */
function w3ContentDigest(wb: Workbook): string {
  return w3Sha256(JSON.stringify({ id: wb.id, name: wb.name, sheets: wb.sheets }));
}

function w3ChildTitles(wb: Workbook): string[] {
  const sheet = getActiveSheet(wb);
  return Object.values(sheet.topics)
    .filter((t) => t.id !== sheet.rootTopicId)
    .map((t) => t.title)
    .sort();
}

function w3ImageDigest(wb: Workbook, topicIndex = -1): string {
  const sheet = getActiveSheet(wb);
  const topic =
    topicIndex < 0
      ? sheet.topics[sheet.rootTopicId]
      : Object.values(sheet.topics).filter((t) => t.id !== sheet.rootTopicId)[topicIndex];
  return w3Sha256(topic.image?.dataUrl ?? '');
}

function w3ReadJson<T = Record<string, unknown>>(res: W3Response): T {
  return JSON.parse(res.buffer.toString('utf-8')) as T;
}

// W4-3 diagnostics: correlation only (no bodies, keys or filesystem paths).
interface W3RequestDiag {
  seq: number;
  role: string;
  resource: string;
  limitBytes?: number;
  maxBytes?: number;
  offset?: -1 | 0 | 1;
  mode?: 'content-length' | 'chunked';
}

let w3NextConnectionId = 1;
const w3ConnectionIds = new WeakMap<object, number>();

function w3ConnectionId(socket: object): number {
  let id = w3ConnectionIds.get(socket);
  if (id === undefined) {
    id = w3NextConnectionId++;
    w3ConnectionIds.set(socket, id);
  }
  return id;
}

function w3ErrorLabel(err: unknown): string {
  if (err && typeof err === 'object') {
    const candidate = err as { code?: unknown; name?: unknown };
    if (typeof candidate.code === 'string' && candidate.code.length > 0) return candidate.code;
    if (typeof candidate.name === 'string' && candidate.name.length > 0) return candidate.name;
  }
  return typeof err;
}

function w3DiagPrefix(diag: W3RequestDiag, method: string): string {
  const parts = [`seq=${diag.seq}`, `role=${diag.role}`, `${method} ${diag.resource}`];
  if (diag.limitBytes !== undefined) parts.push(`limit=${diag.limitBytes}`);
  if (diag.maxBytes !== undefined) parts.push(`maxBytes=${diag.maxBytes}`);
  if (diag.offset !== undefined) parts.push(`offset=${diag.offset > 0 ? `+${diag.offset}` : diag.offset}`);
  if (diag.mode !== undefined) parts.push(`mode=${diag.mode}`);
  return parts.join(' ');
}

function w3Call(
  server: W3Server,
  options: {
    method: string;
    pathname: string;
    body?: Buffer;
    contentLength?: boolean;
    origin?: 'same' | 'none' | 'other';
    key?: string;
    failWrite?: boolean;
    declaredContentLength?: number;
    /** Send the body but never finish the request: used to prove the 413 is sent without waiting for EOF. */
    holdOpen?: boolean;
    /** W4-3 correlation context; never affects the request itself. */
    diag?: W3RequestDiag;
    agent?: http.Agent;
  }
): Promise<W3Response> {
  const body = options.body ?? Buffer.alloc(0);
  const diag = options.diag;
  return new Promise<W3Response>((resolve, reject) => {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (options.key) headers['idempotency-key'] = options.key;
    if (options.failWrite) headers['x-w4-write-fault'] = '1';
    if (options.origin === 'same') headers.origin = server.origin;
    if (options.origin === 'other') headers.origin = 'http://other-origin.example';
    if (options.declaredContentLength !== undefined) {
      headers['content-length'] = String(options.declaredContentLength);
    } else if (options.contentLength) {
      headers['content-length'] = String(body.length);
    }
    const declaredContentLength = headers['content-length'] !== undefined ? Number(headers['content-length']) : null;
    const started = performance.now();
    let connectionId: number | null = null;
    let activeSocket: { bytesWritten: number } | null = null;
    let socketStartBytes = 0;
    let reusedSocket = false;
    let streamQueuedBytes = 0;
    let streamWrites = 0;
    let writeLoopDone = false;
    let requestFinished = false;
    let headersReceived = false;
    let headersAt = 0n;
    let responseStatus: number | null = null;
    let responseEnded = false;
    let responseAborted = false;
    let responseClosed = false;
    let responseComplete = false;
    let outcome = 'open';
    let errorPhase = '';
    let didTimeout = false;
    let diagDone = false;
    if (diag) {
      console.info(
        `[W3 http] pre ${w3DiagPrefix(diag, options.method)} declaredCL=${declaredContentLength ?? 'none'} bodyBytes=${body.length}`
      );
    }
    const finishDiag = (finalOutcome: string, err?: unknown) => {
      if (!diag || diagDone) return;
      diagDone = true;
      outcome = finalOutcome;
      const elapsedMs = performance.now() - started;
      const socketWrittenDelta = activeSocket ? activeSocket.bytesWritten - socketStartBytes : null;
      const errorLabel = finalOutcome === 'aborted' ? 'RESPONSE_ABORTED' : err === undefined ? 'none' : w3ErrorLabel(err);
      console.info(
        `[W3 http] done ${w3DiagPrefix(diag, options.method)} ` +
          `conn=${connectionId === null ? 'none' : `#${connectionId}`} reused=${reusedSocket} ` +
          `streamQueuedBytes=${streamQueuedBytes} streamWrites=${streamWrites} reqFinished=${requestFinished} ` +
          `headersReceived=${headersReceived} status=${responseStatus ?? 'none'} response=${outcome} ` +
          `resEnded=${responseEnded} resAborted=${responseAborted} resClosed=${responseClosed} resComplete=${responseComplete} ` +
          `socketWrittenDelta=${socketWrittenDelta ?? 'unknown'} error=${errorLabel} errorPhase=${errorPhase || 'none'} ` +
          `elapsedMs=${Math.round(elapsedMs)} headersAt=${headersAt} doneAt=${process.hrtime.bigint()}`
      );
    };
    const req = http.request({
      host: '127.0.0.1', port: server.port, method: options.method, path: options.pathname, headers, agent: options.agent,
    }, (res) => {
      const parts: Buffer[] = [];
      if (diag) {
        headersReceived = true;
        headersAt = process.hrtime.bigint();
        responseStatus = res.statusCode ?? null;
      }
      res.on('data', (chunk: Buffer) => parts.push(chunk));
      res.on('end', () => {
        clearTimeout(timer);
        if (diag) {
          responseEnded = true;
          responseComplete = res.complete;
          finishDiag('ended');
        }
        if (options.holdOpen) req.destroy();
        resolve({
          status: res.statusCode ?? 0, headers: res.headers, complete: res.complete,
          reusedSocket, elapsedMs: performance.now() - started, buffer: Buffer.concat(parts),
        });
      });
      res.on('aborted', () => {
        clearTimeout(timer);
        if (diag) responseAborted = true;
        const err = new Error(`response aborted for ${options.method} ${options.pathname}`);
        if (diag) finishDiag('aborted', err);
        reject(err);
      });
      if (diag) {
        res.on('close', () => {
          responseClosed = true;
          responseComplete = res.complete;
        });
      }
    });
    const timer = setTimeout(() => {
      didTimeout = true;
      req.destroy(new Error(`timeout: ${options.method} ${options.pathname} (${body.length} bytes)`));
    }, 120_000);
    req.on('socket', (socket) => {
      if (connectionId !== null) return;
      const existingId = w3ConnectionIds.get(socket);
      connectionId = w3ConnectionId(socket);
      reusedSocket = req.reusedSocket === true || existingId !== undefined;
      if (diag) {
        activeSocket = socket;
        socketStartBytes = socket.bytesWritten;
      }
    });
    if (diag) {
      req.on('finish', () => {
        requestFinished = true;
      });
    }
    req.on('error', (err) => {
      clearTimeout(timer);
      if (diag) {
        errorPhase = didTimeout
          ? 'timeout'
          : responseEnded
            ? 'after-response'
            : !writeLoopDone
              ? 'request-write'
              : !headersReceived
                ? 'awaiting-response'
                : 'response-read';
        if (diagDone) {
          console.info(
            `[W3 http] late ${w3DiagPrefix(diag, options.method)} error=${w3ErrorLabel(err)} errorPhase=${errorPhase} ` +
              `elapsedMs=${Math.round(performance.now() - started)}`
          );
        } else {
          finishDiag(didTimeout ? 'timeout' : 'error', err);
        }
      }
      reject(err);
    });
    const writeBody = async () => {
      const CHUNK = 1 << 20;
      for (let offset = 0; offset < body.length; offset += CHUNK) {
        const chunk = body.subarray(offset, Math.min(body.length, offset + CHUNK));
        const ok = req.write(chunk);
        if (diag) {
          streamQueuedBytes += chunk.length;
          streamWrites += 1;
        }
        if (!ok) await new Promise<void>((drain) => req.once('drain', drain));
      }
    };
    writeBody()
      .catch((err) => {
        if (diag) {
          writeLoopDone = true;
          errorPhase = 'request-write';
          finishDiag('write-error', err);
        }
        reject(err);
      })
      .then(() => {
        writeLoopDone = true;
        if (!options.holdOpen) req.end();
      });
  });
}

async function w3StartServer(
  bundlePath: string, root: string, limits: Record<string, number>, probeResources = false
): Promise<W3Server> {
  const workbooksDir = path.join(root, 'workbooks');
  const historyDir = path.join(root, 'history');
  fs.mkdirSync(workbooksDir, { recursive: true });
  fs.mkdirSync(historyDir, { recursive: true });
  const child = spawn(process.execPath, probeResources ? ['--expose-gc', bundlePath] : [bundlePath], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      JOTBRINK_CONFIG_DIR: root,
      JOTBRINK_W3_LIMITS: JSON.stringify(limits),
      JOTBRINK_W3_DIRS: JSON.stringify({ workbooks: workbooksDir, history: historyDir }),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr?.setEncoding('utf-8');
  child.stderr?.on('data', (chunk: string) => {
    stderr = (stderr + chunk).slice(-4000);
    for (const line of chunk.split('\n')) {
      if (/^\[W3 http\] server [a-zA-Z0-9= ]+$/.test(line)) console.info(line);
    }
  });
  const server: W3Server = { port: 0, origin: '', child, stderr: () => stderr };

  const port = await new Promise<number>((resolve, reject) => {
    let stdout = '';
    const timer = setTimeout(() => reject(new Error(`W3 test server did not start: ${stderr}`)), 60_000);
    child.stdout!.setEncoding('utf-8');
    child.stdout!.on('data', (chunk: string) => {
      stdout += chunk;
      const newline = stdout.indexOf('\n');
      if (newline < 0) return;
      clearTimeout(timer);
      try {
        resolve(JSON.parse(stdout.slice(0, newline)).port as number);
      } catch (err) {
        reject(err);
      }
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`W3 test server exited early (code ${code}): ${stderr}`));
    });
  });
  server.port = port;
  server.origin = `http://127.0.0.1:${port}`;
  return server;
}

async function w3StopServer(server: W3Server): Promise<void> {
  if (server.child.exitCode !== null || server.child.signalCode !== null) return;
  const exited = new Promise<void>((resolve) => server.child.once('exit', () => resolve()));
  server.child.kill();
  await exited;
}

// Run the real store and IndexedDB in a fresh browser profile, on the test server's origin.
async function w4BrowserProbe(server: W3Server, root: string) {
  const browser = [
    process.env.CHROME_PATH, process.env.PUPPETEER_EXECUTABLE_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  ].find((p): p is string => !!p && fs.existsSync(p));
  if (!browser) throw new Error('Chrome/Chromium required for W4 verification');
  const built = await esbuild.build({
    stdin: { resolveDir: process.cwd(), contents: `
      import { useWorkbookStore as store } from './src/store/useWorkbookStore';
      import { createWorkbookSnapshot, listWorkbookSnapshots } from './src/store/historyClient';
      import { createBlankWorkbook } from './src/core/treeOps';
      import { t } from './src/i18n/messages';
      export async function run() {
        const fetch = window.fetch.bind(window);
        let puts = 0;
        window.fetch = (url, init = {}) => {
          if (init.method === 'PUT') puts++;
          if (init.method !== 'POST') return fetch(url, init);
          const mode = url.endsWith('/wb_w4_timeout') ? 'stall' : 'drop';
          const headers = new Headers(init.headers);
          headers.set('x-w4-response', mode);
          return fetch(url, { ...init, headers });
        };
        const workbook = { ...createBlankWorkbook('W4'), id: 'wb_w4_lost' };
        store.setState({ workbook, hasPendingSave: true, diskSynced: false });
        const meta = await store.getState().createSafetySnapshot('manual', 'W4 lost');
        const toast = store.getState().toastMessage;
        const list = await listWorkbookSnapshots(workbook.id);
        const snapshot = {
          returnedMeta: !!meta, unconfirmed: toast === t('store.history.createUnconfirmed'),
          localOnlyToast: toast === t('store.history.createdLocal', { label: 'W4 lost' }),
          sources: Object.values(list.sources).sort(),
        };
        await store.getState().flushPendingSave();
        const { diskSynced, hasPendingSave, saveStatus } = store.getState();
        let timeoutCode = '';
        try {
          await createWorkbookSnapshot({
            workbook: { ...workbook, id: 'wb_w4_timeout' }, label: 'W4 timeout',
            trigger: 'manual', timeoutMs: 500,
          });
        } catch (err) { timeoutCode = err.code; }
        const timed = await listWorkbookSnapshots('wb_w4_timeout');
        return { snapshot, push: { puts, diskSynced, hasPendingSave, saveStatus },
          timeout: { code: timeoutCode, sources: Object.values(timed.sources) } };
      }
    ` },
    bundle: true, write: false, platform: 'browser', format: 'iife', globalName: 'probe',
    minify: true, define: { 'process.env.NODE_ENV': '"production"' },
  });
  const profile = fs.mkdtempSync(path.join(root, 'w4-profile-'));
  const url = server.origin + '/__test/browser';
  const child = spawn(browser, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-networking', '--remote-debugging-port=0',
    '--user-data-dir=' + profile, url,
  ], {
    stdio: 'ignore', windowsHide: true,
    env: process.platform === 'win32' ? { ...process.env, USERPROFILE: os.userInfo().homedir } : process.env,
  });
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  let ws: WebSocket | undefined;
  try {
    const portFile = path.join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 200 && !ws && child.exitCode === null; i++) {
      await wait(100);
      if (!fs.existsSync(portFile)) continue;
      const port = Number(fs.readFileSync(portFile, 'utf8').split('\n')[0]);
      if (!port) continue;
      const response = await fetch('http://127.0.0.1:' + port + '/json/list').catch(() => null);
      if (!response?.ok) continue;
      const pages = await response.json() as { url: string; webSocketDebuggerUrl: string }[];
      const page = pages.find((p) => p.url === url);
      if (page) ws = new WebSocket(page.webSocketDebuggerUrl);
    }
    if (!ws) throw new Error('W4 test page did not open');
    const socket = ws;
    return await new Promise<{
      snapshot: { returnedMeta: boolean; unconfirmed: boolean; localOnlyToast: boolean; sources: string[] };
      push: { puts: number; diskSynced: boolean; hasPendingSave: boolean; saveStatus: string };
      timeout: { code: string; sources: string[] };
    }>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('W4 browser probe timed out')), 30_000);
      let nextId = 1;
      let pageReady = false;
      let finished = false;
      const pending = new Map<number, (msg: any) => void>();
      const finishError = (err: Error) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        reject(err);
      };
      const send = (method: string, params: Record<string, unknown>, onResult: (msg: any) => void) => {
        const id = nextId++;
        pending.set(id, onResult);
        socket.send(JSON.stringify({ id, method, params }));
      };
      const pollReady = () => {
        send('Runtime.evaluate', {
          expression: `location.href === ${JSON.stringify(url)} && document.readyState === 'complete'`,
          returnByValue: true,
        }, (msg) => {
          if (msg.result?.result?.value === true) {
            pageReady = true;
            send('Runtime.evaluate', {
              expression: built.outputFiles[0].text + '\nprobe.run()', awaitPromise: true, returnByValue: true,
            }, (done) => {
              if (finished) return;
              finished = true;
              clearTimeout(timer);
              if (done.error || done.result?.exceptionDetails) {
                reject(new Error(done.error?.message ?? done.result.exceptionDetails.text));
              } else resolve(done.result.result.value);
            });
          } else {
            setTimeout(() => { if (!finished && !pageReady) pollReady(); }, 50);
          }
        });
      };
      socket.onerror = () => finishError(new Error('W4 browser connection failed'));
      socket.onopen = () => pollReady();
      socket.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (!msg.id || !pending.has(msg.id)) return;
        const handler = pending.get(msg.id)!;
        pending.delete(msg.id);
        handler(msg);
      };
    });
  } finally {
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ id: 2, method: 'Browser.close' }));
      await Promise.race([exited, wait(3000)]);
    }
    ws?.close();
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exited;
  }
}

async function w3Metrics(server: W3Server, reset = false, seq?: number, agent?: http.Agent): Promise<W3Metrics> {
  const pathname = seq === undefined ? '/__test/metrics' : '/__test/metrics?seq=' + seq;
  const res = await w3Call(server, { method: reset ? 'POST' : 'GET', pathname, agent });
  return w3ReadJson<W3Metrics>(res);
}

/** Runs one real request (or group), then prints and records the server-side peak RSS / heap and elapsed time. */
async function w3Measure<T>(
  server: W3Server, label: string, requestBytes: number, run: () => Promise<T>, seq?: number, warmAgent?: http.Agent
): Promise<T> {
  const baseline = await w3Metrics(server, true, seq, warmAgent);
  const started = performance.now();
  let result: T;
  try {
    result = await run();
  } catch (err) {
    const elapsedMs = performance.now() - started;
    const line =
      `[W3 capacity] ${label} | FAILED | request=${requestBytes} bytes (${w3Mb(requestBytes)}) | ` +
      `${Math.round(elapsedMs)} ms | error=${w3ErrorLabel(err)}`;
    w3Measurements.push(line);
    console.info(line);
    throw err;
  }
  const elapsedMs = performance.now() - started;
  const peak = await w3Metrics(server);
  const line =
    `[W3 capacity] ${label} | request=${requestBytes} bytes (${w3Mb(requestBytes)}) | ${Math.round(elapsedMs)} ms | ` +
    `server peak RSS=${w3Mb(peak.peakRss)} (baseline ${w3Mb(baseline.rss)}), ` +
    `peak heapUsed=${w3Mb(peak.peakHeapUsed)} (baseline ${w3Mb(baseline.heapUsed)}) | node ${peak.node}`;
  w3Measurements.push(line);
  console.info(line);
  expect(peak.peakRss).toBeGreaterThan(0);
  // Generous guard against runaway buffering: the large request must not multiply into multi-GiB usage.
  expect(peak.peakRss - baseline.rss).toBeLessThan(2 * 1024 * W3_MIB);
  return result;
}

describe('W3 — 128 MiB workbook and 256 MiB push payloads over real loopback HTTP (history POST / workbooks PUT / bridge push)', () => {
  let root = '';
  let workbooksDir = '';
  let historyDir = '';
  let bundlePath = '';
  let server: W3Server;
  let pngA: Buffer;
  let pngB: Buffer;
  let bigSingle: Workbook; // 132 nodes, image A on the root topic
  let bigBase: Workbook; // 120 nodes, image A
  let bigLocal: Workbook; // base + 12 nodes, root image swapped to B
  let bigRemote: Workbook; // base + 1 node (another tab)
  let midLocal: Workbook;
  let midBase: Workbook;
  let smallEdge: Workbook;
  const savedEnv = process.env.JOTBRINK_CONFIG_DIR;

  beforeAll(async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'jotbrink-w3-capacity-'));
    workbooksDir = path.join(root, 'workbooks');
    historyDir = path.join(root, 'history');
    fs.mkdirSync(workbooksDir, { recursive: true });
    fs.mkdirSync(historyDir, { recursive: true });
    // Any default-directory fallback inside the handlers must also stay inside the synthetic root.
    process.env.JOTBRINK_CONFIG_DIR = root;

    const repoRoot = process.cwd();
    const serverDir = path.join(repoRoot, 'server');
    const entry = path.join(root, 'w3-server.js');
    fs.writeFileSync(entry, W3_SERVER_SOURCE, 'utf-8');
    bundlePath = path.join(root, 'w3-server.bundle.mjs');
    await esbuild.build({
      entryPoints: [entry],
      bundle: true,
      outfile: bundlePath,
      platform: 'node',
      format: 'esm',
      logLevel: 'silent',
      // Bundled CommonJS dependencies (e.g. ws) call require(); give the ESM bundle a real one.
      banner: {
        js: "import { createRequire as __w3CreateRequire } from 'node:module'; const require = __w3CreateRequire(import.meta.url);",
      },
      plugins: [
        {
          name: 'w3-server-alias',
          setup(build) {
            build.onResolve({ filter: /^@w3server\// }, (args) => ({
              path: path.join(serverDir, `${args.path.slice('@w3server/'.length)}.ts`),
            }));
          },
        },
      ],
    });

    // 2400 x 2955 RGB noise -> ~21.3 MiB of PNG -> ~28.4 MB of base64 inside the workbook JSON.
    pngA = w3MakeNoisePng(2400, 2955, 0x1a2b3c4d);
    pngB = w3MakeNoisePng(2400, 2955, 0x5e6f7a8b);
    const infoA = w3ValidatePng(pngA);
    const infoB = w3ValidatePng(pngB);
    console.info(
      `[W3 capacity] synthetic PNGs: A=${pngA.length} bytes (${infoA.width}x${infoA.height}, IDAT ${infoA.idatBytes}), ` +
        `B=${pngB.length} bytes (${infoB.width}x${infoB.height}, IDAT ${infoB.idatBytes}) — signature, CRC per chunk and inflated length verified`
    );

    // One embedded copy of the ~21.3 MiB PNG (~28.4 MB as base64) per workbook keeps a single
    // version above 26,889,387 bytes while a full two-version push still fits under 64 MiB.
    bigSingle = w3MakeWorkbook('wb_w3_single', '大型工作簿：一百三十二節點', 132);
    w3AttachImage(bigSingle, pngA, '內嵌圖片-A.png', -1);

    bigBase = w3MakeWorkbook('wb_w3_push_big', '雙版本合併：基準', 120);
    w3AttachImage(bigBase, pngA, '內嵌圖片-A.png', -1);

    bigLocal = structuredClone(bigBase);
    const localSheet = getActiveSheet(bigLocal);
    for (let i = 0; i < 12; i++) {
      addChildTopic(localSheet, localSheet.rootTopicId, { title: `本機新增節點 ${i + 1}` });
    }
    bigLocal.name = '雙版本合併：本機新版';
    w3AttachImage(bigLocal, pngB, '內嵌圖片-B.png', -1);

    bigRemote = structuredClone(bigBase);
    addChildTopic(getActiveSheet(bigRemote), getActiveSheet(bigRemote).rootTopicId, { title: '遠端同步新增節點' });

    midBase = w3MakeWorkbook('wb_w3_push_mid', '中型雙版本：基準', 40);
    w3AttachImage(midBase, w3MakeNoisePng(1280, 1300, 0x0badf00d), '中型圖片-基準.png', -1);
    midLocal = structuredClone(midBase);
    addChildTopic(getActiveSheet(midLocal), getActiveSheet(midLocal).rootTopicId, { title: '中型本機新增節點' });
    midLocal.name = '中型雙版本：本機新版';
    w3AttachImage(midLocal, w3MakeNoisePng(1280, 1300, 0x600df00d), '中型圖片-新版.png', -1);

    smallEdge = w3MakeWorkbook('wb_w3_edge_template', '邊界測試', 2);

    server = await w3StartServer(bundlePath, root, {});
  }, 240_000);

  afterAll(async () => {
    if (server) await w3StopServer(server);
    if (savedEnv === undefined) delete process.env.JOTBRINK_CONFIG_DIR;
    else process.env.JOTBRINK_CONFIG_DIR = savedEnv;
    if (w3Measurements.length > 0) {
      console.info(`[W3 capacity] summary (${w3Measurements.length} measured cases)\n${w3Measurements.join('\n')}`);
    }
    if (root) fs.rmSync(root, { recursive: true, force: true });
  }, 120_000);

  function bodyOf(value: unknown): Buffer {
    return Buffer.from(JSON.stringify(value), 'utf-8');
  }

  async function getWorkbook(id: string): Promise<Workbook | null> {
    const res = await w3Call(server, { method: 'GET', pathname: `/api/workbooks/${id}` });
    return res.status === 200 ? w3ReadJson<{ workbook: Workbook }>(res).workbook : null;
  }

  async function getSnapshotRecord(workbookId: string, snapshotId: string): Promise<Record<string, unknown> | null> {
    const res = await w3Call(server, { method: 'GET', pathname: `/api/history/${workbookId}/${snapshotId}` });
    return res.status === 200 ? (w3ReadJson<{ snapshot: Record<string, unknown> }>(res).snapshot as Record<string, unknown>) : null;
  }

  function expectNoTempFiles(): void {
    for (const dir of [workbooksDir, historyDir]) {
      const walk = (current: string): string[] => {
        if (!fs.existsSync(current)) return [];
        return fs.readdirSync(current, { withFileTypes: true }).flatMap((entry) =>
          entry.isDirectory() ? walk(path.join(current, entry.name)) : [path.join(current, entry.name)]
        );
      };
      expect(walk(dir).filter((file) => file.endsWith('.tmp'))).toEqual([]);
    }
  }

  it('carries a single 132-node workbook with embedded PNG and Chinese text through a history milestone POST (real HTTP)', async () => {
    const compactBytes = w3CompactBytes(bigSingle);
    expect(compactBytes).toBeGreaterThanOrEqual(W3_SINGLE_MIN_BYTES);
    expect(w3ChildTitles(bigSingle)).toHaveLength(132);
    expect(w3ChildTitles(bigSingle)[0]).toContain('節點');

    const body = bodyOf({ workbook: bigSingle, trigger: 'manual', label: '里程碑：大型單一版本', pinned: true });
    // No Content-Length header -> the server must count the real streamed bytes.
    const created = await w3Measure(server, 'history POST milestone (single, chunked / no Content-Length)', body.length, async () => {
      const res = await w3Call(server, {
        method: 'POST',
        pathname: `/api/history/${bigSingle.id}`,
        body,
        origin: 'same',
      });
      expect(res.status).toBe(200);
      return w3ReadJson<{ ok: boolean; skipped: boolean; meta: { id: string; sizeBytes: number } }>(res);
    });
    expect(created.ok).toBe(true);
    expect(created.skipped).toBe(false);

    const list = w3ReadJson<{ snapshots: Array<{ id: string; label: string; pinned: boolean }> }>(
      await w3Call(server, { method: 'GET', pathname: `/api/history/${bigSingle.id}` })
    );
    expect(list.snapshots.map((s) => s.id)).toEqual([created.meta.id]);
    expect(list.snapshots[0].label).toBe('里程碑：大型單一版本');
    expect(list.snapshots[0].pinned).toBe(true);

    const record = await getSnapshotRecord(bigSingle.id, created.meta.id);
    const stored = record?.workbook as Workbook;
    expect(stored.id).toBe(bigSingle.id);
    expect(w3ContentDigest(stored)).toBe(w3ContentDigest(bigSingle));
    expect(w3ChildTitles(stored)).toHaveLength(132);
    expect(w3ImageDigest(stored, -1)).toBe(w3ImageDigest(bigSingle, -1));
    expect(w3CompactBytes(stored)).toBe(compactBytes);
    console.info(
      `[W3 capacity] single workbook compact UTF-8=${compactBytes} bytes (>= ${W3_SINGLE_MIN_BYTES}), content SHA-256=${w3ContentDigest(bigSingle)}`
    );
  }, 240_000);

  it('carries the same workbook through a workbooks PUT and reads it back byte-identical in content (real HTTP)', async () => {
    const putId = 'wb_w3_put';
    const wb = { ...structuredClone(bigSingle), id: putId };
    const body = bodyOf(wb);
    const saved = await w3Measure(server, 'workbooks PUT (single, Content-Length)', body.length, async () => {
      const res = await w3Call(server, { method: 'PUT', pathname: `/api/workbooks/${putId}`, body, contentLength: true, origin: 'same' });
      expect(res.status).toBe(200);
      return w3ReadJson<{ ok: boolean }>(res);
    });
    expect(saved.ok).toBe(true);
    const readBack = await getWorkbook(putId);
    expect(readBack).not.toBeNull();
    expect(w3ContentDigest(readBack!)).toBe(w3ContentDigest(wb));
    expect(w3ImageDigest(readBack!, -1)).toBe(w3ImageDigest(wb, -1));
  }, 240_000);

  it('accepts an approximately 13 MiB double-version bridge push (new version + base version)', async () => {
    const body = bodyOf({ clientId: 'w3-mid-tab', workbook: midLocal, baseRevision: 0, baseWorkbook: midBase });
    expect(body.length).toBeGreaterThan(12 * W3_MIB);
    expect(body.length).toBeLessThan(14 * W3_MIB);
    const pushed = await w3Measure(server, 'bridge push (mid double version, Content-Length)', body.length, async () => {
      const res = await w3Call(server, { method: 'POST', pathname: '/api/bridge/push', body, contentLength: true, origin: 'same' });
      expect(res.status).toBe(200);
      return w3ReadJson<{ ok: boolean; merged: boolean; revision: number; workbook: Workbook }>(res);
    });
    expect(pushed.ok).toBe(true);
    expect(pushed.merged).toBe(false);
    expect(pushed.revision).toBe(1);
    expect(w3ContentDigest(pushed.workbook)).toBe(w3ContentDigest(midLocal));
    expect(w3ImageDigest((await getWorkbook(midLocal.id))!, -1)).toBe(w3ImageDigest(midLocal, -1));
  }, 240_000);

  it('merges a full-size double-version push three-way with a newer remote revision instead of overwriting it', async () => {
    // 1. base revision on the server
    const basePush = await w3Call(server, {
      method: 'POST',
      pathname: '/api/bridge/push',
      body: bodyOf({ clientId: 'w3-base-tab', workbook: bigBase, baseRevision: 0 }),
      contentLength: true,
      origin: 'same',
    });
    expect(basePush.status).toBe(200);
    expect(w3ReadJson<{ revision: number; merged: boolean }>(basePush).revision).toBe(1);

    // 2. another tab updates the workbook meanwhile -> server revision 2
    const remotePush = await w3Call(server, {
      method: 'POST',
      pathname: '/api/bridge/push',
      body: bodyOf({ clientId: 'w3-remote-tab', workbook: bigRemote, baseRevision: 1, baseWorkbook: bigBase }),
      contentLength: true,
      origin: 'same',
    });
    expect(remotePush.status).toBe(200);
    expect(w3ReadJson<{ revision: number; merged: boolean }>(remotePush)).toMatchObject({ revision: 2, merged: false });

    // 3. local tab still believes revision 1 is current and pushes its full new version + base version
    const body = bodyOf({ clientId: 'w3-local-tab', workbook: bigLocal, baseRevision: 1, baseWorkbook: bigBase });
    expect(body.length).toBeGreaterThanOrEqual(2 * W3_SINGLE_MIN_BYTES);
    expect(body.length).toBeLessThanOrEqual(W3_PUSH_LIMIT);
    const merged = await w3Measure(server, 'bridge push (full-size double version, 3-way merge, chunked / no Content-Length)', body.length, async () => {
      const res = await w3Call(server, { method: 'POST', pathname: '/api/bridge/push', body, origin: 'same' });
      expect(res.status).toBe(200);
      return w3ReadJson<{ ok: boolean; merged: boolean; revision: number; workbook: Workbook }>(res);
    });
    expect(merged.ok).toBe(true);
    expect(merged.merged).toBe(true);
    expect(merged.revision).toBe(3);
    const mergedTitles = new Set(w3ChildTitles(merged.workbook));
    for (const title of [...w3ChildTitles(bigLocal), '遠端同步新增節點']) {
      expect(mergedTitles.has(title)).toBe(true);
    }
    expect(mergedTitles.size).toBe(133);
    expect(w3ImageDigest(merged.workbook, -1)).toBe(w3ImageDigest(bigLocal, -1)); // local image swap kept through the merge

    // 4. a stale tab pushes the OLD content with the same stale base: it must not overwrite newer data
    const staleBody = bodyOf({ clientId: 'w3-stale-tab', workbook: bigBase, baseRevision: 1, baseWorkbook: bigBase });
    const stale = await w3Measure(server, 'bridge push (stale full-size double version after remote update)', staleBody.length, async () => {
      const res = await w3Call(server, {
        method: 'POST',
        pathname: '/api/bridge/push',
        body: staleBody,
        contentLength: true,
        origin: 'same',
      });
      expect(res.status).toBe(200);
      return w3ReadJson<{ ok: boolean; merged: boolean; revision: number; workbook: Workbook }>(res);
    });
    expect(stale.merged).toBe(true);
    expect(stale.revision).toBe(4);
    const onDisk = (await getWorkbook(bigBase.id))!;
    expect(onDisk.revision).toBe(4);
    expect(new Set(w3ChildTitles(onDisk))).toEqual(mergedTitles);
    expect(w3ImageDigest(onDisk, -1)).toBe(w3ImageDigest(bigLocal, -1));
    expect(w3ContentDigest(stale.workbook)).toBe(w3ContentDigest(onDisk));
    console.info(
      `[W3 capacity] double-version push body=${body.length} bytes (${w3Mb(body.length)}), merged content SHA-256=${w3ContentDigest(merged.workbook)}`
    );
  }, 300_000);

  it('reads milestone, workbook and pushed revision back after the test HTTP server process is stopped and restarted', async () => {
    const before = w3ReadJson<{ snapshots: Array<{ id: string }> }>(
      await w3Call(server, { method: 'GET', pathname: `/api/history/${bigSingle.id}` })
    );
    expect(before.snapshots).toHaveLength(1);
    const snapshotId = before.snapshots[0].id;
    const oldPid = (await w3Metrics(server)).pid;

    await w3StopServer(server);
    server = await w3StartServer(bundlePath, root, {});
    expect((await w3Metrics(server)).pid).not.toBe(oldPid);

    const record = await getSnapshotRecord(bigSingle.id, snapshotId);
    expect(record).not.toBeNull();
    expect(w3ContentDigest(record!.workbook as Workbook)).toBe(w3ContentDigest(bigSingle));
    expect(w3ImageDigest(record!.workbook as Workbook, -1)).toBe(w3ImageDigest(bigSingle, -1));

    const put = await getWorkbook('wb_w3_put');
    expect(w3ContentDigest(put!)).toBe(w3ContentDigest({ ...bigSingle, id: 'wb_w3_put' }));
    const pushed = await getWorkbook(bigBase.id);
    expect(pushed!.revision).toBe(4);
    expect(new Set(w3ChildTitles(pushed!))).toEqual(new Set([...w3ChildTitles(bigLocal), '遠端同步新增節點']));
    expect(w3ImageDigest(pushed!, -1)).toBe(w3ImageDigest(bigLocal, -1));

    // The bridge authoritative cache is cold in the new process: its revision comes from disk.
    const bridgeList = w3ReadJson<{ workbooks: Array<{ workbookId: string; revision: number }> }>(
      await w3Call(server, { method: 'GET', pathname: '/api/bridge/workbooks' })
    );
    expect(bridgeList.workbooks.find((w) => w.workbookId === bigBase.id)?.revision).toBe(4);
  }, 120_000);

  it('W5-R1 — rejects delayed creates after DELETE across a real server restart', async () => {
    const id = 'wb_r1_deleted';
    const pathname = '/api/workbooks/' + id;
    const workbook = { ...smallEdge, id, revision: 1 };
    const body = bodyOf(workbook);
    const beacon = () => w3Call(server, {
      method: 'POST', pathname: '/api/workbooks/beacon', origin: 'same', body,
    });
    expect((await beacon()).status).toBe(200);
    expect(await getWorkbook(id)).toMatchObject({ id, revision: 1 });
    expect((await w3Call(server, { method: 'DELETE', pathname, origin: 'same' })).status).toBe(200);
    const oldPid = (await w3Metrics(server)).pid;
    await w3StopServer(server);
    server = await w3StartServer(bundlePath, root, {});
    expect((await w3Metrics(server)).pid).not.toBe(oldPid);
    expect((await beacon()).status).toBe(422);
    expect((await w3Call(server, { method: 'PUT', pathname, origin: 'same', body })).status).toBe(422);
    expect((await w3Call(server, {
      method: 'POST', pathname: '/api/bridge/push', origin: 'same',
      body: bodyOf({ workbook, baseRevision: 1, clientId: 'old' }),
    })).status).toBe(500);
    expect(await getWorkbook(id)).toBeNull();
    expect(fs.existsSync(path.join(workbooksDir, id + '.jotbrink.json'))).toBe(false);
    expect(fs.statSync(path.join(workbooksDir, id + '.jotbrink.json.deleted')).size).toBe(0);
  }, 30_000);

  it('enforces same-origin / permission checks before reading any write body (real HTTP)', async () => {
    const tiny = bodyOf({ workbook: smallEdge, trigger: 'manual', label: 'perm' });
    const routes: Array<{ name: string; method: string; pathname: string; body: Buffer }> = [
      { name: 'history POST', method: 'POST', pathname: `/api/history/${smallEdge.id}`, body: tiny },
      { name: 'workbooks PUT', method: 'PUT', pathname: `/api/workbooks/${smallEdge.id}`, body: bodyOf(smallEdge) },
      { name: 'workbooks POST', method: 'POST', pathname: `/api/workbooks/${smallEdge.id}`, body: bodyOf(smallEdge) },
      { name: 'beacon', method: 'POST', pathname: '/api/workbooks/beacon', body: bodyOf(smallEdge) },
      {
        name: 'bridge push',
        method: 'POST',
        pathname: '/api/bridge/push',
        body: bodyOf({ clientId: 'perm', workbook: smallEdge, baseRevision: 0 }),
      },
    ];
    for (const route of routes) {
      for (const origin of ['none', 'other'] as const) {
        // A huge declared Content-Length must not turn a permission denial into a 413: origin is checked first.
        const res = await w3Call(server, {
          method: route.method,
          pathname: route.pathname,
          body: route.body,
          declaredContentLength: 10 * 1024 * W3_MIB,
          origin,
          holdOpen: true,
        });
        expect(res.status, `${route.name} origin=${origin}`).toBe(403);
        expect(w3ReadJson<{ code?: string }>(res).code).toBe('INVALID_ORIGIN');
      }
    }
    expect(await getWorkbook(smallEdge.id)).toBeNull();
    const historyList = await w3Call(server, { method: 'GET', pathname: `/api/history/${smallEdge.id}` });
    expect(w3ReadJson<{ snapshots: unknown[] }>(historyList).snapshots).toEqual([]);
    expectNoTempFiles();
  }, 60_000);

  it('keeps the legacy non-413 errors: malformed JSON is still 422 on history POST and workbooks PUT, 500 on push', async () => {
    const bad = Buffer.from('{not-valid-json', 'utf-8');
    const history = await w3Call(server, { method: 'POST', pathname: '/api/history/wb_w3_bad_json', body: bad, contentLength: true, origin: 'same' });
    expect(history.status).toBe(422);
    expect(typeof w3ReadJson<{ error: string }>(history).error).toBe('string');
    const put = await w3Call(server, { method: 'PUT', pathname: '/api/workbooks/wb_w3_bad_json', body: bad, contentLength: true, origin: 'same' });
    expect(put.status).toBe(422);
    const push = await w3Call(server, { method: 'POST', pathname: '/api/bridge/push', body: bad, contentLength: true, origin: 'same' });
    expect(push.status).toBe(500);
    expect(await getWorkbook('wb_w3_bad_json')).toBeNull();
  }, 60_000);

  it('W4 browser keeps writes unconfirmed after a lost acknowledgement or a timeout', async () => {
    const result = await w4BrowserProbe(server, root);
    console.info('[W4 browser]', JSON.stringify(result));
    // Check the real writes independently of the browser's interpretation.
    for (const id of ['wb_w4_lost', 'wb_w4_timeout']) {
      const disk = await listSnapshotsFromDisk(id, historyDir);
      expect.soft(disk.snapshots).toHaveLength(1);
      expect.soft(disk.snapshots[0]?.workbookId).toBe(id);
    }
    expect.soft((await getWorkbook('wb_w4_lost'))?.revision).toBeGreaterThan(0);
    expect.soft(result.push).toEqual({ puts: 0, diskSynced: false, hasPendingSave: true, saveStatus: 'idle' });
    expect.soft(result.timeout).toEqual({ code: 'SNAPSHOT_RESULT_UNKNOWN', sources: ['disk'] });
    expect(result.snapshot).toEqual({ returnedMeta: false, unconfirmed: true, localOnlyToast: false, sources: ['disk'] });
    expectNoTempFiles();
  }, 60_000);

  it('W4 disk errors do not disclose the synthetic storage path to local or non-local clients', async () => {
    const marker = 'w4-private-directory';
    const faultRoot = path.join(root, marker);
    const faultServer = await w3StartServer(bundlePath, faultRoot, {});
    try {
      // Filesystem conflicts in this disposable root force real mkdir/rename failures.
      const workbook = { ...smallEdge, id: 'wb_w4_disk_error' };
      fs.writeFileSync(path.join(faultRoot, 'history', workbook.id), 'blocked');
      fs.mkdirSync(path.join(faultRoot, 'workbooks', workbook.id + '.jotbrink.json'));
      const requests = [
        { pathname: '/api/history/' + workbook.id, method: 'POST', body: bodyOf({ workbook, trigger: 'manual' }) },
        { pathname: '/api/workbooks/' + workbook.id, method: 'PUT', body: bodyOf(workbook) },
        { pathname: '/api/workbooks/' + workbook.id, method: 'POST', body: bodyOf(workbook) },
        { pathname: '/api/workbooks/beacon', method: 'POST', body: bodyOf(workbook) },
        { pathname: '/api/bridge/push', method: 'POST', body: bodyOf({ workbook, baseRevision: 0 }) },
      ];
      for (const req of requests) {
        const res = await w3Call(faultServer, { ...req, origin: 'same', contentLength: true });
        const status = req.pathname === '/api/bridge/push' ? 500 : 422;
        expect(res.status).toBe(status);
        const body = w3ReadJson<{ error: string }>(res);
        expect(typeof body.error).toBe('string');
        expect(Object.keys(body)).toEqual(['error']);
        expect.soft(res.buffer.includes(marker), req.method + ' ' + req.pathname + ' exposed a path').toBe(false);

        // Same-origin non-loopback branch, using synthetic request metadata only.
        const remote = createMockReq({
          url: req.pathname, method: req.method, body: req.body.toString('utf8'),
          headers: { host: 'workbook.example', origin: 'http://workbook.example' },
        });
        remote.socket = { remoteAddress: '192.0.2.1' } as http.IncomingMessage['socket'];
        const reply = createMockRes();
        const options = {
          historyBaseDir: path.join(faultRoot, 'history'),
          workbooksDir: path.join(faultRoot, 'workbooks'),
        };
        const handler = req.pathname.startsWith('/api/history/') ? handleHistoryHttp
          : req.pathname === '/api/bridge/push' ? handleMcpBridgeHttp : handleWorkbooksHttp;
        await handler(remote, reply.res, undefined, options);
        expect(reply.getStatus()).toBe(status);
        expect(reply.getJson()).toEqual(body);
      }
      expect(fs.readdirSync(path.join(faultRoot, 'workbooks')).filter((f) => f.endsWith('.tmp'))).toEqual([]);
    } finally {
      await w3StopServer(faultServer);
    }
  }, 60_000);

  it('W4 replays a keyed POST under the lock and after restart without merging separate user actions', async () => {
    const workbook = { ...smallEdge, id: 'wb_w4_replay' };
    const label = 'W4 replay';
    const key = 'ab'.repeat(16);
    const post = (key: string, value = workbook) => w3Call(server, {
      method: 'POST', pathname: '/api/history/' + workbook.id, origin: 'same', key,
      body: bodyOf({ workbook: value, label, trigger: 'manual', pinned: true }),
    });
    const idOf = (res: W3Response) => {
      expect(res.status).toBe(200);
      return w3ReadJson<{ meta: { id: string } }>(res).meta.id;
    };
    const ids = (await Promise.all([post(key), post(key)])).map(idOf);
    expect(ids[0]).toBe(ids[1]);
    await w3StopServer(server);
    server = await w3StartServer(bundlePath, root, {});
    expect(idOf(await post(key))).toBe(ids[0]);
    const mismatch = await post(key, { ...workbook, name: 'different' });
    expect(mismatch.status).toBe(409);
    expect(w3ReadJson(mismatch).code).toBe('SNAPSHOT_KEY_CONFLICT');
    expect((await post('invalid')).status).toBe(400);
    const second = idOf(await post('cd'.repeat(16)));
    expect(second).not.toBe(ids[0]);
    const list = await listSnapshotsFromDisk(workbook.id, historyDir);
    expect(list.snapshots.map((item) => item.id).sort()).toEqual([ids[0], second].sort());
    expect((await getSnapshotRecord(workbook.id, ids[0]))?.workbook).toEqual(JSON.parse(JSON.stringify(workbook)));
    expectNoTempFiles();
  }, 90_000);

  it('W4 never publishes a failed revision to bridge state, disk or the SSE peer before a successful retry', async () => {
    const id = 'wb_w4_failed_push';
    const push = (name: string, baseRevision: number, failWrite = false) => w3Call(server, {
      method: 'POST', pathname: '/api/bridge/push', origin: 'same', failWrite,
      body: bodyOf({ clientId: 'w4-writer', workbook: { ...smallEdge, id, name, revision: baseRevision }, baseRevision }),
    });
    const confirmed = await push('confirmed', 0);
    expect(confirmed.status).toBe(200);
    expect(w3ReadJson(confirmed)).toMatchObject({ revision: 1, workbook: { id, name: 'confirmed' } });
    const file = path.join(workbooksDir, id + '.jotbrink.json');
    const original = fs.readFileSync(file);
    const stream = await fetch(server.origin + '/api/bridge/events?clientId=w4-peer&activeWorkbookId=' + id,
      { signal: AbortSignal.timeout(15_000) });
    expect(stream.status).toBe(200);
    const reader = stream.body!.getReader();
    const decoder = new TextDecoder();
    try {
      const failure = await push('failed', 1, true);
      expect(failure.status).toBe(500);
      expect(w3ReadJson(failure)).toEqual({ error: 'Bridge error' });
      const hitHeader = failure.headers['x-w4-write-fault-hit'];
      expect(typeof hitHeader).toBe('string');
      const hit = JSON.parse(String(hitHeader));
      expect(hit).toEqual({
        stage: 'rename', code: 'EIO',
        confirmed: { id, revision: 1, name: 'confirmed' },
        staged: { id, revision: 2, name: 'failed' },
      });
      console.info('[W4 write fault]', JSON.stringify(hit));
      const current = await w3Call(server, { method: 'GET', pathname: '/api/bridge/state?workbookId=' + id });
      expect(w3ReadJson(current)).toMatchObject({ snapshot: { revision: 1, workbookName: 'confirmed' } });
      expect(await getWorkbook(id)).toMatchObject({ revision: 1, name: 'confirmed' });
      expect(fs.readFileSync(file)).toEqual(original);
      expectNoTempFiles();
      const retry = await push('retry', 1);
      expect(retry.status).toBe(200);
      expect(w3ReadJson(retry)).toMatchObject({ revision: 2, merged: false, deliveredPeers: 1 });
      expect(await getWorkbook(id)).toMatchObject({ revision: 2, name: 'retry' });
      // SSE is ordered. The first workbook_sync after subscription must be the retry.
      let events = '';
      while (!events.includes('event: workbook_sync\ndata: ') || !events.split('event: workbook_sync\ndata: ')[1].includes('\n\n')) {
        const next = await reader.read();
        if (next.done) throw new Error('SSE peer closed before retry');
        events += decoder.decode(next.value, { stream: true });
      }
      const first = events.split('event: workbook_sync\ndata: ')[1].split('\n')[0];
      expect(JSON.parse(first)).toMatchObject({ revision: 2, workbook: { name: 'retry' } });
      expectNoTempFiles();
    } finally {
      await reader.cancel();
    }
  }, 30_000);

  it('W4 measures repeated concurrent large writes and verifies both workbooks', async () => {
    const items = ['wb_w4_parallel_a', 'wb_w4_parallel_b'].map((id) => ({ ...bigSingle, id }));
    const bodies = items.map(bodyOf);
    for (let round = 1; round <= 3; round++) {
      const results = await w3Measure(server, 'parallel PUT pair round ' + round, bodies[0].length + bodies[1].length,
        () => Promise.all(items.map((item, i) => w3Call(server, {
          method: 'PUT', pathname: '/api/workbooks/' + item.id, body: bodies[i], origin: 'same', contentLength: i === 0,
        }))));
      expect(results.map((res) => res.status)).toEqual([200, 200]);
      expectNoTempFiles();
    }
    for (const item of items) {
      expect(w3ContentDigest((await getWorkbook(item.id))!)).toBe(w3ContentDigest(item));
      removeWritten(item.id);
    }
  }, 180_000);

  type EdgeEndpoint = 'history' | 'workbooks' | 'push' | 'beacon' | 'workbooksPost';

  function edgeBody(endpoint: EdgeEndpoint, totalBytes: number, id: string): { body: Buffer; paddingLength: number } {
    // A full-size push carries two revisions. Split the padding between them.
    const baseWorkbook = endpoint === 'push' && totalBytes > W3_NEW_LIMIT
      ? { ...smallEdge, id, padding: '' } : undefined;
    const workbook = { ...smallEdge, id, padding: '' };
    const payload = endpoint === 'history'
      ? { workbook, trigger: 'manual', label: 'edge' }
      : endpoint === 'push'
        ? { clientId: 'w3-edge', baseRevision: 0, workbook, baseWorkbook }
        : workbook;
    // Fill the wire buffer directly instead of materializing a 256 MiB UTF-16 string.
    const parts = JSON.stringify(payload).split('"padding":""');
    const totalPadding = totalBytes - bodyOf(payload).length;
    const paddingLength = baseWorkbook ? Math.floor(totalPadding / 2) : totalPadding;
    expect(paddingLength).toBeGreaterThan(0);
    const body = Buffer.alloc(totalBytes, 120);
    let pos = body.write(parts[0]);
    for (let i = 1; i < parts.length; i++) {
      pos += body.write('"padding":"', pos);
      pos += i === 1 ? paddingLength : totalPadding - paddingLength;
      pos += body.write('"' + parts[i], pos);
    }
    expect(pos).toBe(totalBytes);
    return { body, paddingLength };
  }

  const edgeRoute: Record<EdgeEndpoint, { method: string; pathname: (id: string) => string }> = {
    history: { method: 'POST', pathname: (id) => `/api/history/${id}` },
    workbooks: { method: 'PUT', pathname: (id) => `/api/workbooks/${id}` },
    push: { method: 'POST', pathname: () => '/api/bridge/push' },
    workbooksPost: { method: 'POST', pathname: (id) => `/api/workbooks/${id}` },
    beacon: { method: 'POST', pathname: () => '/api/workbooks/beacon' },
  };

  async function expectWritten(endpoint: EdgeEndpoint, id: string, paddingLength: number): Promise<void> {
    function checkContent(wb: Workbook & { padding?: string }): void {
      expect(w3ContentDigest(wb)).toBe(w3ContentDigest({ ...smallEdge, id }));
      expect(wb.padding).toHaveLength(paddingLength);
      // Compare every padding character without printing a multi-MiB string on failure.
      expect(typeof wb.padding === 'string' && !/[^x]/.test(wb.padding)).toBe(true);
    }
    if (endpoint === 'history') {
      const list = w3ReadJson<{ snapshots: Array<{ id: string }> }>(
        await w3Call(server, { method: 'GET', pathname: `/api/history/${id}` })
      );
      expect(list.snapshots).toHaveLength(1);
      const record = await getSnapshotRecord(id, list.snapshots[0].id);
      checkContent(record!.workbook as Workbook);
    } else {
      const wb = await getWorkbook(id);
      expect(wb, `${endpoint} workbook should exist`).not.toBeNull();
      checkContent(wb!);
    }
  }

  async function expectNothingWritten(endpoint: EdgeEndpoint, id: string): Promise<void> {
    if (endpoint === 'history') {
      const list = w3ReadJson<{ snapshots: unknown[] }>(await w3Call(server, { method: 'GET', pathname: `/api/history/${id}` }));
      expect(list.snapshots).toEqual([]);
      const dir = path.join(historyDir, id);
      expect(fs.existsSync(dir) ? fs.readdirSync(dir) : []).toEqual([]);
    } else {
      expect(await getWorkbook(id)).toBeNull();
      expect(fs.existsSync(path.join(workbooksDir, `${id}.jotbrink.json`))).toBe(false);
      expect(fs.existsSync(path.join(workbooksDir, `${id}.mindflow.json`))).toBe(false);
    }
    expectNoTempFiles();
  }

  function removeWritten(id: string): void {
    fs.rmSync(path.join(historyDir, id), { recursive: true, force: true });
    fs.rmSync(path.join(workbooksDir, `${id}.jotbrink.json`), { force: true });
    fs.rmSync(path.join(workbooksDir, `${id}.mindflow.json`), { force: true });
  }

  function w3PartialWriteSummary(endpoint: EdgeEndpoint, id: string): string {
    const tempFiles = (dir: string): number => {
      if (!fs.existsSync(dir)) return 0;
      const walk = (current: string): string[] => {
        return fs.readdirSync(current, { withFileTypes: true }).flatMap((entry) => {
          const child = path.join(current, entry.name);
          return entry.isDirectory() ? walk(child) : [child];
        });
      };
      return walk(dir).filter((file) => file.endsWith('.tmp')).length;
    };
    try {
      if (endpoint === 'history') {
        const dir = path.join(historyDir, id);
        const entries = fs.existsSync(dir) ? fs.readdirSync(dir).length : 0;
        return `disk=history entries=${entries} tempFiles=${tempFiles(historyDir)}`;
      }
      const canonical = fs.existsSync(path.join(workbooksDir, `${id}.jotbrink.json`));
      const legacy = fs.existsSync(path.join(workbooksDir, `${id}.mindflow.json`));
      return `disk=workbooks canonical=${canonical} legacy=${legacy} tempFiles=${tempFiles(workbooksDir)}`;
    } catch (err) {
      return `disk=inspect-failed error=${w3ErrorLabel(err)}`;
    }
  }

  async function runEdgeCase(
    strategy: 'original' | 'fresh' | 'reuse',
    target: W3Server,
    endpoint: EdgeEndpoint,
    limit: number,
    offset: -1 | 0 | 1,
    mode: 'content-length' | 'chunked',
    index: number,
    maxBytes = limit
  ): Promise<void> {
    const id = `wb_w3_edge_${endpoint}_${index}`;
    const totalBytes = limit + offset;
    const { body, paddingLength } = edgeBody(endpoint, totalBytes, id);
    expect(body.length).toBe(totalBytes);
    const route = edgeRoute[endpoint];
    const over = totalBytes > maxBytes;
    const label = `seq=${index} ${strategy} ${endpoint} limit=${maxBytes} body=${limit}${offset >= 0 ? '+' : ''}${offset}=${totalBytes} ${mode}`;
    const diag: W3RequestDiag = {
      seq: index,
      role: 'measured',
      resource: endpoint,
      limitBytes: limit,
      maxBytes,
      offset,
      mode,
    };
    // For reuse, warm the dedicated agent with the existing baseline request.
    // For fresh, only the measured request uses the new agent, as in the reproducer.
    const agent = strategy === 'original' ? undefined : new http.Agent({ keepAlive: true, scheduling: 'lifo', timeout: 5000 });
    const res = await w3Measure(target, label, body.length, async () =>
      w3Call(target, {
        method: route.method,
        pathname: route.pathname(id),
        body,
        contentLength: mode === 'content-length',
        origin: 'same',
        holdOpen: over,
        diag,
        agent,
      }), index, strategy === 'reuse' ? agent : undefined
    ).finally(() => agent?.destroy()).catch((err) => {
      console.info(`[W3 http] disk-check seq=${index} role=measured resource=${endpoint} ${w3PartialWriteSummary(endpoint, id)} error=${w3ErrorLabel(err)}`);
      throw err;
    });
    if (strategy !== 'original') expect(res.reusedSocket, label).toBe(strategy === 'reuse');
    expect(res.complete, label).toBe(true);
    if (over) {
      expect(res.elapsedMs, label).toBeLessThan(5000);
      expect(res.status, label).toBe(413);
      expect(res.headers.connection, label).toBe('close');
      expect(w3ReadJson<{ code?: string; maxBytes?: number; error?: string }>(res), label).toMatchObject({
        code: 'PAYLOAD_TOO_LARGE',
        maxBytes,
      });
      await expectNothingWritten(endpoint, id);
    } else {
      expect(res.status, label).toBe(200);
      await expectWritten(endpoint, id, paddingLength);
    }
    removeWritten(id);
  }

  describe.each(['original', 'fresh', 'reuse'] as const)('%s connections', (strategy) => {
    // Different ids prevent a previous bridge revision from affecting a later strategy.
    const first = strategy === 'original' ? 0 : strategy === 'fresh' ? 1000 : 2000;
    it('rejects limit + 1 and accepts limit - 1 / limit with an injected small limit, with and without Content-Length (real HTTP)', async () => {
      const injected = await w3StartServer(bundlePath, root, { history: 4096, workbooks: 4096, push: 4096 });
      try {
        let index = first;
        for (const endpoint of ['history', 'workbooks', 'push'] as const) {
          for (const mode of ['content-length', 'chunked'] as const) {
            for (const offset of [-1, 0, 1] as const) {
              await runEdgeCase(strategy, injected, endpoint, 4096, offset, mode, index++);
            }
          }
        }
        // Collect close events before terminating this short-lived fixture.
        await w3Call(injected, { method: 'GET', pathname: '/__test/closed' });
      } finally {
        await w3StopServer(injected);
      }
    }, 180_000);

    it('keeps the beacon at 25 MiB with and without Content-Length and never writes an oversized request', async () => {
      let index = first + 200;
      for (const mode of ['content-length', 'chunked'] as const) {
        for (const offset of [-1, 0, 1] as const) {
          await runEdgeCase(strategy, server, 'beacon', W3_OLD_LIMIT, offset, mode, index++);
        }
      }
    }, 180_000);

    it('keeps ordinary workbooks POST at 25 MiB for both transfer modes', async () => {
      let index = first + 300;
      for (const mode of ['content-length', 'chunked'] as const) {
        for (const offset of [-1, 0, 1] as const) {
          await runEdgeCase(strategy, server, 'workbooksPost', W3_OLD_LIMIT, offset, mode, index++);
        }
      }
    }, 180_000);

    it('honours the real limits on full-size requests: old 25 MiB accepted, only +1 rejected at each new limit', async () => {
      let index = first + 100;
      for (const endpoint of ['history', 'workbooks', 'push'] as const) {
        for (const mode of ['content-length', 'chunked'] as const) {
          const limit = endpoint === 'push' ? W3_PUSH_LIMIT : W3_NEW_LIMIT;
          for (const offset of [-1, 0, 1] as const) {
            await runEdgeCase(strategy, server, endpoint, W3_OLD_LIMIT, offset, mode, index++, limit);
          }
          for (const offset of [-1, 0, 1] as const) {
            await runEdgeCase(strategy, server, endpoint, limit, offset, mode, index++);
          }
        }
      }
    }, 900_000);
  });

  it('releases sockets, timers and retained buffers after sequential and parallel 413s', async () => {
    const target = await w3StartServer(bundlePath, root, { workbooks: 4096 }, true);
    const agent = new http.Agent({ keepAlive: true });
    const body = Buffer.alloc(256 * 1024, 120);
    const resources = async () => {
      // Observe after the fixed close deadline and a turn for async_hooks destroy.
      await new Promise((resolve) => setTimeout(resolve, 200));
      const res = await w3Call(target, { method: 'GET', pathname: '/__test/resources' });
      const stats = w3ReadJson<{
        sockets: number; timers: number; rss: number; heapUsed: number; arrayBuffers: number;
      }>(res);
      console.info('[W4 resources]', JSON.stringify(stats));
      return stats;
    };
    const id = 'wb_w4_overflow_probe';
    const rejectUpload = async (contentLength: boolean) => {
      const res = await w3Call(target, {
        method: 'POST', pathname: '/api/workbooks/' + id, origin: 'same', agent,
        body, contentLength, holdOpen: true,
      });
      expect(res.status).toBe(413);
      expect(res.complete).toBe(true);
      expect(res.headers.connection).toBe('close');
      expect(w3ReadJson(res)).toMatchObject({ code: 'PAYLOAD_TOO_LARGE', maxBytes: 4096 });
      expect(res.elapsedMs).toBeLessThan(5000);
    };
    try {
      const baseline = await resources();
      for (let round = 0; round < 5; round++) {
        for (let i = 0; i < 16; i++) await rejectUpload(i % 2 === 0);
        await Promise.all(Array.from({ length: 16 }, (_, i) => rejectUpload(i % 2 === 0)));
        const current = await resources();
        expect(current.sockets).toBe(baseline.sockets);
        expect(current.timers).toBeLessThanOrEqual(baseline.timers);
        // A round sends 8 MiB. Retaining even one round across GC is a failure.
        expect(current.heapUsed + current.arrayBuffers - baseline.heapUsed - baseline.arrayBuffers)
          .toBeLessThan(32 * body.length);
        await expectNothingWritten('workbooksPost', id);
      }
    } finally {
      agent.destroy();
      await w3StopServer(target);
    }
  }, 60_000);
});
