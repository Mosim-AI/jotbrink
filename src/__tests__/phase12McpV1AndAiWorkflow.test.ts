import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  applyThemePaletteOnServer,
  createWorkbookOnServer,
  exportCanvasSnapshotOnServer,
  handleMcpBridgeHttp,
  resetBridgeCoordinatorForTests,
  searchWorkbookOnServer,
} from '../../server/mcpBridgeHandler';
import { handleMcpJsonRpcMessage, JOTBRINK_MCP_TOOLS } from '../../server/mcpServer';
import { buildAgentPrompts } from '../core/agentPrompts';
import { applyAtomicOpToWorkbook } from '../core/collabSync';
import {
  analyzeSheetInkAnnotations,
  buildAiAnnotationInkLayer,
  formatInkAnalysisMarkdown,
} from '../core/inkAnalysis';
import { computeSheetLayout } from '../core/layout/mindMapLayout';
import {
  addChildTopic,
  createBlankWorkbook,
  createNewSheet,
  getActiveSheet,
} from '../core/treeOps';

const tempDirsToCleanup: string[] = [];

async function makeTempConfigDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'jotbrink-phase12-'));
  tempDirsToCleanup.push(dir);
  return dir;
}

afterEach(async () => {
  resetBridgeCoordinatorForTests();
  delete process.env.JOTBRINK_CONFIG_DIR;
  delete process.env.MINDFLOW_CONFIG_DIR;
  while (tempDirsToCleanup.length > 0) {
    const dir = tempDirsToCleanup.pop()!;
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

describe('Phase 12: Spatial Ink Analysis, MCP v1.0 15-Tool Suite & Multimodal AI Organize Workflow', () => {
  it('analyzes ink enclosures and directional arrows spatially against mind map node bounds', () => {
    const wb = createBlankWorkbook('空間分析測試');
    const sheet = getActiveSheet(wb);
    const ids = sheet.topics[sheet.rootTopicId].childrenIds;
    const nodeA = ids[0];
    const nodeB = ids[1];
    sheet.topics[nodeA].title = '需求訪談';
    sheet.topics[nodeB].title = '架構設計';

    const boxLayer = buildAiAnnotationInkLayer(sheet, {
      name: '核心範圍',
      shape: 'rect',
      topicIds: [nodeA, nodeB],
      color: '#EF4444',
    });
    const arrowLayer = buildAiAnnotationInkLayer(sheet, {
      name: '流程指向',
      shape: 'arrow',
      fromTopicId: nodeA,
      toTopicId: nodeB,
      color: '#2563EB',
    });

    expect(boxLayer).not.toBeNull();
    expect(arrowLayer).not.toBeNull();
    sheet.inkLayers = [boxLayer!, arrowLayer!];

    const layout = computeSheetLayout(sheet);
    const report = analyzeSheetInkAnnotations(sheet, layout);
    expect(report.totalLayers).toBe(2);
    expect(report.visibleLayers).toBe(2);
    expect(report.totalStrokes).toBe(2);

    const boxSummary = report.layers[0];
    expect(boxSummary.enclosures.length).toBe(1);
    expect(boxSummary.enclosures[0].topics.map((t) => t.id)).toEqual(
      expect.arrayContaining([nodeA, nodeB])
    );

    const arrowSummary = report.layers[1];
    expect(arrowSummary.arrows.length).toBe(1);
    expect(arrowSummary.arrows[0].from.id).toBe(nodeA);
    expect(arrowSummary.arrows[0].to.id).toBe(nodeB);

    const md = formatInkAnalysisMarkdown(report);
    expect(md).toContain('核心範圍');
    expect(md).toContain('需求訪談');
    expect(md).toContain('架構設計');
    expect(md).toContain('→');
  });

  it('executes all expanded L2 atomic ops (batch update, organize, labels, annotations, ink layers, logic view)', () => {
    let wb = createBlankWorkbook('原子操作全測試');
    const s1 = getActiveSheet(wb);
    const [c1, c2, c3] = s1.topics[s1.rootTopicId].childrenIds;
    const s2 = createNewSheet('第二畫布');
    const s2Child = addChildTopic(s2, s2.rootTopicId, { title: '跨頁節點' })!;
    s2.topics[s2Child].labels = ['fee'];
    wb.sheets.push(s2);

    // 1. Batch update_topic with markers, style, callout, labels, logicSide
    let res = applyAtomicOpToWorkbook(wb, {
      type: 'update_topic',
      payload: {
        topicIds: [c1, c2],
        taskStatus: 'todo',
        addLabels: ['fee', 'core'],
        addMarkers: ['priority-1', 'star'],
        style: { bgColor: '#FEF3C7', bold: true, shape: 'pill' },
        callout: { text: '重點確認' },
        logicSide: 'left',
      },
    });
    expect(res.changed).toBe(true);
    wb = res.workbook;
    expect(getActiveSheet(wb).topics[c1].labels).toEqual(['fee', 'core']);
    expect(getActiveSheet(wb).topics[c2].markers).toEqual(['priority-1', 'star']);
    expect(getActiveSheet(wb).topics[c1].style?.shape).toBe('pill');
    expect(getActiveSheet(wb).topics[c1].callout?.text).toBe('重點確認');
    expect(getActiveSheet(wb).topics[c1].logicSide).toBe('left');

    // 2. switch_view with logic-left, curve, handDrawn
    res = applyAtomicOpToWorkbook(wb, {
      type: 'switch_view',
      payload: {
        structure: 'logic-left',
        logicLineStyle: 'curve',
        handDrawn: true,
      },
    });
    wb = res.workbook;
    expect(getActiveSheet(wb).structure).toBe('logic-left');
    expect(getActiveSheet(wb).logicLineStyle).toBe('curve');
    expect(getActiveSheet(wb).handDrawn).toBe(true);

    // 3. manage_labels workbook-wide rename (#fee -> #free across both sheets)
    res = applyAtomicOpToWorkbook(wb, {
      type: 'manage_labels',
      payload: { action: 'rename', oldLabel: '#fee', newLabel: 'free' },
    });
    expect(res.changed).toBe(true);
    expect(res.meta?.updatedTopics).toBe(3);
    wb = res.workbook;
    expect(wb.sheets[0].topics[c1].labels).toEqual(['free', 'core']);
    expect(wb.sheets[1].topics[s2Child].labels).toEqual(['free']);

    // 4. manage_annotations (relationship + boundary + summary)
    res = applyAtomicOpToWorkbook(wb, {
      type: 'manage_annotations',
      payload: {
        kind: 'relationship',
        action: 'add',
        sourceTopicId: c1,
        targetTopicId: c2,
        title: '依賴',
        arrowMode: 'both',
      },
    });
    wb = res.workbook;
    expect(getActiveSheet(wb).relationships?.length).toBe(1);
    expect(getActiveSheet(wb).relationships?.[0].arrowMode).toBe('both');

    res = applyAtomicOpToWorkbook(wb, {
      type: 'manage_annotations',
      payload: { kind: 'boundary', action: 'add', topicId: c1, title: '核心區' },
    });
    wb = res.workbook;
    expect(getActiveSheet(wb).boundaries?.length).toBe(1);

    res = applyAtomicOpToWorkbook(wb, {
      type: 'manage_annotations',
      payload: { kind: 'summary', action: 'add', parentTopicId: s1.rootTopicId, title: '總結' },
    });
    wb = res.workbook;
    expect(getActiveSheet(wb).summaries?.length).toBe(1);

    // 5. organize_topics: move c3 under c1, add_floating, delete
    res = applyAtomicOpToWorkbook(wb, {
      type: 'organize_topics',
      payload: { action: 'move', topicId: c3, targetTopicId: c1, placement: 'child' },
    });
    wb = res.workbook;
    expect(getActiveSheet(wb).topics[c1].childrenIds).toContain(c3);

    res = applyAtomicOpToWorkbook(wb, {
      type: 'organize_topics',
      payload: {
        action: 'add_floating',
        title: '獨立備忘',
        x: 420,
        y: 220,
        markdown: '- 子備忘 1\n- 子備忘 2',
      },
    });
    wb = res.workbook;
    expect(getActiveSheet(wb).floatingTopics?.length).toBe(1);
    const floatingId = res.meta?.topicId as string;
    expect(getActiveSheet(wb).topics[floatingId].childrenIds.length).toBe(2);

    res = applyAtomicOpToWorkbook(wb, {
      type: 'organize_topics',
      payload: { action: 'delete', topicId: floatingId },
    });
    wb = res.workbook;
    expect(getActiveSheet(wb).topics[floatingId]).toBeUndefined();

    // 6. manage_ink_layers: add AI annotation layer, rename, lock, hide, clear_all
    res = applyAtomicOpToWorkbook(wb, {
      type: 'manage_ink_layers',
      payload: {
        action: 'add_annotation_layer',
        name: 'AI 紅框',
        shape: 'rect',
        topicIds: [c1, c2],
      },
    });
    wb = res.workbook;
    const layerId = res.meta?.layerId as string;
    expect(getActiveSheet(wb).inkLayers?.length).toBe(1);

    res = applyAtomicOpToWorkbook(wb, {
      type: 'manage_ink_layers',
      payload: { action: 'set_lock', layerId, locked: true },
    });
    wb = res.workbook;
    expect(getActiveSheet(wb).inkLayers?.[0].locked).toBe(true);

    res = applyAtomicOpToWorkbook(wb, {
      type: 'manage_ink_layers',
      payload: { action: 'clear_all' },
    });
    wb = res.workbook;
    expect(getActiveSheet(wb).inkLayers?.length).toBe(0);
  });

  it('supports server-side workbook creation, cross-sheet search, snapshot export, and palette theming', async () => {
    const tmpDir = await makeTempConfigDir();
    const workbooksDir = path.join(tmpDir, 'workbooks');
    const exportsDir = path.join(tmpDir, 'exports');
    const settingsFilePath = path.join(tmpDir, 'settings.json');
    const historyDir = path.join(tmpDir, 'history');

    const created = await createWorkbookOnServer(
      {
        name: 'AI 整理新檔',
        structure: 'logic-right',
        markdown: '# AI 整理成果\n- [ ] 完成 MCP 升級 #MCP\n  - 15 支全功能工具\n- 視覺塗鴉整理 #AI',
      },
      { workbooksDir }
    );
    expect(created.ok).toBe(true);
    expect(created.topicCount).toBe(4);
    expect(getActiveSheet(created.workbook).topics[created.rootTopicId].title).toBe('AI 整理成果');

    const searchRes = await searchWorkbookOnServer(
      { workbookId: created.workbookId, preset: 'task-todo', tagFilter: '#MCP' },
      { workbooksDir }
    );
    expect(searchRes.totalMatches).toBe(1);
    expect(searchRes.matches[0].title).toContain('完成 MCP 升級');

    const snap = await exportCanvasSnapshotOnServer(
      { workbookId: created.workbookId, includeSvg: true, saveToDisk: true },
      { workbooksDir, exportsDir, settingsFilePath }
    );
    expect(snap.ok).toBe(true);
    expect(snap.svgContent).toContain('<svg');
    expect(snap.svgPath).toBeTruthy();
    const savedSvgStat = await fs.stat(snap.svgPath!);
    expect(savedSvgStat.size).toBeGreaterThan(200);

    const themeRes = await applyThemePaletteOnServer(
      {
        workbookId: created.workbookId,
        name: 'MCP 海洋主題',
        palette: ['#023E8A', '#0077B6', '#0096C7', '#F48C06'],
        isDark: false,
      },
      { workbooksDir, historyDir, settingsFilePath }
    );
    expect(themeRes.ok).toBe(true);
    expect(themeRes.theme?.isCustom).toBe(true);
    expect(themeRes.appliedToWorkbookId).toBe(created.workbookId);
  });

  it('exposes MCP v1.0 (15 tools) over JSON-RPC and completes end-to-end HTTP bridge tool calls', async () => {
    const tmpDir = await makeTempConfigDir();
    process.env.JOTBRINK_CONFIG_DIR = tmpDir;

    const initResp = await handleMcpJsonRpcMessage({ jsonrpc: '2.0', id: 1, method: 'initialize' });
    expect((initResp?.result as { serverInfo?: { version?: string } })?.serverInfo?.version).toMatch(
      /^\d+\.\d+\.\d+\+/
    );

    const listResp = await handleMcpJsonRpcMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const tools = (listResp?.result as { tools: typeof JOTBRINK_MCP_TOOLS }).tools;
    expect(tools.length).toBe(15);
    expect(tools.map((t) => t.name)).toEqual(
      expect.arrayContaining([
        'jotbrink_create_workbook',
        'jotbrink_search_workbook',
        'jotbrink_organize_topics',
        'jotbrink_manage_labels',
        'jotbrink_manage_annotations',
        'jotbrink_export_canvas_snapshot',
        'jotbrink_manage_ink_layers',
        'jotbrink_apply_theme_palette',
      ])
    );

    // Start ephemeral local HTTP bridge server for true end-to-end JSON-RPC verification
    const server = http.createServer((req, res) => {
      void handleMcpBridgeHttp(req, res).then((handled) => {
        if (!handled) {
          res.statusCode = 404;
          res.end('Not found');
        }
      });
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // 1. Create new workbook via MCP tool
      const createCall = await handleMcpJsonRpcMessage(
        {
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: {
            name: 'jotbrink_create_workbook',
            arguments: {
              name: 'MCP 端對端測試檔',
              markdown: '# 端對端\n- 任務甲 #fee\n- 任務乙 #fee',
            },
          },
        },
        baseUrl
      );
      const createText = (createCall?.result as { content: Array<{ text: string }> }).content[0].text;
      const createData = JSON.parse(createText) as { ok: boolean; workbookId: string };
      expect(createData.ok).toBe(true);

      // 2. Rename #fee -> #free via jotbrink_manage_labels
      const renameCall = await handleMcpJsonRpcMessage(
        {
          jsonrpc: '2.0',
          id: 4,
          method: 'tools/call',
          params: {
            name: 'jotbrink_manage_labels',
            arguments: {
              workbookId: createData.workbookId,
              action: 'rename',
              oldLabel: 'fee',
              newLabel: 'free',
            },
          },
        },
        baseUrl
      );
      const renameJson = JSON.parse(
        (renameCall?.result as { content: Array<{ text: string }> }).content[0].text
      ) as { ok: boolean; meta?: { updatedTopics?: number } };
      expect(renameJson.ok).toBe(true);
      expect(renameJson.meta?.updatedTopics).toBe(2);

      // 3. Read detailed map state via jotbrink_get_active_map (includeDetails=true)
      const stateCall = await handleMcpJsonRpcMessage(
        {
          jsonrpc: '2.0',
          id: 5,
          method: 'tools/call',
          params: {
            name: 'jotbrink_get_active_map',
            arguments: { workbookId: createData.workbookId, includeDetails: true },
          },
        },
        baseUrl
      );
      const stateJson = JSON.parse(
        (stateCall?.result as { content: Array<{ text: string }> }).content[0].text
      ) as { available: boolean; snapshot: { labelStats?: Array<{ label: string; totalCount: number }> } };
      expect(stateJson.available).toBe(true);
      expect(stateJson.snapshot.labelStats?.[0]).toMatchObject({ label: 'free', totalCount: 2 });

      // 4. Export canvas snapshot via jotbrink_export_canvas_snapshot
      const snapCall = await handleMcpJsonRpcMessage(
        {
          jsonrpc: '2.0',
          id: 6,
          method: 'tools/call',
          params: {
            name: 'jotbrink_export_canvas_snapshot',
            arguments: { workbookId: createData.workbookId, saveToDisk: true },
          },
        },
        baseUrl
      );
      const snapJson = JSON.parse(
        (snapCall?.result as { content: Array<{ text: string }> }).content[0].text
      ) as { ok: boolean; markdown: string; svgPath: string };
      expect(snapJson.ok).toBe(true);
      expect(snapJson.markdown).toContain('任務甲');
      expect(snapJson.svgPath).toContain('.svg');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('builds multimodal organize-to-new-file prompt including full outline, ink spatial summary, and snapshot path', () => {
    const wb = createBlankWorkbook('腦暴原稿');
    const sheet = getActiveSheet(wb);
    const prompts = buildAgentPrompts({
      sheet,
      selectedTopicId: sheet.rootTopicId,
      task: 'organize-to-new-file',
      userInput: '請聚焦在 Q3 關鍵交付項目',
      inkAnalysisMarkdown: '- 圖層「紅圈」：圈選涵蓋「主要主題 1」',
      snapshotImagePath: 'C:\\Users\\dev\\.jotbrink\\exports\\canvas_demo.png',
    });

    expect(prompts.systemPrompt).toContain('手繪紅圈');
    expect(prompts.userPrompt).toContain('紅圈');
    expect(prompts.userPrompt).toContain('canvas_demo.png');
    expect(prompts.userPrompt).toContain('請聚焦在 Q3 關鍵交付項目');
  });

  it('supports M3 create_sheet title/H1 rules, enriched meta, and optional activate flag', () => {
    const wb = createBlankWorkbook('M3 測試');
    const initialSheetId = wb.activeSheetId;

    // Case 1: explicit title + Markdown H1 -> title is root, H1 becomes child, auto-activates by default
    const res1 = applyAtomicOpToWorkbook(wb, {
      type: 'create_sheet',
      payload: {
        title: '指定畫布標題',
        markdown: '# 第一章\n- 小節 A\n- 小節 B',
      },
    });
    expect(res1.changed).toBe(true);
    expect(res1.meta).toMatchObject({
      rootTopicTitle: '指定畫布標題',
      topLevelCount: 1,
      activated: true,
    });
    expect(res1.workbook.activeSheetId).toBe(res1.meta?.sheetId);
    const sheet1 = res1.workbook.sheets.find((s) => s.id === res1.meta?.sheetId)!;
    expect(sheet1.title).toBe('指定畫布標題');
    const root1 = sheet1.topics[sheet1.rootTopicId];
    expect(root1.title).toBe('指定畫布標題');
    expect(sheet1.topics[root1.childrenIds[0]].title).toBe('第一章');

    // Case 2: omitted title + single H1 -> H1 absorbed as sheet & root title, children directly under root
    const res2 = applyAtomicOpToWorkbook(wb, {
      type: 'create_sheet',
      payload: {
        markdown: '# 吸收的根標題\n- 分支 1\n- 分支 2',
        activate: false,
      },
    });
    expect(res2.changed).toBe(true);
    expect(res2.meta).toMatchObject({
      rootTopicTitle: '吸收的根標題',
      topLevelCount: 2,
      activated: false,
    });
    expect(res2.workbook.activeSheetId).toBe(initialSheetId);
    const sheet2 = res2.workbook.sheets.find((s) => s.id === res2.meta?.sheetId)!;
    expect(sheet2.title).toBe('吸收的根標題');
    const root2 = sheet2.topics[sheet2.rootTopicId];
    expect(root2.title).toBe('吸收的根標題');
    expect(root2.childrenIds.map((cid) => sheet2.topics[cid].title)).toEqual(['分支 1', '分支 2']);
  });

  it('supports M4 protocol version negotiation, tool titles/annotations, and M5 instructions + structured unreachable error', async () => {
    // M4: negotiate 2025-06-18, 2024-11-05, and fallback to latest for unknown version
    const initLatest = await handleMcpJsonRpcMessage({
      jsonrpc: '2.0',
      id: 10,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18' },
    });
    const latestRes = initLatest?.result as { protocolVersion: string; instructions: string };
    expect(latestRes.protocolVersion).toBe('2025-06-18');
    expect(latestRes.instructions).toContain('4173');

    const initLegacy = await handleMcpJsonRpcMessage({
      jsonrpc: '2.0',
      id: 11,
      method: 'initialize',
      params: { protocolVersion: '2024-11-05' },
    });
    expect((initLegacy?.result as { protocolVersion: string }).protocolVersion).toBe('2024-11-05');

    const initUnknown = await handleMcpJsonRpcMessage({
      jsonrpc: '2.0',
      id: 12,
      method: 'initialize',
      params: { protocolVersion: '2099-01-01' },
    });
    expect((initUnknown?.result as { protocolVersion: string }).protocolVersion).toBe('2025-06-18');

    // M4: all 15 tools expose title + annotations with accurate readOnlyHint / destructiveHint
    const listResp = await handleMcpJsonRpcMessage({
      jsonrpc: '2.0',
      id: 13,
      method: 'tools/list',
    });
    const tools = (
      listResp?.result as {
        tools: Array<{
          name: string;
          title?: string;
          annotations?: {
            readOnlyHint?: boolean;
            destructiveHint?: boolean;
            idempotentHint?: boolean;
            openWorldHint?: boolean;
          };
        }>;
      }
    ).tools;
    expect(tools).toHaveLength(15);
    for (const tool of tools) {
      expect(typeof tool.title).toBe('string');
      expect((tool.title ?? '').length).toBeGreaterThan(0);
      expect(tool.annotations).toBeDefined();
      expect(typeof tool.annotations?.readOnlyHint).toBe('boolean');
      expect(typeof tool.annotations?.destructiveHint).toBe('boolean');
    }
    const readTool = tools.find((t) => t.name === 'jotbrink_get_active_map');
    expect(readTool?.annotations?.readOnlyHint).toBe(true);
    expect(readTool?.annotations?.destructiveHint).toBe(false);
    const deleteCapableTool = tools.find((t) => t.name === 'jotbrink_organize_topics');
    expect(deleteCapableTool?.annotations?.destructiveHint).toBe(true);

    // M5: structured APP_UNREACHABLE JSON error when Jotbrink service is not reachable
    const unreachableResp = await handleMcpJsonRpcMessage(
      {
        jsonrpc: '2.0',
        id: 14,
        method: 'tools/call',
        params: {
          name: 'jotbrink_list_open_workbooks',
          arguments: {},
        },
      },
      'http://127.0.0.1:1'
    );
    const errResult = unreachableResp?.result as {
      isError?: boolean;
      content: Array<{ type: string; text: string }>;
    };
    expect(errResult.isError).toBe(true);
    const errJson = JSON.parse(errResult.content[0].text) as {
      ok: boolean;
      code: string;
      url: string;
      triedUrls: string[];
      hint: string;
      message: string;
    };
    expect(errJson.ok).toBe(false);
    expect(errJson.code).toBe('APP_UNREACHABLE');
    expect(errJson.url).toBe('http://127.0.0.1:1');
    expect(errJson.triedUrls).toEqual(['http://127.0.0.1:1']);
    expect(errJson.hint).toBe('npm start / Jotbrink.vbs');
    expect(errJson.message.length).toBeGreaterThan(0);
  });
});
