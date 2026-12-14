import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Bot,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCopy,
  Cpu,
  FilePlus2,
  FlaskConical,
  Globe,
  HelpCircle,
  Loader2,
  Play,
  Plug,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Terminal,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { nanoid } from 'nanoid';
import {
  AGENT_CLI_REGISTRY,
  AGENT_HTTP_PRESETS,
  applyDiscoveredAgentsToProfiles,
  findCliRegistryEntry,
  isAgentProfileReady,
  type CliDetectInfo,
  type DiscoveredCliAgent,
} from '../../core/agentRegistry';
import {
  AGENT_TASK_PRESETS,
  buildAgentPrompts,
  type AgentTaskKind,
} from '../../core/agentPrompts';
import {
  analyzeSheetInkAnnotations,
  formatInkAnalysisMarkdown,
} from '../../core/inkAnalysis';
import { computeSheetLayout } from '../../core/layout/mindMapLayout';
import { getActiveSheet } from '../../core/treeOps';
import type { AgentProfile, AgentProfileKind } from '../../core/types';
import { renderSvgToPngDataUrl } from '../../io/exportPng';
import { generateSvgString } from '../../io/exportSvg';
import { parseMarkdownToForest } from '../../io/markdownCodec';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useUiChromeTheme } from '../../store/useTheme';
import { useWorkbookStore } from '../../store/useWorkbookStore';

interface AgentPanelProps {
  open: boolean;
  bridgeConnected: boolean;
  initialTask?: AgentTaskKind | null;
  onConsumeInitialTask?: () => void;
  onClose: () => void;
}

interface TestResultState {
  ok: boolean;
  message: string;
  preview?: string;
  durationMs?: number;
}

export const AgentPanel: React.FC<AgentPanelProps> = ({
  open,
  bridgeConnected,
  initialTask,
  onConsumeInitialTask,
  onClose,
}) => {
  const workbook = useWorkbookStore((s) => s.workbook);
  const selectedTopicId = useWorkbookStore((s) => s.selectedTopicId);
  const measuredSizes = useWorkbookStore((s) => s.measuredSizes);
  const collabStatus = useWorkbookStore((s) => s.collabStatus);
  const pasteStructuredText = useWorkbookStore((s) => s.pasteStructuredText);
  const createWorkbookFromMarkdown = useWorkbookStore((s) => s.createWorkbookFromMarkdown);
  const createSafetySnapshot = useWorkbookStore((s) => s.createSafetySnapshot);
  const beginAgentTask = useWorkbookStore((s) => s.beginAgentTask);
  const endAgentTask = useWorkbookStore((s) => s.endAgentTask);
  const showToast = useWorkbookStore((s) => s.showToast);

  const settings = useSettingsStore((s) => s.settings);
  const configFilePath = useSettingsStore((s) => s.configFilePath);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const upsertAgentProfile = useSettingsStore((s) => s.upsertAgentProfile);
  const setAgentProfiles = useSettingsStore((s) => s.setAgentProfiles);
  const deleteAgentProfile = useSettingsStore((s) => s.deleteAgentProfile);

  const [tab, setTab] = useState<'run' | 'profiles' | 'mcp'>('run');
  const [task, setTask] = useState<AgentTaskKind>('expand');
  const [userInput, setUserInput] = useState('');
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [previewMarkdown, setPreviewMarkdown] = useState('');
  const [lastDurationMs, setLastDurationMs] = useState<number | null>(null);
  const [includeSnapshotImage, setIncludeSnapshotImage] = useState(true);
  const [snapshotPngDataUrl, setSnapshotPngDataUrl] = useState<string | null>(null);
  const [snapshotSavedPath, setSnapshotSavedPath] = useState<string | null>(null);
  const [capturingSnapshot, setCapturingSnapshot] = useState(false);
  const [newWorkbookName, setNewWorkbookName] = useState('');
  const [detectedMcpServerPath, setDetectedMcpServerPath] = useState<string>('./server/mcpServer.ts');

  // Discovery & detection state
  const [cliStatus, setCliStatus] = useState<Record<string, CliDetectInfo>>({});
  const [discoveredClis, setDiscoveredClis] = useState<DiscoveredCliAgent[]>([]);
  const [scannedDirsCount, setScannedDirsCount] = useState<number>(0);
  const [detectingCli, setDetectingCli] = useState(false);
  const [autoFillSummary, setAutoFillSummary] = useState<string | null>(null);

  // UI toggles
  const [copiedFlag, setCopiedFlag] = useState<'prompt' | 'mcp' | null>(null);
  const [editingProfile, setEditingProfile] = useState<AgentProfile | null>(null);
  const [showQuickGuide, setShowQuickGuide] = useState(true);
  const [showProfileGuide, setShowProfileGuide] = useState(true);
  const [showUnconfigured, setShowUnconfigured] = useState(false);

  // Test & --help probe state inside Edit form / Profile list
  const [testingProfileId, setTestingProfileId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, TestResultState>>({});
  const [loadingHelp, setLoadingHelp] = useState(false);
  const [helpOutput, setHelpOutput] = useState<{ path: string; text: string } | null>(null);
  const [helpError, setHelpError] = useState<string | null>(null);
  const [recentPrompts, setRecentPrompts] = useState<
    Array<{ task: AgentTaskKind; text: string }>
  >(() => {
    try {
      const raw =
        localStorage.getItem('jotbrink-agent-recent-prompts') ??
        localStorage.getItem('mindflow-agent-recent-prompts');
      return raw ? (JSON.parse(raw) as Array<{ task: AgentTaskKind; text: string }>) : [];
    } catch {
      return [];
    }
  });

  const rememberRecentPrompt = (taskKind: AgentTaskKind, text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setRecentPrompts((prev) => {
      const filtered = prev.filter((item) => !(item.task === taskKind && item.text === clean));
      const next = [{ task: taskKind, text: clean }, ...filtered].slice(0, 6);
      try {
        localStorage.setItem('jotbrink-agent-recent-prompts', JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  const sheet = getActiveSheet(workbook);
  const theme = useUiChromeTheme(sheet.themeId);
  const isDark = theme.isDark;

  const inkReport = useMemo(() => analyzeSheetInkAnnotations(sheet), [sheet]);
  const inkAnalysisMarkdown = useMemo(() => formatInkAnalysisMarkdown(inkReport), [inkReport]);

  const captureCanvasSnapshot = useCallback(
    async (saveToDisk = false): Promise<{ pngDataUrl: string | null; savedPath: string | null }> => {
      setCapturingSnapshot(true);
      try {
        const layout = computeSheetLayout(sheet, measuredSizes, workbook.linkSettings, settings);
        const svg = generateSvgString(sheet, layout, theme, workbook.linkSettings, settings);
        const pngDataUrl = await renderSvgToPngDataUrl(svg, { scale: 2, maxDimension: 2048 });
        setSnapshotPngDataUrl(pngDataUrl);

        let savedPath: string | null = null;
        try {
          const res = await fetch('/api/bridge/canvas-preview', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              workbookId: workbook.id,
              sheetId: sheet.id,
              revision: workbook.revision ?? 0,
              pngDataUrl,
              saveToDisk,
            }),
          });
          if (res.ok) {
            const data = (await res.json()) as { savedPath?: string | null };
            savedPath = data.savedPath ?? null;
            if (savedPath) setSnapshotSavedPath(savedPath);
          }
        } catch {
          // Non-fatal if offline
        }
        return { pngDataUrl, savedPath };
      } catch {
        return { pngDataUrl: null, savedPath: null };
      } finally {
        setCapturingSnapshot(false);
      }
    },
    [sheet, measuredSizes, theme, workbook.id, workbook.linkSettings, workbook.revision, settings]
  );

  useEffect(() => {
    if (open && initialTask) {
      setTab('run');
      setTask(initialTask);
      onConsumeInitialTask?.();
    }
  }, [open, initialTask, onConsumeInitialTask]);

  useEffect(() => {
    if (open) {
      setNewWorkbookName(`${workbook.name}（AI 整理版）`);
    }
  }, [open, workbook.name]);

  useEffect(() => {
    if (open && task === 'organize-to-new-file') {
      void captureCanvasSnapshot(false);
    }
  }, [open, task, workbook.id, sheet.id, inkReport.totalStrokes, captureCanvasSnapshot]);

  const profiles = settings.agentProfiles ?? [];
  const activeProfile =
    profiles.find((p) => p.id === settings.activeAgentProfileId) ?? profiles[0];

  const targetTopicId =
    selectedTopicId && sheet.topics[selectedTopicId] ? selectedTopicId : sheet.rootTopicId;
  const targetTopic = sheet.topics[targetTopicId];

  const runDeepDiscovery = async (autoFill: boolean) => {
    setDetectingCli(true);
    try {
      const cliCommands = Array.from(
        new Set(
          profiles
            .filter((p) => p.kind === 'cli' && p.command?.trim())
            .map((p) => p.command!.trim())
        )
      );
      const query = cliCommands.length > 0 ? `?commands=${encodeURIComponent(cliCommands.join(','))}` : '';
      const res = await fetch(`/api/agent/discover${query}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        discovered?: DiscoveredCliAgent[];
        commands?: Record<string, CliDetectInfo>;
        scannedDirs?: string[];
      };

      const nextCommands = data.commands ?? {};
      const nextDiscovered = data.discovered ?? [];
      setCliStatus(nextCommands);
      setDiscoveredClis(nextDiscovered);
      setScannedDirsCount(data.scannedDirs?.length ?? 0);

      if (autoFill) {
        if (nextDiscovered.length === 0) {
          const msg = `已掃描系統 PATH 與 ${data.scannedDirs?.length ?? 0} 個常見目錄，尚未發現主流 CLI；您可直接使用「MCP 反向接入」或「GUI 協作交接」。`;
          setAutoFillSummary(msg);
          showToast('未偵測到已知本機 CLI，推薦改用 MCP 反向接入或 GUI 交接');
          return;
        }

        const merged = applyDiscoveredAgentsToProfiles(profiles, nextDiscovered);
        const currentIsReady = activeProfile ? isAgentProfileReady(activeProfile, nextCommands) : false;
        const shouldSwitchActive =
          (!currentIsReady || activeProfile?.kind === 'gui-handoff') &&
          Boolean(merged.firstReadyProfileId);

        setAgentProfiles(
          merged.profiles,
          shouldSwitchActive ? merged.firstReadyProfileId ?? undefined : undefined
        );

        const changed = [...merged.addedNames, ...merged.updatedNames];
        const namesList = nextDiscovered.map((d) => d.name.replace(/\s*CLI$/, '')).join('、');
        const msg =
          changed.length > 0
            ? `已掃描 PATH 與 ${data.scannedDirs?.length ?? 0} 個本機目錄，自動填入並同步 ${nextDiscovered.length} 個可用 CLI（${namesList}）至獨立設定檔！`
            : `掃描完成：已確認 ${nextDiscovered.length} 個可用本機 CLI（${namesList}），全部路徑皆為最新狀態。`;
        setAutoFillSummary(msg);
        showToast(`已自動確認並填入 ${nextDiscovered.length} 個本機 CLI：${namesList}`);
      }
    } catch {
      if (autoFill) {
        showToast('本機 CLI 掃描失敗，請確認本機服務正常運行');
      }
    } finally {
      setDetectingCli(false);
    }
  };

  useEffect(() => {
    if (open) {
      void runDeepDiscovery(false);
      void fetch('/api/bridge/status')
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { mcpServerPath?: string } | null) => {
          if (data?.mcpServerPath?.trim()) {
            setDetectedMcpServerPath(data.mcpServerPath.trim());
          }
        })
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const parsedPreviewForest = useMemo(
    () => (previewMarkdown.trim() ? parseMarkdownToForest(previewMarkdown) : []),
    [previewMarkdown]
  );

  // Partition profiles cleanly for both Run dropdown and Profiles list
  const { readyProfiles, mcpPreferredProfiles, otherUnconfiguredProfiles } = useMemo(() => {
    const ready: AgentProfile[] = [];
    const mcpPref: AgentProfile[] = [];
    const others: AgentProfile[] = [];

    for (const p of profiles) {
      if (isAgentProfileReady(p, cliStatus)) {
        ready.push(p);
      } else if (
        p.recommendedChannel === 'mcp' ||
        findCliRegistryEntry(p.id)?.recommendedChannel === 'mcp'
      ) {
        mcpPref.push(p);
      } else {
        others.push(p);
      }
    }
    return {
      readyProfiles: ready,
      mcpPreferredProfiles: mcpPref,
      otherUnconfiguredProfiles: others,
    };
  }, [profiles, cliStatus]);

  // Check if any discovered CLI still needs auto-fill (short name or missing from profiles)
  const pendingAutoFillCount = useMemo(() => {
    if (discoveredClis.length === 0) return 0;
    const preview = applyDiscoveredAgentsToProfiles(profiles, discoveredClis);
    return preview.addedNames.length + preview.updatedNames.length;
  }, [profiles, discoveredClis]);

  if (!open) return null;

  const currentTaskMeta = AGENT_TASK_PRESETS.find((t) => t.id === task) ?? AGENT_TASK_PRESETS[0];

  const prompts = buildAgentPrompts({
    sheet,
    selectedTopicId: targetTopicId,
    task,
    userInput,
    customSystemNote: activeProfile?.systemPrompt,
    inkAnalysisMarkdown: task === 'organize-to-new-file' ? inkAnalysisMarkdown : undefined,
    snapshotImagePath: task === 'organize-to-new-file' ? snapshotSavedPath : null,
  });

  const handleRunAgent = async () => {
    if (!activeProfile) return;
    if (activeProfile.kind === 'gui-handoff') {
      await handleCopyHandoff();
      return;
    }

    if (userInput.trim()) {
      rememberRecentPrompt(task, userInput);
    }

    setRunning(true);
    setRunError(null);
    setLastDurationMs(null);
    beginAgentTask();

    try {
      let imagePayload: string | undefined;
      if (task === 'organize-to-new-file' && includeSnapshotImage) {
        imagePayload = snapshotPngDataUrl ?? (await captureCanvasSnapshot(false)).pngDataUrl ?? undefined;
      }

      const res = await fetch('/api/agent/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profile: activeProfile,
          systemPrompt: prompts.systemPrompt,
          userPrompt: prompts.userPrompt,
          ...(imagePayload ? { imageDataUrl: imagePayload } : {}),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        output?: string;
        durationMs?: number;
        snapshotImagePath?: string | null;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `執行失敗 (HTTP ${res.status})`);
      }
      if (data.snapshotImagePath) {
        setSnapshotSavedPath(data.snapshotImagePath);
      }
      setPreviewMarkdown(data.output ?? '');
      setLastDurationMs(data.durationMs ?? null);
      showToast(
        task === 'organize-to-new-file'
          ? `Agent「${activeProfile.name}」整理完成！可點「建立為全新檔案」一鍵生成新心智圖`
          : `Agent「${activeProfile.name}」回應完成，可預覽後一鍵插入！`
      );
    } catch (err) {
      setRunError(err instanceof Error ? err.message : '呼叫 Agent 失敗');
    } finally {
      endAgentTask();
      setRunning(false);
    }
  };

  const handleTestProfile = async (profile: AgentProfile) => {
    setTestingProfileId(profile.id);
    try {
      const res = await fetch('/api/agent/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        resolvedPath?: string;
        outputPreview?: string;
        durationMs?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `測試失敗 (HTTP ${res.status})`);
      }
      const durationSec = data.durationMs ? `${(data.durationMs / 1000).toFixed(1)}s` : '';
      setTestResults((prev) => ({
        ...prev,
        [profile.id]: {
          ok: true,
          message: `連線測試通過${durationSec ? `（${durationSec}）` : ''}`,
          preview: data.outputPreview,
          durationMs: data.durationMs,
        },
      }));
      showToast(`✅「${profile.name}」試跑成功！`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '測試失敗';
      setTestResults((prev) => ({
        ...prev,
        [profile.id]: {
          ok: false,
          message: msg,
        },
      }));
    } finally {
      setTestingProfileId(null);
    }
  };

  const handleProbeHelp = async (command: string) => {
    const trimmed = command.trim();
    if (!trimmed) {
      setHelpError('請先在上方填入指令名稱或執行檔路徑');
      return;
    }
    setLoadingHelp(true);
    setHelpError(null);
    setHelpOutput(null);
    try {
      const res = await fetch('/api/agent/help', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: trimmed }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        resolvedPath?: string;
        helpText?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || '讀取 --help 失敗');
      }
      setHelpOutput({
        path: data.resolvedPath ?? trimmed,
        text: data.helpText ?? '',
      });
    } catch (err) {
      setHelpError(err instanceof Error ? err.message : '讀取 --help 失敗');
    } finally {
      setLoadingHelp(false);
    }
  };

  const handleApplyPreset = (presetKey: string) => {
    if (!editingProfile || !presetKey) return;
    setHelpOutput(null);
    setHelpError(null);

    const cliPreset = AGENT_CLI_REGISTRY.find((c) => c.profileId === presetKey);
    if (cliPreset) {
      const discovered = discoveredClis.find((d) => d.profileId === cliPreset.profileId);
      setEditingProfile({
        ...editingProfile,
        name: cliPreset.name,
        kind: 'cli',
        description: cliPreset.description,
        command: discovered?.resolvedPath ?? cliPreset.command,
        args: [...cliPreset.args],
        passPromptViaStdin: cliPreset.passPromptViaStdin,
        recommendedChannel: cliPreset.recommendedChannel,
        detectedVersion: discovered?.version ?? undefined,
      });
      return;
    }

    const httpPreset = AGENT_HTTP_PRESETS.find((h) => h.id === presetKey);
    if (httpPreset) {
      setEditingProfile({
        ...editingProfile,
        name: httpPreset.name,
        kind: 'http-openai',
        description: httpPreset.description,
        baseUrl: httpPreset.baseUrl,
        model: httpPreset.model,
        recommendedChannel: undefined,
      });
    }
  };

  const handleCopyHandoff = async () => {
    try {
      let textToCopy = prompts.handoffText;
      if (task === 'organize-to-new-file' && includeSnapshotImage) {
        const cap = await captureCanvasSnapshot(true);
        if (cap.savedPath) {
          textToCopy = buildAgentPrompts({
            sheet,
            selectedTopicId: targetTopicId,
            task,
            userInput,
            customSystemNote: activeProfile?.systemPrompt,
            inkAnalysisMarkdown,
            snapshotImagePath: cap.savedPath,
          }).handoffText;
        }
      }
      await navigator.clipboard.writeText(textToCopy);
      setCopiedFlag('prompt');
      showToast(
        task === 'organize-to-new-file'
          ? '已複製「畫布大綱＋塗鴉解析＋合併截圖路徑」任務包！貼給 AI 後將回覆貼回下方即可一鍵建立新檔案'
          : '已複製完整任務包！貼給豆包 / WorkBuddy / DSH 後再將回覆貼回下方即可'
      );
      setTimeout(() => setCopiedFlag(null), 2200);
    } catch {
      showToast('剪貼簿複製失敗，請確認瀏覽器權限');
    }
  };

  const handleInsertPreview = () => {
    if (!previewMarkdown.trim()) return;
    void createSafetySnapshot(
      'pre-agent',
      `AI Agent「${activeProfile?.name || '思維助手'}」插入前備份`,
      { silent: true }
    );
    const ok = pasteStructuredText(previewMarkdown, targetTopicId);
    if (ok) {
      setPreviewMarkdown('');
      setUserInput('');
    }
  };

  const handleCreateNewWorkbookFromPreview = async () => {
    if (!previewMarkdown.trim()) return;
    const finalName = newWorkbookName.trim() || `${workbook.name}（AI 整理版）`;
    await createWorkbookFromMarkdown(finalName, previewMarkdown);
    setPreviewMarkdown('');
    setUserInput('');
  };

  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        jotbrink: {
          command: 'npx',
          args: ['tsx', detectedMcpServerPath],
          env: {
            JOTBRINK_URL: window.location.origin,
          },
        },
      },
    },
    null,
    2
  );

  const handleSimulateExternalMcpWrite = async () => {
    try {
      const res = await fetch('/api/bridge/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'add_markdown_branches',
          source: 'MCP 測試探針',
          workbookId: workbook.id,
          payload: {
            parentTopicId: targetTopicId,
            markdown: [
              '- [ ] MCP 反向寫入成功驗證 #MCP',
              '  - 支援 Antigravity / Codex / OpenCode / DSH / WorkBuddy',
              '  - L2 精準路由鎖定單一檔案，不影響其他視窗（可 Ctrl+Z 復原）',
            ].join('\n'),
          },
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        deliveredClients?: number;
        appliedOnServer?: boolean;
        revision?: number | null;
      };
      if (!data.deliveredClients && data.appliedOnServer) {
        showToast(`🤖 MCP 已寫入磁碟 (Rev #${data.revision ?? 1})，重新載入即可檢視`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '模擬寫入失敗');
    }
  };

  const openEditorFor = (profile: AgentProfile) => {
    setEditingProfile({ ...profile });
    setHelpOutput(null);
    setHelpError(null);
  };

  const panelCls = isDark
    ? 'border-slate-800 mf-surface-glass text-slate-100'
    : 'border-slate-200 mf-surface-glass text-slate-800';
  const cardCls = isDark
    ? 'border-slate-800 bg-slate-950/60'
    : 'border-slate-200/80 bg-slate-50/70';
  const inputCls = isDark
    ? 'border-slate-700 bg-slate-900 text-slate-100 placeholder:text-slate-500'
    : 'border-slate-200 bg-white text-slate-800 placeholder:text-slate-400';

  const activeCliInfo =
    activeProfile?.kind === 'cli' && activeProfile.command
      ? cliStatus[activeProfile.command]
      : undefined;
  const activeIsMcpPreferred =
    activeProfile?.recommendedChannel === 'mcp' ||
    findCliRegistryEntry(activeProfile?.id ?? '')?.recommendedChannel === 'mcp';

  const editingPresetMeta = editingProfile
    ? findCliRegistryEntry(editingProfile.command || editingProfile.id)
    : undefined;
  const editingArgsText = (editingProfile?.args ?? []).join(' ');
  const editingHasPromptPlaceholder = editingArgsText.includes('{{prompt}}');

  const renderProfileCard = (p: AgentProfile, showMcpShortcut = false) => {
    const cliInfo = p.kind === 'cli' && p.command ? cliStatus[p.command] : undefined;
    const testRes = testResults[p.id];
    const isTesting = testingProfileId === p.id;
    const versionText = cliInfo?.version || p.detectedVersion;

    return (
      <div
        key={p.id}
        className={`rounded-xl border p-2.5 ${cardCls}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {p.kind === 'cli' ? (
                <Terminal className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
              ) : p.kind === 'http-openai' ? (
                <Globe className="h-3.5 w-3.5 shrink-0 text-sky-500" />
              ) : (
                <Cpu className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
              )}
              <span className="truncate font-bold">{p.name}</span>
              {cliInfo?.available && (
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-500">
                  已就緒
                </span>
              )}
              {versionText && cliInfo?.available && (
                <span
                  title={versionText}
                  className="max-w-[110px] truncate rounded bg-slate-500/15 px-1.5 py-0.5 font-mono text-[9px] opacity-75"
                >
                  {versionText}
                </span>
              )}
            </div>
            <div
              title={cliInfo?.path || p.command || p.baseUrl}
              className="mt-0.5 truncate font-mono text-[10px] opacity-65"
            >
              {p.kind === 'cli'
                ? `${p.command ?? ''} ${(p.args ?? []).join(' ')}`
                : p.kind === 'http-openai'
                  ? `${p.baseUrl ?? ''} · ${p.model ?? ''}${p.apiKey?.trim() ? ' · Key已設' : ' · 尚未填Key'}`
                  : '剪貼簿結構化協作交接（免設路徑與 Key）'}
            </div>
            {p.description && (
              <div className="mt-0.5 line-clamp-2 text-[10px] opacity-60">{p.description}</div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {showMcpShortcut && (
              <button
                type="button"
                onClick={() => setTab('mcp')}
                className="rounded-md bg-indigo-500/15 px-2 py-1 text-[10px] font-semibold text-indigo-500 hover:bg-indigo-500/25"
              >
                用 MCP →
              </button>
            )}
            {p.kind !== 'gui-handoff' && (
              <button
                type="button"
                disabled={isTesting}
                onClick={() => void handleTestProfile(p)}
                title="發送極短測試題驗證此設定檔是否可用"
                className="flex items-center gap-0.5 rounded-md bg-emerald-500/15 px-1.5 py-1 text-[10px] font-semibold text-emerald-600 hover:bg-emerald-500/25 disabled:opacity-50 dark:text-emerald-400"
              >
                {isTesting ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <FlaskConical className="h-3 w-3" />
                )}
                <span>測試</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => openEditorFor(p)}
              className="rounded-md bg-slate-500/15 px-2 py-1 text-[11px] font-medium hover:bg-slate-500/25"
            >
              編輯
            </button>
            {p.id.startsWith('custom-') && (
              <button
                type="button"
                onClick={() => deleteAgentProfile(p.id)}
                className="rounded-md p-1 text-rose-500 hover:bg-rose-500/15"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {testRes && (
          <div
            className={`mt-2 rounded-lg border px-2 py-1.5 text-[10px] leading-relaxed ${
              testRes.ok
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300'
            }`}
          >
            <div className="font-bold">
              {testRes.ok ? `✅ ${testRes.message}` : `❌ ${testRes.message}`}
            </div>
            {testRes.preview && (
              <div className="mt-0.5 truncate font-mono opacity-80">回覆：{testRes.preview}</div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <aside
      data-agent-panel="open"
      className={`z-30 flex h-full w-96 max-w-[92vw] shrink-0 flex-col border-l shadow-2xl backdrop-blur-md ${panelCls}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-400/20 px-4 py-3">
        <div className="flex items-center gap-2">
          <Bot className="h-4.5 w-4.5 text-indigo-500" />
          <span className="text-sm font-bold">AI Agent 思維助手</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="關閉 AI 助手"
          className="rounded-lg p-1 opacity-65 transition hover:bg-slate-500/15 hover:opacity-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Mode Tabs */}
      <div className="grid grid-cols-3 gap-1 border-b border-slate-400/20 p-2 text-xs font-semibold">
        {(
          [
            { id: 'run', label: '派工與協作', icon: <Sparkles className="h-3.5 w-3.5" /> },
            { id: 'profiles', label: 'Agent 設定', icon: <Terminal className="h-3.5 w-3.5" /> },
            { id: 'mcp', label: 'MCP 反向接入', icon: <Plug className="h-3.5 w-3.5" /> },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`flex items-center justify-center gap-1 rounded-lg py-1.5 transition ${
              tab === t.id
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'opacity-70 hover:bg-slate-500/10 hover:opacity-100'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="flex-1 space-y-3.5 overflow-y-auto p-3.5 text-xs">
        {tab === 'run' && (
          <>
            {/* Target Topic */}
            <div className={`rounded-xl border px-3 py-2 ${cardCls}`}>
              <div className="text-[10px] font-semibold uppercase tracking-wide opacity-55">
                目前作用節點
              </div>
              <div className="mt-0.5 truncate text-sm font-bold">
                {targetTopic?.title || '未命名主題'}
              </div>
            </div>

            {/* Agent Selector */}
            <div className={`space-y-2 rounded-xl border p-3 ${cardCls}`}>
              <div className="flex items-center justify-between">
                <span className="font-bold">選擇工作 Agent</span>
                <button
                  type="button"
                  onClick={() => setTab('profiles')}
                  className="text-[11px] font-semibold text-indigo-500 hover:underline"
                >
                  管理 / 自動掃描
                </button>
              </div>

              <select
                value={activeProfile?.id ?? ''}
                onChange={(e) => updateSettings({ activeAgentProfileId: e.target.value })}
                className={`w-full rounded-lg border px-2.5 py-2 text-xs font-semibold outline-none focus:border-indigo-500 ${inputCls}`}
              >
                {readyProfiles.length > 0 && (
                  <optgroup label="🟢 本機已就緒（可直接派工／協作）">
                    {readyProfiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.kind === 'cli' ? `✓ ${p.name}` : p.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {mcpPreferredProfiles.length > 0 && (
                  <optgroup label="🔌 建議改用「MCP 反向接入」（或手動填 CLI 路徑）">
                    {mcpPreferredProfiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {otherUnconfiguredProfiles.length > 0 && (
                  <optgroup label="⚙️ 其他未偵測 CLI / 待填 Key API">
                    {otherUnconfiguredProfiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>

              {activeProfile && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] opacity-70">
                    <span className="truncate">{activeProfile.description}</span>
                    {activeProfile.kind === 'cli' && activeProfile.command && (
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          activeCliInfo?.available
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : activeIsMcpPreferred
                              ? 'bg-indigo-500/15 text-indigo-500'
                              : 'bg-amber-500/15 text-amber-500'
                        }`}
                      >
                        {activeCliInfo?.available
                          ? '本機可用'
                          : activeIsMcpPreferred
                            ? '推薦 MCP'
                            : '需設路徑'}
                      </span>
                    )}
                  </div>

                  {/* Contextual Next-Step Guide */}
                  <div
                    className={`rounded-lg border px-2.5 py-2 text-[11px] leading-relaxed ${
                      isDark
                        ? 'border-indigo-500/30 bg-indigo-500/10 text-indigo-200'
                        : 'border-indigo-200 bg-indigo-50/80 text-indigo-900'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1 font-bold">
                        <HelpCircle className="h-3.5 w-3.5 text-indigo-500" />
                        下一步操作指引
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowQuickGuide((v) => !v)}
                        className="text-[10px] opacity-70 hover:opacity-100"
                      >
                        {showQuickGuide ? '收起' : '展開'}
                      </button>
                    </div>

                    {showQuickGuide && (
                      <div className="mt-1.5 space-y-1.5 opacity-90">
                        {activeProfile.kind === 'gui-handoff' ? (
                          <>
                            <div>① 先點選畫布目標節點與下方任務類型</div>
                            <div>② 按「複製任務包」並貼到豆包／WorkBuddy 視窗執行</div>
                            <div>③ 複製回覆貼入下方預覽框 → 按綠色按鈕一鍵長分支！</div>
                          </>
                        ) : activeProfile.kind === 'http-openai' ? (
                          !activeProfile.apiKey?.trim() ? (
                            <div className="flex items-center justify-between gap-2">
                              <span>尚未填入 API Key 與 Endpoint ID，填一次即永久存檔。</span>
                              <button
                                type="button"
                                onClick={() => {
                                  openEditorFor(activeProfile);
                                  setTab('profiles');
                                }}
                                className="shrink-0 rounded-md bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-indigo-500"
                              >
                                前往設定 →
                              </button>
                            </div>
                          ) : (
                            <div>
                              ① 選任務類型與輸入說明 → ② 按「派工」直接呼叫 API → ③ 預覽後插入畫布
                            </div>
                          )
                        ) : activeProfile.command && !activeCliInfo?.available ? (
                          <div className="space-y-1.5">
                            <div>
                              尚未偵測到 <code className="font-mono">{activeProfile.command}</code>
                              {activeIsMcpPreferred
                                ? '（若為桌面版軟體請勿填 .exe，建議改用「MCP 反向接入」）。'
                                : '，可自動掃描本機 CLI 或手動設定路徑。'}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setTab('profiles');
                                  void runDeepDiscovery(true);
                                }}
                                className="rounded-md bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-indigo-500"
                              >
                                🔍 深度掃描並自動填入
                              </button>
                              {activeIsMcpPreferred && (
                                <button
                                  type="button"
                                  onClick={() => setTab('mcp')}
                                  className="rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-500"
                                >
                                  改用 MCP →
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  openEditorFor(activeProfile);
                                  setTab('profiles');
                                }}
                                className="rounded-md bg-amber-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-amber-500"
                              >
                                手動設定 →
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div>
                            ① 確認上方作用節點 → ② 選任務類型並按藍色派工鍵 → ③ 預覽後點綠色鍵插入（可 Ctrl+Z 復原）
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Task Presets */}
            <div className={`space-y-2.5 rounded-xl border p-3 ${cardCls}`}>
              <div className="font-bold">任務類型</div>
              <div className="flex flex-wrap gap-1.5">
                {AGENT_TASK_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    data-agent-task-btn={preset.id}
                    onClick={() => setTask(preset.id)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                      task === preset.id
                        ? 'bg-indigo-600 text-white'
                        : isDark
                          ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                          : 'bg-white text-slate-600 hover:bg-slate-200/70'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {/* Phase 12: Multimodal Canvas + Ink Snapshot Card */}
              {task === 'organize-to-new-file' && (
                <div
                  data-agent-snapshot-card
                  className={`space-y-2 rounded-xl border p-2.5 ${
                    isDark
                      ? 'border-indigo-500/35 bg-indigo-950/30'
                      : 'border-indigo-200 bg-indigo-50/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1 text-[11px] font-bold text-indigo-500">
                      <Camera className="h-3.5 w-3.5" />
                      <span>畫布＋塗鴉多模態快照</span>
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        data-agent-recapture-snapshot
                        disabled={capturingSnapshot}
                        onClick={() => void captureCanvasSnapshot(false)}
                        title="重新擷取目前畫布與塗鴉合併高解析圖"
                        className="flex items-center gap-0.5 rounded-md bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-500 transition hover:bg-indigo-500/25 disabled:opacity-50"
                      >
                        <RefreshCw className={`h-2.5 w-2.5 ${capturingSnapshot ? 'animate-spin' : ''}`} />
                        <span>重抓</span>
                      </button>
                      <button
                        type="button"
                        data-agent-save-snapshot-file
                        disabled={capturingSnapshot}
                        onClick={() =>
                          void captureCanvasSnapshot(true).then((res) => {
                            if (res.savedPath) {
                              void navigator.clipboard?.writeText(res.savedPath).catch(() => {});
                              showToast(`📸 已存檔並複製截圖路徑：${res.savedPath}`);
                            }
                          })
                        }
                        title="將合併截圖存至 ~/.jotbrink/exports/ 並複製檔案路徑"
                        className="rounded-md bg-slate-500/15 px-1.5 py-0.5 text-[10px] font-semibold transition hover:bg-slate-500/25"
                      >
                        存檔路徑
                      </button>
                    </div>
                  </div>

                  {snapshotPngDataUrl && (
                    <div className="overflow-hidden rounded-lg border border-slate-500/20 bg-white/80 dark:bg-slate-950/80">
                      <img
                        src={snapshotPngDataUrl}
                        alt="心智圖與塗鴉合併快照"
                        className="max-h-32 w-full object-contain"
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px]">
                    <span className="opacity-80">
                      🎨 {inkReport.visibleLayers} 個顯示圖層 · {inkReport.totalStrokes} 筆塗鴉 ·{' '}
                      {Object.keys(sheet.topics).length} 個節點
                    </span>
                    <label className="inline-flex cursor-pointer items-center gap-1 font-medium">
                      <input
                        type="checkbox"
                        checked={includeSnapshotImage}
                        onChange={(e) => setIncludeSnapshotImage(e.target.checked)}
                        className="h-3 w-3 accent-indigo-600"
                      />
                      <span>附帶合併截圖</span>
                    </label>
                  </div>

                  {inkReport.totalStrokes > 0 && (
                    <details className="text-[10.5px]">
                      <summary className="cursor-pointer font-semibold text-indigo-500 opacity-85 hover:opacity-100">
                        檢視 AI 讀取到的空間塗鴉解析（圈選／箭頭對應節點）
                      </summary>
                      <pre
                        className={`mt-1.5 max-h-28 overflow-auto whitespace-pre-wrap rounded-lg border p-2 font-mono text-[10px] leading-relaxed ${inputCls}`}
                      >
                        {inkAnalysisMarkdown}
                      </pre>
                    </details>
                  )}

                  {snapshotSavedPath && (
                    <div className="truncate font-mono text-[9.5px] opacity-65" title={snapshotSavedPath}>
                      已存檔：{snapshotSavedPath}
                    </div>
                  )}
                </div>
              )}

              {recentPrompts.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-semibold opacity-60">最近使用指令（點擊帶入）：</div>
                  <div className="flex flex-wrap gap-1">
                    {recentPrompts.map((item, idx) => (
                      <button
                        key={`${item.task}-${idx}`}
                        type="button"
                        onClick={() => {
                          setTask(item.task);
                          setUserInput(item.text);
                        }}
                        title={item.text}
                        className={`max-w-[160px] truncate rounded-md border px-2 py-0.5 text-[10px] transition ${
                          isDark
                            ? 'border-slate-700 bg-slate-900 text-slate-300 hover:border-indigo-500'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-400'
                        }`}
                      >
                        {item.text}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <textarea
                rows={task === 'text-to-map' ? 5 : 3}
                value={userInput}
                onChange={(e) => setUserInput(e.target.value)}
                placeholder={currentTaskMeta.placeholder}
                className={`w-full resize-y rounded-lg border p-2.5 text-xs leading-relaxed outline-none focus:border-indigo-500 ${inputCls}`}
              />

              <div className="flex gap-2">
                {activeProfile?.kind !== 'gui-handoff' && (
                  <button
                    type="button"
                    disabled={running}
                    onClick={() => void handleRunAgent()}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2 font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-60"
                  >
                    {running ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Agent 思考中…</span>
                      </>
                    ) : (
                      <>
                        <Send className="h-3.5 w-3.5" />
                        <span>派工給 {activeProfile?.name}</span>
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleCopyHandoff()}
                  title="複製帶上下文與格式規範的任務包，貼到豆包／WorkBuddy／DSH 視窗執行"
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 font-semibold transition ${
                    activeProfile?.kind === 'gui-handoff'
                      ? 'flex-1 border-indigo-500 bg-indigo-600 text-white hover:bg-indigo-500'
                      : isDark
                        ? 'border-slate-700 bg-slate-800 hover:bg-slate-700'
                        : 'border-slate-200 bg-white hover:bg-slate-100'
                  }`}
                >
                  {copiedFlag === 'prompt' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <ClipboardCopy className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {activeProfile?.kind === 'gui-handoff' ? '複製任務包給 GUI Agent' : '複製 Prompt'}
                  </span>
                </button>
              </div>

              {runError && (
                <div className="space-y-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-[11px] text-rose-500">
                  <div className="break-words">{runError}</div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={running}
                      onClick={() => void handleRunAgent()}
                      className="rounded-md bg-rose-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                    >
                      重試一次
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(
                          `Agent: ${activeProfile?.name ?? ''}\nTask: ${task}\nError: ${runError}`
                        );
                        showToast('已複製錯誤診斷資訊');
                      }}
                      className="rounded-md border border-rose-500/40 px-2 py-1 text-[10px] font-semibold hover:bg-rose-500/15"
                    >
                      複製錯誤診斷
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Result Preview & One-Click Insert */}
            <div className={`space-y-2 rounded-xl border p-3 ${cardCls}`}>
              <div className="flex items-center justify-between">
                <span className="font-bold">Agent 回覆預覽（或直接貼上回覆）</span>
                {lastDurationMs !== null && (
                  <span className="font-mono text-[10px] opacity-60">
                    {(lastDurationMs / 1000).toFixed(1)}s
                  </span>
                )}
              </div>

              <textarea
                data-agent-preview-textarea
                rows={7}
                value={previewMarkdown}
                onChange={(e) => setPreviewMarkdown(e.target.value)}
                placeholder={
                  task === 'organize-to-new-file'
                    ? 'Agent 整理好的全新心智圖 Markdown 會出現在此，\n您也可以直接貼上外部 AI 回覆：\n# 整理後專案規劃\n- 核心目標\n  - [ ] 完成第一階段里程碑 #重點'
                    : 'Agent 回覆會自動出現在此，\n您也可以把豆包 / WorkBuddy / DSH 的 Markdown 回覆直接貼在這裡：\n- 子主題 A\n  - 細節 1\n- [ ] 待辦事項 #重點'
                }
                className={`w-full resize-y rounded-lg border p-2.5 font-mono text-[11px] leading-relaxed outline-none focus:border-indigo-500 ${inputCls}`}
              />

              {task === 'organize-to-new-file' && (
                <div className="flex items-center gap-1.5">
                  <span className="shrink-0 text-[11px] font-semibold opacity-70">新檔名稱</span>
                  <input
                    data-agent-new-wb-name
                    value={newWorkbookName}
                    onChange={(e) => setNewWorkbookName(e.target.value)}
                    placeholder={`${workbook.name}（AI 整理版）`}
                    className={`min-w-0 flex-1 rounded-lg border px-2 py-1 text-xs outline-none focus:border-indigo-500 ${inputCls}`}
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] opacity-65">
                  {parsedPreviewForest.length > 0
                    ? `已解析 ${parsedPreviewForest.length} 個頂層分支`
                    : '尚無可匯入內容'}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    data-agent-create-new-workbook
                    disabled={parsedPreviewForest.length === 0}
                    onClick={() => void handleCreateNewWorkbookFromPreview()}
                    title="建立一份全新的獨立心智圖檔案（原始檔案與所有手繪塗鴉完整保留）"
                    className={`flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold transition disabled:opacity-40 ${
                      task === 'organize-to-new-file'
                        ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                        : isDark
                          ? 'border border-indigo-500/40 bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25'
                          : 'border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                    }`}
                  >
                    <FilePlus2 className="h-3.5 w-3.5" />
                    <span>建立為新檔案</span>
                  </button>
                  <button
                    type="button"
                    data-agent-insert-branch
                    disabled={parsedPreviewForest.length === 0}
                    onClick={handleInsertPreview}
                    className="flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-40"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>插入至「{targetTopic?.title?.slice(0, 8) || '選取節點'}」</span>
                  </button>
                </div>
              </div>
            </div>
          </>
        )}

        {tab === 'profiles' && (
          <>
            {/* Top Auto-Discovery & Auto-Fill Card */}
            <div className={`space-y-2 rounded-xl border p-3 ${cardCls}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold">本機 CLI 自動偵測與設定</span>
                <button
                  type="button"
                  onClick={() =>
                    openEditorFor({
                      id: `custom-${nanoid(6)}`,
                      name: '自訂 Agent',
                      kind: 'cli',
                      command: '',
                      args: ['-p', '{{prompt}}'],
                      passPromptViaStdin: false,
                    })
                  }
                  className="flex items-center gap-1 rounded-md bg-slate-500/15 px-2 py-1 text-[11px] font-semibold hover:bg-slate-500/25"
                >
                  <Plus className="h-3 w-3" />
                  新增
                </button>
              </div>

              <button
                type="button"
                data-agent-auto-discover
                disabled={detectingCli}
                onClick={() => void runDeepDiscovery(true)}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-500 disabled:opacity-60"
              >
                {detectingCli ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>深度掃描 PATH 與本機熱點目錄中…</span>
                  </>
                ) : (
                  <>
                    <Search className="h-3.5 w-3.5" />
                    <span>
                      深度掃描本機 CLI 並自動填入
                      {pendingAutoFillCount > 0 ? `（可補齊 ${pendingAutoFillCount} 項）` : ''}
                    </span>
                  </>
                )}
              </button>

              {autoFillSummary && (
                <div className="flex items-start gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2 text-[11px] leading-relaxed text-emerald-600 dark:text-emerald-300">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{autoFillSummary}</span>
                </div>
              )}

              {!autoFillSummary && discoveredClis.length > 0 && pendingAutoFillCount > 0 && (
                <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 p-2 text-[11px] leading-relaxed text-indigo-600 dark:text-indigo-200">
                  ✨ 已初步發現{' '}
                  <strong>
                    {discoveredClis.map((d) => d.name.replace(/\s*CLI$/, '')).join('、')}
                  </strong>
                  ，點上方按鈕即可一鍵補齊完整執行檔路徑、版本與最佳參數！
                </div>
              )}

              <div className="flex items-center justify-between text-[10px] opacity-65">
                <span className="truncate font-mono text-emerald-500">
                  {configFilePath ? `設定檔：${configFilePath}` : '同步至 ~/.jotbrink/settings.json'}
                </span>
                {scannedDirsCount > 0 && (
                  <span className="shrink-0">掃描 {scannedDirsCount} 個目錄</span>
                )}
              </div>
            </div>

            {/* Built-in 30-second Filling Guide & Pitfall Warning */}
            <div
              className={`rounded-xl border px-3 py-2.5 text-[11px] leading-relaxed ${
                isDark
                  ? 'border-sky-500/30 bg-sky-500/10 text-sky-100'
                  : 'border-sky-200 bg-sky-50/80 text-sky-950'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-bold">
                  <BookOpen className="h-3.5 w-3.5 text-sky-500" />
                  30 秒填寫說明與避坑提示
                </span>
                <button
                  type="button"
                  onClick={() => setShowProfileGuide((v) => !v)}
                  className="text-[10px] opacity-70 hover:opacity-100"
                >
                  {showProfileGuide ? '收起' : '展開'}
                </button>
              </div>
              {showProfileGuide && (
                <ul className="mt-1.5 space-y-1 opacity-90">
                  <li>
                    • <strong>最懶作法</strong>：直接按上方<strong>「深度掃描本機 CLI 並自動填入」</strong>，掃到後點卡片上的 <strong>「測試」</strong> 驗證即可用。
                  </li>
                  <li>
                    • <strong>⚠️ 重要避坑</strong>：純桌面 GUI 軟體（WorkBuddy 桌面版、豆包 App）<strong>切勿</strong>把 <code className="font-mono">.exe</code> 填進 CLI，請改用 <strong>MCP 反向接入</strong> 或 <strong>GUI 協作交接</strong>。
                  </li>
                  <li>
                    • <strong>stdin 口訣</strong>：參數裡有寫 <code className="font-mono">{'{{prompt}}'}</code>（如 <code className="font-mono">-p {'{{prompt}}'}</code>）就<strong>不勾</strong> stdin；沒寫（如 <code className="font-mono">codex exec -</code>）就<strong>勾選</strong> stdin。
                  </li>
                </ul>
              )}
            </div>

            {editingProfile ? (
              <div className={`space-y-3 rounded-xl border p-3.5 ${cardCls}`}>
                <div className="flex items-center justify-between font-bold">
                  <span>編輯 Agent 設定檔</span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingProfile(null);
                      setHelpOutput(null);
                      setHelpError(null);
                    }}
                    className="text-[11px] opacity-65 hover:opacity-100"
                  >
                    取消
                  </button>
                </div>

                {/* Quick Preset Selector */}
                <div
                  className={`rounded-lg border p-2 ${
                    isDark ? 'border-indigo-500/30 bg-indigo-500/10' : 'border-indigo-200 bg-indigo-50/60'
                  }`}
                >
                  <label className="mb-1 flex items-center gap-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-300">
                    <Wand2 className="h-3 w-3" />
                    <span>套用常見工具範本（自動填好正確參數與 stdin）</span>
                  </label>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      handleApplyPreset(e.target.value);
                      e.target.value = '';
                    }}
                    className={`w-full rounded-lg border px-2 py-1.5 text-xs outline-none ${inputCls}`}
                  >
                    <option value="">— 選擇工具一鍵套用範本 —</option>
                    <optgroup label="本機 CLI 工具">
                      {AGENT_CLI_REGISTRY.map((c) => {
                        const found = discoveredClis.some((d) => d.profileId === c.profileId);
                        return (
                          <option key={c.profileId} value={c.profileId}>
                            {c.name}
                            {found ? ' ✓本機已偵測' : ''}
                          </option>
                        );
                      })}
                    </optgroup>
                    <optgroup label="HTTP OpenAI 相容 API">
                      {AGENT_HTTP_PRESETS.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                  {editingPresetMeta?.usageTip && (
                    <div className="mt-1.5 text-[10px] leading-relaxed opacity-85">
                      💡 {editingPresetMeta.usageTip}
                    </div>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold opacity-75">顯示名稱</label>
                  <input
                    value={editingProfile.name}
                    onChange={(e) =>
                      setEditingProfile({ ...editingProfile, name: e.target.value })
                    }
                    className={`w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none ${inputCls}`}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold opacity-75">接入型態</label>
                  <select
                    value={editingProfile.kind}
                    onChange={(e) =>
                      setEditingProfile({
                        ...editingProfile,
                        kind: e.target.value as AgentProfileKind,
                      })
                    }
                    className={`w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none ${inputCls}`}
                  >
                    <option value="cli">方案 A：本機 CLI 指令（Claude / Gemini / Hermes / Codex 等）</option>
                    <option value="http-openai">方案 C：OpenAI 相容 HTTP API（豆包方舟 / DeepSeek）</option>
                    <option value="gui-handoff">方案 C：GUI 協作交接</option>
                  </select>
                </div>

                {editingProfile.kind === 'cli' && (
                  <>
                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <label className="text-[11px] font-semibold opacity-75">
                          CLI 指令或完整執行檔路徑
                        </label>
                        <button
                          type="button"
                          disabled={loadingHelp}
                          onClick={() => void handleProbeHelp(editingProfile.command ?? '')}
                          className="flex items-center gap-1 rounded bg-slate-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-500 hover:bg-slate-500/25 disabled:opacity-50"
                        >
                          {loadingHelp ? (
                            <Loader2 className="h-2.5 w-2.5 animate-spin" />
                          ) : (
                            <BookOpen className="h-2.5 w-2.5" />
                          )}
                          <span>讀取 --help</span>
                        </button>
                      </div>
                      <input
                        value={editingProfile.command ?? ''}
                        onChange={(e) =>
                          setEditingProfile({ ...editingProfile, command: e.target.value })
                        }
                        placeholder="在 PATH 內填 claude / hermes；或填完整 .exe/.ps1 路徑"
                        className={`w-full rounded-lg border px-2.5 py-1.5 font-mono text-xs outline-none ${inputCls}`}
                      />
                      <div className="mt-1 text-[10px] opacity-60">
                        只適用於支援「單次文字輸出後結束」的 CLI 工具；不確定參數可點右上「讀取 --help」。
                      </div>
                    </div>

                    {helpError && (
                      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-[10px] text-amber-600 dark:text-amber-300">
                        {helpError}
                      </div>
                    )}

                    {helpOutput && (
                      <div className={`rounded-lg border p-2 ${inputCls}`}>
                        <div className="mb-1 flex items-center justify-between text-[10px] font-bold">
                          <span className="truncate font-mono text-emerald-500">
                            {helpOutput.path} --help
                          </span>
                          <button
                            type="button"
                            onClick={() => setHelpOutput(null)}
                            className="opacity-65 hover:opacity-100"
                          >
                            關閉
                          </button>
                        </div>
                        <pre className="max-h-40 overflow-auto whitespace-pre-wrap font-mono text-[10px] leading-relaxed opacity-85">
                          {helpOutput.text}
                        </pre>
                      </div>
                    )}

                    <div>
                      <label className="mb-1 block text-[11px] font-semibold opacity-75">
                        參數列表（以空白分隔，{'{{prompt}}'} 代表提示詞位置）
                      </label>
                      <input
                        value={editingArgsText}
                        onChange={(e) =>
                          setEditingProfile({
                            ...editingProfile,
                            args: e.target.value.trim() ? e.target.value.trim().split(/\s+/) : [],
                          })
                        }
                        placeholder="-p {{prompt}} 或 exec -"
                        className={`w-full rounded-lg border px-2.5 py-1.5 font-mono text-xs outline-none ${inputCls}`}
                      />
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {[
                          { label: '-p {{prompt}}', args: ['-p', '{{prompt}}'], stdin: false },
                          { label: 'exec - (stdin)', args: ['exec', '-'], stdin: true },
                          { label: 'run {{prompt}}', args: ['run', '{{prompt}}'], stdin: false },
                          {
                            label: 'chat -q {{prompt}} -Q',
                            args: ['chat', '-q', '{{prompt}}', '-Q'],
                            stdin: false,
                          },
                        ].map((chip) => (
                          <button
                            key={chip.label}
                            type="button"
                            onClick={() =>
                              setEditingProfile({
                                ...editingProfile,
                                args: chip.args,
                                passPromptViaStdin: chip.stdin,
                              })
                            }
                            className="rounded border border-slate-400/30 px-1.5 py-0.5 font-mono text-[10px] opacity-75 hover:border-indigo-500 hover:text-indigo-500 hover:opacity-100"
                          >
                            {chip.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="flex items-center gap-2 text-[11px]">
                        <input
                          type="checkbox"
                          checked={Boolean(editingProfile.passPromptViaStdin)}
                          onChange={(e) =>
                            setEditingProfile({
                              ...editingProfile,
                              passPromptViaStdin: e.target.checked,
                            })
                          }
                          className="accent-indigo-600"
                        />
                        <span>透過標準輸入（stdin）傳入 Prompt</span>
                      </label>
                      <div className="text-[10px] opacity-60">
                        口訣：參數中<strong>沒寫</strong> <code className="font-mono">{'{{prompt}}'}</code>（如 <code className="font-mono">exec -</code>）才勾選。
                      </div>
                      {editingProfile.passPromptViaStdin && editingHasPromptPlaceholder && (
                        <div className="flex items-center gap-1 text-[10px] text-amber-500">
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          <span>參數已包含 {'{{prompt}}'}，通常不需要同時勾選 stdin。</span>
                        </div>
                      )}
                    </div>
                  </>
                )}

                {editingProfile.kind === 'http-openai' && (
                  <>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold opacity-75">
                        API Base URL
                      </label>
                      <input
                        value={editingProfile.baseUrl ?? ''}
                        onChange={(e) =>
                          setEditingProfile({ ...editingProfile, baseUrl: e.target.value })
                        }
                        placeholder="https://ark.cn-beijing.volces.com/api/v3"
                        className={`w-full rounded-lg border px-2.5 py-1.5 font-mono text-xs outline-none ${inputCls}`}
                      />
                      <div className="mt-0.5 text-[10px] opacity-60">
                        填到 /v1 或 /api/v3 即可，系統會自動補上 /chat/completions。
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold opacity-75">
                        Model / Endpoint ID
                      </label>
                      <input
                        value={editingProfile.model ?? ''}
                        onChange={(e) =>
                          setEditingProfile({ ...editingProfile, model: e.target.value })
                        }
                        placeholder="ep-xxxxxxxx 或 deepseek-chat"
                        className={`w-full rounded-lg border px-2.5 py-1.5 font-mono text-xs outline-none ${inputCls}`}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold opacity-75">
                        API Key（僅存於本機 ~/.jotbrink/settings.json）
                      </label>
                      <input
                        type="password"
                        value={editingProfile.apiKey ?? ''}
                        onChange={(e) =>
                          setEditingProfile({ ...editingProfile, apiKey: e.target.value })
                        }
                        placeholder="sk-..."
                        className={`w-full rounded-lg border px-2.5 py-1.5 font-mono text-xs outline-none ${inputCls}`}
                      />
                    </div>
                  </>
                )}

                {testResults[editingProfile.id] && (
                  <div
                    className={`rounded-lg border px-2.5 py-2 text-[11px] leading-relaxed ${
                      testResults[editingProfile.id].ok
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                        : 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300'
                    }`}
                  >
                    <div className="font-bold">
                      {testResults[editingProfile.id].ok
                        ? `✅ ${testResults[editingProfile.id].message}`
                        : `❌ ${testResults[editingProfile.id].message}`}
                    </div>
                    {testResults[editingProfile.id].preview && (
                      <div className="mt-0.5 truncate font-mono text-[10px] opacity-80">
                        回覆：{testResults[editingProfile.id].preview}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex gap-2">
                  {editingProfile.kind !== 'gui-handoff' && (
                    <button
                      type="button"
                      disabled={testingProfileId === editingProfile.id}
                      onClick={() => void handleTestProfile(editingProfile)}
                      className={`flex items-center justify-center gap-1 rounded-xl border px-3 py-2 font-semibold transition disabled:opacity-50 ${
                        isDark
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                          : 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      }`}
                    >
                      {testingProfileId === editingProfile.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <FlaskConical className="h-3.5 w-3.5" />
                      )}
                      <span>試跑測試</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      upsertAgentProfile(editingProfile);
                      setEditingProfile(null);
                      setHelpOutput(null);
                      setHelpError(null);
                      showToast(`已儲存 Agent「${editingProfile.name}」至本機設定檔`);
                      void runDeepDiscovery(false);
                    }}
                    className="flex-1 rounded-xl bg-indigo-600 py-2 font-semibold text-white hover:bg-indigo-500"
                  >
                    儲存設定檔
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Group 1: Ready to use */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                    <span>🟢 本機已就緒（{readyProfiles.length}）</span>
                  </div>
                  <div className="space-y-2">
                    {readyProfiles.map((p) => renderProfileCard(p, false))}
                  </div>
                </div>

                {/* Group 2: MCP / GUI preferred */}
                {mcpPreferredProfiles.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                      🔌 推薦走 MCP 反向接入（{mcpPreferredProfiles.length}）
                    </div>
                    <div className="space-y-2">
                      {mcpPreferredProfiles.map((p) => renderProfileCard(p, true))}
                    </div>
                  </div>
                )}

                {/* Group 3: Collapsible unconfigured CLIs / HTTP APIs */}
                {otherUnconfiguredProfiles.length > 0 && (
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => setShowUnconfigured((v) => !v)}
                      className="flex w-full items-center justify-between rounded-lg bg-slate-500/10 px-2.5 py-1.5 text-[11px] font-semibold opacity-80 hover:opacity-100"
                    >
                      <span className="flex items-center gap-1">
                        {showUnconfigured ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                        <span>
                          尚未偵測到的 CLI / 待填 Key 的 API（{otherUnconfiguredProfiles.length}）
                        </span>
                      </span>
                      <span className="text-[10px] opacity-70">
                        {showUnconfigured ? '收起' : '展開設定'}
                      </span>
                    </button>
                    {showUnconfigured && (
                      <div className="space-y-2">
                        {otherUnconfiguredProfiles.map((p) => renderProfileCard(p, false))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {tab === 'mcp' && (
          <>
            <div className={`rounded-xl border p-3.5 ${cardCls}`}>
              <div className="flex items-center justify-between">
                <span className="font-bold">Jotbrink 本機 MCP Server（方案 B）</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    bridgeConnected
                      ? 'bg-emerald-500/15 text-emerald-500'
                      : 'bg-amber-500/15 text-amber-500'
                  }`}
                >
                  {bridgeConnected ? '🟢 即時通道已連線' : '連線中…'}
                </span>
              </div>
              <p className="mt-1.5 leading-relaxed opacity-75">
                將以下 MCP 設定加入{' '}
                <strong>Antigravity、Codex、OpenCode、DSH 或騰訊 WorkBuddy</strong>
                ，即可直接在您平常工作的 Agent 對話框中讀寫目前開啟的 Jotbrink 畫布並即時熱更新！
              </p>

              <div
                data-mcp-routing-status
                className={`mt-2.5 rounded-lg border px-2.5 py-2 text-[11px] leading-relaxed ${
                  isDark
                    ? 'border-indigo-500/30 bg-indigo-950/35 text-indigo-200'
                    : 'border-indigo-200 bg-indigo-50/90 text-indigo-900'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-1 font-bold">
                  <span className="truncate">🎯 精準鎖定：「{workbook.name}」</span>
                  <span className="shrink-0 font-mono text-[10px] opacity-85">
                    Rev #{workbook.revision ?? 0} · {collabStatus.connectedClients} 視窗
                  </span>
                </div>
                <div className="mt-0.5 text-[10px] opacity-80">
                  L2 伺服器權威排隊＋精準 <code className="font-mono">workbookId</code> 路由：多檔多視窗絕不誤播，寫入前自動建立磁碟安全備份。
                </div>
              </div>

              <pre
                className={`mt-2.5 max-h-48 overflow-auto rounded-lg border p-2.5 font-mono text-[10px] leading-relaxed ${inputCls}`}
              >
                {mcpSnippet}
              </pre>

              <div className="mt-2.5 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(mcpSnippet);
                    setCopiedFlag('mcp');
                    showToast('已複製 MCP 設定 JSON！');
                    setTimeout(() => setCopiedFlag(null), 2000);
                  }}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2 font-semibold text-white hover:bg-indigo-500"
                >
                  {copiedFlag === 'mcp' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <ClipboardCopy className="h-3.5 w-3.5" />
                  )}
                  <span>複製 MCP 設定 JSON</span>
                </button>

                <button
                  type="button"
                  data-mcp-sync-preview-btn
                  disabled={capturingSnapshot}
                  onClick={() =>
                    void captureCanvasSnapshot(true).then((res) => {
                      if (res.pngDataUrl) {
                        showToast('📸 已同步高解析畫布＋塗鴉快照至 MCP，外部多模態 Agent 可直接讀取！');
                      }
                    })
                  }
                  title="將目前畫布與手繪塗鴉轉為高解析 PNG 同步給 MCP（jotbrink_export_canvas_snapshot）"
                  className={`flex items-center gap-1 rounded-xl border px-2.5 py-2 font-semibold transition disabled:opacity-50 ${
                    isDark
                      ? 'border-slate-700 bg-slate-800 hover:bg-slate-700'
                      : 'border-slate-200 bg-white hover:bg-slate-100'
                  }`}
                >
                  <Camera className="h-3.5 w-3.5 text-indigo-500" />
                  <span>同步截圖</span>
                </button>

                <button
                  type="button"
                  data-mcp-test-write
                  onClick={() => void handleSimulateExternalMcpWrite()}
                  title="透過本機 L2 Bridge 模擬外部 MCP Agent 精準寫入本檔案分支"
                  className={`flex items-center gap-1 rounded-xl border px-2.5 py-2 font-semibold transition ${
                    isDark
                      ? 'border-slate-700 bg-slate-800 hover:bg-slate-700'
                      : 'border-slate-200 bg-white hover:bg-slate-100'
                  }`}
                >
                  <Play className="h-3.5 w-3.5 text-emerald-500" />
                  <span>測試</span>
                </button>
              </div>
            </div>

            <div className={`space-y-1.5 rounded-xl border p-3.5 ${cardCls}`}>
              <div className="flex items-center justify-between">
                <span className="font-bold">Jotbrink MCP v1.0（共 15 支全功能工具）</span>
                <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-500">
                  v1.0.0
                </span>
              </div>
              {[
                ['jotbrink_list_open_workbooks', '列出所有開啟中與磁碟心智圖、畫布數、塗鴉層數與版本號'],
                ['jotbrink_get_active_map', '讀取完整大綱、指定分頁、節點屬性、外框/關聯線與塗鴉語意分析'],
                ['jotbrink_search_workbook', '跨畫布關鍵字、未完成任務、連結/影片、備註與 #標籤檢索'],
                ['jotbrink_create_workbook', '建立全新獨立心智圖檔案並自動開啟分頁（AI 整理新檔核心）'],
                ['jotbrink_create_sheet', '新增畫布分頁並直接填入 Markdown 與指定架構'],
                ['jotbrink_add_branches', '無衝突插入多層 Markdown 分支／任務／標籤（寫入前自動備份）'],
                ['jotbrink_add_links', '批次新增網頁／YouTube／Bilibili 連結並自動抓縮圖標題'],
                ['jotbrink_update_topic', '單點或批次更新標題、備註、任務、增刪標籤、標記、樣式、氣泡與邏輯側向'],
                ['jotbrink_organize_topics', '重組結構：移動換父／排序、脫離或新增自由主題、刪除節點'],
                ['jotbrink_manage_labels', '全檔標籤統計、全檔同步更名／自動合併去重、全檔移除'],
                ['jotbrink_manage_annotations', '新增／修改／移除關聯線、外框與概要'],
                ['jotbrink_switch_view', '切換心智圖／左右邏輯圖／折曲線／樹狀圖表／主題／手繪風／畫布分頁'],
                ['jotbrink_export_canvas_snapshot', '匯出畫布＋塗鴉合併視覺圖（SVG/PNG）＋空間圈選／箭頭對應解析'],
                ['jotbrink_manage_ink_layers', '管理塗鴉層（顯隱／鎖定／改名／調序／刪除）與 AI 自動繪製標註框／箭頭'],
                ['jotbrink_apply_theme_palette', '依 HEX 色票或 Coolors 連結自動生成並套用 WCAG 自訂色票主題'],
              ].map(([name, desc]) => (
                <div key={name} className="rounded-lg bg-slate-500/10 px-2.5 py-1.5">
                  <div className="font-mono text-[11px] font-bold text-indigo-500">{name}</div>
                  <div className="text-[11px] opacity-70">{desc}</div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </aside>
  );
};
