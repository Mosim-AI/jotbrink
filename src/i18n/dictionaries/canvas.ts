import type { BilingualEntry } from '../core';

export const canvasMessages = {
  // ── TopicDecorations ──
  'canvas.decor.taskDoneTitle': {
    en: 'Task done (click to cycle status)',
    'zh-TW': '任務已完成（點擊切換狀態）',
  },
  'canvas.decor.taskInProgressTitle': {
    en: 'In progress 50% (click to mark done)',
    'zh-TW': '任務進行中 50%（點擊標記完成）',
  },
  'canvas.decor.taskTodoTitle': {
    en: 'To-do task (click to start)',
    'zh-TW': '待辦任務（點擊開始）',
  },
  'canvas.decor.rollupTitle': {
    en: 'Subtask progress: {done} / {total} completed ({percent}%)',
    'zh-TW': '子任務進度：已完成 {done} / {total}（{percent}%）',
  },

  // ── MindMapCanvas Toasts & Hints ──
  'canvas.toast.clipboardImageFailed': {
    en: 'Failed to read image from clipboard',
    'zh-TW': '剪貼簿圖片讀取失敗',
  },
  'canvas.toast.droppedImageFailed': {
    en: 'Failed to read dropped image',
    'zh-TW': '拖曳圖片讀取失敗',
  },
  'canvas.toast.floatingMovedSnap': {
    en: 'Moved floating topic (snapped to grid)',
    'zh-TW': '已移動自由主題（已吸附網格）',
  },
  'canvas.toast.floatingMoved': { en: 'Moved floating topic', 'zh-TW': '已移動自由主題' },
  'canvas.toast.mainBranchOffset': {
    en: 'Adjusted main branch position (click "Reset Align" at top-left to restore)',
    'zh-TW': '已自由微調主分支位置（可按左上角「重置對齊」恢復）',
  },

  'canvas.dropHint.groupMove': {
    en: '📦 Release to move {count} selected topics together (hold Alt to detach group)',
    'zh-TW': '📦 放開即可整體移動 {count} 個選中節點（保留相對位置，按住 Alt 可整組脫離）',
  },
  'canvas.dropHint.moveFloating': {
    en: '📍 Release to move floating topic (drop onto another topic to reattach)',
    'zh-TW': '📍 放開移動自由主題位置（拖到其他節點上可重新接回）',
  },
  'canvas.dropHint.offsetMain': {
    en: '↔ Release to fine-tune branch position (hold Alt to detach as floating topic)',
    'zh-TW': '↔ 放開自由微調主分支位置（按住 Alt 放開可脫離為自由主題）',
  },
  'canvas.dropHint.detach': {
    en: '✨ Release to detach as floating topic (entire subtree moves together)',
    'zh-TW': '✨ 放開即可脫離為自由主題（整棵子樹一起移動）',
  },
  'canvas.dropHint.moveRoot': {
    en: '↔ Dragging central topic (entire mind map moves together; click "Reset Align" to recenter)',
    'zh-TW': '↔ 移動主節點位置（整棵心智圖同步跟隨，可按左上角「重置對齊」歸位）',
  },
  'canvas.dropHint.reorderBefore': {
    en: '↑ Release to place above "{title}"',
    'zh-TW': '↑ 放開即可排在「{title}」上方',
  },
  'canvas.dropHint.reorderAfter': {
    en: '↓ Release to place below "{title}"',
    'zh-TW': '↓ 放開即可排在「{title}」下方',
  },
  'canvas.dropHint.reparentChild': {
    en: '↳ Release to attach as subtopic of "{title}"',
    'zh-TW': '↳ 放開即可成為「{title}」的子節點',
  },
  'canvas.dropHint.snapGridBadge': { en: '🧲 {size}px Grid Snap', 'zh-TW': '🧲 {size}px 網格吸附' },
  'canvas.dropHint.externalImage': {
    en: 'Drop to add image to mind map (drop on topic to attach, or on canvas to create image topic)',
    'zh-TW': '放開即可將圖片加入心智圖（拖到節點上可附掛、拖到空白處建立圖片節點）',
  },

  // ── MindMapCanvas Ink Toolbar ──
  'canvas.ink.toastNewLayer': {
    en: 'Started a new ink layer — upcoming strokes will form an independent layer',
    'zh-TW': '已開啟新塗鴉圖層，接下來繪製的筆跡將獨立成層',
  },
  'canvas.ink.toastLayerLockedEdit': {
    en: 'This ink layer is locked. Unlock it before editing.',
    'zh-TW': '此塗鴉圖層已鎖定，請先解鎖後再編輯',
  },
  'canvas.ink.toastLayerLockedDelete': {
    en: 'This ink layer is locked. Unlock it before deleting.',
    'zh-TW': '此塗鴉圖層已鎖定，請先解鎖後再刪除',
  },
  'canvas.ink.toolTitlePen': { en: '{label} (Shortcut {key})', 'zh-TW': '{label}（快捷鍵 {key}）' },
  'canvas.ink.toolTitleShape': {
    en: '{label} (Shortcut {key}; hold Shift while drawing to lock angle/aspect)',
    'zh-TW': '{label}（快捷鍵 {key}，繪製時按住 Shift 鎖定正形／角度）',
  },
  'canvas.ink.eraserTitle': {
    en: 'Eraser (Shortcut E, or hold Ctrl while drawing to erase)',
    'zh-TW': '橡皮擦（快捷鍵 E，或繪製時按住 Ctrl 即可臨時擦除）',
  },
  'canvas.ink.ctrlErasing': { en: 'Erasing (Ctrl)', 'zh-TW': 'Ctrl 擦除中' },
  'canvas.ink.eraser': { en: 'Eraser', 'zh-TW': '橡皮擦' },
  'canvas.ink.colorTriggerTitle': {
    en: 'Color Picker (Color, Opacity, Eyedropper, Saved Swatches, RGB/CSS)',
    'zh-TW': '調色盤（顏色、透明度、吸管、記錄顏色、RGB/CSS 色碼）',
  },
  'canvas.ink.widthPresetTitle': {
    en: 'Stroke width: {label} ({width}px)',
    'zh-TW': '線條粗細：{label} ({width}px)',
  },
  'canvas.ink.widthSliderAria': { en: 'Fine-tune stroke width', 'zh-TW': '筆寬微調' },
  'canvas.ink.widthSliderTitle': { en: 'Stroke width: {width}px', 'zh-TW': '線條粗細：{width}px' },
  'canvas.ink.dashedOnTitle': {
    en: 'Dashed stroke active (click for solid)',
    'zh-TW': '目前為虛線模式（點擊切回實線）',
  },
  'canvas.ink.dashedOffTitle': { en: 'Switch to dashed stroke', 'zh-TW': '切換虛線模式' },
  'canvas.ink.dashed': { en: 'Dashed', 'zh-TW': '虛線' },
  'canvas.ink.solid': { en: 'Solid', 'zh-TW': '實線' },
  'canvas.ink.arrowModeTitle': {
    en: 'Cycle arrow style: None → End Arrow → Both Arrows',
    'zh-TW': '點擊切換箭頭模式：無箭頭 → 單向箭頭 → 雙向箭頭',
  },
  'canvas.ink.arrowBoth': { en: 'Both', 'zh-TW': '雙箭頭' },
  'canvas.ink.arrowEnd': { en: 'Arrow', 'zh-TW': '單箭頭' },
  'canvas.ink.arrowNone': { en: 'No Arrow', 'zh-TW': '無箭頭' },
  'canvas.ink.fillOnTitle': {
    en: 'Subtle tint fill active (click for outline only)',
    'zh-TW': '淡透明填底已開啟（點擊改為鏤空線框）',
  },
  'canvas.ink.fillOffTitle': { en: 'Toggle subtle tint fill', 'zh-TW': '切換淡透明填底' },
  'canvas.ink.filled': { en: 'Fill', 'zh-TW': '淡填底' },
  'canvas.ink.outline': { en: 'Outline', 'zh-TW': '鏤空' },
  'canvas.ink.newLayerTitle': {
    en: 'Start a new ink layer immediately (split movable/rotatable layers without exiting)',
    'zh-TW': '直接開新塗鴉圖層（不需退出即可切分下一個可獨立移動／旋轉的圖層）',
  },
  'canvas.ink.newLayer': { en: 'New Layer', 'zh-TW': '新圖層' },
  'canvas.ink.hideAllTitle': {
    en: 'Hide all ink layers (data preserved)',
    'zh-TW': '隱藏所有塗鴉圖層（資料仍會保留）',
  },
  'canvas.ink.showAllTitle': { en: 'Show all ink layers', 'zh-TW': '顯示所有塗鴉圖層' },
  'canvas.ink.layerCount': { en: '{count} layers', 'zh-TW': '{count} 層' },
  'canvas.ink.clearAllTitle': {
    en: 'Clear all ink layers on this sheet (undoable via Ctrl+Z)',
    'zh-TW': '清空目前畫布的所有塗鴉圖層（可 Ctrl+Z 復原）',
  },
  'canvas.ink.exitTitle': {
    en: 'Finish drawing and pack into a movable/rotatable layer (Esc or Ctrl+Shift+D)',
    'zh-TW': '完成繪製並收合為單一可移動／旋轉圖層 (Esc 或 Ctrl+Shift+D)',
  },
  'canvas.ink.shapesGroupTitle': {
    en: 'Shapes: Line (L) / Circle (C) / Rectangle (R)',
    'zh-TW': '幾何形狀：直線 (L)／圓圈 (C)／方格 (R)',
  },
  'canvas.ink.widthPopoverHeader': {
    en: 'Pen Width',
    'zh-TW': '筆畫粗細',
  },
  'canvas.ink.stylePopoverTitle': {
    en: 'Line style, arrows & shape fill',
    'zh-TW': '線型、箭頭與填底樣式',
  },
  'canvas.ink.linePatternHeader': {
    en: 'Stroke Style',
    'zh-TW': '線條樣式',
  },
  'canvas.ink.arrowHeader': {
    en: 'Arrowhead',
    'zh-TW': '箭頭樣式',
  },
  'canvas.ink.shapeFillHeader': {
    en: 'Shape Fill',
    'zh-TW': '形狀填底',
  },
  'canvas.ink.layersPopoverTitle': {
    en: 'Ink layers ({count}) — New layer, visibility & clear',
    'zh-TW': '塗鴉圖層（{count} 層）— 新圖層、顯示切換與清除',
  },
  'canvas.ink.hideAllShort': {
    en: 'Hide Layers',
    'zh-TW': '隱藏圖層',
  },
  'canvas.ink.showAllShort': {
    en: 'Show Layers',
    'zh-TW': '顯示圖層',
  },

  // ── MindMapCanvas Mode Switcher Pill ──
  'canvas.mode.selectTitle': {
    en: 'Left-drag to box-select topics (Right/Middle-drag or Space+Left to pan anytime)',
    'zh-TW': '左鍵拖曳框選多節點（右鍵／中鍵／按住 Space+左鍵隨時平移畫布）',
  },
  'canvas.mode.select': { en: 'Select', 'zh-TW': '框選' },
  'canvas.mode.panTitle': {
    en: 'Left-drag to pan canvas (Shift+Left-drag to box-select anytime)',
    'zh-TW': '左鍵拖曳平移畫布（按住 Shift+左鍵隨時框選多節點）',
  },
  'canvas.mode.pan': { en: 'Pan', 'zh-TW': '移動' },
  'canvas.mode.drawTitle': {
    en: 'PureRef-style Ink Mode (Pen / Line / Circle / Rect, movable & Ctrl free-rotate; Ctrl+Shift+D or Alt+P)',
    'zh-TW':
      'PureRef 風格塗鴉模式（畫筆／直線／圓圈／方格、可移動與 Ctrl 自由旋轉，快捷鍵 Ctrl+Shift+D 或 Alt+P）',
  },
  'canvas.mode.draw': { en: 'Ink', 'zh-TW': '塗鴉' },
  'canvas.mode.hideInkTitle': { en: 'Hide current ink layers', 'zh-TW': '隱藏目前塗鴉圖層' },
  'canvas.mode.showInkTitle': { en: 'Show hidden ink layers', 'zh-TW': '顯示已隱藏的塗鴉圖層' },
  'canvas.mode.aiOrganizeTitle': {
    en: 'Send mind map + hand-drawn ink to AI Agent to organize into a clean new file (originals preserved)',
    'zh-TW': '一鍵將「心智圖＋手繪塗鴉」交給多模態 AI Agent 整理成全新檔案（原檔與塗鴉完整保留）',
  },
  'canvas.mode.aiOrganize': { en: 'AI Organize', 'zh-TW': 'AI 整理新檔' },
  'canvas.mode.snapOnToast': {
    en: '🧲 Grid snap enabled ({size}px)',
    'zh-TW': '🧲 已開啟背景網格吸附（{size}px）',
  },
  'canvas.mode.snapOffToast': {
    en: 'Grid snap disabled (free positioning)',
    'zh-TW': '已關閉網格吸附（完全自由定位）',
  },
  'canvas.mode.snapOnTitle': {
    en: 'Grid snap enabled ({size}px). Click for free positioning.',
    'zh-TW': '背景網格吸附已開啟（{size}px），點擊切換為完全自由定位',
  },
  'canvas.mode.snapOffTitle': {
    en: 'Grid snap disabled. Click to auto-align to dot grid.',
    'zh-TW': '背景網格吸附已關閉，點擊開啟自動對齊背景點格',
  },
  'canvas.mode.snap': { en: 'Snap', 'zh-TW': '吸附網格' },
  'canvas.mode.resetOffsetsActiveTitle': {
    en: 'Clear all level-1 main branch offsets and restore auto alignment',
    'zh-TW': '一鍵清除所有第 1 層主分支的自由偏移並恢復自動對齊',
  },
  'canvas.mode.resetOffsetsIdleTitle': {
    en: 'Main branches are auto-aligned. Drag any main branch to adjust freely, then click here to restore.',
    'zh-TW':
      '目前第 1 層主分支皆已自動對齊；當您拖曳第 1 層主分支到空白處自由微調後，點此可一鍵恢復整齊排版',
  },
  'canvas.mode.resetOffsets': { en: 'Reset Align', 'zh-TW': '重置對齊' },
  'canvas.mode.flipBranchSelectedTitle': {
    en: 'Flip only selected branch(es) left/right (Alt+F)',
    'zh-TW': '僅翻轉目前選中分支（支援多選）的左／右方向（快捷鍵 Alt+F）',
  },
  'canvas.mode.flipBranchIdleTitle': {
    en: 'Select any branch to flip it individually; with root selected, flips entire chart (Alt+F)',
    'zh-TW': '請先點選任一分支即可單獨翻轉左／右；目前選中根節點將翻轉全圖（Alt+F）',
  },
  'canvas.mode.flipBranch': { en: 'Flip Branch', 'zh-TW': '翻轉分支' },
  'canvas.mode.flipAllLogicTitle': {
    en: 'Flip entire Logic Chart direction (All Right ⇄ All Left, Alt+Shift+F)',
    'zh-TW': '全圖一鍵統一翻轉邏輯圖方向（全部朝右 ⇄ 全部朝左，快捷鍵 Alt+Shift+F）',
  },
  'canvas.mode.logicAllLeft': { en: '← All L', 'zh-TW': '← 全左' },
  'canvas.mode.logicAllRight': { en: 'All R →', 'zh-TW': '全右 →' },
  'canvas.mode.logicLineStyleTitle': {
    en: 'Switch Logic Chart connector style: Rounded Elbow ⇄ Smooth Curve',
    'zh-TW': '切換邏輯圖連線風格：經典圓角折線 ⇄ 柔順曲線',
  },
  'canvas.mode.lineCurve': { en: 'Curve', 'zh-TW': '曲線' },
  'canvas.mode.lineElbow': { en: 'Elbow', 'zh-TW': '折線' },

  // ── Multi-Select Batch Action Bar ──
  'canvas.batch.selectedCount': { en: '{count} selected', 'zh-TW': '已選 {count} 個節點' },
  'canvas.batch.fillTitle': { en: 'Batch fill {hex}', 'zh-TW': '批次填色 {hex}' },
  'canvas.batch.setTodo': { en: 'To Do', 'zh-TW': '設待辦' },
  'canvas.batch.setDone': { en: '✓ Done', 'zh-TW': '✓ 已完成' },
  'canvas.batch.tagPlaceholder': { en: 'Tag name…', 'zh-TW': '輸入標籤…' },
  'canvas.batch.addTagConfirm': { en: 'Add', 'zh-TW': '加入' },
  'canvas.batch.addTag': { en: 'Tag', 'zh-TW': '加標籤' },
  'canvas.batch.delete': { en: 'Delete', 'zh-TW': '批次刪除' },
  'canvas.batch.clearTitle': { en: 'Clear selection (Esc)', 'zh-TW': '取消多選 (Esc)' },

  // ── Linking Mode ──
  'canvas.linking.banner': {
    en: 'Relationship Mode (Ctrl+L): Click a target topic to connect',
    'zh-TW': '關聯線模式 (Ctrl+L)：移動滑鼠點擊目標節點立即連結',
  },
  'canvas.linking.cancel': { en: 'Cancel (Esc)', 'zh-TW': '取消 (Esc)' },
  'canvas.relationship.reattachedToast': {
    en: 'Relationship reattached',
    'zh-TW': '已重新連接關聯線',
  },

  // ── TopicNodeView ──
  'canvas.node.videoBadge': { en: 'Video', 'zh-TW': '影片' },
  'canvas.node.openLinkTitle': { en: 'Open link', 'zh-TW': '開啟連結' },
  'canvas.node.noThumbnail': { en: 'No cover thumbnail available', 'zh-TW': '此網頁無封面縮圖' },
  'canvas.node.fetchFailedShort': { en: 'Fetch failed', 'zh-TW': '擷取失敗' },
  'canvas.node.openUrlTitle': { en: 'Open {url}', 'zh-TW': '開啟 {url}' },
  'canvas.node.fetchingLink': {
    en: 'Fetching thumbnail & title…',
    'zh-TW': '擷取縮圖與標題中…',
  },
  'canvas.node.fetchFailedRetry': {
    en: 'Fetch failed (retryable)',
    'zh-TW': '擷取失敗（可重試）',
  },
  'canvas.node.openNewTabTitle': { en: 'Open link in new tab', 'zh-TW': '在新分頁開啟連結' },
  'canvas.node.openLightboxTitle': {
    en: 'Click to open image lightbox',
    'zh-TW': '點擊開啟大圖燈箱檢視',
  },
  'canvas.node.zoomBadge': { en: 'Zoom', 'zh-TW': '放大' },
  'canvas.node.removeCalloutTitle': { en: 'Remove callout bubble', 'zh-TW': '移除標註氣泡' },
  'canvas.node.linkOverrideTitle': {
    en: 'Override link display mode for this topic',
    'zh-TW': '覆寫此節點的連結顯示方式',
  },
  'canvas.node.linkFollowFile': { en: 'File ({mode})', 'zh-TW': '跟隨檔案 ({mode})' },
  'canvas.node.linkCustom': { en: 'Custom: {mode}', 'zh-TW': '單獨：{mode}' },
  'canvas.node.linkFollowFileOption': {
    en: 'Follow File / Global Setting',
    'zh-TW': '跟隨檔案／全局設定',
  },
  'canvas.node.refreshLinkTitle': {
    en: 'Refresh title & thumbnail',
    'zh-TW': '重新抓取網頁標題與縮圖',
  },
  'canvas.node.editTitleTooltip': { en: 'Edit title manually', 'zh-TW': '手動編輯標題' },
  'canvas.node.detachLinkTitle': { en: 'Unlink (keep text)', 'zh-TW': '解除連結（保留文字）' },
  'canvas.node.deleteTopicTitle': { en: 'Delete topic (Delete)', 'zh-TW': '刪除節點 (Delete)' },
  'canvas.empty.title': { en: 'Canvas is empty', 'zh-TW': '畫布目前為空' },
  'canvas.empty.hint': {
    en: 'Press Ctrl+V to paste a topic or outline as the central topic, or double-click / press Enter to start.',
    'zh-TW': '按 Ctrl+V 直接將複製的節點或大綱貼上為主節點，或雙擊畫布／按 Enter 開始。',
  },
  'canvas.empty.createRootBtn': { en: 'Add Central Topic', 'zh-TW': '新增主節點' },
  'canvas.node.expandDescendantsTitle': {
    en: 'Expand {count} subtopic(s)',
    'zh-TW': '展開 {count} 個子主題',
  },
  'canvas.node.collapseBranchTitle': { en: 'Collapse branch', 'zh-TW': '收合分支' },

  // ── InkLayer ──
  'canvas.inkLayer.unlockTitle': {
    en: 'Unlock layer to move, rotate, or edit strokes',
    'zh-TW': '解鎖圖層後即可移動、旋轉或編輯筆跡',
  },
  'canvas.inkLayer.unlock': { en: 'Unlock', 'zh-TW': '解鎖' },
  'canvas.inkLayer.editTitle': {
    en: 'Double-click layer to continue drawing or erasing',
    'zh-TW': '雙擊圖層也可重新進入補畫或擦除',
  },
  'canvas.inkLayer.resetRotationTitle': {
    en: 'Reset rotation (currently {angle})',
    'zh-TW': '重設角度（目前 {angle}）',
  },
  'canvas.inkLayer.lockTitle': {
    en: 'Lock layer (clicks pass through to topics below)',
    'zh-TW': '鎖定圖層（畫布點擊將穿透至下方節點）',
  },
  'canvas.inkLayer.duplicateTitle': { en: 'Duplicate this ink layer', 'zh-TW': '複製此塗鴉圖層' },
  'canvas.inkLayer.deleteTitle': {
    en: 'Delete this ink layer (Delete)',
    'zh-TW': '刪除此塗鴉圖層 (Delete)',
  },
  'canvas.inkLayer.dragRotateHint': {
    en: 'Drag to move · Hold Ctrl to rotate',
    'zh-TW': '拖曳移動 · 按住 Ctrl 旋轉',
  },

  // ── InkColorPopover ──
  'canvas.inkColor.eyedropperUnsupported': {
    en: 'Native EyeDropper is unsupported in this browser. Pick a theme swatch or enter a color code below.',
    'zh-TW': '此瀏覽器不支援原生吸管，可改點下方主題色或輸入色碼',
  },
  'canvas.inkColor.eyedropperTitle': {
    en: 'Eyedropper (sample any color from canvas or screen)',
    'zh-TW': '吸管取色（直接吸取畫布或螢幕任意顏色）',
  },
  'canvas.inkColor.hueAria': { en: 'Hue', 'zh-TW': '色相' },
  'canvas.inkColor.opacityAria': { en: 'Opacity', 'zh-TW': '透明度' },
  'canvas.inkColor.applyCodeTitle': { en: 'Apply color code', 'zh-TW': '套用輸入色碼' },
  'canvas.inkColor.supportedFormats': {
    en: 'Supports Hex / RGB / HSL / CSS',
    'zh-TW': '支援 Hex / RGB / HSL / CSS',
  },
  'canvas.inkColor.savedColorsHeader': {
    en: 'Saved Colors ({count})',
    'zh-TW': '記錄顏色（{count}）',
  },
  'canvas.inkColor.saved': { en: 'Saved', 'zh-TW': '已記錄' },
  'canvas.inkColor.saveCurrent': { en: 'Save Color', 'zh-TW': '記錄目前顏色' },
  'canvas.inkColor.removeSavedTitle': {
    en: 'Remove saved color {hex}',
    'zh-TW': '移除記錄顏色 {hex}',
  },
  'canvas.inkColor.themeSwatchesHeader': { en: 'Sheet Theme Colors', 'zh-TW': '目前畫布主題色' },
  'canvas.inkColor.applyThemeColorTitle': {
    en: 'Use theme color {hex}',
    'zh-TW': '套用主題色 {hex}',
  },

  // ── AnnotationsLayer ──
  'canvas.annotation.editBoundaryTitle': {
    en: 'Double-click to edit boundary title',
    'zh-TW': '雙擊編輯外框名稱',
  },
  'canvas.annotation.boundaryShort': { en: 'Boundary', 'zh-TW': '外框' },
  'canvas.annotation.deleteBoundaryTitle': { en: 'Delete boundary', 'zh-TW': '刪除外框' },
  'canvas.annotation.editSummaryTitle': {
    en: 'Double-click to edit summary text',
    'zh-TW': '雙擊編輯概要文字',
  },
  'canvas.annotation.removeSummaryTitle': { en: 'Remove summary', 'zh-TW': '移除概要' },
  'canvas.annotation.reattachSourceTitle': {
    en: 'Drag start handle to reattach to another topic',
    'zh-TW': '拖曳起點改接至其他節點',
  },
  'canvas.annotation.reattachTargetTitle': {
    en: 'Drag end handle to reattach to another topic',
    'zh-TW': '拖曳終點改接至其他節點',
  },
  'canvas.annotation.midpointHandleTitle': {
    en: 'Curve midpoint handle: drag freely to bend curve (double-click to reset)',
    'zh-TW': 'MindNode 中央弧度控點：任意拖曳彎曲曲線（雙擊重置）',
  },
  'canvas.annotation.relationshipLabelTitle': {
    en: 'Drag to bend curve; double-click to edit label',
    'zh-TW': '拖曳可直接調整弧度；雙擊編輯關聯說明',
  },
  'canvas.annotation.cycleArrowTitle': {
    en: 'Cycle arrow style (Single → / Both ↔ / None)',
    'zh-TW': '切換箭頭樣式（單向 → / 雙向 ↔ / 無箭頭）',
  },
  'canvas.annotation.switchSolidTitle': { en: 'Switch to solid line', 'zh-TW': '切換為實線' },
  'canvas.annotation.switchDashedTitle': { en: 'Switch to dashed line', 'zh-TW': '切換為虛線' },
  'canvas.annotation.dashedShort': { en: 'Dash', 'zh-TW': '虛' },
  'canvas.annotation.solidShort': { en: 'Solid', 'zh-TW': '實' },
  'canvas.annotation.showBorderTitle': { en: 'Show label border', 'zh-TW': '顯示文字外框' },
  'canvas.annotation.hideBorderTitle': { en: 'Hide label border', 'zh-TW': '隱藏文字外框' },
  'canvas.annotation.borderOnShort': { en: 'Box', 'zh-TW': '框' },
  'canvas.annotation.borderOffShort': { en: 'No Box', 'zh-TW': '無框' },
  'canvas.annotation.addLabelShort': { en: '+ Label', 'zh-TW': '+ 文字' },
  'canvas.annotation.labelInputPlaceholder': { en: 'Label…', 'zh-TW': '輸入文字…' },
  'canvas.annotation.resetCurveTitle': {
    en: 'Reset to default smooth curve',
    'zh-TW': '重置為預設流暢弧線',
  },
  'canvas.annotation.deleteRelationshipTitle': {
    en: 'Delete relationship (Delete)',
    'zh-TW': '刪除關聯線 (Delete)',
  },

  // ── TweetEmbedCard ──
  'canvas.tweet.verifiedAria': { en: 'Verified account', 'zh-TW': '已驗證帳號' },
  'canvas.tweet.loading': {
    en: 'Fetching full X post content…',
    'zh-TW': '正在擷取 X 推文完整內容…',
  },
  'canvas.tweet.openOnX': { en: 'Open on X', 'zh-TW': '在 X 開啟' },
  'canvas.tweet.fetchError': {
    en: 'Unable to fetch post right now — click refresh to retry',
    'zh-TW': '暫時無法抓取推文內容，可點此重試',
  },
  'canvas.tweet.follow': { en: 'Follow', 'zh-TW': '追蹤' },
  'canvas.tweet.openOriginal': { en: 'Open original post on X', 'zh-TW': '在 X 開啟原始推文' },
  'canvas.tweet.showLess': { en: 'Show less', 'zh-TW': '收合全文' },
  'canvas.tweet.showMore': { en: 'Show more', 'zh-TW': '顯示更多' },
  'canvas.tweet.mediaAlt': { en: 'Post attachment {index}', 'zh-TW': '推文附圖 {index}' },
  'canvas.tweet.copyLinkTitle': { en: 'Copy post link', 'zh-TW': '複製推文連結' },
  'canvas.tweet.copyLink': { en: 'Copy link', 'zh-TW': '複製連結' },
  'canvas.tweet.viewRepliesOnX': {
    en: 'View {count} replies on X',
    'zh-TW': '在 X 查看 {count} 則回覆',
  },

  // ── PresenceOverlay & Remote Indicators ──
  'canvas.presence.editingShort': { en: 'Editing', 'zh-TW': '編輯中' },
  'canvas.presence.editingBy': { en: '{name} editing…', 'zh-TW': '{name} 編輯中…' },
  'canvas.presence.agentWriting': { en: 'writing…', 'zh-TW': '寫入中…' },

  // ── Minimap ──
  'canvas.minimap.ariaLabel': { en: 'Canvas minimap navigation', 'zh-TW': '畫布小地圖導覽' },
} as const satisfies Record<string, BilingualEntry>;
