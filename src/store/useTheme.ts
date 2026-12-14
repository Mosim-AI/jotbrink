import { useEffect, useMemo } from 'react';
import { getAllThemes, getThemeById, type MindMapTheme } from '../core/themes';
import { applyUiChromeThemeToDocument } from '../core/uiChromeTheme';
import { useSettingsStore } from './useSettingsStore';

export function useAllThemes(): MindMapTheme[] {
  const customThemes = useSettingsStore((s) => s.settings.customThemes);
  return useMemo(() => getAllThemes(customThemes), [customThemes]);
}

export function useCustomThemes(): MindMapTheme[] {
  const customThemes = useSettingsStore((s) => s.settings.customThemes);
  return useMemo(() => customThemes ?? [], [customThemes]);
}

/** 畫布與節點渲染用的作用中主題（開啟色票產生器時同步顯示即時預覽） */
export function useResolvedTheme(themeId: string): MindMapTheme {
  const customThemes = useSettingsStore((s) => s.settings.customThemes);
  const previewTheme = useSettingsStore((s) => s.previewTheme);
  return useMemo(() => {
    if (previewTheme) {
      return previewTheme;
    }
    return getThemeById(themeId, customThemes);
  }, [themeId, customThemes, previewTheme]);
}

/**
 * Phase 15 (選項 1): 計算外圍整體 UI 介面配色主題（純計算，可安全於多元件呼叫）。
 * - 預設 syncUiChromeWithTheme = true：自動跟隨目前畫布主題（與色票產生器預覽）一體連動。
 * - 若使用者選擇鎖定外殼配色（syncUiChromeWithTheme = false）：維持所選 lockedUiThemeId。
 */
export function useUiChromeTheme(canvasThemeId: string): MindMapTheme {
  const customThemes = useSettingsStore((s) => s.settings.customThemes);
  const previewTheme = useSettingsStore((s) => s.previewTheme);
  const syncWithCanvas = useSettingsStore((s) => s.settings.syncUiChromeWithTheme ?? true);
  const lockedUiThemeId = useSettingsStore((s) => s.settings.lockedUiThemeId ?? 'rainbow-light');

  return useMemo(() => {
    if (previewTheme && syncWithCanvas) {
      return previewTheme;
    }
    if (syncWithCanvas) {
      return getThemeById(canvasThemeId, customThemes);
    }
    return getThemeById(lockedUiThemeId, customThemes);
  }, [canvasThemeId, customThemes, previewTheme, syncWithCanvas, lockedUiThemeId]);
}

/** 於根元件 App.tsx 單次呼叫，將外圍 UI 主題即時同步至 documentElement CSS 變數 */
export function useSyncDocumentUiChrome(uiTheme: MindMapTheme): void {
  useEffect(() => {
    applyUiChromeThemeToDocument(uiTheme);
  }, [uiTheme]);
}
