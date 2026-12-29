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
  applyDiscoveredAgentsToProfiles,
  findCliRegistryEntry,
  getLocalizedAgentPreset,
  getLocalizedAgentPresets,
  isAgentProfileReady,
  type CliDetectInfo,
  type DiscoveredCliAgent,
} from '../../core/agentRegistry';
import {
  buildAgentPrompts,
  getAgentTaskOptions,
  type AgentTaskKind,
} from '../../core/agentPrompts';
import {
  analyzeSheetInkAnnotations,
  formatInkAnalysisMarkdown,
} from '../../core/inkAnalysis';
import { computeSheetLayout } from '../../core/layout/mindMapLayout';
import {
  getAgentProfileDescription,
  getAgentProfileDisplayName,
} from '../../core/linkDisplay';
import { getActiveSheet } from '../../core/treeOps';
import type { AgentProfile, AgentProfileKind } from '../../core/types';
import { useI18n } from '../../i18n';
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
  const { t, locale } = useI18n();
  const listSep = t('agent.listSeparator');
  const localizedPresets = useMemo(() => getLocalizedAgentPresets(locale), [locale]);
  const taskOptions = useMemo(() => getAgentTaskOptions(locale), [locale]);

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
  const [detectedBundledMcpServerPath, setDetectedBundledMcpServerPath] = useState<string | null>(null);
  const [bundledMcpReady, setBundledMcpReady] = useState<boolean>(false);
  const [detectedProjectRoot, setDetectedProjectRoot] = useState<string | null>(null);

  // Discovery & detection state
  const [cliStatus, setCliStatus] = useState<Record<string, CliDetectInfo>>({});
  const [discoveredClis, setDiscoveredClis] = useState<DiscoveredCliAgent[]>([]);
  const [scannedDirsCount, setScannedDirsCount] = useState<number>(0);
  const [detectingCli, setDetectingCli] = useState(false);
  const [autoFillSummary, setAutoFillSummary] = useState<string | null>(null);

  // UI toggles
  const [mcpConfigFormat, setMcpConfigFormat] = useState<'standard' | 'opencode'>('standard');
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
  const inkAnalysisMarkdown = useMemo(
    () => formatInkAnalysisMarkdown(inkReport, locale),
    [inkReport, locale]
  );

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
      setNewWorkbookName(t('agent.newWorkbookDefaultName', { name: workbook.name }));
    }
  }, [open, workbook.name, t]);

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
          const msg = t('agent.discover.noneSummary', {
            dirs: data.scannedDirs?.length ?? 0,
          });
          setAutoFillSummary(msg);
          showToast(t('agent.discover.noneToast'));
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
        const namesList = nextDiscovered
          .map((d) =>
            getAgentProfileDisplayName({ id: d.profileId, name: d.name }, locale).replace(
              /\s*CLI$/,
              ''
            )
          )
          .join(listSep);
        const msg =
          changed.length > 0
            ? t('agent.discover.updatedSummary', {
                dirs: data.scannedDirs?.length ?? 0,
                count: nextDiscovered.length,
                names: namesList,
              })
            : t('agent.discover.upToDateSummary', {
                count: nextDiscovered.length,
                names: namesList,
              });
        setAutoFillSummary(msg);
        showToast(
          t('agent.discover.readyToast', {
            count: nextDiscovered.length,
            names: namesList,
          })
        );
      }
    } catch {
      if (autoFill) {
        showToast(t('agent.discover.failedToast'));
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
        .then(
          (
            data: {
              mcpServerPath?: string;
              bundledMcpServerPath?: string;
              bundledMcpReady?: boolean;
              projectRoot?: string;
            } | null
          ) => {
            if (data?.mcpServerPath?.trim()) {
              setDetectedMcpServerPath(data.mcpServerPath.trim());
            }
            if (data?.bundledMcpServerPath?.trim()) {
              setDetectedBundledMcpServerPath(data.bundledMcpServerPath.trim());
            }
            setBundledMcpReady(Boolean(data?.bundledMcpReady));
            if (data?.projectRoot?.trim()) {
              setDetectedProjectRoot(data.projectRoot.trim());
            }
          }
        )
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

  const activeProfileName = activeProfile
    ? getAgentProfileDisplayName(activeProfile, locale)
    : '';
  const activeProfileDesc = activeProfile
    ? getAgentProfileDescription(activeProfile, locale)
    : '';
  const currentTaskMeta = taskOptions.find((item) => item.id === task) ?? taskOptions[0];

  const prompts = buildAgentPrompts({
    sheet,
    selectedTopicId: targetTopicId,
    task,
    userInput,
    customSystemNote: activeProfile?.systemPrompt,
    inkAnalysisMarkdown: task === 'organize-to-new-file' ? inkAnalysisMarkdown : undefined,
    snapshotImagePath: task === 'organize-to-new-file' ? snapshotSavedPath : null,
    locale,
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
        throw new Error(data.error || t('agent.run.failedHttp', { status: res.status }));
      }
      if (data.snapshotImagePath) {
        setSnapshotSavedPath(data.snapshotImagePath);
      }
      setPreviewMarkdown(data.output ?? '');
      setLastDurationMs(data.durationMs ?? null);
      showToast(
        task === 'organize-to-new-file'
          ? t('agent.run.organizedToast', { name: activeProfileName })
          : t('agent.run.completedToast', { name: activeProfileName })
      );
    } catch (err) {
      setRunError(err instanceof Error ? err.message : t('agent.run.failedFallback'));
    } finally {
      endAgentTask();
      setRunning(false);
    }
  };

  const handleTestProfile = async (profile: AgentProfile) => {
    const profileDisplayName = getAgentProfileDisplayName(profile, locale);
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
        throw new Error(data.error || t('agent.test.failedHttp', { status: res.status }));
      }
      const durationSec = data.durationMs ? `${(data.durationMs / 1000).toFixed(1)}s` : '';
      setTestResults((prev) => ({
        ...prev,
        [profile.id]: {
          ok: true,
          message: durationSec
            ? t('agent.test.passedDuration', { duration: durationSec })
            : t('agent.test.passed'),
          preview: data.outputPreview,
          durationMs: data.durationMs,
        },
      }));
      showToast(t('agent.test.successToast', { name: profileDisplayName }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('agent.test.failedFallback');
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
      setHelpError(t('agent.help.emptyCommand'));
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
        throw new Error(data.error || t('agent.help.failed'));
      }
      setHelpOutput({
        path: data.resolvedPath ?? trimmed,
        text: data.helpText ?? '',
      });
    } catch (err) {
      setHelpError(err instanceof Error ? err.message : t('agent.help.failed'));
    } finally {
      setLoadingHelp(false);
    }
  };

  const handleApplyPreset = (presetKey: string) => {
    if (!editingProfile || !presetKey) return;
    setHelpOutput(null);
    setHelpError(null);

    const cliPreset = localizedPresets.cli.find((c) => c.profileId === presetKey);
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

    const httpPreset = localizedPresets.http.find((h) => h.id === presetKey);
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
            locale,
          }).handoffText;
        }
      }
      await navigator.clipboard.writeText(textToCopy);
      setCopiedFlag('prompt');
      showToast(
        task === 'organize-to-new-file'
          ? t('agent.handoff.copiedOrganizeToast')
          : t('agent.handoff.copiedToast')
      );
      setTimeout(() => setCopiedFlag(null), 2200);
    } catch {
      showToast(t('agent.handoff.copyFailedToast'));
    }
  };

  const handleInsertPreview = () => {
    if (!previewMarkdown.trim()) return;
    void createSafetySnapshot(
      'pre-agent',
      t('agent.snapshot.preInsert', {
        name: activeProfileName || t('agent.assistantFallback'),
      }),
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
    const finalName =
      newWorkbookName.trim() || t('agent.newWorkbookDefaultName', { name: workbook.name });
    const created = await createWorkbookFromMarkdown(finalName, previewMarkdown);
    if (!created) return;
    setPreviewMarkdown('');
    setUserInput('');
  };

  const mcpServerEntry =
    bundledMcpReady && detectedBundledMcpServerPath
      ? {
          command: 'node',
          args: [detectedBundledMcpServerPath],
          ...(detectedProjectRoot ? { cwd: detectedProjectRoot } : {}),
          env: {
            JOTBRINK_URL: window.location.origin,
          },
        }
      : {
          command: 'npx',
          args: ['tsx', detectedMcpServerPath],
          ...(detectedProjectRoot ? { cwd: detectedProjectRoot } : {}),
          env: {
            JOTBRINK_URL: window.location.origin,
          },
        };

  const mcpStandardSnippet = JSON.stringify(
    {
      mcpServers: {
        jotbrink: mcpServerEntry,
      },
    },
    null,
    2
  );

  const mcpOpenCodeSnippet = JSON.stringify(
    {
      mcp: {
        jotbrink: {
          type: 'local',
          command:
            bundledMcpReady && detectedBundledMcpServerPath
              ? ['node', detectedBundledMcpServerPath]
              : ['npx', 'tsx', detectedMcpServerPath],
          environment: {
            JOTBRINK_URL: window.location.origin,
          },
          enabled: true,
        },
      },
    },
    null,
    2
  );

  const mcpSnippet =
    mcpConfigFormat === 'opencode' ? mcpOpenCodeSnippet : mcpStandardSnippet;

  const handleSimulateExternalMcpWrite = async () => {
    try {
      const res = await fetch('/api/bridge/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'add_markdown_branches',
          source: t('agent.mcp.probeSource'),
          workbookId: workbook.id,
          payload: {
            parentTopicId: targetTopicId,
            markdown: t('agent.mcp.probeMarkdown'),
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
        showToast(t('agent.mcp.writtenToDiskToast', { rev: data.revision ?? 1 }));
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('agent.mcp.simulateFailedToast'));
    }
  };

  const openEditorFor = (profile: AgentProfile) => {
    setEditingProfile({
      ...profile,
      name: getAgentProfileDisplayName(profile, locale),
      description: getAgentProfileDescription(profile, locale),
    });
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
    ? getLocalizedAgentPreset(editingProfile.command || editingProfile.id, locale)
    : undefined;
  const editingArgsText = (editingProfile?.args ?? []).join(' ');
  const editingHasPromptPlaceholder = editingArgsText.includes('{{prompt}}');

  const renderProfileCard = (p: AgentProfile, showMcpShortcut = false) => {
    const cliInfo = p.kind === 'cli' && p.command ? cliStatus[p.command] : undefined;
    const testRes = testResults[p.id];
    const isTesting = testingProfileId === p.id;
    const versionText = cliInfo?.version || p.detectedVersion;
    const displayName = getAgentProfileDisplayName(p, locale);
    const displayDesc = getAgentProfileDescription(p, locale);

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
                <Globe className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
              ) : (
                <Cpu className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
              )}
              <span className="truncate font-bold">{displayName}</span>
              {cliInfo?.available && (
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-500">
                  {t('agent.badge.ready')}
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
                  ? `${p.baseUrl ?? ''} · ${p.model ?? ''} · ${
                      p.apiKey?.trim() ? t('agent.profile.keySet') : t('agent.profile.keyMissing')
                    }`
                  : t('agent.profile.guiSubtitle')}
            </div>
            {displayDesc && (
              <div className="mt-0.5 line-clamp-2 text-[10px] opacity-60">{displayDesc}</div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {showMcpShortcut && (
              <button
                type="button"
                onClick={() => setTab('mcp')}
                className="rounded-md bg-indigo-500/15 px-2 py-1 text-[10px] font-semibold text-indigo-500 hover:bg-indigo-500/25"
              >
                {t('agent.profile.useMcpBtn')}
              </button>
            )}
            {p.kind !== 'gui-handoff' && (
              <button
                type="button"
                disabled={isTesting}
                onClick={() => void handleTestProfile(p)}
                title={t('agent.profile.testTitle')}
                className="flex items-center gap-0.5 rounded-md bg-emerald-500/15 px-1.5 py-1 text-[10px] font-semibold text-emerald-600 hover:bg-emerald-500/25 disabled:opacity-50 dark:text-emerald-400"
              >
                {isTesting ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <FlaskConical className="h-3 w-3" />
                )}
                <span>{t('agent.profile.testBtn')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => openEditorFor(p)}
              className="rounded-md bg-slate-500/15 px-2 py-1 text-[11px] font-medium hover:bg-slate-500/25"
            >
              {t('common.edit')}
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
              <div className="mt-0.5 truncate font-mono opacity-80">
                {t('agent.test.replyPrefix', { preview: testRes.preview })}
              </div>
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
          <span className="text-sm font-bold">{t('agent.header.title')}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title={t('agent.header.closeTitle')}
          className="rounded-lg p-1 opacity-65 transition hover:bg-slate-500/15 hover:opacity-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Mode Tabs */}
      <div className="grid grid-cols-3 gap-1 border-b border-slate-400/20 p-2 text-xs font-semibold">
        {(
          [
            { id: 'run', label: t('agent.tabs.run'), icon: <Sparkles className="h-3.5 w-3.5" /> },
            {
              id: 'profiles',
              label: t('agent.tabs.profiles'),
              icon: <Terminal className="h-3.5 w-3.5" />,
            },
            { id: 'mcp', label: t('agent.tabs.mcp'), icon: <Plug className="h-3.5 w-3.5" /> },
          ] as const
        ).map((tabItem) => (
          <button
            key={tabItem.id}
            type="button"
            onClick={() => setTab(tabItem.id)}
            className={`flex items-center justify-center gap-1 rounded-lg py-1.5 transition ${
              tab === tabItem.id
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'opacity-70 hover:bg-slate-500/10 hover:opacity-100'
            }`}
          >
            {tabItem.icon}
            <span>{tabItem.label}</span>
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
                {t('agent.run.targetTopic')}
              </div>
              <div className="mt-0.5 truncate text-sm font-bold">
                {targetTopic?.title || t('topic.untitled')}
              </div>
            </div>

            {/* Agent Selector */}
            <div className={`space-y-2 rounded-xl border p-3 ${cardCls}`}>
              <div className="flex items-center justify-between">
                <span className="font-bold">{t('agent.run.selectAgent')}</span>
                <button
                  type="button"
                  onClick={() => setTab('profiles')}
                  className="text-[11px] font-semibold text-indigo-500 hover:underline"
                >
                  {t('agent.run.manageDiscover')}
                </button>
              </div>

              <select
                value={activeProfile?.id ?? ''}
                onChange={(e) => updateSettings({ activeAgentProfileId: e.target.value })}
                className={`w-full rounded-lg border px-2.5 py-2 text-xs font-semibold outline-none focus:border-indigo-500 ${inputCls}`}
              >
                {readyProfiles.length > 0 && (
                  <optgroup label={t('agent.run.groupReady')}>
                    {readyProfiles.map((p) => {
                      const pName = getAgentProfileDisplayName(p, locale);
                      return (
                        <option key={p.id} value={p.id}>
                          {p.kind === 'cli' ? `✓ ${pName}` : pName}
                        </option>
                      );
                    })}
                  </optgroup>
                )}
                {mcpPreferredProfiles.length > 0 && (
                  <optgroup label={t('agent.run.groupMcp')}>
                    {mcpPreferredProfiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {getAgentProfileDisplayName(p, locale)}
                      </option>
                    ))}
                  </optgroup>
                )}
                {otherUnconfiguredProfiles.length > 0 && (
                  <optgroup label={t('agent.run.groupOther')}>
                    {otherUnconfiguredProfiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {getAgentProfileDisplayName(p, locale)}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>

              {activeProfile && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] opacity-70">
                    <span className="truncate">{activeProfileDesc}</span>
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
                          ? t('agent.status.cliReady')
                          : activeIsMcpPreferred
                            ? t('agent.status.mcpRecommended')
                            : t('agent.status.needsPath')}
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
                        {t('agent.guide.title')}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowQuickGuide((v) => !v)}
                        className="text-[10px] opacity-70 hover:opacity-100"
                      >
                        {showQuickGuide ? t('agent.guide.collapse') : t('agent.guide.expand')}
                      </button>
                    </div>

                    {showQuickGuide && (
                      <div className="mt-1.5 space-y-1.5 opacity-90">
                        {activeProfile.kind === 'gui-handoff' ? (
                          <>
                            <div>{t('agent.guide.guiStep1')}</div>
                            <div>{t('agent.guide.guiStep2')}</div>
                            <div>{t('agent.guide.guiStep3')}</div>
                          </>
                        ) : activeProfile.kind === 'http-openai' ? (
                          !activeProfile.apiKey?.trim() ? (
                            <div className="flex items-center justify-between gap-2">
                              <span>{t('agent.guide.httpMissingKey')}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  openEditorFor(activeProfile);
                                  setTab('profiles');
                                }}
                                className="shrink-0 rounded-md bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-indigo-500"
                              >
                                {t('agent.guide.goConfigure')}
                              </button>
                            </div>
                          ) : (
                            <div>{t('agent.guide.httpReady')}</div>
                          )
                        ) : activeProfile.command && !activeCliInfo?.available ? (
                          <div className="space-y-1.5">
                            <div>
                              {t('agent.guide.cliMissingPrefix')}
                              <code className="font-mono">{activeProfile.command}</code>
                              {activeIsMcpPreferred
                                ? t('agent.guide.cliMissingMcpHint')
                                : t('agent.guide.cliMissingScanHint')}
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
                                {t('agent.guide.deepScanBtn')}
                              </button>
                              {activeIsMcpPreferred && (
                                <button
                                  type="button"
                                  onClick={() => setTab('mcp')}
                                  className="rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-500"
                                >
                                  {t('agent.guide.switchMcpBtn')}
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
                                {t('agent.guide.manualSetupBtn')}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div>{t('agent.guide.cliReady')}</div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Task Presets */}
            <div className={`space-y-2.5 rounded-xl border p-3 ${cardCls}`}>
              <div className="font-bold">{t('agent.run.taskType')}</div>
              <div className="flex flex-wrap gap-1.5">
                {taskOptions.map((preset) => (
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
                      <span>{t('agent.snapshot.title')}</span>
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        data-agent-recapture-snapshot
                        disabled={capturingSnapshot}
                        onClick={() => void captureCanvasSnapshot(false)}
                        title={t('agent.snapshot.recaptureTitle')}
                        className="flex items-center gap-0.5 rounded-md bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-500 transition hover:bg-indigo-500/25 disabled:opacity-50"
                      >
                        <RefreshCw className={`h-2.5 w-2.5 ${capturingSnapshot ? 'animate-spin' : ''}`} />
                        <span>{t('agent.snapshot.recaptureBtn')}</span>
                      </button>
                      <button
                        type="button"
                        data-agent-save-snapshot-file
                        disabled={capturingSnapshot}
                        onClick={() =>
                          void captureCanvasSnapshot(true).then((res) => {
                            if (res.savedPath) {
                              void navigator.clipboard?.writeText(res.savedPath).catch(() => {});
                              showToast(
                                t('agent.snapshot.savedToast', { path: res.savedPath })
                              );
                            }
                          })
                        }
                        title={t('agent.snapshot.savePathTitle')}
                        className="rounded-md bg-slate-500/15 px-1.5 py-0.5 text-[10px] font-semibold transition hover:bg-slate-500/25"
                      >
                        {t('agent.snapshot.savePathBtn')}
                      </button>
                    </div>
                  </div>

                  {snapshotPngDataUrl && (
                    <div className="overflow-hidden rounded-lg border border-slate-500/20 bg-white/80 dark:bg-slate-950/80">
                      <img
                        src={snapshotPngDataUrl}
                        alt={t('agent.snapshot.imageAlt')}
                        className="max-h-32 w-full object-contain"
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px]">
                    <span className="opacity-80">
                      {t('agent.snapshot.stats', {
                        layers: inkReport.visibleLayers,
                        strokes: inkReport.totalStrokes,
                        topics: Object.keys(sheet.topics).length,
                      })}
                    </span>
                    <label className="inline-flex cursor-pointer items-center gap-1 font-medium">
                      <input
                        type="checkbox"
                        checked={includeSnapshotImage}
                        onChange={(e) => setIncludeSnapshotImage(e.target.checked)}
                        className="h-3 w-3 accent-indigo-600"
                      />
                      <span>{t('agent.snapshot.includeImage')}</span>
                    </label>
                  </div>

                  {inkReport.totalStrokes > 0 && (
                    <details className="text-[10.5px]">
                      <summary className="cursor-pointer font-semibold text-indigo-500 opacity-85 hover:opacity-100">
                        {t('agent.snapshot.analysisSummary')}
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
                      {t('agent.snapshot.savedPrefix', { path: snapshotSavedPath })}
                    </div>
                  )}
                </div>
              )}

              {recentPrompts.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-semibold opacity-60">
                    {t('agent.run.recentPrompts')}
                  </div>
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
                        <span>{t('agent.run.thinking')}</span>
                      </>
                    ) : (
                      <>
                        <Send className="h-3.5 w-3.5" />
                        <span>{t('agent.run.dispatchTo', { name: activeProfileName })}</span>
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleCopyHandoff()}
                  title={t('agent.run.copyHandoffTitle')}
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
                    {activeProfile?.kind === 'gui-handoff'
                      ? t('agent.run.copyGuiPack')
                      : t('agent.run.copyPrompt')}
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
                      {t('agent.run.retryBtn')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(
                          `Agent: ${activeProfileName}\nTask: ${task}\nError: ${runError}`
                        );
                        showToast(t('agent.run.copiedErrorToast'));
                      }}
                      className="rounded-md border border-rose-500/40 px-2 py-1 text-[10px] font-semibold hover:bg-rose-500/15"
                    >
                      {t('agent.run.copyErrorBtn')}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Result Preview & One-Click Insert */}
            <div className={`space-y-2 rounded-xl border p-3 ${cardCls}`}>
              <div className="flex items-center justify-between">
                <span className="font-bold">{t('agent.preview.title')}</span>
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
                    ? t('agent.preview.placeholderOrganize')
                    : t('agent.preview.placeholderBranch')
                }
                className={`w-full resize-y rounded-lg border p-2.5 font-mono text-[11px] leading-relaxed outline-none focus:border-indigo-500 ${inputCls}`}
              />

              {task === 'organize-to-new-file' && (
                <div className="flex items-center gap-1.5">
                  <span className="shrink-0 text-[11px] font-semibold opacity-70">
                    {t('agent.preview.newFileName')}
                  </span>
                  <input
                    data-agent-new-wb-name
                    value={newWorkbookName}
                    onChange={(e) => setNewWorkbookName(e.target.value)}
                    placeholder={t('agent.newWorkbookDefaultName', { name: workbook.name })}
                    className={`min-w-0 flex-1 rounded-lg border px-2 py-1 text-xs outline-none focus:border-indigo-500 ${inputCls}`}
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] opacity-65">
                  {parsedPreviewForest.length > 0
                    ? t('agent.preview.parsedBranches', { count: parsedPreviewForest.length })
                    : t('agent.preview.empty')}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    data-agent-create-new-workbook
                    disabled={parsedPreviewForest.length === 0}
                    onClick={() => void handleCreateNewWorkbookFromPreview()}
                    title={t('agent.preview.createNewFileTitle')}
                    className={`flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold transition disabled:opacity-40 ${
                      task === 'organize-to-new-file'
                        ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                        : isDark
                          ? 'border border-indigo-500/40 bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25'
                          : 'border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                    }`}
                  >
                    <FilePlus2 className="h-3.5 w-3.5" />
                    <span>{t('agent.preview.createNewFileBtn')}</span>
                  </button>
                  <button
                    type="button"
                    data-agent-insert-branch
                    disabled={parsedPreviewForest.length === 0}
                    onClick={handleInsertPreview}
                    className="flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-40"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>
                      {t('agent.preview.insertInto', {
                        title:
                          targetTopic?.title?.slice(0, 8) ||
                          t('agent.preview.selectedNodeFallback'),
                      })}
                    </span>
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
                <span className="font-bold">{t('agent.profiles.autoDetectTitle')}</span>
                <button
                  type="button"
                  onClick={() =>
                    openEditorFor({
                      id: `custom-${nanoid(6)}`,
                      name: t('agent.profiles.newCustomName'),
                      kind: 'cli',
                      command: '',
                      args: ['-p', '{{prompt}}'],
                      passPromptViaStdin: false,
                    })
                  }
                  className="flex items-center gap-1 rounded-md bg-slate-500/15 px-2 py-1 text-[11px] font-semibold hover:bg-slate-500/25"
                >
                  <Plus className="h-3 w-3" />
                  {t('common.add')}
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
                    <span>{t('agent.profiles.scanningBtn')}</span>
                  </>
                ) : (
                  <>
                    <Search className="h-3.5 w-3.5" />
                    <span>
                      {t('agent.profiles.deepScanBtn')}
                      {pendingAutoFillCount > 0
                        ? t('agent.profiles.pendingFillSuffix', { count: pendingAutoFillCount })
                        : ''}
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
                  {t('agent.profiles.discoveredBannerPrefix')}
                  <strong>
                    {discoveredClis
                      .map((d) =>
                        getAgentProfileDisplayName(
                          { id: d.profileId, name: d.name },
                          locale
                        ).replace(/\s*CLI$/, '')
                      )
                      .join(listSep)}
                  </strong>
                  {t('agent.profiles.discoveredBannerSuffix')}
                </div>
              )}

              <div className="flex items-center justify-between text-[10px] opacity-65">
                <span className="truncate font-mono text-emerald-500">
                  {configFilePath
                    ? t('agent.profiles.configPath', { path: configFilePath })
                    : t('agent.profiles.configFallback')}
                </span>
                {scannedDirsCount > 0 && (
                  <span className="shrink-0">
                    {t('agent.profiles.scannedDirs', { count: scannedDirsCount })}
                  </span>
                )}
              </div>
            </div>

            {/* Built-in 30-second Filling Guide & Pitfall Warning */}
            <div
              className={`rounded-xl border px-3 py-2.5 text-[11px] leading-relaxed ${
                isDark
                  ? 'border-indigo-500/30 bg-indigo-500/10 text-indigo-100'
                  : 'border-indigo-200 bg-indigo-50/80 text-indigo-950'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-bold">
                  <BookOpen className="h-3.5 w-3.5 text-indigo-500" />
                  {t('agent.profiles.guideTitle')}
                </span>
                <button
                  type="button"
                  onClick={() => setShowProfileGuide((v) => !v)}
                  className="text-[10px] opacity-70 hover:opacity-100"
                >
                  {showProfileGuide ? t('agent.guide.collapse') : t('agent.guide.expand')}
                </button>
              </div>
              {showProfileGuide && (
                <ul className="mt-1.5 space-y-1 opacity-90">
                  <li>
                    • <strong>{t('agent.profiles.guideBullet1Lead')}</strong>
                    {t('agent.profiles.guideBullet1Mid')}
                    <strong>{t('agent.profiles.guideBullet1Action')}</strong>
                    {t('agent.profiles.guideBullet1Then')}
                    <strong>{t('agent.profiles.guideBullet1Test')}</strong>
                    {t('agent.profiles.guideBullet1Tail')}
                  </li>
                  <li>
                    • <strong>{t('agent.profiles.guideBullet2Lead')}</strong>
                    {t('agent.profiles.guideBullet2Body1')}
                    <strong>{t('agent.profiles.guideBullet2Never')}</strong>
                    {t('agent.profiles.guideBullet2Body2')}
                    <code className="font-mono">.exe</code>
                    {t('agent.profiles.guideBullet2Body3')}
                    <strong>{t('agent.profiles.guideBullet2Mcp')}</strong>
                    {t('agent.profiles.guideBullet2Or')}
                    <strong>{t('agent.profiles.guideBullet2Gui')}</strong>
                    {t('agent.profiles.guideBullet2End')}
                  </li>
                  <li>
                    • <strong>{t('agent.profiles.guideBullet3Lead')}</strong>
                    {t('agent.profiles.guideBullet3Body1')}
                    <code className="font-mono">{'{{prompt}}'}</code>
                    {t('agent.profiles.guideBullet3Example1')}
                    <code className="font-mono">-p {'{{prompt}}'}</code>
                    {t('agent.profiles.guideBullet3Uncheck')}
                    <strong>{t('agent.profiles.guideBullet3UncheckBold')}</strong>
                    {t('agent.profiles.guideBullet3Body2')}
                    <code className="font-mono">codex exec -</code>
                    {t('agent.profiles.guideBullet3Check')}
                    <strong>{t('agent.profiles.guideBullet3CheckBold')}</strong>
                    {t('agent.profiles.guideBullet3End')}
                  </li>
                </ul>
              )}
            </div>

            {editingProfile ? (
              <div className={`space-y-3 rounded-xl border p-3.5 ${cardCls}`}>
                <div className="flex items-center justify-between font-bold">
                  <span>{t('agent.editor.title')}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingProfile(null);
                      setHelpOutput(null);
                      setHelpError(null);
                    }}
                    className="text-[11px] opacity-65 hover:opacity-100"
                  >
                    {t('common.cancel')}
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
                    <span>{t('agent.editor.applyPresetLabel')}</span>
                  </label>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      handleApplyPreset(e.target.value);
                      e.target.value = '';
                    }}
                    className={`w-full rounded-lg border px-2 py-1.5 text-xs outline-none ${inputCls}`}
                  >
                    <option value="">{t('agent.editor.selectPresetPlaceholder')}</option>
                    <optgroup label={t('agent.editor.presetGroupCli')}>
                      {localizedPresets.cli.map((c) => {
                        const found = discoveredClis.some((d) => d.profileId === c.profileId);
                        return (
                          <option key={c.profileId} value={c.profileId}>
                            {c.name}
                            {found ? t('agent.editor.presetDetected') : ''}
                          </option>
                        );
                      })}
                    </optgroup>
                    <optgroup label={t('agent.editor.presetGroupHttp')}>
                      {localizedPresets.http.map((h) => (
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
                  <label className="mb-1 block text-[11px] font-semibold opacity-75">
                    {t('agent.editor.displayName')}
                  </label>
                  <input
                    value={editingProfile.name}
                    onChange={(e) =>
                      setEditingProfile({ ...editingProfile, name: e.target.value })
                    }
                    className={`w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none ${inputCls}`}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold opacity-75">
                    {t('agent.editor.kindLabel')}
                  </label>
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
                    <option value="cli">{t('agent.editor.kindCli')}</option>
                    <option value="http-openai">{t('agent.editor.kindHttp')}</option>
                    <option value="gui-handoff">{t('agent.editor.kindGui')}</option>
                  </select>
                </div>

                {editingProfile.kind === 'cli' && (
                  <>
                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <label className="text-[11px] font-semibold opacity-75">
                          {t('agent.editor.cliCommandLabel')}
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
                          <span>{t('agent.editor.readHelpBtn')}</span>
                        </button>
                      </div>
                      <input
                        value={editingProfile.command ?? ''}
                        onChange={(e) =>
                          setEditingProfile({ ...editingProfile, command: e.target.value })
                        }
                        placeholder={t('agent.editor.cliCommandPlaceholder')}
                        className={`w-full rounded-lg border px-2.5 py-1.5 font-mono text-xs outline-none ${inputCls}`}
                      />
                      <div className="mt-1 text-[10px] opacity-60">
                        {t('agent.editor.cliCommandHint')}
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
                            {t('common.close')}
                          </button>
                        </div>
                        <pre className="max-h-40 overflow-auto whitespace-pre-wrap font-mono text-[10px] leading-relaxed opacity-85">
                          {helpOutput.text}
                        </pre>
                      </div>
                    )}

                    <div>
                      <label className="mb-1 block text-[11px] font-semibold opacity-75">
                        {t('agent.editor.argsLabel', { token: '{{prompt}}' })}
                      </label>
                      <input
                        value={editingArgsText}
                        onChange={(e) =>
                          setEditingProfile({
                            ...editingProfile,
                            args: e.target.value.trim() ? e.target.value.trim().split(/\s+/) : [],
                          })
                        }
                        placeholder={t('agent.editor.argsPlaceholder')}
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
                        <span>{t('agent.editor.stdinLabel')}</span>
                      </label>
                      <div className="text-[10px] opacity-60">
                        {t('agent.editor.stdinHintBefore')}
                        <strong>{t('agent.editor.stdinHintBold')}</strong>{' '}
                        <code className="font-mono">{'{{prompt}}'}</code>
                        {t('agent.editor.stdinHintMid')}
                        <code className="font-mono">exec -</code>
                        {t('agent.editor.stdinHintAfter')}
                      </div>
                      {editingProfile.passPromptViaStdin && editingHasPromptPlaceholder && (
                        <div className="flex items-center gap-1 text-[10px] text-amber-500">
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          <span>
                            {t('agent.editor.stdinConflictWarn', { token: '{{prompt}}' })}
                          </span>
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
                        {t('agent.editor.baseUrlHint')}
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
                        placeholder={t('agent.editor.modelPlaceholder')}
                        className={`w-full rounded-lg border px-2.5 py-1.5 font-mono text-xs outline-none ${inputCls}`}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold opacity-75">
                        {t('agent.editor.apiKeyLabel')}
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
                        {t('agent.test.replyPrefix', {
                          preview: testResults[editingProfile.id].preview,
                        })}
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
                      <span>{t('agent.editor.testRunBtn')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      upsertAgentProfile(editingProfile);
                      setEditingProfile(null);
                      setHelpOutput(null);
                      setHelpError(null);
                      showToast(t('agent.editor.savedToast', { name: editingProfile.name }));
                      void runDeepDiscovery(false);
                    }}
                    className="flex-1 rounded-xl bg-indigo-600 py-2 font-semibold text-white hover:bg-indigo-500"
                  >
                    {t('agent.editor.saveProfileBtn')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Group 1: Ready to use */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                    <span>{t('agent.profiles.groupReady', { count: readyProfiles.length })}</span>
                  </div>
                  <div className="space-y-2">
                    {readyProfiles.map((p) => renderProfileCard(p, false))}
                  </div>
                </div>

                {/* Group 2: MCP / GUI preferred */}
                {mcpPreferredProfiles.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                      {t('agent.profiles.groupMcp', { count: mcpPreferredProfiles.length })}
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
                          {t('agent.profiles.groupOther', {
                            count: otherUnconfiguredProfiles.length,
                          })}
                        </span>
                      </span>
                      <span className="text-[10px] opacity-70">
                        {showUnconfigured
                          ? t('agent.guide.collapse')
                          : t('agent.profiles.expandSetup')}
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
                <span className="font-bold">{t('agent.mcp.title')}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    bridgeConnected
                      ? 'bg-emerald-500/15 text-emerald-500'
                      : 'bg-amber-500/15 text-amber-500'
                  }`}
                >
                  {bridgeConnected ? t('agent.mcp.connected') : t('agent.mcp.connecting')}
                </span>
              </div>
              <p className="mt-1.5 leading-relaxed opacity-75">
                {t('agent.mcp.descBefore')}
                <strong>{t('agent.mcp.descAgents')}</strong>
                {t('agent.mcp.descAfter')}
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
                  <span className="truncate">
                    {t('agent.mcp.lockedTarget', { name: workbook.name })}
                  </span>
                  <span className="shrink-0 font-mono text-[10px] opacity-85">
                    {t('agent.mcp.revClients', {
                      rev: workbook.revision ?? 0,
                      clients: collabStatus.connectedClients,
                    })}
                  </span>
                </div>
                <div className="mt-0.5 text-[10px] opacity-80">
                  {t('agent.mcp.routingDescBefore')}
                  <code className="font-mono">workbookId</code>
                  {t('agent.mcp.routingDescAfter')}
                </div>
              </div>

              <div
                className={`mt-2.5 inline-flex rounded-lg border p-0.5 text-[11px] font-medium ${
                  isDark ? 'border-slate-700 bg-slate-900' : 'border-slate-200 bg-slate-100'
                }`}
                role="tablist"
                data-mcp-format-toggle
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mcpConfigFormat === 'standard'}
                  data-mcp-format="standard"
                  onClick={() => setMcpConfigFormat('standard')}
                  className={`rounded-md px-2.5 py-1 transition ${
                    mcpConfigFormat === 'standard'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : isDark
                        ? 'text-slate-300 hover:text-white'
                        : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t('agent.mcp.formatStandard')}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mcpConfigFormat === 'opencode'}
                  data-mcp-format="opencode"
                  onClick={() => setMcpConfigFormat('opencode')}
                  className={`rounded-md px-2.5 py-1 transition ${
                    mcpConfigFormat === 'opencode'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : isDark
                        ? 'text-slate-300 hover:text-white'
                        : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t('agent.mcp.formatOpenCode')}
                </button>
              </div>

              <pre
                data-mcp-snippet-preview
                className={`mt-2 max-h-48 overflow-auto rounded-lg border p-2.5 font-mono text-[10px] leading-relaxed ${inputCls}`}
              >
                {mcpSnippet}
              </pre>

              <div className="mt-2.5 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(mcpSnippet);
                    setCopiedFlag('mcp');
                    showToast(
                      mcpConfigFormat === 'opencode'
                        ? t('agent.mcp.copiedOpenCodeJsonToast')
                        : t('agent.mcp.copiedJsonToast')
                    );
                    setTimeout(() => setCopiedFlag(null), 2000);
                  }}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2 font-semibold text-white hover:bg-indigo-500"
                >
                  {copiedFlag === 'mcp' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <ClipboardCopy className="h-3.5 w-3.5" />
                  )}
                  <span>{t('agent.mcp.copyJsonBtn')}</span>
                </button>

                <button
                  type="button"
                  data-mcp-sync-preview-btn
                  disabled={capturingSnapshot}
                  onClick={() =>
                    void captureCanvasSnapshot(true).then((res) => {
                      if (res.pngDataUrl) {
                        showToast(t('agent.mcp.syncedSnapshotToast'));
                      }
                    })
                  }
                  title={t('agent.mcp.syncSnapshotTitle')}
                  className={`flex items-center gap-1 rounded-xl border px-2.5 py-2 font-semibold transition disabled:opacity-50 ${
                    isDark
                      ? 'border-slate-700 bg-slate-800 hover:bg-slate-700'
                      : 'border-slate-200 bg-white hover:bg-slate-100'
                  }`}
                >
                  <Camera className="h-3.5 w-3.5 text-indigo-500" />
                  <span>{t('agent.mcp.syncSnapshotBtn')}</span>
                </button>

                <button
                  type="button"
                  data-mcp-test-write
                  onClick={() => void handleSimulateExternalMcpWrite()}
                  title={t('agent.mcp.testWriteTitle')}
                  className={`flex items-center gap-1 rounded-xl border px-2.5 py-2 font-semibold transition ${
                    isDark
                      ? 'border-slate-700 bg-slate-800 hover:bg-slate-700'
                      : 'border-slate-200 bg-white hover:bg-slate-100'
                  }`}
                >
                  <Play className="h-3.5 w-3.5 text-emerald-500" />
                  <span>{t('agent.profile.testBtn')}</span>
                </button>
              </div>
            </div>

            <div className={`space-y-1.5 rounded-xl border p-3.5 ${cardCls}`}>
              <div className="flex items-center justify-between">
                <span className="font-bold">{t('agent.mcp.toolsHeader')}</span>
                <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-500">
                  v1.0.0
                </span>
              </div>
              {(
                [
                  ['jotbrink_list_open_workbooks', 'agent.mcp.tool.list_open_workbooks'],
                  ['jotbrink_get_active_map', 'agent.mcp.tool.get_active_map'],
                  ['jotbrink_search_workbook', 'agent.mcp.tool.search_workbook'],
                  ['jotbrink_create_workbook', 'agent.mcp.tool.create_workbook'],
                  ['jotbrink_create_sheet', 'agent.mcp.tool.create_sheet'],
                  ['jotbrink_add_branches', 'agent.mcp.tool.add_branches'],
                  ['jotbrink_add_links', 'agent.mcp.tool.add_links'],
                  ['jotbrink_update_topic', 'agent.mcp.tool.update_topic'],
                  ['jotbrink_organize_topics', 'agent.mcp.tool.organize_topics'],
                  ['jotbrink_manage_labels', 'agent.mcp.tool.manage_labels'],
                  ['jotbrink_manage_annotations', 'agent.mcp.tool.manage_annotations'],
                  ['jotbrink_switch_view', 'agent.mcp.tool.switch_view'],
                  ['jotbrink_export_canvas_snapshot', 'agent.mcp.tool.export_canvas_snapshot'],
                  ['jotbrink_manage_ink_layers', 'agent.mcp.tool.manage_ink_layers'],
                  ['jotbrink_apply_theme_palette', 'agent.mcp.tool.apply_theme_palette'],
                ] as const
              ).map(([name, descKey]) => (
                <div key={name} className="rounded-lg bg-slate-500/10 px-2.5 py-1.5">
                  <div className="font-mono text-[11px] font-bold text-indigo-500">{name}</div>
                  <div className="text-[11px] opacity-70">{t(descKey)}</div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </aside>
  );
};
