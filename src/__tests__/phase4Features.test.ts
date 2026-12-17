import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { extractMarkdownFromAgentOutput } from '../../server/agentBridgeHandler';
import { handleMcpJsonRpcMessage, JOTBRINK_MCP_TOOLS } from '../../server/mcpServer';
import { readSettingsFromDisk, writeSettingsToDisk } from '../../server/settingsHandler';
import { buildAgentPrompts } from '../core/agentPrompts';
import { DEFAULT_GLOBAL_SETTINGS, mergeGlobalSettings } from '../core/linkDisplay';
import { computeSheetLayout } from '../core/layout/mindMapLayout';
import { computeVisibleWorldRect, cullLayoutForViewport } from '../core/layout/viewportCulling';
import { buildPitchSlides } from '../core/pitchSlides';
import { JOTBRINK_TEMPLATES } from '../core/templates';
import { addChildTopic, createBlankWorkbook, getActiveSheet } from '../core/treeOps';

describe('Phase 4: Standalone persistent settings file', () => {
  it('writes and reloads settings.json atomically and preserves customizations across upgrades', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jotbrink-settings-test-'));
    const filePath = path.join(tmpDir, 'settings.json');

    try {
      const saved = await writeSettingsToDisk(
        {
          videoLinkDisplayMode: 'thumbnail-only',
          webpageLinkDisplayMode: 'both',
          defaultThumbnailSize: 'lg',
          activeAgentProfileId: 'cli-dsh',
          agentProfiles: [
            {
              id: 'cli-dsh',
              name: 'DSH (My Custom Path)',
              kind: 'cli',
              command: 'C:\\tools\\dsh.exe',
              args: ['run', '{{prompt}}'],
            },
          ],
        },
        filePath
      );

      expect(saved.filePath).toBe(filePath);

      const reloaded = await readSettingsFromDisk(filePath);
      expect(reloaded.existed).toBe(true);
      expect(reloaded.settings.videoLinkDisplayMode).toBe('thumbnail-only');
      expect(reloaded.settings.webpageLinkDisplayMode).toBe('both');
      expect(reloaded.settings.defaultThumbnailSize).toBe('lg');
      expect(reloaded.settings.activeAgentProfileId).toBe('cli-dsh');

      // Custom DSH profile preserved AND new built-in profiles automatically merged
      const dsh = reloaded.settings.agentProfiles?.find((p) => p.id === 'cli-dsh');
      expect(dsh?.command).toBe('C:\\tools\\dsh.exe');
      expect(reloaded.settings.agentProfiles?.some((p) => p.id === 'cli-codex')).toBe(true);
      expect(reloaded.settings.agentProfiles?.some((p) => p.id === 'http-doubao')).toBe(true);
      expect(reloaded.settings.agentProfiles?.some((p) => p.id === 'cli-opencode')).toBe(true);
      expect(reloaded.settings.agentProfiles?.some((p) => p.id === 'cli-workbuddy')).toBe(false);
      expect(reloaded.settings.agentProfiles?.some((p) => p.id === 'cli-agy')).toBe(false);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('merges legacy partial settings cleanly with defaults', () => {
    const merged = mergeGlobalSettings({ uiMode: 'dark' });
    expect(merged.uiMode).toBe('dark');
    expect(merged.videoLinkDisplayMode).toBe('both');
    expect(merged.webpageLinkDisplayMode).toBe('title-only');
    expect((merged.agentProfiles ?? []).length).toBeGreaterThanOrEqual(8);
  });
});

describe('Phase 4: 1,200-node layout & viewport virtualization culling', () => {
  it('lays out 1,200+ nodes fast and culls offscreen nodes while keeping pinned nodes', () => {
    const wb = createBlankWorkbook('大型效能壓測圖');
    const sheet = getActiveSheet(wb);
    sheet.topics[sheet.rootTopicId].childrenIds = [];

    // 20 main branches x 60 children = 1,221 total nodes
    let deepSampleId = '';
    for (let b = 0; b < 20; b++) {
      const mainId = addChildTopic(sheet, sheet.rootTopicId, { title: `主分支 ${b + 1}` })!;
      for (let c = 0; c < 60; c++) {
        const cid = addChildTopic(sheet, mainId, { title: `子項目 ${b + 1}-${c + 1}` })!;
        if (b === 19 && c === 59) deepSampleId = cid;
      }
    }

    const t0 = performance.now();
    const layout = computeSheetLayout(sheet, {}, wb.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    const layoutMs = performance.now() - t0;

    expect(layout.nodeList.length).toBe(1221);
    expect(layoutMs).toBeLessThan(1500);

    // Zoomed-in 1280x800 viewport centered near origin (0,0)
    const visibleRect = computeVisibleWorldRect(
      { x: 640, y: 400, zoom: 1 },
      { width: 1280, height: 800 },
      240
    );
    const culled = cullLayoutForViewport(layout, visibleRect, [
      sheet.rootTopicId,
      deepSampleId,
    ]);

    expect(culled.isVirtualized).toBe(true);
    expect(culled.totalNodeCount).toBe(1221);
    expect(culled.visibleNodeCount).toBeLessThan(200);
    // Pinned far-away node and root are always preserved
    expect(culled.visibleNodes.some((n) => n.id === sheet.rootTopicId)).toBe(true);
    expect(culled.visibleNodes.some((n) => n.id === deepSampleId)).toBe(true);
  });
});

describe('Phase 4: Pitch Mode slides, Agent prompts, and MCP protocol', () => {
  it('generates structured Pitch slides (Cover, Overview, Branch Spotlights)', () => {
    const tpl = JOTBRINK_TEMPLATES.find((t) => t.id === 'project-roadmap')!;
    const wb = tpl.build();
    const sheet = getActiveSheet(wb);
    const slides = buildPitchSlides(sheet);

    expect(slides.length).toBeGreaterThanOrEqual(5);
    expect(slides[0].kind).toBe('cover');
    expect(slides[0].title).toBe('Q4 產品上線計畫');
    expect(slides[1].kind).toBe('overview');
    expect(slides[2].kind).toBe('branch');
    expect(slides[2].items.length).toBe(3);
  });

  it('builds structured Agent prompts and strips ANSI / code fences from output', () => {
    const wb = createBlankWorkbook('AI 助手測試');
    const sheet = getActiveSheet(wb);
    const mainId = sheet.topics[sheet.rootTopicId].childrenIds[0];

    const built = buildAgentPrompts({
      sheet,
      selectedTopicId: mainId,
      task: 'action-plan',
      userInput: '一週內完成',
    });
    expect(built.systemPrompt).toContain('Markdown');
    expect(built.userPrompt).toContain('一週內完成');
    expect(built.handoffText).toContain('---');

    const cleaned = extractMarkdownFromAgentOutput(
      '\u001b[32mHere is your list:\u001b[0m\n```markdown\n- 任務 A\n  - 細節 1\n```'
    );
    expect(cleaned).toBe('- 任務 A\n  - 細節 1');
  });

  it('responds properly to MCP JSON-RPC initialize, ping, notifications, and tools/list', async () => {
    const initResp = await handleMcpJsonRpcMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
    });
    expect(initResp?.result).toMatchObject({
      serverInfo: { name: 'jotbrink-mcp' },
    });

    const notifResp = await handleMcpJsonRpcMessage({
      jsonrpc: '2.0',
      method: 'notifications/initialized',
    });
    expect(notifResp).toBeNull();

    const listResp = await handleMcpJsonRpcMessage({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list',
    });
    const tools = (listResp?.result as { tools: unknown[] }).tools;
    expect(tools.length).toBe(JOTBRINK_MCP_TOOLS.length);
    expect(tools.length).toBeGreaterThanOrEqual(7);
  });
});
