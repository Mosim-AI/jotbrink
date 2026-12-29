import type { BilingualEntry } from '../core';

export const toolbarMessages = {
  // ── TopToolbar ──
  'toolbar.outline.collapseTitle': {
    en: 'Collapse Left Outline Panel (Alt+O)',
    'zh-TW': '收合左側綱要面板 (Alt+O)',
  },
  'toolbar.outline.expandTitle': {
    en: 'Expand Left Outline Panel (Alt+O)',
    'zh-TW': '展開左側綱要面板 (Alt+O)',
  },
  'toolbar.files.title': { en: 'File Explorer', 'zh-TW': '檔案總管' },
  'toolbar.files.label': { en: 'Files', 'zh-TW': '檔案' },
  'toolbar.templates.title': { en: 'Template Gallery', 'zh-TW': '開箱範本庫' },
  'toolbar.templates.label': { en: 'Templates', 'zh-TW': '範本' },
  'toolbar.workbook.renameTitle': { en: 'Click to rename file', 'zh-TW': '點擊重新命名檔案' },
  'toolbar.save.saving': { en: 'Saving…', 'zh-TW': '儲存中…' },
  'toolbar.save.saved': { en: 'Saved', 'zh-TW': '已儲存' },
  'toolbar.save.localOnly': { en: 'Local only', 'zh-TW': '僅本機' },
  'toolbar.save.unconfirmed': { en: 'Unconfirmed', 'zh-TW': '未確認' },
  'toolbar.save.failed': { en: 'Save failed', 'zh-TW': '儲存失敗' },
  'toolbar.save.conflict': { en: 'Sync conflict', 'zh-TW': '同步衝突' },
  'toolbar.save.idle': { en: 'Not synced', 'zh-TW': '尚未同步' },
  'toolbar.save.menuHeader': { en: 'Save & Recovery Status', 'zh-TW': '儲存與復原狀態' },
  'toolbar.save.retry': { en: 'Retry save', 'zh-TW': '重試儲存' },
  'toolbar.save.exportLocal': { en: 'Export local JSON', 'zh-TW': '匯出本機 JSON' },
  'toolbar.save.saveLocalAsNew': { en: 'Save local as new file', 'zh-TW': '另存本機稿為新檔' },
  'toolbar.save.adoptDisk': { en: 'Keep disk version', 'zh-TW': '改採磁碟新版' },
  'toolbar.save.dismissLegacy': { en: 'Dismiss old cache', 'zh-TW': '略過舊快取' },
  'toolbar.save.legacyBackupHint': {
    en: 'An older browser cache differs from disk (not pushed).',
    'zh-TW': '偵測到與磁碟不同的舊瀏覽器快取（未自動回推）。',
  },
  'toolbar.save.deletedOnDiskHint': {
    en: 'Deleted on disk. Original ID will not be resurrected; export or save as a new file.',
    'zh-TW': '磁碟上的原檔已刪除，不會自動復活原 ID；請匯出或另存為新檔。',
  },
  'toolbar.save.conflictHint': {
    en: 'Both your local draft and disk have conflicting edits. Both copies are preserved.',
    'zh-TW': '本機稿與磁碟新版有衝突修改，已同時保留兩版且暫停自動推送。',
  },

  'toolbar.structure.mindMap': { en: 'Mind Map', 'zh-TW': '心智圖' },
  'toolbar.structure.logic': { en: 'Logic', 'zh-TW': '邏輯圖' },
  'toolbar.structure.logicTitle': {
    en: 'Logic Chart (expands all branches left or right — great for flow & causality)',
    'zh-TW': '邏輯圖（所有分支統一朝左或朝右展開，適合因果拆解與流程梳理）',
  },
  'toolbar.structure.toggleLogicDirTitle': {
    en: 'Flip entire Logic Chart: All Right ⇄ All Left (Alt+Shift+F; press Alt+F or "Flip Branch" to flip selected branch)',
    'zh-TW':
      '全圖一鍵統一翻轉邏輯圖方向：全部朝右 ⇄ 全部朝左（Alt+Shift+F；單獨翻轉選中分支請按 Alt+F 或畫布左上角「翻轉分支」）',
  },
  'toolbar.structure.allLeft': { en: 'All L', 'zh-TW': '全左' },
  'toolbar.structure.allRight': { en: 'All R', 'zh-TW': '全右' },
  'toolbar.structure.treeChart': { en: 'Tree', 'zh-TW': '樹狀圖' },
  'toolbar.structure.treeTable': { en: 'Table', 'zh-TW': '樹狀表格' },
  'toolbar.structure.outliner': { en: 'Outline', 'zh-TW': '大綱' },
  'toolbar.structure.outlinerTitle': {
    en: 'Toggle full-page Outline view (synced live with canvas)',
    'zh-TW': '切換全頁大綱視圖（與圖表即時雙向同步）',
  },

  'toolbar.link.globalSeparateSummary': {
    en: 'Video: {video} / Web: {web}',
    'zh-TW': '影片:{video} / 網頁:{web}',
  },
  'toolbar.link.followGlobal': { en: 'Global', 'zh-TW': '跟隨全局' },
  'toolbar.link.buttonTitle': {
    en: 'Switch link display mode for this file (Global: {summary})',
    'zh-TW': '點擊切換此檔案的連結顯示模式（全局目前為：{summary}）',
  },
  'toolbar.link.popoverTitle': { en: 'Link Display Mode', 'zh-TW': '本檔案連結顯示方式' },
  'toolbar.link.thisFileOnly': { en: 'This File Only', 'zh-TW': '僅套用於此檔' },
  'toolbar.link.followGlobalOption': { en: 'Follow Global Setting', 'zh-TW': '跟隨全局設定' },
  'toolbar.link.toastFollowGlobal': {
    en: 'Link display for this file set to "Follow Global Setting"',
    'zh-TW': '此檔案連結顯示已改為「跟隨全局設定」',
  },
  'toolbar.link.toastSwitched': {
    en: 'Link display for this file switched to "{mode}"',
    'zh-TW': '此檔案連結已切換為「{mode}」',
  },
  'toolbar.link.thumbSizeTitle': { en: 'Thumbnail Size (This File)', 'zh-TW': '本檔縮圖尺寸' },
  'toolbar.link.thumb.inherit': { en: 'Global', 'zh-TW': '全局' },
  'toolbar.link.thumb.sm': { en: 'S', 'zh-TW': '小' },
  'toolbar.link.thumb.md': { en: 'M', 'zh-TW': '中' },
  'toolbar.link.thumb.lg': { en: 'L', 'zh-TW': '大' },
  'toolbar.link.batchRefresh': {
    en: 'Refresh All Links & Thumbnails in Sheet',
    'zh-TW': '批次刷新本畫布所有連結與縮圖',
  },
  'toolbar.link.openGlobalSettings': {
    en: 'Open Global Link Settings…',
    'zh-TW': '開啟全局連結設定…',
  },

  'toolbar.addSubtopic.title': { en: 'Add Subtopic (Tab)', 'zh-TW': '新增子主題 (Tab)' },
  'toolbar.addSubtopic.label': { en: 'Subtopic', 'zh-TW': '子主題' },
  'toolbar.insertLink.title': {
    en: 'Insert webpage or video link (or paste with Ctrl+V)',
    'zh-TW': '插入網頁或影片連結（也可直接 Ctrl+V 貼上）',
  },
  'toolbar.insertLink.label': { en: 'Add Link', 'zh-TW': '貼上連結' },
  'toolbar.undo.title': { en: 'Undo (Ctrl+Z)', 'zh-TW': '復原 (Ctrl+Z)' },
  'toolbar.redo.title': { en: 'Redo (Ctrl+Y)', 'zh-TW': '重做 (Ctrl+Y)' },

  'toolbar.fold.expandAllTitle': {
    en: 'Expand All Branches (Alt+Shift+E)',
    'zh-TW': '一鍵展開全部分支 (Alt+Shift+E)',
  },
  'toolbar.fold.collapseAllTitle': {
    en: 'Collapse All Branches (Alt+Shift+C)',
    'zh-TW': '一鍵收合全部分支 (Alt+Shift+C)',
  },
  'toolbar.fold.menuBtnTitle': {
    en: 'Expand / Collapse by Level',
    'zh-TW': '依層級展開／收合分支',
  },
  'toolbar.fold.menuHeader': { en: 'Expand & Collapse', 'zh-TW': '展開與收合' },
  'toolbar.fold.expandAll': { en: 'Expand All', 'zh-TW': '全部展開' },
  'toolbar.fold.collapseAll': { en: 'Collapse All', 'zh-TW': '全部收合' },
  'toolbar.fold.expandToLevel': { en: 'Expand to Level {level}', 'zh-TW': '展開至第 {level} 層' },

  'toolbar.theme.menuTitle': {
    en: 'Color Themes & Custom Palettes',
    'zh-TW': '切換色彩主題與自訂色票',
  },
  'toolbar.theme.builtinHeader': { en: 'Built-in Canvas Themes', 'zh-TW': '內建畫布主題' },
  'toolbar.theme.customHeader': {
    en: 'Custom Palette Themes ({count})',
    'zh-TW': '自訂色票主題 ({count})',
  },
  'toolbar.theme.editCustomTitle': { en: 'Edit this custom theme', 'zh-TW': '編輯此自訂主題' },
  'toolbar.theme.openGenerator': {
    en: 'Custom Palette Generator…',
    'zh-TW': '自訂色票主題產生器…',
  },
  'toolbar.theme.handDrawn': { en: 'Hand-Drawn Sketch Style', 'zh-TW': '手繪草圖風格' },
  'toolbar.theme.handDrawnOn': { en: 'On ✓', 'zh-TW': '已開啟 ✓' },
  'toolbar.theme.handDrawnOff': { en: 'Off', 'zh-TW': '關閉' },

  'toolbar.commandPalette.title': { en: 'Command Palette (Ctrl+K)', 'zh-TW': '快捷命令面板 (Ctrl+K)' },
  'toolbar.drillDown.selectNonRootToast': {
    en: 'Please select a non-root branch first, then click "Focus Branch (F6)"',
    'zh-TW': '請先點選一個非根節點的分支，再點擊「聚焦分支 (F6)」',
  },
  'toolbar.drillDown.activeTitle': {
    en: 'Exit Focus / Focus Sub-branch (F6)',
    'zh-TW': '退出聚焦分支 / 聚焦子分支 (F6)',
  },
  'toolbar.drillDown.inactiveTitle': {
    en: 'Focus Selected Branch — Drill Down (F6)',
    'zh-TW': '聚焦目前選取分支 Drill Down (F6)',
  },
  'toolbar.pitch.title': { en: 'Pitch Presentation Mode (F5)', 'zh-TW': '演說簡報模式 Pitch Mode (F5)' },
  'toolbar.agent.title': {
    en: 'AI Agent Assistant (CLI / HTTP / GUI / MCP, Alt+A)',
    'zh-TW': 'AI Agent 思維助手（CLI / HTTP / GUI / MCP，Alt+A）',
  },
  'toolbar.history.title': {
    en: 'Version History & Auto Backups (Alt+H)',
    'zh-TW': '版本歷史與自動備份還原點 (Alt+H)',
  },
  'toolbar.zen.title': { en: 'ZEN Focus Mode (Alt+Z)', 'zh-TW': 'ZEN 專注模式 (Alt+Z)' },
  'toolbar.search.title': {
    en: 'Floating Search & Filter Bar (Ctrl+F)',
    'zh-TW': '浮動搜尋與篩選列 (Ctrl+F)',
  },
  'toolbar.export.title': {
    en: 'Export .xmind / PNG / SVG / HTML / PDF / Markdown / OPML / JSON',
    'zh-TW': '匯出 .xmind / PNG / SVG / HTML / PDF / Markdown / OPML / JSON',
  },
  'toolbar.plugins.title': { en: 'Plugin Views', 'zh-TW': '插件視圖' },
  'toolbar.plugins.menuHeader': { en: 'Installed Plugin Views', 'zh-TW': '已安裝的插件視圖' },
  'toolbar.help.title': { en: 'Help & Resources', 'zh-TW': '說明與資源' },
  'toolbar.help.menuHeader': { en: 'Help & Feedback', 'zh-TW': '說明與問題回報' },
  'toolbar.help.docsLabel': { en: 'Documentation (GitHub)', 'zh-TW': '說明文件（GitHub）' },
  'toolbar.help.docsDesc': {
    en: 'Guides, shortcuts & MCP setup',
    'zh-TW': '功能介紹、快捷鍵與 MCP 連線指南',
  },
  'toolbar.help.issueLabel': { en: 'Report an Issue', 'zh-TW': '提交問題（Issues）' },
  'toolbar.help.issueDesc': {
    en: 'Bug reports & feature requests on GitHub',
    'zh-TW': '在 GitHub 回報 Bug 或提出功能建議',
  },
  'toolbar.help.aboutLabel': { en: 'About Jotbrink', 'zh-TW': '關於 Jotbrink' },
  'toolbar.help.aboutDesc': {
    en: 'Version info, license & local runtime',
    'zh-TW': '版本號、授權條款與本機服務資訊',
  },
  'toolbar.settings.title': { en: 'Global Settings', 'zh-TW': '全局設定' },
  'toolbar.inspector.title': {
    en: 'Format, Markers & Notes Inspector (Right Sidebar)',
    'zh-TW': '右側格式、標記與備註檢查器（側邊欄）',
  },

  // ── BottomBar ──
  'toolbar.bottom.topicCount': { en: '{count} topics', 'zh-TW': '{count} 個主題' },
  'toolbar.bottom.jumpSelectedTitle': {
    en: 'Click to center viewport on selected topic',
    'zh-TW': '點擊立即置中定位至目前選中的節點',
  },
  'toolbar.bottom.selectedCount': { en: '{count} selected', 'zh-TW': '已選 {count} 項' },
  'toolbar.bottom.virtualized': {
    en: 'Virtualized {visible}/{total}',
    'zh-TW': '虛擬化渲染 {visible}/{total}',
  },
  'toolbar.bottom.hintPrefix': {
    en: 'Left-drag select · Right-drag pan ·',
    'zh-TW': '左鍵框選 · 右鍵拖曳平移 ·',
  },
  'toolbar.bottom.hintPaste': { en: 'paste image / URL', 'zh-TW': '貼圖／網址' },
  'toolbar.bottom.zoomOutTitle': { en: 'Zoom Out (Ctrl+-)', 'zh-TW': '縮小 (Ctrl+-)' },
  'toolbar.bottom.resetZoomTitle': { en: 'Reset to 100%', 'zh-TW': '重設為 100%' },
  'toolbar.bottom.zoomInTitle': { en: 'Zoom In (Ctrl++)', 'zh-TW': '放大 (Ctrl++)' },
  'toolbar.bottom.fitToViewTitle': { en: 'Fit to Viewport (Ctrl+0)', 'zh-TW': '適應視窗 (Ctrl+0)' },
  'toolbar.bottom.toggleMinimapTitle': {
    en: 'Show / Hide Minimap',
    'zh-TW': '顯示／隱藏小地圖 (Minimap)',
  },
  'toolbar.bottom.shortcutsTitle': { en: 'Keyboard Shortcuts', 'zh-TW': '鍵盤快捷鍵一覽' },
  'toolbar.bottom.shortcutsHeading': { en: 'Keyboard Shortcuts', 'zh-TW': '鍵盤快捷鍵' },

  'toolbar.shortcuts.marquee.keys': { en: 'Left-drag canvas', 'zh-TW': '左鍵拖曳空白處' },
  'toolbar.shortcuts.marquee.desc': {
    en: 'Box-select multiple topics (batch style / delete)',
    'zh-TW': '框選多選節點（批次改樣式／刪除）',
  },
  'toolbar.shortcuts.pan.keys': { en: 'Right / Space+drag', 'zh-TW': '右鍵 / Space+拖曳' },
  'toolbar.shortcuts.pan.desc': {
    en: 'Pan smoothly across the canvas',
    'zh-TW': '平滑移動整個畫布視角',
  },
  'toolbar.shortcuts.selectAll.keys': { en: 'Ctrl+A / Ctrl+Click', 'zh-TW': 'Ctrl + A / 點選' },
  'toolbar.shortcuts.selectAll.desc': {
    en: 'Select all topics / Toggle individual selection',
    'zh-TW': '全選目前畫布 / Ctrl+點擊逐個加減選',
  },
  'toolbar.shortcuts.addTopic.keys': { en: 'Tab / Enter', 'zh-TW': 'Tab / Enter' },
  'toolbar.shortcuts.addTopic.desc': {
    en: 'Add subtopic / Add sibling topic below',
    'zh-TW': '新增子主題 / 新增下方同級主題',
  },
  'toolbar.shortcuts.editTitle.keys': { en: 'Space / Double-click', 'zh-TW': 'Space / 雙擊' },
  'toolbar.shortcuts.editTitle.desc': {
    en: 'Edit topic text (full IME support)',
    'zh-TW': '編輯主題文字（完整支援注音 IME）',
  },
  'toolbar.shortcuts.paste.keys': { en: 'Ctrl + V', 'zh-TW': 'Ctrl + V' },
  'toolbar.shortcuts.paste.desc': {
    en: 'Paste URLs, lists, or image as child topic',
    'zh-TW': '貼網址、多行清單，或將圖片新增為子節點',
  },
  'toolbar.shortcuts.pasteAttach.keys': { en: 'Ctrl + Shift + V', 'zh-TW': 'Ctrl + Shift + V' },
  'toolbar.shortcuts.pasteAttach.desc': {
    en: 'Attach clipboard image directly to selected topic',
    'zh-TW': '將剪貼簿圖片直接附掛於目前選中節點',
  },
  'toolbar.shortcuts.detach.keys': { en: 'Alt+D / Drag out', 'zh-TW': 'Alt + D / 拖至空白' },
  'toolbar.shortcuts.detach.desc': {
    en: 'Detach branch as floating topic (supports group drag)',
    'zh-TW': '將分支脫離為可自由拖曳的自由主題（支援多選整體拖曳）',
  },
  'toolbar.shortcuts.relationship.keys': { en: 'Ctrl+L (Alt+L)', 'zh-TW': 'Ctrl + L (或 Alt+L)' },
  'toolbar.shortcuts.relationship.desc': {
    en: 'Draw curved relationship line (click target to link)',
    'zh-TW': 'MindNode 風格即時拉出關聯線（點擊目標立即連結）',
  },
  'toolbar.shortcuts.logicFlip.keys': { en: 'Alt+F / Alt+Shift+F', 'zh-TW': 'Alt + F / Alt+Shift+F' },
  'toolbar.shortcuts.logicFlip.desc': {
    en: 'Logic Chart: Flip selected branch / Flip entire chart',
    'zh-TW': '邏輯圖翻轉「選中分支」左／右 / 全圖統一翻轉左／右',
  },
  'toolbar.shortcuts.inkMode.keys': {
    en: 'Ctrl+Shift+D (Alt+P)',
    'zh-TW': 'Ctrl+Shift+D (或 Alt+P)',
  },
  'toolbar.shortcuts.inkMode.desc': {
    en: 'Toggle Ink Mode (Esc packs strokes into a layer)',
    'zh-TW': '進入／跳出塗鴉模式（Esc 退出收合為單一可移動圖層）',
  },
  'toolbar.shortcuts.inkTools.keys': {
    en: 'B/L/C/R/E / Ctrl',
    'zh-TW': 'B / L / C / R / E / 按住Ctrl',
  },
  'toolbar.shortcuts.inkTools.desc': {
    en: 'Ink tools: Pen / Line / Circle / Rect / Eraser / Temp-erase',
    'zh-TW': '塗鴉模式切換：畫筆 / 直線 / 圓圈 / 方格 / 橡皮擦 / 臨時擦除',
  },
  'toolbar.shortcuts.inkLayer.keys': {
    en: 'Layer + Ctrl-drag',
    'zh-TW': '選中圖層＋按住 Ctrl 拖曳',
  },
  'toolbar.shortcuts.inkLayer.desc': {
    en: 'Free-rotate ink layer (drag moves, double-click edits)',
    'zh-TW': '自由旋轉已畫好的塗鴉圖層（直接拖曳為移動、雙擊補畫）',
  },
  'toolbar.shortcuts.outline.keys': { en: 'Alt + O', 'zh-TW': 'Alt + O' },
  'toolbar.shortcuts.outline.desc': {
    en: 'Toggle left Outline navigation sidebar',
    'zh-TW': '展開／收合左側綱要導覽面板',
  },
  'toolbar.shortcuts.copyCut.keys': { en: 'Ctrl + C / X', 'zh-TW': 'Ctrl + C / X' },
  'toolbar.shortcuts.copyCut.desc': {
    en: 'Copy / Cut entire subtree branch',
    'zh-TW': '複製 / 剪下整棵子樹分支',
  },
  'toolbar.shortcuts.cmdPalette.keys': { en: 'Ctrl + K', 'zh-TW': 'Ctrl + K' },
  'toolbar.shortcuts.cmdPalette.desc': {
    en: 'Command Palette (boundaries, summaries, links, templates)',
    'zh-TW': '快捷命令面板（外框／概要／關聯線／範本）',
  },
  'toolbar.shortcuts.pitchDrill.keys': { en: 'F5 / F6', 'zh-TW': 'F5 / F6' },
  'toolbar.shortcuts.pitchDrill.desc': {
    en: 'Pitch Mode / Focus single branch (Drill Down)',
    'zh-TW': '演說簡報模式 / 聚焦單分支（Drill Down）',
  },
  'toolbar.shortcuts.panels.keys': { en: 'Alt + A / H / Z', 'zh-TW': 'Alt + A / H / Z' },
  'toolbar.shortcuts.panels.desc': {
    en: 'AI Assistant / Version History / ZEN Focus Mode',
    'zh-TW': 'AI 助手 / 版本歷史 / ZEN 專注模式',
  },
  'toolbar.shortcuts.split.keys': { en: 'Alt + S / N', 'zh-TW': 'Alt + S / N' },
  'toolbar.shortcuts.split.desc': {
    en: 'Split View side-by-side / Standalone Markdown Notes',
    'zh-TW': '左右並排（Split View）/ 獨立 MD 備註',
  },
  'toolbar.shortcuts.search.keys': { en: 'Ctrl + F', 'zh-TW': 'Ctrl + F' },
  'toolbar.shortcuts.search.desc': {
    en: 'Cross-sheet search & tag filter',
    'zh-TW': '跨畫布搜尋與標籤篩選',
  },
  'toolbar.shortcuts.floating.keys': { en: 'Double-click canvas', 'zh-TW': '雙擊空白畫布' },
  'toolbar.shortcuts.floating.desc': {
    en: 'Create a Floating Topic',
    'zh-TW': '建立自由主題（Floating Topic）',
  },
  'toolbar.shortcuts.navigate.keys': { en: 'Arrows / Alt+↑↓', 'zh-TW': '方向鍵 / Alt+↑↓' },
  'toolbar.shortcuts.navigate.desc': {
    en: 'Navigate adjacent topics / Reorder siblings',
    'zh-TW': '切換相鄰節點 / 調整同級順序',
  },
  'toolbar.shortcuts.collapse.keys': { en: '/ or Alt+Shift+E/C', 'zh-TW': '/ 或 Alt+Shift+E/C' },
  'toolbar.shortcuts.collapse.desc': {
    en: 'Collapse branch / Expand or collapse all',
    'zh-TW': '收合分支 / 一鍵全開或全關分支',
  },
  'toolbar.shortcuts.deleteUndo.keys': { en: 'Delete / Ctrl+Z', 'zh-TW': 'Delete / Ctrl+Z' },
  'toolbar.shortcuts.deleteUndo.desc': {
    en: 'Delete selected topic(s) / Undo',
    'zh-TW': '刪除選取節點（含多選） / 復原',
  },
  'toolbar.shortcuts.zoom.keys': {
    en: 'Wheel / Ctrl / Shift / 0',
    'zh-TW': '滾輪 / Ctrl / Shift / 0',
  },
  'toolbar.shortcuts.zoom.desc': {
    en: 'Zoom / Pan Y / Pan X / Fit view',
    'zh-TW': '縮放 / 縱移 / 橫移 / 適應視窗',
  },

  // ── SheetBar ──
  'toolbar.sheet.renameTitle': {
    en: 'Double-click to rename sheet',
    'zh-TW': '雙擊可重新命名畫布',
  },
  'toolbar.sheet.renameAndDragTitle': {
    en: 'Drag to reorder · Double-click to rename · Alt+←/→ to nudge',
    'zh-TW': '拖曳調整畫布順序 · 雙擊重新命名 · Alt+←/→ 微調',
  },
  'toolbar.sheet.duplicateTitle': { en: 'Duplicate sheet', 'zh-TW': '複製畫布' },
  'toolbar.sheet.deleteTitle': { en: 'Delete sheet', 'zh-TW': '刪除畫布' },
  'toolbar.sheet.addTitle': { en: 'Add new sheet tab', 'zh-TW': '新增畫布分頁' },
  'toolbar.sheet.totalCountSingle': { en: '1 sheet', 'zh-TW': '共 1 張畫布' },
  'toolbar.sheet.totalCount': { en: '{count} sheets', 'zh-TW': '共 {count} 張畫布' },

  // ── WorkbookTabBar ──
  'toolbar.tab.leftBadge': { en: 'L', 'zh-TW': '左' },
  'toolbar.tab.rightBadge': { en: 'R', 'zh-TW': '右' },
  'toolbar.tab.closeTitle': {
    en: 'Close this tab (auto-saved before closing)',
    'zh-TW': '關閉此檔案分頁（關閉前自動存檔）',
  },
  'toolbar.tab.newTitle': { en: 'Open a new blank mind map tab', 'zh-TW': '開啟新空白心智圖分頁' },
  'toolbar.tab.dragHint': {
    en: 'Drag to reorder open file tabs · Alt+←/→ to nudge',
    'zh-TW': '拖曳調整多開檔案分頁順序 · Alt+←/→ 微調',
  },
  'toolbar.collab.connectedTitle': {
    en: 'Click to configure display name, color & share link ({transport} · {peers} online · Rev #{rev})',
    'zh-TW': '點擊設定協作暱稱／代表色與線上分享連結（{transport} · {peers} 人同檔 · Rev #{rev}）',
  },
  'toolbar.collab.transportWs': { en: 'WebSocket Live', 'zh-TW': 'WebSocket 即時已連線' },
  'toolbar.collab.transportHttp': { en: 'HTTP/SSE Sync', 'zh-TW': 'HTTP/SSE 協同' },
  'toolbar.collab.offlineTitle': {
    en: 'Click to configure collaborator profile & LAN / remote sharing guide',
    'zh-TW': '點擊設定協作暱稱與查看內網／遠端分享指南',
  },
  'toolbar.collab.selfTooltip': { en: '{name} (You)', 'zh-TW': '{name}（您）' },
  'toolbar.collab.multiLive': {
    en: '{peers} live · Rev #{rev}',
    'zh-TW': '{peers} 人協作 · Rev #{rev}',
  },
  'toolbar.collab.singleLive': { en: 'Live · Rev #{rev}', 'zh-TW': '協作 · Rev #{rev}' },
  'toolbar.collab.offline': { en: 'Offline', 'zh-TW': '本機離線' },

  'toolbar.split.label': { en: 'Split:', 'zh-TW': '並排：' },
  'toolbar.split.off': { en: 'Single', 'zh-TW': '單格' },
  'toolbar.split.offTitle': { en: 'Close split view', 'zh-TW': '關閉並排檢視' },
  'toolbar.split.workbook': { en: 'Dual Files', 'zh-TW': '雙檔並排' },
  'toolbar.split.workbookTitle': {
    en: 'View & edit two mind maps side by side (Alt+S)',
    'zh-TW': '左右同時檢視與編輯兩份不同心智圖 (Alt+S)',
  },
  'toolbar.split.view': { en: 'Dual Views', 'zh-TW': '同檔雙視角' },
  'toolbar.split.viewTitle': {
    en: 'Synced dual views of the same file (e.g. Mind Map + Tree Table)',
    'zh-TW': '同一份檔案左右雙視角即時連動（如左心智圖／右樹狀表格）',
  },
  'toolbar.split.note': { en: 'MD Notes', 'zh-TW': 'MD 備註' },
  'toolbar.split.noteTitle': {
    en: 'Open standalone Markdown Notes pane on the right (Alt+N)',
    'zh-TW': '在右側 Split 分頁獨立開啟 Markdown 備註編輯與預覽 (Alt+N)',
  },

  // ── DrillDownBar ──
  'toolbar.drillDown.focusingBadge': { en: 'Focused', 'zh-TW': '聚焦中' },
  'toolbar.drillDown.exitFullMap': { en: 'Full Map', 'zh-TW': '返回全圖' },

  // ── ZenOverlay ──
  'toolbar.zen.badge': { en: 'ZEN Focus', 'zh-TW': 'ZEN 專注' },
  'toolbar.zen.switchTimerTitle': {
    en: 'Switch Stopwatch / 25-min Pomodoro',
    'zh-TW': '切換正計時 / 25 分鐘番茄鐘',
  },
  'toolbar.zen.pauseTitle': { en: 'Pause timer', 'zh-TW': '暫停計時' },
  'toolbar.zen.resumeTitle': { en: 'Resume timer', 'zh-TW': '繼續計時' },
  'toolbar.zen.resetTitle': { en: 'Reset timer', 'zh-TW': '重設計時' },
  'toolbar.zen.stats': {
    en: '{topics} topics · {chars} chars',
    'zh-TW': '{topics} 主題 · {chars} 字',
  },
  'toolbar.zen.exit': { en: 'Exit ZEN', 'zh-TW': '退出 ZEN' },

  // ── SearchFilterBar ──
  'toolbar.search.preset.hasLink': { en: 'Links', 'zh-TW': '含連結' },
  'toolbar.search.preset.hasVideo': { en: 'Videos', 'zh-TW': '影片' },
  'toolbar.search.preset.hasTask': { en: 'Tasks', 'zh-TW': '任務' },
  'toolbar.search.preset.taskTodo': { en: 'Open Tasks', 'zh-TW': '未完成' },
  'toolbar.search.preset.hasNote': { en: 'Notes', 'zh-TW': '含備註' },
  'toolbar.search.placeholder': {
    en: 'Search topics, link titles, URLs, tags, or notes across sheets…',
    'zh-TW': '跨畫布搜尋主題、連結標題、網址、標籤或備註…',
  },
  'toolbar.search.zeroMatches': { en: '0 found', 'zh-TW': '0 筆' },
  'toolbar.search.prevTitle': { en: 'Previous match (Shift+Enter)', 'zh-TW': '上一筆 (Shift+Enter)' },
  'toolbar.search.nextTitle': { en: 'Next match (Enter)', 'zh-TW': '下一筆 (Enter)' },
  'toolbar.search.closeTitle': { en: 'Close search (Esc)', 'zh-TW': '關閉搜尋 (Esc)' },
  'toolbar.search.locatedInSheet': {
    en: 'In sheet "{sheet}" → {title}',
    'zh-TW': '目前定位於畫布「{sheet}」→ {title}',
  },
} as const satisfies Record<string, BilingualEntry>;
