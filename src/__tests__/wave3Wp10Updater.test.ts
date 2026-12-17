import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createRuntimeControlHandler,
  type RuntimeServerMeta,
} from '../../server/runtimeControlHandler';
import {
  compareSemver,
  createUpdateHandler,
  defaultExecCommand,
  inspectUpdateEnvironment,
  isLoopbackOriginHeader,
  parseGitHubRepoSlug,
  parseSemver,
  type CommandResult,
  type ExecCommandFn,
  type FetchLikeFn,
  type RestartContext,
  type UpdateCheckResponse,
  type UpdateJobSnapshot,
} from '../../server/updateHandler';

const execFileAsync = promisify(execFile);
const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

function makeMeta(projectRoot: string, overrides: Partial<RuntimeServerMeta> = {}): RuntimeServerMeta {
  return {
    app: 'jotbrink',
    version: '1.2.2',
    mode: 'standalone',
    pid: 42424,
    host: '127.0.0.1',
    port: 4173,
    lanMode: false,
    url: 'http://127.0.0.1:4173',
    startedAt: 1700000000000,
    projectRoot,
    logPath: path.join(projectRoot, 'server.log'),
    ...overrides,
  };
}

function createMockReqRes(options: {
  method: string;
  url: string;
  remoteAddress?: string;
  origin?: string;
}) {
  let statusCode = 200;
  let body = '';
  const headers: Record<string, string> = {};

  const req = {
    method: options.method,
    url: options.url,
    headers: options.origin ? { origin: options.origin } : {},
    socket: {
      remoteAddress: options.remoteAddress ?? '127.0.0.1',
    },
  } as unknown as IncomingMessage;

  const res = {
    get statusCode() {
      return statusCode;
    },
    set statusCode(code: number) {
      statusCode = code;
    },
    setHeader(k: string, v: string) {
      headers[k.toLowerCase()] = v;
    },
    end(chunk?: string | Buffer) {
      if (chunk !== undefined) {
        body += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
      }
    },
  } as unknown as ServerResponse;

  return {
    req,
    res,
    getStatus: () => statusCode,
    getJson: <T = Record<string, unknown>>() => JSON.parse(body) as T,
  };
}

function makeMockFetch(routes: Record<string, { status: number; body: unknown; headers?: Record<string, string> }>): FetchLikeFn {
  return vi.fn(async (url: string) => {
    const key = Object.keys(routes).find((pattern) => url.includes(pattern));
    const match = key ? routes[key] : { status: 404, body: { message: 'Not Found' } };
    const hdrs = match.headers ?? {};
    return {
      ok: match.status >= 200 && match.status < 300,
      status: match.status,
      headers: {
        get: (name: string) => hdrs[name.toLowerCase()] ?? hdrs[name] ?? null,
      },
      json: async () => match.body,
      text: async () => JSON.stringify(match.body),
    };
  });
}

async function waitForJobSettled(
  handler: (req: IncomingMessage, res: ServerResponse) => Promise<boolean>,
  timeoutMs = 5_000
): Promise<UpdateJobSnapshot> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const call = createMockReqRes({ method: 'GET', url: '/api/runtime/update/status' });
    await handler(call.req, call.res);
    const data = call.getJson<{ job: UpdateJobSnapshot }>();
    if (!data.job.running || data.job.phase === 'restarting') {
      return data.job;
    }
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('Timed out waiting for update job');
}

describe('WP10 (F14): Check for Updates & Safe One-Click Update + Detached Restart', () => {
  it('parses and compares SemVer versions, GitHub repo slugs, and loopback origins accurately', () => {
    expect(parseSemver('v1.2.3')?.normalized).toBe('1.2.3');
    expect(parseSemver('1.3.0-beta.2+build.9')?.normalized).toBe('1.3.0-beta.2');
    expect(parseSemver('not-a-version')).toBeNull();

    expect(compareSemver('1.2.3', '1.2.2')).toBe(1);
    expect(compareSemver('1.10.0', '1.9.9')).toBe(1);
    expect(compareSemver('1.2.2', 'v1.2.2')).toBe(0);
    expect(compareSemver('1.3.0', '1.3.0-beta.1')).toBe(1);
    expect(compareSemver('1.3.0-alpha.2', '1.3.0-alpha.10')).toBe(-1);

    expect(parseGitHubRepoSlug('git+https://github.com/Mosim-AI/jotbrink.git')).toBe('Mosim-AI/jotbrink');
    expect(parseGitHubRepoSlug('git@github.com:Mosim-AI/jotbrink.git')).toBe('Mosim-AI/jotbrink');
    expect(parseGitHubRepoSlug('https://github.com/Mosim-AI/jotbrink')).toBe('Mosim-AI/jotbrink');
    expect(parseGitHubRepoSlug('https://example.com/foo/bar')).toBeNull();

    expect(isLoopbackOriginHeader(undefined)).toBe(true);
    expect(isLoopbackOriginHeader('http://127.0.0.1:4173')).toBe(true);
    expect(isLoopbackOriginHeader('http://localhost:5173')).toBe(true);
    expect(isLoopbackOriginHeader('http://[::1]:4173')).toBe(true);
    expect(isLoopbackOriginHeader('https://evil.example')).toBe(false);
    expect(isLoopbackOriginHeader('http://192.168.1.50:4173')).toBe(false);
    expect(isLoopbackOriginHeader('null')).toBe(false);
  });

  it('enforces loopback-only access and same-loopback Origin checks on update endpoints', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jb-upd-sec-'));
    tempDirs.push(tmpDir);
    await fs.writeFile(path.join(tmpDir, 'package.json'), JSON.stringify({ version: '1.2.2' }));

    const handler = createRuntimeControlHandler({
      getMeta: () => makeMeta(tmpDir),
      onShutdown: vi.fn(),
    });

    for (const reqSpec of [
      { method: 'GET', url: '/api/runtime/update/check' },
      { method: 'GET', url: '/api/runtime/update/status' },
      { method: 'POST', url: '/api/runtime/update/apply' },
    ]) {
      const remoteCall = createMockReqRes({ ...reqSpec, remoteAddress: '192.168.1.88' });
      const handled = await handler(remoteCall.req, remoteCall.res);
      expect(handled).toBe(true);
      expect(remoteCall.getStatus()).toBe(403);
      expect(remoteCall.getJson().code).toBe('LOOPBACK_ONLY');
    }

    const crossOriginApply = createMockReqRes({
      method: 'POST',
      url: '/api/runtime/update/apply',
      remoteAddress: '127.0.0.1',
      origin: 'https://attacker.example',
    });
    await handler(crossOriginApply.req, crossOriginApply.res);
    expect(crossOriginApply.getStatus()).toBe(403);
    expect(crossOriginApply.getJson().code).toBe('INVALID_ORIGIN');
  });

  it('checks GitHub Releases + Tags, picks higher stable SemVer, caches results, and handles rate limits', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jb-upd-check-'));
    tempDirs.push(tmpDir);
    await fs.writeFile(
      path.join(tmpDir, 'package.json'),
      JSON.stringify({ version: '1.2.2', repository: { url: 'git+https://github.com/Mosim-AI/jotbrink.git' } })
    );

    const cleanGitExec: ExecCommandFn = async (_cmd, args) => {
      const joined = args.join(' ');
      if (joined.includes('--is-inside-work-tree')) return { exitCode: 0, stdout: 'true\n', stderr: '' };
      if (joined.includes('--abbrev-ref HEAD')) return { exitCode: 0, stdout: 'main\n', stderr: '' };
      if (joined.includes('--short HEAD')) return { exitCode: 0, stdout: 'ed5a930\n', stderr: '' };
      if (joined.includes('status --porcelain')) return { exitCode: 0, stdout: '', stderr: '' };
      if (joined.includes('@{u}') && joined.includes('rev-parse')) return { exitCode: 0, stdout: 'origin/main\n', stderr: '' };
      if (joined.includes('rev-list')) return { exitCode: 0, stdout: '0\t0\n', stderr: '' };
      return { exitCode: 0, stdout: '', stderr: '' };
    };

    // Case 1: Formal release v1.3.0 with release notes + cache hit + force refresh
    const mockFetch = makeMockFetch({
      '/releases/latest': {
        status: 200,
        body: {
          tag_name: 'v1.3.0',
          name: 'Jotbrink v1.3.0',
          html_url: 'https://github.com/Mosim-AI/jotbrink/releases/tag/v1.3.0',
          published_at: '2026-12-18T00:00:00Z',
          body: '## Highlights\n- Safe one-click updater',
        },
      },
      '/tags': {
        status: 200,
        body: [{ name: 'v1.3.0' }, { name: 'v1.2.2' }],
      },
    });

    const handler = createUpdateHandler({
      getMeta: () => makeMeta(tmpDir),
      onShutdown: vi.fn(),
      execCommand: cleanGitExec,
      fetchImpl: mockFetch,
      detectDocker: () => false,
    });

    const first = createMockReqRes({ method: 'GET', url: '/api/runtime/update/check' });
    await handler(first.req, first.res);
    const data1 = first.getJson<UpdateCheckResponse>();
    expect(data1.ok).toBe(true);
    expect(data1.cached).toBe(false);
    expect(data1.status).toBe('update_available');
    expect(data1.updateAvailable).toBe(true);
    expect(data1.latestVersion).toBe('1.3.0');
    expect(data1.latestSource).toBe('release');
    expect(data1.releaseNotes).toContain('Safe one-click updater');
    expect(data1.environment.canOneClickUpdate).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(2);

    // Cached call should not hit GitHub again
    const second = createMockReqRes({ method: 'GET', url: '/api/runtime/update/check' });
    await handler(second.req, second.res);
    const data2 = second.getJson<UpdateCheckResponse>();
    expect(data2.cached).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(2);

    // force=1 bypasses cache
    const forced = createMockReqRes({ method: 'GET', url: '/api/runtime/update/check?force=1' });
    await handler(forced.req, forced.res);
    expect(forced.getJson<UpdateCheckResponse>().cached).toBe(false);
    expect(mockFetch).toHaveBeenCalledTimes(4);

    // Case 2: Tag-only newer version (release is v1.2.0, tag is v1.2.5)
    const tagOnlyHandler = createUpdateHandler({
      getMeta: () => makeMeta(tmpDir),
      onShutdown: vi.fn(),
      execCommand: cleanGitExec,
      fetchImpl: makeMockFetch({
        '/releases/latest': { status: 200, body: { tag_name: 'v1.2.0' } },
        '/tags': { status: 200, body: [{ name: 'v1.2.5' }, { name: 'v1.2.6-beta.1' }] },
      }),
      detectDocker: () => false,
    });
    const tagCall = createMockReqRes({ method: 'GET', url: '/api/runtime/update/check' });
    await tagOnlyHandler(tagCall.req, tagCall.res);
    const tagData = tagCall.getJson<UpdateCheckResponse>();
    expect(tagData.latestVersion).toBe('1.2.5');
    expect(tagData.latestSource).toBe('tag');
    expect(tagData.updateAvailable).toBe(true);

    // Case 3: GitHub rate limit (403 with x-ratelimit-remaining: 0)
    const rateLimitedHandler = createUpdateHandler({
      getMeta: () => makeMeta(tmpDir),
      onShutdown: vi.fn(),
      execCommand: cleanGitExec,
      fetchImpl: makeMockFetch({
        '/releases/latest': {
          status: 403,
          body: { message: 'API rate limit exceeded' },
          headers: { 'x-ratelimit-remaining': '0', 'retry-after': '120' },
        },
      }),
      detectDocker: () => false,
    });
    const rlCall = createMockReqRes({ method: 'GET', url: '/api/runtime/update/check' });
    await rateLimitedHandler(rlCall.req, rlCall.res);
    const rlData = rlCall.getJson<UpdateCheckResponse>();
    expect(rlData.rateLimited).toBe(true);
    expect(rlData.retryAfterSec).toBe(120);
    expect(rlData.status).toBe('unknown');
  });

  it('blocks one-click apply with graceful degradation reasons for Docker, Dev, Archive, Dirty Tree, and Detached HEAD', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jb-upd-env-'));
    tempDirs.push(tmpDir);
    await fs.writeFile(path.join(tmpDir, 'package.json'), JSON.stringify({ version: '1.2.2' }));

    // Docker
    const dockerEnv = await inspectUpdateEnvironment(tmpDir, 'standalone', true, {
      detectDocker: () => true,
    });
    expect(dockerEnv.installType).toBe('docker');
    expect(dockerEnv.canOneClickUpdate).toBe(false);
    expect(dockerEnv.cannotApplyReason).toBe('docker');
    expect(dockerEnv.manualCommand).toContain('docker compose');

    // Archive (non-git)
    const archiveEnv = await inspectUpdateEnvironment(tmpDir, 'standalone', true, {
      detectDocker: () => false,
      execCommand: async () => ({ exitCode: 128, stdout: '', stderr: 'not a git repository' }),
    });
    expect(archiveEnv.installType).toBe('archive');
    expect(archiveEnv.cannotApplyReason).toBe('not_git');

    // Dev mode (Vite)
    const cleanGitExec: ExecCommandFn = async (_cmd, args) => {
      const joined = args.join(' ');
      if (joined.includes('--is-inside-work-tree')) return { exitCode: 0, stdout: 'true\n', stderr: '' };
      if (joined.includes('--abbrev-ref HEAD')) return { exitCode: 0, stdout: 'main\n', stderr: '' };
      if (joined.includes('--short HEAD')) return { exitCode: 0, stdout: 'abc1234\n', stderr: '' };
      if (joined.includes('status --porcelain')) return { exitCode: 0, stdout: '', stderr: '' };
      if (joined.includes('@{u}') && joined.includes('rev-parse')) return { exitCode: 0, stdout: 'origin/main\n', stderr: '' };
      return { exitCode: 0, stdout: '0\t0\n', stderr: '' };
    };
    const devEnv = await inspectUpdateEnvironment(tmpDir, 'dev', false, {
      detectDocker: () => false,
      execCommand: cleanGitExec,
    });
    expect(devEnv.cannotApplyReason).toBe('dev_mode');
    expect(devEnv.manualCommand).toContain('git pull --ff-only');

    // Dirty tree
    const dirtyHandler = createUpdateHandler({
      getMeta: () => makeMeta(tmpDir),
      onShutdown: vi.fn(),
      detectDocker: () => false,
      execCommand: async (_cmd, args) => {
        if (args.join(' ').includes('status --porcelain')) {
          return { exitCode: 0, stdout: ' M src/App.tsx\n?? scratch.txt\n', stderr: '' };
        }
        return cleanGitExec(_cmd, args, { cwd: tmpDir });
      },
    });
    const dirtyApply = createMockReqRes({ method: 'POST', url: '/api/runtime/update/apply' });
    await dirtyHandler(dirtyApply.req, dirtyApply.res);
    expect(dirtyApply.getStatus()).toBe(409);
    expect(dirtyApply.getJson().code).toBe('DIRTY_WORKTREE');

    // Detached HEAD
    const detachedEnv = await inspectUpdateEnvironment(tmpDir, 'standalone', true, {
      detectDocker: () => false,
      execCommand: async (_cmd, args) => {
        if (args.join(' ').includes('--abbrev-ref HEAD')) {
          return { exitCode: 0, stdout: 'HEAD\n', stderr: '' };
        }
        return cleanGitExec(_cmd, args, { cwd: tmpDir });
      },
    });
    expect(detachedEnv.cannotApplyReason).toBe('detached_head');
  });

  it('rolls back cleanly to beforeHead if npm run build fails after git pull --ff-only', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jb-upd-rollback-'));
    tempDirs.push(tmpDir);
    await fs.writeFile(path.join(tmpDir, 'package.json'), JSON.stringify({ version: '1.2.2' }));
    await fs.writeFile(path.join(tmpDir, 'package-lock.json'), '{"lockfileVersion":3}');
    await fs.mkdir(path.join(tmpDir, 'node_modules'), { recursive: true });

    let pulled = false;
    let rolledBackCommit: string | null = null;
    const onShutdown = vi.fn();
    const spawnRestartHelper = vi.fn();

    const execMock: ExecCommandFn = async (cmd, args) => {
      const joined = args.join(' ');
      if (cmd === 'git') {
        if (joined.includes('--is-inside-work-tree')) return { exitCode: 0, stdout: 'true\n', stderr: '' };
        if (joined.includes('--abbrev-ref HEAD')) return { exitCode: 0, stdout: 'main\n', stderr: '' };
        if (joined.includes('--short HEAD')) return { exitCode: 0, stdout: pulled ? 'bbbbbbb\n' : 'aaaaaaa\n', stderr: '' };
        if (joined === 'rev-parse HEAD') return { exitCode: 0, stdout: pulled ? 'bbbbbbb111\n' : 'aaaaaaa000\n', stderr: '' };
        if (joined.includes('status --porcelain')) return { exitCode: 0, stdout: '', stderr: '' };
        if (joined.includes('@{u}') && joined.includes('rev-parse')) return { exitCode: 0, stdout: 'origin/main\n', stderr: '' };
        if (joined.includes('rev-list')) return { exitCode: 0, stdout: '1\t0\n', stderr: '' };
        if (joined === 'pull --ff-only') {
          pulled = true;
          return { exitCode: 0, stdout: 'Fast-forward\n', stderr: '' };
        }
        if (args[0] === 'reset' && args[1] === '--hard') {
          rolledBackCommit = args[2];
          return { exitCode: 0, stdout: 'HEAD is now at aaaaaaa\n', stderr: '' };
        }
      }
      if (joined.includes('run build')) {
        return { exitCode: 1, stdout: '', stderr: 'TS2322: simulated build error' };
      }
      return { exitCode: 0, stdout: '', stderr: '' };
    };

    const handler = createUpdateHandler({
      getMeta: () => makeMeta(tmpDir),
      onShutdown,
      spawnRestartHelper,
      execCommand: execMock,
      detectDocker: () => false,
      restartDelayMs: 20,
    });

    const applyCall = createMockReqRes({ method: 'POST', url: '/api/runtime/update/apply' });
    await handler(applyCall.req, applyCall.res);
    expect(applyCall.getStatus()).toBe(202);

    const finalJob = await waitForJobSettled(handler);
    expect(finalJob.phase).toBe('error');
    expect(finalJob.errorCode).toBe('BUILD_FAILED');
    expect(finalJob.rolledBack).toBe(true);
    expect(rolledBackCommit).toBe('aaaaaaa000');
    expect(onShutdown).not.toHaveBeenCalled();
    expect(spawnRestartHelper).not.toHaveBeenCalled();
  });

  it('executes a real git pull --ff-only against an isolated local bare remote, installs when lockfile changes, and triggers detached restart without touching user data', async () => {
    const rootTmp = await fs.mkdtemp(path.join(os.tmpdir(), 'jb-upd-realgit-'));
    tempDirs.push(rootTmp);

    const bareDir = path.join(rootTmp, 'remote.git');
    const localDir = path.join(rootTmp, 'local-app');
    const publisherDir = path.join(rootTmp, 'publisher');
    const userDataDir = path.join(rootTmp, 'user-data');

    await fs.mkdir(userDataDir, { recursive: true });
    const sentinelNotePath = path.join(userDataDir, 'my-workbook.json');
    await fs.writeFile(sentinelNotePath, '{"title":"Never touch my notes"}', 'utf8');

    const git = (cwd: string, args: string[]) =>
      execFileAsync('git', args, { cwd, windowsHide: true });

    await fs.mkdir(bareDir, { recursive: true });
    await git(bareDir, ['init', '--bare', '--initial-branch=main']);

    await fs.mkdir(localDir, { recursive: true });
    await git(localDir, ['init', '--initial-branch=main']);
    await git(localDir, ['config', 'user.email', 'test@jotbrink.local']);
    await git(localDir, ['config', 'user.name', 'Jotbrink Test']);
    await fs.writeFile(
      path.join(localDir, 'package.json'),
      JSON.stringify({ name: 'jotbrink', version: '1.2.2', dependencies: { a: '1.0.0' } }, null, 2)
    );
    await fs.writeFile(path.join(localDir, 'package-lock.json'), '{"lockfileVersion":3,"rev":1}');
    await fs.mkdir(path.join(localDir, 'node_modules'), { recursive: true });
    await fs.writeFile(path.join(localDir, '.gitignore'), 'node_modules/\ndist/\nserver.log\n');
    await git(localDir, ['add', '.']);
    await git(localDir, ['commit', '-m', 'chore: initial v1.2.2']);
    await git(localDir, ['remote', 'add', 'origin', bareDir]);
    await git(localDir, ['push', '-u', 'origin', 'main']);

    // Clone into publisher, bump to v1.2.3 + update package-lock.json, push to bare remote
    await git(rootTmp, ['clone', bareDir, publisherDir]);
    await git(publisherDir, ['config', 'user.email', 'test@jotbrink.local']);
    await git(publisherDir, ['config', 'user.name', 'Jotbrink Test']);
    await fs.writeFile(
      path.join(publisherDir, 'package.json'),
      JSON.stringify({ name: 'jotbrink', version: '1.2.3', dependencies: { a: '1.1.0' } }, null, 2)
    );
    await fs.writeFile(path.join(publisherDir, 'package-lock.json'), '{"lockfileVersion":3,"rev":2}');
    await git(publisherDir, ['add', 'package.json', 'package-lock.json']);
    await git(publisherDir, ['commit', '-m', 'release: v1.2.3']);
    await git(publisherDir, ['push', 'origin', 'main']);

    const npmCalls: string[][] = [];
    const restartContexts: RestartContext[] = [];
    const onShutdown = vi.fn();

    const hybridExec: ExecCommandFn = async (cmd, args, opts): Promise<CommandResult> => {
      if (cmd === 'git') {
        return defaultExecCommand(cmd, args, opts);
      }
      npmCalls.push(args);
      return { exitCode: 0, stdout: 'mock npm ok\n', stderr: '' };
    };

    const handler = createUpdateHandler({
      getMeta: () => makeMeta(localDir, { port: 4199, host: '127.0.0.1' }),
      onShutdown,
      spawnRestartHelper: (ctx) => restartContexts.push(ctx),
      execCommand: hybridExec,
      detectDocker: () => false,
      restartDelayMs: 30,
    });

    const applyCall = createMockReqRes({ method: 'POST', url: '/api/runtime/update/apply' });
    await handler(applyCall.req, applyCall.res);
    expect(applyCall.getStatus()).toBe(202);

    const settled = await waitForJobSettled(handler);
    expect(settled.phase).toBe('restarting');
    expect(settled.fromVersion).toBe('1.2.2');
    expect(settled.toVersion).toBe('1.2.3');
    expect(settled.depsInstalled).toBe(true);
    expect(settled.rolledBack).toBe(false);

    // Wait for restartDelayMs to fire restart helper & shutdown
    await new Promise((r) => setTimeout(r, 80));
    expect(restartContexts).toHaveLength(1);
    expect(restartContexts[0].port).toBe(4199);
    expect(restartContexts[0].projectRoot).toBe(localDir);
    expect(onShutdown).toHaveBeenCalledTimes(1);

    // Both npm ci and npm run build were invoked
    expect(npmCalls.some((a) => a.includes('ci'))).toBe(true);
    expect(npmCalls.some((a) => a.includes('run') && a.includes('build'))).toBe(true);

    // Real git working tree updated to v1.2.3
    const updatedPkg = JSON.parse(await fs.readFile(path.join(localDir, 'package.json'), 'utf8')) as { version: string };
    expect(updatedPkg.version).toBe('1.2.3');

    // User data completely untouched
    expect(await fs.readFile(sentinelNotePath, 'utf8')).toBe('{"title":"Never touch my notes"}');
  }, 30_000);
});
