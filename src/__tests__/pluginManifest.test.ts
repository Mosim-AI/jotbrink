import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  compareSemver,
  isSafePluginRelativePath,
  isValidSemver,
  normalizePluginRelativePath,
  PLUGIN_API_VERSION,
  PLUGIN_PERMISSIONS,
  validatePluginManifest,
} from '../core/plugins/manifest';
import {
  OFFICIAL_PLUGIN_REGISTRY_URL,
  parseGitHubRepoSpec,
  PLUGIN_REGISTRY_SCHEMA_VERSION,
  validatePluginRegistryIndex,
} from '../core/plugins/registrySchema';

const SAMPLE_SHA256 = 'a'.repeat(64);
const HTTPS = 'https://';
const HTTP = 'http://';
const GH_HOST = 'github.com';
const SAMPLE_REPO_URL = `${HTTPS}${GH_HOST}/Mosim-AI/jotbrink-plugins`;
const SAMPLE_DOWNLOAD_URL = `${SAMPLE_REPO_URL}/releases/download/waterfall-v1.0.0/jotbrink-waterfall-1.0.0.jbplugin`;

function makeValidManifest(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    $schema: '../../docs/plugin-manifest.schema.json',
    id: 'jotbrink-waterfall',
    name: 'Visual Waterfall Editor',
    version: '1.0.0',
    apiVersion: '1',
    minAppVersion: '1.4.0',
    description:
      'Pinterest-style responsive masonry viewer & inline editor for X, YouTube, Instagram, Facebook, images, and web links.',
    author: 'Mosim-AI',
    license: 'MIT',
    homepage: SAMPLE_REPO_URL,
    repository: 'Mosim-AI/jotbrink-plugins',
    icon: 'layout-grid',
    entry: 'index.mjs',
    styles: ['styles.css'],
    permissions: ['workbook:read', 'workbook:write', 'view:workspace', 'settings:own'],
    contributes: {
      workspaceViews: [
        {
          id: 'waterfall',
          title: 'Visual Waterfall',
          titleI18n: { en: 'Visual Waterfall', 'zh-TW': '視覺瀑布流', 'zh-CN': '视觉瀑布流' },
          icon: 'layout-grid',
          order: 10,
        },
      ],
      commands: [
        {
          id: 'open-waterfall',
          title: 'Open Visual Waterfall',
          shortcut: 'Mod+Shift+W',
        },
      ],
      toolbarActions: [{ id: 'quick-waterfall', title: 'Waterfall', icon: 'layout-grid' }],
      inspectorSections: [{ id: 'waterfall-meta', title: 'Waterfall Meta', tab: 'topic' }],
      exportFormats: [{ id: 'waterfall-json', label: 'Waterfall JSON', extension: '.json' }],
    },
    settingsSchema: [
      {
        key: 'columnMode',
        type: 'select',
        label: 'Default Column Mode',
        default: 'auto',
        options: [
          { value: 'auto', label: 'Auto' },
          { value: '1', label: '1 Column' },
          { value: '3', label: '3 Columns' },
        ],
      },
      {
        key: 'compactCards',
        type: 'boolean',
        label: 'Compact Cards',
        description: 'Reduce vertical padding inside waterfall cards.',
        default: false,
      },
      {
        key: 'maxBatchSize',
        type: 'number',
        label: 'Max Batch Size',
        min: 10,
        max: 500,
        step: 10,
        default: 100,
      },
      {
        key: 'defaultTagPrefix',
        type: 'string',
        label: 'Default Tag Prefix',
        default: '',
        maxLength: 32,
      },
    ],
    ...overrides,
  };
}

function makeValidRegistry(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    $schema: './registry.schema.json',
    schemaVersion: 1,
    registryId: 'mosim-official',
    name: 'Jotbrink Official Plugin Registry',
    homepage: SAMPLE_REPO_URL,
    updatedAt: '2026-12-20T00:00:00Z',
    plugins: [
      {
        id: 'jotbrink-waterfall',
        name: 'Visual Waterfall Editor',
        summary:
          'Pinterest-style responsive masonry viewer & inline editor for X, YouTube, Instagram, Facebook, images, and web links.',
        description: 'Optional longer description',
        author: 'Mosim-AI',
        license: 'MIT',
        repository: 'Mosim-AI/jotbrink-plugins',
        homepage: SAMPLE_REPO_URL,
        icon: 'layout-grid',
        latestVersion: '1.0.0',
        downloadUrl: SAMPLE_DOWNLOAD_URL,
        sha256: SAMPLE_SHA256,
        category: 'views',
        tags: ['x', 'twitter', 'youtube', 'instagram', 'facebook', 'masonry', 'pinterest', 'waterfall'],
        permissions: ['workbook:read', 'workbook:write', 'view:workspace', 'settings:own'],
        minAppVersion: '1.4.0',
        updatedAt: '2026-12-20T00:00:00Z',
      },
    ],
    ...overrides,
  };
}

describe('Wave 1A: Plugin Manifest v1 Validator & Security Guards', () => {
  it('accepts full and minimal valid plugin manifests and normalizes leading "./" paths', () => {
    const fullRes = validatePluginManifest(makeValidManifest());
    expect(fullRes.ok).toBe(true);
    if (fullRes.ok) {
      expect(fullRes.manifest.id).toBe('jotbrink-waterfall');
      expect(fullRes.manifest.apiVersion).toBe(PLUGIN_API_VERSION);
      expect(fullRes.manifest.minAppVersion).toBe('1.4.0');
      expect(fullRes.manifest.entry).toBe('index.mjs');
      expect(fullRes.manifest.styles).toEqual(['styles.css']);
      expect(fullRes.manifest.settingsSchema?.length).toBe(4);
      expect(fullRes.manifest.contributes?.workspaceViews?.[0].id).toBe('waterfall');
    }

    const minimalRes = validatePluginManifest({
      id: 'hello-world',
      name: 'Hello World',
      version: '0.1.0-alpha.1',
      apiVersion: '1',
      description: 'Minimal plugin example.',
      author: 'Community Dev',
      entry: './dist/index.mjs',
      styles: ['./dist/styles.css'],
      icon: './assets/logo.svg',
      permissions: [],
    });
    expect(minimalRes.ok).toBe(true);
    if (minimalRes.ok) {
      expect(minimalRes.manifest.entry).toBe('dist/index.mjs');
      expect(minimalRes.manifest.styles).toEqual(['dist/styles.css']);
      expect(minimalRes.manifest.icon).toBe('assets/logo.svg');
      expect(minimalRes.manifest.permissions).toEqual([]);
    }
  });

  it('rejects non-object roots, invalid plugin IDs, invalid SemVer, and unsupported apiVersion', () => {
    expect(validatePluginManifest(null).ok).toBe(false);
    expect(validatePluginManifest([]).ok).toBe(false);
    expect(validatePluginManifest('not-an-object').ok).toBe(false);

    const badIds = ['', 'a', 'UpperCase', '-leading-dash', 'bad_underscore', 'bad/path', 'a'.repeat(64)];
    for (const id of badIds) {
      const res = validatePluginManifest(makeValidManifest({ id }));
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.errors.some((e) => e.includes('"id"'))).toBe(true);
      }
    }

    for (const version of ['', '1.0', 'v1.0.0', '01.0.0', '1.0.0.0']) {
      const res = validatePluginManifest(makeValidManifest({ version }));
      expect(res.ok).toBe(false);
    }

    // apiVersion must be string integer "1" (not numeric 1, not "1.0.0", not "2")
    for (const apiVersion of [1, '2', '1.0.0', '', undefined]) {
      const res = validatePluginManifest(makeValidManifest({ apiVersion }));
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.errors.some((e) => e.includes('apiVersion'))).toBe(true);
      }
    }

    const badMinApp = validatePluginManifest(makeValidManifest({ minAppVersion: 'v1.4' }));
    expect(badMinApp.ok).toBe(false);
  });

  it('blocks path traversal, absolute paths, Windows paths, URL schemes, and wrong extensions in entry/styles/icon', () => {
    const maliciousEntries = [
      '../evil.mjs',
      'dist/../../evil.mjs',
      './../evil.mjs',
      '/etc/passwd.mjs',
      '~/evil.mjs',
      'C:/evil.mjs',
      'C:\\evil.mjs',
      'dist\\index.mjs',
      `${HTTPS}evil.invalid/index.mjs`,
      'file:///evil.mjs',
      'data:text/javascript,alert(1).mjs',
      '%2e%2e/evil.mjs',
      'index.mjs?bust=1',
      'index.mjs#hash',
      'index.mjs\u0000.js',
      'dist//index.mjs',
      'dist/./index.mjs',
      'index.ts',
    ];

    for (const entry of maliciousEntries) {
      expect(isSafePluginRelativePath(entry, ['.mjs', '.js'])).toBe(false);
      const res = validatePluginManifest(makeValidManifest({ entry }));
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.errors.some((e) => e.includes('"entry"'))).toBe(true);
      }
    }

    expect(normalizePluginRelativePath('./dist/plugin.mjs', ['.mjs'])).toBe('dist/plugin.mjs');

    const badStyle = validatePluginManifest(makeValidManifest({ styles: ['../outside.css'] }));
    expect(badStyle.ok).toBe(false);

    const badStyleExt = validatePluginManifest(makeValidManifest({ styles: ['styles.scss'] }));
    expect(badStyleExt.ok).toBe(false);

    const badIcon = validatePluginManifest(makeValidManifest({ icon: '../secret.svg' }));
    expect(badIcon.ok).toBe(false);
  });

  it('rejects unknown permissions, duplicate permissions, unsafe HTML, and invalid URLs', () => {
    const unknownPerm = validatePluginManifest(
      makeValidManifest({ permissions: ['workbook:read', 'fs:write'] })
    );
    expect(unknownPerm.ok).toBe(false);
    if (!unknownPerm.ok) {
      expect(unknownPerm.errors.some((e) => e.includes('Unknown permission'))).toBe(true);
    }

    const dupPerm = validatePluginManifest(
      makeValidManifest({ permissions: ['workbook:read', 'workbook:read'] })
    );
    expect(dupPerm.ok).toBe(false);

    const xssName = validatePluginManifest(
      makeValidManifest({ name: '<script>alert(1)</script>' })
    );
    expect(xssName.ok).toBe(false);

    const httpHomepage = validatePluginManifest(
      makeValidManifest({ homepage: `${HTTP}example.invalid` })
    );
    expect(httpHomepage.ok).toBe(false);

    const credHomepage = validatePluginManifest(
      makeValidManifest({ homepage: `${HTTPS}user:pass@example.invalid` })
    );
    expect(credHomepage.ok).toBe(false);

    const badRepo = validatePluginManifest(
      makeValidManifest({ repository: `${HTTP}${GH_HOST}/owner/repo` })
    );
    expect(badRepo.ok).toBe(false);
  });

  it('validates settingsSchema types, bounds, options, and duplicate keys strictly', () => {
    const dupKey = validatePluginManifest(
      makeValidManifest({
        settingsSchema: [
          { key: 'flag', type: 'boolean', label: 'Flag 1' },
          { key: 'flag', type: 'boolean', label: 'Flag 2' },
        ],
      })
    );
    expect(dupKey.ok).toBe(false);

    const badRange = validatePluginManifest(
      makeValidManifest({
        settingsSchema: [{ key: 'cols', type: 'number', label: 'Cols', min: 10, max: 5, default: 6 }],
      })
    );
    expect(badRange.ok).toBe(false);

    const outOfBounds = validatePluginManifest(
      makeValidManifest({
        settingsSchema: [{ key: 'cols', type: 'number', label: 'Cols', min: 1, max: 6, default: 9 }],
      })
    );
    expect(outOfBounds.ok).toBe(false);

    const badSelectDefault = validatePluginManifest(
      makeValidManifest({
        settingsSchema: [
          {
            key: 'mode',
            type: 'select',
            label: 'Mode',
            default: 'nonexistent',
            options: [{ value: 'auto', label: 'Auto' }],
          },
        ],
      })
    );
    expect(badSelectDefault.ok).toBe(false);

    const emptySelectOptions = validatePluginManifest(
      makeValidManifest({
        settingsSchema: [{ key: 'mode', type: 'select', label: 'Mode', options: [] }],
      })
    );
    expect(emptySelectOptions.ok).toBe(false);

    const wrongBoolDefault = validatePluginManifest(
      makeValidManifest({
        settingsSchema: [{ key: 'enabled', type: 'boolean', label: 'Enabled', default: 'true' }],
      })
    );
    expect(wrongBoolDefault.ok).toBe(false);
  });

  it('validates contributes slots and rejects duplicate IDs or invalid tabs', () => {
    const badTab = validatePluginManifest(
      makeValidManifest({
        contributes: {
          inspectorSections: [{ id: 'sec1', title: 'Bad Tab', tab: 'global' }],
        },
      })
    );
    expect(badTab.ok).toBe(false);

    const dupView = validatePluginManifest(
      makeValidManifest({
        contributes: {
          workspaceViews: [
            { id: 'v1', title: 'View 1' },
            { id: 'v1', title: 'View 1 Duplicate' },
          ],
        },
      })
    );
    expect(dupView.ok).toBe(false);

    const unknownSlot = validatePluginManifest(
      makeValidManifest({
        contributes: {
          backendHooks: [],
        },
      })
    );
    expect(unknownSlot.ok).toBe(false);
  });

  it('compares SemVer strings accurately including prereleases', () => {
    expect(isValidSemver('1.4.0')).toBe(true);
    expect(isValidSemver('1.4.0-rc.1+build.42')).toBe(true);
    expect(compareSemver('1.3.0', '1.4.0')).toBe(-1);
    expect(compareSemver('1.4.0', '1.4.0')).toBe(0);
    expect(compareSemver('2.0.0', '1.9.9')).toBe(1);
    expect(compareSemver('1.4.0-alpha.1', '1.4.0')).toBe(-1);
    expect(compareSemver('1.4.0-alpha.2', '1.4.0-alpha.10')).toBe(-1);
  });
});

describe('Wave 1A: GitHub Repo Spec Parser & Plugin Registry Schema v1', () => {
  it('parses all supported GitHub repo shorthands and HTTPS URLs cleanly', () => {
    expect(OFFICIAL_PLUGIN_REGISTRY_URL).toContain('Mosim-AI/jotbrink-plugins');

    const cases: Array<{ input: string; canonical: string; ref?: string }> = [
      { input: 'Mosim-AI/jotbrink-plugins', canonical: 'Mosim-AI/jotbrink-plugins' },
      {
        input: 'Mosim-AI/jotbrink-plugins@v1.0.0',
        canonical: 'Mosim-AI/jotbrink-plugins',
        ref: 'v1.0.0',
      },
      {
        input: 'github:owner-1/my.plugin_repo@release/v1.2',
        canonical: 'owner-1/my.plugin_repo',
        ref: 'release/v1.2',
      },
      {
        input: SAMPLE_REPO_URL,
        canonical: 'Mosim-AI/jotbrink-plugins',
      },
      {
        input: `${SAMPLE_REPO_URL}/`,
        canonical: 'Mosim-AI/jotbrink-plugins',
      },
      {
        input: `${HTTPS}www.${GH_HOST}/Mosim-AI/jotbrink-plugins.git`,
        canonical: 'Mosim-AI/jotbrink-plugins',
      },
      {
        input: `${SAMPLE_REPO_URL}/tree/main`,
        canonical: 'Mosim-AI/jotbrink-plugins',
        ref: 'main',
      },
      {
        input: `${SAMPLE_REPO_URL}/tree/feat/waterfall-v2`,
        canonical: 'Mosim-AI/jotbrink-plugins',
        ref: 'feat/waterfall-v2',
      },
      {
        input: `${SAMPLE_REPO_URL}/releases/tag/waterfall-v1.0.0`,
        canonical: 'Mosim-AI/jotbrink-plugins',
        ref: 'waterfall-v1.0.0',
      },
    ];

    for (const tc of cases) {
      const res = parseGitHubRepoSpec(tc.input);
      expect(res.ok, `Expected valid parse for "${tc.input}"`).toBe(true);
      if (res.ok) {
        expect(res.spec.canonical).toBe(tc.canonical);
        expect(res.spec.ref).toBe(tc.ref);
        expect(res.spec.url).toBe(`${HTTPS}${GH_HOST}/${tc.canonical}`);
      }
    }
  });

  it('rejects malformed, non-GitHub, non-HTTPS, credentialed, or traversal repo specs', () => {
    const rejectedInputs = [
      '',
      '   ',
      'just-owner',
      'owner/repo/extra',
      'owner/repo@',
      'owner/repo@a@b',
      'owner/repo@../evil',
      'owner/repo@-flag',
      '-badowner/repo',
      'bad--owner/repo',
      'owner/..',
      'owner/repo?tab=readme',
      'owner/repo#top',
      `${HTTP}${GH_HOST}/owner/repo`,
      `${HTTPS}gitlab.invalid/owner/repo`,
      `${HTTPS}${GH_HOST}.evil.invalid/owner/repo`,
      `${HTTPS}user:token@${GH_HOST}/owner/repo`,
      `${HTTPS}${GH_HOST}:8443/owner/repo`,
      `${HTTPS}${GH_HOST}/owner/repo/issues/42`,
      `${HTTPS}${GH_HOST}/owner/repo/blob/main/README.md`,
      'javascript:alert(1)',
      'file:///etc/passwd',
    ];

    for (const raw of rejectedInputs) {
      const res = parseGitHubRepoSpec(raw);
      expect(res.ok, `Expected rejection for "${raw}"`).toBe(false);
    }
  });

  it('validates the official Mosim-AI/jotbrink-plugins registry.json contract and normalizes uppercase SHA-256', () => {
    const res = validatePluginRegistryIndex(makeValidRegistry());
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.index.schemaVersion).toBe(PLUGIN_REGISTRY_SCHEMA_VERSION);
      expect(res.index.registryId).toBe('mosim-official');
      expect(res.index.plugins.length).toBe(1);
      expect(res.index.plugins[0].id).toBe('jotbrink-waterfall');
      expect(res.index.plugins[0].sha256).toBe(SAMPLE_SHA256);
    }

    // Empty registry is valid
    const emptyRes = validatePluginRegistryIndex(makeValidRegistry({ plugins: [] }));
    expect(emptyRes.ok).toBe(true);

    // Uppercase hex SHA-256 normalizes to lowercase
    const upperSha = 'ABCDEF0123456789'.repeat(4);
    const upperRes = validatePluginRegistryIndex(
      makeValidRegistry({
        plugins: [
          {
            ...(makeValidRegistry().plugins as Record<string, unknown>[])[0],
            sha256: upperSha,
          },
        ],
      })
    );
    expect(upperRes.ok).toBe(true);
    if (upperRes.ok) {
      expect(upperRes.index.plugins[0].sha256).toBe(upperSha.toLowerCase());
    }
  });

  it('rejects invalid registry schema versions, non-HTTPS downloads, bad SHA-256, duplicate IDs, and unknown permissions', () => {
    expect(validatePluginRegistryIndex(makeValidRegistry({ schemaVersion: 2 })).ok).toBe(false);
    expect(validatePluginRegistryIndex(makeValidRegistry({ updatedAt: 'not-a-date' })).ok).toBe(
      false
    );

    const basePlugin = (makeValidRegistry().plugins as Record<string, unknown>[])[0];

    const dupPlugins = validatePluginRegistryIndex(
      makeValidRegistry({ plugins: [basePlugin, { ...basePlugin }] })
    );
    expect(dupPlugins.ok).toBe(false);
    if (!dupPlugins.ok) {
      expect(dupPlugins.errors.some((e) => e.includes('Duplicate plugin id'))).toBe(true);
    }

    const httpDownload = validatePluginRegistryIndex(
      makeValidRegistry({
        plugins: [{ ...basePlugin, downloadUrl: `${HTTP}example.invalid/plugin.jbplugin` }],
      })
    );
    expect(httpDownload.ok).toBe(false);

    const badSha = validatePluginRegistryIndex(
      makeValidRegistry({
        plugins: [{ ...basePlugin, sha256: 'not-a-valid-sha256' }],
      })
    );
    expect(badSha.ok).toBe(false);

    const unknownPerm = validatePluginRegistryIndex(
      makeValidRegistry({
        plugins: [{ ...basePlugin, permissions: ['shell:exec'] }],
      })
    );
    expect(unknownPerm.ok).toBe(false);

    const badMinApp = validatePluginRegistryIndex(
      makeValidRegistry({
        plugins: [{ ...basePlugin, minAppVersion: 'invalid' }],
      })
    );
    expect(badMinApp.ok).toBe(false);
  });

  it('keeps docs/plugin-manifest.schema.json in sync with TypeScript permission and apiVersion constants', async () => {
    const schemaPath = path.resolve(process.cwd(), 'docs/plugin-manifest.schema.json');
    const raw = await fs.readFile(schemaPath, 'utf8');
    const schema = JSON.parse(raw) as {
      $schema: string;
      properties: { apiVersion: { const: string } };
      $defs: { permission: { enum: string[] } };
    };

    expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(schema.properties.apiVersion.const).toBe(PLUGIN_API_VERSION);
    expect(schema.$defs.permission.enum).toEqual([...PLUGIN_PERMISSIONS]);
  });
});
