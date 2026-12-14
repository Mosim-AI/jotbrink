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
  Presentation,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  SquareDashed,
  StickyNote,
  Table2,
  Users,
  X,
} from 'lucide-react';
import { getShortcutDisplayForAction } from '../../core/shortcuts';
import type { MindMapTheme } from '../../core/themes';
import { getActiveSheet } from '../../core/treeOps';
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
  const allThemes = useAllThemes();
  const customKeybindings = useSettingsStore((s) => s.settings.customKeybindings);
  const open = useWorkbookStore((s) => s.commandPaletteOpen);
  const setOpen = useWorkbookStore((s) => s.setCommandPaletteOpen);
  const workbook = useWorkbookStore((s) => s.workbook);
  const selectedTopicId = useWorkbookStore((s) => s.selectedTopicId);
  const focusedTopicId = useWorkbookStore((s) => s.focusedTopicId);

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
  const openNoteInSplit = useWorkbookStore((s) => s.openNoteInSplit);

  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  const sheet = getActiveSheet(workbook);
  const activeId = selectedTopicId ?? sheet.rootTopicId;

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
    }
  }, [open]);

  const commands = useMemo<CommandItem[]>(() => {
    const sc = (id: Parameters<typeof getShortcutDisplayForAction>[0]) =>
      getShortcutDisplayForAction(id, customKeybindings);
    const items: CommandItem[] = [
      // Visual Elements
      {
        id: 'boundary',
        group: 'XMind 視覺元素',
        label: '新增／切換外框分組（Boundary）',
        keywords: 'boundary 外框 分組 框選',
        icon: <SquareDashed className="h-4 w-4 text-indigo-500" />,
        run: () => toggleBoundary(activeId),
      },
      {
        id: 'summary',
        group: 'XMind 視覺元素',
        label: '新增花括號概要（Summary）',
        keywords: 'summary 概要 總結 括號',
        icon: <Braces className="h-4 w-4 text-emerald-500" />,
        run: () => addSummaryForTopic(activeId),
      },
      {
        id: 'relationship',
        group: 'XMind 視覺元素',
        label: '建立跨分支關聯線（MindNode 風格即時拉線）',
        keywords: 'relationship mindnode 關聯 連線 箭頭 ctrl+l',
        shortcut: sc('topic.startRelationship'),
        icon: <ArrowRightLeft className="h-4 w-4 text-pink-500" />,
        run: () => startRelationshipLinking(activeId),
      },
      {
        id: 'callout',
        group: 'XMind 視覺元素',
        label: '新增／更新標註氣泡（Callout）',
        keywords: 'callout 氣泡 標註 提醒',
        icon: <MessageSquarePlus className="h-4 w-4 text-amber-500" />,
        run: () => setTopicCallout(activeId, sheet.topics[activeId]?.callout?.text || '重點備註'),
      },
      {
        id: 'hand-drawn',
        group: 'XMind 視覺元素',
        label: sheet.handDrawn ? '關閉手繪草圖風格（回標準線條）' : '開啟手繪草圖風格（Hand-Drawn Sketch）',
        keywords: 'sketch hand drawn 手繪 草圖 筆觸',
        icon: <PenTool className="h-4 w-4 text-amber-500" />,
        run: () => toggleHandDrawn(),
      },
      {
        id: 'batch-refresh-links',
        group: '連結與工具',
        label: '批次刷新本畫布所有連結標題與縮圖',
        keywords: 'refresh links thumbnail 批次 刷新 縮圖 連結',
        icon: <RefreshCw className="h-4 w-4 text-emerald-500" />,
        run: () => refreshAllLinksInSheet(),
      },
      {
        id: 'detach-floating',
        group: 'XMind 視覺元素',
        label: '將目前節點脫離為自由主題（Floating Topic）',
        keywords: 'detach floating free 脫離 自由 移動',
        shortcut: sc('topic.detachFloating'),
        icon: <ArrowRightLeft className="h-4 w-4 text-amber-500" />,
        run: () => detachTopicAction(activeId),
      },
      {
        id: 'reset-branch-offsets',
        group: 'XMind 視覺元素',
        label: '重置第一層主分支自由位置並自動對齊',
        keywords: 'reset align offset 重置 對齊 主分支',
        icon: <Sparkles className="h-4 w-4 text-indigo-500" />,
        run: () => resetAllBranchOffsets(),
      },
      {
        id: 'select-subtree',
        group: '結構與視圖',
        label: '多選：選取目前節點的整棵子樹',
        keywords: 'select subtree multi 多選 子樹 批次',
        icon: <ListTree className="h-4 w-4 text-sky-500" />,
        run: () => selectSubtree(activeId),
      },
      {
        id: 'select-siblings',
        group: '結構與視圖',
        label: '多選：選取與目前節點同層的所有節點',
        keywords: 'select siblings multi 多選 同層 兄弟',
        icon: <Network className="h-4 w-4 text-sky-500" />,
        run: () => selectSiblings(activeId),
      },

      // Views & Structures
      {
        id: 'struct-mindmap',
        group: '結構與視圖',
        label: '切換為：心智圖（Mind Map）',
        keywords: 'mindmap 心智圖 結構',
        icon: <Network className="h-4 w-4 text-indigo-500" />,
        run: () => setStructure('mind-map'),
      },
      {
        id: 'struct-logic-right',
        group: '結構與視圖',
        label: '切換為：向右邏輯圖（Logic Chart →）',
        keywords: 'logic right 邏輯圖 向右 結構',
        icon: <GitBranch className="h-4 w-4 text-indigo-500" />,
        run: () => setStructure('logic-right'),
      },
      {
        id: 'struct-logic-left',
        group: '結構與視圖',
        label: '切換為：向左邏輯圖（← Logic Chart）',
        keywords: 'logic left 邏輯圖 向左 結構',
        icon: <GitBranch className="h-4 w-4 text-indigo-500" />,
        run: () => setStructure('logic-left'),
      },
      {
        id: 'flip-logic-branch',
        group: '結構與視圖',
        label: '邏輯圖：僅翻轉目前選中分支方向（左 ⇄ 右）',
        keywords: 'logic branch flip single 邏輯圖 翻轉 分支 單獨 左 右',
        shortcut: sc('topic.flipLogicSide'),
        icon: <ArrowRightLeft className="h-4 w-4 text-sky-500" />,
        run: () => flipLogicBranchSide(),
      },
      {
        id: 'toggle-logic-dir',
        group: '結構與視圖',
        label: '邏輯圖：全圖一鍵統一翻轉方向（全右 ⇄ 全左）',
        keywords: 'logic flip direction all 邏輯圖 翻轉 全圖 左 右 切換',
        shortcut: sc('topic.toggleLogicDirection'),
        icon: <ArrowRightLeft className="h-4 w-4 text-indigo-500" />,
        run: () => toggleLogicDirection(),
      },
      {
        id: 'toggle-logic-line',
        group: '結構與視圖',
        label: '切換邏輯圖連線風格（經典圓角折線 ⇄ 柔順曲線）',
        keywords: 'logic line elbow curve 邏輯圖 折線 曲線 連線',
        icon: <Sparkles className="h-4 w-4 text-purple-500" />,
        run: () => toggleLogicLineStyle(),
      },
      {
        id: 'struct-treechart',
        group: '結構與視圖',
        label: '切換為：樹狀圖（Tree Chart）',
        keywords: 'treechart 樹狀圖 結構',
        icon: <ListTree className="h-4 w-4 text-indigo-500" />,
        run: () => setStructure('tree-chart'),
      },
      {
        id: 'struct-treetable',
        group: '結構與視圖',
        label: '切換為：樹狀表格（Tree Table）',
        keywords: 'treetable 樹狀表格 表格 結構',
        icon: <Table2 className="h-4 w-4 text-indigo-500" />,
        run: () => setStructure('tree-table'),
      },
      {
        id: 'view-outliner',
        group: '結構與視圖',
        label: '切換為：大綱視圖（Outliner）',
        keywords: 'outliner 大綱 清單',
        icon: <AlignLeft className="h-4 w-4 text-emerald-500" />,
        run: () => setViewMode('outliner'),
      },

      // Focus & Productivity
      {
        id: 'pitch-mode',
        group: '專注與演說',
        label: '啟動演說簡報模式（Pitch Mode）',
        keywords: 'pitch presentation 演說 簡報 投影片 f5',
        shortcut: sc('app.togglePitch'),
        icon: <Presentation className="h-4 w-4 text-rose-500" />,
        run: () => onStartPitch(),
      },
      {
        id: 'ai-agent',
        group: '專注與演說',
        label: '開啟 AI Agent 思維助手（DSH / Codex / OpenCode / 豆包 / WorkBuddy / MCP）',
        keywords: 'ai agent mcp dsh codex opencode doubao workbuddy antigravity 助手',
        shortcut: sc('app.toggleAgent'),
        icon: <Bot className="h-4 w-4 text-indigo-500" />,
        run: () => onOpenAgent(),
      },
      {
        id: 'split-note',
        group: '多檔案與並排視窗',
        label: '在右側 Split 分頁獨立開啟 Markdown 備註',
        keywords: 'note markdown split 備註 筆記 分頁 並排 md',
        shortcut: sc('app.toggleSplitNote'),
        icon: <StickyNote className="h-4 w-4 text-amber-500" />,
        run: () => openNoteInSplit(activeId, false),
      },
      {
        id: 'split-workbook',
        group: '多檔案與並排視窗',
        label: '左右並排檢視兩份檔案（Dual-Workbook Split View）',
        keywords: 'split dual workbook 並排 雙檔 分割',
        shortcut: sc('app.toggleSplitWorkbook'),
        icon: <Columns2 className="h-4 w-4 text-indigo-500" />,
        run: () => void setSplitMode('workbook'),
      },
      {
        id: 'split-view',
        group: '多檔案與並排視窗',
        label: '同檔案左右雙視角並排（例如心智圖＋樹狀表格）',
        keywords: 'split view dual 雙視角 並排 即時連動',
        icon: <LayoutPanelLeft className="h-4 w-4 text-emerald-500" />,
        run: () => void setSplitMode('view'),
      },
      {
        id: 'version-history',
        group: '版本歷史與備份',
        label: '開啟版本歷史與自動備份還原點',
        keywords: 'history version snapshot backup restore 版本 歷史 備份 還原 時光機',
        shortcut: sc('app.toggleHistory'),
        icon: <History className="h-4 w-4 text-indigo-500" />,
        run: () => onOpenHistory(),
      },
      {
        id: 'create-milestone',
        group: '版本歷史與備份',
        label: '立即建立手動里程碑還原點（永久保留）',
        keywords: 'milestone checkpoint snapshot save 里程碑 還原點 快照 備份',
        icon: <Sparkles className="h-4 w-4 text-amber-500" />,
        run: () => {
          const ts = new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' });
          void createSafetySnapshot('manual', `手動里程碑 ${ts}`, { pinned: true });
        },
      },
      {
        id: 'zen',
        group: '專注與導覽',
        label: '切換 ZEN 專注模式（含番茄鐘計時器）',
        keywords: 'zen 專注 全螢幕 番茄鐘',
        shortcut: sc('app.toggleZen'),
        icon: <Maximize className="h-4 w-4 text-emerald-500" />,
        run: () => toggleZenMode(),
      },
      {
        id: 'expand-all',
        group: '專注與導覽',
        label: '一鍵展開全部分支（Expand All）',
        keywords: 'expand all 全部展開 展開 分支',
        shortcut: sc('view.expandAll'),
        icon: <ChevronsUpDown className="h-4 w-4 text-indigo-500" />,
        run: () => expandAllTopicsAction(),
      },
      {
        id: 'collapse-all',
        group: '專注與導覽',
        label: '一鍵收合全部分支（Collapse All）',
        keywords: 'collapse all 全部收合 收合 折疊 分支',
        shortcut: sc('view.collapseAll'),
        icon: <ChevronsDownUp className="h-4 w-4 text-slate-500" />,
        run: () => collapseAllTopicsAction(),
      },
      {
        id: 'expand-depth-1',
        group: '專注與導覽',
        label: '僅展開至第 1 層主分支',
        keywords: 'level 1 depth 層級 展開',
        shortcut: 'Alt+1',
        icon: <ChevronsUpDown className="h-4 w-4 text-sky-500" />,
        run: () => expandToDepthAction(1),
      },
      {
        id: 'expand-depth-2',
        group: '專注與導覽',
        label: '展開至第 2 層分支',
        keywords: 'level 2 depth 層級 展開',
        shortcut: 'Alt+2',
        icon: <ChevronsUpDown className="h-4 w-4 text-sky-500" />,
        run: () => expandToDepthAction(2),
      },
      {
        id: 'drill-down',
        group: '專注與導覽',
        label: focusedTopicId ? '退出聚焦分支（返回完整心智圖）' : '聚焦目前選取分支（Drill Down）',
        keywords: 'drill focus 聚焦 分支',
        shortcut: sc('app.drillDown'),
        icon: <Focus className="h-4 w-4 text-indigo-500" />,
        run: () => (focusedTopicId ? exitDrillDown() : drillDownTopic(activeId)),
      },
      {
        id: 'minimap',
        group: '專注與導覽',
        label: '顯示／隱藏右下角小地圖（Minimap）',
        keywords: 'minimap 小地圖 導覽 縮圖',
        icon: <Map className="h-4 w-4 text-sky-500" />,
        run: () => toggleMinimap(),
      },
      {
        id: 'inspector',
        group: '專注與導覽',
        label: '開啟／關閉右側格式與屬性檢查器',
        keywords: 'inspector 檢查器 樣式 標記 備註',
        icon: <PanelRight className="h-4 w-4 text-indigo-500" />,
        run: () => toggleInspector(),
      },
      {
        id: 'search',
        group: '專注與導覽',
        label: '跨畫布搜尋與篩選',
        keywords: 'search filter 搜尋 篩選',
        shortcut: sc('app.search'),
        icon: <Search className="h-4 w-4 text-indigo-500" />,
        run: () => openSearch(),
      },

      // Link display modes & Actions
      {
        id: 'insert-link',
        group: '智慧連結與檔案',
        label: '插入網頁或影片連結（支援多行批次）',
        keywords: 'link url youtube bilibili 連結 影片',
        icon: <Link2 className="h-4 w-4 text-indigo-500" />,
        run: () => onOpenInsertLink(),
      },
      {
        id: 'link-both',
        group: '智慧連結與檔案',
        label: '本檔連結顯示：縮圖＋標題',
        keywords: 'link both 縮圖 標題',
        icon: <Link2 className="h-4 w-4 text-emerald-500" />,
        run: () => setWorkbookLinkDisplayMode('both'),
      },
      {
        id: 'link-title',
        group: '智慧連結與檔案',
        label: '本檔連結顯示：僅顯示標題',
        keywords: 'link title 僅標題',
        icon: <Link2 className="h-4 w-4 text-sky-500" />,
        run: () => setWorkbookLinkDisplayMode('title-only'),
      },
      {
        id: 'link-thumb',
        group: '智慧連結與檔案',
        label: '本檔連結顯示：僅顯示縮圖',
        keywords: 'link thumb 僅縮圖',
        icon: <Link2 className="h-4 w-4 text-amber-500" />,
        run: () => setWorkbookLinkDisplayMode('thumbnail-only'),
      },
      {
        id: 'templates',
        group: '智慧連結與檔案',
        label: '開啟開箱範本庫（Templates）',
        keywords: 'template 範本 模板 swot 會議 讀書',
        icon: <LayoutTemplate className="h-4 w-4 text-violet-500" />,
        run: () => onOpenTemplates(),
      },
      {
        id: 'export',
        group: '智慧連結與檔案',
        label: '匯出檔案（.xmind / PNG / SVG / PDF / Markdown / OPML / JSON）',
        keywords: 'export xmind pdf png svg markdown opml 匯出',
        icon: <Download className="h-4 w-4 text-indigo-500" />,
        run: () => onOpenExport(),
      },
      {
        id: 'toggle-outline-sidebar',
        group: '專注與演說',
        label: '展開／收合左側綱要導覽面板（XMind 風格）',
        keywords: 'outline sidebar nav 綱要 大綱 左側 側邊欄',
        shortcut: 'Alt+O',
        icon: <LayoutPanelLeft className="h-4 w-4 text-indigo-500" />,
        run: () => toggleOutlineSidebar(),
      },
      {
        id: 'settings',
        group: '智慧連結與檔案',
        label: '開啟全局連結與偏好設定',
        keywords: 'settings 設定 全局',
        icon: <Settings className="h-4 w-4 text-slate-500" />,
        run: () => onOpenSettings(),
      },
      ...(onOpenCollab
        ? [
            {
              id: 'open-collab-modal',
              group: '專注與演說',
              label: '開啟多人即時協作身份與線上分享指南（浮動游標／Tailscale／Tunnel）',
              keywords: 'collab presence cursor share tailscale tunnel 協作 游標 分享 暱稱',
              icon: <Users className="h-4 w-4 text-emerald-500" />,
              run: () => onOpenCollab(),
            },
          ]
        : []),

      // Themes
      {
        id: 'open-custom-theme-studio',
        group: '色彩主題',
        label: '開啟自訂色票主題產生器（貼上色票 / Coolors 自動配色）',
        keywords: 'custom theme palette color coolors 自訂 色票 主題 產生器 配色',
        icon: <Sparkles className="h-4 w-4 text-purple-500" />,
        run: () => onOpenCustomTheme(),
      },
      ...allThemes.map((t) => ({
        id: `theme-${t.id}`,
        group: '色彩主題',
        label: `套用主題：${t.name}${t.isCustom ? '（自訂）' : ''}`,
        keywords: `theme 主題 配色 ${t.name} ${t.id} ${t.isCustom ? '自訂 custom' : ''}`,
        icon: <Palette className="h-4 w-4" style={{ color: t.branchColors[0] }} />,
        run: () => setTheme(t.id),
      })),
    ];

    return items;
  }, [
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
            placeholder="輸入指令（如：外框、概要、關聯線、ZEN、小地圖、範本、XMind）…"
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
            <div className="py-10 text-center text-xs opacity-55">找不到符合的指令</div>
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
