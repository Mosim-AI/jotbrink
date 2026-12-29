import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { createJotbrinkServer } from '../../server/serve';
import { createBlankWorkbook } from '../core/treeOps';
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
        if (args[0] === 'reset' && args[1] === '--keep') {
          pulled = false;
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
    expect(finalJob.codeRolledBack).toBe(true);
    expect(finalJob.rolledBack).toBe(false); // no previous dist/ to restart
    expect(finalJob.errorMessage).toContain('npm run build');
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

    const wb = createBlankWorkbook('Preserved');
    await fs.mkdir(path.join(userDataDir, 'workbooks'));
    const workbookFile = path.join(userDataDir, 'workbooks', wb.id + '.jotbrink.json');
    await fs.writeFile(workbookFile, JSON.stringify(wb));
    await fs.mkdir(path.join(localDir, 'dist', 'mcp'), { recursive: true });
    await fs.writeFile(path.join(localDir, 'dist', 'index.html'), '<html>v1.2.2</html>');
    await fs.writeFile(path.join(localDir, 'dist', 'mcp', 'server.mjs'), '// old MCP');
    let interruptBuild = true;
    const hybridExec: ExecCommandFn = async (cmd, args, opts): Promise<CommandResult> => {
      if (cmd === 'git') {
        return defaultExecCommand(cmd, args, opts);
      }
      if (args.includes('scripts/check-node.cjs')) {
        return { exitCode: 0, stdout: '', stderr: '' };
      }
      // The synthetic Git fixture contains manifests and output only. Use this
      // checkout's real server sources and installed dependencies for the load probe.
      if (args.includes('--eval')) return defaultExecCommand(cmd, args, { ...opts, cwd: process.cwd() });
      if (args.includes('--check')) return defaultExecCommand(cmd, args, opts);
      npmCalls.push(args);
      if (args.includes('run') && args.includes('build')) {
        await fs.mkdir(path.join(localDir, 'dist', 'mcp'), { recursive: true });
        await fs.writeFile(path.join(localDir, 'dist', 'index.html'), '<html>v1.2.3</html>', 'utf8');
        if (interruptBuild) return { exitCode: 1, stdout: '', stderr: 'MCP build interrupted' };
        await fs.writeFile(path.join(localDir, 'dist', 'mcp', 'server.mjs'), '// mcp v1.2.3', 'utf8');
      }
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

    const failed = createMockReqRes({ method: 'POST', url: '/api/runtime/update/apply' });
    await handler(failed.req, failed.res);
    const recovered = await waitForJobSettled(handler, 12_000);
    expect(recovered, recovered.errorMessage ?? '').toMatchObject({
      errorCode: 'BUILD_FAILED', rolledBack: true, codeRolledBack: true,
      depsRollback: 'success', distRollback: 'success',
    });
    expect(onShutdown).not.toHaveBeenCalled();
    expect(restartContexts).toHaveLength(0);
    expect(await fs.readFile(path.join(localDir, 'package-lock.json'), 'utf8')).toContain('"rev":1');
    expect(await fs.readFile(path.join(localDir, 'dist', 'mcp', 'server.mjs'), 'utf8')).toBe('// old MCP');
    vi.stubEnv('JOTBRINK_CONFIG_DIR', userDataDir);
    try {
      const instance = createJotbrinkServer({
        projectRoot: localDir, host: '127.0.0.1', port: 0, skipPidFile: true, skipLegacyMigration: true,
      });
      try {
        const { url } = await instance.start();
        expect(instance.runtimeMeta.version).toBe('1.2.2');
        expect(await (await fetch(url)).text()).toBe('<html>v1.2.2</html>');
        const saved = await (await fetch(url + '/api/workbooks/' + wb.id)).json();
        expect(saved.workbook).toEqual(wb);
      } finally {
        await instance.close('recovery test');
      }
    } finally {
      vi.unstubAllEnvs();
    }
    expect(await fs.readFile(workbookFile, 'utf8')).toBe(JSON.stringify(wb));
    interruptBuild = false;
    npmCalls.length = 0;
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

  it('rejects unsupported Node versions in preflight and apply while preserving Docker and archive guides', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jb-upd-node-pre-'));
    tempDirs.push(tmpDir);
    await fs.writeFile(path.join(tmpDir, 'package.json'), JSON.stringify({ version: '1.3.0' }));

    const cleanGitExec: ExecCommandFn = async (_cmd, args) => {
      const joined = args.join(' ');
      if (joined.includes('--is-inside-work-tree')) return { exitCode: 0, stdout: 'true\n', stderr: '' };
      if (joined.includes('--abbrev-ref HEAD')) return { exitCode: 0, stdout: 'main\n', stderr: '' };
      if (joined.includes('--short HEAD')) return { exitCode: 0, stdout: 'abc1234\n', stderr: '' };
      if (joined.includes('status --porcelain')) return { exitCode: 0, stdout: '', stderr: '' };
      if (joined.includes('@{u}') && joined.includes('rev-parse')) return { exitCode: 0, stdout: 'origin/main\n', stderr: '' };
      if (joined.includes('rev-list')) return { exitCode: 0, stdout: '1\t0\n', stderr: '' };
      return { exitCode: 0, stdout: '', stderr: '' };
    };

    for (const badVersion of ['20.18.0', '22.12.9', '23.11.0', '24.0.0-rc.1', '25.0.0']) {
      const executed: string[] = [];
      const trackingExec: ExecCommandFn = async (cmd, args, opts) => {
        executed.push(`${cmd} ${args.join(' ')}`);
        return cleanGitExec(cmd, args, opts);
      };

      const env = await inspectUpdateEnvironment(tmpDir, 'standalone', true, {
        detectDocker: () => false,
        execCommand: cleanGitExec,
        nodeVersion: badVersion,
      });
      expect(env.installType, badVersion).toBe('git');
      expect(env.canOneClickUpdate, badVersion).toBe(false);
      expect(env.cannotApplyReason, badVersion).toBe('unsupported_node');
      expect(env.manualCommand, badVersion).toBeNull();
      expect(env.nodeVersion, badVersion).toBe(badVersion);

      const handler = createUpdateHandler({
        getMeta: () => makeMeta(tmpDir),
        onShutdown: vi.fn(),
        detectDocker: () => false,
        execCommand: trackingExec,
        nodeVersion: badVersion,
      });
      const applyRes = createMockReqRes({ method: 'POST', url: '/api/runtime/update/apply' });
      await handler(applyRes.req, applyRes.res);
      expect(applyRes.getStatus(), badVersion).toBe(400);
      const body = applyRes.getJson<{ code: string; error: string; nodeVersion?: string }>();
      expect(body.code, badVersion).toBe('UNSUPPORTED_NODE');
      expect(body.error, badVersion).toContain(badVersion);
      expect(body.error, badVersion).toContain('24 LTS');
      expect(body.error, badVersion).toContain('22.13.0');
      expect(executed.some((c) => c.includes('pull') || c.includes('ci') || c.includes('build'))).toBe(false);
    }

    for (const goodVersion of ['22.13.0', '24.0.0']) {
      const env = await inspectUpdateEnvironment(tmpDir, 'standalone', true, {
        detectDocker: () => false,
        execCommand: cleanGitExec,
        nodeVersion: goodVersion,
      });
      expect(env.canOneClickUpdate, goodVersion).toBe(true);
      expect(env.cannotApplyReason, goodVersion).toBeNull();
      expect(env.nodeVersion, goodVersion).toBe(goodVersion);
    }

    // Docker and non-Git archive retain their original guides even on unsupported Node
    const dockerEnv = await inspectUpdateEnvironment(tmpDir, 'standalone', true, {
      detectDocker: () => true,
      nodeVersion: '20.18.0',
    });
    expect(dockerEnv.cannotApplyReason).toBe('docker');
    expect(dockerEnv.manualCommand).toContain('docker compose');

    const archiveEnv = await inspectUpdateEnvironment(tmpDir, 'standalone', true, {
      detectDocker: () => false,
      execCommand: async () => ({ exitCode: 128, stdout: '', stderr: 'not a git repo' }),
      nodeVersion: '20.18.0',
    });
    expect(archiveEnv.cannotApplyReason).toBe('not_git');
  });

  it('runs post-pull scripts/check-node.cjs and distinguishes UNSUPPORTED_NODE (exit 2) from NODE_CHECK_FAILED', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jb-upd-postnode-'));
    tempDirs.push(tmpDir);
    await fs.writeFile(path.join(tmpDir, 'package.json'), JSON.stringify({ version: '1.4.0' }));
    await fs.mkdir(path.join(tmpDir, 'node_modules'), { recursive: true });
    await fs.mkdir(path.join(tmpDir, 'dist', 'mcp'), { recursive: true });
    await fs.writeFile(path.join(tmpDir, 'dist', 'index.html'), 'old-html', 'utf8');
    await fs.writeFile(path.join(tmpDir, 'dist', 'mcp', 'server.mjs'), 'old-mcp', 'utf8');

    // Case 1: Post-pull check exits with code 2 (raised Node requirement) -> UNSUPPORTED_NODE + HEAD rollback only
    let pulled = false;
    let resetTarget: string | null = null;
    const nodeCheckInvocations: Array<{ cmd: string; args: string[]; cwd: string; timeoutMs?: number }> = [];
    const npmOrBuildCalls: string[] = [];

    const makeExec = (nodeCheckResult: CommandResult | 'throw'): ExecCommandFn => async (cmd, args, opts) => {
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
        if (args[0] === 'reset' && args[1] === '--keep') {
          resetTarget = args[2];
          pulled = false;
          return { exitCode: 0, stdout: '', stderr: '' };
        }
      }
      if (args.includes('scripts/check-node.cjs')) {
        nodeCheckInvocations.push({ cmd, args, cwd: opts.cwd, timeoutMs: opts.timeoutMs });
        if (nodeCheckResult === 'throw') {
          throw new Error('spawn ENOENT');
        }
        return nodeCheckResult;
      }
      if (args.includes('--eval') || args.includes('--check')) return { exitCode: 0, stdout: '', stderr: '' };
      npmOrBuildCalls.push(`${cmd} ${joined}`);
      return { exitCode: 0, stdout: '', stderr: '' };
    };

    const handlerUnsupported = createUpdateHandler({
      getMeta: () => makeMeta(tmpDir),
      onShutdown: vi.fn(),
      spawnRestartHelper: vi.fn(),
      detectDocker: () => false,
      nodeVersion: '22.13.0',
      execCommand: makeExec({
        exitCode: 2,
        stdout: '',
        stderr: 'Jotbrink v2.0.0 requires Node.js 24 LTS only.',
      }),
    });
    const res1 = createMockReqRes({ method: 'POST', url: '/api/runtime/update/apply' });
    await handlerUnsupported(res1.req, res1.res);
    expect(res1.getStatus()).toBe(202);
    const job1 = await waitForJobSettled(handlerUnsupported);
    expect(job1.phase).toBe('error');
    expect(job1.errorCode).toBe('UNSUPPORTED_NODE');
    expect(job1.errorMessage).toContain('Node.js 24 LTS only');
    expect(job1.codeRolledBack).toBe(true);
    expect(job1.depsRollback).toBe('skipped');
    expect(job1.distRollback).toBe('skipped');
    expect(job1.rolledBack).toBe(true);
    expect(resetTarget).toBe('aaaaaaa000');
    expect(npmOrBuildCalls).toHaveLength(0);
    expect(nodeCheckInvocations[0].cmd).toBe(process.execPath);
    expect(nodeCheckInvocations[0].cwd).toBe(tmpDir);
    expect(nodeCheckInvocations[0].timeoutMs).toBeGreaterThan(0);

    // Case 2: Missing script / timeout / runtime error (exit code 1 or throw) -> NODE_CHECK_FAILED
    for (const failure of [
      { exitCode: 1, stdout: '', stderr: 'Cannot find module scripts/check-node.cjs' } as CommandResult,
      'throw' as const,
    ]) {
      pulled = false;
      resetTarget = null;
      const handlerFailed = createUpdateHandler({
        getMeta: () => makeMeta(tmpDir),
        onShutdown: vi.fn(),
        spawnRestartHelper: vi.fn(),
        detectDocker: () => false,
        nodeVersion: '24.0.0',
        execCommand: makeExec(failure),
      });
      const res2 = createMockReqRes({ method: 'POST', url: '/api/runtime/update/apply' });
      await handlerFailed(res2.req, res2.res);
      expect(res2.getStatus()).toBe(202);
      const job2 = await waitForJobSettled(handlerFailed);
      expect(job2.phase).toBe('error');
      expect(job2.errorCode).toBe('NODE_CHECK_FAILED');
      expect(job2.codeRolledBack).toBe(true);
      expect(job2.depsRollback).toBe('skipped');
      expect(job2.distRollback).toBe('skipped');
      expect(job2.rolledBack).toBe(true);
      expect(resetTarget).toBe('aaaaaaa000');
      expect(npmOrBuildCalls).toHaveLength(0);
    }
  });

  it('restores dependencies and dist in order when build fails after fingerprint change, and restores dist cleanly without leftover files', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jb-upd-fullrb-'));
    const backupRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'jb-upd-bkroot-'));
    tempDirs.push(tmpDir, backupRoot);

    await fs.writeFile(path.join(tmpDir, 'package.json'), JSON.stringify({ version: '1.4.0', dependencies: { a: '1.0.0' } }));
    await fs.writeFile(path.join(tmpDir, 'package-lock.json'), '{"lockfileVersion":3,"rev":1}');
    await fs.mkdir(path.join(tmpDir, 'node_modules'), { recursive: true });
    await fs.mkdir(path.join(tmpDir, 'dist', 'mcp'), { recursive: true });
    await fs.writeFile(path.join(tmpDir, 'dist', 'index.html'), 'OLD-FRONTEND', 'utf8');
    await fs.writeFile(path.join(tmpDir, 'dist', 'mcp', 'server.mjs'), 'OLD-MCP', 'utf8');

    let pulled = false;
    const sequence: string[] = [];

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
          await fs.writeFile(path.join(tmpDir, 'package-lock.json'), '{"lockfileVersion":3,"rev":2}');
          sequence.push('git:pull');
          return { exitCode: 0, stdout: 'Fast-forward\n', stderr: '' };
        }
        if (args[0] === 'reset' && args[1] === '--keep') {
          pulled = false;
          await fs.writeFile(path.join(tmpDir, 'package-lock.json'), '{"lockfileVersion":3,"rev":1}');
          sequence.push(`git:reset:${args[2]}`);
          return { exitCode: 0, stdout: '', stderr: '' };
        }
      }
      if (args.includes('scripts/check-node.cjs')) {
        sequence.push('node:check');
        return { exitCode: 0, stdout: '', stderr: '' };
      }
      if (args.includes('ci') && args.includes('--no-audit') && args.includes('--no-fund')) {
        sequence.push('npm:ci');
        return { exitCode: 0, stdout: 'installed\n', stderr: '' };
      }
      if (args.includes('run') && args.includes('build')) {
        sequence.push('npm:build');
        // Simulate Vite succeeding (overwriting index.html and creating a new asset) while MCP build fails
        await fs.writeFile(path.join(tmpDir, 'dist', 'index.html'), 'NEW-BROKEN-FRONTEND', 'utf8');
        await fs.writeFile(path.join(tmpDir, 'dist', 'new-leftover.js'), 'leftover', 'utf8');
        await fs.rm(path.join(tmpDir, 'dist', 'mcp', 'server.mjs'), { force: true });
        return { exitCode: 1, stdout: '', stderr: 'esbuild MCP bundle failed' };
      }
      return { exitCode: 0, stdout: '', stderr: '' };
    };

    const handler = createUpdateHandler({
      getMeta: () => makeMeta(tmpDir),
      onShutdown: vi.fn(),
      spawnRestartHelper: vi.fn(),
      detectDocker: () => false,
      nodeVersion: '24.0.0',
      distBackupRoot: backupRoot,
      execCommand: execMock,
    });

    const applyRes = createMockReqRes({ method: 'POST', url: '/api/runtime/update/apply' });
    await handler(applyRes.req, applyRes.res);
    const settled = await waitForJobSettled(handler);

    expect(settled.phase).toBe('error');
    expect(settled.errorCode).toBe('BUILD_FAILED');
    expect(settled.codeRolledBack).toBe(true);
    expect(settled.depsRollback).toBe('success');
    expect(settled.distRollback).toBe('success');
    expect(settled.rolledBack).toBe(true);

    // Order verified: pull -> check -> npm ci -> build -> git reset -> restore npm ci
    expect(sequence).toEqual([
      'git:pull',
      'node:check',
      'npm:ci',
      'npm:build',
      'git:reset:aaaaaaa000',
      'npm:ci',
    ]);

    // Old frontend and MCP files restored verbatim, no leftover new files
    expect(await fs.readFile(path.join(tmpDir, 'dist', 'index.html'), 'utf8')).toBe('OLD-FRONTEND');
    expect(await fs.readFile(path.join(tmpDir, 'dist', 'mcp', 'server.mjs'), 'utf8')).toBe('OLD-MCP');
    await expect(fs.access(path.join(tmpDir, 'dist', 'new-leftover.js'))).rejects.toThrow();

    // Temporary backup directory cleaned up after verified restore
    expect(await fs.readdir(backupRoot)).toEqual([]);
  });

  it('reinstalls with npm install when restored version has no lockfile after npm ci fails mid-way', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jb-upd-nolock-'));
    tempDirs.push(tmpDir);
    await fs.writeFile(path.join(tmpDir, 'package.json'), JSON.stringify({ version: '1.4.0', dependencies: { a: '1.0.0' } }));
    await fs.mkdir(path.join(tmpDir, 'node_modules'), { recursive: true });

    let pulled = false;
    await fs.mkdir(path.join(tmpDir, 'dist', 'mcp'), { recursive: true });
    await fs.writeFile(path.join(tmpDir, 'dist', 'index.html'), 'old index');
    await fs.writeFile(path.join(tmpDir, 'dist', 'mcp', 'server.mjs'), '// old');
    let installCallCount = 0;
    const installCmds: string[][] = [];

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
          await fs.writeFile(path.join(tmpDir, 'package-lock.json'), '{"lockfileVersion":3}');
          return { exitCode: 0, stdout: '', stderr: '' };
        }
        if (args[0] === 'reset' && args[1] === '--keep') {
          pulled = false;
          await fs.rm(path.join(tmpDir, 'package-lock.json'), { force: true });
          return { exitCode: 0, stdout: '', stderr: '' };
        }
      }
      if (args.includes('scripts/check-node.cjs')) return { exitCode: 0, stdout: '', stderr: '' };
      if (args.includes('ci') || args.includes('install')) {
        installCallCount += 1;
        installCmds.push(args);
        if (installCallCount === 1) {
          // Lifecycle hooks may change outputs before npm fails.
          await fs.writeFile(path.join(tmpDir, 'dist', 'index.html'), 'damaged');
          // Simulate npm ci wiping node_modules then failing
          await fs.rm(path.join(tmpDir, 'node_modules'), { recursive: true, force: true });
          return { exitCode: 1, stdout: '', stderr: 'ECONNRESET during npm ci' };
        }
        await fs.mkdir(path.join(tmpDir, 'node_modules'), { recursive: true });
        return { exitCode: 0, stdout: 'restored', stderr: '' };
      }
      return { exitCode: 0, stdout: '', stderr: '' };
    };

    const handler = createUpdateHandler({
      getMeta: () => makeMeta(tmpDir),
      onShutdown: vi.fn(),
      spawnRestartHelper: vi.fn(),
      detectDocker: () => false,
      nodeVersion: '24.0.0',
      execCommand: execMock,
    });

    const applyRes = createMockReqRes({ method: 'POST', url: '/api/runtime/update/apply' });
    await handler(applyRes.req, applyRes.res);
    const settled = await waitForJobSettled(handler);

    expect(settled.phase).toBe('error');
    expect(settled.errorCode).toBe('NPM_INSTALL_FAILED');
    expect(settled.codeRolledBack).toBe(true);
    expect(settled.depsRollback).toBe('success');
    expect(settled.distRollback).toBe('success');
    expect(await fs.readFile(path.join(tmpDir, 'dist', 'index.html'), 'utf8')).toBe('old index');
    expect(settled.rolledBack).toBe(true);
    expect(installCmds[0]).toContain('ci');
    expect(installCmds[1]).toContain('install');
    expect(installCmds[1]).toContain('--no-audit');
    expect(installCmds[1]).toContain('--no-fund');
  });

  it('handles unchanged fingerprint with existing node_modules (skips reinstall on build fail) and missing node_modules with unchanged HEAD (no early up_to_date, no reset)', async () => {
    // Subcase A: fingerprint unchanged, node_modules exists, HEAD changed, build fails -> skip deps restore, rollback HEAD & dist (including removing dist when none existed before)
    const dirA = await fs.mkdtemp(path.join(os.tmpdir(), 'jb-upd-subA-'));
    tempDirs.push(dirA);
    await fs.writeFile(path.join(dirA, 'package.json'), JSON.stringify({ version: '1.4.0' }));
    await fs.mkdir(path.join(dirA, 'node_modules'), { recursive: true });
    // Intentionally NO dist/ before build

    let pulledA = false;
    const installCallsA: string[][] = [];
    const handlerA = createUpdateHandler({
      getMeta: () => makeMeta(dirA),
      onShutdown: vi.fn(),
      spawnRestartHelper: vi.fn(),
      detectDocker: () => false,
      nodeVersion: '24.0.0',
      execCommand: async (cmd, args) => {
        const joined = args.join(' ');
        if (cmd === 'git') {
          if (joined.includes('--is-inside-work-tree')) return { exitCode: 0, stdout: 'true\n', stderr: '' };
          if (joined.includes('--abbrev-ref HEAD')) return { exitCode: 0, stdout: 'main\n', stderr: '' };
          if (joined.includes('--short HEAD')) return { exitCode: 0, stdout: pulledA ? 'bbbbbbb\n' : 'aaaaaaa\n', stderr: '' };
          if (joined === 'rev-parse HEAD') return { exitCode: 0, stdout: pulledA ? 'bbbbbbb111\n' : 'aaaaaaa000\n', stderr: '' };
          if (joined.includes('status --porcelain')) return { exitCode: 0, stdout: '', stderr: '' };
          if (joined.includes('@{u}') && joined.includes('rev-parse')) return { exitCode: 0, stdout: 'origin/main\n', stderr: '' };
          if (joined === 'pull --ff-only') {
            pulledA = true;
            return { exitCode: 0, stdout: '', stderr: '' };
          }
          if (args[0] === 'reset') {
            pulledA = false;
            return { exitCode: 0, stdout: '', stderr: '' };
          }
        }
        if (args.includes('scripts/check-node.cjs')) return { exitCode: 0, stdout: '', stderr: '' };
        if (args.includes('ci') || args.includes('install')) {
          installCallsA.push(args);
          return { exitCode: 0, stdout: '', stderr: '' };
        }
        if (args.includes('run') && args.includes('build')) {
          await fs.mkdir(path.join(dirA, 'dist'), { recursive: true });
          await fs.writeFile(path.join(dirA, 'dist', 'index.html'), 'partial', 'utf8');
          return { exitCode: 1, stdout: '', stderr: 'build failed' };
        }
        return { exitCode: 0, stdout: '', stderr: '' };
      },
    });
    const resA = createMockReqRes({ method: 'POST', url: '/api/runtime/update/apply' });
    await handlerA(resA.req, resA.res);
    const jobA = await waitForJobSettled(handlerA);
    expect(jobA.codeRolledBack).toBe(true);
    expect(jobA.depsRollback).toBe('skipped');
    expect(jobA.distRollback).toBe('failed');
    expect(jobA.rolledBack).toBe(false);
    expect(installCallsA).toHaveLength(0);
    // Partial dist/ removed back to non-existent
    await expect(fs.access(path.join(dirA, 'dist'))).rejects.toThrow();

    // Subcase B: fingerprint unchanged, node_modules MISSING, HEAD unchanged, dist exists -> do NOT return up_to_date; install fails -> still restore deps, no reset
    const dirB = await fs.mkdtemp(path.join(os.tmpdir(), 'jb-upd-subB-'));
    tempDirs.push(dirB);
    await fs.writeFile(path.join(dirB, 'package.json'), JSON.stringify({ version: '1.4.0' }));
    await fs.writeFile(path.join(dirB, 'package-lock.json'), '{"lockfileVersion":3}');
    await fs.mkdir(path.join(dirB, 'dist', 'mcp'), { recursive: true });
    await fs.writeFile(path.join(dirB, 'dist', 'index.html'), 'ok', 'utf8');
    await fs.writeFile(path.join(dirB, 'dist', 'mcp', 'server.mjs'), 'ok', 'utf8');

    let resetCalledB = false;
    let installCountB = 0;
    const handlerB = createUpdateHandler({
      getMeta: () => makeMeta(dirB),
      onShutdown: vi.fn(),
      spawnRestartHelper: vi.fn(),
      detectDocker: () => false,
      nodeVersion: '24.0.0',
      execCommand: async (cmd, args) => {
        const joined = args.join(' ');
        if (cmd === 'git') {
          if (joined.includes('--is-inside-work-tree')) return { exitCode: 0, stdout: 'true\n', stderr: '' };
          if (joined.includes('--abbrev-ref HEAD')) return { exitCode: 0, stdout: 'main\n', stderr: '' };
          if (joined.includes('--short HEAD')) return { exitCode: 0, stdout: 'aaaaaaa\n', stderr: '' };
          if (joined === 'rev-parse HEAD') return { exitCode: 0, stdout: 'aaaaaaa000\n', stderr: '' };
          if (joined.includes('status --porcelain')) return { exitCode: 0, stdout: '', stderr: '' };
          if (joined.includes('@{u}') && joined.includes('rev-parse')) return { exitCode: 0, stdout: 'origin/main\n', stderr: '' };
          if (joined === 'pull --ff-only') return { exitCode: 0, stdout: 'Already up to date.\n', stderr: '' };
          if (args[0] === 'reset') {
            resetCalledB = true;
            return { exitCode: 0, stdout: '', stderr: '' };
          }
        }
        if (args.includes('scripts/check-node.cjs')) return { exitCode: 0, stdout: '', stderr: '' };
        if (args.includes('ci')) {
          installCountB += 1;
          if (installCountB === 1) return { exitCode: 1, stdout: '', stderr: 'transient install failure' };
          await fs.mkdir(path.join(dirB, 'node_modules'), { recursive: true });
          return { exitCode: 0, stdout: 'restored', stderr: '' };
        }
        return { exitCode: 0, stdout: '', stderr: '' };
      },
    });
    const resB = createMockReqRes({ method: 'POST', url: '/api/runtime/update/apply' });
    await handlerB(resB.req, resB.res);
    const jobB = await waitForJobSettled(handlerB);
    expect(jobB.phase).toBe('error');
    expect(jobB.errorCode).toBe('NPM_INSTALL_FAILED');
    expect(resetCalledB).toBe(false);
    expect(jobB.codeRolledBack).toBe(false);
    expect(jobB.depsRollback).toBe('success');
    expect(jobB.distRollback).toBe('success');
    expect(jobB.rolledBack).toBe(true);
  });

  it('aborts without restore install when post-pull HEAD read or git reset fails, and handles dist backup failure safely', async () => {
    // Subcase 1: Post-pull HEAD read fails -> GIT_HEAD_FAILED, no reset, no install, rolledBack false
    const dir1 = await fs.mkdtemp(path.join(os.tmpdir(), 'jb-upd-headfail-'));
    tempDirs.push(dir1);
    await fs.writeFile(path.join(dir1, 'package.json'), JSON.stringify({ version: '1.4.0' }));
    let pullFinished = false;
    let resetCalled = false;
    let npmCalled = false;
    const handler1 = createUpdateHandler({
      getMeta: () => makeMeta(dir1),
      onShutdown: vi.fn(),
      spawnRestartHelper: vi.fn(),
      detectDocker: () => false,
      nodeVersion: '24.0.0',
      execCommand: async (cmd, args) => {
        const joined = args.join(' ');
        if (cmd === 'git') {
          if (joined.includes('--is-inside-work-tree')) return { exitCode: 0, stdout: 'true\n', stderr: '' };
          if (joined.includes('--abbrev-ref HEAD')) return { exitCode: 0, stdout: 'main\n', stderr: '' };
          if (joined.includes('--short HEAD')) return { exitCode: 0, stdout: 'aaaaaaa\n', stderr: '' };
          if (joined === 'rev-parse HEAD') {
            if (!pullFinished) return { exitCode: 0, stdout: 'aaaaaaa000\n', stderr: '' };
            return { exitCode: 128, stdout: '', stderr: 'corrupt HEAD' };
          }
          if (joined.includes('status --porcelain')) return { exitCode: 0, stdout: '', stderr: '' };
          if (joined.includes('@{u}') && joined.includes('rev-parse')) return { exitCode: 0, stdout: 'origin/main\n', stderr: '' };
          if (joined.includes('rev-list')) return { exitCode: 0, stdout: '1\t0\n', stderr: '' };
          if (joined === 'pull --ff-only') {
            pullFinished = true;
            return { exitCode: 0, stdout: '', stderr: '' };
          }
          if (args[0] === 'reset') {
            resetCalled = true;
            return { exitCode: 0, stdout: '', stderr: '' };
          }
          return { exitCode: 0, stdout: '', stderr: '' };
        }
        npmCalled = true;
        return { exitCode: 0, stdout: '', stderr: '' };
      },
    });
    const r1 = createMockReqRes({ method: 'POST', url: '/api/runtime/update/apply' });
    await handler1(r1.req, r1.res);
    const j1 = await waitForJobSettled(handler1);
    expect(pullFinished).toBe(true);
    expect(j1.errorCode).toBe('GIT_HEAD_FAILED');
    expect(j1.rolledBack).toBe(false);
    expect(resetCalled).toBe(false);
    expect(npmCalled).toBe(false);
    expect(j1.errorMessage).toContain('git status');

    // Subcase 2: git reset fails after install -> depsRollback='failed' (blocked), no restore npm ci
    const dir2 = await fs.mkdtemp(path.join(os.tmpdir(), 'jb-upd-resetfail-'));
    tempDirs.push(dir2);
    await fs.writeFile(path.join(dir2, 'package.json'), JSON.stringify({ version: '1.4.0' }));
    await fs.writeFile(path.join(dir2, 'package-lock.json'), '{"rev":1}');
    await fs.mkdir(path.join(dir2, 'node_modules'), { recursive: true });
    let pulled2 = false;
    let npmCiCount2 = 0;
    const handler2 = createUpdateHandler({
      getMeta: () => makeMeta(dir2),
      onShutdown: vi.fn(),
      spawnRestartHelper: vi.fn(),
      detectDocker: () => false,
      nodeVersion: '24.0.0',
      execCommand: async (cmd, args) => {
        const joined = args.join(' ');
        if (cmd === 'git') {
          if (joined.includes('--is-inside-work-tree')) return { exitCode: 0, stdout: 'true\n', stderr: '' };
          if (joined.includes('--abbrev-ref HEAD')) return { exitCode: 0, stdout: 'main\n', stderr: '' };
          if (joined.includes('--short HEAD')) return { exitCode: 0, stdout: pulled2 ? 'bbbbbbb\n' : 'aaaaaaa\n', stderr: '' };
          if (joined === 'rev-parse HEAD') return { exitCode: 0, stdout: pulled2 ? 'bbbbbbb111\n' : 'aaaaaaa000\n', stderr: '' };
          if (joined.includes('status --porcelain')) return { exitCode: 0, stdout: '', stderr: '' };
          if (joined.includes('@{u}') && joined.includes('rev-parse')) return { exitCode: 0, stdout: 'origin/main\n', stderr: '' };
          if (joined === 'pull --ff-only') {
            pulled2 = true;
            await fs.writeFile(path.join(dir2, 'package-lock.json'), '{"rev":2}');
            return { exitCode: 0, stdout: '', stderr: '' };
          }
          if (args[0] === 'reset') return { exitCode: 128, stdout: '', stderr: 'unable to unlink file' };
        }
        if (args.includes('scripts/check-node.cjs')) return { exitCode: 0, stdout: '', stderr: '' };
        if (args.includes('ci')) {
          npmCiCount2 += 1;
          return { exitCode: 1, stdout: '', stderr: 'install failed' };
        }
        return { exitCode: 0, stdout: '', stderr: '' };
      },
    });
    const r2 = createMockReqRes({ method: 'POST', url: '/api/runtime/update/apply' });
    await handler2(r2.req, r2.res);
    const j2 = await waitForJobSettled(handler2);
    expect(j2.errorCode).toBe('NPM_INSTALL_FAILED');
    expect(j2.codeRolledBack).toBe(false);
    expect(j2.depsRollback).toBe('failed');
    expect(j2.rolledBack).toBe(false);
    expect(npmCiCount2).toBe(1); // Restore npm ci was NOT invoked because reset failed

    // Subcase 3: dist backup fails -> build never starts, original dist untouched, prior HEAD rolled back
    const dir3 = await fs.mkdtemp(path.join(os.tmpdir(), 'jb-upd-bkfail-'));
    tempDirs.push(dir3);
    await fs.writeFile(path.join(dir3, 'package.json'), JSON.stringify({ version: '1.4.0' }));
    await fs.mkdir(path.join(dir3, 'node_modules'), { recursive: true });
    await fs.mkdir(path.join(dir3, 'dist', 'mcp'), { recursive: true });
    await fs.writeFile(path.join(dir3, 'dist', 'index.html'), 'INTACT-DIST', 'utf8');
    await fs.writeFile(path.join(dir3, 'dist', 'mcp', 'server.mjs'), 'INTACT-MCP', 'utf8');

    let pulled3 = false;
    let buildStarted3 = false;
    const handler3 = createUpdateHandler({
      getMeta: () => makeMeta(dir3),
      onShutdown: vi.fn(),
      spawnRestartHelper: vi.fn(),
      detectDocker: () => false,
      nodeVersion: '24.0.0',
      copyDir: async () => {
        throw new Error('ENOSPC: no space left on device');
      },
      execCommand: async (cmd, args) => {
        const joined = args.join(' ');
        if (cmd === 'git') {
          if (joined.includes('--is-inside-work-tree')) return { exitCode: 0, stdout: 'true\n', stderr: '' };
          if (joined.includes('--abbrev-ref HEAD')) return { exitCode: 0, stdout: 'main\n', stderr: '' };
          if (joined.includes('--short HEAD')) return { exitCode: 0, stdout: pulled3 ? 'bbbbbbb\n' : 'aaaaaaa\n', stderr: '' };
          if (joined === 'rev-parse HEAD') return { exitCode: 0, stdout: pulled3 ? 'bbbbbbb111\n' : 'aaaaaaa000\n', stderr: '' };
          if (joined.includes('status --porcelain')) return { exitCode: 0, stdout: '', stderr: '' };
          if (joined.includes('@{u}') && joined.includes('rev-parse')) return { exitCode: 0, stdout: 'origin/main\n', stderr: '' };
          if (joined === 'pull --ff-only') {
            pulled3 = true;
            return { exitCode: 0, stdout: '', stderr: '' };
          }
          if (args[0] === 'reset') {
            pulled3 = false;
            return { exitCode: 0, stdout: '', stderr: '' };
          }
        }
        if (args.includes('scripts/check-node.cjs')) return { exitCode: 0, stdout: '', stderr: '' };
        if (args.includes('run') && args.includes('build')) {
          buildStarted3 = true;
        }
        return { exitCode: 0, stdout: '', stderr: '' };
      },
    });
    const r3 = createMockReqRes({ method: 'POST', url: '/api/runtime/update/apply' });
    await handler3(r3.req, r3.res);
    const j3 = await waitForJobSettled(handler3);
    expect(j3.errorCode).toBe('DIST_BACKUP_FAILED');
    expect(buildStarted3).toBe(false);
    expect(j3.codeRolledBack).toBe(true);
    expect(j3.distRollback).toBe('skipped');
    expect(j3.rolledBack).toBe(true);
    expect(await fs.readFile(path.join(dir3, 'dist', 'index.html'), 'utf8')).toBe('INTACT-DIST');
  });

  it('sets rolledBack=false on partial rollback, still restores dist when deps restore fails, and holds lock during rollback', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jb-upd-partial-'));
    const backupRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'jb-upd-preserved-'));
    tempDirs.push(backupRoot);
    tempDirs.push(tmpDir);
    await fs.writeFile(path.join(tmpDir, 'package.json'), JSON.stringify({ version: '1.4.0' }));
    await fs.writeFile(path.join(tmpDir, 'package-lock.json'), '{"rev":1}');
    await fs.mkdir(path.join(tmpDir, 'node_modules'), { recursive: true });
    await fs.mkdir(path.join(tmpDir, 'dist', 'mcp'), { recursive: true });
    await fs.writeFile(path.join(tmpDir, 'dist', 'index.html'), 'OLD-INDEX', 'utf8');
    await fs.writeFile(path.join(tmpDir, 'dist', 'mcp', 'server.mjs'), 'OLD-MCP', 'utf8');

    let pulled = false;
    let ciCalls = 0;
    let releaseRestoreGate!: () => void;
    const restoreStarted = new Promise<void>((resolve) => {
      releaseRestoreGate = resolve;
    });
    let allowRestoreFinish!: () => void;
    const restoreCanFinish = new Promise<void>((resolve) => {
      allowRestoreFinish = resolve;
    });

    const onShutdown = vi.fn();
    const spawnRestartHelper = vi.fn();

    const handler = createUpdateHandler({
      distBackupRoot: backupRoot,
      getMeta: () => makeMeta(tmpDir),
      onShutdown,
      spawnRestartHelper,
      detectDocker: () => false,
      nodeVersion: '24.0.0',
      execCommand: async (cmd, args) => {
        const joined = args.join(' ');
        if (cmd === 'git') {
          if (joined.includes('--is-inside-work-tree')) return { exitCode: 0, stdout: 'true\n', stderr: '' };
          if (joined.includes('--abbrev-ref HEAD')) return { exitCode: 0, stdout: 'main\n', stderr: '' };
          if (joined.includes('--short HEAD')) return { exitCode: 0, stdout: pulled ? 'bbbbbbb\n' : 'aaaaaaa\n', stderr: '' };
          if (joined === 'rev-parse HEAD') return { exitCode: 0, stdout: pulled ? 'bbbbbbb111\n' : 'aaaaaaa000\n', stderr: '' };
          if (joined.includes('status --porcelain')) return { exitCode: 0, stdout: '', stderr: '' };
          if (joined.includes('@{u}') && joined.includes('rev-parse')) return { exitCode: 0, stdout: 'origin/main\n', stderr: '' };
          if (joined === 'pull --ff-only') {
            pulled = true;
            await fs.writeFile(path.join(tmpDir, 'package-lock.json'), '{"rev":2}');
            return { exitCode: 0, stdout: '', stderr: '' };
          }
          if (args[0] === 'reset') {
            pulled = false;
            await fs.writeFile(path.join(tmpDir, 'package-lock.json'), '{"rev":1}');
            return { exitCode: 0, stdout: '', stderr: '' };
          }
        }
        if (args.includes('scripts/check-node.cjs')) return { exitCode: 0, stdout: '', stderr: '' };
        if (args.includes('ci')) {
          ciCalls += 1;
          if (ciCalls === 1) return { exitCode: 0, stdout: 'installed', stderr: '' };
          // Second call is rollback dependency restore: pause so we can test concurrent apply lock
          releaseRestoreGate();
          await restoreCanFinish;
          return { exitCode: 1, stdout: '', stderr: 'EBUSY: resource busy or locked' };
        }
        if (args.includes('run') && args.includes('build')) {
          await fs.writeFile(path.join(tmpDir, 'dist', 'index.html'), 'BROKEN-NEW', 'utf8');
          return { exitCode: 1, stdout: '', stderr: 'tsc failed' };
        }
        return { exitCode: 0, stdout: '', stderr: '' };
      },
    });

    const firstApply = createMockReqRes({ method: 'POST', url: '/api/runtime/update/apply' });
    const simultaneous = createMockReqRes({ method: 'POST', url: '/api/runtime/update/apply' });
    await Promise.all([handler(firstApply.req, firstApply.res), handler(simultaneous.req, simultaneous.res)]);
    expect(simultaneous.getStatus()).toBe(409);
    expect(firstApply.getStatus()).toBe(202);

    // Wait until rollback is actively running
    await restoreStarted;

    // Second apply during rollback MUST be rejected with 409 UPDATE_IN_PROGRESS
    const secondApply = createMockReqRes({ method: 'POST', url: '/api/runtime/update/apply' });
    await handler(secondApply.req, secondApply.res);
    expect(secondApply.getStatus()).toBe(409);
    expect(secondApply.getJson().code).toBe('UPDATE_IN_PROGRESS');

    allowRestoreFinish();
    const settled = await waitForJobSettled(handler);

    expect(settled.phase).toBe('error');
    expect(settled.running).toBe(false);
    expect(settled.errorCode).toBe('BUILD_FAILED');
    expect(settled.codeRolledBack).toBe(true);
    expect(settled.depsRollback).toBe('failed');
    // dist/ was STILL restored even though deps restore failed!
    expect(settled.distRollback).toBe('success');
    expect(settled.rolledBack).toBe(false);
    expect(settled.errorMessage).toContain('tsc failed');
    expect(settled.errorMessage).toContain('EBUSY');
    expect(settled.errorMessage).toContain('npm ci');
    expect(await fs.readFile(path.join(tmpDir, 'dist', 'index.html'), 'utf8')).toBe('OLD-INDEX');
    expect(onShutdown).not.toHaveBeenCalled();
    expect(spawnRestartHelper).not.toHaveBeenCalled();
  });

  it.each(['status', 'edit', 'branch', 'head', 'timeout', 'reset', 'missing', 'runtime', 'empty', 'restart', 'ok'])(
    'protects the original checkout and verifies recovery (%s)', async (fault) => {
      const root = await fs.mkdtemp(path.join(os.tmpdir(), 'jb-recovery-'));
      tempDirs.push(root);
      const app = path.join(root, 'app');
      const out = path.join(app, 'dist');
      const data = path.join(root, 'workbook.json');
      await fs.writeFile(data, '{"title":"preserved"}');
      await fs.mkdir(path.join(app, 'node_modules'), { recursive: true });
      await fs.mkdir(path.join(out, 'mcp'), { recursive: true });
      await fs.writeFile(path.join(out, 'index.html'), 'previous');
      await fs.writeFile(path.join(out, 'mcp', 'server.mjs'), 'console.log("old MCP")');
      await fs.writeFile(path.join(app, 'package.json'), '{"version":"1.4.1"}');
      let head = 'aaaaaaaa';
      let pulls = 0;
      let resets = 0;
      let built = false;
      const restart = vi.fn().mockRejectedValue(new Error('spawn denied'));
      const shutdown = vi.fn();
      const ok = (stdout = '') => ({ exitCode: 0, stdout, stderr: '' });
      const fail = (stderr: string) => ({ exitCode: 1, stdout: '', stderr });
      const handler = createUpdateHandler({
        getMeta: () => makeMeta(app), onShutdown: shutdown, spawnRestartHelper: restart, restartDelayMs: 1,
        detectDocker: () => false, distBackupRoot: root,
        copyDir: async (src, dest) => {
          await fs.cp(src, dest, { recursive: true });
          if (fault === 'missing' && dest === out) await fs.writeFile(path.join(out, 'index.html'), '');
        },
        execCommand: async (cmd, args, opts) => {
          if (cmd === 'git') {
            switch (args.join(' ')) {
              case 'rev-parse --is-inside-work-tree': return ok('true');
              case 'rev-parse --abbrev-ref HEAD': return ok(built && fault === 'branch' ? 'other' : 'main');
              case 'rev-parse --short HEAD': return ok(head.slice(0, 7));
              case 'rev-parse HEAD': return ok(built && fault === 'head' ? 'cccccccc' : head);
              case 'rev-parse --abbrev-ref --symbolic-full-name @{u}': return ok('origin/main');
              case 'status --porcelain':
                if (fault === 'status') return fail('access denied');
                return ok(built && fault === 'edit' ? ' M my-edit' : '');
              case 'pull --ff-only': pulls++; head = 'bbbbbbbb'; return ok();
              case 'reset --keep aaaaaaaa':
                resets++;
                if (fault !== 'reset') head = 'aaaaaaaa';
                return ok();
            }
          }
          if (args.includes('build')) {
            built = true;
            if (fault === 'restart') return ok();
            if (fault === 'timeout') return { ...fail('timed out'), interrupted: true };
            await fs.writeFile(path.join(out, 'index.html'), '');
            return fault === 'empty' ? ok() : fail('build interrupted');
          }
          if (args.includes('--eval') && fault === 'runtime') return fail('missing tsx');
          if (args.includes('--check')) return defaultExecCommand(cmd, args, opts);
          return ok();
        },
      });
      const request = createMockReqRes({ method: 'POST', url: '/api/runtime/update/apply' });
      await handler(request.req, request.res);
      if (fault === 'status') {
        expect(request.getJson().code).toBe('GIT_STATUS_FAILED');
        expect(pulls).toBe(0);
        return;
      }
      const job = await waitForJobSettled(handler);
      if (fault === 'restart') {
        await vi.waitFor(async () => {
          expect((await waitForJobSettled(handler)).errorCode).toBe('RESTART_FAILED');
        });
        expect(shutdown).not.toHaveBeenCalled();
        return;
      }
      expect(job.errorCode).toBe(fault === 'empty' ? 'BUILD_ARTIFACTS_MISSING' : 'BUILD_FAILED');
      expect(resets).toBe(['branch', 'edit', 'head', 'timeout'].includes(fault) ? 0 : 1);
      expect(job.rolledBack).toBe(['ok', 'empty'].includes(fault));
      if (!job.rolledBack) {
        expect(job.errorMessage).toContain('Backup preserved');
        const backup = (await fs.readdir(root)).find(name => name.startsWith('jotbrink-dist-backup-'))!;
        expect(await fs.readFile(path.join(root, backup, 'dist', 'index.html'), 'utf8')).toBe('previous');
      }
      if (fault === 'timeout') expect(job.errorMessage).toContain('processes');
      if (fault === 'runtime') expect(job.errorMessage).toContain('missing tsx');
      if (fault === 'missing') expect(job.distRollback).toBe('failed');
      expect(restart).not.toHaveBeenCalled();
      expect(await fs.readFile(data, 'utf8')).toBe('{"title":"preserved"}');
    }
  );
});
