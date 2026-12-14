import readline from 'node:readline';
import { pathToFileURL } from 'node:url';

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

export const JOTBRINK_MCP_TOOLS = [
  {
    name: 'jotbrink_list_open_workbooks',
    description:
      '列出目前 Jotbrink 所有開啟中與本機磁碟中的心智圖檔案清單（含 workbookId、目前焦點檔案、已開啟視窗數、畫布數、塗鴉圖層數、標籤數與版本號 revision）。',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'jotbrink_get_active_map',
    description:
      '讀取 Jotbrink 指定檔案（省略 workbookId 時為焦點檔案）與指定畫布（可選 sheetId）的完整 Markdown 大綱、選取節點、所有分頁清單、節點屬性（標籤/任務/標記/備註/連結/自由主題/邏輯側向）；設 includeDetails=true 可一次讀回外框、概要、關聯線、全檔標籤統計與塗鴉空間分析。',
    inputSchema: {
      type: 'object',
      properties: {
        workbookId: {
          type: 'string',
          description: '選填：指定要讀取的工作簿 ID（省略時自動鎖定目前焦點檔案）',
        },
        sheetId: {
          type: 'string',
          description: '選填：指定畫布分頁 ID（省略時為目前作用中畫布）',
        },
        includeDetails: {
          type: 'boolean',
          description: '選填：為 true 時附帶外框／概要／關聯線、全檔標籤統計與塗鴉語意分析（預設 false）',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'jotbrink_search_workbook',
    description:
      '跨整份檔案所有畫布進行關鍵字搜尋與條件篩選（任務未完成、含連結、含影片、含備註、特定 #標籤），快速鎖定符合的節點 ID 與所屬畫布。',
    inputSchema: {
      type: 'object',
      properties: {
        workbookId: { type: 'string', description: '選填：目標工作簿 ID' },
        query: { type: 'string', description: '選填：關鍵字（比對標題、備註、連結與標籤）' },
        preset: {
          type: 'string',
          enum: ['all', 'has-link', 'has-video', 'has-task', 'task-todo', 'has-note'],
          description: '選填：條件篩選器（預設 all）',
        },
        tagFilter: {
          type: 'string',
          description: '選填：篩選包含特定標籤的節點（可帶或不帶 #）',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'jotbrink_create_workbook',
    description:
      '建立一份全新的獨立 Jotbrink 心智圖檔案（.jotbrink.json），落盤至 ~/.jotbrink/workbooks/ 並自動通知開啟中的 Jotbrink 介面開啟新分頁。非常適合「AI 整理塗鴉／筆記成全新檔案」工作流！',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: '新心智圖檔案名稱' },
        markdown: {
          type: 'string',
          description: '選填：直接以 Markdown 標題與多層無序清單建立整棵心智圖內容',
        },
        sheetTitle: { type: 'string', description: '選填：第一張畫布分頁名稱（預設 畫布 1）' },
        structure: {
          type: 'string',
          enum: ['mind-map', 'logic-right', 'logic-left', 'tree-chart', 'tree-table'],
          description: '選填：初始架構（預設 mind-map）',
        },
        logicLineStyle: {
          type: 'string',
          enum: ['elbow', 'curve'],
          description: '選填：邏輯圖連線樣式（elbow 折線／curve 曲線）',
        },
        themeId: { type: 'string', description: '選填：套用內建或自訂主題 ID' },
        openInUi: {
          type: 'boolean',
          description: '選填：建立後是否自動在已開啟的 Jotbrink 視窗開新分頁顯示（預設 true）',
        },
      },
      required: ['name'],
    },
  },
  {
    name: 'jotbrink_create_sheet',
    description: '在指定 Jotbrink 檔案新增一張畫布分頁，並可選擇直接以 Markdown 與指定架構建立整張新心智圖。',
    inputSchema: {
      type: 'object',
      properties: {
        workbookId: { type: 'string', description: '選填：目標工作簿 ID' },
        title: { type: 'string', description: '新畫布名稱' },
        markdown: { type: 'string', description: '可選：直接填入新畫布的 Markdown 樹狀內容' },
        structure: {
          type: 'string',
          enum: ['mind-map', 'logic-right', 'logic-left', 'tree-chart', 'tree-table'],
          description: '可選：新畫布架構',
        },
      },
      required: ['title'],
    },
  },
  {
    name: 'jotbrink_add_branches',
    description:
      '在 Jotbrink 指定檔案（與可選畫布 sheetId）的指定節點下，透過伺服器權威佇列無衝突插入多層 Markdown 清單或標題分支，寫入前自動建立還原快照。',
    inputSchema: {
      type: 'object',
      properties: {
        workbookId: { type: 'string', description: '選填：目標工作簿 ID' },
        sheetId: { type: 'string', description: '選填：目標畫布 ID' },
        markdown: { type: 'string', description: '欲新增的多層 Markdown 條列或標題內容' },
        parentTopicId: { type: 'string', description: '目標父節點 ID（省略時使用目前選取節點）' },
      },
      required: ['markdown'],
    },
  },
  {
    name: 'jotbrink_add_links',
    description:
      '將一或多個網頁／YouTube／Bilibili 影片網址精準寫入 Jotbrink 指定節點下，自動觸發本機擷取標題與影片縮圖。',
    inputSchema: {
      type: 'object',
      properties: {
        workbookId: { type: 'string', description: '選填：目標工作簿 ID' },
        sheetId: { type: 'string', description: '選填：目標畫布 ID' },
        urls: { type: 'array', items: { type: 'string' }, description: 'HTTP/HTTPS 網址陣列' },
        parentTopicId: { type: 'string', description: '目標父節點 ID（省略時使用目前選取節點）' },
      },
      required: ['urls'],
    },
  },
  {
    name: 'jotbrink_update_topic',
    description:
      '更新單一節點（topicId）或批次更新多個節點（topicIds）的標題、Markdown 備註、任務狀態、新增/移除標籤、標記（優先級/符號）、視覺樣式（底色/字色/粗斜體/形狀）、標註氣泡（callout）、收合狀態或邏輯圖左右側向。',
    inputSchema: {
      type: 'object',
      properties: {
        workbookId: { type: 'string', description: '選填：目標工作簿 ID' },
        sheetId: { type: 'string', description: '選填：目標畫布 ID' },
        topicId: { type: 'string', description: '單一目標節點 ID（省略時使用目前選取節點）' },
        topicIds: {
          type: 'array',
          items: { type: 'string' },
          description: '批次目標節點 ID 陣列（傳入時會一次套用至所有指定節點）',
        },
        title: { type: 'string', description: '新標題（單節點更新時生效）' },
        note: { type: 'string', description: 'Markdown 備註內容（傳空字串可清空）' },
        taskStatus: {
          type: 'string',
          enum: ['none', 'todo', 'in-progress', 'done'],
          description: '任務進度狀態',
        },
        addLabels: { type: 'array', items: { type: 'string' }, description: '要新增的標籤陣列' },
        removeLabels: { type: 'array', items: { type: 'string' }, description: '要移除的標籤陣列' },
        addMarkers: {
          type: 'array',
          items: { type: 'string' },
          description: '要新增的標記 ID（如 priority-1..7, star, flag, idea, fire, check, warn, pin, heart）',
        },
        removeMarkers: { type: 'array', items: { type: 'string' }, description: '要移除的標記 ID' },
        setMarkers: { type: 'array', items: { type: 'string' }, description: '直接覆寫節點標記清單' },
        style: {
          type: ['object', 'null'],
          description: '節點樣式覆寫（傳 null 可重設為主題預設）',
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
          description: '附掛在節點上的標註氣泡（傳 null 可移除）',
          properties: {
            text: { type: 'string' },
            bgColor: { type: 'string' },
            textColor: { type: 'string' },
          },
        },
        collapsed: { type: 'boolean', description: '是否收合子樹' },
        logicSide: {
          type: ['string', 'null'],
          enum: ['left', 'right', null],
          description: '邏輯圖下單獨指定此主分支展開方向（傳 null 恢復跟隨全圖）',
        },
      },
    },
  },
  {
    name: 'jotbrink_organize_topics',
    description:
      '心智圖結構重組工具：移動節點換父節點或調整同層順序（move）、將分支脫離為自由主題（detach）、建立新自由主題與子樹（add_floating）、或刪除指定節點（delete，寫入前自動建立還原快照）。',
    inputSchema: {
      type: 'object',
      properties: {
        workbookId: { type: 'string', description: '選填：目標工作簿 ID' },
        sheetId: { type: 'string', description: '選填：目標畫布 ID' },
        action: {
          type: 'string',
          enum: ['move', 'detach', 'add_floating', 'delete'],
          description: '結構整理操作種類',
        },
        topicId: { type: 'string', description: '單一來源節點 ID' },
        topicIds: { type: 'array', items: { type: 'string' }, description: '多節點 ID 陣列（適用 move / delete）' },
        targetTopicId: { type: 'string', description: 'move 目標節點 ID' },
        placement: {
          type: 'string',
          enum: ['child', 'before', 'after'],
          description: 'move 放置位置（預設 child）',
        },
        side: { type: 'string', enum: ['left', 'right'], description: '掛至根節點時指定左右側' },
        title: { type: 'string', description: 'add_floating 時的自由主題標題' },
        markdown: { type: 'string', description: 'add_floating 時可選的子樹 Markdown 內容' },
        x: { type: 'number', description: 'detach / add_floating 的世界 X 座標' },
        y: { type: 'number', description: 'detach / add_floating 的世界 Y 座標' },
      },
      required: ['action'],
    },
  },
  {
    name: 'jotbrink_manage_labels',
    description:
      '全檔標籤治理工具：列出跨所有畫布的標籤統計（list）、將錯字或舊標籤全檔同步更名並自動合併去重（rename，如 fee → free）、或從全檔所有節點一次移除標籤（delete）。',
    inputSchema: {
      type: 'object',
      properties: {
        workbookId: { type: 'string', description: '選填：目標工作簿 ID' },
        action: {
          type: 'string',
          enum: ['list', 'rename', 'delete'],
          description: '操作類型',
        },
        oldLabel: { type: 'string', description: 'rename 時的舊標籤名稱' },
        newLabel: { type: 'string', description: 'rename 時的新標籤名稱（若已存在會自動合併去重）' },
        label: { type: 'string', description: 'delete 時要移除的標籤名稱' },
      },
      required: ['action'],
    },
  },
  {
    name: 'jotbrink_manage_annotations',
    description:
      '新增、更新或移除心智圖視覺語意元素：跨分支關聯線（relationship）、模組外框（boundary）與分支概要（summary）。',
    inputSchema: {
      type: 'object',
      properties: {
        workbookId: { type: 'string', description: '選填：目標工作簿 ID' },
        sheetId: { type: 'string', description: '選填：目標畫布 ID' },
        kind: {
          type: 'string',
          enum: ['relationship', 'boundary', 'summary'],
          description: '視覺元素類型',
        },
        action: {
          type: 'string',
          enum: ['add', 'update', 'remove'],
          description: '操作類型（預設 add）',
        },
        id: { type: 'string', description: 'update / remove 時的元素 ID' },
        sourceTopicId: { type: 'string', description: 'relationship 起點節點 ID' },
        targetTopicId: { type: 'string', description: 'relationship 終點節點 ID' },
        topicId: { type: 'string', description: 'boundary 要框選的主題 ID' },
        parentTopicId: { type: 'string', description: 'summary 所屬父節點 ID' },
        range: {
          type: 'array',
          items: { type: 'number' },
          description: 'summary 涵蓋子節點索引 [start, end]（省略時涵蓋全部子節點）',
        },
        title: { type: 'string', description: '關聯線／外框／概要文字標籤' },
        color: { type: 'string', description: '顏色 HEX' },
        strokeColor: { type: 'string', description: 'boundary 邊框色' },
        fillColor: { type: 'string', description: 'boundary 填底色' },
        dashed: { type: 'boolean', description: '是否虛線' },
        arrowMode: { type: 'string', enum: ['end', 'both', 'none'], description: 'relationship 箭頭模式' },
      },
      required: ['kind', 'action'],
    },
  },
  {
    name: 'jotbrink_switch_view',
    description:
      '切換 Jotbrink 指定檔案的畫布架構（含心智圖、左／右邏輯圖、樹狀圖、樹狀表格）、邏輯圖折線／曲線、套用主題、手繪風、切換作用中畫布分頁（sheetId）或連結顯示模式。',
    inputSchema: {
      type: 'object',
      properties: {
        workbookId: { type: 'string', description: '選填：目標工作簿 ID' },
        sheetId: { type: 'string', description: '選填：切換作用中畫布分頁 ID' },
        structure: {
          type: 'string',
          enum: ['mind-map', 'logic-right', 'logic-left', 'tree-chart', 'tree-table'],
        },
        logicLineStyle: {
          type: 'string',
          enum: ['elbow', 'curve'],
          description: '邏輯圖連線風格（折線／曲線）',
        },
        themeId: { type: 'string', description: '內建或自訂色票主題 ID' },
        handDrawn: { type: 'boolean', description: '是否啟用手繪草圖風格' },
        linkDisplayMode: {
          type: 'string',
          enum: ['inherit', 'both', 'title-only', 'thumbnail-only', 'url-raw'],
        },
      },
    },
  },
  {
    name: 'jotbrink_export_canvas_snapshot',
    description:
      '【Phase 12 多模態整理核心】匯出目前畫布「心智圖＋手繪塗鴉圖層」合併快照：自動輸出本機 SVG／PNG 圖片檔路徑（若有 PNG 預覽會直接以 MCP image 回傳）、完整 Markdown 大綱，以及「空間幾何塗鴉解析報告」（明確告訴你每個紅圈／方框圈住了哪幾個節點、每條塗鴉箭頭從哪個節點指向哪個節點）。',
    inputSchema: {
      type: 'object',
      properties: {
        workbookId: { type: 'string', description: '選填：目標工作簿 ID' },
        sheetId: { type: 'string', description: '選填：指定畫布 ID' },
        includeSvg: {
          type: 'boolean',
          description: '選填：是否於回應 JSON 中內嵌完整 SVG 原始碼（預設 false，僅輸出檔案路徑）',
        },
        saveToDisk: {
          type: 'boolean',
          description: '選填：是否同步儲存快照檔至 ~/.jotbrink/exports/（預設 true）',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'jotbrink_manage_ink_layers',
    description:
      '管理畫布塗鴉圖層：列出所有圖層與空間分析（list）、改名（rename）、顯隱（set_visibility）、鎖定（set_lock）、調整上下層級（reorder）、刪除或清空（delete / clear_all），或由 AI 自動在指定節點周圍繪製方框／圓圈／箭頭標註圖層（add_annotation_layer）。',
    inputSchema: {
      type: 'object',
      properties: {
        workbookId: { type: 'string', description: '選填：目標工作簿 ID' },
        sheetId: { type: 'string', description: '選填：目標畫布 ID' },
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
        layerId: { type: 'string', description: '目標塗鴉圖層 ID' },
        name: { type: 'string', description: 'rename 或 add_annotation_layer 時的圖層名稱' },
        visible: { type: 'boolean', description: 'set_visibility 目標值' },
        locked: { type: 'boolean', description: 'set_lock 目標值' },
        direction: { type: 'string', enum: ['up', 'down'], description: 'reorder 移動方向' },
        shape: {
          type: 'string',
          enum: ['rect', 'circle', 'arrow'],
          description: 'add_annotation_layer 形狀（方框／圓圈／箭頭）',
        },
        topicIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'add_annotation_layer (rect/circle) 要框選涵蓋的節點 ID 清單',
        },
        fromTopicId: { type: 'string', description: 'add_annotation_layer (arrow) 起點節點 ID' },
        toTopicId: { type: 'string', description: 'add_annotation_layer (arrow) 終點節點 ID' },
        color: { type: 'string', description: '塗鴉顏色 HEX（預設 #EF4444）' },
        dashed: { type: 'boolean', description: '是否使用虛線' },
        arrowMode: { type: 'string', enum: ['none', 'end', 'both'] },
        fillOpacity: { type: 'number', description: '方框／圓圈填底透明度（0 ~ 0.5）' },
      },
      required: ['action'],
    },
  },
  {
    name: 'jotbrink_apply_theme_palette',
    description:
      '依指定的 HEX 色票陣列（或 Coolors 連結）自動推導 WCAG 對比保護的自訂色票主題，儲存至 ~/.jotbrink/settings.json 並立即套用於目標心智圖畫布。',
    inputSchema: {
      type: 'object',
      properties: {
        workbookId: { type: 'string', description: '選填：目標工作簿 ID' },
        sheetId: { type: 'string', description: '選填：目標畫布 ID' },
        name: { type: 'string', description: '新自訂主題名稱' },
        palette: {
          oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
          description: 'HEX 色碼陣列（如 ["#264653","#2A9D8F","#E9C46A"]）或 Coolors 網址',
        },
        isDark: { type: 'boolean', description: '是否為深色基底（預設 false）' },
        variant: {
          type: 'string',
          enum: ['balanced', 'vibrant', 'soft', 'contrast', 'reversed'],
          description: '配色策略變體（預設 balanced）',
        },
      },
      required: ['palette'],
    },
  },
];

async function resolveBridgeBaseUrl(): Promise<string> {
  const envUrl = process.env.JOTBRINK_URL ?? process.env.MINDFLOW_URL;
  if (envUrl) {
    return envUrl.replace(/\/+$/, '');
  }
  for (const candidate of ['http://127.0.0.1:5173', 'http://127.0.0.1:4173']) {
    try {
      const res = await fetch(`${candidate}/api/bridge/status`, {
        signal: AbortSignal.timeout(1200),
      });
      if (res.ok) return candidate;
    } catch {
      // try next port
    }
  }
  return 'http://127.0.0.1:5173';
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
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: {
          tools: {},
        },
        serverInfo: {
          name: 'jotbrink-mcp',
          version: '1.0.0',
        },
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
      result: { tools: JOTBRINK_MCP_TOOLS },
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
    const base = bridgeBaseUrl ?? (await resolveBridgeBaseUrl());

    const jsonTextReply = (data: unknown): JsonRpcResponse => ({
      jsonrpc: '2.0',
      id,
      result: {
        content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
      },
    });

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
          result: { content },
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
      return {
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [
            {
              type: 'text',
              text: `無法連線至 Jotbrink 本機服務（${base}）：${err instanceof Error ? err.message : String(err)}。請確認 Jotbrink 已啟動。`,
            },
          ],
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

// Run as stdio MCP Server when executed directly (`npx tsx server/mcpServer.ts`)
const isDirectEntry =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectEntry) {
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
