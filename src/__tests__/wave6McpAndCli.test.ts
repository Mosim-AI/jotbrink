import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  applyThemePaletteOnServer,
  createWorkbookOnServer,
  executeAuthoritativeAgentCommand,
  exportCanvasSnapshotOnServer,
  getBridgeHealthStatus,
  getMcpBundleStatus,
  handleMcpBridgeHttp,
  registerClientSession,
  removeClientSession,
  resetBridgeCoordinatorForTests,
} from '../../server/mcpBridgeHandler';
import {
  getJotbrinkMcpTools,
  handleMcpJsonRpcMessage,
  MCP_SERVER_VERSION,
} from '../../server/mcpServer';
import { readSettingsFromDisk } from '../../server/settingsHandler';
import {
  AGENT_CLI_REGISTRY,
  findCliRegistryEntry,
} from '../core/agentRegistry';
import { APP_VERSION } from '../core/appVersion';
import { DEFAULT_AGENT_PROFILES } from '../core/linkDisplay';

// 1x1 transparent PNG base64
const TINY_PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const TINY_PNG_DATA_URL = `data:image/png;base64,${TINY_PNG_B64}`;

describe('Wave 6 — Work Package 13 (MCP1–MCP8) & Work Package 14 (CLI1–CLI3)', () => {
  let tmpRoot = '';
  let workbooksDir = '';
  let exportsDir = '';
  let historyDir = '';
  let settingsFilePath = '';

  beforeEach(async () => {
    resetBridgeCoordinatorForTests();
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'jotbrink-wave6-'));
    workbooksDir = path.join(tmpRoot, 'workbooks');
    exportsDir = path.join(tmpRoot, 'exports');
    historyDir = path.join(tmpRoot, 'history');
    settingsFilePath = path.join(tmpRoot, 'settings.json');
  });

  afterEach(async () => {
    resetBridgeCoordinatorForTests();
    if (tmpRoot) {
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });

  it('MCP1 & MCP2: reports no_browser_client, renders live PNG via SSE, rejects stale cache on revision bump, and handles render_timeout', async () => {
    const created = await createWorkbookOnServer(
      { name: 'Wave6 Snapshot Test', markdown: '# Root\n- Branch A\n- Branch B' },
      { workbooksDir }
    );
    const wbId = created.workbookId;
    const sheetId = created.activeSheetId;

    // 1. No browser client -> pngUnavailable: 'no_browser_client'
    const noClientSnap = await exportCanvasSnapshotOnServer(
      { workbookId: wbId, sheetId, saveToDisk: false },
      { workbooksDir, exportsDir, settingsFilePath, previewTimeoutMs: 300 }
    );
    expect(noClientSnap.ok).toBe(true);
    expect(noClientSnap.pngBase64).toBeNull();
    expect(noClientSnap.pngPath).toBeNull();
    expect(noClientSnap.pngUnavailable).toBe('no_browser_client');
    expect(noClientSnap.hint).toBeTruthy();

    // 2. Connected browser client responds to render_preview_request via /api/bridge/canvas-preview
    const server = http.createServer((req, res) => {
      void handleMcpBridgeHttp(req, res).then((handled) => {
        if (!handled) {
          res.statusCode = 404;
          res.end();
        }
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const sseEvents: Array<{ event: string; data: Record<string, unknown> }> = [];
      const session = registerClientSession({
        clientId: 'client-live-render',
        activeWorkbookId: wbId,
        openWorkbookIds: [wbId],
        write: (chunk) => {
          const evMatch = chunk.match(/^event:\s*(.+)$/m);
          const dataMatch = chunk.match(/^data:\s*(.+)$/m);
          if (evMatch && dataMatch) {
            const evName = evMatch[1].trim();
            const parsed = JSON.parse(dataMatch[1]) as Record<string, unknown>;
            sseEvents.push({ event: evName, data: parsed });
            if (evName === 'render_preview_request') {
              void fetch(`${baseUrl}/api/bridge/canvas-preview`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Origin: baseUrl },
                body: JSON.stringify({
                  requestId: parsed.requestId,
                  workbookId: parsed.workbookId,
                  sheetId: parsed.sheetId,
                  revision: parsed.revision,
                  pngDataUrl: TINY_PNG_DATA_URL,
                }),
              });
            }
          }
        },
      });

      const liveSnap = await exportCanvasSnapshotOnServer(
        { workbookId: wbId, sheetId, saveToDisk: true },
        { workbooksDir, exportsDir, settingsFilePath, previewTimeoutMs: 2000 }
      );
      expect(liveSnap.ok).toBe(true);
      expect(liveSnap.pngBase64).toBe(TINY_PNG_B64);
      expect(liveSnap.pngPath).toBeTruthy();
      expect(liveSnap.previewRevision).toBe(1);
      expect(liveSnap.pngUnavailable).toBeUndefined();
      expect(sseEvents.some((e) => e.event === 'render_preview_request')).toBe(true);

      // Health endpoint should expose preview metadata without raw base64
      const health = getBridgeHealthStatus();
      expect(health.previews.length).toBe(1);
      expect(health.previews[0].workbookId).toBe(wbId);
      expect(health.previews[0].revision).toBe(1);
      expect(health.previews[0].bytes).toBeGreaterThan(0);
      expect(JSON.stringify(health)).not.toContain(TINY_PNG_B64);

      // 3. Mutate workbook -> revision becomes 2; disconnect client -> stale_preview (must NOT return old PNG!)
      await executeAuthoritativeAgentCommand(
        {
          type: 'add_markdown_branches',
          workbookId: wbId,
          payload: { markdown: '- Branch C' },
        },
        { workbooksDir, historyDir }
      );
      removeClientSession('client-live-render', session);

      const staleSnap = await exportCanvasSnapshotOnServer(
        { workbookId: wbId, sheetId, saveToDisk: false },
        { workbooksDir, exportsDir, settingsFilePath, previewTimeoutMs: 300 }
      );
      expect(staleSnap.ok).toBe(true);
      expect(staleSnap.pngBase64).toBeNull();
      expect(staleSnap.pngUnavailable).toBe('stale_preview');
      expect(staleSnap.previewRevision).toBe(1);
      expect(staleSnap.revision).toBe(2);

      // 4. Reconnect a silent client that never posts back -> render_timeout
      registerClientSession({
        clientId: 'client-silent',
        activeWorkbookId: wbId,
        openWorkbookIds: [wbId],
        write: () => {
          // intentionally ignore render_preview_request
        },
      });
      const timeoutSnap = await exportCanvasSnapshotOnServer(
        { workbookId: wbId, sheetId, saveToDisk: false },
        { workbooksDir, exportsDir, settingsFilePath, previewTimeoutMs: 250 }
      );
      expect(timeoutSnap.ok).toBe(true);
      expect(timeoutSnap.pngBase64).toBeNull();
      expect(timeoutSnap.pngUnavailable).toBe('render_timeout');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('MCP4: buildSnapshotFromWorkbook returns collapsed boolean and structured callout alongside calloutText', async () => {
    const created = await createWorkbookOnServer(
      { name: 'Wave6 Readback Test', markdown: '# Root\n- Child A\n  - Grandchild' },
      { workbooksDir }
    );
    const childId = created.workbook.sheets[0].topics[created.rootTopicId].childrenIds[0];

    await executeAuthoritativeAgentCommand(
      {
        type: 'update_topic',
        workbookId: created.workbookId,
        payload: {
          topicId: childId,
          collapsed: true,
          callout: { text: 'Important note', bgColor: '#FEF3C7', textColor: '#92400E' },
        },
      },
      { workbooksDir, historyDir }
    );

    const server = http.createServer((req, res) => {
      void handleMcpBridgeHttp(req, res).then((handled) => {
        if (!handled) {
          res.statusCode = 404;
          res.end();
        }
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;

    try {
      const stateRes = await fetch(
        `http://127.0.0.1:${port}/api/bridge/state?workbookId=${encodeURIComponent(created.workbookId)}`
      );
      const stateJson = (await stateRes.json()) as {
        available: boolean;
        snapshot: {
          topics: Array<{
            id: string;
            collapsed?: boolean;
            calloutText?: string;
            callout?: { text: string; bgColor?: string; textColor?: string };
          }>;
        };
      };
      expect(stateJson.available).toBe(true);
      const childSnap = stateJson.snapshot.topics.find((t) => t.id === childId);
      expect(childSnap?.collapsed).toBe(true);
      expect(childSnap?.calloutText).toBe('Important note');
      expect(childSnap?.callout).toEqual({
        text: 'Important note',
        bgColor: '#FEF3C7',
        textColor: '#92400E',
      });
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('MCP5: createWorkbookOnServer includes commandId/revision & openInUi=false semantics; applyThemePaletteOnServer fails cleanly on missing workbook and returns unified receipt on success', async () => {
    // Register a connected client to verify openInUi=false sets deliveredClients=0 while notifiedClients=1
    registerClientSession({
      clientId: 'client-tab-1',
      write: () => {},
    });

    const bgCreated = await createWorkbookOnServer(
      { name: 'Background Book', openInUi: false },
      { workbooksDir }
    );
    expect(bgCreated.ok).toBe(true);
    expect(bgCreated.commandId).toMatch(/^cmd_/);
    expect(bgCreated.revision).toBe(1);
    expect(bgCreated.openInUi).toBe(false);
    expect(bgCreated.deliveredClients).toBe(0);
    expect(bgCreated.notifiedClients).toBe(1);
    expect(bgCreated.warning).toBeUndefined();

    // apply_theme_palette on non-existent workbook -> ok: false, does NOT pollute settings.json
    const missingRes = await applyThemePaletteOnServer(
      {
        workbookId: 'wb_does_not_exist',
        name: 'Should Not Be Saved',
        palette: ['#264653', '#2A9D8F', '#E9C46A'],
      },
      { workbooksDir, historyDir, settingsFilePath }
    );
    expect(missingRes.ok).toBe(false);
    expect(missingRes.appliedOnServer).toBe(false);
    expect(missingRes.error).toContain('not found');
    const settingsAfterFail = await readSettingsFromDisk(settingsFilePath);
    expect(settingsAfterFail.settings.customThemes ?? []).toHaveLength(0);

    // apply_theme_palette on valid workbook -> unified receipt
    const okRes = await applyThemePaletteOnServer(
      {
        workbookId: bgCreated.workbookId,
        name: 'Ocean Breeze',
        palette: ['#264653', '#2A9D8F', '#E9C46A'],
      },
      { workbooksDir, historyDir, settingsFilePath }
    );
    expect(okRes.ok).toBe(true);
    expect(okRes.commandId).toMatch(/^cmd_/);
    expect(okRes.revision).toBe(2);
    expect(okRes.appliedOnServer).toBe(true);
    expect(okRes.targetWorkbookId).toBe(bgCreated.workbookId);
    expect(okRes.appliedToWorkbookId).toBe(bgCreated.workbookId);
    expect(okRes.theme?.name).toBe('Ocean Breeze');
  });

  it('MCP3, MCP7, MCP8: serverInfo.version has build tag, all 15 tools expose outputSchema, health exposes bundle/version/exportsDir, and tools/call returns structuredContent', async () => {
    const initResp = await handleMcpJsonRpcMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18' },
    });
    const initResult = initResp?.result as { serverInfo: { name: string; version: string } };
    expect(initResult.serverInfo.name).toBe('jotbrink-mcp');
    expect(initResult.serverInfo.version).toBe(MCP_SERVER_VERSION);
    expect(initResult.serverInfo.version).toBe(`${APP_VERSION}+source`);

    const tools = getJotbrinkMcpTools('en');
    expect(tools).toHaveLength(15);
    for (const tool of tools) {
      expect(tool.outputSchema).toEqual({
        type: 'object',
        additionalProperties: true,
      });
    }

    const bundle = getMcpBundleStatus();
    expect(typeof bundle.ready).toBe('boolean');
    expect(typeof bundle.stale).toBe('boolean');

    const health = getBridgeHealthStatus();
    expect(health.version).toBe(APP_VERSION);
    expect(health.exportsDir).toBeTruthy();
    expect(health.bundle).toBeDefined();

    // Verify structuredContent on tools/call via unreachable port (APP_UNREACHABLE)
    const errCall = await handleMcpJsonRpcMessage(
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'jotbrink_list_open_workbooks', arguments: {} },
      },
      'http://127.0.0.1:1'
    );
    const errResult = errCall?.result as {
      isError?: boolean;
      content: Array<{ type: string; text?: string }>;
      structuredContent?: Record<string, unknown>;
    };
    expect(errResult.isError).toBe(true);
    expect(errResult.structuredContent?.code).toBe('APP_UNREACHABLE');
    expect(errResult.content[0]?.type).toBe('text');
  });

  it('CLI1–CLI3: removes cli-workbuddy & cli-agy, upgrades cli-opencode & cli-dsh defaults and detection', () => {
    expect(AGENT_CLI_REGISTRY.some((e) => e.profileId === 'cli-workbuddy')).toBe(false);
    expect(AGENT_CLI_REGISTRY.some((e) => e.profileId === 'cli-agy')).toBe(false);
    expect(DEFAULT_AGENT_PROFILES.some((p) => p.id === 'cli-workbuddy')).toBe(false);
    expect(DEFAULT_AGENT_PROFILES.some((p) => p.id === 'cli-agy')).toBe(false);

    const opencode = findCliRegistryEntry('opencode-cli.exe');
    expect(opencode?.profileId).toBe('cli-opencode');
    expect(opencode?.candidateCommands).toContain('opencode-cli');
    expect(opencode?.args).toEqual(['run', '--archived', '{{prompt}}']);

    const opencodeDefault = DEFAULT_AGENT_PROFILES.find((p) => p.id === 'cli-opencode');
    expect(opencodeDefault?.args).toEqual(['run', '--archived', '{{prompt}}']);

    const dsh = findCliRegistryEntry('dsh.cmd');
    expect(dsh?.profileId).toBe('cli-dsh');
    expect(dsh?.args).toEqual(['--profile', 'headless', '-']);
    expect(dsh?.passPromptViaStdin).toBe(true);

    const dshDefault = DEFAULT_AGENT_PROFILES.find((p) => p.id === 'cli-dsh');
    expect(dshDefault?.args).toEqual(['--profile', 'headless', '-']);
    expect(dshDefault?.passPromptViaStdin).toBe(true);
  });
});
