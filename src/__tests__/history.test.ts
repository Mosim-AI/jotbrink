import fs from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getWorkbookHistoryDir, handleHistoryHttp } from '../../server/historyHandler';
import { handleMcpBridgeHttp, registerClientSession, resetBridgeCoordinatorForTests } from '../../server/mcpBridgeHandler';
import { getWorkbookFilePath, handleWorkbooksHttp, writeWorkbookToDisk } from '../../server/workbooksHandler';
import { createBlankWorkbook, getActiveSheet } from '../core/treeOps';
import type { Workbook } from '../core/types';
import { createWorkbookSnapshot, milestoneRetries } from '../store/historyClient';
import { useWorkbookStore } from '../store/useWorkbookStore';

describe('useWorkbookStore history & per-file link settings', () => {
  it('supports undo and redo for topic edits and per-file link display overrides', () => {
    const store = useWorkbookStore.getState();
    const initialCount = Object.keys(getActiveSheet(store.workbook).topics).length;

    const newId = store.addChild(undefined, false);
    expect(newId).toBeTruthy();
    expect(Object.keys(getActiveSheet(useWorkbookStore.getState().workbook).topics).length).toBe(
      initialCount + 1
    );

    useWorkbookStore.getState().setWorkbookLinkDisplayMode('thumbnail-only');
    expect(useWorkbookStore.getState().workbook.linkSettings.displayMode).toBe('thumbnail-only');

    // Undo file link mode change
    useWorkbookStore.getState().undo();
    expect(useWorkbookStore.getState().workbook.linkSettings.displayMode).toBe('inherit');

    // Undo topic creation
    useWorkbookStore.getState().undo();
    expect(Object.keys(getActiveSheet(useWorkbookStore.getState().workbook).topics).length).toBe(
      initialCount
    );

    // Redo both
    useWorkbookStore.getState().redo();
    useWorkbookStore.getState().redo();
    expect(useWorkbookStore.getState().workbook.linkSettings.displayMode).toBe('thumbnail-only');
    expect(Object.keys(getActiveSheet(useWorkbookStore.getState().workbook).topics).length).toBe(
      initialCount + 1
    );
  });
});

describe('storage HTTP and milestone recovery', () => {
  let root: string;
  let workbooksDir: string;
  let url: string;
  let server: ReturnType<typeof createServer>;
  let historyHandler: typeof handleHistoryHttp;
  const realFetch = globalThis.fetch;

  async function startServer() {
    server = createServer(async (req, res) => {
      if (req.url?.startsWith('/api/history/')) {
        await historyHandler(req, res, undefined, { historyBaseDir: path.join(root, 'history') });
      } else if (req.url === '/api/bridge/push') {
        await handleMcpBridgeHttp(req, res, undefined, { workbooksDir });
      } else {
        await handleWorkbooksHttp(req, res, undefined, { workbooksDir });
      }
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing test server port');
    url = 'http://127.0.0.1:' + address.port;
  }

  async function stopServer() {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close(error => error ? reject(error) : resolve())
    );
  }

  function post(route: string, data: unknown, key?: string) {
    return realFetch(url + route, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: url,
        ...(key ? { 'Idempotency-Key': key } : {}),
      },
      body: JSON.stringify(data),
    });
  }

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'jotbrink-store-short-'));
    workbooksDir = path.join(root, 'workbooks');
    historyHandler = handleHistoryHttp;
    await startServer();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    resetBridgeCoordinatorForTests();
    await stopServer();
    await fs.rm(root, { recursive: true, force: true });
  });

  it('distinguishes empty or deleted workbooks from partial, locked, corrupt and unavailable storage', async () => {
    const lists = ['/api/workbooks?summary=1', '/api/workbooks'];
    for (const route of lists) {
      const res = await realFetch(url + route);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual(expect.objectContaining(
        route.includes('?') ? { summaries: [] } : { workbooks: [] }
      ));
    }

    const wb = createBlankWorkbook('Readable');
    const sibling = createBlankWorkbook('Sibling');
    await writeWorkbookToDisk(wb, workbooksDir);
    await writeWorkbookToDisk(sibling, workbooksDir);
    const file = getWorkbookFilePath(wb.id, workbooksDir);
    const route = '/api/workbooks/' + wb.id;
    expect((await realFetch(url + '/api/workbooks/missing')).status).toBe(404);
    expect((await realFetch(url + lists[0])).status).toBe(200);

    const readFile = fs.readFile.bind(fs);
    for (const code of ['EBUSY', 'EACCES']) {
      const failure = vi.spyOn(fs, 'readFile').mockImplementation(async (...args) => {
        if (args[0] === file) throw Object.assign(new Error(file), { code });
        return readFile(...args);
      });
      try {
        for (const check of [route, ...lists]) {
          const res = await realFetch(url + check);
          expect(res.status).toBe(503);
          expect(await res.text()).not.toContain(root);
        }
      } finally {
        failure.mockRestore();
      }
      expect((await realFetch(url + route)).status).toBe(200);
    }

    await fs.writeFile(file, '{corrupt');
    for (const check of [route, ...lists]) {
      expect((await realFetch(url + check)).status).toBe(503);
    }
    await fs.writeFile(file + '.deleted', '');
    expect((await realFetch(url + route)).status).toBe(404);
    const summary = await (await realFetch(url + lists[0])).json();
    expect(summary.summaries.map((item: { id: string }) => item.id)).toEqual([sibling.id]);

  });

  it('treats an unavailable workbook directory as a storage failure and can recover the confirmed revision', async () => {
    const initial = createBlankWorkbook('Confirmed');
    const push = (workbook: Workbook, baseRevision: number) =>
      post('/api/bridge/push', { clientId: 'storage-writer', workbook, baseRevision });
    const created = await push(initial, 0);
    expect(created.status).toBe(200);
    const { workbook } = await created.json() as { workbook: Workbook };
    expect(workbook.revision).toBe(1);
    const route = '/api/workbooks/' + workbook.id;
    const file = getWorkbookFilePath(workbook.id, workbooksDir);
    const original = await fs.readFile(file);
    const peerEvents: string[] = [];
    registerClientSession({
      clientId: 'storage-peer', activeWorkbookId: workbook.id,
      write: chunk => { if (chunk.startsWith('event: workbook_sync')) peerEvents.push(chunk); },
    });

    const savedDir = workbooksDir + '-saved';
    await fs.rename(workbooksDir, savedDir);
    await fs.writeFile(workbooksDir, 'not a directory', { flag: 'wx' });
    try {
      const responses = await Promise.all([
        realFetch(url + '/api/workbooks?summary=1'),
        realFetch(url + '/api/workbooks'),
        realFetch(url + route),
        push({ ...workbook, name: 'Must not publish' }, 1),
      ]);
      expect(responses.map(response => response.status)).toEqual([503, 503, 503, 500]);
      expect(await Promise.all(responses.map(response => response.json()))).toEqual([
        { error: 'Failed to read or write disk workbook' },
        { error: 'Failed to read or write disk workbook' },
        { error: 'Failed to read or write disk workbook' },
        { error: 'Bridge error' },
      ]);
      expect(peerEvents).toEqual([]);
      expect(await fs.readFile(getWorkbookFilePath(workbook.id, savedDir))).toEqual(original);
    } finally {
      await fs.unlink(workbooksDir);
      await fs.rename(savedDir, workbooksDir);
    }
    const recovered = await realFetch(url + route);
    expect(recovered.status).toBe(200);
    expect(await recovered.json()).toEqual({ workbook });
    expect(await fs.readFile(file)).toEqual(original);
    expect((await realFetch(url + '/api/workbooks/never-created')).status).toBe(404);

    const deleted = await realFetch(url + route, { method: 'DELETE', headers: { Origin: url } });
    expect(deleted.status).toBe(200);
    expect((await realFetch(url + route)).status).toBe(404);
    expect((await push(workbook, 0)).ok).toBe(false);
    expect((await realFetch(url + route)).status).toBe(404);
    expect(peerEvents).toEqual([]);
  });

  it('rejects unverified and conflicting bases without editing disk, and keeps disjoint edits', async () => {
    const wb = createBlankWorkbook('Base');
    wb.extensions = { example: { kept: true } };
    const route = '/api/bridge/push';
    const push = (workbook: Workbook, baseRevision: number, baseWorkbook?: Workbook) =>
      post(route, { clientId: 'short-test', workbook, baseRevision, baseWorkbook });
    const seeded = await push(wb, 0);
    expect(seeded.status).toBe(200);
    const { workbook: base } = await seeded.json() as { workbook: Workbook };
    const current = structuredClone(base);
    current.name = 'Current';
    const currentSheet = getActiveSheet(current);
    currentSheet.topics['peer-topic'] = {
      id: 'peer-topic', title: 'Peer addition', parentId: currentSheet.rootTopicId, childrenIds: [],
    };
    currentSheet.topics[currentSheet.rootTopicId].childrenIds.push('peer-topic');
    expect((await push(current, 1)).status).toBe(200);
    const file = getWorkbookFilePath(wb.id, workbooksDir);
    const existing = await fs.readFile(file);

    const peerEvents: string[] = [];
    registerClientSession({
      clientId: 'short-test-peer',
      activeWorkbookId: wb.id,
      write: chunk => { if (chunk.startsWith('event: workbook_sync')) peerEvents.push(chunk); },
    });
    const wrong = { ...base, revision: 2, name: 'Unrelated base' };
    for (const response of [
      await push({ ...base, name: 'Stale' }, 1),
      await push({ ...base, name: 'Same revision with forged base' }, 2, wrong),
      await push({ ...base, name: 'Future revision' }, 3),
      await push({ ...base, name: 'Conflicting title' }, 1, base),
    ]) {
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: 'PUSH_CONFLICT' });
    }
    expect(await fs.readFile(file)).toEqual(existing);

    const replay = await push(current, 1, base);
    expect(await replay.json()).toMatchObject({ revision: 2, deliveredPeers: 0 });
    expect(await fs.readFile(file)).toEqual(existing);
    expect(peerEvents).toEqual([]);

    const local = structuredClone(base);
    const sheet = getActiveSheet(local);
    sheet.topics[sheet.rootTopicId].title = 'Independent topic change';
    const merged = await push(local, 1, base);
    expect(merged.status).toBe(200);
    const result = await merged.json();
    expect(result).toMatchObject({ revision: 3, merged: true, workbook: { name: 'Current' } });
    expect(JSON.parse(await fs.readFile(file, 'utf8'))).toEqual(result.workbook);
    expect(result.workbook.extensions).toEqual(wb.extensions);
    expect(peerEvents).toHaveLength(1);
    expect(getActiveSheet(result.workbook).topics['peer-topic']?.title).toBe('Peer addition');
    expect(getActiveSheet(result.workbook).topics[sheet.rootTopicId]).toMatchObject({
      title: 'Independent topic change', createdAt: sheet.topics[sheet.rootTopicId].createdAt,
    });
  });

  it('keeps both historical archives unchanged on ID mismatch and replays a saved key after restart', async () => {
    const left = createBlankWorkbook('Left');
    const right = createBlankWorkbook('Right');
    const history = path.join(root, 'history');
    const leftRoute = '/api/history/' + left.id;
    const label = 'Archive';
    const originalKey = '1234567890abcdef1234567890abcdef';
    const saved = await post(leftRoute, { workbook: left, label }, originalKey);
    expect(saved.status).toBe(200);
    const original = await saved.json();
    expect((await post('/api/history/' + right.id, { workbook: right, label })).status).toBe(200);
    const contents = () => Promise.all([left, right].map(async wb => {
      const directory = getWorkbookHistoryDir(wb.id, history);
      const names = (await fs.readdir(directory)).sort();
      return Promise.all(names.map(async name => [name, await fs.readFile(path.join(directory, name))]));
    }));
    const before = await contents();
    for (const key of [undefined, 'abcdefabcdefabcdefabcdefabcdefab']) {
      expect((await post(leftRoute, { workbook: right, label }, key)).status).toBe(400);
      expect(await contents()).toEqual(before);
    }
    await stopServer();
    vi.resetModules();
    ({ handleHistoryHttp: historyHandler } = await import('../../server/historyHandler'));
    expect(historyHandler).not.toBe(handleHistoryHttp);
    await startServer();
    const retry = await post(leftRoute, { workbook: left, label }, originalKey);
    expect(retry.status).toBe(200);
    expect((await retry.json()).meta.id).toBe(original.meta.id);
    expect(await contents()).toEqual(before);
    const { id: _id, ...legacy } = left;
    const accepted = await post(leftRoute, { workbook: legacy, label: 'Legacy' });
    expect(accepted.status).toBe(200);
    expect((await accepted.json()).meta.workbookId).toBe(left.id);
  });

  it('confirms a reordered object after lost acknowledgement while retaining different content or operations as unknown', async () => {
    const base = createBlankWorkbook('Lost receipt');
    const wb = { ...base, sheets: [...base.sheets, { ...base.sheets[0], id: 'other-sheet' }] };
    let posts = 0;
    let variant: 'array' | 'content' | 'operation' | 'reordered' = 'array';
    vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
      const response = await realFetch(url + input, {
        ...init,
        headers: { ...Object.fromEntries(new Headers(init?.headers)), Origin: url },
      });
      if (init?.method === 'POST') {
        posts++;
        expect(response.status).toBe(200);
        await response.json();
        throw new TypeError('Synthetic lost acknowledgement after commit');
      }
      if (input.split('/').length !== 5) return response;
      expect(response.status).toBe(200);
      const record = await response.json();
      const snapshot = record.snapshot;
      const { id, ...fields } = snapshot.workbook;
      snapshot.workbook = { ...fields, id };
      if (variant === 'array') snapshot.workbook.sheets.reverse();
      if (variant === 'content') snapshot.workbook.name = 'Different';
      if (variant === 'operation') snapshot.meta.trigger = 'pre-mcp';
      return new Response(JSON.stringify(record), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    try {
      await expect(createWorkbookSnapshot({ workbook: wb, trigger: 'manual', label: 'Exact action' }))
        .rejects.toMatchObject({ code: 'SNAPSHOT_RESULT_UNKNOWN' });
      const row = milestoneRetries.getSnapshot().find(entry => entry.workbookId === wb.id)!;
      for (const mismatch of ['array', 'content', 'operation'] as const) {
        variant = mismatch;
        await expect(milestoneRetries.retry(wb.id, row.key)).rejects.toMatchObject({ code: 'SNAPSHOT_RESULT_UNKNOWN' });
      }
      variant = 'reordered';
      await expect(milestoneRetries.retry(wb.id, row.key)).resolves.toMatchObject({ id: 'snap_op_' + row.key });
      expect(milestoneRetries.getSnapshot().some(entry => entry.key === row.key)).toBe(false);
      expect(posts).toBe(1);
    } finally {
      milestoneRetries.clear(wb.id);
    }
  });
});
