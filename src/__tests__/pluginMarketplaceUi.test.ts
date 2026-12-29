import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildDefaultPluginConfig,
  PluginSettingsForm,
  resolveLocalizedFieldText,
  validatePluginConfigDraft,
} from '../components/Modals/PluginSettingsForm';
import {
  encodeBytesToBase64,
  filterCatalogPlugins,
  getCatalogCategories,
  getPermissionTranslationKey,
  getPluginRuntimeStatus,
  getPluginWorkspaceViews,
  getSourceBadgeTranslationKey,
  PluginMarketplaceSection,
  type CatalogPluginEntry,
  type PluginInstallSourceType,
} from '../components/Modals/PluginMarketplaceSection';
import { TopToolbar } from '../components/Toolbar/TopToolbar';
import {
  registerWorkspaceView,
  resetExtensionRegistry,
} from '../core/extensions';
import { PLUGIN_PERMISSIONS, type PluginSettingField } from '../core/plugins/manifest';
import { setActiveLocale } from '../i18n/core';
import { t } from '../i18n/messages';
import { useSettingsStore } from '../store/useSettingsStore';

const SCHEME = ['https', '://'].join('');
const buildUrl = (hostParts: string[], pathPart: string): string =>
  `${SCHEME}${hostParts.join('.')}${pathPart}`;

const CJK_REGEX = /[\u4e00-\u9fff]/;

const SAMPLE_SCHEMA: PluginSettingField[] = [
  {
    key: 'compactMode',
    type: 'boolean',
    label: 'Compact Cards',
    labelI18n: { en: 'Compact Cards', 'zh-TW': '緊湊卡片', 'zh-CN': '紧凑卡片' },
    description: 'Use tighter spacing inside cards.',
    descriptionI18n: { 'zh-TW': '縮減卡片內部留白間距。', 'zh-CN': '缩减卡片内部留白间距。' },
    default: true,
  },
  {
    key: 'columnMode',
    type: 'select',
    label: 'Column Mode',
    default: 'auto',
    options: [
      { value: 'auto', label: 'Auto', labelI18n: { 'zh-TW': '自動', 'zh-CN': '自动' } },
      { value: '1', label: '1 Column' },
      { value: '3', label: '3 Columns' },
    ],
  },
  {
    key: 'maxItems',
    type: 'number',
    label: 'Max Items',
    min: 10,
    max: 500,
    step: 10,
    default: 120,
  },
  {
    key: 'tagPrefix',
    type: 'string',
    label: 'Tag Prefix',
    placeholder: 'e.g. inbox',
    maxLength: 16,
    default: '',
  },
];

function makeCatalogEntries(): CatalogPluginEntry[] {
  const sha = 'a'.repeat(64);
  const repoUrl = buildUrl(['github', 'com'], '/Mosim-AI/jotbrink-plugins');
  return [
    {
      id: 'jotbrink-waterfall',
      name: 'Visual Waterfall Editor',
      summary: 'Pinterest-style responsive masonry viewer for X, YouTube, IG, FB, and images.',
      author: 'Mosim-AI',
      repository: 'Mosim-AI/jotbrink-plugins',
      homepage: repoUrl,
      latestVersion: '1.0.0',
      downloadUrl: `${repoUrl}/releases/download/v1.0.0/waterfall.jbplugin`,
      sha256: sha,
      category: 'views',
      tags: ['x', 'youtube', 'masonry', 'waterfall'],
      permissions: ['workbook:read', 'workbook:write', 'view:workspace', 'settings:own'],
      minAppVersion: '1.4.0',
      updatedAt: '2026-12-20T00:00:00Z',
      registryUrl: buildUrl(['raw', 'githubusercontent', 'com'], '/Mosim-AI/jotbrink-plugins/main/registry.json'),
      registryName: 'Jotbrink Official Plugin Registry',
      isOfficial: true,
      installed: false,
      installedVersion: null,
      updateAvailable: false,
    },
    {
      id: 'community-kanban',
      name: 'Kanban Board View',
      summary: 'Organize topic tasks across status columns.',
      author: 'Community Dev',
      repository: 'community/jotbrink-kanban',
      latestVersion: '0.4.2',
      downloadUrl: buildUrl(['example', 'invalid'], '/kanban-0.4.2.jbplugin'),
      sha256: sha,
      category: 'productivity',
      tags: ['tasks', 'kanban', 'board'],
      permissions: ['workbook:read', 'workbook:write', 'view:workspace'],
      minAppVersion: '1.4.0',
      updatedAt: '2026-12-19T00:00:00Z',
      registryUrl: buildUrl(['example', 'invalid'], '/registry.json'),
      registryName: 'Community Curated',
      isOfficial: false,
      installed: true,
      installedVersion: '0.4.0',
      updateAvailable: true,
    },
    {
      id: 'latex-snippets',
      name: 'LaTeX Quick Snippets',
      summary: 'Insert math templates rapidly from the Command Palette.',
      author: 'Math Guild',
      repository: 'mathguild/latex-snippets',
      latestVersion: '1.1.0',
      downloadUrl: buildUrl(['example', 'invalid'], '/latex-1.1.0.jbplugin'),
      sha256: sha,
      category: 'z-experimental',
      tags: ['math', 'latex'],
      permissions: ['ui:command'],
      minAppVersion: '1.4.0',
      updatedAt: '2026-12-18T00:00:00Z',
      registryUrl: buildUrl(['example', 'invalid'], '/registry.json'),
      registryName: 'Community Curated',
      isOfficial: false,
      installed: true,
      installedVersion: '1.1.0',
      updateAvailable: false,
    },
  ];
}

function setTestLocale(locale: 'en' | 'zh-TW' | 'zh-CN' | null): void {
  const pref = locale ?? 'auto';
  setActiveLocale(locale);
  // Zustand v5 reads `getInitialState()` during React `renderToStaticMarkup` (SSR),
  // so sync both the live state and the initial snapshot for deterministic cross-OS tests.
  useSettingsStore.getInitialState().settings.locale = pref;
  useSettingsStore.setState((state) => ({
    settings: {
      ...state.settings,
      locale: pref,
    },
  }));
}

afterEach(() => {
  setTestLocale(null);
});

describe('Wave 2B: PluginSettingsForm Helpers & Declarative Rendering', () => {
  it('resolves localized i18n field text with exact, base-language, and default fallbacks', () => {
    const map = { en: 'Compact', 'zh-TW': '緊湊', 'zh-CN': '紧凑', fr: 'Compacte' };
    expect(resolveLocalizedFieldText('Fallback', map, 'zh-TW')).toBe('緊湊');
    expect(resolveLocalizedFieldText('Fallback', map, 'zh-CN')).toBe('紧凑');
    expect(resolveLocalizedFieldText('Fallback', map, 'fr-CA')).toBe('Compacte');
    expect(resolveLocalizedFieldText('Fallback', map, 'de')).toBe('Fallback');
    expect(resolveLocalizedFieldText('Fallback', undefined, 'zh-TW')).toBe('Fallback');
  });

  it('builds default config and validates number bounds, maxLength, and select options strictly', () => {
    const defaults = buildDefaultPluginConfig(SAMPLE_SCHEMA);
    expect(defaults).toEqual({
      compactMode: true,
      columnMode: 'auto',
      maxItems: 120,
      tagPrefix: '',
    });

    // Valid draft with numeric string coercion
    const valid = validatePluginConfigDraft(SAMPLE_SCHEMA, {
      compactMode: false,
      columnMode: '3',
      maxItems: '250',
      tagPrefix: 'clip',
    });
    expect(valid.ok).toBe(true);
    expect(valid.config).toEqual({
      compactMode: false,
      columnMode: '3',
      maxItems: 250,
      tagPrefix: 'clip',
    });

    // Invalid bounds & maxLength & NaN
    const tooSmall = validatePluginConfigDraft(SAMPLE_SCHEMA, {
      ...defaults,
      maxItems: '5',
      tagPrefix: 'this-prefix-is-way-too-long',
    });
    expect(tooSmall.ok).toBe(false);
    expect(tooSmall.errors.maxItems).toEqual({ code: 'min', limit: 10 });
    expect(tooSmall.errors.tagPrefix).toEqual({ code: 'maxLength', limit: 16 });

    const tooLarge = validatePluginConfigDraft(SAMPLE_SCHEMA, { ...defaults, maxItems: 999 });
    expect(tooLarge.ok).toBe(false);
    expect(tooLarge.errors.maxItems).toEqual({ code: 'max', limit: 500 });

    const notNumber = validatePluginConfigDraft(SAMPLE_SCHEMA, { ...defaults, maxItems: '' });
    expect(notNumber.ok).toBe(false);
    expect(notNumber.errors.maxItems).toEqual({ code: 'number' });

    // Unknown select value safely falls back to schema default
    const badSelect = validatePluginConfigDraft(SAMPLE_SCHEMA, {
      ...defaults,
      columnMode: '999',
    });
    expect(badSelect.ok).toBe(true);
    expect(badSelect.config.columnMode).toBe('auto');
  });

  it('renders all 4 declarative field types and localized labels via SSR in EN, zh-TW, and zh-CN', () => {
    setTestLocale('en');
    const enHtml = renderToStaticMarkup(
      React.createElement(PluginSettingsForm, {
        pluginId: 'jotbrink-waterfall',
        schema: SAMPLE_SCHEMA,
        value: { compactMode: true, columnMode: '3', maxItems: 100, tagPrefix: 'x' },
        isDark: false,
        onSave: () => true,
      })
    );
    expect(enHtml).toContain('data-plugin-settings-form="jotbrink-waterfall"');
    expect(enHtml).toContain('role="switch"');
    expect(enHtml).toContain('type="number"');
    expect(enHtml).toContain('type="text"');
    expect(enHtml).toContain('<select');
    expect(enHtml).toContain('Compact Cards');
    expect(CJK_REGEX.test(enHtml)).toBe(false);

    setTestLocale('zh-TW');
    const zhTwHtml = renderToStaticMarkup(
      React.createElement(PluginSettingsForm, {
        pluginId: 'jotbrink-waterfall',
        schema: SAMPLE_SCHEMA,
        value: {},
        isDark: true,
        onSave: () => true,
      })
    );
    expect(zhTwHtml).toContain('緊湊卡片');
    expect(zhTwHtml).toContain('自動');

    setTestLocale('zh-CN');
    const zhCnHtml = renderToStaticMarkup(
      React.createElement(PluginSettingsForm, {
        pluginId: 'jotbrink-waterfall',
        schema: [],
        value: {},
        isDark: false,
        onSave: () => true,
      })
    );
    expect(zhCnHtml).toContain('data-plugin-settings-empty="jotbrink-waterfall"');
    expect(zhCnHtml).toContain('此插件未提供可配置的设置项');
  });
});

describe('Wave 2B: PluginMarketplaceSection Filtering, Encoding & Trilingual SSR', () => {
  it('filters catalog entries by category and multi-token search across tags, summary, and author', () => {
    const entries = makeCatalogEntries();

    expect(getCatalogCategories(entries)).toEqual(['all', 'views', 'productivity', 'z-experimental']);
    expect(filterCatalogPlugins(entries, '', 'all').length).toBe(3);
    expect(filterCatalogPlugins(entries, '', 'views').map((e) => e.id)).toEqual([
      'jotbrink-waterfall',
    ]);
    expect(filterCatalogPlugins(entries, 'youtube masonry', 'all').map((e) => e.id)).toEqual([
      'jotbrink-waterfall',
    ]);
    expect(filterCatalogPlugins(entries, 'community kanban', 'all').map((e) => e.id)).toEqual([
      'community-kanban',
    ]);
    expect(filterCatalogPlugins(entries, 'latex', 'views')).toEqual([]);
  });

  it('maps every PluginPermission and sourceType to valid trilingual translation keys', () => {
    for (const perm of PLUGIN_PERMISSIONS) {
      const key = getPermissionTranslationKey(perm);
      const enVal = t(key, undefined, 'en');
      const twVal = t(key, undefined, 'zh-TW');
      const cnVal = t(key, undefined, 'zh-CN');
      expect(enVal.length).toBeGreaterThan(5);
      expect(CJK_REGEX.test(enVal)).toBe(false);
      expect(twVal.length).toBeGreaterThan(2);
      expect(cnVal.length).toBeGreaterThan(2);
    }

    const sources: PluginInstallSourceType[] = ['official', 'github', 'custom', 'local'];
    for (const src of sources) {
      const key = getSourceBadgeTranslationKey(src);
      expect(CJK_REGEX.test(t(key, undefined, 'en'))).toBe(false);
      expect(t(key, undefined, 'zh-TW').length).toBeGreaterThan(0);
      expect(t(key, undefined, 'zh-CN').length).toBeGreaterThan(0);
    }
  });

  it('encodes binary archive bytes to base64 accurately', () => {
    const sample = new Uint8Array([80, 75, 3, 4, 0, 255, 128, 42]);
    const encoded = encodeBytesToBase64(sample);
    const decoded = Buffer.from(encoded, 'base64');
    expect(Array.from(decoded)).toEqual(Array.from(sample));
  });

  it('renders all 3 marketplace sub-tabs cleanly via SSR with zero CJK leaks in English mode', () => {
    setTestLocale('en');
    for (const initialTab of ['installed', 'explore', 'sideload'] as const) {
      const html = renderToStaticMarkup(
        React.createElement(PluginMarketplaceSection, {
          isDark: false,
          active: false,
          initialTab,
        })
      );
      expect(html).toContain('data-settings-plugins-section');
      expect(html).toContain(`data-plugins-panel="${initialTab}"`);
      expect(CJK_REGEX.test(html)).toBe(false);
    }

    setTestLocale('zh-TW');
    const exploreTw = renderToStaticMarkup(
      React.createElement(PluginMarketplaceSection, {
        isDark: true,
        active: false,
        initialTab: 'explore',
      })
    );
    expect(exploreTw).toContain('從 GitHub 直接安裝');
    expect(exploreTw).toContain('data-plugins-github-form');
    expect(exploreTw).toContain('data-plugins-catalog-search');

    setTestLocale('zh-CN');
    const sideloadCn = renderToStaticMarkup(
      React.createElement(PluginMarketplaceSection, {
        isDark: true,
        active: false,
        initialTab: 'sideload',
      })
    );
    expect(sideloadCn).toContain('Tier 1 纯前端安全侧载原则');
    expect(sideloadCn).toContain('data-plugins-sideload-dropzone');
  });

  it('filters plugin workspace views and resolves runtime status badges accurately', () => {
    const views = [
      {
        id: 'jotbrink-waterfall:waterfall',
        pluginId: 'jotbrink-waterfall',
        title: 'Waterfall',
      },
      {
        id: 'other-plugin:board',
        pluginId: 'other-plugin',
        title: 'Board',
      },
      {
        id: 'jotbrink-waterfall:gallery',
        title: 'Gallery',
      },
    ];

    expect(getPluginWorkspaceViews('jotbrink-waterfall', views).map((v) => v.id)).toEqual([
      'jotbrink-waterfall:waterfall',
      'jotbrink-waterfall:gallery',
    ]);
    expect(getPluginWorkspaceViews('missing-plugin', views)).toEqual([]);

    expect(getPluginRuntimeStatus({ enabled: false })).toBe('disabled');
    expect(
      getPluginRuntimeStatus(
        { enabled: true },
        {
          id: 'p1',
          manifest: {} as never,
          enabled: true,
          status: 'loading',
          config: {},
          registeredViewIds: [],
        }
      )
    ).toBe('loading');
    expect(
      getPluginRuntimeStatus(
        { enabled: true },
        {
          id: 'p1',
          manifest: {} as never,
          enabled: true,
          status: 'error',
          error: 'Import failed',
          config: {},
          registeredViewIds: [],
        }
      )
    ).toBe('error');
    expect(getPluginRuntimeStatus({ enabled: true })).toBe('active');
  });

  it('shows TopToolbar plugin views button only when a plugin workspace view is registered', () => {
    resetExtensionRegistry();
    setTestLocale('en');

    const toolbarProps = {
      agentOpen: false,
      onToggleAgent: () => {},
      onStartPitch: () => {},
      onOpenFiles: () => {},
      onOpenSettings: () => {},
    };

    const emptyHtml = renderToStaticMarkup(React.createElement(TopToolbar, toolbarProps));
    expect(emptyHtml).not.toContain('data-toolbar-plugins-btn');

    const unregister = registerWorkspaceView({
      id: 'jotbrink-waterfall:waterfall',
      pluginId: 'jotbrink-waterfall',
      title: 'Waterfall',
      icon: 'layout-grid',
      render: () => null,
    });

    try {
      const withViewHtml = renderToStaticMarkup(React.createElement(TopToolbar, toolbarProps));
      expect(withViewHtml).toContain('data-toolbar-plugins-btn');
      expect(withViewHtml).toContain('title="Plugin Views"');
      expect(withViewHtml).toContain('aria-label="Plugin Views"');
      const pluginsBtnMatch = withViewHtml.match(/<button[^>]*data-toolbar-plugins-btn[^>]*>[\s\S]*?<\/button>/);
      expect(pluginsBtnMatch).not.toBeNull();
      expect(CJK_REGEX.test(pluginsBtnMatch![0])).toBe(false);
    } finally {
      unregister();
      resetExtensionRegistry();
    }
  });

  it('provides trilingual translations for plugin launch and runtime status keys', () => {
    const keys = [
      'plugin.runtime.openInPrimary',
      'settings.plugins.openViewBtn',
      'settings.plugins.openViewTitle',
      'settings.plugins.closeViewBtn',
      'settings.plugins.closeViewTitle',
      'settings.plugins.runtimeLoadingBadge',
      'settings.plugins.runtimeErrorBadge',
      'settings.plugins.runtimeErrorHint',
      'settings.plugins.commandPaletteHint',
      'toolbar.plugins.title',
      'toolbar.plugins.menuHeader',
    ] as const;

    for (const key of keys) {
      const enVal = t(key, { name: 'Waterfall' }, 'en');
      const twVal = t(key, { name: 'Waterfall' }, 'zh-TW');
      const cnVal = t(key, { name: 'Waterfall' }, 'zh-CN');
      expect(enVal.length).toBeGreaterThan(0);
      expect(CJK_REGEX.test(enVal)).toBe(false);
      expect(twVal.length).toBeGreaterThan(0);
      expect(cnVal.length).toBeGreaterThan(0);
    }
  });
});
