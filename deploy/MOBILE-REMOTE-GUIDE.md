# Jotbrink Mobile / Foldable PWA & Remote Access Guide

[English](#english) | [繁體中文](#繁體中文)

---

<a id="english"></a>
## English

Choose a connection below, then open the shared workbook in a browser. On a desktop host, use Node.js 24 LTS (default) or 22 LTS from 22.13.0 through 22.x.

### 1. Option A (Recommended): Tailscale Private Encrypted Tunnel (Zero Hosting Fee)

Remote browsers can collaborate on workbooks. Host CLI controls and MCP writes require a direct local connection. Run your agent on the host and keep `JOTBRINK_URL` on loopback.

1. **Install Tailscale** on both your desktop and mobile devices using the same account ([tailscale.com](https://tailscale.com/)).
2. **HTTPS with Tailscale Serve (recommended).** Start Jotbrink in its default local mode. From **Collab**, start Serve and use the exact HTTPS URL shown, including any non-default port. Jotbrink checks the HTTPS listener and its local target. LAN mode is optional.
3. **Direct HTTP over a trusted network.** Only for direct access, start `Jotbrink-LAN.vbs` or `start-jotbrink.bat --lan` on Windows, or `./start-jotbrink.command --lan` on macOS/Linux. This listens on all interfaces. Restrict inbound access to trusted devices and copy the Tailscale address from **Collab** (for example, `http://100.x.x.x:4173`).

### Quick Tunnel and manual proxies

On the host, **Collab → Start Quick Tunnel** registers the temporary HTTPS origin automatically. Anyone with the public link can view and edit. Stop the tunnel after the meeting.

For a manual tunnel, keep `cloudflared` running and copy its exact HTTPS origin (scheme, hostname and non-default port, without a path). Stop Jotbrink and restart it from the project directory with that origin. Replace the example value below.

```powershell
$env:JOTBRINK_TRUSTED_PROXY_ORIGINS = 'https://example.trycloudflare.com'
npm start
```

```bash
JOTBRINK_TRUSTED_PROXY_ORIGINS=https://example.trycloudflare.com npm start
```

When the URL changes, update the value and restart. When finished, stop the tunnel and Jotbrink, clear the value (`Remove-Item Env:JOTBRINK_TRUSTED_PROXY_ORIGINS` in PowerShell, or omit the Bash prefix) and restart Jotbrink. The proxy must connect over loopback, replace client-supplied forwarding headers and preserve the external host and scheme. Verify both a saved edit and a live cursor from a second browser. Origin checks do not authenticate users.

### 2. Option B (24/7 Self-Hosted): Docker Private Cloud (NAS / VPS)

```bash
cd deploy
docker compose up -d --build
```

- The first build needs the base image and npm packages. After a successful build, start the existing local image offline with `docker compose up -d --no-build --pull never` from this directory. Keep the same Compose project name and rebuild before using updated source.
- Compose publishes only to `http://127.0.0.1:4173` on the Docker host. Data persists in `deploy/jotbrink-data/`. Build from a clean source snapshot and keep data and credentials outside the build context, including on rebuilds.
- For remote access, require authenticated HTTPS and WebSocket forwarding. Docker networking may present a non-loopback proxy to the container. In that case a trusted origin setting alone cannot enable forwarded writes or WebSocket upgrades. Verify the deployed path before sharing, or use the desktop host with managed Serve.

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

遠端瀏覽器可協作編輯工作簿。主機 CLI 控制與 MCP 寫入需要本機直連。請在主機上執行 Agent，並將 `JOTBRINK_URL` 指向回環位址。主機預設使用 Node.js 24 LTS，也支援 22.13.0 以上的 22.x。

1. **電腦與手機安裝 Tailscale**：
   - 家中電腦與行動裝置分別安裝免費 [Tailscale](https://tailscale.com/) 並登入同一個帳號。
2. **使用 Tailscale Serve 的 HTTPS 網址（建議）**　以預設本機模式啟動 Jotbrink，從「協作」啟動 Serve，使用畫面顯示的完整 HTTPS 網址，保留非預設埠。主機會核對該 HTTPS 監聽埠和本機轉送目標。使用此方式無須開啟區網模式。
3. **可信網路內的 HTTP 直連**　需要直連才開啟區網模式。Windows 使用 `Jotbrink-LAN.vbs` 或 `start-jotbrink.bat --lan`，macOS／Linux 執行 `./start-jotbrink.command --lan`。此模式監聽全部網路介面，請限制只有可信裝置可連入，再到「協作」複製 Tailscale 位址（如 `http://100.x.x.x:4173`）。

### Quick Tunnel 與手動代理

主機在「協作」選擇「一鍵開啟臨時連結」會自動登記該次 HTTPS 來源。取得公開連結的人都能檢視與編輯，散會後請關閉隧道。

若自行執行 `cloudflared`，請讓它持續運作，複製當次的完整 HTTPS 來源，包含協定、主機名稱及非預設埠，省略路徑。停止 Jotbrink，再從專案目錄選用下列指令，將範例換成實際來源。

```powershell
$env:JOTBRINK_TRUSTED_PROXY_ORIGINS = 'https://example.trycloudflare.com'
npm start
```

```bash
JOTBRINK_TRUSTED_PROXY_ORIGINS=https://example.trycloudflare.com npm start
```

換址後請更新設定並重啟。停用時關閉隧道及 Jotbrink，PowerShell 執行 `Remove-Item Env:JOTBRINK_TRUSTED_PROXY_ORIGINS`，Bash 下次省略變數前綴，再啟動 Jotbrink。代理須經回環連入，覆寫用戶端轉送欄位並保留外部主機與協定。請用另一個瀏覽器驗證儲存及即時游標。使用者身分驗證仍須另行設定。

### 二、方案 B（24H 線上）：Docker 私人雲端部署（NAS / VPS）

```bash
cd deploy
docker compose up -d --build
```

- 首次建置需要基底映像與 npm 套件。建置完成後，可在同一目錄使用 `docker compose up -d --no-build --pull never` 離線啟動本機映像。請保持 Compose 專案名稱不變，更新原始碼後要先重新建置。
- Compose 預設僅發布至 Docker 主機的 `http://127.0.0.1:4173`，資料保存在 `deploy/jotbrink-data/`。請以乾淨的原始碼快照建置，重建時也要將資料及憑證排除在建置範圍外。
- 遠端存取需設定身分驗證、HTTPS 及 WebSocket 轉送。若容器看到的代理連線並非回環來源，單設可信來源清單仍無法啟用轉送寫入和 WebSocket。分享前請驗證實際部署路徑，或使用桌面版主機搭配受管 Serve。

### 三、在行動裝置安裝為獨立 PWA App

1. 用手機版 **Chrome** 開啟您的 Jotbrink 網址（`https://...` 或區網／Tailscale 網址）。
2. 點右上角 `⋮` 選單 → 點 **「安裝應用程式」**（或 **「新增至主畫面」**），或直接點選 Jotbrink 頂列出現的綠色下載安裝按鈕。
3. 從主畫面點開 **Jotbrink 圖示**，即享全螢幕無網址列體驗：
   - **直屏手機（`< 768px`）**：自動進入「**單手行動大綱＋底部大拇指快捷列**（＋子主題／＋同層／貼連結／📷 拍照貼圖／⋯ 底部操作抽屜）」，頂部一鍵即可切換「**觸控畫布**」。
   - **摺疊屏展開內屏／平板（`≥ 768px`）**：自動無縫切換為「**完整平板觸控畫布**」，支援單指平移、雙指捏合縮放、手指／觸控筆直接畫筆塗鴉、長按節點彈出底部操作抽屜，以及不擠壓畫布的覆蓋式左右抽屜。
   - **離線快取備援**：無網路時，已開啟過的檔案仍可由 PWA Service Worker ＋ IndexedDB 快取正常檢視與編輯，恢復網路後自動同步。
