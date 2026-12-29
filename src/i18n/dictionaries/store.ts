import type { BilingualEntry } from '../core';

export const storeMessages = {
  // ── Sync, Merge & Link Fetch ──
  'store.sync.autoMerged': {
    en: '🔄 Auto-merged changes from another window/Agent cleanly (Rev #{rev})',
    'zh-TW': '🔄 已自動無衝突合併他視窗／Agent 變更 (Rev #{rev})',
  },
  'store.sync.agentAdopted': {
    en: '🤖 {source}{detail} (Rev #{rev} · auto-backed up)',
    'zh-TW': '🤖 {source}{detail}（Rev #{rev} · 已自動備份）',
  },
  'store.sync.mergedPeer': {
    en: '🔄 Cleanly merged live edits from another window (Rev #{rev})',
    'zh-TW': '🔄 已無衝突合併其他視窗的即時修改 (Rev #{rev})',
  },
  'store.sync.syncedSource': {
    en: '🔄 Synced updates from "{source}" (Rev #{rev})',
    'zh-TW': '🔄 已同步來自「{source}」的更新 (Rev #{rev})',
  },
  'store.sync.payloadTooLarge': {
    en: 'Too large to save to disk. Export the draft as JSON before reducing embedded images and retrying.',
    'zh-TW': '檔案過大，未寫入磁碟。請先匯出本機 JSON 備份，再縮減內嵌圖片後重試。',
  },
  'store.sync.conflictPreserved': {
    en: '⚠️ Sync conflict detected: both your local draft and disk version are preserved. Open the toolbar save status to recover.',
    'zh-TW': '⚠️ 偵測到同步衝突：已同時保留本機稿與磁碟新版，請由工具列儲存狀態選擇另存或匯出。',
  },
  'store.sync.deletedOnDiskPreserved': {
    en: '⚠️ This file was deleted on disk. Local draft is preserved for export or saving as a new file.',
    'zh-TW': '⚠️ 磁碟上的檔案已刪除，已保留本機稿供匯出或另存新檔（不會復活原檔）。',
  },
  'store.sync.adoptedDiskVersion': {
    en: 'Switched to the latest disk version',
    'zh-TW': '已切換採用磁碟最新版本',
  },
  'store.link.fetchFailed': {
    en: 'Unable to fetch link metadata',
    'zh-TW': '無法抓取連結資訊',
  },

  // ── Version History & Snapshots ──
  'store.history.unchanged': {
    en: 'Current content matches the latest snapshot — no duplicate backup needed',
    'zh-TW': '目前內容與最新快照相同，無需重複備份',
  },
  'store.history.created': {
    en: 'Created restore point "{label}"',
    'zh-TW': '已建立還原點「{label}」',
  },
  'store.history.createdLocal': {
    en: 'Created browser-only restore point "{label}" (not saved to disk)',
    'zh-TW': '已建立僅限瀏覽器的還原點「{label}」（未寫入磁碟）',
  },
  'store.history.createFailed': {
    en: 'Failed to create version snapshot. Please check the local server status.',
    'zh-TW': '建立版本快照失敗，請檢查本機服務狀態',
  },
  'store.history.createFailedDetail': {
    en: 'Failed to save snapshot to disk: {reason}',
    'zh-TW': '寫入磁碟快照失敗：{reason}',
  },
  'store.history.createUnconfirmed': {
    en: 'Snapshot result is unconfirmed. Check version history before retrying.',
    'zh-TW': '快照結果尚未確認，請先檢查版本歷史再重試。',
  },
  'store.history.payloadTooLarge': {
    en: 'Snapshot failed: workbook exceeds the {limitMb}MB disk backup limit. Not saved to disk.',
    'zh-TW': '建立快照失敗：活頁簿超過 {limitMb}MB 磁碟備份上限，未寫入磁碟。',
  },
  'store.history.preRestoreLabel': {
    en: 'Safety backup before restoring "{label}"',
    'zh-TW': '還原至「{label}」前的安全備份',
  },
  'store.history.restored': {
    en: 'Restored to "{label}" (previous state auto-backed up)',
    'zh-TW': '已還原至「{label}」（還原前狀態已自動備份）',
  },
  'store.history.restoreSafetyFailed': {
    en: 'Restore cancelled: the current state could not be safely backed up. No changes were made.',
    'zh-TW': '已取消還原：無法確認現狀安全備份，畫布未作變更。',
  },
  'store.history.restoreSaveFailed': {
    en: 'Restore could not be saved. The safety snapshot is preserved; retry saving or export the content.',
    'zh-TW': '還原內容尚未儲存。安全快照已保留，請重試儲存或匯出內容。',
  },
  'store.history.savedAsNew': {
    en: 'Saved snapshot as new workbook "{name}"',
    'zh-TW': '已將快照另存為新檔案「{name}」',
  },
  'store.history.savedAsNewDiskOnly': {
    en: 'Saved "{name}" to disk (browser cache write failed)',
    'zh-TW': '已將快照另存至磁碟「{name}」（瀏覽器本機快取寫入失敗）',
  },
  'store.history.savedAsNewLocalOnly': {
    en: 'Saved "{name}" to browser only — NOT saved to disk yet',
    'zh-TW': '「{name}」僅儲存於瀏覽器本機，尚未寫入磁碟',
  },
  'store.history.savedAsNewUnconfirmed': {
    en: 'Save result for "{name}" is unconfirmed. Retry to reconcile without duplicates or export JSON.',
    'zh-TW': '另存新檔「{name}」結果尚未確認，請重試對帳（防重複建立）或匯出 JSON。',
  },
  'store.history.savedAsNewFailed': {
    en: 'Failed to save "{name}" to both disk and browser. Source snapshot is preserved; retry or export JSON.',
    'zh-TW': '另存新檔「{name}」失敗（磁碟與瀏覽器皆未寫入）。來源快照已保留，請重試或匯出 JSON。',
  },
  'store.workbook.createdDiskOnly': {
    en: 'Created "{name}" on disk (browser cache unavailable)',
    'zh-TW': '已於磁碟建立「{name}」（瀏覽器快取寫入失敗）',
  },
  'store.workbook.createdLocalOnly': {
    en: 'Created "{name}" in browser only — NOT saved to disk yet',
    'zh-TW': '「{name}」僅建立於瀏覽器本機，尚未寫入磁碟',
  },
  'store.workbook.createdUnconfirmed': {
    en: 'Creation of "{name}" is unconfirmed. Retry or check files before creating another.',
    'zh-TW': '建立「{name}」結果尚未確認，請先重試對帳或檢查檔案。',
  },
  'store.workbook.createFailed': {
    en: 'Failed to save new workbook "{name}" to both disk and browser.',
    'zh-TW': '建立「{name}」失敗：磁碟與瀏覽器本機皆未寫入。',
  },

  // ── Workbook & Tabs ──
  'store.workbook.created': { en: 'Created workbook "{name}"', 'zh-TW': '已建立新檔案「{name}」' },
  'store.workbook.createdFromTemplate': {
    en: 'Created "{name}" from template',
    'zh-TW': '已從範本建立「{name}」',
  },
  'store.workbook.keepOneTab': {
    en: 'At least one open workbook tab must remain',
    'zh-TW': '至少需保留一個開啟中的檔案分頁',
  },
  'store.workbook.splitCopyNeedTwo': {
    en: 'Open two different workbooks side by side before copying a branch across panes',
    'zh-TW': '請先在兩側並排開啟兩份不同檔案，再跨面板複製分支',
  },
  'store.workbook.splitCopied': {
    en: 'Copied branch "{topic}" to "{target}"',
    'zh-TW': '已將「{topic}」分支複製至對側檔案「{target}」',
  },
  'store.workbook.duplicated': { en: 'Duplicated as "{name}"', 'zh-TW': '已複製為「{name}」' },
  'store.workbook.deleteUnconfirmed': {
    en: 'Deletion could not be confirmed safely. Check the file before retrying.',
    'zh-TW': '無法確認檔案已安全刪除，請先檢查內容再重試。',
  },
  'store.workbook.deleted': { en: 'Workbook deleted', 'zh-TW': '已刪除檔案' },
  'store.workbook.imported': { en: 'Imported "{name}"', 'zh-TW': '已匯入「{name}」' },
  'store.workbook.aiCreatedAndOpened': {
    en: '✨ Created & opened "{name}" (original workbook & ink layers preserved)',
    'zh-TW': '✨ 已建立並開啟新心智圖「{name}」（原檔案與塗鴉完整保留）',
  },
  'store.workbook.externalCreatedOpened': {
    en: '🤖 {source} created new workbook "{name}" and opened a tab',
    'zh-TW': '🤖 {source} 已建立全新檔案「{name}」並為您開啟新分頁',
  },
  'store.workbook.externalCreated': {
    en: '🤖 {source} created new workbook "{name}" (open it from File Explorer)',
    'zh-TW': '🤖 {source} 已建立新檔案「{name}」（可由檔案總管開啟）',
  },

  // ── Sheets & View Modes ──
  'store.sheet.added': { en: 'Added sheet "{title}"', 'zh-TW': '已新增畫布「{title}」' },
  'store.sheet.duplicated': { en: 'Duplicated sheet "{title}"', 'zh-TW': '已複製畫布「{title}」' },
  'store.sheet.keepOne': { en: 'At least one sheet must remain', 'zh-TW': '至少需保留一張畫布' },
  'store.sheet.deleted': { en: 'Sheet deleted', 'zh-TW': '已刪除畫布' },
  'store.drillDown.entered': { en: 'Focused on branch "{title}"', 'zh-TW': '已聚焦分支「{title}」' },
  'store.drillDown.exited': { en: 'Returned to full mind map', 'zh-TW': '已返回完整心智圖' },
  'store.logic.unifiedRight': {
    en: '⇄ Unified entire chart to Logic Chart (Right)',
    'zh-TW': '⇄ 全圖已統一為「向右邏輯圖」',
  },
  'store.logic.unifiedLeft': {
    en: '⇄ Unified entire chart to Logic Chart (Left)',
    'zh-TW': '⇄ 全圖已統一為「向左邏輯圖」',
  },
  'store.logic.flippedSingleLeft': {
    en: '⇄ Flipped branch to "← Left"',
    'zh-TW': '⇄ 已將此分支翻轉為「← 向左」',
  },
  'store.logic.flippedSingleRight': {
    en: '⇄ Flipped branch to "Right →"',
    'zh-TW': '⇄ 已將此分支翻轉為「向右 →」',
  },
  'store.logic.flippedMulti': {
    en: '⇄ Flipped {count} selected branches independently',
    'zh-TW': '⇄ 已將 {count} 條選中分支獨立翻轉左右方向',
  },
  'store.logic.lineCurve': {
    en: 'Logic chart connectors set to Smooth Curve',
    'zh-TW': '邏輯圖連線已切換為「柔順曲線」',
  },
  'store.logic.lineOrthogonal': {
    en: 'Logic chart connectors set to Rounded Orthogonal',
    'zh-TW': '邏輯圖連線已切換為「經典圓角折線」',
  },
  'store.handDrawn.on': { en: '✏️ Hand-drawn sketch style enabled', 'zh-TW': '✏️ 已開啟手繪草圖風格' },
  'store.handDrawn.off': { en: 'Switched back to crisp standard lines', 'zh-TW': '已切回標準俐落線條' },

  // ── Selection, Batch Ops, Collapse, Floating & Labels ──
  'store.select.subtree': { en: 'Selected entire subtree ({count} topics)', 'zh-TW': '已選取整棵子樹共 {count} 個節點' },
  'store.select.siblings': { en: 'Selected {count} sibling topics', 'zh-TW': '已選取同層共 {count} 個節點' },
  'store.select.all': { en: 'Selected all {count} topics on sheet', 'zh-TW': '已全選本畫布共 {count} 個節點' },
  'store.batch.styleApplied': { en: 'Applied style to {count} topics', 'zh-TW': '已批次套用樣式至 {count} 個節點' },
  'store.batch.styleReset': { en: 'Reset style on {count} topics', 'zh-TW': '已批次重設 {count} 個節點樣式' },
  'store.batch.taskUpdated': {
    en: 'Updated task status on {count} topics',
    'zh-TW': '已批次更新 {count} 個節點任務狀態',
  },
  'store.batch.labelAdded': {
    en: 'Added tag #{label} to {count} topics',
    'zh-TW': '已為 {count} 個節點加上標籤 #{label}',
  },
  'store.batch.preDeleteLabel': {
    en: 'Auto-backup before deleting {count} topics',
    'zh-TW': '批次刪除 {count} 個節點前自動備份',
  },
  'store.batch.deleted': {
    en: 'Deleted {count} topics (Ctrl+Z to undo)',
    'zh-TW': '已批次刪除 {count} 個節點（可按 Ctrl+Z 復原）',
  },
  'store.topic.preDeleteSubtreeLabel': {
    en: 'Backup before deleting "{title}" ({count} topics)',
    'zh-TW': '刪除「{title}」等 {count} 個節點前備份',
  },
  'store.collapse.expandedCount': {
    en: 'Expanded all {count} collapsed branches',
    'zh-TW': '已展開全部 {count} 個收合分支',
  },
  'store.collapse.allAlreadyExpanded': { en: 'All branches are already expanded', 'zh-TW': '所有分支皆已展開' },
  'store.collapse.collapsedCount': {
    en: 'Collapsed all {count} branches',
    'zh-TW': '已收合全部 {count} 個分支',
  },
  'store.collapse.allAlreadyCollapsed': { en: 'All branches are already collapsed', 'zh-TW': '所有分支皆已收合' },
  'store.collapse.expandedToLevel': {
    en: 'Showing branches up to level {level}',
    'zh-TW': '已切換顯示至第 {level} 層分支',
  },
  'store.move.groupMoved': { en: 'Moved {count} topics together', 'zh-TW': '已整體搬移 {count} 個節點' },
  'store.move.groupDetached': {
    en: 'Detached {count} topics as floating topics (relative positions preserved)',
    'zh-TW': '已整體脫離 {count} 個節點為自由主題（保留相對位置）',
  },
  'store.move.groupSelectedMoved': {
    en: 'Moved {count} selected topics together',
    'zh-TW': '已整體移動 {count} 個選中節點',
  },
  'store.floating.cannotDetachRoot': {
    en: 'The central topic cannot be detached as a floating topic',
    'zh-TW': '中心主題無法脫離為自由主題',
  },
  'store.floating.detached': {
    en: 'Detached as floating topic (drag freely, or drop onto another topic to reattach)',
    'zh-TW': '已脫離為自由主題（可任意拖曳位置，拖回其他節點可重新接上）',
  },
  'store.layout.resetFreeOffsets': {
    en: 'Reset {count} custom branch positions to auto-layout',
    'zh-TW': '已重置 {count} 條主分支自由位置並自動對齊',
  },
  'store.layout.alreadyAligned': {
    en: 'All main branches are already auto-aligned',
    'zh-TW': '所有主分支皆已自動對齊',
  },
  'store.label.renamedSingle': {
    en: 'Renamed #{oldLabel} to #{newLabel} on this topic',
    'zh-TW': '已將此節點的 #{oldLabel} 改為 #{newLabel}',
  },
  'store.label.mergedWorkbook': {
    en: 'Merged #{oldLabel} into #{newLabel} ({count} topics updated, Ctrl+Z to undo)',
    'zh-TW': '已將 #{oldLabel} 合併至 #{newLabel}（同步更新 {count} 個節點，可 Ctrl+Z 復原）',
  },
  'store.label.renamedWorkbook': {
    en: 'Renamed #{oldLabel} to #{newLabel} across {count} topics (Ctrl+Z to undo)',
    'zh-TW': '已將全檔 {count} 個節點的 #{oldLabel} 改為 #{newLabel}（可 Ctrl+Z 復原）',
  },
  'store.label.deletedWorkbook': {
    en: 'Removed #{label} from {count} topics across workbook (Ctrl+Z to undo)',
    'zh-TW': '已從全檔 {count} 個節點移除 #{label}（可 Ctrl+Z 復原）',
  },

  // ── Images, Annotations, Ink & Clipboard ──
  'store.image.pasted': {
    en: '🖼️ Pasted image "{name}" (click to open lightbox)',
    'zh-TW': '🖼️ 已貼上圖片「{name}」（點擊可放大燈箱）',
  },
  'store.image.batchResized': {
    en: 'Resized {count} images to {width}px',
    'zh-TW': '已批次調整 {count} 張圖片寬度為 {width}px',
  },
  'store.image.batchRemoved': {
    en: 'Removed {count} image attachments',
    'zh-TW': '已批次移除 {count} 張圖片附件',
  },
  'store.boundary.removed': { en: 'Removed boundary', 'zh-TW': '已移除外框' },
  'store.boundary.added': { en: 'Added boundary group', 'zh-TW': '已新增外框分組' },
  'store.summary.noChildren': {
    en: 'This topic has no subtopics to summarize',
    'zh-TW': '此節點沒有子主題可供建立概要',
  },
  'store.summary.added': { en: 'Added brace summary', 'zh-TW': '已新增花括號概要' },
  'store.relationship.pickTarget': {
    en: 'Point to a target topic and click to link (Esc or right-click to cancel)',
    'zh-TW': '請移動滑鼠指向目標節點並點擊建立關聯線（按 Esc 或右鍵取消）',
  },
  'store.relationship.created': {
    en: 'Relationship created (drag midpoint handle to bend, drag endpoints to reconnect)',
    'zh-TW': '已建立關聯線（拖曳中央圓點可調弧度，拖曳端點可改接節點）',
  },
  'store.relationship.resetCurve': { en: 'Reset relationship curve to default', 'zh-TW': '已重置關聯線預設曲線' },
  'store.relationship.removed': { en: 'Removed relationship line', 'zh-TW': '已移除關聯線' },

  'store.ink.clearedAll': {
    en: 'Cleared {count} ink stroke(s) (Ctrl+Z to undo)',
    'zh-TW': '已清空 {count} 筆塗鴉（可按 Ctrl+Z 復原）',
  },
  'store.ink.layerShown': { en: 'Ink layer shown', 'zh-TW': '已顯示塗鴉圖層' },
  'store.ink.layerHidden': { en: 'Ink layer hidden', 'zh-TW': '已隱藏塗鴉圖層' },
  'store.ink.layerLocked': {
    en: '🔒 Ink layer locked (clicks pass through to canvas)',
    'zh-TW': '🔒 已鎖定塗鴉圖層（畫布點擊將穿透）',
  },
  'store.ink.layerUnlocked': { en: '🔓 Ink layer unlocked', 'zh-TW': '🔓 已解鎖塗鴉圖層' },
  'store.ink.layerMovedUp': { en: 'Moved ink layer up', 'zh-TW': '已將圖層上移一層' },
  'store.ink.layerMovedDown': { en: 'Moved ink layer down', 'zh-TW': '已將圖層下移一層' },
  'store.ink.layerDuplicated': { en: 'Duplicated ink layer', 'zh-TW': '已複製塗鴉圖層' },
  'store.ink.layerDeleted': {
    en: 'Deleted ink layer (Ctrl+Z to undo)',
    'zh-TW': '已刪除塗鴉圖層（可按 Ctrl+Z 復原）',
  },

  'store.canvas.cleared': {
    en: 'Cleared {count} topic(s) from canvas (Ctrl+Z to undo)',
    'zh-TW': '已清空畫布（移除 {count} 個節點，可按 Ctrl+Z 復原）',
  },
  'store.canvas.preClearLabel': {
    en: 'Before clearing canvas ({count} topics)',
    'zh-TW': '清空畫布前自動備份（{count} 個節點）',
  },
  'store.clipboard.copiedSubtree': { en: 'Copied subtree "{title}"', 'zh-TW': '已複製子樹「{title}」' },
  'store.clipboard.cutBranch': { en: 'Cut branch', 'zh-TW': '已剪下分支' },
  'store.clipboard.pastedSubtree': { en: 'Pasted subtree branch', 'zh-TW': '已貼上子樹分支' },
  'store.clipboard.pastedAsRoot': {
    en: 'Pasted subtree as new central topic',
    'zh-TW': '已將子樹貼上為新主節點',
  },
  'store.clipboard.replacedRootSubtree': {
    en: 'Replaced central topic with pasted subtree (Ctrl+Z to undo)',
    'zh-TW': '已將複製的子樹覆蓋為主節點（可按 Ctrl+Z 復原）',
  },
  'store.clipboard.pastedOutline': {
    en: 'Pasted {count} branch(es) from text outline',
    'zh-TW': '已從文字大綱貼上 {count} 個分支',
  },
  'store.clipboard.pastedOutlineAsRoot': {
    en: 'Created central topic from pasted outline ({count} topics)',
    'zh-TW': '已從貼上內容建立主節點（共 {count} 個節點）',
  },
  'store.clipboard.replacedRootOutline': {
    en: 'Replaced central topic with pasted outline ({count} topics)',
    'zh-TW': '已將大綱覆蓋為主節點（共 {count} 個節點）',
  },
  'store.link.pastedSingle': {
    en: 'Link pasted — fetching title & thumbnail…',
    'zh-TW': '已貼上連結，正在擷取標題與縮圖…',
  },
  'store.link.pastedBatch': {
    en: 'Pasted {count} links — fetching metadata in background…',
    'zh-TW': '已批次貼上 {count} 筆連結，背景擷取中…',
  },
  'store.link.noneToRefresh': {
    en: 'No linked topics on this sheet to refresh',
    'zh-TW': '目前畫布中沒有連結節點可刷新',
  },
  'store.link.refreshingBatch': {
    en: '🔄 Refreshing metadata & thumbnails for {count} links…',
    'zh-TW': '🔄 正在批次重新抓取 {count} 筆連結資訊與縮圖…',
  },
  'store.link.thumbnailUpdated': { en: 'Updated custom link thumbnail', 'zh-TW': '已更新此連結的自訂縮圖' },

  // ── MCP Bridge Sync ──
  'mcp.activity.writingBranches': { en: 'Writing branches…', 'zh-TW': '寫入分支中…' },
  'mcp.activity.addingLinks': { en: 'Adding links…', 'zh-TW': '新增連結中…' },
  'mcp.activity.creatingSheet': { en: 'Creating sheet…', 'zh-TW': '建立畫布中…' },
  'mcp.activity.creatingWorkbook': { en: 'Creating workbook…', 'zh-TW': '建立新檔中…' },
  'mcp.activity.writing': { en: 'Writing…', 'zh-TW': '寫入中…' },
  'mcp.source.otherWindow': { en: 'Other Window', 'zh-TW': '其他視窗' },
  'mcp.source.sameDeviceTab': { en: 'Local Tab', 'zh-TW': '同機分頁' },
  'mcp.preWriteSnapshot': {
    en: 'Auto-backup before MCP "{source}" write',
    'zh-TW': 'MCP「{source}」寫入前自動備份',
  },
  'mcp.toast.appendedBranches': {
    en: '🤖 {source} wrote new branches (auto-backup created)',
    'zh-TW': '🤖 {source} 已寫入新分支（已自動建立版本備份）',
  },
  'mcp.toast.addedLinks': {
    en: '🤖 {source} added {count} smart link(s)',
    'zh-TW': '🤖 {source} 已新增 {count} 筆智慧連結',
  },
  'mcp.toast.updatedTopic': { en: '🤖 {source} updated topic content', 'zh-TW': '🤖 {source} 已更新節點內容' },
  'mcp.toast.switchedView': { en: '🤖 {source} switched view mode', 'zh-TW': '🤖 {source} 已切換檢視模式' },
  'mcp.toast.createdSheet': {
    en: '🤖 {source} created new sheet "{title}"',
    'zh-TW': '🤖 {source} 已建立新畫布「{title}」',
  },
  'mcp.toast.appliedTheme': {
    en: '🎨 {source} applied a new custom palette theme',
    'zh-TW': '🎨 {source} 已套用新自訂色票主題',
  },
} as const satisfies Record<string, BilingualEntry>;
