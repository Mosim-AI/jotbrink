import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  applyAtomicOpToWorkbook,
  mergeWorkbooksThreeWay,
} from '../core/collabSync';
import {
  addChildTopic,
  createBlankWorkbook,
  createWelcomeWorkbook,
  getActiveSheet,
} from '../core/treeOps';
import type { Workbook } from '../core/types';
import { listSnapshotsFromDisk } from '../../server/historyHandler';
import {
  executeAuthoritativeAgentCommand,
  listOpenWorkbooksStatus,
  pushWorkbookRevision,
  registerClientSession,
  resetBridgeCoordinatorForTests,
  updateClientPresence,
} from '../../server/mcpBridgeHandler';
import { handleMcpJsonRpcMessage, JOTBRINK_MCP_TOOLS } from '../../server/mcpServer';
import { readWorkbookFromDisk, writeWorkbookToDisk } from '../../server/workbooksHandler';

function extractSseEvents(chunks: string[]): Array<{ event: string; data: unknown }> {
  const joined = chunks.join('');
  const blocks = joined.split('\n\n').filter((b) => b.trim().length > 0);
  const parsed: Array<{ event: string; data: unknown }> = [];
  for (const block of blocks) {
    let eventName = 'message';
    let dataLine = '';
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      if (line.startsWith('data:')) dataLine += line.slice(5).trim();
    }
    if (dataLine) {
      try {
        parsed.push({ event: eventName, data: JSON.parse(dataLine) });
      } catch {
        parsed.push({ event: eventName, data: dataLine });
      }
    }
  }
  return parsed;
}

describe('Phase 8: L2 Collaborative Sync, Targeted MCP Routing & 3-Way Merge', () => {
  let tempRoot = '';
  let workbooksDir = '';
  let historyDir = '';

  beforeEach(async () => {
    resetBridgeCoordinatorForTests();
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'jotbrink-phase8-'));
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

  it('merges concurrent edits on different topics, labels, markers, and childrenIds via 3-way merge without data loss', () => {
    const baseWb: Workbook = { ...createWelcomeWorkbook(), revision: 1 };
    const baseSheet = getActiveSheet(baseWb);
    const rootChildren = baseSheet.topics[baseSheet.rootTopicId].childrenIds;
    const topicAId = rootChildren[0];
    const topicBId = rootChildren[1];

    baseSheet.topics[topicAId].labels = ['shared', 'obsolete'];
    baseSheet.topics[topicAId].markers = ['flag-blue', 'priority-1'];

    // Local user edits Topic A title/note, removes 'obsolete', adds 'localTag', and adds a child under root
    const localWb = structuredClone(baseWb);
    const localSheet = getActiveSheet(localWb);
    localSheet.topics[topicAId].title = '使用者改寫後的標題 A';
    localSheet.topics[topicAId].note = '本地編輯備註內容';
    localSheet.topics[topicAId].labels = ['shared', 'localTag'];
    localSheet.topics[topicAId].markers = ['flag-blue', 'star-gold'];
    const localNewChildId = addChildTopic(localSheet, localSheet.rootTopicId, {
      title: '本地新增分支',
    })!;

    // Remote Agent edits Topic B, adds 'remoteTag' on Topic A, and adds a child under Topic B
    const remoteWb: Workbook = { ...structuredClone(baseWb), revision: 2 };
    const remoteSheet = getActiveSheet(remoteWb);
    remoteSheet.topics[topicAId].labels = ['shared', 'obsolete', 'remoteTag'];
    remoteSheet.topics[topicBId].title = 'Agent 更新後的標題 B';
    const remoteNewChildId = addChildTopic(remoteSheet, topicBId, {
      title: 'Agent 新增子分支',
    })!;

    const { merged, hadConflictMerge } = mergeWorkbooksThreeWay(baseWb, localWb, remoteWb);
    expect(hadConflictMerge).toBe(true);
    expect(merged.revision).toBe(3);

    const mergedSheet = getActiveSheet(merged);
    expect(mergedSheet.topics[topicAId].title).toBe('使用者改寫後的標題 A');
    expect(mergedSheet.topics[topicAId].note).toBe('本地編輯備註內容');
    expect(mergedSheet.topics[topicAId].labels).toEqual(
      expect.arrayContaining(['shared', 'localTag', 'remoteTag'])
    );
    expect(mergedSheet.topics[topicAId].labels).not.toContain('obsolete');
    expect(mergedSheet.topics[topicAId].markers).toEqual(
      expect.arrayContaining(['flag-blue', 'star-gold'])
    );
    expect(mergedSheet.topics[topicAId].markers).not.toContain('priority-1');

    expect(mergedSheet.topics[topicBId].title).toBe('Agent 更新後的標題 B');
    expect(mergedSheet.topics[localNewChildId]?.title).toBe('本地新增分支');
    expect(mergedSheet.topics[remoteNewChildId]?.title).toBe('Agent 新增子分支');
    expect(mergedSheet.topics[mergedSheet.rootTopicId].childrenIds).toContain(localNewChildId);
    expect(mergedSheet.topics[topicBId].childrenIds).toContain(remoteNewChildId);
  });

  it('applies atomic ops cleanly on server workbook and extracts addedLinks for metadata fetching', () => {
    const wb: Workbook = { ...createBlankWorkbook('原子指令測試'), revision: 1 };
    const sheet = getActiveSheet(wb);

    const res1 = applyAtomicOpToWorkbook(
      wb,
      {
        type: 'add_markdown_branches',
        payload: {
          parentTopicId: sheet.rootTopicId,
          markdown: '- [ ] 規劃架構 #Phase8\n  - 串行佇列\n  - 3-Way 合併',
        },
        source: 'DSH',
      },
      sheet.rootTopicId
    );
    expect(res1.changed).toBe(true);
    expect(res1.workbook.revision).toBe(2);

    const res2 = applyAtomicOpToWorkbook(
      res1.workbook,
      {
        type: 'add_links',
        payload: {
          parentTopicId: sheet.rootTopicId,
          urls: ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://example.com/docs'],
        },
        source: 'Antigravity',
      },
      sheet.rootTopicId
    );
    expect(res2.changed).toBe(true);
    expect(res2.workbook.revision).toBe(3);
    expect(res2.addedLinks.length).toBe(2);
    expect(res2.addedLinks[0].url).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  });

  it('routes MCP writes strictly to target workbookId subscribers without leaking to other open files', async () => {
    const wbA: Workbook = { ...createBlankWorkbook('專案 A'), revision: 1 };
    const wbB: Workbook = { ...createBlankWorkbook('專案 B'), revision: 1 };
    await writeWorkbookToDisk(wbA, workbooksDir);
    await writeWorkbookToDisk(wbB, workbooksDir);

    const clientAChunks: string[] = [];
    const clientBChunks: string[] = [];

    registerClientSession({
      clientId: 'win-A',
      write: (chunk) => clientAChunks.push(chunk),
      activeWorkbookId: wbA.id,
      openWorkbookIds: [wbA.id],
    });
    registerClientSession({
      clientId: 'win-B',
      write: (chunk) => clientBChunks.push(chunk),
      activeWorkbookId: wbB.id,
      openWorkbookIds: [wbB.id],
    });

    // Focus back on win-A so implicit routing also points to wbA
    updateClientPresence({
      clientId: 'win-A',
      activeWorkbookId: wbA.id,
      openWorkbookIds: [wbA.id],
      focused: true,
    });

    // Clear initial presence events before asserting targeted op delivery
    clientAChunks.length = 0;
    clientBChunks.length = 0;

    const result = await executeAuthoritativeAgentCommand(
      {
        type: 'add_markdown_branches',
        source: 'DSH',
        workbookId: wbA.id,
        payload: {
          markdown: '- 專屬於專案 A 的研究分支 #Targeted',
        },
      },
      { workbooksDir, historyDir }
    );

    expect(result.ok).toBe(true);
    expect(result.appliedOnServer).toBe(true);
    expect(result.targetWorkbookId).toBe(wbA.id);
    expect(result.revision).toBe(2);
    expect(result.deliveredClients).toBe(1);

    const eventsA = extractSseEvents(clientAChunks);
    const eventsB = extractSseEvents(clientBChunks);

    expect(eventsA.filter((e) => e.event === 'workbook_op')).toHaveLength(1);
    expect(eventsB.filter((e) => e.event === 'workbook_op')).toHaveLength(0);

    // Disk check: wbA updated, wbB completely untouched
    const diskA = await readWorkbookFromDisk(wbA.id, workbooksDir);
    const diskB = await readWorkbookFromDisk(wbB.id, workbooksDir);
    expect(Object.values(getActiveSheet(diskA!).topics).some((t) => t.title.includes('專屬於專案 A'))).toBe(true);
    expect(Object.values(getActiveSheet(diskB!).topics).some((t) => t.title.includes('專屬於專案 A'))).toBe(false);
    expect(diskB!.revision).toBe(1);
  });

  it('serializes concurrent writes from multiple Agents to the same workbook and creates pre-mcp backups', async () => {
    const wb: Workbook = { ...createWelcomeWorkbook(), revision: 1 };
    const sheet = getActiveSheet(wb);
    const topic1Id = sheet.topics[sheet.rootTopicId].childrenIds[0];
    const topic2Id = sheet.topics[sheet.rootTopicId].childrenIds[1];
    await writeWorkbookToDisk(wb, workbooksDir);

    const [res1, res2] = await Promise.all([
      executeAuthoritativeAgentCommand(
        {
          type: 'add_markdown_branches',
          source: 'DSH',
          workbookId: wb.id,
          payload: {
            parentTopicId: topic1Id,
            markdown: '- DSH 併發寫入節點',
          },
        },
        { workbooksDir, historyDir }
      ),
      executeAuthoritativeAgentCommand(
        {
          type: 'update_topic',
          source: 'Antigravity',
          workbookId: wb.id,
          payload: {
            topicId: topic2Id,
            title: 'Antigravity 併發修改標題',
            note: '併發寫入備註驗證',
          },
        },
        { workbooksDir, historyDir }
      ),
    ]);

    expect(res1.revision).toBe(2);
    expect(res2.revision).toBe(3);

    const finalDiskWb = await readWorkbookFromDisk(wb.id, workbooksDir);
    expect(finalDiskWb?.revision).toBe(3);
    const finalSheet = getActiveSheet(finalDiskWb!);
    expect(
      Object.values(finalSheet.topics).some((t) => t.title === 'DSH 併發寫入節點')
    ).toBe(true);
    expect(finalSheet.topics[topic2Id].title).toBe('Antigravity 併發修改標題');
    expect(finalSheet.topics[topic2Id].note).toBe('併發寫入備註驗證');

    const { snapshots } = await listSnapshotsFromDisk(wb.id, historyDir);
    expect(snapshots.length).toBeGreaterThanOrEqual(2);
    expect(snapshots.every((s) => s.trigger === 'pre-mcp')).toBe(true);
  });

  it('auto-merges stale browser push via L2 pushWorkbookRevision and notifies only peers on the same workbook', async () => {
    const baseWb: Workbook = { ...createWelcomeWorkbook(), revision: 1 };
    const otherWb: Workbook = { ...createBlankWorkbook('無關檔案'), revision: 1 };
    const baseSheet = getActiveSheet(baseWb);
    const topic1Id = baseSheet.topics[baseSheet.rootTopicId].childrenIds[0];
    const topic2Id = baseSheet.topics[baseSheet.rootTopicId].childrenIds[1];

    await writeWorkbookToDisk(baseWb, workbooksDir);
    await writeWorkbookToDisk(otherWb, workbooksDir);

    const win1Chunks: string[] = [];
    const win2Chunks: string[] = [];
    const win3Chunks: string[] = [];

    registerClientSession({
      clientId: 'win-1',
      write: (c) => win1Chunks.push(c),
      activeWorkbookId: baseWb.id,
      openWorkbookIds: [baseWb.id],
    });
    registerClientSession({
      clientId: 'win-2',
      write: (c) => win2Chunks.push(c),
      activeWorkbookId: baseWb.id,
      openWorkbookIds: [baseWb.id],
    });
    registerClientSession({
      clientId: 'win-3',
      write: (c) => win3Chunks.push(c),
      activeWorkbookId: otherWb.id,
      openWorkbookIds: [otherWb.id],
    });

    // Check open workbooks status helper
    const openStatus = await listOpenWorkbooksStatus(workbooksDir);
    expect(openStatus.connectedClients).toBe(3);
    const baseEntry = openStatus.workbooks.find((w) => w.workbookId === baseWb.id);
    expect(baseEntry?.openInWindows).toBe(2);

    win1Chunks.length = 0;
    win2Chunks.length = 0;
    win3Chunks.length = 0;

    // Window 2 edits Topic 2 first (baseRevision 1 -> server rev 2)
    const win2Draft = structuredClone(baseWb);
    getActiveSheet(win2Draft).topics[topic2Id].title = '視窗 2 先行修改';
    const push2 = await pushWorkbookRevision(
      {
        clientId: 'win-2',
        workbook: win2Draft,
        baseRevision: 1,
        baseWorkbook: baseWb,
      },
      workbooksDir
    );
    expect(push2.merged).toBe(false);
    expect(push2.revision).toBe(2);
    expect(push2.deliveredPeers).toBe(1); // Only win-1, NOT win-2 or win-3
    expect(extractSseEvents(win1Chunks).filter((e) => e.event === 'workbook_sync')).toHaveLength(1);
    expect(extractSseEvents(win2Chunks).filter((e) => e.event === 'workbook_sync')).toHaveLength(0);
    expect(extractSseEvents(win3Chunks).filter((e) => e.event === 'workbook_sync')).toHaveLength(0);

    win1Chunks.length = 0;
    win2Chunks.length = 0;
    win3Chunks.length = 0;

    // Window 1 pushes a stale edit on Topic 1 based on rev 1 -> triggers L2 3-way merge -> rev 3!
    const win1Draft = structuredClone(baseWb);
    getActiveSheet(win1Draft).topics[topic1Id].title = '視窗 1 離線補送修改';
    const push1 = await pushWorkbookRevision(
      {
        clientId: 'win-1',
        workbook: win1Draft,
        baseRevision: 1,
        baseWorkbook: baseWb,
      },
      workbooksDir
    );

    expect(push1.merged).toBe(true);
    expect(push1.revision).toBe(3);
    expect(push1.deliveredPeers).toBe(1); // Only win-2

    const mergedSheet = getActiveSheet(push1.workbook);
    expect(mergedSheet.topics[topic1Id].title).toBe('視窗 1 離線補送修改');
    expect(mergedSheet.topics[topic2Id].title).toBe('視窗 2 先行修改');

    expect(extractSseEvents(win2Chunks).filter((e) => e.event === 'workbook_sync')).toHaveLength(1);
    expect(extractSseEvents(win1Chunks).filter((e) => e.event === 'workbook_sync')).toHaveLength(0);
    expect(extractSseEvents(win3Chunks).filter((e) => e.event === 'workbook_sync')).toHaveLength(0);
  });

  it('exposes 7+ MCP tools including jotbrink_list_open_workbooks and optional workbookId on all targeted tools', async () => {
    const resp = await handleMcpJsonRpcMessage({
      jsonrpc: '2.0',
      id: 99,
      method: 'tools/list',
    });
    const tools = (resp?.result as { tools: Array<{ name: string; inputSchema: { properties?: Record<string, unknown> } }> }).tools;
    expect(tools.length).toBeGreaterThanOrEqual(7);
    expect(JOTBRINK_MCP_TOOLS.length).toBeGreaterThanOrEqual(7);

    const names = tools.map((t) => t.name);
    expect(names).toContain('jotbrink_list_open_workbooks');

    for (const toolName of [
      'jotbrink_get_active_map',
      'jotbrink_add_branches',
      'jotbrink_add_links',
      'jotbrink_update_topic',
      'jotbrink_switch_view',
      'jotbrink_create_sheet',
    ]) {
      const tool = tools.find((t) => t.name === toolName);
      expect(tool, `missing tool ${toolName}`).toBeDefined();
      expect(tool?.inputSchema.properties).toHaveProperty('workbookId');
    }
  });
});
