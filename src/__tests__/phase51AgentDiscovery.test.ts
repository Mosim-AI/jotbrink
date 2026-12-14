import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  probeCliHelp,
  resolveExecutableDetailed,
} from '../../server/agentBridgeHandler';
import {
  applyDiscoveredAgentsToProfiles,
  extractCommandStem,
  findCliRegistryEntry,
  isAgentProfileReady,
  type DiscoveredCliAgent,
} from '../core/agentRegistry';
import { DEFAULT_AGENT_PROFILES } from '../core/linkDisplay';
import type { AgentProfile } from '../core/types';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
});

describe('Phase 5.1 — Agent CLI auto-discovery, registry, and auto-fill', () => {
  it('extractCommandStem & findCliRegistryEntry handle Windows paths and extensions', () => {
    expect(extractCommandStem('C:\\Users\\User\\AppData\\Roaming\\npm\\gemini.ps1')).toBe('gemini');
    expect(extractCommandStem('"C:\\Users\\User\\.local\\bin\\claude.exe"')).toBe('claude');
    expect(findCliRegistryEntry('C:\\Users\\User\\AppData\\Local\\hermes\\bin\\hermes.exe')?.profileId).toBe(
      'cli-hermes'
    );
    expect(findCliRegistryEntry('kimi')?.args).toEqual(['-p', '{{prompt}}']);
  });

  it('applyDiscoveredAgentsToProfiles auto-fills full paths, adds new CLIs, and preserves custom args & API keys', () => {
    const initial: AgentProfile[] = DEFAULT_AGENT_PROFILES.map((p) => {
      if (p.id === 'cli-claude') {
        return { ...p, args: ['-p', '{{prompt}}', '--model', 'sonnet'] };
      }
      if (p.id === 'http-doubao') {
        return { ...p, apiKey: 'secret-ark-key' };
      }
      return { ...p };
    });

    const discovered: DiscoveredCliAgent[] = [
      {
        profileId: 'cli-claude',
        name: 'Claude Code CLI',
        command: 'claude',
        resolvedPath: 'C:\\Users\\User\\.local\\bin\\claude.exe',
        source: 'path',
        version: 'claude 2.1.0',
        args: ['-p', '{{prompt}}'],
        passPromptViaStdin: false,
        description: 'Claude CLI',
        recommendedChannel: 'cli',
      },
      {
        profileId: 'cli-kimi',
        name: 'Kimi Code CLI',
        command: 'kimi',
        resolvedPath: 'C:\\Users\\User\\.local\\bin\\kimi.exe',
        source: 'common-dir',
        version: 'kimi 0.9.4',
        args: ['-p', '{{prompt}}'],
        passPromptViaStdin: false,
        description: 'Kimi CLI',
        recommendedChannel: 'cli',
      },
    ];

    const merged = applyDiscoveredAgentsToProfiles(initial, discovered);

    const claude = merged.profiles.find((p) => p.id === 'cli-claude');
    expect(claude?.command).toBe('C:\\Users\\User\\.local\\bin\\claude.exe');
    expect(claude?.detectedVersion).toBe('claude 2.1.0');
    // User's custom args preserved!
    expect(claude?.args).toEqual(['-p', '{{prompt}}', '--model', 'sonnet']);

    // Newly discovered kimi added automatically
    const kimi = merged.profiles.find((p) => p.id === 'cli-kimi');
    expect(kimi?.command).toBe('C:\\Users\\User\\.local\\bin\\kimi.exe');
    expect(kimi?.args).toEqual(['-p', '{{prompt}}']);
    expect(merged.addedNames).toEqual(['Kimi Code CLI']);
    expect(merged.updatedNames).toEqual(['Claude Code CLI']);
    expect(merged.firstReadyProfileId).toBe('cli-claude');

    // User's HTTP API key untouched
    expect(merged.profiles.find((p) => p.id === 'http-doubao')?.apiKey).toBe('secret-ark-key');

    // Idempotent second run reports zero redundant updates
    const secondRun = applyDiscoveredAgentsToProfiles(merged.profiles, discovered);
    expect(secondRun.addedNames).toEqual([]);
    expect(secondRun.updatedNames).toEqual([]);
  });

  it('isAgentProfileReady accurately classifies CLI, HTTP, and GUI profiles', () => {
    const cliStatus = {
      'C:\\bin\\claude.exe': { available: true, path: 'C:\\bin\\claude.exe' },
    };
    expect(
      isAgentProfileReady(
        { id: '1', name: 'Claude', kind: 'cli', command: 'C:\\bin\\claude.exe' },
        cliStatus
      )
    ).toBe(true);
    expect(
      isAgentProfileReady(
        { id: '2', name: 'Missing', kind: 'cli', command: 'codex' },
        cliStatus
      )
    ).toBe(false);
    expect(
      isAgentProfileReady(
        { id: '3', name: 'Doubao', kind: 'http-openai', baseUrl: 'https://x', model: 'ep-1', apiKey: '' },
        cliStatus
      )
    ).toBe(false);
    expect(
      isAgentProfileReady(
        { id: '4', name: 'Doubao', kind: 'http-openai', baseUrl: 'https://x', model: 'ep-1', apiKey: 'sk-1' },
        cliStatus
      )
    ).toBe(true);
    expect(isAgentProfileReady({ id: '5', name: 'GUI', kind: 'gui-handoff' }, cliStatus)).toBe(true);
  });

  it('resolveExecutableDetailed finds direct paths, common dirs, and blocks unsafe shell injection', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jotbrink-cli-test-'));
    tempDirs.push(tmp);

    const fakeName = process.platform === 'win32' ? 'fakeagent.cmd' : 'fakeagent';
    const fakeFull = path.join(tmp, fakeName);
    fs.writeFileSync(fakeFull, '@echo off\r\necho fakeagent 1.2.3\r\n', 'utf-8');

    const direct = await resolveExecutableDetailed(fakeFull);
    expect(direct?.source).toBe('direct');
    expect(direct?.path.toLowerCase()).toBe(path.resolve(fakeFull).toLowerCase());

    const fromCommonDir = await resolveExecutableDetailed('fakeagent', [tmp]);
    expect(fromCommonDir?.source).toBe('common-dir');
    expect(fromCommonDir?.path.toLowerCase()).toBe(path.resolve(fakeFull).toLowerCase());

    const unsafe = await resolveExecutableDetailed('claude; calc.exe');
    expect(unsafe).toBeNull();
  });

  it('probeCliHelp reads --help output from a real local binary and rejects missing binaries', async () => {
    const res = await probeCliHelp('node');
    expect(res.resolvedPath.toLowerCase()).toContain('node');
    expect(res.helpText.length).toBeGreaterThan(40);

    await expect(probeCliHelp('definitely_nonexistent_agent_bin_xyz')).rejects.toThrow(
      '本機找不到執行檔'
    );
  });
});
