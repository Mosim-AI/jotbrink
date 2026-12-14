import type { Workbook } from '../core/types';
import { downloadTextFile } from './exportSvg';

export function exportWorkbookToJson(workbook: Workbook): void {
  const safeName = workbook.name.replace(/[<>:"/\\|?*]+/g, '_').trim() || 'jotbrink';
  const payload = JSON.stringify(workbook, null, 2);
  downloadTextFile(payload, `${safeName}.jotbrink.json`, 'application/json;charset=utf-8');
}

export function parseWorkbookFromJson(raw: string): Workbook {
  const parsed = JSON.parse(raw) as Partial<Workbook>;
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !Array.isArray(parsed.sheets) ||
    parsed.sheets.length === 0 ||
    !parsed.sheets[0].rootTopicId ||
    !parsed.sheets[0].topics
  ) {
    throw new Error('檔案格式不正確，請選擇有效的 Jotbrink JSON 檔案');
  }

  const now = Date.now();
  return {
    id: parsed.id || `wb_${now}`,
    name: parsed.name || '匯入的心智圖',
    schemaVersion: 1,
    createdAt: parsed.createdAt || now,
    updatedAt: now,
    linkSettings: parsed.linkSettings ?? {
      displayMode: 'inherit',
      thumbnailSize: 'inherit',
    },
    activeSheetId: parsed.activeSheetId || parsed.sheets[0].id,
    sheets: parsed.sheets,
  };
}
