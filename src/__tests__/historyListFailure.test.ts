import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBlankWorkbook } from '../core/treeOps';
import type { WorkbookSnapshotMeta, WorkbookSnapshotRecord } from '../core/versionHistory';
import { MESSAGES } from '../i18n/messages';
import { ZH_CN_PACK } from '../i18n/messages';
import { pushWorkbookToCollabServerDetailed } from '../store/storage';

const originalFetch = globalThis.fetch;
const kvStore = new Map<string, unknown>();
let idbReadError: Error | null = null;
let idbPutError: Error | null = null;
const clone = <T>(value: T): T => structuredClone(value);
const indexKey = (workbookId: string) => `jotbrink:history:index:${workbookId}`;
const recordKey = (workbookId: string, snapshotId: string) =>
  `jotbrink:history:snap:${workbookId}:${snapshotId}`;

function makeMeta(id: string, overrides: Partial<WorkbookSnapshotMeta> = {}): WorkbookSnapshotMeta {
  return {
    id,
    workbookId: 'wb_test',
    workbookName: 'Test',
    createdAt: 1_700_000_000_000,
    trigger: 'auto-interval',
    label: id,
    pinned: false,
    sheetCount: 1,
    topicCount: 1,
    linkCount: 0,
    sizeBytes: 128,
    contentHash: `hash_${id}`,
    ...overrides,
  };
}

function makeRecord(meta: WorkbookSnapshotMeta): WorkbookSnapshotRecord {
  const workbook = createBlankWorkbook(meta.workbookName);
  workbook.id = meta.workbookId;
  return { meta: clone(meta), workbook };
}

function seedLocal(meta: WorkbookSnapshotMeta, record = makeRecord(meta)): void {
  const current = (kvStore.get(indexKey(meta.workbookId)) as WorkbookSnapshotMeta[] | undefined) ?? [];
  kvStore.set(indexKey(meta.workbookId), [...current, clone(meta)]);
  kvStore.set(recordKey(meta.workbookId, meta.id), clone(record));
}

function localIndex(workbookId: string): WorkbookSnapshotMeta[] {
  return (kvStore.get(indexKey(workbookId)) as WorkbookSnapshotMeta[] | undefined) ?? [];
}

function localRecord(workbookId: string, snapshotId: string): WorkbookSnapshotRecord | undefined {
  return kvStore.get(recordKey(workbookId, snapshotId)) as WorkbookSnapshotRecord | undefined;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('history list merge, failure reporting, and source routing', () => {
  let client: typeof import('../store/historyClient');

  beforeEach(async () => {
    kvStore.clear();
    idbReadError = null;
    idbPutError = null;
    vi.resetModules();
    vi.doMock('idb', () => ({
      openDB: async () => ({
        get: async (_store: string, key: string) => {
          if (idbReadError) throw idbReadError;
          const value = kvStore.get(key);
          return value === undefined ? undefined : clone(value);
        },
        transaction: () => {
          const store = {
            get: async (key: string) => {
              if (idbReadError) throw idbReadError;
              const value = kvStore.get(key);
              return value === undefined ? undefined : clone(value);
            },
            put: async (value: unknown, key: string) => {
              if (idbPutError) throw idbPutError;
              kvStore.set(key, clone(value));
              return key;
            },
            delete: async (key: string) => {
              kvStore.delete(key);
            },
          };
          return {
            objectStore: () => store,
            abort: () => {},
            done: Promise.resolve(),
          };
        },
      }),
    }));
    vi.stubGlobal('indexedDB', {});
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('offline')) as typeof fetch;
    client = await import('../store/historyClient');
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.doUnmock('idb');
    vi.resetModules();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('returns diskBacked=true and no diskError when GET succeeds', async () => {
    const snap = makeMeta('snap_disk_1', { trigger: 'manual', label: 'Disk Snapshot', pinned: true });
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse({ dir: '/mock/history/wb_test', snapshots: [snap] })
    ) as typeof fetch;

    const res = await client.listWorkbookSnapshots('wb_test');
    expect(res.diskBacked).toBe(true);
    expect(res.diskError).toBeUndefined();
    expect(res.dir).toBe('/mock/history/wb_test');
    expect(res.snapshots).toEqual([snap]);
    expect(res.sources).toEqual({ snap_disk_1: 'disk' });
    expect(res.incomplete).toBe(false);
  });

  it('reports HTTP status and server error detail when GET returns non-OK JSON', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse({ error: 'disk read failed' }, 500)
    ) as typeof fetch;

    const res = await client.listWorkbookSnapshots('wb_test');
    expect(res.diskBacked).toBe(false);
    expect(res.dir).toBeNull();
    expect(res.diskError).toBe('HTTP 500: disk read failed');
    expect(res.incomplete).toBe(true);
  });

  it('reports HTTP status when GET returns non-OK non-JSON body', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(new Response('Forbidden', { status: 403 })) as typeof fetch;

    const res = await client.listWorkbookSnapshots('wb_test');
    expect(res.diskBacked).toBe(false);
    expect(res.diskError).toBe('HTTP 403');
  });

  it('reports error message when fetch rejects with a network error', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('network down')) as typeof fetch;

    const res = await client.listWorkbookSnapshots('wb_test');
    expect(res.diskBacked).toBe(false);
    expect(res.diskError).toBe('network down');
  });

  it('reports error when GET returns 200 with invalid JSON', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(new Response('not-json', { status: 200 })) as typeof fetch;

    const res = await client.listWorkbookSnapshots('wb_test');
    expect(res.diskBacked).toBe(false);
    expect(res.diskError).toBeTruthy();
    expect(res.incomplete).toBe(true);
  });

  it('leaves diskError undefined when fetch is unavailable', async () => {
    vi.stubGlobal('fetch', undefined);

    const res = await client.listWorkbookSnapshots('wb_test');
    expect(res.diskBacked).toBe(false);
    expect(res.diskError).toBeUndefined();
    expect(res.snapshots).toEqual([]);
  });

  it('aborts a stalled GET and reports its timeout while preserving local snapshots', async () => {
    const local = makeMeta('local_during_timeout');
    kvStore.set(indexKey('wb_test'), [local]);
    let aborted = false;
    globalThis.fetch = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          aborted = true;
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    }) as typeof fetch;

    const res = await client.listWorkbookSnapshots('wb_test', { timeoutMs: 20 });
    expect(aborted).toBe(true);
    expect(res.diskError).toContain('timed out after 20ms');
    expect(res.snapshots).toEqual([local]);
    expect(res.sources).toEqual({ local_during_timeout: 'local' });
  });

  it('merges 17 disk and 22 local snapshots into 39 entries with 10 manual milestones', async () => {
    const disk = Array.from({ length: 17 }, (_, i) =>
      makeMeta(`disk_${i}`, {
        createdAt: 1_700_000_100_000 + i,
        trigger: i < 4 ? 'manual' : 'auto-interval',
        pinned: i < 4,
      })
    );
    const local = Array.from({ length: 22 }, (_, i) =>
      makeMeta(`local_${i}`, {
        createdAt: 1_700_000_200_000 + i,
        trigger: i < 6 ? 'manual' : 'auto-interval',
        pinned: i < 6,
      })
    );
    kvStore.set(indexKey('wb_test'), local);
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse({ snapshots: disk })) as typeof fetch;

    const res = await client.listWorkbookSnapshots('wb_test');
    expect(res.snapshots).toHaveLength(39);
    expect(res.snapshots.filter((snap) => snap.trigger === 'manual')).toHaveLength(10);
    expect(res.conflicts).toEqual([]);
    expect(res.incomplete).toBe(false);
    expect(Object.values(res.sources).filter((source) => source === 'disk')).toHaveLength(17);
    expect(Object.values(res.sources).filter((source) => source === 'local')).toHaveLength(22);
  });

  it('deduplicates identical same-id records as both and retains different ids with equal content', async () => {
    const shared = makeMeta('shared', { contentHash: 'same-shared' });
    const diskTwin = makeMeta('disk_twin', { contentHash: 'same-content' });
    const localTwin = makeMeta('local_twin', { contentHash: 'same-content' });
    kvStore.set(indexKey('wb_test'), [clone(shared), localTwin]);
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse({ snapshots: [shared, diskTwin] })
    ) as typeof fetch;

    const res = await client.listWorkbookSnapshots('wb_test');
    expect(res.snapshots.map((snap) => snap.id).sort()).toEqual(['disk_twin', 'local_twin', 'shared']);
    expect(res.sources).toEqual({ shared: 'both', disk_twin: 'disk', local_twin: 'local' });
    expect(res.conflicts).toEqual([]);
  });

  it('reports same-id differing metadata as a conflict and excludes it from actionable snapshots', async () => {
    const disk = makeMeta('shared_conflict', { label: 'Disk version' });
    const local = makeMeta('shared_conflict', { label: 'Local version' });
    kvStore.set(indexKey('wb_test'), [local]);
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse({ snapshots: [disk] })) as typeof fetch;

    const res = await client.listWorkbookSnapshots('wb_test');
    expect(res.snapshots).toEqual([]);
    expect(res.sources).toEqual({});
    expect(res.conflicts).toEqual(['shared_conflict']);
    expect(res.incomplete).toBe(true);
  });

  it('keeps local snapshots visible when disk returns a valid empty list', async () => {
    const local = makeMeta('local_only', { trigger: 'manual', pinned: true });
    kvStore.set(indexKey('wb_test'), [local]);
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse({ snapshots: [] })) as typeof fetch;

    const res = await client.listWorkbookSnapshots('wb_test');
    expect(res.diskBacked).toBe(true);
    expect(res.diskError).toBeUndefined();
    expect(res.snapshots).toEqual([local]);
    expect(res.sources).toEqual({ local_only: 'local' });
  });

  it('surfaces IndexedDB read errors without hiding disk entries or calling the local list empty', async () => {
    const disk = makeMeta('disk_visible');
    idbReadError = new Error('IDB index unreadable');
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse({ snapshots: [disk] })) as typeof fetch;

    const res = await client.listWorkbookSnapshots('wb_test');
    expect(res.snapshots).toEqual([disk]);
    expect(res.localError).toBe('IDB index unreadable');
    expect(res.incomplete).toBe(true);
  });

  it('keeps local entries visible when disk fails with HTTP 500', async () => {
    const local = makeMeta('local_survives_disk_500');
    kvStore.set(indexKey('wb_test'), [local]);
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse({ error: 'index broken' }, 500)) as typeof fetch;

    const res = await client.listWorkbookSnapshots('wb_test');
    expect(res.diskError).toBe('HTTP 500: index broken');
    expect(res.snapshots).toEqual([local]);
    expect(res.incomplete).toBe(true);
  });

  it('does not disguise an IndexedDB read failure as a missing snapshot during legacy load fallback', async () => {
    idbReadError = new Error('IDB record unreadable');
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('offline')) as typeof fetch;
    await expect(client.loadWorkbookSnapshot('wb_test', 'unreadable')).rejects.toThrow(
      'IDB record unreadable'
    );
  });

  it('loads a local snapshot without calling fetch', async () => {
    const meta = makeMeta('local_load');
    const record = makeRecord(meta);
    seedLocal(meta, record);
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as typeof fetch;

    await expect(
      client.loadWorkbookSnapshot('wb_test', meta.id, { source: 'local' })
    ).resolves.toEqual(record);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('loads identical both records but rejects differing full snapshot content', async () => {
    const meta = makeMeta('both_load');
    const record = makeRecord(meta);
    seedLocal(meta, record);
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse({ snapshot: record })) as typeof fetch;
    await expect(
      client.loadWorkbookSnapshot('wb_test', meta.id, { source: 'both' })
    ).resolves.toEqual(record);

    const changed = clone(record);
    changed.workbook.name = 'Conflicting workbook';
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse({ snapshot: changed })) as typeof fetch;
    await expect(
      client.loadWorkbookSnapshot('wb_test', meta.id, { source: 'both' })
    ).rejects.toMatchObject({ status: 409, code: 'SNAPSHOT_CONFLICT' });
  });

  it('pins a local-only snapshot without calling fetch and updates index plus record', async () => {
    const meta = makeMeta('local_pin', { pinned: true });
    seedLocal(meta);
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as typeof fetch;

    await client.updateWorkbookSnapshotMeta('wb_test', meta.id, { pinned: false }, { source: 'local' });
    expect(localIndex('wb_test')[0].pinned).toBe(false);
    expect(localRecord('wb_test', meta.id)?.meta.pinned).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('mirrors a successful both pin into IndexedDB', async () => {
    const meta = makeMeta('both_pin', { pinned: true });
    seedLocal(meta);
    const updated = { ...meta, pinned: false };
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse({ ok: true, meta: updated, snapshots: [updated] })
    ) as typeof fetch;

    await client.updateWorkbookSnapshotMeta('wb_test', meta.id, { pinned: false }, { source: 'both' });
    expect(localIndex('wb_test')[0].pinned).toBe(false);
    expect(localRecord('wb_test', meta.id)?.meta.pinned).toBe(false);
  });

  it('does not change the IndexedDB pin when a both PATCH returns 403', async () => {
    const meta = makeMeta('both_pin_403', { pinned: true });
    seedLocal(meta);
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse({ code: 'INVALID_ORIGIN', error: 'Cross-origin request rejected' }, 403)
    ) as typeof fetch;

    await expect(
      client.updateWorkbookSnapshotMeta('wb_test', meta.id, { pinned: false }, { source: 'both' })
    ).rejects.toMatchObject({ status: 403, code: 'INVALID_ORIGIN' });
    expect(localIndex('wb_test')[0].pinned).toBe(true);
    expect(localRecord('wb_test', meta.id)?.meta.pinned).toBe(true);
  });

  it('reports a local mirror failure instead of returning synchronized pin success', async () => {
    const meta = makeMeta('both_pin_local_failure', { pinned: true });
    seedLocal(meta);
    const updated = { ...meta, pinned: false };
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse({ ok: true, meta: updated, snapshots: [updated] })
    ) as typeof fetch;
    idbPutError = new Error('local put failed');

    await expect(
      client.updateWorkbookSnapshotMeta('wb_test', meta.id, { pinned: false }, { source: 'both' })
    ).rejects.toMatchObject({ code: 'SNAPSHOT_SYNC_FAILED' });
    expect(localIndex('wb_test')[0].pinned).toBe(true);
  });

  it('deletes local-only records without fetch and deletes both copies on success', async () => {
    const localOnly = makeMeta('local_delete');
    seedLocal(localOnly);
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as typeof fetch;
    await client.deleteWorkbookSnapshot('wb_test', localOnly.id, { source: 'local' });
    expect(localIndex('wb_test')).toEqual([]);
    expect(localRecord('wb_test', localOnly.id)).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();

    const both = makeMeta('both_delete');
    seedLocal(both);
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse({ ok: true, snapshots: [] })) as typeof fetch;
    await client.deleteWorkbookSnapshot('wb_test', both.id, { source: 'both' });
    expect(localIndex('wb_test')).toEqual([]);
    expect(localRecord('wb_test', both.id)).toBeUndefined();
  });

  it.each([
    ['HTTP 403', jsonResponse({ error: 'Forbidden' }, 403)],
    ['network failure', new TypeError('network result unknown')],
  ])('restores the local copy after a failed both delete: %s', async (_name, failure) => {
    const meta = makeMeta(`delete_compensate_${_name.replaceAll(' ', '_')}`);
    const record = makeRecord(meta);
    seedLocal(meta, record);
    globalThis.fetch = (
      failure instanceof Response
        ? vi.fn().mockResolvedValue(failure)
        : vi.fn().mockRejectedValue(failure)
    ) as typeof fetch;

    await expect(
      client.deleteWorkbookSnapshot('wb_test', meta.id, { source: 'both' })
    ).rejects.toBeDefined();
    expect(localIndex('wb_test')).toEqual([meta]);
    expect(localRecord('wb_test', meta.id)).toEqual(record);
  });
});

describe('collab push outcomes never disguise conflicts or unknown results as unavailable', () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it.each([409, 403, 413, 500])('classifies HTTP %i as failed, not unavailable', async (status) => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse({ error: `HTTP ${status}` }, status)) as typeof fetch;
    const wb = createBlankWorkbook('Push failure');
    const outcome = await pushWorkbookToCollabServerDetailed({
      clientId: 'test',
      workbook: wb,
      baseRevision: wb.revision ?? 0,
      baseWorkbook: wb,
    });
    expect(outcome).toMatchObject({ kind: 'failed', status, unknown: false });
  });

  it('classifies network failure and malformed success as unknown', async () => {
    const wb = createBlankWorkbook('Push unknown');
    const params = { clientId: 'test', workbook: wb, baseRevision: 0, baseWorkbook: wb };
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('network down')) as typeof fetch;
    await expect(pushWorkbookToCollabServerDetailed(params)).resolves.toMatchObject({
      kind: 'failed',
      status: 0,
      unknown: true,
    });

    globalThis.fetch = vi.fn().mockResolvedValue(new Response('{partial', { status: 200 })) as typeof fetch;
    await expect(pushWorkbookToCollabServerDetailed(params)).resolves.toMatchObject({
      kind: 'failed',
      code: 'PUSH_RESULT_UNKNOWN',
      unknown: true,
    });
  });

  it('allows PUT fallback only for an explicit non-JSON API 404, not a JSON rejection', async () => {
    const wb = createBlankWorkbook('Push unavailable');
    const params = { clientId: 'test', workbook: wb, baseRevision: 0, baseWorkbook: wb };
    globalThis.fetch = vi.fn().mockResolvedValue(new Response('Not found', { status: 404 })) as typeof fetch;
    await expect(pushWorkbookToCollabServerDetailed(params)).resolves.toMatchObject({ kind: 'unavailable' });

    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse({ error: 'Rejected' }, 404)) as typeof fetch;
    await expect(pushWorkbookToCollabServerDetailed(params)).resolves.toMatchObject({
      kind: 'failed',
      status: 404,
    });
  });

  it('preserves a successful merged workbook and revision', async () => {
    const wb = createBlankWorkbook('Push merged');
    const result = { ok: true, merged: true, revision: 7, workbook: wb, deliveredPeers: 2 };
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(result)) as typeof fetch;
    await expect(
      pushWorkbookToCollabServerDetailed({
        clientId: 'test',
        workbook: wb,
        baseRevision: 3,
        baseWorkbook: wb,
      })
    ).resolves.toEqual({ kind: 'ok', result });
  });
});

// Browser UI tests: original PR #1 retry behavior plus stale-response protection.
type CdpMessage = { id?: number; result?: any; error?: { message: string } };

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
  "import React from 'react';",
  "import { createRoot } from 'react-dom/client';",
  "import { VersionHistoryDrawer } from '@src/components/History/VersionHistoryDrawer';",
  "import { BUILTIN_THEMES } from '@src/core/themes';",
  "const theme = BUILTIN_THEMES[0];",
  "createRoot(document.getElementById('root')!).render(<VersionHistoryDrawer open={true} theme={theme} onClose={() => {}} />);",
].join('\n');

function findChrome(): string {
  for (const name of ['CHROME_PATH', 'PUPPETEER_EXECUTABLE_PATH']) {
    const override = process.env[name]?.trim();
    if (override && fs.existsSync(override)) return override;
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
        ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium']
        : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium'];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) throw new Error('No Chrome/Chromium found for browser UI test');
  return found;
}

function killBrowser(child: ChildProcess): void {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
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

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('VersionHistoryDrawer failure alerts, retry, and response sequencing', () => {
  const tempDirs: string[] = [];
  const children: ChildProcess[] = [];

  afterEach(() => {
    for (const child of children.splice(0)) {
      if (child.pid && child.exitCode === null) killBrowser(child);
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

  async function openHarness(mode: 'retry' | 'stale'): Promise<Cdp> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jotbrink-history-fail-ui-'));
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
    const successSnapshot = (label: string) =>
      `{ id: "snap_from_disk", workbookId: decodeURIComponent(url.slice(url.lastIndexOf("/") + 1)), workbookName: "Demo", createdAt: Date.now(), trigger: "manual", label: "${label}", pinned: true, sheetCount: 1, topicCount: 2, linkCount: 0, sizeBytes: 256, contentHash: "h1" }`;
    fs.writeFileSync(
      html,
      '<!doctype html><html><head><script>' +
        `window.__mode = ${JSON.stringify(mode)};` +
        'window.__failHistory = true; window.__historyCalls = 0;' +
        'window.fetch = function (input) {' +
        ' const url = String(typeof input === "string" ? input : input.url || "");' +
        ' if (/\\/api\\/history\\/[^/]+$/.test(url)) {' +
        '  window.__historyCalls++;' +
        '  if (window.__mode === "stale") {' +
        '   if (window.__historyCalls === 1) {' +
        '    return new Promise((resolve) => { window.__resolveStale = () => resolve(new Response(JSON.stringify({ dir: "/disk/history/demo", snapshots: [' +
        successSnapshot('STALE-DISK-SNAPSHOT') +
        '] }), { status: 200, headers: { "Content-Type": "application/json" } })); });' +
        '   }' +
        '   return Promise.resolve(new Response(JSON.stringify({ error: "newer disk failure" }), { status: 500, headers: { "Content-Type": "application/json" } }));' +
        '  }' +
        '  if (window.__failHistory) return Promise.resolve(new Response(JSON.stringify({ error: "disk unavailable" }), { status: 500, headers: { "Content-Type": "application/json" } }));' +
        '  return Promise.resolve(new Response(JSON.stringify({ dir: "/disk/history/demo", snapshots: [' +
        successSnapshot('DISK-SNAPSHOT-RECOVERED') +
        '] }), { status: 200, headers: { "Content-Type": "application/json" } }));' +
        ' }' +
        ' return Promise.resolve(new Response("{}", { status: 404, headers: { "Content-Type": "application/json" } }));' +
        '};' +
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
        detached: process.platform !== 'win32',
        env: process.platform === 'win32' ? { ...process.env, USERPROFILE: os.userInfo().homedir } : process.env,
      }
    );
    children.push(child);

    const portFile = path.join(profile, 'DevToolsActivePort');
    let port = 0;
    for (let i = 0; i < 200 && !port; i++) {
      if (fs.existsSync(portFile)) port = Number(fs.readFileSync(portFile, 'utf-8').split('\n')[0].trim()) || 0;
      if (!port) await sleep(100);
    }
    if (!port) throw new Error('Headless browser did not expose DevToolsActivePort');

    let pageUrl = '';
    for (let i = 0; i < 100 && !pageUrl; i++) {
      try {
        const res = await fetch('http://127.0.0.1:' + port + '/json/list');
        const targets = (await res.json()) as Array<{ type: string; url: string; webSocketDebuggerUrl: string }>;
        pageUrl = targets.find((target) => target.type === 'page' && target.url.startsWith('file:'))?.webSocketDebuggerUrl ?? '';
      } catch {
        // browser still starting
      }
      if (!pageUrl) await sleep(100);
    }
    if (!pageUrl) throw new Error('Headless browser page target not found');
    const cdp = await Cdp.connect(pageUrl);
    await cdp.send('Runtime.enable');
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

  it('displays warning and recovers on Retry click, including disk source badge', async () => {
    const cdp = await openHarness('retry');
    try {
      await waitForPage(cdp, "!!document.querySelector('[data-history-disk-error]')");
      const bannerText = await cdp.evaluate<string>(
        "document.querySelector('[data-history-disk-error]').textContent || ''"
      );
      expect(bannerText).toContain('HTTP 500: disk unavailable');
      expect(await cdp.evaluate<boolean>("!!document.querySelector('[data-history-retry]')")).toBe(true);

      await cdp.evaluate('window.__failHistory = false; document.querySelector("[data-history-retry]").click(); true');
      await waitForPage(
        cdp,
        "!document.querySelector('[data-history-disk-error]') && document.body.textContent.includes('DISK-SNAPSHOT-RECOVERED')"
      );
      expect(await cdp.evaluate<boolean>("!!document.querySelector('[data-history-source=\"disk\"]')")).toBe(true);
    } finally {
      cdp.close();
    }
  }, 60000);

  it('does not let an older successful response clear a newer disk warning', async () => {
    const cdp = await openHarness('stale');
    try {
      await waitForPage(cdp, 'window.__historyCalls >= 1 && !!document.querySelector("[data-history-refresh]")');
      await cdp.evaluate('document.querySelector("[data-history-refresh]").click(); true');
      await waitForPage(cdp, "document.querySelector('[data-history-disk-error]')?.textContent.includes('HTTP 500: newer disk failure')");
      await cdp.evaluate('window.__resolveStale(); true');
      await sleep(300);
      const warning = await cdp.evaluate<string>(
        "document.querySelector('[data-history-disk-error]')?.textContent || ''"
      );
      expect(warning).toContain('HTTP 500: newer disk failure');
      const body = await cdp.evaluate<string>('document.body.textContent || ""');
      expect(body).not.toContain('STALE-DISK-SNAPSHOT');
    } finally {
      cdp.close();
    }
  }, 60000);
});

// W5-2 — version history retry creation UI (real headless browser over an ephemeral loopback HTTP origin).
const RETRY_HARNESS_SOURCE = [
  "import React from 'react';",
  "import { createRoot } from 'react-dom/client';",
  "import { VersionHistoryDrawer } from '@src/components/History/VersionHistoryDrawer';",
  "import { BUILTIN_THEMES } from '@src/core/themes';",
  "import { createBlankWorkbook, addChildTopic, getActiveSheet } from '@src/core/treeOps';",
  "import { useWorkbookStore } from '@src/store/useWorkbookStore';",
  "import { milestoneRetries } from '@src/store/historyClient';",
  "const theme = BUILTIN_THEMES[0];",
  "const makeWb = (id: string, name: string, title: string) => {",
  "  const wb = createBlankWorkbook(name);",
  "  wb.id = id;",
  "  const sheet = getActiveSheet(wb);",
  "  addChildTopic(sheet, sheet.rootTopicId, { title });",
  "  return wb;",
  "};",
  "const wbA = makeWb('wb_retry_a', '重試工作簿 A', 'A 原始內容');",
  "const wbB = makeWb('wb_retry_b', '重試工作簿 B', 'B 原始內容');",
  "(window as any).__makeWb = makeWb;",
  "(window as any).__wbA = wbA;",
  "(window as any).__wbB = wbB;",
  "(window as any).__store = useWorkbookStore;",
  "(window as any).__milestoneRetries = milestoneRetries;",
  "(window as any).__editRootTitle = (title: string) => {",
  "  const state = useWorkbookStore.getState();",
  "  const sheet = getActiveSheet(state.workbook);",
  "  state.updateTopicTitle(sheet.rootTopicId, title);",
  "};",
  "useWorkbookStore.setState({",
  "  workbook: wbA,",
  "  openWorkbooks: { [wbA.id]: wbA, [wbB.id]: wbB },",
  "  openWorkbookIds: [wbA.id, wbB.id],",
  "  syncedBaseWorkbooks: { [wbA.id]: structuredClone(wbA), [wbB.id]: structuredClone(wbB) },",
  "  workbookList: [],",
  "  workbookRuntimes: {},",
  "  hasPendingSave: false,",
  "  saveStatus: 'saved',",
  "  diskSynced: true,",
  "  toastMessage: null,",
  "  historySeq: 0,",
  "});",
  "createRoot(document.getElementById('root')!).render(<VersionHistoryDrawer open={true} theme={theme} onClose={() => {}} />);",
].join('\n');

describe('W5-2 — manual milestone retry UI keeps original operations isolated and bounded', () => {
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

  async function openRetryHarness(): Promise<Cdp> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jotbrink-history-retry-ui-'));
    tempDirs.push(dir);
    const entry = path.join(dir, 'harness.tsx');
    fs.writeFileSync(entry, RETRY_HARNESS_SOURCE, 'utf-8');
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
    const html = [
      '<!doctype html><html><head><meta charset="utf-8"><script>',
      'window.__historyRequests = [];',
      'window.__initialListLoaded = 0;',
      'window.__historyHandler = null;',
      'const json = (body, status) => new Response(JSON.stringify(body), { status: status || 200, headers: { "Content-Type": "application/json" } });',
      'window.fetch = async function (input, init) {',
      '  const url = typeof input === "string" ? input : (input && input.url) || "";',
      '  const method = String((init && init.method) || "GET").toUpperCase();',
      '  const headers = new Headers(init && init.headers);',
      '  const body = typeof (init && init.body) === "string" ? init.body : null;',
      '  if (url.startsWith("/api/history")) {',
      '    window.__historyRequests.push({ url, method, key: headers.get("Idempotency-Key"), body });',
      '    if (window.__historyHandler) return await window.__historyHandler({ url, method, key: headers.get("Idempotency-Key"), body });',
      '    if (method === "GET") { window.__initialListLoaded++; return json({ dir: "/tmp/harness-history", snapshots: [] }); }',
      '  }',
      '  if (url === "/api/bridge/push" && method === "POST") {',
      '    const payload = JSON.parse(body || "{}");',
      '    const revision = ((payload.baseRevision || 0) + 1);',
      '    return json({ ok: true, merged: false, revision, workbook: Object.assign({}, payload.workbook, { revision }), deliveredPeers: 0 });',
      '  }',
      '  return json({ ok: true, snapshots: [] });',
      '};',
      '<\/script></head><body><div id="root"></div><script src="/harness.js"><\/script></body></html>',
    ].join('\n');
    fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf-8');

    const server = http.createServer((req, res) => {
      const file = (req.url || '/').split('?')[0];
      if (file === '/' || file === '/index.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(fs.readFileSync(path.join(dir, 'index.html')));
        return;
      }
      if (file === '/harness.js') {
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
    if (!address || typeof address === 'string') throw new Error('Could not allocate loopback port');
    const origin = `http://127.0.0.1:${address.port}`;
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
      if (fs.existsSync(portFile)) port = Number(fs.readFileSync(portFile, 'utf-8').split('\n')[0].trim()) || 0;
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
      "window.__initialListLoaded >= 1 && !!document.querySelector('[data-history-drawer=\"open\"]') && !!document.querySelector('[data-create-milestone]')"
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

  async function submitMilestone(cdp: Cdp, label: string): Promise<void> {
    await cdp.evaluate(
      "(() => { const input = document.querySelector('[data-history-drawer=\"open\"] form input');" +
        " const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;" +
        ' setter.call(input, ' +
        JSON.stringify(label) +
        "); input.dispatchEvent(new Event('input', { bubbles: true }));" +
        ' input.form.requestSubmit(); return true; })()'
    );
  }

  async function installDefaultHandlers(cdp: Cdp): Promise<void> {
    await cdp.evaluate(`(() => {
      window.__historyRequests = [];
      window.__historyHandler = async ({ method }) => {
        if (method === 'GET') {
          return new Response(JSON.stringify({ dir: '/tmp/harness-history', snapshots: [] }), {
            status: 200, headers: { 'Content-Type': 'application/json' },
          });
        }
        return Promise.reject(new TypeError('socket closed before receipt'));
      };
      return true;
    })()`);
  }

  it('shows an independent retry entry after an unconfirmed create, keeps the original key/body despite later edits, and clears it after success', async () => {
    const cdp = await openRetryHarness();
    try {
      await installDefaultHandlers(cdp);
      await submitMilestone(cdp, '原始里程碑內容');
      await waitForPage(cdp, "!!document.querySelector('[data-history-retry-create]')");

      const card = await cdp.evaluate<{
        text: string;
        buttonText: string;
        roles: number;
      }>(`(() => {
        const btn = document.querySelector('[data-history-retry-create]');
        const card = btn.closest('[role="status"]');
        return {
          text: card ? card.textContent || '' : '',
          buttonText: btn ? btn.textContent || '' : '',
          roles: document.querySelectorAll('[data-history-retry-create]').length,
        };
      })()`);
      expect(card.roles).toBe(1);
      expect(card.text).toContain('原始里程碑內容');
      expect(card.buttonText).toMatch(/(Retry creation|重試建立|重试创建)/);

      const firstPost = await cdp.evaluate<{ url: string; key: string; body: string }>(`(() => {
        const post = window.__historyRequests.find((r) => r.method === 'POST');
        return { url: post.url, key: post.key, body: post.body };
      })()`);
      expect(firstPost.url).toBe('/api/history/wb_retry_a');
      expect(firstPost.key).toMatch(/^[a-f0-9]{32}$/);
      expect(JSON.parse(firstPost.body).label).toBe('原始里程碑內容');

      // Later edits happen after dispatch; retrying must still use the original operation body.
      await cdp.evaluate("window.__editRootTitle('後續編輯不應進入原操作'); true");
      await cdp.evaluate(`(() => {
        window.__historyRequests = [];
        window.__accepted = null;
        window.__historyHandler = async ({ url, method, key, body }) => {
          if (method === 'GET') {
            return new Response(JSON.stringify({ dir: '/tmp/harness-history', snapshots: [] }), {
              status: 200, headers: { 'Content-Type': 'application/json' },
            });
          }
          if (method === 'POST') {
            const parsed = JSON.parse(body);
            const meta = {
              id: 'snap_op_' + key,
              workbookId: parsed.workbook.id,
              workbookName: parsed.workbook.name,
              createdAt: Date.now(),
              trigger: 'manual',
              label: parsed.label,
              pinned: Boolean(parsed.pinned),
              sheetCount: parsed.workbook.sheets.length,
              topicCount: Object.values(parsed.workbook.sheets[0].topics).length,
              linkCount: 0,
              sizeBytes: body.length,
              contentHash: 'retry-hash',
            };
            window.__accepted = { meta, body, url, key };
            return new Response(JSON.stringify({ ok: true, skipped: false, meta, snapshots: [meta], dir: '/tmp/harness-history' }), {
              status: 200, headers: { 'Content-Type': 'application/json' },
            });
          }
          return new Response('{}', { status: 404, headers: { 'Content-Type': 'application/json' } });
        };
        return true;
      })()`);

      await cdp.evaluate("document.querySelector('[data-history-retry-create]').click(); true");
      await waitForPage(cdp, "!document.querySelector('[data-history-retry-create]') && !!window.__accepted");

      const after = await cdp.evaluate<{
        requests: Array<{ url: string; method: string; key: string | null; body: string | null }>;
        accepted: { meta: { id: string; label: string }; body: string; url: string; key: string };
        outstanding: boolean;
        rows: Array<{ workbookId: string; key: string }>;
      }>(`(() => ({
        requests: window.__historyRequests,
        accepted: window.__accepted,
        outstanding: window.__milestoneRetries.hasOutstanding(),
        rows: window.__milestoneRetries.getSnapshot(),
      }))()`);
      const retriedPosts = after.requests.filter((r) => r.method === 'POST');
      expect(retriedPosts).toHaveLength(1);
      expect(retriedPosts[0]).toMatchObject({
        url: firstPost.url,
        key: firstPost.key,
        body: firstPost.body,
      });
      expect(JSON.parse(retriedPosts[0].body!).workbook.sheets[0].topics[Object.keys(JSON.parse(firstPost.body).workbook.sheets[0].topics)[0]].title)
        .not.toContain('後續編輯不應進入原操作');
      expect(JSON.stringify(JSON.parse(retriedPosts[0].body!))).not.toContain('後續編輯不應進入原操作');
      expect(after.accepted.key).toBe(firstPost.key);
      expect(after.accepted.url).toBe('/api/history/wb_retry_a');
      expect(after.accepted.meta.id).toBe(`snap_op_${firstPost.key}`);
      expect(after.accepted.meta.label).toBe('原始里程碑內容');
      expect(after.outstanding).toBe(false);
      expect(after.rows).toEqual([]);
      // Retry first reconciled via GET list, then did exactly one POST.
      expect(after.requests[0].method).toBe('GET');
      expect(after.requests[0].url).toBe('/api/history/wb_retry_a');
      const currentTitle = await cdp.evaluate<string>(
        "(Object.values(window.__store.getState().workbook.sheets[0].topics).map((t) => t.title).join('|'))"
      );
      expect(currentTitle).toContain('後續編輯不應進入原操作');
    } finally {
      cdp.close();
    }
  }, 60000);

  it('reconciles a lost receipt by finding the original disk snapshot and does not POST a duplicate', async () => {
    const cdp = await openRetryHarness();
    try {
      await installDefaultHandlers(cdp);
      await submitMilestone(cdp, '已落盤但失回執');
      await waitForPage(cdp, "!!document.querySelector('[data-history-retry-create]')");
      const firstPost = await cdp.evaluate<{ key: string; body: string }>(`(() => {
        const post = window.__historyRequests.find((r) => r.method === 'POST');
        return { key: post.key, body: post.body };
      })()`);
      const originalWorkbook = JSON.parse(firstPost.body).workbook;
      const foundMeta = {
        id: `snap_op_${firstPost.key}`,
        workbookId: 'wb_retry_a',
        workbookName: originalWorkbook.name,
        createdAt: 1_700_000_000_000,
        trigger: 'manual',
        label: '已落盤但失回執',
        pinned: true,
        sheetCount: originalWorkbook.sheets.length,
        topicCount: Object.values(originalWorkbook.sheets[0].topics).length,
        linkCount: 0,
        sizeBytes: firstPost.body.length,
        contentHash: 'original-hash',
      };
      await cdp.evaluate(`(() => {
        window.__historyRequests = [];
        const meta = ${JSON.stringify(foundMeta)};
        const originalWorkbook = ${JSON.stringify(originalWorkbook)};
        window.__historyHandler = async ({ url, method }) => {
          if (method === 'GET' && url === '/api/history/wb_retry_a') {
            return new Response(JSON.stringify({ dir: '/tmp/harness-history', snapshots: [meta] }), {
              status: 200, headers: { 'Content-Type': 'application/json' },
            });
          }
          if (method === 'GET' && url === '/api/history/wb_retry_a/' + encodeURIComponent(meta.id)) {
            return new Response(JSON.stringify({ snapshot: { meta, workbook: originalWorkbook } }), {
              status: 200, headers: { 'Content-Type': 'application/json' },
            });
          }
          return new Response(JSON.stringify({ error: 'unexpected duplicate create' }), {
            status: 500, headers: { 'Content-Type': 'application/json' },
          });
        };
        return true;
      })()`);
      await cdp.evaluate("document.querySelector('[data-history-retry-create]').click(); true");
      await waitForPage(cdp, "!document.querySelector('[data-history-retry-create]')");

      const state = await cdp.evaluate<{
        requests: Array<{ url: string; method: string }>;
        outstanding: boolean;
        rows: Array<{ workbookId: string; key: string }>;
      }>(`(() => ({
        requests: window.__historyRequests,
        outstanding: window.__milestoneRetries.hasOutstanding(),
        rows: window.__milestoneRetries.getSnapshot(),
      }))()`);
      expect(state.requests.filter((r) => r.method === 'POST')).toEqual([]);
      expect(state.requests.slice(0, 2).map((r) => `${r.method} ${r.url}`)).toEqual([
        'GET /api/history/wb_retry_a',
        `GET /api/history/wb_retry_a/${encodeURIComponent(foundMeta.id)}`,
      ]);
      expect(state.outstanding).toBe(false);
      expect(state.rows).toEqual([]);
    } finally {
      cdp.close();
    }
  }, 60000);

  it('isolates retry rows by workbook and never retries B payload with A identity', async () => {
    const cdp = await openRetryHarness();
    try {
      await installDefaultHandlers(cdp);
      await submitMilestone(cdp, 'A 未確認操作');
      await waitForPage(cdp, "!!document.querySelector('[data-history-retry-create]')");
      const aPost = await cdp.evaluate<{ key: string; body: string }>(`(() => {
        const post = window.__historyRequests.find((r) => r.method === 'POST');
        return { key: post.key, body: post.body };
      })()`);

      // Switch the active workbook to B: A's retry entry must not render under B.
      await cdp.evaluate(`(() => {
        const wbB = window.__wbB;
        window.__store.setState({
          workbook: wbB,
          openWorkbooks: { [window.__wbA.id]: window.__wbA, [wbB.id]: wbB },
          openWorkbookIds: [window.__wbA.id, wbB.id],
          syncedBaseWorkbooks: { [window.__wbA.id]: structuredClone(window.__wbA), [wbB.id]: structuredClone(wbB) },
          toastMessage: null,
        });
        return true;
      })()`);
      await waitForPage(cdp, "window.__store.getState().workbook.id === 'wb_retry_b'");
      await sleep(150);
      expect(await cdp.evaluate<number>("document.querySelectorAll('[data-history-retry-create]').length")).toBe(0);

      await installDefaultHandlers(cdp);
      await submitMilestone(cdp, 'B 未確認操作');
      await waitForPage(cdp, "!!document.querySelector('[data-history-retry-create]')");
      const bPost = await cdp.evaluate<{ key: string; body: string; url: string }>(`(() => {
        const post = window.__historyRequests.find((r) => r.method === 'POST');
        return { key: post.key, body: post.body, url: post.url };
      })()`);
      expect(bPost.url).toBe('/api/history/wb_retry_b');
      expect(bPost.key).not.toBe(aPost.key);
      expect(await cdp.evaluate<number>("document.querySelectorAll('[data-history-retry-create]').length")).toBe(1);
      const bCard = await cdp.evaluate<string>("document.querySelector('[data-history-retry-create]').closest('[role=\"status\"]').textContent || ''");
      expect(bCard).toContain('B 未確認操作');
      expect(bCard).not.toContain('A 未確認操作');

      // Back to A: only A's row is shown and retrying it sends A's original payload to A.
      await cdp.evaluate(`(() => {
        const wbA = window.__wbA;
        window.__store.setState({
          workbook: wbA,
          openWorkbooks: { [wbA.id]: wbA, [window.__wbB.id]: window.__wbB },
          openWorkbookIds: [wbA.id, window.__wbB.id],
          toastMessage: null,
        });
        return true;
      })()`);
      await waitForPage(cdp, "window.__store.getState().workbook.id === 'wb_retry_a'");
      await waitForPage(cdp, "!!document.querySelector('[data-history-retry-create]')");
      const aCard = await cdp.evaluate<string>("document.querySelector('[data-history-retry-create]').closest('[role=\"status\"]').textContent || ''");
      expect(aCard).toContain('A 未確認操作');
      expect(aCard).not.toContain('B 未確認操作');

      await cdp.evaluate(`(() => {
        window.__historyRequests = [];
        window.__retriedA = null;
        window.__historyHandler = async ({ method, key, body, url }) => {
          if (method === 'GET') {
            return new Response(JSON.stringify({ dir: '/tmp/harness-history', snapshots: [] }), {
              status: 200, headers: { 'Content-Type': 'application/json' },
            });
          }
          if (method === 'POST') {
            const parsed = JSON.parse(body);
            const meta = {
              id: 'snap_op_' + key, workbookId: parsed.workbook.id, workbookName: parsed.workbook.name,
              createdAt: Date.now(), trigger: 'manual', label: parsed.label, pinned: true,
              sheetCount: 1, topicCount: 2, linkCount: 0, sizeBytes: body.length, contentHash: 'h',
            };
            window.__retriedA = { key, body, url, meta };
            return new Response(JSON.stringify({ ok: true, skipped: false, meta, snapshots: [meta], dir: '/tmp/harness-history' }), {
              status: 200, headers: { 'Content-Type': 'application/json' },
            });
          }
          return new Response('{}', { status: 404, headers: { 'Content-Type': 'application/json' } });
        };
        return true;
      })()`);
      await cdp.evaluate("document.querySelector('[data-history-retry-create]').click(); true");
      await waitForPage(cdp, "!!window.__retriedA && !document.querySelector('[data-history-retry-create]')");

      const result = await cdp.evaluate<{
        retriedA: { key: string; body: string; url: string };
        rows: Array<{ workbookId: string; key: string; label: string }>;
        postCount: number;
      }>(`(() => ({
        retriedA: window.__retriedA,
        rows: window.__milestoneRetries.getSnapshot(),
        postCount: window.__historyRequests.filter((r) => r.method === 'POST').length,
      }))()`);
      expect(result.postCount).toBe(1);
      expect(result.retriedA.url).toBe('/api/history/wb_retry_a');
      expect(result.retriedA.key).toBe(aPost.key);
      expect(result.retriedA.body).toBe(aPost.body);
      expect(JSON.parse(result.retriedA.body).label).toBe('A 未確認操作');
      expect(result.rows).toEqual([expect.objectContaining({ workbookId: 'wb_retry_b', key: bPost.key, label: 'B 未確認操作' })]);

      // Switching back to B still shows B's untouched retry and refuses to apply it to A.
      const wrongWorkbookRetry = await cdp.evaluate<string | null>(
        "window.__milestoneRetries.retry('wb_retry_a', " + JSON.stringify(bPost.key) + ")"
      );
      expect(wrongWorkbookRetry).toBeNull();
      expect(await cdp.evaluate<number>("window.__milestoneRetries.getSnapshot().filter((r) => r.workbookId === 'wb_retry_b').length")).toBe(1);
    } finally {
      cdp.close();
    }
  }, 60000);

  it('does not create a new operation when the retry window has expired', async () => {
    const cdp = await openRetryHarness();
    try {
      await installDefaultHandlers(cdp);
      await submitMilestone(cdp, '已過期的重試操作');
      await waitForPage(cdp, "!!document.querySelector('[data-history-retry-create]')");
      await cdp.evaluate(`(() => {
        const realNow = Date.now.bind(Date);
        const future = realNow() + 10 * 60 * 1000 + 5000;
        Date.now = () => future;
        window.__historyRequests = [];
        window.__historyHandler = async () => {
          return new Response(JSON.stringify({ error: 'must not create or reconcile after expiry' }), {
            status: 500, headers: { 'Content-Type': 'application/json' },
          });
        };
        return true;
      })()`);
      await cdp.evaluate("document.querySelector('[data-history-retry-create]').click(); true");
      await waitForPage(cdp, "!document.querySelector('[data-history-retry-create]')");

      const state = await cdp.evaluate<{
        requests: Array<{ url: string; method: string }>;
        toast: string;
        outstanding: boolean;
        rows: Array<{ workbookId: string; key: string }>;
      }>(`(() => ({
        requests: window.__historyRequests,
        toast: window.__store.getState().toastMessage || '',
        outstanding: window.__milestoneRetries.hasOutstanding(),
        rows: window.__milestoneRetries.getSnapshot(),
      }))()`);
      expect(state.requests).toEqual([]);
      expect(state.outstanding).toBe(false);
      expect(state.rows).toEqual([]);
      expect(state.toast).toMatch(/Retry unavailable|已無法重試|已无法重试/);
      expect(await cdp.evaluate<string>("window.__store.getState().workbook.id")).toBe('wb_retry_a');
    } finally {
      cdp.close();
    }
  }, 60000);

  it('prevents rapid repeated clicks from sending duplicate retry POST requests', async () => {
    const cdp = await openRetryHarness();
    try {
      await installDefaultHandlers(cdp);
      await submitMilestone(cdp, '防連點操作');
      await waitForPage(cdp, "!!document.querySelector('[data-history-retry-create]')");
      const firstPost = await cdp.evaluate<{ key: string; body: string }>(`(() => {
        const post = window.__historyRequests.find((r) => r.method === 'POST');
        return { key: post.key, body: post.body };
      })()`);

      await cdp.evaluate(`(() => {
        window.__historyRequests = [];
        window.__retryRelease = null;
        window.__retryPosts = 0;
        window.__historyHandler = async ({ method, key, body }) => {
          if (method === 'GET') {
            return new Response(JSON.stringify({ dir: '/tmp/harness-history', snapshots: [] }), {
              status: 200, headers: { 'Content-Type': 'application/json' },
            });
          }
          if (method === 'POST') {
            window.__retryPosts++;
            const parsed = JSON.parse(body);
            const meta = {
              id: 'snap_op_' + key, workbookId: parsed.workbook.id, workbookName: parsed.workbook.name,
              createdAt: Date.now(), trigger: 'manual', label: parsed.label, pinned: true,
              sheetCount: 1, topicCount: 2, linkCount: 0, sizeBytes: body.length, contentHash: 'h',
            };
            return await new Promise((resolve) => {
              window.__retryRelease = () => resolve(new Response(
                JSON.stringify({ ok: true, skipped: false, meta, snapshots: [meta], dir: '/tmp/harness-history' }),
                { status: 200, headers: { 'Content-Type': 'application/json' } }
              ));
            });
          }
          return new Response('{}', { status: 404, headers: { 'Content-Type': 'application/json' } });
        };
        // Two clicks in the same task must share one in-flight retry.
        const button = document.querySelector('[data-history-retry-create]');
        button.click();
        button.click();
        return true;
      })()`);
      await waitForPage(cdp, 'typeof window.__retryRelease === "function"');
      await cdp.evaluate("document.querySelector('[data-history-retry-create]').click(); true");
      await sleep(100);
      expect(await cdp.evaluate<number>('window.__retryPosts')).toBe(1);
      expect(await cdp.evaluate<number>("window.__historyRequests.filter((r) => r.method === 'GET').length")).toBe(1);

      await cdp.evaluate('window.__retryRelease(); true');
      await waitForPage(cdp, "!document.querySelector('[data-history-retry-create]')");
      const after = await cdp.evaluate<{
        posts: Array<{ key: string; body: string }>;
        outstanding: boolean;
      }>(`(() => ({
        posts: window.__historyRequests.filter((r) => r.method === 'POST'),
        outstanding: window.__milestoneRetries.hasOutstanding(),
      }))()`);
      expect(after.posts).toHaveLength(1);
      expect(after.posts[0]).toMatchObject({ key: firstPost.key, body: firstPost.body });
      expect(after.outstanding).toBe(false);
    } finally {
      cdp.close();
    }
  }, 60000);

  it('provides retry wording keys in English, Traditional Chinese and Simplified Chinese', () => {
    const keys = [
      'history.drawer.retryOriginal',
      'history.drawer.retryUntil',
      'history.drawer.retryUnavailable',
      'history.action.retryCreate',
    ] as const;
    for (const key of keys) {
      for (const locale of ['en', 'zh-TW'] as const) {
        expect(MESSAGES[locale][key], `${locale} ${key}`).toBeTruthy();
      }
      expect(ZH_CN_PACK.messages[key], `zh-CN ${key}`).toBeTruthy();
      expect(MESSAGES['zh-CN'][key]).toBe(ZH_CN_PACK.messages[key]);
    }
    expect(MESSAGES.en['history.drawer.retryOriginal']).toContain('{label}');
    expect(MESSAGES['zh-TW']['history.drawer.retryOriginal']).toContain('{label}');
    expect(ZH_CN_PACK.messages['history.drawer.retryOriginal']).toContain('{label}');
    expect(MESSAGES.en['history.drawer.retryUntil']).toContain('{time}');
    expect(MESSAGES['zh-TW']['history.drawer.retryUntil']).toContain('{time}');
    expect(ZH_CN_PACK.messages['history.drawer.retryUntil']).toContain('{time}');
    expect(MESSAGES.en['history.action.retryCreate']).toBe('Retry creation');
    expect(MESSAGES['zh-TW']['history.action.retryCreate']).toBe('重試建立');
    expect(ZH_CN_PACK.messages['history.action.retryCreate']).toBe('重试创建');
    expect(MESSAGES.en['history.drawer.retryOriginal']).not.toBe(MESSAGES['zh-TW']['history.drawer.retryOriginal']);
    expect(ZH_CN_PACK.messages['history.drawer.retryOriginal']).not.toBe(MESSAGES.en['history.drawer.retryOriginal']);
  });
});
