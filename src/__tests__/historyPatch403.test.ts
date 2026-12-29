import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HistoryApiError,
  updateWorkbookSnapshotMeta,
} from '../store/historyClient';
import { createBlankWorkbook, getActiveSheet } from '../core/treeOps';
import { computeWorkbookContentHash, type WorkbookSnapshotMeta } from '../core/versionHistory';

const origFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = origFetch;
  vi.restoreAllMocks();
});

function makeMeta(workbookId: string, id: string, pinned = false): WorkbookSnapshotMeta {
  const wb = createBlankWorkbook('Test Workbook');
  wb.id = workbookId;
  const sheet = getActiveSheet(wb);
  return {
    id,
    workbookId,
    workbookName: wb.name,
    createdAt: Date.now(),
    trigger: 'manual',
    label: 'Milestone',
    pinned,
    sheetCount: 1,
    topicCount: Object.keys(sheet.topics).length,
    linkCount: 0,
    sizeBytes: 128,
    contentHash: computeWorkbookContentHash(wb),
  };
}

describe('P1-2 — PATCH /api/history 403 handling', () => {
  it('throws HistoryApiError(403) with server code and message instead of returning null or falling back to IDB', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ code: 'INVALID_ORIGIN', error: 'Cross-origin request rejected' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      )
    );
    globalThis.fetch = fetchMock as typeof fetch;

    await expect(
      updateWorkbookSnapshotMeta('wb_1', 'snap_1', { pinned: true })
    ).rejects.toMatchObject({
      name: 'HistoryApiError',
      status: 403,
      code: 'INVALID_ORIGIN',
      message: 'Cross-origin request rejected',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/history/wb_1/snap_1',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ pinned: true }),
      })
    );
  });

  it('throws HistoryApiError(403) with default message when 403 body is empty or non-JSON', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response('Forbidden', { status: 403 })
    ) as typeof fetch;

    let caught: unknown;
    try {
      await updateWorkbookSnapshotMeta('wb_1', 'snap_1', { pinned: true });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(HistoryApiError);
    expect((caught as HistoryApiError).status).toBe(403);
    expect((caught as HistoryApiError).message).toBe('Permission denied (403)');
    expect((caught as HistoryApiError).code).toBeUndefined();
  });

  it('returns updated meta and snapshots when PATCH succeeds', async () => {
    const meta = makeMeta('wb_1', 'snap_1', true);
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, meta, snapshots: [meta] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    ) as typeof fetch;

    const result = await updateWorkbookSnapshotMeta('wb_1', 'snap_1', { pinned: true });
    expect(result).toEqual({ meta, snapshots: [meta] });
  });

  it('returns null via IDB fallback on non-403 failure when snapshot is not in IndexedDB', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'History snapshot not found' }), { status: 404 })
    ) as typeof fetch;

    const result = await updateWorkbookSnapshotMeta('wb_missing', 'snap_missing', { pinned: true });
    expect(result).toBeNull();
  });
});
