import React from 'react';
import { AlertTriangle, PowerOff, RotateCcw } from 'lucide-react';
import { disablePluginFromHost } from '../../core/plugins/pluginLoader';
import { t as translateGlobal } from '../../i18n';
import { useWorkbookStore } from '../../store/useWorkbookStore';

export interface PluginErrorBoundaryProps {
  pluginId?: string;
  pluginName?: string;
  isDark: boolean;
  resetKey?: string;
  onAfterDisable?: () => void;
  children?: React.ReactNode;
}

interface PluginErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  disabling: boolean;
}

/**
 * Isolates rendering failures inside third-party or official plugin UIs so a buggy
 * plugin can never crash the Jotbrink workspace, offering one-click retry or disable.
 */
export class PluginErrorBoundary extends React.Component<
  PluginErrorBoundaryProps,
  PluginErrorBoundaryState
> {
  constructor(props: PluginErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      disabling: false,
    };
  }

  static getDerivedStateFromError(error: unknown): Partial<PluginErrorBoundaryState> {
    const message = error instanceof Error ? error.message : String(error ?? 'Unknown error');
    return {
      hasError: true,
      errorMessage: message,
    };
  }

  componentDidCatch(error: unknown, errorInfo: React.ErrorInfo): void {
    console.error(
      `[Jotbrink PluginErrorBoundary:${this.props.pluginId ?? 'unknown'}]`,
      error,
      errorInfo
    );
  }

  componentDidUpdate(prevProps: PluginErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '', disabling: false });
    }
  }

  private handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '', disabling: false });
  };

  private handleDisablePlugin = async () => {
    const { pluginId, pluginName, onAfterDisable } = this.props;
    if (!pluginId) {
      onAfterDisable?.();
      return;
    }
    this.setState({ disabling: true });
    try {
      await disablePluginFromHost(pluginId);
      useWorkbookStore.getState().showToast(
        translateGlobal('plugin.runtime.disabledToast', {
          name: pluginName || pluginId,
        })
      );
      onAfterDisable?.();
    } finally {
      this.setState({ disabling: false });
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { isDark, pluginId, pluginName } = this.props;
    const displayName = pluginName || pluginId || 'Plugin';

    return (
      <div
        role="alert"
        data-plugin-error-boundary={pluginId ?? 'unknown'}
        className={`flex h-full w-full items-center justify-center p-6 ${
          isDark ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-800'
        }`}
      >
        <div
          className={`w-full max-w-md rounded-2xl border p-5 shadow-lg ${
            isDark
              ? 'border-rose-500/30 bg-slate-900 text-slate-100'
              : 'border-rose-200 bg-white text-slate-800'
          }`}
        >
          <div className="mb-3 flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-500">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-bold">
                {translateGlobal('plugin.runtime.errorTitle')}
              </h3>
              <p className="truncate text-[11px] opacity-65">{displayName}</p>
            </div>
          </div>

          <p className="mb-3 text-xs leading-relaxed opacity-80">
            {translateGlobal('plugin.runtime.errorDesc', { name: displayName })}
          </p>

          {this.state.errorMessage && (
            <pre
              className={`mb-4 max-h-28 overflow-auto rounded-lg border p-2.5 font-mono text-[11px] leading-snug ${
                isDark
                  ? 'border-slate-800 bg-slate-950 text-rose-300'
                  : 'border-slate-200 bg-slate-50 text-rose-700'
              }`}
            >
              {this.state.errorMessage}
            </pre>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-plugin-error-retry
              onClick={this.handleRetry}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                isDark
                  ? 'border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700'
                  : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{translateGlobal('common.retry')}</span>
            </button>

            {pluginId && (
              <button
                type="button"
                data-plugin-error-disable
                disabled={this.state.disabling}
                onClick={() => void this.handleDisablePlugin()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-500 disabled:opacity-50"
              >
                <PowerOff className="h-3.5 w-3.5" />
                <span>{translateGlobal('plugin.runtime.disablePlugin')}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}
