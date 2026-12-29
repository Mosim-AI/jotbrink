import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Globe,
  Play,
  Plus,
  Video,
} from 'lucide-react';
import {
  extractUrlsFromPaste,
  resolveLinkDisplayMode,
} from '../../core/linkDisplay';
import { handleExternalLinkClick } from '../../core/openExternalLink';
import { computeDescendantTaskRollup } from '../../core/markers';
import { getActiveSheet, hasRootTopic, topicMatchesFilter } from '../../core/treeOps';
import type { TopicNode, Workbook } from '../../core/types';
import { useI18n } from '../../i18n';
import { useSettingsStore } from '../../store/useSettingsStore';
import { matchesShortcutEvent } from '../../core/shortcuts';
import { useResolvedTheme } from '../../store/useTheme';
import { useWorkbookStore } from '../../store/useWorkbookStore';
import { TopicInlineBadges, TopicLabelPills } from '../Shared/TopicDecorations';
import { TweetEmbedCard } from '../Canvas/TweetEmbedCard';

interface FlatOutlineRow {
  topicId: string;
  depth: number;
  branchColorIndex: number;
  isFloating?: boolean;
}

interface OutlinerViewProps {
  isActivePane?: boolean;
  workbookOverride?: Workbook | null;
  onRequestActivatePane?: (selectTopicId?: string) => void;
}

export const OutlinerView: React.FC<OutlinerViewProps> = ({
  isActivePane = true,
  workbookOverride,
  onRequestActivatePane,
}) => {
  const { t } = useI18n();
  const storeWorkbook = useWorkbookStore((s) => s.workbook);
  const workbook = workbookOverride ?? storeWorkbook;
  const isSameWorkbookAsStore = workbook.id === storeWorkbook.id;
  const selectedTopicId = useWorkbookStore((s) => s.selectedTopicId);
  const editingTopicId = useWorkbookStore((s) => s.editingTopicId);
  const search = useWorkbookStore((s) => s.search);
  const focusTopicSignal = useWorkbookStore((s) => s.focusTopicSignal);
  const consumeFocusTopicSignal = useWorkbookStore((s) => s.consumeFocusTopicSignal);
  const lastConsumedFocusSeqRef = useRef<number>(0);

  const selectTopic = useWorkbookStore((s) => s.selectTopic);
  const startEditing = useWorkbookStore((s) => s.startEditing);
  const stopEditing = useWorkbookStore((s) => s.stopEditing);
  const updateTopicTitle = useWorkbookStore((s) => s.updateTopicTitle);
  const addChild = useWorkbookStore((s) => s.addChild);
  const addSibling = useWorkbookStore((s) => s.addSibling);
  const createRootTopicAction = useWorkbookStore((s) => s.createRootTopicAction);
  const removeTopic = useWorkbookStore((s) => s.removeTopic);
  const copySubtree = useWorkbookStore((s) => s.copySubtree);
  const cutSubtree = useWorkbookStore((s) => s.cutSubtree);
  const pasteSubtree = useWorkbookStore((s) => s.pasteSubtree);
  const indentTopicAction = useWorkbookStore((s) => s.indentTopicAction);
  const outdentTopicAction = useWorkbookStore((s) => s.outdentTopicAction);
  const reorderTopic = useWorkbookStore((s) => s.reorderTopic);
  const toggleTopicCollapse = useWorkbookStore((s) => s.toggleTopicCollapse);
  const cycleTopicTaskStatus = useWorkbookStore((s) => s.cycleTopicTaskStatus);
  const pasteUrls = useWorkbookStore((s) => s.pasteUrls);
  const attachLinkToTopic = useWorkbookStore((s) => s.attachLinkToTopic);
  const pasteStructuredText = useWorkbookStore((s) => s.pasteStructuredText);
  const openNoteInSplit = useWorkbookStore((s) => s.openNoteInSplit);
  const openSearch = useWorkbookStore((s) => s.openSearch);
  const setTagFilter = useWorkbookStore((s) => s.setTagFilter);
  const undo = useWorkbookStore((s) => s.undo);
  const redo = useWorkbookStore((s) => s.redo);

  const globalSettings = useSettingsStore((s) => s.settings);

  const sheet = getActiveSheet(workbook);
  const theme = useResolvedTheme(sheet.themeId);
  const isDark = theme.isDark;
  const sheetHasRoot = hasRootTopic(sheet);
  const rootTopic = sheetHasRoot ? sheet.topics[sheet.rootTopicId] : undefined;

  const isFilterActive =
    isSameWorkbookAsStore &&
    search.open &&
    (Boolean(search.query.trim()) || search.preset !== 'all' || Boolean(search.tagFilter));

  const flatRows = useMemo<FlatOutlineRow[]>(() => {
    const list: FlatOutlineRow[] = [];
    const walk = (id: string, depth: number, colorIdx: number, isFloating = false) => {
      const node = sheet.topics[id];
      if (!node) return;
      list.push({ topicId: id, depth, branchColorIndex: colorIdx, isFloating });
      if (node.collapsed) return;
      node.childrenIds.forEach((cid, idx) => {
        walk(cid, depth + 1, depth === 0 ? idx : colorIdx, isFloating);
      });
    };

    const root = hasRootTopic(sheet) ? sheet.topics[sheet.rootTopicId] : undefined;
    if (root) {
      root.childrenIds.forEach((cid, idx) => walk(cid, 1, idx, false));
    }
    (sheet.floatingTopics ?? []).forEach((ft, idx) => {
      walk(ft.topicId, 1, idx + 2, true);
    });
    return list;
  }, [sheet]);

  const [draftTitle, setDraftTitle] = useState('');
  const isComposingRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingTopicId && sheet.topics[editingTopicId]) {
      setDraftTitle(sheet.topics[editingTopicId].title);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    }
  }, [editingTopicId, sheet.topics]);

  useEffect(() => {
    if (!isActivePane || !focusTopicSignal) return;
    if (lastConsumedFocusSeqRef.current === focusTopicSignal.seq) return;
    lastConsumedFocusSeqRef.current = focusTopicSignal.seq;
    consumeFocusTopicSignal(focusTopicSignal.seq);
    const el = document.querySelector(`[data-outline-topic-id="${focusTopicSignal.topicId}"]`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [isActivePane, focusTopicSignal, consumeFocusTopicSignal]);

  // Outliner Keyboard Navigation (active pane only)
  useEffect(() => {
    if (!isActivePane) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (document.documentElement.dataset.mfRecordingShortcut === 'true') return;
      if (e.isComposing) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (editingTopicId) return;

      const isMod = e.ctrlKey || e.metaKey;
      const currentId =
        selectedTopicId && sheet.topics[selectedTopicId]
          ? selectedTopicId
          : hasRootTopic(sheet)
            ? sheet.rootTopicId
            : null;
      const kb = useSettingsStore.getState().settings.customKeybindings;

      if (matchesShortcutEvent(e, 'app.search', kb)) {
        e.preventDefault();
        openSearch();
        return;
      }
      if (matchesShortcutEvent(e, 'edit.redo', kb)) {
        e.preventDefault();
        redo();
        return;
      }
      if (matchesShortcutEvent(e, 'edit.undo', kb)) {
        e.preventDefault();
        undo();
        return;
      }
      if (isMod && e.key.toLowerCase() === 'c') {
        if (!currentId) return;
        const md = copySubtree(currentId);
        if (md) void navigator.clipboard?.writeText(md).catch(() => {});
        return;
      }
      if (isMod && e.key.toLowerCase() === 'x') {
        if (!currentId) return;
        const md = cutSubtree(currentId);
        if (md) void navigator.clipboard?.writeText(md).catch(() => {});
        return;
      }

      if (e.key === 'Tab') {
        e.preventDefault();
        if (!currentId) {
          if (!hasRootTopic(sheet)) createRootTopicAction(undefined, true);
          return;
        }
        if (e.shiftKey) outdentTopicAction(currentId);
        else indentTopicAction(currentId);
        return;
      }
      if (matchesShortcutEvent(e, 'topic.addSibling', kb, { allowExtraShift: true })) {
        e.preventDefault();
        if (!currentId) {
          if (!hasRootTopic(sheet)) createRootTopicAction(undefined, true);
          return;
        }
        addSibling(currentId, e.shiftKey ? 'before' : 'after', true);
        return;
      }
      if (e.key === ' ' || matchesShortcutEvent(e, 'topic.edit', kb)) {
        if (!currentId) return;
        e.preventDefault();
        startEditing(currentId);
        return;
      }
      if (matchesShortcutEvent(e, 'topic.delete', kb)) {
        if (currentId) {
          e.preventDefault();
          removeTopic(currentId);
        }
        return;
      }
      if (matchesShortcutEvent(e, 'topic.reorderUp', kb)) {
        if (!currentId) return;
        e.preventDefault();
        reorderTopic(currentId, 'up');
        return;
      }
      if (matchesShortcutEvent(e, 'topic.reorderDown', kb)) {
        if (!currentId) return;
        e.preventDefault();
        reorderTopic(currentId, 'down');
        return;
      }
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        const allIds = [
          ...(hasRootTopic(sheet) ? [sheet.rootTopicId] : []),
          ...flatRows.map((r) => r.topicId),
        ];
        if (allIds.length === 0) return;
        const idx = currentId ? allIds.indexOf(currentId) : -1;
        const nextIdx = idx === -1 ? 0 : e.key === 'ArrowDown' ? idx + 1 : idx - 1;
        if (nextIdx >= 0 && nextIdx < allIds.length) {
          selectTopic(allIds[nextIdx]);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isActivePane,
    editingTopicId,
    selectedTopicId,
    sheet,
    flatRows,
    openSearch,
    undo,
    redo,
    copySubtree,
    cutSubtree,
    createRootTopicAction,
    indentTopicAction,
    outdentTopicAction,
    addSibling,
    startEditing,
    removeTopic,
    reorderTopic,
    selectTopic,
  ]);

  // Global Paste into Outliner (active pane only)
  useEffect(() => {
    if (!isActivePane) return;
    const handlePaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (editingTopicId) return;
      const explicitSelectedId =
        selectedTopicId && sheet.topics[selectedTopicId] ? selectedTopicId : null;
      const hasRoot = hasRootTopic(sheet);
      const isRootSelected = Boolean(
        explicitSelectedId && hasRoot && explicitSelectedId === sheet.rootTopicId
      );
      const fallbackTargetId = explicitSelectedId ?? (hasRoot ? sheet.rootTopicId : undefined);
      const text = e.clipboardData?.getData('text/plain') ?? '';
      const urls = extractUrlsFromPaste(text);
      if (urls && urls.length > 0) {
        e.preventDefault();
        pasteUrls(urls, fallbackTargetId);
        return;
      }
      const storeSnap = useWorkbookStore.getState();
      const trimmedText = text.trim();
      const matchesInternalSubtree =
        Boolean(storeSnap.clipboardSubtree) &&
        (trimmedText === '' ||
          (storeSnap.clipboardSubtreeMarkdown !== null &&
            trimmedText === storeSnap.clipboardSubtreeMarkdown.trim()) ||
          (storeSnap.clipboardSubtreeMarkdown === null && trimmedText.startsWith('#')));
      if (matchesInternalSubtree) {
        e.preventDefault();
        pasteSubtree(fallbackTargetId, { replaceRoot: isRootSelected });
        return;
      }
      if (text.includes('\n') || (!hasRoot && trimmedText.length > 0)) {
        e.preventDefault();
        pasteStructuredText(text, fallbackTargetId, { replaceRoot: isRootSelected });
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [
    isActivePane,
    editingTopicId,
    selectedTopicId,
    sheet,
    pasteUrls,
    pasteSubtree,
    pasteStructuredText,
  ]);

  const handleSelectRow = (topicId: string) => {
    if (!isActivePane) {
      onRequestActivatePane?.(topicId);
      if (isSameWorkbookAsStore) selectTopic(topicId);
      return;
    }
    selectTopic(topicId);
  };

  const handleDoubleClickRow = (topicId: string) => {
    if (!isActivePane && !isSameWorkbookAsStore) {
      onRequestActivatePane?.(topicId);
      return;
    }
    startEditing(topicId);
  };

  const renderEditInput = (topic: TopicNode, isRoot = false) => (
    <input
      ref={inputRef}
      value={draftTitle}
      onChange={(e) => setDraftTitle(e.target.value)}
      onCompositionStart={() => {
        isComposingRef.current = true;
      }}
      onCompositionEnd={() => {
        isComposingRef.current = false;
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (isComposingRef.current || e.nativeEvent.isComposing || e.keyCode === 229) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          updateTopicTitle(topic.id, draftTitle.trim() || topic.title || t('topic.blank'), true);
          stopEditing();
          if (!isRoot) addSibling(topic.id, 'after', true);
        } else if (e.key === 'Tab') {
          e.preventDefault();
          updateTopicTitle(topic.id, draftTitle.trim() || topic.title || t('topic.blank'), true);
          stopEditing();
          if (e.shiftKey) outdentTopicAction(topic.id);
          else indentTopicAction(topic.id);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          stopEditing();
        }
      }}
      onPaste={(e) => {
        const pasted = e.clipboardData.getData('text/plain');
        const urls = extractUrlsFromPaste(pasted);
        if (urls && urls.length > 0) {
          const el = e.currentTarget;
          const allSelected = el.selectionStart === 0 && el.selectionEnd === el.value.length;
          if (allSelected || el.value.trim() === '') {
            e.preventDefault();
            e.stopPropagation();
            stopEditing();
            if (urls.length === 1) attachLinkToTopic(topic.id, urls[0]);
            else pasteUrls(urls, topic.id);
          }
        }
      }}
      onBlur={() => {
        updateTopicTitle(topic.id, draftTitle.trim() || topic.title || t('topic.blank'), true);
        stopEditing();
      }}
      className={`w-full rounded-md border border-indigo-500 bg-transparent px-2 py-0.5 outline-none ${
        isRoot ? 'text-2xl font-bold' : 'text-sm font-medium'
      }`}
    />
  );

  return (
    <div
      style={{ backgroundColor: theme.canvasBg }}
      className={`h-full w-full overflow-y-auto px-6 py-8 pb-24 ${
        isDark ? 'text-slate-100' : 'text-slate-800'
      }`}
    >
      <div
        className={`mx-auto max-w-3xl rounded-2xl border p-6 shadow-lg sm:p-8 ${
          isDark ? 'border-slate-800 bg-slate-900/90' : 'border-slate-200 bg-white'
        }`}
      >
        {/* Document H1 Root Header or Empty State */}
        {rootTopic ? (
          <div
            data-outline-topic-id={rootTopic.id}
            onClick={() => handleSelectRow(rootTopic.id)}
            onDoubleClick={() => handleDoubleClickRow(rootTopic.id)}
            className={`mb-6 cursor-pointer rounded-xl border-b pb-4 transition ${
              isDark ? 'border-slate-800' : 'border-slate-200'
            } ${
              isSameWorkbookAsStore && selectedTopicId === rootTopic.id
                ? 'bg-indigo-500/8 px-3 pt-2 ring-1 ring-indigo-500/40'
                : ''
            }`}
          >
            {isActivePane && isSameWorkbookAsStore && editingTopicId === rootTopic.id ? (
              renderEditInput(rootTopic, true)
            ) : (
              <div className="flex items-center justify-between gap-3">
                <h1 className="text-2xl font-bold tracking-tight">{rootTopic.title}</h1>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    addChild(rootTopic.id, true);
                  }}
                  className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t('outliner.addItem')}</span>
                </button>
              </div>
            )}
            <p className="mt-1.5 text-xs opacity-60">
              {t('outliner.subtitle')}
            </p>
          </div>
        ) : (
          <div className="mb-6 flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-400/35 px-6 py-10 text-center">
            <p className="text-sm font-semibold">{t('canvas.empty.title')}</p>
            <p className="max-w-md text-xs opacity-65">{t('canvas.empty.hint')}</p>
            <button
              type="button"
              onClick={() => createRootTopicAction(undefined, true)}
              className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t('canvas.empty.createRootBtn')}</span>
            </button>
          </div>
        )}

        {/* Outline List */}
        <div className="space-y-1">
          {flatRows.map((row) => {
            const topic = sheet.topics[row.topicId];
            if (!topic) return null;
            const isSelected = selectedTopicId === topic.id;
            const isEditing = editingTopicId === topic.id;
            const branchColor = theme.branchColors[row.branchColorIndex % theme.branchColors.length];
            const hasChildren = topic.childrenIds.length > 0;
            const rollup = computeDescendantTaskRollup(sheet, topic.id);
            const resolvedMode = topic.link
              ? resolveLinkDisplayMode(topic.link, workbook.linkSettings, globalSettings)
              : null;
            const matches =
              !isFilterActive ||
              topicMatchesFilter(topic, search.query, search.preset, search.tagFilter);

            return (
              <div
                key={row.topicId}
                data-outline-topic-id={topic.id}
                onClick={() => handleSelectRow(topic.id)}
                onDoubleClick={() => handleDoubleClickRow(topic.id)}
                style={{ paddingLeft: `${(row.depth - 1) * 24 + 8}px` }}
                className={`group flex cursor-pointer items-start gap-2 rounded-lg py-2 pr-3 transition ${
                  isSelected
                    ? isDark
                      ? 'bg-indigo-500/18 ring-1 ring-indigo-500/50'
                      : 'bg-indigo-50 ring-1 ring-indigo-400/50'
                    : isDark
                      ? 'hover:bg-slate-800/70'
                      : 'hover:bg-slate-50'
                } ${isFilterActive && !matches ? 'opacity-25' : ''}`}
              >
                {/* Collapse Toggle or Bullet */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (hasChildren) toggleTopicCollapse(topic.id);
                  }}
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded transition ${
                    hasChildren ? 'opacity-70 hover:bg-slate-500/15 hover:opacity-100' : 'cursor-default'
                  }`}
                >
                  {hasChildren ? (
                    topic.collapsed ? (
                      <ChevronRight className="h-3.5 w-3.5" style={{ color: branchColor }} />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" style={{ color: branchColor }} />
                    )
                  ) : (
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: branchColor }}
                    />
                  )}
                </button>

                {/* Main Content */}
                <div className="min-w-0 flex-1">
                  {isEditing ? (
                    renderEditInput(topic)
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <TopicInlineBadges
                        topic={topic}
                        rollup={rollup}
                        compact
                        onCycleTask={() => cycleTopicTaskStatus(topic.id)}
                        onClickNote={() => openNoteInSplit(topic.id, false)}
                      />

                      {topic.link && (
                        topic.link.faviconDataUrl ? (
                          <img
                            src={topic.link.faviconDataUrl}
                            alt=""
                            className="h-4 w-4 shrink-0 rounded-xs object-contain"
                          />
                        ) : topic.link.mediaType === 'video' ? (
                          <Video className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                        ) : (
                          <Globe className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                        )
                      )}

                      <span
                        className={`break-words leading-snug ${
                          row.depth === 1 ? 'text-[15px] font-bold' : 'text-sm font-medium'
                        } ${topic.style?.italic ? 'italic' : ''} ${
                          topic.taskStatus === 'done' ? 'line-through opacity-60' : ''
                        }`}
                        style={{ color: topic.style?.textColor }}
                      >
                        {resolvedMode === 'url-raw' && topic.link
                          ? topic.link.url
                          : topic.title || t('topic.blank')}
                      </span>

                      {row.isFloating && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-500">
                          {t('topic.floating')}
                        </span>
                      )}

                      {topic.link && (
                        <a
                          href={topic.link.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => handleExternalLinkClick(e, topic.link!.url)}
                          className="inline-flex items-center gap-0.5 text-xs text-indigo-500 opacity-75 hover:opacity-100"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  )}

                  {/* Phase 16: Embedded X / Twitter Tweet Card Preview in Outliner */}
                  {topic.link?.mediaType === 'tweet' &&
                  (resolvedMode === 'both' || resolvedMode === 'thumbnail-only') ? (
                    <div className="mt-2 inline-block overflow-hidden rounded-xl border border-slate-500/25 shadow-xs">
                      <TweetEmbedCard link={topic.link} isDark={theme.isDark} />
                    </div>
                  ) : (
                    topic.link?.thumbnailDataUrl &&
                    (resolvedMode === 'both' || resolvedMode === 'thumbnail-only') && (
                      <div className="relative mt-2 inline-block overflow-hidden rounded-lg border border-slate-500/20">
                        <img
                          src={topic.link.thumbnailDataUrl}
                          alt={topic.title}
                          className="h-24 w-42 object-cover"
                        />
                        {topic.link.mediaType === 'video' && (
                          <span className="absolute bottom-1 right-1 flex items-center gap-0.5 rounded bg-slate-950/80 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            <Play className="h-2.5 w-2.5 fill-current" />
                            {topic.link.duration || t('outliner.videoBadge')}
                          </span>
                        )}
                      </div>
                    )
                  )}

                  {/* Local Attached Image */}
                  {topic.image?.dataUrl && (
                    <img
                      src={topic.image.dataUrl}
                      alt={topic.title}
                      className="mt-2 max-h-32 rounded-lg border border-slate-500/20 object-cover"
                    />
                  )}

                  {/* Tags & Note Preview */}
                  <TopicLabelPills
                    labels={topic.labels}
                    isDark={isDark}
                    onClickTag={(tag) => {
                      openSearch();
                      setTagFilter(tag);
                    }}
                  />
                  {topic.note?.trim() && (
                    <p className="mt-1 line-clamp-2 border-l-2 border-amber-400/70 pl-2 text-xs opacity-65">
                      {topic.note}
                    </p>
                  )}
                </div>

                {/* Quick Add Child on hover */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    addChild(topic.id, true);
                  }}
                  title={t('outliner.addChildTitle')}
                  className="mt-0.5 rounded p-1 opacity-0 transition hover:bg-slate-500/15 group-hover:opacity-75"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
