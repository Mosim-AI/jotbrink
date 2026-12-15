import { getActiveLocale, type ResolvedLocale } from '../i18n/core';
import { t, type TranslationKey } from '../i18n/messages';
import type { AgentProfile } from './types';

export interface AgentCliRegistryEntry {
  profileId: string;
  name: string;
  description: string;
  command: string;
  candidateCommands: string[];
  args: string[];
  passPromptViaStdin: boolean;
  versionArgs: string[];
  recommendedChannel: 'cli' | 'mcp' | 'gui';
  usageTip: string;
}

export interface AgentHttpPresetEntry {
  id: string;
  name: string;
  description: string;
  baseUrl: string;
  model: string;
  usageTip: string;
}

export interface DiscoveredCliAgent {
  profileId: string;
  name: string;
  command: string;
  resolvedPath: string;
  source: 'path' | 'common-dir' | 'direct';
  version: string | null;
  args: string[];
  passPromptViaStdin: boolean;
  description: string;
  recommendedChannel: 'cli' | 'mcp' | 'gui';
}

export interface CliDetectInfo {
  available: boolean;
  path: string | null;
  version?: string | null;
  source?: 'path' | 'common-dir' | 'direct' | null;
}

/**
 * 已知主流 AI Agent CLI 特徵庫（前後端共用）：
 * 每個條目都綁定驗證過的非互動單次呼叫參數與版本偵測指令。
 */
export const AGENT_CLI_REGISTRY: AgentCliRegistryEntry[] = [
  {
    profileId: 'cli-codex',
    name: 'Codex CLI',
    description: '透過本機 codex exec - 非互動模式執行，沿用本機登入額度',
    command: 'codex',
    candidateCommands: ['codex'],
    args: ['exec', '-'],
    passPromptViaStdin: true,
    versionArgs: ['--version'],
    recommendedChannel: 'cli',
    usageTip: '參數填 exec - 並勾選 stdin，適合傳遞長篇心智圖上下文。',
  },
  {
    profileId: 'cli-opencode',
    name: 'OpenCode CLI',
    description: '透過本機 opencode run 執行推理與分支展開',
    command: 'opencode',
    candidateCommands: ['opencode'],
    args: ['run', '{{prompt}}'],
    passPromptViaStdin: false,
    versionArgs: ['--version'],
    recommendedChannel: 'cli',
    usageTip: '使用 run {{prompt}} 執行非互動單次任務。',
  },
  {
    profileId: 'cli-claude',
    name: 'Claude Code CLI',
    description: '呼叫本機 claude -p 非互動模式，沿用本機登入狀態',
    command: 'claude',
    candidateCommands: ['claude'],
    args: ['-p', '{{prompt}}'],
    passPromptViaStdin: false,
    versionArgs: ['--version'],
    recommendedChannel: 'cli',
    usageTip: '使用 -p {{prompt}} 非互動單次輸出，不勾選 stdin。',
  },
  {
    profileId: 'cli-gemini',
    name: 'Gemini CLI',
    description: '呼叫本機 gemini -p 非互動模式',
    command: 'gemini',
    candidateCommands: ['gemini'],
    args: ['-p', '{{prompt}}'],
    passPromptViaStdin: false,
    versionArgs: ['--version'],
    recommendedChannel: 'cli',
    usageTip: '使用 -p {{prompt}} 單次問答，不勾選 stdin。',
  },
  {
    profileId: 'cli-hermes',
    name: 'Hermes Agent CLI',
    description: '呼叫本機 hermes chat -q 安靜非互動模式',
    command: 'hermes',
    candidateCommands: ['hermes'],
    args: ['chat', '-q', '{{prompt}}', '-Q'],
    passPromptViaStdin: false,
    versionArgs: ['--version'],
    recommendedChannel: 'cli',
    usageTip: '加上 -Q 可隱藏橫幅與動畫，輸出最乾淨的 Markdown。',
  },
  {
    profileId: 'cli-kimi',
    name: 'Kimi Code CLI',
    description: '呼叫本機 kimi -p 非互動單次輸出模式',
    command: 'kimi',
    candidateCommands: ['kimi'],
    args: ['-p', '{{prompt}}'],
    passPromptViaStdin: false,
    versionArgs: ['--version'],
    recommendedChannel: 'cli',
    usageTip: '使用 -p {{prompt}} 執行單輪提問後退出。',
  },
  {
    profileId: 'cli-grok',
    name: 'Grok CLI',
    description: '呼叫本機 grok -p 非互動單次輸出模式',
    command: 'grok',
    candidateCommands: ['grok'],
    args: ['-p', '{{prompt}}'],
    passPromptViaStdin: false,
    versionArgs: ['--version'],
    recommendedChannel: 'cli',
    usageTip: '使用 -p {{prompt}} 直接輸出純文字回覆。',
  },
  {
    profileId: 'cli-agy',
    name: 'Antigravity',
    description: '支援 agy CLI，亦最推薦用「MCP 反向接入」讓 Antigravity 直接操作畫布',
    command: 'agy',
    candidateCommands: ['agy'],
    args: ['-p', '{{prompt}}'],
    passPromptViaStdin: false,
    versionArgs: ['--version'],
    recommendedChannel: 'mcp',
    usageTip: '若本機未安裝 agy CLI，請直接使用右側「MCP 反向接入」分頁即可雙向編輯心智圖。',
  },
  {
    profileId: 'cli-dsh',
    name: 'DSH (DeepSeek Harness)',
    description: '支援本機 CLI 或透過「MCP 反向接入」直接讀寫心智圖',
    command: 'dsh',
    candidateCommands: ['dsh', 'deepseek-harness'],
    args: ['-p', '{{prompt}}'],
    passPromptViaStdin: false,
    versionArgs: ['--version'],
    recommendedChannel: 'mcp',
    usageTip: '若有裝 CLI 可填入路徑並點「讀取 --help」確認參數；若為宿主環境，推薦直接用「MCP 反向接入」。',
  },
  {
    profileId: 'cli-workbuddy',
    name: '騰訊 WorkBuddy',
    description: '桌面版建議使用「MCP 反向接入」或「GUI 協作交接」（勿填桌面 GUI .exe）',
    command: 'workbuddy',
    candidateCommands: ['workbuddy'],
    args: ['-p', '{{prompt}}'],
    passPromptViaStdin: false,
    versionArgs: ['--version'],
    recommendedChannel: 'mcp',
    usageTip: '注意：若您安裝的是桌面版 GUI，切勿把 WorkBuddy.exe 填入 CLI，請改用「MCP 反向接入」或 GUI 交接。',
  },
];

export const AGENT_HTTP_PRESETS: AgentHttpPresetEntry[] = [
  {
    id: 'http-custom',
    name: '自訂 OpenAI 相容端點',
    description: '連接 OpenCode Server、OneAPI、本機代理或任何 OpenAI 相容 API',
    baseUrl: 'http://127.0.0.1:8080/v1',
    model: 'gpt-4o-mini',
    usageTip: 'Base URL 填至 /v1 即可，Jotbrink 會自動補上 /chat/completions。',
  },
  {
    id: 'http-deepseek',
    name: 'DeepSeek 官方 API',
    description: '連接 DeepSeek OpenAI 相容 API（deepseek-chat / deepseek-reasoner）',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    usageTip: '填寫 DeepSeek API Key 即可直接呼叫，金鑰僅儲存在 ~/.jotbrink/settings.json。',
  },
  {
    id: 'http-doubao',
    name: '豆包（火山方舟 Ark API）',
    description: '連接火山引擎豆包 OpenAI 相容端點（請填入 Endpoint ID 與 API Key）',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    model: 'doubao-1-5-pro-32k-250115',
    usageTip: 'Model 欄請填火山方舟控制台建立的推理接入點 ID（ep-xxxxxxxx）或支援的模型名。',
  },
];

const AGENT_PRESET_KEYS: Record<
  string,
  { name: TranslationKey; desc: TranslationKey; tip: TranslationKey }
> = {
  'cli-codex': {
    name: 'agentProfile.cli-codex.name',
    desc: 'agentProfile.cli-codex.desc',
    tip: 'agentProfile.cli-codex.tip',
  },
  'cli-opencode': {
    name: 'agentProfile.cli-opencode.name',
    desc: 'agentProfile.cli-opencode.desc',
    tip: 'agentProfile.cli-opencode.tip',
  },
  'cli-claude': {
    name: 'agentProfile.cli-claude.name',
    desc: 'agentProfile.cli-claude.desc',
    tip: 'agentProfile.cli-claude.tip',
  },
  'cli-gemini': {
    name: 'agentProfile.cli-gemini.name',
    desc: 'agentProfile.cli-gemini.desc',
    tip: 'agentProfile.cli-gemini.tip',
  },
  'cli-hermes': {
    name: 'agentProfile.cli-hermes.name',
    desc: 'agentProfile.cli-hermes.desc',
    tip: 'agentProfile.cli-hermes.tip',
  },
  'cli-kimi': {
    name: 'agentProfile.cli-kimi.name',
    desc: 'agentProfile.cli-kimi.desc',
    tip: 'agentProfile.cli-kimi.tip',
  },
  'cli-grok': {
    name: 'agentProfile.cli-grok.name',
    desc: 'agentProfile.cli-grok.desc',
    tip: 'agentProfile.cli-grok.tip',
  },
  'cli-agy': {
    name: 'agentProfile.cli-agy.name',
    desc: 'agentProfile.cli-agy.desc',
    tip: 'agentProfile.cli-agy.tip',
  },
  'cli-dsh': {
    name: 'agentProfile.cli-dsh.name',
    desc: 'agentProfile.cli-dsh.desc',
    tip: 'agentProfile.cli-dsh.tip',
  },
  'cli-workbuddy': {
    name: 'agentProfile.cli-workbuddy.name',
    desc: 'agentProfile.cli-workbuddy.desc',
    tip: 'agentProfile.cli-workbuddy.tip',
  },
  'http-custom': {
    name: 'agentProfile.http-custom.name',
    desc: 'agentProfile.http-custom.desc',
    tip: 'agentProfile.http-custom.tip',
  },
  'http-deepseek': {
    name: 'agentProfile.http-deepseek.name',
    desc: 'agentProfile.http-deepseek.desc',
    tip: 'agentProfile.http-deepseek.tip',
  },
  'http-doubao': {
    name: 'agentProfile.http-doubao.name',
    desc: 'agentProfile.http-doubao.desc',
    tip: 'agentProfile.http-doubao.tip',
  },
};

function localizeCliEntry(
  entry: AgentCliRegistryEntry,
  locale: ResolvedLocale
): AgentCliRegistryEntry {
  const keys = AGENT_PRESET_KEYS[entry.profileId];
  if (!keys) return { ...entry };
  return {
    ...entry,
    name: t(keys.name, undefined, locale),
    description: t(keys.desc, undefined, locale),
    usageTip: t(keys.tip, undefined, locale),
  };
}

function localizeHttpEntry(
  entry: AgentHttpPresetEntry,
  locale: ResolvedLocale
): AgentHttpPresetEntry {
  const keys = AGENT_PRESET_KEYS[entry.id];
  if (!keys) return { ...entry };
  return {
    ...entry,
    name: t(keys.name, undefined, locale),
    description: t(keys.desc, undefined, locale),
    usageTip: t(keys.tip, undefined, locale),
  };
}

export function getLocalizedAgentPresets(locale: ResolvedLocale = getActiveLocale()): {
  cli: AgentCliRegistryEntry[];
  http: AgentHttpPresetEntry[];
} {
  return {
    cli: AGENT_CLI_REGISTRY.map((entry) => localizeCliEntry(entry, locale)),
    http: AGENT_HTTP_PRESETS.map((entry) => localizeHttpEntry(entry, locale)),
  };
}

export function getLocalizedAgentPreset(
  id: string,
  locale: ResolvedLocale = getActiveLocale()
): AgentCliRegistryEntry | AgentHttpPresetEntry | undefined {
  const cli = findCliRegistryEntry(id);
  if (cli) return localizeCliEntry(cli, locale);
  const lowered = id.trim().toLowerCase();
  const http = AGENT_HTTP_PRESETS.find((entry) => entry.id.toLowerCase() === lowered);
  if (http) return localizeHttpEntry(http, locale);
  return undefined;
}

export function extractCommandStem(commandOrPath: string): string {
  const trimmed = commandOrPath.trim().replace(/^["']|["']$/g, '');
  if (!trimmed) return '';
  const parts = trimmed.split(/[\\/]/);
  const last = parts[parts.length - 1] ?? '';
  return last.replace(/\.(exe|cmd|bat|ps1|sh)$/i, '').toLowerCase();
}

export function findCliRegistryEntry(commandOrProfileId: string): AgentCliRegistryEntry | undefined {
  const lowered = commandOrProfileId.trim().toLowerCase();
  if (!lowered) return undefined;
  const stem = extractCommandStem(lowered);
  return AGENT_CLI_REGISTRY.find(
    (entry) =>
      entry.profileId.toLowerCase() === lowered ||
      entry.command.toLowerCase() === stem ||
      entry.candidateCommands.some((c) => c.toLowerCase() === stem)
  );
}

/**
 * 將後端深度掃描到的本機 CLI 智慧合併至現有設定檔清單：
 * - 既有設定檔：自動回填偵測到的完整路徑與版本號（不覆蓋使用者自訂的 args、API Key 或其他自訂欄位）
 * - 新發現的 CLI（如 kimi / grok 等）：自動建立可直接使用的設定檔
 * - 回傳變更摘要供 UI 提示使用者
 */
export function applyDiscoveredAgentsToProfiles(
  currentProfiles: AgentProfile[],
  discovered: DiscoveredCliAgent[]
): {
  profiles: AgentProfile[];
  updatedNames: string[];
  addedNames: string[];
  firstReadyProfileId: string | null;
} {
  const next = currentProfiles.map((p) => ({ ...p }));
  const updatedNames: string[] = [];
  const addedNames: string[] = [];
  let firstReadyProfileId: string | null = null;

  for (const item of discovered) {
    const matchIndex = next.findIndex((p) => {
      if (p.kind !== 'cli') return false;
      if (p.id === item.profileId) return true;
      const stem = extractCommandStem(p.command ?? '');
      return stem !== '' && stem === extractCommandStem(item.command);
    });

    if (matchIndex >= 0) {
      const existing = next[matchIndex];
      const currentCmd = (existing.command ?? '').trim();
      const shouldFillPath =
        !currentCmd ||
        currentCmd.toLowerCase() !== item.resolvedPath.toLowerCase();

      const nextArgs =
        existing.args && existing.args.length > 0 ? existing.args : [...item.args];

      next[matchIndex] = {
        ...existing,
        command: shouldFillPath ? item.resolvedPath : existing.command,
        args: nextArgs,
        recommendedChannel: existing.recommendedChannel ?? item.recommendedChannel,
        detectedVersion: item.version ?? existing.detectedVersion,
      };

      if (shouldFillPath || (item.version && item.version !== existing.detectedVersion)) {
        updatedNames.push(existing.name);
      }
      if (!firstReadyProfileId) firstReadyProfileId = existing.id;
    } else {
      const created: AgentProfile = {
        id: item.profileId,
        name: item.name,
        kind: 'cli',
        description: item.description,
        command: item.resolvedPath,
        args: [...item.args],
        passPromptViaStdin: item.passPromptViaStdin,
        recommendedChannel: item.recommendedChannel,
        detectedVersion: item.version ?? undefined,
      };
      // Insert newly discovered ready CLI near the top (before HTTP / GUI entries)
      const insertAt = next.findIndex((p) => p.kind !== 'cli');
      if (insertAt >= 0) {
        next.splice(insertAt, 0, created);
      } else {
        next.push(created);
      }
      addedNames.push(created.name);
      if (!firstReadyProfileId) firstReadyProfileId = created.id;
    }
  }

  return {
    profiles: next,
    updatedNames,
    addedNames,
    firstReadyProfileId,
  };
}

export function isAgentProfileReady(
  profile: AgentProfile,
  cliStatus: Record<string, CliDetectInfo>
): boolean {
  if (profile.kind === 'gui-handoff') return true;
  if (profile.kind === 'http-openai') {
    return Boolean(profile.baseUrl?.trim() && profile.model?.trim() && profile.apiKey?.trim());
  }
  const cmd = profile.command?.trim();
  if (!cmd) return false;
  return Boolean(cliStatus[cmd]?.available);
}
