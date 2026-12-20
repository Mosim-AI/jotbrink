import React, { useEffect, useRef, useState } from 'react';
import { AgentPanel } from './components/Agent/AgentPanel';
import type { MindMapCanvasHandle } from './components/Canvas/MindMapCanvas';
import { VersionHistoryDrawer } from './components/History/VersionHistoryDrawer';
import { InspectorPanel } from './components/Inspector/InspectorPanel';
import { CollabModal } from './components/Modals/CollabModal';
import { CommandPalette } from './components/Modals/CommandPalette';
import { CustomThemeModal } from './components/Modals/CustomThemeModal';
import { ExportModal } from './components/Modals/ExportModal';
import { ImageLightboxModal } from './components/Modals/ImageLightboxModal';
import { InsertLinkModal } from './components/Modals/InsertLinkModal';
import { SettingsModal, type SettingsSectionId } from './components/Modals/SettingsModal';
import { TemplatesModal } from './components/Modals/TemplatesModal';
import { PitchModeOverlay } from './components/Pitch/PitchModeOverlay';
import { FileDrawer } from './components/Sidebar/FileDrawer';
import { OutlineSidebar } from './components/Sidebar/OutlineSidebar';
import {
  MobileThumbBar,
  MobileTopBar,
  type MobileDisplayMode,
} from './components/Mobile/MobileChrome';
import { MobileOutlinerView } from './components/Mobile/MobileOutlinerView';
import { MobileTopicSheet } from './components/Mobile/MobileTopicSheet';
import { NoteSplitPane } from './components/Split/NoteSplitPane';
import { WorkspacePane } from './components/Split/WorkspacePane';
import { SheetBar } from './components/Toolbar/SheetBar';
import { TopToolbar } from './components/Toolbar/TopToolbar';
import { WorkbookTabBar } from './components/Toolbar/WorkbookTabBar';
import type { AgentTaskKind } from './core/agentPrompts';
import {
  useOverlayExtensions,
  useSidePanelExtensions,
  type ExtensionUiContext,
} from './core/extensions';
import { initPluginLoader } from './core/plugins/pluginLoader';
import { usePwaStore } from './core/pwaSupport';
import { matchesShortcutEvent } from './core/shortcuts';
import { getActiveSheet, getFallbackTopicId } from './core/treeOps';
import { useViewportMode } from './core/useViewportMode';
import { t as translateGlobal, useI18n } from './i18n';
import { useMcpBridgeSync } from './store/useMcpBridgeSync';
import { useRealtimeCollab } from './store/useRealtimeCollab';
import { useSettingsStore } from './store/useSettingsStore';
import {
  useResolvedTheme,
  useSyncDocumentTypography,
  useSyncDocumentUiChrome,
  useUiChromeTheme,
} from './store/useTheme';
import { computeWorkspacePaneLayout, useWorkbookStore } from './store/useWorkbookStore';

export const App: React.FC = () => {
  const { t, locale } = useI18n();
  const activeCanvasRef = useRef<MindMapCanvasHandle | null>(null);
  const splitContainerRef = useRef<HTMLDivElement>(null);

  const initApp = useWorkbookStore((s) => s.initApp);
  const workbook = useWorkbookStore((s) => s.workbook);
  const openWorkbooks = useWorkbookStore((s) => s.openWorkbooks);
  const splitMode = useWorkbookStore((s) => s.splitMode);
  const splitRatio = useWorkbookStore((s) => s.splitRatio);
  const notePaneOpen = useWorkbookStore((s) => s.notePaneOpen);
  const notePaneRatio = useWorkbookStore((s) => s.notePaneRatio);
  const activePane = useWorkbookStore((s) => s.activePane);
  const leftWorkbookId = useWorkbookStore((s) => s.leftWorkbookId);
  const rightWorkbookId = useWorkbookStore((s) => s.rightWorkbookId);
  const setSplitMode = useWorkbookStore((s) => s.setSplitMode);
  const setNotePaneOpen = useWorkbookStore((s) => s.setNotePaneOpen);
  const setNotePaneRatio = useWorkbookStore((s) => s.setNotePaneRatio);
  const setSplitRatio = useWorkbookStore((s) => s.setSplitRatio);
  const setActivePane = useWorkbookStore((s) => s.setActivePane);
  const selectTopic = useWorkbookStore((s) => s.selectTopic);

  const viewMode = useWorkbookStore((s) => s.viewMode);
  const zenMode = useWorkbookStore((s) => s.zenMode);
  const setZenMode = useWorkbookStore((s) => s.setZenMode);
  const toggleZenMode = useWorkbookStore((s) => s.toggleZenMode);
  const inspectorOpen = useWorkbookStore((s) => s.inspectorOpen);
  const setInspectorOpen = useWorkbookStore((s) => s.setInspectorOpen);
  const outlineSidebarOpen = useWorkbookStore((s) => s.outlineSidebarOpen);
  const setOutlineSidebarOpen = useWorkbookStore((s) => s.setOutlineSidebarOpen);
  const toggleOutlineSidebar = useWorkbookStore((s) => s.toggleOutlineSidebar);
  const selectedTopicId = useWorkbookStore((s) => s.selectedTopicId);
  const selectedTopicIds = useWorkbookStore((s) => s.selectedTopicIds);
  const sidePanelExtensions = useSidePanelExtensions();
  const overlayExtensions = useOverlayExtensions();
  const addChild = useWorkbookStore((s) => s.addChild);
  const addSibling = useWorkbookStore((s) => s.addSibling);
  const startEditing = useWorkbookStore((s) => s.startEditing);
  const setCommandPaletteOpen = useWorkbookStore((s) => s.setCommandPaletteOpen);
  const lightboxImage = useWorkbookStore((s) => s.lightboxImage);
  const setLightboxImage = useWorkbookStore((s) => s.setLightboxImage);
  const toastMessage = useWorkbookStore((s) => s.toastMessage);

  const viewport = useViewportMode();
  const isOnline = usePwaStore((s) => s.isOnline);
  const prevCompactRef = useRef<boolean | null>(null);

  const { connected: bridgeConnected } = useMcpBridgeSync();
  useRealtimeCollab();

  const [mobileMode, setMobileMode] = useState<MobileDisplayMode>('mobile-outliner');
  const [mobileTopicSheetId, setMobileTopicSheetId] = useState<string | null>(null);
  const [mobileInlineEditingId, setMobileInlineEditingId] = useState<string | null>(null);
  const [pitchOpen, setPitchOpen] = useState(false);
  const [agentOpen, setAgentOpen] = useState(false);
  const [agentInitialTask, setAgentInitialTask] = useState<AgentTaskKind | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [filesOpen, setFilesOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsSectionId>('general');
  const [collabOpen, setCollabOpen] = useState(false);

  const openSettingsAt = (tab: SettingsSectionId = 'general') => {
    setSettingsInitialTab(tab);
    setSettingsOpen(true);
  };
  const [customThemeOpen, setCustomThemeOpen] = useState(false);
  const [customThemeEditId, setCustomThemeEditId] = useState<string | null>(null);
  const [insertLinkOpen, setInsertLinkOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [draggingDivider, setDraggingDivider] = useState<null | 'note' | 'secondary'>(null);
  const [notePaneFocused, setNotePaneFocused] = useState(false);

  const openCustomThemeStudio = (editThemeId: string | null = null) => {
    setCustomThemeEditId(editThemeId);
    setCustomThemeOpen(true);
  };

  useEffect(() => {
    void initApp();
  }, [initApp]);

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    void initPluginLoader().then((dispose) => {
      if (cancelled) {
        dispose();
      } else {
        cleanup = dispose;
      }
    });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, []);

  // Phase 14: Sync native standalone App window titlebar & Alt+Tab title with active workbook name
  useEffect(() => {
    const wbName = workbook?.name?.trim();
    document.title = wbName ? `${wbName} — Jotbrink` : t('app.title');
  }, [workbook?.name, locale, t]);

  // Phase 12: Allow canvas ink toolbar / left Layers panel to launch AI Agent directly into a specific workflow
  useEffect(() => {
    const handleOpenAgentEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ task?: AgentTaskKind }>).detail;
      setInspectorOpen(false);
      setHistoryOpen(false);
      if (detail?.task) setAgentInitialTask(detail.task);
      setAgentOpen(true);
    };
    window.addEventListener('jotbrink:open-agent', handleOpenAgentEvent);
    return () => window.removeEventListener('jotbrink:open-agent', handleOpenAgentEvent);
  }, [setInspectorOpen]);

  // Phase 13: Long-press topic on touch canvas opens thumb-friendly MobileTopicSheet
  useEffect(() => {
    const handleOpenTopicSheet = (ev: Event) => {
      const detail = (ev as CustomEvent<{ topicId?: string }>).detail;
      const activeSheet = getActiveSheet(useWorkbookStore.getState().workbook);
      const resolved = detail?.topicId ?? getFallbackTopicId(activeSheet);
      if (resolved) setMobileTopicSheetId(resolved);
    };
    window.addEventListener('jotbrink:open-topic-sheet', handleOpenTopicSheet);
    return () => window.removeEventListener('jotbrink:open-topic-sheet', handleOpenTopicSheet);
  }, []);

  // Phase 13: Automatically collapse docked left sidebar on phone / unfolded foldable (< 1180px)
  useEffect(() => {
    if (prevCompactRef.current === null) {
      prevCompactRef.current = viewport.isCompact;
      if (viewport.isCompact) {
        setOutlineSidebarOpen(false);
      }
      return;
    }
    if (prevCompactRef.current !== viewport.isCompact) {
      prevCompactRef.current = viewport.isCompact;
      if (viewport.isCompact) {
        setOutlineSidebarOpen(false);
      }
    }
  }, [viewport.isCompact, setOutlineSidebarOpen]);

  // Flush pending auto-save on tab hide / close & smart conditional beforeunload guard
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        void useWorkbookStore.getState().flushPendingSave(true);
      }
    };

    const handlePageHide = () => {
      void useWorkbookStore.getState().flushPendingSave(true);
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const st = useWorkbookStore.getState();
      const hasUnsaved = st.hasPendingSave || st.saveStatus === 'saving';
      const hasRunningAgent = st.activeAgentTasksCount > 0;
      if (hasUnsaved) {
        void st.flushPendingSave(true);
      }
      if (hasUnsaved || hasRunningAgent) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, []);

  useEffect(() => {
    if (inspectorOpen) {
      setAgentOpen(false);
      setHistoryOpen(false);
    }
  }, [inspectorOpen]);

  // Periodic 5-minute auto-snapshot when workbook has changed
  useEffect(() => {
    const timer = setInterval(() => {
      const st = useWorkbookStore.getState();
      if (!st.initialized) return;
      void st.createSafetySnapshot('auto-interval', translateGlobal('appUi.autoBackupLabel'), {
        silent: true,
      });
    }, 5 * 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  const toggleAgentPanel = () => {
    setAgentOpen((prev) => {
      const next = !prev;
      if (next) {
        setInspectorOpen(false);
        setHistoryOpen(false);
      }
      return next;
    });
  };

  const toggleHistoryPanel = () => {
    setHistoryOpen((prev) => {
      const next = !prev;
      if (next) {
        setInspectorOpen(false);
        setAgentOpen(false);
      }
      return next;
    });
  };

  // Draggable Split View Divider Handlers (supports 2-pane & 3-pane simultaneous layouts)
  const handleNoteDividerMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setDraggingDivider('note');
    const stInit = useWorkbookStore.getState();
    const hasSecondaryInit = stInit.splitMode === 'workbook' || stInit.splitMode === 'view';
    const initLayout = computeWorkspacePaneLayout(
      stInit.splitRatio,
      stInit.notePaneRatio,
      true,
      hasSecondaryInit
    );
    const pinnedRight = initLayout.rightPercent / 100;

    const onMove = (ev: MouseEvent) => {
      const container = splitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const x = (ev.clientX - rect.left) / rect.width;
      if (!hasSecondaryInit) {
        setNotePaneRatio(1 - x);
        return;
      }
      const nextLeft = Math.min(1 - pinnedRight - 0.18, Math.max(0.18, x));
      const nextNote = Math.max(0.18, 1 - pinnedRight - nextLeft);
      const nextRem = nextLeft + pinnedRight;
      setNotePaneRatio(nextNote);
      if (nextRem > 0) {
        setSplitRatio(nextLeft / nextRem);
      }
    };
    const onUp = () => {
      setDraggingDivider(null);
      window.removeEventListener('mousemove', onMove, true);
      window.removeEventListener('mouseup', onUp, true);
      window.removeEventListener('blur', onUp);
    };
    window.addEventListener('mousemove', onMove, true);
    window.addEventListener('mouseup', onUp, true);
    window.addEventListener('blur', onUp);
  };

  const handleSecondaryDividerMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setDraggingDivider('secondary');
    const stInit = useWorkbookStore.getState();
    const hasNoteInit = stInit.notePaneOpen || stInit.splitMode === 'note';
    const initLayout = computeWorkspacePaneLayout(
      stInit.splitRatio,
      stInit.notePaneRatio,
      hasNoteInit,
      true
    );
    const pinnedLeft = initLayout.leftPercent / 100;

    const onMove = (ev: MouseEvent) => {
      const container = splitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const x = (ev.clientX - rect.left) / rect.width;
      if (!hasNoteInit) {
        setSplitRatio(x);
        return;
      }
      const nextNote = Math.min(1 - pinnedLeft - 0.18, Math.max(0.18, x - pinnedLeft));
      const nextRight = Math.max(0.18, 1 - pinnedLeft - nextNote);
      const nextRem = pinnedLeft + nextRight;
      setNotePaneRatio(nextNote);
      if (nextRem > 0) {
        setSplitRatio(pinnedLeft / nextRem);
      }
    };
    const onUp = () => {
      setDraggingDivider(null);
      window.removeEventListener('mousemove', onMove, true);
      window.removeEventListener('mouseup', onUp, true);
      window.removeEventListener('blur', onUp);
    };
    window.addEventListener('mousemove', onMove, true);
    window.addEventListener('mouseup', onUp, true);
    window.addEventListener('blur', onUp);
  };

  // Global app-level shortcuts (Phase 15: centralized e.code matcher + customKeybindings)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.documentElement.dataset.mfRecordingShortcut === 'true') return;
      if (e.isComposing) return;

      const target = e.target as HTMLElement | null;
      const inEditable = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
      );
      const kb = useSettingsStore.getState().settings.customKeybindings;

      if (matchesShortcutEvent(e, 'app.commandPalette', kb)) {
        e.preventDefault();
        setCommandPaletteOpen(!useWorkbookStore.getState().commandPaletteOpen);
        return;
      }

      if (e.key === 'Escape' && useWorkbookStore.getState().zenMode && !inEditable) {
        setZenMode(false);
        return;
      }

      // Guard bare/single-key custom global shortcuts while typing inside form inputs
      if (inEditable && !e.ctrlKey && !e.metaKey && !e.altKey && !/^F([1-9]|1[0-2])$/.test(e.key)) {
        return;
      }

      if (matchesShortcutEvent(e, 'app.togglePitch', kb)) {
        e.preventDefault();
        setPitchOpen((v) => !v);
        return;
      }
      if (matchesShortcutEvent(e, 'app.drillDown', kb, { allowExtraShift: true })) {
        e.preventDefault();
        const st = useWorkbookStore.getState();
        const activeSheet = getActiveSheet(st.workbook);
        if (e.shiftKey) {
          st.exitDrillDown();
        } else if (
          st.focusedTopicId &&
          (!st.selectedTopicId || st.selectedTopicId === st.focusedTopicId)
        ) {
          st.exitDrillDown();
        } else if (st.selectedTopicId && st.selectedTopicId !== activeSheet.rootTopicId) {
          st.drillDownTopic(st.selectedTopicId);
        } else {
          st.showToast(t('appUi.drillDownHint'));
        }
        return;
      }
      if (matchesShortcutEvent(e, 'app.toggleZen', kb)) {
        e.preventDefault();
        toggleZenMode();
        return;
      }
      if (matchesShortcutEvent(e, 'app.toggleHistory', kb)) {
        e.preventDefault();
        toggleHistoryPanel();
        return;
      }
      if (matchesShortcutEvent(e, 'app.toggleAgent', kb)) {
        e.preventDefault();
        toggleAgentPanel();
        return;
      }
      if (matchesShortcutEvent(e, 'app.toggleSplitWorkbook', kb)) {
        e.preventDefault();
        const st = useWorkbookStore.getState();
        void st.setSplitMode(st.splitMode === 'workbook' ? 'off' : 'workbook', {
          keepNotePane: true,
        });
        return;
      }
      if (matchesShortcutEvent(e, 'app.toggleOutline', kb)) {
        e.preventDefault();
        toggleOutlineSidebar();
        return;
      }
      if (matchesShortcutEvent(e, 'app.toggleSplitNote', kb)) {
        e.preventDefault();
        const st = useWorkbookStore.getState();
        if (st.notePaneOpen || st.splitMode === 'note') {
          st.setNotePaneOpen(false);
        } else {
          st.openNoteInSplit(undefined, false);
        }
        return;
      }
      if (matchesShortcutEvent(e, 'view.expandAll', kb)) {
        e.preventDefault();
        useWorkbookStore.getState().expandAllTopicsAction();
        return;
      }
      if (matchesShortcutEvent(e, 'view.collapseAll', kb)) {
        e.preventDefault();
        useWorkbookStore.getState().collapseAllTopicsAction();
        return;
      }
      if (
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3' || ['1', '2', '3'].includes(e.key))
      ) {
        e.preventDefault();
        const depth = e.code?.startsWith('Digit') ? Number(e.code.slice(5)) : Number(e.key);
        useWorkbookStore.getState().expandToDepthAction(depth);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setCommandPaletteOpen, toggleZenMode, setZenMode, toggleOutlineSidebar, t]);

  const sheet = getActiveSheet(workbook);
  const canvasTheme = useResolvedTheme(sheet.themeId);
  const theme = useUiChromeTheme(sheet.themeId);
  useSyncDocumentUiChrome(theme);
  useSyncDocumentTypography();
  const isCanvasView = viewMode === 'canvas' && sheet.structure !== 'tree-table';
  const isNotePaneVisible =
    !zenMode && !viewport.isPhone && (notePaneOpen || splitMode === 'note');
  const isSecondaryPaneVisible =
    !zenMode && !viewport.isPhone && (splitMode === 'workbook' || splitMode === 'view');
  const isSplitActive = isNotePaneVisible || isSecondaryPaneVisible;
  const paneLayout = computeWorkspacePaneLayout(
    splitRatio,
    notePaneRatio,
    isNotePaneVisible,
    isSecondaryPaneVisible
  );
  const resolvedMobileTargetId =
    selectedTopicId && sheet.topics[selectedTopicId]
      ? selectedTopicId
      : getFallbackTopicId(sheet) ?? undefined;

  const requestEditTopicResponsive = (topicId: string) => {
    if (viewport.isPhone && mobileMode === 'mobile-outliner') {
      setMobileInlineEditingId(topicId);
    } else {
      startEditing(topicId);
    }
  };

  const leftWorkbook =
    splitMode === 'workbook'
      ? openWorkbooks[leftWorkbookId] ?? workbook
      : workbook;
  const rightWorkbook =
    splitMode === 'workbook'
      ? rightWorkbookId
        ? openWorkbooks[rightWorkbookId] ?? null
        : null
      : workbook;

  const isLeftActive =
    !notePaneFocused && (splitMode === 'workbook' ? activePane === 'left' : true);

  return (
    <div
      data-viewport-profile={viewport.profile}
      className="flex h-[100dvh] w-screen flex-col overflow-hidden"
    >
      {/* Top Bar: Mobile Single-Hand Header (< 768px) vs Desktop / Foldable Toolbar (>= 768px) */}
      {!zenMode &&
        (viewport.isPhone ? (
          <MobileTopBar
            theme={theme}
            mobileMode={mobileMode}
            onChangeMobileMode={setMobileMode}
            onOpenFiles={() => setFilesOpen(true)}
            onOpenAgent={toggleAgentPanel}
            onOpenCollab={() => setCollabOpen(true)}
            onOpenSettings={() => openSettingsAt('general')}
          />
        ) : (
          <>
            <TopToolbar
              agentOpen={agentOpen}
              onToggleAgent={toggleAgentPanel}
              onStartPitch={() => setPitchOpen(true)}
              onOpenFiles={() => setFilesOpen(true)}
              onOpenSettings={() => openSettingsAt('general')}
              onOpenAbout={() => openSettingsAt('about')}
            />
            <WorkbookTabBar theme={theme} onOpenCollab={() => setCollabOpen(true)} />
          </>
        ))}

      {/* Subtle Offline Indicator Strip (PWA Offline Cache Active) */}
      {!isOnline && !viewport.isPhone && (
        <div
          data-offline-banner
          className="flex shrink-0 items-center justify-center gap-2 bg-amber-500/15 px-3 py-1 text-[11px] font-semibold text-amber-600 dark:text-amber-300"
        >
          <span>{t('appUi.offlineBanner')}</span>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Left Outline / Layers / Tags Sidebar: Docked on Desktop (>= 1180px), Overlay Drawer on Foldable/Tablet */}
        {!zenMode &&
          !viewport.isPhone &&
          viewMode !== 'outliner' &&
          (viewport.isCompact ? (
            outlineSidebarOpen && (
              <div
                onClick={() => setOutlineSidebarOpen(false)}
                className="fixed inset-0 z-40 flex bg-slate-950/40 backdrop-blur-[1px]"
              >
                <div onClick={(e) => e.stopPropagation()} className="h-full shadow-2xl">
                  <OutlineSidebar theme={theme} />
                </div>
              </div>
            )
          ) : (
            <OutlineSidebar theme={theme} />
          ))}

        {/* Main Workspace: Phone Mobile Outliner vs Touch Canvas / Desktop Split Workspace */}
        {viewport.isPhone && mobileMode === 'mobile-outliner' ? (
          <MobileOutlinerView
            theme={theme}
            editingTopicId={mobileInlineEditingId}
            onStartEdit={(id) => setMobileInlineEditingId(id)}
            onStopEdit={() => setMobileInlineEditingId(null)}
            onOpenTopicSheet={(id) => setMobileTopicSheetId(id)}
          />
        ) : (
          <div
            ref={splitContainerRef}
            className={`relative flex min-h-0 min-w-0 flex-1 overflow-hidden ${
              draggingDivider ? 'select-none' : ''
            }`}
          >
            {/* Stable Left Pane (stays mounted whether single, 2-pane, or 3-pane!) */}
            <div
              style={isSplitActive ? { width: `${paneLayout.leftPercent}%` } : undefined}
              className={`flex h-full overflow-hidden ${
                isSplitActive ? 'min-w-[200px] shrink-0' : 'min-w-0 flex-1'
              }`}
            >
              <WorkspacePane
                key="pane-left"
                pane="left"
                workbook={leftWorkbook}
                isActivePane={isLeftActive}
                splitMode={viewport.isPhone ? 'off' : splitMode}
                hasNoteSplit={isNotePaneVisible}
                externalCanvasRef={activeCanvasRef}
                onActivate={(tid) => {
                  setNotePaneFocused(false);
                  void setActivePane('left', tid);
                }}
                onCloseSplit={() => void setSplitMode('off', { keepNotePane: true })}
              />
            </div>

            {/* Independent Middle MD Note Pane (can coexist with Secondary View / Plugin View & Right Inspector!) */}
            {isNotePaneVisible && (
              <>
                <div
                  role="separator"
                  aria-orientation="vertical"
                  data-split-divider="note"
                  onMouseDown={handleNoteDividerMouseDown}
                  onDoubleClick={() => {
                    if (isSecondaryPaneVisible) {
                      setSplitRatio(0.5);
                      setNotePaneRatio(0.3);
                    } else {
                      setNotePaneRatio(0.35);
                    }
                  }}
                  title={t('appUi.splitDividerTitle')}
                  className={`group relative z-20 flex w-1.5 shrink-0 cursor-col-resize items-center justify-center transition ${
                    draggingDivider === 'note'
                      ? 'bg-indigo-500'
                      : theme.isDark
                        ? 'bg-slate-800 hover:bg-indigo-500/70'
                        : 'bg-slate-200 hover:bg-indigo-500/60'
                  }`}
                >
                  <div className="h-8 w-0.5 rounded-full bg-slate-400/60 group-hover:bg-white" />
                </div>

                <div
                  style={
                    isSecondaryPaneVisible
                      ? { width: `${paneLayout.notePercent}%` }
                      : undefined
                  }
                  className={`flex h-full overflow-hidden ${
                    isSecondaryPaneVisible
                      ? 'min-w-[200px] shrink-0'
                      : 'min-w-[220px] flex-1'
                  }`}
                >
                  <NoteSplitPane
                    theme={theme}
                    isActive={notePaneFocused}
                    onActivate={() => setNotePaneFocused(true)}
                    onClose={() => {
                      setNotePaneFocused(false);
                      setNotePaneOpen(false);
                    }}
                  />
                </div>
              </>
            )}

            {/* Right Secondary Pane (Dual-Workbook OR Dual-View / Plugin Workspace View) */}
            {isSecondaryPaneVisible && (
              <>
                <div
                  role="separator"
                  aria-orientation="vertical"
                  data-split-divider="secondary"
                  onMouseDown={handleSecondaryDividerMouseDown}
                  onDoubleClick={() => {
                    if (isNotePaneVisible) {
                      setSplitRatio(0.5);
                      setNotePaneRatio(0.3);
                    } else {
                      setSplitRatio(0.5);
                    }
                  }}
                  title={t('appUi.splitDividerTitle')}
                  className={`group relative z-20 flex w-1.5 shrink-0 cursor-col-resize items-center justify-center transition ${
                    draggingDivider === 'secondary'
                      ? 'bg-indigo-500'
                      : theme.isDark
                        ? 'bg-slate-800 hover:bg-indigo-500/70'
                        : 'bg-slate-200 hover:bg-indigo-500/60'
                  }`}
                >
                  <div className="h-8 w-0.5 rounded-full bg-slate-400/60 group-hover:bg-white" />
                </div>

                <div className="flex h-full min-w-[200px] flex-1 overflow-hidden">
                  <WorkspacePane
                    key="pane-right"
                    pane="right"
                    workbook={rightWorkbook}
                    isActivePane={
                      !notePaneFocused && splitMode === 'workbook' && activePane === 'right'
                    }
                    splitMode={splitMode}
                    hasNoteSplit={isNotePaneVisible}
                    isSecondaryView={splitMode === 'view'}
                    externalCanvasRef={activeCanvasRef}
                    onActivate={(tid) => {
                      setNotePaneFocused(false);
                      if (splitMode === 'view') {
                        if (tid) selectTopic(tid);
                      } else {
                        void setActivePane('right', tid);
                      }
                    }}
                    onCloseSplit={() => void setSplitMode('off', { keepNotePane: true })}
                  />
                </div>
              </>
            )}
          </div>
        )}

        {/* Subtle Floating Toast */}
        {toastMessage && (
          <div className="pointer-events-none fixed left-1/2 top-20 z-50 max-w-[92vw] -translate-x-1/2 rounded-full bg-slate-900/90 px-4 py-2 text-center text-xs font-medium text-white shadow-xl backdrop-blur-md">
            {toastMessage}
          </div>
        )}

        {/* Right Side Panels: Docked on Desktop (>= 1180px), Overlay Drawers on Phone / Foldable */}
        {!zenMode &&
          (viewport.isCompact ? (
            <>
              {inspectorOpen && (
                <div
                  onClick={() => setInspectorOpen(false)}
                  className="fixed inset-0 z-40 flex justify-end bg-slate-950/40 backdrop-blur-[1px]"
                >
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="h-full max-w-[92vw] shadow-2xl"
                  >
                    <InspectorPanel
                      onOpenCustomTheme={openCustomThemeStudio}
                      onOpenSettings={() => openSettingsAt('links')}
                    />
                  </div>
                </div>
              )}
              {agentOpen && (
                <div
                  onClick={() => setAgentOpen(false)}
                  className="fixed inset-0 z-40 flex justify-end bg-slate-950/40 backdrop-blur-[1px]"
                >
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="h-full max-w-[94vw] shadow-2xl"
                  >
                    <AgentPanel
                      open={agentOpen}
                      bridgeConnected={bridgeConnected}
                      initialTask={agentInitialTask}
                      onConsumeInitialTask={() => setAgentInitialTask(null)}
                      onClose={() => setAgentOpen(false)}
                    />
                  </div>
                </div>
              )}
              {historyOpen && (
                <div
                  onClick={() => setHistoryOpen(false)}
                  className="fixed inset-0 z-40 flex justify-end bg-slate-950/40 backdrop-blur-[1px]"
                >
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="h-full max-w-[92vw] shadow-2xl"
                  >
                    <VersionHistoryDrawer
                      open={historyOpen}
                      theme={theme}
                      onClose={() => setHistoryOpen(false)}
                    />
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              <InspectorPanel
                onOpenCustomTheme={openCustomThemeStudio}
                onOpenSettings={() => openSettingsAt('links')}
              />

              <AgentPanel
                open={agentOpen}
                bridgeConnected={bridgeConnected}
                initialTask={agentInitialTask}
                onConsumeInitialTask={() => setAgentInitialTask(null)}
                onClose={() => setAgentOpen(false)}
              />

              <VersionHistoryDrawer
                open={historyOpen}
                theme={theme}
                onClose={() => setHistoryOpen(false)}
              />
            </>
          ))}

        {!zenMode &&
          sidePanelExtensions.length > 0 &&
          (() => {
            const sidePanelCtx = {
              workbook,
              sheet,
              theme,
              locale,
              selectedTopicId,
              selectedTopicIds,
              isCompactViewport: viewport.isCompact,
            };
            return sidePanelExtensions.map((ext) => (
              <React.Fragment key={ext.id}>{ext.render(sidePanelCtx)}</React.Fragment>
            ));
          })()}
      </div>

      {/* Bottom Bar: Mobile Thumb Quick Bar (< 768px) vs Sheet Bar (>= 768px) */}
      {!zenMode &&
        (viewport.isPhone ? (
          <MobileThumbBar
            theme={theme}
            onAddChildAndEdit={() => {
              const created = addChild(resolvedMobileTargetId, false);
              if (created) requestEditTopicResponsive(created);
            }}
            onAddSiblingAndEdit={() => {
              const created = addSibling(resolvedMobileTargetId, 'after', false);
              if (created) requestEditTopicResponsive(created);
            }}
            onOpenInsertLink={() => setInsertLinkOpen(true)}
            onOpenTopicSheet={() => {
              if (resolvedMobileTargetId) setMobileTopicSheetId(resolvedMobileTargetId);
            }}
          />
        ) : (
          <SheetBar theme={theme} />
        ))}

      {/* Phase 13: Long-Press / Thumb Action Bottom Sheet (Works on Phone & Foldable!) */}
      <MobileTopicSheet
        open={Boolean(mobileTopicSheetId)}
        topicId={mobileTopicSheetId}
        theme={theme}
        onClose={() => setMobileTopicSheetId(null)}
        onRequestEditTitle={requestEditTopicResponsive}
        onOpenInsertLink={() => setInsertLinkOpen(true)}
        onOpenInspector={() => setInspectorOpen(true)}
      />

      <PitchModeOverlay
        open={pitchOpen}
        sheet={sheet}
        theme={canvasTheme}
        onClose={() => setPitchOpen(false)}
      />

      <FileDrawer
        open={filesOpen}
        theme={theme}
        onOpenTemplates={() => setTemplatesOpen(true)}
        onOpenExport={() => setExportOpen(true)}
        onOpenHistory={() => {
          setInspectorOpen(false);
          setAgentOpen(false);
          setHistoryOpen(true);
        }}
        onClose={() => setFilesOpen(false)}
      />

      <TemplatesModal
        open={templatesOpen}
        theme={theme}
        onClose={() => setTemplatesOpen(false)}
      />

      <CommandPalette
        theme={theme}
        onStartPitch={() => setPitchOpen(true)}
        onOpenAgent={() => {
          setInspectorOpen(false);
          setHistoryOpen(false);
          setAgentOpen(true);
        }}
        onOpenHistory={() => {
          setInspectorOpen(false);
          setAgentOpen(false);
          setHistoryOpen(true);
        }}
        onOpenTemplates={() => setTemplatesOpen(true)}
        onOpenExport={() => setExportOpen(true)}
        onOpenSettings={() => openSettingsAt('general')}
        onOpenCustomTheme={() => openCustomThemeStudio(null)}
        onOpenCollab={() => setCollabOpen(true)}
        onOpenInsertLink={() => setInsertLinkOpen(true)}
      />

      <CollabModal open={collabOpen} theme={theme} onClose={() => setCollabOpen(false)} />

      <SettingsModal
        open={settingsOpen}
        theme={theme}
        initialTab={settingsInitialTab}
        onOpenCustomTheme={() => {
          setSettingsOpen(false);
          openCustomThemeStudio(null);
        }}
        onClose={() => setSettingsOpen(false)}
      />

      <CustomThemeModal
        open={customThemeOpen}
        theme={theme}
        initialEditThemeId={customThemeEditId}
        onClose={() => setCustomThemeOpen(false)}
      />

      <InsertLinkModal
        open={insertLinkOpen}
        theme={theme}
        onClose={() => setInsertLinkOpen(false)}
      />

      <ExportModal
        open={exportOpen}
        theme={canvasTheme}
        getLayout={() => (isCanvasView ? activeCanvasRef.current?.getLayout() ?? null : null)}
        onClose={() => setExportOpen(false)}
      />

      <ImageLightboxModal image={lightboxImage} onClose={() => setLightboxImage(null)} />

      {overlayExtensions.length > 0 &&
        (() => {
          const overlayCtx: ExtensionUiContext = {
            workbook,
            sheet,
            theme,
            locale,
            selectedTopicId,
            selectedTopicIds,
          };
          return overlayExtensions.map((ext) => (
            <React.Fragment key={ext.id}>{ext.render(overlayCtx)}</React.Fragment>
          ));
        })()}
    </div>
  );
};

export default App;
