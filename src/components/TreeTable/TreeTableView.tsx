import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Video,
} from 'lucide-react';
import {
  compressImageFileToAttachment,
  extractImagesFromDataTransfer,
} from '../../core/imageUtils';
import {
  extractUrlsFromPaste,
  getLinkDisplayModeMeta,
  resolveLinkDisplayMode,
  resolveThumbnailSize,
  THUMBNAIL_DIMENSIONS,
} from '../../core/linkDisplay';
import { handleExternalLinkClick } from '../../core/openExternalLink';
import { buildTreeTableModel, type TreeTableCell } from '../../core/layout/treeTableLayout';
import { computeDescendantTaskRollup } from '../../core/markers';
import {
  countDescendants,
  getActiveSheet,
  hasRootTopic,
  projectFocusedSheet,
  topicMatchesFilter,
} from '../../core/treeOps';
import type { LinkDisplayMode, TopicNode, Workbook } from '../../core/types';
import { useI18n } from '../../i18n';
import { useSettingsStore } from '../../store/useSettingsStore';
import { matchesShortcutEvent } from '../../core/shortcuts';
import { useResolvedTheme } from '../../store/useTheme';
import { useWorkbookStore } from '../../store/useWorkbookStore';
import { RichTopicTitle } from '../Shared/RichTopicTitle';
import { TopicInlineBadges, TopicLabelPills } from '../Shared/TopicDecorations';

interface TreeTableViewProps {
  isActivePane?: boolean;
  workbookOverride?: Workbook | null;
  onRequestActivatePane?: (selectTopicId?: string) => void;
}

export const TreeTableView: React.FC<TreeTableViewProps> = ({
  isActivePane = true,
  workbookOverride,
  onRequestActivatePane,
}) => {
  const { t, locale } = useI18n();
  const storeWorkbook = useWorkbookStore((s) => s.workbook);
  const workbook = workbookOverride ?? storeWorkbook;
  const isSameWorkbookAsStore = workbook.id === storeWorkbook.id;
  const selectedTopicId = useWorkbookStore((s) => s.selectedTopicId);
  const editingTopicId = useWorkbookStore((s) => s.editingTopicId);
  const search = useWorkbookStore((s) => s.search);
  const focusTopicSignal = useWorkbookStore((s) => s.focusTopicSignal);
  const consumeFocusTopicSignal = useWorkbookStore((s) => s.consumeFocusTopicSignal);
  const lastConsumedFocusSeqRef = useRef<number>(0);
  const focusedTopicId = useWorkbookStore((s) => s.focusedTopicId);

  const selectTopic = useWorkbookStore((s) => s.selectTopic);
  const startEditing = useWorkbookStore((s) => s.startEditing);
  const stopEditing = useWorkbookStore((s) => s.stopEditing);
  const updateTopicTitle = useWorkbookStore((s) => s.updateTopicTitle);
  const addChild = useWorkbookStore((s) => s.addChild);
  const addSibling = useWorkbookStore((s) => s.addSibling);
  const createRootTopicAction = useWorkbookStore((s) => s.createRootTopicAction);
  const removeTopic = useWorkbookStore((s) => s.removeTopic);
  const moveTopicAction = useWorkbookStore((s) => s.moveTopicAction);
  const reorderTopic = useWorkbookStore((s) => s.reorderTopic);
  const toggleTopicCollapse = useWorkbookStore((s) => s.toggleTopicCollapse);
  const cycleTopicTaskStatus = useWorkbookStore((s) => s.cycleTopicTaskStatus);
  const pasteUrls = useWorkbookStore((s) => s.pasteUrls);
  const attachLinkToTopic = useWorkbookStore((s) => s.attachLinkToTopic);
  const pasteStructuredText = useWorkbookStore((s) => s.pasteStructuredText);
  const pasteImageAttachment = useWorkbookStore((s) => s.pasteImageAttachment);
  const setLightboxImage = useWorkbookStore((s) => s.setLightboxImage);
  const showToast = useWorkbookStore((s) => s.showToast);
  const copySubtree = useWorkbookStore((s) => s.copySubtree);
  const cutSubtree = useWorkbookStore((s) => s.cutSubtree);
  const pasteSubtree = useWorkbookStore((s) => s.pasteSubtree);
  const setTopicLinkDisplayOverride = useWorkbookStore((s) => s.setTopicLinkDisplayOverride);
  const refreshTopicLink = useWorkbookStore((s) => s.refreshTopicLink);
  const openNoteInSplit = useWorkbookStore((s) => s.openNoteInSplit);
  const setTagFilter = useWorkbookStore((s) => s.setTagFilter);
  const openSearch = useWorkbookStore((s) => s.openSearch);
  const undo = useWorkbookStore((s) => s.undo);
  const redo = useWorkbookStore((s) => s.redo);

  const globalSettings = useSettingsStore((s) => s.settings);

  const rawSheet = getActiveSheet(workbook);
  const sheet = useMemo(
    () => projectFocusedSheet(rawSheet, isSameWorkbookAsStore ? focusedTopicId : null),
    [rawSheet, isSameWorkbookAsStore, focusedTopicId]
  );
  const theme = useResolvedTheme(sheet.themeId);
  const isDark = theme.isDark;

  const model = useMemo(() => buildTreeTableModel(sheet), [sheet]);
  const rootTopic = hasRootTopic(sheet) ? sheet.topics[sheet.rootTopicId] : undefined;

  const isFilterActive =
    isSameWorkbookAsStore &&
    search.open &&
    (Boolean(search.query.trim()) || search.preset !== 'all' || Boolean(search.tagFilter));

  const [draftTitle, setDraftTitle] = useState('');
  const isComposingRef = useRef(false);
  const editorRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (editingTopicId && sheet.topics[editingTopicId]) {
      setDraftTitle(sheet.topics[editingTopicId].title);
      requestAnimationFrame(() => {
        const el = editorRef.current;
        if (el) {
          el.focus();
          el.select();
          el.style.height = 'auto';
          el.style.height = `${el.scrollHeight}px`;
        }
      });
    }
  }, [editingTopicId, sheet.topics]);

  // Smooth scroll focused search match into view ONCE (active pane only)
  useEffect(() => {
    if (!isActivePane || !focusTopicSignal) return;
    if (lastConsumedFocusSeqRef.current === focusTopicSignal.seq) return;
    lastConsumedFocusSeqRef.current = focusTopicSignal.seq;
    consumeFocusTopicSignal(focusTopicSignal.seq);
    const el = document.querySelector(`[data-table-topic-id="${focusTopicSignal.topicId}"]`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
  }, [isActivePane, focusTopicSignal, consumeFocusTopicSignal]);

  // Keyboard flow inside Tree Table (active pane only)
  useEffect(() => {
    if (!isActivePane) return;
    const handleKeyDown = (e: KeyboardEvent) => {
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
      if (document.documentElement.dataset.mfRecordingShortcut === 'true') return;
      if (e.isComposing) return;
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

      if (matchesShortcutEvent(e, 'topic.addChild', kb)) {
        e.preventDefault();
        if (currentId) addChild(currentId, true);
        else if (!hasRootTopic(sheet)) createRootTopicAction(undefined, true);
        return;
      }
      if (matchesShortcutEvent(e, 'topic.addSibling', kb, { allowExtraShift: true })) {
        e.preventDefault();
        if (currentId) addSibling(currentId, e.shiftKey ? 'before' : 'after', true);
        else if (!hasRootTopic(sheet)) createRootTopicAction(undefined, true);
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
      if (matchesShortcutEvent(e, 'topic.toggleCollapse', kb)) {
        if (!currentId) return;
        e.preventDefault();
        toggleTopicCollapse(currentId);
        return;
      }

      // Directional navigation across Tree Table cells
      const currTopic = currentId ? sheet.topics[currentId] : undefined;
      if (!currTopic || !currentId) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (currTopic.parentId) selectTopic(currTopic.parentId);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (!currTopic.collapsed && currTopic.childrenIds.length > 0) {
          selectTopic(currTopic.childrenIds[0]);
        }
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const currCell = model.cellsByTopicId[currentId];
        if (!currCell) {
          if (e.key === 'ArrowDown' && model.rows[0]?.[0]) {
            selectTopic(model.rows[0][0].topicId);
          }
          return;
        }
        const sameDepthCells = Object.values(model.cellsByTopicId)
          .filter((c) => c.depth === currCell.depth)
          .sort((a, b) => a.rowIndex - b.rowIndex);
        const idx = sameDepthCells.findIndex((c) => c.topicId === currentId);
        const nextCell =
          e.key === 'ArrowDown' ? sameDepthCells[idx + 1] : sameDepthCells[idx - 1];
        if (nextCell) selectTopic(nextCell.topicId);
        else if (e.key === 'ArrowUp' && currCell.depth === 1 && hasRootTopic(sheet)) {
          selectTopic(sheet.rootTopicId);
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
    model,
    openSearch,
    undo,
    redo,
    copySubtree,
    cutSubtree,
    addChild,
    addSibling,
    createRootTopicAction,
    startEditing,
    removeTopic,
    reorderTopic,
    toggleTopicCollapse,
    selectTopic,
  ]);

  // Global Paste (URLs, Subtree, or Multi-line Markdown — active pane only)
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
      const sheetHasRoot = hasRootTopic(sheet);
      const isRootSelected = Boolean(
        explicitSelectedId && sheetHasRoot && explicitSelectedId === sheet.rootTopicId
      );
      const fallbackTargetId = explicitSelectedId ?? (sheetHasRoot ? sheet.rootTopicId : undefined);

      const pastedImages = extractImagesFromDataTransfer(e.clipboardData);
      if (pastedImages.length > 0) {
        e.preventDefault();
        void compressImageFileToAttachment(pastedImages[0])
          .then((att) => {
            pasteImageAttachment(att, fallbackTargetId);
          })
          .catch(() => {
            showToast(t('treetable.toast.clipboardImageFailed'));
          });
        return;
      }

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

      if (text.includes('\n') || (!sheetHasRoot && trimmedText.length > 0)) {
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
    pasteImageAttachment,
    showToast,
    t,
  ]);

  const handleSelectCell = (topicId: string) => {
    if (!isActivePane) {
      onRequestActivatePane?.(topicId);
      if (isSameWorkbookAsStore) selectTopic(topicId);
      return;
    }
    selectTopic(topicId);
  };

  const handleDoubleClickCell = (topicId: string) => {
    if (!isActivePane && !isSameWorkbookAsStore) {
      onRequestActivatePane?.(topicId);
      return;
    }
    startEditing(topicId);
  };

  const thumbSize = resolveThumbnailSize(workbook.linkSettings, globalSettings);
  const thumbDim = THUMBNAIL_DIMENSIONS[thumbSize];

  const renderInlineEditor = (topic: TopicNode) => (
    <textarea
      ref={editorRef}
      value={draftTitle}
      rows={1}
      onChange={(e) => {
        setDraftTitle(e.target.value);
        e.target.style.height = 'auto';
        e.target.style.height = `${e.target.scrollHeight}px`;
      }}
      onCompositionStart={() => {
        isComposingRef.current = true;
      }}
      onCompositionEnd={() => {
        isComposingRef.current = false;
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (isComposingRef.current || e.nativeEvent.isComposing || e.keyCode === 229) return;
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          updateTopicTitle(topic.id, draftTitle.trim() || topic.title || t('topic.blank'), true);
          stopEditing();
        } else if (e.key === 'Tab') {
          e.preventDefault();
          updateTopicTitle(topic.id, draftTitle.trim() || topic.title || t('topic.blank'), true);
          stopEditing();
          addChild(topic.id, true);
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
      className="w-full resize-none rounded-md border border-indigo-500 bg-transparent px-2 py-1 text-sm font-medium outline-none"
      style={{ color: topic.style?.textColor ?? theme.nodeText }}
    />
  );

  const renderCellBody = (topic: TopicNode, cell: TreeTableCell, isSelected: boolean) => {
    const isEditing = editingTopicId === topic.id;
    const rollup = computeDescendantTaskRollup(sheet, topic.id);
    const branchColor = theme.branchColors[cell.branchColorIndex % theme.branchColors.length];
    const hasChildren = topic.childrenIds.length > 0;
    const hiddenCount = topic.collapsed ? countDescendants(sheet, topic.id) : 0;

    if (isEditing) {
      return renderInlineEditor(topic);
    }

    const link = topic.link;
    const resolvedMode: LinkDisplayMode | null = link
      ? resolveLinkDisplayMode(link, workbook.linkSettings, globalSettings)
      : null;

    return (
      <div className="group/cell relative flex flex-col gap-1.5">
        {/* Local Attached Image */}
        {topic.image?.dataUrl && (
          <img
            src={topic.image.dataUrl}
            alt={topic.image.name || topic.title}
            className="max-h-36 w-auto self-start rounded-lg border border-slate-500/20 object-cover"
          />
        )}

        {/* Smart Link Card inside Cell */}
        {link ? (
          <div className="space-y-1.5">
            {resolvedMode === 'both' &&
            thumbSize === 'xs' &&
            (link.thumbnailDataUrl || link.status === 'loading') ? (
              /* Compact 64px row: 64x36 thumbnail + title on right */
              <div className="flex items-center gap-2.5">
                <div
                  className="relative shrink-0 overflow-hidden rounded-md bg-slate-500/10"
                  style={{ width: 64, height: 36 }}
                >
                  {link.status === 'loading' ? (
                    <div className="animate-pulse-subtle flex h-full w-full items-center justify-center">
                      <Loader2 className="h-3.5 w-3.5 animate-spin opacity-60" />
                    </div>
                  ) : (
                    <>
                      <img
                        src={link.thumbnailDataUrl}
                        alt={topic.title}
                        className="h-full w-full object-cover"
                      />
                      {link.mediaType === 'video' && (
                        <div className="absolute bottom-0.5 right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-slate-950/75 text-white">
                          <Play className="h-2 w-2 fill-current" />
                        </div>
                      )}
                    </>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <TopicInlineBadges
                      topic={topic}
                      rollup={rollup}
                      compact
                      onCycleTask={() => cycleTopicTaskStatus(topic.id)}
                      onClickNote={() => openNoteInSplit(topic.id, false)}
                    />
                    <span
                      className={`line-clamp-2 break-words text-sm leading-snug ${
                        topic.style?.bold ? 'font-bold' : 'font-medium'
                      } ${topic.style?.italic ? 'italic' : ''} ${
                        topic.taskStatus === 'done' ? 'line-through opacity-60' : ''
                      }`}
                      style={{ color: topic.style?.textColor ?? theme.nodeText }}
                    >
                      {topic.title || link.fetchedTitle || link.url}
                    </span>
                  </div>
                  {link.siteName && (
                    <div className="mt-0.5 text-[10px] opacity-60">{link.siteName}</div>
                  )}
                </div>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => handleExternalLinkClick(e, link.url)}
                  title={t('treetable.openLinkTitle', { url: link.url })}
                  className="shrink-0 rounded p-1 opacity-60 transition hover:bg-slate-500/15 hover:opacity-100"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            ) : (
              <>
                {(resolvedMode === 'both' || resolvedMode === 'thumbnail-only') &&
                  (link.thumbnailDataUrl || link.status === 'loading') && (
                    <div
                      className={`relative overflow-hidden bg-slate-500/10 ${
                        thumbSize === 'xs' ? 'rounded-md' : 'rounded-lg'
                      }`}
                      style={{
                        width: Math.min(thumbDim.width, 240),
                        height: Math.round((Math.min(thumbDim.width, 240) * 9) / 16),
                      }}
                    >
                      {link.status === 'loading' ? (
                        <div className="animate-pulse-subtle flex h-full w-full items-center justify-center gap-1.5 text-xs opacity-60">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          {thumbSize !== 'xs' && <span>{t('treetable.loadingThumb')}</span>}
                        </div>
                      ) : (
                        <>
                          <img
                            src={link.thumbnailDataUrl}
                            alt={topic.title}
                            className="h-full w-full object-cover"
                          />
                          {link.mediaType === 'video' &&
                            (thumbSize === 'xs' ? (
                              <div className="absolute bottom-0.5 right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-slate-950/75 text-white">
                                <Play className="h-2 w-2 fill-current" />
                              </div>
                            ) : (
                              <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded bg-slate-950/80 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                <Play className="h-2.5 w-2.5 fill-current" />
                                <span>{link.duration || t('treetable.videoBadge')}</span>
                              </div>
                            ))}
                        </>
                      )}
                    </div>
                  )}

                {(resolvedMode !== 'thumbnail-only' || !link.thumbnailDataUrl) && (
                  <div className="flex items-start gap-1.5">
                    <TopicInlineBadges
                      topic={topic}
                      rollup={rollup}
                      compact
                      onCycleTask={() => cycleTopicTaskStatus(topic.id)}
                      onClickNote={() => openNoteInSplit(topic.id, false)}
                    />
                    {link.status === 'loading' ? (
                      <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin opacity-60" />
                    ) : link.status === 'error' ? (
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                    ) : link.faviconDataUrl ? (
                      <img
                        src={link.faviconDataUrl}
                        alt=""
                        className="mt-0.5 h-4 w-4 shrink-0 rounded-xs object-contain"
                      />
                    ) : link.mediaType === 'video' ? (
                      <Video className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: branchColor }} />
                    ) : (
                      <Globe className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-70" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div
                        className={`break-words text-sm leading-snug ${
                          resolvedMode === 'url-raw'
                            ? 'break-all font-mono text-xs underline decoration-dotted'
                            : topic.style?.bold
                              ? 'font-bold'
                              : 'font-medium'
                        } ${topic.style?.italic ? 'italic' : ''} ${
                          topic.taskStatus === 'done' ? 'line-through opacity-60' : ''
                        }`}
                        style={{
                          color:
                            topic.style?.textColor ??
                            (resolvedMode === 'url-raw' ? branchColor : theme.nodeText),
                        }}
                      >
                        {resolvedMode === 'url-raw'
                          ? link.url
                          : topic.title || link.fetchedTitle || link.url}
                      </div>
                      {link.siteName && resolvedMode === 'both' && (
                        <div className="mt-0.5 text-[11px] opacity-60">{link.siteName}</div>
                      )}
                    </div>
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => handleExternalLinkClick(e, link.url)}
                      title={t('treetable.openLinkTitle', { url: link.url })}
                      className="shrink-0 rounded p-1 opacity-60 transition hover:bg-slate-500/15 hover:opacity-100"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                )}
              </>
            )}

            {/* Compact per-node link override strip when selected */}
            {isSelected && (
              <div className="mt-1 flex flex-wrap items-center gap-1 pt-1 text-[10px]">
                <select
                  value={link.displayModeOverride ?? 'inherit'}
                  onMouseDown={(e) => e.stopPropagation()}
                  onChange={(e) =>
                    setTopicLinkDisplayOverride(
                      topic.id,
                      e.target.value as 'inherit' | LinkDisplayMode
                    )
                  }
                  className={`rounded border px-1.5 py-0.5 text-[10px] outline-none ${
                    isDark
                      ? 'border-slate-700 bg-slate-800 text-slate-200'
                      : 'border-slate-300 bg-slate-50 text-slate-700'
                  }`}
                >
                  <option value="inherit">
                    {t('treetable.linkMode.inherit', {
                      mode: getLinkDisplayModeMeta(resolvedMode ?? 'both', locale).shortLabel,
                    })}
                  </option>
                  {(['both', 'title-only', 'thumbnail-only', 'url-raw'] as LinkDisplayMode[]).map(
                    (mode) => (
                      <option key={mode} value={mode}>
                        {t('treetable.linkMode.single', {
                          mode: getLinkDisplayModeMeta(mode, locale).shortLabel,
                        })}
                      </option>
                    )
                  )}
                </select>
                <button
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => refreshTopicLink(topic.id)}
                  title={t('treetable.refreshLinkTitle')}
                  className="rounded p-1 opacity-70 hover:bg-slate-500/15 hover:opacity-100"
                >
                  <RefreshCw className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
        ) : (
          /* Standard text cell (with optional image preview & LaTeX) */
          <div className="space-y-1.5">
            {topic.image?.dataUrl && (
              <div
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxImage(topic.image!);
                }}
                title={t('treetable.openLightboxTitle')}
                className="w-fit max-w-full cursor-zoom-in overflow-hidden rounded-lg border border-slate-500/20 bg-slate-950/5"
              >
                <img
                  src={topic.image.dataUrl}
                  alt={topic.image.name || topic.title}
                  style={{ maxWidth: Math.min(220, topic.image.width ?? 180) }}
                  className="block max-h-32 w-full object-contain"
                />
              </div>
            )}
            <div className="flex items-start gap-1.5">
              <TopicInlineBadges
                topic={topic}
                rollup={rollup}
                compact
                onCycleTask={() => cycleTopicTaskStatus(topic.id)}
                onClickNote={() => openNoteInSplit(topic.id, false)}
              />
              <span
                className={`min-w-0 flex-1 whitespace-pre-wrap break-words text-sm leading-snug ${
                  topic.taskStatus === 'done' ? 'line-through opacity-60' : ''
                }`}
                style={{
                  color: topic.style?.textColor ?? theme.nodeText,
                  fontWeight:
                    topic.style?.bold === true
                      ? 800
                      : topic.style?.bold === false
                        ? 400
                        : cell.depth === 1
                          ? 600
                          : 400,
                  fontStyle: topic.style?.italic ? 'italic' : 'normal',
                }}
              >
                <RichTopicTitle text={topic.title || t('topic.blank')} />
              </span>
            </div>
          </div>
        )}

        {/* Tags */}
        <TopicLabelPills
          labels={topic.labels}
          isDark={isDark}
          onClickTag={(tag) => {
            openSearch();
            setTagFilter(tag);
          }}
        />

        {/* Collapse & Quick Add Child Controls */}
        <div className="mt-0.5 flex items-center gap-1.5">
          {hasChildren && (
            <button
              type="button"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                toggleTopicCollapse(topic.id);
              }}
              style={{
                borderColor: branchColor,
                backgroundColor: topic.collapsed ? branchColor : 'transparent',
                color: topic.collapsed ? '#FFFFFF' : branchColor,
              }}
              className="inline-flex h-4.5 items-center rounded-full border px-1.5 text-[10px] font-bold transition hover:opacity-90"
            >
              {topic.collapsed
                ? t('treetable.collapsedBadge', { count: hiddenCount })
                : t('treetable.collapseBtn')}
            </button>
          )}
          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              addChild(topic.id, true);
            }}
            title={t('treetable.addChildTitle')}
            className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium opacity-0 transition group-hover/cell:opacity-80 hover:opacity-100 ${
              isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-600'
            }`}
          >
            <Plus className="h-2.5 w-2.5" />
            <span>{t('treetable.addChildShort')}</span>
          </button>
        </div>
      </div>
    );
  };

  const floatingRoots = (sheet.floatingTopics ?? [])
    .map((f) => sheet.topics[f.topicId])
    .filter((t): t is TopicNode => Boolean(t));

  return (
    <div
      style={{
        backgroundColor: theme.canvasBg,
        backgroundImage: `radial-gradient(${theme.canvasDotColor} 1.25px, transparent 1.25px)`,
        backgroundSize: '24px 24px',
        color: theme.nodeText,
      }}
      className="h-full w-full overflow-auto px-6 py-8 pb-24"
    >
      <div className="mx-auto max-w-6xl">
        <div
          style={{
            backgroundColor: theme.nodeBg,
            borderColor: theme.nodeBorder,
          }}
          className="overflow-x-auto rounded-2xl border shadow-xl"
        >
          <table className="w-full min-w-[680px] border-collapse text-left">
            {/* Root Title Banner */}
            <thead>
              <tr>
                <th
                  colSpan={model.maxDepth}
                  data-table-topic-id={rootTopic?.id}
                  onClick={() => rootTopic && handleSelectCell(rootTopic.id)}
                  onDoubleClick={() => rootTopic && handleDoubleClickCell(rootTopic.id)}
                  style={{
                    backgroundColor: rootTopic?.style?.bgColor ?? theme.rootBg,
                    color: rootTopic?.style?.textColor ?? theme.rootText,
                  }}
                  className={`cursor-pointer px-5 py-4 transition ${
                    isSameWorkbookAsStore && selectedTopicId === rootTopic?.id
                      ? 'ring-2 ring-inset ring-indigo-400'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      {rootTopic && isActivePane && isSameWorkbookAsStore && editingTopicId === rootTopic.id ? (
                        renderInlineEditor(rootTopic)
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="text-lg font-bold tracking-tight">
                            {rootTopic?.title || t('topic.untitled')}
                          </span>
                          {rootTopic && (
                            <TopicInlineBadges
                              topic={rootTopic}
                              rollup={computeDescendantTaskRollup(sheet, rootTopic.id)}
                              onCycleTask={() => cycleTopicTaskStatus(rootTopic.id)}
                              onClickNote={() => openNoteInSplit(rootTopic.id, false)}
                            />
                          )}
                        </div>
                      )}
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs opacity-75">
                        <span>
                          {t('treetable.headerSummary', {
                            rows: model.rowCount,
                            depth: model.maxDepth,
                          })}
                        </span>
                        {floatingRoots.length > 0 && (
                          <button
                            type="button"
                            data-scroll-floating-tables
                            onClick={(e) => {
                              e.stopPropagation();
                              document
                                .querySelector('[data-floating-tables-section]')
                                ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                            }}
                            className="rounded-full bg-amber-400/25 px-2 py-0.5 text-[11px] font-bold text-amber-200 transition hover:bg-amber-400/35"
                          >
                            {t('treetable.floatingPill', { count: floatingRoots.length })}
                          </button>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (rootTopic) {
                          addChild(rootTopic.id, true);
                        } else {
                          createRootTopicAction(undefined, true);
                        }
                      }}
                      className="flex shrink-0 items-center gap-1 rounded-lg bg-white/15 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/25"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{rootTopic ? t('treetable.addMainRow') : t('canvas.empty.createRootBtn')}</span>
                    </button>
                  </div>
                </th>
              </tr>

              {/* Subtle Depth Column Headers */}
              <tr
                className={`border-b text-[11px] font-semibold uppercase tracking-wide ${
                  isDark
                    ? 'border-slate-800 bg-slate-950/60 text-slate-400'
                    : 'border-slate-200 bg-slate-50 text-slate-500'
                }`}
              >
                {Array.from({ length: model.maxDepth }, (_, idx) => (
                  <th
                    key={idx}
                    className={`px-4 py-2 ${
                      idx > 0 ? (isDark ? 'border-l border-slate-800' : 'border-l border-slate-200') : ''
                    }`}
                  >
                    {idx === 0 ? t('topic.main') : t('treetable.levelHeader', { level: idx + 1 })}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {model.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={model.maxDepth}
                    className="px-6 py-12 text-center text-sm opacity-60"
                  >
                    {t('treetable.emptyPrefix')}
                    <kbd className="rounded bg-slate-500/15 px-1.5 py-0.5 font-mono text-xs">Tab</kbd>
                    {t('treetable.emptySuffix')}
                  </td>
                </tr>
              ) : (
                model.rows.map((row, rowIdx) => (
                  <tr
                    key={rowIdx}
                    className={
                      isDark ? 'border-b border-slate-800/90' : 'border-b border-slate-200/90'
                    }
                  >
                    {row.map((cell) => {
                      const topic = sheet.topics[cell.topicId];
                      if (!topic) return null;
                      const isSelected = isSameWorkbookAsStore && selectedTopicId === topic.id;
                      const branchColor =
                        theme.branchColors[cell.branchColorIndex % theme.branchColors.length];
                      const matches =
                        !isFilterActive ||
                        topicMatchesFilter(topic, search.query, search.preset, search.tagFilter);

                      return (
                        <td
                          key={cell.topicId}
                          rowSpan={cell.rowSpan}
                          colSpan={cell.colSpan}
                          data-table-topic-id={topic.id}
                          onClick={() => handleSelectCell(topic.id)}
                          onDoubleClick={() => handleDoubleClickCell(topic.id)}
                          style={{
                            backgroundColor:
                              topic.style?.bgColor ??
                              (isSelected
                                ? isDark
                                  ? 'rgba(99, 102, 241, 0.14)'
                                  : 'rgba(79, 70, 229, 0.06)'
                                : undefined),
                            borderLeft:
                              cell.depth === 1
                                ? `4px solid ${branchColor}`
                                : isDark
                                  ? '1px solid rgba(51,65,85,0.65)'
                                  : '1px solid #E2E8F0',
                            boxShadow: isSelected
                              ? `inset 0 0 0 2px ${theme.selectionRing}`
                              : isFilterActive && matches
                                ? 'inset 0 0 0 2px #F59E0B'
                                : undefined,
                          }}
                          className={`min-w-[180px] cursor-pointer px-3.5 py-3 align-top transition ${
                            isFilterActive && !matches ? 'opacity-25' : ''
                          }`}
                        >
                          {renderCellBody(topic, cell, isSelected)}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Floating Topics Full Mini Tree-Tables (preserves full subtrees, images, links, badges & re-attach) */}
        {floatingRoots.length > 0 && (
          <div data-floating-tables-section className="mt-6 space-y-4">
            <div className="flex items-center justify-between px-1">
              <div
                style={{ color: theme.nodeText }}
                className="flex items-center gap-1.5 text-xs font-bold opacity-85"
              >
                <Link2 className="h-3.5 w-3.5 text-amber-500" />
                <span>{t('treetable.floatingSectionHeader', { count: floatingRoots.length })}</span>
              </div>
            </div>

            {floatingRoots.map((ft, fIdx) => {
              const ftModel = buildTreeTableModel({
                ...sheet,
                rootTopicId: ft.id,
              });
              const ftColor =
                theme.branchColors[(fIdx + 2) % theme.branchColors.length];
              const isFtSelected = isSameWorkbookAsStore && selectedTopicId === ft.id;

              return (
                <div
                  key={ft.id}
                  data-floating-table-card={ft.id}
                  style={{
                    backgroundColor: theme.nodeBg,
                    borderColor: theme.nodeBorder,
                  }}
                  className="overflow-x-auto rounded-2xl border shadow-md"
                >
                  <table className="w-full min-w-[520px] border-collapse text-left">
                    <thead>
                      <tr>
                        <th
                          colSpan={ftModel.maxDepth}
                          data-table-topic-id={ft.id}
                          onClick={() => handleSelectCell(ft.id)}
                          onDoubleClick={() => handleDoubleClickCell(ft.id)}
                          style={{
                            borderLeft: `4px solid ${ftColor}`,
                            backgroundColor:
                              ft.style?.bgColor ??
                              (isDark ? 'rgba(30, 41, 59, 0.9)' : 'rgba(248, 250, 252, 0.95)'),
                            color: ft.style?.textColor ?? theme.nodeText,
                            boxShadow: isFtSelected
                              ? `inset 0 0 0 2px ${theme.selectionRing}`
                              : undefined,
                          }}
                          className="cursor-pointer px-4 py-3 transition"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0 flex-1 space-y-1">
                              {ft.image?.dataUrl && (
                                <img
                                  src={ft.image.dataUrl}
                                  alt={ft.image.name || ft.title}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setLightboxImage(ft.image!);
                                  }}
                                  style={{ maxWidth: Math.min(200, ft.image.width ?? 160) }}
                                  className="max-h-28 cursor-zoom-in rounded-lg border border-slate-500/20 object-contain"
                                />
                              )}
                              {isActivePane && isSameWorkbookAsStore && editingTopicId === ft.id ? (
                                renderInlineEditor(ft)
                              ) : (
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className="rounded px-1.5 py-0.5 text-[10px] font-bold text-white"
                                    style={{ backgroundColor: ftColor }}
                                  >
                                    {t('topic.floating')}
                                  </span>
                                  <span className="text-sm font-bold">
                                    <RichTopicTitle text={ft.title || t('topic.floating')} />
                                  </span>
                                  <TopicInlineBadges
                                    topic={ft}
                                    rollup={computeDescendantTaskRollup(sheet, ft.id)}
                                    compact
                                    onCycleTask={() => cycleTopicTaskStatus(ft.id)}
                                    onClickNote={() => openNoteInSplit(ft.id, false)}
                                  />
                                  <TopicLabelPills
                                    labels={ft.labels}
                                    isDark={isDark}
                                    onClickTag={(tag) => {
                                      openSearch();
                                      setTagFilter(tag);
                                    }}
                                  />
                                </div>
                              )}
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                onMouseDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  addChild(ft.id, true);
                                }}
                                className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                                  isDark
                                    ? 'border-slate-700 bg-slate-800 hover:bg-slate-700'
                                    : 'border-slate-200 bg-white hover:bg-slate-100'
                                }`}
                              >
                                <Plus className="h-3 w-3" />
                                <span>{t('treetable.addSubRow')}</span>
                              </button>
                              {hasRootTopic(sheet) && (
                                <button
                                  type="button"
                                  data-reattach-floating={ft.id}
                                  onMouseDown={(e) => e.stopPropagation()}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    moveTopicAction(ft.id, sheet.rootTopicId, 'child');
                                  }}
                                  title={t('treetable.reattachTitle')}
                                  className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-indigo-500"
                                >
                                  {t('treetable.reattachBtn')}
                                </button>
                              )}
                            </div>
                          </div>
                        </th>
                      </tr>
                    </thead>
                    {ftModel.rows.length > 0 && (
                      <tbody>
                        {ftModel.rows.map((row, rowIdx) => (
                          <tr
                            key={rowIdx}
                            className={
                              isDark
                                ? 'border-t border-slate-800/90'
                                : 'border-t border-slate-200/90'
                            }
                          >
                            {row.map((cell) => {
                              const childTopic = sheet.topics[cell.topicId];
                              if (!childTopic) return null;
                              const isChildSelected =
                                isSameWorkbookAsStore && selectedTopicId === childTopic.id;
                              return (
                                <td
                                  key={cell.topicId}
                                  rowSpan={cell.rowSpan}
                                  colSpan={cell.colSpan}
                                  data-table-topic-id={childTopic.id}
                                  onClick={() => handleSelectCell(childTopic.id)}
                                  onDoubleClick={() => handleDoubleClickCell(childTopic.id)}
                                  style={{
                                    backgroundColor:
                                      childTopic.style?.bgColor ??
                                      (isChildSelected
                                        ? isDark
                                          ? 'rgba(99, 102, 241, 0.14)'
                                          : 'rgba(79, 70, 229, 0.06)'
                                        : undefined),
                                    borderLeft:
                                      cell.depth === 1
                                        ? `4px solid ${ftColor}`
                                        : isDark
                                          ? '1px solid rgba(51,65,85,0.65)'
                                          : '1px solid #E2E8F0',
                                    boxShadow: isChildSelected
                                      ? `inset 0 0 0 2px ${theme.selectionRing}`
                                      : undefined,
                                  }}
                                  className="min-w-[180px] cursor-pointer px-3.5 py-3 align-top transition"
                                >
                                  {renderCellBody(childTopic, cell, isChildSelected)}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    )}
                  </table>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
