import { execFile, spawn, type ChildProcess } from 'node:child_process';
import fsSync from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { getCollabNetworkInfo } from './realtimeCollabHub.ts';
import {
  isAllowedLoopbackRequestOrigin,
  isAllowedRequestOrigin,
  isDirectLoopbackRequest,
  isLoopbackRemoteAddress,
} from './requestSecurity.ts';
import type { RuntimeServerMeta } from './runtimeControlHandler.ts';
import {
  defaultDetectDocker,
  defaultSpawnRestartHelper,
  stripAnsi,
  type CommandResult,
  type ExecCommandFn,
  type SpawnRestartHelperFn,
} from './updateHandler.ts';

const MAX_BODY_BYTES = 16 * 1024;
const TAILSCALE_CACHE_TTL_MS = 2_500;
const TAILSCALE_CMD_TIMEOUT_MS = 10_000;
const TAILSCALE_SERVE_TIMEOUT_MS = 15_000;
const TUNNEL_START_TIMEOUT_MS = 22_000;
const TUNNEL_STOP_TIMEOUT_MS = 3_000;
const MAX_TUNNEL_LOGS = 15;
const MAX_LOG_LINE_LENGTH = 260;

const TRYCLOUDFLARE_URL_REGEX = /https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/i;

export type CannotSwitchLanReason =
  | 'docker'
  | 'dev_mode'
  | 'no_shutdown_hook'
  | 'loopback_only'
  | null;

export type TailscaleStatusKind =
  | 'not_installed'
  | 'not_logged_in'
  | 'stopped'
  | 'connected'
  | 'serving'
  | 'error';

export type TunnelStateKind =
  | 'not_installed'
  | 'idle'
  | 'starting'
  | 'running'
  | 'stopping'
  | 'error';

export interface CollabRuntimeSnapshot {
  mode: 'standalone' | 'dev';
  pid: number;
  startedAt: number;
  host: string;
  port: number;
  lanMode: boolean;
  canSwitchLanMode: boolean;
  cannotSwitchReason: CannotSwitchLanReason;
  lanStartCommand: string;
  restartingToLanMode: boolean | null;
}

export interface TailscaleControlSnapshot {
  installed: boolean;
  status: TailscaleStatusKind;
  backendState: string | null;
  tailnetName: string | null;
  dnsName: string | null;
  ips: string[];
  httpsSupported: boolean;
  serving: boolean;
  serveUrl: string | null;
  serveHttpsPort: number | null;
  port443OccupiedBy: string | null;
  directHttpUrls: string[];
  recommendedHttpsPort: number;
  error: string | null;
}

export interface TunnelControlSnapshot {
  installed: boolean;
  state: TunnelStateKind;
  url: string | null;
  pid: number | null;
  startedAt: number | null;
  error: string | null;
  recentLogs: string[];
}

export interface CollabNetworkControlResponse {
  // Backward-compatible fields from getCollabNetworkInfo()
  lanUrls: string[];
  tailscaleUrls: string[];
  localUrl: string;
  port: string;
  cloudflaredCommand: string;
  activeWsPeers: number;
  // Wave 5 (U6) diagnostic & control fields
  canControl: boolean;
  runtime: CollabRuntimeSnapshot;
  tailscale: TailscaleControlSnapshot;
  tunnel: TunnelControlSnapshot;
}

export interface SpawnedTunnelProcess {
  pid?: number;
  stdout: NodeJS.ReadableStream | null;
  stderr: NodeJS.ReadableStream | null;
  kill: (signal?: NodeJS.Signals | number) => boolean;
  on: (event: string, listener: (...args: any[]) => void) => unknown;
  once: (event: string, listener: (...args: any[]) => void) => unknown;
  off?: (event: string, listener: (...args: any[]) => void) => unknown;
}

export type SpawnTunnelProcessFn = (
  command: string,
  args: string[],
  options: { cwd: string }
) => SpawnedTunnelProcess;

export interface CollabControlOptions {
  getMeta: () => RuntimeServerMeta;
  onShutdown?: () => Promise<void> | void;
  execCommand?: ExecCommandFn;
  spawnRestartHelper?: SpawnRestartHelperFn;
  spawnTunnelProcess?: SpawnTunnelProcessFn;
  detectDocker?: () => boolean;
  resolveBinary?: (name: 'tailscale' | 'cloudflared') => string;
  restartDelayMs?: number;
  tunnelStartTimeoutMs?: number;
  tailscaleCacheTtlMs?: number;
}

export interface CollabControlController {
  handleHttp: (req: IncomingMessage, res: ServerResponse) => Promise<boolean>;
  dispose: () => Promise<void>;
  getTunnelSnapshot: () => TunnelControlSnapshot;
  getTrustedProxyOrigins: (req: IncomingMessage) => Promise<readonly string[]>;
}

export interface ParsedTailscaleServeInfo {
  serving: boolean;
  serveUrl: string | null;
  serveHttpsPort: number | null;
  port443OccupiedBy: string | null;
  occupiedPorts: number[];
  recommendedHttpsPort: number;
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          resolve(parsed as Record<string, unknown>);
        } else {
          reject(new Error('Invalid JSON object'));
        }
      } catch {
        reject(new Error('Malformed JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function isCommandNotFoundResult(res: CommandResult): boolean {
  if (res.exitCode === 0) return false;
  const combined = `${res.stderr}\n${res.stdout}`.toLowerCase();
  return (
    combined.includes('enoent') ||
    combined.includes('not recognized as an internal or external command') ||
    combined.includes('command not found') ||
    combined.includes('no such file or directory')
  );
}

export function defaultResolveBinary(name: 'tailscale' | 'cloudflared'): string {
  if (process.platform === 'win32') {
    const programFiles = process.env.ProgramFiles || process.env.PROGRAMFILES || '';
    const programFilesX86 = process.env['ProgramFiles(x86)'] || '';
    const candidates =
      name === 'tailscale'
        ? [programFiles ? path.join(programFiles, 'Tailscale', 'tailscale.exe') : ''].filter(Boolean)
        : [
            programFilesX86 ? path.join(programFilesX86, 'cloudflared', 'cloudflared.exe') : '',
            programFiles ? path.join(programFiles, 'cloudflared', 'cloudflared.exe') : '',
          ].filter(Boolean);
    for (const candidate of candidates) {
      try {
        if (fsSync.existsSync(candidate)) {
          return candidate;
        }
      } catch {
        // Ignore fs errors
      }
    }
    return `${name}.exe`;
  }
  return name;
}

export function defaultCollabExecCommand(
  command: string,
  args: string[],
  options: { cwd: string; timeoutMs?: number }
): Promise<CommandResult> {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      {
        cwd: options.cwd,
        timeout: options.timeoutMs ?? TAILSCALE_CMD_TIMEOUT_MS,
        maxBuffer: 4 * 1024 * 1024,
        windowsHide: true,
        shell: false,
      },
      (error, stdout, stderr) => {
        if (!error) {
          resolve({ exitCode: 0, stdout: stdout ?? '', stderr: stderr ?? '' });
          return;
        }
        const errObj = error as NodeJS.ErrnoException & { code?: number | string };
        const code = typeof errObj.code === 'number' ? errObj.code : 1;
        const suffix =
          typeof errObj.code === 'string' && !String(stderr || '').includes(errObj.code)
            ? `${errObj.code}: ${error.message}`
            : error.message;
        resolve({
          exitCode: code,
          stdout: stdout ?? '',
          stderr: stderr ? `${stderr}` : suffix || 'Command failed',
        });
      }
    );
  });
}

export function defaultSpawnTunnelProcess(
  command: string,
  args: string[],
  options: { cwd: string }
): SpawnedTunnelProcess {
  const child: ChildProcess = spawn(command, args, {
    cwd: options.cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    shell: false,
  });
  return child;
}

export function extractTryCloudflareUrl(text: string): string | null {
  const match = TRYCLOUDFLARE_URL_REGEX.exec(text);
  return match ? match[0] : null;
}

function normalizeProxyTarget(proxy: string): string {
  return proxy.trim().replace(/\/+$/, '');
}

function isProxyTargetingLocalPort(proxy: string, localPort: number): boolean {
  const clean = normalizeProxyTarget(proxy);
  const match = /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):(\d+)$/i.exec(clean);
  if (match) {
    return Number(match[1]) === localPort;
  }
  // Tailscale sometimes prints shorthand `localhost:4173` or `127.0.0.1:4173`
  const shortMatch = /^(?:127\.0\.0\.1|localhost|\[::1\]):(\d+)$/i.exec(clean);
  if (shortMatch) {
    return Number(shortMatch[1]) === localPort;
  }
  return false;
}

function parseServePort(value: string): number | null {
  if (!/^[1-9]\d{0,4}$/.test(value)) return null;
  const port = Number(value);
  return port <= 65535 ? port : null;
}

export function parseTailscaleServeConfig(
  rawJson: unknown,
  localPort: number,
  _fallbackDnsName: string | null
): ParsedTailscaleServeInfo {
  const occupiedSet = new Set<number>();
  const httpsPorts = new Set<number>();
  let serving = false;
  let serveUrl: string | null = null;
  let serveHttpsPort: number | null = null;
  let port443OccupiedBy: string | null = null;

  if (rawJson && typeof rawJson === 'object') {
    const obj = rawJson as {
      TCP?: Record<string, { HTTPS?: boolean; HTTP?: boolean }>;
      Web?: Record<
        string,
        { Handlers?: Record<string, { Proxy?: string; Text?: string; Path?: string }> }
      >;
    };

    if (obj.TCP && typeof obj.TCP === 'object') {
      for (const [key, listener] of Object.entries(obj.TCP)) {
        const port = parseServePort(key);
        if (port === null) continue;
        occupiedSet.add(port);
        // A Web mapping can belong to a plain HTTP listener on the same port.
        if (listener?.HTTPS === true && (listener.HTTP === undefined || listener.HTTP === false)) {
          httpsPorts.add(port);
        }
      }
    }

    if (obj.Web && typeof obj.Web === 'object') {
      for (const [hostPort, webCfg] of Object.entries(obj.Web)) {
        // Serve keys are explicit host:port pairs. Never infer a trusted port or hostname.
        const pair = /^([a-z0-9.-]+):([0-9]+)$/i.exec(hostPort);
        if (!pair) continue;
        const webPort = parseServePort(pair[2]);
        if (webPort === null) continue;
        occupiedSet.add(webPort);
        const host = pair[1].replace(/\.$/, '');
        if (!host || host.split('.').some((label) => !label || label.startsWith('-') || label.endsWith('-'))) continue;

        const handlers = webCfg?.Handlers ?? {};
        const rootProxy = handlers['/']?.Proxy;
        const candidateProxies = [
          ...(typeof rootProxy === 'string' ? [rootProxy] : []),
          ...Object.values(handlers)
            .map((h) => h?.Proxy)
            .filter((p): p is string => typeof p === 'string'),
        ];

        const matchedLocal = candidateProxies.find((p) =>
          isProxyTargetingLocalPort(p, localPort)
        );
        if (matchedLocal && httpsPorts.has(webPort) && !serving) {
          serving = true;
          serveHttpsPort = webPort;
          serveUrl = webPort === 443 ? `https://${host}/` : `https://${host}:${webPort}/`;
        } else if (webPort === 443 && !port443OccupiedBy) {
          const otherTarget = candidateProxies[0] || 'another local service';
          port443OccupiedBy = normalizeProxyTarget(otherTarget);
        }
      }
    }
  }

  let recommendedHttpsPort = 443;
  if (serving && serveHttpsPort) {
    recommendedHttpsPort = serveHttpsPort;
  } else if (occupiedSet.has(443)) {
    const candidates = [8443, 10000, localPort, 8444, 8445, 8446];
    const free = candidates.find((p) => p > 0 && p <= 65535 && !occupiedSet.has(p));
    recommendedHttpsPort = free ?? 8443;
  }

  return {
    serving,
    serveUrl,
    serveHttpsPort,
    port443OccupiedBy,
    occupiedPorts: Array.from(occupiedSet).sort((a, b) => a - b),
    recommendedHttpsPort,
  };
}

export function buildLanStartCommand(meta: RuntimeServerMeta, inDocker: boolean): string {
  if (inDocker) {
    return `HOST=0.0.0.0 PORT=${meta.port} docker compose up -d`;
  }
  if (meta.mode === 'dev') {
    return `npm run dev -- --host 0.0.0.0 --port ${meta.port}`;
  }
  if (process.platform === 'win32') {
    return 'npm run app:lan  (or Jotbrink-LAN.vbs)';
  }
  return `npx tsx server/serve.ts --host 0.0.0.0 --port ${meta.port}`;
}

export function createCollabControlHandler(
  options: CollabControlOptions
): CollabControlController {
  const execCommand = options.execCommand ?? defaultCollabExecCommand;
  const spawnRestartHelper = options.spawnRestartHelper ?? defaultSpawnRestartHelper;
  const spawnTunnelProcess = options.spawnTunnelProcess ?? defaultSpawnTunnelProcess;
  const detectDocker = options.detectDocker ?? defaultDetectDocker;
  const resolveBinary = options.resolveBinary ?? defaultResolveBinary;
  const restartDelayMs = options.restartDelayMs ?? 120;
  const tunnelStartTimeoutMs = options.tunnelStartTimeoutMs ?? TUNNEL_START_TIMEOUT_MS;
  const tailscaleCacheTtlMs = options.tailscaleCacheTtlMs ?? TAILSCALE_CACHE_TTL_MS;

  let restartingToLanMode: boolean | null = null;

  // Tailscale probe cache
  let tailscaleCache: { at: number; port: number; snapshot: TailscaleControlSnapshot } | null =
    null;

  // Cloudflared availability cache (only checked once unless binary state changes)
  let cloudflaredInstalledCache: boolean | null = null;

  // Managed Cloudflare Quick Tunnel state
  let tunnelChild: SpawnedTunnelProcess | null = null;
  let tunnelState: TunnelStateKind = 'idle';
  let tunnelUrl: string | null = null;
  let tunnelPid: number | null = null;
  let tunnelStartedAt: number | null = null;
  let tunnelError: string | null = null;
  let tunnelRecentLogs: string[] = [];
  let tunnelStoppingIntentional = false;
  let tunnelStartPromise: Promise<TunnelControlSnapshot> | null = null;

  const pushTunnelLog = (line: string): void => {
    const clean = stripAnsi(line).trim();
    if (!clean) return;
    const clipped =
      clean.length > MAX_LOG_LINE_LENGTH ? `${clean.slice(0, MAX_LOG_LINE_LENGTH)}…` : clean;
    tunnelRecentLogs.push(clipped);
    if (tunnelRecentLogs.length > MAX_TUNNEL_LOGS) {
      tunnelRecentLogs = tunnelRecentLogs.slice(tunnelRecentLogs.length - MAX_TUNNEL_LOGS);
    }
  };

  const getTunnelSnapshot = (includeLogs = true): TunnelControlSnapshot => {
    const installed =
      tunnelState === 'not_installed'
        ? false
        : cloudflaredInstalledCache === null
          ? true
          : cloudflaredInstalledCache;
    return {
      installed,
      state: installed ? tunnelState : 'not_installed',
      url: tunnelUrl,
      pid: tunnelPid,
      startedAt: tunnelStartedAt,
      error: tunnelError,
      recentLogs: includeLogs ? [...tunnelRecentLogs] : [],
    };
  };

  const checkCloudflaredInstalled = async (cwd: string): Promise<boolean> => {
    if (cloudflaredInstalledCache !== null && tunnelState !== 'not_installed') {
      return cloudflaredInstalledCache;
    }
    const bin = resolveBinary('cloudflared');
    const res = await execCommand(bin, ['--version'], { cwd, timeoutMs: 4_000 });
    const installed = res.exitCode === 0 || !isCommandNotFoundResult(res);
    cloudflaredInstalledCache = installed;
    if (!installed && tunnelState === 'idle') {
      tunnelState = 'not_installed';
    } else if (installed && tunnelState === 'not_installed') {
      tunnelState = 'idle';
    }
    return installed;
  };

  const probeTailscale = async (
    meta: RuntimeServerMeta,
    forceRefresh: boolean
  ): Promise<TailscaleControlSnapshot> => {
    const now = Date.now();
    if (
      !forceRefresh &&
      tailscaleCache &&
      tailscaleCache.port === meta.port &&
      now - tailscaleCache.at < tailscaleCacheTtlMs
    ) {
      return tailscaleCache.snapshot;
    }

    const bin = resolveBinary('tailscale');
    const statusRes = await execCommand(bin, ['status', '--json'], {
      cwd: meta.projectRoot,
      timeoutMs: TAILSCALE_CMD_TIMEOUT_MS,
    });

    let snapshot: TailscaleControlSnapshot;

    if (isCommandNotFoundResult(statusRes)) {
      snapshot = {
        installed: false,
        status: 'not_installed',
        backendState: null,
        tailnetName: null,
        dnsName: null,
        ips: [],
        httpsSupported: false,
        serving: false,
        serveUrl: null,
        serveHttpsPort: null,
        port443OccupiedBy: null,
        directHttpUrls: [],
        recommendedHttpsPort: 443,
        error: null,
      };
    } else {
      // `tailscale status --json` can return JSON even on non-zero exit (e.g. Stopped / NeedsLogin)
      let parsed: Record<string, unknown> | null = null;
      try {
        if (statusRes.stdout.trim()) {
          parsed = JSON.parse(statusRes.stdout) as Record<string, unknown>;
        }
      } catch {
        parsed = null;
      }

      if (!parsed) {
        const errMsg = stripAnsi(statusRes.stderr || statusRes.stdout || '').trim();
        snapshot = {
          installed: true,
          status:
            errMsg.toLowerCase().includes('not logged in') ||
            errMsg.toLowerCase().includes('logged out')
              ? 'not_logged_in'
              : 'error',
          backendState: null,
          tailnetName: null,
          dnsName: null,
          ips: [],
          httpsSupported: false,
          serving: false,
          serveUrl: null,
          serveHttpsPort: null,
          port443OccupiedBy: null,
          directHttpUrls: [],
          recommendedHttpsPort: 443,
          error: errMsg || 'Failed to read Tailscale status',
        };
      } else {
        const backendState =
          typeof parsed.BackendState === 'string' ? parsed.BackendState : null;
        const selfObj =
          parsed.Self && typeof parsed.Self === 'object'
            ? (parsed.Self as Record<string, unknown>)
            : null;
        const rawDns = typeof selfObj?.DNSName === 'string' ? selfObj.DNSName : '';
        const dnsName = rawDns ? rawDns.replace(/\.$/, '') : null;

        const rawIps = Array.isArray(parsed.TailscaleIPs) ? parsed.TailscaleIPs : [];
        const ipv4s = rawIps.filter(
          (ip): ip is string => typeof ip === 'string' && /^\d+\.\d+\.\d+\.\d+$/.test(ip)
        );
        const directHttpUrls = ipv4s.map((ip) => `http://${ip}:${meta.port}/`);

        const certDomains = Array.isArray(parsed.CertDomains)
          ? parsed.CertDomains.filter((d): d is string => typeof d === 'string')
          : [];
        const httpsSupported = Boolean(dnsName && certDomains.length > 0);

        const tailnetObj =
          parsed.CurrentTailnet && typeof parsed.CurrentTailnet === 'object'
            ? (parsed.CurrentTailnet as Record<string, unknown>)
            : null;
        const tailnetName =
          typeof tailnetObj?.Name === 'string' && tailnetObj.Name.trim()
            ? tailnetObj.Name.trim()
            : null;

        if (
          backendState === 'NoState' ||
          backendState === 'NeedsLogin' ||
          backendState === 'NeedsMachineAuth'
        ) {
          snapshot = {
            installed: true,
            status: 'not_logged_in',
            backendState,
            tailnetName,
            dnsName,
            ips: ipv4s,
            httpsSupported,
            serving: false,
            serveUrl: null,
            serveHttpsPort: null,
            port443OccupiedBy: null,
            directHttpUrls,
            recommendedHttpsPort: 443,
            error: null,
          };
        } else if (backendState !== 'Running') {
          snapshot = {
            installed: true,
            status: 'stopped',
            backendState,
            tailnetName,
            dnsName,
            ips: ipv4s,
            httpsSupported,
            serving: false,
            serveUrl: null,
            serveHttpsPort: null,
            port443OccupiedBy: null,
            directHttpUrls,
            recommendedHttpsPort: 443,
            error: null,
          };
        } else {
          // Running: inspect serve status
          const serveRes = await execCommand(bin, ['serve', 'status', '--json'], {
            cwd: meta.projectRoot,
            timeoutMs: TAILSCALE_CMD_TIMEOUT_MS,
          });
          let serveRaw: unknown = null;
          try {
            if (statusRes.exitCode === 0 && serveRes.exitCode === 0 && serveRes.stdout.trim()) {
              serveRaw = JSON.parse(serveRes.stdout);
            }
          } catch {
            serveRaw = null;
          }
          // Failed probes provide neither a trusted origin nor evidence that a port is free.
          const known = serveRaw !== null && typeof serveRaw === 'object' && !Array.isArray(serveRaw);
          const serveInfo = parseTailscaleServeConfig(known ? serveRaw : null, meta.port, dnsName);
          snapshot = {
            installed: true,
            status: !known ? 'error' : serveInfo.serving ? 'serving' : 'connected',
            backendState,
            tailnetName,
            dnsName,
            ips: ipv4s,
            httpsSupported,
            serving: serveInfo.serving,
            serveUrl: serveInfo.serveUrl,
            serveHttpsPort: serveInfo.serveHttpsPort,
            port443OccupiedBy: serveInfo.port443OccupiedBy,
            directHttpUrls,
            recommendedHttpsPort: serveInfo.recommendedHttpsPort,
            error: known ? null : 'Could not verify the Tailscale Serve configuration.',
          };
        }
      }
    }

    tailscaleCache = { at: Date.now(), port: meta.port, snapshot };
    return snapshot;
  };

  // External origins come from server configuration or the running local
  // tunnel, never from the request headers. Each controller owns its state.
  const configuredOrigins = (process.env.JOTBRINK_TRUSTED_PROXY_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  const getTrustedProxyOrigins = async (req: IncomingMessage): Promise<readonly string[]> => {
    const origin = req.headers?.origin;
    if (!origin || !isLoopbackRemoteAddress(req.socket?.remoteAddress) || isDirectLoopbackRequest(req)) {
      return [];
    }
    const origins = [...configuredOrigins];
    if (tunnelState === 'running' && tunnelChild && tunnelUrl) origins.push(tunnelUrl);

    // A ts.net name only selects the cached lookup. Trust the exact Serve
    // URL mapped to this server's port, including on the first request.
    if (/^https:\/\/[a-z0-9.-]+\.ts\.net(?::\d+)?$/i.test(origin)) {
      const snapshot = await probeTailscale(options.getMeta(), false);
      if (snapshot.serving && snapshot.serveUrl) origins.push(snapshot.serveUrl);
    }
    return origins;
  };

  const stopTunnelProcess = async (): Promise<TunnelControlSnapshot> => {
    const child = tunnelChild;
    if (!child) {
      if (tunnelState !== 'not_installed') {
        tunnelState = 'idle';
      }
      tunnelUrl = null;
      tunnelPid = null;
      tunnelStartedAt = null;
      tunnelError = null;
      return getTunnelSnapshot();
    }

    tunnelStoppingIntentional = true;
    tunnelState = 'stopping';

    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(killTimer);
        clearTimeout(doneTimer);
        resolve();
      };

      child.once('exit', finish);
      child.once('close', finish);

      try {
        child.kill('SIGTERM');
      } catch {
        // Ignore if already exited
      }

      const killTimer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // Ignore
        }
      }, 1_400);
      killTimer.unref?.();

      const doneTimer = setTimeout(finish, TUNNEL_STOP_TIMEOUT_MS);
      doneTimer.unref?.();
    });

    tunnelChild = null;
    tunnelUrl = null;
    tunnelPid = null;
    tunnelStartedAt = null;
    tunnelError = null;
    tunnelState = cloudflaredInstalledCache === false ? 'not_installed' : 'idle';
    tunnelStoppingIntentional = false;
    return getTunnelSnapshot();
  };

  const startTunnelProcess = async (meta: RuntimeServerMeta): Promise<TunnelControlSnapshot> => {
    if (tunnelState === 'running' && tunnelChild && tunnelUrl) {
      return getTunnelSnapshot();
    }
    if (tunnelStartPromise) {
      return tunnelStartPromise;
    }

    tunnelStartPromise = (async () => {
      const installed = await checkCloudflaredInstalled(meta.projectRoot);
      if (!installed) {
        tunnelState = 'not_installed';
        tunnelError = 'cloudflared CLI not found on this machine';
        return getTunnelSnapshot();
      }

      if (tunnelChild) {
        await stopTunnelProcess();
      }

      tunnelStoppingIntentional = false;
      tunnelState = 'starting';
      tunnelUrl = null;
      tunnelError = null;
      tunnelRecentLogs = [];
      tunnelStartedAt = Date.now();

      const bin = resolveBinary('cloudflared');
      const targetUrl = `http://127.0.0.1:${meta.port}`;
      const args = ['tunnel', '--url', targetUrl, '--no-autoupdate'];

      let child: SpawnedTunnelProcess;
      try {
        child = spawnTunnelProcess(bin, args, { cwd: meta.projectRoot });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes('enoent')) {
          cloudflaredInstalledCache = false;
          tunnelState = 'not_installed';
        } else {
          tunnelState = 'error';
        }
        tunnelError = msg;
        tunnelStartedAt = null;
        return getTunnelSnapshot();
      }

      tunnelChild = child;
      tunnelPid = typeof child.pid === 'number' ? child.pid : null;

      return await new Promise<TunnelControlSnapshot>((resolve) => {
        let settled = false;
        let stdoutBuf = '';
        let stderrBuf = '';

        const settle = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timeoutHandle);
          resolve(getTunnelSnapshot());
        };

        const handleLine = (line: string) => {
          pushTunnelLog(line);
          if (!tunnelUrl) {
            const found = extractTryCloudflareUrl(line);
            if (found) {
              tunnelUrl = found;
              tunnelState = 'running';
              tunnelError = null;
              settle();
            }
          }
        };

        const attachStream = (
          stream: NodeJS.ReadableStream | null,
          isStderr: boolean
        ) => {
          if (!stream) return;
          stream.on('data', (chunk: Buffer | string) => {
            const text = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
            if (isStderr) {
              stderrBuf += text;
              const lines = stderrBuf.split(/\r?\n/);
              stderrBuf = lines.pop() ?? '';
              for (const line of lines) handleLine(line);
            } else {
              stdoutBuf += text;
              const lines = stdoutBuf.split(/\r?\n/);
              stdoutBuf = lines.pop() ?? '';
              for (const line of lines) handleLine(line);
            }
          });
        };

        attachStream(child.stdout, false);
        attachStream(child.stderr, true);

        child.once('error', (err: NodeJS.ErrnoException) => {
          if (tunnelChild === child) {
            tunnelChild = null;
          }
          tunnelPid = null;
          tunnelStartedAt = null;
          if (err?.code === 'ENOENT') {
            cloudflaredInstalledCache = false;
            tunnelState = 'not_installed';
            tunnelError = 'cloudflared CLI not found on this machine';
          } else {
            tunnelState = 'error';
            tunnelError = err?.message || 'Failed to launch cloudflared';
          }
          settle();
        });

        child.once('exit', (code: number | null, signal: string | null) => {
          if (stdoutBuf.trim()) handleLine(stdoutBuf);
          if (stderrBuf.trim()) handleLine(stderrBuf);

          if (tunnelChild === child) {
            tunnelChild = null;
          }
          tunnelPid = null;
          if (tunnelStoppingIntentional) {
            tunnelState = 'idle';
            tunnelUrl = null;
            tunnelStartedAt = null;
            tunnelError = null;
          } else {
            tunnelState = 'error';
            tunnelUrl = null;
            tunnelStartedAt = null;
            tunnelError =
              tunnelError ||
              `cloudflared exited unexpectedly (code=${code ?? 'null'}, signal=${signal ?? 'none'})`;
          }
          settle();
        });

        const timeoutHandle = setTimeout(() => {
          if (settled) return;
          tunnelError = 'Timed out waiting for Cloudflare Quick Tunnel URL';
          tunnelState = 'error';
          tunnelStoppingIntentional = false;
          try {
            child.kill('SIGTERM');
          } catch {
            // Ignore
          }
          if (tunnelChild === child) {
            tunnelChild = null;
          }
          tunnelPid = null;
          tunnelStartedAt = null;
          settle();
        }, tunnelStartTimeoutMs);
        timeoutHandle.unref?.();
      });
    })();

    try {
      return await tunnelStartPromise;
    } finally {
      tunnelStartPromise = null;
    }
  };

  // Last-resort synchronous cleanup on abrupt process exit so no orphan cloudflared remains
  const onProcessExit = () => {
    if (tunnelChild) {
      try {
        tunnelChild.kill();
      } catch {
        // Ignore
      }
      tunnelChild = null;
    }
  };
  process.once('exit', onProcessExit);

  const dispose = async (): Promise<void> => {
    process.off('exit', onProcessExit);
    await stopTunnelProcess();
  };

  const buildRuntimeSnapshot = (
    meta: RuntimeServerMeta,
    isLoopback: boolean
  ): CollabRuntimeSnapshot => {
    const inDocker = detectDocker();
    let cannotSwitchReason: CannotSwitchLanReason = null;
    if (!isLoopback) {
      cannotSwitchReason = 'loopback_only';
    } else if (inDocker) {
      cannotSwitchReason = 'docker';
    } else if (meta.mode !== 'standalone') {
      cannotSwitchReason = 'dev_mode';
    } else if (!options.onShutdown) {
      cannotSwitchReason = 'no_shutdown_hook';
    }

    return {
      mode: meta.mode,
      pid: meta.pid,
      startedAt: meta.startedAt,
      host: meta.host,
      port: meta.port,
      lanMode: meta.lanMode,
      canSwitchLanMode: cannotSwitchReason === null,
      cannotSwitchReason,
      lanStartCommand: buildLanStartCommand(meta, inDocker),
      restartingToLanMode,
    };
  };

  const enforceLoopbackPost = (req: IncomingMessage, res: ServerResponse): boolean => {
    if (!isDirectLoopbackRequest(req)) {
      sendJson(res, 403, {
        ok: false,
        code: 'LOOPBACK_ONLY',
        error: 'Collaboration host controls are only allowed from localhost (127.0.0.1 / ::1)',
      });
      return false;
    }
    if (!isAllowedLoopbackRequestOrigin(req)) {
      sendJson(res, 403, {
        ok: false,
        code: 'INVALID_ORIGIN',
        error: 'Cross-origin requests are not allowed for host collaboration controls',
      });
      return false;
    }
    return true;
  };

  const handleHttp = async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const parsedUrl = new URL(req.url ?? '/', 'http://localhost');
    const pathname = parsedUrl.pathname;

    if (!pathname.startsWith('/api/collab/')) {
      return false;
    }

    const meta = options.getMeta();
    const isLoopback = isDirectLoopbackRequest(req);

    // GET /api/collab/network — enriched, 100% backward-compatible
    if (pathname === '/api/collab/network' && req.method === 'GET') {
      const trustedProxyOrigins = await getTrustedProxyOrigins(req);
      if (!isAllowedRequestOrigin(req, { kind: 'read', trustedProxyOrigins })) {
        sendJson(res, 403, {
          ok: false,
          code: 'INVALID_ORIGIN',
          error: 'Cross-origin collaboration network probe rejected',
        });
        return true;
      }
      const forceRefresh =
        parsedUrl.searchParams.get('refresh') === '1' ||
        parsedUrl.searchParams.get('force') === '1';

      const baseInfo = getCollabNetworkInfo(
        req.headers.host || `${meta.lanMode ? '127.0.0.1' : meta.host}:${meta.port}`
      );
      // Ensure localUrl / cloudflaredCommand reflect actual server port if Host header omitted port
      const normalizedPort = String(meta.port);
      const baseWithPort = {
        ...baseInfo,
        port: baseInfo.port || normalizedPort,
        localUrl: `http://127.0.0.1:${meta.port}/`,
        cloudflaredCommand: `cloudflared tunnel --url http://127.0.0.1:${meta.port}`,
      };

      const [tailscaleRaw] = await Promise.all([
        probeTailscale(meta, forceRefresh),
        checkCloudflaredInstalled(meta.projectRoot),
      ]);

      // Mask host-internal details for non-loopback callers
      const tailscale: TailscaleControlSnapshot = isLoopback
        ? tailscaleRaw
        : {
            ...tailscaleRaw,
            port443OccupiedBy: null,
          };

      const payload: CollabNetworkControlResponse = {
        ...baseWithPort,
        canControl: isLoopback,
        runtime: buildRuntimeSnapshot(meta, isLoopback),
        tailscale,
        tunnel: getTunnelSnapshot(isLoopback),
      };

      sendJson(res, 200, payload);
      return true;
    }

    // POST /api/collab/lan-mode — toggle 0.0.0.0 <-> 127.0.0.1 with smooth detached restart
    if (pathname === '/api/collab/lan-mode' && req.method === 'POST') {
      if (!enforceLoopbackPost(req, res)) return true;

      let body: Record<string, unknown>;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, 400, {
          ok: false,
          code: 'INVALID_BODY',
          error: err instanceof Error ? err.message : 'Invalid request body',
        });
        return true;
      }

      if (typeof body.enabled !== 'boolean') {
        sendJson(res, 400, {
          ok: false,
          code: 'INVALID_PARAMS',
          error: 'Missing boolean field "enabled"',
        });
        return true;
      }

      const enabled = body.enabled;
      const runtimeSnap = buildRuntimeSnapshot(meta, true);

      if (meta.lanMode === enabled) {
        sendJson(res, 200, {
          ok: true,
          changed: false,
          restarting: false,
          lanMode: meta.lanMode,
          host: meta.host,
          port: meta.port,
          pid: meta.pid,
          startedAt: meta.startedAt,
        });
        return true;
      }

      if (!runtimeSnap.canSwitchLanMode) {
        sendJson(res, 409, {
          ok: false,
          code: 'CANNOT_SWITCH_LAN_MODE',
          reason: runtimeSnap.cannotSwitchReason,
          lanStartCommand: runtimeSnap.lanStartCommand,
          error: `Cannot switch LAN mode automatically (${runtimeSnap.cannotSwitchReason})`,
        });
        return true;
      }

      if (restartingToLanMode !== null) {
        sendJson(res, 409, {
          ok: false,
          code: 'RESTART_IN_PROGRESS',
          restartingToLanMode,
          error: 'A server restart is already in progress',
        });
        return true;
      }

      const targetHost = enabled ? '0.0.0.0' : '127.0.0.1';
      restartingToLanMode = enabled;

      try {
        spawnRestartHelper({
          oldPid: meta.pid,
          host: targetHost,
          port: meta.port,
          logPath: meta.logPath,
          projectRoot: meta.projectRoot,
        });
      } catch (err) {
        restartingToLanMode = null;
        sendJson(res, 500, {
          ok: false,
          code: 'RESTART_SPAWN_FAILED',
          error: err instanceof Error ? err.message : 'Failed to spawn restart helper',
        });
        return true;
      }

      sendJson(res, 202, {
        ok: true,
        changed: true,
        restarting: true,
        lanMode: enabled,
        targetHost,
        port: meta.port,
        oldPid: meta.pid,
        oldStartedAt: meta.startedAt,
      });

      setTimeout(() => {
        void Promise.resolve(options.onShutdown?.()).catch(() => {
          process.exit(0);
        });
      }, restartDelayMs);

      return true;
    }

    // POST /api/collab/tailscale-serve — one-click start/stop Tailscale HTTPS Serve
    if (pathname === '/api/collab/tailscale-serve' && req.method === 'POST') {
      if (!enforceLoopbackPost(req, res)) return true;

      let body: Record<string, unknown>;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, 400, {
          ok: false,
          code: 'INVALID_BODY',
          error: err instanceof Error ? err.message : 'Invalid request body',
        });
        return true;
      }

      const action = body.action;
      if (action !== 'start' && action !== 'stop') {
        sendJson(res, 400, {
          ok: false,
          code: 'INVALID_ACTION',
          error: 'Field "action" must be "start" or "stop"',
        });
        return true;
      }

      const current = await probeTailscale(meta, true);
      if (!current.installed) {
        sendJson(res, 400, {
          ok: false,
          code: 'TAILSCALE_NOT_INSTALLED',
          tailscale: current,
          error: 'Tailscale CLI is not installed on this machine',
        });
        return true;
      }

      if (current.status === 'error') {
        sendJson(res, 503, {
          ok: false,
          code: 'TAILSCALE_STATUS_UNAVAILABLE',
          tailscale: current,
          error: 'Could not verify the Tailscale Serve configuration.',
        });
        return true;
      }

      if (current.backendState !== 'Running') {
        sendJson(res, 409, {
          ok: false,
          code: 'TAILSCALE_NOT_CONNECTED',
          tailscale: current,
          error: `Tailscale is not connected (state: ${current.backendState ?? current.status})`,
        });
        return true;
      }

      const bin = resolveBinary('tailscale');

      if (action === 'start') {
        if (current.serving) {
          sendJson(res, 200, { ok: true, changed: false, tailscale: current });
          return true;
        }

        const requestedPort =
          typeof body.httpsPort === 'number' &&
          Number.isInteger(body.httpsPort) &&
          body.httpsPort > 0 &&
          body.httpsPort <= 65535
            ? body.httpsPort
            : current.recommendedHttpsPort;

        const args = [
          'serve',
          '--bg',
          '--yes',
          `--https=${requestedPort}`,
          `http://127.0.0.1:${meta.port}`,
        ];
        const cmdRes = await execCommand(bin, args, {
          cwd: meta.projectRoot,
          timeoutMs: TAILSCALE_SERVE_TIMEOUT_MS,
        });

        const updated = await probeTailscale(meta, true);
        if (updated.status === 'error' || (cmdRes.exitCode !== 0 && !updated.serving)) {
          const detail = stripAnsi(cmdRes.stderr || cmdRes.stdout || '').trim();
          sendJson(res, 500, {
            ok: false,
            code: 'TAILSCALE_SERVE_FAILED',
            tailscale: updated,
            error: detail || 'Failed to enable Tailscale Serve',
          });
          return true;
        }

        sendJson(res, 200, {
          ok: true,
          changed: true,
          httpsPort: updated.serveHttpsPort ?? requestedPort,
          tailscale: updated,
        });
        return true;
      }

      // action === 'stop'
      if (!current.serving || !current.serveHttpsPort) {
        sendJson(res, 200, { ok: true, changed: false, tailscale: current });
        return true;
      }

      // Remove ONLY Jotbrink's specific HTTPS port — never run `tailscale serve reset`
      // so any other user service (e.g. port 443) remains completely untouched.
      const stopArgs = ['serve', `--https=${current.serveHttpsPort}`, 'off'];
      const stopRes = await execCommand(bin, stopArgs, {
        cwd: meta.projectRoot,
        timeoutMs: TAILSCALE_SERVE_TIMEOUT_MS,
      });

      const updated = await probeTailscale(meta, true);
      if (updated.status === 'error' || (stopRes.exitCode !== 0 && updated.serving)) {
        const detail = stripAnsi(stopRes.stderr || stopRes.stdout || '').trim();
        sendJson(res, 500, {
          ok: false,
          code: 'TAILSCALE_SERVE_STOP_FAILED',
          tailscale: updated,
          error: detail || 'Failed to stop Tailscale Serve',
        });
        return true;
      }

      sendJson(res, 200, { ok: true, changed: true, tailscale: updated });
      return true;
    }

    // POST /api/collab/tunnel — managed Cloudflare Quick Tunnel start/stop
    if (pathname === '/api/collab/tunnel' && req.method === 'POST') {
      if (!enforceLoopbackPost(req, res)) return true;

      let body: Record<string, unknown>;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, 400, {
          ok: false,
          code: 'INVALID_BODY',
          error: err instanceof Error ? err.message : 'Invalid request body',
        });
        return true;
      }

      const action = body.action;
      if (action !== 'start' && action !== 'stop') {
        sendJson(res, 400, {
          ok: false,
          code: 'INVALID_ACTION',
          error: 'Field "action" must be "start" or "stop"',
        });
        return true;
      }

      if (action === 'start') {
        const snap = await startTunnelProcess(meta);
        if (snap.state === 'not_installed') {
          sendJson(res, 400, {
            ok: false,
            code: 'CLOUDFLARED_NOT_INSTALLED',
            tunnel: snap,
            error: snap.error || 'cloudflared is not installed',
          });
          return true;
        }
        if (snap.state !== 'running' || !snap.url) {
          sendJson(res, 502, {
            ok: false,
            code: 'TUNNEL_START_FAILED',
            tunnel: snap,
            error: snap.error || 'Failed to start Cloudflare Quick Tunnel',
          });
          return true;
        }
        sendJson(res, 200, { ok: true, tunnel: snap });
        return true;
      }

      // action === 'stop'
      const snap = await stopTunnelProcess();
      sendJson(res, 200, { ok: true, tunnel: snap });
      return true;
    }

    sendJson(res, 404, { ok: false, error: 'Collab route not found' });
    return true;
  };

  return {
    handleHttp,
    dispose,
    getTunnelSnapshot,
    getTrustedProxyOrigins,
  };
}
