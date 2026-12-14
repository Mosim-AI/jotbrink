import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  migrateLegacyDataDirIfNeeded,
  resolveDataBaseDir,
  resolveLogFilePath,
} from '../../server/dataPaths';
import { handleMcpBridgeHttp, resetBridgeCoordinatorForTests } from '../../server/mcpBridgeHandler';
import { handleMcpJsonRpcMessage } from '../../server/mcpServer';
import {
  getDefaultLogFilePath,
  getDefaultPidFilePath,
  getDefaultRuntimeDir,
} from '../../server/runtimeControlHandler';
import {
  deleteWorkbookFromDisk,
  listWorkbooksFromDisk,
  readWorkbookFromDisk,
  writeWorkbookToDisk,
} from '../../server/workbooksHandler';
import { createBlankWorkbook } from '../core/treeOps';

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  resetBridgeCoordinatorForTests();
  delete process.env.JOTBRINK_CONFIG_DIR;
  delete process.env.MINDFLOW_CONFIG_DIR;
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

describe('Legacy ~/.mindflow/ Compatibility & Non-Destructive Migration', () => {
  it('resolves data dir with precedence JOTBRINK_CONFIG_DIR > MINDFLOW_CONFIG_DIR > ~/.jotbrink', () => {
    const fakeHome = path.resolve(os.tmpdir(), 'fake-home');
    expect(resolveDataBaseDir({}, fakeHome)).toBe(path.join(fakeHome, '.jotbrink'));
    expect(
      resolveDataBaseDir({ MINDFLOW_CONFIG_DIR: path.join(fakeHome, 'legacy-custom') }, fakeHome)
    ).toBe(path.join(fakeHome, 'legacy-custom'));
    expect(
      resolveDataBaseDir(
        {
          JOTBRINK_CONFIG_DIR: path.join(fakeHome, 'primary-custom'),
          MINDFLOW_CONFIG_DIR: path.join(fakeHome, 'legacy-custom'),
        },
        fakeHome
      )
    ).toBe(path.join(fakeHome, 'primary-custom'));

    expect(
      resolveLogFilePath(undefined, { MINDFLOW_LOG_PATH: '/tmp/legacy.log' })
    ).toBe('/tmp/legacy.log');
    expect(
      resolveLogFilePath(undefined, {
        JOTBRINK_LOG_PATH: '/tmp/jotbrink.log',
        MINDFLOW_LOG_PATH: '/tmp/legacy.log',
      })
    ).toBe('/tmp/jotbrink.log');
    expect(resolveLogFilePath('/tmp/cli.log', { JOTBRINK_LOG_PATH: '/tmp/jotbrink.log' })).toBe(
      '/tmp/cli.log'
    );

    const customRuntimeDir = path.join(fakeHome, 'custom-runtime');
    process.env.JOTBRINK_CONFIG_DIR = customRuntimeDir;
    expect(getDefaultRuntimeDir()).toBe(customRuntimeDir);
    expect(getDefaultPidFilePath()).toBe(path.join(customRuntimeDir, 'server.pid.json'));
    expect(getDefaultLogFilePath()).toBe(path.join(customRuntimeDir, 'logs', 'server.log'));
  });

  it('non-destructively migrates personal data from ~/.mindflow to ~/.jotbrink while skipping runtime artifacts', async () => {
    const fakeHome = await makeTempDir('jotbrink-migrate-home-');
    const legacyDir = path.join(fakeHome, '.mindflow');
    const targetDir = path.join(fakeHome, '.jotbrink');

    await fs.mkdir(path.join(legacyDir, 'workbooks'), { recursive: true });
    await fs.mkdir(path.join(legacyDir, 'history', 'wb_1'), { recursive: true });
    await fs.mkdir(path.join(legacyDir, 'exports'), { recursive: true });
    await fs.mkdir(path.join(legacyDir, 'logs'), { recursive: true });
    await fs.mkdir(path.join(legacyDir, 'app-profile'), { recursive: true });

    const wb = createBlankWorkbook('舊版心智圖');
    wb.id = 'wb_1';
    await fs.writeFile(
      path.join(legacyDir, 'workbooks', 'wb_1.mindflow.json'),
      JSON.stringify(wb),
      'utf8'
    );
    await fs.writeFile(
      path.join(legacyDir, 'settings.json'),
      JSON.stringify({ uiMode: 'dark' }),
      'utf8'
    );
    await fs.writeFile(
      path.join(legacyDir, 'history', 'wb_1', 'index.json'),
      JSON.stringify([]),
      'utf8'
    );
    await fs.writeFile(path.join(legacyDir, 'exports', 'demo.svg'), '<svg />', 'utf8');
    await fs.writeFile(path.join(legacyDir, 'logs', 'server.log'), 'old log', 'utf8');
    await fs.writeFile(path.join(legacyDir, 'app-profile', 'Preferences'), '{}', 'utf8');
    await fs.writeFile(path.join(legacyDir, 'server.pid.json'), '{"pid":1}', 'utf8');

    const first = await migrateLegacyDataDirIfNeeded({ env: {}, homeDir: fakeHome });
    expect(first.migrated).toBe(true);
    expect(first.copiedItems).toEqual(['workbooks', 'settings.json', 'history', 'exports']);

    // Verify personal data copied to ~/.jotbrink
    const migratedSettings = JSON.parse(
      await fs.readFile(path.join(targetDir, 'settings.json'), 'utf8')
    ) as { uiMode: string };
    expect(migratedSettings.uiMode).toBe('dark');
    const listed = await listWorkbooksFromDisk(path.join(targetDir, 'workbooks'));
    expect(listed.workbooks.map((w) => w.id)).toEqual(['wb_1']);

    // Verify runtime-only artifacts were NOT copied
    await expect(fs.access(path.join(targetDir, 'logs'))).rejects.toThrow();
    await expect(fs.access(path.join(targetDir, 'app-profile'))).rejects.toThrow();
    await expect(fs.access(path.join(targetDir, 'server.pid.json'))).rejects.toThrow();

    // Verify legacy ~/.mindflow remains 100% intact (non-destructive)
    await expect(
      fs.access(path.join(legacyDir, 'workbooks', 'wb_1.mindflow.json'))
    ).resolves.toBeUndefined();
    await expect(fs.access(path.join(legacyDir, 'settings.json'))).resolves.toBeUndefined();

    // Second run is a no-op once ~/.jotbrink has data
    const second = await migrateLegacyDataDirIfNeeded({ env: {}, homeDir: fakeHome });
    expect(second.migrated).toBe(false);
    expect(second.copiedItems).toEqual([]);
  });

  it('reads, deduplicates, and deletes legacy .mindflow.json alongside .jotbrink.json', async () => {
    const wbDir = await makeTempDir('jotbrink-ext-compat-');
    const legacyWb = createBlankWorkbook('舊副檔名');
    legacyWb.id = 'wb_shared';
    legacyWb.updatedAt = 1000;
    await fs.writeFile(
      path.join(wbDir, 'wb_shared.mindflow.json'),
      JSON.stringify(legacyWb),
      'utf8'
    );

    const legacyOnly = createBlankWorkbook('僅舊版');
    legacyOnly.id = 'wb_legacy_only';
    legacyOnly.updatedAt = 500;
    await fs.writeFile(
      path.join(wbDir, 'wb_legacy_only.mindflow.json'),
      JSON.stringify(legacyOnly),
      'utf8'
    );

    // Reading legacy-only workbook works seamlessly
    const readLegacy = await readWorkbookFromDisk('wb_legacy_only', wbDir);
    expect(readLegacy?.name).toBe('僅舊版');

    // Writing updated wb_shared creates .jotbrink.json and takes precedence in list/read
    const updatedWb = { ...legacyWb, name: '新副檔名優先', updatedAt: 2000 };
    await writeWorkbookToDisk(updatedWb, wbDir);

    const listed = await listWorkbooksFromDisk(wbDir);
    expect(listed.workbooks.map((w) => w.id)).toEqual(['wb_shared', 'wb_legacy_only']);
    expect(listed.workbooks[0].name).toBe('新副檔名優先');

    // Deleting wb_shared removes both .jotbrink.json and legacy .mindflow.json cleanly
    expect(await deleteWorkbookFromDisk('wb_shared', wbDir)).toBe(true);
    expect(await readWorkbookFromDisk('wb_shared', wbDir)).toBeNull();
  });

  it('accepts legacy mindflow_* MCP tool name aliases seamlessly at runtime', async () => {
    const tmpDir = await makeTempDir('jotbrink-mcp-alias-');
    process.env.JOTBRINK_CONFIG_DIR = tmpDir;

    const server = http.createServer((req, res) => {
      void handleMcpBridgeHttp(req, res).then((handled) => {
        if (!handled) {
          res.statusCode = 404;
          res.end('Not found');
        }
      });
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const resp = await handleMcpJsonRpcMessage(
        {
          jsonrpc: '2.0',
          id: 101,
          method: 'tools/call',
          params: {
            name: 'mindflow_list_open_workbooks',
            arguments: {},
          },
        },
        baseUrl
      );
      expect(resp?.error).toBeUndefined();
      const text = (resp?.result as { content: Array<{ text: string }> }).content[0].text;
      const parsed = JSON.parse(text) as { workbooks: unknown[] };
      expect(Array.isArray(parsed.workbooks)).toBe(true);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
