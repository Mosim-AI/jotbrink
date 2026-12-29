import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HistoryRollbackError,
  createSnapshotOnDisk,
  deleteSnapshotFromDisk,
  getWorkbookHistoryDir,
  handleHistoryHttp,
  listSnapshotsFromDisk,
  readSnapshotFromDisk,
  updateSnapshotMetaOnDisk,
  type HistoryIndexErrorCode,
} from '../../server/historyHandler';
import { addChildTopic, createBlankWorkbook, getActiveSheet } from '../core/treeOps';
import {
  getWorkbookFilePath,
  readWorkbookFromDisk,
  writeWorkbookToDisk,
} from '../../server/workbooksHandler';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jotbrink-history-race-'));
  tempDirs.push(dir);
  return dir;
}

function makeWorkbookVariant(baseId: string, name: string, suffix: string) {
  const wb = createBlankWorkbook(name);
  wb.id = baseId;
  const sheet = getActiveSheet(wb);
  addChildTopic(sheet, sheet.rootTopicId, { title: `Topic ${suffix}` });
  return wb;
}

function listSnapshotFilesOnDisk(wbId: string, historyDir: string): string[] {
  const wbDir = getWorkbookHistoryDir(wbId, historyDir);
  if (!fs.existsSync(wbDir)) return [];
  return fs.readdirSync(wbDir).filter((f) => f.endsWith('.snapshot.json'));
}

function listTmpFilesOnDisk(wbId: string, historyDir: string): string[] {
  const wbDir = getWorkbookHistoryDir(wbId, historyDir);
  if (!fs.existsSync(wbDir)) return [];
  return fs.readdirSync(wbDir).filter((f) => f.endsWith('.tmp'));
}

function errnoError(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(`${code}: simulated by test`), { code });
}

function createMockReq(method: string, url: string, body: string): http.IncomingMessage {
  const req = Readable.from([Buffer.from(body, 'utf-8')]) as unknown as http.IncomingMessage;
  req.method = method;
  req.url = url;
  // Header values only (no socket is opened); same shape as historyMilestone422.test.ts.
  req.headers = {
    host: '127.0.0.1:4173',
    origin: 'http://127.0.0.1:4173',
    'content-type': 'application/json',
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
    end(chunk?: string | Buffer) {
      if (chunk) body += Buffer.isBuffer(chunk) ? chunk.toString('utf-8') : chunk;
      return this;
    },
  };
  return {
    res: res as unknown as http.ServerResponse,
    getStatus: () => res.statusCode,
    getJson: () => JSON.parse(body) as Record<string, unknown>,
  };
}

/** Creates real snapshots through the handler so the guard tests start from a healthy on-disk state. */
async function seedSnapshots(wbId: string, tmpDir: string, count = 2) {
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    const res = await createSnapshotOnDisk(
      {
        workbook: makeWorkbookVariant(wbId, 'Index Guard', `seed-${i}`),
        trigger: i === 0 ? 'manual' : 'auto-interval',
        label: `Seed ${i}`,
      },
      tmpDir
    );
    ids.push(res.meta.id);
  }
  return ids;
}

/** Every entry point must reject with the same recognisable error; none of them may write. */
async function expectAllWritersRefuse(wbId: string, tmpDir: string, code: HistoryIndexErrorCode, victimId: string) {
  const shape = { name: 'HistoryIndexError', code, recoverable: true, statusCode: 500 };
  await expect(listSnapshotsFromDisk(wbId, tmpDir)).rejects.toMatchObject(shape);
  await expect(
    createSnapshotOnDisk(
      { workbook: makeWorkbookVariant(wbId, 'Index Guard', 'should-not-write'), trigger: 'manual', label: 'nope' },
      tmpDir
    )
  ).rejects.toMatchObject(shape);
  await expect(updateSnapshotMetaOnDisk(wbId, victimId, { pinned: true }, tmpDir)).rejects.toMatchObject(shape);
  await expect(deleteSnapshotFromDisk(wbId, victimId, tmpDir)).rejects.toMatchObject(shape);
}

afterEach(() => {
  vi.restoreAllMocks();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  }
});

describe('server/historyHandler concurrent index.json writes', () => {
  it('preserves all snapshots in index.json under concurrent createSnapshotOnDisk calls', async () => {
    const tmpDir = makeTempDir();
    const wbId = 'wb_concurrent_create';
    const count = 20;

    const results = await Promise.all(
      Array.from({ length: count }, (_, i) =>
        createSnapshotOnDisk(
          {
            workbook: makeWorkbookVariant(wbId, 'Concurrent Create', `item-${i}`),
            trigger: i % 2 === 0 ? 'manual' : 'auto-interval',
            label: `Snapshot #${i}`,
            maxAutoSnapshots: 50,
          },
          tmpDir
        )
      )
    );

    expect(results.every((r) => !r.skipped)).toBe(true);
    const createdIds = new Set(results.map((r) => r.meta.id));
    expect(createdIds.size).toBe(count);

    const { snapshots } = await listSnapshotsFromDisk(wbId, tmpDir);
    expect(snapshots.length).toBe(count);

    const indexedIds = new Set(snapshots.map((s) => s.id));
    expect(indexedIds).toEqual(createdIds);

    const diskFiles = listSnapshotFilesOnDisk(wbId, tmpDir);
    expect(diskFiles.length).toBe(count);

    for (const meta of snapshots) {
      const record = await readSnapshotFromDisk(wbId, meta.id, tmpDir);
      expect(record).not.toBeNull();
      expect(record?.meta.id).toBe(meta.id);
    }
  });

  it('serializes concurrent create, patch, and delete operations without losing updates or resurrecting deleted entries', async () => {
    const tmpDir = makeTempDir();
    const wbId = 'wb_concurrent_mixed';

    const keepSeed = await createSnapshotOnDisk(
      {
        workbook: makeWorkbookVariant(wbId, 'Mixed Ops', 'keep-seed'),
        trigger: 'auto-interval',
        label: 'Original Keep Label',
      },
      tmpDir
    );
    const delSeed1 = await createSnapshotOnDisk(
      {
        workbook: makeWorkbookVariant(wbId, 'Mixed Ops', 'del-1'),
        trigger: 'manual',
        label: 'To Delete 1',
      },
      tmpDir
    );
    const delSeed2 = await createSnapshotOnDisk(
      {
        workbook: makeWorkbookVariant(wbId, 'Mixed Ops', 'del-2'),
        trigger: 'manual',
        label: 'To Delete 2',
      },
      tmpDir
    );

    const [c1, c2, c3, patched, del1, del2] = await Promise.all([
      createSnapshotOnDisk(
        {
          workbook: makeWorkbookVariant(wbId, 'Mixed Ops', 'new-1'),
          trigger: 'manual',
          label: 'New Manual 1',
        },
        tmpDir
      ),
      createSnapshotOnDisk(
        {
          workbook: makeWorkbookVariant(wbId, 'Mixed Ops', 'new-2'),
          trigger: 'pre-mcp',
          label: 'New MCP 2',
        },
        tmpDir
      ),
      createSnapshotOnDisk(
        {
          workbook: makeWorkbookVariant(wbId, 'Mixed Ops', 'new-3'),
          trigger: 'auto-interval',
          label: 'New Auto 3',
        },
        tmpDir
      ),
      updateSnapshotMetaOnDisk(
        wbId,
        keepSeed.meta.id,
        { pinned: true, label: 'Renamed & Pinned' },
        tmpDir
      ),
      deleteSnapshotFromDisk(wbId, delSeed1.meta.id, tmpDir),
      deleteSnapshotFromDisk(wbId, delSeed2.meta.id, tmpDir),
    ]);

    expect(patched).not.toBeNull();
    expect(del1.snapshots).toBeDefined();
    expect(del2.snapshots).toBeDefined();

    const { snapshots } = await listSnapshotsFromDisk(wbId, tmpDir);
    const ids = new Set(snapshots.map((s) => s.id));

    expect(ids.has(c1.meta.id)).toBe(true);
    expect(ids.has(c2.meta.id)).toBe(true);
    expect(ids.has(c3.meta.id)).toBe(true);
    expect(ids.has(keepSeed.meta.id)).toBe(true);
    expect(ids.has(delSeed1.meta.id)).toBe(false);
    expect(ids.has(delSeed2.meta.id)).toBe(false);
    expect(snapshots.length).toBe(4);

    const keptEntry = snapshots.find((s) => s.id === keepSeed.meta.id);
    expect(keptEntry?.pinned).toBe(true);
    expect(keptEntry?.label).toBe('Renamed & Pinned');

    const keptRecord = await readSnapshotFromDisk(wbId, keepSeed.meta.id, tmpDir);
    expect(keptRecord?.meta.pinned).toBe(true);
    expect(keptRecord?.meta.label).toBe('Renamed & Pinned');

    expect(await readSnapshotFromDisk(wbId, delSeed1.meta.id, tmpDir)).toBeNull();
    expect(await readSnapshotFromDisk(wbId, delSeed2.meta.id, tmpDir)).toBeNull();
    expect(listSnapshotFilesOnDisk(wbId, tmpDir).length).toBe(4);
  });

  it('deduplicates concurrent identical auto-interval and pre-mcp snapshots without writing duplicate files', async () => {
    const tmpDir = makeTempDir();
    const wbId = 'wb_concurrent_dedup';
    const wb = makeWorkbookVariant(wbId, 'Dedup Test', 'same-content');

    const autoResults = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        createSnapshotOnDisk(
          {
            workbook: structuredClone(wb),
            trigger: 'auto-interval',
            label: `Auto Burst ${i}`,
          },
          tmpDir
        )
      )
    );

    expect(autoResults.filter((r) => !r.skipped).length).toBe(1);
    expect(autoResults.filter((r) => r.skipped).length).toBe(5);

    const wb2 = makeWorkbookVariant(wbId, 'Dedup Test', 'same-content-mcp');
    const mcpResults = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        createSnapshotOnDisk(
          {
            workbook: structuredClone(wb2),
            trigger: 'pre-mcp',
            label: `MCP Burst ${i}`,
          },
          tmpDir
        )
      )
    );

    expect(mcpResults.filter((r) => !r.skipped).length).toBe(1);
    expect(mcpResults.filter((r) => r.skipped).length).toBe(4);

    const { snapshots } = await listSnapshotsFromDisk(wbId, tmpDir);
    expect(snapshots.length).toBe(2);
    expect(listSnapshotFilesOnDisk(wbId, tmpDir).length).toBe(2);
  });

  it('enforces rolling retention accurately under concurrent writes without leaving orphan files', async () => {
    const tmpDir = makeTempDir();
    const wbId = 'wb_concurrent_prune';

    const tasks = [
      ...Array.from({ length: 10 }, (_, i) =>
        createSnapshotOnDisk(
          {
            workbook: makeWorkbookVariant(wbId, 'Prune Test', `auto-${i}`),
            trigger: 'auto-interval',
            label: `Auto ${i}`,
            maxAutoSnapshots: 3,
          },
          tmpDir
        )
      ),
      createSnapshotOnDisk(
        {
          workbook: makeWorkbookVariant(wbId, 'Prune Test', 'manual-1'),
          trigger: 'manual',
          label: 'Milestone 1',
          maxAutoSnapshots: 3,
        },
        tmpDir
      ),
      createSnapshotOnDisk(
        {
          workbook: makeWorkbookVariant(wbId, 'Prune Test', 'manual-2'),
          trigger: 'manual',
          label: 'Milestone 2',
          maxAutoSnapshots: 3,
        },
        tmpDir
      ),
    ];

    await Promise.all(tasks);

    const { snapshots } = await listSnapshotsFromDisk(wbId, tmpDir);
    const pinned = snapshots.filter((s) => s.pinned);
    const unpinned = snapshots.filter((s) => !s.pinned);

    expect(pinned.length).toBe(2);
    expect(unpinned.length).toBe(3);
    expect(snapshots.length).toBe(5);
    expect(listSnapshotFilesOnDisk(wbId, tmpDir).length).toBe(5);
  });

  it('releases the per-workbook lock on failure and isolates different workbooks', async () => {
    const tmpDir = makeTempDir();
    const wbIdA = 'wb_lock_a';
    const wbIdB = 'wb_lock_b';

    // Block wbIdA's history directory with a regular file so mkdir fails inside the lock
    const wbDirA = getWorkbookHistoryDir(wbIdA, tmpDir);
    fs.writeFileSync(wbDirA, 'blocking-file', 'utf-8');

    await expect(
      createSnapshotOnDisk(
        {
          workbook: makeWorkbookVariant(wbIdA, 'WB A', 'fail-once'),
          trigger: 'manual',
          label: 'Should Fail',
        },
        tmpDir
      )
    ).rejects.toThrow();

    // Remove the blocking file; the lock must have been released so subsequent calls succeed
    fs.unlinkSync(wbDirA);

    const [resA1, resA2, resB1, resB2] = await Promise.all([
      createSnapshotOnDisk(
        {
          workbook: makeWorkbookVariant(wbIdA, 'WB A', 'a1'),
          trigger: 'manual',
          label: 'A1',
        },
        tmpDir
      ),
      createSnapshotOnDisk(
        {
          workbook: makeWorkbookVariant(wbIdA, 'WB A', 'a2'),
          trigger: 'manual',
          label: 'A2',
        },
        tmpDir
      ),
      createSnapshotOnDisk(
        {
          workbook: makeWorkbookVariant(wbIdB, 'WB B', 'b1'),
          trigger: 'manual',
          label: 'B1',
        },
        tmpDir
      ),
      createSnapshotOnDisk(
        {
          workbook: makeWorkbookVariant(wbIdB, 'WB B', 'b2'),
          trigger: 'manual',
          label: 'B2',
        },
        tmpDir
      ),
    ]);

    expect([resA1, resA2, resB1, resB2].every((r) => !r.skipped)).toBe(true);
    expect((await listSnapshotsFromDisk(wbIdA, tmpDir)).snapshots.length).toBe(2);
    expect((await listSnapshotsFromDisk(wbIdB, tmpDir)).snapshots.length).toBe(2);
  });
});

describe('W2 — per-workbook serialisation across manual / auto / PATCH / DELETE', () => {
  // Retention rules under test (historyHandler.createSnapshotOnDisk):
  //   * pinned snapshots are never pruned and never count towards the auto limit;
  //   * unpinned snapshots keep only the newest `maxAutoSnapshots` by creation, the rest is pruned;
  //   * PATCH renames / pins without creating or removing entries; DELETE removes exactly one entry.
  // Every round launches 4 operations at once and the launch order is rotated per round, so the
  // serialisation order varies. Targets are chosen so the surviving ID set is the same for every order.
  it('100 rounds of concurrent manual / auto / PATCH / DELETE keep exactly the retention-rule ID set', async () => {
    const tmpDir = makeTempDir();
    const wbId = 'wb_rounds_100';
    const ROUNDS = 100;
    const AUTO_LIMIT = 3;

    const manualIds: string[] = [];
    const autoIds: string[] = [];
    const deletedManualIds = new Set<string>();

    for (let round = 0; round < ROUNDS; round++) {
      let createdManualId = '';
      let createdAutoId = '';

      const ops: Array<{ name: string; run: () => Promise<unknown> }> = [
        {
          name: 'manual',
          run: async () => {
            const res = await createSnapshotOnDisk(
              {
                workbook: makeWorkbookVariant(wbId, 'Rounds', `manual-${round}`),
                trigger: 'manual',
                label: `Manual ${round}`,
                maxAutoSnapshots: AUTO_LIMIT,
              },
              tmpDir
            );
            createdManualId = res.meta.id;
            return res;
          },
        },
        {
          name: 'auto',
          run: async () => {
            const res = await createSnapshotOnDisk(
              {
                workbook: makeWorkbookVariant(wbId, 'Rounds', `auto-${round}`),
                trigger: 'auto-interval',
                label: `Auto ${round}`,
                maxAutoSnapshots: AUTO_LIMIT,
              },
              tmpDir
            );
            createdAutoId = res.meta.id;
            return res;
          },
        },
        {
          name: 'patch',
          run: () =>
            round === 0
              ? Promise.resolve(null)
              : updateSnapshotMetaOnDisk(
                  wbId,
                  manualIds[round - 1],
                  { pinned: true, label: `Renamed ${round}` },
                  tmpDir
                ),
        },
        {
          name: 'delete',
          run: async () => {
            if (round % 4 !== 3) {
              // Still exercises the DELETE read-modify-write path with a no-op target.
              return deleteSnapshotFromDisk(wbId, `snap_missing_${round}`, tmpDir);
            }
            const oldestAliveManual = manualIds.slice(0, round).find((id) => !deletedManualIds.has(id));
            if (!oldestAliveManual) throw new Error('expected an alive manual snapshot to delete');
            deletedManualIds.add(oldestAliveManual);
            return deleteSnapshotFromDisk(wbId, oldestAliveManual, tmpDir);
          },
        },
      ];

      const rotation = round % ops.length;
      const ordered = [...ops.slice(rotation), ...ops.slice(0, rotation)];
      const results = await Promise.all(ordered.map((op) => op.run()));
      const byName = new Map(ordered.map((op, i) => [op.name, results[i]]));

      const manual = byName.get('manual') as Awaited<ReturnType<typeof createSnapshotOnDisk>>;
      const auto = byName.get('auto') as Awaited<ReturnType<typeof createSnapshotOnDisk>>;
      const patched = byName.get('patch') as Awaited<ReturnType<typeof updateSnapshotMetaOnDisk>>;
      const removed = byName.get('delete') as Awaited<ReturnType<typeof deleteSnapshotFromDisk>>;

      manualIds.push(manual.meta.id);
      autoIds.push(auto.meta.id);
      expect(createdManualId).toBe(manual.meta.id);
      expect(createdAutoId).toBe(auto.meta.id);
      expect(manual.skipped).toBe(false);
      expect(manual.meta.pinned).toBe(true);
      expect(auto.skipped).toBe(false);
      expect(auto.meta.pinned).toBe(false);
      expect(new Set(manualIds).size).toBe(round + 1);
      expect(new Set(autoIds).size).toBe(round + 1);

      if (round === 0) {
        expect(patched).toBeNull();
      } else {
        expect(patched).not.toBeNull();
        expect(patched?.meta.id).toBe(manualIds[round - 1]);
        expect(patched?.meta.label).toBe(`Renamed ${round}`);
        expect(patched?.meta.pinned).toBe(true);
      }

      if (round % 4 === 3) {
        const deletedId = [...deletedManualIds].at(-1)!;
        expect(removed.snapshots.some((s) => s.id === deletedId)).toBe(false);
      } else {
        expect(removed.snapshots).toBeDefined();
      }

      // Independent model of the rules above:
      //   deletes happen in rounds 3, 7, 11, ... and always remove the oldest alive manual,
      //   so after round r exactly floor((r + 1) / 4) manuals are gone and M_0.. are the ones removed.
      const removedManualCount = Math.floor((round + 1) / 4);
      const expectedIds = new Set<string>([
        ...manualIds.slice(removedManualCount),
        ...autoIds.slice(Math.max(0, autoIds.length - AUTO_LIMIT)),
      ]);

      const { snapshots } = await listSnapshotsFromDisk(wbId, tmpDir);
      const indexedIds = new Set(snapshots.map((s) => s.id));
      expect([...indexedIds].sort()).toEqual([...expectedIds].sort());

      const unpinnedIds = snapshots.filter((s) => !s.pinned).map((s) => s.id);
      expect(unpinnedIds).toEqual(autoIds.slice(-AUTO_LIMIT).reverse());
      expect(snapshots.filter((s) => s.pinned).every((s) => manualIds.includes(s.id))).toBe(true);

      const expectedFiles = [...expectedIds].map((id) => `${id}.snapshot.json`).sort();
      expect(listSnapshotFilesOnDisk(wbId, tmpDir).sort()).toEqual(expectedFiles);
      expect(listTmpFilesOnDisk(wbId, tmpDir)).toEqual([]);
    }

    // Final state: 75 pinned manuals (M_0..M_24 deleted) + the 3 newest autos = 78 entries.
    // M_j was last renamed by round j + 1; M_99 was never a PATCH target.
    const finalList = await listSnapshotsFromDisk(wbId, tmpDir);
    expect(finalList.snapshots).toHaveLength(78);
    expect(finalList.snapshots.filter((s) => s.pinned)).toHaveLength(75);
    for (let j = 25; j < ROUNDS - 1; j++) {
      const entry = finalList.snapshots.find((s) => s.id === manualIds[j]);
      expect(entry?.label).toBe(`Renamed ${j + 1}`);
    }
    expect(finalList.snapshots.find((s) => s.id === manualIds[ROUNDS - 1])?.label).toBe(`Manual ${ROUNDS - 1}`);
    for (const id of [...manualIds.slice(25), ...autoIds.slice(-AUTO_LIMIT)]) {
      const record = await readSnapshotFromDisk(wbId, id, tmpDir);
      expect(record?.meta.id).toBe(id);
    }
    for (const id of manualIds.slice(0, 25)) {
      expect(await readSnapshotFromDisk(wbId, id, tmpDir)).toBeNull();
    }
  }, 120_000);

  it('does not let an in-flight write of one workbook block another workbook', async () => {
    const tmpDir = makeTempDir();
    const wbIdA = 'wb_iso_slow';
    const wbIdB = 'wb_iso_fast';
    const wbDirA = getWorkbookHistoryDir(wbIdA, tmpDir);

    // Make every file write of workbook A slow so its lock is held while B starts.
    const origWriteFile = fsp.writeFile.bind(fsp);
    const slowWriteSpy = vi.spyOn(fsp, 'writeFile').mockImplementation(async (file, data, options) => {
      if (String(file).startsWith(wbDirA)) {
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      return origWriteFile(file, data, options);
    });

    const finished: string[] = [];
    try {
      const [resA, resB] = await Promise.all([
        createSnapshotOnDisk(
          { workbook: makeWorkbookVariant(wbIdA, 'ISO A', 'slow'), trigger: 'manual', label: 'A slow' },
          tmpDir
        ).then((res) => {
          finished.push('A');
          return res;
        }),
        createSnapshotOnDisk(
          { workbook: makeWorkbookVariant(wbIdB, 'ISO B', 'fast'), trigger: 'manual', label: 'B fast' },
          tmpDir
        ).then((res) => {
          finished.push('B');
          return res;
        }),
      ]);
      expect(resA.skipped).toBe(false);
      expect(resB.skipped).toBe(false);
    } finally {
      slowWriteSpy.mockRestore();
    }

    expect(finished).toEqual(['B', 'A']);
    const listA = await listSnapshotsFromDisk(wbIdA, tmpDir);
    const listB = await listSnapshotsFromDisk(wbIdB, tmpDir);
    expect(listA.snapshots).toHaveLength(1);
    expect(listB.snapshots).toHaveLength(1);
    expect(listTmpFilesOnDisk(wbIdA, tmpDir)).toEqual([]);
    expect(listTmpFilesOnDisk(wbIdB, tmpDir)).toEqual([]);
  });
});

describe('W2 — history index failures are reported and never overwritten', () => {
  const corruptIndexes: Array<{ name: string; content: string }> = [
    { name: 'truncated JSON', content: '[{"id":"snap_a","createdAt":1' },
    { name: 'non-JSON text', content: 'not-json-at-all' },
    { name: 'non-array JSON', content: '{"snapshots":[]}' },
    { name: 'an array holding unrecognisable records', content: '[{"id":"snap_a","createdAt":2},{"id":null},42]' },
    { name: 'an empty file', content: '' },
  ];

  it.each(corruptIndexes)(
    'refuses to list, create, patch or delete and keeps the file when index.json is $name',
    async ({ content }) => {
      const tmpDir = makeTempDir();
      const wbId = 'wb_index_corrupt';
      const ids = await seedSnapshots(wbId, tmpDir);
      const indexPath = path.join(getWorkbookHistoryDir(wbId, tmpDir), 'index.json');
      fs.writeFileSync(indexPath, content, 'utf-8');
      const before = fs.readFileSync(indexPath);
      const snapshotBefore = ids.map((id) =>
        fs.readFileSync(path.join(getWorkbookHistoryDir(wbId, tmpDir), `${id}.snapshot.json`))
      );

      await expectAllWritersRefuse(wbId, tmpDir, 'HISTORY_INDEX_CORRUPT', ids[0]);

      expect(fs.readFileSync(indexPath).equals(before)).toBe(true);
      ids.forEach((id, i) => {
        expect(
          fs.readFileSync(path.join(getWorkbookHistoryDir(wbId, tmpDir), `${id}.snapshot.json`)).equals(snapshotBefore[i])
        ).toBe(true);
      });
      expect(listSnapshotFilesOnDisk(wbId, tmpDir)).toHaveLength(2);
      expect(listTmpFilesOnDisk(wbId, tmpDir)).toEqual([]);
    }
  );

  it('reports a recoverable error and keeps every snapshot file when index.json is missing but snapshots exist', async () => {
    const tmpDir = makeTempDir();
    const wbId = 'wb_index_missing';
    const ids = await seedSnapshots(wbId, tmpDir, 3);
    const wbDir = getWorkbookHistoryDir(wbId, tmpDir);
    const indexPath = path.join(wbDir, 'index.json');
    fs.unlinkSync(indexPath);
    const snapshotBefore = ids.map((id) => fs.readFileSync(path.join(wbDir, `${id}.snapshot.json`)));

    await expectAllWritersRefuse(wbId, tmpDir, 'HISTORY_INDEX_MISSING', ids[0]);

    expect(fs.existsSync(indexPath)).toBe(false);
    ids.forEach((id, i) => {
      expect(fs.readFileSync(path.join(wbDir, `${id}.snapshot.json`)).equals(snapshotBefore[i])).toBe(true);
    });
    expect(listSnapshotFilesOnDisk(wbId, tmpDir)).toHaveLength(3);
    expect(listTmpFilesOnDisk(wbId, tmpDir)).toEqual([]);
  });

  it('refuses a history directory that holds any content but no index.json', async () => {
    const tmpDir = makeTempDir();
    const wbId = 'wb_index_dir_content';
    const wbDir = getWorkbookHistoryDir(wbId, tmpDir);
    fs.mkdirSync(wbDir, { recursive: true });
    fs.writeFileSync(path.join(wbDir, 'leftover.txt'), 'unknown content', 'utf-8');

    await expectAllWritersRefuse(wbId, tmpDir, 'HISTORY_INDEX_MISSING', 'snap_none');

    expect(fs.existsSync(path.join(wbDir, 'index.json'))).toBe(false);
    expect(fs.readFileSync(path.join(wbDir, 'leftover.txt'), 'utf-8')).toBe('unknown content');
    expect(fs.readdirSync(wbDir)).toEqual(['leftover.txt']);
  });

  it('treats only a missing or an empty history directory as brand-new', async () => {
    const tmpDir = makeTempDir();
    const wbIdFresh = 'wb_index_fresh';
    const wbIdEmpty = 'wb_index_empty_dir';

    expect((await listSnapshotsFromDisk(wbIdFresh, tmpDir)).snapshots).toEqual([]);

    const wbDirEmpty = getWorkbookHistoryDir(wbIdEmpty, tmpDir);
    fs.mkdirSync(wbDirEmpty, { recursive: true });
    expect((await listSnapshotsFromDisk(wbIdEmpty, tmpDir)).snapshots).toEqual([]);

    const fresh = await createSnapshotOnDisk(
      { workbook: makeWorkbookVariant(wbIdFresh, 'Index Guard', 'fresh'), trigger: 'manual', label: 'Fresh' },
      tmpDir
    );
    const inEmptyDir = await createSnapshotOnDisk(
      { workbook: makeWorkbookVariant(wbIdEmpty, 'Index Guard', 'empty-dir'), trigger: 'manual', label: 'Empty' },
      tmpDir
    );

    expect(fresh.skipped).toBe(false);
    expect(inEmptyDir.skipped).toBe(false);
    expect((await listSnapshotsFromDisk(wbIdFresh, tmpDir)).snapshots.map((s) => s.id)).toEqual([fresh.meta.id]);
    expect((await listSnapshotsFromDisk(wbIdEmpty, tmpDir)).snapshots.map((s) => s.id)).toEqual([
      inEmptyDir.meta.id,
    ]);
  });

  it.each(['EACCES', 'EPERM', 'EIO'])(
    'reports %s while reading index.json instead of treating it as empty',
    async (errno) => {
      const tmpDir = makeTempDir();
      const wbId = 'wb_index_unreadable';
      const ids = await seedSnapshots(wbId, tmpDir);
      const indexPath = path.join(getWorkbookHistoryDir(wbId, tmpDir), 'index.json');
      const before = fs.readFileSync(indexPath);

      const origReadFile = fsp.readFile.bind(fsp);
      const readSpy = vi.spyOn(fsp, 'readFile').mockImplementation(async (file, options) => {
        if (String(file) === indexPath) throw errnoError(errno);
        return origReadFile(file, options);
      });

      try {
        await expectAllWritersRefuse(wbId, tmpDir, 'HISTORY_INDEX_UNREADABLE', ids[0]);
      } finally {
        readSpy.mockRestore();
      }

      expect(fs.readFileSync(indexPath).equals(before)).toBe(true);
      expect(listSnapshotFilesOnDisk(wbId, tmpDir)).toHaveLength(2);
      expect(listTmpFilesOnDisk(wbId, tmpDir)).toEqual([]);
    }
  );

  it('reports an unreadable history directory as unreadable instead of treating it as new', async () => {
    const tmpDir = makeTempDir();
    const wbId = 'wb_index_dir_unreadable';
    const ids = await seedSnapshots(wbId, tmpDir);
    const wbDir = getWorkbookHistoryDir(wbId, tmpDir);
    fs.unlinkSync(path.join(wbDir, 'index.json'));

    const origReaddir = fsp.readdir.bind(fsp);
    const readdirSpy = vi.spyOn(fsp, 'readdir').mockImplementation(async (dir, options) => {
      if (String(dir) === wbDir) throw errnoError('EACCES');
      return origReaddir(dir, options);
    });

    try {
      await expectAllWritersRefuse(wbId, tmpDir, 'HISTORY_INDEX_UNREADABLE', ids[0]);
    } finally {
      readdirSpy.mockRestore();
    }

    expect(fs.existsSync(path.join(wbDir, 'index.json'))).toBe(false);
    expect(listSnapshotFilesOnDisk(wbId, tmpDir)).toHaveLength(2);
  });

  it('surfaces index failures over HTTP as 500 with a stable code and recoverable flag', async () => {
    const tmpDir = makeTempDir();
    const wbId = 'wb_index_http';
    await seedSnapshots(wbId, tmpDir);
    const indexPath = path.join(getWorkbookHistoryDir(wbId, tmpDir), 'index.json');
    fs.writeFileSync(indexPath, '[{"id":"snap_a"', 'utf-8');
    const before = fs.readFileSync(indexPath);

    const listRes = createMockRes();
    expect(
      await handleHistoryHttp(createMockReq('GET', `/api/history/${wbId}`, ''), listRes.res, undefined, {
        historyBaseDir: tmpDir,
      })
    ).toBe(true);
    expect(listRes.getStatus()).toBe(500);
    expect(listRes.getJson()).toMatchObject({
      code: 'HISTORY_INDEX_CORRUPT',
      recoverable: true,
    });
    expect(typeof listRes.getJson().error).toBe('string');
    expect(listRes.getJson().snapshots).toBeUndefined();

    const postBody = JSON.stringify({
      workbook: makeWorkbookVariant(wbId, 'Index Guard', 'http-post'),
      trigger: 'manual',
      label: 'HTTP post',
    });
    const postRes = createMockRes();
    expect(
      await handleHistoryHttp(
        createMockReq('POST', `/api/history/${wbId}`, postBody),
        postRes.res,
        undefined,
        { historyBaseDir: tmpDir }
      )
    ).toBe(true);
    expect(postRes.getStatus()).toBe(500);
    expect(postRes.getJson()).toMatchObject({
      code: 'HISTORY_INDEX_CORRUPT',
      recoverable: true,
    });
    expect(postRes.getJson().ok).toBeUndefined();

    expect(fs.readFileSync(indexPath).equals(before)).toBe(true);
    expect(listSnapshotFilesOnDisk(wbId, tmpDir)).toHaveLength(2);
    expect(listTmpFilesOnDisk(wbId, tmpDir)).toEqual([]);
  });
});

describe('W2 — atomic writes: transient rename retry and permanent failure cleanup', () => {
  it('retries transient Windows EBUSY/EPERM rename failures and succeeds without leaving tmp files', async () => {
    const tmpDir = makeTempDir();
    const wbId = 'wb_rename_transient';

    const origRename = fsp.rename.bind(fsp);
    let failures = 0;
    const renameSpy = vi.spyOn(fsp, 'rename').mockImplementation(async (oldPath, newPath) => {
      if (failures < 2) {
        failures += 1;
        throw errnoError(failures === 1 ? 'EBUSY' : 'EPERM');
      }
      return origRename(oldPath, newPath);
    });

    let created: Awaited<ReturnType<typeof createSnapshotOnDisk>>;
    try {
      created = await createSnapshotOnDisk(
        { workbook: makeWorkbookVariant(wbId, 'Rename Retry', 'transient'), trigger: 'manual', label: 'Retry OK' },
        tmpDir
      );
    } finally {
      renameSpy.mockRestore();
    }

    expect(created.skipped).toBe(false);
    expect(failures).toBe(2);
    expect(listTmpFilesOnDisk(wbId, tmpDir)).toEqual([]);
    expect((await listSnapshotsFromDisk(wbId, tmpDir)).snapshots.map((s) => s.id)).toEqual([created.meta.id]);
    expect((await readSnapshotFromDisk(wbId, created.meta.id, tmpDir))?.meta.label).toBe('Retry OK');
  }, 20_000);

  it('keeps the previous index byte-for-byte and removes tmp files when the index rename fails permanently', async () => {
    const tmpDir = makeTempDir();
    const wbId = 'wb_rename_index_permanent';
    const ids = await seedSnapshots(wbId, tmpDir);
    const indexPath = path.join(getWorkbookHistoryDir(wbId, tmpDir), 'index.json');
    const indexBefore = fs.readFileSync(indexPath);

    const origRename = fsp.rename.bind(fsp);
    let indexAttempts = 0;
    const renameSpy = vi.spyOn(fsp, 'rename').mockImplementation(async (oldPath, newPath) => {
      if (String(newPath) === indexPath) {
        indexAttempts += 1;
        throw errnoError('EPERM');
      }
      return origRename(oldPath, newPath);
    });

    let caught: unknown;
    try {
      await createSnapshotOnDisk(
        {
          workbook: makeWorkbookVariant(wbId, 'Rename Retry', 'permanent-index'),
          trigger: 'manual',
          label: 'Never indexed',
        },
        tmpDir
      );
    } catch (err) {
      caught = err;
    } finally {
      renameSpy.mockRestore();
    }

    expect(caught).toBeDefined();
    expect((caught as NodeJS.ErrnoException).code).toBe('EPERM');
    expect(indexAttempts).toBe(5);
    expect(fs.readFileSync(indexPath).equals(indexBefore)).toBe(true);
    expect(listTmpFilesOnDisk(wbId, tmpDir)).toEqual([]);
    expect((await listSnapshotsFromDisk(wbId, tmpDir)).snapshots.map((s) => s.id).sort()).toEqual([...ids].sort());
    for (const id of ids) {
      expect(await readSnapshotFromDisk(wbId, id, tmpDir)).not.toBeNull();
    }
    // The record written before the failed index commit is an orphan this call created: it is removed.
    expect(listSnapshotFilesOnDisk(wbId, tmpDir)).toHaveLength(ids.length);

    // The lock must be free again: the next write goes through once the transient condition clears.
    const after = await createSnapshotOnDisk(
      { workbook: makeWorkbookVariant(wbId, 'Rename Retry', 'after-permanent'), trigger: 'manual', label: 'After' },
      tmpDir
    );
    expect((await listSnapshotsFromDisk(wbId, tmpDir)).snapshots.map((s) => s.id)).toEqual([
      after.meta.id,
      ...[...ids].reverse(),
    ]);
  }, 20_000);

  it('keeps the index untouched when the snapshot file rename fails permanently', async () => {
    const tmpDir = makeTempDir();
    const wbId = 'wb_rename_snapshot_permanent';
    const ids = await seedSnapshots(wbId, tmpDir);
    const indexPath = path.join(getWorkbookHistoryDir(wbId, tmpDir), 'index.json');
    const indexBefore = fs.readFileSync(indexPath);

    const origRename = fsp.rename.bind(fsp);
    const renameSpy = vi.spyOn(fsp, 'rename').mockImplementation(async (oldPath, newPath) => {
      if (String(newPath).endsWith('.snapshot.json')) throw errnoError('EBUSY');
      return origRename(oldPath, newPath);
    });

    let caught: unknown;
    try {
      await createSnapshotOnDisk(
        { workbook: makeWorkbookVariant(wbId, 'Rename Retry', 'permanent-snapshot'), trigger: 'manual', label: 'Lost' },
        tmpDir
      );
    } catch (err) {
      caught = err;
    } finally {
      renameSpy.mockRestore();
    }

    // The snapshot file is written before the index; a permanent failure there must stop before
    // the index is touched.
    expect((caught as NodeJS.ErrnoException | undefined)?.code).toBe('EBUSY');
    expect(fs.readFileSync(indexPath).equals(indexBefore)).toBe(true);
    expect(listTmpFilesOnDisk(wbId, tmpDir)).toEqual([]);
    expect((await listSnapshotsFromDisk(wbId, tmpDir)).snapshots.map((s) => s.id).sort()).toEqual([...ids].sort());
    expect(listSnapshotFilesOnDisk(wbId, tmpDir)).toHaveLength(ids.length);
  }, 20_000);

  it('removes the tmp file and leaves the index untouched when writing the tmp file itself fails', async () => {
    const tmpDir = makeTempDir();
    const wbId = 'wb_write_tmp_fails';
    const ids = await seedSnapshots(wbId, tmpDir);
    const indexPath = path.join(getWorkbookHistoryDir(wbId, tmpDir), 'index.json');
    const indexBefore = fs.readFileSync(indexPath);

    const origWriteFile = fsp.writeFile.bind(fsp);
    const writeSpy = vi.spyOn(fsp, 'writeFile').mockImplementation(async (file, data, options) => {
      if (String(file).endsWith('.tmp')) throw errnoError('ENOSPC');
      return origWriteFile(file, data, options);
    });

    let caught: unknown;
    try {
      await createSnapshotOnDisk(
        { workbook: makeWorkbookVariant(wbId, 'Rename Retry', 'disk-full'), trigger: 'manual', label: 'Disk full' },
        tmpDir
      );
    } catch (err) {
      caught = err;
    } finally {
      writeSpy.mockRestore();
    }

    expect((caught as NodeJS.ErrnoException | undefined)?.code).toBe('ENOSPC');
    expect(fs.readFileSync(indexPath).equals(indexBefore)).toBe(true);
    expect(listTmpFilesOnDisk(wbId, tmpDir)).toEqual([]);
    expect(listSnapshotFilesOnDisk(wbId, tmpDir)).toHaveLength(ids.length);
  });
});

describe('W2 — create / PATCH stay consistent when a write fails (single-process, per-file atomic)', () => {
  const INDEX_PERMANENT_DELAY_MS = 30 + 60 + 120 + 240; // one permanently failing rename (5 attempts)

  /** `real` must be used for passes; calling fsp.rename inside `impl` would re-enter the spy. */
  function spyRename(impl: (oldPath: string, newPath: string, real: typeof fsp.rename) => Promise<void>) {
    const origRename = fsp.rename.bind(fsp);
    return vi
      .spyOn(fsp, 'rename')
      .mockImplementation(async (oldPath, newPath) => impl(String(oldPath), String(newPath), origRename));
  }

  async function capture(p: Promise<unknown>): Promise<unknown> {
    try {
      await p;
      return undefined;
    } catch (err) {
      return err;
    }
  }

  it('create removes only its own orphan record when the first-ever index commit fails, so a retry is not blocked', async () => {
    const tmpDir = makeTempDir();
    const wbId = 'wb_fix_first_create';
    const wbDir = getWorkbookHistoryDir(wbId, tmpDir);
    const indexPath = path.join(wbDir, 'index.json');

    // No index.json exists yet: an unremoved orphan would make every later write fail with
    // HISTORY_INDEX_MISSING.
    const failing = spyRename(async (oldPath, newPath, real) => {
      if (newPath === indexPath) throw errnoError('EPERM');
      return real(oldPath, newPath);
    });
    const first = await capture(
      createSnapshotOnDisk(
        { workbook: makeWorkbookVariant(wbId, 'Fix1', 'first'), trigger: 'manual', label: 'First' },
        tmpDir
      )
    );
    failing.mockRestore();

    expect((first as NodeJS.ErrnoException | undefined)?.code).toBe('EPERM');
    expect(fs.existsSync(indexPath)).toBe(false);
    expect(fs.readdirSync(wbDir)).toEqual([]);

    // Retry: must not be stuck on HISTORY_INDEX_MISSING.
    const retried = await createSnapshotOnDisk(
      { workbook: makeWorkbookVariant(wbId, 'Fix1', 'first-retry'), trigger: 'manual', label: 'First retry' },
      tmpDir
    );
    expect(retried.skipped).toBe(false);
    expect((await listSnapshotsFromDisk(wbId, tmpDir)).snapshots.map((s) => s.id)).toEqual([retried.meta.id]);
    expect(listSnapshotFilesOnDisk(wbId, tmpDir)).toEqual([`${retried.meta.id}.snapshot.json`]);
  }, 20_000);

  it('create does not prune before the index commit: a failed commit keeps every old record and the old index', async () => {
    const tmpDir = makeTempDir();
    const wbId = 'wb_fix_prune_after_commit';
    const wbDir = getWorkbookHistoryDir(wbId, tmpDir);
    const indexPath = path.join(wbDir, 'index.json');

    // Four unpinned autos with a wide limit; the next create uses limit 3 and would prune the oldest.
    const seeds: string[] = [];
    for (let i = 0; i < 4; i++) {
      const res = await createSnapshotOnDisk(
        {
          workbook: makeWorkbookVariant(wbId, 'Fix1', `seed-${i}`),
          trigger: 'auto-interval',
          label: `Seed ${i}`,
          maxAutoSnapshots: 10,
        },
        tmpDir
      );
      seeds.push(res.meta.id);
    }
    const indexBefore = fs.readFileSync(indexPath);

    const failing = spyRename(async (oldPath, newPath, real) => {
      if (newPath === indexPath) throw errnoError('EPERM');
      return real(oldPath, newPath);
    });
    const failed = await capture(
      createSnapshotOnDisk(
        {
          workbook: makeWorkbookVariant(wbId, 'Fix1', 'would-prune'),
          trigger: 'auto-interval',
          label: 'Would prune',
          maxAutoSnapshots: 3,
        },
        tmpDir
      )
    );
    failing.mockRestore();

    expect((failed as NodeJS.ErrnoException | undefined)?.code).toBe('EPERM');
    expect(fs.readFileSync(indexPath).equals(indexBefore)).toBe(true);
    expect(listSnapshotFilesOnDisk(wbId, tmpDir).sort()).toEqual(seeds.map((id) => `${id}.snapshot.json`).sort());
    expect(listTmpFilesOnDisk(wbId, tmpDir)).toEqual([]);

    // Once the commit goes through, retention applies and prunes exactly the oldest auto.
    const committed = await createSnapshotOnDisk(
      {
        workbook: makeWorkbookVariant(wbId, 'Fix1', 'will-prune'),
        trigger: 'auto-interval',
        label: 'Will prune',
        maxAutoSnapshots: 3,
      },
      tmpDir
    );
    expect(committed.skipped).toBe(false);
    expect((await listSnapshotsFromDisk(wbId, tmpDir)).snapshots.map((s) => s.id)).toEqual([
      committed.meta.id,
      seeds[3],
      seeds[2],
    ]);
    expect(listSnapshotFilesOnDisk(wbId, tmpDir).sort()).toEqual(
      [committed.meta.id, ...seeds.slice(2)].map((id) => `${id}.snapshot.json`).sort()
    );
  }, 20_000);

  it('create reports an explicit residual-risk error when the orphan record cannot be removed after a failed index commit', async () => {
    const tmpDir = makeTempDir();
    const wbId = 'wb_fix_orphan_cleanup_fails';
    const wbDir = getWorkbookHistoryDir(wbId, tmpDir);
    const indexPath = path.join(wbDir, 'index.json');

    const renameSpy = spyRename(async (oldPath, newPath, real) => {
      if (newPath === indexPath) throw errnoError('EPERM');
      return real(oldPath, newPath);
    });
    const origUnlink = fsp.unlink.bind(fsp);
    const unlinkSpy = vi.spyOn(fsp, 'unlink').mockImplementation(async (target) => {
      if (String(target).endsWith('.snapshot.json')) throw errnoError('EACCES');
      return origUnlink(target);
    });

    const caught = await capture(
      createSnapshotOnDisk(
        { workbook: makeWorkbookVariant(wbId, 'Fix1', 'orphan-stuck'), trigger: 'manual', label: 'Orphan stuck' },
        tmpDir
      )
    );
    renameSpy.mockRestore();
    unlinkSpy.mockRestore();

    expect(caught).toBeInstanceOf(HistoryRollbackError);
    expect(caught).toMatchObject({
      name: 'HistoryRollbackError',
      code: 'HISTORY_ROLLBACK_INCOMPLETE',
      residualRisk: true,
      statusCode: 500,
    });
    expect((caught as HistoryRollbackError).cause).toMatchObject({ code: 'EPERM' });
    expect((caught as HistoryRollbackError).rollbackCause).toMatchObject({ code: 'EACCES' });
    expect((caught as Error).message).toContain('HISTORY_INDEX_MISSING');

    // Nothing else was touched: no index was created and exactly the one orphan record is on disk.
    expect(fs.existsSync(indexPath)).toBe(false);
    expect(listSnapshotFilesOnDisk(wbId, tmpDir)).toHaveLength(1);
    expect(listTmpFilesOnDisk(wbId, tmpDir)).toEqual([]);

    // The residual risk the error announces is real: writes are refused, not silently overwritten.
    await expect(listSnapshotsFromDisk(wbId, tmpDir)).rejects.toMatchObject({ code: 'HISTORY_INDEX_MISSING' });
  }, 20_000);

  it('PATCH leaves index and record byte-for-byte unchanged when the record write fails permanently', async () => {
    const tmpDir = makeTempDir();
    const wbId = 'wb_fix_patch_record_fails';
    const ids = await seedSnapshots(wbId, tmpDir);
    const wbDir = getWorkbookHistoryDir(wbId, tmpDir);
    const indexPath = path.join(wbDir, 'index.json');
    const recordPath = path.join(wbDir, `${ids[0]}.snapshot.json`);
    const indexBefore = fs.readFileSync(indexPath);
    const recordBefore = fs.readFileSync(recordPath);

    const failing = spyRename(async (oldPath, newPath, real) => {
      if (newPath.endsWith('.snapshot.json')) throw errnoError('EPERM');
      return real(oldPath, newPath);
    });
    const caught = await capture(updateSnapshotMetaOnDisk(wbId, ids[0], { label: 'Never committed' }, tmpDir));
    failing.mockRestore();

    expect((caught as NodeJS.ErrnoException | undefined)?.code).toBe('EPERM');
    expect(fs.readFileSync(indexPath).equals(indexBefore)).toBe(true);
    expect(fs.readFileSync(recordPath).equals(recordBefore)).toBe(true);
    expect(listTmpFilesOnDisk(wbId, tmpDir)).toEqual([]);
    expect((await listSnapshotsFromDisk(wbId, tmpDir)).snapshots.find((s) => s.id === ids[0])?.label).toBe('Seed 0');
    expect((await readSnapshotFromDisk(wbId, ids[0], tmpDir))?.meta.label).toBe('Seed 0');

    // The lock is free and the next PATCH commits both files.
    const retried = await updateSnapshotMetaOnDisk(wbId, ids[0], { label: 'Committed later' }, tmpDir);
    expect(retried?.meta.label).toBe('Committed later');
    expect((await readSnapshotFromDisk(wbId, ids[0], tmpDir))?.meta.label).toBe('Committed later');
  }, 20_000);

  it('PATCH restores the exact previous record when the index commit fails, then surfaces the original error', async () => {
    const tmpDir = makeTempDir();
    const wbId = 'wb_fix_patch_index_fails';
    const ids = await seedSnapshots(wbId, tmpDir);
    const wbDir = getWorkbookHistoryDir(wbId, tmpDir);
    const indexPath = path.join(wbDir, 'index.json');
    const recordPath = path.join(wbDir, `${ids[0]}.snapshot.json`);
    const indexBefore = fs.readFileSync(indexPath);
    const recordBefore = fs.readFileSync(recordPath);

    const failing = spyRename(async (oldPath, newPath, real) => {
      if (newPath === indexPath) throw errnoError('EPERM');
      return real(oldPath, newPath);
    });
    const started = Date.now();
    const caught = await capture(
      updateSnapshotMetaOnDisk(wbId, ids[0], { pinned: false, label: 'Rolled back' }, tmpDir)
    );
    const elapsed = Date.now() - started;
    failing.mockRestore();

    expect((caught as NodeJS.ErrnoException | undefined)?.code).toBe('EPERM');
    expect(caught).not.toBeInstanceOf(HistoryRollbackError);
    expect(elapsed).toBeGreaterThanOrEqual(INDEX_PERMANENT_DELAY_MS);
    // Index untouched (its rename never succeeded) and the record put back exactly as it was.
    expect(fs.readFileSync(indexPath).equals(indexBefore)).toBe(true);
    expect(fs.readFileSync(recordPath).equals(recordBefore)).toBe(true);
    expect(listTmpFilesOnDisk(wbId, tmpDir)).toEqual([]);

    const retried = await updateSnapshotMetaOnDisk(wbId, ids[0], { label: 'Committed later' }, tmpDir);
    expect(retried?.meta.label).toBe('Committed later');
    expect((await readSnapshotFromDisk(wbId, ids[0], tmpDir))?.meta.label).toBe('Committed later');
  }, 20_000);

  it('PATCH reports an explicit residual-risk error when the rollback itself fails instead of claiming success', async () => {
    const tmpDir = makeTempDir();
    const wbId = 'wb_fix_patch_rollback_fails';
    const ids = await seedSnapshots(wbId, tmpDir);
    const wbDir = getWorkbookHistoryDir(wbId, tmpDir);
    const indexPath = path.join(wbDir, 'index.json');
    const recordPath = path.join(wbDir, `${ids[0]}.snapshot.json`);
    const indexBefore = fs.readFileSync(indexPath);

    // Fault injection: the index rename fails permanently, and so does every rename of the record
    // file once the new record is in place. Only the very first record rename (writing the new
    // record) succeeds; the rollback write must fail through all 5 retry attempts, otherwise the
    // retry recovers and the handler rightly reports the original index error instead.
    let recordRenames = 0;
    let indexRenames = 0;
    const spies = spyRename(async (oldPath, newPath, real) => {
      if (newPath === indexPath) {
        indexRenames += 1;
        throw errnoError('EPERM');
      }
      if (newPath === recordPath) {
        recordRenames += 1;
        if (recordRenames >= 2) throw errnoError('EPERM'); // 1st = new record, every later one = rollback
      }
      return real(oldPath, newPath);
    });

    const caught = await capture(updateSnapshotMetaOnDisk(wbId, ids[0], { label: 'Half committed' }, tmpDir));
    spies.mockRestore();

    expect(caught).toBeInstanceOf(HistoryRollbackError);
    expect(caught).toMatchObject({
      name: 'HistoryRollbackError',
      code: 'HISTORY_ROLLBACK_INCOMPLETE',
      residualRisk: true,
      statusCode: 500,
    });
    expect((caught as HistoryRollbackError).cause).toMatchObject({ code: 'EPERM' });
    expect((caught as HistoryRollbackError).rollbackCause).toMatchObject({ code: 'EPERM' });
    // 1 successful record rename + 5 failed rollback attempts; 5 failed index attempts.
    expect(recordRenames).toBe(6);
    expect(indexRenames).toBe(5);

    // Not globally atomic: the index (the commit point) is the old one, while the record could not
    // be restored and keeps the uncommitted label. The error says exactly that.
    expect(fs.readFileSync(indexPath).equals(indexBefore)).toBe(true);
    expect((await listSnapshotsFromDisk(wbId, tmpDir)).snapshots.find((s) => s.id === ids[0])?.label).toBe('Seed 0');
    expect((await readSnapshotFromDisk(wbId, ids[0], tmpDir))?.meta.label).toBe('Half committed');
    expect(listTmpFilesOnDisk(wbId, tmpDir)).toEqual([]);
    expect(fs.readdirSync(wbDir).filter((f) => f.endsWith('.snapshot.json'))).toHaveLength(ids.length);

    // Recovery is a retry of the same PATCH once the condition clears: index and record agree again.
    const retried = await updateSnapshotMetaOnDisk(wbId, ids[0], { label: 'Half committed' }, tmpDir);
    expect(retried?.meta.label).toBe('Half committed');
    expect((await listSnapshotsFromDisk(wbId, tmpDir)).snapshots.find((s) => s.id === ids[0])?.label).toBe(
      'Half committed'
    );
  }, 30_000);

  it('PATCH refuses before writing anything when the record file exists but is corrupt or unreadable', async () => {
    const tmpDir = makeTempDir();
    const wbId = 'wb_fix_patch_record_corrupt';
    const ids = await seedSnapshots(wbId, tmpDir);
    const wbDir = getWorkbookHistoryDir(wbId, tmpDir);
    const indexPath = path.join(wbDir, 'index.json');
    const recordPath = path.join(wbDir, `${ids[0]}.snapshot.json`);

    const indexBefore = fs.readFileSync(indexPath);
    const corruptRecord = '{"meta":{"id":"' + ids[0];
    fs.writeFileSync(recordPath, corruptRecord, 'utf-8');
    await expect(updateSnapshotMetaOnDisk(wbId, ids[0], { label: 'Nope' }, tmpDir)).rejects.toMatchObject({
      name: 'HistoryIndexError',
      code: 'HISTORY_RECORD_CORRUPT',
    });
    expect(fs.readFileSync(indexPath).equals(indexBefore)).toBe(true);
    expect(fs.readFileSync(recordPath, 'utf-8')).toBe(corruptRecord);

    // Restore a healthy record and make only its read fail.
    fs.writeFileSync(recordPath, fs.readFileSync(path.join(wbDir, `${ids[1]}.snapshot.json`)));
    const origReadFile = fsp.readFile.bind(fsp);
    const readSpy = vi.spyOn(fsp, 'readFile').mockImplementation(async (file, options) => {
      if (String(file) === recordPath) throw errnoError('EACCES');
      return origReadFile(file, options);
    });
    try {
      await expect(updateSnapshotMetaOnDisk(wbId, ids[0], { label: 'Nope' }, tmpDir)).rejects.toMatchObject({
        name: 'HistoryIndexError',
        code: 'HISTORY_RECORD_UNREADABLE',
      });
    } finally {
      readSpy.mockRestore();
    }
    expect(fs.readFileSync(indexPath).equals(indexBefore)).toBe(true);
    expect(listTmpFilesOnDisk(wbId, tmpDir)).toEqual([]);
  }, 20_000);

  it('PATCH keeps the index-only update when the record file is missing', async () => {
    const tmpDir = makeTempDir();
    const wbId = 'wb_fix_patch_record_missing';
    const ids = await seedSnapshots(wbId, tmpDir);
    const wbDir = getWorkbookHistoryDir(wbId, tmpDir);
    fs.unlinkSync(path.join(wbDir, `${ids[0]}.snapshot.json`));

    const patched = await updateSnapshotMetaOnDisk(wbId, ids[0], { pinned: true, label: 'Index only' }, tmpDir);
    expect(patched?.meta.label).toBe('Index only');
    expect((await listSnapshotsFromDisk(wbId, tmpDir)).snapshots.find((s) => s.id === ids[0])?.pinned).toBe(true);
  });

  it('HTTP surfaces a failed rollback as 500 HISTORY_ROLLBACK_INCOMPLETE with residualRisk', async () => {
    const tmpDir = makeTempDir();
    const wbId = 'wb_fix_http_rollback';
    const wbDir = getWorkbookHistoryDir(wbId, tmpDir);
    const indexPath = path.join(wbDir, 'index.json');

    const renameSpy = spyRename(async (oldPath, newPath, real) => {
      if (newPath === indexPath) throw errnoError('EPERM');
      return real(oldPath, newPath);
    });
    const origUnlink = fsp.unlink.bind(fsp);
    const unlinkSpy = vi.spyOn(fsp, 'unlink').mockImplementation(async (target) => {
      if (String(target).endsWith('.snapshot.json')) throw errnoError('EACCES');
      return origUnlink(target);
    });

    const body = JSON.stringify({
      workbook: makeWorkbookVariant(wbId, 'Fix1', 'http-rollback'),
      trigger: 'manual',
      label: 'HTTP rollback',
    });
    const mockRes = createMockRes();
    let handled: boolean | undefined;
    try {
      handled = await handleHistoryHttp(
        createMockReq('POST', `/api/history/${wbId}`, body),
        mockRes.res,
        undefined,
        { historyBaseDir: tmpDir }
      );
    } finally {
      renameSpy.mockRestore();
      unlinkSpy.mockRestore();
    }

    expect(handled).toBe(true);
    expect(mockRes.getStatus()).toBe(500);
    expect(mockRes.getJson()).toMatchObject({
      code: 'HISTORY_ROLLBACK_INCOMPLETE',
      residualRisk: true,
    });
    expect(mockRes.getJson().ok).toBeUndefined();
  }, 20_000);
});

describe('W5-4 — Windows workbooks disk writes and EEXIST temp-name collisions', () => {
  it('writeWorkbookToDisk succeeds after transient EBUSY and EPERM rename failures', async () => {
    const workbooksDir = makeTempDir();
    const wbId = 'wb_disk_rename_transient';
    const original = makeWorkbookVariant(wbId, 'Original Workbook', 'original');
    await writeWorkbookToDisk(original, workbooksDir);
    const targetPath = getWorkbookFilePath(wbId, workbooksDir);

    for (const code of ['EBUSY', 'EPERM'] as const) {
      const updated = makeWorkbookVariant(wbId, `After ${code}`, code);
      const origRename = fsp.rename.bind(fsp);
      let attempts = 0;
      const renameSpy = vi.spyOn(fsp, 'rename').mockImplementation(async (oldPath, newPath) => {
        if (String(newPath) === targetPath && attempts < 1) {
          attempts += 1;
          throw errnoError(code);
        }
        return origRename(oldPath, newPath);
      });
      try {
        const saved = await writeWorkbookToDisk(updated, workbooksDir);
        expect(saved.filePath).toBe(targetPath);
      } finally {
        renameSpy.mockRestore();
      }
      expect(attempts).toBe(1);
      const onDisk = await readWorkbookFromDisk(wbId, workbooksDir);
      expect(onDisk?.name).toBe(`After ${code}`);
      expect(fs.readdirSync(workbooksDir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
    }
  }, 20_000);

  it('writeWorkbookToDisk gives up after 5 attempts on permanent EPERM, preserves the original and removes its tmp', async () => {
    const workbooksDir = makeTempDir();
    const wbId = 'wb_disk_rename_permanent';
    const original = makeWorkbookVariant(wbId, 'Keep Original', 'before');
    await writeWorkbookToDisk(original, workbooksDir);
    const targetPath = getWorkbookFilePath(wbId, workbooksDir);
    const before = fs.readFileSync(targetPath);
    const next = makeWorkbookVariant(wbId, 'Must Not Replace', 'after');

    const origRename = fsp.rename.bind(fsp);
    let attempts = 0;
    const renameSpy = vi.spyOn(fsp, 'rename').mockImplementation(async (oldPath, newPath) => {
      if (String(newPath) === targetPath) {
        attempts += 1;
        throw errnoError('EPERM');
      }
      return origRename(oldPath, newPath);
    });
    let caught: unknown;
    try {
      await writeWorkbookToDisk(next, workbooksDir);
    } catch (err) {
      caught = err;
    } finally {
      renameSpy.mockRestore();
    }

    expect((caught as NodeJS.ErrnoException | undefined)?.code).toBe('EPERM');
    expect(attempts).toBe(5);
    expect(fs.readFileSync(targetPath).equals(before)).toBe(true);
    expect((await readWorkbookFromDisk(wbId, workbooksDir))?.name).toBe('Keep Original');
    expect(fs.readdirSync(workbooksDir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  }, 20_000);

  it('writeWorkbookToDisk does not retry non-transient errors like EACCES', async () => {
    const workbooksDir = makeTempDir();
    const wbId = 'wb_disk_rename_eacces';
    const original = makeWorkbookVariant(wbId, 'Keep On EACCES', 'before');
    await writeWorkbookToDisk(original, workbooksDir);
    const targetPath = getWorkbookFilePath(wbId, workbooksDir);
    const before = fs.readFileSync(targetPath);

    const origRename = fsp.rename.bind(fsp);
    let attempts = 0;
    const renameSpy = vi.spyOn(fsp, 'rename').mockImplementation(async (oldPath, newPath) => {
      if (String(newPath) === targetPath) {
        attempts += 1;
        throw errnoError('EACCES');
      }
      return origRename(oldPath, newPath);
    });
    let caught: unknown;
    try {
      await writeWorkbookToDisk(makeWorkbookVariant(wbId, 'Rejected', 'eacces'), workbooksDir);
    } catch (err) {
      caught = err;
    } finally {
      renameSpy.mockRestore();
    }

    expect((caught as NodeJS.ErrnoException | undefined)?.code).toBe('EACCES');
    expect(attempts).toBe(1);
    expect(fs.readFileSync(targetPath).equals(before)).toBe(true);
    expect(fs.readdirSync(workbooksDir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  it('writeWorkbookToDisk leaves a foreign tmp file untouched on EEXIST', async () => {
    const workbooksDir = makeTempDir();
    const wbId = 'wb_disk_eexist';
    const original = makeWorkbookVariant(wbId, 'Original EEXIST', 'before');
    await writeWorkbookToDisk(original, workbooksDir);
    const targetPath = getWorkbookFilePath(wbId, workbooksDir);
    const originalBytes = fs.readFileSync(targetPath);

    const fixedNow = 1_700_000_000_000;
    const fixedRandom = 0.654321;
    const suffix = fixedRandom.toString(36).slice(2, 6);
    const foreignTmp = `${targetPath}.${fixedNow}.${suffix}.tmp`;
    fs.writeFileSync(foreignTmp, 'another-writer-owned-tmp', 'utf-8');

    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(fixedNow);
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(fixedRandom);
    let caught: unknown;
    try {
      await writeWorkbookToDisk(makeWorkbookVariant(wbId, 'Collision', 'eexist'), workbooksDir);
    } catch (err) {
      caught = err;
    } finally {
      nowSpy.mockRestore();
      randomSpy.mockRestore();
    }

    expect((caught as NodeJS.ErrnoException | undefined)?.code).toBe('EEXIST');
    expect(fs.existsSync(foreignTmp)).toBe(true);
    expect(fs.readFileSync(foreignTmp, 'utf-8')).toBe('another-writer-owned-tmp');
    expect(fs.readFileSync(targetPath).equals(originalBytes)).toBe(true);
    expect(fs.readdirSync(workbooksDir).filter((f) => f.endsWith('.tmp'))).toEqual([
      path.basename(foreignTmp),
    ]);
  });

  it('historyHandler leaves foreign tmp files untouched on EEXIST and keeps the previous history intact', async () => {
    const tmpDir = makeTempDir();
    const wbId = 'wb_history_eexist';
    const seeded = await seedSnapshots(wbId, tmpDir);
    const wbDir = getWorkbookHistoryDir(wbId, tmpDir);
    const indexPath = path.join(wbDir, 'index.json');
    const indexBefore = fs.readFileSync(indexPath);

    const fixedNow = 1_700_000_000_000;
    const fixedRandom = 0.123456789;
    const randomPart = fixedRandom.toString(36).slice(2, 8);
    const snapshotId = `snap_${fixedNow}_${randomPart}`;
    const recordPath = path.join(wbDir, `${snapshotId}.snapshot.json`);
    const foreignTmp = `${recordPath}.${process.pid}.${fixedNow}.${randomPart}.tmp`;
    fs.writeFileSync(foreignTmp, 'foreign-owner-snapshot-tmp', 'utf-8');

    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(fixedNow);
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(fixedRandom);
    let caught: unknown;
    try {
      await createSnapshotOnDisk(
        {
          workbook: makeWorkbookVariant(wbId, 'History EEXIST', 'eexist'),
          trigger: 'manual',
          label: 'Collision',
        },
        tmpDir
      );
    } catch (err) {
      caught = err;
    } finally {
      nowSpy.mockRestore();
      randomSpy.mockRestore();
    }

    expect((caught as NodeJS.ErrnoException | undefined)?.code).toBe('EEXIST');
    expect(fs.existsSync(foreignTmp)).toBe(true);
    expect(fs.readFileSync(foreignTmp, 'utf-8')).toBe('foreign-owner-snapshot-tmp');
    expect(fs.readFileSync(indexPath).equals(indexBefore)).toBe(true);
    expect(listSnapshotFilesOnDisk(wbId, tmpDir).sort()).toEqual(
      seeded.map((id) => `${id}.snapshot.json`).sort()
    );
    expect(listTmpFilesOnDisk(wbId, tmpDir)).toEqual([path.basename(foreignTmp)]);
    expect((await listSnapshotsFromDisk(wbId, tmpDir)).snapshots.map((s) => s.id).sort()).toEqual(
      [...seeded].sort()
    );
    for (const id of seeded) {
      expect(await readSnapshotFromDisk(wbId, id, tmpDir)).not.toBeNull();
    }
  });

  it('historyHandler leaves a foreign index tmp untouched on EEXIST and removes only its own new record', async () => {
    const tmpDir = makeTempDir();
    const wbId = 'wb_history_index_eexist';
    const seeded = await seedSnapshots(wbId, tmpDir);
    const wbDir = getWorkbookHistoryDir(wbId, tmpDir);
    const indexPath = path.join(wbDir, 'index.json');
    const indexBefore = fs.readFileSync(indexPath);

    const fixedNow = 1_700_000_000_000;
    const fixedRandom = 0.987654321;
    const randomPart = fixedRandom.toString(36).slice(2, 8);
    const foreignTmp = `${indexPath}.${process.pid}.${fixedNow}.${randomPart}.tmp`;
    fs.writeFileSync(foreignTmp, 'foreign-owner-index-tmp', 'utf-8');

    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(fixedNow);
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(fixedRandom);
    let caught: unknown;
    try {
      await createSnapshotOnDisk(
        {
          workbook: makeWorkbookVariant(wbId, 'History Index EEXIST', 'index-eexist'),
          trigger: 'manual',
          label: 'Index Collision',
        },
        tmpDir
      );
    } catch (err) {
      caught = err;
    } finally {
      nowSpy.mockRestore();
      randomSpy.mockRestore();
    }

    expect((caught as NodeJS.ErrnoException | undefined)?.code).toBe('EEXIST');
    expect(fs.existsSync(foreignTmp)).toBe(true);
    expect(fs.readFileSync(foreignTmp, 'utf-8')).toBe('foreign-owner-index-tmp');
    expect(fs.readFileSync(indexPath).equals(indexBefore)).toBe(true);
    expect(listSnapshotFilesOnDisk(wbId, tmpDir).sort()).toEqual(
      seeded.map((id) => `${id}.snapshot.json`).sort()
    );
    expect(listTmpFilesOnDisk(wbId, tmpDir)).toEqual([path.basename(foreignTmp)]);
    expect((await listSnapshotsFromDisk(wbId, tmpDir)).snapshots.map((s) => s.id).sort()).toEqual(
      [...seeded].sort()
    );
  });
});
