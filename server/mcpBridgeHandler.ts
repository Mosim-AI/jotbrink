import { createHash } from 'node:crypto';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isDeepStrictEqual } from 'node:util';
import { allowDataRequest, allowLocalMcpWrite, type TrustedProxyOrigins } from './endpointPermissions.ts';
import {
  isAllowedLoopbackRequestOrigin,
  isAllowedRequestOrigin,
  isDirectLoopbackRequest,
} from './requestSecurity.ts';
import { nanoid } from 'nanoid';
import { APP_VERSION } from '../src/core/appVersion.ts';
import { resolveDataBaseDir } from './dataPaths.ts';
import {
  applyAtomicOpToWorkbook,
  mergeWorkbooksThreeWay,
  type BridgeCommandType,
} from '../src/core/collabSync.ts';
import {
  analyzeSheetInkAnnotations,
  formatInkAnalysisMarkdown,
  type SheetInkAnalysisReport,
} from '../src/core/inkAnalysis.ts';
import { resolveSheetInkLayers } from '../src/core/inkStrokes.ts';
import { computeSheetLayout } from '../src/core/layout/mindMapLayout.ts';
import { getThemeById } from '../src/core/themes.ts';
import {
  deriveThemeFromPalette,
  parsePaletteInput,
  type ThemeVariantMode,
} from '../src/core/themeGenerator.ts';
import {
  collectWorkbookLabelStats,
  createBlankWorkbook,
  getActiveSheet,
  insertParsedForestUnder,
  searchWorkbookMatches,
  type WorkbookLabelStat,
} from '../src/core/treeOps.ts';
import type {
  FilterPreset,
  LogicLineStyle,
  MindMapTheme,
  StructureType,
  Workbook,
} from '../src/core/types.ts';
import { generateSvgString } from '../src/io/exportSvg.ts';
import { exportSheetToMarkdown, parseMarkdownToForest } from '../src/io/markdownCodec.ts';
import { createSnapshotOnDisk, getDefaultHistoryBaseDir } from './historyHandler.ts';
import { broadcastAgentActivityPulse } from './realtimeCollabHub.ts';
import {
  getDefaultSettingsFilePath,
  readSettingsFromDisk,
  writeSettingsToDisk,
} from './settingsHandler.ts';
import { MAX_PUSH_PAYLOAD_BYTES } from '../src/core/workbookPayload.ts';
import {
  getDefaultWorkbooksDir,
  listWorkbooksFromDisk,
  readWorkbookFromDisk,
  onWorkbookDeleted,
  withWorkbookWrite,
  MAX_WORKBOOK_PAYLOAD_BYTES,
  PayloadTooLargeError,
  readBoundedJsonBody,
  sendPayloadTooLarge,
} from './workbooksHandler.ts';

export interface BridgeTopicSummary {
  id: string;
  title: string;
  parentId: string | null;
  collapsed?: boolean;
  hasLink?: boolean;
  linkUrl?: string;
  labels?: string[];
  markers?: string[];
  taskStatus?: string;
  hasNote?: boolean;
  notePreview?: string;
  calloutText?: string;
  callout?: {
    text: string;
    bgColor?: string;
    textColor?: string;
  };
  isFloating?: boolean;
  logicSide?: 'left' | 'right';
}

export interface BridgeSheetMeta {
  id: string;
  title: string;
  isActive: boolean;
  structure: string;
  topicCount: number;
  inkLayerCount: number;
}

export interface BridgeStateSnapshot {
  workbookId: string;
  workbookName: string;
  activeSheetId: string;
  activeSheetTitle: string;
  structure: string;
  logicLineStyle?: string;
  themeId?: string;
  handDrawn?: boolean;
  linkDisplayMode: string;
  selectedTopicId: string | null;
  selectedTopicTitle: string | null;
  markdown: string;
  topics: BridgeTopicSummary[];
  sheets?: BridgeSheetMeta[];
  labelStats?: WorkbookLabelStat[];
  annotations?: {
    boundaries: Array<{ id: string; topicId: string; title?: string }>;
    summaries: Array<{ id: string; parentTopicId: string; range: [number, number]; title: string }>;
    relationships: Array<{
      id: string;
      sourceTopicId: string;
      targetTopicId: string;
      title?: string;
      arrowMode?: string;
    }>;
  };
  inkAnalysis?: SheetInkAnalysisReport;
  revision?: number;
  updatedAt: number;
}

export interface BridgeCommandEvent {
  id: string;
  type: BridgeCommandType;
  targetWorkbookId: string | null;
  source?: string;
  payload: Record<string, unknown>;
  createdAt: number;
}

export interface BridgeOpLogEntry {
  id: string;
  workbookId: string;
  revision: number;
  source: string;
  type: string;
  summary: string;
  createdAt: number;
}

export interface BridgeClientSession {
  clientId: string;
  sessionId: string;
  write: (chunk: string) => void;
  close?: () => void;
  activeWorkbookId: string | null;
  openWorkbookIds: Set<string>;
  selectedTopicByWorkbook: Record<string, string | null>;
  lastFocusAt: number;
  lastSeenAt: number;
  connectedAt: number;
}

export interface BridgeHealthClientInfo {
  clientId: string;
  sessionId: string;
  activeWorkbookId: string | null;
  openWorkbookIds: string[];
  connectedAt: number;
  lastSeenAt: number;
  lastFocusAt: number;
}

export interface McpBundleStatus {
  ready: boolean;
  mtime: string | null;
  newestSourceMtime: string | null;
  stale: boolean;
}

export interface BridgePreviewCacheEntry {
  workbookId: string;
  sheetId: string;
  revision: number;
  updatedAt: number;
  bytes: number;
}

export type PngUnavailableReason =
  | 'no_browser_client'
  | 'no_browser_preview'
  | 'render_timeout'
  | 'stale_preview';

export interface BridgeHealthStatus {
  ok: true;
  status: 'healthy';
  version: string;
  uptimeMs: number;
  connectedClients: number;
  activeWorkbookId: string | null;
  bundle: McpBundleStatus;
  exportsDir: string | null;
  previews: BridgePreviewCacheEntry[];
  clients: BridgeHealthClientInfo[];
}

export interface OpenWorkbookPresence {
  workbookId: string;
  workbookName: string;
  revision: number;
  isActive: boolean;
  openInWindows: number;
  selectedTopicId: string | null;
  selectedTopicTitle: string | null;
  sheetCount?: number;
  inkLayerCount?: number;
  labelCount?: number;
  updatedAt: number;
}

const clients = new Map<string, BridgeClientSession>();
const snapshotsByWorkbook = new Map<string, BridgeStateSnapshot>();
const authoritativeWorkbooks = new Map<string, Workbook>();
const confirmedPushBases = new Map<string, string>();
const MAX_CONFIRMED_PUSH_BASES = 128;
const opLogByWorkbook = new Map<string, BridgeOpLogEntry[]>();
const canvasPreviewsByKey = new Map<
  string,
  { pngDataUrl: string; revision: number; updatedAt: number }
>();
interface PendingPreviewRender {
  requestId: string;
  workbookId: string;
  sheetId: string;
  minRevision: number;
  resolve: (result: { pngDataUrl: string | null; failed?: boolean; timedOut?: boolean }) => void;
  timer: ReturnType<typeof setTimeout>;
}
const pendingPreviewRenders = new Map<string, PendingPreviewRender>();
let latestFocusedWorkbookId: string | null = null;
onWorkbookDeleted((id) => {
  authoritativeWorkbooks.delete(id);
  snapshotsByWorkbook.delete(id);
  opLogByWorkbook.delete(id);
  if (latestFocusedWorkbookId === id) latestFocusedWorkbookId = null;
});

const __bridgeDir = path.dirname(fileURLToPath(import.meta.url));
export const RESOLVED_MCP_SERVER_PATH = path.resolve(__bridgeDir, 'mcpServer.ts');
export const RESOLVED_PROJECT_ROOT = path.resolve(__bridgeDir, '..');
export const RESOLVED_BUNDLED_MCP_SERVER_PATH = path.resolve(
  RESOLVED_PROJECT_ROOT,
  'dist',
  'mcp',
  'server.mjs'
);
const RESOLVED_BUILD_MCP_SCRIPT_PATH = path.resolve(
  RESOLVED_PROJECT_ROOT,
  'scripts',
  'build-mcp-server.mjs'
);
const bridgeStartedAt = Date.now();

export function getMcpBundleStatus(): McpBundleStatus {
  let bundleMtimeMs: number | null = null;
  try {
    if (fsSync.existsSync(RESOLVED_BUNDLED_MCP_SERVER_PATH)) {
      bundleMtimeMs = fsSync.statSync(RESOLVED_BUNDLED_MCP_SERVER_PATH).mtimeMs;
    }
  } catch {
    bundleMtimeMs = null;
  }

  let newestSourceMtimeMs: number | null = null;
  for (const srcPath of [
    RESOLVED_MCP_SERVER_PATH,
    RESOLVED_BUILD_MCP_SCRIPT_PATH,
    path.join(RESOLVED_PROJECT_ROOT, 'package.json'),
    path.join(RESOLVED_PROJECT_ROOT, 'src', 'core', 'appVersion.ts'),
  ]) {
    try {
      if (fsSync.existsSync(srcPath)) {
        const mtimeMs = fsSync.statSync(srcPath).mtimeMs;
        if (newestSourceMtimeMs === null || mtimeMs > newestSourceMtimeMs) {
          newestSourceMtimeMs = mtimeMs;
        }
      }
    } catch {
      // ignore
    }
  }

  const ready = bundleMtimeMs !== null;
  const stale =
    !ready ||
    (newestSourceMtimeMs !== null && bundleMtimeMs !== null && newestSourceMtimeMs > bundleMtimeMs + 1000);

  return {
    ready,
    mtime: bundleMtimeMs !== null ? new Date(bundleMtimeMs).toISOString() : null,
    newestSourceMtime:
      newestSourceMtimeMs !== null ? new Date(newestSourceMtimeMs).toISOString() : null,
    stale,
  };
}

export function getDefaultExportsDir(): string {
  return path.join(resolveDataBaseDir(), 'exports');
}

export function resetBridgeCoordinatorForTests(): void {
  clients.clear();
  snapshotsByWorkbook.clear();
  authoritativeWorkbooks.clear();
  confirmedPushBases.clear();
  opLogByWorkbook.clear();
  canvasPreviewsByKey.clear();
  for (const pending of pendingPreviewRenders.values()) {
    clearTimeout(pending.timer);
    pending.resolve({ pngDataUrl: null, failed: true });
  }
  pendingPreviewRenders.clear();
  latestFocusedWorkbookId = null;
}

function settlePendingPreviewRenders(params: {
  requestId?: string;
  workbookId?: string;
  sheetId?: string;
  revision?: number;
  pngDataUrl?: string | null;
  failed?: boolean;
}): void {
  if (params.requestId) {
    const direct = pendingPreviewRenders.get(params.requestId);
    if (direct) {
      pendingPreviewRenders.delete(params.requestId);
      clearTimeout(direct.timer);
      direct.resolve({ pngDataUrl: params.pngDataUrl ?? null, failed: params.failed });
    }
  }
  if (params.pngDataUrl && params.workbookId && params.sheetId) {
    const rev = params.revision ?? 0;
    for (const [reqId, pending] of Array.from(pendingPreviewRenders.entries())) {
      if (
        pending.workbookId === params.workbookId &&
        pending.sheetId === params.sheetId &&
        rev >= pending.minRevision
      ) {
        pendingPreviewRenders.delete(reqId);
        clearTimeout(pending.timer);
        pending.resolve({ pngDataUrl: params.pngDataUrl });
      }
    }
  }
}

async function requestBrowserPreviewRender(params: {
  workbookId: string;
  sheetId: string;
  revision: number;
  svgContent: string;
  timeoutMs?: number;
}): Promise<{
  pngDataUrl: string | null;
  reason?: PngUnavailableReason;
}> {
  if (clients.size === 0) {
    return { pngDataUrl: null, reason: 'no_browser_client' };
  }

  const subscribers = getSubscribersForWorkbook(params.workbookId);
  const targets =
    subscribers.length > 0
      ? subscribers
      : (() => {
          const best = getMostRecentlyFocusedClient();
          return best ? [best] : Array.from(clients.values());
        })();

  const requestId = `prv_${nanoid(8)}`;
  const timeoutMs = Math.max(200, Math.min(10_000, params.timeoutMs ?? 4000));

  let sentCount = 0;
  for (const session of targets) {
    if (
      sendSseEventToSession(session, 'render_preview_request', {
        requestId,
        workbookId: params.workbookId,
        sheetId: params.sheetId,
        revision: params.revision,
        svgContent: params.svgContent,
      })
    ) {
      sentCount++;
    }
  }

  if (sentCount === 0) {
    return { pngDataUrl: null, reason: 'no_browser_client' };
  }

  const outcome = await new Promise<{
    pngDataUrl: string | null;
    failed?: boolean;
    timedOut?: boolean;
  }>((resolve) => {
    const timer = setTimeout(() => {
      pendingPreviewRenders.delete(requestId);
      resolve({ pngDataUrl: null, timedOut: true });
    }, timeoutMs);
    pendingPreviewRenders.set(requestId, {
      requestId,
      workbookId: params.workbookId,
      sheetId: params.sheetId,
      minRevision: params.revision,
      resolve,
      timer,
    });
  });

  if (outcome.pngDataUrl) {
    return { pngDataUrl: outcome.pngDataUrl };
  }
  if (outcome.timedOut) {
    return { pngDataUrl: null, reason: 'render_timeout' };
  }
  return { pngDataUrl: null, reason: 'no_browser_preview' };
}


function buildSnapshotFromWorkbook(
  wb: Workbook,
  selectedTopicId?: string | null,
  options: { sheetId?: string | null; includeDetails?: boolean } = {}
): BridgeStateSnapshot {
  const sheet =
    (options.sheetId ? wb.sheets.find((s) => s.id === options.sheetId) : undefined) ??
    getActiveSheet(wb);
  const resolvedSelected =
    selectedTopicId && sheet.topics[selectedTopicId]
      ? selectedTopicId
      : sheet.rootTopicId && sheet.topics[sheet.rootTopicId]
        ? sheet.rootTopicId
        : null;
  const floatingSet = new Set((sheet.floatingTopics ?? []).map((f) => f.topicId));
  const includeDetails = options.includeDetails ?? false;

  const base: BridgeStateSnapshot = {
    workbookId: wb.id,
    workbookName: wb.name,
    activeSheetId: sheet.id,
    activeSheetTitle: sheet.title,
    structure: sheet.structure,
    logicLineStyle: sheet.logicLineStyle ?? 'elbow',
    themeId: sheet.themeId,
    handDrawn: Boolean(sheet.handDrawn),
    linkDisplayMode: wb.linkSettings.displayMode,
    selectedTopicId: resolvedSelected,
    selectedTopicTitle: resolvedSelected ? sheet.topics[resolvedSelected]?.title ?? null : null,
    markdown: exportSheetToMarkdown(sheet),
    topics: Object.values(sheet.topics).map((t) => ({
      id: t.id,
      title: t.title,
      parentId: t.parentId,
      collapsed: Boolean(t.collapsed),
      hasLink: Boolean(t.link),
      linkUrl: t.link?.url,
      ...(t.labels?.length ? { labels: t.labels } : {}),
      ...(t.markers?.length ? { markers: t.markers } : {}),
      ...(t.taskStatus && t.taskStatus !== 'none' ? { taskStatus: t.taskStatus } : {}),
      ...(t.note?.trim()
        ? {
            hasNote: true,
            ...(includeDetails ? { notePreview: t.note.trim().slice(0, 180) } : {}),
          }
        : {}),
      ...(t.callout?.text
        ? {
            calloutText: t.callout.text,
            callout: {
              text: t.callout.text,
              ...(t.callout.bgColor ? { bgColor: t.callout.bgColor } : {}),
              ...(t.callout.textColor ? { textColor: t.callout.textColor } : {}),
            },
          }
        : {}),
      ...(floatingSet.has(t.id) ? { isFloating: true } : {}),
      ...(t.logicSide ? { logicSide: t.logicSide } : {}),
    })),
    sheets: wb.sheets.map((s) => ({
      id: s.id,
      title: s.title,
      isActive: s.id === wb.activeSheetId,
      structure: s.structure,
      topicCount: Object.keys(s.topics).length,
      inkLayerCount: resolveSheetInkLayers(s).length,
    })),
    revision: wb.revision ?? 0,
    updatedAt: wb.updatedAt || Date.now(),
  };

  if (includeDetails) {
    base.labelStats = collectWorkbookLabelStats(wb);
    base.annotations = {
      boundaries: (sheet.boundaries ?? []).map((b) => ({
        id: b.id,
        topicId: b.topicId,
        title: b.title,
      })),
      summaries: (sheet.summaries ?? []).map((s) => ({
        id: s.id,
        parentTopicId: s.parentTopicId,
        range: s.range,
        title: s.title,
      })),
      relationships: (sheet.relationships ?? []).map((r) => ({
        id: r.id,
        sourceTopicId: r.sourceTopicId,
        targetTopicId: r.targetTopicId,
        title: r.title,
        arrowMode: r.arrowMode ?? 'end',
      })),
    };
    base.inkAnalysis = analyzeSheetInkAnnotations(sheet);
  }

  return base;
}

function recordOpLog(entry: BridgeOpLogEntry): void {
  const list = opLogByWorkbook.get(entry.workbookId) ?? [];
  list.unshift(entry);
  if (list.length > 50) list.pop();
  opLogByWorkbook.set(entry.workbookId, list);
}

function getSubscribersForWorkbook(workbookId: string): BridgeClientSession[] {
  const matched: BridgeClientSession[] = [];
  for (const session of clients.values()) {
    if (session.openWorkbookIds.has(workbookId) || session.activeWorkbookId === workbookId) {
      matched.push(session);
    }
  }
  return matched;
}

function getMostRecentlyFocusedClient(): BridgeClientSession | null {
  let best: BridgeClientSession | null = null;
  for (const session of clients.values()) {
    if (!best || session.lastFocusAt > best.lastFocusAt) {
      best = session;
    }
  }
  return best;
}

function sendSseEventToSession(session: BridgeClientSession, eventName: string, data: unknown): boolean {
  try {
    session.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    session.lastSeenAt = Date.now();
    return true;
  } catch {
    if (clients.get(session.clientId) === session) {
      clients.delete(session.clientId);
    }
    try {
      session.close?.();
    } catch {
      // ignore close errors
    }
    return false;
  }
}

export function broadcastPresenceToAllClients(): void {
  const totalClients = clients.size;
  for (const session of Array.from(clients.values())) {
    const activeId = session.activeWorkbookId;
    const sameWorkbookPeers = activeId ? getSubscribersForWorkbook(activeId).length : 0;
    const activeRevision = activeId
      ? authoritativeWorkbooks.get(activeId)?.revision ??
        snapshotsByWorkbook.get(activeId)?.revision ??
        0
      : 0;
    sendSseEventToSession(session, 'presence', {
      connectedClients: totalClients,
      sameWorkbookPeers,
      activeWorkbookId: activeId,
      activeRevision,
    });
  }
}

export function registerClientSession(params: {
  clientId: string;
  write: (chunk: string) => void;
  close?: () => void;
  activeWorkbookId?: string | null;
  openWorkbookIds?: string[];
}): BridgeClientSession {
  const existing = clients.get(params.clientId);
  const openSet = new Set(
    (params.openWorkbookIds ?? []).map((id) => id.trim()).filter(Boolean)
  );
  if (params.activeWorkbookId) {
    openSet.add(params.activeWorkbookId);
    latestFocusedWorkbookId = params.activeWorkbookId;
  }
  const now = Date.now();
  const session: BridgeClientSession = {
    clientId: params.clientId,
    sessionId: `sess_${nanoid(8)}`,
    write: params.write,
    close: params.close,
    activeWorkbookId: params.activeWorkbookId ?? null,
    openWorkbookIds: openSet,
    selectedTopicByWorkbook: existing ? { ...existing.selectedTopicByWorkbook } : {},
    lastFocusAt: now,
    lastSeenAt: now,
    connectedAt: now,
  };
  clients.set(params.clientId, session);
  if (existing && existing !== session) {
    try {
      existing.close?.();
    } catch {
      // ignore cleanup error on replaced session
    }
  }
  broadcastPresenceToAllClients();
  return session;
}

export function removeClientSession(
  clientId: string,
  expectedSession?: BridgeClientSession
): void {
  const current = clients.get(clientId);
  if (!current) return;
  if (expectedSession && current !== expectedSession) {
    // Stale close event from an older replaced SSE socket — do NOT remove the newer active session!
    return;
  }
  if (clients.delete(clientId)) {
    broadcastPresenceToAllClients();
  }
}

export function getBridgeHealthStatus(): BridgeHealthStatus {
  const previews: BridgePreviewCacheEntry[] = Array.from(canvasPreviewsByKey.entries()).map(
    ([key, entry]) => {
      const sepIdx = key.indexOf(':');
      const workbookId = sepIdx >= 0 ? key.slice(0, sepIdx) : key;
      const sheetId = sepIdx >= 0 ? key.slice(sepIdx + 1) : '';
      const rawB64 = entry.pngDataUrl.startsWith('data:image/png;base64,')
        ? entry.pngDataUrl.slice('data:image/png;base64,'.length)
        : entry.pngDataUrl;
      return {
        workbookId,
        sheetId,
        revision: entry.revision,
        updatedAt: entry.updatedAt,
        bytes: Math.floor((rawB64.length * 3) / 4),
      };
    }
  );
  return {
    ok: true,
    status: 'healthy',
    version: APP_VERSION,
    uptimeMs: Math.max(0, Date.now() - bridgeStartedAt),
    connectedClients: clients.size,
    activeWorkbookId: resolveTargetWorkbookId(),
    bundle: getMcpBundleStatus(),
    exportsDir: getDefaultExportsDir(),
    previews,
    clients: Array.from(clients.values()).map((s) => ({
      clientId: s.clientId,
      sessionId: s.sessionId,
      activeWorkbookId: s.activeWorkbookId,
      openWorkbookIds: Array.from(s.openWorkbookIds),
      connectedAt: s.connectedAt,
      lastSeenAt: s.lastSeenAt,
      lastFocusAt: s.lastFocusAt,
    })),
  };
}

export function updateClientPresence(params: {
  clientId?: string;
  activeWorkbookId?: string | null;
  openWorkbookIds?: string[];
  focused?: boolean;
  snapshot?: BridgeStateSnapshot;
}): void {
  const snap = params.snapshot;
  const activeWbId = params.activeWorkbookId ?? snap?.workbookId ?? null;

  if (snap?.workbookId) {
    const knownRev = authoritativeWorkbooks.get(snap.workbookId)?.revision ?? snap.revision ?? 0;
    snapshotsByWorkbook.set(snap.workbookId, {
      ...snap,
      revision: Math.max(knownRev, snap.revision ?? 0),
      updatedAt: Date.now(),
    });
  }

  if (activeWbId && (params.focused !== false || !latestFocusedWorkbookId)) {
    latestFocusedWorkbookId = activeWbId;
  }

  if (params.clientId && clients.has(params.clientId)) {
    const session = clients.get(params.clientId)!;
    const now = Date.now();
    session.lastSeenAt = now;
    if (activeWbId) session.activeWorkbookId = activeWbId;
    if (Array.isArray(params.openWorkbookIds)) {
      session.openWorkbookIds = new Set(params.openWorkbookIds.filter(Boolean));
      if (session.activeWorkbookId) session.openWorkbookIds.add(session.activeWorkbookId);
    } else if (activeWbId) {
      session.openWorkbookIds.add(activeWbId);
    }
    if (snap?.workbookId) {
      session.selectedTopicByWorkbook[snap.workbookId] = snap.selectedTopicId;
    }
    if (params.focused !== false) {
      session.lastFocusAt = now;
    }
    broadcastPresenceToAllClients();
  }
}

async function loadAuthoritativeWorkbook(
  workbookId: string,
  workbooksDir = getDefaultWorkbooksDir()
): Promise<Workbook | null> {
  const cached = authoritativeWorkbooks.get(workbookId);
  if (cached) return cached;
  const fromDisk = await readWorkbookFromDisk(workbookId, workbooksDir);
  // Only a committed writer publishes authoritative state. An earlier cold
  // read finishing after a write or delete must not repopulate that cache.
  return authoritativeWorkbooks.get(workbookId) ?? fromDisk;
}

export function resolveTargetWorkbookId(explicitWorkbookId?: string | null): string | null {
  if (explicitWorkbookId && explicitWorkbookId.trim()) {
    return explicitWorkbookId.trim();
  }
  const focusedClient = getMostRecentlyFocusedClient();
  if (focusedClient?.activeWorkbookId) {
    return focusedClient.activeWorkbookId;
  }
  if (latestFocusedWorkbookId) {
    return latestFocusedWorkbookId;
  }
  const firstSnap = snapshotsByWorkbook.keys().next().value;
  return firstSnap ?? null;
}

export async function listOpenWorkbooksStatus(
  workbooksDir = getDefaultWorkbooksDir()
): Promise<{
  connectedClients: number;
  activeWorkbookId: string | null;
  workbooks: OpenWorkbookPresence[];
}> {
  const activeId = resolveTargetWorkbookId();
  const byId = new Map<string, OpenWorkbookPresence>();

  // 1. Include all workbooks currently known by live browser tabs
  for (const [wbId, snap] of snapshotsByWorkbook.entries()) {
    byId.set(wbId, {
      workbookId: wbId,
      workbookName: snap.workbookName,
      revision: authoritativeWorkbooks.get(wbId)?.revision ?? snap.revision ?? 0,
      isActive: wbId === activeId,
      openInWindows: getSubscribersForWorkbook(wbId).length,
      selectedTopicId: snap.selectedTopicId,
      selectedTopicTitle: snap.selectedTopicTitle,
      updatedAt: snap.updatedAt,
    });
  }

  // 2. Also include any workbook registered in client openWorkbookIds or on disk
  const diskList = await listWorkbooksFromDisk(workbooksDir);
  for (const wb of diskList.workbooks) {
    const subs = getSubscribersForWorkbook(wb.id).length;
    const existing = byId.get(wb.id);
    const totalInkLayers = wb.sheets.reduce((acc, s) => acc + resolveSheetInkLayers(s).length, 0);
    const labelCount = collectWorkbookLabelStats(wb).length;
    if (existing) {
      existing.openInWindows = Math.max(existing.openInWindows, subs);
      existing.revision = Math.max(existing.revision, wb.revision ?? 0);
      existing.sheetCount = wb.sheets.length;
      existing.inkLayerCount = totalInkLayers;
      existing.labelCount = labelCount;
    } else {
      const sheet = getActiveSheet(wb);
      byId.set(wb.id, {
        workbookId: wb.id,
        workbookName: wb.name,
        revision: authoritativeWorkbooks.get(wb.id)?.revision ?? wb.revision ?? 1,
        isActive: wb.id === activeId,
        openInWindows: subs,
        selectedTopicId: sheet.rootTopicId && sheet.topics[sheet.rootTopicId] ? sheet.rootTopicId : null,
        selectedTopicTitle: sheet.rootTopicId ? sheet.topics[sheet.rootTopicId]?.title ?? null : null,
        sheetCount: wb.sheets.length,
        inkLayerCount: totalInkLayers,
        labelCount,
        updatedAt: wb.updatedAt,
      });
    }
  }

  const workbooks = Array.from(byId.values()).sort((a, b) => {
    if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
    if (a.openInWindows !== b.openInWindows) return b.openInWindows - a.openInWindows;
    return b.updatedAt - a.updatedAt;
  });

  return {
    connectedClients: clients.size,
    activeWorkbookId: activeId,
    workbooks,
  };
}

class WorkbookPushConflict extends Error {}

function workbookContent(workbook: Workbook) {
  const { revision: _revision, updatedAt: _updatedAt, ...content } = workbook;
  return content;
}

function workbookFingerprint(workbook: Workbook): string {
  const json = JSON.stringify(workbookContent(workbook), (_key, value: unknown) => {
    if (!isJsonObject(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]));
  });
  return createHash('sha256').update(json).digest('hex');
}

function pushBaseKey(dir: string, id: string, revision: number): string {
  return JSON.stringify([path.resolve(dir), id, revision]);
}

function rememberPushBase(dir: string, workbook: Workbook, fingerprint: string): void {
  const key = pushBaseKey(dir, workbook.id, workbook.revision ?? 0);
  confirmedPushBases.delete(key);
  confirmedPushBases.set(key, fingerprint);
  if (confirmedPushBases.size > MAX_CONFIRMED_PUSH_BASES) {
    const oldest = confirmedPushBases.keys().next().value;
    if (oldest !== undefined) confirmedPushBases.delete(oldest);
  }
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function samePersistedValue(left: unknown, right: unknown): boolean {
  if (isDeepStrictEqual(left, right)) return true;
  if (isJsonObject(left) && isJsonObject(right)) {
    const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
    for (const key of keys) {
      const a = Object.hasOwn(left, key) ? left[key] : undefined;
      const b = Object.hasOwn(right, key) ? right[key] : undefined;
      if (!samePersistedValue(a, b)) return false;
    }
    return true;
  }
  return false;
}

function stringIds(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(id => typeof id === 'string');
}

function preservesOrder(base: string[], side: string[], result: string[]): boolean {
  const baseIds = new Set(base);
  const resultIds = new Set(result);
  const surviving = side.filter(id => resultIds.has(id));
  const survivingIds = new Set(surviving);
  if (isDeepStrictEqual(surviving, base.filter(id => survivingIds.has(id)))) return true;
  return isDeepStrictEqual(surviving, result.filter(id => survivingIds.has(id))) &&
    side.every(id => baseIds.has(id) || resultIds.has(id));
}

// The merger can pick a winner or omit an unsupported field. Verify the
// proposed data, including shared values that both drafts expect to retain.
function isLosslessPushMerge(
  base: unknown, local: unknown, remote: unknown, result: unknown, field = ''
): boolean {
  if (isJsonObject(base) && isJsonObject(local) && isJsonObject(remote) && isJsonObject(result)) {
    const values = [base, local, remote, result];
    const keys = new Set(values.flatMap(Object.keys));
    for (const key of keys) {
      const [b, l, r, m] = values.map(value => Object.hasOwn(value, key) ? value[key] : undefined);
      if (!isLosslessPushMerge(b, l, r, m, key)) return false;
    }
    return true;
  }
  if (['floatingTopics', 'boundaries', 'summaries', 'relationships', 'strokes', 'inkLayers', 'markers', 'labels'].includes(field) &&
    [base, local, remote, result].every(value => value === undefined || (Array.isArray(value) && value.length === 0))) {
    return true;
  }
  if (samePersistedValue(local, remote)) return samePersistedValue(local, result);
  if (samePersistedValue(base, local)) return samePersistedValue(remote, result);
  if (samePersistedValue(base, remote)) return samePersistedValue(local, result);
  if ((field === 'childrenIds' || field === 'sheetOrder') &&
    stringIds(base) && stringIds(local) && stringIds(remote) && stringIds(result)) {
    const localIds = new Set(local);
    const remoteIds = new Set(remote);
    const removed = new Set(base.filter(id => !localIds.has(id) || !remoteIds.has(id)));
    const expected = new Set([...local, ...remote].filter(id => !removed.has(id)));
    return result.length === expected.size && isDeepStrictEqual(new Set(result), expected) &&
      preservesOrder(base, local, result) && preservesOrder(base, remote, result);
  }
  return false;
}

// Preserve fields the shared graph merger does not carry into its result.
function completeWorkbookMerge(base: Workbook, draft: Workbook, current: Workbook, result: Workbook): void {
  const choose = <T>(original: T, local: T, remote: T): T =>
    isDeepStrictEqual(original, local) ? remote : local;
  result.extensions = choose(base.extensions, draft.extensions, current.extensions);
  const sheets = [base, draft, current].map(wb => new Map(wb.sheets.map(sheet => [sheet.id, sheet])));
  for (const merged of result.sheets) {
    const [b, l, r] = sheets.map(byId => byId.get(merged.id));
    merged.extensions = choose(b?.extensions, l?.extensions, r?.extensions);
    for (const [id, topic] of Object.entries(merged.topics)) {
      topic.createdAt = choose(b?.topics[id]?.createdAt, l?.topics[id]?.createdAt, r?.topics[id]?.createdAt);
      topic.extensions = choose(b?.topics[id]?.extensions, l?.topics[id]?.extensions, r?.topics[id]?.extensions);
    }
  }
}

function workbookMergeContent(workbook: Workbook) {
  const { sheets, ...content } = workbookContent(workbook);
  return {
    ...content,
    sheetOrder: sheets.map(sheet => sheet.id),
    sheets: Object.fromEntries(sheets.map(sheet => [sheet.id, sheet])),
  };
}

/**
 * L2 browser tab revision push (with optimistic baseRevision locking and automatic 3-way topic merge);
 * writes to disk and notifies only other windows subscribed to the same workbookId.
 */
export async function pushWorkbookRevision(
  params: {
    clientId: string;
    workbook: Workbook;
    baseRevision: number;
    baseWorkbook?: Workbook | null;
  },
  workbooksDir = getDefaultWorkbooksDir()
): Promise<{
  ok: true;
  merged: boolean;
  revision: number;
  workbook: Workbook;
  deliveredPeers: number;
}> {
  const { clientId, workbook, baseRevision, baseWorkbook } = params;
  return withWorkbookWrite(workbook.id, workbooksDir, async (serverWb, commit) => {
    const serverRev = serverWb?.revision ?? 0;

    let finalWb: Workbook;
    let merged = false;

    if (!Number.isSafeInteger(baseRevision) || baseRevision < 0 || baseRevision > serverRev) {
      throw new WorkbookPushConflict();
    }

    if (serverWb) {
      const currentFingerprint = workbookFingerprint(serverWb);
      rememberPushBase(workbooksDir, serverWb, currentFingerprint);
      if (currentFingerprint === workbookFingerprint(workbook)) {
        return { ok: true, merged: false, revision: serverRev, workbook: serverWb, deliveredPeers: 0 };
      }

      if (baseWorkbook || baseRevision !== serverRev) {
        const expected = confirmedPushBases.get(pushBaseKey(workbooksDir, workbook.id, baseRevision));
        if (!baseWorkbook || !expected || workbookFingerprint(baseWorkbook) !== expected) {
          throw new WorkbookPushConflict();
        }
      }
    }

    if (serverWb && baseWorkbook && serverRev > baseRevision) {
      const proposal = mergeWorkbooksThreeWay(baseWorkbook, workbook, serverWb).merged;
      completeWorkbookMerge(baseWorkbook, workbook, serverWb, proposal);
      if (!isLosslessPushMerge(
        workbookMergeContent(baseWorkbook),
        workbookMergeContent(workbook),
        workbookMergeContent(serverWb),
        workbookMergeContent(proposal)
      )) {
        throw new WorkbookPushConflict();
      }
      finalWb = proposal;
      merged = true;
    } else {
      finalWb = {
        ...workbook,
        revision: serverRev + 1,
        updatedAt: Date.now(),
      };
    }

    // A two-version request must not allow a single oversized workbook onto disk.
    // Check the final result too, since a merge can grow beyond either input.
    if (Buffer.byteLength(JSON.stringify(finalWb)) > MAX_WORKBOOK_PAYLOAD_BYTES) {
      throw new PayloadTooLargeError(MAX_WORKBOOK_PAYLOAD_BYTES);
    }
    // A failed write must not become the base revision for the next queued push.
    await commit(finalWb);
    authoritativeWorkbooks.set(finalWb.id, finalWb);

    const existingSnap = snapshotsByWorkbook.get(finalWb.id);
    snapshotsByWorkbook.set(
      finalWb.id,
      buildSnapshotFromWorkbook(finalWb, existingSnap?.selectedTopicId)
    );

    // Notify ONLY OTHER connected windows subscribed to this exact workbookId
    const subscribers = getSubscribersForWorkbook(finalWb.id);
    let deliveredPeers = 0;
    for (const sub of subscribers) {
      if (sub.clientId === clientId) continue;
      if (
        sendSseEventToSession(sub, 'workbook_sync', {
          originClientId: clientId,
          workbookId: finalWb.id,
          revision: finalWb.revision ?? 1,
          merged,
          workbook: finalWb,
        })
      ) {
        deliveredPeers++;
      }
    }

    broadcastPresenceToAllClients();

    return {
      ok: true,
      merged,
      revision: finalWb.revision ?? 1,
      workbook: finalWb,
      deliveredPeers,
    };
  }, { allowMissingDirectory: baseRevision === 0 });
}

/**
 * L2 server-authoritative execution for external MCP / Agent atomic commands:
 * 1. Resolves the exact target workbookId (never broadcasts to unrelated files)
 * 2. Executes in a per-workbook serial queue (concurrent Agent writes stay 100% conflict-free)
 * 3. Creates a disk pre-mcp safety snapshot before mutating
 * 4. Persists to disk and pushes updates only to windows subscribed to that workbookId
 */
export async function executeAuthoritativeAgentCommand(
  params: {
    type: BridgeCommandType;
    payload: Record<string, unknown>;
    source?: string;
    workbookId?: string | null;
  },
  options: {
    workbooksDir?: string;
    historyDir?: string;
  } = {}
): Promise<{
  ok: true;
  commandId: string;
  targetWorkbookId: string | null;
  revision: number | null;
  deliveredClients: number;
  appliedOnServer: boolean;
  summary: string;
  queued: boolean;
  warning?: string;
  meta?: Record<string, unknown>;
}> {
  const workbooksDir = options.workbooksDir ?? getDefaultWorkbooksDir();
  const historyDir = options.historyDir ?? getDefaultHistoryBaseDir();
  const source = params.source?.trim() || 'MCP Agent';
  const explicitWbId =
    params.workbookId ??
    (typeof params.payload.workbookId === 'string' ? params.payload.workbookId : null);
  const targetWorkbookId = resolveTargetWorkbookId(explicitWbId);
  const commandId = `cmd_${nanoid(8)}`;

  if (!targetWorkbookId) {
    return {
      ok: true,
      commandId,
      targetWorkbookId: null,
      revision: null,
      deliveredClients: 0,
      appliedOnServer: false,
      summary: 'Target workbook not found (open a file in Jotbrink first or pass workbookId explicitly)',
      queued: false,
    };
  }

  return withWorkbookWrite(targetWorkbookId, workbooksDir, async (authWb, commit) => {
    const subscribers = getSubscribersForWorkbook(targetWorkbookId);

    // Determine fallback selected topic from focused subscriber for this workbook
    const focusedSub =
      subscribers.sort((a, b) => b.lastFocusAt - a.lastFocusAt)[0] ?? null;
    const fallbackSelected =
      focusedSub?.selectedTopicByWorkbook[targetWorkbookId] ??
      snapshotsByWorkbook.get(targetWorkbookId)?.selectedTopicId ??
      null;

    // Server-authoritative L2 path (preferred whenever workbook exists on disk / cache)
    if (authWb) {
      const isMutating = params.type !== 'switch_view';
      if (isMutating) {
        try {
          await createSnapshotOnDisk(
            {
              workbook: structuredClone(authWb),
              trigger: 'pre-mcp',
              label: `Auto-backup before MCP "${source}" write`,
            },
            historyDir
          );
        } catch {
          // Do not block op if snapshot fails
        }
      }

      const applied = applyAtomicOpToWorkbook(
        authWb,
        { type: params.type, payload: params.payload, source },
        fallbackSelected
      );

      if (applied.changed) {
        rememberPushBase(workbooksDir, authWb, workbookFingerprint(authWb));
        await commit(applied.workbook);
        authoritativeWorkbooks.set(targetWorkbookId, applied.workbook);
        snapshotsByWorkbook.set(
          targetWorkbookId,
          buildSnapshotFromWorkbook(applied.workbook, fallbackSelected)
        );

        recordOpLog({
          id: commandId,
          workbookId: targetWorkbookId,
          revision: applied.workbook.revision ?? 1,
          source,
          type: params.type,
          summary: applied.summary,
          createdAt: Date.now(),
        });

        // Broadcast live AI Agent presence pulse (e.g. "DSH writing...") to all realtime peers on this workbook
        const activeSheetForPulse = getActiveSheet(applied.workbook);
        const firstBatchTopicId =
          Array.isArray(params.payload.topicIds) && typeof params.payload.topicIds[0] === 'string'
            ? params.payload.topicIds[0]
            : null;
        const targetTopicIdForPulse =
          params.type === 'create_sheet' && typeof applied.meta?.rootTopicId === 'string'
            ? applied.meta.rootTopicId
            : typeof params.payload.topicId === 'string'
              ? params.payload.topicId
              : firstBatchTopicId
                ? firstBatchTopicId
                : typeof params.payload.parentTopicId === 'string'
                  ? params.payload.parentTopicId
                  : fallbackSelected ?? (activeSheetForPulse.rootTopicId || null);
        const actionLabelMap: Partial<Record<BridgeCommandType, string>> = {
          add_markdown_branches: 'Writing branches…',
          add_links: 'Adding links…',
          create_sheet: 'Creating sheet…',
          organize_topics: 'Organizing topics…',
          manage_labels: 'Updating labels…',
          manage_annotations: 'Updating annotations…',
          manage_ink_layers: 'Drawing annotations…',
          switch_view: 'Switching view…',
        };
        broadcastAgentActivityPulse({
          agentName: source,
          workbookId: targetWorkbookId,
          sheetId:
            typeof applied.meta?.sheetId === 'string'
              ? applied.meta.sheetId
              : activeSheetForPulse.id,
          topicId: targetTopicIdForPulse,
          actionLabel: actionLabelMap[params.type] ?? 'Editing topics…',
        });

        // Targeted SSE delivery ONLY to windows that have targetWorkbookId open!
        let delivered = 0;
        for (const sub of subscribers) {
          if (
            sendSseEventToSession(sub, 'workbook_op', {
              id: commandId,
              workbookId: targetWorkbookId,
              revision: applied.workbook.revision ?? 1,
              source,
              type: params.type,
              summary: applied.summary,
              targetTopicId: targetTopicIdForPulse,
              workbook: applied.workbook,
              addedLinks: applied.addedLinks,
            })
          ) {
            delivered++;
          }
        }

        broadcastPresenceToAllClients();

        return {
          ok: true,
          commandId,
          targetWorkbookId,
          revision: applied.workbook.revision ?? 1,
          deliveredClients: delivered,
          appliedOnServer: true,
          summary: applied.summary,
          queued: false,
          ...(delivered === 0
            ? {
                warning:
                  'Changes were persisted on disk (appliedOnServer=true), but no live Jotbrink browser tab was attached to this workbook; changes will appear on next open or reload.',
              }
            : {}),
          meta: applied.meta,
        };
      }

      return {
        ok: true,
        commandId,
        targetWorkbookId,
        revision: authWb.revision ?? 1,
        deliveredClients: 0,
        appliedOnServer: true,
        summary: 'Operation produced no changes',
        queued: false,
      };
    }

    // Fallback path: target workbook not yet flushed to disk -> send targeted command ONLY to subscribers of targetWorkbookId!
    const cmd: BridgeCommandEvent = {
      id: commandId,
      type: params.type,
      targetWorkbookId,
      source,
      payload: params.payload,
      createdAt: Date.now(),
    };

    let delivered = 0;
    for (const sub of subscribers) {
      if (sendSseEventToSession(sub, 'command', cmd)) {
        delivered++;
      }
    }

    return {
      ok: true,
      commandId,
      targetWorkbookId,
      revision: null,
      deliveredClients: delivered,
      appliedOnServer: false,
      summary: 'Dispatched command to target workbook window(s)',
      queued: delivered === 0,
    };
  });
}

async function readJsonBody(
  req: IncomingMessage,
  maxBytes = 25 * 1024 * 1024
): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) throw new Error('Request payload too large');
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString('utf-8').trim();
  return text ? (JSON.parse(text) as Record<string, unknown>) : {};
}

/**
 * Phase 12 MCP v1.0: Create a brand-new standalone mind map workbook on the server (persist to disk, register in authoritative cache, and notify connected browsers).
 */
export async function createWorkbookOnServer(
  params: {
    name?: string;
    sheetTitle?: string;
    structure?: StructureType;
    logicLineStyle?: LogicLineStyle;
    themeId?: string;
    markdown?: string;
    openInUi?: boolean;
    source?: string;
  },
  options: { workbooksDir?: string } = {}
): Promise<{
  ok: true;
  commandId: string;
  revision: number;
  workbookId: string;
  workbookName: string;
  activeSheetId: string;
  rootTopicId: string;
  topicCount: number;
  openInUi: boolean;
  deliveredClients: number;
  notifiedClients: number;
  appliedOnServer: boolean;
  warning?: string;
  workbook: Workbook;
}> {
  const workbooksDir = options.workbooksDir ?? getDefaultWorkbooksDir();
  const cleanName = params.name?.trim() || 'AI Organized Mind Map';
  const structure: StructureType =
    params.structure &&
    ['mind-map', 'logic-right', 'logic-left', 'tree-chart', 'tree-table'].includes(params.structure)
      ? params.structure
      : 'mind-map';

  const wb = createBlankWorkbook(cleanName, structure);
  wb.revision = 1;
  const sheet = getActiveSheet(wb);
  if (params.sheetTitle?.trim()) {
    sheet.title = params.sheetTitle.trim();
  }
  if (params.logicLineStyle === 'curve' || params.logicLineStyle === 'elbow') {
    sheet.logicLineStyle = params.logicLineStyle;
  }
  if (params.themeId?.trim()) {
    sheet.themeId = params.themeId.trim();
  }

  const md = typeof params.markdown === 'string' ? params.markdown.trim() : '';
  if (md) {
    const forest = parseMarkdownToForest(md);
    if (forest.length > 0) {
      // Clear default placeholder branches so the generated map is 100% clean
      const root = sheet.topics[sheet.rootTopicId];
      for (const cid of [...root.childrenIds]) {
        delete sheet.topics[cid];
      }
      root.childrenIds = [];

      // If markdown has a single H1/root heading, adopt its title as the central topic!
      if (forest.length === 1 && forest[0].children.length > 0) {
        root.title = forest[0].title || cleanName;
        if (forest[0].noteLines.length > 0) root.note = forest[0].noteLines.join('\n');
        if (forest[0].labels?.length) root.labels = forest[0].labels;
        insertParsedForestUnder(sheet, root.id, forest[0].children, true);
      } else {
        insertParsedForestUnder(sheet, root.id, forest, true);
      }
    }
  }

  await withWorkbookWrite(wb.id, workbooksDir, async (current, commit) => {
    if (current) throw new Error('Workbook already exists');
    await commit(wb);
    authoritativeWorkbooks.set(wb.id, wb);
    snapshotsByWorkbook.set(wb.id, buildSnapshotFromWorkbook(wb, sheet.rootTopicId));
  });

  const agentSource = params.source?.trim() || 'MCP Agent';
  broadcastAgentActivityPulse({
    agentName: agentSource,
    workbookId: wb.id,
    sheetId: sheet.id,
    topicId: sheet.rootTopicId,
    actionLabel: 'Creating workbook…',
  });

  const commandId = `cmd_${nanoid(8)}`;
  const openInUi = params.openInUi !== false;
  let notifiedClients = 0;
  for (const session of Array.from(clients.values())) {
    if (
      sendSseEventToSession(session, 'workbook_created', {
        commandId,
        source: agentSource,
        openInUi,
        rootTopicId: sheet.rootTopicId,
        workbook: wb,
      })
    ) {
      notifiedClients++;
    }
  }
  const deliveredClients = openInUi ? notifiedClients : 0;

  return {
    ok: true,
    commandId,
    revision: wb.revision ?? 1,
    workbookId: wb.id,
    workbookName: wb.name,
    activeSheetId: sheet.id,
    rootTopicId: sheet.rootTopicId,
    topicCount: Object.keys(sheet.topics).length,
    openInUi,
    deliveredClients,
    notifiedClients,
    appliedOnServer: true,
    ...(openInUi && deliveredClients === 0
      ? {
          warning:
            'Workbook was persisted on disk (appliedOnServer=true), but no live Jotbrink browser tab was attached; it will appear in the File Drawer on next open or reload.',
        }
      : {}),
    workbook: wb,
  };
}

/**
 * Phase 12 MCP v1.0: Cross-sheet keyword, task, link, and label search.
 */
export async function searchWorkbookOnServer(
  params: {
    workbookId?: string | null;
    query?: string;
    preset?: FilterPreset;
    tagFilter?: string | null;
  },
  options: { workbooksDir?: string } = {}
): Promise<{
  ok: true;
  workbookId: string | null;
  workbookName: string | null;
  totalMatches: number;
  matches: Array<{
    sheetId: string;
    sheetTitle: string;
    topicId: string;
    title: string;
    labels?: string[];
    taskStatus?: string;
    notePreview?: string;
    linkUrl?: string;
  }>;
}> {
  const workbooksDir = options.workbooksDir ?? getDefaultWorkbooksDir();
  const targetId = resolveTargetWorkbookId(params.workbookId);
  if (!targetId) {
    return { ok: true, workbookId: null, workbookName: null, totalMatches: 0, matches: [] };
  }
  const wb = await loadAuthoritativeWorkbook(targetId, workbooksDir);
  if (!wb) {
    return { ok: true, workbookId: targetId, workbookName: null, totalMatches: 0, matches: [] };
  }

  const preset: FilterPreset =
    params.preset &&
    ['all', 'has-link', 'has-video', 'has-task', 'task-todo', 'has-note'].includes(params.preset)
      ? params.preset
      : 'all';
  const query = params.query ?? '';
  const tagFilter = params.tagFilter ? params.tagFilter.trim().replace(/^#/, '') : null;

  const rawMatches = searchWorkbookMatches(wb, query, preset, tagFilter);
  const enriched = rawMatches.map((m) => {
    const sheet = wb.sheets.find((s) => s.id === m.sheetId);
    const topic = sheet?.topics[m.topicId];
    return {
      ...m,
      ...(topic?.labels?.length ? { labels: topic.labels } : {}),
      ...(topic?.taskStatus && topic.taskStatus !== 'none' ? { taskStatus: topic.taskStatus } : {}),
      ...(topic?.note?.trim() ? { notePreview: topic.note.trim().slice(0, 160) } : {}),
      ...(topic?.link?.url ? { linkUrl: topic.link.url } : {}),
    };
  });

  return {
    ok: true,
    workbookId: wb.id,
    workbookName: wb.name,
    totalMatches: enriched.length,
    matches: enriched,
  };
}

/**
 * Phase 12 MCP v1.0 multimodal bridge:
 * Exports a combined Mind Map + Freehand Ink visual snapshot (SVG + optional PNG), full Markdown outline, and spatial ink geometry analysis summary.
 */
export async function exportCanvasSnapshotOnServer(
  params: {
    workbookId?: string | null;
    sheetId?: string | null;
    includeSvg?: boolean;
    saveToDisk?: boolean;
  },
  options: {
    workbooksDir?: string;
    exportsDir?: string;
    settingsFilePath?: string;
    previewTimeoutMs?: number;
  } = {}
): Promise<{
  ok: boolean;
  error?: string;
  workbookId?: string;
  workbookName?: string;
  sheetId?: string;
  sheetTitle?: string;
  revision?: number;
  markdown?: string;
  inkAnalysis?: SheetInkAnalysisReport;
  inkAnalysisMarkdown?: string;
  svgPath?: string | null;
  svgContent?: string;
  pngPath?: string | null;
  pngBase64?: string | null;
  previewRevision?: number | null;
  pngUnavailable?: PngUnavailableReason;
  hint?: string;
}> {
  const workbooksDir = options.workbooksDir ?? getDefaultWorkbooksDir();
  const exportsDir = options.exportsDir ?? getDefaultExportsDir();
  const settingsFilePath = options.settingsFilePath ?? getDefaultSettingsFilePath();

  const targetId = resolveTargetWorkbookId(params.workbookId);
  if (!targetId) {
    return { ok: false, error: 'Target workbook not found; open a file first or provide workbookId' };
  }
  const wb = await loadAuthoritativeWorkbook(targetId, workbooksDir);
  if (!wb) {
    return { ok: false, error: `Workbook "${targetId}" not found` };
  }

  const sheet =
    (params.sheetId ? wb.sheets.find((s) => s.id === params.sheetId) : undefined) ??
    getActiveSheet(wb);

  const { settings } = await readSettingsFromDisk(settingsFilePath);
  const customThemes: MindMapTheme[] = settings.customThemes ?? [];
  const theme =
    customThemes.find((t) => t.id === sheet.themeId) ?? getThemeById(sheet.themeId);

  const layout = computeSheetLayout(sheet, {}, wb.linkSettings, settings);
  const svgContent = generateSvgString(sheet, layout, theme, wb.linkSettings, settings);
  const inkAnalysis = analyzeSheetInkAnnotations(sheet, layout);
  const inkAnalysisMarkdown = formatInkAnalysisMarkdown(inkAnalysis);
  const markdown = exportSheetToMarkdown(sheet);
  const currentRevision = wb.revision ?? 0;

  let svgPath: string | null = null;
  let pngPath: string | null = null;
  let pngBase64: string | null = null;
  let previewRevision: number | null = null;
  let pngUnavailable: PngUnavailableReason | undefined;
  let hint: string | undefined;

  const previewKey = `${wb.id}:${sheet.id}`;
  const cachedPreview = canvasPreviewsByKey.get(previewKey);
  const hasUsableCache = Boolean(
    cachedPreview && cachedPreview.pngDataUrl.startsWith('data:image/png;base64,')
  );
  const isCacheFresh = Boolean(hasUsableCache && cachedPreview!.revision >= currentRevision);

  if (isCacheFresh) {
    pngBase64 = cachedPreview!.pngDataUrl.slice('data:image/png;base64,'.length);
    previewRevision = cachedPreview!.revision;
  } else {
    const hadStaleCache = Boolean(hasUsableCache && cachedPreview!.revision < currentRevision);
    const liveRender = await requestBrowserPreviewRender({
      workbookId: wb.id,
      sheetId: sheet.id,
      revision: currentRevision,
      svgContent,
      timeoutMs: options.previewTimeoutMs,
    });
    if (liveRender.pngDataUrl && liveRender.pngDataUrl.startsWith('data:image/png;base64,')) {
      pngBase64 = liveRender.pngDataUrl.slice('data:image/png;base64,'.length);
      previewRevision = currentRevision;
    } else {
      previewRevision = hadStaleCache ? cachedPreview!.revision : null;
      if (hadStaleCache && liveRender.reason === 'no_browser_client') {
        pngUnavailable = 'stale_preview';
        hint = `Cached PNG preview is at revision ${cachedPreview!.revision} (workbook is at revision ${currentRevision}) and no live Jotbrink browser tab is connected to re-render it. Open Jotbrink in a browser tab and retry; SVG, Markdown, and ink analysis are still up to date.`;
      } else if (liveRender.reason === 'render_timeout') {
        pngUnavailable = 'render_timeout';
        hint =
          'A live Jotbrink browser tab is connected but did not finish rendering the PNG preview before the timeout. Keep the tab active/visible and retry; SVG, Markdown, and ink analysis are still returned.';
      } else if (liveRender.reason === 'no_browser_preview') {
        pngUnavailable = 'no_browser_preview';
        hint =
          'The connected browser tab could not render a PNG preview for this sheet. SVG, Markdown, and ink analysis are still returned.';
      } else {
        pngUnavailable = 'no_browser_client';
        hint =
          'No live Jotbrink browser tab is connected to rasterize SVG to PNG. Open Jotbrink in a browser and retry to receive a PNG image; SVG, Markdown, and ink analysis are still returned.';
      }
    }
  }

  if (params.saveToDisk !== false) {
    try {
      await fs.mkdir(exportsDir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const safeId = wb.id.replace(/[^a-zA-Z0-9_-]/g, '');
      svgPath = path.join(exportsDir, `snapshot_${safeId}_${stamp}.svg`);
      await fs.writeFile(svgPath, svgContent, 'utf-8');
      if (pngBase64) {
        pngPath = path.join(exportsDir, `snapshot_${safeId}_${stamp}.png`);
        await fs.writeFile(pngPath, Buffer.from(pngBase64, 'base64'));
      }
    } catch {
      // Non-fatal if export dir cannot be written
    }
  }

  return {
    ok: true,
    workbookId: wb.id,
    workbookName: wb.name,
    sheetId: sheet.id,
    sheetTitle: sheet.title,
    revision: currentRevision,
    markdown,
    inkAnalysis,
    inkAnalysisMarkdown,
    svgPath,
    ...(params.includeSvg ? { svgContent } : {}),
    pngPath,
    pngBase64,
    previewRevision,
    ...(pngUnavailable ? { pngUnavailable } : {}),
    ...(hint ? { hint } : {}),
  };
}

/**
 * Phase 12 MCP v1.0: Derive and save a custom palette theme on the server, then apply it immediately to the target workbook sheet.
 */
export async function applyThemePaletteOnServer(
  params: {
    workbookId?: string | null;
    sheetId?: string | null;
    name?: string;
    palette: string | string[];
    isDark?: boolean;
    variant?: ThemeVariantMode;
    source?: string;
  },
  options: {
    workbooksDir?: string;
    historyDir?: string;
    settingsFilePath?: string;
  } = {}
): Promise<{
  ok: boolean;
  error?: string;
  theme?: MindMapTheme;
  commandId?: string;
  revision?: number | null;
  deliveredClients?: number;
  appliedOnServer?: boolean;
  queued?: boolean;
  summary?: string;
  warning?: string;
  targetWorkbookId?: string | null;
  appliedToWorkbookId?: string | null;
  meta?: Record<string, unknown>;
}> {
  const workbooksDir = options.workbooksDir ?? getDefaultWorkbooksDir();
  const settingsFilePath = options.settingsFilePath ?? getDefaultSettingsFilePath();
  const colors = Array.isArray(params.palette)
    ? params.palette
    : parsePaletteInput(String(params.palette ?? ''));
  if (colors.length === 0) {
    return {
      ok: false,
      appliedOnServer: false,
      error: 'Unable to parse a valid color palette (provide an array of HEX codes or a Coolors URL)',
    };
  }

  // Validate target workbook BEFORE mutating settings.json so invalid workbookId never pollutes customThemes
  const targetId = resolveTargetWorkbookId(params.workbookId);
  if (!targetId) {
    return {
      ok: false,
      appliedOnServer: false,
      targetWorkbookId: null,
      appliedToWorkbookId: null,
      error: 'Target workbook not found; open a file first or provide workbookId',
    };
  }
  const existingWb = await loadAuthoritativeWorkbook(targetId, workbooksDir);
  if (!existingWb) {
    return {
      ok: false,
      appliedOnServer: false,
      targetWorkbookId: targetId,
      appliedToWorkbookId: null,
      error: `Workbook "${targetId}" not found`,
    };
  }

  const derived = deriveThemeFromPalette({
    name: params.name?.trim() || 'AI Custom Palette Theme',
    palette: colors,
    isDark: Boolean(params.isDark),
    variant: params.variant ?? 'balanced',
    protectContrast: true,
  });

  const current = await readSettingsFromDisk(settingsFilePath);
  const existing = current.settings.customThemes ?? [];
  const nextThemes = [derived, ...existing.filter((t) => t.id !== derived.id)];
  await writeSettingsToDisk({ ...current.settings, customThemes: nextThemes }, settingsFilePath);

  // Notify connected clients to reload custom themes immediately
  for (const session of Array.from(clients.values())) {
    sendSseEventToSession(session, 'settings_updated', {
      source: params.source || 'MCP Agent',
      customThemes: nextThemes,
    });
  }

  const cmdRes = await executeAuthoritativeAgentCommand(
    {
      type: 'switch_view',
      workbookId: targetId,
      source: params.source || 'MCP Agent',
      payload: {
        themeId: derived.id,
        ...(params.sheetId ? { sheetId: params.sheetId } : {}),
      },
    },
    {
      workbooksDir: options.workbooksDir,
      historyDir: options.historyDir,
    }
  );

  if (!cmdRes.ok || !cmdRes.appliedOnServer) {
    return {
      ok: false,
      error: cmdRes.summary || 'Failed to apply theme to target workbook',
      theme: derived,
      commandId: cmdRes.commandId,
      revision: cmdRes.revision,
      deliveredClients: cmdRes.deliveredClients,
      appliedOnServer: false,
      queued: cmdRes.queued,
      targetWorkbookId: cmdRes.targetWorkbookId,
      appliedToWorkbookId: null,
    };
  }

  return {
    ok: true,
    commandId: cmdRes.commandId,
    revision: cmdRes.revision,
    deliveredClients: cmdRes.deliveredClients,
    appliedOnServer: cmdRes.appliedOnServer,
    queued: cmdRes.queued,
    summary: cmdRes.summary,
    ...(cmdRes.warning ? { warning: cmdRes.warning } : {}),
    targetWorkbookId: cmdRes.targetWorkbookId,
    appliedToWorkbookId: cmdRes.targetWorkbookId,
    ...(cmdRes.meta ? { meta: cmdRes.meta } : {}),
    theme: derived,
  };
}

export async function handleMcpBridgeHttp(
  req: IncomingMessage,
  res: ServerResponse,
  getTrustedProxyOrigins?: TrustedProxyOrigins,
  options?: { maxBodyBytes?: number; workbooksDir?: string }
): Promise<boolean> {
  const reqUrl = req.url ?? '';
  if (!reqUrl.startsWith('/api/bridge/')) {
    return false;
  }

  const parsedUrl = new URL(reqUrl, 'http://localhost');
  const pathname = parsedUrl.pathname;

  const isLoopbackClient = isDirectLoopbackRequest(req);
  const localOperation = req.method === 'POST' && (
    pathname === '/api/bridge/command' ||
    pathname === '/api/bridge/workbook/create' ||
    pathname === '/api/bridge/theme/palette'
  );
  if (localOperation) {
    if (!allowLocalMcpWrite(req, res)) return true;
  } else if (!(await allowDataRequest(req, res, getTrustedProxyOrigins))) {
    return true;
  }

  // 1. Targeted SSE Event Stream per browser clientId
  if (pathname === '/api/bridge/events' && req.method === 'GET') {
    const clientId = parsedUrl.searchParams.get('clientId')?.trim() || `client_${nanoid(8)}`;
    const activeWorkbookId = parsedUrl.searchParams.get('activeWorkbookId')?.trim() || null;
    const openRaw = parsedUrl.searchParams.get('openWorkbookIds') ?? '';
    const openWorkbookIds = openRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    // Disable request/socket idle timeout so long-lived SSE never drops after Node's default 5m requestTimeout
    req.setTimeout?.(0);
    res.setTimeout?.(0);
    req.socket?.setTimeout?.(0);
    req.socket?.setKeepAlive?.(true, 15_000);

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders?.();

    let closed = false;
    let heartbeat: ReturnType<typeof setInterval> | null = null;
    let session!: BridgeClientSession;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      if (heartbeat) {
        clearInterval(heartbeat);
        heartbeat = null;
      }
      removeClientSession(clientId, session);
    };

    session = registerClientSession({
      clientId,
      write: (chunk) => {
        if (closed || res.writableEnded || res.destroyed) {
          throw new Error('SSE stream closed');
        }
        res.write(chunk);
      },
      close: () => {
        if (closed) return;
        closed = true;
        if (heartbeat) {
          clearInterval(heartbeat);
          heartbeat = null;
        }
        try {
          if (!res.writableEnded) res.end();
        } catch {
          // ignore
        }
      },
      activeWorkbookId,
      openWorkbookIds,
    });

    res.write(
      `event: connected\ndata: ${JSON.stringify({
        ok: true,
        clientId,
        sessionId: session.sessionId,
        time: Date.now(),
      })}\n\n`
    );

    heartbeat = setInterval(() => {
      if (closed || res.writableEnded || res.destroyed) {
        cleanup();
        return;
      }
      try {
        res.write(`: ping ${Date.now()}\n\n`);
        session.lastSeenAt = Date.now();
      } catch {
        cleanup();
      }
    }, 25_000);
    heartbeat.unref?.();

    req.on('close', cleanup);
    res.on('close', cleanup);
    return true;
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  try {
    // 2a. Detailed Bridge Health endpoint (M2: exposes live SSE clients[], openWorkbookIds, lastSeenAt)
    if (pathname === '/api/bridge/health' && req.method === 'GET') {
      const health = getBridgeHealthStatus();
      res.statusCode = 200;
      res.end(
        JSON.stringify(
          isLoopbackClient
            ? health
            : {
                ...health,
                exportsDir: null,
              }
        )
      );
      return true;
    }

    // 2. Status check (backward-compatible + multi-window metrics)
    if (pathname === '/api/bridge/status' && req.method === 'GET') {
      const activeId = resolveTargetWorkbookId();
      const activeSnap = activeId ? snapshotsByWorkbook.get(activeId) : null;
      const subscribersByWorkbook: Record<string, number> = {};
      for (const session of clients.values()) {
        for (const wbId of session.openWorkbookIds) {
          subscribersByWorkbook[wbId] = (subscribersByWorkbook[wbId] ?? 0) + 1;
        }
      }
      const bundleStatus = getMcpBundleStatus();
      res.statusCode = 200;
      res.end(
        JSON.stringify({
          connectedClients: clients.size,
          hasSnapshot: Boolean(activeSnap),
          lastSyncAt: activeSnap?.updatedAt ?? null,
          activeWorkbookId: activeId,
          workbookName: activeSnap?.workbookName ?? null,
          activeRevision: activeId
            ? authoritativeWorkbooks.get(activeId)?.revision ?? activeSnap?.revision ?? 0
            : 0,
          subscribersByWorkbook,
          mcpServerPath: isLoopbackClient ? RESOLVED_MCP_SERVER_PATH : null,
          bundledMcpServerPath: isLoopbackClient ? RESOLVED_BUNDLED_MCP_SERVER_PATH : null,
          bundledMcpReady: bundleStatus.ready,
          bundleMtime: bundleStatus.mtime,
          newestSourceMtime: bundleStatus.newestSourceMtime,
          bundleStale: bundleStatus.stale,
          projectRoot: isLoopbackClient ? RESOLVED_PROJECT_ROOT : null,
        })
      );
      return true;
    }

    // 3. List all open & disk workbooks with active focus & subscriber counts (for MCP tool #7)
    if (pathname === '/api/bridge/workbooks' && req.method === 'GET') {
      const data = await listOpenWorkbooksStatus();
      res.statusCode = 200;
      res.end(JSON.stringify(data));
      return true;
    }

    // 4. Browser tab updates presence + lightweight snapshot
    if (pathname === '/api/bridge/sync' && req.method === 'POST') {
      const body = await readJsonBody(req);
      // Support both new envelope { clientId, activeWorkbookId, openWorkbookIds, snapshot } and legacy direct snapshot
      if (body.snapshot && typeof body.snapshot === 'object') {
        updateClientPresence({
          clientId: typeof body.clientId === 'string' ? body.clientId : undefined,
          activeWorkbookId:
            typeof body.activeWorkbookId === 'string' ? body.activeWorkbookId : undefined,
          openWorkbookIds: Array.isArray(body.openWorkbookIds)
            ? body.openWorkbookIds.map(String)
            : undefined,
          focused: typeof body.focused === 'boolean' ? body.focused : true,
          snapshot: body.snapshot as BridgeStateSnapshot,
        });
      } else if (typeof body.workbookId === 'string') {
        updateClientPresence({
          clientId: typeof body.clientId === 'string' ? body.clientId : undefined,
          snapshot: body as unknown as BridgeStateSnapshot,
        });
      }
      const clientId = typeof body.clientId === 'string' ? body.clientId : undefined;
      res.statusCode = 200;
      res.end(
        JSON.stringify({
          ok: true,
          sseConnected: Boolean(clientId && clients.has(clientId)),
          connectedClients: clients.size,
        })
      );
      return true;
    }

    // 5. L2 revision-aware push + 3-way topic merge + targeted peer notify
    if (pathname === '/api/bridge/push' && req.method === 'POST') {
      // The only bridge endpoint that carries full workbook(s): new version plus optional base
      // version for the 3-way merge. It gets its own bounded limit; every other bridge route
      // keeps its existing readJsonBody limit.
      const body = (await readBoundedJsonBody(
        req,
        options?.maxBodyBytes ?? MAX_PUSH_PAYLOAD_BYTES,
        'Bridge push'
      )) as Record<string, unknown>;
      const clientId = String(body.clientId ?? 'anonymous');
      const workbook = body.workbook as Workbook | undefined;
      const baseRevision = Number(body.baseRevision ?? 0);
      const baseWorkbook = (body.baseWorkbook as Workbook | undefined) ?? null;

      if (!workbook || typeof workbook.id !== 'string') {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: 'Missing valid workbook data' }));
        return true;
      }

      const result = await pushWorkbookRevision(
        {
          clientId,
          workbook,
          baseRevision,
          baseWorkbook,
        },
        options?.workbooksDir
      );
      res.statusCode = 200;
      res.end(JSON.stringify(result));
      return true;
    }

    // 6. External MCP / Agent reads specific workbookId OR currently focused workbook (supports sheetId & includeDetails)
    if (pathname === '/api/bridge/state' && req.method === 'GET') {
      const requestedId = parsedUrl.searchParams.get('workbookId')?.trim() || null;
      const requestedSheetId = parsedUrl.searchParams.get('sheetId')?.trim() || null;
      const includeDetails =
        parsedUrl.searchParams.get('includeDetails') === 'true' ||
        parsedUrl.searchParams.get('includeDetails') === '1';
      const targetId = resolveTargetWorkbookId(requestedId);

      if (!targetId) {
        res.statusCode = 200;
        res.end(
          JSON.stringify({
            available: false,
            message: 'No open Jotbrink canvas tab detected yet. Open Jotbrink first or call jotbrink_list_open_workbooks to inspect local files.',
          })
        );
        return true;
      }

      const authWb = await loadAuthoritativeWorkbook(targetId, options?.workbooksDir);
      let snap: BridgeStateSnapshot | null = null;
      if (authWb) {
        const cachedSnap = snapshotsByWorkbook.get(targetId);
        snap = buildSnapshotFromWorkbook(authWb, cachedSnap?.selectedTopicId, {
          sheetId: requestedSheetId,
          includeDetails,
        });
        if (!requestedSheetId && !includeDetails) {
          snapshotsByWorkbook.set(targetId, snap);
        }
      } else {
        snap = snapshotsByWorkbook.get(targetId) ?? null;
      }

      if (!snap) {
        res.statusCode = 200;
        res.end(
          JSON.stringify({
            available: false,
            message: `Workbook "${targetId}" not found. Call jotbrink_list_open_workbooks first to verify valid IDs.`,
          })
        );
        return true;
      }

      res.statusCode = 200;
      res.end(
        JSON.stringify({
          available: true,
          targetWorkbookId: targetId,
          openInWindows: getSubscribersForWorkbook(targetId).length,
          recentOps: (opLogByWorkbook.get(targetId) ?? []).slice(0, 8),
          snapshot: snap,
        })
      );
      return true;
    }

    // 7. Cross-sheet search & filter (Phase 12 MCP v1.0)
    if (pathname === '/api/bridge/search' && req.method === 'GET') {
      const result = await searchWorkbookOnServer({
        workbookId: parsedUrl.searchParams.get('workbookId'),
        query: parsedUrl.searchParams.get('query') ?? '',
        preset: (parsedUrl.searchParams.get('preset') as FilterPreset | null) ?? 'all',
        tagFilter: parsedUrl.searchParams.get('tag'),
      });
      res.statusCode = 200;
      res.end(JSON.stringify(result));
      return true;
    }

    // 8. Workbook-wide label stats (Phase 12 MCP v1.0)
    if (pathname === '/api/bridge/labels' && req.method === 'GET') {
      const targetId = resolveTargetWorkbookId(parsedUrl.searchParams.get('workbookId'));
      const wb = targetId ? await loadAuthoritativeWorkbook(targetId) : null;
      res.statusCode = 200;
      res.end(
        JSON.stringify({
          ok: Boolean(wb),
          workbookId: wb?.id ?? targetId,
          labels: wb ? collectWorkbookLabelStats(wb) : [],
        })
      );
      return true;
    }

    // 9. Ink layer list + spatial analysis (Phase 12 MCP v1.0)
    if (pathname === '/api/bridge/ink-layers' && req.method === 'GET') {
      const targetId = resolveTargetWorkbookId(parsedUrl.searchParams.get('workbookId'));
      const sheetId = parsedUrl.searchParams.get('sheetId')?.trim() || null;
      const wb = targetId ? await loadAuthoritativeWorkbook(targetId) : null;
      if (!wb) {
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: false, error: 'Target workbook not found', layers: [] }));
        return true;
      }
      const sheet =
        (sheetId ? wb.sheets.find((s) => s.id === sheetId) : undefined) ?? getActiveSheet(wb);
      const analysis = analyzeSheetInkAnnotations(sheet);
      res.statusCode = 200;
      res.end(
        JSON.stringify({
          ok: true,
          workbookId: wb.id,
          sheetId: sheet.id,
          analysis,
          summaryMarkdown: formatInkAnalysisMarkdown(analysis),
        })
      );
      return true;
    }

    // 10. Create brand-new independent workbook on server (Phase 12 MCP v1.0)
    if (pathname === '/api/bridge/workbook/create' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const created = await createWorkbookOnServer({
        name: typeof body.name === 'string' ? body.name : undefined,
        sheetTitle: typeof body.sheetTitle === 'string' ? body.sheetTitle : undefined,
        structure: typeof body.structure === 'string' ? (body.structure as StructureType) : undefined,
        logicLineStyle:
          body.logicLineStyle === 'curve' || body.logicLineStyle === 'elbow'
            ? body.logicLineStyle
            : undefined,
        themeId: typeof body.themeId === 'string' ? body.themeId : undefined,
        markdown: typeof body.markdown === 'string' ? body.markdown : undefined,
        openInUi: typeof body.openInUi === 'boolean' ? body.openInUi : true,
        source: typeof body.source === 'string' ? body.source : 'MCP Agent',
      });
      res.statusCode = 200;
      res.end(JSON.stringify(created));
      return true;
    }

    // 11. Browser uploads rendered PNG snapshot for multimodal MCP vision consumption
    if (pathname === '/api/bridge/canvas-preview' && req.method === 'POST') {
      const body = await readJsonBody(req, 16 * 1024 * 1024);
      const requestId = typeof body.requestId === 'string' ? body.requestId.trim() : undefined;
      const workbookId = String(body.workbookId ?? '').trim();
      const sheetId = String(body.sheetId ?? '').trim();
      const pngDataUrl = String(body.pngDataUrl ?? '').trim();
      const revision = Number(body.revision ?? 0);
      if (body.error && requestId) {
        settlePendingPreviewRenders({ requestId, failed: true });
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: true, settledError: true }));
        return true;
      }
      if (!workbookId || !sheetId || !pngDataUrl.startsWith('data:image/png;base64,')) {
        if (requestId) {
          settlePendingPreviewRenders({ requestId, failed: true });
        }
        res.statusCode = 400;
        res.end(JSON.stringify({ error: 'Invalid canvas preview image data' }));
        return true;
      }
      canvasPreviewsByKey.set(`${workbookId}:${sheetId}`, {
        pngDataUrl,
        revision,
        updatedAt: Date.now(),
      });
      settlePendingPreviewRenders({
        requestId,
        workbookId,
        sheetId,
        revision,
        pngDataUrl,
      });
      // Optionally also save immediately to exports dir when requested by GUI handoff
      let savedPath: string | null = null;
      if (isLoopbackClient && body.saveToDisk === true &&
          isAllowedLoopbackRequestOrigin(req, { requireSameOrigin: true })) {
        try {
          const exportsDir = getDefaultExportsDir();
          await fs.mkdir(exportsDir, { recursive: true });
          const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
          const safeId = workbookId.replace(/[^a-zA-Z0-9_-]/g, '');
          savedPath = path.join(exportsDir, `canvas_${safeId}_${stamp}.png`);
          const b64 = pngDataUrl.slice('data:image/png;base64,'.length);
          await fs.writeFile(savedPath, Buffer.from(b64, 'base64'));
        } catch {
          savedPath = null;
        }
      }
      res.statusCode = 200;
      res.end(JSON.stringify({ ok: true, savedPath }));
      return true;
    }

    // 12. Export combined Mind Map + Ink Snapshot (SVG/PNG + Markdown + Spatial Ink Analysis)
    if (pathname === '/api/bridge/snapshot' && req.method === 'GET') {
      const includeSvg =
        parsedUrl.searchParams.get('includeSvg') === 'true' ||
        parsedUrl.searchParams.get('includeSvg') === '1';
      // A read from a browser without Origin must not implicitly export files.
      const saveToDisk = isLoopbackClient && parsedUrl.searchParams.get('saveToDisk') !== 'false' &&
        (isAllowedRequestOrigin(req, { kind: 'mcp' }) ||
          isAllowedLoopbackRequestOrigin(req, { requireSameOrigin: true }));
      const snap = await exportCanvasSnapshotOnServer({
        workbookId: parsedUrl.searchParams.get('workbookId'),
        sheetId: parsedUrl.searchParams.get('sheetId'),
        includeSvg,
        saveToDisk,
      });
      res.statusCode = snap.ok ? 200 : 404;
      res.end(JSON.stringify(snap));
      return true;
    }

    // 13. Generate & apply custom palette theme (Phase 12 MCP v1.0)
    if (pathname === '/api/bridge/theme/palette' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const result = await applyThemePaletteOnServer({
        workbookId: typeof body.workbookId === 'string' ? body.workbookId : undefined,
        sheetId: typeof body.sheetId === 'string' ? body.sheetId : undefined,
        name: typeof body.name === 'string' ? body.name : undefined,
        palette: Array.isArray(body.palette) ? body.palette.map(String) : String(body.palette ?? ''),
        isDark: Boolean(body.isDark),
        variant: (typeof body.variant === 'string' ? body.variant : 'balanced') as ThemeVariantMode,
        source: typeof body.source === 'string' ? body.source : 'MCP Agent',
      });
      res.statusCode = result.ok
        ? 200
        : result.error?.toLowerCase().includes('not found')
          ? 404
          : 400;
      res.end(JSON.stringify(result));
      return true;
    }

    // 14. External MCP / Agent dispatches L2 server-authoritative targeted mutation
    if (pathname === '/api/bridge/command' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const type = body.type as BridgeCommandType | undefined;
      const payload = (body.payload ?? {}) as Record<string, unknown>;
      const source = typeof body.source === 'string' ? body.source : 'MCP Agent';
      const workbookId = typeof body.workbookId === 'string' ? body.workbookId : null;

      if (!type) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: 'Missing command type' }));
        return true;
      }

      const result = await executeAuthoritativeAgentCommand({
        type,
        payload,
        source,
        workbookId,
      });
      res.statusCode = 200;
      res.end(JSON.stringify(result));
      return true;
    }

    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'Bridge route not found' }));
    return true;
  } catch (err) {
    if (err instanceof PayloadTooLargeError && pathname === '/api/bridge/push' && req.method === 'POST') {
      sendPayloadTooLarge(req, res, err);
      return true;
    }
    if (err instanceof WorkbookPushConflict) {
      res.statusCode = 409;
      res.end(JSON.stringify({ code: 'PUSH_CONFLICT', error: 'Workbook has conflicting changes' }));
      return true;
    }
    res.statusCode = 500;
    const showDetail = isLoopbackClient && pathname !== '/api/bridge/push' && err instanceof Error;
    res.end(JSON.stringify({ error: showDetail ? err.message : 'Bridge error' }));
    return true;
  }
}
