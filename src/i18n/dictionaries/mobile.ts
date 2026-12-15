import type { BilingualEntry } from '../core';

export const mobileMessages = {
  // ── Mobile Top Bar & Thumb Bar ──
  'mobile.topBar.filesAria': { en: 'Files', 'zh-TW': '檔案清單' },
  'mobile.topBar.offlineCached': { en: 'Offline cached', 'zh-TW': '離線快取中' },
  'mobile.topBar.topicCount': { en: '{count} topics', 'zh-TW': '{count} 個主題' },
  'mobile.topBar.outliner': { en: 'Outline', 'zh-TW': '大綱' },
  'mobile.topBar.canvas': { en: 'Canvas', 'zh-TW': '畫布' },
  'mobile.topBar.pwaInstallToast': {
    en: '✅ Installing Jotbrink to your home screen!',
    'zh-TW': '✅ 正在將 Jotbrink 安裝至主畫面！',
  },
  'mobile.topBar.installAria': { en: 'Install Jotbrink App', 'zh-TW': '安裝 Jotbrink App' },
  'mobile.topBar.installTitle': { en: 'Install to home screen (PWA)', 'zh-TW': '安裝至手機主畫面 (PWA)' },
  'mobile.topBar.agentAria': { en: 'AI Assistant', 'zh-TW': 'AI 助手' },
  'mobile.topBar.collabAria': { en: 'Collaborate & Share', 'zh-TW': '協作與分享' },
  'mobile.thumb.photoFailedToast': {
    en: 'Failed to process photo. Please try again.',
    'zh-TW': '照片處理失敗，請再試一次',
  },
  'mobile.thumb.addChild': { en: '+Child', 'zh-TW': '＋子主題' },
  'mobile.thumb.addSibling': { en: '+Sibling', 'zh-TW': '＋同層' },
  'mobile.thumb.link': { en: 'Link', 'zh-TW': '貼連結' },
  'mobile.thumb.photo': { en: 'Photo', 'zh-TW': '拍照貼圖' },
  'mobile.thumb.more': { en: 'More', 'zh-TW': '操作' },

  // ── Mobile Outliner View ──
  'mobile.outliner.expandBranch': { en: 'Expand branch', 'zh-TW': '展開子分支' },
  'mobile.outliner.collapseBranch': { en: 'Collapse branch', 'zh-TW': '收合子分支' },
  'mobile.outliner.cycleTaskAria': { en: 'Cycle task status', 'zh-TW': '切換任務進度' },
  'mobile.outliner.linkFallback': { en: 'Link', 'zh-TW': '連結' },
  'mobile.outliner.noteBadge': { en: 'Note', 'zh-TW': '備註' },
  'mobile.outliner.viewImage': { en: 'Image', 'zh-TW': '檢視圖片' },
  'mobile.outliner.editTitleAria': { en: 'Edit title', 'zh-TW': '編輯標題' },
  'mobile.outliner.openMenuAria': { en: 'Open topic actions', 'zh-TW': '開啟節點操作選單' },
  'mobile.outliner.searchPlaceholder': {
    en: 'Filter topics or #tags on this sheet…',
    'zh-TW': '快速篩選本畫布主題或 #標籤…',
  },
  'mobile.outliner.addSheetAria': { en: 'Add sheet', 'zh-TW': '新增畫布' },
  'mobile.outliner.floatingHeader': {
    en: 'Floating Topics ({count})',
    'zh-TW': '自由主題 ({count})',
  },
  'mobile.outliner.emptySearch': { en: 'No matching topics found', 'zh-TW': '找不到符合條件的主題' },

  // ── Mobile Topic Action Sheet ──
  'mobile.sheet.imageFailedToast': {
    en: 'Failed to process image. Please choose another.',
    'zh-TW': '圖片處理失敗，請重新選擇',
  },
  'mobile.sheet.headerLabel': { en: 'Quick Actions', 'zh-TW': '節點快捷操作' },
  'mobile.sheet.editText': { en: 'Edit Text', 'zh-TW': '編輯文字' },
  'mobile.sheet.addChild': { en: 'Add Child', 'zh-TW': '新增子主題' },
  'mobile.sheet.addSibling': { en: 'Add Sibling', 'zh-TW': '新增同層' },
  'mobile.sheet.photo': { en: 'Photo', 'zh-TW': '拍照／選圖' },
  'mobile.sheet.pasteLink': { en: 'Paste Link', 'zh-TW': '貼上連結' },
  'mobile.sheet.toggleTask': { en: 'Task', 'zh-TW': '切換任務' },
  'mobile.sheet.styleProps': { en: 'Style', 'zh-TW': '樣式屬性' },
  'mobile.sheet.writeNote': { en: 'Note', 'zh-TW': '撰寫備註' },
  'mobile.sheet.tagAddedToast': { en: 'Added tag #{tag}', 'zh-TW': '已加上標籤 #{tag}' },
  'mobile.sheet.tagPlaceholder': { en: 'Quick add #tag…', 'zh-TW': '快速加上 #標籤…' },
  'mobile.sheet.addTagBtn': { en: 'Add', 'zh-TW': '加入' },
  'mobile.sheet.deleteBranch': { en: 'Delete Topic & Subtree', 'zh-TW': '刪除此節點與子分支' },

  // ── Error Boundary ──
  'errorBoundary.unknownError': { en: 'Unknown error', 'zh-TW': '未知錯誤' },
  'errorBoundary.title': { en: 'Unexpected Error', 'zh-TW': '畫面發生預期外錯誤' },
  'errorBoundary.description': {
    en: 'Your mind map data is safely saved in local storage and will not be lost.',
    'zh-TW': '您的心智圖資料已自動儲存在本機資料庫中，不會遺失。',
  },
  'errorBoundary.reloadBtn': { en: 'Reload Jotbrink', 'zh-TW': '重新載入 Jotbrink' },

  // ── App Shell UI ──
  'appUi.autoBackupLabel': { en: 'Scheduled Auto Safety Backup', 'zh-TW': '定時自動安全備份' },
  'appUi.drillDownHint': {
    en: 'Select a branch topic first to focus into it',
    'zh-TW': '請先點選一個分支節點，再聚焦該分支',
  },
  'appUi.offlineBanner': {
    en: '📡 Offline mode — edits are saved to local PWA cache and will sync automatically once reconnected',
    'zh-TW': '📡 目前處於離線模式 — 所有編輯會暫存於本機 PWA 快取，恢復連線後自動同步',
  },
  'appUi.splitDividerTitle': {
    en: 'Drag horizontally to resize split view (double-click to reset 50/50)',
    'zh-TW': '左右拖曳調整並排比例（雙擊重設為 50/50）',
  },
} as const satisfies Record<string, BilingualEntry>;
