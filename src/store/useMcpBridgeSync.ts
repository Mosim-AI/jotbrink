import { useCallback, useEffect, useRef, useState } from 'react';
import { getActiveSheet, hasRootTopic } from '../core/treeOps';
import { t } from '../i18n/messages';
import type {
  LinkDisplayMode,
  MindMapTheme,
  StructureType,
  TaskStatus,
  Workbook,
} from '../core/types';
import { renderSvgToPngDataUrl } from '../io/exportPng';
import { exportSheetToMarkdown } from '../io/markdownCodec';
import { fetchJsonWithTimeout, fetchWorkbookFromDiskDetailed } from './storage';
import { usePresenceStore } from './usePresenceStore';
import { useSettingsStore } from './useSettingsStore';
import { useWorkbookStore } from './useWorkbookStore';

const SYNC_CHANNEL_NAME = 'jotbrink-sync-v1';

interface IncomingBridgeCommand {
  id: string;
  type:
    | 'add_markdown_branches'
    | 'add_links'
    | 'update_topic'
    | 'switch_view'
    | 'create_sheet';
  targetWorkbookId?: string | null;
  source?: string;
  payload: Record<string, unknown>;
}

interface IncomingWorkbookOpEvent {
  id: string;
  workbookId: string;
  revision: number;
  source: string;
  type: string;
  summary?: string;
  targetTopicId?: string | null;
  workbook: Workbook;
  addedLinks?: Array<{ sheetId: string; topicId: string; url: string }>;
}

interface IncomingWorkbookSyncEvent {
  originClientId: string;
  workbookId: string;
  revision: number;
  merged?: boolean;
  workbook: Workbook;
}

interface PresenceEvent {
  connectedClients: number;
  sameWorkbookPeers: number;
  activeWorkbookId: string | null;
  activeRevision: number;
}

export function useMcpBridgeSync(): {
  connected: boolean;
  connectedClients: number;
  sameWorkbookPeers: number;
} {
  const initialized = useWorkbookStore((s) => s.initialized);
  const workbook = useWorkbookStore((s) => s.workbook);
  const openWorkbookIds = useWorkbookStore((s) => s.openWorkbookIds);
  const selectedTopicId = useWorkbookStore((s) => s.selectedTopicId);
  const clientId = useWorkbookStore((s) => s.collabClientId);
  const collabStatus = useWorkbookStore((s) => s.collabStatus);

  const [sseReconnectEpoch, setSseReconnectEpoch] = useState(0);
  const lastReconnectTriggerRef = useRef(0);
  const catchupInFlightRef = useRef(false);
  const presenceRef = useRef<AbortController | null>(null);

  const pushPresence = useCallback((focused = true) => {
    const st = useWorkbookStore.getState();
    if (!st.initialized) return;
    const wb = st.workbook;
    const sheet = getActiveSheet(wb);
    const selected = st.selectedTopicId ? sheet.topics[st.selectedTopicId] : null;
    const snapshot = {
      workbookId: wb.id,
      workbookName: wb.name,
      activeSheetId: sheet.id,
      activeSheetTitle: sheet.title,
      structure: sheet.structure,
      linkDisplayMode: wb.linkSettings.displayMode,
      selectedTopicId: selected?.id ?? (hasRootTopic(sheet) ? sheet.rootTopicId : null),
      selectedTopicTitle:
        selected?.title ?? (hasRootTopic(sheet) ? sheet.topics[sheet.rootTopicId]?.title ?? null : null),
      markdown: exportSheetToMarkdown(sheet),
      revision: wb.revision ?? 0,
      topics: Object.values(sheet.topics).map((topic) => ({
        id: topic.id,
        title: topic.title,
        parentId: topic.parentId,
        hasLink: Boolean(topic.link),
        linkUrl: topic.link?.url,
      })),
    };

    presenceRef.current?.abort();
    const request = new AbortController();
    presenceRef.current = request;
    void fetchJsonWithTimeout('/api/bridge/sync', {
      signal: request.signal,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientId: st.collabClientId,
        activeWorkbookId: wb.id,
        openWorkbookIds: st.openWorkbookIds,
        focused,
        snapshot,
      }),
    }, 6_000)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (request.signal.aborted || presenceRef.current !== request) return;
        const res = data as { sseConnected?: boolean } | null;
        // B6/M2 self-heal: if server does not see our SSE stream (e.g. after server restart), recreate EventSource!
        if (res && res.sseConnected === false) {
          const now = Date.now();
          if (now - lastReconnectTriggerRef.current > 2000) {
            lastReconnectTriggerRef.current = now;
            setSseReconnectEpoch((n) => n + 1);
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (presenceRef.current === request) presenceRef.current = null;
      });
  }, []);

  // 1. Push debounced presence + active workbook summary to Node Coordinator (supports targeted MCP routing)
  useEffect(() => {
    if (!initialized) return;

    const timer = setTimeout(() => pushPresence(true), 220);
    const onWindowFocus = () => pushPresence(true);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        pushPresence(true);
      }
    };
    const keepalive = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        pushPresence(false);
      }
    }, 45_000);

    window.addEventListener('focus', onWindowFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      presenceRef.current?.abort();
      presenceRef.current = null;
      clearTimeout(timer);
      clearInterval(keepalive);
      window.removeEventListener('focus', onWindowFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [initialized, workbook, openWorkbookIds, selectedTopicId, pushPresence]);

  // 2. Targeted SSE stream per clientId (waits until initialized so initial query carries real activeWorkbookId & tabs!)
  useEffect(() => {
    if (!initialized || typeof EventSource === 'undefined') return;
    const initState = useWorkbookStore.getState();
    const params = new URLSearchParams({
      clientId,
      activeWorkbookId: initState.workbook.id,
      openWorkbookIds: initState.openWorkbookIds.join(','),
    });

    let source: EventSource | null = null;
    try {
      source = new EventSource(`/api/bridge/events?${params.toString()}`);
    } catch {
      return;
    }

    const handleConnected = () => {
      useWorkbookStore.getState().setCollabStatus({ connected: true });
      // B6/M2: Re-announce current activeWorkbookId + openWorkbookIds immediately on initial connect AND every auto-reconnect
      pushPresence(true);
    };
    const handleError = () => {
      useWorkbookStore.getState().setCollabStatus({ connected: false });
    };

    const handlePresence = (event: MessageEvent<string>) => {
      try {
        const data = JSON.parse(event.data) as PresenceEvent;
        const st = useWorkbookStore.getState();
        st.setCollabStatus({
          connected: true,
          connectedClients: data.connectedClients ?? 1,
          sameWorkbookPeers: data.sameWorkbookPeers ?? 1,
        });
        // Catch-up sync if server revision advanced while SSE was reconnecting
        if (
          data.activeWorkbookId &&
          data.activeWorkbookId === st.workbook.id &&
          typeof data.activeRevision === 'number' &&
          data.activeRevision > (st.workbook.revision ?? 0) &&
          !catchupInFlightRef.current
        ) {
          catchupInFlightRef.current = true;
          void fetchWorkbookFromDiskDetailed(data.activeWorkbookId)
            .then((fresh) => {
              if (fresh.status === 'ok' && fresh.workbook) {
                useWorkbookStore.getState().applyRemoteWorkbookSync(fresh.workbook, {
                  source: 'MCP Agent',
                  isAgentOp: false,
                });
              }
            })
            .catch(() => {})
            .finally(() => {
              catchupInFlightRef.current = false;
            });
        }
      } catch {
        // ignore
      }
    };

    // L2 Server-Authoritative Agent/MCP op result (targeted strictly to this workbook's subscribers!)
    const handleWorkbookOp = (event: MessageEvent<string>) => {
      try {
        const data = JSON.parse(event.data) as IncomingWorkbookOpEvent;
        if (!data.workbook) return;
        useWorkbookStore.getState().applyRemoteWorkbookSync(data.workbook, {
          source: data.source || 'MCP Agent',
          isAgentOp: true,
          summary: data.summary,
          addedLinks: data.addedLinks,
        });
        // Also pulse AI Agent live presence badge directly on the edited topic (SSE fallback)
        const activeSheet = getActiveSheet(data.workbook);
        const now = Date.now();
        usePresenceStore.getState().pushAgentPulse({
          id: `sse_agent_${data.id}`,
          agentName: data.source || 'MCP Agent',
          workbookId: data.workbookId,
          sheetId: activeSheet.id,
          topicId: data.targetTopicId ?? (hasRootTopic(activeSheet) ? activeSheet.rootTopicId : ''),
          actionLabel:
            data.type === 'add_markdown_branches'
              ? t('mcp.activity.writingBranches')
              : data.type === 'add_links'
                ? t('mcp.activity.addingLinks')
                : data.type === 'create_sheet'
                  ? t('mcp.activity.creatingSheet')
                  : t('mcp.activity.writing'),
          color: '#8B5CF6',
          timestamp: now,
          expiresAt: now + 4500,
        });
      } catch {
        // ignore malformed op
      }
    };

    // Peer browser window sync (same workbookId edited in another window)
    const handleWorkbookSync = (event: MessageEvent<string>) => {
      try {
        const data = JSON.parse(event.data) as IncomingWorkbookSyncEvent;
        if (!data.workbook || data.originClientId === clientId) return;
        useWorkbookStore.getState().applyRemoteWorkbookSync(data.workbook, {
          source: t('mcp.source.otherWindow'),
          isAgentOp: false,
        });
      } catch {
        // ignore
      }
    };

    // Targeted legacy command fallback (when workbook wasn't on disk yet)
    const handleCommand = (event: MessageEvent<string>) => {
      try {
        const cmd = JSON.parse(event.data) as IncomingBridgeCommand;
        const st = useWorkbookStore.getState();

        // Strict workbookId guard: never mutate an unrelated workbook!
        if (cmd.targetWorkbookId && cmd.targetWorkbookId !== st.workbook.id) {
          return;
        }

        const sheet = getActiveSheet(st.workbook);
        const tag = cmd.source || 'MCP Agent';

        const isMutatingCommand =
          cmd.type === 'add_markdown_branches' ||
          cmd.type === 'add_links' ||
          cmd.type === 'update_topic' ||
          cmd.type === 'create_sheet';
        if (isMutatingCommand) {
          void st.createSafetySnapshot('pre-mcp', t('mcp.preWriteSnapshot', { source: tag }), {
            silent: true,
            workbookOverride: st.workbook,
          });
        }

        if (cmd.type === 'add_markdown_branches') {
          const md = String(cmd.payload.markdown ?? '');
          const targetId =
            typeof cmd.payload.parentTopicId === 'string' &&
            sheet.topics[cmd.payload.parentTopicId]
              ? cmd.payload.parentTopicId
              : st.selectedTopicId ?? (hasRootTopic(sheet) ? sheet.rootTopicId : undefined);
          if (md.trim()) {
            st.pasteStructuredText(md, targetId);
            st.showToast(t('mcp.toast.appendedBranches', { source: tag }));
          }
        } else if (cmd.type === 'add_links') {
          const rawUrls = Array.isArray(cmd.payload.urls)
            ? cmd.payload.urls.map(String).filter((u) => /^https?:\/\//i.test(u))
            : [];
          const targetId =
            typeof cmd.payload.parentTopicId === 'string' &&
            sheet.topics[cmd.payload.parentTopicId]
              ? cmd.payload.parentTopicId
              : st.selectedTopicId ?? (hasRootTopic(sheet) ? sheet.rootTopicId : undefined);
          if (rawUrls.length > 0) {
            st.pasteUrls(rawUrls, targetId);
            st.showToast(t('mcp.toast.addedLinks', { source: tag, count: rawUrls.length }));
          }
        } else if (cmd.type === 'update_topic') {
          const targetId =
            typeof cmd.payload.topicId === 'string' && sheet.topics[cmd.payload.topicId]
              ? cmd.payload.topicId
              : st.selectedTopicId ?? (hasRootTopic(sheet) ? sheet.rootTopicId : null);
          if (!targetId || !sheet.topics[targetId]) return;
          if (typeof cmd.payload.title === 'string' && cmd.payload.title.trim()) {
            st.updateTopicTitle(targetId, cmd.payload.title.trim(), true);
          }
          if (typeof cmd.payload.note === 'string') {
            st.setTopicNote(targetId, cmd.payload.note);
          }
          if (typeof cmd.payload.taskStatus === 'string') {
            st.setTopicTaskStatus(targetId, cmd.payload.taskStatus as TaskStatus);
          }
          if (Array.isArray(cmd.payload.addLabels)) {
            for (const lbl of cmd.payload.addLabels) {
              if (typeof lbl === 'string') st.addTopicLabel(targetId, lbl);
            }
          }
          st.showToast(t('mcp.toast.updatedTopic', { source: tag }));
        } else if (cmd.type === 'switch_view') {
          if (typeof cmd.payload.structure === 'string') {
            st.setStructure(cmd.payload.structure as StructureType);
          }
          if (typeof cmd.payload.linkDisplayMode === 'string') {
            st.setWorkbookLinkDisplayMode(
              cmd.payload.linkDisplayMode as 'inherit' | LinkDisplayMode
            );
          }
          st.showToast(t('mcp.toast.switchedView', { source: tag }));
        } else if (cmd.type === 'create_sheet') {
          const title = String(cmd.payload.title ?? t('sheet.agentCanvas'));
          st.addSheet(title);
          const md = typeof cmd.payload.markdown === 'string' ? cmd.payload.markdown : '';
          if (md.trim()) {
            const freshSheet = getActiveSheet(useWorkbookStore.getState().workbook);
            useWorkbookStore.getState().pasteStructuredText(md, freshSheet.rootTopicId);
          }
          st.showToast(t('mcp.toast.createdSheet', { source: tag, title }));
        }
      } catch {
        // ignore malformed commands
      }
    };

    // Phase 12: New workbook created remotely by MCP Agent
    const handleWorkbookCreated = (event: MessageEvent<string>) => {
      try {
        const data = JSON.parse(event.data) as {
          source?: string;
          openInUi?: boolean;
          rootTopicId?: string;
          workbook?: Workbook;
        };
        if (!data.workbook) return;
        const sourceName = data.source || 'MCP Agent';
        useWorkbookStore.getState().registerRemoteCreatedWorkbook(data.workbook, {
          source: sourceName,
          openInUi: data.openInUi !== false,
        });
        const activeSheet = getActiveSheet(data.workbook);
        const now = Date.now();
        usePresenceStore.getState().pushAgentPulse({
          id: `sse_agent_wb_${data.workbook.id}_${now}`,
          agentName: sourceName,
          workbookId: data.workbook.id,
          sheetId: activeSheet.id,
          topicId: data.rootTopicId ?? (hasRootTopic(activeSheet) ? activeSheet.rootTopicId : ''),
          actionLabel: t('mcp.activity.creatingWorkbook'),
          color: '#8B5CF6',
          timestamp: now,
          expiresAt: now + 4500,
        });
      } catch {
        // ignore
      }
    };

    // Custom themes updated remotely by MCP Agent (jotbrink_apply_theme_palette)
    const handleSettingsUpdated = (event: MessageEvent<string>) => {
      try {
        const data = JSON.parse(event.data) as {
          source?: string;
          customThemes?: MindMapTheme[];
        };
        if (Array.isArray(data.customThemes)) {
          useSettingsStore.getState().updateSettings({ customThemes: data.customThemes });
          useWorkbookStore
            .getState()
            .showToast(t('mcp.toast.appliedTheme', { source: data.source || 'MCP Agent' }));
        }
      } catch {
        // ignore
      }
    };

    // MCP1: On-demand SVG -> PNG preview rendering requested by export_canvas_snapshot
    const handledPreviewRequests = new Set<string>();
    const handleRenderPreviewRequest = (event: MessageEvent<string>) => {
      void (async () => {
        try {
          const data = JSON.parse(event.data) as {
            requestId?: string;
            workbookId?: string;
            sheetId?: string;
            revision?: number;
            svgContent?: string;
          };
          const requestId = typeof data.requestId === 'string' ? data.requestId.trim() : '';
          if (!requestId || handledPreviewRequests.has(requestId)) return;
          handledPreviewRequests.add(requestId);
          if (handledPreviewRequests.size > 64) {
            const oldest = handledPreviewRequests.values().next().value;
            if (oldest) handledPreviewRequests.delete(oldest);
          }

          if (!data.workbookId || !data.sheetId || !data.svgContent) {
            await fetch('/api/bridge/canvas-preview', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ requestId, error: 'missing_svg_content' }),
            }).catch(() => {});
            return;
          }

          const pngDataUrl = await renderSvgToPngDataUrl(data.svgContent, {
            scale: 2,
            maxDimension: 2048,
          });
          await fetch('/api/bridge/canvas-preview', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              requestId,
              workbookId: data.workbookId,
              sheetId: data.sheetId,
              revision: typeof data.revision === 'number' ? data.revision : 0,
              pngDataUrl,
            }),
          });
        } catch {
          try {
            const parsed = JSON.parse(event.data) as { requestId?: string };
            if (parsed.requestId) {
              await fetch('/api/bridge/canvas-preview', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ requestId: parsed.requestId, error: 'render_failed' }),
              }).catch(() => {});
            }
          } catch {
            // ignore
          }
        }
      })();
    };

    source.addEventListener('connected', handleConnected);
    source.addEventListener('presence', handlePresence as EventListener);
    source.addEventListener('workbook_op', handleWorkbookOp as EventListener);
    source.addEventListener('workbook_sync', handleWorkbookSync as EventListener);
    source.addEventListener('workbook_created', handleWorkbookCreated as EventListener);
    source.addEventListener('settings_updated', handleSettingsUpdated as EventListener);
    source.addEventListener('render_preview_request', handleRenderPreviewRequest as EventListener);
    source.addEventListener('command', handleCommand as EventListener);
    source.onerror = handleError;
    source.onopen = handleConnected;

    return () => {
      source?.close();
      useWorkbookStore.getState().setCollabStatus({ connected: false });
    };
  }, [initialized, clientId, sseReconnectEpoch, pushPresence]);

  // 3. Legacy tabs also broadcast rejected writes. Use the message only as a refresh hint.
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    let channel: BroadcastChannel | null = null;
    try {
      let closed = false;
      channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
      channel.onmessage = (ev: MessageEvent) => {
        const msg = ev.data as {
          type?: string;
          originClientId?: string;
          workbookId?: string;
          revision?: number;
          workbook?: Workbook;
        };
        if (
          msg?.type !== 'workbook_updated' ||
          !msg.workbook ||
          msg.originClientId === clientId
        ) {
          return;
        }
        const id = msg.workbook.id;
        const state = useWorkbookStore.getState();
        if (!id || (state.workbook.id !== id && !state.openWorkbooks[id])) return;
        void fetchWorkbookFromDiskDetailed(id).then((result) => {
          if (closed || result.status !== 'ok' || !result.workbook) return;
          useWorkbookStore.getState().applyRemoteWorkbookSync(result.workbook, {
            source: t('mcp.source.sameDeviceTab'),
            isAgentOp: false,
          });
        });
      };
      return () => {
        closed = true;
        channel?.close();
      };
    } catch {
      channel?.close();
    }
  }, [clientId]);

  return collabStatus;
}
