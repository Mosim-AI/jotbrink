import { produce } from 'immer';
import { nanoid } from 'nanoid';
import { t } from '../i18n/messages';
import { buildAiAnnotationInkLayer } from './inkAnalysis.ts';
import { getLegacyInkLayerName, LEGACY_STROKES_LAYER_ID } from './inkStrokes.ts';
import {
  detectPreliminaryMediaType,
  formatUrlFallbackTitle,
} from './linkDisplay.ts';
import {
  addChildTopic,
  addFloatingTopic,
  createNewSheet,
  createRootTopic,
  deleteTopic,
  detachTopicToFloating,
  getActiveSheet,
  hasRootTopic,
  insertParsedForestUnder,
  moveTopic,
  replaceRootWithParsedBranch,
} from './treeOps.ts';
import type {
  BoundaryItem,
  LinkDisplayMode,
  LogicLineStyle,
  RelationshipItem,
  Sheet,
  StructureType,
  SummaryItem,
  TaskStatus,
  TopicNode,
  TopicShape,
  TopicStyleOverride,
  Workbook,
} from './types.ts';
import { parseMarkdownToForest } from '../io/markdownCodec.ts';

export type BridgeCommandType =
  | 'add_markdown_branches'
  | 'add_links'
  | 'update_topic'
  | 'switch_view'
  | 'create_sheet'
  | 'organize_topics'
  | 'manage_labels'
  | 'manage_annotations'
  | 'manage_ink_layers';

export interface WorkbookAtomicOp {
  type: BridgeCommandType;
  payload: Record<string, unknown>;
  source?: string;
}

export interface AppliedAtomicOpResult {
  workbook: Workbook;
  changed: boolean;
  summary: string;
  addedLinks: Array<{ sheetId: string; topicId: string; url: string }>;
  meta?: Record<string, unknown>;
}

/**
 * 前後端共用的 L2 原子操作套用引擎：
 * 可於本機 Node 權威伺服器上排隊串行執行（支援多 Agent 併發零互蓋，甚至無開啟瀏覽器時也能直接操作磁碟檔案）。
 */
export function applyAtomicOpToWorkbook(
  workbook: Workbook,
  op: WorkbookAtomicOp,
  fallbackSelectedTopicId?: string | null
): AppliedAtomicOpResult {
  const addedLinks: Array<{ sheetId: string; topicId: string; url: string }> = [];
  let summary = '';
  let changed = false;
  let meta: Record<string, unknown> | undefined;

  const ensureMutableInkLayers = (sheet: Sheet) => {
    if (!sheet.inkLayers) sheet.inkLayers = [];
    if (sheet.strokes && sheet.strokes.length > 0) {
      if (!sheet.inkLayers.some((l) => l.id === LEGACY_STROKES_LAYER_ID)) {
        sheet.inkLayers.unshift({
          id: LEGACY_STROKES_LAYER_ID,
          name: getLegacyInkLayerName(),
          x: 0,
          y: 0,
          rotation: 0,
          strokes: sheet.strokes.map((st) => ({
            ...st,
            points: st.points.map((p) => ({ x: p.x, y: p.y })),
          })),
          createdAt: sheet.strokes[0]?.createdAt ?? Date.now(),
          updatedAt: Date.now(),
        });
      }
      sheet.strokes = [];
    }
  };

  const next = produce(workbook, (draft) => {
    const requestedSheetId =
      typeof op.payload.sheetId === 'string' ? op.payload.sheetId.trim() : '';
    const sheet =
      (requestedSheetId ? draft.sheets.find((s) => s.id === requestedSheetId) : undefined) ??
      getActiveSheet(draft);

    const resolveTargetId = (explicitId: unknown): string => {
      if (typeof explicitId === 'string' && explicitId && sheet.topics[explicitId]) {
        return explicitId;
      }
      if (fallbackSelectedTopicId && sheet.topics[fallbackSelectedTopicId]) {
        return fallbackSelectedTopicId;
      }
      return hasRootTopic(sheet) ? sheet.rootTopicId : '';
    };

    if (op.type === 'add_markdown_branches') {
      const md = String(op.payload.markdown ?? '');
      if (!md.trim()) return;
      const forest = parseMarkdownToForest(md);
      if (forest.length === 0) return;
      let targetId = resolveTargetId(op.payload.parentTopicId);
      let createdIds: string[] = [];
      let linkPairs: Array<{ topicId: string; url: string }> = [];

      if (!targetId || !sheet.topics[targetId]) {
        if (forest.length === 1) {
          const replaced = replaceRootWithParsedBranch(sheet, forest[0], true);
          targetId = replaced.rootId;
          createdIds = replaced.createdIds;
          linkPairs = replaced.linkPairs;
        } else {
          targetId = createRootTopic(sheet, { title: sheet.title || t('topic.central') });
          const inserted = insertParsedForestUnder(sheet, targetId, forest, true);
          createdIds = [targetId, ...inserted.createdIds];
          linkPairs = inserted.linkPairs;
        }
      } else {
        const inserted = insertParsedForestUnder(sheet, targetId, forest, true);
        createdIds = inserted.createdIds;
        linkPairs = inserted.linkPairs;
      }

      for (const lp of linkPairs) {
        addedLinks.push({ sheetId: sheet.id, topicId: lp.topicId, url: lp.url });
      }
      if (createdIds.length > 0) {
        changed = true;
        meta = { createdIds };
        summary = t('collab.op.appendBranches', {
          title: sheet.topics[targetId]?.title || t('topic.nodeFallback'),
          count: createdIds.length,
        });
      }
      return;
    }

    if (op.type === 'add_links') {
      const rawUrls = Array.isArray(op.payload.urls)
        ? op.payload.urls.map(String).filter((u) => /^https?:\/\//i.test(u))
        : [];
      if (rawUrls.length === 0) return;
      let targetId = resolveTargetId(op.payload.parentTopicId);
      const createdIds: string[] = [];

      if (!targetId || !sheet.topics[targetId]) {
        if (rawUrls.length === 1) {
          const url = rawUrls[0];
          const rootId = createRootTopic(sheet, {
            title: formatUrlFallbackTitle(url),
            link: {
              url,
              mediaType: detectPreliminaryMediaType(url),
              status: 'loading',
              displayModeOverride: 'inherit',
            },
          });
          targetId = rootId;
          createdIds.push(rootId);
          addedLinks.push({ sheetId: sheet.id, topicId: rootId, url });
        } else {
          targetId = createRootTopic(sheet, { title: sheet.title || t('topic.central') });
          createdIds.push(targetId);
          for (const url of rawUrls) {
            const newId = addChildTopic(sheet, targetId, {
              title: formatUrlFallbackTitle(url),
            });
            if (newId && sheet.topics[newId]) {
              sheet.topics[newId].link = {
                url,
                mediaType: detectPreliminaryMediaType(url),
                status: 'loading',
                displayModeOverride: 'inherit',
              };
              createdIds.push(newId);
              addedLinks.push({ sheetId: sheet.id, topicId: newId, url });
            }
          }
        }
      } else {
        for (const url of rawUrls) {
          const newId = addChildTopic(sheet, targetId, {
            title: formatUrlFallbackTitle(url),
          });
          if (newId && sheet.topics[newId]) {
            sheet.topics[newId].link = {
              url,
              mediaType: detectPreliminaryMediaType(url),
              status: 'loading',
              displayModeOverride: 'inherit',
            };
            createdIds.push(newId);
            addedLinks.push({ sheetId: sheet.id, topicId: newId, url });
          }
        }
      }
      if (addedLinks.length > 0) {
        changed = true;
        meta = { createdIds };
        summary = t('collab.op.addLinks', { count: addedLinks.length });
      }
      return;
    }

    if (op.type === 'update_topic') {
      const batchIds = Array.isArray(op.payload.topicIds)
        ? Array.from(
            new Set(
              op.payload.topicIds
                .map((id) => String(id).trim())
                .filter((id) => Boolean(sheet.topics[id]))
            )
          )
        : [];
      const targetIds = batchIds.length > 0 ? batchIds : [resolveTargetId(op.payload.topicId)];
      let updatedCount = 0;

      for (const tid of targetIds) {
        const topic = sheet.topics[tid];
        if (!topic) continue;
        let topicMutated = false;

        if (targetIds.length === 1 && typeof op.payload.title === 'string' && op.payload.title.trim()) {
          topic.title = op.payload.title.trim();
          if (topic.link) topic.titleManuallyEdited = true;
          topicMutated = true;
        }
        if (typeof op.payload.note === 'string') {
          topic.note = op.payload.note.trim() ? op.payload.note : undefined;
          topicMutated = true;
        }
        if (
          typeof op.payload.taskStatus === 'string' &&
          ['none', 'todo', 'in-progress', 'done'].includes(op.payload.taskStatus)
        ) {
          topic.taskStatus =
            op.payload.taskStatus === 'none' ? undefined : (op.payload.taskStatus as TaskStatus);
          topicMutated = true;
        }
        if (Array.isArray(op.payload.addLabels)) {
          const existing = new Set(topic.labels ?? []);
          for (const rawLbl of op.payload.addLabels) {
            const clean = String(rawLbl).trim().replace(/^#/, '');
            if (clean && !existing.has(clean)) {
              existing.add(clean);
              topicMutated = true;
            }
          }
          topic.labels = existing.size > 0 ? Array.from(existing) : undefined;
        }
        if (Array.isArray(op.payload.removeLabels) && topic.labels) {
          const toRemove = new Set(
            op.payload.removeLabels.map((l) => String(l).trim().replace(/^#/, ''))
          );
          const filtered = topic.labels.filter((l) => !toRemove.has(l));
          if (filtered.length !== topic.labels.length) {
            topic.labels = filtered.length > 0 ? filtered : undefined;
            topicMutated = true;
          }
        }
        if (Array.isArray(op.payload.setMarkers)) {
          const clean = Array.from(
            new Set(op.payload.setMarkers.map((m) => String(m).trim()).filter(Boolean))
          );
          topic.markers = clean.length > 0 ? clean : undefined;
          topicMutated = true;
        } else {
          if (Array.isArray(op.payload.addMarkers)) {
            const existing = new Set(topic.markers ?? []);
            for (const m of op.payload.addMarkers) {
              const clean = String(m).trim();
              if (clean && !existing.has(clean)) {
                existing.add(clean);
                topicMutated = true;
              }
            }
            topic.markers = existing.size > 0 ? Array.from(existing) : undefined;
          }
          if (Array.isArray(op.payload.removeMarkers) && topic.markers) {
            const toRemove = new Set(op.payload.removeMarkers.map((m) => String(m).trim()));
            const filtered = topic.markers.filter((m) => !toRemove.has(m));
            if (filtered.length !== topic.markers.length) {
              topic.markers = filtered.length > 0 ? filtered : undefined;
              topicMutated = true;
            }
          }
        }
        if (op.payload.style === null) {
          if (topic.style) {
            topic.style = undefined;
            topicMutated = true;
          }
        } else if (op.payload.style && typeof op.payload.style === 'object') {
          const stPatch = op.payload.style as Record<string, unknown>;
          const nextStyle: TopicStyleOverride = { ...(topic.style ?? {}) };
          if (typeof stPatch.bgColor === 'string') nextStyle.bgColor = stPatch.bgColor || undefined;
          if (typeof stPatch.textColor === 'string') nextStyle.textColor = stPatch.textColor || undefined;
          if (typeof stPatch.borderColor === 'string') nextStyle.borderColor = stPatch.borderColor || undefined;
          if (typeof stPatch.bold === 'boolean') nextStyle.bold = stPatch.bold;
          if (typeof stPatch.italic === 'boolean') nextStyle.italic = stPatch.italic;
          if (
            typeof stPatch.shape === 'string' &&
            ['default', 'rounded', 'pill', 'rect', 'underline'].includes(stPatch.shape)
          ) {
            nextStyle.shape = stPatch.shape as TopicShape;
          }
          topic.style = nextStyle;
          topicMutated = true;
        }
        if (op.payload.callout === null) {
          if (topic.callout) {
            topic.callout = undefined;
            topicMutated = true;
          }
        } else if (op.payload.callout && typeof op.payload.callout === 'object') {
          const cObj = op.payload.callout as Record<string, unknown>;
          const text = String(cObj.text ?? '').trim();
          if (text) {
            topic.callout = {
              text,
              bgColor: typeof cObj.bgColor === 'string' ? cObj.bgColor : topic.callout?.bgColor,
              textColor: typeof cObj.textColor === 'string' ? cObj.textColor : topic.callout?.textColor,
            };
            topicMutated = true;
          }
        }
        if (typeof op.payload.collapsed === 'boolean') {
          topic.collapsed = op.payload.collapsed;
          topicMutated = true;
        }
        if (op.payload.logicSide === 'left' || op.payload.logicSide === 'right') {
          topic.logicSide = op.payload.logicSide;
          topicMutated = true;
        } else if (op.payload.logicSide === null) {
          topic.logicSide = undefined;
          topicMutated = true;
        }

        if (topicMutated) {
          updatedCount += 1;
          changed = true;
        }
      }

      if (changed) {
        meta = { updatedCount, targetIds };
        summary =
          targetIds.length === 1
            ? t('collab.op.updateSingleTopic', {
                title: sheet.topics[targetIds[0]]?.title || targetIds[0],
              })
            : t('collab.op.updateBatchTopics', { count: updatedCount });
      }
      return;
    }

    if (op.type === 'switch_view') {
      if (
        typeof op.payload.sheetId === 'string' &&
        draft.sheets.some((s) => s.id === op.payload.sheetId)
      ) {
        draft.activeSheetId = op.payload.sheetId;
        changed = true;
      }
      const targetSheet = getActiveSheet(draft);
      if (
        typeof op.payload.structure === 'string' &&
        ['mind-map', 'logic-right', 'logic-left', 'tree-chart', 'tree-table'].includes(
          op.payload.structure
        )
      ) {
        targetSheet.structure = op.payload.structure as StructureType;
        changed = true;
      }
      if (
        typeof op.payload.logicLineStyle === 'string' &&
        ['elbow', 'curve'].includes(op.payload.logicLineStyle)
      ) {
        targetSheet.logicLineStyle = op.payload.logicLineStyle as LogicLineStyle;
        changed = true;
      }
      if (typeof op.payload.themeId === 'string' && op.payload.themeId.trim()) {
        targetSheet.themeId = op.payload.themeId.trim();
        changed = true;
      }
      if (typeof op.payload.handDrawn === 'boolean') {
        targetSheet.handDrawn = op.payload.handDrawn;
        changed = true;
      }
      if (
        typeof op.payload.linkDisplayMode === 'string' &&
        ['inherit', 'both', 'title-only', 'thumbnail-only', 'url-raw'].includes(
          op.payload.linkDisplayMode
        )
      ) {
        draft.linkSettings.displayMode = op.payload.linkDisplayMode as 'inherit' | LinkDisplayMode;
        changed = true;
      }
      if (changed) {
        summary = t('collab.op.switchView');
      }
      return;
    }

    if (op.type === 'create_sheet') {
      const defaultSheetTitle = t('sheet.agentCanvas');
      const rawTitle = typeof op.payload.title === 'string' ? op.payload.title.trim() : '';
      const structureArg =
        typeof op.payload.structure === 'string' &&
        ['mind-map', 'logic-right', 'logic-left', 'tree-chart', 'tree-table'].includes(
          op.payload.structure
        )
          ? (op.payload.structure as StructureType)
          : sheet.structure;
      const md = typeof op.payload.markdown === 'string' ? op.payload.markdown : '';
      const forest = md.trim() ? parseMarkdownToForest(md) : [];
      const absorbSingleRoot = !rawTitle && forest.length === 1;
      const title =
        rawTitle ||
        (absorbSingleRoot ? forest[0].title.trim() || defaultSheetTitle : defaultSheetTitle);
      const newSheet = createNewSheet(title, structureArg, sheet.themeId);
      if (forest.length > 0) {
        // Clear default placeholder children when Markdown is supplied
        const root = newSheet.topics[newSheet.rootTopicId];
        for (const cid of [...root.childrenIds]) {
          delete newSheet.topics[cid];
        }
        root.childrenIds = [];
        if (absorbSingleRoot) {
          const singleRoot = forest[0];
          root.title = title;
          if (singleRoot.noteLines.length > 0) {
            root.note = singleRoot.noteLines.join('\n').trim();
          }
          if (singleRoot.labels && singleRoot.labels.length > 0) {
            root.labels = [...singleRoot.labels];
          }
          if (singleRoot.taskStatus) {
            root.taskStatus = singleRoot.taskStatus;
          }
          if (singleRoot.linkUrl) {
            root.link = {
              url: singleRoot.linkUrl,
              mediaType: detectPreliminaryMediaType(singleRoot.linkUrl),
              fetchedTitle: singleRoot.title !== singleRoot.linkUrl ? singleRoot.title : undefined,
              status: 'loading',
              displayModeOverride: 'inherit',
            };
            if (singleRoot.title !== singleRoot.linkUrl) {
              root.titleManuallyEdited = true;
            }
            addedLinks.push({ sheetId: newSheet.id, topicId: root.id, url: singleRoot.linkUrl });
          }
          if (singleRoot.children.length > 0) {
            const { linkPairs } = insertParsedForestUnder(
              newSheet,
              newSheet.rootTopicId,
              singleRoot.children,
              true
            );
            for (const lp of linkPairs) {
              addedLinks.push({ sheetId: newSheet.id, topicId: lp.topicId, url: lp.url });
            }
          }
        } else {
          const { linkPairs } = insertParsedForestUnder(newSheet, newSheet.rootTopicId, forest, true);
          for (const lp of linkPairs) {
            addedLinks.push({ sheetId: newSheet.id, topicId: lp.topicId, url: lp.url });
          }
        }
      }
      const activated = op.payload.activate !== false;
      draft.sheets.push(newSheet);
      if (activated) {
        draft.activeSheetId = newSheet.id;
      }
      changed = true;
      const rootNode = newSheet.topics[newSheet.rootTopicId];
      meta = {
        sheetId: newSheet.id,
        rootTopicId: newSheet.rootTopicId,
        rootTopicTitle: rootNode?.title ?? title,
        topLevelCount: rootNode ? rootNode.childrenIds.length : 0,
        activated,
      };
      summary = t('collab.op.createSheet', { title });
      return;
    }

    if (op.type === 'organize_topics') {
      const action = String(op.payload.action ?? '');
      if (action === 'move') {
        const ids = Array.isArray(op.payload.topicIds)
          ? op.payload.topicIds.map(String)
          : typeof op.payload.topicId === 'string'
            ? [op.payload.topicId]
            : [];
        const targetId = typeof op.payload.targetTopicId === 'string' ? op.payload.targetTopicId : '';
        const placement =
          op.payload.placement === 'before' || op.payload.placement === 'after'
            ? op.payload.placement
            : 'child';
        const preferredSide =
          op.payload.side === 'left' || op.payload.side === 'right' ? op.payload.side : undefined;
        let movedCount = 0;
        for (const sid of ids) {
          if (moveTopic(sheet, sid, targetId, placement, preferredSide)) {
            movedCount += 1;
            changed = true;
          }
        }
        if (movedCount > 0) {
          meta = { movedCount };
          summary = t('collab.op.moveTopics', { count: movedCount });
        }
        return;
      }

      if (action === 'detach') {
        const topicId = typeof op.payload.topicId === 'string' ? op.payload.topicId : '';
        const x = typeof op.payload.x === 'number' ? op.payload.x : 360;
        const y = typeof op.payload.y === 'number' ? op.payload.y : 160;
        if (topicId && detachTopicToFloating(sheet, topicId, x, y)) {
          changed = true;
          meta = { topicId, x, y };
          summary = t('collab.op.detachFloating');
        }
        return;
      }

      if (action === 'add_floating') {
        const defaultFloating = t('topic.floating');
        const title = String(op.payload.title ?? defaultFloating).trim() || defaultFloating;
        const x = typeof op.payload.x === 'number' ? op.payload.x : 380;
        const y = typeof op.payload.y === 'number' ? op.payload.y : 180;
        const newId = addFloatingTopic(sheet, x, y, title);
        const md = typeof op.payload.markdown === 'string' ? op.payload.markdown : '';
        if (md.trim()) {
          const forest = parseMarkdownToForest(md);
          if (forest.length > 0) {
            const { linkPairs } = insertParsedForestUnder(sheet, newId, forest, true);
            for (const lp of linkPairs) {
              addedLinks.push({ sheetId: sheet.id, topicId: lp.topicId, url: lp.url });
            }
          }
        }
        changed = true;
        meta = { topicId: newId, x, y };
        summary = t('collab.op.addFloating', { title });
        return;
      }

      if (action === 'delete') {
        const ids = Array.isArray(op.payload.topicIds)
          ? op.payload.topicIds.map(String)
          : typeof op.payload.topicId === 'string'
            ? [op.payload.topicId]
            : [];
        let deletedCount = 0;
        for (const id of ids) {
          if (id !== sheet.rootTopicId && sheet.topics[id] && deleteTopic(sheet, id)) {
            deletedCount += 1;
            changed = true;
          }
        }
        if (deletedCount > 0) {
          meta = { deletedCount };
          summary = t('collab.op.deleteTopics', { count: deletedCount });
        }
        return;
      }
    }

    if (op.type === 'manage_labels') {
      const action = String(op.payload.action ?? '');
      if (action === 'rename') {
        const oldLabel = String(op.payload.oldLabel ?? '').trim().replace(/^#/, '');
        const newLabel = String(op.payload.newLabel ?? '').trim().replace(/^#/, '');
        if (!oldLabel || !newLabel || oldLabel === newLabel) return;

        let alreadyHasTarget = false;
        for (const s of draft.sheets) {
          for (const topicNode of Object.values(s.topics)) {
            if (topicNode.labels?.includes(newLabel)) {
              alreadyHasTarget = true;
              break;
            }
          }
          if (alreadyHasTarget) break;
        }

        let updatedTopics = 0;
        for (const s of draft.sheets) {
          for (const topic of Object.values(s.topics)) {
            if (!topic.labels || !topic.labels.includes(oldLabel)) continue;
            const nextList: string[] = [];
            const seen = new Set<string>();
            for (const lbl of topic.labels) {
              const mapped = lbl === oldLabel ? newLabel : lbl;
              if (!seen.has(mapped)) {
                seen.add(mapped);
                nextList.push(mapped);
              }
            }
            topic.labels = nextList;
            updatedTopics += 1;
            changed = true;
          }
        }
        if (updatedTopics > 0) {
          meta = { updatedTopics, merged: alreadyHasTarget, oldLabel, newLabel };
          summary = alreadyHasTarget
            ? t('collab.op.mergeLabel', { oldLabel, newLabel, count: updatedTopics })
            : t('collab.op.renameLabel', { oldLabel, newLabel, count: updatedTopics });
        }
        return;
      }

      if (action === 'delete') {
        const targetLabel = String(op.payload.label ?? '').trim().replace(/^#/, '');
        if (!targetLabel) return;
        let updatedTopics = 0;
        for (const s of draft.sheets) {
          for (const topic of Object.values(s.topics)) {
            if (!topic.labels || !topic.labels.includes(targetLabel)) continue;
            const nextList = topic.labels.filter((l) => l !== targetLabel);
            topic.labels = nextList.length > 0 ? nextList : undefined;
            updatedTopics += 1;
            changed = true;
          }
        }
        if (updatedTopics > 0) {
          meta = { updatedTopics, label: targetLabel };
          summary = t('collab.op.deleteLabel', { count: updatedTopics, label: targetLabel });
        }
        return;
      }
    }

    if (op.type === 'manage_annotations') {
      const kind = String(op.payload.kind ?? '');
      const action = String(op.payload.action ?? 'add');

      if (kind === 'relationship') {
        if (!sheet.relationships) sheet.relationships = [];
        if (action === 'add') {
          const src = String(op.payload.sourceTopicId ?? '').trim();
          const tgt = String(op.payload.targetTopicId ?? '').trim();
          if (!src || !tgt || src === tgt || !sheet.topics[src] || !sheet.topics[tgt]) return;
          const item: RelationshipItem = {
            id: `rel_${nanoid(8)}`,
            sourceTopicId: src,
            targetTopicId: tgt,
            title: typeof op.payload.title === 'string' && op.payload.title.trim() ? op.payload.title.trim() : undefined,
            showBorder: typeof op.payload.showBorder === 'boolean' ? op.payload.showBorder : false,
            color: typeof op.payload.color === 'string' && op.payload.color.trim() ? op.payload.color.trim() : '#EC4899',
            dashed: op.payload.dashed !== false,
            arrowMode:
              op.payload.arrowMode === 'both' || op.payload.arrowMode === 'none'
                ? op.payload.arrowMode
                : 'end',
          };
          sheet.relationships.push(item);
          changed = true;
          meta = { relationshipId: item.id };
          summary = t('collab.op.addRelationship', {
            source: sheet.topics[src].title,
            target: sheet.topics[tgt].title,
          });
        } else if (action === 'update') {
          const id = String(op.payload.id ?? '');
          const item = sheet.relationships.find((r) => r.id === id);
          if (!item) return;
          if (typeof op.payload.title === 'string') item.title = op.payload.title.trim() || undefined;
          if (typeof op.payload.showBorder === 'boolean') item.showBorder = op.payload.showBorder;
          if (typeof op.payload.color === 'string' && op.payload.color.trim()) item.color = op.payload.color.trim();
          if (typeof op.payload.dashed === 'boolean') item.dashed = op.payload.dashed;
          if (op.payload.arrowMode === 'end' || op.payload.arrowMode === 'both' || op.payload.arrowMode === 'none') {
            item.arrowMode = op.payload.arrowMode;
          }
          changed = true;
          summary = t('collab.op.updateRelationship');
        } else if (action === 'remove') {
          const id = String(op.payload.id ?? '');
          const before = sheet.relationships.length;
          sheet.relationships = sheet.relationships.filter((r) => r.id !== id);
          if (sheet.relationships.length !== before) {
            changed = true;
            summary = t('collab.op.removeRelationship');
          }
        }
        return;
      }

      if (kind === 'boundary') {
        if (!sheet.boundaries) sheet.boundaries = [];
        if (action === 'add') {
          const topicId = String(op.payload.topicId ?? '').trim();
          if (!topicId || !sheet.topics[topicId]) return;
          const item: BoundaryItem = {
            id: `bnd_${nanoid(8)}`,
            topicId,
            title: typeof op.payload.title === 'string' && op.payload.title.trim() ? op.payload.title.trim() : undefined,
            strokeColor: typeof op.payload.strokeColor === 'string' ? op.payload.strokeColor : undefined,
            fillColor: typeof op.payload.fillColor === 'string' ? op.payload.fillColor : undefined,
            dashed: typeof op.payload.dashed === 'boolean' ? op.payload.dashed : true,
          };
          sheet.boundaries.push(item);
          changed = true;
          meta = { boundaryId: item.id };
          summary = t('collab.op.addBoundary', { title: sheet.topics[topicId].title });
        } else if (action === 'update') {
          const id = String(op.payload.id ?? '');
          const item = sheet.boundaries.find((b) => b.id === id);
          if (!item) return;
          if (typeof op.payload.title === 'string') item.title = op.payload.title.trim() || undefined;
          if (typeof op.payload.strokeColor === 'string') item.strokeColor = op.payload.strokeColor || undefined;
          if (typeof op.payload.fillColor === 'string') item.fillColor = op.payload.fillColor || undefined;
          if (typeof op.payload.dashed === 'boolean') item.dashed = op.payload.dashed;
          changed = true;
          summary = t('collab.op.updateBoundary');
        } else if (action === 'remove') {
          const id = String(op.payload.id ?? '');
          const before = sheet.boundaries.length;
          sheet.boundaries = sheet.boundaries.filter((b) => b.id !== id);
          if (sheet.boundaries.length !== before) {
            changed = true;
            summary = t('collab.op.removeBoundary');
          }
        }
        return;
      }

      if (kind === 'summary') {
        if (!sheet.summaries) sheet.summaries = [];
        if (action === 'add') {
          const parentTopicId = String(op.payload.parentTopicId ?? '').trim();
          const parent = sheet.topics[parentTopicId];
          if (!parent || parent.childrenIds.length === 0) return;
          const rawRange = Array.isArray(op.payload.range) ? op.payload.range : null;
          const maxIdx = parent.childrenIds.length - 1;
          const start = rawRange ? Math.max(0, Math.min(maxIdx, Number(rawRange[0]) || 0)) : 0;
          const end = rawRange ? Math.max(start, Math.min(maxIdx, Number(rawRange[1]) || maxIdx)) : maxIdx;
          const defaultSummary = t('annotation.keySummary');
          const item: SummaryItem = {
            id: `sum_${nanoid(8)}`,
            parentTopicId,
            range: [start, end],
            title: String(op.payload.title ?? defaultSummary).trim() || defaultSummary,
            color: typeof op.payload.color === 'string' ? op.payload.color : undefined,
          };
          sheet.summaries.push(item);
          changed = true;
          meta = { summaryId: item.id };
          summary = t('collab.op.addSummary', { parent: parent.title, summary: item.title });
        } else if (action === 'update') {
          const id = String(op.payload.id ?? '');
          const item = sheet.summaries.find((s) => s.id === id);
          if (!item) return;
          if (typeof op.payload.title === 'string' && op.payload.title.trim()) item.title = op.payload.title.trim();
          if (typeof op.payload.color === 'string') item.color = op.payload.color || undefined;
          if (Array.isArray(op.payload.range) && op.payload.range.length === 2) {
            item.range = [Number(op.payload.range[0]) || 0, Number(op.payload.range[1]) || 0];
          }
          changed = true;
          summary = t('collab.op.updateSummary');
        } else if (action === 'remove') {
          const id = String(op.payload.id ?? '');
          const before = sheet.summaries.length;
          sheet.summaries = sheet.summaries.filter((s) => s.id !== id);
          if (sheet.summaries.length !== before) {
            changed = true;
            summary = t('collab.op.removeSummary');
          }
        }
        return;
      }
    }

    if (op.type === 'manage_ink_layers') {
      const action = String(op.payload.action ?? '');
      if (action === 'clear_all') {
        const had = (sheet.strokes?.length ?? 0) > 0 || (sheet.inkLayers?.length ?? 0) > 0;
        if (had) {
          sheet.strokes = [];
          sheet.inkLayers = [];
          changed = true;
          summary = t('collab.op.clearInk');
        }
        return;
      }

      if (action === 'add_annotation_layer') {
        const plainSheet = JSON.parse(JSON.stringify(sheet)) as Sheet;
        const created = buildAiAnnotationInkLayer(plainSheet, {
          name: typeof op.payload.name === 'string' ? op.payload.name : undefined,
          shape:
            op.payload.shape === 'circle' || op.payload.shape === 'arrow'
              ? op.payload.shape
              : 'rect',
          topicIds: Array.isArray(op.payload.topicIds)
            ? op.payload.topicIds.map(String)
            : undefined,
          fromTopicId:
            typeof op.payload.fromTopicId === 'string' ? op.payload.fromTopicId : undefined,
          toTopicId: typeof op.payload.toTopicId === 'string' ? op.payload.toTopicId : undefined,
          color: typeof op.payload.color === 'string' ? op.payload.color : undefined,
          dashed: typeof op.payload.dashed === 'boolean' ? op.payload.dashed : undefined,
          arrowMode:
            op.payload.arrowMode === 'none' || op.payload.arrowMode === 'both'
              ? op.payload.arrowMode
              : 'end',
          fillOpacity:
            typeof op.payload.fillOpacity === 'number' ? op.payload.fillOpacity : undefined,
          authorName: op.source || 'AI Agent',
        });
        if (created) {
          if (!sheet.inkLayers) sheet.inkLayers = [];
          sheet.inkLayers.push(created);
          changed = true;
          meta = { layerId: created.id, name: created.name };
          summary = t('collab.op.addInkAnnotation', { name: created.name });
        }
        return;
      }

      ensureMutableInkLayers(sheet);
      const layerId = String(op.payload.layerId ?? '').trim();
      const idx = (sheet.inkLayers ?? []).findIndex((l) => l.id === layerId);
      if (idx === -1) return;
      const target = sheet.inkLayers![idx];

      if (action === 'rename') {
        const name = String(op.payload.name ?? '').trim();
        if (name && name !== target.name) {
          target.name = name;
          target.updatedAt = Date.now();
          changed = true;
          summary = t('collab.op.renameInk', { name });
        }
      } else if (action === 'set_visibility' && typeof op.payload.visible === 'boolean') {
        target.visible = op.payload.visible;
        target.updatedAt = Date.now();
        changed = true;
        summary = t(op.payload.visible ? 'collab.op.showInk' : 'collab.op.hideInk');
      } else if (action === 'set_lock' && typeof op.payload.locked === 'boolean') {
        target.locked = op.payload.locked;
        target.updatedAt = Date.now();
        changed = true;
        summary = t(op.payload.locked ? 'collab.op.lockInk' : 'collab.op.unlockInk');
      } else if (action === 'reorder') {
        const dir = op.payload.direction === 'down' ? 'down' : 'up';
        const nextIdx = dir === 'up' ? idx + 1 : idx - 1;
        if (nextIdx >= 0 && nextIdx < sheet.inkLayers!.length) {
          const [moved] = sheet.inkLayers!.splice(idx, 1);
          sheet.inkLayers!.splice(nextIdx, 0, moved);
          changed = true;
          summary = t(dir === 'up' ? 'collab.op.reorderInkUp' : 'collab.op.reorderInkDown');
        }
      } else if (action === 'delete') {
        sheet.inkLayers!.splice(idx, 1);
        changed = true;
        summary = t('collab.op.deleteInk');
      }
    }
  });

  if (!changed) {
    return { workbook, changed: false, summary: '', addedLinks: [] };
  }

  const stamped: Workbook = {
    ...next,
    revision: (workbook.revision ?? 0) + 1,
    updatedAt: Date.now(),
  };

  return { workbook: stamped, changed: true, summary, addedLinks, meta };
}

function jsonEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function mergeStringSetThreeWay(
  base: string[] | undefined,
  local: string[] | undefined,
  remote: string[] | undefined
): string[] | undefined {
  const bSet = new Set(base ?? []);
  const lSet = new Set(local ?? []);
  const rSet = new Set(remote ?? []);

  const result = new Set<string>();
  for (const item of new Set([...bSet, ...lSet, ...rSet])) {
    const inBase = bSet.has(item);
    const inLocal = lSet.has(item);
    const inRemote = rSet.has(item);

    if (inBase) {
      // Keep only if neither side explicitly deleted it
      if (inLocal && inRemote) result.add(item);
    } else {
      // Added by either side -> keep!
      if (inLocal || inRemote) result.add(item);
    }
  }
  return result.size > 0 ? Array.from(result) : undefined;
}

function mergeOrderedIdsThreeWay(
  baseIds: string[],
  localIds: string[],
  remoteIds: string[],
  validTopics: Record<string, TopicNode>
): string[] {
  const bSet = new Set(baseIds);
  const lSet = new Set(localIds);
  const rSet = new Set(remoteIds);

  const deletedByLocal = new Set(baseIds.filter((id) => !lSet.has(id)));
  const deletedByRemote = new Set(baseIds.filter((id) => !rSet.has(id)));
  const addedByLocal = localIds.filter((id) => !bSet.has(id));
  const addedByRemote = remoteIds.filter((id) => !bSet.has(id));

  // Start from local ordering if local reordered existing items, otherwise remote ordering
  const localChangedOrder = !jsonEqual(
    baseIds.filter((id) => lSet.has(id)),
    localIds.filter((id) => bSet.has(id))
  );
  const anchor = localChangedOrder ? localIds : remoteIds;

  const seen = new Set<string>();
  const out: string[] = [];
  const pushValid = (id: string) => {
    if (seen.has(id) || !validTopics[id]) return;
    if (bSet.has(id) && (deletedByLocal.has(id) || deletedByRemote.has(id))) return;
    seen.add(id);
    out.push(id);
  };

  for (const id of anchor) pushValid(id);
  for (const id of addedByLocal) pushValid(id);
  for (const id of addedByRemote) pushValid(id);

  return out;
}

function mergeTopicFieldsThreeWay(
  baseTopic: TopicNode | undefined,
  localTopic: TopicNode,
  remoteTopic: TopicNode,
  preferLocalOnTie: boolean
): TopicNode {
  const pick = <K extends keyof TopicNode>(key: K): TopicNode[K] => {
    const bVal = baseTopic?.[key];
    const lVal = localTopic[key];
    const rVal = remoteTopic[key];
    if (jsonEqual(lVal, rVal)) return lVal;
    if (baseTopic) {
      const lChanged = !jsonEqual(lVal, bVal);
      const rChanged = !jsonEqual(rVal, bVal);
      if (lChanged && !rChanged) return lVal;
      if (rChanged && !lChanged) return rVal;
    }
    return preferLocalOnTie ? lVal : rVal;
  };

  return {
    id: localTopic.id,
    title: pick('title'),
    titleManuallyEdited: pick('titleManuallyEdited'),
    parentId: pick('parentId'),
    childrenIds: localTopic.childrenIds, // resolved in second pass once full topic map exists
    collapsed: pick('collapsed'),
    side: pick('side'),
    logicSide: pick('logicSide'),
    freeOffset: pick('freeOffset'),
    link: pick('link'),
    style: pick('style'),
    markers: mergeStringSetThreeWay(baseTopic?.markers, localTopic.markers, remoteTopic.markers),
    taskStatus: pick('taskStatus'),
    labels: mergeStringSetThreeWay(baseTopic?.labels, localTopic.labels, remoteTopic.labels),
    note: pick('note'),
    image: pick('image'),
    callout: pick('callout'),
    createdAt: pick('createdAt'),
    extensions: pick('extensions'),
  };
}

function mergeByIdArrayThreeWay<T extends { id: string }>(
  baseArr: T[] | undefined,
  localArr: T[] | undefined,
  remoteArr: T[] | undefined,
  preferLocalOnTie: boolean
): T[] | undefined {
  const bMap = new Map((baseArr ?? []).map((x) => [x.id, x]));
  const lMap = new Map((localArr ?? []).map((x) => [x.id, x]));
  const rMap = new Map((remoteArr ?? []).map((x) => [x.id, x]));
  const allIds = new Set([...bMap.keys(), ...lMap.keys(), ...rMap.keys()]);
  const out: T[] = [];

  for (const id of allIds) {
    const b = bMap.get(id);
    const l = lMap.get(id);
    const r = rMap.get(id);

    if (l && r) {
      if (jsonEqual(l, r)) out.push(l);
      else if (b && jsonEqual(l, b)) out.push(r);
      else if (b && jsonEqual(r, b)) out.push(l);
      else out.push(preferLocalOnTie ? l : r);
    } else if (l && !r) {
      if (!b) out.push(l); // added locally
    } else if (r && !l) {
      if (!b) out.push(r); // added remotely
    }
  }
  return out.length > 0 ? out : undefined;
}

function mergeSheetThreeWay(
  baseSheet: Sheet | undefined,
  localSheet: Sheet,
  remoteSheet: Sheet,
  preferLocalOnTie: boolean
): { sheet: Sheet; mergedCount: number } {
  const baseTopics = baseSheet?.topics ?? {};
  const localTopics = localSheet.topics;
  const remoteTopics = remoteSheet.topics;

  const allTopicIds = new Set([
    ...Object.keys(baseTopics),
    ...Object.keys(localTopics),
    ...Object.keys(remoteTopics),
  ]);

  const mergedTopics: Record<string, TopicNode> = {};
  let mergedCount = 0;

  // Pass 1: determine surviving topics & merge scalar/set fields
  for (const tid of allTopicIds) {
    const b = baseTopics[tid];
    const l = localTopics[tid];
    const r = remoteTopics[tid];

    if (l && r) {
      mergedTopics[tid] = mergeTopicFieldsThreeWay(b, l, r, preferLocalOnTie);
      if (!jsonEqual(l, r)) mergedCount++;
    } else if (l && !r) {
      // Added locally (not in base) OR modified locally while deleted remotely -> preserve local!
      if (!b || !jsonEqual(l, b)) {
        mergedTopics[tid] = structuredClone(l);
        mergedCount++;
      }
    } else if (r && !l) {
      // Added remotely (e.g. Agent/Peer added branch!) OR modified remotely while deleted locally -> preserve remote!
      if (!b || !jsonEqual(r, b)) {
        mergedTopics[tid] = structuredClone(r);
        mergedCount++;
      }
    }
  }

  // Resolve root topic safely (supports 0-node empty sheets where rootTopicId is '')
  let rootId = '';
  if (remoteSheet.rootTopicId && mergedTopics[remoteSheet.rootTopicId]) {
    rootId = remoteSheet.rootTopicId;
  } else if (localSheet.rootTopicId && mergedTopics[localSheet.rootTopicId]) {
    rootId = localSheet.rootTopicId;
  } else if (remoteSheet.rootTopicId && remoteTopics[remoteSheet.rootTopicId] && localSheet.rootTopicId) {
    rootId = remoteSheet.rootTopicId;
    mergedTopics[rootId] = structuredClone(remoteTopics[rootId]);
  } else if (localSheet.rootTopicId && localTopics[localSheet.rootTopicId] && remoteSheet.rootTopicId) {
    rootId = localSheet.rootTopicId;
    mergedTopics[rootId] = structuredClone(localTopics[rootId]);
  }

  // Pass 2: 3-way merge childrenIds for every surviving topic & ensure no orphan newly-added nodes
  for (const tid of Object.keys(mergedTopics)) {
    const b = baseTopics[tid];
    const l = localTopics[tid];
    const r = remoteTopics[tid];
    if (l && r) {
      mergedTopics[tid].childrenIds = mergeOrderedIdsThreeWay(
        b?.childrenIds ?? [],
        l.childrenIds,
        r.childrenIds,
        mergedTopics
      );
    } else {
      mergedTopics[tid].childrenIds = mergedTopics[tid].childrenIds.filter((cid) =>
        Boolean(mergedTopics[cid])
      );
    }
  }

  // Ensure every non-root topic with a valid parentId is listed in that parent's childrenIds
  for (const topic of Object.values(mergedTopics)) {
    if (topic.parentId && mergedTopics[topic.parentId]) {
      const parent = mergedTopics[topic.parentId];
      if (!parent.childrenIds.includes(topic.id)) {
        parent.childrenIds.push(topic.id);
      }
    }
  }

  const pickSheetField = <
    K extends 'title' | 'structure' | 'logicLineStyle' | 'themeId' | 'handDrawn',
  >(
    key: K
  ): Sheet[K] => {
    if (localSheet[key] === remoteSheet[key]) return localSheet[key];
    if (baseSheet) {
      if (localSheet[key] !== baseSheet[key] && remoteSheet[key] === baseSheet[key]) {
        return localSheet[key];
      }
      if (remoteSheet[key] !== baseSheet[key] && localSheet[key] === baseSheet[key]) {
        return remoteSheet[key];
      }
    }
    return preferLocalOnTie ? localSheet[key] : remoteSheet[key];
  };

  // An unchanged local position must not undo a move or reattachment by a peer.
  const basePositions = new Map(baseSheet?.floatingTopics?.map(p => [p.topicId, p]));
  const localPositions = new Map(localSheet.floatingTopics?.map(p => [p.topicId, p]));
  const remotePositions = new Map(remoteSheet.floatingTopics?.map(p => [p.topicId, p]));
  const floatingMap = new Map<string, { topicId: string; x: number; y: number }>();
  for (const id of new Set([...remotePositions.keys(), ...localPositions.keys()])) {
    const local = localPositions.get(id);
    const remote = remotePositions.get(id);
    const position = jsonEqual(local, basePositions.get(id)) ? remote : local;
    if (position && mergedTopics[id] && !mergedTopics[id].parentId) floatingMap.set(id, position);
  }

  const mergedSheet: Sheet = {
    id: remoteSheet.id,
    title: pickSheetField('title'),
    rootTopicId: rootId,
    topics: mergedTopics,
    floatingTopics: floatingMap.size > 0 ? Array.from(floatingMap.values()) : undefined,
    boundaries: mergeByIdArrayThreeWay(
      baseSheet?.boundaries,
      localSheet.boundaries,
      remoteSheet.boundaries,
      preferLocalOnTie
    ),
    summaries: mergeByIdArrayThreeWay(
      baseSheet?.summaries,
      localSheet.summaries,
      remoteSheet.summaries,
      preferLocalOnTie
    ),
    relationships: mergeByIdArrayThreeWay(
      baseSheet?.relationships,
      localSheet.relationships,
      remoteSheet.relationships,
      preferLocalOnTie
    ),
    strokes: mergeByIdArrayThreeWay(
      baseSheet?.strokes,
      localSheet.strokes,
      remoteSheet.strokes,
      preferLocalOnTie
    ),
    inkLayers: mergeByIdArrayThreeWay(
      baseSheet?.inkLayers,
      localSheet.inkLayers,
      remoteSheet.inkLayers,
      preferLocalOnTie
    ),
    structure: pickSheetField('structure'),
    logicLineStyle: pickSheetField('logicLineStyle'),
    themeId: pickSheetField('themeId'),
    handDrawn: pickSheetField('handDrawn'),
    extensions: jsonEqual(localSheet.extensions, baseSheet?.extensions)
      ? remoteSheet.extensions : localSheet.extensions,
  };

  return { sheet: mergedSheet, mergedCount };
}

/**
 * 節點級 3-Way 自動無衝突合併（L2 核心）：
 * 當使用者在分頁 A 修改節點 X，同時另一分頁 B 或外部 AI Agent 在同一檔案新增節點 Y 或修改節點 Z 時，
 * 透過基準版本 baseWb 比對雙方差異，100% 保留雙邊改動且絕不整包互蓋。
 */
export function mergeWorkbooksThreeWay(
  baseWb: Workbook | null,
  localWb: Workbook,
  remoteWb: Workbook
): {
  merged: Workbook;
  hadConflictMerge: boolean;
  mergedTopicDiffs: number;
} {
  const preferLocalOnTie = (localWb.updatedAt ?? 0) >= (remoteWb.updatedAt ?? 0);

  const baseSheetMap = new Map((baseWb?.sheets ?? []).map((s) => [s.id, s]));
  const localSheetMap = new Map(localWb.sheets.map((s) => [s.id, s]));
  const remoteSheetMap = new Map(remoteWb.sheets.map((s) => [s.id, s]));

  const sheetOrder = Array.from(
    new Set([
      ...remoteWb.sheets.map((s) => s.id),
      ...localWb.sheets.map((s) => s.id),
    ])
  );

  const mergedSheets: Sheet[] = [];
  let totalDiffs = 0;

  for (const sid of sheetOrder) {
    const b = baseSheetMap.get(sid);
    const l = localSheetMap.get(sid);
    const r = remoteSheetMap.get(sid);

    if (l && r) {
      const { sheet, mergedCount } = mergeSheetThreeWay(b, l, r, preferLocalOnTie);
      mergedSheets.push(sheet);
      totalDiffs += mergedCount;
    } else if (l && !r) {
      if (!b) {
        mergedSheets.push(structuredClone(l));
        totalDiffs++;
      }
    } else if (r && !l) {
      if (!b) {
        mergedSheets.push(structuredClone(r));
        totalDiffs++;
      }
    }
  }

  if (mergedSheets.length === 0) {
    mergedSheets.push(structuredClone(remoteWb.sheets[0] ?? localWb.sheets[0]));
  }

  const pickWbName = () => {
    if (localWb.name === remoteWb.name) return localWb.name;
    if (baseWb) {
      if (localWb.name !== baseWb.name && remoteWb.name === baseWb.name) return localWb.name;
      if (remoteWb.name !== baseWb.name && localWb.name === baseWb.name) return remoteWb.name;
    }
    return preferLocalOnTie ? localWb.name : remoteWb.name;
  };

  const nextRevision = Math.max(localWb.revision ?? 0, remoteWb.revision ?? 0) + 1;
  const activeSheetId = mergedSheets.some((s) => s.id === localWb.activeSheetId)
    ? localWb.activeSheetId
    : mergedSheets[0].id;

  const merged: Workbook = {
    id: remoteWb.id,
    name: pickWbName(),
    schemaVersion: 1,
    revision: nextRevision,
    createdAt: Math.min(localWb.createdAt, remoteWb.createdAt),
    updatedAt: Date.now(),
    linkSettings:
      baseWb && !jsonEqual(localWb.linkSettings, baseWb.linkSettings) && jsonEqual(remoteWb.linkSettings, baseWb.linkSettings)
        ? structuredClone(localWb.linkSettings)
        : structuredClone(remoteWb.linkSettings),
    activeSheetId,
    extensions: jsonEqual(localWb.extensions, baseWb?.extensions) ? remoteWb.extensions : localWb.extensions,
    sheets: mergedSheets,
  };

  return {
    merged,
    hadConflictMerge: totalDiffs > 0,
    mergedTopicDiffs: totalDiffs,
  };
}
