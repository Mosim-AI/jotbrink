import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  Bold,
  Braces,
  Check,
  CheckSquare,
  Columns2,
  Focus,
  GitFork,
  ImagePlus,
  Italic,
  Layers,
  Link2,
  Maximize2,
  MessageSquarePlus,
  Palette,
  PenTool,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  SquareDashed,
  StickyNote,
  Tag,
  Trash2,
  Unlink2,
  X,
} from 'lucide-react';
import { compressImageFileToAttachment } from '../../core/imageUtils';
import { LINK_DISPLAY_MODE_LABELS } from '../../core/linkDisplay';
import {
  computeDescendantTaskRollup,
  NODE_FILL_SWATCHES,
  NODE_TEXT_SWATCHES,
  PRIORITY_MARKERS,
  SYMBOL_MARKERS,
  TASK_STATUS_META,
} from '../../core/markers';
import {
  collectWorkbookLabelStats,
  getActiveSheet,
  isFloatingRoot,
  isLogicStructure,
  resolveLogicBranchOwnerId,
} from '../../core/treeOps';
import type {
  LinkDisplayMode,
  TaskStatus,
  TopicShape,
  TweetCardWidth,
} from '../../core/types';
import { useAllThemes, useUiChromeTheme } from '../../store/useTheme';
import { useWorkbookStore } from '../../store/useWorkbookStore';

interface InspectorPanelProps {
  onOpenCustomTheme?: (editThemeId?: string | null) => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({ onOpenCustomTheme }) => {
  const inspectorOpen = useWorkbookStore((s) => s.inspectorOpen);
  const setInspectorOpen = useWorkbookStore((s) => s.setInspectorOpen);
  const workbook = useWorkbookStore((s) => s.workbook);
  const selectedTopicId = useWorkbookStore((s) => s.selectedTopicId);
  const selectedTopicIds = useWorkbookStore((s) => s.selectedTopicIds);

  const selectSubtree = useWorkbookStore((s) => s.selectSubtree);
  const selectSiblings = useWorkbookStore((s) => s.selectSiblings);
  const clearMultiSelection = useWorkbookStore((s) => s.clearMultiSelection);
  const detachTopicAction = useWorkbookStore((s) => s.detachTopicAction);
  const updateTopicStyle = useWorkbookStore((s) => s.updateTopicStyle);
  const batchUpdateTopicStyle = useWorkbookStore((s) => s.batchUpdateTopicStyle);
  const resetTopicStyle = useWorkbookStore((s) => s.resetTopicStyle);
  const batchResetStyle = useWorkbookStore((s) => s.batchResetStyle);
  const toggleTopicMarker = useWorkbookStore((s) => s.toggleTopicMarker);
  const batchToggleMarker = useWorkbookStore((s) => s.batchToggleMarker);
  const setTopicTaskStatus = useWorkbookStore((s) => s.setTopicTaskStatus);
  const batchSetTaskStatus = useWorkbookStore((s) => s.batchSetTaskStatus);
  const addTopicLabel = useWorkbookStore((s) => s.addTopicLabel);
  const batchAddLabel = useWorkbookStore((s) => s.batchAddLabel);
  const removeTopicLabel = useWorkbookStore((s) => s.removeTopicLabel);
  const renameTopicLabel = useWorkbookStore((s) => s.renameTopicLabel);
  const renameLabelAcrossWorkbook = useWorkbookStore((s) => s.renameLabelAcrossWorkbook);
  const setTopicNote = useWorkbookStore((s) => s.setTopicNote);
  const openNoteInSplit = useWorkbookStore((s) => s.openNoteInSplit);
  const setTopicImage = useWorkbookStore((s) => s.setTopicImage);
  const updateTopicImageWidth = useWorkbookStore((s) => s.updateTopicImageWidth);
  const batchUpdateTopicImageWidth = useWorkbookStore((s) => s.batchUpdateTopicImageWidth);
  const batchRemoveTopicImages = useWorkbookStore((s) => s.batchRemoveTopicImages);
  const setLightboxImage = useWorkbookStore((s) => s.setLightboxImage);
  const setTopicCallout = useWorkbookStore((s) => s.setTopicCallout);
  const toggleBoundary = useWorkbookStore((s) => s.toggleBoundary);
  const addSummaryForTopic = useWorkbookStore((s) => s.addSummaryForTopic);
  const startRelationshipLinking = useWorkbookStore((s) => s.startRelationshipLinking);
  const drillDownTopic = useWorkbookStore((s) => s.drillDownTopic);
  const exitDrillDown = useWorkbookStore((s) => s.exitDrillDown);
  const focusedTopicId = useWorkbookStore((s) => s.focusedTopicId);
  const setTopicLinkDisplayOverride = useWorkbookStore((s) => s.setTopicLinkDisplayOverride);
  const setTopicTweetWidth = useWorkbookStore((s) => s.setTopicTweetWidth);
  const refreshTopicLink = useWorkbookStore((s) => s.refreshTopicLink);
  const setTopicLinkCustomThumbnail = useWorkbookStore((s) => s.setTopicLinkCustomThumbnail);
  const detachTopicLink = useWorkbookStore((s) => s.detachTopicLink);
  const setStructure = useWorkbookStore((s) => s.setStructure);
  const flipLogicBranchSide = useWorkbookStore((s) => s.flipLogicBranchSide);
  const setLogicLineStyle = useWorkbookStore((s) => s.setLogicLineStyle);
  const setTheme = useWorkbookStore((s) => s.setTheme);
  const toggleHandDrawn = useWorkbookStore((s) => s.toggleHandDrawn);
  const setWorkbookLinkDisplayMode = useWorkbookStore((s) => s.setWorkbookLinkDisplayMode);
  const showToast = useWorkbookStore((s) => s.showToast);

  const [tab, setTab] = useState<'topic' | 'sheet'>('topic');
  const [tagInput, setTagInput] = useState('');
  const [editingLabel, setEditingLabel] = useState<string | null>(null);
  const [editingLabelDraft, setEditingLabelDraft] = useState('');
  const [editingLabelScope, setEditingLabelScope] = useState<'all' | 'single'>('all');
  const imageInputRef = useRef<HTMLInputElement>(null);
  const linkThumbInputRef = useRef<HTMLInputElement>(null);

  const workbookLabelStats = useMemo(() => collectWorkbookLabelStats(workbook), [workbook]);

  useEffect(() => {
    setEditingLabel(null);
    setEditingLabelDraft('');
  }, [selectedTopicId]);

  const sheet = getActiveSheet(workbook);
  const theme = useUiChromeTheme(sheet.themeId);
  const allThemes = useAllThemes();

  if (!inspectorOpen) return null;

  const isDark = theme.isDark;
  const topic = selectedTopicId ? sheet.topics[selectedTopicId] : sheet.topics[sheet.rootTopicId];
  const rollup = topic ? computeDescendantTaskRollup(sheet, topic.id) : null;
  const isMulti = selectedTopicIds.length > 1;
  const isAlreadyFloating = topic ? isFloatingRoot(sheet, topic.id) : false;
  const selectedImageIds = isMulti
    ? selectedTopicIds.filter((id) => Boolean(sheet.topics[id]?.image?.dataUrl))
    : topic?.image?.dataUrl
      ? [topic.id]
      : [];
  const activeImageWidth =
    selectedImageIds.length > 0
      ? sheet.topics[selectedImageIds[0]]?.image?.width ?? 220
      : 220;
  const isNodeDefaultBold = (id: string) => id === sheet.rootTopicId;
  const isBoldActive = isMulti
    ? selectedTopicIds.every((id) => sheet.topics[id]?.style?.bold === true)
    : (topic?.style?.bold ?? (topic ? isNodeDefaultBold(topic.id) : false));
  const isItalicActive = isMulti
    ? selectedTopicIds.every((id) => sheet.topics[id]?.style?.italic === true)
    : Boolean(topic?.style?.italic);

  const applyStyle = (patch: Parameters<typeof updateTopicStyle>[1]) => {
    if (!topic) return;
    if (isMulti) batchUpdateTopicStyle(selectedTopicIds, patch);
    else updateTopicStyle(topic.id, patch);
  };
  const applyResetStyle = () => {
    if (!topic) return;
    if (isMulti) batchResetStyle(selectedTopicIds);
    else resetTopicStyle(topic.id);
  };
  const applyTaskStatus = (st: TaskStatus) => {
    if (!topic) return;
    if (isMulti) batchSetTaskStatus(selectedTopicIds, st);
    else setTopicTaskStatus(topic.id, st);
  };
  const applyToggleMarker = (markerId: string) => {
    if (!topic) return;
    if (isMulti) batchToggleMarker(selectedTopicIds, markerId);
    else toggleTopicMarker(topic.id, markerId);
  };
  const applyAddLabel = (lbl: string) => {
    if (!topic) return;
    if (isMulti) batchAddLabel(selectedTopicIds, lbl);
    else addTopicLabel(topic.id, lbl);
  };

  const panelCls = isDark
    ? 'border-slate-800 mf-surface-glass text-slate-100'
    : 'border-slate-200 mf-surface-glass text-slate-800';

  const sectionCls = isDark
    ? 'border-slate-800 bg-slate-950/50'
    : 'border-slate-200/80 bg-slate-50/70';

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !topic) return;
    try {
      const attachment = await compressImageFileToAttachment(file);
      setTopicImage(topic.id, attachment);
      showToast('🖼️ 已自動壓縮並附加圖片至節點');
    } catch {
      showToast('圖片讀取失敗');
    } finally {
      e.target.value = '';
    }
  };

  const handleUploadCustomLinkThumb = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !topic?.link) return;
    try {
      const attachment = await compressImageFileToAttachment(file, { maxDimension: 640 });
      setTopicLinkCustomThumbnail(topic.id, attachment.dataUrl);
    } catch {
      showToast('自訂縮圖讀取失敗');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <aside
      className={`z-30 flex h-full w-80 shrink-0 flex-col border-l shadow-xl backdrop-blur-md ${panelCls}`}
    >
      {/* Header & Tabs */}
      <div className="flex items-center justify-between border-b border-slate-400/20 px-3.5 py-2.5">
        <div className="flex items-center gap-1 rounded-lg bg-slate-500/10 p-0.5 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('topic')}
            className={`rounded-md px-2.5 py-1 transition ${
              tab === 'topic'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'opacity-70 hover:opacity-100'
            }`}
          >
            節點格式與屬性
          </button>
          <button
            type="button"
            onClick={() => setTab('sheet')}
            className={`rounded-md px-2.5 py-1 transition ${
              tab === 'sheet'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'opacity-70 hover:opacity-100'
            }`}
          >
            畫布設定
          </button>
        </div>

        <button
          type="button"
          onClick={() => setInspectorOpen(false)}
          title="關閉檢查器"
          className="rounded-lg p-1 opacity-65 transition hover:bg-slate-500/15 hover:opacity-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 space-y-3.5 overflow-y-auto p-3.5 text-xs">
        {tab === 'topic' && topic ? (
          <>
            {/* Selected Topic / Multi-Select Summary & Quick Selection/Detach Tools */}
            {isMulti ? (
              <div
                data-inspector-batch-banner
                className={`rounded-xl border px-3 py-2.5 ${
                  isDark
                    ? 'border-indigo-500/40 bg-indigo-950/40 text-indigo-200'
                    : 'border-indigo-300 bg-indigo-50 text-indigo-900'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">
                    ✨ 批次編輯中：已選 {selectedTopicIds.length} 個節點
                  </span>
                  <button
                    type="button"
                    onClick={clearMultiSelection}
                    className="rounded-md bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-indigo-500"
                  >
                    取消多選
                  </button>
                </div>
                <div className="mt-1 text-[10px] opacity-80">
                  下方所有樣式（形狀／填色／字色／粗斜體）、標記、任務與標籤都會一次套用至全部所選節點。
                </div>
              </div>
            ) : (
              <div className={`space-y-2 rounded-xl border px-3 py-2 ${sectionCls}`}>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide opacity-55">
                    {isAlreadyFloating ? '已選取自由主題（可拖曳移動）' : '已選取節點'}
                  </div>
                  <div className="mt-0.5 truncate text-sm font-bold">{topic.title || '空白主題'}</div>
                </div>
                <div className="grid grid-cols-3 gap-1 pt-0.5">
                  <button
                    type="button"
                    data-select-subtree
                    onClick={() => selectSubtree(topic.id)}
                    title="一次選取此節點與底下所有子孫節點進行批次編輯"
                    className={`flex items-center justify-center gap-1 rounded-lg border py-1 text-[10px] font-semibold transition ${
                      isDark
                        ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                        : 'border-slate-200 bg-white hover:bg-slate-100'
                    }`}
                  >
                    <GitFork className="h-3 w-3 text-indigo-500" />
                    <span>選整棵樹</span>
                  </button>
                  <button
                    type="button"
                    data-select-siblings
                    onClick={() => selectSiblings(topic.id)}
                    title="一次選取與此節點同一層的所有兄弟節點"
                    className={`flex items-center justify-center gap-1 rounded-lg border py-1 text-[10px] font-semibold transition ${
                      isDark
                        ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                        : 'border-slate-200 bg-white hover:bg-slate-100'
                    }`}
                  >
                    <Layers className="h-3 w-3 text-sky-500" />
                    <span>選同層</span>
                  </button>
                  <button
                    type="button"
                    data-detach-topic
                    disabled={topic.id === sheet.rootTopicId || isAlreadyFloating}
                    onClick={() => detachTopicAction(topic.id)}
                    title="將此節點與其子樹脫離原父節點，轉成可自由移動的自由主題 (Alt+D)"
                    className={`flex items-center justify-center gap-1 rounded-lg border py-1 text-[10px] font-semibold transition disabled:opacity-35 ${
                      isDark
                        ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                        : 'border-slate-200 bg-white hover:bg-slate-100'
                    }`}
                  >
                    <Unlink2 className="h-3 w-3 text-amber-500" />
                    <span>脫離自由</span>
                  </button>
                </div>
              </div>
            )}

            {/* Phase 3: XMind Visual Elements & Focus */}
            <section className={`rounded-xl border p-3 ${sectionCls}`}>
              <div className="mb-2 font-bold">XMind 視覺標註與聚焦</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => toggleBoundary(topic.id)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[11px] font-semibold transition ${
                    sheet.boundaries?.some((b) => b.topicId === topic.id)
                      ? 'border-indigo-500 bg-indigo-600 text-white'
                      : isDark
                        ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                        : 'border-slate-200 bg-white hover:bg-slate-100'
                  }`}
                >
                  <SquareDashed className="h-3.5 w-3.5" />
                  <span>{sheet.boundaries?.some((b) => b.topicId === topic.id) ? '移除外框' : '外框分組'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => addSummaryForTopic(topic.id)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[11px] font-semibold transition ${
                    isDark
                      ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                      : 'border-slate-200 bg-white hover:bg-slate-100'
                  }`}
                >
                  <Braces className="h-3.5 w-3.5 text-emerald-500" />
                  <span>新增概要</span>
                </button>

                <button
                  type="button"
                  onClick={() => startRelationshipLinking(topic.id)}
                  title="快速拉出關聯線並點擊目標節點立即連結（快捷鍵 Ctrl+L / Alt+L）"
                  className={`flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[11px] font-semibold transition ${
                    isDark
                      ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                      : 'border-slate-200 bg-white hover:bg-slate-100'
                  }`}
                >
                  <ArrowRightLeft className="h-3.5 w-3.5 text-pink-500" />
                  <span>關聯線 (Ctrl+L)</span>
                </button>

                <button
                  type="button"
                  disabled={topic.id === sheet.rootTopicId && !focusedTopicId}
                  onClick={() =>
                    focusedTopicId === topic.id ? exitDrillDown() : drillDownTopic(topic.id)
                  }
                  className={`flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[11px] font-semibold transition disabled:opacity-35 ${
                    focusedTopicId === topic.id
                      ? 'border-indigo-500 bg-indigo-600 text-white'
                      : isDark
                        ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                        : 'border-slate-200 bg-white hover:bg-slate-100'
                  }`}
                >
                  <Focus className="h-3.5 w-3.5 text-indigo-500" />
                  <span>{focusedTopicId === topic.id ? '退出聚焦' : '聚焦分支'}</span>
                </button>
              </div>

              {isLogicStructure(sheet.structure) &&
                Boolean(resolveLogicBranchOwnerId(sheet, topic.id)) && (() => {
                  const ownerId = resolveLogicBranchOwnerId(sheet, topic.id)!;
                  const ownerNode = sheet.topics[ownerId];
                  const defaultDir = sheet.structure === 'logic-left' ? 'left' : 'right';
                  const curDir = ownerNode?.logicSide ?? defaultDir;
                  return (
                    <button
                      type="button"
                      data-inspector-flip-branch-dir
                      onClick={() => flipLogicBranchSide()}
                      title="僅獨立切換此選中分支（或其所屬主幹／自由主題）的邏輯圖方向，不影響其他分支（Alt+F）"
                      className={`mt-1.5 flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                        isDark
                          ? 'border-sky-500/40 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
                          : 'border-sky-300 bg-sky-50 text-sky-700 hover:bg-sky-100'
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        <ArrowRightLeft className="h-3.5 w-3.5" />
                        <span>獨立翻轉此分支方向 (Alt+F)</span>
                      </span>
                      <span className="rounded bg-white/25 px-1.5 py-0.5 text-[10px]">
                        目前：{curDir === 'left' ? '← 朝左' : '朝右 →'}
                      </span>
                    </button>
                  );
                })()}

              {/* Callout Speech Bubble */}
              <div className="mt-2.5">
                <label className="mb-1 flex items-center gap-1 text-[11px] font-medium opacity-75">
                  <MessageSquarePlus className="h-3 w-3 text-amber-500" />
                  <span>標註氣泡（Callout）</span>
                </label>
                <input
                  value={topic.callout?.text ?? ''}
                  onChange={(e) => setTopicCallout(topic.id, e.target.value)}
                  placeholder="輸入簡短氣泡提醒（留空即移除）…"
                  className={`w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none focus:border-amber-500 ${
                    isDark
                      ? 'border-slate-700 bg-slate-900 text-slate-100'
                      : 'border-slate-200 bg-white text-slate-800'
                  }`}
                />
              </div>
            </section>

            {/* 1. Task Progress */}
            <section className={`rounded-xl border p-3 ${sectionCls}`}>
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-bold">
                  <CheckSquare className="h-3.5 w-3.5 text-emerald-500" />
                  任務進度
                </span>
                {rollup && (
                  <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-semibold text-indigo-500">
                    子任務彙總 {rollup.done}/{rollup.total} ({rollup.percent}%)
                  </span>
                )}
              </div>
              <div className="grid grid-cols-4 gap-1">
                {(['none', 'todo', 'in-progress', 'done'] as TaskStatus[]).map((st) => {
                  const active = (topic.taskStatus ?? 'none') === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => applyTaskStatus(st)}
                      className={`rounded-lg border py-1.5 text-[11px] font-semibold transition ${
                        active
                          ? 'border-indigo-500 bg-indigo-600 text-white'
                          : isDark
                            ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                            : 'border-slate-200 bg-white hover:bg-slate-100'
                      }`}
                    >
                      {TASK_STATUS_META[st].shortLabel}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 2. Markers */}
            <section className={`rounded-xl border p-3 ${sectionCls}`}>
              <div className="mb-2 font-bold">優先級與圖示標記</div>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {PRIORITY_MARKERS.map((m) => {
                  const active = topic.markers?.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      title={m.label}
                      onClick={() => applyToggleMarker(m.id)}
                      style={{ backgroundColor: m.bgColor, color: m.color }}
                      className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold transition hover:scale-110 ${
                        active ? 'ring-2 ring-indigo-500 ring-offset-2' : 'opacity-75 hover:opacity-100'
                      }`}
                    >
                      {m.badgeText}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SYMBOL_MARKERS.map((m) => {
                  const active = topic.markers?.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      title={m.label}
                      onClick={() => applyToggleMarker(m.id)}
                      style={{ backgroundColor: m.bgColor, color: m.color }}
                      className={`flex h-6 w-6 items-center justify-center rounded-full text-xs transition hover:scale-110 ${
                        active ? 'ring-2 ring-indigo-500 ring-offset-1' : 'opacity-75 hover:opacity-100'
                      }`}
                    >
                      {m.badgeText}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 3. Labels / Tags (with inline workbook-sync rename & existing tag quick-pick) */}
            <section className={`rounded-xl border p-3 ${sectionCls}`}>
              <div className="mb-2 flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 font-bold">
                  <Tag className="h-3.5 w-3.5 text-indigo-500" />
                  <span>標籤（Labels）</span>
                </div>
                {topic.labels && topic.labels.length > 0 && (
                  <span className="text-[10px] opacity-55">雙擊可改名</span>
                )}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (tagInput.trim()) {
                    applyAddLabel(tagInput);
                    setTagInput('');
                  }
                }}
                className="flex gap-1.5"
              >
                <input
                  data-inspector-label-input
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  placeholder="輸入標籤後按 Enter…"
                  className={`min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500 ${
                    isDark
                      ? 'border-slate-700 bg-slate-900 text-slate-100'
                      : 'border-slate-200 bg-white text-slate-800'
                  }`}
                />
                <button
                  type="submit"
                  data-inspector-label-add-btn
                  className="rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  新增
                </button>
              </form>

              {topic.labels && topic.labels.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {topic.labels.map((lbl) => (
                    <span
                      key={lbl}
                      data-inspector-label-pill={lbl}
                      onDoubleClick={() => {
                        setEditingLabel(lbl);
                        setEditingLabelDraft(lbl);
                        setEditingLabelScope('all');
                      }}
                      title="雙擊或點鉛筆可更名（預設全檔同步更新）"
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                        editingLabel === lbl
                          ? 'bg-indigo-600 text-white'
                          : 'bg-indigo-500/15 text-indigo-500 hover:bg-indigo-500/25'
                      }`}
                    >
                      <span>#{lbl}</span>
                      <button
                        type="button"
                        data-inspector-edit-label={lbl}
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingLabel(lbl);
                          setEditingLabelDraft(lbl);
                          setEditingLabelScope('all');
                        }}
                        title={`編輯或全檔更名 #${lbl}`}
                        className="opacity-70 transition hover:opacity-100"
                      >
                        <Pencil className="h-2.5 w-2.5" />
                      </button>
                      <button
                        type="button"
                        data-inspector-remove-label={lbl}
                        onClick={(e) => {
                          e.stopPropagation();
                          removeTopicLabel(topic.id, lbl);
                          if (editingLabel === lbl) setEditingLabel(null);
                        }}
                        title={`從此節點移除 #${lbl}`}
                        className="hover:text-rose-500"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {/* Inline Label Rename Box (Default: Sync Across Whole Workbook!) */}
              {editingLabel && topic.labels?.includes(editingLabel) && (() => {
                const statForEditing = workbookLabelStats.find((st) => st.label === editingLabel);
                const globalCount = statForEditing?.totalCount ?? 1;
                const normalizedDraft = editingLabelDraft.trim().replace(/^#/, '');
                const willMergeGlobal =
                  editingLabelScope === 'all' &&
                  Boolean(normalizedDraft) &&
                  normalizedDraft !== editingLabel &&
                  workbookLabelStats.some((st) => st.label === normalizedDraft);

                const commitLabelRename = () => {
                  if (normalizedDraft && normalizedDraft !== editingLabel) {
                    if (editingLabelScope === 'all') {
                      renameLabelAcrossWorkbook(editingLabel, normalizedDraft);
                    } else {
                      renameTopicLabel(topic.id, editingLabel, normalizedDraft);
                    }
                  }
                  setEditingLabel(null);
                  setEditingLabelDraft('');
                };

                return (
                  <form
                    data-inspector-label-edit-form
                    onSubmit={(e) => {
                      e.preventDefault();
                      commitLabelRename();
                    }}
                    className={`mt-2.5 space-y-2 rounded-lg border p-2 ${
                      isDark
                        ? 'border-indigo-500/40 bg-slate-900/90'
                        : 'border-indigo-200 bg-indigo-50/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-[10px]">
                      <span className="truncate font-semibold text-indigo-500">
                        修改 #{editingLabel}
                      </span>
                      <div
                        className={`inline-flex shrink-0 rounded-md p-0.5 ${
                          isDark ? 'bg-slate-800' : 'bg-white'
                        }`}
                      >
                        <button
                          type="button"
                          data-inspector-edit-scope="all"
                          onClick={() => setEditingLabelScope('all')}
                          className={`rounded px-1.5 py-0.5 font-semibold transition ${
                            editingLabelScope === 'all'
                              ? 'bg-indigo-600 text-white'
                              : 'opacity-70 hover:opacity-100'
                          }`}
                        >
                          全檔 ({globalCount})
                        </button>
                        <button
                          type="button"
                          data-inspector-edit-scope="single"
                          onClick={() => setEditingLabelScope('single')}
                          className={`rounded px-1.5 py-0.5 font-semibold transition ${
                            editingLabelScope === 'single'
                              ? 'bg-indigo-600 text-white'
                              : 'opacity-70 hover:opacity-100'
                          }`}
                        >
                          僅此節點
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <span className="font-mono text-xs font-bold text-indigo-500">#</span>
                      <input
                        autoFocus
                        data-inspector-label-edit-input
                        value={editingLabelDraft}
                        onChange={(e) => setEditingLabelDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            e.preventDefault();
                            setEditingLabel(null);
                            setEditingLabelDraft('');
                          }
                        }}
                        className={`min-w-0 flex-1 rounded-md border border-indigo-500 px-2 py-1 text-xs outline-none ${
                          isDark ? 'bg-slate-950 text-white' : 'bg-white text-slate-900'
                        }`}
                      />
                      <button
                        type="submit"
                        data-inspector-label-edit-confirm
                        title="確認更名"
                        className="rounded-md bg-indigo-600 p-1 text-white transition hover:bg-indigo-500"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        data-inspector-label-edit-cancel
                        onClick={() => {
                          setEditingLabel(null);
                          setEditingLabelDraft('');
                        }}
                        title="取消"
                        className="rounded-md p-1 opacity-70 transition hover:bg-slate-500/15 hover:opacity-100"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <p
                      className={`text-[10px] leading-snug ${
                        willMergeGlobal ? 'font-semibold text-amber-500' : 'opacity-65'
                      }`}
                    >
                      {willMergeGlobal
                        ? `⚠ #${normalizedDraft} 已存在，確認後將全檔合併去重`
                        : editingLabelScope === 'all'
                          ? `將同步更新全檔 ${globalCount} 個節點（可 Ctrl+Z 復原）`
                          : '僅更新目前選中節點，不影響其他節點'}
                    </p>
                  </form>
                );
              })()}

              {/* Existing Workbook Labels Quick-Pick / Autocomplete */}
              {(() => {
                const q = tagInput.trim().replace(/^#/, '').toLowerCase();
                const currentSet = new Set(topic.labels ?? []);
                const quickLabels = workbookLabelStats
                  .filter((st) => (isMulti || !currentSet.has(st.label)))
                  .filter((st) => (!q ? true : st.label.toLowerCase().includes(q)))
                  .slice(0, 10);
                if (quickLabels.length === 0) return null;
                return (
                  <div className="mt-2.5 border-t border-slate-500/15 pt-2">
                    <div className="mb-1.5 text-[10px] font-medium opacity-60">
                      本檔已有標籤（點選快速套用）
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {quickLabels.map((st) => (
                        <button
                          key={st.label}
                          type="button"
                          data-inspector-quick-label={st.label}
                          onClick={() => {
                            applyAddLabel(st.label);
                            setTagInput('');
                          }}
                          className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10.5px] font-medium transition ${
                            isDark
                              ? 'border-slate-700 bg-slate-800/80 text-slate-200 hover:border-indigo-500 hover:text-indigo-300'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-400 hover:text-indigo-600'
                          }`}
                        >
                          <span>+#{st.label}</span>
                          <span className="font-mono text-[9.5px] opacity-55">{st.totalCount}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </section>

            {/* 4. Notes (Markdown) */}
            <section className={`rounded-xl border p-3 ${sectionCls}`}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold">
                  <StickyNote className="h-3.5 w-3.5 text-amber-500" />
                  <span>備註（支援 Markdown）</span>
                </div>
                <button
                  type="button"
                  data-inspector-open-note-split
                  onClick={() => openNoteInSplit(topic.id, false)}
                  title="將此備註獨立拉出至右側 Split 分頁，享寬敞編輯與 Markdown 即時預覽"
                  className="flex items-center gap-1 rounded-md bg-indigo-500/15 px-2 py-0.5 text-[10px] font-semibold text-indigo-500 transition hover:bg-indigo-500/25"
                >
                  <Columns2 className="h-3 w-3" />
                  <span>開在 Split 分頁</span>
                </button>
              </div>
              <textarea
                rows={4}
                value={topic.note ?? ''}
                onChange={(e) => setTopicNote(topic.id, e.target.value)}
                placeholder="為此主題撰寫詳細補充說明或重點摘要…"
                className={`w-full resize-y rounded-lg border p-2 text-xs leading-relaxed outline-none focus:border-indigo-500 ${
                  isDark
                    ? 'border-slate-700 bg-slate-900 text-slate-100'
                    : 'border-slate-200 bg-white text-slate-800'
                }`}
              />
            </section>

            {/* 5. Node Visual Style */}
            <section className={`rounded-xl border p-3 ${sectionCls}`}>
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-bold">
                  <Palette className="h-3.5 w-3.5 text-indigo-500" />
                  節點樣式
                </span>
                <button
                  type="button"
                  onClick={applyResetStyle}
                  className="flex items-center gap-1 text-[11px] opacity-65 hover:opacity-100"
                >
                  <RotateCcw className="h-3 w-3" />
                  {isMulti ? '批次重設' : '重設'}
                </button>
              </div>

              {/* Shape */}
              <div className="mb-2.5 grid grid-cols-5 gap-1">
                {(
                  [
                    { value: 'default', label: '預設' },
                    { value: 'rounded', label: '圓角' },
                    { value: 'pill', label: '膠囊' },
                    { value: 'rect', label: '方框' },
                    { value: 'underline', label: '底線' },
                  ] as { value: TopicShape; label: string }[]
                ).map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    data-inspector-shape={s.value}
                    onClick={() => applyStyle({ shape: s.value })}
                    className={`rounded-md border py-1 text-[11px] font-medium transition ${
                      !isMulti && (topic.style?.shape ?? 'default') === s.value
                        ? 'border-indigo-500 bg-indigo-600 text-white'
                        : isDark
                          ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                          : 'border-slate-200 bg-white hover:bg-slate-100'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              {/* Bold / Italic */}
              <div className="mb-2.5 flex gap-1.5">
                <button
                  type="button"
                  data-inspector-bold
                  onClick={() => applyStyle({ bold: !isBoldActive })}
                  className={`flex flex-1 items-center justify-center gap-1 rounded-lg border py-1.5 font-semibold transition ${
                    isBoldActive
                      ? 'border-indigo-500 bg-indigo-600 text-white'
                      : isDark
                        ? 'border-slate-700 bg-slate-900'
                        : 'border-slate-200 bg-white'
                  }`}
                >
                  <Bold className="h-3.5 w-3.5" />
                  粗體
                </button>
                <button
                  type="button"
                  data-inspector-italic
                  onClick={() => applyStyle({ italic: !isItalicActive })}
                  className={`flex flex-1 items-center justify-center gap-1 rounded-lg border py-1.5 font-semibold transition ${
                    isItalicActive
                      ? 'border-indigo-500 bg-indigo-600 text-white'
                      : isDark
                        ? 'border-slate-700 bg-slate-900'
                        : 'border-slate-200 bg-white'
                  }`}
                >
                  <Italic className="h-3.5 w-3.5" />
                  斜體
                </button>
              </div>

              {/* Fill color */}
              <div className="mb-1 text-[11px] font-medium opacity-70">填色背景</div>
              <div className="mb-2.5 flex flex-wrap gap-1.5">
                {NODE_FILL_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => applyStyle({ bgColor: hex })}
                    style={{ backgroundColor: hex }}
                    className={`h-5 w-5 rounded-full border border-slate-400/50 transition hover:scale-110 ${
                      !isMulti && topic.style?.bgColor === hex ? 'ring-2 ring-indigo-500 ring-offset-1' : ''
                    }`}
                  />
                ))}
              </div>

              {/* Text color */}
              <div className="mb-1 text-[11px] font-medium opacity-70">文字色彩</div>
              <div className="flex flex-wrap gap-1.5">
                {NODE_TEXT_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => applyStyle({ textColor: hex })}
                    style={{ backgroundColor: hex }}
                    className={`h-5 w-5 rounded-full border border-slate-400/50 transition hover:scale-110 ${
                      topic.style?.textColor === hex ? 'ring-2 ring-indigo-500 ring-offset-1' : ''
                    }`}
                  />
                ))}
              </div>
            </section>

            {/* 6. Local Image Attachment (supports single + multi-select batch width!) */}
            <section className={`rounded-xl border p-3 ${sectionCls}`}>
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-bold">
                  <ImagePlus className="h-3.5 w-3.5 text-sky-500" />
                  <span>
                    {isMulti && selectedImageIds.length > 0
                      ? `本機圖片附件（批次 ${selectedImageIds.length} 張）`
                      : '本機圖片附件'}
                  </span>
                </span>
                {selectedImageIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      isMulti
                        ? batchRemoveTopicImages(selectedImageIds)
                        : setTopicImage(topic.id, null)
                    }
                    className="flex items-center gap-1 text-[11px] text-rose-500 hover:underline"
                  >
                    <Trash2 className="h-3 w-3" />
                    {isMulti ? '批次移除' : '移除'}
                  </button>
                )}
              </div>

              {!isMulti && topic.image?.dataUrl && (
                <div
                  onClick={() => setLightboxImage(topic.image!)}
                  title="點擊放大燈箱檢視"
                  className="group/prev relative mb-2.5 cursor-zoom-in overflow-hidden rounded-lg border border-slate-500/20"
                >
                  <img
                    src={topic.image.dataUrl}
                    alt={topic.image.name || 'node attachment'}
                    className="max-h-36 w-full bg-slate-950/5 object-contain"
                  />
                  <span className="absolute right-1.5 top-1.5 flex items-center gap-1 rounded bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-medium text-white opacity-0 transition group-hover/prev:opacity-100">
                    <Maximize2 className="h-2.5 w-2.5" />
                    燈箱放大
                  </span>
                </div>
              )}

              {selectedImageIds.length > 0 && (
                <div className="mb-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="opacity-70">
                      {isMulti ? `批次調整 ${selectedImageIds.length} 張顯示寬度` : '卡片顯示寬度'}
                    </span>
                    <span className="font-mono font-semibold text-indigo-500">
                      {activeImageWidth}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={64}
                    max={440}
                    step={4}
                    data-image-width-slider
                    value={activeImageWidth}
                    onChange={(e) => {
                      const nextW = Number(e.target.value);
                      if (isMulti) batchUpdateTopicImageWidth(selectedImageIds, nextW);
                      else updateTopicImageWidth(topic.id, nextW);
                    }}
                    className="w-full accent-indigo-600"
                  />
                  <div className="grid grid-cols-4 gap-1">
                    {[64, 140, 220, 320].map((w) => (
                      <button
                        key={w}
                        type="button"
                        data-image-width-preset={w}
                        onClick={() => {
                          if (isMulti) batchUpdateTopicImageWidth(selectedImageIds, w);
                          else updateTopicImageWidth(topic.id, w);
                        }}
                        className={`rounded-md border py-0.5 text-[10px] font-semibold transition ${
                          !isMulti && activeImageWidth === w
                            ? 'border-indigo-500 bg-indigo-500/15 text-indigo-500'
                            : isDark
                              ? 'border-slate-700 hover:bg-slate-800'
                              : 'border-slate-200 hover:bg-white'
                        }`}
                      >
                        {w}px
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {!isMulti && (
                <>
                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    className={`flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed py-2 text-xs font-medium transition ${
                      isDark
                        ? 'border-slate-700 hover:bg-slate-800'
                        : 'border-slate-300 hover:bg-white'
                    }`}
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    <span>{topic.image ? '更換本機圖片' : '上傳本機圖片至節點'}</span>
                  </button>
                  <div className="mt-1.5 text-center text-[10px] opacity-60">
                    畫布 <kbd className="rounded bg-slate-500/15 px-1 font-mono">Ctrl+V</kbd> 新增圖片子節點 ·{' '}
                    <kbd className="rounded bg-slate-500/15 px-1 font-mono">Ctrl+Shift+V</kbd> 直接附掛
                  </div>
                </>
              )}
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleUploadImage(e)}
                className="hidden"
              />
            </section>

            {/* 7. Link Card Controls (if node has link) */}
            {topic.link && (
              <section className={`rounded-xl border p-3 ${sectionCls}`}>
                <div className="mb-2 flex items-center gap-1.5 font-bold">
                  <Link2 className="h-3.5 w-3.5 text-indigo-500" />
                  <span>此節點連結覆寫</span>
                </div>
                <div className="mb-2 truncate font-mono text-[10px] opacity-65">
                  {topic.link.url}
                </div>
                <select
                  value={topic.link.displayModeOverride ?? 'inherit'}
                  onChange={(e) =>
                    setTopicLinkDisplayOverride(
                      topic.id,
                      e.target.value as 'inherit' | LinkDisplayMode
                    )
                  }
                  className={`mb-2 w-full rounded-lg border px-2 py-1.5 text-xs outline-none ${
                    isDark
                      ? 'border-slate-700 bg-slate-900 text-slate-100'
                      : 'border-slate-200 bg-white text-slate-800'
                  }`}
                >
                  <option value="inherit">跟隨檔案／全局設定</option>
                  {(['both', 'title-only', 'thumbnail-only', 'url-raw'] as LinkDisplayMode[]).map(
                    (m) => (
                      <option key={m} value={m}>
                        僅此節點：{LINK_DISPLAY_MODE_LABELS[m].label}
                      </option>
                    )
                  )}
                </select>
                {topic.link.mediaType === 'tweet' && (
                  <div className="mb-2">
                    <div className="mb-1 text-[10.5px] font-semibold opacity-70">
                      推文卡片寬度（X Embed）
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'sm', label: '精巧' },
                          { id: 'md', label: '標準' },
                          { id: 'lg', label: '寬版' },
                        ] as Array<{ id: TweetCardWidth; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          data-tweet-width-btn={opt.id}
                          onClick={() => setTopicTweetWidth(topic.id, opt.id)}
                          className={`rounded-md border py-1 text-[11px] font-semibold transition ${
                            (topic.link?.tweetWidth ?? 'md') === opt.id
                              ? 'border-indigo-500 bg-indigo-600 text-white'
                              : isDark
                                ? 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => refreshTopicLink(topic.id)}
                    className="flex items-center justify-center gap-1 rounded-lg border border-indigo-500/40 py-1.5 font-semibold text-indigo-500 hover:bg-indigo-500/10"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>重新抓取</span>
                  </button>
                  <button
                    type="button"
                    data-replace-link-thumb
                    onClick={() => linkThumbInputRef.current?.click()}
                    className={`flex items-center justify-center gap-1 rounded-lg border py-1.5 font-semibold transition ${
                      isDark
                        ? 'border-slate-700 text-slate-200 hover:bg-slate-800'
                        : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <ImagePlus className="h-3 w-3" />
                    <span>替換縮圖</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => detachTopicLink(topic.id)}
                  className="mt-1.5 w-full rounded-lg border border-rose-500/40 py-1.5 font-semibold text-rose-500 hover:bg-rose-500/10"
                >
                  解除連結（保留文字）
                </button>
                <input
                  ref={linkThumbInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleUploadCustomLinkThumb(e)}
                  className="hidden"
                />
              </section>
            )}
          </>
        ) : (
          /* Sheet & File Settings Tab */
          <>
            <section className={`rounded-xl border p-3 ${sectionCls}`}>
              <div className="mb-2 flex items-center gap-1.5 font-bold">
                <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-500" />
                <span>目前畫布結構</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { value: 'mind-map', label: '心智圖' },
                    { value: 'logic-right', label: '邏輯圖（向右 →）' },
                    { value: 'logic-left', label: '邏輯圖（← 向左）' },
                    { value: 'tree-chart', label: '樹狀圖' },
                    { value: 'tree-table', label: '樹狀表格' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    onClick={() => setStructure(s.value)}
                    className={`rounded-lg border py-2 text-xs font-semibold transition ${
                      sheet.structure === s.value
                        ? 'border-indigo-500 bg-indigo-600 text-white'
                        : isDark
                          ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                          : 'border-slate-200 bg-white hover:bg-slate-100'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              {isLogicStructure(sheet.structure) && (
                <div className="mt-2.5 border-t border-slate-400/15 pt-2.5">
                  <div className="mb-1.5 text-[11px] font-semibold opacity-75">邏輯圖連線風格</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { value: 'elbow', label: '經典圓角折線（預設）' },
                        { value: 'curve', label: '單向柔順曲線' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setLogicLineStyle(opt.value)}
                        className={`rounded-lg border py-1.5 text-[11px] font-semibold transition ${
                          (sheet.logicLineStyle ?? 'elbow') === opt.value
                            ? 'border-indigo-500 bg-indigo-500/15 text-indigo-500'
                            : isDark
                              ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                              : 'border-slate-200 bg-white hover:bg-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            <section className={`rounded-xl border p-3 ${sectionCls}`}>
              <div className="mb-2 font-bold">本檔連結顯示模式</div>
              <select
                value={workbook.linkSettings.displayMode}
                onChange={(e) =>
                  setWorkbookLinkDisplayMode(e.target.value as 'inherit' | LinkDisplayMode)
                }
                className={`w-full rounded-lg border px-2.5 py-2 text-xs outline-none ${
                  isDark
                    ? 'border-slate-700 bg-slate-900 text-slate-100'
                    : 'border-slate-200 bg-white text-slate-800'
                }`}
              >
                <option value="inherit">跟隨全局設定</option>
                {(['both', 'title-only', 'thumbnail-only', 'url-raw'] as LinkDisplayMode[]).map(
                  (m) => (
                    <option key={m} value={m}>
                      {LINK_DISPLAY_MODE_LABELS[m].label}
                    </option>
                  )
                )}
              </select>
            </section>

            <section className={`rounded-xl border p-3 ${sectionCls}`}>
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-bold">
                  <PenTool className="h-3.5 w-3.5 text-amber-500" />
                  <span>手繪草圖風格</span>
                </span>
                <button
                  type="button"
                  data-toggle-hand-drawn
                  onClick={toggleHandDrawn}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                    sheet.handDrawn
                      ? 'bg-amber-500 text-white shadow-xs'
                      : isDark
                        ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                  }`}
                >
                  {sheet.handDrawn ? '✏️ 已開啟' : '標準線條'}
                </button>
              </div>
              <p className="text-[11px] leading-relaxed opacity-65">
                為分支連線與卡片邊框套用有機手繪微抖筆觸（同步支援 SVG / PNG 匯出）。
              </p>
            </section>

            <section className={`rounded-xl border p-3 ${sectionCls}`}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="font-bold">色彩主題</span>
                {onOpenCustomTheme && (
                  <button
                    type="button"
                    data-inspector-open-custom-theme
                    onClick={() => onOpenCustomTheme(null)}
                    className="flex items-center gap-1 rounded-md bg-indigo-500/15 px-2 py-0.5 text-[11px] font-semibold text-indigo-500 transition hover:bg-indigo-500/25"
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>自訂色票</span>
                  </button>
                )}
              </div>
              <div className="space-y-1.5">
                {allThemes.map((t) => (
                  <div
                    key={t.id}
                    className={`flex items-center justify-between rounded-lg border transition ${
                      sheet.themeId === t.id
                        ? 'border-indigo-500 bg-indigo-500/15 text-indigo-500'
                        : isDark
                          ? 'border-slate-800 bg-slate-900 hover:bg-slate-800'
                          : 'border-slate-200 bg-white hover:bg-slate-100'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setTheme(t.id)}
                      className="flex min-w-0 flex-1 items-center justify-between gap-2 px-3 py-2 text-xs font-medium"
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate">{t.name}</span>
                        {t.isCustom && (
                          <span className="shrink-0 rounded bg-purple-500/15 px-1 py-0.2 text-[9px] font-bold text-purple-500">
                            自訂
                          </span>
                        )}
                      </span>
                      <div className="flex shrink-0 gap-1">
                        {t.branchColors.slice(0, 4).map((c, idx) => (
                          <span
                            key={`${t.id}-${idx}-${c}`}
                            className="h-3 w-3 rounded-full"
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </button>
                    {t.isCustom && onOpenCustomTheme && (
                      <button
                        type="button"
                        onClick={() => onOpenCustomTheme(t.id)}
                        title="編輯此自訂主題"
                        className="mr-1.5 rounded p-1 opacity-55 transition hover:bg-slate-500/20 hover:opacity-100"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {onOpenCustomTheme && (
                <button
                  type="button"
                  onClick={() => onOpenCustomTheme(null)}
                  className={`mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed py-1.5 text-xs font-semibold transition ${
                    isDark
                      ? 'border-slate-700 text-indigo-400 hover:bg-slate-800'
                      : 'border-slate-300 text-indigo-600 hover:bg-slate-100'
                  }`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>貼上色票產生新主題</span>
                </button>
              )}
            </section>
          </>
        )}
      </div>
    </aside>
  );
};
