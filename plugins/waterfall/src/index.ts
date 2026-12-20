/**
 * Jotbrink Visual Waterfall Plugin (`jotbrink-waterfall`) — Entry Module.
 *
 * Registers the multi-platform adaptive masonry Waterfall Workspace View and
 * Command Palette actions through the Jotbrink Plugin SDK v1 Host API.
 */

import React from 'react';
import type {
  JotbrinkPluginHostApi,
  JotbrinkPluginModule,
  PluginLocale,
} from '../../../src/core/plugins/sdkTypes';
import { createWaterfallTranslator } from './i18n';
import { WaterfallView } from './WaterfallView';

export const WATERFALL_PLUGIN_ID = 'jotbrink-waterfall' as const;
export const WATERFALL_VIEW_ID = 'waterfall' as const;

export function activate(hostApi: JotbrinkPluginHostApi): () => void {
  const disposers: Array<() => void> = [];

  if (hostApi.hasPermission('view:workspace')) {
    const unregisterView = hostApi.registerWorkspaceView({
      id: WATERFALL_VIEW_ID,
      title: (locale: PluginLocale) => createWaterfallTranslator(locale).t('view.title'),
      titleI18n: {
        en: createWaterfallTranslator('en').t('view.title'),
        'zh-TW': createWaterfallTranslator('zh-TW').t('view.title'),
        'zh-CN': createWaterfallTranslator('zh-CN').t('view.title'),
      },
      icon: 'layout-grid',
      order: 10,
      render: (ctx) => React.createElement(WaterfallView, { ctx }),
    });
    disposers.push(unregisterView);
  }

  if (hostApi.hasPermission('ui:command')) {
    const unregisterPrimary = hostApi.registerCommand({
      id: 'open-primary',
      title: (locale: PluginLocale) => createWaterfallTranslator(locale).t('cmd.openPrimary'),
      titleI18n: {
        en: createWaterfallTranslator('en').t('cmd.openPrimary'),
        'zh-TW': createWaterfallTranslator('zh-TW').t('cmd.openPrimary'),
        'zh-CN': createWaterfallTranslator('zh-CN').t('cmd.openPrimary'),
      },
      group: (locale: PluginLocale) => createWaterfallTranslator(locale).t('cmd.group'),
      keywords: (locale: PluginLocale) => createWaterfallTranslator(locale).t('cmd.keywords'),
      icon: 'layout-grid',
      order: 10,
      run: () => {
        hostApi.openWorkspaceView(WATERFALL_VIEW_ID, { target: 'primary' });
      },
    });
    disposers.push(unregisterPrimary);

    const unregisterSecondary = hostApi.registerCommand({
      id: 'open-secondary',
      title: (locale: PluginLocale) => createWaterfallTranslator(locale).t('cmd.openSecondary'),
      titleI18n: {
        en: createWaterfallTranslator('en').t('cmd.openSecondary'),
        'zh-TW': createWaterfallTranslator('zh-TW').t('cmd.openSecondary'),
        'zh-CN': createWaterfallTranslator('zh-CN').t('cmd.openSecondary'),
      },
      group: (locale: PluginLocale) => createWaterfallTranslator(locale).t('cmd.group'),
      keywords: (locale: PluginLocale) => createWaterfallTranslator(locale).t('cmd.keywords'),
      icon: 'columns-3',
      order: 11,
      run: () => {
        hostApi.openWorkspaceView(WATERFALL_VIEW_ID, { target: 'secondary' });
      },
    });
    disposers.push(unregisterSecondary);
  }

  return () => {
    for (const dispose of disposers) {
      try {
        dispose();
      } catch {
        // ignore cleanup error during unload
      }
    }
    disposers.length = 0;
  };
}

export function deactivate(): void {
  // All registrations are automatically disposed via the cleanup callback and hostBridge.
}

const waterfallPluginModule: JotbrinkPluginModule = {
  activate,
  deactivate,
};

export default waterfallPluginModule;
