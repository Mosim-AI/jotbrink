import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createWorkbookOnServer,
  executeAuthoritativeAgentCommand,
  getBridgeHealthStatus,
  registerClientSession,
  removeClientSession,
  resetBridgeCoordinatorForTests,
} from '../../server/mcpBridgeHandler';
import { writeWorkbookToDisk } from '../../server/workbooksHandler';
import { createBlankWorkbook } from '../core/treeOps';
import type { Workbook } from '../core/types';
import { loadOpenWorkbookIds, saveOpenWorkbookIds } from '../store/storage';

describe('Wave 3 WP1 — B6/M2 SSE session safety, health API, warning semantics & open-tab persistence', () => {
  let tempRoot = '';
  let workbooksDir = '';
  let historyDir = '';

  beforeEach(async () => {
    resetBridgeCoordinatorForTests();
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'jotbrink-wp1-'));
    workbooksDir = path.join(tempRoot, 'workbooks');
    historyDir = path.join(tempRoot, 'history');
    await fs.mkdir(workbooksDir, { recursive: true });
    await fs.mkdir(historyDir, { recursive: true });
  });

  afterEach(async () => {
    resetBridgeCoordinatorForTests();
    if (tempRoot) {
      await fs.rm(tempRoot, { recursive: true, force: true });
    }
  });

  it('prevents stale SSE close events from deleting a newer replaced session with the same clientId', async () => {
    const wb: Workbook = { ...createBlankWorkbook('SSE Reconnect Race Test'), revision: 1 };
    await writeWorkbookToDisk(wb, workbooksDir);

    let oldClosed = false;
    const oldChunks: string[] = [];
    const newChunks: string[] = [];

    const oldSession = registerClientSession({
      clientId: 'tab-1',
      write: (c) => oldChunks.push(c),
      close: () => {
        oldClosed = true;
      },
      activeWorkbookId: wb.id,
      openWorkbookIds: [wb.id],
    });

    // Browser reconnects with the SAME clientId before old socket's close fires
    const newSession = registerClientSession({
      clientId: 'tab-1',
      write: (c) => newChunks.push(c),
      activeWorkbookId: wb.id,
      openWorkbookIds: [wb.id],
    });

    expect(oldClosed).toBe(true);
    expect(newSession.sessionId).not.toBe(oldSession.sessionId);

    // Delayed close event arrives from the OLD socket
    removeClientSession('tab-1', oldSession);

    // The NEW session must still be alive in health status and receive targeted MCP ops!
    const health = getBridgeHealthStatus();
    expect(health.ok).toBe(true);
    expect(health.connectedClients).toBe(1);
    expect(health.clients[0]?.sessionId).toBe(newSession.sessionId);
    expect(health.clients[0]?.openWorkbookIds).toContain(wb.id);

    newChunks.length = 0;
    const res = await executeAuthoritativeAgentCommand(
      {
        type: 'create_sheet',
        source: 'WP1 Probe',
        workbookId: wb.id,
        payload: {
          title: 'Live Hot Reload Sheet',
          markdown: '- Item 1\n- Item 2',
        },
      },
      { workbooksDir, historyDir }
    );

    expect(res.ok).toBe(true);
    expect(res.appliedOnServer).toBe(true);
    expect(res.deliveredClients).toBe(1);
    expect(res.warning).toBeUndefined();
    expect(newChunks.join('')).toContain('event: workbook_op');
    expect(newChunks.join('')).toContain('Live Hot Reload Sheet');
  });

  it('returns explicit warning when appliedOnServer=true but no live browser tab is attached (M2)', async () => {
    const wb: Workbook = { ...createBlankWorkbook('Detached Workbook'), revision: 1 };
    await writeWorkbookToDisk(wb, workbooksDir);

    const opRes = await executeAuthoritativeAgentCommand(
      {
        type: 'add_markdown_branches',
        source: 'Headless Agent',
        workbookId: wb.id,
        payload: { markdown: '- Saved without open browser' },
      },
      { workbooksDir, historyDir }
    );

    expect(opRes.ok).toBe(true);
    expect(opRes.appliedOnServer).toBe(true);
    expect(opRes.deliveredClients).toBe(0);
    expect(opRes.warning).toContain('appliedOnServer=true');

    const createdRes = await createWorkbookOnServer(
      { name: 'Headless New Map', markdown: '# Root\n- Child' },
      { workbooksDir }
    );
    expect(createdRes.ok).toBe(true);
    expect(createdRes.appliedOnServer).toBe(true);
    expect(createdRes.deliveredClients).toBe(0);
    expect(createdRes.warning).toContain('appliedOnServer=true');
  });

  it('persists and restores open workbook tab order via storage helpers (B6 Ctrl+R tab retention)', async () => {
    const memStore = new Map<string, string>();
    const prevLs = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => memStore.get(k) ?? null,
        setItem: (k: string, v: string) => {
          memStore.set(k, String(v));
        },
        removeItem: (k: string) => {
          memStore.delete(k);
        },
      },
    });
    try {
      await saveOpenWorkbookIds(['wb_alpha', 'wb_beta', 'wb_alpha', 'wb_gamma']);
      const restored = await loadOpenWorkbookIds();
      expect(restored).toEqual(['wb_alpha', 'wb_beta', 'wb_gamma']);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: prevLs,
      });
    }
  });
});
