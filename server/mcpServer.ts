import fsSync from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

declare const __MCP_APP_VERSION__: string | undefined;
declare const __MCP_BUILD_ID__: string | undefined;

function resolveMcpServerVersion(): string {
  const injectedVersion =
    typeof __MCP_APP_VERSION__ === 'string' && __MCP_APP_VERSION__.trim()
      ? __MCP_APP_VERSION__.trim()
      : null;
  const injectedBuildId =
    typeof __MCP_BUILD_ID__ === 'string' && __MCP_BUILD_ID__.trim()
      ? __MCP_BUILD_ID__.trim()
      : null;
  if (injectedVersion && injectedBuildId) {
    return `${injectedVersion}+${injectedBuildId}`;
  }
  let pkgVersion = injectedVersion ?? '1.2.2';
  if (!injectedVersion) {
    try {
      const pkgPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'package.json');
      const parsed = JSON.parse(fsSync.readFileSync(pkgPath, 'utf8')) as { version?: unknown };
      if (typeof parsed.version === 'string' && parsed.version.trim()) {
        pkgVersion = parsed.version.trim();
      }
    } catch {
      // fallback
    }
  }
  return `${pkgVersion}+source`;
}

export const MCP_SERVER_VERSION = resolveMcpServerVersion();

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

export type McpLocale = 'en' | 'zh-TW' | 'zh-CN';

export function resolveServerLocale(): McpLocale {
  const raw = (process.env.JOTBRINK_LOCALE ?? '').trim().toLowerCase().replace(/_/g, '-');
  if (
    raw === 'zh-tw' ||
    raw === 'zh-hk' ||
    raw === 'zh-mo' ||
    raw === 'zh-hant' ||
    raw.startsWith('zh-hant-')
  ) {
    return 'zh-TW';
  }
  if (
    raw === 'zh' ||
    raw === 'zh-cn' ||
    raw === 'zh-sg' ||
    raw === 'zh-hans' ||
    raw.startsWith('zh-hans-') ||
    raw.startsWith('zh-')
  ) {
    return 'zh-CN';
  }
  return 'en';
}

export const SUPPORTED_MCP_PROTOCOL_VERSIONS = [
  '2025-06-18',
  '2025-03-26',
  '2024-11-05',
] as const;

export function getMcpServerInstructions(locale: McpLocale = 'en'): string {
  if (locale === 'zh-TW') {
    return 'Jotbrink MCP 伺服器透過本機服務運作（預設 http://127.0.0.1:4173，請以 npm start 或 Jotbrink.vbs 啟動；開發模式為 http://127.0.0.1:5173）。呼叫任何工具前請確認 Jotbrink 本體已啟動，建議先呼叫 jotbrink_list_open_workbooks 或 jotbrink_get_active_map 檢視目前工作簿。';
  }
  if (locale === 'zh-CN') {
    return 'Jotbrink MCP 服务器通过本地服务运行（默认 http://127.0.0.1:4173，请使用 npm start 或 Jotbrink.vbs 启动；开发模式为 http://127.0.0.1:5173）。调用任何工具前请确认 Jotbrink 本体已启动，建议先调用 jotbrink_list_open_workbooks 或 jotbrink_get_active_map 查看当前工作簿。';
  }
  return 'Jotbrink MCP Server connects to a running local Jotbrink service (default http://127.0.0.1:4173 via npm start / Jotbrink.vbs, or http://127.0.0.1:5173 in dev mode). Make sure Jotbrink is running before calling tools; start with jotbrink_list_open_workbooks or jotbrink_get_active_map to inspect open workbooks.';
}

function buildJotbrinkMcpTools(locale: McpLocale) {
  const t = (en: string, zhTW: string, zhCN: string): string => {
    if (locale === 'zh-TW') return zhTW;
    if (locale === 'zh-CN') return zhCN;
    return en;
  };

  const tools = [
    {
      name: 'jotbrink_list_open_workbooks',
      title: t('List Open Workbooks', '列出開啟中的工作簿', '列出已打开的工作簿'),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      description: t(
        'List all currently open and local disk mind map workbooks in Jotbrink (including workbookId, currently focused file, open window count, sheet count, ink layer count, label count, and revision).',
        '列出目前 Jotbrink 所有開啟中與本機磁碟中的心智圖檔案清單（含 workbookId、目前焦點檔案、已開啟視窗數、畫布數、塗鴉圖層數、標籤數與版本號 revision）。',
        '列出当前 Jotbrink 所有已打开及本地磁盘中的思维导图文件列表（含 workbookId、当前焦点文件、已打开窗口数、画布数、涂鸦图层数、标签数与版本号 revision）。'
      ),
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
    },
    {
      name: 'jotbrink_get_active_map',
      title: t('Get Active Mind Map', '讀取目前心智圖大綱', '读取当前思维导图大纲'),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      description: t(
        'Read the complete Markdown outline, selected topic, sheet list, and topic metadata (collapsed, callout/calloutText, labels, task status, markers, notes, links, floating topics, logic side) for a Jotbrink workbook (defaults to the focused workbook if workbookId is omitted) and sheet (optional sheetId). Returns { available, targetWorkbookId, openInWindows, recentOps, snapshot }; set includeDetails=true to also include snapshot.annotations.{boundaries,summaries,relationships}, snapshot.labelStats, and snapshot.inkAnalysis.',
        '讀取 Jotbrink 指定檔案（省略 workbookId 時為焦點檔案）與指定畫布（可選 sheetId）的完整 Markdown 大綱、選取節點、所有分頁清單、節點屬性（collapsed、callout/calloutText、標籤/任務/標記/備註/連結/自由主題/邏輯側向）。回傳 { available, targetWorkbookId, openInWindows, recentOps, snapshot }；設 includeDetails=true 時附帶 snapshot.annotations.{boundaries,summaries,relationships}、snapshot.labelStats 與 snapshot.inkAnalysis。',
        '读取 Jotbrink 指定文件（省略 workbookId 时为当前焦点文件）与指定画布（可选 sheetId）的完整 Markdown 大纲、选中节点、所有画布标签页列表及节点属性（collapsed、callout/calloutText、标签/任务/标记/备注/链接/自由主题/逻辑侧向）。返回 { available, targetWorkbookId, openInWindows, recentOps, snapshot }；设置 includeDetails=true 时附带 snapshot.annotations.{boundaries,summaries,relationships}、snapshot.labelStats 与 snapshot.inkAnalysis。'
      ),
      inputSchema: {
        type: 'object',
        properties: {
          workbookId: {
            type: 'string',
            description: t(
              'Optional: target workbook ID to read (defaults to the currently focused workbook).',
              '選填：指定要讀取的工作簿 ID（省略時自動鎖定目前焦點檔案）',
              '可选：指定要读取的工作簿 ID（省略时自动锁定当前焦点文件）'
            ),
          },
          sheetId: {
            type: 'string',
            description: t(
              'Optional: target sheet ID (defaults to the active sheet).',
              '選填：指定畫布分頁 ID（省略時為目前作用中畫布）',
              '可选：指定画布标签页 ID（省略时为当前活动画布）'
            ),
          },
          includeDetails: {
            type: 'boolean',
            description: t(
              'Optional: when true, includes boundaries, summaries, relationships, workbook-wide label stats, and spatial ink analysis (default: false).',
              '選填：為 true 時附帶外框／概要／關聯線、全檔標籤統計與塗鴉語意分析（預設 false）',
              '可选：为 true 时附带外框／概要／关联线、全文件标签统计与涂鸦语义分析（默认 false）'
            ),
          },
        },
        additionalProperties: false,
      },
    },
    {
      name: 'jotbrink_search_workbook',
      title: t('Search Workbook Topics', '搜尋工作簿節點', '搜索工作簿节点'),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      description: t(
        'Search and filter across all sheets in a workbook by keyword and conditions (incomplete tasks, links, videos, notes, or a specific #label) to quickly locate matching topic IDs and sheets. Returns { ok, workbookId, workbookName, totalMatches, matches[] }.',
        '跨整份檔案所有畫布進行關鍵字搜尋與條件篩選（任務未完成、含連結、含影片、含備註、特定 #標籤），快速鎖定符合的節點 ID 與所屬畫布。回傳 { ok, workbookId, workbookName, totalMatches, matches[] }。',
        '跨整份文件的所有画布进行关键词搜索与条件筛选（未完成任务、含链接、含视频、含备注、特定 #标签），快速定位匹配的节点 ID 与所属画布。返回 { ok, workbookId, workbookName, totalMatches, matches[] }。'
      ),
      inputSchema: {
        type: 'object',
        properties: {
          workbookId: {
            type: 'string',
            description: t('Optional: target workbook ID.', '選填：目標工作簿 ID', '可选：目标工作簿 ID'),
          },
          query: {
            type: 'string',
            description: t(
              'Optional: keyword matched against titles, notes, links, and labels.',
              '選填：關鍵字（比對標題、備註、連結與標籤）',
              '可选：关键词（匹配标题、备注、链接与标签）'
            ),
          },
          preset: {
            type: 'string',
            enum: ['all', 'has-link', 'has-video', 'has-task', 'task-todo', 'has-note'],
            description: t(
              'Optional: condition filter preset (default: all).',
              '選填：條件篩選器（預設 all）',
              '可选：条件筛选预设（默认 all）'
            ),
          },
          tagFilter: {
            type: 'string',
            description: t(
              'Optional: filter topics containing a specific label (with or without leading #).',
              '選填：篩選包含特定標籤的節點（可帶或不帶 #）',
              '可选：筛选包含特定标签的节点（可带或不带 #）'
            ),
          },
        },
        additionalProperties: false,
      },
    },
    {
      name: 'jotbrink_create_workbook',
      title: t('Create New Workbook', '建立新工作簿', '创建新工作簿'),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
      description: t(
        'Create a brand-new standalone Jotbrink mind map workbook (.jotbrink.json), save it to ~/.jotbrink/workbooks/, and optionally open it in connected Jotbrink windows (openInUi=true by default). Returns { ok, commandId, revision, workbookId, workbookName, activeSheetId, rootTopicId, topicCount, openInUi, deliveredClients, notifiedClients, appliedOnServer, workbook }.',
        '建立一份全新的獨立 Jotbrink 心智圖檔案（.jotbrink.json），落盤至 ~/.jotbrink/workbooks/ 並可自動通知開啟中的 Jotbrink 介面開啟新分頁（預設 openInUi=true）。回傳 { ok, commandId, revision, workbookId, workbookName, activeSheetId, rootTopicId, topicCount, openInUi, deliveredClients, notifiedClients, appliedOnServer, workbook }。',
        '创建一份全新的独立 Jotbrink 思维导图文件（.jotbrink.json），保存至 ~/.jotbrink/workbooks/ 并可自动通知已打开的 Jotbrink 窗口新建标签页打开（默认 openInUi=true）。返回 { ok, commandId, revision, workbookId, workbookName, activeSheetId, rootTopicId, topicCount, openInUi, deliveredClients, notifiedClients, appliedOnServer, workbook }。'
      ),
      inputSchema: {
        type: 'object',
        properties: {
          name: {
            type: 'string',
            description: t('Name of the new mind map workbook.', '新心智圖檔案名稱', '新思维导图文件名称'),
          },
          markdown: {
            type: 'string',
            description: t(
              'Optional: Markdown headings and nested bullet lists used to populate the entire mind map.',
              '選填：直接以 Markdown 標題與多層無序清單建立整棵心智圖內容',
              '可选：直接以 Markdown 标题与多层无序列表生成整棵思维导图内容'
            ),
          },
          sheetTitle: {
            type: 'string',
            description: t(
              'Optional: title of the first sheet (default: Sheet 1).',
              '選填：第一張畫布分頁名稱（預設 畫布 1）',
              '可选：第一张画布标签页名称（默认 画布 1）'
            ),
          },
          structure: {
            type: 'string',
            enum: ['mind-map', 'logic-right', 'logic-left', 'tree-chart', 'tree-table'],
            description: t(
              'Optional: initial layout structure (default: mind-map).',
              '選填：初始架構（預設 mind-map）',
              '可选：初始布局结构（默认 mind-map）'
            ),
          },
          logicLineStyle: {
            type: 'string',
            enum: ['elbow', 'curve'],
            description: t(
              'Optional: connector style for logic charts (elbow or curve).',
              '選填：邏輯圖連線樣式（elbow 折線／curve 曲線）',
              '可选：逻辑图连线样式（elbow 折线／curve 曲线）'
            ),
          },
          themeId: {
            type: 'string',
            description: t(
              'Optional: built-in or custom theme ID to apply.',
              '選填：套用內建或自訂主題 ID',
              '可选：应用的内置或自定义主题 ID'
            ),
          },
          openInUi: {
            type: 'boolean',
            description: t(
              'Optional: whether to automatically open the new workbook in a tab in connected Jotbrink windows (default: true).',
              '選填：建立後是否自動在已開啟的 Jotbrink 視窗開新分頁顯示（預設 true）',
              '可选：创建后是否自动在已打开的 Jotbrink 窗口中新建标签页显示（默认 true）'
            ),
          },
        },
        required: ['name'],
      },
    },
    {
      name: 'jotbrink_create_sheet',
      title: t('Create New Sheet', '新增畫布分頁', '新增画布标签页'),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
      description: t(
        'Add a new sheet tab to the target Jotbrink workbook, optionally populated directly from Markdown with a chosen layout structure. Title vs H1 rule: when title is provided, title becomes both the sheet tab name and root topic title, and any Markdown # H1 headings become top-level child nodes under root; when title is omitted and Markdown has a single top-level # H1 heading, that heading is absorbed as the sheet and root topic title. Switches to the new sheet by default (set activate=false to stay on the current sheet). Returns write receipt with meta.{sheetId,rootTopicId,rootTopicTitle,topLevelCount,activated}.',
        '在指定 Jotbrink 檔案新增一張畫布分頁，並可選擇直接以 Markdown 與指定架構建立整張新心智圖。標題與 H1 規則：若傳入 title，則 title 會作為畫布名稱與根節點標題，Markdown 中的 # H1 會成為根節點下的頂層子節點；若省略 title 且 Markdown 僅有單一 # H1，該標題會自動吸收為畫布與根節點標題。預設建立後自動切換至新分頁（傳入 activate=false 可停留於原分頁）。回傳寫入回執與 meta.{sheetId,rootTopicId,rootTopicTitle,topLevelCount,activated}。',
        '在指定 Jotbrink 文件中新增一张画布标签页，并可选择直接以 Markdown 与指定布局结构生成整张新思维导图。标题与 H1 规则：若传入 title，则 title 会作为画布名称与根节点标题，Markdown 中的 # H1 会成为根节点下的顶层子节点；若省略 title 且 Markdown 仅有单个 # H1，该标题会自动吸收为画布与根节点标题。默认创建后自动切换到新标签页（传入 activate=false 可停留在原标签页）。返回写入回执与 meta.{sheetId,rootTopicId,rootTopicTitle,topLevelCount,activated}。'
      ),
      inputSchema: {
        type: 'object',
        properties: {
          workbookId: {
            type: 'string',
            description: t('Optional: target workbook ID.', '選填：目標工作簿 ID', '可选：目标工作簿 ID'),
          },
          title: {
            type: 'string',
            description: t(
              'Sheet and root topic title. Optional if markdown contains a single top-level # H1 heading; when both title and # H1 are provided, title sets the root topic and # H1 becomes a child under root.',
              '新畫布與根節點標題。若 markdown 僅含單一 # H1 可省略；若同時傳入 title 與 # H1，則以 title 為根節點並將 # H1 置於根節點之下。',
              '新画布与根节点标题。若 markdown 仅含单个 # H1 可省略；若同时传入 title 与 # H1，则以 title 为根节点并将 # H1 置于根节点之下。'
            ),
          },
          markdown: {
            type: 'string',
            description: t(
              'Optional: Markdown tree content to populate the new sheet.',
              '可選：直接填入新畫布的 Markdown 樹狀內容',
              '可选：直接填入新画布的 Markdown 树状内容'
            ),
          },
          structure: {
            type: 'string',
            enum: ['mind-map', 'logic-right', 'logic-left', 'tree-chart', 'tree-table'],
            description: t(
              'Optional: layout structure for the new sheet.',
              '可選：新畫布架構',
              '可选：新画布布局结构'
            ),
          },
          activate: {
            type: 'boolean',
            description: t(
              'Optional: whether to switch the active sheet tab to the newly created sheet (default: true).',
              '可選：建立後是否自動切換為作用中畫布分頁（預設 true）',
              '可选：创建后是否自动切换为当前活动画布标签页（默认 true）'
            ),
          },
        },
      },
    },
    {
      name: 'jotbrink_add_branches',
      title: t('Add Markdown Branches', '新增 Markdown 分支', '新增 Markdown 分支'),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
      description: t(
        'Insert nested Markdown bullet lists or headings under a target topic in a Jotbrink workbook (and optional sheetId) via the server-authoritative conflict-free queue, automatically creating a pre-write restore snapshot.',
        '在 Jotbrink 指定檔案（與可選畫布 sheetId）的指定節點下，透過伺服器權威佇列無衝突插入多層 Markdown 清單或標題分支，寫入前自動建立還原快照。',
        '在 Jotbrink 指定文件（及可选画布 sheetId）的指定节点下，通过服务端权威队列无冲突插入多层 Markdown 列表或标题分支，写入前自动创建还原快照。'
      ),
      inputSchema: {
        type: 'object',
        properties: {
          workbookId: {
            type: 'string',
            description: t('Optional: target workbook ID.', '選填：目標工作簿 ID', '可选：目标工作簿 ID'),
          },
          sheetId: {
            type: 'string',
            description: t('Optional: target sheet ID.', '選填：目標畫布 ID', '可选：目标画布 ID'),
          },
          markdown: {
            type: 'string',
            description: t(
              'Nested Markdown bullet list or heading content to insert.',
              '欲新增的多層 Markdown 條列或標題內容',
              '要新增的多层 Markdown 列表或标题内容'
            ),
          },
          parentTopicId: {
            type: 'string',
            description: t(
              'Target parent topic ID (defaults to the currently selected topic).',
              '目標父節點 ID（省略時使用目前選取節點）',
              '目标父节点 ID（省略时使用当前选中节点）'
            ),
          },
        },
        required: ['markdown'],
      },
    },
    {
      name: 'jotbrink_add_links',
      title: t('Add URL Links', '新增網址連結節點', '新增网址链接节点'),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
      description: t(
        'Attach one or more webpage, YouTube, or Bilibili URLs under a target topic in Jotbrink, automatically triggering local title and thumbnail preview fetching.',
        '將一或多個網頁／YouTube／Bilibili 影片網址精準寫入 Jotbrink 指定節點下，自動觸發本機擷取標題與影片縮圖。',
        '将一个或多个网页／YouTube／Bilibili 视频链接精准写入 Jotbrink 指定节点下，自动触发本地抓取标题与视频缩略图。'
      ),
      inputSchema: {
        type: 'object',
        properties: {
          workbookId: {
            type: 'string',
            description: t('Optional: target workbook ID.', '選填：目標工作簿 ID', '可选：目标工作簿 ID'),
          },
          sheetId: {
            type: 'string',
            description: t('Optional: target sheet ID.', '選填：目標畫布 ID', '可选：目标画布 ID'),
          },
          urls: {
            type: 'array',
            items: { type: 'string' },
            description: t('Array of HTTP/HTTPS URLs.', 'HTTP/HTTPS 網址陣列', 'HTTP/HTTPS 链接数组'),
          },
          parentTopicId: {
            type: 'string',
            description: t(
              'Target parent topic ID (defaults to the currently selected topic).',
              '目標父節點 ID（省略時使用目前選取節點）',
              '目标父节点 ID（省略时使用当前选中节点）'
            ),
          },
        },
        required: ['urls'],
      },
    },
    {
      name: 'jotbrink_update_topic',
      title: t('Update Topic Properties', '更新節點屬性', '更新节点属性'),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      description: t(
        'Update a single topic (topicId) or batch-update multiple topics (topicIds): title, Markdown note, task status, add/remove labels, markers (priority/symbols), visual style (background/text/border colors, bold/italic, shape), callout bubble, collapsed state, or per-branch logic chart side.',
        '更新單一節點（topicId）或批次更新多個節點（topicIds）的標題、Markdown 備註、任務狀態、新增/移除標籤、標記（優先級/符號）、視覺樣式（底色/字色/粗斜體/形狀）、標註氣泡（callout）、收合狀態或邏輯圖左右側向。',
        '更新单个节点（topicId）或批量更新多个节点（topicIds）的标题、Markdown 备注、任务状态、添加/移除标签、标记（优先级/符号）、视觉样式（背景色/文字色/边框色/加粗/斜体/形状）、标注气泡（callout）、折叠状态或逻辑图左右侧向。'
      ),
      inputSchema: {
        type: 'object',
        properties: {
          workbookId: {
            type: 'string',
            description: t('Optional: target workbook ID.', '選填：目標工作簿 ID', '可选：目标工作簿 ID'),
          },
          sheetId: {
            type: 'string',
            description: t('Optional: target sheet ID.', '選填：目標畫布 ID', '可选：目标画布 ID'),
          },
          topicId: {
            type: 'string',
            description: t(
              'Single target topic ID (defaults to the currently selected topic).',
              '單一目標節點 ID（省略時使用目前選取節點）',
              '单个目标节点 ID（省略时使用当前选中节点）'
            ),
          },
          topicIds: {
            type: 'array',
            items: { type: 'string' },
            description: t(
              'Array of target topic IDs for batch updates (applies changes to all listed topics at once).',
              '批次目標節點 ID 陣列（傳入時會一次套用至所有指定節點）',
              '批量目标节点 ID 数组（传入时会一次性应用至所有指定节点）'
            ),
          },
          title: {
            type: 'string',
            description: t(
              'New title (applies to single-topic updates).',
              '新標題（單節點更新時生效）',
              '新标题（单节点更新时生效）'
            ),
          },
          note: {
            type: 'string',
            description: t(
              'Markdown note content (pass an empty string to clear).',
              'Markdown 備註內容（傳空字串可清空）',
              'Markdown 备注内容（传空字符串可清空）'
            ),
          },
          taskStatus: {
            type: 'string',
            enum: ['none', 'todo', 'in-progress', 'done'],
            description: t('Task progress status.', '任務進度狀態', '任务进度状态'),
          },
          addLabels: {
            type: 'array',
            items: { type: 'string' },
            description: t('Labels to add.', '要新增的標籤陣列', '要添加的标签数组'),
          },
          removeLabels: {
            type: 'array',
            items: { type: 'string' },
            description: t('Labels to remove.', '要移除的標籤陣列', '要移除的标签数组'),
          },
          addMarkers: {
            type: 'array',
            items: { type: 'string' },
            description: t(
              'Marker IDs to add (e.g. priority-1..7, star, flag, idea, fire, check, warn, pin, heart).',
              '要新增的標記 ID（如 priority-1..7, star, flag, idea, fire, check, warn, pin, heart）',
              '要添加的标记 ID（如 priority-1..7, star, flag, idea, fire, check, warn, pin, heart）'
            ),
          },
          removeMarkers: {
            type: 'array',
            items: { type: 'string' },
            description: t('Marker IDs to remove.', '要移除的標記 ID', '要移除的标记 ID'),
          },
          setMarkers: {
            type: 'array',
            items: { type: 'string' },
            description: t(
              'Replace the topic marker list directly.',
              '直接覆寫節點標記清單',
              '直接覆盖节点标记列表'
            ),
          },
          style: {
            type: ['object', 'null'],
            description: t(
              'Topic visual style overrides (pass null to reset to theme defaults).',
              '節點樣式覆寫（傳 null 可重設為主題預設）',
              '节点样式覆盖（传 null 可重置为主题默认）'
            ),
            properties: {
              bgColor: { type: 'string' },
              textColor: { type: 'string' },
              borderColor: { type: 'string' },
              bold: { type: 'boolean' },
              italic: { type: 'boolean' },
              shape: { type: 'string', enum: ['default', 'rounded', 'pill', 'rect', 'underline'] },
            },
          },
          callout: {
            type: ['object', 'null'],
            description: t(
              'Callout bubble attached to the topic (pass null to remove).',
              '附掛在節點上的標註氣泡（傳 null 可移除）',
              '挂载在节点上的标注气泡（传 null 可移除）'
            ),
            properties: {
              text: { type: 'string' },
              bgColor: { type: 'string' },
              textColor: { type: 'string' },
            },
          },
          collapsed: {
            type: 'boolean',
            description: t('Whether the subtree is collapsed.', '是否收合子樹', '是否折叠子树'),
          },
          logicSide: {
            type: ['string', 'null'],
            enum: ['left', 'right', null],
            description: t(
              'Override branch expansion direction in logic charts (pass null to inherit sheet default).',
              '邏輯圖下單獨指定此主分支展開方向（傳 null 恢復跟隨全圖）',
              '逻辑图下单独指定此主分支展开方向（传 null 恢复跟随全局设置）'
            ),
          },
        },
      },
    },
    {
      name: 'jotbrink_organize_topics',
      title: t('Organize & Restructure Topics', '重組與刪除節點', '重组与删除节点'),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
      description: t(
        'Restructure a mind map: reparent or reorder topics (move; moving into a collapsed parent automatically expands the parent by design), detach a branch into a floating topic (detach), create a new floating topic with an optional subtree (add_floating), or delete specified topics (delete; creates an automatic restore snapshot first). Returns write receipt with meta.* (e.g. meta.floatingTopicId, meta.movedCount, meta.deletedCount).',
        '心智圖結構重組工具：移動節點換父節點或調整同層順序（move；搬入已收合父節點時會依設計自動展開該父節點）、將分支脫離為自由主題（detach）、建立新自由主題與子樹（add_floating）、或刪除指定節點（delete，寫入前自動建立還原快照）。回傳寫入回執與 meta.*（如 meta.floatingTopicId、meta.movedCount、meta.deletedCount）。',
        '思维导图结构重组工具：移动节点更换父节点或调整同级顺序（move；移入已折叠父节点时会按设计自动展开该父节点）、将分支脱离为自由主题（detach）、创建新自由主题与子树（add_floating），或删除指定节点（delete，写入前自动创建还原快照）。返回写入回执与 meta.*（如 meta.floatingTopicId、meta.movedCount、meta.deletedCount）。'
      ),
      inputSchema: {
        type: 'object',
        properties: {
          workbookId: {
            type: 'string',
            description: t('Optional: target workbook ID.', '選填：目標工作簿 ID', '可选：目标工作簿 ID'),
          },
          sheetId: {
            type: 'string',
            description: t('Optional: target sheet ID.', '選填：目標畫布 ID', '可选：目标画布 ID'),
          },
          action: {
            type: 'string',
            enum: ['move', 'detach', 'add_floating', 'delete'],
            description: t('Structural organization action.', '結構整理操作種類', '结构整理操作类型'),
          },
          topicId: {
            type: 'string',
            description: t('Single source topic ID.', '單一來源節點 ID', '单个源节点 ID'),
          },
          topicIds: {
            type: 'array',
            items: { type: 'string' },
            description: t(
              'Multiple topic IDs (supported for move and delete).',
              '多節點 ID 陣列（適用 move / delete）',
              '多个节点 ID 数组（适用于 move / delete）'
            ),
          },
          targetTopicId: {
            type: 'string',
            description: t('Destination topic ID for move.', 'move 目標節點 ID', 'move 操作的目标节点 ID'),
          },
          placement: {
            type: 'string',
            enum: ['child', 'before', 'after'],
            description: t(
              'Placement relative to targetTopicId for move (default: child).',
              'move 放置位置（預設 child）',
              'move 相对目标节点的放置位置（默认 child）'
            ),
          },
          side: {
            type: 'string',
            enum: ['left', 'right'],
            description: t(
              'Preferred side when attaching under the root topic.',
              '掛至根節點時指定左右側',
              '挂载到根节点时指定的左右侧'
            ),
          },
          title: {
            type: 'string',
            description: t(
              'Title of the new floating topic (for add_floating).',
              'add_floating 時的自由主題標題',
              'add_floating 时的自由主题标题'
            ),
          },
          markdown: {
            type: 'string',
            description: t(
              'Optional subtree Markdown content (for add_floating).',
              'add_floating 時可選的子樹 Markdown 內容',
              'add_floating 时可选的子树 Markdown 内容'
            ),
          },
          x: {
            type: 'number',
            description: t(
              'World X coordinate for detach or add_floating.',
              'detach / add_floating 的世界 X 座標',
              'detach / add_floating 的画布世界 X 坐标'
            ),
          },
          y: {
            type: 'number',
            description: t(
              'World Y coordinate for detach or add_floating.',
              'detach / add_floating 的世界 Y 座標',
              'detach / add_floating 的画布世界 Y 坐标'
            ),
          },
        },
        required: ['action'],
      },
    },
    {
      name: 'jotbrink_manage_labels',
      title: t('Manage Workbook Labels', '管理全檔標籤', '管理全文件标签'),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
      description: t(
        'Manage labels across all sheets in a workbook: list workbook-wide label statistics (list), rename a typo or legacy label everywhere with automatic deduplication (rename, e.g. fee -> free), or remove a label from all topics (delete).',
        '全檔標籤治理工具：列出跨所有畫布的標籤統計（list）、將錯字或舊標籤全檔同步更名並自動合併去重（rename，如 fee → free）、或從全檔所有節點一次移除標籤（delete）。',
        '全文件标签治理工具：列出跨所有画布的标签统计（list）、将拼写错误或旧标签全文件同步重命名并自动合并去重（rename，如 fee → free），或从全文件所有节点一次移除标签（delete）。'
      ),
      inputSchema: {
        type: 'object',
        properties: {
          workbookId: {
            type: 'string',
            description: t('Optional: target workbook ID.', '選填：目標工作簿 ID', '可选：目标工作簿 ID'),
          },
          action: {
            type: 'string',
            enum: ['list', 'rename', 'delete'],
            description: t('Label management action.', '操作類型', '操作类型'),
          },
          oldLabel: {
            type: 'string',
            description: t('Existing label name to rename.', 'rename 時的舊標籤名稱', 'rename 时的旧标签名称'),
          },
          newLabel: {
            type: 'string',
            description: t(
              'New label name (automatically merged and deduplicated if already present).',
              'rename 時的新標籤名稱（若已存在會自動合併去重）',
              'rename 时的新标签名称（若已存在会自动合并去重）'
            ),
          },
          label: {
            type: 'string',
            description: t(
              'Label name to delete across the workbook.',
              'delete 時要移除的標籤名稱',
              'delete 时要移除的标签名称'
            ),
          },
        },
        required: ['action'],
      },
    },
    {
      name: 'jotbrink_manage_annotations',
      title: t('Manage Visual Annotations', '管理視覺標註元素', '管理视觉标注元素'),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
      description: t(
        'Add, update, or remove visual semantic annotations: cross-branch relationships (relationship), topic boundaries (boundary), and branch summaries (summary). Returns write receipt with meta.* (meta.boundaryId / meta.summaryId / meta.relationshipId).',
        '新增、更新或移除心智圖視覺語意元素：跨分支關聯線（relationship）、模組外框（boundary）與分支概要（summary）。回傳寫入回執與 meta.*（meta.boundaryId / meta.summaryId / meta.relationshipId）。',
        '添加、更新或移除思维导图视觉语义元素：跨分支关联线（relationship）、模块外框（boundary）与分支概要（summary）。返回写入回执与 meta.*（meta.boundaryId / meta.summaryId / meta.relationshipId）。'
      ),
      inputSchema: {
        type: 'object',
        properties: {
          workbookId: {
            type: 'string',
            description: t('Optional: target workbook ID.', '選填：目標工作簿 ID', '可选：目标工作簿 ID'),
          },
          sheetId: {
            type: 'string',
            description: t('Optional: target sheet ID.', '選填：目標畫布 ID', '可选：目标画布 ID'),
          },
          kind: {
            type: 'string',
            enum: ['relationship', 'boundary', 'summary'],
            description: t('Annotation element type.', '視覺元素類型', '视觉元素类型'),
          },
          action: {
            type: 'string',
            enum: ['add', 'update', 'remove'],
            description: t('Operation type (default: add).', '操作類型（預設 add）', '操作类型（默认 add）'),
          },
          id: {
            type: 'string',
            description: t(
              'Annotation ID (for update or remove).',
              'update / remove 時的元素 ID',
              'update / remove 时的元素 ID'
            ),
          },
          sourceTopicId: {
            type: 'string',
            description: t(
              'Source topic ID for a relationship.',
              'relationship 起點節點 ID',
              'relationship 起点节点 ID'
            ),
          },
          targetTopicId: {
            type: 'string',
            description: t(
              'Target topic ID for a relationship.',
              'relationship 終點節點 ID',
              'relationship 终点节点 ID'
            ),
          },
          topicId: {
            type: 'string',
            description: t(
              'Topic ID enclosed by a boundary.',
              'boundary 要框選的主題 ID',
              'boundary 要框选的主题 ID'
            ),
          },
          parentTopicId: {
            type: 'string',
            description: t(
              'Parent topic ID for a summary.',
              'summary 所屬父節點 ID',
              'summary 所属父节点 ID'
            ),
          },
          range: {
            type: 'array',
            items: { type: 'number' },
            description: t(
              'Child index range [start, end] covered by a summary (omit to cover all children).',
              'summary 涵蓋子節點索引 [start, end]（省略時涵蓋全部子節點）',
              'summary 涵盖子节点索引 [start, end]（省略时涵盖全部子节点）'
            ),
          },
          title: {
            type: 'string',
            description: t(
              'Label text for the relationship, boundary, or summary.',
              '關聯線／外框／概要文字標籤',
              '关联线／外框／概要文字标签'
            ),
          },
          color: {
            type: 'string',
            description: t('HEX color.', '顏色 HEX', '颜色 HEX'),
          },
          strokeColor: {
            type: 'string',
            description: t('Boundary stroke color.', 'boundary 邊框色', 'boundary 边框色'),
          },
          fillColor: {
            type: 'string',
            description: t('Boundary fill color.', 'boundary 填底色', 'boundary 填充背景色'),
          },
          dashed: {
            type: 'boolean',
            description: t('Whether to render with a dashed line.', '是否虛線', '是否使用虚线'),
          },
          arrowMode: {
            type: 'string',
            enum: ['end', 'both', 'none'],
            description: t('Arrowhead mode for relationships.', 'relationship 箭頭模式', 'relationship 箭头模式'),
          },
        },
        required: ['kind', 'action'],
      },
    },
    {
      name: 'jotbrink_switch_view',
      title: t('Switch Canvas View & Layout', '切換畫布檢視與版面', '切换画布视图与布局'),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      description: t(
        'Switch the layout structure (mind-map, logic-right, logic-left, tree-chart, tree-table), logic connector style (elbow/curve), color theme, hand-drawn sketch style, active sheet tab (sheetId), or link display mode for a Jotbrink workbook.',
        '切換 Jotbrink 指定檔案的畫布架構（含心智圖、左／右邏輯圖、樹狀圖、樹狀表格）、邏輯圖折線／曲線、套用主題、手繪風、切換作用中畫布分頁（sheetId）或連結顯示模式。',
        '切换 Jotbrink 指定文件的画布结构（含思维导图、左／右逻辑图、树状图、树状表格）、逻辑图折线／曲线样式、应用配色主题、手绘草图风、切换当前活动画布标签页（sheetId）或链接显示模式。'
      ),
      inputSchema: {
        type: 'object',
        properties: {
          workbookId: {
            type: 'string',
            description: t('Optional: target workbook ID.', '選填：目標工作簿 ID', '可选：目标工作簿 ID'),
          },
          sheetId: {
            type: 'string',
            description: t(
              'Optional: sheet ID to activate.',
              '選填：切換作用中畫布分頁 ID',
              '可选：要切换为当前活动的画布标签页 ID'
            ),
          },
          structure: {
            type: 'string',
            enum: ['mind-map', 'logic-right', 'logic-left', 'tree-chart', 'tree-table'],
          },
          logicLineStyle: {
            type: 'string',
            enum: ['elbow', 'curve'],
            description: t(
              'Logic chart connector style (elbow or curve).',
              '邏輯圖連線風格（折線／曲線）',
              '逻辑图连线风格（折线／曲线）'
            ),
          },
          themeId: {
            type: 'string',
            description: t(
              'Built-in or custom theme ID.',
              '內建或自訂色票主題 ID',
              '内置或自定义配色主题 ID'
            ),
          },
          handDrawn: {
            type: 'boolean',
            description: t(
              'Whether to enable hand-drawn sketch styling.',
              '是否啟用手繪草圖風格',
              '是否启用手绘草图风格'
            ),
          },
          linkDisplayMode: {
            type: 'string',
            enum: ['inherit', 'both', 'title-only', 'thumbnail-only', 'url-raw'],
          },
        },
      },
    },
    {
      name: 'jotbrink_export_canvas_snapshot',
      title: t('Export Canvas Snapshot', '匯出畫布合併快照', '导出画布合并快照'),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      description: t(
        'Export a combined "Mind Map + Freehand Ink Layers" canvas snapshot: saves local SVG/PNG image paths, actively requests a fresh browser PNG render over SSE when a live tab is connected (returning it as an MCP image block alongside previewRevision), or reports pngUnavailable (no_browser_client | no_browser_preview | render_timeout | stale_preview) with hint. Always returns full Markdown outline and spatial ink geometry analysis (inkAnalysis / inkAnalysisMarkdown).',
        '匯出目前畫布「心智圖＋手繪塗鴉圖層」合併快照：自動輸出本機 SVG／PNG 路徑，若有瀏覽器分頁連線會主動經 SSE 請求即時渲染最新 revision 的 PNG 並以 MCP image 回傳（附 previewRevision）；若無可用 PNG 則明確回傳 pngUnavailable（no_browser_client | no_browser_preview | render_timeout | stale_preview）與 hint。一律包含完整 Markdown 大綱與空間幾何塗鴉解析報告（inkAnalysis / inkAnalysisMarkdown）。',
        '导出当前画布“思维导图＋手绘涂鸦图层”合并快照：自动保存本地 SVG／PNG 路径，若有浏览器标签页在线会主动通过 SSE 请求即时渲染最新 revision 的 PNG 并以 MCP image 返回（附 previewRevision）；若无可用 PNG 则明确返回 pngUnavailable（no_browser_client | no_browser_preview | render_timeout | stale_preview）与 hint。始终包含完整 Markdown 大纲与空间几何涂鸦解析报告（inkAnalysis / inkAnalysisMarkdown）。'
      ),
      inputSchema: {
        type: 'object',
        properties: {
          workbookId: {
            type: 'string',
            description: t('Optional: target workbook ID.', '選填：目標工作簿 ID', '可选：目标工作簿 ID'),
          },
          sheetId: {
            type: 'string',
            description: t('Optional: target sheet ID.', '選填：指定畫布 ID', '可选：指定画布 ID'),
          },
          includeSvg: {
            type: 'boolean',
            description: t(
              'Optional: embed full SVG source in the JSON response (default: false; returns file path only).',
              '選填：是否於回應 JSON 中內嵌完整 SVG 原始碼（預設 false，僅輸出檔案路徑）',
              '可选：是否在返回 JSON 中内嵌完整 SVG 源码（默认 false，仅返回文件路径）'
            ),
          },
          saveToDisk: {
            type: 'boolean',
            description: t(
              'Optional: also save snapshot files to ~/.jotbrink/exports/ (default: true).',
              '選填：是否同步儲存快照檔至 ~/.jotbrink/exports/（預設 true）',
              '可选：是否同步保存快照文件至 ~/.jotbrink/exports/（默认 true）'
            ),
          },
        },
        additionalProperties: false,
      },
    },
    {
      name: 'jotbrink_manage_ink_layers',
      title: t('Manage Ink Annotation Layers', '管理手繪塗鴉圖層', '管理手绘涂鸦图层'),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
      description: t(
        'Manage canvas ink annotation layers: list layers and spatial analysis (list; returns { ok, workbookId, sheetId, analysis: { layers, ... }, summaryMarkdown }), rename (rename), toggle visibility (set_visibility), toggle lock (set_lock), reorder z-index (reorder), delete or clear all (delete / clear_all), or generate an AI annotation layer drawing a rectangle, circle, or arrow around specified topics (add_annotation_layer; returns write receipt with meta.layerId).',
        '管理畫布塗鴉圖層：列出所有圖層與空間分析（list；回傳 { ok, workbookId, sheetId, analysis: { layers, ... }, summaryMarkdown }）、改名（rename）、顯隱（set_visibility）、鎖定（set_lock）、調整上下層級（reorder）、刪除或清空（delete / clear_all），或由 AI 自動在指定節點周圍繪製方框／圓圈／箭頭標註圖層（add_annotation_layer；回傳寫入回執與 meta.layerId）。',
        '管理画布涂鸦图层：列出所有图层与空间分析（list；返回 { ok, workbookId, sheetId, analysis: { layers, ... }, summaryMarkdown }）、重命名（rename）、显示/隐藏（set_visibility）、锁定/解锁（set_lock）、调整图层上下顺序（reorder）、删除或清空（delete / clear_all），或由 AI 自动在指定节点周围绘制方框／圆圈／箭头标注图层（add_annotation_layer；返回写入回执与 meta.layerId）。'
      ),
      inputSchema: {
        type: 'object',
        properties: {
          workbookId: {
            type: 'string',
            description: t('Optional: target workbook ID.', '選填：目標工作簿 ID', '可选：目标工作簿 ID'),
          },
          sheetId: {
            type: 'string',
            description: t('Optional: target sheet ID.', '選填：目標畫布 ID', '可选：目标画布 ID'),
          },
          action: {
            type: 'string',
            enum: [
              'list',
              'rename',
              'set_visibility',
              'set_lock',
              'reorder',
              'delete',
              'clear_all',
              'add_annotation_layer',
            ],
          },
          layerId: {
            type: 'string',
            description: t('Target ink layer ID.', '目標塗鴉圖層 ID', '目标涂鸦图层 ID'),
          },
          name: {
            type: 'string',
            description: t(
              'Layer name for rename or add_annotation_layer.',
              'rename 或 add_annotation_layer 時的圖層名稱',
              'rename 或 add_annotation_layer 时的图层名称'
            ),
          },
          visible: {
            type: 'boolean',
            description: t(
              'Visibility flag for set_visibility.',
              'set_visibility 目標值',
              'set_visibility 的可见性状态'
            ),
          },
          locked: {
            type: 'boolean',
            description: t('Lock flag for set_lock.', 'set_lock 目標值', 'set_lock 的锁定状态'),
          },
          direction: {
            type: 'string',
            enum: ['up', 'down'],
            description: t('Move direction for reorder.', 'reorder 移動方向', 'reorder 的移动方向'),
          },
          shape: {
            type: 'string',
            enum: ['rect', 'circle', 'arrow'],
            description: t(
              'Shape for add_annotation_layer (rect, circle, or arrow).',
              'add_annotation_layer 形狀（方框／圓圈／箭頭）',
              'add_annotation_layer 形状（方框／圆圈／箭头）'
            ),
          },
          topicIds: {
            type: 'array',
            items: { type: 'string' },
            description: t(
              'Topic IDs to enclose for add_annotation_layer (rect/circle).',
              'add_annotation_layer (rect/circle) 要框選涵蓋的節點 ID 清單',
              'add_annotation_layer (rect/circle) 要框选涵盖的节点 ID 列表'
            ),
          },
          fromTopicId: {
            type: 'string',
            description: t(
              'Start topic ID for add_annotation_layer (arrow).',
              'add_annotation_layer (arrow) 起點節點 ID',
              'add_annotation_layer (arrow) 起点节点 ID'
            ),
          },
          toTopicId: {
            type: 'string',
            description: t(
              'End topic ID for add_annotation_layer (arrow).',
              'add_annotation_layer (arrow) 終點節點 ID',
              'add_annotation_layer (arrow) 终点节点 ID'
            ),
          },
          color: {
            type: 'string',
            description: t(
              'Ink HEX color (default: #EF4444).',
              '塗鴉顏色 HEX（預設 #EF4444）',
              '涂鸦颜色 HEX（默认 #EF4444）'
            ),
          },
          dashed: {
            type: 'boolean',
            description: t('Whether to use a dashed stroke.', '是否使用虛線', '是否使用虚线描边'),
          },
          arrowMode: { type: 'string', enum: ['none', 'end', 'both'] },
          fillOpacity: {
            type: 'number',
            description: t(
              'Fill opacity for rect/circle shapes (0 to 0.5).',
              '方框／圓圈填底透明度（0 ~ 0.5）',
              '方框／圆圈填充透明度（0 ~ 0.5）'
            ),
          },
        },
        required: ['action'],
      },
    },
    {
      name: 'jotbrink_apply_theme_palette',
      title: t('Apply Custom Theme Palette', '套用自訂色票主題', '应用自定义配色主题'),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
      description: t(
        'Automatically derive a WCAG contrast-protected custom theme from an array of HEX colors (or a Coolors palette URL), save it globally to ~/.jotbrink/settings.json, and apply it immediately to the target workbook/sheet (workbook-level sheet theme). Returns unified write receipt { ok, commandId, revision, deliveredClients, appliedOnServer, targetWorkbookId, appliedToWorkbookId, theme } (or { ok: false, error } if target workbook does not exist).',
        '依指定的 HEX 色票陣列（或 Coolors 連結）自動推導 WCAG 對比保護的自訂色票主題，儲存至 ~/.jotbrink/settings.json 並立即套用於目標工作簿／畫布（workbook 級主題設定）。回傳統一寫入回執 { ok, commandId, revision, deliveredClients, appliedOnServer, targetWorkbookId, appliedToWorkbookId, theme }（目標工作簿不存在時回 { ok: false, error }）。',
        '根据指定的 HEX 色板数组（或 Coolors 配色链接）自动推导具备 WCAG 对比度保护的自定义主题，保存至 ~/.jotbrink/settings.json 并立即应用到目标工作簿／画布（workbook 级主题设置）。返回统一写入回执 { ok, commandId, revision, deliveredClients, appliedOnServer, targetWorkbookId, appliedToWorkbookId, theme }（目标工作簿不存在时返回 { ok: false, error }）。'
      ),
      inputSchema: {
        type: 'object',
        properties: {
          workbookId: {
            type: 'string',
            description: t('Optional: target workbook ID.', '選填：目標工作簿 ID', '可选：目标工作簿 ID'),
          },
          sheetId: {
            type: 'string',
            description: t('Optional: target sheet ID.', '選填：目標畫布 ID', '可选：目标画布 ID'),
          },
          name: {
            type: 'string',
            description: t('Name for the new custom theme.', '新自訂主題名稱', '新自定义主题名称'),
          },
          palette: {
            oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
            description: t(
              'Array of HEX color codes (e.g. ["#264653","#2A9D8F","#E9C46A"]) or a Coolors URL.',
              'HEX 色碼陣列（如 ["#264653","#2A9D8F","#E9C46A"]）或 Coolors 網址',
              'HEX 色值数组（如 ["#264653","#2A9D8F","#E9C46A"]）或 Coolors 链接'
            ),
          },
          isDark: {
            type: 'boolean',
            description: t(
              'Whether to use a dark base theme (default: false).',
              '是否為深色基底（預設 false）',
              '是否使用深色基底主题（默认 false）'
            ),
          },
          variant: {
            type: 'string',
            enum: ['balanced', 'vibrant', 'soft', 'contrast', 'reversed'],
            description: t(
              'Color derivation strategy variant (default: balanced).',
              '配色策略變體（預設 balanced）',
              '配色推导策略变体（默认 balanced）'
            ),
          },
        },
        required: ['palette'],
      },
    },
  ];

  return tools.map((tool) => ({
    ...tool,
    outputSchema: {
      type: 'object',
      additionalProperties: true,
    },
  }));
}

export const JOTBRINK_MCP_TOOLS = buildJotbrinkMcpTools('en');
const JOTBRINK_MCP_TOOLS_ZH_TW = buildJotbrinkMcpTools('zh-TW');
const JOTBRINK_MCP_TOOLS_ZH_CN = buildJotbrinkMcpTools('zh-CN');

export function getJotbrinkMcpTools(locale: McpLocale = 'en') {
  if (locale === 'zh-TW') return JOTBRINK_MCP_TOOLS_ZH_TW;
  if (locale === 'zh-CN') return JOTBRINK_MCP_TOOLS_ZH_CN;
  return JOTBRINK_MCP_TOOLS;
}

const DEFAULT_BRIDGE_CANDIDATES = ['http://127.0.0.1:4173', 'http://127.0.0.1:5173'] as const;

async function resolveBridgeBaseUrl(): Promise<{ baseUrl: string; triedUrls: string[] }> {
  const envUrl = process.env.JOTBRINK_URL ?? process.env.MINDFLOW_URL;
  if (envUrl) {
    const cleaned = envUrl.replace(/\/+$/, '');
    return { baseUrl: cleaned, triedUrls: [cleaned] };
  }
  const triedUrls: string[] = [];
  for (const candidate of DEFAULT_BRIDGE_CANDIDATES) {
    triedUrls.push(candidate);
    try {
      const res = await fetch(`${candidate}/api/bridge/status`, {
        signal: AbortSignal.timeout(1200),
      });
      if (res.ok) return { baseUrl: candidate, triedUrls };
    } catch {
      // try next port
    }
  }
  return { baseUrl: DEFAULT_BRIDGE_CANDIDATES[0], triedUrls };
}

export async function handleMcpJsonRpcMessage(
  req: JsonRpcRequest,
  bridgeBaseUrl?: string
): Promise<JsonRpcResponse | null> {
  const id = req.id ?? null;

  // Notifications have no id and expect no response
  if (req.method === 'notifications/initialized' || req.method.startsWith('notifications/')) {
    return null;
  }

  if (req.method === 'initialize') {
    const requestedVersion =
      typeof req.params?.protocolVersion === 'string' ? req.params.protocolVersion.trim() : '';
    const protocolVersion = (SUPPORTED_MCP_PROTOCOL_VERSIONS as readonly string[]).includes(
      requestedVersion
    )
      ? requestedVersion
      : SUPPORTED_MCP_PROTOCOL_VERSIONS[0];
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion,
        capabilities: {
          tools: {},
        },
        serverInfo: {
          name: 'jotbrink-mcp',
          version: MCP_SERVER_VERSION,
        },
        instructions: getMcpServerInstructions(resolveServerLocale()),
      },
    };
  }

  if (req.method === 'ping') {
    return { jsonrpc: '2.0', id, result: {} };
  }

  if (req.method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: { tools: getJotbrinkMcpTools(resolveServerLocale()) },
    };
  }

  if (req.method === 'tools/call') {
    const params = req.params ?? {};
    const rawToolName = String(params.name ?? '');
    // Backward compatibility: seamlessly map legacy `mindflow_*` tool names to `jotbrink_*`
    const toolName = rawToolName.startsWith('mindflow_')
      ? `jotbrink_${rawToolName.slice('mindflow_'.length)}`
      : rawToolName;
    const args = (params.arguments ?? {}) as Record<string, unknown>;
    const resolved = bridgeBaseUrl
      ? { baseUrl: bridgeBaseUrl.replace(/\/+$/, ''), triedUrls: [bridgeBaseUrl.replace(/\/+$/, '')] }
      : await resolveBridgeBaseUrl();
    const base = resolved.baseUrl;
    const triedUrls = resolved.triedUrls;

    const jsonTextReply = (data: unknown): JsonRpcResponse => {
      const structured =
        data && typeof data === 'object' && !Array.isArray(data)
          ? (data as Record<string, unknown>)
          : { data };
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
          structuredContent: structured,
        },
      };
    };

    try {
      if (toolName === 'jotbrink_list_open_workbooks') {
        const res = await fetch(`${base}/api/bridge/workbooks`);
        return jsonTextReply(await res.json());
      }

      if (toolName === 'jotbrink_get_active_map') {
        const qs = new URLSearchParams();
        if (typeof args.workbookId === 'string' && args.workbookId.trim()) {
          qs.set('workbookId', args.workbookId.trim());
        }
        if (typeof args.sheetId === 'string' && args.sheetId.trim()) {
          qs.set('sheetId', args.sheetId.trim());
        }
        if (args.includeDetails === true) {
          qs.set('includeDetails', 'true');
        }
        const suffix = qs.toString() ? `?${qs.toString()}` : '';
        const res = await fetch(`${base}/api/bridge/state${suffix}`);
        return jsonTextReply(await res.json());
      }

      if (toolName === 'jotbrink_search_workbook') {
        const qs = new URLSearchParams();
        if (typeof args.workbookId === 'string' && args.workbookId.trim()) {
          qs.set('workbookId', args.workbookId.trim());
        }
        if (typeof args.query === 'string') qs.set('query', args.query);
        if (typeof args.preset === 'string') qs.set('preset', args.preset);
        if (typeof args.tagFilter === 'string' && args.tagFilter.trim()) {
          qs.set('tag', args.tagFilter.trim());
        }
        const res = await fetch(`${base}/api/bridge/search?${qs.toString()}`);
        return jsonTextReply(await res.json());
      }

      if (toolName === 'jotbrink_create_workbook') {
        const res = await fetch(`${base}/api/bridge/workbook/create`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...args, source: 'MCP Agent' }),
        });
        return jsonTextReply(await res.json());
      }

      if (toolName === 'jotbrink_export_canvas_snapshot') {
        const qs = new URLSearchParams();
        if (typeof args.workbookId === 'string' && args.workbookId.trim()) {
          qs.set('workbookId', args.workbookId.trim());
        }
        if (typeof args.sheetId === 'string' && args.sheetId.trim()) {
          qs.set('sheetId', args.sheetId.trim());
        }
        if (args.includeSvg === true) qs.set('includeSvg', 'true');
        if (args.saveToDisk === false) qs.set('saveToDisk', 'false');
        const res = await fetch(`${base}/api/bridge/snapshot?${qs.toString()}`);
        const data = (await res.json()) as Record<string, unknown>;
        const pngBase64 = typeof data.pngBase64 === 'string' ? data.pngBase64 : null;
        const { pngBase64: _omitB64, ...summaryObj } = data;
        const content: Array<Record<string, unknown>> = [
          { type: 'text', text: JSON.stringify(summaryObj, null, 2) },
        ];
        if (pngBase64) {
          content.push({
            type: 'image',
            data: pngBase64,
            mimeType: 'image/png',
          });
        }
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content,
            structuredContent: summaryObj,
          },
        };
      }

      if (toolName === 'jotbrink_apply_theme_palette') {
        const res = await fetch(`${base}/api/bridge/theme/palette`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...args, source: 'MCP Agent' }),
        });
        return jsonTextReply(await res.json());
      }

      if (toolName === 'jotbrink_manage_labels' && args.action === 'list') {
        const qs =
          typeof args.workbookId === 'string' && args.workbookId.trim()
            ? `?workbookId=${encodeURIComponent(args.workbookId.trim())}`
            : '';
        const res = await fetch(`${base}/api/bridge/labels${qs}`);
        return jsonTextReply(await res.json());
      }

      if (toolName === 'jotbrink_manage_ink_layers' && args.action === 'list') {
        const qs = new URLSearchParams();
        if (typeof args.workbookId === 'string' && args.workbookId.trim()) {
          qs.set('workbookId', args.workbookId.trim());
        }
        if (typeof args.sheetId === 'string' && args.sheetId.trim()) {
          qs.set('sheetId', args.sheetId.trim());
        }
        const suffix = qs.toString() ? `?${qs.toString()}` : '';
        const res = await fetch(`${base}/api/bridge/ink-layers${suffix}`);
        return jsonTextReply(await res.json());
      }

      const commandMap: Record<string, string> = {
        jotbrink_add_branches: 'add_markdown_branches',
        jotbrink_add_links: 'add_links',
        jotbrink_update_topic: 'update_topic',
        jotbrink_switch_view: 'switch_view',
        jotbrink_create_sheet: 'create_sheet',
        jotbrink_organize_topics: 'organize_topics',
        jotbrink_manage_labels: 'manage_labels',
        jotbrink_manage_annotations: 'manage_annotations',
        jotbrink_manage_ink_layers: 'manage_ink_layers',
      };

      const cmdType = commandMap[toolName];
      if (!cmdType) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `Unknown tool: ${rawToolName}` },
        };
      }

      const targetWorkbookId =
        typeof args.workbookId === 'string' && args.workbookId.trim()
          ? args.workbookId.trim()
          : undefined;

      const res = await fetch(`${base}/api/bridge/command`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: cmdType,
          source: 'MCP Agent',
          workbookId: targetWorkbookId,
          payload: args,
        }),
      });
      return jsonTextReply(await res.json());
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      const locale = resolveServerLocale();
      const triedList = triedUrls.join(', ');
      const message =
        locale === 'zh-TW'
          ? `無法連線至 Jotbrink 本機服務（已嘗試：${triedList}）：${errMsg}。請先啟動 Jotbrink（npm start 或 Jotbrink.vbs）。`
          : locale === 'zh-CN'
            ? `无法连接到 Jotbrink 本地服务（已尝试：${triedList}）：${errMsg}。请先启动 Jotbrink（npm start 或 Jotbrink.vbs）。`
            : `Unable to connect to local Jotbrink service (tried: ${triedList}): ${errMsg}. Please start Jotbrink first (npm start or Jotbrink.vbs).`;
      const errorPayload = {
        ok: false,
        code: 'APP_UNREACHABLE',
        url: base,
        triedUrls,
        message,
        detail: errMsg,
        hint: 'npm start / Jotbrink.vbs',
      };
      return {
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [
            {
              type: 'text',
              text: JSON.stringify(errorPayload, null, 2),
            },
          ],
          structuredContent: errorPayload,
        },
      };
    }
  }

  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${req.method}` },
  };
}

// Run as stdio MCP Server when executed directly (`node dist/mcp/server.mjs` or `npx tsx server/mcpServer.ts`)
function isDirectMcpEntry(): boolean {
  if (typeof process === 'undefined' || !process.argv[1]) return false;
  try {
    const selfPath = path.resolve(fileURLToPath(import.meta.url));
    const invokedPath = path.resolve(process.argv[1]);
    if (process.platform === 'win32') {
      return selfPath.toLowerCase() === invokedPath.toLowerCase();
    }
    return selfPath === invokedPath;
  } catch {
    return false;
  }
}

if (isDirectMcpEntry()) {
  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    void (async () => {
      try {
        const req = JSON.parse(trimmed) as JsonRpcRequest;
        const response = await handleMcpJsonRpcMessage(req);
        if (response) {
          process.stdout.write(`${JSON.stringify(response)}\n`);
        }
      } catch (err) {
        const errResp: JsonRpcResponse = {
          jsonrpc: '2.0',
          id: null,
          error: {
            code: -32700,
            message: err instanceof Error ? err.message : 'Invalid JSON-RPC message',
          },
        };
        process.stdout.write(`${JSON.stringify(errResp)}\n`);
      }
    })();
  });
}
