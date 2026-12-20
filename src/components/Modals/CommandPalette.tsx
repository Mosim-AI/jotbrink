import React, { useEffect, useMemo, useState } from 'react';
import {
  AlignLeft,
  ArrowRightLeft,
  Bot,
  Braces,
  ChevronsDownUp,
  ChevronsUpDown,
  Columns2,
  Command,
  Download,
  Focus,
  GitBranch,
  History,
  Languages,
  LayoutPanelLeft,
  LayoutTemplate,
  Link2,
  ListTree,
  Map,
  Maximize,
  MessageSquarePlus,
  Network,
  Palette,
  PanelRight,
  PenTool,
  Plus,
  Presentation,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  SquareDashed,
  StickyNote,
  Table2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  resolveLocalizedExtensionText,
  toPluginViewMode,
  useCommandExtensions,
  useWorkspaceViewExtensions,
  type ExtensionUiContext,
} from '../../core/extensions';
import { PluginIcon } from '../Plugins/PluginWorkspaceHost';
import { getShortcutDisplayForAction } from '../../core/shortcuts';
import { getThemeDisplayName, type MindMapTheme } from '../../core/themes';
import { getActiveSheet, getFallbackTopicId, hasRootTopic } from '../../core/treeOps';
import {
  getLocaleMeta,
  resolveLocale,
  t as translateForLocale,
  useI18n,
  type LocalePreference,
} from '../../i18n';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useAllThemes } from '../../store/useTheme';
import { useWorkbookStore } from '../../store/useWorkbookStore';

interface CommandItem {
  id: string;
  group: string;
  label: string;
  keywords: string;
  shortcut?: string;
  icon: React.ReactNode;
  run: () => void;
}

interface CommandPaletteProps {
  theme: MindMapTheme;
  onStartPitch: () => void;
  onOpenAgent: () => void;
  onOpenHistory: () => void;
  onOpenTemplates: () => void;
  onOpenExport: () => void;
  onOpenSettings: () => void;
  onOpenCustomTheme: () => void;
  onOpenCollab?: () => void;
  onOpenInsertLink: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  theme,
  onStartPitch,
  onOpenAgent,
  onOpenHistory,
  onOpenTemplates,
  onOpenExport,
  onOpenSettings,
  onOpenCustomTheme,
  onOpenCollab,
  onOpenInsertLink,
}) => {
  const { t, locale, registeredLocales, setLocalePreference, formatTime } = useI18n();
  const allThemes = useAllThemes();
  const customKeybindings = useSettingsStore((s) => s.settings.customKeybindings);
  const open = useWorkbookStore((s) => s.commandPaletteOpen);
  const setOpen = useWorkbookStore((s) => s.setCommandPaletteOpen);
  const showToast = useWorkbookStore((s) => s.showToast);
  const workbook = useWorkbookStore((s) => s.workbook);
  const selectedTopicId = useWorkbookStore((s) => s.selectedTopicId);
  const selectedTopicIds = useWorkbookStore((s) => s.selectedTopicIds);
  const commandExtensions = useCommandExtensions();
  const workspaceViewExtensions = useWorkspaceViewExtensions();
  const focusedTopicId = useWorkbookStore((s) => s.focusedTopicId);

  const addChild = useWorkbookStore((s) => s.addChild);
  const createRootTopicAction = useWorkbookStore((s) => s.createRootTopicAction);
  const clearCanvasTopics = useWorkbookStore((s) => s.clearCanvasTopics);
  const setStructure = useWorkbookStore((s) => s.setStructure);
  const toggleLogicDirection = useWorkbookStore((s) => s.toggleLogicDirection);
  const flipLogicBranchSide = useWorkbookStore((s) => s.flipLogicBranchSide);
  const toggleLogicLineStyle = useWorkbookStore((s) => s.toggleLogicLineStyle);
  const setViewMode = useWorkbookStore((s) => s.setViewMode);
  const setTheme = useWorkbookStore((s) => s.setTheme);
  const toggleHandDrawn = useWorkbookStore((s) => s.toggleHandDrawn);
  const refreshAllLinksInSheet = useWorkbookStore((s) => s.refreshAllLinksInSheet);
  const detachTopicAction = useWorkbookStore((s) => s.detachTopicAction);
  const resetAllBranchOffsets = useWorkbookStore((s) => s.resetAllBranchOffsets);
  const selectSubtree = useWorkbookStore((s) => s.selectSubtree);
  const selectSiblings = useWorkbookStore((s) => s.selectSiblings);
  const setWorkbookLinkDisplayMode = useWorkbookStore((s) => s.setWorkbookLinkDisplayMode);
  const toggleBoundary = useWorkbookStore((s) => s.toggleBoundary);
  const addSummaryForTopic = useWorkbookStore((s) => s.addSummaryForTopic);
  const startRelationshipLinking = useWorkbookStore((s) => s.startRelationshipLinking);
  const setTopicCallout = useWorkbookStore((s) => s.setTopicCallout);
  const drillDownTopic = useWorkbookStore((s) => s.drillDownTopic);
  const exitDrillDown = useWorkbookStore((s) => s.exitDrillDown);
  const expandAllTopicsAction = useWorkbookStore((s) => s.expandAllTopicsAction);
  const collapseAllTopicsAction = useWorkbookStore((s) => s.collapseAllTopicsAction);
  const expandToDepthAction = useWorkbookStore((s) => s.expandToDepthAction);
  const toggleZenMode = useWorkbookStore((s) => s.toggleZenMode);
  const toggleMinimap = useWorkbookStore((s) => s.toggleMinimap);
  const toggleInspector = useWorkbookStore((s) => s.toggleInspector);
  const toggleOutlineSidebar = useWorkbookStore((s) => s.toggleOutlineSidebar);
  const openSearch = useWorkbookStore((s) => s.openSearch);
  const createSafetySnapshot = useWorkbookStore((s) => s.createSafetySnapshot);
  const setSplitMode = useWorkbookStore((s) => s.setSplitMode);
  const setSecondaryViewKind = useWorkbookStore((s) => s.setSecondaryViewKind);
  const openNoteInSplit = useWorkbookStore((s) => s.openNoteInSplit);

  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  const sheet = getActiveSheet(workbook);
  const activeId =
    selectedTopicId && sheet.topics[selectedTopicId] ? selectedTopicId : getFallbackTopicId(sheet);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
    }
  }, [open]);

  const commands = useMemo<CommandItem[]>(() => {
    const sc = (id: Parameters<typeof getShortcutDisplayForAction>[0]) =>
      getShortcutDisplayForAction(id, customKeybindings);
    const switchLanguage = (pref: LocalePreference) => {
      setLocalePreference(pref);
      const nextLocale = resolveLocale(pref);
      const langLabel =
        pref === 'auto'
          ? translateForLocale('common.language.auto', undefined, nextLocale)
          : getLocaleMeta(nextLocale).name;
      showToast(
        translateForLocale('palette.toast.langSwitched', { language: langLabel }, nextLocale)
      );
    };
    const items: CommandItem[] = [
      // Quick Create & Insert Actions (U7)
      ...(!hasRootTopic(sheet)
        ? [
            {
              id: 'create-root-topic',
              group: t('palette.group.structure'),
              label: t('palette.cmd.createRootTopic'),
              keywords: t('palette.kw.createRootTopic'),
              icon: <Plus className="h-4 w-4 text-indigo-500" />,
              run: () => createRootTopicAction(undefined, true),
            },
          ]
        : []),
      {
        id: 'add-subtopic',
        group: t('palette.group.structure'),
        label: t('palette.cmd.addSubtopic'),
        keywords: t('palette.kw.addSubtopic'),
        shortcut: sc('topic.addChild'),
        icon: <GitBranch className="h-4 w-4 text-indigo-500" />,
        run: () => addChild(undefined, true),
      },
      {
        id: 'insert-link',
        group: t('palette.group.linksAndFiles'),
        label: t('palette.cmd.insertLink'),
        keywords: t('palette.kw.insertLink'),
        icon: <Link2 className="h-4 w-4 text-indigo-500" />,
        run: () => onOpenInsertLink(),
      },
      ...(Object.keys(sheet.topics).length > 0
        ? [
            {
              id: 'clear-canvas-topics',
              group: t('palette.group.structure'),
              label: t('palette.cmd.clearCanvas'),
              keywords: t('palette.kw.clearCanvas'),
              icon: <Trash2 className="h-4 w-4 text-rose-500" />,
              run: () => clearCanvasTopics(),
            },
          ]
        : []),
      // Visual Elements
      ...(activeId
        ? [
            {
              id: 'boundary',
              group: t('palette.group.visual'),
              label: t('palette.cmd.boundary'),
              keywords: t('palette.kw.boundary'),
              icon: <SquareDashed className="h-4 w-4 text-indigo-500" />,
              run: () => toggleBoundary(activeId),
            },
            {
              id: 'summary',
              group: t('palette.group.visual'),
              label: t('palette.cmd.summary'),
              keywords: t('palette.kw.summary'),
              icon: <Braces className="h-4 w-4 text-indigo-500" />,
              run: () => addSummaryForTopic(activeId),
            },
            {
              id: 'relationship',
              group: t('palette.group.visual'),
              label: t('palette.cmd.relationship'),
              keywords: t('palette.kw.relationship'),
              shortcut: sc('topic.startRelationship'),
              icon: <ArrowRightLeft className="h-4 w-4 text-indigo-500" />,
              run: () => startRelationshipLinking(activeId),
            },
            {
              id: 'callout',
              group: t('palette.group.visual'),
              label: t('palette.cmd.callout'),
              keywords: t('palette.kw.callout'),
              icon: <MessageSquarePlus className="h-4 w-4 text-indigo-500" />,
              run: () =>
                setTopicCallout(
                  activeId,
                  sheet.topics[activeId]?.callout?.text || t('palette.calloutDefault')
                ),
            },
          ]
        : []),
      {
        id: 'hand-drawn',
        group: t('palette.group.visual'),
        label: sheet.handDrawn ? t('palette.cmd.handDrawnOff') : t('palette.cmd.handDrawnOn'),
        keywords: t('palette.kw.handDrawn'),
        icon: <PenTool className="h-4 w-4 text-indigo-500" />,
        run: () => toggleHandDrawn(),
      },
      {
        id: 'batch-refresh-links',
        group: t('palette.group.linksAndTools'),
        label: t('palette.cmd.batchRefreshLinks'),
        keywords: t('palette.kw.batchRefreshLinks'),
        icon: <RefreshCw className="h-4 w-4 text-indigo-500" />,
        run: () => refreshAllLinksInSheet(),
      },
      ...(activeId
        ? [
            {
              id: 'detach-floating',
              group: t('palette.group.visual'),
              label: t('palette.cmd.detachFloating'),
              keywords: t('palette.kw.detachFloating'),
              shortcut: sc('topic.detachFloating'),
              icon: <ArrowRightLeft className="h-4 w-4 text-indigo-500" />,
              run: () => detachTopicAction(activeId),
            },
          ]
        : []),
      {
        id: 'reset-branch-offsets',
        group: t('palette.group.visual'),
        label: t('palette.cmd.resetBranchOffsets'),
        keywords: t('palette.kw.resetBranchOffsets'),
        icon: <Sparkles className="h-4 w-4 text-indigo-500" />,
        run: () => resetAllBranchOffsets(),
      },
      ...(activeId
        ? [
            {
              id: 'select-subtree',
              group: t('palette.group.structure'),
              label: t('palette.cmd.selectSubtree'),
              keywords: t('palette.kw.selectSubtree'),
              icon: <ListTree className="h-4 w-4 text-indigo-500" />,
              run: () => selectSubtree(activeId),
            },
            {
              id: 'select-siblings',
              group: t('palette.group.structure'),
              label: t('palette.cmd.selectSiblings'),
              keywords: t('palette.kw.selectSiblings'),
              icon: <Network className="h-4 w-4 text-indigo-500" />,
              run: () => selectSiblings(activeId),
            },
          ]
        : []),

      // Views & Structures
      {
        id: 'struct-mindmap',
        group: t('palette.group.structure'),
        label: t('palette.cmd.structMindmap'),
        keywords: t('palette.kw.structMindmap'),
        icon: <Network className="h-4 w-4 text-indigo-500" />,
        run: () => setStructure('mind-map'),
      },
      {
        id: 'struct-logic-right',
        group: t('palette.group.structure'),
        label: t('palette.cmd.structLogicRight'),
        keywords: t('palette.kw.structLogicRight'),
        icon: <GitBranch className="h-4 w-4 text-indigo-500" />,
        run: () => setStructure('logic-right'),
      },
      {
        id: 'struct-logic-left',
        group: t('palette.group.structure'),
        label: t('palette.cmd.structLogicLeft'),
        keywords: t('palette.kw.structLogicLeft'),
        icon: <GitBranch className="h-4 w-4 text-indigo-500" />,
        run: () => setStructure('logic-left'),
      },
      {
        id: 'flip-logic-branch',
        group: t('palette.group.structure'),
        label: t('palette.cmd.flipLogicBranch'),
        keywords: t('palette.kw.flipLogicBranch'),
        shortcut: sc('topic.flipLogicSide'),
        icon: <ArrowRightLeft className="h-4 w-4 text-indigo-500" />,
        run: () => flipLogicBranchSide(),
      },
      {
        id: 'toggle-logic-dir',
        group: t('palette.group.structure'),
        label: t('palette.cmd.toggleLogicDir'),
        keywords: t('palette.kw.toggleLogicDir'),
        shortcut: sc('topic.toggleLogicDirection'),
        icon: <ArrowRightLeft className="h-4 w-4 text-indigo-500" />,
        run: () => toggleLogicDirection(),
      },
      {
        id: 'toggle-logic-line',
        group: t('palette.group.structure'),
        label: t('palette.cmd.toggleLogicLine'),
        keywords: t('palette.kw.toggleLogicLine'),
        icon: <Sparkles className="h-4 w-4 text-indigo-500" />,
        run: () => toggleLogicLineStyle(),
      },
      {
        id: 'struct-treechart',
        group: t('palette.group.structure'),
        label: t('palette.cmd.structTreechart'),
        keywords: t('palette.kw.structTreechart'),
        icon: <ListTree className="h-4 w-4 text-indigo-500" />,
        run: () => setStructure('tree-chart'),
      },
      {
        id: 'struct-treetable',
        group: t('palette.group.structure'),
        label: t('palette.cmd.structTreetable'),
        keywords: t('palette.kw.structTreetable'),
        icon: <Table2 className="h-4 w-4 text-indigo-500" />,
        run: () => setStructure('tree-table'),
      },
      {
        id: 'view-outliner',
        group: t('palette.group.structure'),
        label: t('palette.cmd.viewOutliner'),
        keywords: t('palette.kw.viewOutliner'),
        icon: <AlignLeft className="h-4 w-4 text-indigo-500" />,
        run: () => setViewMode('outliner'),
      },
      ...workspaceViewExtensions.flatMap((ext) => {
        const modeKey = toPluginViewMode(ext.id);
        const viewTitle = resolveLocalizedExtensionText(ext.title, locale, ext.id);
        const baseKeywords = `${viewTitle} ${ext.id} ${t('plugin.runtime.cmdKeywords')}`;
        return [
          {
            id: `plugin-view-${ext.id}`,
            group: t('plugin.runtime.viewsHeading'),
            label: t('plugin.runtime.cmdSwitchView', { title: viewTitle }),
            keywords: baseKeywords,
            icon: <PluginIcon icon={ext.icon} className="h-4 w-4 text-indigo-500" />,
            run: () => setViewMode(modeKey),
          },
          {
            id: `plugin-view-split-${ext.id}`,
            group: t('palette.group.split'),
            label: t('plugin.runtime.cmdSplitView', { title: viewTitle }),
            keywords: `${baseKeywords} split`,
            icon: <Columns2 className="h-4 w-4 text-indigo-500" />,
            run: () => {
              void setSplitMode('view', { keepNotePane: true }).then(() => {
                setSecondaryViewKind(modeKey);
              });
            },
          },
        ];
      }),

      // Focus & Productivity
      {
        id: 'pitch-mode',
        group: t('palette.group.focusPitch'),
        label: t('palette.cmd.pitchMode'),
        keywords: t('palette.kw.pitchMode'),
        shortcut: sc('app.togglePitch'),
        icon: <Presentation className="h-4 w-4 text-indigo-500" />,
        run: () => onStartPitch(),
      },
      {
        id: 'ai-agent',
        group: t('palette.group.focusPitch'),
        label: t('palette.cmd.aiAgent'),
        keywords: t('palette.kw.aiAgent'),
        shortcut: sc('app.toggleAgent'),
        icon: <Bot className="h-4 w-4 text-indigo-500" />,
        run: () => onOpenAgent(),
      },
      {
        id: 'split-note',
        group: t('palette.group.split'),
        label: t('palette.cmd.splitNote'),
        keywords: t('palette.kw.splitNote'),
        shortcut: sc('app.toggleSplitNote'),
        icon: <StickyNote className="h-4 w-4 text-indigo-500" />,
        run: () => openNoteInSplit(activeId ?? undefined, false),
      },
      {
        id: 'split-workbook',
        group: t('palette.group.split'),
        label: t('palette.cmd.splitWorkbook'),
        keywords: t('palette.kw.splitWorkbook'),
        shortcut: sc('app.toggleSplitWorkbook'),
        icon: <Columns2 className="h-4 w-4 text-indigo-500" />,
        run: () => void setSplitMode('workbook'),
      },
      {
        id: 'split-view',
        group: t('palette.group.split'),
        label: t('palette.cmd.splitView'),
        keywords: t('palette.kw.splitView'),
        icon: <LayoutPanelLeft className="h-4 w-4 text-indigo-500" />,
        run: () => void setSplitMode('view'),
      },
      {
        id: 'version-history',
        group: t('palette.group.history'),
        label: t('palette.cmd.versionHistory'),
        keywords: t('palette.kw.versionHistory'),
        shortcut: sc('app.toggleHistory'),
        icon: <History className="h-4 w-4 text-indigo-500" />,
        run: () => onOpenHistory(),
      },
      {
        id: 'create-milestone',
        group: t('palette.group.history'),
        label: t('palette.cmd.createMilestone'),
        keywords: t('palette.kw.createMilestone'),
        icon: <Sparkles className="h-4 w-4 text-indigo-500" />,
        run: () => {
          const ts = formatTime(Date.now(), { hour: '2-digit', minute: '2-digit' });
          void createSafetySnapshot('manual', t('palette.milestoneTitle', { time: ts }), {
            pinned: true,
          });
        },
      },
      {
        id: 'zen',
        group: t('palette.group.focusNav'),
        label: t('palette.cmd.zen'),
        keywords: t('palette.kw.zen'),
        shortcut: sc('app.toggleZen'),
        icon: <Maximize className="h-4 w-4 text-indigo-500" />,
        run: () => toggleZenMode(),
      },
      {
        id: 'expand-all',
        group: t('palette.group.focusNav'),
        label: t('palette.cmd.expandAll'),
        keywords: t('palette.kw.expandAll'),
        shortcut: sc('view.expandAll'),
        icon: <ChevronsUpDown className="h-4 w-4 text-indigo-500" />,
        run: () => expandAllTopicsAction(),
      },
      {
        id: 'collapse-all',
        group: t('palette.group.focusNav'),
        label: t('palette.cmd.collapseAll'),
        keywords: t('palette.kw.collapseAll'),
        shortcut: sc('view.collapseAll'),
        icon: <ChevronsDownUp className="h-4 w-4 text-slate-500" />,
        run: () => collapseAllTopicsAction(),
      },
      {
        id: 'expand-depth-1',
        group: t('palette.group.focusNav'),
        label: t('palette.cmd.expandDepth1'),
        keywords: t('palette.kw.expandDepth1'),
        shortcut: 'Alt+1',
        icon: <ChevronsUpDown className="h-4 w-4 text-indigo-500" />,
        run: () => expandToDepthAction(1),
      },
      {
        id: 'expand-depth-2',
        group: t('palette.group.focusNav'),
        label: t('palette.cmd.expandDepth2'),
        keywords: t('palette.kw.expandDepth2'),
        shortcut: 'Alt+2',
        icon: <ChevronsUpDown className="h-4 w-4 text-indigo-500" />,
        run: () => expandToDepthAction(2),
      },
      {
        id: 'drill-down',
        group: t('palette.group.focusNav'),
        label: focusedTopicId ? t('palette.cmd.drillDownExit') : t('palette.cmd.drillDownEnter'),
        keywords: t('palette.kw.drillDown'),
        shortcut: sc('app.drillDown'),
        icon: <Focus className="h-4 w-4 text-indigo-500" />,
        run: () => (focusedTopicId ? exitDrillDown() : activeId ? drillDownTopic(activeId) : undefined),
      },
      {
        id: 'minimap',
        group: t('palette.group.focusNav'),
        label: t('palette.cmd.minimap'),
        keywords: t('palette.kw.minimap'),
        icon: <Map className="h-4 w-4 text-indigo-500" />,
        run: () => toggleMinimap(),
      },
      {
        id: 'inspector',
        group: t('palette.group.focusNav'),
        label: t('palette.cmd.inspector'),
        keywords: t('palette.kw.inspector'),
        icon: <PanelRight className="h-4 w-4 text-indigo-500" />,
        run: () => toggleInspector(),
      },
      {
        id: 'search',
        group: t('palette.group.focusNav'),
        label: t('palette.cmd.search'),
        keywords: t('palette.kw.search'),
        shortcut: sc('app.search'),
        icon: <Search className="h-4 w-4 text-indigo-500" />,
        run: () => openSearch(),
      },

      // Link display modes & Actions
      {
        id: 'link-both',
        group: t('palette.group.linksAndFiles'),
        label: t('palette.cmd.linkBoth'),
        keywords: t('palette.kw.linkBoth'),
        icon: <Link2 className="h-4 w-4 text-indigo-500" />,
        run: () => setWorkbookLinkDisplayMode('both'),
      },
      {
        id: 'link-title',
        group: t('palette.group.linksAndFiles'),
        label: t('palette.cmd.linkTitle'),
        keywords: t('palette.kw.linkTitle'),
        icon: <Link2 className="h-4 w-4 text-indigo-500" />,
        run: () => setWorkbookLinkDisplayMode('title-only'),
      },
      {
        id: 'link-thumb',
        group: t('palette.group.linksAndFiles'),
        label: t('palette.cmd.linkThumb'),
        keywords: t('palette.kw.linkThumb'),
        icon: <Link2 className="h-4 w-4 text-indigo-500" />,
        run: () => setWorkbookLinkDisplayMode('thumbnail-only'),
      },
      {
        id: 'templates',
        group: t('palette.group.linksAndFiles'),
        label: t('palette.cmd.templates'),
        keywords: t('palette.kw.templates'),
        icon: <LayoutTemplate className="h-4 w-4 text-indigo-500" />,
        run: () => onOpenTemplates(),
      },
      {
        id: 'export',
        group: t('palette.group.linksAndFiles'),
        label: t('palette.cmd.export'),
        keywords: t('palette.kw.export'),
        icon: <Download className="h-4 w-4 text-indigo-500" />,
        run: () => onOpenExport(),
      },
      {
        id: 'toggle-outline-sidebar',
        group: t('palette.group.focusPitch'),
        label: t('palette.cmd.toggleOutlineSidebar'),
        keywords: t('palette.kw.toggleOutlineSidebar'),
        shortcut: sc('app.toggleOutline'),
        icon: <LayoutPanelLeft className="h-4 w-4 text-indigo-500" />,
        run: () => toggleOutlineSidebar(),
      },
      {
        id: 'settings',
        group: t('palette.group.linksAndFiles'),
        label: t('palette.cmd.settings'),
        keywords: t('palette.kw.settings'),
        icon: <Settings className="h-4 w-4 text-slate-500" />,
        run: () => onOpenSettings(),
      },
      ...(onOpenCollab
        ? [
            {
              id: 'open-collab-modal',
              group: t('palette.group.focusPitch'),
              label: t('palette.cmd.openCollab'),
              keywords: t('palette.kw.openCollab'),
              icon: <Users className="h-4 w-4 text-indigo-500" />,
              run: () => onOpenCollab(),
            },
          ]
        : []),

      // Quick Language Switching Commands
      {
        id: 'lang-en',
        group: t('palette.group.language'),
        label: t('palette.cmd.langEn'),
        keywords: t('palette.kw.langEn'),
        icon: <Languages className="h-4 w-4 text-indigo-500" />,
        run: () => switchLanguage('en'),
      },
      {
        id: 'lang-zh-tw',
        group: t('palette.group.language'),
        label: t('palette.cmd.langZhTW'),
        keywords: t('palette.kw.langZhTW'),
        icon: <Languages className="h-4 w-4 text-indigo-500" />,
        run: () => switchLanguage('zh-TW'),
      },
      {
        id: 'lang-zh-cn',
        group: t('palette.group.language'),
        label: t('palette.cmd.langZhCN'),
        keywords: t('palette.kw.langZhCN'),
        icon: <Languages className="h-4 w-4 text-indigo-500" />,
        run: () => switchLanguage('zh-CN'),
      },
      ...registeredLocales
        .filter((loc) => !loc.isBuiltin)
        .map((loc) => ({
          id: `lang-custom-${loc.code}`,
          group: t('palette.group.language'),
          label: t('palette.cmd.langCustom', { name: loc.name, code: loc.code }),
          keywords: t('palette.kw.langCustom', {
            code: loc.code,
            name: loc.name,
            englishName: loc.englishName,
          }),
          icon: <Languages className="h-4 w-4 text-indigo-500" />,
          run: () => switchLanguage(loc.code),
        })),
      {
        id: 'lang-auto',
        group: t('palette.group.language'),
        label: t('palette.cmd.langAuto'),
        keywords: t('palette.kw.langAuto'),
        icon: <Languages className="h-4 w-4 text-indigo-500" />,
        run: () => switchLanguage('auto'),
      },

      // Themes
      {
        id: 'open-custom-theme-studio',
        group: t('palette.group.themes'),
        label: t('palette.cmd.openCustomTheme'),
        keywords: t('palette.kw.openCustomTheme'),
        icon: <Sparkles className="h-4 w-4 text-indigo-500" />,
        run: () => onOpenCustomTheme(),
      },
      ...allThemes.map((th) => {
        const displayName = getThemeDisplayName(th, locale);
        return {
          id: `theme-${th.id}`,
          group: t('palette.group.themes'),
          label: th.isCustom
            ? t('palette.cmd.applyThemeCustom', { name: displayName })
            : t('palette.cmd.applyTheme', { name: displayName }),
          keywords: `${t('palette.kw.themeBase')} ${getThemeDisplayName(th, 'en')} ${getThemeDisplayName(th, 'zh-TW')} ${getThemeDisplayName(th, 'zh-CN')} ${th.name} ${th.id} ${th.isCustom ? t('palette.kw.themeCustom') : ''}`,
          icon: <Palette className="h-4 w-4" style={{ color: th.branchColors[0] }} />,
          run: () => setTheme(th.id),
        };
      }),
    ];

    if (commandExtensions.length > 0) {
      const extCtx: ExtensionUiContext = {
        workbook,
        sheet,
        theme,
        locale,
        selectedTopicId,
        selectedTopicIds,
      };
      for (const ext of commandExtensions) {
        if (ext.when && !ext.when(extCtx)) continue;
        items.push({
          id: `ext-${ext.id}`,
          group: resolveLocalizedExtensionText(ext.group, locale, t('palette.group.linksAndTools')),
          label: resolveLocalizedExtensionText(ext.label, locale, ext.id),
          keywords: resolveLocalizedExtensionText(ext.keywords, locale, ext.id),
          shortcut: ext.shortcut,
          icon: ext.icon ?? <Sparkles className="h-4 w-4 text-indigo-500" />,
          run: () => {
            void ext.run(extCtx);
          },
        });
      }
    }

    return items;
  }, [
    t,
    locale,
    registeredLocales,
    setLocalePreference,
    formatTime,
    showToast,
    workbook,
    sheet,
    theme,
    selectedTopicId,
    selectedTopicIds,
    commandExtensions,
    workspaceViewExtensions,
    activeId,
    customKeybindings,
    sheet.topics,
    sheet.handDrawn,
    focusedTopicId,
    toggleBoundary,
    addSummaryForTopic,
    startRelationshipLinking,
    setTopicCallout,
    toggleHandDrawn,
    refreshAllLinksInSheet,
    detachTopicAction,
    resetAllBranchOffsets,
    selectSubtree,
    selectSiblings,
    addChild,
    createRootTopicAction,
    clearCanvasTopics,
    setStructure,
    toggleLogicDirection,
    flipLogicBranchSide,
    toggleLogicLineStyle,
    setViewMode,
    toggleZenMode,
    expandAllTopicsAction,
    collapseAllTopicsAction,
    expandToDepthAction,
    drillDownTopic,
    exitDrillDown,
    toggleMinimap,
    toggleInspector,
    toggleOutlineSidebar,
    openSearch,
    setWorkbookLinkDisplayMode,
    setTheme,
    onStartPitch,
    onOpenAgent,
    onOpenHistory,
    createSafetySnapshot,
    setSplitMode,
    setSecondaryViewKind,
    openNoteInSplit,
    onOpenInsertLink,
    onOpenTemplates,
    onOpenExport,
    onOpenSettings,
    onOpenCustomTheme,
    onOpenCollab,
    allThemes,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.keywords.toLowerCase().includes(q) ||
        c.group.toLowerCase().includes(q)
    );
  }, [commands, query]);

  if (!open) return null;

  const isDark = theme.isDark;

  const executeItem = (item: CommandItem) => {
    setOpen(false);
    item.run();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4">
      <div
        className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs"
        onClick={() => setOpen(false)}
      />

      <div
        className={`relative z-10 w-full max-w-xl overflow-hidden rounded-2xl border shadow-2xl ${
          isDark
            ? 'border-slate-700 bg-slate-900 text-slate-100'
            : 'border-slate-200 bg-white text-slate-800'
        }`}
      >
        <div className="flex items-center gap-2.5 border-b border-slate-400/20 px-4 py-3">
          <Command className="h-4 w-4 text-indigo-500" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                setOpen(false);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && filtered[activeIdx]) {
                e.preventDefault();
                executeItem(filtered[activeIdx]);
              }
            }}
            placeholder={t('palette.placeholder')}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:opacity-50"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-md p-1 opacity-60 hover:bg-slate-500/15 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs opacity-55">{t('palette.noResults')}</div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => executeItem(item)}
                className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-xs transition ${
                  idx === activeIdx
                    ? 'bg-indigo-600 text-white'
                    : isDark
                      ? 'hover:bg-slate-800'
                      : 'hover:bg-slate-100'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className={idx === activeIdx ? 'text-white [&>*]:!text-white' : ''}>
                    {item.icon}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{item.label}</div>
                    <div
                      className={`text-[10px] ${
                        idx === activeIdx ? 'text-indigo-100' : 'opacity-55'
                      }`}
                    >
                      {item.group}
                    </div>
                  </div>
                </div>
                {item.shortcut && (
                  <kbd
                    className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                      idx === activeIdx
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-500/15 opacity-75'
                    }`}
                  >
                    {item.shortcut}
                  </kbd>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
