import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Columns3,
  Compass,
  FolderKanban,
  Globe,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  List,
  MessageSquare,
  Puzzle,
  Sparkles,
  Table2,
  Video,
  X,
} from 'lucide-react';
import {
  resolveLocalizedExtensionText,
  useWorkspaceViewExtensions,
  type WorkspaceViewContext,
  type WorkspaceViewExtension,
  type WorkspaceViewMountHandle,
} from '../../core/extensions';
import { useI18n } from '../../i18n';
import { PluginErrorBoundary } from './PluginErrorBoundary';

export interface PluginIconProps {
  icon?: string | React.ReactNode;
  className?: string;
}

const SLUG_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  'layout-grid': LayoutGrid,
  'columns-3': Columns3,
  puzzle: Puzzle,
  sparkles: Sparkles,
  image: ImageIcon,
  globe: Globe,
  list: List,
  table: Table2,
  'table-2': Table2,
  kanban: FolderKanban,
  'folder-kanban': FolderKanban,
  layers: Layers,
  bookmark: Bookmark,
  video: Video,
  'message-square': MessageSquare,
  compass: Compass,
};

/**
 * Renders a Lucide icon by manifest slug (e.g. `'layout-grid'`) or passes through a ReactNode.
 */
export const PluginIcon: React.FC<PluginIconProps> = ({ icon, className = 'h-3.5 w-3.5' }) => {
  if (React.isValidElement(icon)) {
    return icon;
  }
  if (typeof icon === 'string') {
    const slug = icon.trim().toLowerCase();
    const IconComp = SLUG_ICON_MAP[slug] ?? Puzzle;
    return <IconComp className={className} />;
  }
  return <Puzzle className={className} />;
};

interface ImperativePluginMountProps {
  extension: WorkspaceViewExtension;
  ctx: WorkspaceViewContext;
  onMountError: (err: unknown) => void;
}

const ImperativePluginMount: React.FC<ImperativePluginMountProps> = ({
  extension,
  ctx,
  onMountError,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<WorkspaceViewMountHandle>(undefined);
  const latestCtxRef = useRef<WorkspaceViewContext>(ctx);
  latestCtxRef.current = ctx;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !extension.mount) return;

    try {
      handleRef.current = extension.mount(el, latestCtxRef.current);
    } catch (err) {
      onMountError(err);
      return;
    }

    return () => {
      const handle = handleRef.current;
      handleRef.current = undefined;
      try {
        if (typeof handle === 'function') {
          handle();
        } else if (handle && typeof handle === 'object' && handle.unmount) {
          handle.unmount();
        }
      } catch (err) {
        console.error(`[Jotbrink PluginWorkspaceHost] unmount error for "${extension.id}":`, err);
      }
      el.innerHTML = '';
    };
  }, [extension, onMountError]);

  useEffect(() => {
    const handle = handleRef.current;
    if (handle && typeof handle === 'object' && handle.update) {
      try {
        handle.update(ctx);
      } catch (err) {
        onMountError(err);
      }
    }
  }, [ctx, onMountError]);

  return (
    <div
      ref={containerRef}
      data-plugin-mount-container={extension.id}
      className="h-full min-h-0 w-full min-w-0 overflow-hidden"
    />
  );
};

const MountErrorThrower: React.FC<{ error: Error | null }> = ({ error }) => {
  if (error) {
    throw error;
  }
  return null;
};

export interface PluginWorkspaceHostProps {
  viewId: string;
  ctx: WorkspaceViewContext;
  onFallbackToCanvas: () => void;
}

/**
 * Renders an active `WorkspaceViewExtension` (either React `render` or imperative DOM `mount`)
 * inside a `PluginErrorBoundary` with clean fallback when the plugin is unloaded or crashes.
 */
export const PluginWorkspaceHost: React.FC<PluginWorkspaceHostProps> = ({
  viewId,
  ctx,
  onFallbackToCanvas,
}) => {
  const { t, locale } = useI18n();
  const workspaceViews = useWorkspaceViewExtensions();
  const extension = workspaceViews.find((v) => v.id === viewId);
  const [mountError, setMountError] = useState<Error | null>(null);

  useEffect(() => {
    setMountError(null);
  }, [viewId, extension]);

  const handleMountError = useCallback((err: unknown) => {
    setMountError(err instanceof Error ? err : new Error(String(err)));
  }, []);

  if (!extension) {
    return (
      <div
        data-plugin-view-unavailable={viewId}
        className={`flex h-full w-full flex-col items-center justify-center p-6 text-center ${
          ctx.isDark ? 'bg-slate-950 text-slate-200' : 'bg-slate-50 text-slate-700'
        }`}
      >
        <div
          className={`mb-3 flex h-11 w-11 items-center justify-center rounded-2xl ${
            ctx.isDark ? 'bg-slate-800 text-indigo-400' : 'bg-indigo-50 text-indigo-600'
          }`}
        >
          <Puzzle className="h-5 w-5" />
        </div>
        <h3 className="mb-1 text-sm font-bold">{t('plugin.runtime.viewUnavailableTitle')}</h3>
        <p className="mb-4 max-w-xs text-xs opacity-65">
          {t('plugin.runtime.viewUnavailableDesc')}
        </p>
        <button
          type="button"
          onClick={onFallbackToCanvas}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{t('plugin.runtime.backToCanvas')}</span>
        </button>
      </div>
    );
  }

  const displayTitle = resolveLocalizedExtensionText(extension.title, locale, extension.id);

  return (
    <div
      data-plugin-workspace-host={extension.id}
      data-plugin-id={extension.pluginId ?? extension.id}
      className="relative flex h-full min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden"
    >
      <PluginErrorBoundary
        pluginId={extension.pluginId}
        pluginName={displayTitle}
        isDark={ctx.isDark}
        resetKey={`${extension.id}:${ctx.workbook.id}`}
        onAfterDisable={onFallbackToCanvas}
      >
        <MountErrorThrower error={mountError} />
        {extension.render ? (
          extension.render(ctx)
        ) : extension.mount ? (
          <ImperativePluginMount
            extension={extension}
            ctx={ctx}
            onMountError={handleMountError}
          />
        ) : null}
      </PluginErrorBoundary>
      {!ctx.isSecondaryView && (
        <button
          type="button"
          data-plugin-primary-close={extension.id}
          onClick={onFallbackToCanvas}
          title={t('plugin.runtime.backToCanvas')}
          aria-label={t('plugin.runtime.backToCanvas')}
          className={`absolute right-2.5 top-2.5 z-30 flex h-7 w-7 items-center justify-center rounded-lg border shadow-sm backdrop-blur-sm transition ${
            ctx.isDark
              ? 'border-slate-700/80 bg-slate-900/80 text-slate-300 hover:bg-slate-800 hover:text-white'
              : 'border-slate-200/90 bg-white/85 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
};
