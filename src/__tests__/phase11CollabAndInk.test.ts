import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import {
  attachRealtimeCollabServer,
  broadcastAgentActivityPulse,
  getCollabNetworkInfo,
  resetRealtimeCollabHubForTests,
} from '../../server/realtimeCollabHub';
import { mergeWorkbooksThreeWay } from '../core/collabSync';
import {
  buildSmoothStrokeSvgPath,
  isPointNearStroke,
  simplifyStrokePoints,
} from '../core/inkStrokes';
import { computeSheetLayout } from '../core/layout/mindMapLayout';
import { DEFAULT_GLOBAL_SETTINGS, mergeGlobalSettings } from '../core/linkDisplay';
import { getThemeById } from '../core/themes';
import { createBlankWorkbook, getActiveSheet } from '../core/treeOps';
import type { StrokeItem } from '../core/types';
import { generateSvgString } from '../io/exportSvg';
import { resolveLocalCollabIdentity, usePresenceStore } from '../store/usePresenceStore';
import { useWorkbookStore } from '../store/useWorkbookStore';

function waitForWsMessage(
  ws: WebSocket,
  predicate: (msg: Record<string, unknown>) => boolean,
  timeoutMs = 2500
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off('message', onMsg);
      reject(new Error('Timed out waiting for WebSocket message'));
    }, timeoutMs);

    const onMsg = (raw: WebSocket.RawData) => {
      try {
        const parsed = JSON.parse(raw.toString()) as Record<string, unknown>;
        if (predicate(parsed)) {
          clearTimeout(timer);
          ws.off('message', onMsg);
          resolve(parsed);
        }
      } catch {
        // ignore
      }
    };
    ws.on('message', onMsg);
  });
}

describe('Phase 11: World-space freehand ink strokes math, Undo/Redo, 3-way merge & SVG export', () => {
  it('simplifies stroke points, builds smooth quadratic SVG splines, and hit-tests eraser accurately', () => {
    const raw = [
      { x: 0, y: 0 },
      { x: 0.4, y: 0.3 }, // too close, should simplify out
      { x: 10, y: 10 },
      { x: 24, y: 18 },
      { x: 40, y: 20 },
    ];
    const simplified = simplifyStrokePoints(raw, 2.5);
    expect(simplified.length).toBe(4);
    expect(simplified[0]).toEqual({ x: 0, y: 0 });
    expect(simplified[simplified.length - 1]).toEqual({ x: 40, y: 20 });

    const svgPath = buildSmoothStrokeSvgPath(simplified);
    expect(svgPath.startsWith('M 0.0 0.0')).toBe(true);
    expect(svgPath).toContain('Q ');

    const singleDotPath = buildSmoothStrokeSvgPath([{ x: 15, y: 25 }]);
    expect(singleDotPath).toContain('M 15.0 25.0');

    const stroke: StrokeItem = {
      id: 's1',
      tool: 'pen',
      color: '#EF4444',
      width: 4.5,
      opacity: 0.92,
      points: simplified,
      createdAt: Date.now(),
    };
    expect(isPointNearStroke(12, 11, stroke, 8)).toBe(true);
    expect(isPointNearStroke(120, 200, stroke, 8)).toBe(false);
  });

  it('commits, erases, clears strokes with Undo/Redo, merges concurrent strokes losslessly, and exports to SVG', () => {
    const wb = createBlankWorkbook('塗鴉測試');
    useWorkbookStore.setState({ workbook: wb, past: [], future: [] });

    const strokeA: StrokeItem = {
      id: 'strk_a',
      tool: 'pen',
      color: '#EF4444',
      width: 4.5,
      opacity: 0.92,
      points: [
        { x: 50, y: 40 },
        { x: 140, y: 90 },
        { x: 260, y: 70 },
      ],
      authorName: '夥伴 A',
      createdAt: 1000,
    };
    const strokeB: StrokeItem = {
      id: 'strk_b',
      tool: 'highlighter',
      color: '#FACC15',
      width: 20,
      opacity: 0.36,
      points: [
        { x: -120, y: -60 },
        { x: 20, y: -55 },
      ],
      authorName: '夥伴 B',
      createdAt: 1001,
    };

    useWorkbookStore.getState().addStrokeAction(strokeA);
    useWorkbookStore.getState().addStrokeAction(strokeB);
    expect(getActiveSheet(useWorkbookStore.getState().workbook).strokes?.length).toBe(2);

    // Erase single stroke & undo
    useWorkbookStore.getState().removeStrokeAction('strk_a');
    expect(getActiveSheet(useWorkbookStore.getState().workbook).strokes?.map((s) => s.id)).toEqual([
      'strk_b',
    ]);
    useWorkbookStore.getState().undo();
    expect(getActiveSheet(useWorkbookStore.getState().workbook).strokes?.length).toBe(2);

    // Clear all & undo
    useWorkbookStore.getState().clearStrokesAction();
    expect(getActiveSheet(useWorkbookStore.getState().workbook).strokes?.length).toBe(0);
    useWorkbookStore.getState().undo();
    expect(getActiveSheet(useWorkbookStore.getState().workbook).strokes?.length).toBe(2);

    // Concurrent 3-way merge preserves strokes drawn by both users simultaneously!
    const base = createBlankWorkbook('併發塗鴉');
    const peerLocal = structuredClone(base);
    const peerRemote = structuredClone(base);
    getActiveSheet(peerLocal).strokes = [strokeA];
    getActiveSheet(peerRemote).strokes = [strokeB];
    const merged = mergeWorkbooksThreeWay(base, peerLocal, peerRemote);
    const mergedStrokeIds = (getActiveSheet(merged.merged).strokes ?? []).map((s) => s.id).sort();
    expect(mergedStrokeIds).toEqual(['strk_a', 'strk_b']);

    // SVG export includes rendered stroke paths
    const sheet = getActiveSheet(merged.merged);
    const theme = getThemeById(sheet.themeId);
    const layout = computeSheetLayout(sheet, {}, merged.merged.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    const svg = generateSvgString(sheet, layout, theme, merged.merged.linkSettings, DEFAULT_GLOBAL_SETTINGS);
    expect(svg).toContain('<g id="strokes">');
    expect(svg).toContain('data-stroke-id="strk_a"');
    expect(svg).toContain('data-stroke-id="strk_b"');
    expect(svg).toContain('#EF4444');
  });
});

describe('Phase 11: Real-time WebSocket presence cursors, live stroke streaming & MCP Agent pulse', () => {
  afterEach(() => {
    resetRealtimeCollabHubForTests();
  });

  it('syncs cursors, editing locks, live strokes, and MCP agent pulses strictly within the same workbook', async () => {
    const server = http.createServer();
    attachRealtimeCollabServer(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const wsUrl = `ws://127.0.0.1:${port}/ws/collab`;

    const origin = `http://127.0.0.1:${port}`;
    const wsA = new WebSocket(wsUrl, { origin });
    const wsB = new WebSocket(wsUrl, { origin });
    const wsC = new WebSocket(wsUrl, { origin });

    const receivedOnC: Record<string, unknown>[] = [];
    wsC.on('message', (raw) => {
      try {
        receivedOnC.push(JSON.parse(raw.toString()) as Record<string, unknown>);
      } catch {
        // ignore
      }
    });

    try {
      await Promise.all([
        new Promise<void>((r) => wsA.once('open', () => r())),
        new Promise<void>((r) => wsB.once('open', () => r())),
        new Promise<void>((r) => wsC.once('open', () => r())),
      ]);

      // Join Peer A & Peer B on wb_alpha, Peer C on unrelated wb_beta
      const snapPromiseB = waitForWsMessage(
        wsB,
        (m) => m.type === 'peers_snapshot' && Array.isArray(m.peers) && m.peers.length === 2
      );
      wsA.send(
        JSON.stringify({
          type: 'hello',
          clientId: 'cli_A',
          name: '夥伴 A',
          color: '#E11D48',
          workbookId: 'wb_alpha',
          sheetId: 'sheet_1',
        })
      );
      wsB.send(
        JSON.stringify({
          type: 'hello',
          clientId: 'cli_B',
          name: '夥伴 B',
          color: '#059669',
          workbookId: 'wb_alpha',
          sheetId: 'sheet_1',
        })
      );
      wsC.send(
        JSON.stringify({
          type: 'hello',
          clientId: 'cli_C',
          name: '無關分頁 C',
          color: '#0284C7',
          workbookId: 'wb_beta',
          sheetId: 'sheet_9',
        })
      );

      const snapB = await snapPromiseB;
      expect((snapB.peers as unknown[]).length).toBe(2);

      // Peer A moves cursor & starts editing topic_1 -> Peer B receives update immediately
      const cursorPromiseB = waitForWsMessage(
        wsB,
        (m) =>
          m.type === 'peer_update' &&
          (m.peer as { clientId?: string })?.clientId === 'cli_A' &&
          (m.peer as { worldX?: number })?.worldX === 180
      );
      wsA.send(
        JSON.stringify({
          type: 'presence',
          clientId: 'cli_A',
          workbookId: 'wb_alpha',
          sheetId: 'sheet_1',
          worldX: 180,
          worldY: -45,
          editingTopicId: 'topic_1',
          drawingTool: 'pen',
        })
      );
      const cursorEvent = await cursorPromiseB;
      const peerA = cursorEvent.peer as Record<string, unknown>;
      expect(peerA.worldX).toBe(180);
      expect(peerA.worldY).toBe(-45);
      expect(peerA.editingTopicId).toBe('topic_1');
      expect(peerA.drawingTool).toBe('pen');

      // Peer A streams live ink stroke -> Peer B receives stroke_live
      const strokePromiseB = waitForWsMessage(wsB, (m) => m.type === 'stroke_live');
      wsA.send(
        JSON.stringify({
          type: 'stroke_live',
          workbookId: 'wb_alpha',
          sheetId: 'sheet_1',
          strokeId: 'live_s1',
          tool: 'pen',
          color: '#EF4444',
          width: 4.5,
          opacity: 0.92,
          points: [
            { x: 10, y: 20 },
            { x: 50, y: 60 },
          ],
        })
      );
      const strokeEvent = await strokePromiseB;
      const draft = strokeEvent.draft as Record<string, unknown>;
      expect(draft.strokeId).toBe('live_s1');
      expect(draft.authorName).toBe('夥伴 A');

      // MCP Agent writes to topic_1 on wb_alpha -> Peer B receives agent_activity pulse
      const agentPromiseB = waitForWsMessage(wsB, (m) => m.type === 'agent_activity');
      broadcastAgentActivityPulse({
        agentName: 'DSH',
        workbookId: 'wb_alpha',
        sheetId: 'sheet_1',
        topicId: 'topic_1',
        actionLabel: '寫入分支中…',
      });
      const agentEvent = await agentPromiseB;
      const activity = agentEvent.activity as Record<string, unknown>;
      expect(activity.agentName).toBe('DSH');
      expect(activity.topicId).toBe('topic_1');

      // Peer A closes -> Peer B receives peer_left
      const leftPromiseB = waitForWsMessage(
        wsB,
        (m) => m.type === 'peer_left' && m.clientId === 'cli_A'
      );
      wsA.close();
      await leftPromiseB;

      // Verify strict workbook isolation: Peer C (on wb_beta) NEVER received any wb_alpha events!
      const leakedToC = receivedOnC.filter(
        (m) =>
          m.type === 'peer_update' ||
          m.type === 'stroke_live' ||
          m.type === 'agent_activity' ||
          m.type === 'peer_left'
      );
      expect(leakedToC.length).toBe(0);
    } finally {
      wsA.close();
      wsB.close();
      wsC.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('persists collaborator identity in settings and provides sharing network info & pulse pruning', () => {
    const merged = mergeGlobalSettings({
      collabUserName: '架構師小陳',
      collabUserColor: '#E11D48',
    });
    expect(merged.collabUserName).toBe('架構師小陳');
    expect(merged.collabUserColor).toBe('#E11D48');

    const identity = resolveLocalCollabIdentity('cli_test', merged);
    expect(identity).toEqual({ name: '架構師小陳', color: '#E11D48' });

    const netInfo = getCollabNetworkInfo('127.0.0.1:5173');
    expect(netInfo.localUrl).toBe('http://127.0.0.1:5173/');
    expect(netInfo.cloudflaredCommand).toContain('cloudflared tunnel --url http://127.0.0.1:5173');

    usePresenceStore.setState({ agentPulses: [] });
    usePresenceStore.getState().pushAgentPulse({
      id: 'expired_1',
      agentName: 'Codex',
      workbookId: 'wb_1',
      topicId: 't_1',
      actionLabel: '寫入中…',
      color: '#8B5CF6',
      timestamp: 1000,
      expiresAt: 1500,
    });
    usePresenceStore.getState().pruneExpired(2000);
    expect(usePresenceStore.getState().agentPulses.length).toBe(0);
  });
});
