import { getActiveLocale, type ResolvedLocale } from '../i18n/core';
import { t, type TranslationKey } from '../i18n/messages';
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

export interface AgentTaskOption {
  id: AgentTaskKind;
  label: string;
  description: string;
  placeholder: string;
}

export const AGENT_TASK_PRESETS: AgentTaskOption[] = [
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

const AGENT_TASK_KEYS: Record<
  AgentTaskKind,
  { label: TranslationKey; desc: TranslationKey; placeholder: TranslationKey }
> = {
  'organize-to-new-file': {
    label: 'agentTask.organize-to-new-file.label',
    desc: 'agentTask.organize-to-new-file.desc',
    placeholder: 'agentTask.organize-to-new-file.placeholder',
  },
  expand: {
    label: 'agentTask.expand.label',
    desc: 'agentTask.expand.desc',
    placeholder: 'agentTask.expand.placeholder',
  },
  'action-plan': {
    label: 'agentTask.action-plan.label',
    desc: 'agentTask.action-plan.desc',
    placeholder: 'agentTask.action-plan.placeholder',
  },
  summarize: {
    label: 'agentTask.summarize.label',
    desc: 'agentTask.summarize.desc',
    placeholder: 'agentTask.summarize.placeholder',
  },
  'text-to-map': {
    label: 'agentTask.text-to-map.label',
    desc: 'agentTask.text-to-map.desc',
    placeholder: 'agentTask.text-to-map.placeholder',
  },
  custom: {
    label: 'agentTask.custom.label',
    desc: 'agentTask.custom.desc',
    placeholder: 'agentTask.custom.placeholder',
  },
};

export function getAgentTaskOptions(
  locale: ResolvedLocale = getActiveLocale()
): AgentTaskOption[] {
  return AGENT_TASK_PRESETS.map((item) => {
    const keys = AGENT_TASK_KEYS[item.id];
    return {
      id: item.id,
      label: t(keys.label, undefined, locale),
      description: t(keys.desc, undefined, locale),
      placeholder: t(keys.placeholder, undefined, locale),
    };
  });
}

export interface BuildAgentPromptsInput {
  sheet: Sheet;
  selectedTopicId: string;
  task: AgentTaskKind;
  userInput: string;
  customSystemNote?: string;
  inkAnalysisMarkdown?: string;
  snapshotImagePath?: string | null;
  locale?: ResolvedLocale;
}

const CJK_CHAR_RE = /[\u4e00-\u9fff]/;

// Curated high-frequency Traditional-only vs Simplified-only character cues
// (strictly disjoint so shared Han characters never skew detection)
const TRAD_ONLY_CHAR_RE =
  /[體腦請關鍵項圖層紅繪塗鴉選節點畫結構檔備註標籤務連網覽預設資匯與為這說個們從經實進開門問題時會來對機業產發動應義總記錄劃專執顯優風評測論據週內統際導訊廣處條範寫讀語貼換轉雜歸納類細讓給幫補齊刪儲載視頻頁數學訓練驗確認報複變異級權號雙單獨離線運維護鎖錯誤簡國區場環邊圍滿準辦議決討協調響傳輸濾篩檢試過還達遠適釋獲靈氣樣歷舊創飛買賣費貴財帳屬壓擴縮鏈藍塊夾極邏輯樹綱觀鑑編譯碼軟盤啟閉僅戰團隊紀書筆]/g;
const SIMP_ONLY_CHAR_RE =
  /[体简脑请关键项图层红绘鸦选节点画结构档备标签务连网览预设资汇与为这说个们从经实进开门问题时会来对机业产发动应义总记录划专执显优风评测论据统际导讯广处条写读语贴换转杂归纳类细让给帮补齐删储载视频页数学训练验确认报复变异级权号双单独离线运维护锁错误国区场环边围满办议决讨协调响传输滤筛检试过还达远适释获灵气样历旧创飞买卖费贵财账属压扩缩链蓝块夹极逻辑树纲观鉴编译码软盘启闭仅战队纪书笔]/g;

function detectPromptLocale(input: BuildAgentPromptsInput): ResolvedLocale {
  if (input.locale) return input.locale;
  const activeLocale = getActiveLocale();
  const rootTitle = input.sheet.topics[input.sheet.rootTopicId]?.title ?? '';
  const selectedTitle = input.sheet.topics[input.selectedTopicId]?.title ?? '';
  const sample = [
    rootTitle,
    selectedTitle,
    input.userInput,
    input.inkAnalysisMarkdown ?? '',
  ].join('\n');

  if (!CJK_CHAR_RE.test(sample)) {
    return activeLocale;
  }

  const tradCount = (sample.match(TRAD_ONLY_CHAR_RE) ?? []).length;
  const simpCount = (sample.match(SIMP_ONLY_CHAR_RE) ?? []).length;

  if (simpCount > tradCount) {
    return 'zh-CN';
  }
  if (tradCount > simpCount) {
    return 'zh-TW';
  }
  if (activeLocale === 'zh-CN') {
    return 'zh-CN';
  }
  return 'zh-TW';
}

export function buildAgentPrompts(params: BuildAgentPromptsInput): {
  systemPrompt: string;
  userPrompt: string;
  handoffText: string;
} {
  const {
    sheet,
    selectedTopicId,
    task,
    userInput,
    customSystemNote,
    inkAnalysisMarkdown,
    snapshotImagePath,
  } = params;
  const resolvedLocale = detectPromptLocale(params);
  const topic =
    (selectedTopicId ? sheet.topics[selectedTopicId] : undefined) ??
    (sheet.rootTopicId ? sheet.topics[sheet.rootTopicId] : undefined) ??
    Object.values(sheet.topics)[0];
  const topicTitle = topic?.title || sheet.title || t('topic.central', undefined, resolvedLocale);
  const breadcrumb = topic
    ? getBreadcrumbPath(sheet, topic.id)
        .map((n) => n.title)
        .join(' › ')
    : topicTitle;

  // For full-map reorganization, provide the entire sheet Markdown; otherwise focused subtree
  const fullSheetMd = exportSheetToMarkdown(sheet).slice(0, 6500);
  const subtreeMd = topic
    ? exportSheetToMarkdown({
        ...sheet,
        rootTopicId: topic.id,
        floatingTopics: [],
      }).slice(0, 3500)
    : '';

  if (resolvedLocale === 'zh-TW') {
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
      instruction = `請針對目前選取的主題「${topicTitle}」，發散出 4 到 6 個不重複且有洞察的子主題，每個子主題可延伸 2 到 3 個具體細項。${userInput.trim() ? `\n額外方向：${userInput.trim()}` : ''}`;
    } else if (task === 'action-plan') {
      instruction = `請將主題「${topicTitle}」拆解成具體、有順序性的執行階段與可勾選的待辦任務（每項任務加上 [ ] 與適合的 #標籤）。${userInput.trim() ? `\n限制與條件：${userInput.trim()}` : ''}`;
    } else if (task === 'summarize') {
      instruction = `請閱讀以下分支結構與內容，提煉出 3 到 5 條最核心的重點結論與建議行動。${userInput.trim() ? `\n摘要要求：${userInput.trim()}` : ''}`;
    } else if (task === 'text-to-map') {
      instruction = `請將以下原始素材整理成結構清晰、2 到 3 層深度的心智圖 Markdown 清單：\n\n${userInput.trim() || '（請提供欲轉換的文字內容）'}`;
    } else {
      instruction = userInput.trim() || `請針對「${topicTitle}」延伸相關思維分支。`;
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
            `【目前選取節點】${topicTitle}`,
            topic?.note?.trim() ? `【節點備註】${topic.note.trim()}` : '',
            topic?.link?.url ? `【節點連結】${topic.link.url}` : '',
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

  if (resolvedLocale === 'zh-CN') {
    const systemPrompt =
      task === 'organize-to-new-file'
        ? [
            '你是 Jotbrink 资深思维架构师与多模态思维导图整理专家。',
            '你的任务是阅读“原始思维导图大纲”＋“画布手绘涂鸦批注（附合并截图与空间圈选／箭头解析）”，重构出一份逻辑更清晰、无冗余的全新思维导图。',
            '请务必“只输出干净的 Markdown（第 1 行可用 # 新思维导图标题，其余全部为两格缩进的 - 无序列表）”，不要加开场白或结语。',
            '整理原则：',
            '- 优先尊重手绘红圈／方框圈选的重点分组，将被圈在一起的相关节点归纳整合',
            '- 将手绘箭头指向转化为清晰的因果阶段、前后顺序或执行依赖',
            '- 保留原始有价值的链接 `[标题](https://...)`、重要 `#标签` 与 `[ ] ` 行动待办',
            '- 适度去重、收敛层级（建议 2–4 层，条理清晰）',
            '- 请使用简体中文回复（专有名词保留英文）',
            customSystemNote?.trim() ? `额外偏好：${customSystemNote.trim()}` : '',
          ]
            .filter(Boolean)
            .join('\n')
        : [
            '你是 Jotbrink 思维导图思考助手。',
            '请务必“只输出干净的多层 Markdown 无序列表（- ）”，不要加开场白、不要加结尾寒暄。',
            '格式规范：',
            '- 使用两格缩进表示子层级（例如 `- 主点` 下方用 `  - 子点`）',
            '- 行动待办事项请加上 `[ ] `（例如 `- [ ] 完成原型设计 #设计`）',
            '- 若引用网址请使用 `[标题](https://...)` 格式',
            '- 若有详细说明可用下一行 `  > 备注文字`',
            '- 请使用简体中文回复（专有名词保留英文）',
            customSystemNote?.trim() ? `额外偏好：${customSystemNote.trim()}` : '',
          ]
            .filter(Boolean)
            .join('\n');

    let instruction = '';
    if (task === 'organize-to-new-file') {
      instruction = `请整合下方整张画布的原始思维导图结构与手绘涂鸦批注，重新梳理并输出一份结构清晰、重点突出的全新思维导图 Markdown（第一行以 # 开头命名新主题，下方以多层 - 列表呈现）。${userInput.trim() ? `\n额外整理要求：${userInput.trim()}` : ''}`;
    } else if (task === 'expand') {
      instruction = `请针对当前选中的主题“${topicTitle}”，发散出 4 到 6 个不重复且有洞察的子主题，每个子主题可延伸 2 到 3 个具体细项。${userInput.trim() ? `\n额外方向：${userInput.trim()}` : ''}`;
    } else if (task === 'action-plan') {
      instruction = `请将主题“${topicTitle}”拆解成具体、有先后顺序的执行阶段与可勾选的待办任务（每项任务加上 [ ] 与合适的 #标签）。${userInput.trim() ? `\n限制与条件：${userInput.trim()}` : ''}`;
    } else if (task === 'summarize') {
      instruction = `请阅读以下分支结构与内容，提炼出 3 到 5 条最核心的重点结论与建议行动。${userInput.trim() ? `\n摘要要求：${userInput.trim()}` : ''}`;
    } else if (task === 'text-to-map') {
      instruction = `请将以下原始素材整理成结构清晰、2 到 3 层深度的思维导图 Markdown 列表：\n\n${userInput.trim() || '（请提供待转换的文字内容）'}`;
    } else {
      instruction = userInput.trim() || `请针对“${topicTitle}”延伸相关思维分支。`;
    }

    const userPrompt =
      task === 'organize-to-new-file'
        ? [
            `【原始画布名称】${sheet.title}（共 ${Object.keys(sheet.topics).length} 个节点）`,
            snapshotImagePath ? `【合并截图本地文件路径】${snapshotImagePath}` : '',
            '',
            '【手绘涂鸦空间语义分析】',
            inkAnalysisMarkdown?.trim() || '（当前画布上没有手绘涂鸦图层）',
            '',
            '【完整思维导图原始大纲】',
            fullSheetMd,
            '',
            '【整理任务指令】',
            instruction,
          ]
            .filter((line) => line !== undefined)
            .join('\n')
        : [
            `【思维导图路径】${breadcrumb}`,
            `【当前选中节点】${topicTitle}`,
            topic?.note?.trim() ? `【节点备注】${topic.note.trim()}` : '',
            topic?.link?.url ? `【节点链接】${topic.link.url}` : '',
            '',
            '【当前分支现有内容】',
            subtreeMd,
            '',
            '【任务指令】',
            instruction,
          ]
            .filter((line) => line !== undefined)
            .join('\n');

    const handoffText = `${systemPrompt}\n\n---\n\n${userPrompt}`;
    return { systemPrompt, userPrompt, handoffText };
  }

  const systemPrompt =
    task === 'organize-to-new-file'
      ? [
          'You are a senior visual thinking architect and multimodal mind map organizer for Jotbrink.',
          'Your task is to read the "Original Mind Map Outline" + "Hand-Drawn Canvas Ink Annotations (including merged snapshot and spatial enclosure/arrow analysis)" and synthesize a cleaner, non-redundant new mind map.',
          'Output ONLY clean Markdown (optional `# New Mind Map Title` on line 1, followed exclusively by 2-space indented `- ` bullet lists) with no preamble or closing remarks.',
          'Organizing principles:',
          '- Prioritize topics enclosed by hand-drawn circles or boxes and group them cleanly together',
          '- Convert hand-drawn arrows into clear sequential stages, causal flows, or dependencies',
          '- Preserve valuable links `[Title](https://...)`, important `#tags`, and `[ ] ` action items',
          '- Deduplicate thoughtfully and keep a clean 2–4 level hierarchy',
          '- Respond in clear, concise English',
          customSystemNote?.trim() ? `Additional preference: ${customSystemNote.trim()}` : '',
        ]
          .filter(Boolean)
          .join('\n')
      : [
          'You are the Jotbrink mind mapping assistant.',
          'Output ONLY a clean multi-level Markdown bullet list (`- `) with no intro or outro text.',
          'Formatting rules:',
          '- Use 2-space indentation for child levels (e.g. `- Main point` then `  - Subpoint`)',
          '- Mark actionable tasks with `[ ] ` (e.g. `- [ ] Finalize prototype #design`)',
          '- Format references as `[Title](https://...)`',
          '- Add detailed notes on the following indented line as `  > Note text`',
          '- Respond in clear, concise English',
          customSystemNote?.trim() ? `Additional preference: ${customSystemNote.trim()}` : '',
        ]
          .filter(Boolean)
          .join('\n');

  let instruction = '';
  if (task === 'organize-to-new-file') {
    instruction = `Synthesize the full mind map outline and hand-drawn ink annotations below into a clean, well-structured new mind map in Markdown (start line 1 with \`# New Title\`, then multi-level \`-\` bullets).${userInput.trim() ? `\nAdditional organizing goal: ${userInput.trim()}` : ''}`;
  } else if (task === 'expand') {
    instruction = `Brainstorm 4 to 6 distinct, insightful subtopics for the selected topic "${topicTitle}", each with 2 to 3 concrete supporting points.${userInput.trim() ? `\nDirection: ${userInput.trim()}` : ''}`;
  } else if (task === 'action-plan') {
    instruction = `Break "${topicTitle}" down into ordered execution phases and concrete checkable tasks (prefix tasks with \`[ ] \` and relevant \`#tags\`).${userInput.trim() ? `\nConstraints: ${userInput.trim()}` : ''}`;
  } else if (task === 'summarize') {
    instruction = `Read the branch structure and content below and distill 3 to 5 crisp key takeaways and recommended next steps.${userInput.trim() ? `\nSummary style: ${userInput.trim()}` : ''}`;
  } else if (task === 'text-to-map') {
    instruction = `Structure the raw source material below into a clear 2–3 level mind map Markdown list:\n\n${userInput.trim() || '(Please provide source text to convert)'}`;
  } else {
    instruction = userInput.trim() || `Expand related ideas and subtopics for "${topicTitle}".`;
  }

  const userPrompt =
    task === 'organize-to-new-file'
      ? [
          `[Source Sheet] ${sheet.title} (${Object.keys(sheet.topics).length} topics)`,
          snapshotImagePath ? `[Merged Snapshot Local Path] ${snapshotImagePath}` : '',
          '',
          '[Spatial Ink Annotation Analysis]',
          inkAnalysisMarkdown?.trim() || '(No hand-drawn ink layers on this sheet)',
          '',
          '[Full Mind Map Outline]',
          fullSheetMd,
          '',
          '[Organizing Instruction]',
          instruction,
        ]
          .filter((line) => line !== undefined)
          .join('\n')
      : [
          `[Mind Map Path] ${breadcrumb}`,
          `[Selected Topic] ${topicTitle}`,
          topic?.note?.trim() ? `[Topic Note] ${topic.note.trim()}` : '',
          topic?.link?.url ? `[Topic Link] ${topic.link.url}` : '',
          '',
          '[Current Branch Content]',
          subtreeMd,
          '',
          '[Task Instruction]',
          instruction,
        ]
          .filter((line) => line !== undefined)
          .join('\n');

  const handoffText = `${systemPrompt}\n\n---\n\n${userPrompt}`;
  return { systemPrompt, userPrompt, handoffText };
}
