import { useSyncExternalStore } from 'react';
import type React from 'react';
import type { ResolvedLocale } from '../../i18n/core';
import type {
  LayoutNode,
  LayoutResult,
  MindMapTheme,
  PluginViewMode,
  Sheet,
  TopicNode,
  Workbook,
} from '../types';

export function isPluginViewMode(value: string | null | undefined): value is PluginViewMode {
  return typeof value === 'string' && value.startsWith('plugin:') && value.length > 'plugin:'.length;
}

export function parsePluginViewId(value: string | null | undefined): string | null {
  if (!isPluginViewMode(value)) return null;
  return value.slice('plugin:'.length);
}

export function toPluginViewMode(viewId: string): PluginViewMode {
  const normalized = viewId.startsWith('plugin:') ? viewId.slice('plugin:'.length) : viewId;
  return `plugin:${normalized}`;
}

export type LocalizedExtensionText = string | ((locale: ResolvedLocale) => string);

export function resolveLocalizedExtensionText(
  value: LocalizedExtensionText | undefined,
  locale: ResolvedLocale,
  fallback = ''
): string {
  if (typeof value === 'function') {
    return value(locale);
  }
  return value ?? fallback;
}

export interface ExtensionUiContext {
  workbook: Workbook;
  sheet: Sheet;
  theme: MindMapTheme;
  locale: ResolvedLocale;
  selectedTopicId: string | null;
  selectedTopicIds: string[];
}

export interface NodeCardRendererContext {
  topic: TopicNode;
  layout: LayoutNode;
  theme: MindMapTheme;
  isSelected: boolean;
  isEditing: boolean;
  locale: ResolvedLocale;
}

export interface NodeCardRendererExtension {
  id: string;
  order?: number;
  match: (ctx: NodeCardRendererContext) => boolean;
  render: (ctx: NodeCardRendererContext) => React.ReactNode;
}

export interface OverlayExtension {
  id: string;
  order?: number;
  render: (ctx: ExtensionUiContext) => React.ReactNode;
}

export interface SidePanelContext extends ExtensionUiContext {
  isCompactViewport: boolean;
}

export interface SidePanelExtension {
  id: string;
  order?: number;
  render: (ctx: SidePanelContext) => React.ReactNode;
}

export interface ToolbarActionContext extends ExtensionUiContext {
  subtleBtnCls: string;
  isDark: boolean;
}

export interface ToolbarActionExtension {
  id: string;
  order?: number;
  render: (ctx: ToolbarActionContext) => React.ReactNode;
}

export interface InspectorSectionContext extends ExtensionUiContext {
  topic: TopicNode | null;
  sectionCls: string;
  isDark: boolean;
}

export interface InspectorSectionExtension {
  id: string;
  tab: 'topic' | 'sheet';
  order?: number;
  match?: (ctx: InspectorSectionContext) => boolean;
  render: (ctx: InspectorSectionContext) => React.ReactNode;
}

export interface ExportFormatContext {
  workbook: Workbook;
  sheet: Sheet;
  theme: MindMapTheme;
  locale: ResolvedLocale;
  getLayout: () => LayoutResult | null;
  closeModal: () => void;
  showToast: (message: string) => void;
}

export interface ExportFormatExtension {
  id: string;
  order?: number;
  label: LocalizedExtensionText;
  description?: LocalizedExtensionText;
  badge?: LocalizedExtensionText;
  icon?: React.ReactNode;
  export: (ctx: ExportFormatContext) => void | Promise<void>;
}

export interface CommandExtension {
  id: string;
  order?: number;
  group?: LocalizedExtensionText;
  label: LocalizedExtensionText;
  keywords?: LocalizedExtensionText;
  shortcut?: string;
  icon?: React.ReactNode;
  when?: (ctx: ExtensionUiContext) => boolean;
  run: (ctx: ExtensionUiContext) => void | Promise<void>;
}

export interface WorkspaceViewContext extends ExtensionUiContext {
  isDark: boolean;
  pane: 'left' | 'right';
  isSecondaryView: boolean;
  isActivePane: boolean;
  requestActivatePane: (topicId?: string) => void;
}

export type WorkspaceViewMountHandle =
  | void
  | (() => void)
  | {
      update?: (ctx: WorkspaceViewContext) => void;
      unmount?: () => void;
    };

export interface WorkspaceViewExtension {
  id: string;
  pluginId?: string;
  order?: number;
  title: LocalizedExtensionText;
  icon?: string | React.ReactNode;
  render?: (ctx: WorkspaceViewContext) => React.ReactNode;
  mount?: (container: HTMLElement, ctx: WorkspaceViewContext) => WorkspaceViewMountHandle;
}

export interface ExtensionMeta {
  id: string;
  name?: string;
  version?: string;
}

export interface JotbrinkExtensionBundle extends ExtensionMeta {
  nodeCardRenderers?: NodeCardRendererExtension[];
  overlays?: OverlayExtension[];
  sidePanels?: SidePanelExtension[];
  toolbarActions?: ToolbarActionExtension[];
  inspectorSections?: InspectorSectionExtension[];
  exportFormats?: ExportFormatExtension[];
  commands?: CommandExtension[];
  workspaceViews?: WorkspaceViewExtension[];
  onMount?: () => void;
  onUnmount?: () => void;
}

export interface ExtensionRegistrySnapshot {
  extensions: readonly ExtensionMeta[];
  nodeCardRenderers: readonly NodeCardRendererExtension[];
  overlays: readonly OverlayExtension[];
  sidePanels: readonly SidePanelExtension[];
  toolbarActions: readonly ToolbarActionExtension[];
  inspectorSections: readonly InspectorSectionExtension[];
  exportFormats: readonly ExportFormatExtension[];
  commands: readonly CommandExtension[];
  workspaceViews: readonly WorkspaceViewExtension[];
}

type RegistryListener = () => void;

const extensionMetaMap = new Map<string, ExtensionMeta>();
const nodeCardRendererMap = new Map<string, NodeCardRendererExtension>();
const overlayMap = new Map<string, OverlayExtension>();
const sidePanelMap = new Map<string, SidePanelExtension>();
const toolbarActionMap = new Map<string, ToolbarActionExtension>();
const inspectorSectionMap = new Map<string, InspectorSectionExtension>();
const exportFormatMap = new Map<string, ExportFormatExtension>();
const commandMap = new Map<string, CommandExtension>();
const workspaceViewMap = new Map<string, WorkspaceViewExtension>();

const listeners = new Set<RegistryListener>();

function sortByOrder<T extends { id: string; order?: number }>(items: Iterable<T>): T[] {
  return Array.from(items).sort((a, b) => {
    const orderDiff = (a.order ?? 100) - (b.order ?? 100);
    if (orderDiff !== 0) return orderDiff;
    return a.id.localeCompare(b.id);
  });
}

function buildSnapshot(): ExtensionRegistrySnapshot {
  return Object.freeze({
    extensions: Object.freeze(Array.from(extensionMetaMap.values())),
    nodeCardRenderers: Object.freeze(sortByOrder(nodeCardRendererMap.values())),
    overlays: Object.freeze(sortByOrder(overlayMap.values())),
    sidePanels: Object.freeze(sortByOrder(sidePanelMap.values())),
    toolbarActions: Object.freeze(sortByOrder(toolbarActionMap.values())),
    inspectorSections: Object.freeze(sortByOrder(inspectorSectionMap.values())),
    exportFormats: Object.freeze(sortByOrder(exportFormatMap.values())),
    commands: Object.freeze(sortByOrder(commandMap.values())),
    workspaceViews: Object.freeze(sortByOrder(workspaceViewMap.values())),
  });
}

let cachedSnapshot: ExtensionRegistrySnapshot = buildSnapshot();

function emitChange(): void {
  cachedSnapshot = buildSnapshot();
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeExtensionRegistry(listener: RegistryListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getExtensionRegistrySnapshot(): ExtensionRegistrySnapshot {
  return cachedSnapshot;
}

function registerInMap<T extends { id: string }>(
  target: Map<string, T>,
  entry: T
): () => void {
  target.set(entry.id, entry);
  emitChange();
  return () => {
    if (target.get(entry.id) === entry) {
      target.delete(entry.id);
      emitChange();
    }
  };
}

export function registerNodeCardRenderer(extension: NodeCardRendererExtension): () => void {
  return registerInMap(nodeCardRendererMap, extension);
}

export function registerOverlay(extension: OverlayExtension): () => void {
  return registerInMap(overlayMap, extension);
}

export function registerSidePanel(extension: SidePanelExtension): () => void {
  return registerInMap(sidePanelMap, extension);
}

export function registerToolbarAction(extension: ToolbarActionExtension): () => void {
  return registerInMap(toolbarActionMap, extension);
}

export function registerInspectorSection(extension: InspectorSectionExtension): () => void {
  return registerInMap(inspectorSectionMap, extension);
}

export function registerExportFormat(extension: ExportFormatExtension): () => void {
  return registerInMap(exportFormatMap, extension);
}

export function registerCommand(extension: CommandExtension): () => void {
  return registerInMap(commandMap, extension);
}

export function registerWorkspaceView(extension: WorkspaceViewExtension): () => void {
  return registerInMap(workspaceViewMap, extension);
}

export function getWorkspaceViewById(viewId: string): WorkspaceViewExtension | undefined {
  return workspaceViewMap.get(viewId);
}

export function registerJotbrinkExtension(bundle: JotbrinkExtensionBundle): () => void {
  const meta: ExtensionMeta = {
    id: bundle.id,
    name: bundle.name,
    version: bundle.version,
  };
  extensionMetaMap.set(bundle.id, meta);

  for (const item of bundle.nodeCardRenderers ?? []) {
    nodeCardRendererMap.set(item.id, item);
  }
  for (const item of bundle.overlays ?? []) {
    overlayMap.set(item.id, item);
  }
  for (const item of bundle.sidePanels ?? []) {
    sidePanelMap.set(item.id, item);
  }
  for (const item of bundle.toolbarActions ?? []) {
    toolbarActionMap.set(item.id, item);
  }
  for (const item of bundle.inspectorSections ?? []) {
    inspectorSectionMap.set(item.id, item);
  }
  for (const item of bundle.exportFormats ?? []) {
    exportFormatMap.set(item.id, item);
  }
  for (const item of bundle.commands ?? []) {
    commandMap.set(item.id, item);
  }
  for (const item of bundle.workspaceViews ?? []) {
    workspaceViewMap.set(item.id, item);
  }

  emitChange();
  bundle.onMount?.();

  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;

    if (extensionMetaMap.get(bundle.id) === meta) {
      extensionMetaMap.delete(bundle.id);
    }
    for (const item of bundle.nodeCardRenderers ?? []) {
      if (nodeCardRendererMap.get(item.id) === item) nodeCardRendererMap.delete(item.id);
    }
    for (const item of bundle.overlays ?? []) {
      if (overlayMap.get(item.id) === item) overlayMap.delete(item.id);
    }
    for (const item of bundle.sidePanels ?? []) {
      if (sidePanelMap.get(item.id) === item) sidePanelMap.delete(item.id);
    }
    for (const item of bundle.toolbarActions ?? []) {
      if (toolbarActionMap.get(item.id) === item) toolbarActionMap.delete(item.id);
    }
    for (const item of bundle.inspectorSections ?? []) {
      if (inspectorSectionMap.get(item.id) === item) inspectorSectionMap.delete(item.id);
    }
    for (const item of bundle.exportFormats ?? []) {
      if (exportFormatMap.get(item.id) === item) exportFormatMap.delete(item.id);
    }
    for (const item of bundle.commands ?? []) {
      if (commandMap.get(item.id) === item) commandMap.delete(item.id);
    }
    for (const item of bundle.workspaceViews ?? []) {
      if (workspaceViewMap.get(item.id) === item) workspaceViewMap.delete(item.id);
    }

    emitChange();
    bundle.onUnmount?.();
  };
}

export function resetExtensionRegistry(): void {
  extensionMetaMap.clear();
  nodeCardRendererMap.clear();
  overlayMap.clear();
  sidePanelMap.clear();
  toolbarActionMap.clear();
  inspectorSectionMap.clear();
  exportFormatMap.clear();
  commandMap.clear();
  workspaceViewMap.clear();
  emitChange();
}

export function useExtensionRegistry(): ExtensionRegistrySnapshot {
  return useSyncExternalStore(
    subscribeExtensionRegistry,
    getExtensionRegistrySnapshot,
    getExtensionRegistrySnapshot
  );
}

export function useNodeCardRenderers(): readonly NodeCardRendererExtension[] {
  return useExtensionRegistry().nodeCardRenderers;
}

export function useOverlayExtensions(): readonly OverlayExtension[] {
  return useExtensionRegistry().overlays;
}

export function useSidePanelExtensions(): readonly SidePanelExtension[] {
  return useExtensionRegistry().sidePanels;
}

export function useToolbarActionExtensions(): readonly ToolbarActionExtension[] {
  return useExtensionRegistry().toolbarActions;
}

export function useInspectorSectionExtensions(): readonly InspectorSectionExtension[] {
  return useExtensionRegistry().inspectorSections;
}

export function useExportFormatExtensions(): readonly ExportFormatExtension[] {
  return useExtensionRegistry().exportFormats;
}

export function useCommandExtensions(): readonly CommandExtension[] {
  return useExtensionRegistry().commands;
}

export function useWorkspaceViewExtensions(): readonly WorkspaceViewExtension[] {
  return useExtensionRegistry().workspaceViews;
}
