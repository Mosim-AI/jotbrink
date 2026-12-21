import os from 'node:os';
import type { IncomingMessage, Server as HttpServer, ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { nanoid } from 'nanoid';
import { allowCollabOrigin, type TrustedProxyOrigins } from './endpointPermissions.ts';
import type {
  AgentActivityPulse,
  LiveStrokeDraft,
  PeerPresence,
  StrokePoint,
  StrokeToolKind,
} from '../src/core/types.ts';

interface RealtimePeerRecord {
  ws: WebSocket;
  presence: PeerPresence;
}

const WS_PATH = '/ws/collab';
const peersByClientId = new Map<string, RealtimePeerRecord>();
const attachedServers = new WeakSet<object>();

export function resetRealtimeCollabHubForTests(): void {
  for (const rec of peersByClientId.values()) {
    try {
      rec.ws.close();
    } catch {
      // ignore
    }
  }
  peersByClientId.clear();
}

export function getActiveRealtimePeers(workbookId?: string): PeerPresence[] {
  const out: PeerPresence[] = [];
  for (const rec of peersByClientId.values()) {
    if (rec.ws.readyState !== WebSocket.OPEN) continue;
    if (!workbookId || rec.presence.workbookId === workbookId) {
      out.push({ ...rec.presence });
    }
  }
  return out;
}

function safeSend(ws: WebSocket, payload: unknown): boolean {
  if (ws.readyState !== WebSocket.OPEN) return false;
  try {
    ws.send(JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

function broadcastToWorkbook(
  workbookId: string,
  payload: unknown,
  excludeClientId?: string
): number {
  if (!workbookId) return 0;
  let delivered = 0;
  for (const [cid, rec] of peersByClientId.entries()) {
    if (excludeClientId && cid === excludeClientId) continue;
    if (rec.presence.workbookId !== workbookId) continue;
    if (safeSend(rec.ws, payload)) {
      delivered += 1;
    }
  }
  return delivered;
}

function sendPeersSnapshotToWorkbook(workbookId: string): void {
  if (!workbookId) return;
  const peers = getActiveRealtimePeers(workbookId);
  for (const rec of peersByClientId.values()) {
    if (rec.presence.workbookId !== workbookId) continue;
    safeSend(rec.ws, {
      type: 'peers_snapshot',
      workbookId,
      peers,
    });
  }
}

/**
 * Called by server/mcpBridgeHandler.ts: when an external MCP Agent (DSH / Antigravity / Codex / WorkBuddy)
 * writes to a topic, immediately broadcast a live "Agent writing..." activity pulse to all peers viewing the same workbook.
 */
export function broadcastAgentActivityPulse(params: {
  agentName: string;
  workbookId: string;
  sheetId?: string;
  topicId?: string | null;
  actionLabel?: string;
  color?: string;
  durationMs?: number;
}): AgentActivityPulse {
  const now = Date.now();
  const pulse: AgentActivityPulse = {
    id: `agent_${nanoid(8)}`,
    agentName: params.agentName || 'MCP Agent',
    workbookId: params.workbookId,
    sheetId: params.sheetId,
    topicId: params.topicId ?? null,
    actionLabel: params.actionLabel || 'Writing…',
    color: params.color || '#8B5CF6',
    timestamp: now,
    expiresAt: now + (params.durationMs ?? 4500),
  };

  broadcastToWorkbook(params.workbookId, {
    type: 'agent_activity',
    activity: pulse,
  });

  return pulse;
}

function sanitizePoints(raw: unknown): StrokePoint[] {
  if (!Array.isArray(raw)) return [];
  const out: StrokePoint[] = [];
  for (const item of raw) {
    if (
      item &&
      typeof item === 'object' &&
      typeof (item as StrokePoint).x === 'number' &&
      typeof (item as StrokePoint).y === 'number' &&
      Number.isFinite((item as StrokePoint).x) &&
      Number.isFinite((item as StrokePoint).y)
    ) {
      out.push({
        x: Math.round((item as StrokePoint).x * 10) / 10,
        y: Math.round((item as StrokePoint).y * 10) / 10,
      });
    }
    if (out.length >= 1600) break;
  }
  return out;
}

function handleIncomingMessage(ws: WebSocket, currentClientIdRef: { id: string | null }, rawText: string): void {
  let msg: Record<string, unknown>;
  try {
    msg = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    return;
  }

  const type = typeof msg.type === 'string' ? msg.type : '';
  const now = Date.now();

  if (type === 'hello' || type === 'presence') {
    const incomingClientId =
      typeof msg.clientId === 'string' && msg.clientId.trim()
        ? msg.clientId.trim().slice(0, 64)
        : currentClientIdRef.id ?? `ws_${nanoid(8)}`;

    const existing = peersByClientId.get(incomingClientId);
    const prevWorkbookId = existing?.presence.workbookId ?? '';
    const nextWorkbookId =
      typeof msg.workbookId === 'string'
        ? msg.workbookId.trim().slice(0, 80)
        : prevWorkbookId;
    const nextSheetId =
      typeof msg.sheetId === 'string'
        ? msg.sheetId.trim().slice(0, 80)
        : existing?.presence.sheetId ?? '';

    const worldX =
      typeof msg.worldX === 'number' && Number.isFinite(msg.worldX)
        ? Math.round(msg.worldX * 10) / 10
        : msg.worldX === null
          ? null
          : existing?.presence.worldX ?? null;
    const worldY =
      typeof msg.worldY === 'number' && Number.isFinite(msg.worldY)
        ? Math.round(msg.worldY * 10) / 10
        : msg.worldY === null
          ? null
          : existing?.presence.worldY ?? null;

    const cursorMoved =
      worldX !== null &&
      worldY !== null &&
      (worldX !== existing?.presence.worldX || worldY !== existing?.presence.worldY);

    const nextPresence: PeerPresence = {
      clientId: incomingClientId,
      name:
        typeof msg.name === 'string' && msg.name.trim()
          ? msg.name.trim().slice(0, 28)
          : existing?.presence.name || 'Collaborator',
      color:
        typeof msg.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(msg.color.trim())
          ? msg.color.trim().toUpperCase()
          : existing?.presence.color || '#4F46E5',
      workbookId: nextWorkbookId,
      sheetId: nextSheetId,
      worldX,
      worldY,
      selectedTopicId:
        typeof msg.selectedTopicId === 'string'
          ? msg.selectedTopicId
          : msg.selectedTopicId === null
            ? null
            : existing?.presence.selectedTopicId ?? null,
      editingTopicId:
        typeof msg.editingTopicId === 'string'
          ? msg.editingTopicId
          : msg.editingTopicId === null
            ? null
            : existing?.presence.editingTopicId ?? null,
      drawingTool:
        msg.drawingTool === 'pen' ||
        msg.drawingTool === 'highlighter' ||
        msg.drawingTool === 'line' ||
        msg.drawingTool === 'circle' ||
        msg.drawingTool === 'rect'
          ? (msg.drawingTool as StrokeToolKind)
          : msg.drawingTool === null
            ? null
            : existing?.presence.drawingTool ?? null,
      lastActiveAt: now,
      lastCursorMoveAt: cursorMoved ? now : existing?.presence.lastCursorMoveAt ?? now,
    };

    currentClientIdRef.id = incomingClientId;
    peersByClientId.set(incomingClientId, { ws, presence: nextPresence });

    if (prevWorkbookId && prevWorkbookId !== nextWorkbookId) {
      broadcastToWorkbook(prevWorkbookId, { type: 'peer_left', clientId: incomingClientId });
      sendPeersSnapshotToWorkbook(prevWorkbookId);
    }

    if (type === 'hello' || !existing || prevWorkbookId !== nextWorkbookId) {
      sendPeersSnapshotToWorkbook(nextWorkbookId);
    } else {
      broadcastToWorkbook(
        nextWorkbookId,
        {
          type: 'peer_update',
          peer: nextPresence,
        },
        incomingClientId
      );
    }
    return;
  }

  const cid = currentClientIdRef.id;
  if (!cid) return;
  const sender = peersByClientId.get(cid);
  if (!sender) return;

  if (type === 'stroke_live') {
    const workbookId =
      typeof msg.workbookId === 'string' ? msg.workbookId : sender.presence.workbookId;
    const sheetId =
      typeof msg.sheetId === 'string' ? msg.sheetId : sender.presence.sheetId;
    const strokeId =
      typeof msg.strokeId === 'string' && msg.strokeId.trim() ? msg.strokeId.trim() : `live_${cid}`;
    const points = sanitizePoints(msg.points);
    if (points.length === 0) return;

    const validTool: StrokeToolKind =
      msg.tool === 'highlighter' ||
      msg.tool === 'line' ||
      msg.tool === 'circle' ||
      msg.tool === 'rect'
        ? (msg.tool as StrokeToolKind)
        : 'pen';

    const draft: LiveStrokeDraft = {
      strokeId,
      clientId: cid,
      authorName: sender.presence.name,
      authorColor: sender.presence.color,
      workbookId,
      sheetId,
      tool: validTool,
      color:
        typeof msg.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(msg.color)
          ? msg.color
          : sender.presence.color,
      width: typeof msg.width === 'number' && msg.width > 0 ? Math.min(48, msg.width) : 4.5,
      opacity: typeof msg.opacity === 'number' ? Math.max(0.05, Math.min(1, msg.opacity)) : 0.92,
      points,
      dashed: typeof msg.dashed === 'boolean' ? msg.dashed : undefined,
      arrowMode:
        msg.arrowMode === 'end' || msg.arrowMode === 'both' || msg.arrowMode === 'none'
          ? msg.arrowMode
          : undefined,
      fillOpacity:
        typeof msg.fillOpacity === 'number' && msg.fillOpacity > 0
          ? Math.min(0.6, msg.fillOpacity)
          : undefined,
      updatedAt: now,
    };

    broadcastToWorkbook(
      workbookId,
      {
        type: 'stroke_live',
        draft,
      },
      cid
    );
    return;
  }

  if (type === 'stroke_live_end') {
    const workbookId =
      typeof msg.workbookId === 'string' ? msg.workbookId : sender.presence.workbookId;
    const strokeId = typeof msg.strokeId === 'string' ? msg.strokeId : '';
    broadcastToWorkbook(
      workbookId,
      {
        type: 'stroke_live_end',
        clientId: cid,
        strokeId,
      },
      cid
    );
    return;
  }

  if (type === 'ping') {
    safeSend(ws, { type: 'pong', ts: now });
  }
}

/**
 * Attach the realtime collaboration WebSocket server to an existing HTTP server (intercepts only `/ws/collab`, leaving Vite HMR untouched).
 */
export function attachRealtimeCollabServer(
  httpServer: HttpServer | null | undefined,
  getTrustedProxyOrigins?: TrustedProxyOrigins
): WebSocketServer | null {
  if (!httpServer || attachedServers.has(httpServer)) return null;
  attachedServers.add(httpServer);

  const wss = new WebSocketServer({ noServer: true });

  wss.on('connection', (ws: WebSocket) => {
    const clientIdRef: { id: string | null } = { id: null };

    ws.on('message', (data) => {
      const text = typeof data === 'string' ? data : data.toString('utf-8');
      handleIncomingMessage(ws, clientIdRef, text);
    });

    const cleanup = () => {
      const cid = clientIdRef.id;
      if (!cid) return;
      const rec = peersByClientId.get(cid);
      if (rec && rec.ws === ws) {
        const wbId = rec.presence.workbookId;
        peersByClientId.delete(cid);
        if (wbId) {
          broadcastToWorkbook(wbId, { type: 'peer_left', clientId: cid });
          sendPeersSnapshotToWorkbook(wbId);
        }
      }
    };

    ws.on('close', cleanup);
    ws.on('error', cleanup);
  });

  httpServer.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const rawUrl = req.url ?? '';
    const pathname = rawUrl.split('?')[0];
    if (pathname !== WS_PATH) {
      // Leave Vite HMR & all other upgrade paths untouched!
      return;
    }

    // Keep the socket guarded while resolving a managed proxy's public origin.
    const onError = () => socket.destroy();
    socket.once('error', onError);
    void allowCollabOrigin(req, 'websocket', getTrustedProxyOrigins).then((allowed) => {
      if (socket.destroyed) return;
      if (!allowed) {
        socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
        return;
      }
      socket.removeListener('error', onError);
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }).catch(onError);
  });

  return wss;
}

function isTailscaleIpv4(ip: string): boolean {
  // Tailscale CGNAT range: 100.64.0.0/10 (100.64.x.x .. 100.127.x.x)
  const parts = ip.split('.').map(Number);
  return parts.length === 4 && parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127;
}

export function getCollabNetworkInfo(reqHost?: string): {
  lanUrls: string[];
  tailscaleUrls: string[];
  localUrl: string;
  port: string;
  cloudflaredCommand: string;
  activeWsPeers: number;
} {
  const hostHeader = reqHost || '127.0.0.1:5173';
  const portMatch = hostHeader.match(/:(\d+)$/);
  const port = portMatch ? portMatch[1] : '5173';
  const localUrl = `http://127.0.0.1:${port}/`;

  const lanUrls: string[] = [];
  const tailscaleUrls: string[] = [];
  const ifaces = os.networkInterfaces();

  for (const entries of Object.values(ifaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family !== 'IPv4' || info.internal) continue;
      const url = `http://${info.address}:${port}/`;
      if (isTailscaleIpv4(info.address)) {
        if (!tailscaleUrls.includes(url)) tailscaleUrls.push(url);
      } else if (
        info.address.startsWith('192.168.') ||
        info.address.startsWith('10.') ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(info.address)
      ) {
        if (!lanUrls.includes(url)) lanUrls.push(url);
      }
    }
  }

  return {
    lanUrls,
    tailscaleUrls,
    localUrl,
    port,
    cloudflaredCommand: `cloudflared tunnel --url http://127.0.0.1:${port}`,
    activeWsPeers: getActiveRealtimePeers().length,
  };
}

export async function handleCollabNetworkHttp(
  req: IncomingMessage,
  res: ServerResponse
): Promise<boolean> {
  const url = (req.url ?? '').split('?')[0];
  if (url !== '/api/collab/network') return false;

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.statusCode = 200;
  res.end(JSON.stringify(getCollabNetworkInfo(req.headers.host)));
  return true;
}
