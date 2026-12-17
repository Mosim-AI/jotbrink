import type { BilingualEntry } from '../core';

export const inspectorMessages = {
  // ── Inspector Panel ──
  'inspector.tab.topic': { en: 'Topic & Style', 'zh-TW': '節點格式與屬性' },
  'inspector.tab.sheet': { en: 'Canvas', 'zh-TW': '畫布設定' },
  'inspector.closeTitle': { en: 'Close Inspector', 'zh-TW': '關閉檢查器' },
  'inspector.order.dragHint': {
    en: 'Drag header to reorder panel sections',
    'zh-TW': '拖曳標題列即可調整區塊順序',
  },
  'inspector.order.resetTitle': {
    en: 'Reset section order to default',
    'zh-TW': '恢復此分頁區塊預設順序',
  },
  'inspector.order.resetDone': {
    en: 'Restored default Inspector section order',
    'zh-TW': '已恢復右側檢視器預設區塊順序',
  },
  'inspector.toast.imageAttached': {
    en: '🖼️ Compressed and attached image to topic',
    'zh-TW': '🖼️ 已自動壓縮並附加圖片至節點',
  },
  'inspector.toast.customThumbFailed': {
    en: 'Failed to load custom thumbnail',
    'zh-TW': '自訂縮圖讀取失敗',
  },

  'inspector.batch.title': {
    en: '✨ Batch Editing: {count} Selected',
    'zh-TW': '✨ 批次編輯中：已選 {count} 個節點',
  },
  'inspector.batch.clear': { en: 'Clear', 'zh-TW': '取消多選' },
  'inspector.batch.hint': {
    en: 'Styles (shape, fill, text, bold/italic), markers, tasks, and labels below apply to all selected topics.',
    'zh-TW': '下方所有樣式（形狀／填色／字色／粗斜體）、標記、任務與標籤都會一次套用至全部所選節點。',
  },

  'inspector.selected.floating': {
    en: 'Selected Floating Topic (Draggable)',
    'zh-TW': '已選取自由主題（可拖曳移動）',
  },
  'inspector.selected.topic': { en: 'Selected Topic', 'zh-TW': '已選取節點' },
  'inspector.empty.noSelection': {
    en: 'Click a topic on the canvas to inspect or edit its properties.',
    'zh-TW': '請點擊畫布上的節點以檢視或編輯屬性。',
  },
  'inspector.select.subtree': { en: 'Subtree', 'zh-TW': '選整棵樹' },
  'inspector.select.subtreeTitle': {
    en: 'Select this topic and all descendants for batch editing',
    'zh-TW': '一次選取此節點與底下所有子孫節點進行批次編輯',
  },
  'inspector.select.siblings': { en: 'Siblings', 'zh-TW': '選同層' },
  'inspector.select.siblingsTitle': {
    en: 'Select all sibling topics at the same level',
    'zh-TW': '一次選取與此節點同一層的所有兄弟節點',
  },
  'inspector.select.detach': { en: 'Detach', 'zh-TW': '脫離自由' },
  'inspector.select.detachTitle': {
    en: 'Detach this topic and its subtree into a movable floating topic (Alt+D)',
    'zh-TW': '將此節點與其子樹脫離原父節點，轉成可自由移動的自由主題 (Alt+D)',
  },

  'inspector.section.annotations': { en: 'Annotations & Focus', 'zh-TW': '視覺標註與聚焦' },
  'inspector.annotation.removeBoundary': { en: 'Remove Boundary', 'zh-TW': '移除外框' },
  'inspector.annotation.addBoundary': { en: 'Boundary', 'zh-TW': '外框分組' },
  'inspector.annotation.addSummary': { en: 'Add Summary', 'zh-TW': '新增概要' },
  'inspector.annotation.relationship': { en: 'Relation (Ctrl+L)', 'zh-TW': '關聯線 (Ctrl+L)' },
  'inspector.annotation.relationshipTitle': {
    en: 'Draw a relationship line and click a target topic to connect (Ctrl+L / Alt+L)',
    'zh-TW': '快速拉出關聯線並點擊目標節點立即連結（快捷鍵 Ctrl+L / Alt+L）',
  },
  'inspector.annotation.exitFocus': { en: 'Exit Focus', 'zh-TW': '退出聚焦' },
  'inspector.annotation.focusBranch': { en: 'Focus Branch', 'zh-TW': '聚焦分支' },

  'inspector.logic.flipBranch': {
    en: 'Flip Branch Side (Alt+F)',
    'zh-TW': '獨立翻轉此分支方向 (Alt+F)',
  },
  'inspector.logic.flipBranchTitle': {
    en: 'Flip only this selected branch (or its main/floating root) to the opposite side without affecting others (Alt+F)',
    'zh-TW': '僅獨立切換此選中分支（或其所屬主幹／自由主題）的邏輯圖方向，不影響其他分支（Alt+F）',
  },
  'inspector.logic.currentLeft': { en: 'Now: ← Left', 'zh-TW': '目前：← 朝左' },
  'inspector.logic.currentRight': { en: 'Now: Right →', 'zh-TW': '目前：朝右 →' },

  'inspector.callout.label': { en: 'Callout Bubble', 'zh-TW': '標註氣泡（Callout）' },
  'inspector.callout.placeholder': {
    en: 'Short callout note (clear to remove)…',
    'zh-TW': '輸入簡短氣泡提醒（留空即移除）…',
  },

  'inspector.task.title': { en: 'Task Progress', 'zh-TW': '任務進度' },
  'inspector.task.rollup': {
    en: 'Subtasks {done}/{total} ({percent}%)',
    'zh-TW': '子任務彙總 {done}/{total} ({percent}%)',
  },

  'inspector.markers.title': { en: 'Priority & Symbol Markers', 'zh-TW': '優先級與圖示標記' },

  'inspector.labels.title': { en: 'Labels', 'zh-TW': '標籤（Labels）' },
  'inspector.labels.dblClickHint': { en: 'Dbl-click to rename', 'zh-TW': '雙擊可改名' },
  'inspector.labels.placeholder': {
    en: 'Type label and press Enter…',
    'zh-TW': '輸入標籤後按 Enter…',
  },
  'inspector.labels.pillTitle': {
    en: 'Double-click or click pencil to rename (syncs across workbook by default)',
    'zh-TW': '雙擊或點鉛筆可更名（預設全檔同步更新）',
  },
  'inspector.labels.editTitle': {
    en: 'Edit or rename #{label} across workbook',
    'zh-TW': '編輯或全檔更名 #{label}',
  },
  'inspector.labels.removeTitle': {
    en: 'Remove #{label} from this topic',
    'zh-TW': '從此節點移除 #{label}',
  },
  'inspector.labels.editing': { en: 'Rename #{label}', 'zh-TW': '修改 #{label}' },
  'inspector.labels.scopeAll': { en: 'All ({count})', 'zh-TW': '全檔 ({count})' },
  'inspector.labels.scopeSingle': { en: 'This topic', 'zh-TW': '僅此節點' },
  'inspector.labels.confirmRename': { en: 'Confirm rename', 'zh-TW': '確認更名' },
  'inspector.labels.mergeWarning': {
    en: '⚠ #{label} already exists — confirming will merge & deduplicate across workbook',
    'zh-TW': '⚠ #{label} 已存在，確認後將全檔合併去重',
  },
  'inspector.labels.syncHint': {
    en: 'Updates {count} topic(s) across workbook (Ctrl+Z to undo)',
    'zh-TW': '將同步更新全檔 {count} 個節點（可 Ctrl+Z 復原）',
  },
  'inspector.labels.singleHint': {
    en: 'Updates only the selected topic without affecting others',
    'zh-TW': '僅更新目前選中節點，不影響其他節點',
  },
  'inspector.labels.existingQuickPick': {
    en: 'Existing workbook labels (click to apply)',
    'zh-TW': '本檔已有標籤（點選快速套用）',
  },

  'inspector.note.title': { en: 'Notes (Markdown)', 'zh-TW': '備註（支援 Markdown）' },
  'inspector.note.openSplit': { en: 'Open in Split', 'zh-TW': '開在 Split 分頁' },
  'inspector.note.openSplitTitle': {
    en: 'Open this note in a side split pane for spacious editing and live Markdown preview',
    'zh-TW': '將此備註獨立拉出至右側 Split 分頁，享寬敞編輯與 Markdown 即時預覽',
  },
  'inspector.note.placeholder': {
    en: 'Write detailed notes or key takeaways for this topic…',
    'zh-TW': '為此主題撰寫詳細補充說明或重點摘要…',
  },

  'inspector.style.title': { en: 'Topic Style', 'zh-TW': '節點樣式' },
  'inspector.style.batchReset': { en: 'Reset All', 'zh-TW': '批次重設' },
  'inspector.style.shape.rounded': { en: 'Round', 'zh-TW': '圓角' },
  'inspector.style.shape.pill': { en: 'Pill', 'zh-TW': '膠囊' },
  'inspector.style.shape.rect': { en: 'Box', 'zh-TW': '方框' },
  'inspector.style.shape.underline': { en: 'Line', 'zh-TW': '底線' },
  'inspector.style.bold': { en: 'Bold', 'zh-TW': '粗體' },
  'inspector.style.italic': { en: 'Italic', 'zh-TW': '斜體' },
  'inspector.style.fillColor': { en: 'Fill Color', 'zh-TW': '填色背景' },
  'inspector.style.textColor': { en: 'Text Color', 'zh-TW': '文字色彩' },

  'inspector.image.title': { en: 'Local Image', 'zh-TW': '本機圖片附件' },
  'inspector.image.titleBatch': {
    en: 'Local Images ({count} selected)',
    'zh-TW': '本機圖片附件（批次 {count} 張）',
  },
  'inspector.image.batchRemove': { en: 'Remove All', 'zh-TW': '批次移除' },
  'inspector.image.zoomTitle': { en: 'Click to open in lightbox', 'zh-TW': '點擊放大燈箱檢視' },
  'inspector.image.zoomBadge': { en: 'Zoom', 'zh-TW': '燈箱放大' },
  'inspector.image.widthSingle': { en: 'Card display width', 'zh-TW': '卡片顯示寬度' },
  'inspector.image.widthBatch': {
    en: 'Batch width ({count} images)',
    'zh-TW': '批次調整 {count} 張顯示寬度',
  },
  'inspector.image.replace': { en: 'Replace Local Image', 'zh-TW': '更換本機圖片' },
  'inspector.image.upload': { en: 'Upload Local Image', 'zh-TW': '上傳本機圖片至節點' },
  'inspector.image.pastePrefix': { en: 'Canvas ', 'zh-TW': '畫布 ' },
  'inspector.image.pasteChild': { en: ' adds image child · ', 'zh-TW': ' 新增圖片子節點 · ' },
  'inspector.image.pasteAttach': { en: ' attaches directly', 'zh-TW': ' 直接附掛' },

  'inspector.link.title': { en: 'Topic Link Override', 'zh-TW': '此節點連結覆寫' },
  'inspector.link.titleBatch': { en: 'Batch Link Override ({count})', 'zh-TW': '批次連結覆寫（{count} 個）' },
  'inspector.link.mixed': { en: 'Mixed values — choose to batch apply', 'zh-TW': '多值混合 — 選擇後批次套用' },
  'inspector.link.inherit': { en: 'Inherit file / global setting', 'zh-TW': '跟隨檔案／全局設定' },
  'inspector.link.nodeOnly': { en: 'This topic: {mode}', 'zh-TW': '僅此節點：{mode}' },
  'inspector.link.batchAll': { en: 'Apply to selected: {mode}', 'zh-TW': '批次套用：{mode}' },
  'inspector.link.tweetWidth': { en: 'Tweet Card Width (X Embed)', 'zh-TW': '推文卡片寬度（X Embed）' },
  'inspector.link.tweetWidthBatch': { en: 'Tweet Card Width ({count} tweets)', 'zh-TW': '推文卡片寬度（{count} 則推文）' },
  'inspector.link.tweetWidth.sm': { en: 'Compact', 'zh-TW': '精巧' },
  'inspector.link.tweetWidth.md': { en: 'Standard', 'zh-TW': '標準' },
  'inspector.link.tweetWidth.lg': { en: 'Wide', 'zh-TW': '寬版' },
  'inspector.link.refresh': { en: 'Refetch', 'zh-TW': '重新抓取' },
  'inspector.link.refreshBatch': { en: 'Refetch Selected ({count})', 'zh-TW': '批次重新抓取（{count} 個）' },
  'inspector.link.replaceThumb': { en: 'Replace Thumb', 'zh-TW': '替換縮圖' },
  'inspector.link.detach': { en: 'Detach Link (Keep Text)', 'zh-TW': '解除連結（保留文字）' },

  'inspector.sheet.structure': { en: 'Canvas Structure', 'zh-TW': '目前畫布結構' },
  'inspector.sheet.logicRight': { en: 'Logic (Right →)', 'zh-TW': '邏輯圖（向右 →）' },
  'inspector.sheet.logicLeft': { en: 'Logic (← Left)', 'zh-TW': '邏輯圖（← 向左）' },
  'inspector.sheet.logicLineStyle': { en: 'Logic Line Style', 'zh-TW': '邏輯圖連線風格' },
  'inspector.sheet.logicLineElbow': {
    en: 'Rounded Elbow (Default)',
    'zh-TW': '經典圓角折線（預設）',
  },
  'inspector.sheet.logicLineCurve': { en: 'Smooth Curve', 'zh-TW': '單向柔順曲線' },
  'inspector.sheet.linkMode': { en: 'File Link Display Mode', 'zh-TW': '本檔連結顯示模式' },
  'inspector.sheet.linkModeInherit': { en: 'Follow Global Setting', 'zh-TW': '跟隨全局設定' },
  'inspector.sheet.linkGlobalRule': { en: 'Global rule: {summary}', 'zh-TW': '全局規則：{summary}' },
  'inspector.sheet.handDrawn': { en: 'Hand-Drawn Sketch', 'zh-TW': '手繪草圖風格' },
  'inspector.sheet.handDrawnOn': { en: '✏️ Enabled', 'zh-TW': '✏️ 已開啟' },
  'inspector.sheet.handDrawnOff': { en: 'Standard', 'zh-TW': '標準線條' },
  'inspector.sheet.handDrawnDesc': {
    en: 'Apply organic hand-drawn sketch strokes to branches and cards (exported in SVG / PNG).',
    'zh-TW': '為分支連線與卡片邊框套用有機手繪微抖筆觸（同步支援 SVG / PNG 匯出）。',
  },
  'inspector.sheet.themes': { en: 'Color Theme', 'zh-TW': '色彩主題' },
  'inspector.sheet.customPalette': { en: 'Custom Palette', 'zh-TW': '自訂色票' },
  'inspector.sheet.editCustomTheme': { en: 'Edit custom theme', 'zh-TW': '編輯此自訂主題' },
  'inspector.sheet.newThemeFromPalette': {
    en: 'New Theme from Palette',
    'zh-TW': '貼上色票產生新主題',
  },

  // ── Left Sidebar (Outline, Layers, Tags) ──
  'sidebar.tab.outline': { en: 'Outline', 'zh-TW': '綱要' },
  'sidebar.tab.outlineTitle': {
    en: 'Hierarchical mind map outline & search filters',
    'zh-TW': '心智圖階層綱要與搜尋篩選',
  },
  'sidebar.tab.layers': { en: 'Layers', 'zh-TW': '圖層' },
  'sidebar.tab.layersTitle': {
    en: 'Canvas ink layers (visibility, lock, order, rename, edit)',
    'zh-TW': '畫布塗鴉圖層管理（顯隱、鎖定、順序、改名、編輯）',
  },
  'sidebar.tab.tags': { en: 'Tags', 'zh-TW': '標籤' },
  'sidebar.tab.tagsTitle': {
    en: 'Workbook labels (filter, workbook-wide rename, merge & delete)',
    'zh-TW': '全檔標籤管理（篩選、全檔同步更名、合併與移除）',
  },
  'sidebar.closeTitle': { en: 'Collapse left sidebar (Alt+O)', 'zh-TW': '收合左側導覽面板 (Alt+O)' },
  'sidebar.resizeTitle': {
    en: 'Drag horizontally to resize sidebar',
    'zh-TW': '左右拖曳調整綱要側邊欄寬度',
  },

  'sidebar.filter.link': { en: 'Links', 'zh-TW': '連結' },
  'sidebar.filter.video': { en: 'Videos', 'zh-TW': '影片' },
  'sidebar.filter.task': { en: 'Tasks', 'zh-TW': '任務' },
  'sidebar.filter.todo': { en: 'Open', 'zh-TW': '未完成' },
  'sidebar.filter.note': { en: 'Notes', 'zh-TW': '備註' },

  'sidebar.outline.expandBranch': { en: 'Expand branch', 'zh-TW': '展開分支' },
  'sidebar.outline.collapseBranch': { en: 'Collapse branch', 'zh-TW': '收合分支' },
  'sidebar.outline.cycleTaskTitle': { en: 'Click to cycle task status', 'zh-TW': '點擊切換任務狀態' },
  'sidebar.outline.topicCount': { en: '{count} topics on sheet', 'zh-TW': '本畫布共 {count} 個主題' },
  'sidebar.outline.expandAllTitle': { en: 'Expand all (Alt+Shift+E)', 'zh-TW': '全部展開 (Alt+Shift+E)' },
  'sidebar.outline.collapseAllTitle': {
    en: 'Collapse all (Alt+Shift+C)',
    'zh-TW': '全部收合 (Alt+Shift+C)',
  },
  'sidebar.outline.searchPlaceholder': {
    en: 'Filter outline or search sheets…',
    'zh-TW': '篩選綱要或跨畫布搜尋…',
  },
  'sidebar.outline.prevMatch': { en: 'Previous match (Shift+Enter)', 'zh-TW': '上一筆 (Shift+Enter)' },
  'sidebar.outline.nextMatch': { en: 'Next match (Enter)', 'zh-TW': '下一筆 (Enter)' },
  'sidebar.outline.clearFilter': { en: 'Clear filter (Esc)', 'zh-TW': '清除篩選 (Esc)' },
  'sidebar.outline.toggleFilters': {
    en: 'Toggle condition & tag filters',
    'zh-TW': '展開條件與標籤篩選',
  },
  'sidebar.outline.floatingHeader': {
    en: 'Floating Topics ({count})',
    'zh-TW': '自由主題 ({count})',
  },
  'sidebar.outline.otherSheetMatches': {
    en: 'Other Sheets ({count})',
    'zh-TW': '其他畫布符合項目 ({count})',
  },
  'sidebar.outline.noMatches': { en: 'No matching topics found', 'zh-TW': '找不到符合條件的節點' },
  'sidebar.outline.addChild': { en: 'Add Subtopic', 'zh-TW': '新增子節點' },

  'sidebar.layers.headerCount': { en: 'Ink Layers ({count})', 'zh-TW': '塗鴉圖層 ({count})' },
  'sidebar.layers.newBtn': { en: 'New Layer', 'zh-TW': '新增圖層' },
  'sidebar.layers.newBtnTitle': {
    en: 'Enter Ink Mode to draw a new layer (Ctrl+Shift+D)',
    'zh-TW': '開啟塗鴉模式繪製新圖層 (Ctrl+Shift+D)',
  },
  'sidebar.layers.clearAllTitle': {
    en: 'Clear all ink layers on this sheet (Ctrl+Z to undo)',
    'zh-TW': '清空本畫布所有塗鴉圖層（可 Ctrl+Z 復原）',
  },
  'sidebar.layers.emptyTitle': { en: 'No Ink Layers Yet', 'zh-TW': '尚無塗鴉圖層' },
  'sidebar.layers.emptyDesc1': { en: 'Press ', 'zh-TW': '按 ' },
  'sidebar.layers.emptyDesc2': { en: ' to draw, then press ', 'zh-TW': ' 開始塗鴉，畫完按 ' },
  'sidebar.layers.emptyDesc3': {
    en: ' to pack strokes into an independent movable, rotatable, lockable layer.',
    'zh-TW': ' 即自動打包成可獨立移動、旋轉、顯隱與鎖定的圖層。',
  },
  'sidebar.layers.startDrawing': { en: 'Start Drawing', 'zh-TW': '開始塗鴉' },
  'sidebar.layers.itemTitle': {
    en: 'Click to locate on canvas · Double-click to rename',
    'zh-TW': '點擊定位畫布 · 雙擊重新命名',
  },
  'sidebar.layers.strokeCount': { en: '{count} strokes', 'zh-TW': '{count} 筆' },
  'sidebar.layers.showTitle': { en: 'Show layer', 'zh-TW': '顯示此圖層' },
  'sidebar.layers.hideTitle': { en: 'Hide layer', 'zh-TW': '隱藏此圖層' },
  'sidebar.layers.unlockTitle': { en: 'Unlock layer', 'zh-TW': '解除鎖定' },
  'sidebar.layers.lockTitle': {
    en: 'Lock layer (clicks pass through to topics below)',
    'zh-TW': '鎖定圖層（點擊將穿透至下方節點）',
  },
  'sidebar.layers.moveUpTitle': {
    en: 'Move layer up (bring forward)',
    'zh-TW': '上移一層（顯示於更上方）',
  },
  'sidebar.layers.moveDownTitle': { en: 'Move layer down', 'zh-TW': '下移一層' },
  'sidebar.layers.renameTitle': { en: 'Rename layer', 'zh-TW': '重新命名圖層' },
  'sidebar.layers.editLockedTitle': { en: 'Unlock layer first to edit', 'zh-TW': '請先解鎖後再補畫' },
  'sidebar.layers.editTitle': {
    en: 'Enter Ink Mode to draw on or erase this layer',
    'zh-TW': '進入塗鴉模式補畫或擦除此圖層',
  },
  'sidebar.layers.duplicateTitle': { en: 'Duplicate layer', 'zh-TW': '複製圖層' },
  'sidebar.layers.deleteTitle': {
    en: 'Delete layer (Ctrl+Z to undo)',
    'zh-TW': '刪除圖層（可 Ctrl+Z 復原）',
  },
  'sidebar.layers.aiOrganize': { en: 'AI Organize New File', 'zh-TW': '交給 AI 整理新檔' },
  'sidebar.layers.footerTip': { en: 'Click locate · Dbl-click rename', 'zh-TW': '點擊定位 · 雙擊改名' },
  'sidebar.layers.groupReady': { en: 'Group-ready', 'zh-TW': '支援群組預留' },

  'sidebar.tags.searchPlaceholder': { en: 'Search labels…', 'zh-TW': '搜尋標籤名稱…' },
  'sidebar.tags.totalCount': {
    en: '{count} labels in workbook',
    'zh-TW': '全檔共 {count} 種標籤',
  },
  'sidebar.tags.filteringBadge': { en: 'Filter #{tag}', 'zh-TW': '篩選中 #{tag}' },
  'sidebar.tags.emptyTitle': { en: 'No Labels Yet', 'zh-TW': '尚無任何標籤' },
  'sidebar.tags.emptyDesc1': {
    en: 'Add labels to topics in the Inspector to filter, rename across the whole workbook (e.g. fix ',
    'zh-TW': '在右側檢查器替節點加上標籤後，即可在此統一篩選、全檔同步更名（如將拼錯的 ',
  },
  'sidebar.tags.emptyDesc2': { en: ' to ', 'zh-TW': ' 一次修正為 ' },
  'sidebar.tags.emptyDesc3': { en: '), or merge duplicates.', 'zh-TW': '）或合併去重。' },
  'sidebar.tags.noMatches': {
    en: 'No labels matching "{query}"',
    'zh-TW': '找不到包含「{query}」的標籤',
  },
  'sidebar.tags.confirmRenameTitle': {
    en: 'Confirm workbook-wide rename',
    'zh-TW': '確認全檔同步更名',
  },
  'sidebar.tags.cancelTitle': { en: 'Cancel (Esc)', 'zh-TW': '取消 (Esc)' },
  'sidebar.tags.mergeWarning': {
    en: '⚠ #{label} exists — confirming will merge & deduplicate ({count} topics affected)',
    'zh-TW': '⚠ #{label} 已存在，確認後將自動合併去重（影響 {count} 個節點）',
  },
  'sidebar.tags.renameHint': {
    en: 'Updates {count} topic(s) across workbook (Ctrl+Z to undo)',
    'zh-TW': '將同步更新全檔 {count} 個節點（可 Ctrl+Z 復原）',
  },
  'sidebar.tags.filterBtnTitle': {
    en: 'Click to filter & jump ({total} in workbook, {sheet} on this sheet)',
    'zh-TW': '點擊篩選並跳轉（全檔 {total} 個節點，本畫布 {sheet} 個）',
  },
  'sidebar.tags.renameBtnTitle': {
    en: 'Rename or merge #{label} across workbook ({count} topics)',
    'zh-TW': '全檔同步更名或合併 #{label}（影響 {count} 個節點）',
  },
  'sidebar.tags.deleteBtnTitle': {
    en: 'Remove #{label} from {count} topic(s) across workbook (Ctrl+Z to undo)',
    'zh-TW': '從全檔 {count} 個節點移除 #{label}（可 Ctrl+Z 復原）',
  },
  'sidebar.tags.footerLeft': { en: 'Workbook rename · Merge', 'zh-TW': '全檔同步更名 · 合併去重' },
  'sidebar.tags.footerRight': { en: 'Ctrl+Z to undo', 'zh-TW': 'Ctrl+Z 可復原' },

  // ── File Drawer ──
  'sidebar.files.title': { en: 'My Mind Maps', 'zh-TW': '我的心智圖檔案' },
  'sidebar.files.dragOrderHint': {
    en: 'Drag cards to customize file order',
    'zh-TW': '拖曳卡片即可手動排序檔案',
  },
  'sidebar.files.manualOrderActive': {
    en: 'Manual order active',
    'zh-TW': '已套用手動排序',
  },
  'sidebar.files.resetOrder': {
    en: 'Sort by recent',
    'zh-TW': '恢復依最近更新',
  },
  'sidebar.files.newBlank': { en: 'New Blank', 'zh-TW': '新增空白檔' },
  'sidebar.files.importBtn': { en: 'Import File', 'zh-TW': '匯入 .xmind/MD' },
  'sidebar.files.importTitle': {
    en: 'Import .xmind, .opml, Markdown, or JSON file',
    'zh-TW': '匯入 .xmind、.opml、Markdown 或 JSON 檔案',
  },
  'sidebar.files.exportBtn': { en: 'Export', 'zh-TW': '匯出檔案' },
  'sidebar.files.historyBtn': { en: 'Version History', 'zh-TW': '版本歷史' },
  'sidebar.files.fromTemplates': {
    en: 'Create from Templates (6 Curated)',
    'zh-TW': '從開箱範本庫建立（6 款精選範本）',
  },
  'sidebar.files.importFailed': { en: 'Failed to import file', 'zh-TW': '匯入檔案失敗' },
  'sidebar.files.topicCount': { en: '{count} topics', 'zh-TW': '{count} 節點' },
  'sidebar.files.linkInherit': { en: 'Links: Global default', 'zh-TW': '連結：跟隨全局' },
  'sidebar.files.linkCustom': { en: 'File: {mode}', 'zh-TW': '本檔：{mode}' },
  'sidebar.files.duplicateTitle': { en: 'Duplicate file', 'zh-TW': '複製檔案' },
  'sidebar.files.deleteTitle': { en: 'Delete file', 'zh-TW': '刪除檔案' },
  'sidebar.files.deleteConfirm': { en: 'Delete "{name}"?', 'zh-TW': '確定要刪除「{name}」嗎？' },
  'sidebar.files.diskProtected': { en: 'Local Disk Sync Active', 'zh-TW': '磁碟雙寫保護中' },
  'sidebar.files.browserCache': { en: 'Browser Storage Only', 'zh-TW': '瀏覽器快取儲存' },
  'sidebar.files.synced': { en: 'Synced', 'zh-TW': '已同步' },

  // ── Outliner View ──
  'outliner.addItem': { en: 'Add Item', 'zh-TW': '新增項目' },
  'outliner.subtitle': {
    en: 'Live two-way sync with Mind Map / Tree Chart / Tree Table · Tab Indent · Shift+Tab Outdent · Enter New Sibling',
    'zh-TW': '大綱視圖與心智圖／樹狀圖／樹狀表格即時雙向同步 · Tab 縮排 · Shift+Tab 反縮排 · Enter 新增同級',
  },
  'outliner.videoBadge': { en: 'Video', 'zh-TW': '影片' },
  'outliner.addChildTitle': { en: 'Add subtopic', 'zh-TW': '新增子項目' },

  // ── Tree Table View ──
  'treetable.toast.clipboardImageFailed': {
    en: 'Failed to read clipboard image',
    'zh-TW': '剪貼簿圖片讀取失敗',
  },
  'treetable.openLinkTitle': { en: 'Open {url}', 'zh-TW': '開啟 {url}' },
  'treetable.loadingThumb': { en: 'Loading preview…', 'zh-TW': '擷取縮圖…' },
  'treetable.videoBadge': { en: 'Video', 'zh-TW': '影片' },
  'treetable.linkMode.inherit': { en: 'Inherit ({mode})', 'zh-TW': '跟隨檔案 ({mode})' },
  'treetable.linkMode.single': { en: 'Node: {mode}', 'zh-TW': '單獨：{mode}' },
  'treetable.refreshLinkTitle': { en: 'Refetch title & thumbnail', 'zh-TW': '重新抓取標題與縮圖' },
  'treetable.openLightboxTitle': { en: 'Click to view full image', 'zh-TW': '點擊開啟大圖燈箱檢視' },
  'treetable.collapsedBadge': { en: '+{count} hidden', 'zh-TW': '+{count} 已收合' },
  'treetable.collapseBtn': { en: '− Collapse', 'zh-TW': '− 收合' },
  'treetable.addChildTitle': { en: 'Add child column (Tab)', 'zh-TW': '新增子層欄位 (Tab)' },
  'treetable.addChildShort': { en: 'Child', 'zh-TW': '子項目' },
  'treetable.headerSummary': {
    en: 'Tree Table ({rows} rows × {depth} levels) · Tab Add Child · Enter New Sibling · Ctrl+V Paste Image/Link',
    'zh-TW': '樹狀表格（{rows} 列 × {depth} 層）· 按 Tab 往右增層 · 按 Enter 新增同級列 · Ctrl+V 貼上圖片／連結',
  },
  'treetable.floatingPill': {
    en: '📌 {count} Floating Topic(s) ↓',
    'zh-TW': '📌 含 {count} 個獨立自由主題 ↓',
  },
  'treetable.addMainRow': { en: 'Add Row', 'zh-TW': '新增主列' },
  'treetable.levelHeader': { en: 'Level {level}', 'zh-TW': '第 {level} 層' },
  'treetable.emptyPrefix': {
    en: 'No branch topics yet. Click "Add Row" above or press ',
    'zh-TW': '目前尚無分支主題，點擊右上角「新增主列」或按 ',
  },
  'treetable.emptySuffix': { en: ' to get started.', 'zh-TW': ' 開始建立' },
  'treetable.floatingSectionHeader': {
    en: 'Floating Topics ({count}) — Live synced with Mind Map & Tree Chart',
    'zh-TW': '獨立自由主題（{count}）— 與心智圖／樹狀圖即時同步',
  },
  'treetable.addSubRow': { en: 'Add Subrow', 'zh-TW': '新增子列' },
  'treetable.reattachTitle': {
    en: 'Re-attach this floating topic and its subtree under the central topic',
    'zh-TW': '將此自由主題（連同其子樹）重新掛回中心主題下方',
  },
  'treetable.reattachBtn': { en: 'Re-attach', 'zh-TW': '掛回主樹' },

  // ── Split Panes (NoteSplitPane & WorkspacePane) ──
  'split.note.visualPlaceholder': {
    en: 'Write notes naturally like in Notion or Word — use the toolbar above for headings, checklists, lists, or tables (saved as standard Markdown)…',
    'zh-TW': '直接在此像 Notion / Word 一樣直觀輸入筆記，點上方工具列即可套用標題、待辦方塊、清單或表格（底層自動存為標準 Markdown）…',
  },
  'split.note.noSelection': {
    en: 'Select a topic on the canvas to view or edit its note.',
    'zh-TW': '請在畫布上點選節點以檢視或編輯備註。',
  },
  'split.note.headerTitle': { en: '{title} — Notes', 'zh-TW': '{title} — 獨立筆記' },
  'split.note.pinned': { en: 'Pinned', 'zh-TW': '已釘選' },
  'split.note.following': { en: 'Following', 'zh-TW': '跟隨節點' },
  'split.note.unpinTitle': {
    en: 'Unpin (follow the currently selected topic)',
    'zh-TW': '取消釘選（改回自動跟隨目前選取的節點）',
  },
  'split.note.pinTitle': {
    en: 'Pin this topic note (stays visible while switching topics or files on the left)',
    'zh-TW': '釘選此節點備註（在左側切換其他節點或檔案時固定顯示此篇筆記）',
  },
  'split.note.mode.visual': { en: 'Visual', 'zh-TW': '直觀編輯' },
  'split.note.mode.visualTitle': {
    en: 'WYSIWYG editor (edit directly without memorizing Markdown syntax)',
    'zh-TW': '所見即所得編輯（免記 Markdown 語法，點下去就能直接改）',
  },
  'split.note.mode.split': { en: 'Split', 'zh-TW': '對照' },
  'split.note.mode.splitTitle': {
    en: 'Live synced visual editor (top) + raw Markdown source (bottom)',
    'zh-TW': '上方直觀編輯 ＋ 下方純 Markdown 原始碼雙向即時同步',
  },
  'split.note.mode.markdown': { en: 'Markdown', 'zh-TW': 'MD 原始碼' },
  'split.note.mode.markdownTitle': { en: 'Raw Markdown text editor', 'zh-TW': '純 Markdown 文字編輯器' },
  'split.note.closeTitle': { en: 'Close split notes pane', 'zh-TW': '關閉右側筆記 Split 分頁' },

  'split.note.toolbar.h1': { en: 'Heading 1', 'zh-TW': '大標題 H1' },
  'split.note.toolbar.h2': { en: 'Heading 2', 'zh-TW': '小節標題 H2' },
  'split.note.toolbar.h3': { en: 'Heading 3', 'zh-TW': '次標題 H3' },
  'split.note.toolbar.bold': { en: 'Bold (Ctrl+B)', 'zh-TW': '粗體 (Ctrl+B)' },
  'split.note.toolbar.italic': { en: 'Italic (Ctrl+I)', 'zh-TW': '斜體 (Ctrl+I)' },
  'split.note.toolbar.strike': { en: 'Strikethrough', 'zh-TW': '刪除線' },
  'split.note.toolbar.code': { en: 'Inline Code', 'zh-TW': '行內程式碼' },
  'split.note.toolbar.bulletList': { en: 'Bullet List', 'zh-TW': '圓點清單' },
  'split.note.toolbar.orderedList': { en: 'Numbered List', 'zh-TW': '編號清單' },
  'split.note.toolbar.taskList': { en: 'Task Checklist', 'zh-TW': '可勾選待辦清單' },
  'split.note.toolbar.blockquote': { en: 'Blockquote', 'zh-TW': '引用區塊' },
  'split.note.toolbar.codeBlock': { en: 'Code Block', 'zh-TW': '程式碼區塊' },
  'split.note.toolbar.table': { en: 'Insert 3×3 Table', 'zh-TW': '插入 3×3 表格' },
  'split.note.toolbar.link': { en: 'Insert or Remove Link', 'zh-TW': '插入或移除超連結' },
  'split.note.toolbar.hr': { en: 'Horizontal Rule', 'zh-TW': '分隔線' },
  'split.note.toolbar.undo': { en: 'Undo note edit', 'zh-TW': '復原筆記編輯' },
  'split.note.toolbar.redo': { en: 'Redo note edit', 'zh-TW': '重做筆記編輯' },

  'split.note.linkPlaceholder': {
    en: 'https://example.com (leave empty to remove)',
    'zh-TW': 'https://example.com（留空則移除連結）',
  },
  'split.note.rawPlaceholder': {
    en: 'Raw Markdown mode…\n\n## Key Takeaways\n- [ ] Action item\n- Supports **bold**, `code`, > quotes, and tables',
    'zh-TW': '純 Markdown 編輯模式…\n\n## 重點整理\n- [ ] 待辦項目\n- 支援 **粗體**、`程式碼`、> 引用與表格',
  },
  'split.note.splitVisualHeader': {
    en: 'Visual Editor (type & check tasks directly — syncs live with Markdown below)',
    'zh-TW': '直觀視覺編輯（直接打字、勾選待辦，即時同步下方 Markdown）',
  },
  'split.note.splitMarkdownHeader': {
    en: 'Standard Markdown Source (two-way sync — paste AI-generated Markdown directly)',
    'zh-TW': '標準 Markdown 原始碼（雙向同步，支援直接貼上 AI 生成的 MD）',
  },
  'split.note.splitMarkdownPlaceholder': {
    en: 'Paste or tweak raw Markdown here — the visual editor above updates live…',
    'zh-TW': '在此貼上或微調 Markdown 原始碼，上方視覺編輯器會同步更新…',
  },
  'split.note.footerTip': {
    en: 'WYSIWYG editor · Stored as standard Markdown (100% compatible with AI Agents & exports)',
    'zh-TW': '所見即所得編輯 · 底層自動存為標準 Markdown（與 AI Agent／匯出 100% 相容）',
  },
  'split.note.stats': { en: '{chars} chars · {lines} lines', 'zh-TW': '{chars} 字 · {lines} 行' },

  'split.workspace.emptyTitle': {
    en: 'No Second Workbook Selected',
    'zh-TW': '尚未選擇第二份並排檔案',
  },
  'split.workspace.emptyDesc': {
    en: 'Only 1 workbook exists right now. Create a second file to view side-by-side, or switch to Dual View / Notes Split.',
    'zh-TW': '目前磁碟中只有 1 份檔案，您可以直接建立新檔案在此並排檢視，或改用「同檔雙視角／MD 備註」。',
  },
  'split.workspace.defaultNewName': { en: 'Split Mind Map', 'zh-TW': '並排心智圖' },
  'split.workspace.createSecond': { en: 'Create Second File', 'zh-TW': '建立第二份檔案' },
  'split.workspace.closeSplit': { en: 'Close Split', 'zh-TW': '關閉並排' },
  'split.workspace.leftActive': { en: 'Left · Active', 'zh-TW': '左側面板 · 焦點中' },
  'split.workspace.leftInactive': { en: 'Left (Click to Focus)', 'zh-TW': '左側面板（點擊切換焦點）' },
  'split.workspace.rightActive': { en: 'Right · Active', 'zh-TW': '右側面板 · 焦點中' },
  'split.workspace.rightInactive': {
    en: 'Right (Click to Focus)',
    'zh-TW': '右側面板（點擊切換焦點）',
  },
  'split.workspace.copyBranchTitle': {
    en: 'Copy the selected branch in the active pane to the opposite workbook',
    'zh-TW': '將目前焦點面板選取的分支直接複製至對側檔案',
  },
  'split.workspace.copyToOther': { en: 'Copy Branch Across', 'zh-TW': '複製分支至對側' },
  'split.workspace.copyToHere': { en: 'Copy Active Here', 'zh-TW': '複製焦點分支至此' },
  'split.workspace.closeSplitViewTitle': { en: 'Close split view', 'zh-TW': '關閉並排檢視' },
  'split.workspace.syncViewTitle': { en: 'Synced View', 'zh-TW': '同步第二視角' },
  'split.workspace.view.logic': { en: 'Logic', 'zh-TW': '邏輯圖' },
  'split.workspace.view.outliner': { en: 'Outline', 'zh-TW': '大綱' },
} as const satisfies Record<string, BilingualEntry>;
