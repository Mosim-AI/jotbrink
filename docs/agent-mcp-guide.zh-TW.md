# Jotbrink — AI Agent 思維助手與本機 MCP v1.0 完整使用指南

[English](agent-mcp-guide.md) | **繁體中文**

本文件說明如何實際操作 Jotbrink 內建的 **3 種 AI Agent 協作通道**（方案 A 本機 CLI、方案 B MCP v1.0 反向接入、方案 C HTTP API 與 GUI 零摩擦交接），讓您選定 Agent 後立刻知道下一步怎麼做。

> [!TIP]
> 所有 Agent 設定與偏好都會自動儲存於 **`~/.jotbrink/settings.json`**（Windows：`C:\Users\<你的帳號>\.jotbrink\settings.json`，位於專案目錄以外），未來更新 Jotbrink 程式碼不會覆蓋您的設定。

---

## 快速總覽：我該用哪一種方式？

| 情境 | 推薦方式 | 適合工具 |
| :--- | :--- | :--- |
| **在 Jotbrink 裡選一個節點（或圈選塗鴉），按一顆按鈕讓本機 CLI 直接幫我發散／拆解／整理成新檔** | **方式 1：本機 CLI 直連（方案 A）** | Codex、OpenCode、Claude Code、Gemini CLI、Hermes、Kimi、Grok、Antigravity CLI、DSH、WorkBuddy CLI |
| **平常在 Agent 對話框聊天研究，聊完直接一句話叫 Agent 讀寫 Jotbrink 畫布或整理推文與塗鴉** | **方式 2：MCP v1.0 反向接入（方案 B，最強！）** | Codex、Claude Code、OpenCode、Antigravity、DSH、騰訊 WorkBuddy |
| **用 OpenAI 相容端點（含多模態 Vision）直接生成** | **方式 3A：HTTP OpenAI 相容 API（方案 C）** | DeepSeek API、OpenCode Server、OneAPI、豆包 Ark API |
| **用沒有開 CLI / MCP 的純視窗版 App** | **方式 3B：GUI 協作交接（方案 C）** | 任意桌面／網頁聊天機器人 |

---

## 方式 1：在 Jotbrink 側欄直接呼叫本機 CLI Agent（方案 A）

### Step 1：一鍵深度掃描本機 CLI 並自動填入（最推薦）
1. 切換到側欄中間分頁 **「Agent 設定」**，點擊最上方的藍色按鈕 **「🔍 深度掃描本機 CLI 並自動填入」**。
2. Jotbrink 會自動掃描系統 `PATH` 與常見 CLI 安裝目錄（`~/.local/bin`、`AppData/Roaming/npm`、`LocalAppData/hermes/bin`、`.cargo/bin`、Scoop、Python `Scripts` 等），偵測已安裝的工具與版本號，並**自動填入完整路徑與正確非互動參數**，同步存至 `~/.jotbrink/settings.json`。
3. 確認該 Agent 出現在 **「🟢 本機已就緒」** 分組後，可點擊卡片右側的 **「🧪 測試」** 按鈕驗證可正常回傳。

> [!WARNING]
> **避坑提醒**：純桌面版 GUI 軟體（如騰訊 WorkBuddy 桌面版、豆包 App）**切勿**將其桌面 `.exe` 填入 CLI 路徑（執行只會打開主視窗並卡到逾時），請改用下方的 **方式 2（MCP 反向接入）** 或 **方式 3B（GUI 協作交接）**。

### Step 2（僅自訂或未掃描到的 CLI 需要）：手動調整與讀取 `--help`
1. 在 **「Agent 設定」** 點擊 **「編輯」** 或 **「+ 新增」**。
2. 可先從上方 **「套用常見工具範本」** 下拉選單一鍵帶入標準參數與 `stdin` 勾選狀態（口訣：參數裡有寫 `{{prompt}}` 就不勾 `stdin`；沒寫如 `codex exec -` 就勾 `stdin`）。
3. 填入執行檔路徑後可按 **「📖 讀取 --help」** 直接查看該工具的參數說明，填妥後按 **「🧪 試跑測試」** 驗證再儲存。

### Step 3：選節點 → 選任務 → 派工 → 預覽插入（或整理為全新檔案）
1. 在畫布上點選目標節點。
2. 選擇任務類型（發散子主題、拆解執行任務、總結分支重點、長文轉心智圖、**✨ 畫布＋塗鴉整理新檔**、自訂指令）。
3. 點擊派工，於下方 **「Agent 回覆預覽」** 確認或微調 Markdown 後，點 **「插入至『…』」** 或 **「建立為全新檔案」**（隨時可按 `Ctrl+Z` 復原）。

---

## 方式 2：MCP v1.0 反向接入（讓外部 Agent 直接操作 Jotbrink）

### Step 1：保持 Jotbrink 運行並確認通道連線
1. 啟動 Jotbrink（正式版背景服務 `http://127.0.0.1:4173`，或開發模式 `http://127.0.0.1:5173`）。
2. 點右上角機器人圖示 → 切換到 **「MCP 反向接入」** 分頁，確認右上角亮起 **🟢「即時通道已連線」**。
3. 可點一次 **「測試」** 驗證畫布立刻熱更新長出分支（按 `Ctrl+Z` 即可還原）。

### Step 2：將 MCP 設定加入您的 Agent（只需設定一次）
直接點介面中的 **「複製 MCP 設定 JSON」**（會自動填入本機絕對路徑、`cwd` 與目前埠號），貼入對應 Agent 的 MCP 設定檔（如 Codex / Claude Code / OpenCode / Antigravity / DSH / WorkBuddy）：

**推薦配置（免 `npx`、免 `tsx`、可完全離線秒啟，執行 `npm run build` 或 `npm run build:mcp` 自動產生）**：

```json
{
  "mcpServers": {
    "jotbrink": {
      "command": "node",
      "args": [
        "<你的 Jotbrink 專案絕對路徑>/dist/mcp/server.mjs"
      ],
      "cwd": "<你的 Jotbrink 專案絕對路徑>",
      "env": {
        "JOTBRINK_URL": "http://127.0.0.1:4173"
      }
    }
  }
}
```

**開發模式替代配置（直接執行 TypeScript 原始碼）**：

```json
{
  "mcpServers": {
    "jotbrink": {
      "command": "npx",
      "args": [
        "tsx",
        "<你的 Jotbrink 專案絕對路徑>/server/mcpServer.ts"
      ],
      "cwd": "<你的 Jotbrink 專案絕對路徑>",
      "env": {
        "JOTBRINK_URL": "http://127.0.0.1:4173"
      }
    }
  }
}
```

> [!NOTE]
> - **Windows 無 `cwd` 支援的 Host 備案**：優先使用上方預編譯 `node <專案>\dist\mcp\server.mjs`（完全不依賴 `cwd` 與網路）；若堅持直跑 `.ts` 原始碼且 Host 不吃 `cwd`，請改填 `"command": "<專案>\\node_modules\\.bin\\tsx.cmd"`、`args: ["<專案>\\server\\mcpServer.ts"]`，或 `"command": "cmd"`、`args: ["/c", "npx", "tsx", "<專案>\\server\\mcpServer.ts"]`。
> - 正式背景服務預設埠為 **`4173`**；開發模式（`npm run dev`）為 **`5173`**。省略 `JOTBRINK_URL` 時會自動依序優先探測 `4173` 與 `5173`。舊版環境變數 `MINDFLOW_URL` 與 `mindflow_*` 工具名稱亦維持執行期向下相容。

### Step 3：Jotbrink MCP v1.0 全功能 15 支工具一覽

| 類別 | 工具名稱 | 用途說明 |
| :--- | :--- | :--- |
| **檔案與檢索** | `jotbrink_list_open_workbooks` | 列出所有開啟中與磁碟內的工作簿（含 `workbookId`、修訂號、畫布與塗鴉數） |
| | `jotbrink_get_active_map` | 讀取指定工作簿／畫布的 Markdown 大綱（含 X 推文正文）與節點屬性（`collapsed`、`callout`/`calloutText` 等）；`includeDetails=true` 附帶 `snapshot.annotations.{boundaries,summaries,relationships}`、`snapshot.labelStats` 與 `snapshot.inkAnalysis` |
| | `jotbrink_search_workbook` | 跨整份檔案所有畫布以關鍵字、條件（未完成任務／含連結／影片／備註）與 `#標籤` 精準搜尋節點（回傳 `totalMatches` 與 `matches[]`） |
| | `jotbrink_create_workbook` | 建立全新獨立 `.jotbrink.json` 檔案並可通知開啟中的 Jotbrink 開新分頁（`openInUi`，回傳 `commandId`、`revision`、`workbookId`、`deliveredClients`、`notifiedClients`） |
| | `jotbrink_create_sheet` | 在指定檔案新增畫布分頁，可直接以 Markdown 與指定架構建立整張心智圖。預設會自動切換為作用中分頁（`activate: true`）；傳入 `activate: false` 可停留原分頁，或後續搭配 `jotbrink_switch_view` 切換分頁。若同時傳入 `title` 與 Markdown `# H1`，`title` 為根節點且 `# H1` 成為根下子節點；省略 `title` 且僅有單一 `# H1` 時會吸收為畫布與根標題。 |
| **節點與結構** | `jotbrink_add_branches` | 於指定節點下無衝突插入多層 Markdown 分支（寫入前自動建立安全快照） |
| | `jotbrink_add_links` | 批次寫入網頁／YouTube／Bilibili／X 推文網址並自動觸發本機標題、縮圖與推文卡片擷取 |
| | `jotbrink_update_topic` | 單一或批次（`topicIds`）更新標題、備註、任務狀態、標籤、標記、樣式、標註氣泡、收合與邏輯圖側向 |
| | `jotbrink_organize_topics` | 移動節點換父層或調序（`move`；搬入已收合父節點時會依設計自動展開該父節點）、脫離為自由主題（`detach`）、建立自由主題（`add_floating`）或刪除（`delete`），回傳 `meta.*` |
| **標籤與標註** | `jotbrink_manage_labels` | 列出全檔標籤統計（`list`）、全檔同步更名並自動合併去重（`rename`）或移除標籤（`delete`） |
| | `jotbrink_manage_annotations` | 新增、更新或移除跨分支關聯線（`relationship`）、外框（`boundary`）與概要（`summary`） |
| **視圖與主題** | `jotbrink_switch_view` | 切換畫布架構（心智圖／左右邏輯圖／樹狀圖／樹狀表格）、折線／曲線、主題、手繪風、分頁或連結模式 |
| | `jotbrink_apply_theme_palette` | 依 HEX 色票或 Coolors 連結自動推導含 WCAG 對比保護的自訂主題，儲存於設定並立即套用至目標工作簿／畫布（回傳統一寫入回執 `commandId`、`revision`、`appliedOnServer`、`theme`；目標不存在時回 `ok: false`） |
| **多模態與塗鴉** | `jotbrink_export_canvas_snapshot` | 匯出「心智圖＋手繪塗鴉」合併 SVG／PNG：連線中有瀏覽器分頁時主動經 SSE 請求渲染最新 `revision` 的 PNG 並回傳 MCP `image` 與 `previewRevision`；無可用 PNG 時明確回傳 `pngUnavailable`（`no_browser_client`／`no_browser_preview`／`render_timeout`／`stale_preview`）與 `hint` |
| | `jotbrink_manage_ink_layers` | 列出（`analysis.layers`）／改名／顯隱／鎖定／調序／刪除塗鴉圖層，或由 AI 自動在指定節點周圍繪製方框／圓圈／箭頭標註（`meta.layerId`） |

> [!IMPORTANT]
> **L2 多視窗＋多 Agent 無衝突協同機制**：
> - 所有讀寫工具皆支援 `workbookId` 與 `sheetId`；省略時自動鎖定最後焦點檔案，絕不誤寫其他分頁。
> - 每檔獨立串行佇列＋樂觀鎖修訂號＋節點級 3-Way 合併確保多視窗與多 Agent 併發零衝突。
> - **唯一寫入成功判據為 `appliedOnServer: true`**：若寫入當下沒有瀏覽器視窗開著該檔，回應會顯示 `deliveredClients: 0` 並附帶 `warning` 提示；資料實際上已落盤，**請勿重複重試**，下次開啟或重整畫布就會呈現最新內容。
> - **即時通道健檢端點**：可呼叫 `GET /api/bridge/health` 查看 `version`、`bundle` 是否落後（`ready`/`mtime`/`stale`）、`exportsDir`、`previews[]`（修訂號與位元組數）、`clients[]`、`activeWorkbookId`、`openWorkbookIds` 與 `lastSeenAt`。
> - **OpenCode MCP 格式**：於右側「MCP 反向接入」分頁可一鍵切換 **標準格式（`mcpServers`）** 與 **OpenCode 格式（`mcp` ＋ `type: "local"`）** 並複製設定 JSON。
> - 每次外部 MCP 寫入前強制建立 `pre-mcp` 磁碟安全快照，畫布即時熱更新並納入 `Ctrl+Z` 復原堆疊。

---

## 方式 3A：OpenAI 相容 HTTP API（DeepSeek / OpenCode Server / 豆包 Ark）

1. 切到 **「Agent 設定」**，編輯 **「自訂 OpenAI 相容端點」**、**「DeepSeek 官方 API」** 或 **「豆包（火山方舟 Ark API）」**。
2. 填入 Base URL、Model / Endpoint ID 與 API Key（僅保存在 `~/.jotbrink/settings.json`）。
3. 儲存後即可在「派工與協作」中直接呼叫（並支援多模態傳圖整理塗鴉）。

---

## 方式 3B：GUI 零摩擦協作交接

1. 在畫布上選取目標節點，將工作 Agent 切換為 **「GUI 協作交接」**。
2. 點擊 **「複製任務包給 GUI Agent」**，貼至任意 AI 聊天視窗送出。
3. 複製 AI 回覆並貼入下方的 **「Agent 回覆預覽」** 框，點擊 **「插入至『…』」** 或 **「建立為全新檔案」** 即可自動解析成多層節點、連結、任務方塊與 `#標籤`。
