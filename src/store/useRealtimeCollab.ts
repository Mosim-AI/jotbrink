import { useEffect, useRef } from 'react';
import { getActiveSheet } from '../core/treeOps';
import { t } from '../i18n/messages';
import type {
  AgentActivityPulse,
  InkArrowMode,
  LiveStrokeDraft,
  PeerPresence,
  StrokePoint,
  StrokeToolKind,
} from '../core/types';
import { resolveLocalCollabIdentity, usePresenceStore } from './usePresenceStore';
import { useSettingsStore } from './useSettingsStore';
import { useWorkbookStore } from './useWorkbookStore';

const PRESENCE_BC_NAME = 'jotbrink-presence-v1';

/**
 * Phase 11 雙向即時協作 Hook：
 * - 建立至 `/ws/collab` 的 WebSocket 雙向通道（65ms 節流同步世界座標游標、節點編輯鎖與即時筆跡）
 * - 同瀏覽器多分頁同時透過 BroadcastChannel 零延遲鏡像（即使離線無伺服器也能即時看到另一分頁游標與筆跡）
 * - 自動重連與逾時清理
 */
export function useRealtimeCollab(): void {
  const clientId = useWorkbookStore((s) => s.collabClientId);
  const workbookId = useWorkbookStore((s) => s.workbook.id);
  const activeSheetId = useWorkbookStore((s) => getActiveSheet(s.workbook).id);
  const selectedTopicId = useWorkbookStore((s) => s.selectedTopicId);
  const editingTopicId = useWorkbookStore((s) => s.editingTopicId);

  const collabUserName = useSettingsStore((s) => s.settings.collabUserName);
  const collabUserColor = useSettingsStore((s) => s.settings.collabUserColor);
  const localDrawingTool = usePresenceStore((s) => s.localDrawingTool);

  const wsRef = useRef<WebSocket | null>(null);
  const bcRef = useRef<BroadcastChannel | null>(null);
  const lastCursorSentRef = useRef(0);
  const pendingCursorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestCursorRef = useRef<{ x: number | null; y: number | null }>({ x: null, y: null });
  const lastLiveStrokeSentRef = useRef(0);

  const sendPayload = (payload: Record<string, unknown>, alsoBroadcastChannel = true) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(payload));
      } catch {
        // ignore send errors
      }
    }
    if (alsoBroadcastChannel && bcRef.current) {
      try {
        bcRef.current.postMessage(payload);
      } catch {
        // ignore
      }
    }
  };

  const buildCurrentPresencePayload = (type: 'hello' | 'presence') => {
    const wbState = useWorkbookStore.getState();
    const sheet = getActiveSheet(wbState.workbook);
    const settings = useSettingsStore.getState().settings;
    const identity = resolveLocalCollabIdentity(wbState.collabClientId, settings);
    const pState = usePresenceStore.getState();
    return {
      type,
      clientId: wbState.collabClientId,
      name: identity.name,
      color: identity.color,
      workbookId: wbState.workbook.id,
      sheetId: sheet.id,
      worldX: latestCursorRef.current.x,
      worldY: latestCursorRef.current.y,
      selectedTopicId: wbState.selectedTopicId,
      editingTopicId: wbState.editingTopicId,
      drawingTool: pState.localDrawingTool,
      ts: Date.now(),
    };
  };

  // Register outbound transport methods once on mount
  useEffect(() => {
    const flushCursor = () => {
      lastCursorSentRef.current = Date.now();
      sendPayload(buildCurrentPresencePayload('presence'), true);
    };

    usePresenceStore.getState().setTransport({
      sendCursor: (worldX, worldY) => {
        latestCursorRef.current = { x: worldX, y: worldY };
        const now = Date.now();
        const elapsed = now - lastCursorSentRef.current;
        if (elapsed >= 65) {
          if (pendingCursorTimerRef.current) {
            clearTimeout(pendingCursorTimerRef.current);
            pendingCursorTimerRef.current = null;
          }
          flushCursor();
        } else if (!pendingCursorTimerRef.current) {
          pendingCursorTimerRef.current = setTimeout(() => {
            pendingCursorTimerRef.current = null;
            flushCursor();
          }, 65 - elapsed);
        }
      },
      sendLiveStroke: (draft: {
        strokeId: string;
        workbookId: string;
        sheetId: string;
        tool: StrokeToolKind;
        color: string;
        width: number;
        opacity: number;
        points: StrokePoint[];
        dashed?: boolean;
        arrowMode?: InkArrowMode;
        fillOpacity?: number;
      }) => {
        const now = Date.now();
        if (now - lastLiveStrokeSentRef.current < 55 && draft.points.length > 2) return;
        lastLiveStrokeSentRef.current = now;
        const wbState = useWorkbookStore.getState();
        const settings = useSettingsStore.getState().settings;
        const identity = resolveLocalCollabIdentity(wbState.collabClientId, settings);
        sendPayload(
          {
            type: 'stroke_live',
            clientId: wbState.collabClientId,
            authorName: identity.name,
            authorColor: identity.color,
            ...draft,
          },
          true
        );
      },
      sendLiveStrokeEnd: (wbId: string, strokeId: string) => {
        const wbState = useWorkbookStore.getState();
        sendPayload(
          {
            type: 'stroke_live_end',
            clientId: wbState.collabClientId,
            workbookId: wbId,
            strokeId,
          },
          true
        );
      },
    });

    return () => {
      if (pendingCursorTimerRef.current) {
        clearTimeout(pendingCursorTimerRef.current);
        pendingCursorTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Main WebSocket connection + BroadcastChannel same-browser peer mirror
  useEffect(() => {
    let disposed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let retryDelay = 1200;

    const handleProtocolEvent = (msg: Record<string, unknown>) => {
      const pStore = usePresenceStore.getState();
      const myWbId = useWorkbookStore.getState().workbook.id;
      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'peers_snapshot' && Array.isArray(msg.peers)) {
        if (msg.workbookId && msg.workbookId !== myWbId) return;
        pStore.replacePeersSnapshot(clientId, msg.peers as PeerPresence[]);
      } else if (type === 'peer_update' && msg.peer && typeof msg.peer === 'object') {
        const peer = msg.peer as PeerPresence;
        if (peer.workbookId !== myWbId) {
          pStore.removePeer(peer.clientId);
        } else {
          pStore.upsertPeer(clientId, peer);
        }
      } else if (type === 'peer_left' && typeof msg.clientId === 'string') {
        pStore.removePeer(msg.clientId);
      } else if (type === 'stroke_live' && msg.draft && typeof msg.draft === 'object') {
        const draft = msg.draft as LiveStrokeDraft;
        if (draft.workbookId === myWbId && draft.clientId !== clientId) {
          pStore.upsertLiveStroke(draft);
        }
      } else if (type === 'stroke_live_end' && typeof msg.strokeId === 'string') {
        pStore.removeLiveStroke(msg.strokeId);
      } else if (type === 'agent_activity' && msg.activity && typeof msg.activity === 'object') {
        const pulse = msg.activity as AgentActivityPulse;
        if (pulse.workbookId === myWbId) {
          pStore.pushAgentPulse(pulse);
        }
      }
    };

    const connectWs = () => {
      if (disposed || typeof WebSocket === 'undefined' || typeof window === 'undefined') return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws/collab`;

      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) {
          ws.close();
          return;
        }
        retryDelay = 1200;
        usePresenceStore.getState().setWsConnected(true);
        sendPayload(buildCurrentPresencePayload('hello'), false);
      };

      ws.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as Record<string, unknown>;
          handleProtocolEvent(parsed);
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (wsRef.current === ws) wsRef.current = null;
        usePresenceStore.getState().setWsConnected(false);
        if (!disposed) {
          reconnectTimer = setTimeout(connectWs, retryDelay);
          retryDelay = Math.min(6000, Math.round(retryDelay * 1.5));
        }
      };

      ws.onerror = () => {
        try {
          ws.close();
        } catch {
          // ignore
        }
      };
    };

    connectWs();

    // Same-browser BroadcastChannel mirror for instant multi-tab presence even without WS
    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel(PRESENCE_BC_NAME);
        bcRef.current = bc;
        bc.onmessage = (ev: MessageEvent) => {
          const data = ev.data as Record<string, unknown> | null;
          if (!data || data.clientId === clientId) return;
          const myWbId = useWorkbookStore.getState().workbook.id;
          const pStore = usePresenceStore.getState();

          if (data.type === 'hello' || data.type === 'presence') {
            const peerWb = String(data.workbookId ?? '');
            if (peerWb !== myWbId) {
              pStore.removePeer(String(data.clientId));
              return;
            }
            const now = Date.now();
            const prev = pStore.peers[String(data.clientId)];
            const wx = typeof data.worldX === 'number' ? data.worldX : null;
            const wy = typeof data.worldY === 'number' ? data.worldY : null;
            const moved = wx !== null && wy !== null && (wx !== prev?.worldX || wy !== prev?.worldY);
            pStore.upsertPeer(clientId, {
              clientId: String(data.clientId),
              name: String(data.name ?? t('ink.collabFallback')),
              color: String(data.color ?? '#4F46E5'),
              workbookId: peerWb,
              sheetId: String(data.sheetId ?? ''),
              worldX: wx,
              worldY: wy,
              selectedTopicId: typeof data.selectedTopicId === 'string' ? data.selectedTopicId : null,
              editingTopicId: typeof data.editingTopicId === 'string' ? data.editingTopicId : null,
              drawingTool:
                data.drawingTool === 'pen' || data.drawingTool === 'highlighter'
                  ? (data.drawingTool as StrokeToolKind)
                  : null,
              lastActiveAt: now,
              lastCursorMoveAt: moved ? now : prev?.lastCursorMoveAt ?? now,
            });
            if (data.type === 'hello') {
              // Reply with our own presence so the newly opened tab discovers us immediately
              bc?.postMessage(buildCurrentPresencePayload('presence'));
            }
          } else if (data.type === 'peer_left' && typeof data.clientId === 'string') {
            pStore.removePeer(data.clientId);
          } else if (data.type === 'stroke_live' && data.workbookId === myWbId) {
            pStore.upsertLiveStroke({
              strokeId: String(data.strokeId ?? ''),
              clientId: String(data.clientId ?? ''),
              authorName: String(data.authorName ?? t('ink.collabFallback')),
              authorColor: String(data.authorColor ?? '#4F46E5'),
              workbookId: myWbId,
              sheetId: String(data.sheetId ?? ''),
              tool: data.tool === 'highlighter' ? 'highlighter' : 'pen',
              color: String(data.color ?? '#EF4444'),
              width: Number(data.width ?? 4.5),
              opacity: Number(data.opacity ?? 0.92),
              points: Array.isArray(data.points) ? (data.points as StrokePoint[]) : [],
              updatedAt: Date.now(),
            });
          } else if (data.type === 'stroke_live_end' && typeof data.strokeId === 'string') {
            pStore.removeLiveStroke(data.strokeId);
          }
        };
        bc.postMessage(buildCurrentPresencePayload('hello'));
      } catch {
        bc = null;
      }
    }

    const pruneInterval = setInterval(() => {
      usePresenceStore.getState().pruneExpired(Date.now());
    }, 1000);

    const onBeforeUnload = () => {
      try {
        bcRef.current?.postMessage({ type: 'peer_left', clientId });
      } catch {
        // ignore
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);

    return () => {
      disposed = true;
      window.removeEventListener('beforeunload', onBeforeUnload);
      clearInterval(pruneInterval);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      try {
        bc?.postMessage({ type: 'peer_left', clientId });
        bc?.close();
      } catch {
        // ignore
      }
      bcRef.current = null;
      try {
        wsRef.current?.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId]);

  // Clear peers when switching workbook, and immediately broadcast updated presence state
  const prevWorkbookIdRef = useRef(workbookId);
  useEffect(() => {
    if (prevWorkbookIdRef.current !== workbookId) {
      prevWorkbookIdRef.current = workbookId;
      usePresenceStore.getState().clearForWorkbookSwitch();
      sendPayload(buildCurrentPresencePayload('hello'), true);
      return;
    }
    sendPayload(buildCurrentPresencePayload('presence'), true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workbookId, activeSheetId, selectedTopicId, editingTopicId, collabUserName, collabUserColor, localDrawingTool]);
}
