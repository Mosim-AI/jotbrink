import type { BilingualEntry } from '../core';

export const agentMessages = {
  // ── Agent Panel Header & Tabs ──
  'agent.header.title': { en: 'AI Agent Assistant', 'zh-TW': 'AI Agent 思維助手' },
  'agent.header.closeTitle': { en: 'Close AI Assistant', 'zh-TW': '關閉 AI 助手' },
  'agent.tabs.run': { en: 'Run & Collab', 'zh-TW': '派工與協作' },
  'agent.tabs.profiles': { en: 'Agents', 'zh-TW': 'Agent 設定' },
  'agent.tabs.mcp': { en: 'MCP Bridge', 'zh-TW': 'MCP 反向接入' },
  'agent.assistantFallback': { en: 'AI Assistant', 'zh-TW': '思維助手' },
  'agent.listSeparator': { en: ', ', 'zh-TW': '、' },
  'agent.newWorkbookDefaultName': { en: '{name} (AI Organized)', 'zh-TW': '{name}（AI 整理版）' },

  // ── Agent Discovery & Status ──
  'agent.discover.noneSummary': {
    en: 'Scanned system PATH and {dirs} common directories; no known CLI agents found yet. You can use MCP Bridge or GUI Handoff directly.',
    'zh-TW': '已掃描系統 PATH 與 {dirs} 個常見目錄，尚未發現主流 CLI；您可直接使用「MCP 反向接入」或「GUI 協作交接」。',
  },
  'agent.discover.noneToast': {
    en: 'No known local CLI detected — try MCP Bridge or GUI Handoff',
    'zh-TW': '未偵測到已知本機 CLI，推薦改用 MCP 反向接入或 GUI 交接',
  },
  'agent.discover.updatedSummary': {
    en: 'Scanned PATH and {dirs} local directories; auto-filled and synced {count} ready CLI(s) ({names}) into your local settings!',
    'zh-TW': '已掃描 PATH 與 {dirs} 個本機目錄，自動填入並同步 {count} 個可用 CLI（{names}）至獨立設定檔！',
  },
  'agent.discover.upToDateSummary': {
    en: 'Scan complete: verified {count} ready local CLI(s) ({names}); all paths are up to date.',
    'zh-TW': '掃描完成：已確認 {count} 個可用本機 CLI（{names}），全部路徑皆為最新狀態。',
  },
  'agent.discover.readyToast': {
    en: 'Verified and synced {count} local CLI(s): {names}',
    'zh-TW': '已自動確認並填入 {count} 個本機 CLI：{names}',
  },
  'agent.discover.failedToast': {
    en: 'Local CLI scan failed. Please verify the local server is running.',
    'zh-TW': '本機 CLI 掃描失敗，請確認本機服務正常運行',
  },

  // ── Agent Run, Test, Help, Handoff ──
  'agent.run.failedHttp': { en: 'Execution failed (HTTP {status})', 'zh-TW': '執行失敗 (HTTP {status})' },
  'agent.run.failedFallback': { en: 'Failed to call Agent', 'zh-TW': '呼叫 Agent 失敗' },
  'agent.run.organizedToast': {
    en: 'Agent "{name}" finished organizing! Click "Create New File" to generate a clean mind map.',
    'zh-TW': 'Agent「{name}」整理完成！可點「建立為全新檔案」一鍵生成新心智圖',
  },
  'agent.run.completedToast': {
    en: 'Agent "{name}" replied — review the preview and insert in one click!',
    'zh-TW': 'Agent「{name}」回應完成，可預覽後一鍵插入！',
  },
  'agent.test.failedHttp': { en: 'Test failed (HTTP {status})', 'zh-TW': '測試失敗 (HTTP {status})' },
  'agent.test.failedFallback': { en: 'Test failed', 'zh-TW': '測試失敗' },
  'agent.test.passed': { en: 'Connection test passed', 'zh-TW': '連線測試通過' },
  'agent.test.passedDuration': {
    en: 'Connection test passed ({duration})',
    'zh-TW': '連線測試通過（{duration}）',
  },
  'agent.test.successToast': { en: '✅ "{name}" test run succeeded!', 'zh-TW': '✅「{name}」試跑成功！' },
  'agent.test.replyPrefix': { en: 'Reply: {preview}', 'zh-TW': '回覆：{preview}' },
  'agent.help.emptyCommand': {
    en: 'Enter a CLI command name or executable path above first',
    'zh-TW': '請先在上方填入指令名稱或執行檔路徑',
  },
  'agent.help.failed': { en: 'Failed to read --help', 'zh-TW': '讀取 --help 失敗' },
  'agent.handoff.copiedOrganizeToast': {
    en: 'Copied "Map Outline + Ink Analysis + Snapshot Path" pack! Paste to your AI, then paste its reply below to create a new file.',
    'zh-TW': '已複製「畫布大綱＋塗鴉解析＋合併截圖路徑」任務包！貼給 AI 後將回覆貼回下方即可一鍵建立新檔案',
  },
  'agent.handoff.copiedToast': {
    en: 'Copied full prompt pack! Paste it into any AI chat window, then paste the reply below.',
    'zh-TW': '已複製完整任務包！貼給豆包 / WorkBuddy / DSH 後再將回覆貼回下方即可',
  },
  'agent.handoff.copyFailedToast': {
    en: 'Failed to copy to clipboard. Please check browser permissions.',
    'zh-TW': '剪貼簿複製失敗，請確認瀏覽器權限',
  },
  'agent.snapshot.preInsert': {
    en: 'Pre-insert backup before AI Agent "{name}"',
    'zh-TW': 'AI Agent「{name}」插入前備份',
  },

  // ── Run Tab UI ──
  'agent.run.targetTopic': { en: 'Target Topic', 'zh-TW': '目前作用節點' },
  'agent.run.selectAgent': { en: 'Select Working Agent', 'zh-TW': '選擇工作 Agent' },
  'agent.run.manageDiscover': { en: 'Manage / Auto-Scan', 'zh-TW': '管理 / 自動掃描' },
  'agent.run.groupReady': {
    en: '🟢 Ready Locally (Direct Run / Handoff)',
    'zh-TW': '🟢 本機已就緒（可直接派工／協作）',
  },
  'agent.run.groupMcp': {
    en: '🔌 Recommended via MCP Bridge (or set CLI path)',
    'zh-TW': '🔌 建議改用「MCP 反向接入」（或手動填 CLI 路徑）',
  },
  'agent.run.groupOther': {
    en: '⚙️ Other Undetected CLIs / APIs Missing Key',
    'zh-TW': '⚙️ 其他未偵測 CLI / 待填 Key API',
  },
  'agent.status.cliReady': { en: 'Ready', 'zh-TW': '本機可用' },
  'agent.status.mcpRecommended': { en: 'Use MCP', 'zh-TW': '推薦 MCP' },
  'agent.status.needsPath': { en: 'Set Path', 'zh-TW': '需設路徑' },

  // ── Contextual Next-Step Guide ──
  'agent.guide.title': { en: 'Next Steps', 'zh-TW': '下一步操作指引' },
  'agent.guide.collapse': { en: 'Hide', 'zh-TW': '收起' },
  'agent.guide.expand': { en: 'Show', 'zh-TW': '展開' },
  'agent.guide.guiStep1': {
    en: '① Select a target topic on canvas and choose a task below',
    'zh-TW': '① 先點選畫布目標節點與下方任務類型',
  },
  'agent.guide.guiStep2': {
    en: '② Click "Copy Pack" and paste it into any AI chat window',
    'zh-TW': '② 按「複製任務包」並貼到豆包／WorkBuddy 視窗執行',
  },
  'agent.guide.guiStep3': {
    en: '③ Paste the AI reply into the preview box below → click the green button to grow branches!',
    'zh-TW': '③ 複製回覆貼入下方預覽框 → 按綠色按鈕一鍵長分支！',
  },
  'agent.guide.httpMissingKey': {
    en: 'API Key and Endpoint ID are not set yet. Enter once to save permanently.',
    'zh-TW': '尚未填入 API Key 與 Endpoint ID，填一次即永久存檔。',
  },
  'agent.guide.goConfigure': { en: 'Configure →', 'zh-TW': '前往設定 →' },
  'agent.guide.httpReady': {
    en: '① Pick a task and add notes → ② Click Run to call the API → ③ Preview and insert into canvas',
    'zh-TW': '① 選任務類型與輸入說明 → ② 按「派工」直接呼叫 API → ③ 預覽後插入畫布',
  },
  'agent.guide.cliMissingPrefix': { en: 'Not detected: ', 'zh-TW': '尚未偵測到 ' },
  'agent.guide.cliMissingMcpHint': {
    en: ' (for desktop apps, do not enter .exe — use MCP Bridge instead).',
    'zh-TW': '（若為桌面版軟體請勿填 .exe，建議改用「MCP 反向接入」）。',
  },
  'agent.guide.cliMissingScanHint': {
    en: ' — run local CLI discovery or set the path manually.',
    'zh-TW': '，可自動掃描本機 CLI 或手動設定路徑。',
  },
  'agent.guide.deepScanBtn': { en: '🔍 Deep Scan & Auto-Fill', 'zh-TW': '🔍 深度掃描並自動填入' },
  'agent.guide.switchMcpBtn': { en: 'Use MCP →', 'zh-TW': '改用 MCP →' },
  'agent.guide.manualSetupBtn': { en: 'Manual Setup →', 'zh-TW': '手動設定 →' },
  'agent.guide.cliReady': {
    en: '① Confirm target topic above → ② Pick a task and click the blue Run button → ③ Preview and click green Insert (Ctrl+Z undoable)',
    'zh-TW': '① 確認上方作用節點 → ② 選任務類型並按藍色派工鍵 → ③ 預覽後點綠色鍵插入（可 Ctrl+Z 復原）',
  },

  // ── Task Presets & Multimodal Snapshot Card ──
  'agent.run.taskType': { en: 'Task Type', 'zh-TW': '任務類型' },
  'agent.snapshot.title': {
    en: 'Canvas + Ink Multimodal Snapshot',
    'zh-TW': '畫布＋塗鴉多模態快照',
  },
  'agent.snapshot.recaptureTitle': {
    en: 'Recapture high-res merged snapshot of canvas and ink',
    'zh-TW': '重新擷取目前畫布與塗鴉合併高解析圖',
  },
  'agent.snapshot.recaptureBtn': { en: 'Refresh', 'zh-TW': '重抓' },
  'agent.snapshot.savePathTitle': {
    en: 'Save merged snapshot to ~/.jotbrink/exports/ and copy file path',
    'zh-TW': '將合併截圖存至 ~/.jotbrink/exports/ 並複製檔案路徑',
  },
  'agent.snapshot.savePathBtn': { en: 'Save Path', 'zh-TW': '存檔路徑' },
  'agent.snapshot.savedToast': {
    en: '📸 Saved and copied snapshot path: {path}',
    'zh-TW': '📸 已存檔並複製截圖路徑：{path}',
  },
  'agent.snapshot.imageAlt': {
    en: 'Merged mind map and ink snapshot',
    'zh-TW': '心智圖與塗鴉合併快照',
  },
  'agent.snapshot.stats': {
    en: '🎨 {layers} visible layer(s) · {strokes} stroke(s) · {topics} topic(s)',
    'zh-TW': '🎨 {layers} 個顯示圖層 · {strokes} 筆塗鴉 · {topics} 個節點',
  },
  'agent.snapshot.includeImage': { en: 'Attach merged snapshot', 'zh-TW': '附帶合併截圖' },
  'agent.snapshot.analysisSummary': {
    en: 'Inspect spatial ink analysis sent to AI (circles/arrows → topics)',
    'zh-TW': '檢視 AI 讀取到的空間塗鴉解析（圈選／箭頭對應節點）',
  },
  'agent.snapshot.savedPrefix': { en: 'Saved: {path}', 'zh-TW': '已存檔：{path}' },

  // ── Prompt Controls & Preview ──
  'agent.run.recentPrompts': {
    en: 'Recent prompts (click to fill):',
    'zh-TW': '最近使用指令（點擊帶入）：',
  },
  'agent.run.thinking': { en: 'Agent thinking…', 'zh-TW': 'Agent 思考中…' },
  'agent.run.dispatchTo': { en: 'Run with {name}', 'zh-TW': '派工給 {name}' },
  'agent.run.copyHandoffTitle': {
    en: 'Copy context-rich prompt pack to paste into any external AI chat window',
    'zh-TW': '複製帶上下文與格式規範的任務包，貼到豆包／WorkBuddy／DSH 視窗執行',
  },
  'agent.run.copyGuiPack': { en: 'Copy Pack for GUI Agent', 'zh-TW': '複製任務包給 GUI Agent' },
  'agent.run.copyPrompt': { en: 'Copy Prompt', 'zh-TW': '複製 Prompt' },
  'agent.run.retryBtn': { en: 'Try Again', 'zh-TW': '重試一次' },
  'agent.run.copiedErrorToast': { en: 'Copied error diagnostics', 'zh-TW': '已複製錯誤診斷資訊' },
  'agent.run.copyErrorBtn': { en: 'Copy Diagnostics', 'zh-TW': '複製錯誤診斷' },
  'agent.preview.title': {
    en: 'Agent Reply Preview (or Paste Reply)',
    'zh-TW': 'Agent 回覆預覽（或直接貼上回覆）',
  },
  'agent.preview.placeholderOrganize': {
    en: 'The organized new mind map Markdown will appear here.\nYou can also paste an external AI reply directly:\n# Organized Project Plan\n- Core Objectives\n  - [ ] Complete Phase 1 milestone #key',
    'zh-TW':
      'Agent 整理好的全新心智圖 Markdown 會出現在此，\n您也可以直接貼上外部 AI 回覆：\n# 整理後專案規劃\n- 核心目標\n  - [ ] 完成第一階段里程碑 #重點',
  },
  'agent.preview.placeholderBranch': {
    en: 'Agent replies appear here automatically.\nYou can also paste Markdown output from any AI chat:\n- Subtopic A\n  - Detail 1\n- [ ] Action item #key',
    'zh-TW':
      'Agent 回覆會自動出現在此，\n您也可以把豆包 / WorkBuddy / DSH 的 Markdown 回覆直接貼在這裡：\n- 子主題 A\n  - 細節 1\n- [ ] 待辦事項 #重點',
  },
  'agent.preview.newFileName': { en: 'New Name', 'zh-TW': '新檔名稱' },
  'agent.preview.parsedBranches': {
    en: 'Parsed {count} top-level branch(es)',
    'zh-TW': '已解析 {count} 個頂層分支',
  },
  'agent.preview.empty': { en: 'Nothing to import yet', 'zh-TW': '尚無可匯入內容' },
  'agent.preview.createNewFileTitle': {
    en: 'Create a brand-new standalone workbook (original file and all ink layers stay intact)',
    'zh-TW': '建立一份全新的獨立心智圖檔案（原始檔案與所有手繪塗鴉完整保留）',
  },
  'agent.preview.createNewFileBtn': { en: 'Create New File', 'zh-TW': '建立為新檔案' },
  'agent.preview.insertInto': { en: 'Insert into "{title}"', 'zh-TW': '插入至「{title}」' },
  'agent.preview.selectedNodeFallback': { en: 'Selected', 'zh-TW': '選取節點' },

  // ── Profile Card & Profiles Tab ──
  'agent.badge.ready': { en: 'Ready', 'zh-TW': '已就緒' },
  'agent.profile.keySet': { en: 'Key set', 'zh-TW': 'Key已設' },
  'agent.profile.keyMissing': { en: 'No Key', 'zh-TW': '尚未填Key' },
  'agent.profile.guiSubtitle': {
    en: 'Structured clipboard handoff (no CLI path or Key needed)',
    'zh-TW': '剪貼簿結構化協作交接（免設路徑與 Key）',
  },
  'agent.profile.useMcpBtn': { en: 'Use MCP →', 'zh-TW': '用 MCP →' },
  'agent.profile.testTitle': {
    en: 'Send a tiny test prompt to verify this profile works',
    'zh-TW': '發送極短測試題驗證此設定檔是否可用',
  },
  'agent.profile.testBtn': { en: 'Test', 'zh-TW': '測試' },
  'agent.profiles.autoDetectTitle': {
    en: 'Local CLI Auto-Discovery & Setup',
    'zh-TW': '本機 CLI 自動偵測與設定',
  },
  'agent.profiles.newCustomName': { en: 'Custom Agent', 'zh-TW': '自訂 Agent' },
  'agent.profiles.scanningBtn': {
    en: 'Deep scanning PATH & local directories…',
    'zh-TW': '深度掃描 PATH 與本機熱點目錄中…',
  },
  'agent.profiles.deepScanBtn': {
    en: 'Deep Scan Local CLIs & Auto-Fill',
    'zh-TW': '深度掃描本機 CLI 並自動填入',
  },
  'agent.profiles.pendingFillSuffix': { en: ' ({count} to fill)', 'zh-TW': '（可補齊 {count} 項）' },
  'agent.profiles.discoveredBannerPrefix': { en: '✨ Detected ', 'zh-TW': '✨ 已初步發現 ' },
  'agent.profiles.discoveredBannerSuffix': {
    en: ' — click the button above to fill full executable paths, versions & optimal args!',
    'zh-TW': '，點上方按鈕即可一鍵補齊完整執行檔路徑、版本與最佳參數！',
  },
  'agent.profiles.configPath': { en: 'Config: {path}', 'zh-TW': '設定檔：{path}' },
  'agent.profiles.configFallback': {
    en: 'Synced to ~/.jotbrink/settings.json',
    'zh-TW': '同步至 ~/.jotbrink/settings.json',
  },
  'agent.profiles.scannedDirs': { en: '{count} dirs scanned', 'zh-TW': '掃描 {count} 個目錄' },
  'agent.profiles.guideTitle': {
    en: '30-Second Setup Guide & Pitfalls',
    'zh-TW': '30 秒填寫說明與避坑提示',
  },
  'agent.profiles.guideBullet1Lead': { en: 'Easiest setup', 'zh-TW': '最懶作法' },
  'agent.profiles.guideBullet1Mid': { en: ': click ', 'zh-TW': '：直接按上方' },
  'agent.profiles.guideBullet1Action': {
    en: '"Deep Scan Local CLIs & Auto-Fill"',
    'zh-TW': '「深度掃描本機 CLI 並自動填入」',
  },
  'agent.profiles.guideBullet1Then': { en: ', then click ', 'zh-TW': '，掃到後點卡片上的 ' },
  'agent.profiles.guideBullet1Test': { en: '"Test"', 'zh-TW': '「測試」' },
  'agent.profiles.guideBullet1Tail': { en: ' on a card to verify.', 'zh-TW': ' 驗證即可用。' },
  'agent.profiles.guideBullet2Lead': { en: '⚠️ Pitfall', 'zh-TW': '⚠️ 重要避坑' },
  'agent.profiles.guideBullet2Body1': {
    en: ': For desktop GUI apps (WorkBuddy Desktop, Doubao App), ',
    'zh-TW': '：純桌面 GUI 軟體（WorkBuddy 桌面版、豆包 App）',
  },
  'agent.profiles.guideBullet2Never': { en: 'never', 'zh-TW': '切勿' },
  'agent.profiles.guideBullet2Body2': { en: ' put a desktop ', 'zh-TW': '把 ' },
  'agent.profiles.guideBullet2Body3': { en: ' into CLI — use ', 'zh-TW': ' 填進 CLI，請改用 ' },
  'agent.profiles.guideBullet2Mcp': { en: 'MCP Bridge', 'zh-TW': 'MCP 反向接入' },
  'agent.profiles.guideBullet2Or': { en: ' or ', 'zh-TW': ' 或 ' },
  'agent.profiles.guideBullet2Gui': { en: 'GUI Handoff', 'zh-TW': 'GUI 協作交接' },
  'agent.profiles.guideBullet2End': { en: '.', 'zh-TW': '。' },
  'agent.profiles.guideBullet3Lead': { en: 'stdin rule', 'zh-TW': 'stdin 口訣' },
  'agent.profiles.guideBullet3Body1': { en: ': If args include ', 'zh-TW': '：參數裡有寫 ' },
  'agent.profiles.guideBullet3Example1': { en: ' (e.g. ', 'zh-TW': '（如 ' },
  'agent.profiles.guideBullet3Uncheck': { en: '), leave stdin ', 'zh-TW': '）就' },
  'agent.profiles.guideBullet3UncheckBold': { en: 'unchecked', 'zh-TW': '不勾' },
  'agent.profiles.guideBullet3Body2': { en: '; if omitted (e.g. ', 'zh-TW': ' stdin；沒寫（如 ' },
  'agent.profiles.guideBullet3Check': { en: '), ', 'zh-TW': '）就' },
  'agent.profiles.guideBullet3CheckBold': { en: 'check', 'zh-TW': '勾選' },
  'agent.profiles.guideBullet3End': { en: ' stdin.', 'zh-TW': ' stdin。' },
  'agent.profiles.groupReady': {
    en: '🟢 Ready Locally ({count})',
    'zh-TW': '🟢 本機已就緒（{count}）',
  },
  'agent.profiles.groupMcp': {
    en: '🔌 Recommended via MCP Bridge ({count})',
    'zh-TW': '🔌 推薦走 MCP 反向接入（{count}）',
  },
  'agent.profiles.groupOther': {
    en: 'Undetected CLIs / APIs Missing Key ({count})',
    'zh-TW': '尚未偵測到的 CLI / 待填 Key 的 API（{count}）',
  },
  'agent.profiles.expandSetup': { en: 'Expand', 'zh-TW': '展開設定' },

  // ── Profile Editor Form ──
  'agent.editor.title': { en: 'Edit Agent Profile', 'zh-TW': '編輯 Agent 設定檔' },
  'agent.editor.applyPresetLabel': {
    en: 'Apply Tool Preset (auto-fills args & stdin)',
    'zh-TW': '套用常見工具範本（自動填好正確參數與 stdin）',
  },
  'agent.editor.selectPresetPlaceholder': {
    en: '— Choose a tool preset —',
    'zh-TW': '— 選擇工具一鍵套用範本 —',
  },
  'agent.editor.presetGroupCli': { en: 'Local CLI Tools', 'zh-TW': '本機 CLI 工具' },
  'agent.editor.presetDetected': { en: ' ✓ Detected', 'zh-TW': ' ✓本機已偵測' },
  'agent.editor.presetGroupHttp': {
    en: 'HTTP OpenAI-Compatible APIs',
    'zh-TW': 'HTTP OpenAI 相容 API',
  },
  'agent.editor.displayName': { en: 'Display Name', 'zh-TW': '顯示名稱' },
  'agent.editor.kindLabel': { en: 'Integration Type', 'zh-TW': '接入型態' },
  'agent.editor.kindCli': {
    en: 'Mode A: Local CLI (Claude / Gemini / Hermes / Codex, etc.)',
    'zh-TW': '方案 A：本機 CLI 指令（Claude / Gemini / Hermes / Codex 等）',
  },
  'agent.editor.kindHttp': {
    en: 'Mode C: OpenAI-Compatible HTTP API (DeepSeek / Ark / Proxy)',
    'zh-TW': '方案 C：OpenAI 相容 HTTP API（豆包方舟 / DeepSeek）',
  },
  'agent.editor.kindGui': { en: 'Mode C: GUI Handoff', 'zh-TW': '方案 C：GUI 協作交接' },
  'agent.editor.cliCommandLabel': {
    en: 'CLI Command or Full Executable Path',
    'zh-TW': 'CLI 指令或完整執行檔路徑',
  },
  'agent.editor.readHelpBtn': { en: 'Read --help', 'zh-TW': '讀取 --help' },
  'agent.editor.cliCommandPlaceholder': {
    en: 'Command in PATH (e.g. claude / hermes) or full .exe/.ps1 path',
    'zh-TW': '在 PATH 內填 claude / hermes；或填完整 .exe/.ps1 路徑',
  },
  'agent.editor.cliCommandHint': {
    en: 'Only for CLIs supporting single-shot text output. Click "Read --help" above to inspect flags.',
    'zh-TW': '只適用於支援「單次文字輸出後結束」的 CLI 工具；不確定參數可點右上「讀取 --help」。',
  },
  'agent.editor.argsLabel': {
    en: 'Arguments (space-separated; {token} marks prompt slot)',
    'zh-TW': '參數列表（以空白分隔，{token} 代表提示詞位置）',
  },
  'agent.editor.argsPlaceholder': { en: '-p {{prompt}} or exec -', 'zh-TW': '-p {{prompt}} 或 exec -' },
  'agent.editor.stdinLabel': {
    en: 'Pass prompt via standard input (stdin)',
    'zh-TW': '透過標準輸入（stdin）傳入 Prompt',
  },
  'agent.editor.stdinHintBefore': { en: 'Rule: Check only when ', 'zh-TW': '口訣：參數中' },
  'agent.editor.stdinHintBold': { en: 'not using', 'zh-TW': '沒寫' },
  'agent.editor.stdinHintMid': { en: ' in args (e.g. ', 'zh-TW': '（如 ' },
  'agent.editor.stdinHintAfter': { en: ').', 'zh-TW': '）才勾選。' },
  'agent.editor.stdinConflictWarn': {
    en: 'Args already contain {token}; you usually do not need stdin enabled too.',
    'zh-TW': '參數已包含 {token}，通常不需要同時勾選 stdin。',
  },
  'agent.editor.baseUrlHint': {
    en: 'Enter up to /v1 or /api/v3 — Jotbrink appends /chat/completions automatically.',
    'zh-TW': '填到 /v1 或 /api/v3 即可，系統會自動補上 /chat/completions。',
  },
  'agent.editor.modelPlaceholder': {
    en: 'ep-xxxxxxxx or deepseek-chat',
    'zh-TW': 'ep-xxxxxxxx 或 deepseek-chat',
  },
  'agent.editor.apiKeyLabel': {
    en: 'API Key (stored locally in ~/.jotbrink/settings.json only)',
    'zh-TW': 'API Key（僅存於本機 ~/.jotbrink/settings.json）',
  },
  'agent.editor.testRunBtn': { en: 'Test Run', 'zh-TW': '試跑測試' },
  'agent.editor.saveProfileBtn': { en: 'Save Profile', 'zh-TW': '儲存設定檔' },
  'agent.editor.savedToast': {
    en: 'Saved Agent "{name}" to local settings',
    'zh-TW': '已儲存 Agent「{name}」至本機設定檔',
  },

  // ── MCP Tab ──
  'agent.mcp.title': {
    en: 'Jotbrink Local MCP Server (Mode B)',
    'zh-TW': 'Jotbrink 本機 MCP Server（方案 B）',
  },
  'agent.mcp.connected': { en: '🟢 Live Bridge Connected', 'zh-TW': '🟢 即時通道已連線' },
  'agent.mcp.connecting': { en: 'Connecting…', 'zh-TW': '連線中…' },
  'agent.mcp.descBefore': { en: 'Add this MCP config to ', 'zh-TW': '將以下 MCP 設定加入 ' },
  'agent.mcp.descAgents': {
    en: 'Antigravity, Codex, OpenCode, DSH, or Tencent WorkBuddy',
    'zh-TW': 'Antigravity、Codex、OpenCode、DSH 或騰訊 WorkBuddy',
  },
  'agent.mcp.descAfter': {
    en: ' to read and edit your open Jotbrink canvas directly with instant live sync!',
    'zh-TW': '，即可直接在您平常工作的 Agent 對話框中讀寫目前開啟的 Jotbrink 畫布並即時熱更新！',
  },
  'agent.mcp.lockedTarget': { en: '🎯 Targeted file: "{name}"', 'zh-TW': '🎯 精準鎖定：「{name}」' },
  'agent.mcp.revClients': {
    en: 'Rev #{rev} · {clients} window(s)',
    'zh-TW': 'Rev #{rev} · {clients} 視窗',
  },
  'agent.mcp.routingDescBefore': {
    en: 'L2 authoritative server queue + exact ',
    'zh-TW': 'L2 伺服器權威排隊＋精準 ',
  },
  'agent.mcp.routingDescAfter': {
    en: ' routing: safe across multiple windows, with automatic pre-write disk safety backups.',
    'zh-TW': ' 路由：多檔多視窗絕不誤播，寫入前自動建立磁碟安全備份。',
  },
  'agent.mcp.formatStandard': { en: 'Standard (mcpServers)', 'zh-TW': '標準格式 (mcpServers)' },
  'agent.mcp.formatOpenCode': { en: 'OpenCode (mcp)', 'zh-TW': 'OpenCode 格式 (mcp)' },
  'agent.mcp.copiedJsonToast': { en: 'Copied MCP config JSON!', 'zh-TW': '已複製 MCP 設定 JSON！' },
  'agent.mcp.copiedOpenCodeJsonToast': {
    en: 'Copied OpenCode MCP config JSON!',
    'zh-TW': '已複製 OpenCode MCP 設定 JSON！',
  },
  'agent.mcp.copyJsonBtn': { en: 'Copy MCP JSON', 'zh-TW': '複製 MCP 設定 JSON' },
  'agent.mcp.syncedSnapshotToast': {
    en: '📸 Synced high-res canvas + ink snapshot to MCP for multimodal Agents!',
    'zh-TW': '📸 已同步高解析畫布＋塗鴉快照至 MCP，外部多模態 Agent 可直接讀取！',
  },
  'agent.mcp.syncSnapshotTitle': {
    en: 'Export current canvas & ink as high-res PNG to MCP (jotbrink_export_canvas_snapshot)',
    'zh-TW': '將目前畫布與手繪塗鴉轉為高解析 PNG 同步給 MCP（jotbrink_export_canvas_snapshot）',
  },
  'agent.mcp.syncSnapshotBtn': { en: 'Sync Shot', 'zh-TW': '同步截圖' },
  'agent.mcp.testWriteTitle': {
    en: 'Simulate an external MCP Agent writing a branch to this file via L2 Bridge',
    'zh-TW': '透過本機 L2 Bridge 模擬外部 MCP Agent 精準寫入本檔案分支',
  },
  'agent.mcp.probeSource': { en: 'MCP Test Probe', 'zh-TW': 'MCP 測試探針' },
  'agent.mcp.probeMarkdown': {
    en: '- [ ] MCP reverse write verified #MCP\n  - Supports Antigravity / Codex / OpenCode / DSH / WorkBuddy\n  - L2 targeted workbookId routing isolates this file (undoable with Ctrl+Z)',
    'zh-TW':
      '- [ ] MCP 反向寫入成功驗證 #MCP\n  - 支援 Antigravity / Codex / OpenCode / DSH / WorkBuddy\n  - L2 精準路由鎖定單一檔案，不影響其他視窗（可 Ctrl+Z 復原）',
  },
  'agent.mcp.writtenToDiskToast': {
    en: '🤖 MCP wrote to disk (Rev #{rev}). Reload to view.',
    'zh-TW': '🤖 MCP 已寫入磁碟 (Rev #{rev})，重新載入即可檢視',
  },
  'agent.mcp.simulateFailedToast': { en: 'Simulated write failed', 'zh-TW': '模擬寫入失敗' },
  'agent.mcp.toolsHeader': {
    en: 'Jotbrink MCP v1.0 (15 Full-Featured Tools)',
    'zh-TW': 'Jotbrink MCP v1.0（共 15 支全功能工具）',
  },
  'agent.mcp.tool.list_open_workbooks': {
    en: 'List all open and on-disk workbooks with sheet counts, ink layers, and revision numbers',
    'zh-TW': '列出所有開啟中與磁碟心智圖、畫布數、塗鴉層數與版本號',
  },
  'agent.mcp.tool.get_active_map': {
    en: 'Read full outline, specific sheet, topic attributes, boundaries/relations, and spatial ink analysis',
    'zh-TW': '讀取完整大綱、指定分頁、節點屬性、外框/關聯線與塗鴉語意分析',
  },
  'agent.mcp.tool.search_workbook': {
    en: 'Search across sheets by keywords, open tasks, links/videos, notes, and #tags',
    'zh-TW': '跨畫布關鍵字、未完成任務、連結/影片、備註與 #標籤檢索',
  },
  'agent.mcp.tool.create_workbook': {
    en: 'Create a brand-new standalone workbook and open its tab (core tool for AI re-organization)',
    'zh-TW': '建立全新獨立心智圖檔案並自動開啟分頁（AI 整理新檔核心）',
  },
  'agent.mcp.tool.create_sheet': {
    en: 'Add a new sheet tab pre-populated with Markdown and a chosen structure',
    'zh-TW': '新增畫布分頁並直接填入 Markdown 與指定架構',
  },
  'agent.mcp.tool.add_branches': {
    en: 'Insert multi-level Markdown branches, tasks, and tags conflict-free (auto-backed up first)',
    'zh-TW': '無衝突插入多層 Markdown 分支／任務／標籤（寫入前自動備份）',
  },
  'agent.mcp.tool.add_links': {
    en: 'Batch add web / YouTube / Bilibili links with automatic title and thumbnail fetching',
    'zh-TW': '批次新增網頁／YouTube／Bilibili 連結並自動抓縮圖標題',
  },
  'agent.mcp.tool.update_topic': {
    en: 'Update single or batch titles, notes, tasks, labels, markers, styles, callouts, and logic side',
    'zh-TW': '單點或批次更新標題、備註、任務、增刪標籤、標記、樣式、氣泡與邏輯側向',
  },
  'agent.mcp.tool.organize_topics': {
    en: 'Restructure trees: reparent/reorder topics, detach or add floating topics, or delete nodes',
    'zh-TW': '重組結構：移動換父／排序、脫離或新增自由主題、刪除節點',
  },
  'agent.mcp.tool.manage_labels': {
    en: 'Count workbook tags, rename/merge duplicates across the whole file, or remove tags globally',
    'zh-TW': '全檔標籤統計、全檔同步更名／自動合併去重、全檔移除',
  },
  'agent.mcp.tool.manage_annotations': {
    en: 'Add, update, or remove relationship lines, boundaries, and summaries',
    'zh-TW': '新增／修改／移除關聯線、外框與概要',
  },
  'agent.mcp.tool.switch_view': {
    en: 'Switch mind map / logic chart / curves / tree chart / theme / hand-drawn mode / active sheet',
    'zh-TW': '切換心智圖／左右邏輯圖／折曲線／樹狀圖表／主題／手繪風／畫布分頁',
  },
  'agent.mcp.tool.export_canvas_snapshot': {
    en: 'Export merged canvas + ink visual snapshot (SVG/PNG) plus spatial circle/arrow analysis',
    'zh-TW': '匯出畫布＋塗鴉合併視覺圖（SVG/PNG）＋空間圈選／箭頭對應解析',
  },
  'agent.mcp.tool.manage_ink_layers': {
    en: 'Manage ink layers (show/hide/lock/rename/reorder/delete) and draw AI highlight boxes or arrows',
    'zh-TW': '管理塗鴉層（顯隱／鎖定／改名／調序／刪除）與 AI 自動繪製標註框／箭頭',
  },
  'agent.mcp.tool.apply_theme_palette': {
    en: 'Auto-generate and apply a WCAG-checked custom theme from HEX colors or a Coolors URL',
    'zh-TW': '依 HEX 色票或 Coolors 連結自動生成並套用 WCAG 自訂色票主題',
  },

  // ── Version History Drawer ──
  'history.listSeparator': { en: ', ', 'zh-TW': '、' },
  'history.drawer.title': { en: 'Version History & Backups', 'zh-TW': '版本歷史與自動備份' },
  'history.drawer.refreshTitle': { en: 'Refresh version list', 'zh-TW': '重新整理版本清單' },
  'history.drawer.closeTitle': { en: 'Close version history', 'zh-TW': '關閉版本歷史' },
  'history.drawer.diskBacked': { en: 'Local Disk History Active', 'zh-TW': '本機磁碟版本庫運作中' },
  'history.drawer.browserCache': { en: 'Browser History Cache', 'zh-TW': '瀏覽器版本快取' },
  'history.drawer.snapshotCount': { en: '{count} snapshot(s)', 'zh-TW': '共 {count} 筆快照' },
  'history.drawer.incomplete': {
    en: 'History is incomplete — review the warning below',
    'zh-TW': '版本清單不完整，請查看下方警示',
  },
  'history.drawer.safetyNote': {
    en: 'Auto-backs up before AI/MCP writes and bulk deletes; manual milestones are kept permanently.',
    'zh-TW': 'AI / MCP 寫入前、批次刪除前自動備份；手動里程碑永久保留。',
  },
  'history.action.defaultMilestoneLabel': {
    en: 'Manual Milestone {time}',
    'zh-TW': '手動里程碑 {time}',
  },
  'history.action.milestonePlaceholder': {
    en: 'Milestone name (e.g. Final Outline, Pre-Pitch)…',
    'zh-TW': '輸入里程碑名稱（如：大綱定稿、簡報前）…',
  },
  'history.action.createMilestone': { en: 'Add Milestone', 'zh-TW': '建立里程碑' },
  'history.action.confirmRestore': {
    en: 'Click again to restore (current state backed up)',
    'zh-TW': '再次點擊確認還原（現狀先備份）',
  },
  'history.action.restore': { en: 'Restore Version', 'zh-TW': '還原至此版本' },
  'history.action.saveAsNewTitle': {
    en: 'Save this snapshot as a separate new workbook for side-by-side comparison',
    'zh-TW': '不覆蓋目前檔案，將此歷史快照另存為一份新檔案以便對照',
  },
  'history.action.saveAsNew': { en: 'Save Copy', 'zh-TW': '另存新檔' },
  'history.action.retrySaveAsNew': { en: 'Retry Save Copy', 'zh-TW': '重試另存（防重）' },
  'history.action.exportCopyJson': { en: 'Export JSON', 'zh-TW': '匯出 JSON' },
  'history.drawer.saveCopyUnconfirmed': {
    en: 'Save-as-new result is unconfirmed. Retry checks the same file ID on disk first to prevent duplicates.',
    'zh-TW': '另存新檔結果尚未確認。重試會先以同一個新檔 ID 向磁碟對帳，避免重複建立。',
  },
  'history.drawer.saveCopyFailed': {
    en: 'Could not save to disk or browser cache. Your source snapshot is intact — retry or export JSON.',
    'zh-TW': '磁碟與瀏覽器本機皆寫入失敗。來源快照未受影響，可重試或直接匯出 JSON 副本。',
  },
  'history.filter.all': { en: 'All ({count})', 'zh-TW': '全部 ({count})' },
  'history.filter.pinned': { en: '⭐ Milestones ({count})', 'zh-TW': '⭐ 里程碑 ({count})' },
  'history.filter.agent': { en: '🤖 Agent/MCP ({count})', 'zh-TW': '🤖 Agent/MCP ({count})' },
  'history.filter.auto': { en: '🛡️ Safety/Auto ({count})', 'zh-TW': '🛡️ 安全/自動 ({count})' },
  'history.empty.title': { en: 'No matching version snapshots', 'zh-TW': '尚無符合條件的版本快照' },
  'history.empty.desc': {
    en: 'Create a Manual Milestone above. Going forward, restore points are saved automatically before AI/MCP writes, bulk deletes, and every 5 minutes when changed.',
    'zh-TW': '可在上方建立「手動里程碑」；之後每當 AI Agent／MCP 寫入、批次刪除分支或定時 5 分鐘有變動時，系統都會自動為您保存還原點。',
  },
  'history.item.pinnedBadge': { en: 'Permanent', 'zh-TW': '永久保留' },
  'history.item.topicCount': { en: '· {count} topics', 'zh-TW': '· {count} 節點' },
  'history.item.sheetCount': { en: '· {count} sheets', 'zh-TW': '· {count} 畫布' },
  'history.item.unpinTitle': { en: 'Unpin snapshot', 'zh-TW': '取消釘選' },
  'history.item.pinTitle': {
    en: 'Pin permanently (excluded from 30-item auto-prune)',
    'zh-TW': '釘選為永久保留（不被 30 筆自動清理）',
  },
  'history.item.deleteTitle': { en: 'Delete this snapshot', 'zh-TW': '刪除此快照' },
  'history.toast.pinned': { en: 'Pinned as permanent milestone', 'zh-TW': '已釘選為永久保留里程碑' },
  'history.toast.unpinned': { en: 'Snapshot unpinned', 'zh-TW': '已取消釘選' },
  'history.drawer.diskLoadFailed': {
    en: 'Could not load local disk history. Only browser cache snapshots are shown; disk snapshots may be hidden.',
    'zh-TW': '無法載入本機磁碟版本庫，目前僅顯示瀏覽器快取快照，磁碟上的快照可能被隱藏。',
  },
  'history.drawer.localLoadFailed': {
    en: 'Could not load browser cache history. Only disk snapshots are shown; browser-only snapshots may be hidden.',
    'zh-TW': '無法載入瀏覽器快取版本庫，目前僅顯示磁碟快照，僅存在於瀏覽器的快照可能被隱藏。',
  },
  'history.drawer.snapshotConflict': {
    en: 'Some snapshots differ between disk and browser cache (same id, different content). They are flagged below and cannot be restored until resolved.',
    'zh-TW': '部分快照在磁碟與瀏覽器快取間內容不一致（同 ID 異內容），已標示且無法還原，請先處理衝突。',
  },
  'history.drawer.retry': { en: 'Retry', 'zh-TW': '重試' },
  'history.action.retryCreate': {
    en: 'Retry creation',
    'zh-TW': '重試建立',
  },
  'history.drawer.reloadList': {
    en: 'Reload list',
    'zh-TW': '重新載入清單',
  },
  'history.drawer.retryOriginal': {
    en: '“{label}” is unconfirmed. Retry checks the original snapshot and uses its original contents, excluding later edits.',
    'zh-TW': '「{label}」尚未確認。重試會先核對原快照，並沿用當時內容，不含後續編輯。',
  },
  'history.drawer.retryUntil': {
    en: 'Available in this window until {time} at the latest (10 minutes). Older retries may be removed sooner to free memory. Adding a milestone starts a new operation.',
    'zh-TW': '只在此視窗保留，最晚至 {time}（10 分鐘）。記憶體不足時較舊項目可能提前移除。建立里程碑會另開新操作。',
  },
  'history.drawer.retryUnavailable': {
    en: 'Retry unavailable. Check the list before adding a new milestone.',
    'zh-TW': '已無法重試，請先核對清單再決定是否建立新里程碑。',
  },
  'history.source.disk': { en: 'Disk', 'zh-TW': '磁碟' },
  'history.source.local': { en: 'Browser only', 'zh-TW': '僅瀏覽器' },
  'history.source.both': { en: 'Disk + browser', 'zh-TW': '磁碟＋瀏覽器' },
  'history.toast.pinForbidden': {
    en: 'Cannot update snapshot pin status: permission denied (403)',
    'zh-TW': '無法更新快照釘選狀態：沒有權限（403）',
  },
  'history.toast.deleteForbidden': {
    en: 'Cannot delete this snapshot: permission denied (403)',
    'zh-TW': '無法刪除此快照：沒有權限（403）',
  },
  'history.toast.deleteFailed': {
    en: 'Failed to delete snapshot',
    'zh-TW': '刪除快照失敗',
  },
  'history.toast.pinFailed': {
    en: 'Failed to update snapshot pin status',
    'zh-TW': '更新快照釘選狀態失敗',
  },
  'history.toast.deleted': { en: 'Deleted snapshot "{label}"', 'zh-TW': '已刪除快照「{label}」' },
  'history.diff.computing': {
    en: 'Comparing with current canvas…',
    'zh-TW': '計算與目前畫布的差異中…',
  },
  'history.diff.heading': { en: 'Diff: {label}', 'zh-TW': '差異比對：{label}' },
  'history.diff.topicComparison': {
    en: 'Snapshot {snapCount} topics → Current {currCount} topics',
    'zh-TW': '此快照 {snapCount} 節點 → 目前畫布 {currCount} 節點',
  },
  'history.diff.identical': {
    en: 'This snapshot matches the current canvas identically',
    'zh-TW': '此快照與目前畫布內容完全一致',
  },
  'history.diff.restoredHeading': {
    en: '+ Topics recovered on restore ({count})',
    'zh-TW': '＋ 還原後將救回的節點（{count}）',
  },
  'history.diff.revertedHeading': {
    en: '- Later additions removed on restore ({count})',
    'zh-TW': '－ 還原後將退回的後續新增（{count}）',
  },
  'history.diff.moreItems': { en: ' …{count} total', 'zh-TW': ' …等 {count} 項' },
  'history.diff.modifiedHeading': { en: '✎ Title changes ({count})', 'zh-TW': '✎ 標題變更（{count}）' },
  'history.diff.modifiedItem': { en: '"{before}" → "{after}"', 'zh-TW': '「{before}」→「{after}」' },
  'history.diff.nonTextDiff': {
    en: 'Topic titles match — differences are in styles, collapse state, annotations, links, or settings.',
    'zh-TW': '節點文字相同，差異在於樣式、收合狀態、標註、連結或設定。',
  },
  'history.diff.loadFailed': { en: 'Unable to load snapshot content', 'zh-TW': '無法載入此快照內容' },

  // ── Pitch Mode Overlay ──
  'pitch.videoBadge': { en: 'Video', 'zh-TW': '影片' },
  'pitch.openUrlTitle': { en: 'Open {url}', 'zh-TW': '開啟 {url}' },
  'pitch.moreSubitems': { en: '…{count} more', 'zh-TW': '…還有 {count} 項' },
  'pitch.modeBadge': { en: 'Pitch Mode', 'zh-TW': 'Pitch 演說模式' },
  'pitch.pauseAutoPlayTitle': { en: 'Pause auto-play', 'zh-TW': '暫停自動輪播' },
  'pitch.startAutoPlayTitle': { en: 'Start 6s auto-play', 'zh-TW': '開啟 6 秒自動輪播' },
  'pitch.autoPlaying': { en: 'Playing', 'zh-TW': '輪播中' },
  'pitch.autoPlay': { en: 'Auto-Play', 'zh-TW': '自動輪播' },
  'pitch.gridOverviewTitle': { en: 'Slide overview (G)', 'zh-TW': '投影片總覽 (G)' },
  'pitch.toggleStageThemeTitle': {
    en: 'Switch dark cinema / light stage theme',
    'zh-TW': '切換深色劇院／明亮簡報風格',
  },
  'pitch.exitTitle': { en: 'Exit presentation (Esc)', 'zh-TW': '退出簡報 (Esc)' },
  'pitch.exitBtn': { en: 'Exit', 'zh-TW': '結束簡報' },
  'pitch.slideNumber': { en: 'Slide {num}', 'zh-TW': '第 {num} 頁' },
  'pitch.kind.cover': { en: 'Cover', 'zh-TW': '封面' },
  'pitch.kind.overview': { en: 'Overview', 'zh-TW': '總覽' },
  'pitch.kind.branch': { en: 'Branch Focus', 'zh-TW': '分支焦點' },
  'pitch.subitemCount': { en: '{count} item(s)', 'zh-TW': '{count} 個子項目' },
  'pitch.overallProgress': {
    en: 'Overall Task Progress: {done} / {total} ({percent}%)',
    'zh-TW': '整體任務進度：{done} / {total}（{percent}%）',
  },
  'pitch.agendaLabel': { en: 'Agenda Overview', 'zh-TW': '議程總覽' },
  'pitch.branchProgress': {
    en: 'Progress {done}/{total} ({percent}%)',
    'zh-TW': '進度 {done}/{total} ({percent}%)',
  },
  'pitch.openOriginalLink': { en: 'Open Original Link', 'zh-TW': '開啟原始連結' },
  'pitch.emptyBranch': { en: 'No subtopics under this topic yet', 'zh-TW': '此主題尚無子分支內容' },
  'pitch.footerHint': {
    en: '← / → or Space to navigate · G Overview · Esc Exit',
    'zh-TW': '← / → 或空白鍵翻頁 · G 總覽 · Esc 退出',
  },
} as const satisfies Record<string, BilingualEntry>;
