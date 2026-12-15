import { nanoid } from 'nanoid';
import { getActiveLocale, type ResolvedLocale } from '../i18n/core';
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
  {
    id: 'system-architecture',
    name: '系統架構設計與 RFC',
    category: '技術架構',
    description: '以向右邏輯圖拆解系統背景、元件邊界、技術取捨與上線觀測檢核表，適合工程設計評審。',
    structure: 'logic-right',
    themeId: 'business-light',
    accentColor: '#0284C7',
    build: () =>
      buildWorkbookFromSpec(
        '系統架構設計與 RFC',
        'RFC 設計藍圖',
        'logic-right',
        'business-light',
        {
          title: 'RFC-001：核心服務架構設計',
          note: '作者：\n狀態：Draft / In Review\n目標發佈版本：',
          children: [
            {
              key: 'goals',
              title: '1. 背景與核心目標',
              markers: ['priority-1'],
              children: [
                { title: '解決痛點：降低 P99 延遲並消除單點瓶頸' },
                { title: '非目標（Out of Scope）：本階段不更動舊版計費介面' },
              ],
            },
            {
              key: 'components',
              title: '2. 核心元件與資料流',
              boundaryTitle: '系統邊界',
              boundaryColor: '#0284C7',
              summaryTitle: '無狀態水平擴充核心',
              children: [
                { title: 'Client / Edge Gateway（驗證、限流、快取）', labels: ['API'] },
                { title: 'Core Service + Event Queue（非同步任務解耦）', labels: ['Backend'] },
                { title: 'Primary DB & Read Replica（資料一致性策略）', labels: ['Storage'] },
              ],
            },
            {
              key: 'tradeoffs',
              title: '3. 技術取捨與風險控管',
              markers: ['sym-warn'],
              callout: '設計評審必答項',
              children: [
                { title: '為何選擇最終一致性而非分散式強鎖？' },
                { title: '降級策略與熔斷開關（Feature Flag）' },
              ],
            },
            {
              key: 'rollout',
              title: '4. 上線驗收與可觀測性',
              markers: ['sym-flag'],
              children: [
                { title: '補齊關鍵指標（Latency / Error Rate / Queue Depth）', taskStatus: 'todo', labels: ['SRE'] },
                { title: '完成灰度發佈 5% → 25% → 100% 演練', taskStatus: 'todo', labels: ['Rollout'] },
                { title: '撰寫 Runbook 與一鍵回滾腳本', taskStatus: 'in-progress', labels: ['Docs'] },
              ],
            },
          ],
        },
        [{ fromKey: 'components', toKey: 'tradeoffs', title: '一致性與故障影響評估' }]
      ),
  },
  {
    id: 'weekly-research',
    name: 'AI 與技術研究筆記',
    category: '研究學習',
    description: '集中追蹤前沿論文、模型評測、開源工具連結與實驗構想，搭配智慧卡片與 MCP 助理持續擴充。',
    structure: 'mind-map',
    themeId: 'aurora-dark',
    accentColor: '#A855F7',
    build: () =>
      buildWorkbookFromSpec(
        'AI 與技術研究筆記',
        '每週研究雷達',
        'mind-map',
        'aurora-dark',
        {
          title: 'AI 與前沿技術研究庫',
          children: [
            {
              key: 'papers',
              title: '精選論文與模型動態',
              side: 'right',
              markers: ['sym-star'],
              labels: ['Papers', 'LLM'],
              children: [
                { title: '貼上 arXiv / Hugging Face / X 推文連結自動展開卡片', taskStatus: 'todo' },
                { title: '核心創新點、推論成本與基準跑分摘要' },
              ],
            },
            {
              key: 'tools',
              title: '開源工具與框架評測',
              side: 'right',
              markers: ['sym-idea'],
              labels: ['OSS', 'Benchmark'],
              children: [
                { title: 'MCP 工具鏈與本地 Agent 整合實測', taskStatus: 'in-progress' },
                { title: '效能、記憶體占用與授權條款對照' },
              ],
            },
            {
              key: 'experiments',
              title: '本週 PoC 實驗構想',
              side: 'left',
              markers: ['priority-1'],
              boundaryTitle: '動手驗證',
              boundaryColor: '#A855F7',
              children: [
                { title: '建立 30 分鐘最小可行原型驗證假設', taskStatus: 'todo', labels: ['PoC'] },
                { title: '記錄失敗案例與待解問題清單' },
              ],
            },
            {
              key: 'questions',
              title: '開放問題與下週追蹤',
              side: 'left',
              markers: ['sym-pin'],
              children: [
                { title: '哪些突破可直接落地到目前產品工作流？' },
                { title: '按 Ctrl+Shift+D 用紅圈標出重點，再請 AI 整理成報告' },
              ],
            },
          ],
        },
        [{ fromKey: 'papers', toKey: 'experiments', title: '轉化為本週實作驗證' }]
      ),
  },
];

const JOTBRINK_TEMPLATES_EN: JotbrinkTemplate[] = [
  {
    id: 'media-hub',
    name: 'Media & Link Knowledge Hub',
    category: 'Knowledge',
    description:
      'A Tree Table template built for YouTube videos, X threads, and docs — paste any URL to auto-render rich thumbnail cards.',
    structure: 'tree-table',
    themeId: 'rainbow-light',
    accentColor: '#4F46E5',
    build: () =>
      buildWorkbookFromSpec(
        'Media & Link Knowledge Hub',
        'Media Library',
        'tree-table',
        'rainbow-light',
        {
          title: 'My Video & Web Knowledge Hub',
          children: [
            {
              title: 'Technical Tutorials & Talks',
              labels: ['YouTube', 'Video'],
              children: [
                { title: 'Select me and press Ctrl+V to paste a video link', taskStatus: 'todo' },
                { title: 'Architecture & Design Patterns Playlist', taskStatus: 'in-progress' },
              ],
            },
            {
              title: 'Docs, Repos & Articles',
              labels: ['Docs'],
              children: [
                { title: 'Select me and paste a GitHub repo or blog URL' },
                { title: 'Essential Developer Tools Checklist' },
              ],
            },
            {
              title: 'Design References & Inspiration',
              labels: ['Inspiration'],
              children: [
                { title: 'UI interaction teardowns (try Thumbnail-Only mode)' },
              ],
            },
          ],
        }
      ),
  },
  {
    id: 'project-roadmap',
    name: 'Project Roadmap & Milestones',
    category: 'Project Management',
    description:
      'Includes priority badges, automatic task rollup, visual boundaries, and brace summaries for product delivery.',
    structure: 'mind-map',
    themeId: 'business-light',
    accentColor: '#1D4ED8',
    build: () =>
      buildWorkbookFromSpec(
        'Project Roadmap & Milestones',
        'Roadmap',
        'mind-map',
        'business-light',
        {
          title: 'Q4 Product Launch Plan',
          children: [
            {
              key: 'p1',
              title: 'Phase 1: Discovery & Design',
              side: 'right',
              markers: ['priority-1'],
              boundaryTitle: 'Preparation',
              boundaryColor: '#2563EB',
              summaryTitle: 'Design Freeze Review',
              children: [
                { title: 'User interviews & problem validation', taskStatus: 'done' },
                { title: 'Interactive prototype sign-off', taskStatus: 'done' },
                { title: 'Technical architecture specification', taskStatus: 'in-progress' },
              ],
            },
            {
              key: 'p2',
              title: 'Phase 2: Build & Integration',
              side: 'right',
              markers: ['priority-2'],
              children: [
                { title: 'Core engine implementation', taskStatus: 'in-progress' },
                { title: 'API & storage integration', taskStatus: 'todo' },
              ],
            },
            {
              key: 'risk',
              title: 'Risks & Mitigation',
              side: 'left',
              markers: ['sym-warn'],
              callout: 'Review every Friday standup',
              children: [
                { title: 'Load testing & latency budget', labels: ['Performance'] },
                { title: 'Rollback & failover playbook', labels: ['Ops'] },
              ],
            },
          ],
        },
        [{ fromKey: 'p1', toKey: 'p2', title: 'Kickoff after spec sign-off' }]
      ),
  },
  {
    id: 'swot-analysis',
    name: 'SWOT Strategy Analysis',
    category: 'Strategy',
    description:
      'Map Strengths, Weaknesses, Opportunities, and Threats with grouped boundaries and cross-quadrant links.',
    structure: 'mind-map',
    themeId: 'botanical-light',
    accentColor: '#3D7A62',
    build: () =>
      buildWorkbookFromSpec(
        'SWOT Strategy Analysis',
        'SWOT',
        'mind-map',
        'botanical-light',
        {
          title: 'Product SWOT Analysis',
          children: [
            {
              key: 's',
              title: 'Strengths',
              side: 'right',
              markers: ['sym-star'],
              boundaryTitle: 'Internal Positives',
              boundaryColor: '#059669',
              children: [
                { title: 'Fast local-first canvas with zero cloud lock-in' },
                { title: 'Rich smart link cards & PureRef ink layers' },
              ],
            },
            {
              key: 'o',
              title: 'Opportunities',
              side: 'right',
              markers: ['sym-idea'],
              boundaryTitle: 'External Tailwinds',
              boundaryColor: '#0284C7',
              children: [
                { title: 'Rising demand for AI-native visual thinking & MCP workflows' },
                { title: 'Seamless interoperability with Markdown, OPML & XMind' },
              ],
            },
            {
              key: 'w',
              title: 'Weaknesses',
              side: 'left',
              markers: ['sym-warn'],
              boundaryTitle: 'Internal Gaps',
              boundaryColor: '#D97706',
              children: [
                { title: 'Cloud multi-region sync requires self-hosted bridge setup' },
              ],
            },
            {
              key: 't',
              title: 'Threats',
              side: 'left',
              markers: ['sym-fire'],
              boundaryTitle: 'External Risks',
              boundaryColor: '#E11D48',
              children: [
                { title: 'Incumbent whiteboards bundling proprietary AI assistants' },
              ],
            },
          ],
        },
        [{ fromKey: 's', toKey: 'o', title: 'SO Growth Lever' }]
      ),
  },
  {
    id: 'book-notes',
    name: 'Deep Book Notes',
    category: 'Learning',
    description:
      'Organize a book’s central thesis, key chapters, supporting evidence, and actionable takeaways in a clean Tree Chart.',
    structure: 'tree-chart',
    themeId: 'rainbow-light',
    accentColor: '#7C3AED',
    build: () =>
      buildWorkbookFromSpec(
        'Deep Book Notes',
        'Reading Notes',
        'tree-chart',
        'rainbow-light',
        {
          title: 'Book Title — Reading Notes',
          note: 'Author:\nDate Read:\nOne-line summary:',
          children: [
            {
              title: 'Core Thesis & Problem',
              markers: ['sym-idea'],
              children: [
                { title: 'What core question is the author trying to answer?' },
                { title: 'Key mental models woven throughout the book' },
              ],
            },
            {
              title: 'Chapters & Arguments',
              summaryTitle: 'Three-Pillar Framework',
              children: [
                { title: 'Part 1: Foundational concepts & case studies' },
                { title: 'Part 2: Step-by-step methodology' },
                { title: 'Part 3: Common pitfalls & counterexamples' },
              ],
            },
            {
              title: 'Actionable Takeaways',
              markers: ['sym-flag'],
              children: [
                { title: 'One habit or experiment to try this week', taskStatus: 'todo' },
                { title: 'Related talks & references (paste URLs here)', taskStatus: 'todo' },
              ],
            },
          ],
        }
      ),
  },
  {
    id: 'meeting-minutes',
    name: 'Structured Meeting Notes',
    category: 'Productivity',
    description:
      'Capture agenda topics, key decisions, and owner action items live, then export clean Markdown right after the call.',
    structure: 'tree-chart',
    themeId: 'business-light',
    accentColor: '#0F766E',
    build: () =>
      buildWorkbookFromSpec(
        'Structured Meeting Notes',
        'Meeting Notes',
        'tree-chart',
        'business-light',
        {
          title: 'Weekly Sync — YYYY-MM-DD',
          callout: 'Export to Markdown after the call',
          children: [
            {
              title: 'Meeting Context',
              children: [
                { title: 'Attendees:' },
                { title: 'Primary Goal:' },
              ],
            },
            {
              title: 'Agenda & Discussion',
              children: [
                { title: 'Topic 1: Last week progress recap' },
                { title: 'Topic 2: Blockers & cross-team alignment' },
              ],
            },
            {
              title: 'Decisions & Action Items',
              markers: ['priority-1'],
              children: [
                { title: '@Owner — Deliver item A (Due Fri)', taskStatus: 'todo', labels: ['ThisWeek'] },
                { title: '@Owner — Follow up on item B', taskStatus: 'todo', labels: ['FollowUp'] },
              ],
            },
          ],
        }
      ),
  },
  {
    id: 'decision-matrix',
    name: 'Decision Matrix & Trade-offs',
    category: 'Strategy',
    description:
      'Compare multiple technical or vendor options side by side in a Tree Table to converge on a confident decision.',
    structure: 'tree-table',
    themeId: 'aurora-dark',
    accentColor: '#818CF8',
    build: () =>
      buildWorkbookFromSpec(
        'Decision Matrix & Trade-offs',
        'Comparison',
        'tree-table',
        'aurora-dark',
        {
          title: 'Architecture / Vendor Evaluation',
          children: [
            {
              title: 'Option A (Recommended)',
              markers: ['sym-star'],
              labels: ['HighROI'],
              children: [
                { title: 'Pros', children: [{ title: 'Fastest delivery speed & low maintenance cost' }] },
                { title: 'Risks', children: [{ title: 'Needs an extra cache tier under peak load' }] },
              ],
            },
            {
              title: 'Option B (Enterprise Stack)',
              labels: ['Scalable'],
              children: [
                { title: 'Pros', children: [{ title: 'Mature ecosystem with high long-term ceiling' }] },
                { title: 'Risks', children: [{ title: 'Steeper onboarding curve for the team' }] },
              ],
            },
            {
              title: 'Final Decision & Next Steps',
              markers: ['sym-check'],
              children: [
                { title: 'Ship MVP with Option A behind a clean adapter interface', taskStatus: 'done' },
              ],
            },
          ],
        }
      ),
  },
  {
    id: 'system-architecture',
    name: 'System Architecture & RFC',
    category: 'Engineering',
    description:
      'Break down goals, service boundaries, design trade-offs, and rollout observability in a crisp Right Logic Chart.',
    structure: 'logic-right',
    themeId: 'business-light',
    accentColor: '#0284C7',
    build: () =>
      buildWorkbookFromSpec(
        'System Architecture & RFC',
        'RFC Blueprint',
        'logic-right',
        'business-light',
        {
          title: 'RFC-001: Core Service Architecture',
          note: 'Author:\nStatus: Draft / In Review\nTarget Release:',
          children: [
            {
              key: 'goals',
              title: '1. Context & Goals',
              markers: ['priority-1'],
              children: [
                { title: 'Goal: Cut P99 latency and remove single-node bottlenecks' },
                { title: 'Non-Goal: Legacy billing API stays unchanged in this phase' },
              ],
            },
            {
              key: 'components',
              title: '2. System Components & Data Flow',
              boundaryTitle: 'Service Boundary',
              boundaryColor: '#0284C7',
              summaryTitle: 'Stateless Horizontally Scalable Core',
              children: [
                { title: 'Client / Edge Gateway (Auth, Rate Limit, Cache)', labels: ['API'] },
                { title: 'Core Service + Event Queue (Async Job Decoupling)', labels: ['Backend'] },
                { title: 'Primary DB & Read Replica (Consistency Model)', labels: ['Storage'] },
              ],
            },
            {
              key: 'tradeoffs',
              title: '3. Trade-offs & Failure Modes',
              markers: ['sym-warn'],
              callout: 'Key design review questions',
              children: [
                { title: 'Why eventual consistency over distributed locking?' },
                { title: 'Graceful degradation & kill-switch feature flags' },
              ],
            },
            {
              key: 'rollout',
              title: '4. Rollout & Observability',
              markers: ['sym-flag'],
              children: [
                { title: 'Add SLO dashboards (Latency / Error Rate / Queue Depth)', taskStatus: 'todo', labels: ['SRE'] },
                { title: 'Canary rollout 5% → 25% → 100%', taskStatus: 'todo', labels: ['Rollout'] },
                { title: 'Write incident runbook & one-click rollback script', taskStatus: 'in-progress', labels: ['Docs'] },
              ],
            },
          ],
        },
        [{ fromKey: 'components', toKey: 'tradeoffs', title: 'Consistency & failure impact' }]
      ),
  },
  {
    id: 'weekly-research',
    name: 'AI & Tech Research Hub',
    category: 'Research',
    description:
      'Track papers, model benchmarks, open-source tools, and weekend PoCs — ideal with smart link cards and MCP agents.',
    structure: 'mind-map',
    themeId: 'aurora-dark',
    accentColor: '#A855F7',
    build: () =>
      buildWorkbookFromSpec(
        'AI & Tech Research Hub',
        'Research Radar',
        'mind-map',
        'aurora-dark',
        {
          title: 'AI & Engineering Research Hub',
          children: [
            {
              key: 'papers',
              title: 'Papers & Frontier Models',
              side: 'right',
              markers: ['sym-star'],
              labels: ['Papers', 'LLM'],
              children: [
                { title: 'Paste arXiv, Hugging Face, or X threads for rich link cards', taskStatus: 'todo' },
                { title: 'Core insight, inference cost, and benchmark notes' },
              ],
            },
            {
              key: 'tools',
              title: 'Open-Source Tools & Benchmarks',
              side: 'right',
              markers: ['sym-idea'],
              labels: ['OSS', 'Benchmark'],
              children: [
                { title: 'MCP toolchains & local agent workflow evaluation', taskStatus: 'in-progress' },
                { title: 'Throughput, memory footprint & license comparison' },
              ],
            },
            {
              key: 'experiments',
              title: 'Weekly PoC Experiments',
              side: 'left',
              markers: ['priority-1'],
              boundaryTitle: 'Hands-On',
              boundaryColor: '#A855F7',
              children: [
                { title: 'Build a 30-minute spike to test the hypothesis', taskStatus: 'todo', labels: ['PoC'] },
                { title: 'Log failure modes and open engineering questions' },
              ],
            },
            {
              key: 'questions',
              title: 'Open Questions & Next Steps',
              side: 'left',
              markers: ['sym-pin'],
              children: [
                { title: 'Which ideas can ship in our current workflow right away?' },
                { title: 'Press Ctrl+Shift+D to circle priorities, then let AI synthesize' },
              ],
            },
          ],
        },
        [{ fromKey: 'papers', toKey: 'experiments', title: 'Turn insight into PoC' }]
      ),
  },
];

export const JOTBRINK_TEMPLATES_ZH_CN: JotbrinkTemplate[] = [
  {
    id: 'media-hub',
    name: '视频灵感与知识库',
    category: '知识整理',
    description:
      '专为收藏 YouTube、Bilibili 视频与网页文章设计的树状表格模板，直接粘贴链接即可自动呈现缩略图与标题。',
    structure: 'tree-table',
    themeId: 'rainbow-light',
    accentColor: '#4F46E5',
    build: () =>
      buildWorkbookFromSpec(
        '视频灵感与知识库',
        '视频整理表',
        'tree-table',
        'rainbow-light',
        {
          title: '我的视频与网页知识库',
          children: [
            {
              title: '技术教学视频',
              labels: ['YouTube', 'Bilibili'],
              children: [
                { title: '选中我并按 Ctrl+V 粘贴教学视频链接', taskStatus: 'todo' },
                { title: '架构与设计模式精选', taskStatus: 'in-progress' },
              ],
            },
            {
              title: '工具与官方文档',
              labels: ['文档'],
              children: [
                { title: '选中我并按 Ctrl+V 粘贴技术文章或 GitHub 链接' },
                { title: '常用效率工具清单' },
              ],
            },
            {
              title: '设计灵感与案例',
              labels: ['灵感'],
              children: [
                { title: '界面交互参考（可单独切换为仅缩略图模式）' },
              ],
            },
          ],
        }
      ),
  },
  {
    id: 'project-roadmap',
    name: '项目规划与里程碑',
    category: '项目管理',
    description:
      '内置优先级标记、任务完成率自动汇总、外框分组与阶段概要，适合产品研发与团队协作。',
    structure: 'mind-map',
    themeId: 'business-light',
    accentColor: '#1D4ED8',
    build: () =>
      buildWorkbookFromSpec(
        '项目规划与里程碑',
        '项目路线图',
        'mind-map',
        'business-light',
        {
          title: 'Q4 产品上线计划',
          children: [
            {
              key: 'p1',
              title: 'Phase 1：需求与设计',
              side: 'right',
              markers: ['priority-1'],
              boundaryTitle: '前期筹备',
              boundaryColor: '#2563EB',
              summaryTitle: '设计冻结评审',
              children: [
                { title: '用户访谈与痛点确认', taskStatus: 'done' },
                { title: '高保真原型与交互确认', taskStatus: 'done' },
                { title: '技术架构规格文档', taskStatus: 'in-progress' },
              ],
            },
            {
              key: 'p2',
              title: 'Phase 2：开发与联调',
              side: 'right',
              markers: ['priority-2'],
              children: [
                { title: '核心引擎实现', taskStatus: 'in-progress' },
                { title: 'API 与数据库对接', taskStatus: 'todo' },
              ],
            },
            {
              key: 'risk',
              title: '风险与应对',
              side: 'left',
              markers: ['sym-warn'],
              callout: '每周五例会复盘',
              children: [
                { title: '性能瓶颈压测计划', labels: ['性能'] },
                { title: '容灾与回滚方案', labels: ['运维'] },
              ],
            },
          ],
        },
        [{ fromKey: 'p1', toKey: 'p2', title: '交付规格后启动' }]
      ),
  },
  {
    id: 'swot-analysis',
    name: 'SWOT 战略分析',
    category: '战略决策',
    description:
      '通过优势、劣势、机会、威胁四象限外框与跨象限关联线，快速理清竞争策略。',
    structure: 'mind-map',
    themeId: 'botanical-light',
    accentColor: '#3D7A62',
    build: () =>
      buildWorkbookFromSpec(
        'SWOT 战略分析',
        'SWOT',
        'mind-map',
        'botanical-light',
        {
          title: '产品 SWOT 分析',
          children: [
            {
              key: 's',
              title: 'S 优势 (Strengths)',
              side: 'right',
              markers: ['sym-star'],
              boundaryTitle: '内部优势',
              boundaryColor: '#059669',
              children: [
                { title: '核心体验流畅、本地离线优先' },
                { title: '智能链接自动卡片具备差异化亮点' },
              ],
            },
            {
              key: 'o',
              title: 'O 机会 (Opportunities)',
              side: 'right',
              markers: ['sym-idea'],
              boundaryTitle: '外部机会',
              boundaryColor: '#0284C7',
              children: [
                { title: '个人知识管理与视频资料整理需求增长' },
                { title: '与 Markdown / XMind 生态无缝互通' },
              ],
            },
            {
              key: 'w',
              title: 'W 劣势 (Weaknesses)',
              side: 'left',
              markers: ['sym-warn'],
              boundaryTitle: '内部短板',
              boundaryColor: '#D97706',
              children: [
                { title: '初期暂未提供云端多人实时协作' },
              ],
            },
            {
              key: 't',
              title: 'T 威胁 (Threats)',
              side: 'left',
              markers: ['sym-fire'],
              boundaryTitle: '外部威胁',
              boundaryColor: '#E11D48',
              children: [
                { title: '大型商业软件深度整合 AI 功能竞争' },
              ],
            },
          ],
        },
        [{ fromKey: 's', toKey: 'o', title: 'SO 增长策略' }]
      ),
  },
  {
    id: 'book-notes',
    name: '深度读书笔记',
    category: '个人学习',
    description:
      '树状图结构整理书籍核心主张、章节精华、延伸链接与行动清单，清晰易回顾。',
    structure: 'tree-chart',
    themeId: 'rainbow-light',
    accentColor: '#7C3AED',
    build: () =>
      buildWorkbookFromSpec(
        '深度读书笔记',
        '读书笔记',
        'tree-chart',
        'rainbow-light',
        {
          title: '《书名》深度阅读笔记',
          note: '作者：\n阅读日期：\n一句话推荐：',
          children: [
            {
              title: '核心问题与主张',
              markers: ['sym-idea'],
              children: [
                { title: '作者想解决的核心问题是什么？' },
                { title: '贯穿全书的关键观点' },
              ],
            },
            {
              title: '章节架构与论据',
              summaryTitle: '三大支柱模型',
              children: [
                { title: 'Part 1：关键概念与案例' },
                { title: 'Part 2：方法论与步骤拆解' },
                { title: 'Part 3：常见误区与反例' },
              ],
            },
            {
              title: '实践行动清单',
              markers: ['sym-flag'],
              children: [
                { title: '本周立刻尝试的一件事', taskStatus: 'todo' },
                { title: '延伸阅读与相关视频（可粘贴链接）', taskStatus: 'todo' },
              ],
            },
          ],
        }
      ),
  },
  {
    id: 'meeting-minutes',
    name: '高效会议纪要',
    category: '日常办公',
    description:
      '实时记录议程讨论、决议结论与负责人待办跟踪，会后一键导出 Markdown 分享给团队。',
    structure: 'tree-chart',
    themeId: 'business-light',
    accentColor: '#0F766E',
    build: () =>
      buildWorkbookFromSpec(
        '高效会议纪要',
        '会议纪要',
        'tree-chart',
        'business-light',
        {
          title: '周例会纪要 — YYYY/MM/DD',
          callout: '会后导出 Markdown 同步给团队',
          children: [
            {
              title: '会议基本信息',
              children: [
                { title: '参会人员：' },
                { title: '本次目标：' },
              ],
            },
            {
              title: '议程与讨论重点',
              children: [
                { title: '议题 1：上周进度复盘' },
                { title: '议题 2：本周阻塞点协调' },
              ],
            },
            {
              title: '决议与 Action Items',
              markers: ['priority-1'],
              children: [
                { title: '@负责人 — 完成事项 A（截止日期）', taskStatus: 'todo', labels: ['本周'] },
                { title: '@负责人 — 跟进事项 B', taskStatus: 'todo', labels: ['跟进'] },
              ],
            },
          ],
        }
      ),
  },
  {
    id: 'decision-matrix',
    name: '方案评估与决策表',
    category: '战略决策',
    description:
      '利用树状表格并列对比多个候选方案的优缺点、成本与风险，快速收敛最优选择。',
    structure: 'tree-table',
    themeId: 'aurora-dark',
    accentColor: '#818CF8',
    build: () =>
      buildWorkbookFromSpec(
        '方案评估与决策表',
        '方案对比',
        'tree-table',
        'aurora-dark',
        {
          title: '技术选型／采购方案评估',
          children: [
            {
              title: '方案 A（推荐候选）',
              markers: ['sym-star'],
              labels: ['高性价比'],
              children: [
                { title: '优势', children: [{ title: '开发速度最快、维护成本低' }] },
                { title: '风险', children: [{ title: '高并发场景下需额外缓存层' }] },
              ],
            },
            {
              title: '方案 B（企业级方案）',
              labels: ['高扩展'],
              children: [
                { title: '优势', children: [{ title: '生态完善、长期扩展上限高' }] },
                { title: '风险', children: [{ title: '初期接入学习曲线较陡' }] },
              ],
            },
            {
              title: '最终决策与下一步',
              markers: ['sym-check'],
              children: [
                { title: '先以方案 A 验证 MVP，预留平滑迁移接口', taskStatus: 'done' },
              ],
            },
          ],
        }
      ),
  },
  {
    id: 'system-architecture',
    name: '系统架构设计与 RFC',
    category: '技术架构',
    description:
      '以向右逻辑图拆解系统背景、组件边界、技术取舍与上线可观测性检查清单，适合工程设计评审。',
    structure: 'logic-right',
    themeId: 'business-light',
    accentColor: '#0284C7',
    build: () =>
      buildWorkbookFromSpec(
        '系统架构设计与 RFC',
        'RFC 设计蓝图',
        'logic-right',
        'business-light',
        {
          title: 'RFC-001：核心服务架构设计',
          note: '作者：\n状态：Draft / In Review\n目标发布版本：',
          children: [
            {
              key: 'goals',
              title: '1. 背景与核心目标',
              markers: ['priority-1'],
              children: [
                { title: '解决痛点：降低 P99 延迟并消除单点瓶颈' },
                { title: '非目标（Out of Scope）：本阶段不变动旧版计费接口' },
              ],
            },
            {
              key: 'components',
              title: '2. 核心组件与数据流',
              boundaryTitle: '系统边界',
              boundaryColor: '#0284C7',
              summaryTitle: '无状态水平扩展核心',
              children: [
                { title: 'Client / Edge Gateway（鉴权、限流、缓存）', labels: ['API'] },
                { title: 'Core Service + Event Queue（异步任务解耦）', labels: ['Backend'] },
                { title: 'Primary DB & Read Replica（数据一致性策略）', labels: ['Storage'] },
              ],
            },
            {
              key: 'tradeoffs',
              title: '3. 技术取舍与风险管控',
              markers: ['sym-warn'],
              callout: '设计评审必答项',
              children: [
                { title: '为何选择最终一致性而非分布式强锁？' },
                { title: '降级策略与熔断开关（Feature Flag）' },
              ],
            },
            {
              key: 'rollout',
              title: '4. 上线验收与可观测性',
              markers: ['sym-flag'],
              children: [
                { title: '补齐核心指标监控（Latency / Error Rate / Queue Depth）', taskStatus: 'todo', labels: ['SRE'] },
                { title: '完成灰度发布 5% → 25% → 100% 演练', taskStatus: 'todo', labels: ['Rollout'] },
                { title: '编写 Runbook 与一键回滚脚本', taskStatus: 'in-progress', labels: ['Docs'] },
              ],
            },
          ],
        },
        [{ fromKey: 'components', toKey: 'tradeoffs', title: '一致性与故障影响评估' }]
      ),
  },
  {
    id: 'weekly-research',
    name: 'AI 与技术研究笔记',
    category: '研究学习',
    description:
      '集中追踪前沿论文、模型评测、开源工具链接与实验构想，搭配智能卡片与 MCP 助手持续扩展。',
    structure: 'mind-map',
    themeId: 'aurora-dark',
    accentColor: '#A855F7',
    build: () =>
      buildWorkbookFromSpec(
        'AI 与技术研究笔记',
        '每周研究雷达',
        'mind-map',
        'aurora-dark',
        {
          title: 'AI 与前沿技术研究库',
          children: [
            {
              key: 'papers',
              title: '精选论文与模型动态',
              side: 'right',
              markers: ['sym-star'],
              labels: ['Papers', 'LLM'],
              children: [
                { title: '粘贴 arXiv / Hugging Face / X 推文链接自动展开卡片', taskStatus: 'todo' },
                { title: '核心创新点、推理成本与基准跑分摘要' },
              ],
            },
            {
              key: 'tools',
              title: '开源工具与框架评测',
              side: 'right',
              markers: ['sym-idea'],
              labels: ['OSS', 'Benchmark'],
              children: [
                { title: 'MCP 工具链与本地 Agent 集成实测', taskStatus: 'in-progress' },
                { title: '性能、内存占用与开源协议对比' },
              ],
            },
            {
              key: 'experiments',
              title: '本周 PoC 实验构想',
              side: 'left',
              markers: ['priority-1'],
              boundaryTitle: '动手验证',
              boundaryColor: '#A855F7',
              children: [
                { title: '搭建 30 分钟最小可行原型验证假设', taskStatus: 'todo', labels: ['PoC'] },
                { title: '记录失败案例与待解问题清单' },
              ],
            },
            {
              key: 'questions',
              title: '开放问题与下周跟进',
              side: 'left',
              markers: ['sym-pin'],
              children: [
                { title: '哪些突破可以直接落地到当前产品工作流？' },
                { title: '按 Ctrl+Shift+D 用红圈标出重点，再让 AI 整理成报告' },
              ],
            },
          ],
        },
        [{ fromKey: 'papers', toKey: 'experiments', title: '转化为本周实作验证' }]
      ),
  },
];

export function getJotbrinkTemplates(
  locale: ResolvedLocale = getActiveLocale()
): JotbrinkTemplate[] {
  if (locale === 'zh-TW') return JOTBRINK_TEMPLATES;
  if (locale === 'zh-CN') return JOTBRINK_TEMPLATES_ZH_CN;
  return JOTBRINK_TEMPLATES_EN;
}

export function getJotbrinkTemplateById(
  templateId: string,
  locale: ResolvedLocale = getActiveLocale()
): JotbrinkTemplate | undefined {
  return getJotbrinkTemplates(locale).find((tpl) => tpl.id === templateId);
}
