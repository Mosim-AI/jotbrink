<p align="center">
  <img src="public/icons/icon-512.png" alt="Jotbrink Logo" width="88" height="88" />
</p>

<h1 align="center">Jotbrink — Local-First 智慧心智圖與 AI 視覺思考工作站</h1>

<p align="center">
  <a href="README.md">English</a> | <strong>繁體中文</strong>
</p>

<p align="center">
  <a href="https://github.com/Mosim-AI/jotbrink/actions/workflows/ci.yml"><img src="https://github.com/Mosim-AI/jotbrink/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-blue.svg" alt="License: AGPL-3.0" /></a>
  <a href="COMMERCIAL-LICENSE.md"><img src="https://img.shields.io/badge/Commercial%20License-Available-indigo.svg" alt="Commercial License" /></a>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-24%20LTS-339933.svg" alt="Node.js 24 LTS" /></a>
  <a href="docs/agent-mcp-guide.zh-TW.md"><img src="https://img.shields.io/badge/MCP%20v1.0-15%20Tools-7C3AED.svg" alt="MCP v1.0" /></a>
</p>

<p align="center">
  <img src="docs/assets/social-preview.png" alt="Jotbrink — Local-First 智慧心智圖與 15 支 MCP v1.0 工作站" width="100%" />
</p>

---

**Jotbrink**（由 **Mosim-AI** 打造）是一套以 **本機優先（Local-First）** 為核心的全功能智慧心智圖與視覺思考工作站，內建 **15 支 MCP v1.0 工具**、多人即時手繪塗鴉協作與跨平台 PWA，支援 Windows、macOS、Linux 與手機／大摺疊屏即時協同作業。

### 核心亮點
- **多結構與自由排版**：心智圖、向右／向左邏輯圖（圓角折線／曲線、單支與全圖翻轉）、樹狀圖、樹狀表格、大綱視圖、自由主題、主節點自由拖曳與 MindNode 風格排序／動態吸附關聯線、背景網格吸附、外框／概要／標註氣泡，並支援 **雙檔左右並排（`Alt+S`）、Markdown 富文本筆記並排（`Alt+N`）、版本歷史自動快照（`Alt+H`）、專注／演說／聚焦模式（`Alt+Z` / `F5` / `F6`）** 與多格式匯出（`.xmind` 雙向讀寫／自包含 **HTML**／PNG 2x·3x／向量 SVG／PDF／Markdown／OPML／JSON）。Markdown 筆記窗格可與雙檔或插件視圖分屏並存；回到單格畫布（工作簿分頁「單格」，或在筆記已開啟時按 `Alt+S`）時仍可保留筆記窗格。
- **智慧剪貼簿貼上規則**：
  - **`Ctrl+V`（Mac `⌘+V`）**：貼上一般網頁、YouTube／Bilibili 影片、Instagram／Facebook／Threads 或 X 推文連結時，**一律新增為選中節點的下一層子節點**（絕不覆蓋原節點；選中主節點時亦可直接覆蓋）；貼上圖片／截圖**預設也新增為子節點**（可於全局設定切換為附掛）；多層 Markdown 條列自動解析為子樹。
  - **節點連結**：在本機 `127.0.0.1`／`::1` 開啟時，以一般左鍵點擊節點上的 `http://` 或 `https://` 連結會交由系統預設瀏覽器開啟；區網或行動裝置協作端則改以應用程式內新分頁開啟。
  - **`Ctrl+Shift+V`（Mac `⌘+Shift+V`）**：將單張圖片或單一網址／推文**直接附掛於選中節點本身**（圖片亦可直接拖曳至節點上附掛）。
- **原生社群預覽與 X / Twitter 嵌入推文卡片**：支援 X / Twitter 離線推文卡片（長文、附圖、引用推文、多選批次寬度／樣式調整）與 Instagram／Facebook／Threads 縮圖預覽，支援畫布上方直接塗鴉批註、全文搜尋、SVG 匯出與 AI Agent 一鍵整理。
- **全介面整體配色連動＋自由字體與雙欄設定**：OpenCode 風格雙欄設定視窗（含內建更新檢查與安全一鍵更新）、自訂色票主題產生器（WCAG 對比保護＋全站 UI 配色連動），並支援內建字體組、本機系統字體與自訂 `.ttf/.woff2` 字體匯入。
- **插件與市集**：於「全局偏好、外觀與快捷鍵設定」→「插件與市集」安裝並管理擴充插件。已啟用且提供工作區視圖的插件，可從頂端工具列「插件視圖」選單（「已安裝的插件視圖」）進入，或在「已安裝」分頁點「開啟」；切換為「已停用」會隱藏工具列入口並停用該插件視圖。
- **完整可自訂快捷鍵總表**：全局設定內建 35 項完整快捷鍵查詢與點擊錄製、瀏覽器保留鍵防護、衝突偵測與一鍵還原，並以實體鍵位 `e.code` 完整相容 Windows `Ctrl` 與 macOS `⌘ / ⌥`。
- **多人即時協作＋PureRef 極簡浮動塗鴉**：WebSocket 雙向即時同步浮動箭頭游標、節點編輯鎖與世界座標塗鴉圖層，協作彈窗內建 **區網／Tailscale Serve（自動保護 `:443`）／Cloudflare Quick Tunnel 三模式一鍵控制** 與離線 SVG QR Code。
- **AI Agent 與 MCP v1.0（15 支全功能工具）**：支援預編譯獨立 `dist/mcp/server.mjs`、標準 `mcpServers` 與 OpenCode `mcp` 範本一鍵切換、即時請求瀏覽器渲染 PNG 快照、本機 CLI 自動偵測（Codex / OpenCode / Claude Code / Gemini CLI / DSH 等）即時同步讀寫。
- **多語系介面與可擴充語言包（English / 繁體中文 / 简体中文）**：首次開啟依瀏覽器語系智慧偵測（`auto`：`zh-TW`/`zh-HK`/`zh-Hant` → 繁體中文；`zh-CN`/`zh-SG`/`zh-Hans` → 简体中文；其餘 → English），可於「全局設定」或指令面板（`Ctrl+K`）一鍵即時切換，涵蓋全部介面、8 套三語範本、歡迎工作簿與 15 支 MCP 工具說明（支援 `JOTBRINK_LOCALE=zh-TW` / `zh-CN`），並內建標準 JSON **語言包 v1** 匯出範本與本機匯入（詳見 [`docs/i18n-language-pack-spec.zh-TW.md`](docs/i18n-language-pack-spec.zh-TW.md)）。
- **無黑框獨立桌面視窗**：Windows 零黑框背景啟動＋Chrome／Edge／Brave 原生 `--app=` 獨立視窗與專屬 `.ico` 桌面／工作列捷徑；手機與摺疊屏支援獨立全螢幕 PWA 安裝與離線快取。

---

## 一、資料存放位置與舊版無痛遷移

Jotbrink 將 **「程式碼」與「個人資料」完全分離**（個人資料目錄 `workbooks/`、`settings.json`、`history/`、`exports/` 亦可透過環境變數 `JOTBRINK_CONFIG_DIR` 自訂位置）：

| 平台 | 預設資料夾位置 | 內容 |
| :--- | :--- | :--- |
| **Windows** | `C:\Users\<你的帳號>\.jotbrink\` | 個人資料：`workbooks/`（`.jotbrink.json` 心智圖）、`settings.json`（自訂主題／快捷鍵／Agent 與協作設定）、`history/`（版本快照）、`exports/`（快照匯出）；本機執行檔：`app-profile/`（獨立視窗 Chromium 設定檔）、`logs/server.log`、`server.pid.json` |
| **macOS** | `~/.jotbrink/`（`/Users/<你的帳號>/.jotbrink/`） | 個人資料同上（與 Windows 格式 100% 互通）與 `server.pid.json`（無 Windows 專用的 `app-profile/`；前景啟動預設不產生 `logs/server.log`） |
| **Linux** | `~/.jotbrink/`（`/home/<你的帳號>/.jotbrink/`） | 同 macOS，個人資料與 Windows / macOS 100% 互通 |

> **舊版 `~/.mindflow/` 自動非破壞式遷移**：若您先前使用過早期版本，首次啟動 Jotbrink 時系統會自動將 `~/.mindflow/` 內的 `workbooks/`、`settings.json`、`history/`、`exports/` **複製**一份至 `~/.jotbrink/`，**絕不會修改或刪除原本的 `~/.mindflow/` 資料夾**。既有 `.mindflow.json` 檔案、`MINDFLOW_CONFIG_DIR`、`MINDFLOW_URL` 與 `mindflow_*` MCP 工具別名也全面向下相容。
>
> **跨機搬移注意**：將資料從舊電腦搬到新電腦（特別是 **Windows ↔ MacBook**）時，**只需要複製 `workbooks/`、`settings.json`（及選配的 `history/`）**；**請略過 `app-profile/`**（Windows 獨立視窗專用的 Chromium 快取）、**`logs/`** 與 **`server.pid.json`**。

---

## 二、安裝與啟用方式

### 1. Windows 安裝與啟用

#### 步驟 1：取得專案檔
- 透過 Git clone 或複製專案至固定位置（例如 `D:\Apps\jotbrink`）；手動複製時請略過 `node_modules/` 與 `dist/`。
- *(選配)* 若要從舊電腦搬移資料，只複製 `workbooks/`、`settings.json`（與選配的 `history/`）至新電腦的 `C:\Users\<帳號>\.jotbrink\`。

#### 步驟 2：安裝環境（只需一次）
- 請安裝 [Node.js 24 LTS](https://nodejs.org/)（預設），亦支援 22 LTS 的 22.13.0 以上版本。已結束 Node 20 支援。
- 確保電腦有 **Chrome**、**Edge** 或 **Brave**（Windows 已內建 Edge）。

#### 步驟 3：建立桌面捷徑與初次啟用（只需一次）
1. 進入專案資料夾，雙擊 `install-desktop-shortcut.bat` → 自動在桌面與開始功能表建立帶專屬 `.ico` 圖示的捷徑（若想連同區網模式捷徑也放在桌面，可執行 `install-desktop-shortcut.bat --with-lan`）。
2. 雙擊桌面上的 **`Jotbrink`**（或專案內的 `Jotbrink.vbs`）：
   - 第一次因缺少 `node_modules` 與 `dist`，會自動彈出一次建置視窗完成 `npm ci` 與 `npm run build`，完成後即自動切入無黑框獨立 App 視窗。

#### 步驟 4：日常啟用、區網分享與關閉
- **日常開啟**：雙擊桌面 **`Jotbrink`**（無黑框，冷啟動 ~2 秒，已啟動時 0.25 秒秒開）。可於 Windows 開始功能表搜尋 **`Jotbrink`** → 右鍵 → **「釘選到工作列」**。
- **開啟區網／手機共享**：從開始功能表 `Jotbrink` 資料夾點 **`Jotbrink（區網手機共享）`**，或雙擊專案內 `Jotbrink-LAN.vbs`（首次若跳出 Windows 防火牆請允許「私人網路」）。即使本機模式已在背景運行，直接點擊也會**自動安全重啟並無縫升級為區網模式（`0.0.0.0`）**。*(若想退回僅限本機 `127.0.0.1`，先執行 `stop-jotbrink.bat` 再重開桌面 `Jotbrink`。)*
- **徹底關閉背景服務**：雙擊 `stop-jotbrink.bat`、開始功能表點 **`停止 Jotbrink 背景服務`**，或於 Jotbrink 右上「全局設定」底部點 **「關閉背景服務」**。
- *(終端除錯需求)*：亦可使用 `start-jotbrink.bat`（前景保留黑框看即時 log；加 `--lan` 開區網）。

---

### 2. macOS 安裝與啟用

1. 安裝 [Node.js 24 LTS](https://nodejs.org/)，亦支援 22.13.0 以上的 22.x。
2. 初次授權啟動腳本（只需一次）：
   ```bash
   cd /你的路徑/jotbrink
   chmod +x start-jotbrink.command
   xattr -dr com.apple.quarantine start-jotbrink.command 2>/dev/null || true
   ```
3. **日常開啟**：在 Finder 雙擊 `start-jotbrink.command`（或在終端執行 `./start-jotbrink.command`）；區網共享請加 `--lan`。
4. **釘選成獨立 Mac App 視窗**：用 Chrome 開啟 `http://127.0.0.1:4173/` → 右上角 `⋮` →「將網頁安裝為應用程式…」，並將圖示拖至 Dock（使用前先執行 `start-jotbrink.command` 啟動本機伺服器）。
5. **關閉服務**：於終端機按 `Ctrl + C`，或在全局設定底部點「關閉背景服務」。

---

### 3. Linux（Ubuntu / Debian，支援 x86_64 與 ARM64）安裝與啟用

1. 安裝 **Node.js 24 LTS**（Ubuntu 預設 `apt` 套件庫版本通常偏舊，建議使用 `nvm` 或 NodeSource 安裝）：
   ```bash
   # 範例：透過 nvm 安裝 Node.js 24 LTS（同時支援 x86_64 與 ARM64）
   curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
   source ~/.bashrc
   nvm install 24
   ```
2. 下載專案並啟動（首次執行會自動完成 `npm ci` 與 `npm run build`）：
   ```bash
   git clone https://github.com/Mosim-AI/jotbrink.git
   cd jotbrink
   chmod +x start-jotbrink.command
   ./start-jotbrink.command
   ```
   - 亦可直接執行 `npm ci && npm run build && npm start`。
   - **無螢幕主機（SSH）／區網或 Tailscale HTTP 直連**：請改用 `./start-jotbrink.command --lan`（或 `HOST=0.0.0.0 npm start`），讓服務監聽 `0.0.0.0:4173`。
3. **桌面獨立視窗（選配）**：若於 Linux 桌面環境使用 Chrome / Chromium，開啟 `http://127.0.0.1:4173/` → 右上角 `⋮` →「將網頁安裝為應用程式…」。
4. **24H 背景常駐（選配）**：
   - **Docker Compose（推薦）**：`cd deploy && docker compose up -d --build`（請從乾淨的建置目錄執行，預設只發布至主機回環位址，資料持久化於 `./deploy/jotbrink-data/`，詳見 [`deploy/MOBILE-REMOTE-GUIDE.md`](deploy/MOBILE-REMOTE-GUIDE.md)）。
   - **systemd 背景服務**：可自行建立 `~/.config/systemd/user/jotbrink.service` 執行 `npm start`（搭配 `Environment=HOST=0.0.0.0`）實現開機常駐。
5. **關閉服務**：前景終端按 `Ctrl + C`，或在全局設定底部點「關閉背景服務」；Docker 模式請於 `deploy/` 執行 `docker compose down`。

---

### 4. 手機／摺疊屏 PWA 與外部夥伴即時協同

手機與外部夥伴無需安裝程式碼，只需用瀏覽器連上主機即可雙向即時協作：

- **情境 A：同 Wi-Fi 區網直連** — 啟動區網模式（`Jotbrink-LAN.vbs` 或 `./start-jotbrink.command --lan`）→ 在電腦版右上「協作」彈窗複製區網網址（如 `http://192.168.x.x:4173`）→ 手機 Chrome 開啟即同步。
- **情境 B：外出 5G 遠端協作 ＋ 全螢幕獨立 PWA（推薦，零月費）** — 電腦與手機安裝 [Tailscale](https://tailscale.com/) 並登入同一帳號，以預設本機模式啟動 Jotbrink，在「協作」啟動 Tailscale Serve 並複製完整 HTTPS 網址（保留非預設埠） → 手機 Chrome 開啟 →「安裝應用程式」。詳見 [`deploy/MOBILE-REMOTE-GUIDE.md`](deploy/MOBILE-REMOTE-GUIDE.md)。
- **情境 C　臨時外部會議**　主機安裝 `cloudflared`，在「協作」選「一鍵開啟臨時連結」，自動管理本次 HTTPS 來源。持有連結的人可檢視及編輯，散會後請關閉隧道。手動啟動時須設定 `JOTBRINK_TRUSTED_PROXY_ORIGINS` 並重啟，詳見[遠端操作指南](deploy/MOBILE-REMOTE-GUIDE.md#繁體中文)。

#### 行動裝置自適應介面
- **直屏窄螢幕（`< 768px`）**：自動進入「單手行動大綱＋底部大拇指快捷列（含 📷 拍照貼圖進節點）」，頂部可一鍵切換完整觸控畫布。
- **摺疊屏內屏／平板（`≥ 768px`）**：自動切換全寬平板畫布與覆蓋式抽屜，支援單指平移、雙指縮放、觸控筆塗鴉與長按節點操作抽屜。

---

## 三、背景服務運作與資源佔用說明

**日常使用完全不需要特別關閉本機 Node 服務，直接按右上角 `×` 關掉 Jotbrink 視窗即可。**

- **視窗本體立刻釋放**：獨立視窗渲染（約 150–300 MB）會在關閉視窗時立即歸還系統。
- **背景 Node 服務極輕量**：閒置時 CPU ≈ **0%**、記憶體僅約 **50–80 MB**，且不設開機自啟。
- **保持開啟的好處**：下次點擊約 **0.25 秒秒開**、同機 AI Agent 可透過回環位址使用 MCP、手機端持續可連線。
- 僅在更新後端程式、結束區網共享，或長時間不用時才需手動執行 `stop-jotbrink.bat`（或 `Ctrl+C`）。

---

## 四、更新 Jotbrink

升級前請先備份個人資料（`~/.jotbrink/`），並執行 `node -v` 確認目前使用正式版 **Node.js 24 LTS**（建議）或 **22 LTS（22.13.0 以上的 22.x）**。更換 Node 版本後須先停止並重新啟動 Jotbrink 服務。由於 app 內更新由目前執行中的伺服器負責，從較舊版本（例如 v1.3.0）首次升級至含新版保護的版本時仍由舊更新器執行，必須完成升級並重啟後，後續更新才受新版 Node 檢查與回退機制保護。

```bash
# 先停止舊版背景服務（Windows 執行 stop-jotbrink.bat；macOS/Linux 按 Ctrl+C）
git pull
npm ci
npm run build
```

首次從舊版升級時，建議保留舊安裝，在另一個目錄建置新版。先停止舊服務再切換，若驗證失敗，停止新服務並從舊目錄重新啟動。請保留資料備份和升級後的新編輯。

若從舊版進行 app 內升級時不幸失敗：請先確認目前 `HEAD`（`git log -n 1`）、工作樹狀態（`git status`）與 `node -v`，保留任何本機變更。停止 Jotbrink 相關服務後，依目前要修復的版本執行 `npm ci`（有 `package-lock.json`）或 `npm install`（無 lockfile），再執行 `npm run build`，成功後重新啟動；若 `HEAD` 不明或存在本機變更，請先人工確認，避免直接執行硬重設。

更新完成後重新啟動即可（個人資料全在 `~/.jotbrink/`，不會被覆蓋；手機 PWA 重新整理即可同步最新版）。

---

## 五、常用指令與埠號一覽

| 指令 / 檔案 | 說明 |
| :--- | :--- |
| `Jotbrink.vbs` / 桌面 `Jotbrink` | Windows 無黑框靜默背景啟動＋獨立 App 視窗（埠 `4173`） |
| `Jotbrink-LAN.vbs` | Windows 無黑框區網／手機共享模式（`0.0.0.0:4173`） |
| `install-desktop-shortcut.bat` | 安裝 Windows 桌面與開始功能表 `.ico` 捷徑（支援 `--with-lan` / `--uninstall`） |
| `stop-jotbrink.bat` | 優雅關閉 Windows 背景服務並清理 PID |
| `start-jotbrink.bat` / `--lan` | Windows 前景終端機啟動 |
| `start-jotbrink.command` / `--lan` | macOS / Linux 一鍵啟動腳本 |
| `npm start` | 前景啟動正式版 Node 本機服務（預設 `127.0.0.1:4173`） |
| `npm run app:status` | *(Windows)* 查詢背景服務 PID、版本、模式與日誌路徑 |
| `npm run build` | TypeScript 型別檢查、建置正式版 `dist/` 與獨立 `dist/mcp/server.mjs` |
| `npm run dev` | 開發熱重載模式（預設埠 `5173`） |
| `npm run i18n:export` | 匯出英文基準 JSON 語言包範本（供翻譯新語系） |
| `npm run i18n:validate` | 檢驗自訂或內建 JSON 語言包的格式、佔位符與安全性 |
| `npm test` | 執行全專案單元與整合測試（Vitest） |

---

## 六、授權與進階文件

- **開源授權**：[`AGPL-3.0-only`](LICENSE) · **商業雙重授權**：[`COMMERCIAL-LICENSE.md`](COMMERCIAL-LICENSE.md) · **貢獻政策**：[`CONTRIBUTING.md`](CONTRIBUTING.md)
- **[AI Agent 與 MCP v1.0 完整指南](docs/agent-mcp-guide.zh-TW.md)**（[English](docs/agent-mcp-guide.md)）
- **[語言包 v1 規範與擴充指南](docs/i18n-language-pack-spec.zh-TW.md)**（[English](docs/i18n-language-pack-spec.md)）· **[JSON Schema](docs/locale-pack.schema.json)**
- **[手機／摺疊屏 PWA 與 Docker 部署指南](deploy/MOBILE-REMOTE-GUIDE.md)**
- **[更新日誌 CHANGELOG](CHANGELOG.md)** · **[公開路線圖 ROADMAP](ROADMAP.md)** · **[安全性政策 SECURITY](SECURITY.md)**
