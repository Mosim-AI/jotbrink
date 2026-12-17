import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  AGENT_CLI_REGISTRY,
  type CliDetectInfo,
  type DiscoveredCliAgent,
} from '../src/core/agentRegistry.ts';
import type { AgentProfile } from '../src/core/types.ts';
import { resolveDataBaseDir } from './dataPaths.ts';
import { isLoopbackRemoteAddress } from './runtimeControlHandler.ts';
import { isLoopbackOriginHeader } from './updateHandler.ts';

const execFileAsync = promisify(execFile);

const UNSAFE_CMD_PATTERN = /[;&|`$<>!]/;
const ANSI_PATTERN = /\u001b\[[0-9;]*[A-Za-z]/g;

export function stripAnsi(text: string): string {
  return text.replace(ANSI_PATTERN, '').trim();
}

/**
 * Extract a clean Markdown tree list from raw Agent output (automatically stripping ```markdown ... ``` fences).
 */
export function extractMarkdownFromAgentOutput(raw: string): string {
  const cleaned = stripAnsi(raw);
  const fenced = cleaned.match(/```(?:markdown|md)?\s*\r?\n([\s\S]*?)```/i);
  if (fenced?.[1]?.trim()) {
    return fenced[1].trim();
  }
  return cleaned;
}

/**
 * Collect common local CLI installation directories (returning only existing, deduplicated folders).
 */
export function getCommonCliSearchDirs(extraDirs: string[] = []): string[] {
  const home = os.homedir();
  const candidates: string[] = [...extraDirs];

  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');

    candidates.push(
      path.join(home, '.local', 'bin'),
      path.join(appData, 'npm'),
      path.join(localAppData, 'hermes', 'bin'),
      path.join(home, '.cargo', 'bin'),
      path.join(home, 'scoop', 'shims'),
      path.join(home, '.bun', 'bin'),
      path.join(home, '.deno', 'bin'),
      path.join(home, '.opencode', 'bin'),
      path.join(home, '.codex', 'bin'),
      path.join(home, '.pyenv', 'pyenv-win', 'shims'),
      path.join(localAppData, 'Microsoft', 'WinGet', 'Links'),
      path.join(localAppData, 'Programs'),
      path.join(localAppData, 'Programs', '@opencode-aidesktop'),
      path.join(localAppData, 'Programs', 'DeepSeek Harness', 'resources', 'runtime', 'cli', 'bin')
    );

    // Scan Python Scripts folders (e.g. Python312/Scripts, Python314/Scripts)
    for (const pyRoot of [
      path.join(localAppData, 'Programs', 'Python'),
      path.join(appData, 'Python'),
    ]) {
      try {
        if (fs.existsSync(pyRoot)) {
          for (const entry of fs.readdirSync(pyRoot, { withFileTypes: true })) {
            if (entry.isDirectory()) {
              candidates.push(path.join(pyRoot, entry.name, 'Scripts'));
            }
          }
        }
      } catch {
        // ignore unreadable directories
      }
    }
  } else {
    candidates.push(
      path.join(home, '.local', 'bin'),
      path.join(home, '.npm-global', 'bin'),
      path.join(home, '.cargo', 'bin'),
      path.join(home, '.bun', 'bin'),
      path.join(home, '.opencode', 'bin'),
      '/usr/local/bin',
      '/opt/homebrew/bin'
    );
  }

  const seen = new Set<string>();
  const existing: string[] = [];
  for (const dir of candidates) {
    const normalized = path.resolve(dir);
    const key = process.platform === 'win32' ? normalized.toLowerCase() : normalized;
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      if (fs.existsSync(normalized) && fs.statSync(normalized).isDirectory()) {
        existing.push(normalized);
      }
    } catch {
      // ignore
    }
  }
  return existing;
}

function findInDirectory(dir: string, commandName: string): string | null {
  const isWin = process.platform === 'win32';
  const hasExt = /\.(exe|cmd|bat|ps1|sh)$/i.test(commandName);
  const candidateNames = isWin
    ? hasExt
      ? [commandName]
      : [
          `${commandName}.exe`,
          `${commandName}.cmd`,
          `${commandName}.bat`,
          `${commandName}.ps1`,
        ]
    : [commandName];

  for (const name of candidateNames) {
    const full = path.join(dir, name);
    try {
      if (fs.existsSync(full) && fs.statSync(full).isFile()) {
        return full;
      }
    } catch {
      // ignore
    }
  }
  return null;
}

export async function resolveExecutableDetailed(
  command: string,
  extraSearchDirs: string[] = []
): Promise<{ path: string; source: 'direct' | 'path' | 'common-dir' } | null> {
  const trimmed = command.trim().replace(/^["']|["']$/g, '');
  if (!trimmed || UNSAFE_CMD_PATTERN.test(trimmed)) return null;

  // 1. Direct file path (e.g. C:\Users\<username>\.local\bin\claude.exe)
  const looksLikePath =
    trimmed.includes('\\') || trimmed.includes('/') || path.isAbsolute(trimmed);
  if (looksLikePath) {
    try {
      if (fs.existsSync(trimmed) && fs.statSync(trimmed).isFile()) {
        return { path: path.resolve(trimmed), source: 'direct' };
      }
    } catch {
      // fall through
    }
    return null;
  }

  const isWin = process.platform === 'win32';
  const lookupBin = isWin ? 'where.exe' : 'which';

  // 2. Lookup on system PATH
  try {
    const { stdout } = await execFileAsync(lookupBin, [trimmed], {
      timeout: 3000,
      windowsHide: true,
    });
    const lines = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length > 0) {
      const preferred = isWin
        ? lines.find((l) => /\.(exe|cmd|bat)$/i.test(l)) ??
          lines.find((l) => /\.ps1$/i.test(l)) ??
          lines[0]
        : lines[0];
      return { path: preferred, source: 'path' };
    }
  } catch {
    // fall through to common directories
  }

  // 3. Scan common CLI install directories
  const searchDirs = getCommonCliSearchDirs(extraSearchDirs);
  for (const dir of searchDirs) {
    const found = findInDirectory(dir, trimmed);
    if (found) {
      return { path: found, source: 'common-dir' };
    }
  }

  return null;
}

export async function resolveExecutablePath(
  command: string,
  extraSearchDirs: string[] = []
): Promise<string | null> {
  const detailed = await resolveExecutableDetailed(command, extraSearchDirs);
  return detailed?.path ?? null;
}

function quoteCmdArg(arg: string): string {
  if (!arg) return '""';
  if (!/[\s"&|<>^()]/.test(arg)) return arg;
  return `"${arg.replace(/"/g, '\\"')}"`;
}

function buildSpawnCommand(
  resolved: string,
  args: string[]
): { bin: string; args: string[]; windowsVerbatimArguments?: boolean } {
  if (process.platform === 'win32' && /\.ps1$/i.test(resolved)) {
    return {
      bin: 'pwsh',
      args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', resolved, ...args],
    };
  }
  if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(resolved)) {
    const cmdLine = [quoteCmdArg(resolved), ...args.map(quoteCmdArg)].join(' ');
    return {
      bin: 'cmd.exe',
      args: ['/d', '/s', '/c', `"${cmdLine}"`],
      windowsVerbatimArguments: true,
    };
  }
  return { bin: resolved, args };
}

function runShortCommand(
  resolved: string,
  args: string[],
  timeoutMs = 3000
): Promise<{ stdout: string; stderr: string; code: number | null }> {
  const { bin, args: spawnArgs, windowsVerbatimArguments } = buildSpawnCommand(resolved, args);
  return new Promise((resolve) => {
    let finished = false;
    const outChunks: Buffer[] = [];
    const errChunks: Buffer[] = [];

    let child;
    try {
      child = spawn(bin, spawnArgs, {
        shell: false,
        windowsHide: true,
        ...(windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {}),
        env: { ...process.env, NO_COLOR: '1' },
      });
    } catch {
      resolve({ stdout: '', stderr: '', code: -1 });
      return;
    }

    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      try {
        child.kill();
      } catch {
        // ignore
      }
      resolve({
        stdout: Buffer.concat(outChunks).toString('utf-8'),
        stderr: Buffer.concat(errChunks).toString('utf-8'),
        code: null,
      });
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => outChunks.push(chunk));
    child.stderr?.on('data', (chunk: Buffer) => errChunks.push(chunk));
    child.stdin?.end();

    child.on('error', () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve({ stdout: '', stderr: '', code: -1 });
    });

    child.on('close', (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve({
        stdout: Buffer.concat(outChunks).toString('utf-8'),
        stderr: Buffer.concat(errChunks).toString('utf-8'),
        code,
      });
    });
  });
}

export async function probeCliVersion(
  resolvedPath: string,
  versionArgs: string[] = ['--version']
): Promise<string | null> {
  const { stdout, stderr } = await runShortCommand(resolvedPath, versionArgs, 2800);
  const combined = stripAnsi(stdout || stderr);
  if (!combined) return null;
  const firstLine = combined
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 0 && !/^warning:/i.test(l));
  if (!firstLine) return null;
  return firstLine.length > 48 ? `${firstLine.slice(0, 45)}…` : firstLine;
}

export async function probeCliHelp(command: string): Promise<{
  resolvedPath: string;
  helpText: string;
}> {
  const detailed = await resolveExecutableDetailed(command);
  if (!detailed) {
    throw new Error(
      `Local executable "${command}" not found (本機找不到執行檔). Please verify it is installed or provide the full path.`
    );
  }

  let result = await runShortCommand(detailed.path, ['--help'], 5000);
  let text = stripAnsi(result.stdout || result.stderr);
  if (!text) {
    result = await runShortCommand(detailed.path, ['-h'], 4000);
    text = stripAnsi(result.stdout || result.stderr);
  }
  if (!text) {
    throw new Error(
      `Command "${detailed.path}" returned no --help output (for desktop GUI apps, use MCP or GUI Handoff instead)`
    );
  }

  return {
    resolvedPath: detailed.path,
    helpText: text.length > 3500 ? `${text.slice(0, 3500)}\n…(output truncated)` : text,
  };
}

/**
 * Deep-scan locally installed mainstream AI Agent CLIs (PATH + Windows/Unix common directories + version verification).
 */
export async function discoverLocalAgentClis(
  extraCommands: string[] = [],
  extraSearchDirs: string[] = []
): Promise<{
  discovered: DiscoveredCliAgent[];
  commands: Record<string, CliDetectInfo>;
  scannedDirs: string[];
}> {
  const scannedDirs = getCommonCliSearchDirs(extraSearchDirs);
  const commands: Record<string, CliDetectInfo> = {};
  const discovered: DiscoveredCliAgent[] = [];

  await Promise.all(
    AGENT_CLI_REGISTRY.map(async (entry) => {
      for (const candidate of entry.candidateCommands) {
        const found = await resolveExecutableDetailed(candidate, extraSearchDirs);
        if (found) {
          const version = await probeCliVersion(found.path, entry.versionArgs);
          const info: CliDetectInfo = {
            available: true,
            path: found.path,
            version,
            source: found.source,
          };
          commands[entry.command] = info;
          commands[candidate] = info;
          commands[found.path] = info;
          discovered.push({
            profileId: entry.profileId,
            name: entry.name,
            command: entry.command,
            resolvedPath: found.path,
            source: found.source,
            version,
            args: [...entry.args],
            passPromptViaStdin: entry.passPromptViaStdin,
            description: entry.description,
            recommendedChannel: entry.recommendedChannel,
          });
          return;
        }
      }
      commands[entry.command] = { available: false, path: null, version: null, source: null };
    })
  );

  // Also resolve any custom commands passed in by existing user profiles
  const customOnly = Array.from(
    new Set(extraCommands.map((c) => c.trim()).filter((c) => c && !commands[c]))
  ).slice(0, 20);

  await Promise.all(
    customOnly.map(async (cmd) => {
      const found = await resolveExecutableDetailed(cmd, extraSearchDirs);
      if (found) {
        const version = await probeCliVersion(found.path);
        commands[cmd] = {
          available: true,
          path: found.path,
          version,
          source: found.source,
        };
      } else {
        commands[cmd] = { available: false, path: null, version: null, source: null };
      }
    })
  );

  // Preserve registry ordering for discovered items
  const orderMap = new Map(AGENT_CLI_REGISTRY.map((e, i) => [e.profileId, i]));
  discovered.sort((a, b) => (orderMap.get(a.profileId) ?? 99) - (orderMap.get(b.profileId) ?? 99));

  return { discovered, commands, scannedDirs };
}

export async function runCliAgent(
  profile: AgentProfile,
  fullPrompt: string,
  timeoutMs = 90_000
): Promise<{ output: string; stderr: string; durationMs: number }> {
  const rawCmd = (profile.command ?? '').trim().replace(/^["']|["']$/g, '');
  if (!rawCmd || UNSAFE_CMD_PATTERN.test(rawCmd)) {
    throw new Error('CLI command name is invalid or empty; please check your Agent profile settings');
  }

  const resolved = (await resolveExecutablePath(rawCmd)) ?? rawCmd;
  const rawArgs = Array.isArray(profile.args) ? profile.args : [];
  let hasPlaceholder = false;
  const finalArgs = rawArgs.map((arg) => {
    if (arg.includes('{{prompt}}')) {
      hasPlaceholder = true;
      return arg.replaceAll('{{prompt}}', fullPrompt);
    }
    return arg;
  });

  const useStdin = Boolean(profile.passPromptViaStdin) || !hasPlaceholder;
  const startedAt = Date.now();
  const { bin: spawnBin, args: spawnArgs, windowsVerbatimArguments } = buildSpawnCommand(
    resolved,
    finalArgs
  );

  return new Promise((resolve, reject) => {
    const child = spawn(spawnBin, spawnArgs, {
      shell: false,
      windowsHide: true,
      ...(windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {}),
      env: { ...process.env, NO_COLOR: '1' },
    });

    const outChunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    let finished = false;

    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      child.kill();
      reject(new Error(`Agent execution timed out (exceeded ${Math.round(timeoutMs / 1000)}s)`));
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => outChunks.push(chunk));
    child.stderr?.on('data', (chunk: Buffer) => errChunks.push(chunk));

    child.on('error', (err) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      reject(
        new Error(
          `Failed to launch local command "${rawCmd}": ${err.message} (click "Deep Scan & Auto-Fill" or provide the full path)`
        )
      );
    });

    child.on('close', (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      const stdout = Buffer.concat(outChunks).toString('utf-8');
      const stderr = Buffer.concat(errChunks).toString('utf-8');
      const durationMs = Date.now() - startedAt;

      if (code !== 0 && !stdout.trim()) {
        reject(
          new Error(
            `Agent "${profile.name}" exited with code ${code}${stderr.trim() ? `: ${stripAnsi(stderr).slice(0, 300)}` : ''}`
          )
        );
        return;
      }

      resolve({
        output: extractMarkdownFromAgentOutput(stdout || stderr),
        stderr: stripAnsi(stderr),
        durationMs,
      });
    });

    if (useStdin && child.stdin) {
      child.stdin.write(fullPrompt, 'utf-8');
      child.stdin.end();
    } else {
      child.stdin?.end();
    }
  });
}

export async function runHttpOpenAiAgent(
  profile: AgentProfile,
  systemPrompt: string,
  userPrompt: string,
  timeoutMs = 60_000,
  imageDataUrl?: string
): Promise<{ output: string; durationMs: number }> {
  const baseUrl = (profile.baseUrl ?? '').trim().replace(/\/+$/, '');
  const model = (profile.model ?? '').trim();
  if (!baseUrl || !/^https?:\/\//i.test(baseUrl)) {
    throw new Error('Please enter a valid API Base URL (http:// or https://)');
  }
  if (!model) {
    throw new Error('Please enter a Model or Endpoint ID');
  }

  const endpoint = baseUrl.endsWith('/chat/completions')
    ? baseUrl
    : `${baseUrl}/chat/completions`;

  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (profile.apiKey?.trim()) {
      headers.Authorization = `Bearer ${profile.apiKey.trim()}`;
    }

    const userMessageContent =
      imageDataUrl && imageDataUrl.startsWith('data:image/')
        ? [
            { type: 'text', text: userPrompt },
            { type: 'image_url', image_url: { url: imageDataUrl } },
          ]
        : userPrompt;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0.7,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userMessageContent },
        ],
      }),
    });

    const text = await res.text();
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${text.slice(0, 260)}`);
    }

    const data = JSON.parse(text) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content ?? '';
    if (!content.trim()) {
      throw new Error('API returned empty content; please verify your model configuration');
    }

    return {
      output: extractMarkdownFromAgentOutput(content),
      durationMs: Date.now() - startedAt,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function testAgentProfile(profile: AgentProfile): Promise<{
  ok: true;
  resolvedPath?: string;
  outputPreview: string;
  durationMs: number;
}> {
  if (profile.kind === 'cli') {
    const rawCmd = (profile.command ?? '').trim();
    if (!rawCmd) {
      throw new Error('CLI command or executable path is not set');
    }
    const detailed = await resolveExecutableDetailed(rawCmd);
    if (!detailed) {
      throw new Error(
        `Local executable "${rawCmd}" not found. Click "Deep Scan & Auto-Fill" or verify whether this tool is a desktop GUI app (use MCP reverse integration instead).`
      );
    }
    const result = await runCliAgent(
      { ...profile, command: detailed.path },
      'Reply with only the two English letters OK and nothing else.',
      30_000
    );
    return {
      ok: true,
      resolvedPath: detailed.path,
      outputPreview: result.output.slice(0, 160),
      durationMs: result.durationMs,
    };
  }

  if (profile.kind === 'http-openai') {
    const result = await runHttpOpenAiAgent(
      profile,
      'You are a connection test assistant. Reply with only OK.',
      'Reply with only OK',
      20_000
    );
    return {
      ok: true,
      outputPreview: result.output.slice(0, 160),
      durationMs: result.durationMs,
    };
  }

  throw new Error('GUI Handoff mode requires no network or CLI connection — use the "Copy Task Bundle" workflow directly.');
}

async function readBody(req: IncomingMessage, maxBytes = 1024 * 1024): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) throw new Error('Request payload too large');
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString('utf-8').trim();
  return text ? (JSON.parse(text) as Record<string, unknown>) : {};
}

export async function handleAgentBridgeHttp(
  req: IncomingMessage,
  res: ServerResponse
): Promise<boolean> {
  const reqUrl = req.url ?? '';
  if (!reqUrl.startsWith('/api/agent/')) {
    return false;
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (!isLoopbackRemoteAddress(req.socket?.remoteAddress)) {
    res.statusCode = 403;
    res.end(
      JSON.stringify({
        ok: false,
        code: 'LOOPBACK_ONLY',
        error: 'Local agent bridge is only accessible from localhost (127.0.0.1 / ::1).',
      })
    );
    return true;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD' && !isLoopbackOriginHeader(req.headers?.origin)) {
    res.statusCode = 403;
    res.end(
      JSON.stringify({
        ok: false,
        code: 'INVALID_ORIGIN',
        error: 'Cross-origin agent bridge request rejected.',
      })
    );
    return true;
  }

  try {
    // 1. Deep discovery of local CLIs (PATH + Windows/Unix common dirs + version check)
    if (reqUrl.startsWith('/api/agent/discover') && req.method === 'GET') {
      const parsed = new URL(reqUrl, 'http://localhost');
      const extraRaw = parsed.searchParams.get('commands') ?? '';
      const extraCommands = extraRaw
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);

      const discovery = await discoverLocalAgentClis(extraCommands);
      res.statusCode = 200;
      res.end(JSON.stringify(discovery));
      return true;
    }

    // 2. Quick detect of specified CLI commands (backward-compatible)
    if (reqUrl.startsWith('/api/agent/detect') && req.method === 'GET') {
      const parsed = new URL(reqUrl, 'http://localhost');
      const rawList =
        parsed.searchParams.get('commands') ??
        'claude,gemini,hermes,codex,opencode,kimi,grok,dsh';
      const commands = rawList
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean)
        .slice(0, 25);

      const results: Record<string, CliDetectInfo> = {};
      await Promise.all(
        commands.map(async (cmd) => {
          const found = await resolveExecutableDetailed(cmd);
          results[cmd] = {
            available: Boolean(found),
            path: found?.path ?? null,
            source: found?.source ?? null,
          };
        })
      );

      res.statusCode = 200;
      res.end(JSON.stringify({ commands: results }));
      return true;
    }

    // 3. Probe CLI --help text to assist configuring custom CLIs (e.g. DSH)
    if (reqUrl.startsWith('/api/agent/help') && req.method === 'POST') {
      const body = await readBody(req);
      const command = String(body.command ?? '').trim();
      if (!command) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: 'Please enter a CLI command or executable path first' }));
        return true;
      }
      const result = await probeCliHelp(command);
      res.statusCode = 200;
      res.end(JSON.stringify({ ok: true, ...result }));
      return true;
    }

    // 4. Test connection / dry-run a CLI or HTTP Agent profile
    if (reqUrl.startsWith('/api/agent/test') && req.method === 'POST') {
      const body = await readBody(req);
      const profile = body.profile as AgentProfile | undefined;
      if (!profile) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: 'Missing Agent profile to test' }));
        return true;
      }
      const result = await testAgentProfile(profile);
      res.statusCode = 200;
      res.end(JSON.stringify(result));
      return true;
    }

    // 5. Run CLI or OpenAI-compatible Agent (Phase 12: supports optional multimodal PNG snapshot!)
    if (reqUrl.startsWith('/api/agent/run') && req.method === 'POST') {
      const body = await readBody(req, 16 * 1024 * 1024);
      const profile = body.profile as AgentProfile | undefined;
      const systemPrompt = String(body.systemPrompt ?? '');
      const userPrompt = String(body.userPrompt ?? '');
      const imageDataUrl =
        typeof body.imageDataUrl === 'string' && body.imageDataUrl.startsWith('data:image/')
          ? body.imageDataUrl
          : undefined;

      if (!profile || !userPrompt.trim()) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: 'Missing Agent profile or prompt content' }));
        return true;
      }

      if (profile.kind === 'cli') {
        let savedImagePath: string | null = null;
        if (imageDataUrl && imageDataUrl.startsWith('data:image/png;base64,')) {
          try {
            const exportsDir = path.join(resolveDataBaseDir(), 'exports');
            fs.mkdirSync(exportsDir, { recursive: true });
            const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
            savedImagePath = path.join(exportsDir, `agent_canvas_${stamp}.png`);
            const b64 = imageDataUrl.slice('data:image/png;base64,'.length);
            fs.writeFileSync(savedImagePath, Buffer.from(b64, 'base64'));
          } catch {
            savedImagePath = null;
          }
        }

        const imageNote = savedImagePath
          ? `\n\n[Local Path to High-Resolution Combined Canvas + Ink Screenshot]\n${savedImagePath}\n(If you support image vision, read this image directly together with the spatial ink analysis below.)`
          : '';
        const combined = systemPrompt.trim()
          ? `${systemPrompt.trim()}\n\n---\n\n${userPrompt.trim()}${imageNote}`
          : `${userPrompt.trim()}${imageNote}`;
        const result = await runCliAgent(profile, combined);
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: true, ...result, snapshotImagePath: savedImagePath }));
        return true;
      }

      if (profile.kind === 'http-openai') {
        const result = await runHttpOpenAiAgent(
          profile,
          systemPrompt,
          userPrompt,
          90_000,
          imageDataUrl
        );
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: true, ...result }));
        return true;
      }

      res.statusCode = 400;
      res.end(JSON.stringify({ error: 'This profile uses GUI Handoff mode; use the Copy/Paste workflow in the sidebar directly' }));
      return true;
    }

    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'Not found' }));
    return true;
  } catch (err) {
    res.statusCode = 422;
    res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Agent execution failed' }));
    return true;
  }
}
