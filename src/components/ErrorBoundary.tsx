import React from 'react';
import { t } from '../i18n';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || t('errorBoundary.unknownError'),
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center bg-slate-50 p-6 text-center text-slate-800">
          <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h1 className="text-lg font-bold text-rose-600">{t('errorBoundary.title')}</h1>
            <p className="mt-2 text-xs text-slate-600">
              {t('errorBoundary.description')}
            </p>
            <pre className="mt-3 max-h-28 overflow-auto rounded-lg bg-slate-100 p-2.5 text-left font-mono text-[11px] text-rose-700">
              {this.state.errorMessage}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              {t('errorBoundary.reloadBtn')}
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
