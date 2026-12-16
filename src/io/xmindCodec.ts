import JSZip from 'jszip';
import { nanoid } from 'nanoid';
import { APP_VERSION } from '../core/appVersion';
import { detectPreliminaryMediaType } from '../core/linkDisplay';
import { createSheetId, createTopicId, createWorkbookId } from '../core/treeOps';
import type {
  BoundaryItem,
  RelationshipItem,
  Sheet,
  StructureType,
  SummaryItem,
  TaskStatus,
  TopicNode,
  Workbook,
} from '../core/types';
import { t } from '../i18n/messages';

interface XMindTopicJson {
  id: string;
  class?: string;
  title?: string;
  structureClass?: string;
  href?: string;
  labels?: string[];
  markers?: Array<{ markerId: string }>;
  notes?: { plain?: { content?: string } };
  image?: { src?: string; width?: number; height?: number };
  position?: { x: number; y: number };
  boundaries?: Array<{ id?: string; range?: string; title?: string }>;
  summaries?: Array<{ id?: string; range?: string; topicId?: string }>;
  children?: {
    attached?: XMindTopicJson[];
    detached?: XMindTopicJson[];
    summary?: XMindTopicJson[];
    callout?: XMindTopicJson[];
  };
}

interface XMindSheetJson {
  id: string;
  class?: string;
  title?: string;
  rootTopic: XMindTopicJson;
  relationships?: Array<{
    id?: string;
    end1Id: string;
    end2Id: string;
    title?: string;
    controlPoints?: {
      '0'?: { x: number; y: number };
      '1'?: { x: number; y: number };
    };
  }>;
}

const STRUCTURE_TO_XMIND: Record<StructureType, string> = {
  'mind-map': 'org.xmind.ui.map.unbalanced',
  'logic-right': 'org.xmind.ui.logic.right',
  'logic-left': 'org.xmind.ui.logic.left',
  'tree-chart': 'org.xmind.ui.tree.right',
  'tree-table': 'org.xmind.ui.treetable.toptitle',
};

function structureFromXmind(cls?: string): StructureType {
  if (!cls) return 'mind-map';
  const lower = cls.toLowerCase();
  if (lower.includes('treetable') || lower.includes('matrix')) return 'tree-table';
  if (lower.includes('logic') && lower.includes('left')) return 'logic-left';
  if (lower.includes('logic')) return 'logic-right';
  if (lower.includes('tree')) return 'tree-chart';
  return 'mind-map';
}

function jotbrinkMarkerToXmind(markerId: string): string {
  if (markerId.startsWith('priority-')) return markerId;
  const map: Record<string, string> = {
    'sym-star': 'star-yellow',
    'sym-flag': 'flag-red',
    'sym-idea': 'symbol-idea',
    'sym-fire': 'symbol-attention',
    'sym-check': 'symbol-right',
    'sym-warn': 'symbol-exclam',
    'sym-pin': 'symbol-pin',
    'sym-heart': 'symbol-heart',
  };
  return map[markerId] ?? markerId;
}

function xmindMarkerToJotbrink(markerId: string): { marker?: string; taskStatus?: TaskStatus } {
  if (/^priority-[1-7]$/.test(markerId)) return { marker: markerId };
  if (markerId === 'task-done') return { taskStatus: 'done' };
  if (markerId === 'task-start' || markerId === 'task-oct' || markerId === 'task-quarter') {
    return { taskStatus: 'todo' };
  }
  if (markerId === 'task-half' || markerId === 'task-5oct' || markerId === 'task-3quar') {
    return { taskStatus: 'in-progress' };
  }
  if (markerId.startsWith('star-')) return { marker: 'sym-star' };
  if (markerId.startsWith('flag-')) return { marker: 'sym-flag' };
  if (markerId.includes('idea')) return { marker: 'sym-idea' };
  if (markerId.includes('exclam') || markerId.includes('attention')) return { marker: 'sym-warn' };
  if (markerId.includes('right')) return { marker: 'sym-check' };
  if (markerId.includes('heart')) return { marker: 'sym-heart' };
  return {};
}

function parseDataUrl(dataUrl: string): { mime: string; ext: string; base64: string } | null {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const ext =
    mime.includes('png')
      ? 'png'
      : mime.includes('webp')
        ? 'webp'
        : mime.includes('gif')
          ? 'gif'
          : 'jpg';
  return { mime, ext, base64: match[2] };
}

/**
 * 將 Jotbrink Workbook 封裝為標準 XMind (Zen / 2020+) `.xmind` ZIP 檔案。
 */
export async function exportWorkbookToXmindBlob(workbook: Workbook): Promise<Blob> {
  const zip = new JSZip();
  const manifestEntries: Record<string, Record<string, never>> = {
    'content.json': {},
    'metadata.json': {},
  };

  let resourceCounter = 0;

  const embedDataUrl = (dataUrl: string): string | undefined => {
    const parsed = parseDataUrl(dataUrl);
    if (!parsed) return undefined;
    resourceCounter += 1;
    const filename = `resources/img_${resourceCounter}.${parsed.ext}`;
    zip.file(filename, parsed.base64, { base64: true });
    manifestEntries[filename] = {};
    return `xap:${filename}`;
  };

  const xmindSheets: XMindSheetJson[] = workbook.sheets.map((sheet) => {
    const boundaryByTopic = new Map<string, BoundaryItem>();
    for (const b of sheet.boundaries ?? []) {
      boundaryByTopic.set(b.topicId, b);
    }

    const summariesByParent = new Map<string, SummaryItem[]>();
    for (const s of sheet.summaries ?? []) {
      const list = summariesByParent.get(s.parentTopicId) ?? [];
      list.push(s);
      summariesByParent.set(s.parentTopicId, list);
    }

    const serializeTopic = (topicId: string, isRoot: boolean): XMindTopicJson => {
      const node = topicId ? sheet.topics[topicId] : undefined;
      if (!node) {
        const emptyRoot: XMindTopicJson = {
          id: topicId || `${sheet.id}_empty_root`,
          class: 'topic',
          title: isRoot ? sheet.title || '' : '',
          ...(isRoot ? { structureClass: STRUCTURE_TO_XMIND[sheet.structure] } : {}),
        };
        if (isRoot && sheet.floatingTopics && sheet.floatingTopics.length > 0) {
          const detached = sheet.floatingTopics
            .filter((ft) => Boolean(sheet.topics[ft.topicId]))
            .map((ft) => ({
              ...serializeTopic(ft.topicId, false),
              position: { x: ft.x, y: ft.y },
            }));
          if (detached.length > 0) {
            emptyRoot.children = { detached };
          }
        }
        return emptyRoot;
      }

      const out: XMindTopicJson = {
        id: node.id,
        class: 'topic',
        title: node.title || '',
      };

      if (isRoot) {
        out.structureClass = STRUCTURE_TO_XMIND[sheet.structure];
      }

      if (node.link?.url) {
        out.href = node.link.url;
      }

      if (node.labels && node.labels.length > 0) {
        out.labels = [...node.labels];
      }

      const markers: Array<{ markerId: string }> = [];
      for (const m of node.markers ?? []) {
        markers.push({ markerId: jotbrinkMarkerToXmind(m) });
      }
      if (node.taskStatus === 'done') markers.push({ markerId: 'task-done' });
      else if (node.taskStatus === 'in-progress') markers.push({ markerId: 'task-half' });
      else if (node.taskStatus === 'todo') markers.push({ markerId: 'task-start' });
      if (markers.length > 0) out.markers = markers;

      if (node.note?.trim()) {
        out.notes = { plain: { content: node.note } };
      }

      const imgData = node.image?.dataUrl ?? node.link?.thumbnailDataUrl;
      if (imgData) {
        const xapSrc = embedDataUrl(imgData);
        if (xapSrc) {
          out.image = {
            src: xapSrc,
            ...(node.image?.width ? { width: node.image.width } : {}),
            ...(node.image?.height ? { height: node.image.height } : {}),
          };
        }
      }

      const attached = node.childrenIds
        .filter((cid) => Boolean(sheet.topics[cid]))
        .map((cid) => serializeTopic(cid, false));

      const childrenObj: NonNullable<XMindTopicJson['children']> = {};
      if (attached.length > 0) childrenObj.attached = attached;

      if (node.callout?.text) {
        childrenObj.callout = [
          {
            id: `co_${nanoid(6)}`,
            class: 'topic',
            title: node.callout.text,
          },
        ];
      }

      // Boundaries on direct children
      const childBoundaries: Array<{ id: string; range: string; title?: string }> = [];
      node.childrenIds.forEach((cid, idx) => {
        const b = boundaryByTopic.get(cid);
        if (b) {
          childBoundaries.push({
            id: b.id,
            range: `(${idx},${idx})`,
            title: b.title,
          });
        }
      });
      if (childBoundaries.length > 0) {
        out.boundaries = childBoundaries;
      }

      // Summaries on children
      const parentSums = summariesByParent.get(node.id) ?? [];
      if (parentSums.length > 0) {
        const sumEntries: Array<{ id: string; range: string; topicId: string }> = [];
        const sumTopics: XMindTopicJson[] = [];
        for (const s of parentSums) {
          const sumTopicId = `sumt_${nanoid(6)}`;
          sumEntries.push({
            id: s.id,
            range: `(${s.range[0]},${s.range[1]})`,
            topicId: sumTopicId,
          });
          sumTopics.push({
            id: sumTopicId,
            class: 'topic',
            title: s.title,
          });
        }
        out.summaries = sumEntries;
        childrenObj.summary = sumTopics;
      }

      if (isRoot && sheet.floatingTopics && sheet.floatingTopics.length > 0) {
        childrenObj.detached = sheet.floatingTopics
          .filter((ft) => Boolean(sheet.topics[ft.topicId]))
          .map((ft) => ({
            ...serializeTopic(ft.topicId, false),
            position: { x: ft.x, y: ft.y },
          }));
      }

      if (Object.keys(childrenObj).length > 0) {
        out.children = childrenObj;
      }

      return out;
    };

    return {
      id: sheet.id,
      class: 'sheet',
      title: sheet.title,
      rootTopic: serializeTopic(sheet.rootTopicId, true),
      relationships: (sheet.relationships ?? []).map((r) => ({
        id: r.id,
        end1Id: r.sourceTopicId,
        end2Id: r.targetTopicId,
        title: r.title,
        ...(r.cp1Offset || r.cp2Offset
          ? {
              controlPoints: {
                ...(r.cp1Offset ? { '0': { x: r.cp1Offset.dx, y: r.cp1Offset.dy } } : {}),
                ...(r.cp2Offset ? { '1': { x: r.cp2Offset.dx, y: r.cp2Offset.dy } } : {}),
              },
            }
          : {}),
      })),
    };
  });

  zip.file('content.json', JSON.stringify(xmindSheets, null, 2));
  zip.file(
    'metadata.json',
    JSON.stringify(
      {
        creator: { name: 'Jotbrink', version: APP_VERSION },
        activeSheetId: workbook.activeSheetId,
      },
      null,
      2
    )
  );
  zip.file('manifest.json', JSON.stringify({ 'file-entries': manifestEntries }, null, 2));

  return zip.generateAsync({ type: 'blob' });
}

export async function downloadWorkbookAsXmind(workbook: Workbook): Promise<void> {
  const blob = await exportWorkbookToXmindBlob(workbook);
  const safeName = workbook.name.replace(/[<>:"/\\|?*]+/g, '_').trim() || 'jotbrink';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.xmind`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function parseXmindRange(range?: string): [number, number] | null {
  if (!range) return null;
  const m = range.match(/\((\d+)\s*,\s*(\d+)\)/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2])];
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function importLegacyContentXml(xml: string, fallbackName: string): Workbook {
  const now = Date.now();
  const sheetId = createSheetId();
  const topics: Record<string, TopicNode> = {};

  // Minimal clean recursive XML scanner for XMind 8 <topic> trees
  const tokenRegex = /<(\/?)(topic|title)\b([^>]*)>|([^<]+)/gi;
  const topicStack: string[] = [];
  let inTitle = false;
  let titleBuf = '';
  let rootId: string | null = null;

  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(xml)) !== null) {
    const [, closing, tagRaw, attrs, text] = match;
    if (text !== undefined) {
      if (inTitle) titleBuf += text;
      continue;
    }
    const tag = tagRaw.toLowerCase();
    const isSelfClosing = attrs.trim().endsWith('/');

    if (tag === 'topic') {
      if (!closing) {
        const id = createTopicId();
        const parentId = topicStack.length > 0 ? topicStack[topicStack.length - 1] : null;
        const hrefMatch = attrs.match(/href="([^"]+)"/i);
        const href = hrefMatch ? decodeXmlEntities(hrefMatch[1]) : undefined;

        const node: TopicNode = {
          id,
          title: '',
          parentId,
          childrenIds: [],
          link:
            href && /^https?:\/\//i.test(href)
              ? {
                  url: href,
                  mediaType: detectPreliminaryMediaType(href),
                  status: 'ready',
                  displayModeOverride: 'inherit',
                }
              : undefined,
        };
        topics[id] = node;
        if (!rootId) {
          rootId = id;
        } else if (parentId && topics[parentId]) {
          const parent = topics[parentId];
          if (parentId === rootId) {
            node.side = parent.childrenIds.length % 2 === 0 ? 'right' : 'left';
          }
          parent.childrenIds.push(id);
        }
        if (!isSelfClosing) topicStack.push(id);
      } else {
        topicStack.pop();
      }
    } else if (tag === 'title') {
      if (!closing && !isSelfClosing) {
        inTitle = true;
        titleBuf = '';
      } else if (closing) {
        inTitle = false;
        const currId = topicStack[topicStack.length - 1];
        if (currId && topics[currId] && !topics[currId].title) {
          topics[currId].title = decodeXmlEntities(titleBuf.trim()) || t('topic.untitled');
        }
      }
    }
  }

  if (!rootId) {
    rootId = createTopicId();
    topics[rootId] = { id: rootId, title: fallbackName, parentId: null, childrenIds: [] };
  }

  return {
    id: createWorkbookId(),
    name: topics[rootId].title || fallbackName,
    schemaVersion: 1,
    createdAt: now,
    updatedAt: now,
    linkSettings: { displayMode: 'inherit', thumbnailSize: 'inherit' },
    activeSheetId: sheetId,
    sheets: [
      {
        id: sheetId,
        title: t('sheet.imported'),
        rootTopicId: rootId,
        topics,
        floatingTopics: [],
        boundaries: [],
        summaries: [],
        relationships: [],
        structure: 'mind-map',
        themeId: 'rainbow-light',
      },
    ],
  };
}

/**
 * 匯入 `.xmind` ZIP 檔案（自動支援 XMind 2020+ `content.json` 與 XMind 8 `content.xml`）。
 */
export async function importXmindArchive(
  data: ArrayBuffer | Uint8Array,
  fallbackName?: string
): Promise<Workbook> {
  const resolvedFallback = fallbackName ?? t('workbook.importedXmind');
  const zip = await JSZip.loadAsync(data);

  // Load any embedded resource images into Data URLs
  const resourceMap = new Map<string, string>();
  const resourceFiles = Object.keys(zip.files).filter(
    (name) => name.startsWith('resources/') && !zip.files[name].dir
  );
  for (const filePath of resourceFiles) {
    const base64 = await zip.files[filePath].async('base64');
    const ext = filePath.split('.').pop()?.toLowerCase() ?? 'png';
    const mime =
      ext === 'jpg' || ext === 'jpeg'
        ? 'image/jpeg'
        : ext === 'webp'
          ? 'image/webp'
          : ext === 'gif'
            ? 'image/gif'
            : 'image/png';
    resourceMap.set(`xap:${filePath}`, `data:${mime};base64,${base64}`);
  }

  const contentJsonFile = zip.file('content.json');
  if (!contentJsonFile) {
    const legacyXmlFile = zip.file('content.xml');
    if (legacyXmlFile) {
      const xml = await legacyXmlFile.async('string');
      return importLegacyContentXml(xml, resolvedFallback);
    }
    throw new Error(t('io.xmindInvalidContent'));
  }

  const rawJson = await contentJsonFile.async('string');
  const rawSheets = JSON.parse(rawJson) as XMindSheetJson[];
  if (!Array.isArray(rawSheets) || rawSheets.length === 0) {
    throw new Error(t('io.xmindNoSheets'));
  }

  const now = Date.now();
  const convertedSheets: Sheet[] = rawSheets.map((xSheet, sheetIdx) => {
    const topics: Record<string, TopicNode> = {};
    const floatingTopics: Array<{ topicId: string; x: number; y: number }> = [];
    const boundaries: BoundaryItem[] = [];
    const summaries: SummaryItem[] = [];
    const oldToNewId = new Map<string, string>();

    const convertTopic = (
      xTopic: XMindTopicJson,
      parentId: string | null,
      depth: number,
      indexInParent: number
    ): string => {
      const id = createTopicId();
      if (xTopic.id) oldToNewId.set(xTopic.id, id);

      const markers: string[] = [];
      let taskStatus: TaskStatus | undefined;
      for (const m of xTopic.markers ?? []) {
        const mapped = xmindMarkerToJotbrink(m.markerId);
        if (mapped.marker && !markers.includes(mapped.marker)) markers.push(mapped.marker);
        if (mapped.taskStatus) taskStatus = mapped.taskStatus;
      }

      const imageSrc = xTopic.image?.src ? resourceMap.get(xTopic.image.src) : undefined;
      const isHttpLink = Boolean(xTopic.href && /^https?:\/\//i.test(xTopic.href));

      const calloutText = xTopic.children?.callout?.[0]?.title;

      const node: TopicNode = {
        id,
        title: xTopic.title ?? '',
        parentId,
        childrenIds: [],
        side: depth === 1 ? (indexInParent % 2 === 0 ? 'right' : 'left') : undefined,
        labels: xTopic.labels && xTopic.labels.length > 0 ? [...xTopic.labels] : undefined,
        markers: markers.length > 0 ? markers : undefined,
        taskStatus,
        note: xTopic.notes?.plain?.content || undefined,
        callout: calloutText ? { text: calloutText } : undefined,
        link: isHttpLink
          ? {
              url: xTopic.href!,
              mediaType: detectPreliminaryMediaType(xTopic.href!),
              fetchedTitle: xTopic.title || undefined,
              thumbnailDataUrl: imageSrc,
              status: 'ready',
              displayModeOverride: 'inherit',
            }
          : undefined,
        image:
          !isHttpLink && imageSrc
            ? {
                dataUrl: imageSrc,
                width: xTopic.image?.width,
                height: xTopic.image?.height,
              }
            : undefined,
      };

      topics[id] = node;

      const attached = xTopic.children?.attached ?? [];
      attached.forEach((child, idx) => {
        const cid = convertTopic(child, id, depth + 1, idx);
        node.childrenIds.push(cid);
      });

      // Import boundaries referencing children range
      for (const b of xTopic.boundaries ?? []) {
        const parsedRange = parseXmindRange(b.range);
        if (parsedRange && node.childrenIds[parsedRange[0]]) {
          boundaries.push({
            id: `bnd_${nanoid(8)}`,
            topicId: node.childrenIds[parsedRange[0]],
            title: b.title,
            dashed: true,
          });
        }
      }

      // Import summaries referencing children range
      const summaryTopicMap = new Map<string, string>();
      for (const st of xTopic.children?.summary ?? []) {
        if (st.id) summaryTopicMap.set(st.id, st.title ?? t('annotation.summary'));
      }
      for (const s of xTopic.summaries ?? []) {
        const parsedRange = parseXmindRange(s.range);
        if (parsedRange && node.childrenIds.length > 0) {
          summaries.push({
            id: `sum_${nanoid(8)}`,
            parentTopicId: id,
            range: parsedRange,
            title: (s.topicId ? summaryTopicMap.get(s.topicId) : undefined) ?? t('annotation.summary'),
          });
        }
      }

      // Detached floating topics on root
      if (depth === 0) {
        for (const det of xTopic.children?.detached ?? []) {
          const detId = convertTopic(det, null, 1, 0);
          floatingTopics.push({
            topicId: detId,
            x: det.position?.x ?? 260,
            y: det.position?.y ?? 200,
          });
        }
      }

      return id;
    };

    const rootTopicId = convertTopic(xSheet.rootTopic, null, 0, 0);

    const relationships: RelationshipItem[] = [];
    for (const r of xSheet.relationships ?? []) {
      const src = oldToNewId.get(r.end1Id);
      const tgt = oldToNewId.get(r.end2Id);
      if (src && tgt && src !== tgt) {
        const cp0 = r.controlPoints?.['0'];
        const cp1 = r.controlPoints?.['1'];
        relationships.push({
          id: `rel_${nanoid(8)}`,
          sourceTopicId: src,
          targetTopicId: tgt,
          title: r.title,
          dashed: true,
          cp1Offset:
            cp0 && Number.isFinite(cp0.x) && Number.isFinite(cp0.y)
              ? { dx: cp0.x, dy: cp0.y }
              : undefined,
          cp2Offset:
            cp1 && Number.isFinite(cp1.x) && Number.isFinite(cp1.y)
              ? { dx: cp1.x, dy: cp1.y }
              : undefined,
        });
      }
    }

    return {
      id: createSheetId(),
      title: xSheet.title || t('sheet.numbered', { index: sheetIdx + 1 }),
      rootTopicId,
      topics,
      floatingTopics,
      boundaries,
      summaries,
      relationships,
      structure: structureFromXmind(xSheet.rootTopic.structureClass),
      themeId: 'rainbow-light',
    };
  });

  const firstRootTitle = convertedSheets[0].topics[convertedSheets[0].rootTopicId]?.title;
  return {
    id: createWorkbookId(),
    name: resolvedFallback || firstRootTitle || t('workbook.importedXmind'),
    schemaVersion: 1,
    createdAt: now,
    updatedAt: now,
    linkSettings: { displayMode: 'inherit', thumbnailSize: 'inherit' },
    activeSheetId: convertedSheets[0].id,
    sheets: convertedSheets,
  };
}
