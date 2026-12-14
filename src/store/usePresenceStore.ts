import { create } from 'zustand';
import { pickDefaultCollabColor, pickDefaultCollabName } from '../core/inkStrokes';
import type {
  AgentActivityPulse,
  GlobalSettings,
  InkArrowMode,
  LiveStrokeDraft,
  PeerPresence,
  StrokePoint,
  StrokeToolKind,
} from '../core/types';

export interface OutboundRealtimeTransport {
  sendCursor: (worldX: number | null, worldY: number | null) => void;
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
  }) => void;
  sendLiveStrokeEnd: (workbookId: string, strokeId: string) => void;
}

const NOOP_TRANSPORT: OutboundRealtimeTransport = {
  sendCursor: () => {},
  sendLiveStroke: () => {},
  sendLiveStrokeEnd: () => {},
};

export function resolveLocalCollabIdentity(
  clientId: string,
  settings: Pick<GlobalSettings, 'collabUserName' | 'collabUserColor'>
): { name: string; color: string } {
  const name = settings.collabUserName?.trim() || pickDefaultCollabName(clientId);
  const color =
    settings.collabUserColor && /^#[0-9a-fA-F]{6}$/.test(settings.collabUserColor.trim())
      ? settings.collabUserColor.trim().toUpperCase()
      : pickDefaultCollabColor(clientId);
  return { name, color };
}

interface PresenceState {
  wsConnected: boolean;
  localDrawingTool: StrokeToolKind | null;
  peers: Record<string, PeerPresence>;
  liveStrokes: Record<string, LiveStrokeDraft>;
  agentPulses: AgentActivityPulse[];
  transport: OutboundRealtimeTransport;

  setWsConnected: (connected: boolean) => void;
  setLocalDrawingTool: (tool: StrokeToolKind | null) => void;
  setTransport: (transport: OutboundRealtimeTransport) => void;
  replacePeersSnapshot: (selfClientId: string, peers: PeerPresence[]) => void;
  upsertPeer: (selfClientId: string, peer: PeerPresence) => void;
  removePeer: (clientId: string) => void;
  upsertLiveStroke: (draft: LiveStrokeDraft) => void;
  removeLiveStroke: (strokeId: string) => void;
  pushAgentPulse: (pulse: AgentActivityPulse) => void;
  pruneExpired: (now?: number) => void;
  clearForWorkbookSwitch: () => void;
}

export const usePresenceStore = create<PresenceState>((set) => ({
  wsConnected: false,
  localDrawingTool: null,
  peers: {},
  liveStrokes: {},
  agentPulses: [],
  transport: NOOP_TRANSPORT,

  setWsConnected: (connected) => set({ wsConnected: connected }),

  setLocalDrawingTool: (tool) => set({ localDrawingTool: tool }),

  setTransport: (transport) => set({ transport }),

  replacePeersSnapshot: (selfClientId, list) =>
    set(() => {
      const next: Record<string, PeerPresence> = {};
      for (const p of list) {
        if (p.clientId === selfClientId) continue;
        next[p.clientId] = p;
      }
      return { peers: next };
    }),

  upsertPeer: (selfClientId, peer) =>
    set((state) => {
      if (peer.clientId === selfClientId) return state;
      return {
        peers: {
          ...state.peers,
          [peer.clientId]: peer,
        },
      };
    }),

  removePeer: (clientId) =>
    set((state) => {
      if (!state.peers[clientId]) return state;
      const nextPeers = { ...state.peers };
      delete nextPeers[clientId];
      const nextStrokes: Record<string, LiveStrokeDraft> = {};
      for (const [sid, draft] of Object.entries(state.liveStrokes)) {
        if (draft.clientId !== clientId) nextStrokes[sid] = draft;
      }
      return { peers: nextPeers, liveStrokes: nextStrokes };
    }),

  upsertLiveStroke: (draft) =>
    set((state) => ({
      liveStrokes: {
        ...state.liveStrokes,
        [draft.strokeId]: draft,
      },
    })),

  removeLiveStroke: (strokeId) =>
    set((state) => {
      if (!state.liveStrokes[strokeId]) return state;
      const next = { ...state.liveStrokes };
      delete next[strokeId];
      return { liveStrokes: next };
    }),

  pushAgentPulse: (pulse) =>
    set((state) => {
      const now = Date.now();
      const kept = state.agentPulses.filter(
        (p) => p.expiresAt > now && !(p.agentName === pulse.agentName && p.topicId === pulse.topicId)
      );
      return { agentPulses: [...kept, pulse] };
    }),

  pruneExpired: (now = Date.now()) =>
    set((state) => {
      let changed = false;
      const nextPulses = state.agentPulses.filter((p) => {
        if (p.expiresAt <= now) {
          changed = true;
          return false;
        }
        return true;
      });
      const nextStrokes: Record<string, LiveStrokeDraft> = {};
      for (const [sid, st] of Object.entries(state.liveStrokes)) {
        if (now - st.updatedAt > 12000) {
          changed = true;
        } else {
          nextStrokes[sid] = st;
        }
      }
      const nextPeers: Record<string, PeerPresence> = {};
      for (const [cid, p] of Object.entries(state.peers)) {
        if (now - p.lastActiveAt > 45000) {
          changed = true;
        } else {
          nextPeers[cid] = p;
        }
      }
      if (!changed) return state;
      return {
        agentPulses: nextPulses,
        liveStrokes: nextStrokes,
        peers: nextPeers,
      };
    }),

  clearForWorkbookSwitch: () => set({ peers: {}, liveStrokes: {} }),
}));
