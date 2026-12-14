import { nanoid } from 'nanoid';
import { createSheetId, createTopicId, createWorkbookId } from './treeOps';
import type {
  BoundaryItem,
  RelationshipItem,
  StructureType,
  SummaryItem,
  TopicNode,
  Workbook,
} from './types';

export interface JotbrinkTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  structure: StructureType;
  themeId: string;
  accentColor: string;
  build: () => Workbook;
}

interface TemplateNodeSpec {
  key?: string;
  title: string;
  side?: 'left' | 'right';
  markers?: string[];
  taskStatus?: 'todo' | 'in-progress' | 'done';
  labels?: string[];
  note?: string;
  callout?: string;
  boundaryTitle?: string;
  boundaryColor?: string;
  summaryTitle?: string;
  children?: TemplateNodeSpec[];
}

function buildWorkbookFromSpec(
  name: string,
  sheetTitle: string,
  structure: StructureType,
  themeId: string,
  rootSpec: TemplateNodeSpec,
  relations: Array<{ fromKey: string; toKey: string; title: string }> = []
): Workbook {
  const now = Date.now();
  const sheetId = createSheetId();
  const topics: Record<string, TopicNode> = {};
  const keyToId = new Map<string, string>();
  const boundaries: BoundaryItem[] = [];
  const summaries: SummaryItem[] = [];

  const createNode = (spec: TemplateNodeSpec, parentId: string | null): string => {
    const id = createTopicId();
    if (spec.key) keyToId.set(spec.key, id);

    const childrenIds: string[] = [];
    topics[id] = {
      id,
      title: spec.title,
      parentId,
      childrenIds,
      side: spec.side,
      markers: spec.markers,
      taskStatus: spec.taskStatus,
      labels: spec.labels,
      note: spec.note,
      callout: spec.callout ? { text: spec.callout } : undefined,
    };

    for (const childSpec of spec.children ?? []) {
      const cid = createNode(childSpec, id);
      childrenIds.push(cid);
    }

    if (spec.boundaryTitle) {
      boundaries.push({
        id: `bnd_${nanoid(8)}`,
        topicId: id,
        title: spec.boundaryTitle,
        strokeColor: spec.boundaryColor,
        dashed: true,
      });
    }

    if (spec.summaryTitle && childrenIds.length > 0) {
      summaries.push({
        id: `sum_${nanoid(8)}`,
        parentTopicId: id,
        range: [0, childrenIds.length - 1],
        title: spec.summaryTitle,
      });
    }

    return id;
  };

  const rootTopicId = createNode(rootSpec, null);

  const relationships: RelationshipItem[] = [];
  for (const rel of relations) {
    const src = keyToId.get(rel.fromKey);
    const tgt = keyToId.get(rel.toKey);
    if (src && tgt) {
      relationships.push({
        id: `rel_${nanoid(8)}`,
        sourceTopicId: src,
        targetTopicId: tgt,
        title: rel.title,
        dashed: true,
      });
    }
  }

  return {
    id: createWorkbookId(),
    name,
    schemaVersion: 1,
    createdAt: now,
    updatedAt: now,
    linkSettings: {
      displayMode: 'inherit',
      thumbnailSize: 'inherit',
    },
    activeSheetId: sheetId,
    sheets: [
      {
        id: sheetId,
        title: sheetTitle,
        rootTopicId,
        topics,
        floatingTopics: [],
        boundaries,
        summaries,
        relationships,
        structure,
        themeId,
      },
    ],
  };
}

export const JOTBRINK_TEMPLATES: JotbrinkTemplate[] = [
  {
    id: 'media-hub',
    name: '影音靈感與知識庫',
    category: '知識整理',
    description: '專為收藏 YouTube、Bilibili 影片與網頁文章設計的樹狀表格範本，直接貼上網址即自動呈現縮圖與標題。',
    structure: 'tree-table',
    themeId: 'rainbow-light',
    accentColor: '#4F46E5',
    build: () =>
      buildWorkbookFromSpec(
        '影音靈感與知識庫',
        '影音整理表',
        'tree-table',
        'rainbow-light',
        {
          title: '我的影音與網頁知識庫',
          children: [
            {
              title: '技術教學影片',
              labels: ['YouTube', 'Bilibili'],
              children: [
                { title: '選取我並按 Ctrl+V 貼上教學影片連結', taskStatus: 'todo' },
                { title: '架構與設計模式精選', taskStatus: 'in-progress' },
              ],
            },
            {
              title: '工具與官方文件',
              labels: ['文件'],
              children: [
                { title: '選取我並按 Ctrl+V 貼上技術文章或 GitHub 網址' },
                { title: '常用效率工具清單' },
              ],
            },
            {
              title: '設計靈感與案例',
              labels: ['靈感'],
              children: [
                { title: '介面互動參考（可單獨切換為僅縮圖模式）' },
              ],
            },
          ],
        }
      ),
  },
  {
    id: 'project-roadmap',
    name: '專案規劃與里程碑',
    category: '專案管理',
    description: '內建優先級標記、任務完成率自動彙總、外框分組與階段概要，適合產品開發與團隊協作。',
    structure: 'mind-map',
    themeId: 'business-light',
    accentColor: '#1D4ED8',
    build: () =>
      buildWorkbookFromSpec(
        '專案規劃與里程碑',
        '專案藍圖',
        'mind-map',
        'business-light',
        {
          title: 'Q4 產品上線計畫',
          children: [
            {
              key: 'p1',
              title: 'Phase 1：需求與設計',
              side: 'right',
              markers: ['priority-1'],
              boundaryTitle: '前期籌備',
              boundaryColor: '#2563EB',
              summaryTitle: '設計凍結評審',
              children: [
                { title: '使用者訪談與痛點確認', taskStatus: 'done' },
                { title: '高保真原型與互動確認', taskStatus: 'done' },
                { title: '技術架構規格書', taskStatus: 'in-progress' },
              ],
            },
            {
              key: 'p2',
              title: 'Phase 2：開發與整合',
              side: 'right',
              markers: ['priority-2'],
              children: [
                { title: '核心引擎實作', taskStatus: 'in-progress' },
                { title: 'API 與資料庫串接', taskStatus: 'todo' },
              ],
            },
            {
              key: 'risk',
              title: '風險與應對',
              side: 'left',
              markers: ['sym-warn'],
              callout: '每週五例會檢核',
              children: [
                { title: '效能瓶頸壓測計畫', labels: ['效能'] },
                { title: '備援回滾方案', labels: ['維運'] },
              ],
            },
          ],
        },
        [{ fromKey: 'p1', toKey: 'p2', title: '交付規格後啟動' }]
      ),
  },
  {
    id: 'swot-analysis',
    name: 'SWOT 策略分析',
    category: '策略決策',
    description: '透過優勢、劣勢、機會、威脅四象限外框與跨象限關聯線，快速釐清競爭策略。',
    structure: 'mind-map',
    themeId: 'botanical-light',
    accentColor: '#3D7A62',
    build: () =>
      buildWorkbookFromSpec(
        'SWOT 策略分析',
        'SWOT',
        'mind-map',
        'botanical-light',
        {
          title: '產品 SWOT 分析',
          children: [
            {
              key: 's',
              title: 'S 優勢 (Strengths)',
              side: 'right',
              markers: ['sym-star'],
              boundaryTitle: '內部正向',
              boundaryColor: '#059669',
              children: [
                { title: '核心體驗流暢、離線本地優先' },
                { title: '智慧連結自動卡片具差異化亮點' },
              ],
            },
            {
              key: 'o',
              title: 'O 機會 (Opportunities)',
              side: 'right',
              markers: ['sym-idea'],
              boundaryTitle: '外部機會',
              boundaryColor: '#0284C7',
              children: [
                { title: '個人知識管理與影音整理需求成長' },
                { title: '與 Markdown / XMind 生態互通' },
              ],
            },
            {
              key: 'w',
              title: 'W 劣勢 (Weaknesses)',
              side: 'left',
              markers: ['sym-warn'],
              boundaryTitle: '內部待加強',
              boundaryColor: '#D97706',
              children: [
                { title: '初期尚未提供雲端即時多人協作' },
              ],
            },
            {
              key: 't',
              title: 'T 威脅 (Threats)',
              side: 'left',
              markers: ['sym-fire'],
              boundaryTitle: '外部威脅',
              boundaryColor: '#E11D48',
              children: [
                { title: '大型商業軟體整合 AI 功能競爭' },
              ],
            },
          ],
        },
        [{ fromKey: 's', toKey: 'o', title: 'SO 成長策略' }]
      ),
  },
  {
    id: 'book-notes',
    name: '深度讀書筆記',
    category: '個人學習',
    description: '樹狀圖結構整理書籍核心主張、章節精華、延伸連結與行動清單，清楚易回顧。',
    structure: 'tree-chart',
    themeId: 'rainbow-light',
    accentColor: '#7C3AED',
    build: () =>
      buildWorkbookFromSpec(
        '深度讀書筆記',
        '讀書筆記',
        'tree-chart',
        'rainbow-light',
        {
          title: '《書名》深度閱讀筆記',
          note: '作者：\n閱讀日期：\n一句話推薦：',
          children: [
            {
              title: '核心問題與主張',
              markers: ['sym-idea'],
              children: [
                { title: '作者想解決的核心問題是什麼？' },
                { title: '貫穿全書的關鍵觀點' },
              ],
            },
            {
              title: '章節架構與論據',
              summaryTitle: '三大支柱模型',
              children: [
                { title: 'Part 1：關鍵概念與案例' },
                { title: 'Part 2：方法論與步驟拆解' },
                { title: 'Part 3：常見誤區與反例' },
              ],
            },
            {
              title: '實踐行動清單',
              markers: ['sym-flag'],
              children: [
                { title: '本週立刻嘗試的一件事', taskStatus: 'todo' },
                { title: '延伸閱讀與相關影片（可貼連結）', taskStatus: 'todo' },
              ],
            },
          ],
        }
      ),
  },
  {
    id: 'meeting-minutes',
    name: '高效會議紀錄',
    category: '日常辦公',
    description: '即時記錄議程討論、決議結論與負責人待辦追蹤，會後一鍵匯出 Markdown 分享。',
    structure: 'tree-chart',
    themeId: 'business-light',
    accentColor: '#0F766E',
    build: () =>
      buildWorkbookFromSpec(
        '高效會議紀錄',
        '會議紀錄',
        'tree-chart',
        'business-light',
        {
          title: '週例會紀錄 — YYYY/MM/DD',
          callout: '會後匯出 Markdown 寄給團隊',
          children: [
            {
              title: '會議基本資訊',
              children: [
                { title: '與會人員：' },
                { title: '本次目標：' },
              ],
            },
            {
              title: '議程與討論重點',
              children: [
                { title: '議題 1：上週進度回顧' },
                { title: '議題 2：本週阻塞點協調' },
              ],
            },
            {
              title: '決議與 Action Items',
              markers: ['priority-1'],
              children: [
                { title: '@負責人 — 完成項目 A（截止日）', taskStatus: 'todo', labels: ['本週'] },
                { title: '@負責人 — 追蹤項目 B', taskStatus: 'todo', labels: ['追蹤'] },
              ],
            },
          ],
        }
      ),
  },
  {
    id: 'decision-matrix',
    name: '方案評估與決策表',
    category: '策略決策',
    description: '利用樹狀表格並列比較多個候選方案的優缺點、成本與風險，快速收斂最佳選擇。',
    structure: 'tree-table',
    themeId: 'aurora-dark',
    accentColor: '#818CF8',
    build: () =>
      buildWorkbookFromSpec(
        '方案評估與決策表',
        '方案比較',
        'tree-table',
        'aurora-dark',
        {
          title: '技術選型／採購方案評估',
          children: [
            {
              title: '方案 A（推薦候選）',
              markers: ['sym-star'],
              labels: ['高性價比'],
              children: [
                { title: '優勢', children: [{ title: '開發速度最快、維護成本低' }] },
                { title: '風險', children: [{ title: '高流量時需額外快取層' }] },
              ],
            },
            {
              title: '方案 B（企業級方案）',
              labels: ['高擴充'],
              children: [
                { title: '優勢', children: [{ title: '生態完整、長期上限高' }] },
                { title: '風險', children: [{ title: '初期導入學習曲線較高' }] },
              ],
            },
            {
              title: '最終決策與下一步',
              markers: ['sym-check'],
              children: [
                { title: '先以方案 A 驗證 MVP，保留平滑遷移介面', taskStatus: 'done' },
              ],
            },
          ],
        }
      ),
  },
];
