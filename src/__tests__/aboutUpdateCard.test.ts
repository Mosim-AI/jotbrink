import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AboutUpdateCard,
  type UpdateCheckResponse,
  type UpdateJobSnapshot,
} from '../components/Modals/AboutUpdateCard';
import { setActiveLocale } from '../i18n/core';
import { useSettingsStore } from '../store/useSettingsStore';

const CJK_REGEX = /[\u4e00-\u9fff]/;

function makeCheckData(overrides: Partial<UpdateCheckResponse> = {}): UpdateCheckResponse {
  return {
    ok: true,
    checkedAt: 1700000000000,
    cached: false,
    repo: 'Mosim-AI/jotbrink',
    releasesUrl: 'https://github.com/Mosim-AI/jotbrink/releases',
    currentVersion: '1.3.0',
    runningVersion: '1.3.0',
    latestVersion: '1.4.1',
    latestTag: 'v1.4.1',
    latestSource: 'release',
    releaseName: 'v1.4.1',
    releaseUrl: 'https://github.com/Mosim-AI/jotbrink/releases/tag/v1.4.1',
    publishedAt: '2026-12-23T00:00:00Z',
    releaseNotes: null,
    status: 'update_available',
    updateAvailable: true,
    restartRecommended: false,
    rateLimited: false,
    retryAfterSec: null,
    checkError: null,
    environment: {
      mode: 'standalone',
      installType: 'git',
      platform: 'win32',
      nodeVersion: '20.18.0',
      branch: 'main',
      upstream: 'origin/main',
      commitShort: 'abc1234',
      dirty: false,
      dirtyCount: 0,
      aheadCount: 0,
      behindCount: 2,
      canOneClickUpdate: false,
      cannotApplyReason: 'unsupported_node',
      manualCommand: null,
    },
    job: {
      id: null,
      phase: 'idle',
      running: false,
      startedAt: null,
      finishedAt: null,
      fromVersion: null,
      toVersion: null,
      fromCommit: null,
      toCommit: null,
      depsInstalled: false,
      rolledBack: false,
      codeRolledBack: false,
      depsRollback: 'skipped',
      distRollback: 'skipped',
      oldPid: null,
      oldStartedAt: null,
      errorCode: null,
      errorMessage: null,
      logs: [],
    },
    ...overrides,
  };
}

function makeErrorJob(overrides: Partial<UpdateJobSnapshot> = {}): UpdateJobSnapshot {
  return {
    id: 'upd_test',
    phase: 'error',
    running: false,
    startedAt: 1700000000000,
    finishedAt: 1700000005000,
    fromVersion: '1.4.0',
    toVersion: '1.4.1',
    fromCommit: 'aaaaaaa',
    toCommit: 'bbbbbbb',
    depsInstalled: true,
    rolledBack: false,
    codeRolledBack: true,
    depsRollback: 'failed',
    distRollback: 'success',
    oldPid: 1234,
    oldStartedAt: 1699999999000,
    errorCode: 'BUILD_FAILED',
    errorMessage: 'tsc failed | Rollback issues: Dependency restore failed (EBUSY).',
    logs: ['[update] Running npm run build...', '[update] Dependency restore failed (EBUSY).'],
    ...overrides,
  };
}

function setTestLocale(locale: 'en' | 'zh-TW' | 'zh-CN' | null): void {
  const pref = locale ?? 'auto';
  setActiveLocale(locale);
  useSettingsStore.getInitialState().settings.locale = pref;
  useSettingsStore.setState((s) => ({
    settings: { ...s.settings, locale: pref },
  }));
}

afterEach(() => {
  setTestLocale(null);
});

describe('AboutUpdateCard UI — Node version guard & granular rollback status', () => {
  it('renders unsupported_node degraded guide with version, supported range, and nodejs.org link across en, zh-TW, zh-CN', () => {
    const checkData = makeCheckData();

    for (const locale of ['en', 'zh-TW', 'zh-CN'] as const) {
      setTestLocale(locale);
      const html = renderToStaticMarkup(
        React.createElement(AboutUpdateCard, {
          isDark: false,
          subtleBtnCls: '',
          active: false,
          initialCheckData: checkData,
        })
      );

      expect(html, locale).toContain('data-update-degraded-guide="unsupported_node"');
      expect(html, locale).toContain('v20.18.0');
      expect(html, locale).toContain('24 LTS');
      expect(html, locale).toContain('22.13.0');
      expect(html, locale).toContain('https://nodejs.org/');
      expect(html, locale).not.toContain('data-apply-update-btn');

      if (locale === 'en') {
        expect(CJK_REGEX.test(html)).toBe(false);
      }
    }
  });

  it('renders post-pull UNSUPPORTED_NODE and NODE_CHECK_FAILED error guidance', () => {
    setTestLocale('zh-TW');
    const unsupportedHtml = renderToStaticMarkup(
      React.createElement(AboutUpdateCard, {
        isDark: true,
        subtleBtnCls: '',
        active: false,
        initialJob: makeErrorJob({
          errorCode: 'UNSUPPORTED_NODE',
          errorMessage: 'Jotbrink v2.0.0 requires Node.js 24 LTS.',
          rolledBack: true,
          codeRolledBack: true,
          depsRollback: 'skipped',
          distRollback: 'skipped',
        }),
      })
    );
    expect(unsupportedHtml).toContain('data-post-pull-unsupported-node');
    expect(unsupportedHtml).toContain('https://nodejs.org/');
    expect(unsupportedHtml).toContain('Jotbrink v2.0.0 requires Node.js 24 LTS.');
    expect(unsupportedHtml).toContain('data-update-rolled-back-badge');

    const checkFailedHtml = renderToStaticMarkup(
      React.createElement(AboutUpdateCard, {
        isDark: true,
        subtleBtnCls: '',
        active: false,
        initialJob: makeErrorJob({
          errorCode: 'NODE_CHECK_FAILED',
          errorMessage: 'Unable to verify Node.js compatibility after pull: ENOENT',
          rolledBack: true,
          codeRolledBack: true,
          depsRollback: 'skipped',
          distRollback: 'skipped',
        }),
      })
    );
    expect(checkFailedHtml).toContain('data-node-check-failed-hint');
    expect(checkFailedHtml).toContain('ENOENT');
  });

  it('hides safe-rollback badge and lists succeeded/failed items + recovery hint on partial rollback across locales', () => {
    const partialJob = makeErrorJob({
      rolledBack: false,
      codeRolledBack: true,
      depsRollback: 'failed',
      distRollback: 'success',
    });

    for (const locale of ['en', 'zh-TW', 'zh-CN'] as const) {
      setTestLocale(locale);
      const html = renderToStaticMarkup(
        React.createElement(AboutUpdateCard, {
          isDark: false,
          subtleBtnCls: '',
          active: false,
          initialJob: partialJob,
        })
      );

      expect(html, locale).not.toContain('data-update-rolled-back-badge');
      expect(html, locale).toContain('data-update-partial-rollback-badge');
      expect(html, locale).toContain('data-partial-rollback-details');
      expect(html, locale).toContain('npm ci');
      expect(html, locale).toContain('npm run build');

      if (locale === 'en') {
        expect(html).toContain('Source code: restored');
        expect(html).toContain('Dependencies (node_modules): restore failed');
        expect(html).toContain('Build output (dist): restored');
        expect(CJK_REGEX.test(html)).toBe(false);
      }
    }
  });
});
