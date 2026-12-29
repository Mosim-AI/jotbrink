import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Columns2,
  Download,
  ExternalLink,
  FolderArchive,
  GitBranch,
  Globe,
  Loader2,
  Maximize2,
  Package,
  Plus,
  Puzzle,
  RefreshCw,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  resolveLocalizedExtensionText,
  toPluginViewMode,
  useWorkspaceViewExtensions,
  type WorkspaceViewExtension,
} from '../../core/extensions';
import {
  isValidHttpsUrl,
  type JotbrinkPluginManifest,
  type PluginPermission,
} from '../../core/plugins/manifest';
import {
  usePluginLoaderSnapshot,
  type LoadedPluginRuntimeState,
  type PluginRuntimeStatus,
} from '../../core/plugins/pluginLoader';
import {
  parseGitHubRepoSpec,
  RECOMMENDED_PLUGIN_CATEGORIES,
  SHA256_HEX_REGEX,
  type PluginRegistryEntry,
} from '../../core/plugins/registrySchema';
import { useI18n, type TranslationKey } from '../../i18n';
import { useWorkbookStore } from '../../store/useWorkbookStore';
import { PluginIcon } from '../Plugins/PluginWorkspaceHost';
import { PluginSettingsForm } from './PluginSettingsForm';

export type PluginInstallSourceType = 'official' | 'github' | 'custom' | 'local';

export interface CustomPluginRegistry {
  id: string;
  name?: string;
  url: string;
  addedAt: string;
}

export interface InstalledPluginInfo {
  id: string;
  manifest: JotbrinkPluginManifest;
  enabled: boolean;
  sourceType: PluginInstallSourceType;
  sourceRef?: string;
  repository?: string;
  gitRef?: string;
  sha256?: string;
  installedAt: string;
  updatedAt: string;
  config: Record<string, unknown>;
  assetsBaseUrl: string;
  entryUrl: string;
  styleUrls: string[];
  updateAvailable: boolean;
  latestVersion: string | null;
}

export interface CatalogSourceStatus {
  url: string;
  name: string;
  isOfficial: boolean;
  ok: boolean;
  cached: boolean;
  staleFallback?: boolean;
  pluginCount: number;
  updatedAt?: string;
  error?: string;
}

export interface CatalogPluginEntry extends PluginRegistryEntry {
  registryUrl: string;
  registryName: string;
  isOfficial: boolean;
  installed: boolean;
  installedVersion: string | null;
  updateAvailable: boolean;
}

export interface PluginChangeEvent {
  action: 'install' | 'toggle' | 'config' | 'uninstall';
  pluginId: string;
  plugin?: InstalledPluginInfo;
}

export const PLUGINS_CHANGED_EVENT = 'jotbrink:plugins-changed';

export type MarketplaceTabId = 'installed' | 'explore' | 'sideload';

export interface PluginMarketplaceSectionProps {
  isDark: boolean;
  active?: boolean;
  initialTab?: MarketplaceTabId;
  onCloseModal?: () => void;
  onPluginsChanged?: (event: PluginChangeEvent) => void | Promise<void>;
}

/**
 * Returns live registered workspace view extensions owned by a given plugin.
 */
export function getPluginWorkspaceViews(
  pluginId: string,
  views: readonly WorkspaceViewExtension[]
): WorkspaceViewExtension[] {
  return views.filter((v) => v.pluginId === pluginId || v.id.startsWith(`${pluginId}:`));
}

/**
 * Resolves the effective runtime status badge for an installed plugin card.
 */
export function getPluginRuntimeStatus(
  plugin: Pick<InstalledPluginInfo, 'enabled'>,
  runtimeState?: LoadedPluginRuntimeState
): PluginRuntimeStatus {
  if (!plugin.enabled) return 'disabled';
  if (!runtimeState) return 'active';
  return runtimeState.status;
}

interface InstalledApiResponse {
  ok: boolean;
  plugins?: InstalledPluginInfo[];
  registries?: CustomPluginRegistry[];
  officialRegistryUrl?: string;
  code?: string;
  error?: string;
}

interface CatalogApiResponse {
  ok: boolean;
  fetchedAt?: number;
  cached?: boolean;
  sources?: CatalogSourceStatus[];
  plugins?: CatalogPluginEntry[];
  code?: string;
  error?: string;
}

interface InstallApiResponse {
  ok: boolean;
  plugin?: InstalledPluginInfo;
  upgraded?: boolean;
  code?: string;
  error?: string;
}

interface GenericApiResponse {
  ok: boolean;
  plugin?: InstalledPluginInfo;
  config?: Record<string, unknown>;
  registries?: CustomPluginRegistry[];
  officialRegistryUrl?: string;
  code?: string;
  error?: string;
}

type PendingInstallRequest =
  | {
      kind: 'registry';
      entry: CatalogPluginEntry;
    }
  | {
      kind: 'github';
      repoInput: string;
      canonical: string;
      ref?: string;
    }
  | {
      kind: 'zip';
      file: File;
      sha256?: string;
    };

const MAX_ARCHIVE_BYTES = 15 * 1024 * 1024;

const PERMISSION_I18N_MAP: Record<PluginPermission, TranslationKey> = {
  'workbook:read': 'settings.plugins.perm.workbook:read',
  'workbook:write': 'settings.plugins.perm.workbook:write',
  'view:workspace': 'settings.plugins.perm.view:workspace',
  'ui:toolbar': 'settings.plugins.perm.ui:toolbar',
  'ui:inspector': 'settings.plugins.perm.ui:inspector',
  'ui:command': 'settings.plugins.perm.ui:command',
  'settings:own': 'settings.plugins.perm.settings:own',
};

const SOURCE_BADGE_I18N_MAP: Record<PluginInstallSourceType, TranslationKey> = {
  official: 'settings.plugins.source.official',
  github: 'settings.plugins.source.github',
  custom: 'settings.plugins.source.custom',
  local: 'settings.plugins.source.local',
};

const CATEGORY_I18N_MAP: Record<string, TranslationKey> = {
  all: 'settings.plugins.category.all',
  views: 'settings.plugins.category.views',
  productivity: 'settings.plugins.category.productivity',
  media: 'settings.plugins.category.media',
  export: 'settings.plugins.category.export',
  import: 'settings.plugins.category.import',
  themes: 'settings.plugins.category.themes',
  ai: 'settings.plugins.category.ai',
  utilities: 'settings.plugins.category.utilities',
  other: 'settings.plugins.category.other',
};

export function getPermissionTranslationKey(permission: PluginPermission): TranslationKey {
  return PERMISSION_I18N_MAP[permission];
}

export function getSourceBadgeTranslationKey(sourceType: PluginInstallSourceType): TranslationKey {
  return SOURCE_BADGE_I18N_MAP[sourceType];
}

export function getCategoryTranslationKey(category: string): TranslationKey | null {
  return CATEGORY_I18N_MAP[category.toLowerCase()] ?? null;
}

/**
 * Filters marketplace catalog entries by search query and category slug.
 */
export function filterCatalogPlugins(
  plugins: readonly CatalogPluginEntry[],
  query: string,
  category: string
): CatalogPluginEntry[] {
  const normalizedCategory = category.trim().toLowerCase();
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((tok) => tok.length > 0);

  return plugins.filter((entry) => {
    if (
      normalizedCategory &&
      normalizedCategory !== 'all' &&
      entry.category.toLowerCase() !== normalizedCategory
    ) {
      return false;
    }
    if (tokens.length === 0) return true;
    const haystack = [
      entry.id,
      entry.name,
      entry.summary,
      entry.description ?? '',
      entry.author,
      entry.category,
      entry.registryName,
      ...entry.tags,
    ]
      .join(' ')
      .toLowerCase();

    return tokens.every((tok) => haystack.includes(tok));
  });
}

/**
 * Returns sorted unique category slugs present in the catalog, prefixed with `'all'`.
 */
export function getCatalogCategories(plugins: readonly CatalogPluginEntry[]): string[] {
  const present = new Set<string>();
  for (const p of plugins) {
    if (p.category) present.add(p.category.toLowerCase());
  }
  const ordered: string[] = ['all'];
  for (const rec of RECOMMENDED_PLUGIN_CATEGORIES) {
    if (present.has(rec)) {
      ordered.push(rec);
      present.delete(rec);
    }
  }
  for (const extra of [...present].sort()) {
    ordered.push(extra);
  }
  return ordered;
}

/**
 * Encodes raw bytes to Base64 without stack overflow on multi-megabyte archives.
 */
export function encodeBytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function formatFileSizeKb(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function dispatchPluginsChanged(
  event: PluginChangeEvent,
  callback?: (ev: PluginChangeEvent) => void | Promise<void>
): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent<PluginChangeEvent>(PLUGINS_CHANGED_EVENT, { detail: event }));
  }
  if (callback) {
    void callback(event);
  }
}

export const PluginMarketplaceSection: React.FC<PluginMarketplaceSectionProps> = ({
  isDark,
  active = true,
  initialTab = 'installed',
  onCloseModal,
  onPluginsChanged,
}) => {
  const { t, locale } = useI18n();
  const showToast = useWorkbookStore((s) => s.showToast);
  const setViewMode = useWorkbookStore((s) => s.setViewMode);
  const splitMode = useWorkbookStore((s) => s.splitMode);
  const secondaryViewKind = useWorkbookStore((s) => s.secondaryViewKind);
  const setSplitMode = useWorkbookStore((s) => s.setSplitMode);
  const setSecondaryViewKind = useWorkbookStore((s) => s.setSecondaryViewKind);
  const pluginLoaderSnapshot = usePluginLoaderSnapshot();
  const workspaceViewExtensions = useWorkspaceViewExtensions();

  const [subTab, setSubTab] = useState<MarketplaceTabId>(initialTab);
  const [installed, setInstalled] = useState<InstalledPluginInfo[]>([]);
  const [registries, setRegistries] = useState<CustomPluginRegistry[]>([]);
  const [officialRegistryUrl, setOfficialRegistryUrl] = useState<string>('');
  const [catalogPlugins, setCatalogPlugins] = useState<CatalogPluginEntry[]>([]);
  const [catalogSources, setCatalogSources] = useState<CatalogSourceStatus[]>([]);

  const [loadingInstalled, setLoadingInstalled] = useState(false);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [catalogLoadedOnce, setCatalogLoadedOnce] = useState(false);
  const [loopbackBlocked, setLoopbackBlocked] = useState(false);
  const [serverOffline, setServerOffline] = useState(false);

  const [expandedSettingsId, setExpandedSettingsId] = useState<string | null>(null);
  const [confirmUninstallId, setConfirmUninstallId] = useState<string | null>(null);
  const [busyPluginId, setBusyPluginId] = useState<string | null>(null);

  // Explore tab state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [githubInput, setGithubInput] = useState('');
  const [showRegistriesPanel, setShowRegistriesPanel] = useState(false);
  const [newRegistryUrl, setNewRegistryUrl] = useState('');
  const [newRegistryName, setNewRegistryName] = useState('');
  const [addingRegistry, setAddingRegistry] = useState(false);
  const [removingRegistryId, setRemovingRegistryId] = useState<string | null>(null);
  const [registryError, setRegistryError] = useState<string | null>(null);

  // Sideload tab state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [selectedArchive, setSelectedArchive] = useState<File | null>(null);
  const [sideloadSha256, setSideloadSha256] = useState('');
  const [sideloadError, setSideloadError] = useState<string | null>(null);

  // Permission confirmation modal state
  const [pendingInstall, setPendingInstall] = useState<PendingInstallRequest | null>(null);
  const [installingPending, setInstallingPending] = useState(false);
  const [installModalError, setInstallModalError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchInstalled = useCallback(
    async (checkUpdates = false) => {
      if (checkUpdates) {
        setCheckingUpdates(true);
      } else {
        setLoadingInstalled(true);
      }
      setServerOffline(false);
      try {
        const url = checkUpdates
          ? '/api/plugins/installed?checkUpdates=1'
          : '/api/plugins/installed';
        const res = await fetch(url, { cache: 'no-store' });
        const data = (await res.json()) as InstalledApiResponse;
        if (!mountedRef.current) return;
        if (!res.ok || !data.ok) {
          throw new Error(data.error || `HTTP ${res.status}`);
        }
        setInstalled(Array.isArray(data.plugins) ? data.plugins : []);
        setRegistries(Array.isArray(data.registries) ? data.registries : []);
        if (typeof data.officialRegistryUrl === 'string') {
          setOfficialRegistryUrl(data.officialRegistryUrl);
        }
        if (checkUpdates) {
          showToast(t('settings.plugins.toast.updatesChecked'));
        }
      } catch (err) {
        if (!mountedRef.current) return;
        if (checkUpdates) {
          const reason = err instanceof Error ? err.message : 'Network error';
          showToast(t('settings.plugins.toast.actionFailed', { reason }));
        } else {
          setServerOffline(true);
        }
      } finally {
        if (mountedRef.current) {
          setLoadingInstalled(false);
          setCheckingUpdates(false);
        }
      }
    },
    [showToast, t]
  );

  const fetchCatalog = useCallback(async (forceRefresh = false) => {
    setLoadingCatalog(true);
    try {
      const url = forceRefresh ? '/api/plugins/catalog?refresh=1' : '/api/plugins/catalog';
      const res = await fetch(url, { cache: 'no-store' });
      const data = (await res.json()) as CatalogApiResponse;
      if (!mountedRef.current) return;
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      setCatalogPlugins(Array.isArray(data.plugins) ? data.plugins : []);
      setCatalogSources(Array.isArray(data.sources) ? data.sources : []);
      setCatalogLoadedOnce(true);
    } catch {
      if (!mountedRef.current) return;
      setCatalogLoadedOnce(true);
    } finally {
      if (mountedRef.current) {
        setLoadingCatalog(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    void fetchInstalled(false);
  }, [active, fetchInstalled]);

  useEffect(() => {
    if (!active) return;
    if (subTab === 'explore' && !catalogLoadedOnce && !loadingCatalog) {
      void fetchCatalog(false);
    }
  }, [active, subTab, catalogLoadedOnce, loadingCatalog, fetchCatalog]);

  const handleApiWriteError = useCallback(
    (status: number, data: { code?: string; error?: string }) => {
      if (
        status === 403 ||
        data.code === 'LOOPBACK_ONLY' ||
        data.code === 'INVALID_ORIGIN' ||
        data.code === 'ORIGIN_FORBIDDEN'
      ) {
        setLoopbackBlocked(true);
      }
      const reason = data.error || `HTTP ${status}`;
      showToast(t('settings.plugins.toast.actionFailed', { reason }));
      return reason;
    },
    [showToast, t]
  );

  const handleTogglePlugin = async (plugin: InstalledPluginInfo, nextEnabled: boolean) => {
    setBusyPluginId(plugin.id);
    try {
      const res = await fetch('/api/plugins/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pluginId: plugin.id, enabled: nextEnabled }),
      });
      const data = (await res.json()) as GenericApiResponse;
      if (!res.ok || !data.ok || !data.plugin) {
        handleApiWriteError(res.status, data);
        return;
      }
      setInstalled((prev) => prev.map((p) => (p.id === plugin.id ? data.plugin! : p)));
      dispatchPluginsChanged(
        { action: 'toggle', pluginId: plugin.id, plugin: data.plugin },
        onPluginsChanged
      );
      showToast(
        t(nextEnabled ? 'settings.plugins.toast.enabled' : 'settings.plugins.toast.disabled', {
          name: plugin.manifest.name,
        })
      );
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Network error';
      showToast(t('settings.plugins.toast.actionFailed', { reason }));
    } finally {
      if (mountedRef.current) setBusyPluginId(null);
    }
  };

  const handleSavePluginConfig = async (
    plugin: InstalledPluginInfo,
    nextConfig: Record<string, unknown>
  ): Promise<boolean> => {
    try {
      const res = await fetch('/api/plugins/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pluginId: plugin.id, config: nextConfig, merge: true }),
      });
      const data = (await res.json()) as GenericApiResponse;
      if (!res.ok || !data.ok || !data.plugin) {
        handleApiWriteError(res.status, data);
        return false;
      }
      setInstalled((prev) => prev.map((p) => (p.id === plugin.id ? data.plugin! : p)));
      dispatchPluginsChanged(
        { action: 'config', pluginId: plugin.id, plugin: data.plugin },
        onPluginsChanged
      );
      showToast(t('settings.plugins.toast.configSaved', { name: plugin.manifest.name }));
      return true;
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Network error';
      showToast(t('settings.plugins.toast.actionFailed', { reason }));
      return false;
    }
  };

  const handleUninstallPlugin = async (plugin: InstalledPluginInfo) => {
    setBusyPluginId(plugin.id);
    try {
      const res = await fetch('/api/plugins/uninstall', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pluginId: plugin.id }),
      });
      const data = (await res.json()) as GenericApiResponse;
      if (!res.ok || !data.ok) {
        handleApiWriteError(res.status, data);
        return;
      }
      setInstalled((prev) => prev.filter((p) => p.id !== plugin.id));
      if (expandedSettingsId === plugin.id) setExpandedSettingsId(null);
      setConfirmUninstallId(null);
      setCatalogPlugins((prev) =>
        prev.map((c) =>
          c.id === plugin.id
            ? { ...c, installed: false, installedVersion: null, updateAvailable: false }
            : c
        )
      );
      dispatchPluginsChanged({ action: 'uninstall', pluginId: plugin.id }, onPluginsChanged);
      showToast(t('settings.plugins.toast.uninstalled', { name: plugin.manifest.name }));
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Network error';
      showToast(t('settings.plugins.toast.actionFailed', { reason }));
    } finally {
      if (mountedRef.current) setBusyPluginId(null);
    }
  };

  const handleUpdateInstalledPlugin = (plugin: InstalledPluginInfo) => {
    const catalogMatch = catalogPlugins.find((c) => c.id === plugin.id);
    if (catalogMatch) {
      setInstallModalError(null);
      setPendingInstall({ kind: 'registry', entry: catalogMatch });
      return;
    }
    if (plugin.sourceType === 'github' && plugin.repository) {
      const parsed = parseGitHubRepoSpec(plugin.repository);
      if (parsed.ok) {
        setInstallModalError(null);
        setPendingInstall({
          kind: 'github',
          repoInput: plugin.repository,
          canonical: parsed.spec.canonical,
          ref: parsed.spec.ref,
        });
        return;
      }
    }
    // Fallback: load catalog and attempt direct registry update
    void (async () => {
      setBusyPluginId(plugin.id);
      try {
        const res = await fetch('/api/plugins/install', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ source: 'registry', pluginId: plugin.id }),
        });
        const data = (await res.json()) as InstallApiResponse;
        if (!res.ok || !data.ok || !data.plugin) {
          handleApiWriteError(res.status, data);
          return;
        }
        await fetchInstalled(false);
        if (catalogLoadedOnce) await fetchCatalog(false);
        dispatchPluginsChanged(
          { action: 'install', pluginId: data.plugin.id, plugin: data.plugin },
          onPluginsChanged
        );
        showToast(
          t('settings.plugins.toast.upgraded', {
            name: data.plugin.manifest.name,
            version: data.plugin.manifest.version,
          })
        );
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'Network error';
        showToast(t('settings.plugins.toast.actionFailed', { reason }));
      } finally {
        if (mountedRef.current) setBusyPluginId(null);
      }
    })();
  };

  const executePendingInstall = async () => {
    if (!pendingInstall || installingPending) return;
    setInstallingPending(true);
    setInstallModalError(null);

    try {
      let body: Record<string, unknown>;
      if (pendingInstall.kind === 'registry') {
        const e = pendingInstall.entry;
        body = {
          source: 'registry',
          pluginId: e.id,
          registryUrl: e.registryUrl,
          downloadUrl: e.downloadUrl,
          sha256: e.sha256,
          repository: e.repository,
          enable: true,
        };
      } else if (pendingInstall.kind === 'github') {
        body = {
          source: 'github',
          repo: pendingInstall.repoInput,
          enable: true,
        };
      } else {
        const buffer = await pendingInstall.file.arrayBuffer();
        const dataBase64 = encodeBytesToBase64(new Uint8Array(buffer));
        body = {
          source: 'zip',
          dataBase64,
          filename: pendingInstall.file.name,
          ...(pendingInstall.sha256 ? { sha256: pendingInstall.sha256 } : {}),
          enable: true,
        };
      }

      const res = await fetch('/api/plugins/install', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as InstallApiResponse;
      if (!res.ok || !data.ok || !data.plugin) {
        const reason = handleApiWriteError(res.status, data);
        setInstallModalError(reason);
        return;
      }

      const savedPlugin = data.plugin;
      setPendingInstall(null);
      if (pendingInstall.kind === 'github') {
        setGithubInput('');
      } else if (pendingInstall.kind === 'zip') {
        setSelectedArchive(null);
        setSideloadSha256('');
        if (fileInputRef.current) fileInputRef.current.value = '';
      }

      await fetchInstalled(false);
      if (catalogLoadedOnce) {
        await fetchCatalog(false);
      }
      dispatchPluginsChanged(
        { action: 'install', pluginId: savedPlugin.id, plugin: savedPlugin },
        onPluginsChanged
      );
      showToast(
        t(data.upgraded ? 'settings.plugins.toast.upgraded' : 'settings.plugins.toast.installed', {
          name: savedPlugin.manifest.name,
          version: savedPlugin.manifest.version,
        })
      );
      setSubTab('installed');
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Network error';
      setInstallModalError(reason);
      showToast(t('settings.plugins.toast.actionFailed', { reason }));
    } finally {
      if (mountedRef.current) setInstallingPending(false);
    }
  };

  const parsedGithubInput = useMemo(() => {
    const trimmed = githubInput.trim();
    if (!trimmed) return null;
    return parseGitHubRepoSpec(trimmed);
  }, [githubInput]);

  const handleRequestGithubInstall = (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsedGithubInput || !parsedGithubInput.ok) return;
    setInstallModalError(null);
    setPendingInstall({
      kind: 'github',
      repoInput: githubInput.trim(),
      canonical: parsedGithubInput.spec.canonical,
      ref: parsedGithubInput.spec.ref,
    });
  };

  const handleAddRegistry = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = newRegistryUrl.trim();
    if (!isValidHttpsUrl(url)) {
      setRegistryError('HTTPS URL required');
      return;
    }
    setAddingRegistry(true);
    setRegistryError(null);
    try {
      const res = await fetch('/api/plugins/registries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add',
          url,
          ...(newRegistryName.trim() ? { name: newRegistryName.trim() } : {}),
        }),
      });
      const data = (await res.json()) as GenericApiResponse;
      if (!res.ok || !data.ok) {
        const reason = handleApiWriteError(res.status, data);
        setRegistryError(reason);
        return;
      }
      setRegistries(Array.isArray(data.registries) ? data.registries : []);
      setNewRegistryUrl('');
      setNewRegistryName('');
      showToast(t('settings.plugins.registries.toastAdded'));
      await fetchCatalog(true);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Network error';
      setRegistryError(reason);
    } finally {
      if (mountedRef.current) setAddingRegistry(false);
    }
  };

  const handleRemoveRegistry = async (registryId: string) => {
    setRemovingRegistryId(registryId);
    setRegistryError(null);
    try {
      const res = await fetch('/api/plugins/registries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'remove', id: registryId }),
      });
      const data = (await res.json()) as GenericApiResponse;
      if (!res.ok || !data.ok) {
        handleApiWriteError(res.status, data);
        return;
      }
      setRegistries(Array.isArray(data.registries) ? data.registries : []);
      showToast(t('settings.plugins.registries.toastRemoved'));
      await fetchCatalog(true);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Network error';
      showToast(t('settings.plugins.toast.actionFailed', { reason }));
    } finally {
      if (mountedRef.current) setRemovingRegistryId(null);
    }
  };

  const handleArchiveSelection = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setSideloadError(null);
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.jbplugin') && !lower.endsWith('.zip')) {
      setSelectedArchive(null);
      setSideloadError(t('settings.plugins.sideload.invalidExt'));
      return;
    }
    if (file.size > MAX_ARCHIVE_BYTES) {
      setSelectedArchive(null);
      setSideloadError(t('settings.plugins.sideload.fileTooLarge'));
      return;
    }
    setSelectedArchive(file);
  };

  const handleRequestSideloadInstall = () => {
    if (!selectedArchive) return;
    const shaTrimmed = sideloadSha256.trim();
    if (shaTrimmed && !SHA256_HEX_REGEX.test(shaTrimmed)) {
      setSideloadError(t('settings.plugins.sideload.invalidSha256'));
      return;
    }
    setSideloadError(null);
    setInstallModalError(null);
    setPendingInstall({
      kind: 'zip',
      file: selectedArchive,
      ...(shaTrimmed ? { sha256: shaTrimmed.toLowerCase() } : {}),
    });
  };

  const categories = useMemo(() => getCatalogCategories(catalogPlugins), [catalogPlugins]);
  const filteredCatalog = useMemo(
    () => filterCatalogPlugins(catalogPlugins, searchQuery, selectedCategory),
    [catalogPlugins, searchQuery, selectedCategory]
  );

  const enabledCount = useMemo(() => installed.filter((p) => p.enabled).length, [installed]);
  const hasStaleSource = useMemo(
    () => catalogSources.some((s) => s.staleFallback || !s.ok),
    [catalogSources]
  );

  const subtleCardCls = isDark
    ? 'border-slate-800 bg-slate-900/60'
    : 'border-slate-200/85 bg-slate-50/80';

  const cardSurfaceCls = isDark
    ? 'border-slate-800 bg-slate-900/80'
    : 'border-slate-200 bg-white';

  const inputCls = isDark
    ? 'border-slate-700 bg-slate-900 text-slate-100 placeholder:text-slate-500 focus:border-indigo-500'
    : 'border-slate-200 bg-white text-slate-800 placeholder:text-slate-400 focus:border-indigo-500';

  const subtleBtnCls = isDark
    ? 'border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-700'
    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50';

  const renderCategoryLabel = (cat: string): string => {
    const key = getCategoryTranslationKey(cat);
    return key ? t(key) : cat;
  };

  return (
    <div className="space-y-5" data-settings-plugins-section>
      {/* Top Sub-Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className={`inline-flex rounded-xl border p-1 ${
            isDark ? 'border-slate-800 bg-slate-950/70' : 'border-slate-200 bg-slate-100/80'
          }`}
          role="tablist"
        >
          {(
            [
              {
                id: 'installed' as const,
                icon: Package,
                label: t('settings.plugins.tab.installed'),
                badge: installed.length,
              },
              {
                id: 'explore' as const,
                icon: Sparkles,
                label: t('settings.plugins.tab.explore'),
                badge: catalogLoadedOnce ? catalogPlugins.length : null,
              },
              {
                id: 'sideload' as const,
                icon: FolderArchive,
                label: t('settings.plugins.tab.sideload'),
                badge: null,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const isSelected = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                data-plugins-subtab={tab.id}
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  isSelected
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : isDark
                      ? 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                      : 'text-slate-600 hover:bg-white hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
                {tab.badge !== null && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                      isSelected
                        ? 'bg-white/20 text-white'
                        : isDark
                          ? 'bg-slate-800 text-slate-300'
                          : 'bg-slate-200/80 text-slate-700'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          {subTab === 'installed' && (
            <button
              type="button"
              disabled={checkingUpdates || loadingInstalled}
              onClick={() => {
                void fetchInstalled(true);
              }}
              data-plugins-check-updates
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${subtleBtnCls}`}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingUpdates ? 'animate-spin' : ''}`} />
              <span>
                {checkingUpdates
                  ? t('settings.plugins.checkingUpdates')
                  : t('settings.plugins.checkUpdatesBtn')}
              </span>
            </button>
          )}
          {subTab === 'explore' && (
            <button
              type="button"
              disabled={loadingCatalog}
              onClick={() => {
                void fetchCatalog(true);
              }}
              data-plugins-refresh-catalog
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${subtleBtnCls}`}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingCatalog ? 'animate-spin' : ''}`} />
              <span>
                {loadingCatalog
                  ? t('settings.plugins.refreshingCatalog')
                  : t('settings.plugins.refreshCatalogBtn')}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Loopback Guard Banner */}
      {loopbackBlocked && (
        <div
          className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300"
          role="alert"
          data-plugins-loopback-banner
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="font-semibold">{t('settings.plugins.loopbackBlockedTitle')}</div>
            <div className="mt-0.5 opacity-85">{t('settings.plugins.loopbackBlockedDesc')}</div>
          </div>
        </div>
      )}

      {/* Offline Banner */}
      {serverOffline && (
        <div
          className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300"
          role="alert"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <div className="font-semibold">{t('settings.plugins.serverOfflineTitle')}</div>
              <div className="mt-0.5 opacity-85">{t('settings.plugins.serverOfflineDesc')}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              void fetchInstalled(false);
            }}
            className="shrink-0 rounded-lg border border-rose-500/40 px-2.5 py-1 text-xs font-semibold transition hover:bg-rose-500/15"
          >
            {t('settings.plugins.retryBtn')}
          </button>
        </div>
      )}

      {/* ── SUB-TAB 1: INSTALLED PLUGINS ── */}
      {subTab === 'installed' && (
        <div className="space-y-3" data-plugins-panel="installed">
          {loadingInstalled && installed.length === 0 ? (
            <div className={`flex items-center justify-center gap-2 rounded-xl border p-8 text-xs opacity-70 ${subtleCardCls}`}>
              <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
              <span>{t('settings.plugins.loading')}</span>
            </div>
          ) : installed.length === 0 ? (
            <div className={`rounded-xl border p-6 text-center ${subtleCardCls}`}>
              <Puzzle className="mx-auto h-8 w-8 text-indigo-500/80" />
              <div className="mt-2.5 text-sm font-semibold">
                {t('settings.plugins.emptyInstalledTitle')}
              </div>
              <p className="mx-auto mt-1 max-w-md text-xs opacity-70">
                {t('settings.plugins.emptyInstalledDesc')}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setSubTab('explore')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{t('settings.plugins.goExploreBtn')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('sideload')}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition ${subtleBtnCls}`}
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{t('settings.plugins.goSideloadBtn')}</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="text-[11px] font-medium opacity-70">
                {t('settings.plugins.installedSummary', {
                  total: String(installed.length),
                  enabled: String(enabledCount),
                })}
              </div>

              <div className="space-y-3">
                {installed.map((plugin) => {
                  const isBusy = busyPluginId === plugin.id;
                  const hasSettings = (plugin.manifest.settingsSchema?.length ?? 0) > 0;
                  const settingsOpen = expandedSettingsId === plugin.id;
                  const uninstallConfirming = confirmUninstallId === plugin.id;
                  const runtimeState = pluginLoaderSnapshot.plugins[plugin.id];
                  const runtimeStatus = getPluginRuntimeStatus(plugin, runtimeState);
                  const pluginViews = plugin.enabled
                    ? getPluginWorkspaceViews(plugin.id, workspaceViewExtensions)
                    : [];
                  const hasCommandsOnly =
                    plugin.enabled &&
                    runtimeStatus === 'active' &&
                    pluginViews.length === 0 &&
                    (plugin.manifest.contributes?.commands?.length ?? 0) > 0;

                  return (
                    <div
                      key={plugin.id}
                      data-installed-plugin-card={plugin.id}
                      className={`rounded-xl border p-4 transition ${cardSurfaceCls}`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold">{plugin.manifest.name}</span>
                            <span className="rounded-md bg-slate-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold">
                              v{plugin.manifest.version}
                            </span>
                            <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                              {t(getSourceBadgeTranslationKey(plugin.sourceType))}
                            </span>
                            <span
                              data-plugin-runtime-status={plugin.id}
                              data-status={runtimeStatus}
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                runtimeStatus === 'error'
                                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                  : runtimeStatus === 'loading'
                                    ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                                    : plugin.enabled
                                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                      : 'bg-slate-500/15 opacity-70'
                              }`}
                            >
                              {runtimeStatus === 'loading' && (
                                <Loader2 className="h-2.5 w-2.5 animate-spin" />
                              )}
                              <span>
                                {runtimeStatus === 'error'
                                  ? t('settings.plugins.runtimeErrorBadge')
                                  : runtimeStatus === 'loading'
                                    ? t('settings.plugins.runtimeLoadingBadge')
                                    : t(
                                        plugin.enabled
                                          ? 'settings.plugins.enabledBadge'
                                          : 'settings.plugins.disabledBadge'
                                      )}
                              </span>
                            </span>
                            {plugin.updateAvailable && plugin.latestVersion && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                                <ArrowUpCircle className="h-3 w-3" />
                                <span>
                                  {t('settings.plugins.updateBadge', {
                                    version: plugin.latestVersion,
                                  })}
                                </span>
                              </span>
                            )}
                          </div>

                          <p className="mt-1 text-xs leading-relaxed opacity-80">
                            {plugin.manifest.description}
                          </p>

                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] opacity-65">
                            <span>
                              {t('settings.plugins.catalog.byAuthor', {
                                author: plugin.manifest.author,
                              })}
                            </span>
                            <span className="font-mono text-[10px]">{plugin.id}</span>
                            {plugin.manifest.license && <span>{plugin.manifest.license}</span>}
                            {plugin.manifest.homepage && isValidHttpsUrl(plugin.manifest.homepage) && (
                              <a
                                href={plugin.manifest.homepage}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 text-indigo-500 hover:underline"
                              >
                                <ExternalLink className="h-3 w-3" />
                                <span>{plugin.repository ?? 'Homepage'}</span>
                              </a>
                            )}
                          </div>

                          {/* Permissions summary pills */}
                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                            {plugin.manifest.permissions.length === 0 ? (
                              <span className="text-[10px] opacity-60">
                                {t('settings.plugins.noPermissions')}
                              </span>
                            ) : (
                              plugin.manifest.permissions.map((perm) => (
                                <span
                                  key={perm}
                                  title={t(getPermissionTranslationKey(perm))}
                                  className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] ${
                                    isDark
                                      ? 'border-slate-700 bg-slate-950/70 text-slate-300'
                                      : 'border-slate-200 bg-slate-50 text-slate-600'
                                  }`}
                                >
                                  {perm}
                                </span>
                              ))
                            )}
                          </div>

                          {/* Runtime activation error details */}
                          {runtimeStatus === 'error' && runtimeState?.error && (
                            <div
                              role="alert"
                              data-plugin-runtime-error={plugin.id}
                              className="mt-2.5 flex items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-700 dark:text-rose-300"
                            >
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                              <div className="min-w-0 flex-1 break-words">
                                <span className="font-semibold">
                                  {t('settings.plugins.runtimeErrorHint')}{' '}
                                </span>
                                <span className="font-mono text-[10px]">{runtimeState.error}</span>
                              </div>
                            </div>
                          )}

                          {/* Hint for command-only plugins with no workspace views */}
                          {hasCommandsOnly && (
                            <div className="mt-2 text-[11px] opacity-70">
                              {t('settings.plugins.commandPaletteHint')}
                            </div>
                          )}
                        </div>

                        {/* Enable Switch */}
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={plugin.enabled}
                            aria-label={t('settings.plugins.toggleAria', {
                              name: plugin.manifest.name,
                            })}
                            disabled={isBusy || loopbackBlocked}
                            data-plugin-toggle={plugin.id}
                            onClick={() => {
                              void handleTogglePlugin(plugin, !plugin.enabled);
                            }}
                            className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 ${
                              plugin.enabled
                                ? 'bg-indigo-600'
                                : 'bg-slate-400/40 dark:bg-slate-700'
                            }`}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform duration-150 ${
                                plugin.enabled ? 'translate-x-[18px]' : 'translate-x-[3px]'
                              }`}
                            />
                          </button>
                        </div>
                      </div>

                      {/* Card Footer Actions */}
                      <div
                        className={`mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 ${
                          isDark ? 'border-slate-800/80' : 'border-slate-200/80'
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          {pluginViews.map((view) => {
                            const modeKey = toPluginViewMode(view.id);
                            const viewTitle = resolveLocalizedExtensionText(
                              view.title,
                              locale,
                              view.id
                            );
                            const isSplitActive =
                              splitMode === 'view' && secondaryViewKind === modeKey;
                            return (
                              <div key={view.id} className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  data-plugin-open-view={view.id}
                                  aria-pressed={isSplitActive}
                                  title={t(
                                    isSplitActive
                                      ? 'settings.plugins.closeViewTitle'
                                      : 'settings.plugins.openViewTitle',
                                    { name: viewTitle }
                                  )}
                                  onClick={() => {
                                    if (isSplitActive) {
                                      void setSplitMode('off', { keepNotePane: true });
                                    } else {
                                      onCloseModal?.();
                                      void setSplitMode('view', { keepNotePane: true }).then(
                                        () => {
                                          setSecondaryViewKind(modeKey);
                                        }
                                      );
                                    }
                                  }}
                                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                                    isSplitActive
                                      ? 'border border-indigo-500/40 bg-indigo-500/15 text-indigo-600 hover:bg-indigo-500/25 dark:text-indigo-300'
                                      : 'bg-indigo-600 text-white hover:bg-indigo-500'
                                  }`}
                                >
                                  {isSplitActive ? (
                                    <X className="h-3.5 w-3.5" />
                                  ) : (
                                    <PluginIcon icon={view.icon} className="h-3.5 w-3.5" />
                                  )}
                                  <span>
                                    {isSplitActive
                                      ? t('settings.plugins.closeViewBtn')
                                      : pluginViews.length > 1
                                        ? viewTitle
                                        : t('settings.plugins.openViewBtn')}
                                  </span>
                                  {!isSplitActive && <Columns2 className="h-3 w-3 opacity-85" />}
                                </button>
                                <button
                                  type="button"
                                  data-plugin-open-view-primary={view.id}
                                  title={t('plugin.runtime.openInPrimary')}
                                  onClick={() => {
                                    setViewMode(modeKey);
                                    onCloseModal?.();
                                  }}
                                  className={`inline-flex items-center justify-center rounded-lg border p-1 transition ${subtleBtnCls}`}
                                >
                                  <Maximize2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            );
                          })}

                          {hasSettings && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSettingsId(settingsOpen ? null : plugin.id)
                              }
                              data-plugin-expand-settings={plugin.id}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                                settingsOpen
                                  ? 'border-indigo-500 bg-indigo-600 text-white'
                                  : subtleBtnCls
                              }`}
                            >
                              <Settings2 className="h-3.5 w-3.5" />
                              <span>{t('settings.plugins.settingsBtn')}</span>
                              {settingsOpen ? (
                                <ChevronUp className="h-3 w-3" />
                              ) : (
                                <ChevronDown className="h-3 w-3" />
                              )}
                            </button>
                          )}

                          {plugin.updateAvailable && (
                            <button
                              type="button"
                              disabled={isBusy || loopbackBlocked}
                              onClick={() => handleUpdateInstalledPlugin(plugin)}
                              data-plugin-update-btn={plugin.id}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-amber-600 disabled:opacity-50"
                            >
                              {isBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <ArrowUpCircle className="h-3.5 w-3.5" />
                              )}
                              <span>
                                {isBusy
                                  ? t('settings.plugins.updatingBtn')
                                  : t('settings.plugins.updateBtn')}
                              </span>
                            </button>
                          )}
                        </div>

                        {/* Uninstall two-step confirmation */}
                        <div className="flex items-center gap-1.5">
                          {uninstallConfirming ? (
                            <>
                              <span className="text-[11px] font-medium text-rose-500">
                                {t('settings.plugins.confirmUninstallPrompt', {
                                  name: plugin.manifest.name,
                                })}
                              </span>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  void handleUninstallPlugin(plugin);
                                }}
                                data-plugin-confirm-uninstall={plugin.id}
                                className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-rose-500 disabled:opacity-50"
                              >
                                {isBusy ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Trash2 className="h-3 w-3" />
                                )}
                                <span>
                                  {isBusy
                                    ? t('settings.plugins.uninstallingBtn')
                                    : t('settings.plugins.confirmUninstallBtn')}
                                </span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmUninstallId(null)}
                                className={`rounded-lg border px-2 py-1 text-xs font-medium ${subtleBtnCls}`}
                              >
                                {t('settings.plugins.cancelBtn')}
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy || loopbackBlocked}
                              onClick={() => setConfirmUninstallId(plugin.id)}
                              data-plugin-uninstall-btn={plugin.id}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-rose-500 transition hover:bg-rose-500/10 disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>{t('settings.plugins.uninstallBtn')}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Collapsible Settings Form */}
                      {settingsOpen && hasSettings && (
                        <div className="mt-3">
                          <PluginSettingsForm
                            pluginId={plugin.id}
                            schema={plugin.manifest.settingsSchema ?? []}
                            value={plugin.config}
                            isDark={isDark}
                            disabled={loopbackBlocked}
                            onSave={(nextConfig) => handleSavePluginConfig(plugin, nextConfig)}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* ── SUB-TAB 2: EXPLORE MARKETPLACE ── */}
      {subTab === 'explore' && (
        <div className="space-y-4" data-plugins-panel="explore">
          {/* Direct GitHub Install Bar */}
          <form
            onSubmit={handleRequestGithubInstall}
            className={`rounded-xl border p-4 ${subtleCardCls}`}
            data-plugins-github-form
          >
            <div className="flex items-center gap-2 text-xs font-bold">
              <GitBranch className="h-4 w-4 text-indigo-500" />
              <span>{t('settings.plugins.github.title')}</span>
            </div>
            <p className="mt-1 text-[11px] opacity-70">{t('settings.plugins.github.desc')}</p>
            <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={githubInput}
                onChange={(e) => setGithubInput(e.target.value)}
                placeholder={t('settings.plugins.github.placeholder')}
                disabled={loopbackBlocked}
                data-plugins-github-input
                className={`min-w-0 flex-1 rounded-lg border px-3 py-1.5 text-xs outline-none transition ${inputCls}`}
              />
              <button
                type="submit"
                disabled={loopbackBlocked || !parsedGithubInput?.ok}
                data-plugins-github-submit
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{t('settings.plugins.github.installBtn')}</span>
              </button>
            </div>
            {parsedGithubInput && (
              <div className="mt-1.5 text-[11px]">
                {parsedGithubInput.ok ? (
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-3 w-3" />
                    <span>
                      {t('settings.plugins.github.validSpecHint', {
                        canonical: parsedGithubInput.spec.canonical,
                        ref: parsedGithubInput.spec.ref ? `@${parsedGithubInput.spec.ref}` : '',
                      })}
                    </span>
                  </span>
                ) : (
                  <span className="text-rose-500">{parsedGithubInput.error}</span>
                )}
              </div>
            )}
          </form>

          {/* Search, Category Filter & Registries Toggle */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 opacity-50" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('settings.plugins.searchPlaceholder')}
                  data-plugins-catalog-search
                  className={`w-full rounded-lg border py-1.5 pl-8 pr-3 text-xs outline-none transition ${inputCls}`}
                />
              </div>

              <button
                type="button"
                onClick={() => setShowRegistriesPanel((v) => !v)}
                data-plugins-registries-toggle
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${subtleBtnCls}`}
              >
                <Globe className="h-3.5 w-3.5 text-indigo-500" />
                <span>
                  {t('settings.plugins.registries.toggleBtn', {
                    count: String(1 + registries.length),
                  })}
                </span>
                {showRegistriesPanel ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
              </button>
            </div>

            {/* Category Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              {categories.map((cat) => {
                const activeCat = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={activeCat}
                    data-plugins-category={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      activeCat
                        ? 'border-indigo-500 bg-indigo-600 text-white'
                        : isDark
                          ? 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300'
                    }`}
                  >
                    {renderCategoryLabel(cat)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Collapsible Custom Registries Manager */}
          {showRegistriesPanel && (
            <div
              className={`space-y-3 rounded-xl border p-3.5 ${subtleCardCls}`}
              data-plugins-registries-panel
            >
              <div className="text-xs font-bold">{t('settings.plugins.registries.title')}</div>

              <div className="space-y-2">
                {/* Official Built-in Registry */}
                {(() => {
                  const officialStatus = catalogSources.find((s) => s.isOfficial);
                  return (
                    <div
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${cardSurfaceCls}`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              officialStatus && !officialStatus.ok
                                ? 'bg-amber-500'
                                : 'bg-emerald-500'
                            }`}
                          />
                          <span className="font-semibold">
                            {officialStatus?.name || 'Jotbrink Official Plugin Registry'}
                          </span>
                          <span className="rounded-full bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                            {t('settings.plugins.registries.officialBadge')}
                          </span>
                        </div>
                        {officialRegistryUrl && (
                          <div className="mt-0.5 truncate font-mono text-[10px] opacity-60">
                            {officialRegistryUrl}
                          </div>
                        )}
                      </div>
                      <span className="text-[11px] opacity-65">
                        {officialStatus && !officialStatus.ok
                          ? t('settings.plugins.registries.statusError')
                          : t('settings.plugins.registries.pluginCount', {
                              count: String(officialStatus?.pluginCount ?? 0),
                            })}
                      </span>
                    </div>
                  );
                })()}

                {/* User Custom Registries */}
                {registries.map((reg) => {
                  const status = catalogSources.find((s) => s.url === reg.url);
                  const removing = removingRegistryId === reg.id;
                  return (
                    <div
                      key={reg.id}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${cardSurfaceCls}`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              status && !status.ok ? 'bg-rose-500' : 'bg-emerald-500'
                            }`}
                          />
                          <span className="font-semibold">{reg.name || reg.id}</span>
                          <span className="rounded-full bg-slate-500/15 px-1.5 py-0.5 text-[10px] font-medium">
                            {t('settings.plugins.registries.customBadge')}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[10px] opacity-60">
                          {reg.url}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] opacity-65">
                          {status && !status.ok
                            ? t('settings.plugins.registries.statusError')
                            : t('settings.plugins.registries.pluginCount', {
                                count: String(status?.pluginCount ?? 0),
                              })}
                        </span>
                        <button
                          type="button"
                          disabled={removing || loopbackBlocked}
                          onClick={() => {
                            void handleRemoveRegistry(reg.id);
                          }}
                          className="rounded-md px-2 py-1 text-[11px] font-medium text-rose-500 hover:bg-rose-500/10 disabled:opacity-45"
                        >
                          {t('settings.plugins.registries.removeBtn')}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Add Custom Registry Form */}
              <form
                onSubmit={(e) => {
                  void handleAddRegistry(e);
                }}
                className="flex flex-col gap-2 pt-1 sm:flex-row"
              >
                <input
                  type="url"
                  value={newRegistryUrl}
                  onChange={(e) => {
                    setNewRegistryUrl(e.target.value);
                    setRegistryError(null);
                  }}
                  placeholder={t('settings.plugins.registries.urlPlaceholder')}
                  disabled={addingRegistry || loopbackBlocked}
                  className={`min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 text-xs outline-none transition ${inputCls}`}
                />
                <input
                  type="text"
                  value={newRegistryName}
                  onChange={(e) => setNewRegistryName(e.target.value)}
                  placeholder={t('settings.plugins.registries.namePlaceholder')}
                  disabled={addingRegistry || loopbackBlocked}
                  className={`w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none transition sm:w-40 ${inputCls}`}
                />
                <button
                  type="submit"
                  disabled={addingRegistry || loopbackBlocked || !newRegistryUrl.trim()}
                  className="inline-flex shrink-0 items-center justify-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-45"
                >
                  {addingRegistry ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {addingRegistry
                      ? t('settings.plugins.registries.addingBtn')
                      : t('settings.plugins.registries.addBtn')}
                  </span>
                </button>
              </form>
              {registryError && <div className="text-[11px] text-rose-500">{registryError}</div>}
            </div>
          )}

          {/* Stale / Offline Catalog Notice */}
          {hasStaleSource && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>{t('settings.plugins.catalog.staleWarning')}</span>
            </div>
          )}

          {/* Catalog Plugin Cards */}
          {loadingCatalog && catalogPlugins.length === 0 ? (
            <div className={`flex items-center justify-center gap-2 rounded-xl border p-8 text-xs opacity-70 ${subtleCardCls}`}>
              <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
              <span>{t('settings.plugins.loading')}</span>
            </div>
          ) : filteredCatalog.length === 0 ? (
            <div className={`rounded-xl border p-6 text-center ${subtleCardCls}`}>
              <Search className="mx-auto h-7 w-7 opacity-40" />
              <div className="mt-2 text-xs font-semibold">
                {t('settings.plugins.catalog.emptyTitle')}
              </div>
              <p className="mt-1 text-[11px] opacity-65">
                {t('settings.plugins.catalog.emptyDesc')}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {filteredCatalog.map((entry) => (
                <div
                  key={`${entry.registryUrl}::${entry.id}`}
                  data-catalog-plugin-card={entry.id}
                  className={`rounded-xl border p-4 transition ${cardSurfaceCls}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold">{entry.name}</span>
                        <span className="rounded-md bg-slate-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold">
                          v{entry.latestVersion}
                        </span>
                        <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                          {entry.isOfficial
                            ? t('settings.plugins.source.official')
                            : entry.registryName}
                        </span>
                        <span className="rounded-full bg-slate-500/15 px-2 py-0.5 text-[10px] font-medium opacity-80">
                          {renderCategoryLabel(entry.category)}
                        </span>
                      </div>

                      <p className="mt-1 text-xs leading-relaxed opacity-80">{entry.summary}</p>

                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] opacity-65">
                        <span>
                          {t('settings.plugins.catalog.byAuthor', { author: entry.author })}
                        </span>
                        <span>
                          {t('settings.plugins.catalog.minAppVersion', {
                            version: entry.minAppVersion,
                          })}
                        </span>
                        {entry.homepage && isValidHttpsUrl(entry.homepage) && (
                          <a
                            href={entry.homepage}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 text-indigo-500 hover:underline"
                          >
                            <ExternalLink className="h-3 w-3" />
                            <span>{entry.repository}</span>
                          </a>
                        )}
                      </div>

                      {entry.tags.length > 0 && (
                        <div className="mt-2 flex flex-wrap items-center gap-1">
                          {entry.tags.slice(0, 8).map((tag) => (
                            <span
                              key={tag}
                              className={`rounded-md px-1.5 py-0.5 text-[10px] ${
                                isDark
                                  ? 'bg-slate-800 text-slate-300'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="shrink-0">
                      {entry.installed && !entry.updateAvailable ? (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                          <Check className="h-3.5 w-3.5" />
                          <span>{t('settings.plugins.catalog.installedBadge')}</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={loopbackBlocked}
                          data-catalog-install-btn={entry.id}
                          onClick={() => {
                            setInstallModalError(null);
                            setPendingInstall({ kind: 'registry', entry });
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-45 ${
                            entry.updateAvailable
                              ? 'bg-amber-500 hover:bg-amber-600'
                              : 'bg-indigo-600 hover:bg-indigo-500'
                          }`}
                        >
                          {entry.updateAvailable ? (
                            <ArrowUpCircle className="h-3.5 w-3.5" />
                          ) : (
                            <Download className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {entry.updateAvailable
                              ? t('settings.plugins.catalog.updateToBtn', {
                                  version: entry.latestVersion,
                                })
                              : t('settings.plugins.catalog.installBtn')}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── SUB-TAB 3: DEVELOPER SIDELOAD ── */}
      {subTab === 'sideload' && (
        <div className="space-y-4" data-plugins-panel="sideload">
          {/* Tier 1 Security Policy Banner */}
          <div className={`flex items-start gap-3 rounded-xl border p-4 ${subtleCardCls}`}>
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold">{t('settings.plugins.sideload.securityTitle')}</div>
              <p className="mt-1 text-[11px] leading-relaxed opacity-75">
                {t('settings.plugins.sideload.securityDesc')}
              </p>
            </div>
          </div>

          {/* Drag & Drop Archive Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!loopbackBlocked) setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              if (!loopbackBlocked) {
                handleArchiveSelection(e.dataTransfer.files);
              }
            }}
            data-plugins-sideload-dropzone
            className={`rounded-xl border-2 border-dashed p-6 text-center transition ${
              dragOver
                ? 'border-indigo-500 bg-indigo-500/10'
                : isDark
                  ? 'border-slate-700 bg-slate-900/50 hover:border-slate-500'
                  : 'border-slate-300 bg-slate-50/70 hover:border-indigo-300'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".jbplugin,.zip,application/zip"
              className="hidden"
              onChange={(e) => handleArchiveSelection(e.target.files)}
            />
            <FolderArchive className="mx-auto h-8 w-8 text-indigo-500/80" />
            <div className="mt-2.5 text-xs font-bold">
              {t('settings.plugins.sideload.dropTitle')}
            </div>
            <p className="mt-1 text-[11px] opacity-65">
              {t('settings.plugins.sideload.dropDesc')}
            </p>
            <button
              type="button"
              disabled={loopbackBlocked}
              onClick={() => fileInputRef.current?.click()}
              className={`mt-3 inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition disabled:opacity-45 ${subtleBtnCls}`}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{t('settings.plugins.sideload.chooseFileBtn')}</span>
            </button>
          </div>

          {/* Optional SHA-256 Field + Selected File Action Card */}
          <div className={`space-y-3 rounded-xl border p-4 ${cardSurfaceCls}`}>
            <div>
              <label
                htmlFor="jb-sideload-sha256"
                className="block text-xs font-semibold"
              >
                {t('settings.plugins.sideload.sha256Label')}
              </label>
              <input
                id="jb-sideload-sha256"
                type="text"
                value={sideloadSha256}
                onChange={(e) => {
                  setSideloadSha256(e.target.value);
                  setSideloadError(null);
                }}
                placeholder={t('settings.plugins.sideload.sha256Placeholder')}
                disabled={loopbackBlocked}
                className={`mt-1.5 w-full rounded-lg border px-3 py-1.5 font-mono text-xs outline-none transition ${inputCls}`}
              />
            </div>

            {selectedArchive && (
              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2.5 ${subtleCardCls}`}
              >
                <div className="flex min-w-0 items-center gap-2 text-xs">
                  <Package className="h-4 w-4 shrink-0 text-indigo-500" />
                  <span className="truncate font-semibold">{selectedArchive.name}</span>
                  <span className="shrink-0 text-[11px] opacity-65">
                    ({formatFileSizeKb(selectedArchive.size)})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedArchive(null);
                      setSideloadError(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${subtleBtnCls}`}
                  >
                    {t('settings.plugins.sideload.clearFileBtn')}
                  </button>
                  <button
                    type="button"
                    disabled={loopbackBlocked}
                    onClick={handleRequestSideloadInstall}
                    data-plugins-sideload-install
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-45"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{t('settings.plugins.sideload.installBtn')}</span>
                  </button>
                </div>
              </div>
            )}

            {sideloadError && (
              <div className="text-xs font-medium text-rose-500" role="alert">
                {sideloadError}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── PERMISSION REVIEW CONFIRMATION DIALOG ── */}
      {pendingInstall && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          data-plugins-permission-dialog
        >
          <div
            className={`w-full max-w-md rounded-2xl border p-5 shadow-2xl ${
              isDark
                ? 'border-slate-700 bg-slate-900 text-slate-100'
                : 'border-slate-200 bg-white text-slate-800'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-indigo-500" />
                <h3 className="text-sm font-bold">{t('settings.plugins.confirm.title')}</h3>
              </div>
              <button
                type="button"
                disabled={installingPending}
                onClick={() => setPendingInstall(null)}
                aria-label={t('settings.plugins.cancelBtn')}
                className="rounded-lg p-1 opacity-60 transition hover:bg-slate-500/15 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 text-xs leading-relaxed opacity-85">
              {pendingInstall.kind === 'registry'
                ? t('settings.plugins.confirm.registryDesc', {
                    name: pendingInstall.entry.name,
                    version: pendingInstall.entry.latestVersion,
                    source: pendingInstall.entry.registryName,
                  })
                : pendingInstall.kind === 'github'
                  ? t('settings.plugins.confirm.githubDesc', {
                      repo: pendingInstall.ref
                        ? `${pendingInstall.canonical}@${pendingInstall.ref}`
                        : pendingInstall.canonical,
                    })
                  : t('settings.plugins.confirm.sideloadDesc', {
                      filename: pendingInstall.file.name,
                    })}
            </p>

            {/* SHA-256 verification badge when available */}
            {(pendingInstall.kind === 'registry' ||
              (pendingInstall.kind === 'zip' && Boolean(pendingInstall.sha256))) && (
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>{t('settings.plugins.confirm.sha256Verified')}</span>
              </div>
            )}

            {/* Permissions List (known upfront for registry installs, precheck note for GitHub/local zip) */}
            <div className={`mt-3 rounded-xl border p-3 ${subtleCardCls}`}>
              <div className="text-[11px] font-bold">
                {t('settings.plugins.confirm.permissionsHeading')}
              </div>

              {pendingInstall.kind === 'registry' ? (
                pendingInstall.entry.permissions.length === 0 ? (
                  <p className="mt-1.5 text-[11px] opacity-70">
                    {t('settings.plugins.noPermissions')}
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {pendingInstall.entry.permissions.map((perm) => (
                      <li key={perm} className="flex items-start gap-2 text-[11px]">
                        <span className="mt-0.5 rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                          {perm}
                        </span>
                        <span className="opacity-85">{t(getPermissionTranslationKey(perm))}</span>
                      </li>
                    ))}
                  </ul>
                )
              ) : (
                <p className="mt-1.5 text-[11px] leading-relaxed opacity-75">
                  {t('settings.plugins.confirm.githubPrecheckNote')}
                </p>
              )}
            </div>

            <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{t('settings.plugins.confirm.unverifiedWarning')}</span>
            </div>

            {installModalError && (
              <div className="mt-2.5 text-xs font-medium text-rose-500" role="alert">
                {installModalError}
              </div>
            )}

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={installingPending}
                onClick={() => setPendingInstall(null)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${subtleBtnCls}`}
              >
                {t('settings.plugins.cancelBtn')}
              </button>
              <button
                type="button"
                disabled={installingPending}
                onClick={() => {
                  void executePendingInstall();
                }}
                data-plugins-confirm-install-btn
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
              >
                {installingPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>
                  {installingPending
                    ? t('settings.plugins.confirm.installingBtn')
                    : t('settings.plugins.confirm.proceedBtn')}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
