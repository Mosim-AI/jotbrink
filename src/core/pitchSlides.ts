import { getActiveLocale, type ResolvedLocale } from '../i18n/core';
import { t } from '../i18n/messages';
import { computeDescendantTaskRollup, type TaskRollup } from './markers';
import type { LinkAttachment, Sheet, TaskStatus, TopicImageAttachment } from './types';

export interface PitchChildCard {
  id: string;
  title: string;
  note?: string;
  markers?: string[];
  labels?: string[];
  taskStatus?: TaskStatus;
  link?: LinkAttachment;
  image?: TopicImageAttachment;
  childCount: number;
  subItems: string[];
}

export interface PitchSlide {
  id: string;
  kind: 'cover' | 'overview' | 'branch';
  topicId: string;
  title: string;
  subtitle?: string;
  breadcrumbs: string[];
  branchColorIndex: number;
  note?: string;
  markers?: string[];
  labels?: string[];
  link?: LinkAttachment;
  image?: TopicImageAttachment;
  taskRollup: TaskRollup | null;
  items: PitchChildCard[];
}

/**
 * 依階層自動將心智圖／樹狀圖／樹狀表格轉為流暢的演說簡報投影片（Pitch Mode）。
 */
export function buildPitchSlides(
  sheet: Sheet,
  locale: ResolvedLocale = getActiveLocale()
): PitchSlide[] {
  const root = sheet.topics[sheet.rootTopicId];
  if (!root) return [];

  const blankTopicTitle = t('topic.blank', undefined, locale);
  const topicFallback = t('pitch.topicFallback', undefined, locale);
  const slides: PitchSlide[] = [];
  const mainIds = root.childrenIds.filter((id) => Boolean(sheet.topics[id]));
  const rootRollup = computeDescendantTaskRollup(sheet, root.id);

  // 1. Cover Slide
  slides.push({
    id: `slide-cover-${root.id}`,
    kind: 'cover',
    topicId: root.id,
    title: root.title || t('pitch.untitledDeck', undefined, locale),
    subtitle:
      root.note?.trim() ||
      t(
        'pitch.coverStats',
        { topics: Object.keys(sheet.topics).length, branches: mainIds.length },
        locale
      ),
    breadcrumbs: [],
    branchColorIndex: -1,
    markers: root.markers,
    labels: root.labels,
    link: root.link,
    image: root.image,
    taskRollup: rootRollup,
    items: mainIds.map((id) => {
      const node = sheet.topics[id];
      return {
        id: node.id,
        title: node.title || blankTopicTitle,
        note: node.note,
        markers: node.markers,
        labels: node.labels,
        taskStatus: node.taskStatus,
        link: node.link,
        image: node.image,
        childCount: node.childrenIds.length,
        subItems: node.childrenIds
          .map((cid) => sheet.topics[cid]?.title)
          .filter((item): item is string => Boolean(item))
          .slice(0, 3),
      };
    }),
  });

  // 2. Overview Agenda Slide (when there are 2+ main branches)
  if (mainIds.length >= 2) {
    slides.push({
      id: `slide-overview-${root.id}`,
      kind: 'overview',
      topicId: root.id,
      title: t('pitch.overviewTitle', undefined, locale),
      subtitle: root.title,
      breadcrumbs: [root.title || topicFallback],
      branchColorIndex: -1,
      taskRollup: rootRollup,
      items: mainIds.map((id) => {
        const node = sheet.topics[id];
        return {
          id: node.id,
          title: node.title || blankTopicTitle,
          note: node.note,
          markers: node.markers,
          labels: node.labels,
          taskStatus: node.taskStatus,
          link: node.link,
          image: node.image,
          childCount: node.childrenIds.length,
          subItems: node.childrenIds
            .map((cid) => sheet.topics[cid]?.title)
            .filter((item): item is string => Boolean(item))
            .slice(0, 4),
        };
      }),
    });
  }

  // 3. Branch Spotlight Slides (DFS)
  const visitBranch = (
    topicId: string,
    breadcrumbs: string[],
    branchColorIndex: number,
    depth: number
  ) => {
    const node = sheet.topics[topicId];
    if (!node) return;
    const validChildren = node.childrenIds.filter((cid) => Boolean(sheet.topics[cid]));

    // Generate a slide for every depth-1 main branch, or any deeper branch that has children
    if (depth === 1 || validChildren.length > 0) {
      slides.push({
        id: `slide-branch-${node.id}`,
        kind: 'branch',
        topicId: node.id,
        title: node.title || blankTopicTitle,
        breadcrumbs,
        branchColorIndex,
        note: node.note,
        markers: node.markers,
        labels: node.labels,
        link: node.link,
        image: node.image,
        taskRollup: computeDescendantTaskRollup(sheet, node.id),
        items: validChildren.map((cid) => {
          const child = sheet.topics[cid];
          return {
            id: child.id,
            title: child.title || blankTopicTitle,
            note: child.note,
            markers: child.markers,
            labels: child.labels,
            taskStatus: child.taskStatus,
            link: child.link,
            image: child.image,
            childCount: child.childrenIds.length,
            subItems: child.childrenIds
              .map((gcid) => sheet.topics[gcid]?.title)
              .filter((item): item is string => Boolean(item))
              .slice(0, 4),
          };
        }),
      });
    }

    const nextCrumbs = [...breadcrumbs, node.title || blankTopicTitle];
    for (const cid of validChildren) {
      const child = sheet.topics[cid];
      if (child && child.childrenIds.length > 0) {
        visitBranch(cid, nextCrumbs, branchColorIndex, depth + 1);
      }
    }
  };

  mainIds.forEach((id, idx) => {
    visitBranch(id, [root.title || topicFallback], idx, 1);
  });

  return slides;
}
