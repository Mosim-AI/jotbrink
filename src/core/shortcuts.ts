/**
 * Phase 15 Part B: Centralized Cross-Platform Keyboard Shortcut Engine.
 * - Uses physical `KeyboardEvent.code` first (fixing macOS Option+Letter producing Ω/ø/∂/ƒ).
 * - Semantic `Mod` modifier maps to Ctrl on Windows/Linux and ⌘ on macOS.
 * - Guards browser/OS reserved combos, IME composition (`isComposing`), and same-scope conflicts.
 */

import { getActiveLocale, type ResolvedLocale } from '../i18n/core';
import { t, type TranslationKey } from '../i18n/messages';

export type ShortcutCategory = 'editing' | 'navigation' | 'ink';
export type ShortcutScope = 'global' | 'canvas' | 'ink';

export type ShortcutActionId =
  // Editing
  | 'topic.addChild'
  | 'topic.addSibling'
  | 'topic.edit'
  | 'topic.delete'
  | 'topic.toggleCollapse'
  | 'topic.detachFloating'
  | 'topic.startRelationship'
  | 'topic.reorderUp'
  | 'topic.reorderDown'
  | 'topic.flipLogicSide'
  | 'topic.toggleLogicDirection'
  | 'topic.selectAll'
  | 'edit.undo'
  | 'edit.redo'
  // Navigation & Panels
  | 'app.commandPalette'
  | 'app.search'
  | 'app.toggleOutline'
  | 'app.toggleAgent'
  | 'app.toggleHistory'
  | 'app.toggleZen'
  | 'app.togglePitch'
  | 'app.drillDown'
  | 'app.toggleSplitWorkbook'
  | 'app.toggleSplitNote'
  | 'view.expandAll'
  | 'view.collapseAll'
  | 'view.fitCanvas'
  | 'view.zoomIn'
  | 'view.zoomOut'
  // Ink Drawing Mode
  | 'ink.toggleMode'
  | 'ink.toolPen'
  | 'ink.toolLine'
  | 'ink.toolCircle'
  | 'ink.toolRect'
  | 'ink.toolEraser';

export interface ShortcutDefinition {
  id: ShortcutActionId;
  category: ShortcutCategory;
  scope: ShortcutScope;
  label: string;
  description: string;
  defaultCombo: string;
  /** Optional secondary built-in aliases active ONLY when the user has NOT customized this action */
  fallbackDefaultCombos?: string[];
  /** Allows bare single-key bindings (without Ctrl/Alt) when recording */
  allowSingleKey?: boolean;
}

export interface FixedShortcutReferenceItem {
  combo: string;
  label: string;
  description: string;
}

export const SHORTCUT_CATEGORY_LABELS: Record<ShortcutCategory, string> = {
  editing: '節點與大綱編輯',
  navigation: '視圖、面板與導覽',
  ink: '畫筆塗鴉模式',
};

export const SHORTCUT_DEFINITIONS: ShortcutDefinition[] = [
  // ── Editing ──
  {
    id: 'topic.addChild',
    category: 'editing',
    scope: 'canvas',
    label: '新增子主題',
    description: '於目前選中節點下方新增一個子主題並進入輸入',
    defaultCombo: 'Tab',
    allowSingleKey: true,
  },
  {
    id: 'topic.addSibling',
    category: 'editing',
    scope: 'canvas',
    label: '新增同層主題',
    description: '於目前節點同層新增兄弟主題（搭配 Shift 插在上方）',
    defaultCombo: 'Enter',
    allowSingleKey: true,
  },
  {
    id: 'topic.edit',
    category: 'editing',
    scope: 'canvas',
    label: '編輯節點標題',
    description: '讓目前選中節點立即進入文字編輯狀態',
    defaultCombo: 'F2',
    allowSingleKey: true,
  },
  {
    id: 'topic.delete',
    category: 'editing',
    scope: 'canvas',
    label: '刪除選中項目',
    description: '刪除選中的節點、關聯線或塗鴉圖層',
    defaultCombo: 'Delete',
    fallbackDefaultCombos: ['Backspace'],
    allowSingleKey: true,
  },
  {
    id: 'topic.toggleCollapse',
    category: 'editing',
    scope: 'canvas',
    label: '收合／展開分支',
    description: '摺疊或展開目前選中節點的子樹',
    defaultCombo: '/',
    allowSingleKey: true,
  },
  {
    id: 'topic.detachFloating',
    category: 'editing',
    scope: 'canvas',
    label: '脫離為自由主題',
    description: '將目前節點連同子樹脫離父節點成為獨立自由主題',
    defaultCombo: 'Alt+D',
  },
  {
    id: 'topic.startRelationship',
    category: 'editing',
    scope: 'canvas',
    label: '拉出關聯線',
    description: '從選中節點拉出指向另一節點的 MindNode 風格關聯曲線',
    defaultCombo: 'Mod+L',
    fallbackDefaultCombos: ['Alt+L'],
  },
  {
    id: 'topic.reorderUp',
    category: 'editing',
    scope: 'canvas',
    label: '同層節點上移',
    description: '將目前選中節點在同層順序中向上移動一格',
    defaultCombo: 'Alt+ArrowUp',
  },
  {
    id: 'topic.reorderDown',
    category: 'editing',
    scope: 'canvas',
    label: '同層節點下移',
    description: '將目前選中節點在同層順序中向下移動一格',
    defaultCombo: 'Alt+ArrowDown',
  },
  {
    id: 'topic.flipLogicSide',
    category: 'editing',
    scope: 'canvas',
    label: '邏輯圖：單支左右翻轉',
    description: '在邏輯圖模式將選中分支獨立翻轉至另一側',
    defaultCombo: 'Alt+F',
  },
  {
    id: 'topic.toggleLogicDirection',
    category: 'editing',
    scope: 'canvas',
    label: '邏輯圖：全圖左右翻轉',
    description: '在向右邏輯圖與向左邏輯圖之間一鍵切換',
    defaultCombo: 'Alt+Shift+F',
  },
  {
    id: 'topic.selectAll',
    category: 'editing',
    scope: 'canvas',
    label: '全選目前畫布節點',
    description: '一次選取目前畫布內的所有主題進行批次樣式修改',
    defaultCombo: 'Mod+A',
  },
  {
    id: 'edit.undo',
    category: 'editing',
    scope: 'canvas',
    label: '復原（Undo）',
    description: '還原上一步心智圖或塗鴉修改',
    defaultCombo: 'Mod+Z',
  },
  {
    id: 'edit.redo',
    category: 'editing',
    scope: 'canvas',
    label: '重做（Redo）',
    description: '重做剛才復原的步驟',
    defaultCombo: 'Mod+Shift+Z',
    fallbackDefaultCombos: ['Mod+Y'],
  },

  // ── Navigation & Panels ──
  {
    id: 'app.commandPalette',
    category: 'navigation',
    scope: 'global',
    label: '開啟指令面板',
    description: '快速搜尋並執行全部架構、主題、檢視與工具指令',
    defaultCombo: 'Mod+K',
  },
  {
    id: 'app.search',
    category: 'navigation',
    scope: 'canvas',
    label: '搜尋與篩選',
    description: '聚焦左側綱要即時過濾或開啟浮動搜尋條',
    defaultCombo: 'Mod+F',
  },
  {
    id: 'app.toggleOutline',
    category: 'navigation',
    scope: 'global',
    label: '收合／展開左側綱要面板',
    description: '切換左側「綱要／圖層／標籤」導覽側邊欄',
    defaultCombo: 'Alt+O',
  },
  {
    id: 'app.toggleAgent',
    category: 'navigation',
    scope: 'global',
    label: '開關右側 AI 助理面板',
    description: '開啟或關閉 AI Agent 派工與 MCP 橋接面板',
    defaultCombo: 'Alt+A',
  },
  {
    id: 'app.toggleHistory',
    category: 'navigation',
    scope: 'global',
    label: '開關版本歷史抽屜',
    description: '檢視或還原自動安全備份與手動版本快照',
    defaultCombo: 'Alt+H',
  },
  {
    id: 'app.toggleZen',
    category: 'navigation',
    scope: 'global',
    label: '切換專注模式（Zen）',
    description: '隱藏全部工具列與側欄，全心專注畫布思考',
    defaultCombo: 'Alt+Z',
  },
  {
    id: 'app.togglePitch',
    category: 'navigation',
    scope: 'global',
    label: '進入／離開演說模式',
    description: '以簡報幻燈片視角逐層展示心智圖內容',
    defaultCombo: 'F5',
    allowSingleKey: true,
  },
  {
    id: 'app.drillDown',
    category: 'navigation',
    scope: 'global',
    label: '聚焦選中分支（Drill-Down）',
    description: '只聚焦顯示目前選中分支；再按一次或 Shift 退出聚焦',
    defaultCombo: 'F6',
    allowSingleKey: true,
  },
  {
    id: 'app.toggleSplitWorkbook',
    category: 'navigation',
    scope: 'global',
    label: '雙檔左右並排切換',
    description: '同時開啟兩份心智圖並排對照編輯',
    defaultCombo: 'Alt+S',
  },
  {
    id: 'app.toggleSplitNote',
    category: 'navigation',
    scope: 'global',
    label: '右側 Markdown 筆記並排',
    description: '於右側開啟所選節點的 WYSIWYG 筆記編輯窗格',
    defaultCombo: 'Alt+N',
  },
  {
    id: 'view.expandAll',
    category: 'navigation',
    scope: 'global',
    label: '全部展開分支',
    description: '一鍵展開目前畫布的所有摺疊節點',
    defaultCombo: 'Alt+Shift+E',
  },
  {
    id: 'view.collapseAll',
    category: 'navigation',
    scope: 'global',
    label: '全部收合分支',
    description: '一鍵收合至第一層主幹以快速總覽',
    defaultCombo: 'Alt+Shift+C',
  },
  {
    id: 'view.fitCanvas',
    category: 'navigation',
    scope: 'canvas',
    label: '畫布適應視窗置中',
    description: '自動縮放並將整張心智圖置中顯示',
    defaultCombo: 'Mod+0',
  },
  {
    id: 'view.zoomIn',
    category: 'navigation',
    scope: 'canvas',
    label: '放大畫布',
    description: '以視口中心放大畫布顯示比例',
    defaultCombo: 'Mod+=',
  },
  {
    id: 'view.zoomOut',
    category: 'navigation',
    scope: 'canvas',
    label: '縮小畫布',
    description: '以視口中心縮小畫布顯示比例',
    defaultCombo: 'Mod+-',
  },

  // ── Ink Drawing Mode ──
  {
    id: 'ink.toggleMode',
    category: 'ink',
    scope: 'canvas',
    label: '進入／退出塗鴉模式',
    description: '開啟 PureRef 風格自由手繪批註，退出自動打包為圖層',
    defaultCombo: 'Mod+Shift+D',
    fallbackDefaultCombos: ['Alt+P'],
  },
  {
    id: 'ink.toolPen',
    category: 'ink',
    scope: 'ink',
    label: '塗鴉工具：畫筆',
    description: '僅於塗鴉模式內生效（同時相容數字鍵 1）',
    defaultCombo: 'B',
    fallbackDefaultCombos: ['1'],
    allowSingleKey: true,
  },
  {
    id: 'ink.toolLine',
    category: 'ink',
    scope: 'ink',
    label: '塗鴉工具：直線／箭頭',
    description: '僅於塗鴉模式內生效（同時相容數字鍵 2）',
    defaultCombo: 'L',
    fallbackDefaultCombos: ['2'],
    allowSingleKey: true,
  },
  {
    id: 'ink.toolCircle',
    category: 'ink',
    scope: 'ink',
    label: '塗鴉工具：圓圈',
    description: '僅於塗鴉模式內生效（同時相容數字鍵 3）',
    defaultCombo: 'C',
    fallbackDefaultCombos: ['3'],
    allowSingleKey: true,
  },
  {
    id: 'ink.toolRect',
    category: 'ink',
    scope: 'ink',
    label: '塗鴉工具：方格',
    description: '僅於塗鴉模式內生效（同時相容數字鍵 4）',
    defaultCombo: 'R',
    fallbackDefaultCombos: ['4'],
    allowSingleKey: true,
  },
  {
    id: 'ink.toolEraser',
    category: 'ink',
    scope: 'ink',
    label: '塗鴉工具：橡皮擦',
    description: '僅於塗鴉模式內生效（同時相容數字鍵 5；按住 Ctrl 臨時擦除）',
    defaultCombo: 'E',
    fallbackDefaultCombos: ['5'],
    allowSingleKey: true,
  },
];

export const FIXED_SHORTCUT_REFERENCE: FixedShortcutReferenceItem[] = [
  { combo: 'Esc', label: '退出模式／關閉彈窗／取消選取', description: '萬能逃生鍵（固定保留）' },
  { combo: '↑ ↓ ← →', label: '畫布節點空間導覽', description: '依空間方向移動選取焦點' },
  { combo: 'Space', label: '按住拖曳平移畫布／單擊編輯標題', description: '手勢狀態鍵（固定保留）' },
  { combo: 'Mod+C / Mod+X / Mod+V', label: '複製／剪下／貼上圖片或連結', description: '系統原生剪貼簿（Ctrl+V 新增為子節點；Mod+Shift+V 直接附掛圖片或單一連結／推文）' },
  { combo: 'Alt+1 / 2 / 3', label: '展開至第 1～3 層分支', description: '快速層級收展' },
  { combo: '塗鴉中按住 Ctrl', label: '臨時切換橡皮擦', description: '放開立即切回原畫筆（PureRef 手感）' },
];

const SHORTCUT_DEF_MAP = new Map<ShortcutActionId, ShortcutDefinition>(
  SHORTCUT_DEFINITIONS.map((d) => [d.id, d])
);

const SHORTCUT_CATEGORY_KEYS: Record<ShortcutCategory, TranslationKey> = {
  editing: 'shortcut.category.editing',
  navigation: 'shortcut.category.navigation',
  ink: 'shortcut.category.ink',
};

export function getShortcutCategoryLabel(
  category: ShortcutCategory,
  locale: ResolvedLocale = getActiveLocale()
): string {
  return t(SHORTCUT_CATEGORY_KEYS[category], undefined, locale);
}

export function getShortcutLabel(
  actionId: ShortcutActionId,
  locale: ResolvedLocale = getActiveLocale()
): string {
  return t(`shortcut.action.${actionId}.label` as TranslationKey, undefined, locale);
}

export function getShortcutDescription(
  actionId: ShortcutActionId,
  locale: ResolvedLocale = getActiveLocale()
): string {
  return t(`shortcut.action.${actionId}.desc` as TranslationKey, undefined, locale);
}

export function getFixedShortcutReference(
  locale: ResolvedLocale = getActiveLocale()
): FixedShortcutReferenceItem[] {
  return [
    {
      combo: 'Esc',
      label: t('shortcut.fixed.esc.label', undefined, locale),
      description: t('shortcut.fixed.esc.desc', undefined, locale),
    },
    {
      combo: '↑ ↓ ← →',
      label: t('shortcut.fixed.arrows.label', undefined, locale),
      description: t('shortcut.fixed.arrows.desc', undefined, locale),
    },
    {
      combo: 'Space',
      label: t('shortcut.fixed.space.label', undefined, locale),
      description: t('shortcut.fixed.space.desc', undefined, locale),
    },
    {
      combo: 'Mod+C / Mod+X / Mod+V',
      label: t('shortcut.fixed.clipboard.label', undefined, locale),
      description: t('shortcut.fixed.clipboard.desc', undefined, locale),
    },
    {
      combo: 'Alt+1 / 2 / 3',
      label: t('shortcut.fixed.depth.label', undefined, locale),
      description: t('shortcut.fixed.depth.desc', undefined, locale),
    },
    {
      combo: t('shortcut.fixed.holdCtrlInk.combo', undefined, locale),
      label: t('shortcut.fixed.holdCtrlInk.label', undefined, locale),
      description: t('shortcut.fixed.holdCtrlInk.desc', undefined, locale),
    },
  ];
}

const BROWSER_RESERVED_COMBO_KEYS: Record<string, TranslationKey> = {
  'Mod+W': 'shortcut.reserved.Mod+W',
  'Mod+N': 'shortcut.reserved.Mod+N',
  'Mod+T': 'shortcut.reserved.Mod+T',
  'Mod+Shift+T': 'shortcut.reserved.Mod+Shift+T',
  'Mod+Tab': 'shortcut.reserved.Mod+Tab',
  'Mod+Shift+Tab': 'shortcut.reserved.Mod+Shift+Tab',
  'Mod+Q': 'shortcut.reserved.Mod+Q',
  'Mod+R': 'shortcut.reserved.Mod+R',
  'Mod+Shift+R': 'shortcut.reserved.Mod+Shift+R',
  'Alt+F4': 'shortcut.reserved.Alt+F4',
  'Mod+C': 'shortcut.reserved.Mod+C',
  'Mod+X': 'shortcut.reserved.Mod+X',
  'Mod+V': 'shortcut.reserved.Mod+V',
  'Mod+Shift+V': 'shortcut.reserved.Mod+Shift+V',
  Escape: 'shortcut.reserved.Escape',
};

const CODE_TO_CANONICAL_KEY: Record<string, string> = {
  Space: 'Space',
  Enter: 'Enter',
  NumpadEnter: 'Enter',
  Tab: 'Tab',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Escape: 'Escape',
  ArrowUp: 'ArrowUp',
  ArrowDown: 'ArrowDown',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
  Slash: '/',
  NumpadDivide: '/',
  Equal: '=',
  NumpadAdd: '=',
  Minus: '-',
  NumpadSubtract: '-',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Backquote: '`',
  Comma: ',',
  Period: '.',
  Semicolon: ';',
  Quote: "'",
};

const MODIFIER_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'OS', 'AltGraph']);

export function detectMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const plat = nav.userAgentData?.platform || navigator.platform || navigator.userAgent || '';
  return /mac|iphone|ipad|ipod/i.test(plat);
}

/**
 * 將實體 KeyboardEvent.code 或 fallback key 正規化為標準鍵名（如 KeyD -> D, Slash -> /, F2 -> F2）。
 * 優先採用 e.code 可徹底解決 macOS Option+字母 產生 Ω/ø/∂/ƒ 導致快捷鍵失效的問題。
 */
export function normalizeKeyFromEvent(e: Pick<KeyboardEvent, 'key' | 'code'>): string | null {
  if (e.key && MODIFIER_KEYS.has(e.key)) return null;

  const code = e.code || '';
  if (code) {
    if (/^Key([A-Z])$/.test(code)) return code.slice(3);
    if (/^Digit([0-9])$/.test(code)) return code.slice(5);
    if (/^Numpad([0-9])$/.test(code)) return code.slice(6);
    if (/^F([1-9]|1[0-2])$/.test(code)) return code;
    if (CODE_TO_CANONICAL_KEY[code]) return CODE_TO_CANONICAL_KEY[code];
  }

  const rawKey = e.key || '';
  if (!rawKey) return null;
  if (rawKey === ' ') return 'Space';
  if (rawKey === '+') return '=';
  if (rawKey.length === 1) return rawKey.toUpperCase();
  if (/^F([1-9]|1[0-2])$/i.test(rawKey)) return rawKey.toUpperCase();
  if (['Tab', 'Enter', 'Backspace', 'Delete', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(rawKey)) {
    return rawKey;
  }
  return null;
}

export function normalizeComboString(raw: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const parts = raw
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;

  let mod = false;
  let alt = false;
  let shift = false;
  let mainKey: string | null = null;

  for (const part of parts) {
    const low = part.toLowerCase();
    if (low === 'mod' || low === 'ctrl' || low === 'control' || low === 'cmd' || low === 'meta' || low === '⌘') {
      mod = true;
    } else if (low === 'alt' || low === 'option' || low === 'opt' || low === '⌥') {
      alt = true;
    } else if (low === 'shift' || low === '⇧') {
      shift = true;
    } else {
      mainKey =
        part === '+'
          ? '='
          : part.length === 1
            ? part.toUpperCase()
            : /^f([1-9]|1[0-2])$/i.test(part)
              ? part.toUpperCase()
              : part;
    }
  }

  if (!mainKey) return null;
  const tokens: string[] = [];
  if (mod) tokens.push('Mod');
  if (alt) tokens.push('Alt');
  if (shift) tokens.push('Shift');
  tokens.push(mainKey);
  return tokens.join('+');
}

export function eventToCanonicalCombo(
  e: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>
): string | null {
  const key = normalizeKeyFromEvent(e);
  if (!key) return null;

  const tokens: string[] = [];
  if (e.ctrlKey || e.metaKey) tokens.push('Mod');
  if (e.altKey) tokens.push('Alt');
  // Avoid spurious Shift on '+' / '?' only when user explicitly pressed Shift with letter/arrow/F-key/etc.
  if (e.shiftKey) tokens.push('Shift');
  tokens.push(key);
  return tokens.join('+');
}

export function getShortcutDefinition(actionId: ShortcutActionId): ShortcutDefinition {
  const def = SHORTCUT_DEF_MAP.get(actionId);
  if (!def) throw new Error(`Unknown shortcut actionId: ${actionId}`);
  return def;
}

export function getEffectiveShortcutCombo(
  actionId: ShortcutActionId,
  customKeybindings?: Record<string, string>
): string {
  const override = customKeybindings?.[actionId];
  const norm = override ? normalizeComboString(override) : null;
  return norm ?? getShortcutDefinition(actionId).defaultCombo;
}

export function isShortcutCustomized(
  actionId: ShortcutActionId,
  customKeybindings?: Record<string, string>
): boolean {
  const override = customKeybindings?.[actionId];
  if (!override) return false;
  const norm = normalizeComboString(override);
  return Boolean(norm && norm !== getShortcutDefinition(actionId).defaultCombo);
}

/**
 * 判斷瀏覽器 KeyboardEvent 是否命中指定動作（自動套用使用者自訂覆寫、e.code 跨平台比對與預設相容別名）。
 */
export function matchesShortcutEvent(
  e: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'isComposing'>,
  actionId: ShortcutActionId,
  customKeybindings?: Record<string, string>,
  options?: { allowExtraShift?: boolean }
): boolean {
  if (e.isComposing) return false;
  const pressed = eventToCanonicalCombo(e);
  if (!pressed) return false;

  const def = getShortcutDefinition(actionId);
  const customized = isShortcutCustomized(actionId, customKeybindings);
  const activeCombo = getEffectiveShortcutCombo(actionId, customKeybindings);

  const candidates = customized
    ? [activeCombo]
    : [activeCombo, ...(def.fallbackDefaultCombos ?? [])];

  for (const target of candidates) {
    if (pressed === target) return true;
    // Special case: e.g. Shift+Enter for addSibling before, or Shift+F6 for exitDrillDown
    if (options?.allowExtraShift && !target.includes('Shift+')) {
      const targetWithShift = normalizeComboString(`Shift+${target}`);
      if (targetWithShift && pressed === targetWithShift) return true;
    }
    // Keyboard '+' often requires Shift on US/ZH layouts (e.g. Mod+Shift+=)
    if (target === 'Mod+=' && pressed === 'Mod+Shift+=') return true;
  }

  return false;
}

export function checkReservedBrowserCombo(
  combo: string,
  locale: ResolvedLocale = getActiveLocale()
): string | null {
  const norm = normalizeComboString(combo);
  if (!norm) return t('shortcut.reserved.invalid', undefined, locale);
  const key = BROWSER_RESERVED_COMBO_KEYS[norm];
  return key ? t(key, undefined, locale) : null;
}

function scopesCanConflict(a: ShortcutScope, b: ShortcutScope): boolean {
  if (a === b) return true;
  if (a === 'global' || b === 'global') return true;
  return false;
}

export function findShortcutConflicts(
  actionId: ShortcutActionId,
  candidateCombo: string,
  customKeybindings?: Record<string, string>
): ShortcutDefinition[] {
  const norm = normalizeComboString(candidateCombo);
  if (!norm) return [];
  const sourceDef = getShortcutDefinition(actionId);

  return SHORTCUT_DEFINITIONS.filter((other) => {
    if (other.id === actionId) return false;
    if (!scopesCanConflict(sourceDef.scope, other.scope)) return false;
    const otherCombo = getEffectiveShortcutCombo(other.id, customKeybindings);
    return otherCombo === norm;
  });
}

export function formatShortcutDisplay(combo: string, isMac: boolean = detectMacPlatform()): string {
  const norm = normalizeComboString(combo);
  if (!norm) return combo;

  const parts = norm.split('+');
  const mapped = parts.map((p) => {
    if (p === 'Mod') return isMac ? '⌘' : 'Ctrl';
    if (p === 'Alt') return isMac ? '⌥' : 'Alt';
    if (p === 'Shift') return isMac ? '⇧' : 'Shift';
    if (p === 'ArrowUp') return '↑';
    if (p === 'ArrowDown') return '↓';
    if (p === 'ArrowLeft') return '←';
    if (p === 'ArrowRight') return '→';
    if (p === '=') return '+';
    if (p === 'Delete') return isMac ? '⌫' : 'Del';
    if (p === 'Backspace') return '⌫';
    return p;
  });

  return isMac ? mapped.join(' ') : mapped.join('+');
}

export function getShortcutDisplayForAction(
  actionId: ShortcutActionId,
  customKeybindings?: Record<string, string>,
  isMac: boolean = detectMacPlatform()
): string {
  return formatShortcutDisplay(getEffectiveShortcutCombo(actionId, customKeybindings), isMac);
}
