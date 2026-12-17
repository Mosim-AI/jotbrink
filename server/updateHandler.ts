import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import type { RuntimeServerMeta } from './runtimeControlHandler.ts';
import { isLoopbackRemoteAddress } from './runtimeControlHandler.ts';

export const DEFAULT_GITHUB_REPO = 'Mosim-AI/jotbrink';
export const DEFAULT_CHECK_CACHE_TTL_MS = 5 * 60 * 1000;
const GITHUB_FETCH_TIMEOUT_MS = 8_000;
const GIT_PULL_TIMEOUT_MS = 90_000;
const NPM_INSTALL_TIMEOUT_MS = 300_000;
const NPM_BUILD_TIMEOUT_MS = 300_000;
const MAX_JOB_LOGS = 40;
const MAX_LOG_LINE_LENGTH = 400;
const MAX_RELEASE_NOTES_LENGTH = 2000;

export type UpdateStatusKind = 'update_available' | 'up_to_date' | 'ahead' | 'unknown';
export type InstallType = 'git' | 'docker' | 'archive';
export type CannotApplyReason =
  | 'docker'
  | 'dev_mode'
  | 'not_git'
  | 'detached_head'
  | 'no_upstream'
  | 'dirty_worktree'
  | 'no_shutdown_hook'
  | null;

export type UpdateJobPhase =
  | 'idle'
  | 'preflight'
  | 'pulling'
  | 'installing'
  | 'building'
  | 'restarting'
  | 'up_to_date'
  | 'done'
  | 'error';

export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
  normalized: string;
}

export interface UpdateEnvironmentInfo {
  mode: 'standalone' | 'dev';
  installType: InstallType;
  platform: string;
  branch: string | null;
  upstream: string | null;
  commitShort: string | null;
  dirty: boolean;
  dirtyCount: number;
  aheadCount: number | null;
  behindCount: number | null;
  canOneClickUpdate: boolean;
  cannotApplyReason: CannotApplyReason;
  manualCommand: string | null;
}

export interface UpdateJobSnapshot {
  id: string | null;
  phase: UpdateJobPhase;
  running: boolean;
  startedAt: number | null;
  finishedAt: number | null;
  fromVersion: string | null;
  toVersion: string | null;
  fromCommit: string | null;
  toCommit: string | null;
  depsInstalled: boolean;
  rolledBack: boolean;
  oldPid: number | null;
  oldStartedAt: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  logs: string[];
}

export interface UpdateCheckResponse {
  ok: boolean;
  checkedAt: number;
  cached: boolean;
  repo: string;
  releasesUrl: string;
  currentVersion: string;
  runningVersion: string;
  latestVersion: string | null;
  latestTag: string | null;
  latestSource: 'release' | 'tag' | null;
  releaseName: string | null;
  releaseUrl: string | null;
  publishedAt: string | null;
  releaseNotes: string | null;
  status: UpdateStatusKind;
  updateAvailable: boolean;
  restartRecommended: boolean;
  rateLimited: boolean;
  retryAfterSec: number | null;
  checkError: string | null;
  environment: UpdateEnvironmentInfo;
  job: UpdateJobSnapshot;
}

export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export type ExecCommandFn = (
  command: string,
  args: string[],
  options: { cwd: string; timeoutMs?: number; useShell?: boolean }
) => Promise<CommandResult>;

export type FetchLikeFn = (
  input: string,
  init?: { headers?: Record<string, string>; signal?: AbortSignal }
) => Promise<{
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
  text(): Promise<string>;
}>;

export interface RestartContext {
  oldPid: number;
  host: string;
  port: number;
  logPath: string;
  projectRoot: string;
}

export type SpawnRestartHelperFn = (ctx: RestartContext) => void;

export interface UpdateHandlerOptions {
  getMeta: () => RuntimeServerMeta;
  onShutdown?: () => Promise<void> | void;
  githubRepo?: string;
  cacheTtlMs?: number;
  fetchImpl?: FetchLikeFn;
  execCommand?: ExecCommandFn;
  spawnRestartHelper?: SpawnRestartHelperFn;
  detectDocker?: () => boolean;
  restartDelayMs?: number;
}

interface RemoteReleaseCacheEntry {
  fetchedAt: number;
  latestVersion: string | null;
  latestTag: string | null;
  latestSource: 'release' | 'tag' | null;
  releaseName: string | null;
  releaseUrl: string | null;
  publishedAt: string | null;
  releaseNotes: string | null;
  rateLimited: boolean;
  retryAfterSec: number | null;
  checkError: string | null;
}

// eslint-disable-next-line no-control-regex
const ANSI_ESCAPE_REGEX = /\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g;
const REPO_SLUG_REGEX = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export function stripAnsi(text: string): string {
  return text.replace(ANSI_ESCAPE_REGEX, '');
}

export function parseSemver(input: string | null | undefined): ParsedSemver | null {
  if (!input) return null;
  const trimmed = input.trim().replace(/^v/i, '');
  const match =
    /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(trimmed);
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor) || !Number.isSafeInteger(patch)) {
    return null;
  }
  const prerelease = match[4] ? match[4].split('.').filter(Boolean) : [];
  const normalized =
    prerelease.length > 0
      ? `${major}.${minor}.${patch}-${prerelease.join('.')}`
      : `${major}.${minor}.${patch}`;
  return { major, minor, patch, prerelease, normalized };
}

export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;

  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  // Stable release has higher precedence than prerelease
  if (pa.prerelease.length === 0 && pb.prerelease.length === 0) return 0;
  if (pa.prerelease.length === 0) return 1;
  if (pb.prerelease.length === 0) return -1;

  const len = Math.max(pa.prerelease.length, pb.prerelease.length);
  for (let i = 0; i < len; i += 1) {
    const idA = pa.prerelease[i];
    const idB = pb.prerelease[i];
    if (idA === undefined) return -1;
    if (idB === undefined) return 1;
    const numA = /^\d+$/.test(idA);
    const numB = /^\d+$/.test(idB);
    if (numA && numB) {
      const diff = Number(idA) - Number(idB);
      if (diff !== 0) return diff > 0 ? 1 : -1;
    } else if (numA && !numB) {
      return -1;
    } else if (!numA && numB) {
      return 1;
    } else if (idA !== idB) {
      return idA > idB ? 1 : -1;
    }
  }
  return 0;
}

export function parseGitHubRepoSlug(repoUrl?: string | null): string | null {
  if (!repoUrl) return null;
  const trimmed = repoUrl.trim();
  if (REPO_SLUG_REGEX.test(trimmed)) return trimmed;

  const httpsMatch = /github\.com[/:]([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?(?:[/?#].*)?$/i.exec(
    trimmed
  );
  if (httpsMatch && REPO_SLUG_REGEX.test(httpsMatch[1])) {
    return httpsMatch[1];
  }
  return null;
}

export function isLoopbackOriginHeader(originHeader?: string | string[] | null): boolean {
  if (!originHeader) return true; // Non-browser / same-origin GET without Origin header
  const origin = Array.isArray(originHeader) ? originHeader[0] : originHeader;
  if (!origin || origin === 'null') return false;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';
  } catch {
    return false;
  }
}

export function defaultDetectDocker(): boolean {
  if (process.env.JOTBRINK_IN_DOCKER === '1' || process.env.JOTBRINK_IN_DOCKER === 'true') {
    return true;
  }
  try {
    if (fsSync.existsSync('/.dockerenv')) return true;
  } catch {
    // Ignore
  }
  if (process.platform === 'linux') {
    try {
      const cgroup = fsSync.readFileSync('/proc/1/cgroup', 'utf8');
      if (/(?:docker|containerd|kubepods)/i.test(cgroup)) return true;
    } catch {
      // Ignore
    }
  }
  return false;
}

export function resolveNpmCommand(): {
  command: string;
  prefixArgs: string[];
  useShell: boolean;
} {
  const nodeDir = path.dirname(process.execPath);
  const candidates = [
    path.join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.resolve(nodeDir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ];
  for (const candidate of candidates) {
    try {
      if (fsSync.existsSync(candidate)) {
        return {
          command: process.execPath,
          prefixArgs: [candidate],
          useShell: false,
        };
      }
    } catch {
      // Try next
    }
  }
  return {
    command: process.platform === 'win32' ? 'npm.cmd' : 'npm',
    prefixArgs: [],
    useShell: process.platform === 'win32',
  };
}

export function defaultExecCommand(
  command: string,
  args: string[],
  options: { cwd: string; timeoutMs?: number; useShell?: boolean }
): Promise<CommandResult> {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      {
        cwd: options.cwd,
        timeout: options.timeoutMs ?? 60_000,
        maxBuffer: 8 * 1024 * 1024,
        windowsHide: true,
        shell: options.useShell ?? false,
        env: {
          ...process.env,
          GIT_TERMINAL_PROMPT: '0',
        },
      },
      (error, stdout, stderr) => {
        if (!error) {
          resolve({ exitCode: 0, stdout: stdout ?? '', stderr: stderr ?? '' });
          return;
        }
        const code =
          typeof (error as { code?: unknown }).code === 'number'
            ? ((error as { code: number }).code)
            : 1;
        resolve({
          exitCode: code,
          stdout: stdout ?? '',
          stderr: stderr || error.message || 'Command failed',
        });
      }
    );
  });
}

export function defaultSpawnRestartHelper(ctx: RestartContext): void {
  // Detached Node helper waits for oldPid exit & port release, then spawns server/serve.ts
  // with identical host, port, log-file, and working directory (zero console popup on Windows).
  const helperScript = `
const { spawn } = require('node:child_process');
const net = require('node:net');

const oldPid = Number(process.env.JOTBRINK_RESTART_OLD_PID || 0);
const host = process.env.JOTBRINK_RESTART_HOST || '127.0.0.1';
const port = Number(process.env.JOTBRINK_RESTART_PORT || 4173);
const logFile = process.env.JOTBRINK_RESTART_LOG || '';
const projectRoot = process.env.JOTBRINK_RESTART_ROOT || process.cwd();
const deadline = Date.now() + 15000;

function isPidAlive(pid) {
  if (!pid || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function isPortFree(h, p) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => srv.close(() => resolve(true)));
    srv.listen(p, h);
  });
}

async function main() {
  while (Date.now() < deadline) {
    const alive = isPidAlive(oldPid);
    if (!alive) {
      const free = await isPortFree(host, port);
      if (free) break;
    }
    await new Promise((r) => setTimeout(r, 150));
  }

  const childEnv = { ...process.env };
  delete childEnv.JOTBRINK_RESTART_OLD_PID;
  delete childEnv.JOTBRINK_RESTART_HOST;
  delete childEnv.JOTBRINK_RESTART_PORT;
  delete childEnv.JOTBRINK_RESTART_LOG;
  delete childEnv.JOTBRINK_RESTART_ROOT;

  const args = ['--import', 'tsx', 'server/serve.ts', '--host', host, '--port', String(port)];
  if (logFile) {
    args.push('--log-file', logFile);
  }

  const child = spawn(process.execPath, args, {
    cwd: projectRoot,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    env: childEnv,
  });
  child.unref();
}

main().catch(() => process.exit(1));
`.trim();

  const helper = spawn(process.execPath, ['-e', helperScript], {
    cwd: ctx.projectRoot,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    env: {
      ...process.env,
      JOTBRINK_RESTART_OLD_PID: String(ctx.oldPid),
      JOTBRINK_RESTART_HOST: ctx.host,
      JOTBRINK_RESTART_PORT: String(ctx.port),
      JOTBRINK_RESTART_LOG: ctx.logPath,
      JOTBRINK_RESTART_ROOT: ctx.projectRoot,
    },
  });
  helper.unref();
}

function readPackageJsonInfo(projectRoot: string, fallbackVersion: string): {
  version: string;
  repoSlug: string | null;
} {
  try {
    const raw = fsSync.readFileSync(path.join(projectRoot, 'package.json'), 'utf8');
    const parsed = JSON.parse(raw) as {
      version?: unknown;
      repository?: string | { url?: string };
    };
    const version =
      typeof parsed.version === 'string' && parsed.version.trim()
        ? parsed.version.trim()
        : fallbackVersion;
    const repoUrl =
      typeof parsed.repository === 'string'
        ? parsed.repository
        : parsed.repository && typeof parsed.repository.url === 'string'
          ? parsed.repository.url
          : null;
    return {
      version,
      repoSlug: parseGitHubRepoSlug(repoUrl),
    };
  } catch {
    return { version: fallbackVersion, repoSlug: null };
  }
}

async function computeDependencyFingerprint(projectRoot: string): Promise<string> {
  const hash = crypto.createHash('sha256');
  for (const filename of ['package-lock.json', 'package.json']) {
    const full = path.join(projectRoot, filename);
    try {
      const raw = await fs.readFile(full, 'utf8');
      if (filename === 'package.json') {
        try {
          const parsed = JSON.parse(raw) as {
            dependencies?: unknown;
            devDependencies?: unknown;
            optionalDependencies?: unknown;
          };
          hash.update(
            JSON.stringify({
              dependencies: parsed.dependencies ?? {},
              devDependencies: parsed.devDependencies ?? {},
              optionalDependencies: parsed.optionalDependencies ?? {},
            })
          );
        } catch {
          hash.update(raw);
        }
      } else {
        hash.update(raw);
      }
    } catch {
      hash.update(`missing:${filename}`);
    }
  }
  return hash.digest('hex');
}

export async function inspectUpdateEnvironment(
  projectRoot: string,
  mode: 'standalone' | 'dev',
  hasShutdownHook: boolean,
  deps: {
    execCommand?: ExecCommandFn;
    detectDocker?: () => boolean;
  } = {}
): Promise<UpdateEnvironmentInfo> {
  const exec = deps.execCommand ?? defaultExecCommand;
  const isDocker = (deps.detectDocker ?? defaultDetectDocker)();

  const base: UpdateEnvironmentInfo = {
    mode,
    installType: isDocker ? 'docker' : 'archive',
    platform: process.platform,
    branch: null,
    upstream: null,
    commitShort: null,
    dirty: false,
    dirtyCount: 0,
    aheadCount: null,
    behindCount: null,
    canOneClickUpdate: false,
    cannotApplyReason: null,
    manualCommand: null,
  };

  if (isDocker) {
    base.cannotApplyReason = 'docker';
    base.manualCommand = 'docker compose pull && docker compose up -d';
    return base;
  }

  // Check if projectRoot is a valid git worktree
  const gitCheck = await exec('git', ['rev-parse', '--is-inside-work-tree'], {
    cwd: projectRoot,
    timeoutMs: 5_000,
  });

  if (gitCheck.exitCode !== 0 || gitCheck.stdout.trim() !== 'true') {
    base.installType = 'archive';
    base.cannotApplyReason = 'not_git';
    base.manualCommand = null;
    return base;
  }

  base.installType = 'git';

  const [branchRes, commitRes, statusRes, upstreamRes] = await Promise.all([
    exec('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: projectRoot, timeoutMs: 5_000 }),
    exec('git', ['rev-parse', '--short', 'HEAD'], { cwd: projectRoot, timeoutMs: 5_000 }),
    exec('git', ['status', '--porcelain'], { cwd: projectRoot, timeoutMs: 8_000 }),
    exec('git', ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], {
      cwd: projectRoot,
      timeoutMs: 5_000,
    }),
  ]);

  const branchName = branchRes.exitCode === 0 ? branchRes.stdout.trim() : null;
  base.branch = branchName || null;
  base.commitShort = commitRes.exitCode === 0 ? commitRes.stdout.trim() || null : null;

  const dirtyLines =
    statusRes.exitCode === 0
      ? statusRes.stdout
          .split(/\r?\n/)
          .map((line) => line.trimEnd())
          .filter((line) => line.length > 0)
      : [];
  base.dirtyCount = dirtyLines.length;
  base.dirty = dirtyLines.length > 0;

  if (upstreamRes.exitCode === 0 && upstreamRes.stdout.trim()) {
    base.upstream = upstreamRes.stdout.trim();
    const revListRes = await exec('git', ['rev-list', '--left-right', '--count', '@{u}...HEAD'], {
      cwd: projectRoot,
      timeoutMs: 5_000,
    });
    if (revListRes.exitCode === 0) {
      const parts = revListRes.stdout.trim().split(/\s+/);
      if (parts.length >= 2) {
        const behind = Number(parts[0]);
        const ahead = Number(parts[1]);
        if (Number.isFinite(behind)) base.behindCount = behind;
        if (Number.isFinite(ahead)) base.aheadCount = ahead;
      }
    }
  }

  if (mode === 'dev') {
    base.cannotApplyReason = 'dev_mode';
    base.manualCommand = 'git pull --ff-only && npm install && npm run build';
    return base;
  }

  if (!hasShutdownHook) {
    base.cannotApplyReason = 'no_shutdown_hook';
    base.manualCommand = 'git pull --ff-only && npm install && npm run build';
    return base;
  }

  if (!base.branch || base.branch === 'HEAD') {
    base.cannotApplyReason = 'detached_head';
    base.manualCommand = 'git checkout main && git pull --ff-only && npm run build';
    return base;
  }

  if (!base.upstream) {
    base.cannotApplyReason = 'no_upstream';
    base.manualCommand = `git branch --set-upstream-to=origin/${base.branch} && git pull --ff-only`;
    return base;
  }

  if (base.dirty) {
    base.cannotApplyReason = 'dirty_worktree';
    base.manualCommand = 'git status';
    return base;
  }

  base.canOneClickUpdate = true;
  base.cannotApplyReason = null;
  base.manualCommand = 'git pull --ff-only && npm run build';
  return base;
}

function createInitialJobSnapshot(): UpdateJobSnapshot {
  return {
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
    oldPid: null,
    oldStartedAt: null,
    errorCode: null,
    errorMessage: null,
    logs: [],
  };
}

function normalizeReleaseNotes(body: unknown): string | null {
  if (typeof body !== 'string') return null;
  const cleaned = body.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return null;
  if (cleaned.length <= MAX_RELEASE_NOTES_LENGTH) return cleaned;
  return `${cleaned.slice(0, MAX_RELEASE_NOTES_LENGTH).trimEnd()}…`;
}

function computeRetryAfterSec(headers: { get(name: string): string | null }): number | null {
  const retryAfter = headers.get('retry-after');
  if (retryAfter && /^\d+$/.test(retryAfter.trim())) {
    return Number(retryAfter.trim());
  }
  const reset = headers.get('x-ratelimit-reset');
  if (reset && /^\d+$/.test(reset.trim())) {
    const delta = Number(reset.trim()) - Math.floor(Date.now() / 1000);
    return delta > 0 ? delta : 60;
  }
  return null;
}

async function fetchLatestFromGitHub(
  repo: string,
  currentVersion: string,
  fetchImpl: FetchLikeFn
): Promise<RemoteReleaseCacheEntry> {
  const now = Date.now();
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': `Jotbrink/${currentVersion}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const token = process.env.JOTBRINK_GITHUB_TOKEN || process.env.GITHUB_TOKEN;
  if (token && token.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }

  let releaseVersion: string | null = null;
  let releaseTag: string | null = null;
  let releaseName: string | null = null;
  let releaseUrl: string | null = null;
  let publishedAt: string | null = null;
  let releaseNotes: string | null = null;
  let releaseRateLimited = false;
  let retryAfterSec: number | null = null;
  let releaseError: string | null = null;

  const fetchJson = async (url: string) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), GITHUB_FETCH_TIMEOUT_MS);
    try {
      return await fetchImpl(url, { headers, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    const relRes = await fetchJson(`https://api.github.com/repos/${repo}/releases/latest`);
    if (relRes.ok) {
      const data = (await relRes.json()) as {
        tag_name?: unknown;
        name?: unknown;
        html_url?: unknown;
        published_at?: unknown;
        body?: unknown;
      };
      if (typeof data.tag_name === 'string') {
        const parsed = parseSemver(data.tag_name);
        if (parsed) {
          releaseVersion = parsed.normalized;
          releaseTag = data.tag_name.trim();
          releaseName =
            typeof data.name === 'string' && data.name.trim() ? data.name.trim() : releaseTag;
          releaseUrl =
            typeof data.html_url === 'string' && data.html_url.trim()
              ? data.html_url.trim()
              : `https://github.com/${repo}/releases/tag/${encodeURIComponent(releaseTag)}`;
          publishedAt = typeof data.published_at === 'string' ? data.published_at : null;
          releaseNotes = normalizeReleaseNotes(data.body);
        }
      }
    } else if (relRes.status === 403 || relRes.status === 429) {
      const remaining = relRes.headers.get('x-ratelimit-remaining');
      if (relRes.status === 429 || remaining === '0') {
        releaseRateLimited = true;
        retryAfterSec = computeRetryAfterSec(relRes.headers);
        releaseError = 'GitHub API rate limit reached';
      } else {
        releaseError = `GitHub API returned HTTP ${relRes.status}`;
      }
    } else if (relRes.status !== 404) {
      releaseError = `GitHub API returned HTTP ${relRes.status}`;
    }
  } catch (err) {
    releaseError = err instanceof Error ? err.message : 'Network error while contacting GitHub';
  }

  // Also check recent tags (best-effort) so tag-only releases (e.g. v1.2.2) are detected too
  let highestTagVersion: string | null = null;
  let highestTagName: string | null = null;

  if (!releaseRateLimited) {
    try {
      const tagsRes = await fetchJson(`https://api.github.com/repos/${repo}/tags?per_page=15`);
      if (tagsRes.ok) {
        const tags = (await tagsRes.json()) as Array<{ name?: unknown }>;
        if (Array.isArray(tags)) {
          for (const entry of tags) {
            if (typeof entry?.name !== 'string') continue;
            const parsed = parseSemver(entry.name);
            // Ignore prerelease tags when scanning raw tags
            if (!parsed || parsed.prerelease.length > 0) continue;
            if (!highestTagVersion || compareSemver(parsed.normalized, highestTagVersion) > 0) {
              highestTagVersion = parsed.normalized;
              highestTagName = entry.name.trim();
            }
          }
        }
      } else if ((tagsRes.status === 403 || tagsRes.status === 429) && !releaseVersion) {
        const remaining = tagsRes.headers.get('x-ratelimit-remaining');
        if (tagsRes.status === 429 || remaining === '0') {
          releaseRateLimited = true;
          retryAfterSec = computeRetryAfterSec(tagsRes.headers);
          releaseError = 'GitHub API rate limit reached';
        }
      }
    } catch (err) {
      if (!releaseVersion && !releaseError) {
        releaseError = err instanceof Error ? err.message : 'Network error while fetching tags';
      }
    }
  }

  // Prefer the higher SemVer between formal GitHub Release and published stable Git Tag
  if (releaseVersion && (!highestTagVersion || compareSemver(releaseVersion, highestTagVersion) >= 0)) {
    return {
      fetchedAt: now,
      latestVersion: releaseVersion,
      latestTag: releaseTag,
      latestSource: 'release',
      releaseName,
      releaseUrl,
      publishedAt,
      releaseNotes,
      rateLimited: false,
      retryAfterSec: null,
      checkError: null,
    };
  }

  if (highestTagVersion && highestTagName) {
    return {
      fetchedAt: now,
      latestVersion: highestTagVersion,
      latestTag: highestTagName,
      latestSource: 'tag',
      releaseName: highestTagName,
      releaseUrl: `https://github.com/${repo}/releases/tag/${encodeURIComponent(highestTagName)}`,
      publishedAt: null,
      releaseNotes: null,
      rateLimited: false,
      retryAfterSec: null,
      checkError: null,
    };
  }

  return {
    fetchedAt: now,
    latestVersion: null,
    latestTag: null,
    latestSource: null,
    releaseName: null,
    releaseUrl: null,
    publishedAt: null,
    releaseNotes: null,
    rateLimited: releaseRateLimited,
    retryAfterSec,
    checkError: releaseError ?? 'No releases or version tags found on GitHub',
  };
}

export function createUpdateHandler(options: UpdateHandlerOptions) {
  const execCommand = options.execCommand ?? defaultExecCommand;
  const fetchImpl: FetchLikeFn =
    options.fetchImpl ??
    (async (input, init) => {
      const res = await fetch(input, init);
      return res;
    });
  const spawnRestartHelper = options.spawnRestartHelper ?? defaultSpawnRestartHelper;
  const detectDocker = options.detectDocker ?? defaultDetectDocker;
  const cacheTtlMs = options.cacheTtlMs ?? DEFAULT_CHECK_CACHE_TTL_MS;
  const restartDelayMs = options.restartDelayMs ?? 450;

  let remoteCache: RemoteReleaseCacheEntry | null = null;
  let job: UpdateJobSnapshot = createInitialJobSnapshot();

  const cloneJob = (): UpdateJobSnapshot => ({
    ...job,
    logs: [...job.logs],
  });

  const appendLogs = (chunk: string) => {
    const cleaned = stripAnsi(chunk);
    const lines = cleaned
      .split(/\r?\n/)
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0);
    for (const line of lines) {
      job.logs.push(
        line.length > MAX_LOG_LINE_LENGTH ? `${line.slice(0, MAX_LOG_LINE_LENGTH)}…` : line
      );
    }
    if (job.logs.length > MAX_JOB_LOGS) {
      job.logs = job.logs.slice(job.logs.length - MAX_JOB_LOGS);
    }
  };

  const resolveRepoSlug = (projectRoot: string): string => {
    const envRepo = parseGitHubRepoSlug(process.env.JOTBRINK_UPDATE_REPO);
    if (envRepo) return envRepo;
    const explicitRepo = parseGitHubRepoSlug(options.githubRepo);
    if (explicitRepo) return explicitRepo;
    const pkgRepo = readPackageJsonInfo(projectRoot, options.getMeta().version).repoSlug;
    return pkgRepo ?? DEFAULT_GITHUB_REPO;
  };

  const runApplyPipeline = async (meta: RuntimeServerMeta, currentVersion: string): Promise<void> => {
    const projectRoot = meta.projectRoot;
    let beforeHead: string | null = null;
    let afterHead: string | null = null;

    const failJob = async (
      errorCode: string,
      errorMessage: string,
      allowRollback: boolean
    ): Promise<void> => {
      let rolledBack = false;
      if (allowRollback && beforeHead && afterHead && beforeHead !== afterHead) {
        appendLogs(`[update] Rolling back working tree to ${beforeHead.slice(0, 7)}...`);
        const resetRes = await execCommand('git', ['reset', '--hard', beforeHead], {
          cwd: projectRoot,
          timeoutMs: 20_000,
        });
        if (resetRes.exitCode === 0) {
          rolledBack = true;
          appendLogs('[update] Rollback succeeded. User data in ~/.jotbrink was untouched.');
        } else {
          appendLogs(`[update] Rollback failed: ${resetRes.stderr}`);
        }
      }
      job.phase = 'error';
      job.running = false;
      job.finishedAt = Date.now();
      job.rolledBack = rolledBack;
      job.errorCode = errorCode;
      job.errorMessage = errorMessage;
    };

    try {
      // 1. Preflight snapshot
      job.phase = 'preflight';
      appendLogs('[update] Verifying git repository and dependency fingerprint...');
      const headBeforeRes = await execCommand('git', ['rev-parse', 'HEAD'], {
        cwd: projectRoot,
        timeoutMs: 5_000,
      });
      if (headBeforeRes.exitCode !== 0 || !headBeforeRes.stdout.trim()) {
        await failJob('GIT_HEAD_FAILED', 'Unable to read current git HEAD commit', false);
        return;
      }
      beforeHead = headBeforeRes.stdout.trim();
      job.fromCommit = beforeHead.slice(0, 7);
      const beforeDepHash = await computeDependencyFingerprint(projectRoot);

      // 2. Pull with strict --ff-only (zero merge commits, zero conflict markers)
      job.phase = 'pulling';
      appendLogs('[update] Running git pull --ff-only...');
      const pullRes = await execCommand('git', ['pull', '--ff-only'], {
        cwd: projectRoot,
        timeoutMs: GIT_PULL_TIMEOUT_MS,
      });
      if (pullRes.stdout) appendLogs(pullRes.stdout);
      if (pullRes.stderr) appendLogs(pullRes.stderr);

      if (pullRes.exitCode !== 0) {
        const combined = `${pullRes.stdout}\n${pullRes.stderr}`;
        const diverged = /not possible to fast-forward|diverging branches/i.test(combined);
        await failJob(
          diverged ? 'DIVERGED_BRANCH' : 'GIT_PULL_FAILED',
          diverged
            ? 'Local branch has diverged from upstream; fast-forward pull aborted safely.'
            : (pullRes.stderr.trim() || 'git pull --ff-only failed'),
          false
        );
        return;
      }

      const headAfterRes = await execCommand('git', ['rev-parse', 'HEAD'], {
        cwd: projectRoot,
        timeoutMs: 5_000,
      });
      afterHead = headAfterRes.exitCode === 0 ? headAfterRes.stdout.trim() : beforeHead;
      job.toCommit = afterHead.slice(0, 7);
      const afterVersion = readPackageJsonInfo(projectRoot, currentVersion).version;
      job.toVersion = afterVersion;

      // If no new commits were pulled and build outputs already exist, finish cleanly without restarting
      const distIndexExists = fsSync.existsSync(path.join(projectRoot, 'dist', 'index.html'));
      const distMcpExists = fsSync.existsSync(path.join(projectRoot, 'dist', 'mcp', 'server.mjs'));
      if (beforeHead === afterHead && distIndexExists && distMcpExists) {
        appendLogs('[update] Branch is already at the latest upstream commit.');
        job.phase = 'up_to_date';
        job.running = false;
        job.finishedAt = Date.now();
        remoteCache = null;
        return;
      }

      // 3. Reinstall dependencies only when lockfile / package dependencies changed or node_modules missing
      const afterDepHash = await computeDependencyFingerprint(projectRoot);
      const nodeModulesExists = fsSync.existsSync(path.join(projectRoot, 'node_modules'));
      const npmCmd = resolveNpmCommand();

      if (beforeDepHash !== afterDepHash || !nodeModulesExists) {
        job.phase = 'installing';
        const hasLockfile = fsSync.existsSync(path.join(projectRoot, 'package-lock.json'));
        const installSubcmd = hasLockfile ? 'ci' : 'install';
        appendLogs(`[update] Dependencies changed — running npm ${installSubcmd}...`);
        const installRes = await execCommand(
          npmCmd.command,
          [...npmCmd.prefixArgs, installSubcmd, '--no-audit', '--no-fund'],
          {
            cwd: projectRoot,
            timeoutMs: NPM_INSTALL_TIMEOUT_MS,
            useShell: npmCmd.useShell,
          }
        );
        if (installRes.stdout) appendLogs(installRes.stdout);
        if (installRes.stderr) appendLogs(installRes.stderr);

        if (installRes.exitCode !== 0) {
          await failJob(
            'NPM_INSTALL_FAILED',
            installRes.stderr.trim() || `npm ${installSubcmd} failed`,
            true
          );
          return;
        }
        job.depsInstalled = true;
      } else {
        appendLogs('[update] Dependencies unchanged — skipping npm install.');
      }

      // 4. Rebuild frontend bundle (dist/) and bundled stdio MCP server (dist/mcp/server.mjs)
      job.phase = 'building';
      appendLogs('[update] Running npm run build (tsc + vite + mcp bundle)...');
      const buildRes = await execCommand(
        npmCmd.command,
        [...npmCmd.prefixArgs, 'run', 'build'],
        {
          cwd: projectRoot,
          timeoutMs: NPM_BUILD_TIMEOUT_MS,
          useShell: npmCmd.useShell,
        }
      );
      if (buildRes.stdout) appendLogs(buildRes.stdout);
      if (buildRes.stderr) appendLogs(buildRes.stderr);

      if (buildRes.exitCode !== 0) {
        await failJob(
          'BUILD_FAILED',
          buildRes.stderr.trim() || 'npm run build failed',
          true
        );
        return;
      }

      // 5. Detached smooth restart
      job.phase = 'restarting';
      job.oldPid = meta.pid;
      job.oldStartedAt = meta.startedAt;
      appendLogs(`[update] Build complete (v${afterVersion}). Scheduling detached server restart...`);
      remoteCache = null;

      setTimeout(() => {
        try {
          spawnRestartHelper({
            oldPid: meta.pid,
            host: meta.host,
            port: meta.port,
            logPath: meta.logPath,
            projectRoot: meta.projectRoot,
          });
        } catch (err) {
          console.error('[Jotbrink] Failed to spawn restart helper:', err);
          return;
        }
        void Promise.resolve(options.onShutdown?.()).catch(() => {
          process.exit(0);
        });
      }, restartDelayMs);
    } catch (err) {
      await failJob(
        'UNEXPECTED_ERROR',
        err instanceof Error ? err.message : 'Unexpected update error',
        true
      );
    }
  };

  return async function handleUpdateHttp(
    req: IncomingMessage,
    res: ServerResponse
  ): Promise<boolean> {
    const rawUrl = req.url ?? '/';
    const parsedUrl = new URL(rawUrl, 'http://localhost');
    const pathname = parsedUrl.pathname;

    if (!pathname.startsWith('/api/runtime/update')) {
      return false;
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');

    const remoteAddress = req.socket?.remoteAddress ?? null;
    if (!isLoopbackRemoteAddress(remoteAddress)) {
      res.statusCode = 403;
      res.end(
        JSON.stringify({
          ok: false,
          code: 'LOOPBACK_ONLY',
          error: 'Update endpoints are only accessible from localhost (127.0.0.1 / ::1)',
        })
      );
      return true;
    }

    // GET /api/runtime/update/status — lightweight poll for live apply progress
    if (pathname === '/api/runtime/update/status' && req.method === 'GET') {
      const meta = options.getMeta();
      res.statusCode = 200;
      res.end(
        JSON.stringify({
          ok: true,
          runningVersion: meta.version,
          pid: meta.pid,
          startedAt: meta.startedAt,
          job: cloneJob(),
        })
      );
      return true;
    }

    // GET /api/runtime/update/check — GitHub Releases + Tags check (5-min cache) + live local env check
    if (pathname === '/api/runtime/update/check' && req.method === 'GET') {
      const meta = options.getMeta();
      const pkgInfo = readPackageJsonInfo(meta.projectRoot, meta.version);
      const currentVersion = pkgInfo.version;
      const repo = resolveRepoSlug(meta.projectRoot);
      const force = parsedUrl.searchParams.get('force') === '1' || parsedUrl.searchParams.get('force') === 'true';

      const [environment, remoteInfo] = await Promise.all([
        inspectUpdateEnvironment(meta.projectRoot, meta.mode, Boolean(options.onShutdown), {
          execCommand,
          detectDocker,
        }),
        (async () => {
          const now = Date.now();
          if (
            !force &&
            remoteCache &&
            now - remoteCache.fetchedAt < cacheTtlMs
          ) {
            return { entry: remoteCache, cached: true };
          }
          const fresh = await fetchLatestFromGitHub(repo, currentVersion, fetchImpl);
          // Cache successful checks and rate-limit responses (briefly) to avoid hammering GitHub
          if (fresh.latestVersion || fresh.rateLimited) {
            remoteCache = fresh;
          }
          return { entry: fresh, cached: false };
        })(),
      ]);

      const { entry, cached } = remoteInfo;
      let status: UpdateStatusKind = 'unknown';
      let updateAvailable = false;

      if (entry.latestVersion && parseSemver(currentVersion)) {
        const cmp = compareSemver(entry.latestVersion, currentVersion);
        if (cmp > 0) {
          status = 'update_available';
          updateAvailable = true;
        } else if (cmp === 0) {
          status = 'up_to_date';
        } else {
          status = 'ahead';
        }
      }

      const restartRecommended =
        Boolean(parseSemver(currentVersion) && parseSemver(meta.version)) &&
        compareSemver(currentVersion, meta.version) > 0;

      const payload: UpdateCheckResponse = {
        ok: true,
        checkedAt: entry.fetchedAt,
        cached,
        repo,
        releasesUrl: `https://github.com/${repo}/releases`,
        currentVersion,
        runningVersion: meta.version,
        latestVersion: entry.latestVersion,
        latestTag: entry.latestTag,
        latestSource: entry.latestSource,
        releaseName: entry.releaseName,
        releaseUrl: entry.releaseUrl,
        publishedAt: entry.publishedAt,
        releaseNotes: entry.releaseNotes,
        status,
        updateAvailable,
        restartRecommended,
        rateLimited: entry.rateLimited,
        retryAfterSec: entry.retryAfterSec,
        checkError: entry.checkError,
        environment,
        job: cloneJob(),
      };

      res.statusCode = 200;
      res.end(JSON.stringify(payload));
      return true;
    }

    // POST /api/runtime/update/apply — safe loopback one-click update & detached restart
    if (pathname === '/api/runtime/update/apply' && req.method === 'POST') {
      if (!isLoopbackOriginHeader(req.headers?.origin)) {
        res.statusCode = 403;
        res.end(
          JSON.stringify({
            ok: false,
            code: 'INVALID_ORIGIN',
            error: 'Cross-origin update requests are not allowed',
          })
        );
        return true;
      }

      if (job.running || job.phase === 'restarting') {
        res.statusCode = 409;
        res.end(
          JSON.stringify({
            ok: false,
            code: 'UPDATE_IN_PROGRESS',
            error: 'An update is already in progress',
            job: cloneJob(),
          })
        );
        return true;
      }

      const meta = options.getMeta();
      const pkgInfo = readPackageJsonInfo(meta.projectRoot, meta.version);
      const envInfo = await inspectUpdateEnvironment(
        meta.projectRoot,
        meta.mode,
        Boolean(options.onShutdown),
        { execCommand, detectDocker }
      );

      if (!envInfo.canOneClickUpdate) {
        const reasonToCode: Record<Exclude<CannotApplyReason, null>, { status: number; code: string; message: string }> = {
          docker: {
            status: 400,
            code: 'DOCKER_MODE',
            message: 'One-click update is disabled inside Docker containers. Pull the latest image instead.',
          },
          dev_mode: {
            status: 400,
            code: 'DEV_MODE',
            message: 'One-click update is disabled in Vite dev mode. Update manually in your terminal.',
          },
          not_git: {
            status: 400,
            code: 'NOT_GIT_REPO',
            message: 'This installation is not a git repository. Download the latest release from GitHub.',
          },
          detached_head: {
            status: 409,
            code: 'DETACHED_HEAD',
            message: 'Git repository is on a detached HEAD. Switch to a tracking branch before updating.',
          },
          no_upstream: {
            status: 409,
            code: 'NO_UPSTREAM',
            message: 'Current git branch has no upstream tracking branch configured.',
          },
          dirty_worktree: {
            status: 409,
            code: 'DIRTY_WORKTREE',
            message: `Local repository has ${envInfo.dirtyCount} uncommitted change(s). Commit or stash them before updating.`,
          },
          no_shutdown_hook: {
            status: 400,
            code: 'NO_SHUTDOWN_HOOK',
            message: 'Current server runtime does not support automated restart.',
          },
        };

        const detail =
          envInfo.cannotApplyReason
            ? reasonToCode[envInfo.cannotApplyReason]
            : { status: 400, code: 'CANNOT_APPLY', message: 'One-click update is unavailable in this environment.' };

        res.statusCode = detail.status;
        res.end(
          JSON.stringify({
            ok: false,
            code: detail.code,
            error: detail.message,
            environment: envInfo,
          })
        );
        return true;
      }

      job = {
        id: `upd_${Date.now().toString(36)}`,
        phase: 'preflight',
        running: true,
        startedAt: Date.now(),
        finishedAt: null,
        fromVersion: pkgInfo.version,
        toVersion: null,
        fromCommit: envInfo.commitShort,
        toCommit: null,
        depsInstalled: false,
        rolledBack: false,
        oldPid: meta.pid,
        oldStartedAt: meta.startedAt,
        errorCode: null,
        errorMessage: null,
        logs: [`[update] Starting safe update from v${pkgInfo.version} (${envInfo.branch})...`],
      };

      res.statusCode = 202;
      res.end(
        JSON.stringify({
          ok: true,
          accepted: true,
          job: cloneJob(),
        })
      );

      // Run asynchronously after 202 Accepted so the UI can poll /api/runtime/update/status live
      void runApplyPipeline(meta, pkgInfo.version);
      return true;
    }

    res.statusCode = 404;
    res.end(JSON.stringify({ ok: false, error: 'Update route not found' }));
    return true;
  };
}
