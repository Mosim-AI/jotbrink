import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addChildTopic, createBlankWorkbook, getActiveSheet } from '../core/treeOps';

type FaultOperation = 'get' | 'put' | 'delete';
type SnapshotMeta = { id: string; workbookId: string; label: string; pinned: boolean };

const indexKey = (workbookId: string) => `jotbrink:history:index:${workbookId}`;
const recordKey = (workbookId: string, snapshotId: string) =>
  `jotbrink:history:snap:${workbookId}:${snapshotId}`;
const clone = <T>(value: T): T => structuredClone(value);

/**
 * High-fidelity transactional mock shared by independent module realms.
 * It stages writes, serializes overlapping readwrite transactions, and rolls back on abort.
 * This is NOT real-browser cross-window evidence.
 */
class TransactionalIdbHarness {
  readonly committed = new Map<string, unknown>();
  fault: { operation: FaultOperation; key: string; abortOnly?: boolean } | null = null;
  hangNextGetKey: string | null = null;
  private writeTail: Promise<void> = Promise.resolve();

  readonly openDB = async () => {
    return {
      get: async (_store: string, key: string) => {
        const pending = this.writeTail;
        await pending;
        const value = this.committed.get(key);
        return value === undefined ? undefined : clone(value);
      },
      put: async () => {
        throw new Error('Non-transactional IndexedDB writes are forbidden');
      },
      delete: async () => {
        throw new Error('Non-transactional IndexedDB deletes are forbidden');
      },
      transaction: (_store: string, mode: string) => {
        expect(mode).toBe('readwrite');
        return this.createTransaction();
      },
    };
  };

  index(workbookId: string): SnapshotMeta[] {
    const value = this.committed.get(indexKey(workbookId));
    return Array.isArray(value) ? (value as SnapshotMeta[]) : [];
  }

  recordCount(workbookId: string): number {
    const prefix = `jotbrink:history:snap:${workbookId}:`;
    return [...this.committed.keys()].filter((key) => key.startsWith(prefix)).length;
  }

  private createTransaction() {
    const staged = new Map<string, unknown>();
    const deleted = new Set<string>();
    const previous = this.writeTail;
    let release!: () => void;
    this.writeTail = new Promise<void>((resolve) => {
      release = resolve;
    });

    let active = true;
    let settled = false;
    let doneRequested = false;
    let resolveDone!: () => void;
    let rejectDone!: (error: Error) => void;
    const done = new Promise<void>((resolve, reject) => {
      resolveDone = resolve;
      rejectDone = reject;
    });
    // The client also awaits done; this branch prevents a transient unhandled rejection on abort.
    void done.catch(() => undefined);

    const finish = (commit: boolean, error?: Error) => {
      if (settled) return;
      settled = true;
      active = false;
      if (commit) {
        for (const key of deleted) this.committed.delete(key);
        for (const [key, value] of staged) this.committed.set(key, clone(value));
        resolveDone();
      } else {
        rejectDone(error ?? new Error('Simulated IndexedDB transaction abort'));
      }
      release();
    };

    const abort = () => finish(false, new Error('Simulated IndexedDB transaction abort'));
    const ensureActive = async () => {
      await previous;
      if (!active) throw new Error('IndexedDB transaction is inactive');
    };
    const consumeFault = (operation: FaultOperation, key: string): Error | null => {
      if (this.fault?.operation !== operation || this.fault.key !== key) return null;
      const abortOnly = this.fault.abortOnly;
      this.fault = null;
      return new Error(
        abortOnly ? 'Simulated transaction abort after write' : `Simulated IndexedDB ${operation} failure`
      );
    };

    const objectStore = {
      get: async (key: string) => {
        await ensureActive();
        if (this.hangNextGetKey === key) {
          this.hangNextGetKey = null;
          await new Promise<never>(() => {});
        }
        const fault = consumeFault('get', key);
        if (fault) {
          finish(false, fault);
          throw fault;
        }
        if (deleted.has(key)) return undefined;
        if (staged.has(key)) return clone(staged.get(key));
        const value = this.committed.get(key);
        return value === undefined ? undefined : clone(value);
      },
      put: async (value: unknown, key: string) => {
        await ensureActive();
        staged.set(key, clone(value));
        deleted.delete(key);
        const fault = consumeFault('put', key);
        if (fault) {
          finish(false, fault);
          throw fault;
        }
        return key;
      },
      delete: async (key: string) => {
        await ensureActive();
        staged.delete(key);
        deleted.add(key);
        const fault = consumeFault('delete', key);
        if (fault) {
          finish(false, fault);
          throw fault;
        }
      },
    };

    return {
      abort,
      get done() {
        if (!doneRequested) {
          doneRequested = true;
          void previous.then(() => finish(true));
        }
        return done;
      },
      objectStore: () => objectStore,
    };
  }
}

describe('historyClient IndexedDB single-transaction mutations', () => {
  const originalFetch = globalThis.fetch;
  let harness: TransactionalIdbHarness;
  let client: typeof import('../store/historyClient');

  beforeEach(async () => {
    harness = new TransactionalIdbHarness();
    vi.resetModules();
    vi.doMock('idb', () => ({ openDB: harness.openDB }));
    vi.stubGlobal('indexedDB', {});
    vi.stubGlobal('navigator', { onLine: false });
    globalThis.fetch = vi.fn(async () => {
      throw new TypeError('network offline - force IDB fallback');
    }) as typeof fetch;
    client = await import('../store/historyClient');
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.useRealTimers();
    vi.doUnmock('idb');
    vi.resetModules();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('preserves all 100 IDs and records across two independent module realms', async () => {
    const realmA = client;
    vi.resetModules();
    const realmB = await import('../store/historyClient');
    const wb = createBlankWorkbook('跨模組交易測試');

    const results = await Promise.all(
      Array.from({ length: 100 }, (_, i) => {
        const workbook = structuredClone(wb);
        addChildTopic(getActiveSheet(workbook), workbook.sheets[0].rootTopicId, {
          title: `並行分支 ${i}`,
        });
        const realm = i % 2 === 0 ? realmA : realmB;
        return realm.createWorkbookSnapshot({
          workbook,
          trigger: 'manual',
          label: `跨模組快照 ${i}`,
          pinned: true,
        });
      })
    );

    const returnedIds = new Set(results.map((result) => result.meta.id));
    const storedIds = new Set(harness.index(wb.id).map((meta) => meta.id));
    expect(returnedIds.size).toBe(100);
    expect(storedIds).toEqual(returnedIds);
    expect(harness.recordCount(wb.id)).toBe(100);
    for (const id of returnedIds) {
      expect(harness.committed.has(recordKey(wb.id, id))).toBe(true);
    }
    expect(results.every((result) => !result.diskBacked && !result.skipped)).toBe(true);
  });

  it('serializes interleaved create, update, and delete without losing updates', async () => {
    const wb = createBlankWorkbook('混合交易測試');
    const seedA = await client.createWorkbookSnapshot({
      workbook: structuredClone(wb),
      trigger: 'manual',
      label: '待改名快照',
      pinned: true,
    });
    const seedB = await client.createWorkbookSnapshot({
      workbook: structuredClone(wb),
      trigger: 'manual',
      label: '待刪除快照',
      pinned: true,
    });

    await Promise.all([
      client.updateWorkbookSnapshotMeta(wb.id, seedA.meta.id, {
        label: '已改名快照',
        pinned: false,
      }),
      client.deleteWorkbookSnapshot(wb.id, seedB.meta.id),
      client.createWorkbookSnapshot({
        workbook: structuredClone(wb),
        trigger: 'manual',
        label: '新並行快照 1',
        pinned: true,
      }),
      client.createWorkbookSnapshot({
        workbook: structuredClone(wb),
        trigger: 'manual',
        label: '新並行快照 2',
        pinned: true,
      }),
    ]);

    const index = harness.index(wb.id);
    expect(index).toHaveLength(3);
    expect(index.find((meta) => meta.id === seedA.meta.id)?.label).toBe('已改名快照');
    expect(index.find((meta) => meta.id === seedA.meta.id)?.pinned).toBe(false);
    expect(index.some((meta) => meta.id === seedB.meta.id)).toBe(false);
    expect(harness.committed.has(recordKey(wb.id, seedB.meta.id))).toBe(false);
    expect(index.some((meta) => meta.label === '新並行快照 1')).toBe(true);
    expect(index.some((meta) => meta.label === '新並行快照 2')).toBe(true);
    expect(harness.recordCount(wb.id)).toBe(3);
  });

  it('rolls back a failed mutation and allows the next mutation to succeed', async () => {
    const wb = createBlankWorkbook('錯誤復原測試');
    const seed = await client.createWorkbookSnapshot({
      workbook: structuredClone(wb),
      trigger: 'manual',
      label: '既有快照',
      pinned: true,
    });
    harness.fault = { operation: 'put', key: indexKey(wb.id) };

    const failed = client.createWorkbookSnapshot({
      workbook: structuredClone(wb),
      trigger: 'manual',
      label: '會失敗的快照',
      pinned: true,
    });
    const next = client.createWorkbookSnapshot({
      workbook: structuredClone(wb),
      trigger: 'manual',
      label: '後續成功快照',
      pinned: true,
    });

    await expect(failed).rejects.toThrow('Simulated IndexedDB put failure');
    await expect(next).resolves.toMatchObject({ meta: { label: '後續成功快照' } });
    expect(new Set(harness.index(wb.id).map((meta) => meta.id))).toEqual(
      new Set([seed.meta.id, (await next).meta.id])
    );
    expect(harness.recordCount(wb.id)).toBe(2);
  });

  it('keeps different workbooks independent when one transaction fails', async () => {
    const wbA = createBlankWorkbook('活頁簿 A');
    const wbB = createBlankWorkbook('活頁簿 B');
    await Promise.all([
      client.createWorkbookSnapshot({ workbook: structuredClone(wbA), trigger: 'manual', label: 'A-1', pinned: true }),
      client.createWorkbookSnapshot({ workbook: structuredClone(wbB), trigger: 'manual', label: 'B-1', pinned: true }),
    ]);
    harness.fault = { operation: 'put', key: indexKey(wbA.id) };

    const [failedA, createdB] = await Promise.allSettled([
      client.createWorkbookSnapshot({ workbook: structuredClone(wbA), trigger: 'manual', label: 'A-2', pinned: true }),
      client.createWorkbookSnapshot({ workbook: structuredClone(wbB), trigger: 'manual', label: 'B-2', pinned: true }),
    ]);

    expect(failedA.status).toBe('rejected');
    expect(createdB.status).toBe('fulfilled');
    expect(harness.index(wbA.id).map((meta) => meta.label)).toEqual(['A-1']);
    expect(harness.index(wbB.id).map((meta) => meta.label).sort()).toEqual(['B-1', 'B-2']);
    expect(harness.recordCount(wbA.id)).toBe(1);
    expect(harness.recordCount(wbB.id)).toBe(2);
  });

  it('aborts C after an index get error without overwriting A/B or their records', async () => {
    const wb = createBlankWorkbook('讀取錯誤保全測試');
    await client.createWorkbookSnapshot({ workbook: structuredClone(wb), trigger: 'manual', label: 'A', pinned: true });
    await client.createWorkbookSnapshot({ workbook: structuredClone(wb), trigger: 'manual', label: 'B', pinned: true });
    const before = [...harness.committed.entries()];
    harness.fault = { operation: 'get', key: indexKey(wb.id) };

    await expect(
      client.createWorkbookSnapshot({ workbook: structuredClone(wb), trigger: 'manual', label: 'C', pinned: true })
    ).rejects.toThrow('Simulated IndexedDB get failure');
    expect([...harness.committed.entries()]).toEqual(before);
  });

  it.each([
    ['non-JSON string', '{partial-json'],
    ['non-array object', { snapshots: [] }],
    ['structurally invalid entry', [{ id: 'broken' }]],
  ])('aborts instead of treating a malformed index as empty: %s', async (_name, rawIndex) => {
    const wb = createBlankWorkbook('索引結構錯誤測試');
    harness.committed.set(indexKey(wb.id), clone(rawIndex));

    await expect(
      client.createWorkbookSnapshot({ workbook: structuredClone(wb), trigger: 'manual', label: '不得寫入', pinned: true })
    ).rejects.toThrow('Invalid IndexedDB history index');
    expect(harness.committed.get(indexKey(wb.id))).toEqual(rawIndex);
    expect(harness.recordCount(wb.id)).toBe(0);
  });

  it('restores both old index and old record when the second put fails during update', async () => {
    const wb = createBlankWorkbook('第二寫失敗測試');
    const seed = await client.createWorkbookSnapshot({
      workbook: structuredClone(wb),
      trigger: 'manual',
      label: '原始標籤',
      pinned: true,
    });
    harness.fault = { operation: 'put', key: indexKey(wb.id) };

    await expect(
      client.updateWorkbookSnapshotMeta(wb.id, seed.meta.id, { label: '不得提交的新標籤' })
    ).rejects.toThrow('Simulated IndexedDB put failure');
    expect(harness.index(wb.id)[0].label).toBe('原始標籤');
    expect(harness.committed.get(recordKey(wb.id, seed.meta.id))).toMatchObject({
      meta: { label: '原始標籤' },
    });
  });

  it('discards both staged writes when the transaction aborts after the second put', async () => {
    const wb = createBlankWorkbook('交易中止測試');
    const seed = await client.createWorkbookSnapshot({
      workbook: structuredClone(wb),
      trigger: 'manual',
      label: '保留快照',
      pinned: true,
    });
    harness.fault = { operation: 'put', key: indexKey(wb.id), abortOnly: true };

    await expect(
      client.createWorkbookSnapshot({ workbook: structuredClone(wb), trigger: 'manual', label: '中止快照', pinned: true })
    ).rejects.toThrow('Simulated transaction abort after write');
    expect(harness.index(wb.id).map((meta) => meta.id)).toEqual([seed.meta.id]);
    expect(harness.recordCount(wb.id)).toBe(1);
    expect(harness.committed.has(recordKey(wb.id, seed.meta.id))).toBe(true);
  });

  it('keeps the old 30-item index and records when a rotation delete fails', async () => {
    const wb = createBlankWorkbook('輪替原子性測試');
    for (let i = 0; i < 30; i += 1) {
      const workbook = structuredClone(wb);
      addChildTopic(getActiveSheet(workbook), workbook.sheets[0].rootTopicId, { title: `節點 ${i}` });
      await client.createWorkbookSnapshot({
        workbook,
        trigger: 'auto-interval',
        label: `自動 ${i}`,
        pinned: false,
      });
    }
    const oldIndex = harness.index(wb.id);
    const oldest = oldIndex[oldIndex.length - 1];
    const beforeKeys = [...harness.committed.keys()];
    harness.fault = { operation: 'delete', key: recordKey(wb.id, oldest.id) };
    const changed = structuredClone(wb);
    addChildTopic(getActiveSheet(changed), changed.sheets[0].rootTopicId, { title: '第 31 份' });

    await expect(
      client.createWorkbookSnapshot({ workbook: changed, trigger: 'auto-interval', label: '自動 30', pinned: false })
    ).rejects.toThrow('Simulated IndexedDB delete failure');
    expect(harness.index(wb.id).map((meta) => meta.id)).toEqual(oldIndex.map((meta) => meta.id));
    expect([...harness.committed.keys()].sort()).toEqual(beforeKeys.sort());

    await client.createWorkbookSnapshot({
      workbook: changed,
      trigger: 'auto-interval',
      label: '自動 30',
      pinned: false,
    });
    expect(harness.index(wb.id)).toHaveLength(30);
    expect(harness.index(wb.id).some((meta) => meta.id === oldest.id)).toBe(false);
    expect(harness.committed.has(recordKey(wb.id, oldest.id))).toBe(false);
    expect(harness.recordCount(wb.id)).toBe(30);
  });

  it('aborts a timed-out transaction without changing old data or blocking retry', async () => {
    vi.useFakeTimers();
    const wb = createBlankWorkbook('交易逾時測試');
    const seed = await client.createWorkbookSnapshot({
      workbook: structuredClone(wb),
      trigger: 'manual',
      label: '既有快照',
      pinned: true,
    });
    harness.hangNextGetKey = indexKey(wb.id);
    const timedOut = client.createWorkbookSnapshot({
      workbook: structuredClone(wb),
      trigger: 'manual',
      label: '逾時快照',
      pinned: true,
    });

    const timedOutAssertion = expect(timedOut).rejects.toThrow(
      'IndexedDB history transaction timed out'
    );
    await vi.advanceTimersByTimeAsync(8_100);
    await timedOutAssertion;
    expect(harness.index(wb.id).map((meta) => meta.id)).toEqual([seed.meta.id]);
    expect(harness.recordCount(wb.id)).toBe(1);

    vi.useRealTimers();
    const retry = await client.createWorkbookSnapshot({
      workbook: structuredClone(wb),
      trigger: 'manual',
      label: '逾時後成功快照',
      pinned: true,
    });
    expect(retry.meta.label).toBe('逾時後成功快照');
    expect(harness.recordCount(wb.id)).toBe(2);
  });
});
