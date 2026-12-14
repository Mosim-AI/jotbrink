# Jotbrink Mobile / Foldable PWA & Remote Access Guide

[English](#english) | [繁體中文](#繁體中文)

---

<a id="english"></a>
## English

This guide covers two zero-fee / self-hosted remote access setups and how to install **Jotbrink** as a standalone PWA on phones, foldables, and tablets.

### 1. Option A (Recommended): Tailscale Private Encrypted Tunnel (Zero Hosting Fee)

Keep 100% of your data on your desktop hard drive while editing in real time from mobile devices—and still trigger your local desktop CLI / MCP AI agents remotely.

1. **Install Tailscale** on both your desktop and mobile devices using the same account ([tailscale.com](https://tailscale.com/)).
2. **Launch Jotbrink in LAN / Tailscale mode**:
   - Windows (silent desktop window): double-click `Jotbrink-LAN.vbs`
   - Windows (terminal): `start-jotbrink.bat --lan` (or `$env:HOST="0.0.0.0"; npm start`)
   - macOS / Linux: `./start-jotbrink.command --lan` (or `HOST=0.0.0.0 npm start`)
3. **Get your private URL**:
   - Click the **Collab** button in Jotbrink to copy your detected Tailscale URL (e.g., `http://100.x.x.x:4173`).
   - *Tip*: Run `tailscale serve 4173` to obtain a trusted HTTPS URL (`https://<your-host>.ts.net`), enabling one-tap PWA installation on mobile Chrome.

### 2. Option B (24/7 Self-Hosted): Docker Private Cloud (NAS / VPS)

```bash
cd deploy
docker compose up -d --build
```

- Listens on `http://<server-ip>:4173` and persists all workbooks, settings, history snapshots, and exports under `./deploy/jotbrink-data/`.
- Place a reverse proxy with HTTPS and authentication (Caddy, Nginx Proxy Manager, or Cloudflare Access) in front of port `4173` for internet exposure.
- Point your MCP environment variable `JOTBRINK_URL` to your HTTPS endpoint to collaborate with desktop AI agents remotely.

### 3. Install as a Standalone Mobile / Foldable PWA

1. Open your Jotbrink URL in mobile **Chrome** (or Safari on iOS).
2. Open the browser menu → **Install app** / **Add to Home screen**, or tap the green install icon in Jotbrink's mobile header.
3. Adaptive layout out of the box:
   - **Portrait Phones (`< 768px`)**: Opens in the one-handed **Mobile Outliner** with a thumb action bar (add child, add sibling, paste link, camera capture attachment, bottom sheet) and a one-tap toggle to the touch canvas.
   - **Foldable Inner Displays & Tablets (`≥ 768px`)**: Automatically switches to the full **Touch / Stylus Canvas** with single-finger pan, two-finger pinch-to-zoom, direct ink drawing, long-press topic sheets, and overlay drawers.
   - **Offline Cache**: Opened workbooks remain readable and editable offline via the PWA Service Worker + IndexedDB cache.

---

<a id="繁體中文"></a>
## 繁體中文

本指南涵蓋兩種零月費／低成本安全遠端連線方式，以及在直屏手機、大摺疊屏與平板上安裝 **Jotbrink** 獨立 PWA App 的完整步驟。

### 一、方案 A（推薦主力）：Tailscale 私人加密直連家中電腦（零月費）

**優勢**：外出時手機與家中電腦 100% 即時同步、資料全留自己硬碟，而且**外出照樣能觸發家中電腦的本機 CLI / MCP AI Agent**！

1. **電腦與手機安裝 Tailscale**：
   - 家中電腦與行動裝置分別安裝免費 [Tailscale](https://tailscale.com/) 並登入同一個帳號。
2. **以監聽區網／Tailscale 模式啟動 Jotbrink**：
   - Windows（無黑框靜默版）：雙擊 `Jotbrink-LAN.vbs`
   - Windows（終端版）：執行 `start-jotbrink.bat --lan`（或 `$env:HOST="0.0.0.0"; npm start`）
   - macOS / Linux：執行 `./start-jotbrink.command --lan`（或 `HOST=0.0.0.0 npm start`）
3. **取得私人加密網址**：
   - 在電腦版 Jotbrink 點開右上 **「協作」** 彈窗，系統會自動偵測並顯示您的 Tailscale 網址（如 `http://100.x.x.x:4173`）。
   - *小秘訣：若想在手機 Chrome 觸發 HTTPS PWA 安裝圖示，可在 Tailscale 開啟免費 **Tailscale Serve (`tailscale serve 4173`)**，立即獲得專屬 `https://<你的電腦名>.ts.net` 憑證網址！*

### 二、方案 B（24H 線上）：Docker 私人雲端部署（NAS / VPS）

```bash
cd deploy
docker compose up -d --build
```

- 啟動後服務監聽 `http://<伺服器IP>:4173`，所有心智圖、設定檔、版本快照與匯出圖檔皆持久化於 `./deploy/jotbrink-data/`。
- 建議於前置反向代理（Caddy / Nginx Proxy Manager / Cloudflare Zero Trust Access）加上 HTTPS 與登入密碼保護。
- 家中 AI Agent 只要將 MCP 環境變數 `JOTBRINK_URL` 指向該 HTTPS 網址，即可遠端即時協作。

### 三、在行動裝置安裝為獨立 PWA App

1. 用手機版 **Chrome** 開啟您的 Jotbrink 網址（`https://...` 或區網／Tailscale 網址）。
2. 點右上角 `⋮` 選單 → 點 **「安裝應用程式」**（或 **「新增至主畫面」**），或直接點選 Jotbrink 頂列出現的綠色下載安裝按鈕。
3. 從主畫面點開 **Jotbrink 圖示**，即享全螢幕無網址列體驗：
   - **直屏手機（`< 768px`）**：自動進入「**單手行動大綱＋底部大拇指快捷列**（＋子主題／＋同層／貼連結／📷 拍照貼圖／⋯ 底部操作抽屜）」，頂部一鍵即可切換「**觸控畫布**」。
   - **摺疊屏展開內屏／平板（`≥ 768px`）**：自動無縫切換為「**完整平板觸控畫布**」，支援單指平移、雙指捏合縮放、手指／觸控筆直接畫筆塗鴉、長按節點彈出底部操作抽屜，以及不擠壓畫布的覆蓋式左右抽屜。
   - **離線快取備援**：無網路時，已開啟過的檔案仍可由 PWA Service Worker ＋ IndexedDB 快取正常檢視與編輯，恢復網路後自動同步。
