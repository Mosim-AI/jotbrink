import { exportSheetToMarkdown } from '../io/markdownCodec';
import { getBreadcrumbPath } from './treeOps';
import type { Sheet } from './types';

export type AgentTaskKind =
  | 'expand'
  | 'action-plan'
  | 'summarize'
  | 'text-to-map'
  | 'organize-to-new-file'
  | 'custom';

export const AGENT_TASK_PRESETS: Array<{
  id: AgentTaskKind;
  label: string;
  description: string;
  placeholder: string;
}> = [
  {
    id: 'organize-to-new-file',
    label: '✨ 畫布＋塗鴉整理新檔',
    description: '將目前心智圖大綱與手繪圈選／箭頭批註整合成一份乾淨全新的心智圖檔案',
    placeholder: '補充整理目標（可留空，例如：以紅框重點為第一層主軸、合併重複節點並補齊行動待辦）…',
  },
  {
    id: 'expand',
    label: '發散子主題',
    description: '針對選取節點延伸 4–6 個具深度的子主題與細節',
    placeholder: '補充方向（可留空，例如：偏向實戰落地或比較優缺點）…',
  },
  {
    id: 'action-plan',
    label: '拆解執行任務',
    description: '轉化為具體可執行的 - [ ] 待辦清單與標籤',
    placeholder: '補充限制條件（可留空，例如：一人兩週內完成）…',
  },
  {
    id: 'summarize',
    label: '總結分支重點',
    description: '歸納目前分支所有子孫內容，產出精煉結論要點',
    placeholder: '補充摘要風格（可留空，例如：3 條管理層結論）…',
  },
  {
    id: 'text-to-map',
    label: '長文轉心智圖',
    description: '貼上文章、逐字稿或會議紀錄，自動結構化成多層分支',
    placeholder: '在此貼上文章段落、影片逐字稿或零散筆記…',
  },
  {
    id: 'custom',
    label: '自訂指令',
    description: '自由下達任何研究或整理任務，結果將自動轉為分支',
    placeholder: '輸入給 Agent 的任務指令…',
  },
];

export function buildAgentPrompts(params: {
  sheet: Sheet;
  selectedTopicId: string;
  task: AgentTaskKind;
  userInput: string;
  customSystemNote?: string;
  inkAnalysisMarkdown?: string;
  snapshotImagePath?: string | null;
}): { systemPrompt: string; userPrompt: string; handoffText: string } {
  const {
    sheet,
    selectedTopicId,
    task,
    userInput,
    customSystemNote,
    inkAnalysisMarkdown,
    snapshotImagePath,
  } = params;
  const topic = sheet.topics[selectedTopicId] ?? sheet.topics[sheet.rootTopicId];
  const breadcrumb = getBreadcrumbPath(sheet, topic.id)
    .map((n) => n.title)
    .join(' › ');

  // For full-map reorganization, provide the entire sheet Markdown; otherwise focused subtree
  const fullSheetMd = exportSheetToMarkdown(sheet).slice(0, 6500);
  const subSheet: Sheet = {
    ...sheet,
    rootTopicId: topic.id,
    floatingTopics: [],
  };
  const subtreeMd = exportSheetToMarkdown(subSheet).slice(0, 3500);

  const systemPrompt =
    task === 'organize-to-new-file'
      ? [
          '你是 Jotbrink 資深思維架構師與多模態心智圖整理專家。',
          '你的任務是閱讀「原始心智圖大綱」＋「畫布手繪塗鴉批註（附合併截圖與空間圈選／箭頭解析）」，重構出一份邏輯更清晰、無冗餘的全新心智圖。',
          '請務必「只輸出乾淨的 Markdown（第 1 行可用 # 新心智圖標題，其餘全部為兩格縮排的 - 無序清單）」，不要加開場白或結語。',
          '整理原則：',
          '- 優先尊重手繪紅圈／方框圈選的重點群組，將被圈在一起的相關節點歸納整合',
          '- 將手繪箭頭指向轉化為清晰的因果階段、前後順序或執行依賴',
          '- 保留原始有價值的連結 `[標題](https://...)`、重要 `#標籤` 與 `[ ] ` 行動待辦',
          '- 適度去重、收斂層級（建議 2–4 層，條理清晰）',
          '- 請使用繁體中文回應（專有名詞保留英文）',
          customSystemNote?.trim() ? `額外偏好：${customSystemNote.trim()}` : '',
        ]
          .filter(Boolean)
          .join('\n')
      : [
          '你是 Jotbrink 心智圖思維助手。',
          '請務必「只輸出乾淨的多層 Markdown 無序清單（- ）」，不要加開場白、不要加結尾寒暄。',
          '格式規範：',
          '- 使用兩格縮排表示子層級（例如 `- 主點` 底下用 `  - 子點`）',
          '- 行動待辦事項請加上 `[ ] `（例如 `- [ ] 完成原型設計 #設計`）',
          '- 若引用網址請使用 `[標題](https://...)` 格式',
          '- 若有詳細說明可用下一行 `  > 備註文字`',
          '- 請使用繁體中文回應（專有名詞保留英文）',
          customSystemNote?.trim() ? `額外偏好：${customSystemNote.trim()}` : '',
        ]
          .filter(Boolean)
          .join('\n');

  let instruction = '';
  if (task === 'organize-to-new-file') {
    instruction = `請整合下方整張畫布的原始心智圖結構與手繪塗鴉批註，重新梳理並輸出一份結構優雅、重點突出的全新心智圖 Markdown（第一行以 # 開頭命名新主題，底下以多層 - 條列呈現）。${userInput.trim() ? `\n額外整理要求：${userInput.trim()}` : ''}`;
  } else if (task === 'expand') {
    instruction = `請針對目前選取的主題「${topic.title}」，發散出 4 到 6 個不重複且有洞察的子主題，每個子主題可延伸 2 到 3 個具體細項。${userInput.trim() ? `\n額外方向：${userInput.trim()}` : ''}`;
  } else if (task === 'action-plan') {
    instruction = `請將主題「${topic.title}」拆解成具體、有順序性的執行階段與可勾選的待辦任務（每項任務加上 [ ] 與適合的 #標籤）。${userInput.trim() ? `\n限制與條件：${userInput.trim()}` : ''}`;
  } else if (task === 'summarize') {
    instruction = `請閱讀以下分支結構與內容，提煉出 3 到 5 條最核心的重點結論與建議行動。${userInput.trim() ? `\n摘要要求：${userInput.trim()}` : ''}`;
  } else if (task === 'text-to-map') {
    instruction = `請將以下原始素材整理成結構清晰、2 到 3 層深度的心智圖 Markdown 清單：\n\n${userInput.trim() || '（請提供欲轉換的文字內容）'}`;
  } else {
    instruction = userInput.trim() || `請針對「${topic.title}」延伸相關思維分支。`;
  }

  const userPrompt =
    task === 'organize-to-new-file'
      ? [
          `【原始畫布名稱】${sheet.title}（共 ${Object.keys(sheet.topics).length} 個節點）`,
          snapshotImagePath ? `【合併截圖本機檔案路徑】${snapshotImagePath}` : '',
          '',
          '【手繪塗鴉空間語意分析】',
          inkAnalysisMarkdown?.trim() || '（目前畫布上沒有手繪塗鴉圖層）',
          '',
          '【完整心智圖原始大綱】',
          fullSheetMd,
          '',
          '【整理任務指令】',
          instruction,
        ]
          .filter((line) => line !== undefined)
          .join('\n')
      : [
          `【心智圖路徑】${breadcrumb}`,
          `【目前選取節點】${topic.title}`,
          topic.note?.trim() ? `【節點備註】${topic.note.trim()}` : '',
          topic.link?.url ? `【節點連結】${topic.link.url}` : '',
          '',
          '【目前分支現有內容】',
          subtreeMd,
          '',
          '【任務指令】',
          instruction,
        ]
          .filter((line) => line !== undefined)
          .join('\n');

  const handoffText = `${systemPrompt}\n\n---\n\n${userPrompt}`;
  return { systemPrompt, userPrompt, handoffText };
}
