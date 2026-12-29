import type { BilingualEntry } from '../core';

export const modalsMessages = {
  // ── SettingsModal ──
  'settings.title': {
    en: 'Preferences, Appearance & Shortcuts',
    'zh-TW': '全局偏好、外觀與快捷鍵設定',
  },
  'settings.titleShort': {
    en: 'Settings',
    'zh-TW': '設定',
  },
  'settings.subtitle': {
    en: 'Manage interface language, smart links, UI theme sync, canvas feel, and keyboard shortcuts',
    'zh-TW': '管理介面語言、智慧連結、整體 UI 配色連動、畫布互動手感與完整快捷鍵總表',
  },
  'settings.header.helpFeedback': {
    en: 'Help & feedback',
    'zh-TW': '說明與意見回饋',
  },
  'settings.nav.searchPlaceholder': {
    en: 'Search settings…',
    'zh-TW': '搜尋設定…',
  },
  'settings.nav.noResults': {
    en: 'No matching settings',
    'zh-TW': '找不到符合的設定項目',
  },
  'settings.nav.general': {
    en: 'General',
    'zh-TW': '偏好與語言',
  },
  'settings.nav.generalSubtitle': {
    en: 'Interface language, language packs, and canvas interaction defaults',
    'zh-TW': '介面語言、自訂語言包與畫布預設互動手感',
  },
  'settings.nav.appearance': {
    en: 'Appearance',
    'zh-TW': '外觀與字體',
  },
  'settings.nav.appearanceSubtitle': {
    en: 'UI chrome theme sync, custom color palettes, and typography fonts',
    'zh-TW': '介面配色連動、自訂色票主題與全站字體設定',
  },
  'settings.nav.links': {
    en: 'Smart Links',
    'zh-TW': '智慧連結',
  },
  'settings.nav.linksSubtitle': {
    en: 'Auto-fetch link metadata, video/webpage defaults, and workbook overrides',
    'zh-TW': '自動抓取連結標題縮圖、影片／網頁顯示規則與目前檔案覆寫',
  },
  'settings.nav.shortcuts': {
    en: 'Shortcuts',
    'zh-TW': '快速鍵',
  },
  'settings.nav.shortcutsSubtitle': {
    en: 'Customize keyboard shortcuts with instant conflict detection',
    'zh-TW': '自訂各項操作快速鍵並即時檢查鍵位衝突',
  },
  'settings.nav.system': {
    en: 'Data & Runtime',
    'zh-TW': '資料與服務',
  },
  'settings.nav.systemSubtitle': {
    en: 'Standalone config backup, local font directory, and background server',
    'zh-TW': '獨立設定檔備份匯入、字體儲存路徑與桌面背景服務控制',
  },
  'settings.nav.about': {
    en: 'About',
    'zh-TW': '關於',
  },
  'settings.nav.aboutSubtitle': {
    en: 'Application version, license, and community resources',
    'zh-TW': '應用程式版本號、授權資訊與官方說明連結',
  },
  'settings.nav.plugins': {
    en: 'Plugins & Marketplace',
    'zh-TW': '插件與市集',
  },
  'settings.nav.pluginsSubtitle': {
    en: 'Install community plugins from the marketplace, GitHub, or local archives',
    'zh-TW': '從官方市集、GitHub 或本機套件安裝並管理擴充插件',
  },
  'settings.appearance.themeGroup': {
    en: 'Theme & Chrome',
    'zh-TW': '主題與介面配色',
  },
  'settings.appearance.customThemeDesc': {
    en: 'Generate WCAG-checked light and dark themes from your own color palette',
    'zh-TW': '依色票生成符合對比標準的自訂淺色與深色主題',
  },
  'settings.appearance.typographyGroup': {
    en: 'Typography & Fonts',
    'zh-TW': '字體與排版',
  },
  'settings.appearance.layoutOrderGroup': {
    en: 'Interface Layout Order',
    'zh-TW': '介面區塊順序',
  },
  'settings.appearance.layoutOrderTitle': {
    en: 'Manual UI Block Reordering',
    'zh-TW': '有限度手動排序（分頁、檢視器、側欄與檔案清單）',
  },
  'settings.appearance.layoutOrderDesc': {
    en: 'You can drag to reorder open workbook tabs, canvas sheets, Inspector sections, left sidebar tabs, ink layers, and file cards.',
    'zh-TW': '支援拖曳重排多開檔案分頁、底部畫布分頁、右側檢視器區塊、左側大綱分頁、塗鴉圖層與檔案抽屜清單。',
  },
  'settings.appearance.layoutOrderResetBtn': {
    en: 'Reset UI Order',
    'zh-TW': '恢復預設區塊順序',
  },
  'settings.appearance.layoutOrderResetDone': {
    en: 'Restored all customizable UI panels to default order',
    'zh-TW': '已將所有自訂介面區塊恢復預設順序',
  },
  'settings.system.configPathLabel': {
    en: 'Standalone Settings File',
    'zh-TW': '獨立設定檔位置',
  },
  'settings.system.fontsDirLabel': {
    en: 'Custom Fonts Directory',
    'zh-TW': '自訂字體儲存目錄',
  },
  'settings.system.manageFontsBtn': {
    en: 'Manage Fonts',
    'zh-TW': '管理字體',
  },
  'settings.about.tagline': {
    en: 'Local-first visual thinking, mind mapping, PureRef ink layers & MCP AI workstation.',
    'zh-TW': '本機優先的視覺思考、心智圖、PureRef 塗鴉圖層與 MCP AI 協作工作站。',
  },
  'settings.about.versionLabel': {
    en: 'Version',
    'zh-TW': '目前版本',
  },
  'settings.about.runtimeLabel': {
    en: 'Local Service',
    'zh-TW': '執行環境',
  },
  'settings.about.browserOffline': {
    en: 'Browser local mode (offline)',
    'zh-TW': '瀏覽器本機模式（離線）',
  },
  'settings.about.licenseLabel': {
    en: 'License',
    'zh-TW': '授權條款',
  },
  'settings.about.dataDirLabel': {
    en: 'Data Directory',
    'zh-TW': '資料目錄',
  },
  'settings.about.docsLink': {
    en: 'Documentation & Guides',
    'zh-TW': '官方說明文件',
  },
  'settings.about.docsDesc': {
    en: 'README, shortcuts & MCP setup on GitHub',
    'zh-TW': '檢視完整功能指南、快速鍵與 MCP 連線教學',
  },
  'settings.about.issuesLink': {
    en: 'Report an Issue',
    'zh-TW': '回報問題與建議',
  },
  'settings.about.issuesDesc': {
    en: 'Open GitHub Issues for bug reports or feedback',
    'zh-TW': '前往 GitHub Issues 提交 Bug 或新功能許願',
  },
  'settings.update.title': {
    en: 'Software Update',
    'zh-TW': '軟體更新',
  },
  'settings.update.subtitle': {
    en: 'Check GitHub releases and safely update without touching your notes',
    'zh-TW': '檢查 GitHub 最新釋出版本，安全更新且不影響您的筆記資料',
  },
  'settings.update.checkBtn': {
    en: 'Check for Updates',
    'zh-TW': '檢查更新',
  },
  'settings.update.checking': {
    en: 'Checking…',
    'zh-TW': '檢查中…',
  },
  'settings.update.upToDateBadge': {
    en: 'Up to date',
    'zh-TW': '已是最新版',
  },
  'settings.update.upToDateDesc': {
    en: 'You are running the latest version (v{version}).',
    'zh-TW': '您目前已是最新版本（v{version}）。',
  },
  'settings.update.aheadBadge': {
    en: 'Ahead of release',
    'zh-TW': '開發版領先',
  },
  'settings.update.aheadDesc': {
    en: 'Local version v{current} is newer than the latest published release (v{latest}).',
    'zh-TW': '本機版本 v{current} 較最新公開版本（v{latest}）更新。',
  },
  'settings.update.availableBadge': {
    en: 'Update available · v{version}',
    'zh-TW': '有新版本 · v{version}',
  },
  'settings.update.availableDesc': {
    en: 'Version v{latest} is available (currently v{current}).',
    'zh-TW': '偵測到新版本 v{latest}（目前為 v{current}）。',
  },
  'settings.update.restartRecommended': {
    en: 'Disk files are already at v{disk} while this server started on v{running}. Restart the background service to load the newer build.',
    'zh-TW': '磁碟程式碼已為 v{disk}，目前執行中的服務為 v{running}；重啟背景服務即可套用新版本。',
  },
  'settings.update.viewRelease': {
    en: 'View Release on GitHub',
    'zh-TW': '前往 GitHub 查看更新說明',
  },
  'settings.update.openReleases': {
    en: 'Open GitHub Releases',
    'zh-TW': '開啟 GitHub Releases',
  },
  'settings.update.releaseNotesToggle': {
    en: 'Release Notes',
    'zh-TW': '版本更新內容',
  },
  'settings.update.applyBtn': {
    en: 'Update & Restart',
    'zh-TW': '一鍵更新並重啟',
  },
  'settings.update.confirmTitle': {
    en: 'Ready to update to v{version}?',
    'zh-TW': '確定要更新至 v{version} 並重啟服務嗎？',
  },
  'settings.update.confirmDesc': {
    en: 'Runs git pull --ff-only, updates dependencies if needed, rebuilds dist & MCP bundle, and restarts automatically. Your workbooks and settings in ~/.jotbrink will not be touched.',
    'zh-TW': '將自動執行 git pull --ff-only、於必要時同步套件、重建前端與 MCP 伺服器並平滑重啟。您的所有筆記、設定與字體（~/.jotbrink）皆會完整保留。',
  },
  'settings.update.confirmBtn': {
    en: 'Confirm Update & Restart',
    'zh-TW': '確認更新並重啟',
  },
  'settings.update.dataSafeNote': {
    en: 'User data in ~/.jotbrink is stored separately and is never modified during updates.',
    'zh-TW': '使用者資料（~/.jotbrink）獨立存放，更新流程絕不會改動您的筆記與設定。',
  },
  'settings.update.loopbackOnly': {
    en: 'Security notice: checking and applying updates is only allowed from localhost (127.0.0.1 / localhost) on the host machine.',
    'zh-TW': '安全限制：檢查與套用更新僅限在本機（127.0.0.1 / localhost）操作，區網裝置不可觸發。',
  },
  'settings.update.offlineHint': {
    en: 'Local server API is unavailable. Open GitHub Releases to check for newer versions manually.',
    'zh-TW': '目前無法連線至本機服務 API，請直接前往 GitHub Releases 查看最新版本。',
  },
  'settings.update.rateLimited': {
    en: 'GitHub API rate limit reached. Try again in about {seconds}s, or open Releases directly.',
    'zh-TW': '已達 GitHub API 查詢上限，請約 {seconds} 秒後再試，或直接前往 GitHub Releases 查看。',
  },
  'settings.update.checkFailed': {
    en: 'Could not check GitHub releases: {reason}',
    'zh-TW': '檢查更新失敗：{reason}',
  },
  'settings.update.reason.docker': {
    en: 'Running inside Docker — one-click self-update is disabled. Pull the latest image and recreate the container:',
    'zh-TW': '偵測到 Docker 容器環境，已停用一鍵更新。請改用以下指令拉取最新映像檔並重啟容器：',
  },
  'settings.update.reason.dev_mode': {
    en: 'Running in Vite dev mode — one-click restart is disabled. Stop the dev server and run:',
    'zh-TW': '目前處於 Vite 開發模式，已停用自動重啟。請於終端機手動執行：',
  },
  'settings.update.reason.not_git': {
    en: 'Installed from a source archive (non-Git folder). Download the latest release from GitHub and replace the app folder (your ~/.jotbrink data stays intact).',
    'zh-TW': '目前為壓縮檔安裝（非 Git 儲存庫）。請前往 GitHub Releases 下載新版覆蓋程式資料夾，~/.jotbrink 筆記資料不會受影響。',
  },
  'settings.update.reason.unsupported_node': {
    en: 'Current Node.js ({version}) is not supported. Upgrade to Node.js 24 LTS (recommended) or Node.js 22 LTS (22.13.0 or newer in 22.x) and restart Jotbrink before updating.',
    'zh-TW': '目前 Node.js 版本（{version}）不受支援。請升級至 Node.js 24 LTS（建議）或 22 LTS（22.13.0 以上的 22.x）並重新啟動 Jotbrink 後再更新。',
  },
  'settings.update.downloadNodeLink': {
    en: 'Download Node.js (nodejs.org)',
    'zh-TW': '前往 Node.js 官網下載',
  },
  'settings.update.postPullUnsupportedNode': {
    en: 'The new version requires a newer Node.js runtime. Upgrade Node.js and restart Jotbrink before retrying:',
    'zh-TW': '新版本需要較新的 Node.js 執行環境。請升級 Node.js 並重新啟動 Jotbrink 後再重試：',
  },
  'settings.update.nodeCheckFailedHint': {
    en: 'Node.js compatibility verification failed (script missing, timed out, or execution error). Check the logs below before retrying.',
    'zh-TW': '無法完成 Node.js 相容性檢查（腳本遺失、逾時或執行異常）。請檢視下方紀錄後再重試。',
  },
  'settings.update.reason.git_status_failed': {
    en: 'Cannot verify local changes. Check git status before updating.',
    'zh-TW': '無法確認本機變更。請先執行 git status 檢查，再進行更新。',
  },
  'settings.update.reason.dirty_worktree': {
    en: 'Detected {count} uncommitted local file(s) in this Git repository. Commit or stash your changes first so one-click update will not overwrite local edits.',
    'zh-TW': '偵測到本機 Git 儲存庫有 {count} 項未提交變更。為避免覆蓋您的本機修改，請先 commit 或 stash 後再使用一鍵更新。',
  },
  'settings.update.reason.detached_head': {
    en: 'Repository is on a detached HEAD. Switch back to your tracking branch before updating:',
    'zh-TW': '目前 Git 處於 detached HEAD 狀態，請先切回追蹤分支後再更新：',
  },
  'settings.update.reason.no_upstream': {
    en: 'Current Git branch has no upstream remote configured. Set an upstream branch first:',
    'zh-TW': '目前 Git 分支尚未設定遠端追蹤上游（upstream），請先設定後再更新：',
  },
  'settings.update.reason.no_shutdown_hook': {
    en: 'This runtime does not expose automated restart. Please update manually in your terminal:',
    'zh-TW': '目前執行環境不支援自動重啟，請於終端機手動執行更新指令：',
  },
  'settings.update.copyCmd': {
    en: 'Copy',
    'zh-TW': '複製',
  },
  'settings.update.copiedToast': {
    en: 'Update command copied to clipboard',
    'zh-TW': '已複製更新指令至剪貼簿',
  },
  'settings.update.step.preflight': {
    en: 'Verify Git & environment',
    'zh-TW': '安全檢查 Git 與環境',
  },
  'settings.update.step.pulling': {
    en: 'Pull latest code (git pull --ff-only)',
    'zh-TW': '拉取最新程式碼（git pull --ff-only）',
  },
  'settings.update.step.installing': {
    en: 'Sync dependencies (if changed)',
    'zh-TW': '同步相依套件（若有變更）',
  },
  'settings.update.step.building': {
    en: 'Rebuild app & MCP server',
    'zh-TW': '重建前端與 MCP 伺服器',
  },
  'settings.update.step.restarting': {
    en: 'Restart service & reload page',
    'zh-TW': '平滑重啟服務並自動重載',
  },
  'settings.update.inProgressBanner': {
    en: 'Updating Jotbrink… Please keep this window open.',
    'zh-TW': '正在更新 Jotbrink… 請勿關閉此視窗。',
  },
  'settings.update.reconnectingBanner': {
    en: 'Server is restarting… Waiting to reconnect and reload automatically.',
    'zh-TW': '正在平滑重啟本機服務… 等待恢復連線後將自動重新載入。',
  },
  'settings.update.reloadedToast': {
    en: 'Jotbrink restarted successfully — reloading…',
    'zh-TW': 'Jotbrink 已重啟完成，正在重新載入介面…',
  },
  'settings.update.reconnectTimeout': {
    en: 'The server took longer than expected to come back online. Please launch Jotbrink again (Jotbrink.vbs / npm start) or inspect server.log.',
    'zh-TW': '等待背景服務恢復逾時。請重新啟動 Jotbrink（Jotbrink.vbs / npm start）或檢視 server.log。',
  },
  'settings.update.branchUpToDate': {
    en: 'Your Git branch is already at the latest upstream commit — no restart needed.',
    'zh-TW': '目前 Git 分支已與遠端最新提交同步，無須重啟。',
  },
  'settings.update.failedTitle': {
    en: 'Update did not complete',
    'zh-TW': '更新未完成',
  },
  'settings.update.rolledBackBadge': {
    en: 'Safely rolled back to previous commit',
    'zh-TW': '已安全回滾至更新前版本',
  },
  'settings.update.partialRollbackBadge': {
    en: 'Rollback incomplete',
    'zh-TW': '回退未完全完成',
  },
  'settings.update.partialRollbackTitle': {
    en: 'Rollback summary (manual recovery needed):',
    'zh-TW': '回退狀態明細（需要手動處理）：',
  },
  'settings.update.rollbackItem.codeSuccess': {
    en: 'Source code: restored',
    'zh-TW': '程式碼：已還原',
  },
  'settings.update.rollbackItem.codeFailed': {
    en: 'Source code: not restored (check git status / HEAD)',
    'zh-TW': '程式碼：未還原（請確認 git status 與 HEAD）',
  },
  'settings.update.rollbackItem.depsSuccess': {
    en: 'Dependencies (node_modules): restored',
    'zh-TW': '相依套件（node_modules）：已還原',
  },
  'settings.update.rollbackItem.depsFailed': {
    en: 'Dependencies (node_modules): restore failed',
    'zh-TW': '相依套件（node_modules）：還原失敗',
  },
  'settings.update.rollbackItem.distSuccess': {
    en: 'Build output (dist): restored',
    'zh-TW': '建置產物（dist）：已還原',
  },
  'settings.update.rollbackItem.distFailed': {
    en: 'Build output (dist): restore failed',
    'zh-TW': '建置產物（dist）：還原失敗',
  },
  'settings.update.partialRollbackHint': {
    en: 'Stop Jotbrink, verify your git HEAD and Node.js version, then run npm ci (or npm install if no lockfile) and npm run build before restarting.',
    'zh-TW': '請先停止 Jotbrink、確認目前 git HEAD 與 Node.js 版本，再依情況執行 npm ci（無 lockfile 時用 npm install）與 npm run build 後重新啟動。',
  },
  'settings.update.showLogs': {
    en: 'Show logs ({count})',
    'zh-TW': '檢視執行紀錄（{count}）',
  },
  'settings.update.hideLogs': {
    en: 'Hide logs',
    'zh-TW': '隱藏執行紀錄',
  },
  'settings.update.metaBranch': {
    en: 'Branch {branch}',
    'zh-TW': '分支 {branch}',
  },
  'settings.update.metaCached': {
    en: 'Cached',
    'zh-TW': '快取結果',
  },
  'settings.update.metaDirty': {
    en: '{count} local changes',
    'zh-TW': '{count} 項本機變更',
  },
  'settings.update.metaClean': {
    en: 'Clean worktree',
    'zh-TW': '工作區乾淨',
  },
  'settings.fonts.activeLabel': {
    en: 'Active Font',
    'zh-TW': '目前字體',
  },
  'settings.fonts.builtinBadge': {
    en: 'Built-in',
    'zh-TW': '內建',
  },
  'settings.fonts.systemBadge': {
    en: 'System',
    'zh-TW': '系統字體',
  },
  'settings.fonts.customBadge': {
    en: 'Custom',
    'zh-TW': '自訂匯入',
  },
  'settings.fonts.resetDefault': {
    en: 'Reset to Default',
    'zh-TW': '恢復預設字體',
  },
  'settings.fonts.previewHeadline': {
    en: 'Jotbrink Visual Thinking — Mind Map Typography 12345',
    'zh-TW': 'Jotbrink 視覺思考 — 清楚俐落的心智圖文字排版 12345',
  },
  'settings.fonts.previewBody': {
    en: 'Quickly organize ideas, links, notes, and AI outlines with comfortable readability.',
    'zh-TW': '無論繁中、簡中、英文或程式碼片段，都能維持清晰易讀的層級節奏與視覺重心。',
  },
  'settings.fonts.builtinTitle': {
    en: 'Built-in Font Presets',
    'zh-TW': '內建精選字體組',
  },
  'settings.fonts.builtinDesc': {
    en: 'Curated CJK & Latin font stacks — ready out of the box with zero extra download',
    'zh-TW': '精心搭配的中英文字體組合，即選即用不需額外下載',
  },
  'settings.fonts.preset.default': {
    en: 'System Default',
    'zh-TW': '系統預設無襯線',
  },
  'settings.fonts.preset.defaultDesc': {
    en: 'Balanced Inter + system sans',
    'zh-TW': '均衡俐落的 Inter＋系統黑體',
  },
  'settings.fonts.preset.cleanCjk': {
    en: 'Modern Sans',
    'zh-TW': '現代俐落黑體',
  },
  'settings.fonts.preset.cleanCjkDesc': {
    en: 'Noto Sans / PingFang / JhengHei',
    'zh-TW': '思源黑體／蘋方／微軟正黑體',
  },
  'settings.fonts.preset.editorialSerif': {
    en: 'Editorial Serif',
    'zh-TW': '人文明體（襯線）',
  },
  'settings.fonts.preset.editorialSerifDesc': {
    en: 'Warm literary serif for reading',
    'zh-TW': '溫潤書卷氣質的明體與襯線字',
  },
  'settings.fonts.preset.kaiCalligraphy': {
    en: 'Kai Calligraphy',
    'zh-TW': '經典楷書',
  },
  'settings.fonts.preset.kaiCalligraphyDesc': {
    en: 'Traditional Kai brush character',
    'zh-TW': '標楷體／華文楷體，適合人文筆記',
  },
  'settings.fonts.preset.softRounded': {
    en: 'Soft Rounded',
    'zh-TW': '柔潤圓體',
  },
  'settings.fonts.preset.softRoundedDesc': {
    en: 'Friendly rounded strokes',
    'zh-TW': '親切柔和的圓潤無襯線字形',
  },
  'settings.fonts.preset.monoCode': {
    en: 'Monospace',
    'zh-TW': '等寬程式碼',
  },
  'settings.fonts.preset.monoCodeDesc': {
    en: 'Crisp alignment for tech maps',
    'zh-TW': '對齊俐落，適合架構與技術心智圖',
  },
  'settings.fonts.preset.handwritten': {
    en: 'Handwritten Sketch',
    'zh-TW': '手寫筆記風',
  },
  'settings.fonts.preset.handwrittenDesc': {
    en: 'Relaxed organic sketchbook feel',
    'zh-TW': '輕鬆隨性的手寫草圖筆感',
  },
  'settings.fonts.customTitle': {
    en: 'Import Custom Font Files',
    'zh-TW': '匯入自訂字體檔（.ttf / .otf / .woff / .woff2）',
  },
  'settings.fonts.customDesc': {
    en: 'Stored independently outside settings.json (up to 25 MB per file, ideal for CJK fonts)',
    'zh-TW': '獨立儲存於字體資料夾（單檔上限 25 MB，完整支援中文字體且不佔用設定檔容量）',
  },
  'settings.fonts.uploadBtn': {
    en: 'Import Font…',
    'zh-TW': '匯入字體檔…',
  },
  'settings.fonts.uploading': {
    en: 'Importing…',
    'zh-TW': '匯入中…',
  },
  'settings.fonts.dropHint': {
    en: 'Drag & drop .ttf / .otf / .woff / .woff2 here, or click Import',
    'zh-TW': '可直接拖曳 .ttf / .otf / .woff / .woff2 至此處，或點右上方匯入',
  },
  'settings.fonts.uploadSuccess': {
    en: 'Imported and applied font "{name}"',
    'zh-TW': '已匯入並套用字體「{name}」',
  },
  'settings.fonts.uploadFailed': {
    en: 'Font import failed: {reason}',
    'zh-TW': '字體匯入失敗：{reason}',
  },
  'settings.fonts.deleteBtn': {
    en: 'Remove custom font',
    'zh-TW': '刪除此自訂字體',
  },
  'settings.fonts.deleteSuccess': {
    en: 'Removed custom font "{name}"',
    'zh-TW': '已移除自訂字體「{name}」',
  },
  'settings.fonts.systemTitle': {
    en: 'Installed System Fonts',
    'zh-TW': '本機已安裝系統字體',
  },
  'settings.fonts.systemDesc': {
    en: 'Pick any font installed on your computer, or enter an exact font family name below',
    'zh-TW': '讀取電腦已安裝的字體清單直接套用，或直接輸入本機字體名稱',
  },
  'settings.fonts.loadSystemBtn': {
    en: 'Scan System Fonts',
    'zh-TW': '讀取本機字體清單',
  },
  'settings.fonts.loadingSystem': {
    en: 'Scanning…',
    'zh-TW': '讀取中…',
  },
  'settings.fonts.reloadSystemCount': {
    en: '{count} fonts loaded',
    'zh-TW': '已載入 {count} 款字體',
  },
  'settings.fonts.systemDenied': {
    en: 'Browser permission for Local Font Access was denied. You can still type a font name below or import a font file above.',
    'zh-TW': '瀏覽器未授予本機字體讀取權限；您仍可直接在下方輸入字體名稱，或於上方匯入字體檔。',
  },
  'settings.fonts.searchSystemPlaceholder': {
    en: 'Filter system fonts (e.g. Noto, PingFang, LXGW, JetBrains)…',
    'zh-TW': '搜尋本機字體（例如 思源、霞鶩、Noto、PingFang、JetBrains）…',
  },
  'settings.fonts.manualPlaceholder': {
    en: 'Type any installed font name (e.g. LXGW WenKai, Noto Sans TC)…',
    'zh-TW': '手動輸入電腦已安裝字體名稱（例如 LXGW WenKai、台北黑體）…',
  },
  'settings.fonts.applyManualBtn': {
    en: 'Apply',
    'zh-TW': '套用',
  },
  'settings.fonts.appliedToast': {
    en: 'Applied font "{name}"',
    'zh-TW': '已套用字體「{name}」',
  },
  'settings.tab.general': {
    en: 'General & Appearance',
    'zh-TW': '一般與外觀設定',
  },
  'settings.tab.shortcuts': {
    en: 'Keyboard Shortcuts',
    'zh-TW': '快捷鍵總表',
  },

  'settings.language.title': {
    en: 'Interface Language',
    'zh-TW': '介面語言',
  },
  'settings.language.desc': {
    en: 'Instant live switching across menus, templates, shortcuts & modals — extensible via JSON Language Packs',
    'zh-TW': '即時切換介面語言（含範本庫與快捷鍵說明），並支援匯入標準 JSON 語言包擴充更多語系',
  },
  'settings.language.autoLabel': {
    en: 'Auto (Browser)',
    'zh-TW': '自動偵測（瀏覽器）',
  },
  'settings.language.detected': {
    en: 'Currently: {language}',
    'zh-TW': '目前偵測：{language}',
  },
  'settings.language.enHint': {
    en: 'English workspace & templates',
    'zh-TW': '英文操作介面與範本',
  },
  'settings.language.zhTWHint': {
    en: 'Traditional Chinese interface',
    'zh-TW': '繁體中文操作介面與範本',
  },
  'settings.language.zhCNHint': {
    en: 'Simplified Chinese interface',
    'zh-TW': '簡體中文操作介面與範本',
  },
  'settings.language.customPackHint': {
    en: 'Custom pack · {coverage}% translated',
    'zh-TW': '自訂語言包 · 覆蓋率 {coverage}%',
  },
  'settings.language.importPackBtn': {
    en: 'Import Language Pack (.json)',
    'zh-TW': '匯入語言包 (.json)',
  },
  'settings.language.exportTemplateBtn': {
    en: 'Export Base Template (en.json)',
    'zh-TW': '匯出標準範本 (en.json)',
  },
  'settings.language.packToolsHint': {
    en: 'Want another language (e.g. ko, de, fr, es)? Export the English JSON template, translate values, and import it directly — missing keys safely fall back to English.',
    'zh-TW': '想擴充韓文、德文、法文等其他語系？點此匯出英文標準 JSON 範本翻譯後直接匯入即可生效；缺漏詞條將自動回退英文不崩潰。',
  },
  'settings.language.removeCustomPack': {
    en: 'Remove custom language pack',
    'zh-TW': '移除此自訂語言包',
  },
  'settings.language.toast.packImported': {
    en: 'Loaded language pack "{name}" ({code}) — {coverage}% coverage',
    'zh-TW': '已匯入並套用語言包「{name}」（{code}，覆蓋率 {coverage}%）',
  },
  'settings.language.toast.packImportFailed': {
    en: 'Language pack validation failed: {reason}',
    'zh-TW': '語言包校驗未通過：{reason}',
  },
  'settings.language.toast.packRemoved': {
    en: 'Removed custom language pack "{name}"',
    'zh-TW': '已移除自訂語言包「{name}」',
  },
  'settings.language.toast.templateExported': {
    en: 'Exported base Language Pack template ({count} keys)',
    'zh-TW': '已匯出英文基準語言包範本（共 {count} 組詞條）',
  },

  'settings.config.title': {
    en: 'Standalone Local Config (Preserved Across Updates)',
    'zh-TW': '獨立本機設定檔（更新程式不遺失）',
  },
  'settings.config.diskSynced': {
    en: 'Synced to Disk',
    'zh-TW': '已同步至磁碟',
  },
  'settings.config.browserCache': {
    en: 'Browser Cache',
    'zh-TW': '瀏覽器快取',
  },
  'settings.config.exportBtn': {
    en: 'Export Settings',
    'zh-TW': '匯出設定',
  },
  'settings.config.exportToast': {
    en: 'Exported settings file jotbrink-settings.json',
    'zh-TW': '已匯出獨立設定檔 jotbrink-settings.json',
  },
  'settings.config.importBtn': {
    en: 'Import Settings',
    'zh-TW': '匯入設定',
  },
  'settings.config.importToast': {
    en: 'Imported and synced global settings!',
    'zh-TW': '已匯入並同步全局設定檔！',
  },
  'settings.config.importError': {
    en: 'Invalid settings JSON format',
    'zh-TW': '設定檔 JSON 格式無效',
  },
  'settings.config.fileLocation': {
    en: 'File path: {path}',
    'zh-TW': '檔案位置：{path}',
  },

  'settings.customTheme.title': {
    en: 'Custom Palette Themes',
    'zh-TW': '自訂色票主題',
  },
  'settings.customTheme.savedCount': {
    en: '{count} saved',
    'zh-TW': '已存 {count} 套',
  },
  'settings.customTheme.openStudio': {
    en: 'Open Theme Studio',
    'zh-TW': '開啟色票主題產生器',
  },

  'settings.uiChrome.title': {
    en: 'Sync App Chrome with Canvas Theme',
    'zh-TW': '整體 UI 介面配色連動',
  },
  'settings.uiChrome.desc': {
    en: 'Automatically harmonize toolbars, sidebars, inspector, accents, and modals with the active canvas theme',
    'zh-TW': '開啟後，工具列、側邊欄、檢查器、按鈕強調色與彈窗會自動跟隨目前畫布主題一體換色',
  },
  'settings.uiChrome.syncDefault': {
    en: 'Follow Canvas (Default)',
    'zh-TW': '隨畫布連動（預設）',
  },
  'settings.uiChrome.lockUi': {
    en: 'Lock Fixed UI',
    'zh-TW': '鎖定固定介面',
  },
  'settings.uiChrome.lockedLabel': {
    en: 'Locked outer UI theme (stays consistent across sheets):',
    'zh-TW': '鎖定的外圍介面主題（開不同畫布時外殼維持此配色）：',
  },
  'settings.uiChrome.themeDarkSuffix': {
    en: ' (Dark)',
    'zh-TW': '（深色）',
  },
  'settings.uiChrome.themeLightSuffix': {
    en: ' (Light)',
    'zh-TW': '（淺色）',
  },

  'settings.links.sectionTitle': {
    en: 'Global Link Settings (Applied to all "Follow Global" workbooks)',
    'zh-TW': '全局連結設定（套用於所有「跟隨全局」的檔案）',
  },
  'settings.links.resetBtn': {
    en: 'Reset Defaults',
    'zh-TW': '恢復預設',
  },
  'settings.links.autoFetchTitle': {
    en: 'Auto-fetch title & thumbnail when pasting URLs',
    'zh-TW': '貼上連結時自動擷取網頁標題與縮圖',
  },
  'settings.links.autoFetchDesc': {
    en: 'Uses the local parser service to fetch YouTube, Bilibili, Instagram, Facebook, X, and webpage metadata without CORS blocks',
    'zh-TW': '透過本機解析服務自動抓取 YouTube / Bilibili / IG / FB / X 與一般網頁資訊，免 CORS 封鎖',
  },
  'settings.links.separateRulesTitle': {
    en: 'Use separate display rules for Video / Social links vs. Webpages',
    'zh-TW': '區分「影片／社群連結」與「一般網頁」的顯示規則',
  },
  'settings.links.separateRulesDesc': {
    en: 'Show Thumbnail + Title for videos and IG/FB social posts while keeping general webpages compact as Title Only (Recommended)',
    'zh-TW': '開啟後可設定影片與 IG / FB 社群貼文顯示縮圖＋標題、一般網頁僅顯示標題（推薦）',
  },
  'settings.links.videoDefault': {
    en: 'Global Default for Video & Social Links',
    'zh-TW': '影片與社群連結全局預設',
  },
  'settings.links.webpageDefault': {
    en: 'Global Default for Webpages',
    'zh-TW': '一般網頁全局預設',
  },
  'settings.links.unifiedMode': {
    en: 'Unified Display Mode (Applies to both videos & webpages)',
    'zh-TW': '全局統一顯示模式（影片與網頁皆套用）',
  },
  'settings.links.thumbSizeTitle': {
    en: 'Global Default Thumbnail Size',
    'zh-TW': '全局預設縮圖尺寸',
  },

  'settings.thumbSize.xs': {
    en: 'XS (Row 64px)',
    'zh-TW': '極小（橫排 64px）',
  },
  'settings.thumbSize.sm': {
    en: 'Small (164px)',
    'zh-TW': '小（精巧 164px）',
  },
  'settings.thumbSize.md': {
    en: 'Medium (224px)',
    'zh-TW': '中（標準 224px）',
  },
  'settings.thumbSize.lg': {
    en: 'Large (288px)',
    'zh-TW': '大（劇院 288px）',
  },
  'settings.thumbSizeShort.xs': {
    en: 'XS 64px',
    'zh-TW': '極小 64px',
  },
  'settings.thumbSizeShort.sm': {
    en: 'S',
    'zh-TW': '小',
  },
  'settings.thumbSizeShort.md': {
    en: 'M',
    'zh-TW': '中',
  },
  'settings.thumbSizeShort.lg': {
    en: 'L',
    'zh-TW': '大',
  },

  'settings.workbookOverride.title': {
    en: 'Current Workbook Override: "{name}"',
    'zh-TW': '目前檔案專屬設定：「{name}」',
  },
  'settings.workbookOverride.priorityBadge': {
    en: 'Overrides Global',
    'zh-TW': '優先於全局',
  },
  'settings.workbookOverride.inherit': {
    en: 'Follow Global',
    'zh-TW': '跟隨全局',
  },
  'settings.workbookOverride.thumbSizeLabel': {
    en: 'Workbook thumbnail size override:',
    'zh-TW': '本檔縮圖尺寸覆寫：',
  },

  'settings.canvas.sectionTitle': {
    en: 'Canvas Interaction, Image Paste & Grid Snap',
    'zh-TW': '畫布互動、貼圖與網格吸附偏好',
  },
  'settings.canvas.imagePasteTitle': {
    en: 'Default behavior for Ctrl+V image paste',
    'zh-TW': 'Ctrl+V 貼上圖片預設行為',
  },
  'settings.canvas.imagePasteDesc': {
    en: 'Use Ctrl+Shift+V or drag an image onto a topic at any time to attach directly',
    'zh-TW': '隨時可按 Ctrl+Shift+V 或將圖片拖曳至節點上直接附掛',
  },
  'settings.canvas.imagePasteChild': {
    en: 'Add as Subtopic (Recommended)',
    'zh-TW': '新增為子節點（建議）',
  },
  'settings.canvas.imagePasteAttach': {
    en: 'Attach to Selected Topic',
    'zh-TW': '附掛於選中節點',
  },
  'settings.canvas.leftDragTitle': {
    en: 'Empty Canvas Left-Drag Gesture',
    'zh-TW': '空白畫布「左鍵直接拖曳」手勢',
  },
  'settings.canvas.leftDragDesc': {
    en: 'Right-drag, middle-drag, or Space + left-drag always pans the canvas',
    'zh-TW': '右鍵／中鍵／按住 Space+左鍵 隨時都可平移畫布',
  },
  'settings.canvas.leftDragSelect': {
    en: 'Marquee Select (Recommended)',
    'zh-TW': '框選多選（建議）',
  },
  'settings.canvas.leftDragPan': {
    en: 'Pan Canvas',
    'zh-TW': '平移畫布',
  },
  'settings.canvas.snapTitle': {
    en: 'Snap to Grid when dragging topics freely',
    'zh-TW': '自由移動節點時自動吸附背景網格',
  },
  'settings.canvas.snapDesc': {
    en: 'Aligns floating topics and level-1 branch offsets to the dot grid for tidy layouts',
    'zh-TW': '拖曳自由主題與第一層主分支偏移時對齊網格，維持畫面整潔',
  },
  'settings.canvas.snapOn': {
    en: '🧲 On',
    'zh-TW': '🧲 已開啟',
  },
  'settings.canvas.snapOff': {
    en: 'Off',
    'zh-TW': '已關閉',
  },
  'settings.canvas.floatingSearchTitle': {
    en: 'Enable Top Floating Ctrl+F Search Bar',
    'zh-TW': '啟用頂端 Ctrl+F 浮動搜尋條',
  },
  'settings.canvas.floatingSearchDesc': {
    en: 'Off by default (left Outline sidebar handles live filtering & cross-sheet search). Turn on to show a floating top bar on Ctrl+F.',
    'zh-TW': '預設關閉（由左側綱要側邊欄承擔即時過濾與跨畫布搜尋）；開啟後按 Ctrl+F 改顯示畫布頂端浮動搜尋列',
  },
  'settings.canvas.toggleOn': {
    en: 'Enabled',
    'zh-TW': '已開啟',
  },
  'settings.canvas.toggleOffDefault': {
    en: 'Off (Default)',
    'zh-TW': '已關閉（預設）',
  },

  'settings.preview.sectionTitle': {
    en: 'Live Preview for Current Workbook (Computed from 3-tier rules above)',
    'zh-TW': '目前檔案即時效果預覽（依上方三層規則計算）',
  },
  'settings.preview.videoSampleTitle': {
    en: 'Visual Thinking in 10 Minutes: Master Structured Mind Maps',
    'zh-TW': '高效心智圖思考法：10 分鐘掌握結構化整理',
  },
  'settings.preview.webSampleTitle': {
    en: 'TypeScript 5.7 Official Documentation — Handbook',
    'zh-TW': 'TypeScript 5.7 官方文件 — Handbook',
  },
  'settings.preview.videoSampleSite': {
    en: 'YouTube · Knowledge Channel',
    'zh-TW': 'YouTube · 知識頻道',
  },
  'settings.preview.videoLabel': {
    en: 'Video Link Preview',
    'zh-TW': '影片連結預覽',
  },
  'settings.preview.webLabel': {
    en: 'Webpage Link Preview',
    'zh-TW': '一般網頁預覽',
  },
  'settings.preview.xsRowHint': {
    en: '{site} · 64×36 compact row',
    'zh-TW': '{site} · 64×36 精巧橫排',
  },
  'settings.preview.webCoverFallback': {
    en: 'Webpage Cover Preview',
    'zh-TW': '網頁封面預覽圖',
  },

  'settings.runtime.sectionTitle': {
    en: 'Desktop Standalone Window & Background Service',
    'zh-TW': '桌面獨立視窗與背景服務',
  },
  'settings.runtime.standaloneBadge': {
    en: 'Standalone App Window',
    'zh-TW': '獨立 App 視窗模式',
  },
  'settings.runtime.browserTabBadge': {
    en: 'Browser Tab',
    'zh-TW': '一般瀏覽器分頁',
  },
  'settings.runtime.lanShare': {
    en: 'LAN Shared 0.0.0.0',
    'zh-TW': '區網共享 0.0.0.0',
  },
  'settings.runtime.localOnly': {
    en: 'Local 127.0.0.1',
    'zh-TW': '本機 127.0.0.1',
  },
  'settings.runtime.standaloneService': {
    en: 'Silent Background Service',
    'zh-TW': '無黑框背景正式服務',
  },
  'settings.runtime.devService': {
    en: 'Vite Dev Server',
    'zh-TW': 'Vite 開發模式服務',
  },
  'settings.runtime.uptimeLabel': {
    en: 'Uptime {uptime}',
    'zh-TW': '已運行 {uptime}',
  },
  'settings.runtime.uptimeSec': {
    en: '{sec}s',
    'zh-TW': '{sec} 秒',
  },
  'settings.runtime.uptimeMinSec': {
    en: '{min}m {sec}s',
    'zh-TW': '{min} 分 {sec} 秒',
  },
  'settings.runtime.uptimeHrMin': {
    en: '{hr}h {min}m',
    'zh-TW': '{hr} 小時 {min} 分',
  },
  'settings.runtime.stopping': {
    en: 'Stopping…',
    'zh-TW': '關閉中…',
  },
  'settings.runtime.confirmStop': {
    en: 'Click Again to Confirm Stop',
    'zh-TW': '再點一次確認關閉服務',
  },
  'settings.runtime.stopBtn': {
    en: 'Stop Service',
    'zh-TW': '關閉背景服務',
  },
  'settings.runtime.stoppingToast': {
    en: 'Jotbrink background service is shutting down safely. You can close this window.',
    'zh-TW': 'Jotbrink 背景服務正在安全關閉，可隨時關閉此視窗',
  },
  'settings.runtime.stopFailed': {
    en: 'Unable to stop background service',
    'zh-TW': '無法關閉背景服務',
  },
  'settings.runtime.stopSent': {
    en: 'Shutdown signal sent (double-click the desktop Jotbrink icon to start again)',
    'zh-TW': '已送出關閉指令（若需再次啟動請雙擊桌面 Jotbrink 圖示）',
  },
  'settings.runtime.offlineHint': {
    en: 'No local background service detected (offline or cached dev mode).',
    'zh-TW': '未偵測到本機背景服務執行狀態（離線或開發快取模式）。',
  },
  'settings.runtime.scriptSilent': {
    en: 'Silent desktop window:',
    'zh-TW': '靜默獨立視窗：',
  },
  'settings.runtime.scriptLan': {
    en: 'Mobile LAN silent mode:',
    'zh-TW': '手機區網靜默版：',
  },
  'settings.runtime.scriptShortcut': {
    en: 'Create desktop shortcut:',
    'zh-TW': '建立桌面捷徑：',
  },
  'settings.runtime.scriptStop': {
    en: 'One-click stop service:',
    'zh-TW': '一鍵停止服務：',
  },

  // ── ShortcutSettingsTab ──
  'shortcutsTab.title': {
    en: 'All Keyboard Shortcuts (Click any key pill on the right to record)',
    'zh-TW': '全部快捷鍵總表（點擊右側按鍵膠囊即可錄製新鍵位）',
  },
  'shortcutsTab.customizedCount': {
    en: '{count} customized',
    'zh-TW': '已自訂 {count} 項',
  },
  'shortcutsTab.resetAll': {
    en: 'Reset All Defaults',
    'zh-TW': '全部還原預設',
  },
  'shortcutsTab.searchPlaceholder': {
    en: 'Search action or key (e.g. Ink, Alt+O, Flip, F5)',
    'zh-TW': '搜尋功能名稱或按鍵（例如：塗鴉、Alt+O、翻轉、F5）',
  },
  'shortcutsTab.filter.all': {
    en: 'All ({count})',
    'zh-TW': '全部 ({count})',
  },
  'shortcutsTab.filter.editing': {
    en: 'Topic Editing',
    'zh-TW': '節點編輯',
  },
  'shortcutsTab.filter.navigation': {
    en: 'Views & Panels',
    'zh-TW': '視圖面板',
  },
  'shortcutsTab.filter.ink': {
    en: 'Ink Mode',
    'zh-TW': '塗鴉模式',
  },
  'shortcutsTab.platformHint1': {
    en: '• Cross-platform physical key matching (Windows',
    'zh-TW': '• 支援實體鍵位跨平台比對（Windows',
  },
  'shortcutsTab.platformHint2': {
    en: 'maps automatically to Mac',
    'zh-TW': '自動對應 Mac',
  },
  'shortcutsTab.platformHint3': {
    en: ', fixing Mac',
    'zh-TW': '，並修復 Mac',
  },
  'shortcutsTab.platformHint4': {
    en: 'combos). Saved permanently in',
    'zh-TW': '組合鍵），設定會永久保存於',
  },
  'shortcutsTab.toast.updated': {
    en: 'Updated "{label}" shortcut to {combo}',
    'zh-TW': '已更新「{label}」快捷鍵為 {combo}',
  },
  'shortcutsTab.toast.resetOne': {
    en: 'Reset "{label}" to default ({combo})',
    'zh-TW': '已將「{label}」還原預設（{combo}）',
  },
  'shortcutsTab.toast.resetAll': {
    en: 'All keyboard shortcuts reset to defaults',
    'zh-TW': '已將全部快捷鍵還原為預設值',
  },
  'shortcutsTab.warning.reserved': {
    en: '{combo} cannot be assigned: {reason}. Please press another key combination.',
    'zh-TW': '{combo} 無法指定：{reason}，請改按其他組合鍵',
  },
  'shortcutsTab.conflict.prefix': {
    en: 'Shortcut',
    'zh-TW': '快捷鍵',
  },
  'shortcutsTab.conflict.suffix': {
    en: 'conflicts with "{targets}". Override it?',
    'zh-TW': '與「{targets}」衝突，是否覆蓋？',
  },
  'shortcutsTab.conflict.separator': {
    en: ', ',
    'zh-TW': '、',
  },
  'shortcutsTab.conflict.confirm': {
    en: 'Override',
    'zh-TW': '確認覆蓋',
  },
  'shortcutsTab.groupCount': {
    en: '{count} items',
    'zh-TW': '{count} 項',
  },
  'shortcutsTab.customizedBadge': {
    en: 'Custom',
    'zh-TW': '已自訂',
  },
  'shortcutsTab.recordTooltip': {
    en: 'Click and press a new key combination (Esc to cancel)',
    'zh-TW': '點擊後直接按下想設定的新快捷鍵（按 Esc 取消）',
  },
  'shortcutsTab.recordingPrompt': {
    en: 'Press keys…',
    'zh-TW': '請按新按鍵…',
  },
  'shortcutsTab.resetOneTooltip': {
    en: 'Reset to default ({combo})',
    'zh-TW': '還原預設 ({combo})',
  },
  'shortcutsTab.noResults': {
    en: 'No shortcuts matching "{query}"',
    'zh-TW': '找不到符合「{query}」的快捷鍵項目',
  },
  'shortcutsTab.fixedTitle': {
    en: 'System Gestures & Reserved Keys (Reference Only)',
    'zh-TW': '系統手勢與固定保留鍵（僅供查詢）',
  },

  // ── CustomThemeModal ──
  'themeModal.title': {
    en: 'Custom Palette Theme Studio',
    'zh-TW': '自訂色票主題產生器',
  },
  'themeModal.subtitle': {
    en: 'Paste any color palette or Coolors URL to derive a full Light/Dark theme with WCAG contrast protection',
    'zh-TW': '貼上一組色票或 Coolors 連結，自動推導淺／深色完整主題與 WCAG 對比保護',
  },
  'themeModal.newThemeDefaultName': {
    en: 'New Custom Theme',
    'zh-TW': '新自訂主題',
  },
  'themeModal.customPaletteDefaultName': {
    en: 'Custom Palette Theme',
    'zh-TW': '自訂色票主題',
  },
  'themeModal.copyName': {
    en: '{name} (Copy)',
    'zh-TW': '{name}（副本）',
  },
  'themeModal.importBtn': {
    en: 'Import Palette JSON',
    'zh-TW': '匯入色票 JSON',
  },
  'themeModal.exportAllBtn': {
    en: 'Export All ({count})',
    'zh-TW': '匯出全部 ({count})',
  },
  'themeModal.closeTooltip': {
    en: 'Close (Esc)',
    'zh-TW': '關閉 (Esc)',
  },
  'themeModal.newThemeBtn': {
    en: 'New Theme',
    'zh-TW': '建立新主題',
  },
  'themeModal.savedLabel': {
    en: 'Saved ({count}):',
    'zh-TW': '已儲存 ({count})：',
  },
  'themeModal.loadThemeTooltip': {
    en: 'Load this custom theme for editing',
    'zh-TW': '載入編輯此自訂主題',
  },
  'themeModal.activeBadge': {
    en: 'Active',
    'zh-TW': '使用中',
  },
  'themeModal.duplicateTooltip': {
    en: 'Duplicate theme',
    'zh-TW': '複製此主題',
  },
  'themeModal.deleteTooltip': {
    en: 'Delete theme',
    'zh-TW': '刪除此自訂主題',
  },
  'themeModal.emptySavedHint': {
    en: 'No saved custom themes yet — paste colors below or pick a curated palette to start!',
    'zh-TW': '尚未儲存自訂主題 — 在下方貼入色票或挑選靈感色票即可開始！',
  },
  'themeModal.nameLabel': {
    en: 'Theme Name',
    'zh-TW': '主題名稱',
  },
  'themeModal.namePlaceholder': {
    en: 'e.g. Mediterranean Terracotta, Kyoto Matcha',
    'zh-TW': '例如：地中海暖陶、京都抹茶',
  },
  'themeModal.baseModeLabel': {
    en: 'Base Appearance',
    'zh-TW': '基底明暗模式',
  },
  'themeModal.baseLight': {
    en: 'Light Base',
    'zh-TW': '淺色基底',
  },
  'themeModal.baseDark': {
    en: 'Dark Base',
    'zh-TW': '深色基底',
  },
  'themeModal.pasteHeading': {
    en: 'Paste Palette (Hex / Coolors URL / ColorHunt URL)',
    'zh-TW': '貼入色票（Hex 色碼 / Coolors 連結 / ColorHunt 連結）',
  },
  'themeModal.wcagAuto': {
    en: 'WCAG Contrast Guard',
    'zh-TW': 'WCAG 自動護眼對比',
  },
  'themeModal.palettePlaceholder': {
    en: '#264653, #2A9D8F, #E9C46A, #F4A261, #E76F51 or https://coolors.co/...',
    'zh-TW': '#264653, #2A9D8F, #E9C46A, #F4A261, #E76F51 或 https://coolors.co/...',
  },
  'themeModal.parseBtnTooltip': {
    en: 'Parse input colors; click again with unchanged colors to cycle visual variants',
    'zh-TW': '解析輸入框色碼；若色碼未變，再點一次會自動切換下一組配色變化',
  },
  'themeModal.parseBtnUpdated': {
    en: 'Updated',
    'zh-TW': '已更新配色',
  },
  'themeModal.parseBtnLabel': {
    en: 'Parse / Shuffle',
    'zh-TW': '解析／換色',
  },
  'themeModal.swatchBarPrefix': {
    en: 'Palette Swatches (Style: ',
    'zh-TW': '色票盤（目前風格：',
  },
  'themeModal.swatchBarSuffix': {
    en: ')',
    'zh-TW': '）',
  },
  'themeModal.cycleVariantTooltip': {
    en: 'Cycle palette algorithms (Balanced / Vibrant / Soft Morandi / High Contrast / Reversed)',
    'zh-TW': '在同一組色票內切換不同配色演算法（經典平衡 / 活力鮮明 / 柔霧莫蘭迪 / 高對比撞色 / 反序換韻）',
  },
  'themeModal.cycleVariantBtn': {
    en: 'Next Variant',
    'zh-TW': '換一組變化',
  },
  'themeModal.rotateAnchorTooltip': {
    en: 'Rotate which swatch anchors the central topic and canvas tint',
    'zh-TW': '輪換以不同色票作為中心主題與畫布氛圍主色',
  },
  'themeModal.rotateAnchorBtn': {
    en: 'Rotate Anchor',
    'zh-TW': '輪換主色',
  },
  'themeModal.resetManualTooltip': {
    en: 'Discard manual token edits below and restore auto-derived colors',
    'zh-TW': '放棄下方細部微調，還原回自動推導配色',
  },
  'themeModal.resetManualBtn': {
    en: 'Reset Tweaks',
    'zh-TW': '還原細調',
  },
  'themeModal.removeSwatchTooltip': {
    en: 'Remove swatch',
    'zh-TW': '移除此色票',
  },
  'themeModal.addSwatchBtn': {
    en: 'Add',
    'zh-TW': '加色',
  },
  'themeModal.curatedHeading': {
    en: 'Curated Starter Palettes (Click to apply)',
    'zh-TW': '快速靈感色票（點擊一鍵試套）',
  },
  'themeModal.advancedToggle': {
    en: 'Fine-Tune Individual Tokens (Canvas / Topics / Branches / UI Chrome)',
    'zh-TW': '細部微調個別配色（畫布 / 節點 / 6 色分支 / 整體 UI 介面）',
  },
  'themeModal.token.canvasBg': { en: 'Canvas Background', 'zh-TW': '畫布底色' },
  'themeModal.token.rootBg': { en: 'Central Topic Fill', 'zh-TW': '中心主題底色' },
  'themeModal.token.rootText': { en: 'Central Topic Text', 'zh-TW': '中心主題字色' },
  'themeModal.token.rootBorder': { en: 'Central Topic Border', 'zh-TW': '中心主題邊框' },
  'themeModal.token.nodeBg': { en: 'Topic Card Fill', 'zh-TW': '節點卡片底色' },
  'themeModal.token.nodeText': { en: 'Topic Body Text', 'zh-TW': '節點正文色' },
  'themeModal.token.nodeSubText': { en: 'Topic Secondary Text', 'zh-TW': '節點次要字色' },
  'themeModal.token.nodeBorder': { en: 'Topic Card Border', 'zh-TW': '節點卡片邊框' },
  'themeModal.token.selectionRing': { en: 'Selection Ring', 'zh-TW': '選取聚焦框色' },
  'themeModal.token.uiAccent': { en: 'UI Accent Color', 'zh-TW': '介面主按鈕強調色' },
  'themeModal.token.uiSurface': { en: 'UI Toolbar Surface', 'zh-TW': '介面工具列面板底色' },
  'themeModal.token.uiSurfaceTint': { en: 'UI Chrome Tint', 'zh-TW': '介面灰階與邊框色溫' },
  'themeModal.branchPaletteHeading': {
    en: 'Branch Color Cycle (Assigned sequentially to level-1 branches)',
    'zh-TW': '分支循環色盤（第 1 層主分支依序輪流取色）',
  },
  'themeModal.addBranchColor': {
    en: '+ Add Branch Color',
    'zh-TW': '+ 新增分支色',
  },

  'themeModal.livePreviewTitle': {
    en: 'Live Canvas Preview',
    'zh-TW': '即時畫布預覽',
  },
  'themeModal.livePreviewBgOn': {
    en: 'Live Background Preview',
    'zh-TW': '同步預覽背景畫布',
  },
  'themeModal.livePreviewMiniOnly': {
    en: 'Mini Preview Only',
    'zh-TW': '僅小窗預覽',
  },
  'themeModal.preview.node1': { en: 'Core Concept', 'zh-TW': '核心概念' },
  'themeModal.preview.node1Sub': { en: 'Branch 1', 'zh-TW': '主幹一' },
  'themeModal.preview.node2': { en: 'Ideas', 'zh-TW': '靈感發想' },
  'themeModal.preview.node2Sub': { en: 'Selected', 'zh-TW': '已選中聚焦' },
  'themeModal.preview.node3': { en: 'Next Steps', 'zh-TW': '執行步驟' },
  'themeModal.preview.node3Sub': { en: '3 subtopics', 'zh-TW': '子節點 ×3' },
  'themeModal.preview.node4': { en: 'Highlights', 'zh-TW': '視覺重點' },
  'themeModal.preview.node4Sub': { en: 'Branch 4', 'zh-TW': '主幹四' },
  'themeModal.preview.node5': { en: 'References', 'zh-TW': '參考資料' },
  'themeModal.preview.node5Sub': { en: 'Link cards', 'zh-TW': '含縮圖卡片' },
  'themeModal.preview.node6': { en: 'Action List', 'zh-TW': '行動清單' },
  'themeModal.preview.node6Sub': { en: '2/3 done', 'zh-TW': '2/3 完成' },
  'themeModal.preview.rootFallback': { en: 'Central Topic', 'zh-TW': '中心主題' },
  'themeModal.preview.darkTheme': { en: 'Dark Theme', 'zh-TW': '深色主題' },
  'themeModal.preview.lightTheme': { en: 'Light Theme', 'zh-TW': '淺色主題' },

  'themeModal.branchBarLabel': {
    en: 'Branch Cycle ({count} colors)',
    'zh-TW': '分支循環色（{count} 色）',
  },
  'themeModal.branchBarTooltip': {
    en: 'Branch #{index}: {color}',
    'zh-TW': '分支 #{index}: {color}',
  },
  'themeModal.wcagTitle': {
    en: 'WCAG 2.1 Contrast Check',
    'zh-TW': 'WCAG 2.1 對比度保護檢測',
  },
  'themeModal.wcagPass': {
    en: 'All Pass AA ✓',
    'zh-TW': '全數通過 AA ✓',
  },
  'themeModal.wcagRepairBtn': {
    en: '🛡️ Auto-Fix Contrast',
    'zh-TW': '🛡️ 一鍵修復對比',
  },
  'themeModal.wcagLow': {
    en: 'Low',
    'zh-TW': '偏低',
  },
  'themeModal.storageTitle': {
    en: 'Saved permanently in local config ({status})',
    'zh-TW': '永久保存於本機設定檔（{status}）',
  },
  'themeModal.storageDisk': {
    en: 'Synced to Disk',
    'zh-TW': '已同步磁碟',
  },
  'themeModal.storageCache': {
    en: 'Browser Cache',
    'zh-TW': '瀏覽器快取',
  },
  'themeModal.exportSingleBtn': {
    en: 'Export Theme JSON',
    'zh-TW': '匯出此主題 JSON',
  },
  'themeModal.copyJsonBtn': {
    en: 'Copy JSON',
    'zh-TW': '複製 JSON',
  },
  'themeModal.saveOnlyBtn': {
    en: 'Save Only',
    'zh-TW': '僅儲存',
  },
  'themeModal.saveApplyBtn': {
    en: 'Save & Apply',
    'zh-TW': '儲存並套用',
  },

  'themeModal.feedback.variantSwitched': {
    en: 'Switched to "{label}" ({current}/{total}) — {desc}',
    'zh-TW': '已切換配色變化「{label}」({current}/{total}) — {desc}',
  },
  'themeModal.feedback.parseError': {
    en: 'No valid colors found. Try "#264653, #2A9D8F" or paste a Coolors URL.',
    'zh-TW': '找不到合法色碼，請輸入如 #264653, #2A9D8F 或貼上 Coolors 連結',
  },
  'themeModal.feedback.reappliedReset': {
    en: 'Re-applied "{label}" using {count} colors and cleared manual tweaks',
    'zh-TW': '已依目前 {count} 色重新套用「{label}」並清除手動細調',
  },
  'themeModal.feedback.parsedColors': {
    en: 'Parsed {count} colors and generated "{label}" palette',
    'zh-TW': '已解析 {count} 個色票並套用「{label}」自動配色',
  },
  'themeModal.feedback.rotatedAnchor': {
    en: 'Rotated primary root color to swatch #{index} ({color})',
    'zh-TW': '已輪換中心主色至色票 #{index}（{color}）',
  },
  'themeModal.feedback.manualReset': {
    en: 'Reset manual tweaks back to auto-derived palette',
    'zh-TW': '已還原手動細調為自動配色',
  },
  'themeModal.feedback.presetApplied': {
    en: 'Applied curated palette "{name}"',
    'zh-TW': '已套用「{name}」靈感色票',
  },
  'themeModal.toast.savedAndApplied': {
    en: 'Saved and applied custom theme "{name}"',
    'zh-TW': '已儲存並套用自訂主題「{name}」',
  },
  'themeModal.toast.savedToDisk': {
    en: 'Saved custom theme "{name}" to local settings',
    'zh-TW': '已儲存自訂主題「{name}」至本機設定檔',
  },
  'themeModal.toast.deleted': {
    en: 'Deleted custom theme "{name}"',
    'zh-TW': '已刪除自訂主題「{name}」',
  },
  'themeModal.toast.duplicated': {
    en: 'Created theme copy "{name}"',
    'zh-TW': '已建立副本「{name}」',
  },
  'themeModal.toast.exportedSingle': {
    en: 'Exported theme file {filename}',
    'zh-TW': '已匯出主題色票檔 {filename}',
  },
  'themeModal.toast.exportedAll': {
    en: 'Exported all {count} custom themes',
    'zh-TW': '已匯出全部 {count} 套自訂主題',
  },
  'themeModal.toast.copiedJson': {
    en: 'Copied theme JSON to clipboard',
    'zh-TW': '已複製主題色票 JSON 至剪貼簿',
  },
  'themeModal.toast.copyJsonFailed': {
    en: 'Unable to write to clipboard. Please use the Export JSON button instead.',
    'zh-TW': '無法寫入剪貼簿，請改用匯出 JSON 按鈕',
  },
  'themeModal.toast.importInvalid': {
    en: 'Invalid theme palette JSON',
    'zh-TW': '匯入的色票 JSON 無效',
  },
  'themeModal.toast.importedOne': {
    en: 'Imported custom theme "{name}"',
    'zh-TW': '已匯入自訂主題「{name}」',
  },
  'themeModal.toast.importedMany': {
    en: 'Imported {count} custom themes',
    'zh-TW': '已成功匯入 {count} 套自訂主題',
  },
  'themeModal.toast.importReadFailed': {
    en: 'Failed to read theme file',
    'zh-TW': '讀取主題檔案失敗',
  },
  'themeModal.toast.contrastRepaired': {
    en: 'Automatically adjusted low-contrast colors to meet WCAG AA',
    'zh-TW': '已自動修正低對比度色彩以符合 WCAG 標準',
  },

  // ── CommandPalette ──
  'palette.placeholder': {
    en: 'Type a command (e.g. Boundary, Summary, ZEN, Minimap, Templates, Language)…',
    'zh-TW': '輸入指令（如：外框、概要、關聯線、ZEN、小地圖、範本、語言）…',
  },
  'palette.noResults': {
    en: 'No matching commands found',
    'zh-TW': '找不到符合的指令',
  },
  'palette.calloutDefault': {
    en: 'Key Note',
    'zh-TW': '重點備註',
  },
  'palette.milestoneTitle': {
    en: 'Manual Milestone {time}',
    'zh-TW': '手動里程碑 {time}',
  },
  'palette.toast.langSwitched': {
    en: 'Interface language switched to {language}',
    'zh-TW': '介面語言已切換為 {language}',
  },

  'palette.group.visual': { en: 'Visual Elements', 'zh-TW': 'XMind 視覺元素' },
  'palette.group.linksAndTools': { en: 'Links & Tools', 'zh-TW': '連結與工具' },
  'palette.group.structure': { en: 'Structure & Views', 'zh-TW': '結構與視圖' },
  'palette.group.focusPitch': { en: 'Focus & Presentation', 'zh-TW': '專注與演說' },
  'palette.group.split': { en: 'Multi-Workbook & Split View', 'zh-TW': '多檔案與並排視窗' },
  'palette.group.history': { en: 'Version History & Backups', 'zh-TW': '版本歷史與備份' },
  'palette.group.focusNav': { en: 'Focus & Navigation', 'zh-TW': '專注與導覽' },
  'palette.group.linksAndFiles': { en: 'Smart Links & Files', 'zh-TW': '智慧連結與檔案' },
  'palette.group.language': { en: 'Language', 'zh-TW': '介面語言' },
  'palette.group.themes': { en: 'Color Themes', 'zh-TW': '色彩主題' },

  'palette.cmd.boundary': {
    en: 'Add / Toggle Boundary Group',
    'zh-TW': '新增／切換外框分組（Boundary）',
  },
  'palette.kw.boundary': {
    en: 'boundary group box frame 外框 分組 框選',
    'zh-TW': 'boundary group box frame 外框 分組 框選',
  },
  'palette.cmd.summary': {
    en: 'Add Brace Summary',
    'zh-TW': '新增花括號概要（Summary）',
  },
  'palette.kw.summary': {
    en: 'summary brace bracket 概要 總結 括號',
    'zh-TW': 'summary brace bracket 概要 總結 括號',
  },
  'palette.cmd.relationship': {
    en: 'Create Cross-Branch Relationship Line (MindNode Style)',
    'zh-TW': '建立跨分支關聯線（MindNode 風格即時拉線）',
  },
  'palette.kw.relationship': {
    en: 'relationship mindnode link arrow ctrl+l 關聯 連線 箭頭',
    'zh-TW': 'relationship mindnode link arrow ctrl+l 關聯 連線 箭頭',
  },
  'palette.cmd.callout': {
    en: 'Add / Update Callout Bubble',
    'zh-TW': '新增／更新標註氣泡（Callout）',
  },
  'palette.kw.callout': {
    en: 'callout bubble annotation 氣泡 標註 提醒',
    'zh-TW': 'callout bubble annotation 氣泡 標註 提醒',
  },
  'palette.cmd.handDrawnOff': {
    en: 'Disable Hand-Drawn Sketch Style (Standard Lines)',
    'zh-TW': '關閉手繪草圖風格（回標準線條）',
  },
  'palette.cmd.handDrawnOn': {
    en: 'Enable Hand-Drawn Sketch Style',
    'zh-TW': '開啟手繪草圖風格（Hand-Drawn Sketch）',
  },
  'palette.kw.handDrawn': {
    en: 'sketch hand drawn rough stroke 手繪 草圖 筆觸',
    'zh-TW': 'sketch hand drawn rough stroke 手繪 草圖 筆觸',
  },
  'palette.cmd.batchRefreshLinks': {
    en: 'Batch Refresh All Link Titles & Thumbnails on Sheet',
    'zh-TW': '批次刷新本畫布所有連結標題與縮圖',
  },
  'palette.kw.batchRefreshLinks': {
    en: 'refresh links thumbnail metadata 批次 刷新 縮圖 連結',
    'zh-TW': 'refresh links thumbnail metadata 批次 刷新 縮圖 連結',
  },
  'palette.cmd.detachFloating': {
    en: 'Detach Topic as Floating Topic',
    'zh-TW': '將目前節點脫離為自由主題（Floating Topic）',
  },
  'palette.kw.detachFloating': {
    en: 'detach floating free move 脫離 自由 移動',
    'zh-TW': 'detach floating free move 脫離 自由 移動',
  },
  'palette.cmd.resetBranchOffsets': {
    en: 'Reset Level-1 Branch Offsets & Auto-Align',
    'zh-TW': '重置第一層主分支自由位置並自動對齊',
  },
  'palette.kw.resetBranchOffsets': {
    en: 'reset align offset branch 重置 對齊 主分支',
    'zh-TW': 'reset align offset branch 重置 對齊 主分支',
  },
  'palette.cmd.addSubtopic': {
    en: 'Add Subtopic',
    'zh-TW': '新增子主題',
  },
  'palette.kw.addSubtopic': {
    en: 'add subtopic child node branch tab 新增 子主題 子節點 分支',
    'zh-TW': 'add subtopic child node branch tab 新增 子主題 子節點 分支',
  },
  'palette.cmd.createRootTopic': {
    en: 'Create Central Topic',
    'zh-TW': '建立主節點',
  },
  'palette.kw.createRootTopic': {
    en: 'create add central root topic empty canvas',
    'zh-TW': 'create add 新增 建立 中心 主節點 空畫布',
  },
  'palette.cmd.clearCanvas': {
    en: 'Clear All Topics on Canvas',
    'zh-TW': '清空畫布所有節點',
  },
  'palette.kw.clearCanvas': {
    en: 'clear empty delete all topics reset canvas 0 nodes',
    'zh-TW': 'clear empty 清空 清除 刪除 全部 0 節點 空畫布',
  },
  'palette.cmd.selectSubtree': {
    en: 'Multi-Select: Select Entire Subtree',
    'zh-TW': '多選：選取目前節點的整棵子樹',
  },
  'palette.kw.selectSubtree': {
    en: 'select subtree multi batch 多選 子樹 批次',
    'zh-TW': 'select subtree multi batch 多選 子樹 批次',
  },
  'palette.cmd.selectSiblings': {
    en: 'Multi-Select: Select All Sibling Topics',
    'zh-TW': '多選：選取與目前節點同層的所有節點',
  },
  'palette.kw.selectSiblings': {
    en: 'select siblings multi 多選 同層 兄弟',
    'zh-TW': 'select siblings multi 多選 同層 兄弟',
  },

  'palette.cmd.structMindmap': {
    en: 'Switch Structure: Mind Map',
    'zh-TW': '切換為：心智圖（Mind Map）',
  },
  'palette.kw.structMindmap': {
    en: 'mindmap mind map structure 心智圖 結構',
    'zh-TW': 'mindmap mind map structure 心智圖 結構',
  },
  'palette.cmd.structLogicRight': {
    en: 'Switch Structure: Logic Chart (Right →)',
    'zh-TW': '切換為：向右邏輯圖（Logic Chart →）',
  },
  'palette.kw.structLogicRight': {
    en: 'logic right chart structure 邏輯圖 向右 結構',
    'zh-TW': 'logic right chart structure 邏輯圖 向右 結構',
  },
  'palette.cmd.structLogicLeft': {
    en: 'Switch Structure: Logic Chart (← Left)',
    'zh-TW': '切換為：向左邏輯圖（← Logic Chart）',
  },
  'palette.kw.structLogicLeft': {
    en: 'logic left chart structure 邏輯圖 向左 結構',
    'zh-TW': 'logic left chart structure 邏輯圖 向左 結構',
  },
  'palette.cmd.flipLogicBranch': {
    en: 'Logic Chart: Flip Selected Branch Side (Left ⇄ Right)',
    'zh-TW': '邏輯圖：僅翻轉目前選中分支方向（左 ⇄ 右）',
  },
  'palette.kw.flipLogicBranch': {
    en: 'logic branch flip single side 邏輯圖 翻轉 分支 單獨 左 右',
    'zh-TW': 'logic branch flip single side 邏輯圖 翻轉 分支 單獨 左 右',
  },
  'palette.cmd.toggleLogicDir': {
    en: 'Logic Chart: Flip Entire Chart Direction (Right ⇄ Left)',
    'zh-TW': '邏輯圖：全圖一鍵統一翻轉方向（全右 ⇄ 全左）',
  },
  'palette.kw.toggleLogicDir': {
    en: 'logic flip direction all chart 邏輯圖 翻轉 全圖 左 右 切換',
    'zh-TW': 'logic flip direction all chart 邏輯圖 翻轉 全圖 左 右 切換',
  },
  'palette.cmd.toggleLogicLine': {
    en: 'Toggle Logic Chart Line Style (Rounded Elbow ⇄ Smooth Curve)',
    'zh-TW': '切換邏輯圖連線風格（經典圓角折線 ⇄ 柔順曲線）',
  },
  'palette.kw.toggleLogicLine': {
    en: 'logic line elbow curve connector 邏輯圖 折線 曲線 連線',
    'zh-TW': 'logic line elbow curve connector 邏輯圖 折線 曲線 連線',
  },
  'palette.cmd.structTreechart': {
    en: 'Switch Structure: Tree Chart',
    'zh-TW': '切換為：樹狀圖（Tree Chart）',
  },
  'palette.kw.structTreechart': {
    en: 'treechart tree chart structure 樹狀圖 結構',
    'zh-TW': 'treechart tree chart structure 樹狀圖 結構',
  },
  'palette.cmd.structTreetable': {
    en: 'Switch Structure: Tree Table',
    'zh-TW': '切換為：樹狀表格（Tree Table）',
  },
  'palette.kw.structTreetable': {
    en: 'treetable tree table structure 樹狀表格 表格 結構',
    'zh-TW': 'treetable tree table structure 樹狀表格 表格 結構',
  },
  'palette.cmd.viewOutliner': {
    en: 'Switch View: Outliner',
    'zh-TW': '切換為：大綱視圖（Outliner）',
  },
  'palette.kw.viewOutliner': {
    en: 'outliner list view 大綱 清單',
    'zh-TW': 'outliner list view 大綱 清單',
  },

  'palette.cmd.pitchMode': {
    en: 'Start Presentation Pitch Mode',
    'zh-TW': '啟動演說簡報模式（Pitch Mode）',
  },
  'palette.kw.pitchMode': {
    en: 'pitch presentation slides f5 演說 簡報 投影片',
    'zh-TW': 'pitch presentation slides f5 演說 簡報 投影片',
  },
  'palette.cmd.aiAgent': {
    en: 'Open AI Agent Assistant (DSH / Codex / OpenCode / Doubao / WorkBuddy / MCP)',
    'zh-TW': '開啟 AI Agent 思維助手（DSH / Codex / OpenCode / 豆包 / WorkBuddy / MCP）',
  },
  'palette.kw.aiAgent': {
    en: 'ai agent mcp dsh codex opencode doubao workbuddy antigravity assistant 助手 豆包',
    'zh-TW': 'ai agent mcp dsh codex opencode doubao workbuddy antigravity assistant 助手 豆包',
  },
  'palette.cmd.splitNote': {
    en: 'Open Markdown Note in Right Split Pane',
    'zh-TW': '在右側 Split 分頁獨立開啟 Markdown 備註',
  },
  'palette.kw.splitNote': {
    en: 'note markdown split pane md 備註 筆記 分頁 並排',
    'zh-TW': 'note markdown split pane md 備註 筆記 分頁 並排',
  },
  'palette.cmd.splitWorkbook': {
    en: 'Dual-Workbook Split View (Compare Two Files Side by Side)',
    'zh-TW': '左右並排檢視兩份檔案（Dual-Workbook Split View）',
  },
  'palette.kw.splitWorkbook': {
    en: 'split dual workbook compare 並排 雙檔 分割',
    'zh-TW': 'split dual workbook compare 並排 雙檔 分割',
  },
  'palette.cmd.splitView': {
    en: 'Same-File Dual View Split (e.g. Mind Map + Tree Table)',
    'zh-TW': '同檔案左右雙視角並排（例如心智圖＋樹狀表格）',
  },
  'palette.kw.splitView': {
    en: 'split view dual live sync 雙視角 並排 即時連動',
    'zh-TW': 'split view dual live sync 雙視角 並排 即時連動',
  },
  'palette.cmd.versionHistory': {
    en: 'Open Version History & Auto-Backup Snapshots',
    'zh-TW': '開啟版本歷史與自動備份還原點',
  },
  'palette.kw.versionHistory': {
    en: 'history version snapshot backup restore 版本 歷史 備份 還原 時光機',
    'zh-TW': 'history version snapshot backup restore 版本 歷史 備份 還原 時光機',
  },
  'palette.cmd.createMilestone': {
    en: 'Create Pinned Manual Milestone Snapshot Now',
    'zh-TW': '立即建立手動里程碑還原點（永久保留）',
  },
  'palette.kw.createMilestone': {
    en: 'milestone checkpoint snapshot save 里程碑 還原點 快照 備份',
    'zh-TW': 'milestone checkpoint snapshot save 里程碑 還原點 快照 備份',
  },
  'palette.cmd.zen': {
    en: 'Toggle Zen Focus Mode (with Pomodoro Timer)',
    'zh-TW': '切換 ZEN 專注模式（含番茄鐘計時器）',
  },
  'palette.kw.zen': {
    en: 'zen focus fullscreen pomodoro 專注 全螢幕 番茄鐘',
    'zh-TW': 'zen focus fullscreen pomodoro 專注 全螢幕 番茄鐘',
  },
  'palette.cmd.expandAll': {
    en: 'Expand All Branches',
    'zh-TW': '一鍵展開全部分支（Expand All）',
  },
  'palette.kw.expandAll': {
    en: 'expand all unfold branches 全部展開 展開 分支',
    'zh-TW': 'expand all unfold branches 全部展開 展開 分支',
  },
  'palette.cmd.collapseAll': {
    en: 'Collapse All Branches',
    'zh-TW': '一鍵收合全部分支（Collapse All）',
  },
  'palette.kw.collapseAll': {
    en: 'collapse all fold branches 全部收合 收合 折疊 分支',
    'zh-TW': 'collapse all fold branches 全部收合 收合 折疊 分支',
  },
  'palette.cmd.expandDepth1': {
    en: 'Expand to Level 1 Main Branches Only',
    'zh-TW': '僅展開至第 1 層主分支',
  },
  'palette.kw.expandDepth1': {
    en: 'level 1 depth expand 層級 展開',
    'zh-TW': 'level 1 depth expand 層級 展開',
  },
  'palette.cmd.expandDepth2': {
    en: 'Expand to Level 2 Branches',
    'zh-TW': '展開至第 2 層分支',
  },
  'palette.kw.expandDepth2': {
    en: 'level 2 depth expand 層級 展開',
    'zh-TW': 'level 2 depth expand 層級 展開',
  },
  'palette.cmd.drillDownExit': {
    en: 'Exit Branch Focus (Return to Full Mind Map)',
    'zh-TW': '退出聚焦分支（返回完整心智圖）',
  },
  'palette.cmd.drillDownEnter': {
    en: 'Focus Selected Branch (Drill Down)',
    'zh-TW': '聚焦目前選取分支（Drill Down）',
  },
  'palette.kw.drillDown': {
    en: 'drill down focus branch 聚焦 分支',
    'zh-TW': 'drill down focus branch 聚焦 分支',
  },
  'palette.cmd.minimap': {
    en: 'Show / Hide Bottom-Right Minimap',
    'zh-TW': '顯示／隱藏右下角小地圖（Minimap）',
  },
  'palette.kw.minimap': {
    en: 'minimap overview navigator 小地圖 導覽 縮圖',
    'zh-TW': 'minimap overview navigator 小地圖 導覽 縮圖',
  },
  'palette.cmd.inspector': {
    en: 'Toggle Right Format & Property Inspector',
    'zh-TW': '開啟／關閉右側格式與屬性檢查器',
  },
  'palette.kw.inspector': {
    en: 'inspector style marker note 檢查器 樣式 標記 備註',
    'zh-TW': 'inspector style marker note 檢查器 樣式 標記 備註',
  },
  'palette.cmd.search': {
    en: 'Cross-Sheet Search & Filter',
    'zh-TW': '跨畫布搜尋與篩選',
  },
  'palette.kw.search': {
    en: 'search filter find 搜尋 篩選',
    'zh-TW': 'search filter find 搜尋 篩選',
  },
  'palette.cmd.insertLink': {
    en: 'Insert Webpage or Video Links (Supports Batch Multi-Line)',
    'zh-TW': '插入網頁或影片連結（支援多行批次）',
  },
  'palette.kw.insertLink': {
    en: 'link url youtube bilibili video 連結 影片',
    'zh-TW': 'link url youtube bilibili video 連結 影片',
  },
  'palette.cmd.linkBoth': {
    en: 'Workbook Link Display: Thumbnail + Title',
    'zh-TW': '本檔連結顯示：縮圖＋標題',
  },
  'palette.kw.linkBoth': {
    en: 'link both thumbnail title 縮圖 標題',
    'zh-TW': 'link both thumbnail title 縮圖 標題',
  },
  'palette.cmd.linkTitle': {
    en: 'Workbook Link Display: Title Only',
    'zh-TW': '本檔連結顯示：僅顯示標題',
  },
  'palette.kw.linkTitle': {
    en: 'link title only 僅標題',
    'zh-TW': 'link title only 僅標題',
  },
  'palette.cmd.linkThumb': {
    en: 'Workbook Link Display: Thumbnail Only',
    'zh-TW': '本檔連結顯示：僅顯示縮圖',
  },
  'palette.kw.linkThumb': {
    en: 'link thumbnail only 僅縮圖',
    'zh-TW': 'link thumbnail only 僅縮圖',
  },
  'palette.cmd.templates': {
    en: 'Open Template Library',
    'zh-TW': '開啟開箱範本庫（Templates）',
  },
  'palette.kw.templates': {
    en: 'template library swot meeting book rfc 範本 模板 會議 讀書',
    'zh-TW': 'template library swot meeting book rfc 範本 模板 會議 讀書',
  },
  'palette.cmd.export': {
    en: 'Export Workbook (.xmind / PNG / SVG / PDF / Markdown / OPML / JSON)',
    'zh-TW': '匯出檔案（.xmind / PNG / SVG / PDF / Markdown / OPML / JSON）',
  },
  'palette.kw.export': {
    en: 'export xmind pdf png svg markdown opml json 匯出',
    'zh-TW': 'export xmind pdf png svg markdown opml json 匯出',
  },
  'palette.cmd.toggleOutlineSidebar': {
    en: 'Toggle Left Outline Navigation Sidebar',
    'zh-TW': '展開／收合左側綱要導覽面板（XMind 風格）',
  },
  'palette.kw.toggleOutlineSidebar': {
    en: 'outline sidebar nav left 綱要 大綱 左側 側邊欄',
    'zh-TW': 'outline sidebar nav left 綱要 大綱 左側 側邊欄',
  },
  'palette.cmd.settings': {
    en: 'Open Global Preferences & Appearance Settings',
    'zh-TW': '開啟全局連結與偏好設定',
  },
  'palette.kw.settings': {
    en: 'settings preferences global config 設定 全局 偏好',
    'zh-TW': 'settings preferences global config 設定 全局 偏好',
  },
  'palette.cmd.openCollab': {
    en: 'Open Real-Time Collaboration & Sharing Guide (Cursors / Tailscale / Tunnel)',
    'zh-TW': '開啟多人即時協作身份與線上分享指南（浮動游標／Tailscale／Tunnel）',
  },
  'palette.kw.openCollab': {
    en: 'collab presence cursor share tailscale tunnel nickname 協作 游標 分享 暱稱',
    'zh-TW': 'collab presence cursor share tailscale tunnel nickname 協作 游標 分享 暱稱',
  },

  // Language quick commands
  'palette.cmd.langEn': {
    en: 'Language: English',
    'zh-TW': '介面語言：English',
  },
  'palette.kw.langEn': {
    en: 'language english en i18n locale switch 語言 英文 切換 介面語言',
    'zh-TW': 'language english en i18n locale switch 語言 英文 切換 介面語言',
  },
  'palette.cmd.langZhTW': {
    en: 'Language: 繁體中文 (Traditional Chinese)',
    'zh-TW': '介面語言：繁體中文 (Traditional Chinese)',
  },
  'palette.kw.langZhTW': {
    en: 'language chinese traditional zh-tw i18n locale 中文 繁體中文 語言 切換 介面語言',
    'zh-TW': 'language chinese traditional zh-tw i18n locale 中文 繁體中文 語言 切換 介面語言',
  },
  'palette.cmd.langZhCN': {
    en: 'Language: 简体中文 (Simplified Chinese)',
    'zh-TW': '介面語言：简体中文 (Simplified Chinese)',
  },
  'palette.kw.langZhCN': {
    en: 'language chinese simplified zh-cn i18n locale 中文 简体中文 簡體中文 语言 切换 界面语言',
    'zh-TW': 'language chinese simplified zh-cn i18n locale 中文 简体中文 簡體中文 语言 切换 界面语言',
  },
  'palette.cmd.langCustom': {
    en: 'Language: {name} ({code})',
    'zh-TW': '介面語言：{name}（{code}）',
  },
  'palette.kw.langCustom': {
    en: 'language pack custom locale i18n switch {code} {name} {englishName} 語言 語系 语言',
    'zh-TW': 'language pack custom locale i18n switch {code} {name} {englishName} 語言 語系 语言',
  },
  'palette.cmd.langAuto': {
    en: 'Language: Auto (Follow Browser)',
    'zh-TW': '介面語言：自動偵測（依瀏覽器）',
  },
  'palette.kw.langAuto': {
    en: 'language auto browser detect i18n locale system 語言 自動 瀏覽器 中文 english',
    'zh-TW': 'language auto browser detect i18n locale system 語言 自動 瀏覽器 中文 english',
  },

  'palette.cmd.openCustomTheme': {
    en: 'Open Custom Palette Theme Studio (Paste Hex / Coolors URL)',
    'zh-TW': '開啟自訂色票主題產生器（貼上色票 / Coolors 自動配色）',
  },
  'palette.kw.openCustomTheme': {
    en: 'custom theme palette color coolors studio 自訂 色票 主題 產生器 配色',
    'zh-TW': 'custom theme palette color coolors studio 自訂 色票 主題 產生器 配色',
  },
  'palette.cmd.applyTheme': {
    en: 'Apply Theme: {name}',
    'zh-TW': '套用主題：{name}',
  },
  'palette.cmd.applyThemeCustom': {
    en: 'Apply Theme: {name} (Custom)',
    'zh-TW': '套用主題：{name}（自訂）',
  },
  'palette.kw.themeBase': {
    en: 'theme color palette 主題 配色',
    'zh-TW': 'theme color palette 主題 配色',
  },
  'palette.kw.themeCustom': {
    en: 'custom 自訂',
    'zh-TW': 'custom 自訂',
  },

  // ── CollabModal ──
  'collab.title': {
    en: 'Real-Time Collaboration & Online Sharing',
    'zh-TW': '多人即時協作與線上分享',
  },
  'collab.subtitle': {
    en: 'Figma-style live cursors, topic editing locks, live ink sync, and zero-cost tunnel sharing',
    'zh-TW': 'Figma 風格浮動箭頭指標、節點編輯鎖、腦暴畫筆即時同步與免月費穿透分享',
  },
  'collab.toast.copied': {
    en: 'Copied {label}',
    'zh-TW': '已複製 {label}',
  },
  'collab.toast.copyFailed': {
    en: 'Unable to copy to clipboard — please select and copy manually',
    'zh-TW': '無法寫入剪貼簿，請手動反白複製',
  },
  'collab.toast.nameUpdated': {
    en: 'Updated display name to "{name}"',
    'zh-TW': '已更新協作暱稱：「{name}」',
  },
  'collab.toast.pwaInstalling': {
    en: '✅ Installing Jotbrink to your home screen!',
    'zh-TW': '✅ 正在將 Jotbrink 安裝至主畫面！',
  },

  'collab.identity.title': {
    en: 'Your Display Name & Cursor Color (Saved in settings.json)',
    'zh-TW': '個人協作暱稱與代表色（永久存於 settings.json）',
  },
  'collab.identity.previewLabel': {
    en: 'Others see:',
    'zh-TW': '他人畫面預覽：',
  },
  'collab.identity.namePlaceholder': {
    en: 'Enter your nickname (e.g. Alex, Lead Designer)',
    'zh-TW': '輸入您的暱稱（例如：小王、設計主筆）',
  },
  'collab.identity.colorTooltip': {
    en: 'Switch cursor color to {color}',
    'zh-TW': '切換代表色 {color}',
  },

  'collab.peers.title': {
    en: 'Active Collaborators in "{name}"',
    'zh-TW': '目前同檔在線成員：「{name}」',
  },
  'collab.peers.wsConnected': {
    en: 'WebSocket Live Sync · Rev #{rev}',
    'zh-TW': 'WebSocket 雙向即時已連線 · Rev #{rev}',
  },
  'collab.peers.sseFallback': {
    en: 'HTTP/SSE + Same-Device Multi-Tab Sync',
    'zh-TW': 'HTTP/SSE + 同機多分頁同步中',
  },
  'collab.peers.offline': {
    en: 'Offline Local Mode',
    'zh-TW': '離線本機模式',
  },
  'collab.peers.youBadge': {
    en: 'You',
    'zh-TW': '您本人',
  },
  'collab.peers.viewing': {
    en: 'Viewing',
    'zh-TW': '檢視中',
  },
  'collab.peers.drawing': {
    en: 'Drawing with ink…',
    'zh-TW': '畫筆塗鴉中…',
  },
  'collab.peers.editing': {
    en: 'Editing topic text…',
    'zh-TW': '編輯節點文字中…',
  },
  'collab.peers.browsing': {
    en: 'Viewing canvas',
    'zh-TW': '同步瀏覽畫布',
  },
  'collab.peers.empty': {
    en: 'Only your window is viewing this workbook right now. Open a second browser tab or share a link below to see live colored cursors and real-time ink!',
    'zh-TW': '目前僅有您一個視窗開啟此檔案；開第二個瀏覽器分頁或透過下方連結邀請夥伴進入，立刻就能看到彼此的彩色箭頭游標與即時畫筆！',
  },
  'collab.peers.agentPresenceHint': {
    en: 'When an external AI Agent (Antigravity / Codex / DSH / WorkBuddy) writes via MCP, a live "🤖 Agent editing…" badge automatically appears on the affected topic.',
    'zh-TW': '當外部 AI Agent（Antigravity / Codex / DSH / WorkBuddy）透過 MCP 寫入節點時，畫布節點右上角也會自動浮現「🤖 Agent 寫入中…」即時存在感提示。',
  },

  'collab.share.title': {
    en: 'LAN / Tailscale / Quick Tunnel Sharing Guide (Option A · Free)',
    'zh-TW': '內網／Tailscale／臨時外網線上協作分享指南（方案 A・零月費）',
  },
  'collab.share.tailscaleTitle': {
    en: 'Local Tailscale Private Encrypted URL Detected (Best for regular teammates & mobile)',
    'zh-TW': '已偵測到本機 Tailscale 私人加密網址（固定夥伴／手機外出推薦）',
  },
  'collab.share.tailscaleCopyLabel': {
    en: 'Tailscale URL',
    'zh-TW': 'Tailscale 網址',
  },
  'collab.share.lanTitle': {
    en: 'Same Wi-Fi / LAN Co-Editing (requires listening on 0.0.0.0)',
    'zh-TW': '同 Wi-Fi／區域網路共編（需啟動時監聽 0.0.0.0）',
  },
  'collab.share.lanCopyLabel': {
    en: 'LAN URL',
    'zh-TW': '區域網路網址',
  },
  'collab.share.lanNotDetected': {
    en: 'No local LAN IPv4 address detected. Use Cloudflare Quick Tunnel below to generate an encrypted collaboration link.',
    'zh-TW': '未偵測到區域網路 IPv4，可使用下方 Cloudflare Quick Tunnel 產生加密協作連結。',
  },
  'collab.share.lanCmdPrefix': {
    en: 'Start with LAN access:',
    'zh-TW': '開放內網存取啟動指令：',
  },
  'collab.share.tunnelTitle': {
    en: 'Ad-Hoc External Brainstorming (Cloudflare Quick Tunnel — no client install, closes when done)',
    'zh-TW': '臨時找外部夥伴開會腦暴（Cloudflare Quick Tunnel，免裝客戶端、散會即關）',
  },
  'collab.share.tunnelCopyLabel': {
    en: 'Cloudflare Tunnel command',
    'zh-TW': 'Cloudflare Tunnel 指令',
  },
  'collab.share.copyCmdBtn': {
    en: 'Copy Command',
    'zh-TW': '複製指令',
  },
  'collab.share.tunnelHint1': {
    en: 'Run in your terminal to generate a temporary encrypted',
    'zh-TW': '在終端執行後會產生臨時加密',
  },
  'collab.share.tunnelHint2': {
    en: 'URL (supports WebSocket live cursors & ink sync). Press',
    'zh-TW': '連結（自動支援 WebSocket 游標與畫筆同步），散會按',
  },
  'collab.share.tunnelHint3': {
    en: 'when finished to expire the link immediately.',
    'zh-TW': '連結立刻失效。',
  },
  'collab.ctrl.refreshBtn': {
    en: 'Refresh',
    'zh-TW': '重新偵測',
  },
  'collab.ctrl.refreshing': {
    en: 'Checking…',
    'zh-TW': '偵測中…',
  },
  'collab.ctrl.readOnlyNotice': {
    en: 'You are viewing from another device. Switching LAN mode, Tailscale Serve, or Quick Tunnel is restricted to localhost on the host computer for security.',
    'zh-TW': '您目前是從其他裝置連線檢視。基於安全考量，切換區網模式、啟停 Tailscale Serve 與 Cloudflare 隧道僅限在主機本機（localhost）操作。',
  },
  'collab.ctrl.qrBtn': {
    en: 'QR Code',
    'zh-TW': 'QR 碼',
  },
  'collab.ctrl.qrHide': {
    en: 'Hide QR',
    'zh-TW': '收起 QR',
  },
  'collab.ctrl.qrHint': {
    en: 'Scan with phone camera · Generated 100% offline locally',
    'zh-TW': '手機相機掃描直連・本機 100% 離線產生',
  },
  'collab.ctrl.deepLinkHint': {
    en: 'Shared links & QR codes open "{name}" directly for instant co-editing',
    'zh-TW': '分享網址與 QR 碼會直接開啟目前畫布「{name}」，掃碼即可進入同一份檔案共編',
  },
  'collab.ctrl.openBtn': {
    en: 'Open',
    'zh-TW': '開啟',
  },
  'collab.ctrl.showManualCmd': {
    en: 'Manual command',
    'zh-TW': '手動指令',
  },
  'collab.ctrl.hideManualCmd': {
    en: 'Hide command',
    'zh-TW': '收起指令',
  },
  'collab.ctrl.actionFailed': {
    en: 'Action failed: {reason}',
    'zh-TW': '操作失敗：{reason}',
  },
  'collab.ctrl.lan.title': {
    en: 'Same Wi-Fi / LAN Co-Editing',
    'zh-TW': '同 Wi-Fi／區域網路共編',
  },
  'collab.ctrl.lan.badgeEnabled': {
    en: 'Listening 0.0.0.0:{port} · LAN Ready',
    'zh-TW': '監聽 0.0.0.0:{port} · 區網已開啟',
  },
  'collab.ctrl.lan.badgeLocalOnly': {
    en: 'Localhost Only (127.0.0.1:{port})',
    'zh-TW': '僅限本機（127.0.0.1:{port}）',
  },
  'collab.ctrl.lan.badgeSwitching': {
    en: 'Switching & restarting…',
    'zh-TW': '切換重啟中…',
  },
  'collab.ctrl.lan.enableBtn': {
    en: 'Enable LAN Mode & Restart',
    'zh-TW': '一鍵開啟區網模式並重啟',
  },
  'collab.ctrl.lan.disableBtn': {
    en: 'Switch Back to Localhost Only',
    'zh-TW': '切回僅限本機模式',
  },
  'collab.ctrl.lan.disabledWarning': {
    en: 'Currently bound to 127.0.0.1 only, so phones or other PCs on Wi-Fi cannot connect yet. Click the button above to smoothly switch to 0.0.0.0:{port}.',
    'zh-TW': '目前服務僅監聽 127.0.0.1，同 Wi-Fi 手機或其他電腦暫時無法連入；點右上角按鈕即可無縫切換為 0.0.0.0:{port} 並重啟。',
  },
  'collab.ctrl.lan.enabledDesc': {
    en: 'Other devices on the same Wi-Fi can open or scan any LAN address below to co-edit in real time.',
    'zh-TW': '同一 Wi-Fi 下的手機、平板或電腦開啟或掃描下方網址即可即時多人共編。',
  },
  'collab.ctrl.lan.reconnectingBanner': {
    en: 'Restarting Jotbrink on {host}:{port}… Reconnecting automatically.',
    'zh-TW': '正在以 {host}:{port} 平滑重啟 Jotbrink… 等待自動恢復連線。',
  },
  'collab.ctrl.lan.switchedOnToast': {
    en: 'LAN mode enabled (0.0.0.0:{port}) — same Wi-Fi devices can connect now!',
    'zh-TW': '✅ 區網模式已開啟（0.0.0.0:{port}），同 Wi-Fi 裝置現在可以連入！',
  },
  'collab.ctrl.lan.switchedOffToast': {
    en: 'Switched back to localhost-only mode (127.0.0.1:{port}).',
    'zh-TW': '已切回僅限本機模式（127.0.0.1:{port}）。',
  },
  'collab.ctrl.lan.reconnectTimeout': {
    en: 'Waiting for server restart timed out. Please relaunch Jotbrink or inspect server.log.',
    'zh-TW': '等待服務重啟逾時，請重新啟動 Jotbrink 或檢視 server.log。',
  },
  'collab.ctrl.lan.cannotSwitch.dev_mode': {
    en: 'Running in Vite dev mode — automatic restart is disabled. Start LAN mode manually:',
    'zh-TW': '目前為 Vite 開發模式，不支援自動重啟；請於終端機手動執行：',
  },
  'collab.ctrl.lan.cannotSwitch.docker': {
    en: 'Running inside Docker — bind 0.0.0.0 in your container configuration:',
    'zh-TW': '目前於 Docker 容器內執行，請透過容器設定開放 0.0.0.0：',
  },
  'collab.ctrl.lan.cannotSwitch.no_shutdown_hook': {
    en: 'Automatic restart is unavailable in this runtime. Start LAN mode manually:',
    'zh-TW': '目前執行環境不支援自動重啟，請於終端機手動執行：',
  },
  'collab.ctrl.lan.urlInactiveTag': {
    en: 'Needs LAN Mode',
    'zh-TW': '需先開啟區網',
  },
  'collab.ctrl.ts.title': {
    en: 'Tailscale Private Remote HTTPS',
    'zh-TW': 'Tailscale 遠端私人加密連線（HTTPS）',
  },
  'collab.ctrl.ts.badgeServing': {
    en: 'HTTPS Serve Active',
    'zh-TW': 'HTTPS 代理已啟用',
  },
  'collab.ctrl.ts.badgeConnected': {
    en: 'Connected · Serve Off',
    'zh-TW': '已連線 · 尚未開放代理',
  },
  'collab.ctrl.ts.badgeNotLoggedIn': {
    en: 'Not Signed In ({state})',
    'zh-TW': '尚未登入（{state}）',
  },
  'collab.ctrl.ts.badgeStopped': {
    en: 'Tailscale Stopped',
    'zh-TW': 'Tailscale 已停止',
  },
  'collab.ctrl.ts.badgeNotInstalled': {
    en: 'Not Installed',
    'zh-TW': '未安裝',
  },
  'collab.ctrl.ts.badgeError': {
    en: 'Status Error',
    'zh-TW': '偵測異常',
  },
  'collab.ctrl.ts.startBtn': {
    en: 'Enable Tailscale HTTPS',
    'zh-TW': '一鍵啟用 Tailscale HTTPS',
  },
  'collab.ctrl.ts.stopBtn': {
    en: 'Stop Tailscale Serve',
    'zh-TW': '停用 Tailscale 代理',
  },
  'collab.ctrl.ts.starting': {
    en: 'Enabling…',
    'zh-TW': '啟用中…',
  },
  'collab.ctrl.ts.stopping': {
    en: 'Stopping…',
    'zh-TW': '停用中…',
  },
  'collab.ctrl.ts.notInstalledDesc': {
    en: 'Install Tailscale on your computer and phone to access Jotbrink securely from anywhere over private HTTPS without port forwarding.',
    'zh-TW': '在電腦與手機安裝 Tailscale 即可免設定路由器埠轉發，隨時以私人加密 HTTPS 遠端存取 Jotbrink。',
  },
  'collab.ctrl.ts.notLoggedInDesc': {
    en: 'Tailscale is installed on this PC, but not signed in yet. Open the Tailscale tray icon, sign in, then click Refresh.',
    'zh-TW': '本機已安裝 Tailscale，但尚未登入帳號。請點擊右下角系統列 Tailscale 圖示完成登入後，再按「重新偵測」。',
  },
  'collab.ctrl.ts.stoppedDesc': {
    en: 'Tailscale is currently paused or stopped. Reconnect it from the system tray, then click Refresh.',
    'zh-TW': 'Tailscale 目前處於暫停或停止狀態。請由系統列重新連線後，再按「重新偵測」。',
  },
  'collab.ctrl.ts.connectedDesc': {
    en: 'Tailscale is online ({dns}). Enable Tailscale Serve to expose Jotbrink over private HTTPS (works even when LAN mode is off).',
    'zh-TW': 'Tailscale 已連線（{dns}）。點擊上方按鈕即可啟用私人 HTTPS 代理，不需開啟區網模式也能安全遠端連線。',
  },
  'collab.ctrl.ts.servingDesc': {
    en: 'Private HTTPS is live for devices in your Tailnet (supports WebSocket live cursors, ink sync & PWA install).',
    'zh-TW': '已對您的 Tailnet 裝置開放私人加密 HTTPS（完整支援 WebSocket 游標、畫筆同步與手機 PWA 安裝）。',
  },
  'collab.ctrl.ts.port443BusyNote': {
    en: 'Port 443 is currently used by another local service ({target}); Jotbrink automatically uses HTTPS port {port} so your existing service stays untouched.',
    'zh-TW': '偵測到本機 443 埠已有其他服務（{target}），Jotbrink 會自動使用獨立 HTTPS 埠 {port}，絕不影響原有服務。',
  },
  'collab.ctrl.ts.directIpLabel': {
    en: 'Direct Tailscale IP (requires LAN 0.0.0.0):',
    'zh-TW': 'Tailscale 直連 IP（需開啟區網 0.0.0.0）：',
  },
  'collab.ctrl.ts.startedToast': {
    en: '✅ Tailscale HTTPS Serve enabled!',
    'zh-TW': '✅ 已啟用 Tailscale HTTPS 遠端代理！',
  },
  'collab.ctrl.ts.stoppedToast': {
    en: 'Stopped Tailscale Serve for Jotbrink.',
    'zh-TW': '已停用 Jotbrink 的 Tailscale 代理。',
  },
  'collab.ctrl.cf.title': {
    en: 'Temporary Public Link (Cloudflare Quick Tunnel)',
    'zh-TW': '臨時公開連結（Cloudflare Quick Tunnel）',
  },
  'collab.ctrl.cf.badgeRunning': {
    en: 'Live Public Link',
    'zh-TW': '公開隧道運行中',
  },
  'collab.ctrl.cf.badgeStarting': {
    en: 'Starting tunnel…',
    'zh-TW': '建立隧道中…',
  },
  'collab.ctrl.cf.badgeIdle': {
    en: 'Ready · Stopped',
    'zh-TW': '就緒 · 未開啟',
  },
  'collab.ctrl.cf.badgeNotInstalled': {
    en: 'cloudflared Not Installed',
    'zh-TW': '未安裝 cloudflared',
  },
  'collab.ctrl.cf.badgeError': {
    en: 'Tunnel Error',
    'zh-TW': '隧道異常',
  },
  'collab.ctrl.cf.startBtn': {
    en: 'Start Quick Tunnel',
    'zh-TW': '一鍵開啟臨時連結',
  },
  'collab.ctrl.cf.stopBtn': {
    en: 'Stop Tunnel',
    'zh-TW': '關閉隧道',
  },
  'collab.ctrl.cf.starting': {
    en: 'Creating link…',
    'zh-TW': '產生連結中…',
  },
  'collab.ctrl.cf.stopping': {
    en: 'Stopping…',
    'zh-TW': '關閉中…',
  },
  'collab.ctrl.cf.idleDesc': {
    en: 'Generate a temporary encrypted https://*.trycloudflare.com link with one click for ad-hoc external brainstorming (no client install needed; works even when LAN mode is off).',
    'zh-TW': '免裝任何客戶端，一鍵產生臨時加密 https://*.trycloudflare.com 公開連結供外部夥伴共編（免開區網模式也能用）。',
  },
  'collab.ctrl.cf.runningNote': {
    en: 'Anyone with this link can view & edit. Click "Stop Tunnel" when done — it also terminates automatically when Jotbrink stops.',
    'zh-TW': '持有此網址者皆可檢視與共編，會議結束請按「關閉隧道」立即失效（關閉 Jotbrink 時亦會自動清理無殘留）。',
  },
  'collab.ctrl.cf.manualOrigin': {
    en: 'For a manual tunnel, keep cloudflared running and restart Jotbrink with JOTBRINK_TRUSTED_PROXY_ORIGINS set to the exact HTTPS origin. Update or clear it and restart when the link changes or expires. One-click links are managed automatically.',
    'zh-TW': '手動啟動時，請保持 cloudflared 執行，將 JOTBRINK_TRUSTED_PROXY_ORIGINS 設為該次完整 HTTPS 來源，再重啟 Jotbrink。換址或停用後請更新或清除設定並重啟。一鍵開啟會自動管理來源。',
  },
  'collab.ctrl.cf.notInstalledDesc': {
    en: 'Install cloudflared on this PC to enable one-click temporary public links, or run the manual command below:',
    'zh-TW': '於本機安裝 cloudflared 後即可一鍵開啟臨時公開連結，或於終端機手動執行下方指令：',
  },
  'collab.ctrl.cf.startedToast': {
    en: '✅ Temporary Cloudflare Quick Tunnel link is ready!',
    'zh-TW': '✅ Cloudflare 臨時公開連結已就緒！',
  },
  'collab.ctrl.cf.stoppedToast': {
    en: 'Cloudflare Quick Tunnel stopped — link expired immediately.',
    'zh-TW': '已關閉 Cloudflare 隧道，臨時連結立即失效。',
  },
  'collab.ctrl.cf.urlCopyLabel': {
    en: 'Cloudflare Quick Tunnel URL',
    'zh-TW': 'Cloudflare 臨時公開連結',
  },

  'collab.pwa.title': {
    en: 'Mobile & Foldable PWA App + Remote Access',
    'zh-TW': '行動裝置／摺疊屏 PWA 獨立 App 與外出連線',
  },
  'collab.pwa.installedBadge': {
    en: 'Running as PWA App',
    'zh-TW': '已以 PWA App 模式執行',
  },
  'collab.pwa.installBtn': {
    en: 'Install as Standalone App (PWA)',
    'zh-TW': '安裝為獨立 App (PWA)',
  },
  'collab.pwa.tip1Lead': {
    en: 'Install to Home Screen',
    'zh-TW': '安裝至手機桌面',
  },
  'collab.pwa.tip1Body1': {
    en: ': Open a Tailscale / LAN / Cloudflare URL in Android Chrome → menu → "',
    'zh-TW': '：在 Android Chrome 開啟上方 Tailscale／區網／Cloudflare 網址 → 右上角選單點「',
  },
  'collab.pwa.tip1Action1': {
    en: 'Install app',
    'zh-TW': '安裝應用程式',
  },
  'collab.pwa.tip1Mid': {
    en: '" or "',
    'zh-TW': '」或「',
  },
  'collab.pwa.tip1Action2': {
    en: 'Add to Home screen',
    'zh-TW': '新增至主畫面',
  },
  'collab.pwa.tip1Body2': {
    en: '" for full-screen standalone mode, offline caching, one-finger pan, and pinch zoom.',
    'zh-TW': '」，即可享全螢幕無網址列、離線快取、單指平移與雙指縮放體驗。',
  },
  'collab.pwa.tip2Lead': {
    en: 'Adaptive Layout',
    'zh-TW': '裝置自適應',
  },
  'collab.pwa.tip2Body1': {
    en: ': Narrow screens (< 768px) open in "',
    'zh-TW': '：直屏窄螢幕（< 768px）預設進入「',
  },
  'collab.pwa.tip2Mode1': {
    en: 'One-Hand Mobile Outliner + Bottom Thumb Bar (with direct camera photo paste)',
    'zh-TW': '單手行動大綱＋底部大拇指快捷列（含直接拍照貼圖）',
  },
  'collab.pwa.tip2Mid': {
    en: '"; unfolded foldables & tablets (≥ 768px) switch seamlessly to "',
    'zh-TW': '」；展開大摺疊屏或平板（≥ 768px）自動無縫切換為「',
  },
  'collab.pwa.tip2Mode2': {
    en: 'Full Touch / Stylus Canvas with Overlay Drawers',
    'zh-TW': '完整觸控／手寫筆畫布與覆蓋式抽屜',
  },
  'collab.pwa.tip2Body2': {
    en: '".',
    'zh-TW': '」。',
  },
  'collab.pwa.tip3Lead': {
    en: '24/7 Private Cloud (Option B)',
    'zh-TW': '24H 私人雲端（方案 B）',
  },
  'collab.pwa.tip3Body1': {
    en: ': Includes ',
    'zh-TW': '：專案內已附 ',
  },
  'collab.pwa.tip3Mid': {
    en: ' and guide ',
    'zh-TW': ' 與完整指南 ',
  },
  'collab.pwa.tip3Body2': {
    en: ' for easy deployment to NAS / VPS / Zeabur.',
    'zh-TW': '，可直接部署至 NAS / VPS / Zeabur。',
  },

  // ── ExportModal ──
  'exportModal.title': {
    en: 'Export Mind Map',
    'zh-TW': '匯出心智圖',
  },
  'exportModal.transparentBg': {
    en: 'Transparent background (for PNG / SVG)',
    'zh-TW': '透明背景（適用於 PNG / SVG）',
  },
  'exportModal.pngScale': {
    en: 'PNG Resolution',
    'zh-TW': 'PNG 解析倍率',
  },
  'exportModal.pngScaleOption': {
    en: '{scale}x HD',
    'zh-TW': '{scale}x 高畫質',
  },
  'exportModal.xmind.title': {
    en: 'Export Native .xmind File',
    'zh-TW': '匯出原廠相容 .xmind 檔案',
  },
  'exportModal.xmind.desc': {
    en: 'Packages multi-sheets, boundaries, summaries, relationships & thumbnails — opens directly in XMind',
    'zh-TW': '完整封裝多畫布、外框、概要、關聯線與縮圖，可直接以 XMind 開啟',
  },
  'exportModal.png.title': {
    en: 'Export PNG Image ({scale}x)',
    'zh-TW': '匯出 PNG 圖片 ({scale}x)',
  },
  'exportModal.png.desc': {
    en: 'Embeds cached link thumbnails for crisp slides with zero broken images',
    'zh-TW': '內嵌本地快取縮圖，分享簡報清晰零破圖',
  },
  'exportModal.svg.title': {
    en: 'Export Vector SVG',
    'zh-TW': '匯出 SVG 向量圖',
  },
  'exportModal.svg.desc': {
    en: 'Lossless infinite zoom with boundaries, summaries, and relationships',
    'zh-TW': '無限放大不失真，含外框、概要與關聯線',
  },
  'exportModal.html.title': {
    en: 'Export Standalone HTML (.html)',
    'zh-TW': '匯出獨立網頁 HTML (.html)',
  },
  'exportModal.html.desc': {
    en: 'Self-contained interactive page with zoomable map & collapsible outline',
    'zh-TW': '獨立單檔網頁，支援互動縮放檢視與可折疊大綱（離線可開）',
  },
  'exportModal.pdf.title': {
    en: 'Export / Print Vector PDF',
    'zh-TW': '匯出／列印向量 PDF',
  },
  'exportModal.pdf.desc': {
    en: 'Landscape vector output with crisp selectable text',
    'zh-TW': '橫向全幅向量輸出，文字可選取不失真',
  },
  'exportModal.md.title': {
    en: 'Export Markdown Outline (.md)',
    'zh-TW': '匯出 Markdown 大綱 (.md)',
  },
  'exportModal.md.desc': {
    en: 'Preserves link titles, task checkboxes, #labels, and notes',
    'zh-TW': '保留超連結標題、任務核取方塊、#標籤與備註',
  },
  'exportModal.opml.title': {
    en: 'Export OPML 2.0 Outline (.opml)',
    'zh-TW': '匯出 OPML 2.0 大綱 (.opml)',
  },
  'exportModal.opml.desc': {
    en: 'Standard outline interchange compatible with OmniOutliner, WorkFlowy & XMind',
    'zh-TW': '標準大綱交換格式，相容 OmniOutliner / WorkFlowy / XMind',
  },
  'exportModal.json.title': {
    en: 'Export JSON Backup (.jotbrink.json)',
    'zh-TW': '匯出 JSON 專案備份 (.jotbrink.json)',
  },
  'exportModal.json.desc': {
    en: 'Saves complete tree data, workbook link settings, and cached thumbnails',
    'zh-TW': '完整保存樹狀資料、單檔連結設定與已快取縮圖',
  },
  'exportModal.toast.svg': {
    en: 'Exported vector SVG file',
    'zh-TW': '已匯出向量 SVG 檔案',
  },
  'exportModal.toast.html': {
    en: 'Exported standalone HTML file',
    'zh-TW': '已匯出獨立 HTML 網頁檔案',
  },
  'exportHtml.viewMap': {
    en: 'Mind Map',
    'zh-TW': '心智圖檢視',
  },
  'exportHtml.viewOutline': {
    en: 'Outline',
    'zh-TW': '大綱檢視',
  },
  'exportHtml.zoomIn': {
    en: 'Zoom In',
    'zh-TW': '放大',
  },
  'exportHtml.zoomOut': {
    en: 'Zoom Out',
    'zh-TW': '縮小',
  },
  'exportHtml.zoomReset': {
    en: 'Reset Zoom',
    'zh-TW': '重設縮放',
  },
  'exportHtml.expandAll': {
    en: 'Expand All',
    'zh-TW': '全部展開',
  },
  'exportHtml.collapseAll': {
    en: 'Collapse All',
    'zh-TW': '全部收合',
  },
  'exportHtml.generatedBy': {
    en: 'Exported from Jotbrink',
    'zh-TW': '由 Jotbrink 匯出',
  },
  'exportModal.toast.png': {
    en: 'Exported {scale}x high-res PNG image',
    'zh-TW': '已匯出 {scale}x 高解析 PNG 圖片',
  },
  'exportModal.toast.pngFailed': {
    en: 'Failed to export PNG',
    'zh-TW': '匯出 PNG 失敗',
  },
  'exportModal.toast.markdown': {
    en: 'Exported Markdown outline (with links, tasks & notes)',
    'zh-TW': '已匯出 Markdown 大綱檔（保留超連結、任務與備註）',
  },
  'exportModal.toast.xmind': {
    en: 'Exported native .xmind file (sheets, boundaries, summaries, relationships & thumbnails)',
    'zh-TW': '已匯出原生 .xmind 檔案（含多畫布、外框、概要、關聯線與縮圖）',
  },
  'exportModal.toast.xmindFailed': {
    en: 'Failed to export .xmind',
    'zh-TW': '匯出 .xmind 失敗',
  },
  'exportModal.toast.opml': {
    en: 'Exported OPML 2.0 outline file',
    'zh-TW': '已匯出 OPML 2.0 大綱檔案',
  },
  'exportModal.toast.pdf': {
    en: 'Opened vector PDF print preview — choose "Save as PDF"',
    'zh-TW': '已開啟向量 PDF 列印預覽，請選擇「另存為 PDF」',
  },
  'exportModal.toast.pdfFailed': {
    en: 'Failed to open PDF print preview',
    'zh-TW': '開啟 PDF 列印失敗',
  },
  'exportModal.toast.json': {
    en: 'Exported full JSON backup (with cached thumbnails & workbook settings)',
    'zh-TW': '已匯出完整 JSON 備份（含縮圖快取與本檔設定）',
  },

  // ── TemplatesModal ──
  'templatesModal.title': {
    en: 'Template Library',
    'zh-TW': '開箱範本庫（Templates）',
  },
  'templatesModal.subtitle': {
    en: 'Choose a starter template to create a new mind map workbook immediately',
    'zh-TW': '挑選適合場景的範本立即建立新心智圖檔案',
  },
  'templatesModal.useTemplate': {
    en: 'Use this template →',
    'zh-TW': '使用此範本建立檔案 →',
  },

  // ── InsertLinkModal ──
  'insertLink.title': {
    en: 'Paste Webpage or Video Links',
    'zh-TW': '貼上網頁或影片連結',
  },
  'insertLink.description': {
    en: 'Supports a single URL or multi-line batch URLs (one per line). Titles and thumbnails from YouTube, Bilibili, X/Twitter, and webpages are fetched automatically.',
    'zh-TW': '支援貼上單一連結或多行批次連結（每行一個網址），系統將自動背景抓取 YouTube、Bilibili、X/Twitter 與一般網頁的標題與縮圖並套用您的顯示設定。',
  },
  'insertLink.error.empty': {
    en: 'Please enter at least one http:// or https:// URL',
    'zh-TW': '請至少輸入一個 http:// 或 https:// 網址',
  },
  'insertLink.error.invalid': {
    en: 'No valid URLs found. Make sure links start with http:// or https://',
    'zh-TW': '找不到有效的網址，請確認開頭包含 http:// 或 https://',
  },
  'insertLink.tip': {
    en: 'Tip: Select any topic and press Ctrl+V directly for even faster pasting!',
    'zh-TW': '小技巧：平時直接選節點按 Ctrl+V 更快！',
  },
  'insertLink.submit': {
    en: 'Add & Auto-Fetch',
    'zh-TW': '加入並自動擷取',
  },

  // ── ImageLightboxModal ──
  'lightbox.defaultTitle': {
    en: 'Topic Image Preview',
    'zh-TW': '節點圖片預覽',
  },
  'lightbox.zoomOut': {
    en: 'Zoom Out (-)',
    'zh-TW': '縮小 (-)',
  },
  'lightbox.zoomIn': {
    en: 'Zoom In (+)',
    'zh-TW': '放大 (+)',
  },
  'lightbox.resetZoom': {
    en: 'Reset 100% (0)',
    'zh-TW': '重設 100% (0)',
  },
  'lightbox.downloadTitle': {
    en: 'Download Original Image',
    'zh-TW': '下載原圖',
  },
  'lightbox.closeTitle': {
    en: 'Close Preview (Esc)',
    'zh-TW': '關閉預覽 (Esc)',
  },

  // ── PluginMarketplaceSection & PluginSettingsForm (Wave 2B) ──
  'settings.plugins.tab.installed': {
    en: 'Installed',
    'zh-TW': '已安裝',
  },
  'settings.plugins.tab.explore': {
    en: 'Explore Marketplace',
    'zh-TW': '探索市集',
  },
  'settings.plugins.tab.sideload': {
    en: 'Developer Sideload',
    'zh-TW': '開發者側載',
  },
  'settings.plugins.checkUpdatesBtn': {
    en: 'Check Updates',
    'zh-TW': '檢查更新',
  },
  'settings.plugins.checkingUpdates': {
    en: 'Checking…',
    'zh-TW': '檢查中…',
  },
  'settings.plugins.refreshCatalogBtn': {
    en: 'Refresh',
    'zh-TW': '重新整理',
  },
  'settings.plugins.refreshingCatalog': {
    en: 'Refreshing…',
    'zh-TW': '整理中…',
  },
  'settings.plugins.loading': {
    en: 'Loading plugins…',
    'zh-TW': '載入插件清單中…',
  },
  'settings.plugins.loopbackBlockedTitle': {
    en: 'Plugin management is host-only',
    'zh-TW': '插件管理僅限本機主端操作',
  },
  'settings.plugins.loopbackBlockedDesc': {
    en: 'For security, installing, toggling, configuring, or removing plugins is only permitted from localhost (127.0.0.1).',
    'zh-TW': '基於安全原則，安裝、啟停、設定或移除插件僅允許於本機主端（localhost）執行。',
  },
  'settings.plugins.serverOfflineTitle': {
    en: 'Local plugin API unavailable',
    'zh-TW': '無法連線至本機插件管理服務',
  },
  'settings.plugins.serverOfflineDesc': {
    en: 'Make sure the Jotbrink local server is running and try again.',
    'zh-TW': '請確認 Jotbrink 本機服務正在執行後再試一次。',
  },
  'settings.plugins.retryBtn': {
    en: 'Retry',
    'zh-TW': '重試',
  },
  'settings.plugins.installedSummary': {
    en: '{total} installed · {enabled} enabled',
    'zh-TW': '已安裝 {total} 個 · 已啟用 {enabled} 個',
  },
  'settings.plugins.emptyInstalledTitle': {
    en: 'No plugins installed yet',
    'zh-TW': '尚未安裝任何插件',
  },
  'settings.plugins.emptyInstalledDesc': {
    en: 'Browse the official marketplace, install directly from any public GitHub repo, or sideload a local .jbplugin package.',
    'zh-TW': '可前往探索市集一鍵安裝、直接輸入 GitHub 倉庫安裝，或匯入本機 .jbplugin 套件。',
  },
  'settings.plugins.goExploreBtn': {
    en: 'Browse Marketplace',
    'zh-TW': '探索市集',
  },
  'settings.plugins.goSideloadBtn': {
    en: 'Sideload Package',
    'zh-TW': '匯入本機套件',
  },
  'settings.plugins.source.official': {
    en: 'Official',
    'zh-TW': '官方市集',
  },
  'settings.plugins.source.github': {
    en: 'GitHub',
    'zh-TW': 'GitHub',
  },
  'settings.plugins.source.custom': {
    en: 'Custom Registry',
    'zh-TW': '自訂市集',
  },
  'settings.plugins.source.local': {
    en: 'Local',
    'zh-TW': '本機側載',
  },
  'settings.plugins.toggleAria': {
    en: 'Toggle plugin {name}',
    'zh-TW': '切換啟用插件 {name}',
  },
  'settings.plugins.enabledBadge': {
    en: 'Enabled',
    'zh-TW': '已啟用',
  },
  'settings.plugins.disabledBadge': {
    en: 'Disabled',
    'zh-TW': '已停用',
  },
  'settings.plugins.updateBadge': {
    en: 'Update v{version}',
    'zh-TW': '可更新至 v{version}',
  },
  'settings.plugins.updateBtn': {
    en: 'Update',
    'zh-TW': '立即更新',
  },
  'settings.plugins.updatingBtn': {
    en: 'Updating…',
    'zh-TW': '更新中…',
  },
  'settings.plugins.settingsBtn': {
    en: 'Settings',
    'zh-TW': '插件設定',
  },
  'settings.plugins.openViewBtn': {
    en: 'Open',
    'zh-TW': '開啟',
  },
  'settings.plugins.openViewTitle': {
    en: 'Open {name}',
    'zh-TW': '開啟「{name}」',
  },
  'settings.plugins.closeViewBtn': {
    en: 'Close',
    'zh-TW': '關閉',
  },
  'settings.plugins.closeViewTitle': {
    en: 'Close {name}',
    'zh-TW': '關閉「{name}」',
  },
  'settings.plugins.runtimeLoadingBadge': {
    en: 'Loading…',
    'zh-TW': '載入中…',
  },
  'settings.plugins.runtimeErrorBadge': {
    en: 'Load Error',
    'zh-TW': '載入錯誤',
  },
  'settings.plugins.runtimeErrorHint': {
    en: 'Failed to activate this plugin:',
    'zh-TW': '此插件啟用失敗：',
  },
  'settings.plugins.commandPaletteHint': {
    en: 'Available via Command Palette (Ctrl+K)',
    'zh-TW': '可透過指令面板（Ctrl+K）使用',
  },
  'settings.plugins.uninstallBtn': {
    en: 'Uninstall',
    'zh-TW': '移除',
  },
  'settings.plugins.confirmUninstallPrompt': {
    en: 'Remove {name}?',
    'zh-TW': '確定移除 {name}？',
  },
  'settings.plugins.confirmUninstallBtn': {
    en: 'Confirm Remove',
    'zh-TW': '確認移除',
  },
  'settings.plugins.cancelBtn': {
    en: 'Cancel',
    'zh-TW': '取消',
  },
  'settings.plugins.uninstallingBtn': {
    en: 'Removing…',
    'zh-TW': '移除中…',
  },
  'settings.plugins.noPermissions': {
    en: 'No special permissions requested',
    'zh-TW': '無須特殊權限',
  },
  'settings.plugins.toast.enabled': {
    en: 'Enabled plugin "{name}"',
    'zh-TW': '已啟用插件「{name}」',
  },
  'settings.plugins.toast.disabled': {
    en: 'Disabled plugin "{name}"',
    'zh-TW': '已停用插件「{name}」',
  },
  'settings.plugins.toast.uninstalled': {
    en: 'Uninstalled plugin "{name}"',
    'zh-TW': '已移除插件「{name}」',
  },
  'settings.plugins.toast.installed': {
    en: 'Installed plugin "{name}" v{version}',
    'zh-TW': '已安裝插件「{name}」v{version}',
  },
  'settings.plugins.toast.upgraded': {
    en: 'Updated plugin "{name}" to v{version}',
    'zh-TW': '已將插件「{name}」更新至 v{version}',
  },
  'settings.plugins.toast.configSaved': {
    en: 'Saved settings for "{name}"',
    'zh-TW': '已儲存「{name}」設定',
  },
  'settings.plugins.toast.updatesChecked': {
    en: 'Plugin update check complete',
    'zh-TW': '已完成插件更新檢查',
  },
  'settings.plugins.toast.actionFailed': {
    en: 'Plugin action failed: {reason}',
    'zh-TW': '插件操作失敗：{reason}',
  },
  'settings.plugins.form.title': {
    en: 'Plugin Settings',
    'zh-TW': '插件專屬設定',
  },
  'settings.plugins.form.empty': {
    en: 'This plugin does not expose configurable settings.',
    'zh-TW': '此插件未提供可調整的設定項目。',
  },
  'settings.plugins.form.saveBtn': {
    en: 'Save Settings',
    'zh-TW': '儲存設定',
  },
  'settings.plugins.form.savingBtn': {
    en: 'Saving…',
    'zh-TW': '儲存中…',
  },
  'settings.plugins.form.resetDefaultsBtn': {
    en: 'Reset Defaults',
    'zh-TW': '重設預設值',
  },
  'settings.plugins.form.unsavedBadge': {
    en: 'Unsaved changes',
    'zh-TW': '有未儲存變更',
  },
  'settings.plugins.form.savedBadge': {
    en: 'Saved',
    'zh-TW': '已儲存',
  },
  'settings.plugins.form.errorNumber': {
    en: 'Must be a valid number',
    'zh-TW': '請輸入有效數字',
  },
  'settings.plugins.form.errorMin': {
    en: 'Must be at least {min}',
    'zh-TW': '不可小於 {min}',
  },
  'settings.plugins.form.errorMax': {
    en: 'Must be at most {max}',
    'zh-TW': '不可大於 {max}',
  },
  'settings.plugins.form.errorMaxLength': {
    en: 'Must be {max} characters or fewer',
    'zh-TW': '長度不可超過 {max} 字元',
  },
  'settings.plugins.github.title': {
    en: 'Install Directly from GitHub',
    'zh-TW': '從 GitHub 直接安裝',
  },
  'settings.plugins.github.desc': {
    en: 'Paste any public GitHub repository (owner/repo, owner/repo@tag, or full URL) to install without marketplace review.',
    'zh-TW': '貼上任意公開 GitHub 倉庫（owner/repo、owner/repo@tag 或完整網址）即可直接安裝，日後支援同倉庫檢查更新。',
  },
  'settings.plugins.github.placeholder': {
    en: 'e.g. Mosim-AI/jotbrink-plugins or owner/repo@v1.0.0',
    'zh-TW': '例如 owner/repo、owner/repo@v1.0.0 或 GitHub 網址',
  },
  'settings.plugins.github.installBtn': {
    en: 'Install from GitHub',
    'zh-TW': '從 GitHub 安裝',
  },
  'settings.plugins.github.installingBtn': {
    en: 'Installing…',
    'zh-TW': '安裝中…',
  },
  'settings.plugins.github.validSpecHint': {
    en: 'Target repository: {canonical}{ref}',
    'zh-TW': '目標倉庫：{canonical}{ref}',
  },
  'settings.plugins.searchPlaceholder': {
    en: 'Search plugins by name, tag, or author…',
    'zh-TW': '搜尋插件名稱、標籤或作者…',
  },
  'settings.plugins.category.all': {
    en: 'All',
    'zh-TW': '全部',
  },
  'settings.plugins.category.views': {
    en: 'Views',
    'zh-TW': '視圖',
  },
  'settings.plugins.category.productivity': {
    en: 'Productivity',
    'zh-TW': '生產力',
  },
  'settings.plugins.category.media': {
    en: 'Media',
    'zh-TW': '媒體',
  },
  'settings.plugins.category.export': {
    en: 'Export',
    'zh-TW': '匯出',
  },
  'settings.plugins.category.import': {
    en: 'Import',
    'zh-TW': '匯入',
  },
  'settings.plugins.category.themes': {
    en: 'Themes',
    'zh-TW': '主題',
  },
  'settings.plugins.category.ai': {
    en: 'AI & Agents',
    'zh-TW': 'AI 與 Agent',
  },
  'settings.plugins.category.utilities': {
    en: 'Utilities',
    'zh-TW': '工具',
  },
  'settings.plugins.category.other': {
    en: 'Other',
    'zh-TW': '其他',
  },
  'settings.plugins.catalog.emptyTitle': {
    en: 'No matching plugins found',
    'zh-TW': '找不到符合條件的插件',
  },
  'settings.plugins.catalog.emptyDesc': {
    en: 'Try adjusting your search keywords or category, or install directly via GitHub above.',
    'zh-TW': '請嘗試更換關鍵字或分類，或使用上方的 GitHub 直接安裝欄位。',
  },
  'settings.plugins.catalog.installBtn': {
    en: 'Install',
    'zh-TW': '安裝',
  },
  'settings.plugins.catalog.installedBadge': {
    en: 'Installed',
    'zh-TW': '已安裝',
  },
  'settings.plugins.catalog.updateToBtn': {
    en: 'Update to v{version}',
    'zh-TW': '更新至 v{version}',
  },
  'settings.plugins.catalog.byAuthor': {
    en: 'by {author}',
    'zh-TW': '作者：{author}',
  },
  'settings.plugins.catalog.minAppVersion': {
    en: 'Requires Jotbrink {version}+',
    'zh-TW': '需 Jotbrink {version}+',
  },
  'settings.plugins.catalog.staleWarning': {
    en: 'Showing cached registry data while offline or unreachable.',
    'zh-TW': '目前無法連線至部分市集來源，暫時顯示快取目錄。',
  },
  'settings.plugins.registries.toggleBtn': {
    en: 'Registry Sources ({count})',
    'zh-TW': '市集來源管理（{count}）',
  },
  'settings.plugins.registries.title': {
    en: 'Configured Plugin Registries',
    'zh-TW': '已設定的插件市集來源',
  },
  'settings.plugins.registries.officialBadge': {
    en: 'Official',
    'zh-TW': '官方預設',
  },
  'settings.plugins.registries.customBadge': {
    en: 'Custom',
    'zh-TW': '自訂',
  },
  'settings.plugins.registries.urlPlaceholder': {
    en: 'https://example.com/registry.json',
    'zh-TW': 'https://example.com/registry.json',
  },
  'settings.plugins.registries.namePlaceholder': {
    en: 'Optional display name',
    'zh-TW': '顯示名稱（選填）',
  },
  'settings.plugins.registries.addBtn': {
    en: 'Add Source',
    'zh-TW': '新增來源',
  },
  'settings.plugins.registries.addingBtn': {
    en: 'Verifying…',
    'zh-TW': '驗證中…',
  },
  'settings.plugins.registries.removeBtn': {
    en: 'Remove',
    'zh-TW': '移除',
  },
  'settings.plugins.registries.pluginCount': {
    en: '{count} plugins',
    'zh-TW': '{count} 個插件',
  },
  'settings.plugins.registries.statusError': {
    en: 'Unavailable',
    'zh-TW': '連線異常',
  },
  'settings.plugins.registries.toastAdded': {
    en: 'Added custom plugin registry',
    'zh-TW': '已新增自訂插件市集來源',
  },
  'settings.plugins.registries.toastRemoved': {
    en: 'Removed custom plugin registry',
    'zh-TW': '已移除自訂插件市集來源',
  },
  'settings.plugins.sideload.securityTitle': {
    en: 'Tier 1 Frontend Sandbox Policy',
    'zh-TW': 'Tier 1 純前端安全側載原則',
  },
  'settings.plugins.sideload.securityDesc': {
    en: 'Jotbrink only installs frontend ESM plugins (.jbplugin / .zip) and never executes third-party Node.js backend code. Every archive is scanned for Zip-Slip, symlinks, and manifest schema compliance before extraction.',
    'zh-TW': 'Jotbrink 僅支援純前端 ESM 插件（.jbplugin / .zip），不會自動執行第三方 Node.js 後端程式；解壓前皆會強制檢查 Zip-Slip、符號連結與 Manifest 規格。',
  },
  'settings.plugins.sideload.dropTitle': {
    en: 'Drop a .jbplugin or .zip archive here',
    'zh-TW': '將 .jbplugin 或 .zip 插件套件拖放至此處',
  },
  'settings.plugins.sideload.dropDesc': {
    en: 'Maximum package size: 15 MB. Must include jotbrink-plugin.json at the archive root.',
    'zh-TW': '檔案上限 15 MB，套件根目錄需包含 jotbrink-plugin.json。',
  },
  'settings.plugins.sideload.chooseFileBtn': {
    en: 'Choose Archive File',
    'zh-TW': '選擇套件檔案',
  },
  'settings.plugins.sideload.sha256Label': {
    en: 'Optional SHA-256 checksum verification',
    'zh-TW': 'SHA-256 校驗碼驗證（選填）',
  },
  'settings.plugins.sideload.sha256Placeholder': {
    en: '64-character hex SHA-256 digest (optional)',
    'zh-TW': '輸入 64 位十六進位 SHA-256 雜湊值（選填）',
  },
  'settings.plugins.sideload.installBtn': {
    en: 'Install Archive',
    'zh-TW': '安裝此套件',
  },
  'settings.plugins.sideload.clearFileBtn': {
    en: 'Clear',
    'zh-TW': '清除',
  },
  'settings.plugins.sideload.fileTooLarge': {
    en: 'Archive exceeds the 15 MB size limit.',
    'zh-TW': '套件檔案超過 15 MB 大小上限。',
  },
  'settings.plugins.sideload.invalidExt': {
    en: 'Only .jbplugin or .zip files are supported.',
    'zh-TW': '僅支援 .jbplugin 或 .zip 壓縮套件格式。',
  },
  'settings.plugins.sideload.invalidSha256': {
    en: 'SHA-256 must be a valid 64-character hexadecimal digest.',
    'zh-TW': 'SHA-256 格式不正確，必須為 64 位十六進位字元。',
  },
  'settings.plugins.confirm.title': {
    en: 'Review Plugin Permissions',
    'zh-TW': '確認插件安裝與權限',
  },
  'settings.plugins.confirm.registryDesc': {
    en: 'Install "{name}" v{version} from {source}.',
    'zh-TW': '即將從 {source} 安裝插件「{name}」v{version}。',
  },
  'settings.plugins.confirm.githubDesc': {
    en: 'Install directly from GitHub repository "{repo}".',
    'zh-TW': '即將從 GitHub 倉庫「{repo}」直接下載並安裝插件。',
  },
  'settings.plugins.confirm.sideloadDesc': {
    en: 'Install local package archive "{filename}".',
    'zh-TW': '即將匯入並安裝本機套件「{filename}」。',
  },
  'settings.plugins.confirm.sha256Verified': {
    en: 'SHA-256 checksum will be verified before extraction',
    'zh-TW': '安裝時將強制驗證 SHA-256 完整性校驗碼',
  },
  'settings.plugins.confirm.unverifiedWarning': {
    en: 'Plugins run inside your browser workspace. Only install packages from authors you trust.',
    'zh-TW': '插件程式碼將於您的瀏覽器工作區內執行，請僅安裝您信任來源的插件。',
  },
  'settings.plugins.confirm.permissionsHeading': {
    en: 'Requested Permissions',
    'zh-TW': '此插件請求的權限',
  },
  'settings.plugins.confirm.githubPrecheckNote': {
    en: 'The plugin manifest, entry files, and permissions will be validated before files are committed to disk.',
    'zh-TW': '下載後系統將自動校驗 Manifest 規格、防路徑穿越與權限白名單，驗證通過才會寫入本機。',
  },
  'settings.plugins.confirm.proceedBtn': {
    en: 'Confirm & Install',
    'zh-TW': '確認並安裝',
  },
  'settings.plugins.confirm.installingBtn': {
    en: 'Installing…',
    'zh-TW': '安裝中…',
  },
  'settings.plugins.perm.workbook:read': {
    en: 'Read open workbooks, sheets, and topic content',
    'zh-TW': '讀取已開啟的工作簿、畫布與節點內容',
  },
  'settings.plugins.perm.workbook:write': {
    en: 'Create or modify topics, labels, tasks, and notes',
    'zh-TW': '新增或修改節點標題、標籤、任務狀態與筆記',
  },
  'settings.plugins.perm.view:workspace': {
    en: 'Register custom workspace views (e.g. waterfall, board)',
    'zh-TW': '註冊自訂主工作區／副視圖檢視模式',
  },
  'settings.plugins.perm.ui:toolbar': {
    en: 'Add action buttons to the top toolbar',
    'zh-TW': '在頂部工具列新增操作按鈕',
  },
  'settings.plugins.perm.ui:inspector': {
    en: 'Add custom sections to the right Inspector panel',
    'zh-TW': '在右側檢查器面板新增自訂區塊',
  },
  'settings.plugins.perm.ui:command': {
    en: 'Register commands in the Command Palette',
    'zh-TW': '在指令面板（⌘）註冊快捷指令',
  },
  'settings.plugins.perm.settings:own': {
    en: 'Save and read this plugin’s own configuration',
    'zh-TW': '讀寫此插件自身的獨立設定資料',
  },
} as const satisfies Record<string, BilingualEntry>;
