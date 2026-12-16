import type { Workbook } from '../core/types';
import { t } from '../i18n/messages';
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
    typeof parsed.sheets[0].rootTopicId !== 'string' ||
    !parsed.sheets[0].topics ||
    typeof parsed.sheets[0].topics !== 'object'
  ) {
    throw new Error(t('io.jsonInvalid'));
  }

  const now = Date.now();
  return {
    id: parsed.id || `wb_${now}`,
    name: parsed.name || t('workbook.importedJson'),
    schemaVersion: 1,
    createdAt: parsed.createdAt || now,
    updatedAt: now,
    linkSettings: parsed.linkSettings ?? {
      displayMode: 'inherit',
      thumbnailSize: 'inherit',
    },
    activeSheetId: parsed.activeSheetId || parsed.sheets[0].id,
    sheets: parsed.sheets,
    ...(parsed.extensions && typeof parsed.extensions === 'object'
      ? { extensions: parsed.extensions }
      : {}),
  };
}
