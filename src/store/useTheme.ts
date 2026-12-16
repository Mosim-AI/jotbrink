import { useEffect, useMemo, useRef } from 'react';
import { applyFontToDocument } from '../core/fonts';
import { getAllThemes, getThemeById, type MindMapTheme } from '../core/themes';
import { applyUiChromeThemeToDocument } from '../core/uiChromeTheme';
import { useSettingsStore } from './useSettingsStore';
import { useWorkbookStore } from './useWorkbookStore';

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

/** Wave 3 F3: 於根元件單次呼叫，將選定字體與自訂 @font-face 同步至文件並於切換後重算節點尺寸 */
export function useSyncDocumentTypography(): void {
  const fontPreference = useSettingsStore((s) => s.settings.fontPreference);
  const fontCustomFamilyName = useSettingsStore((s) => s.settings.fontCustomFamilyName);
  const customFonts = useSettingsStore((s) => s.customFonts);
  const prevStackRef = useRef<string | null>(null);

  useEffect(() => {
    const stack = applyFontToDocument(
      { fontPreference, fontCustomFamilyName },
      customFonts
    );
    if (prevStackRef.current !== null && prevStackRef.current !== stack) {
      useWorkbookStore.getState().clearMeasuredSizes();
    }
    prevStackRef.current = stack;

    // Also re-measure once webfont finishes downloading (if document.fonts is available)
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      let cancelled = false;
      void document.fonts.ready.then(() => {
        if (!cancelled && fontPreference?.startsWith('custom:')) {
          useWorkbookStore.getState().clearMeasuredSizes();
        }
      });
      return () => {
        cancelled = true;
      };
    }
  }, [fontPreference, fontCustomFamilyName, customFonts]);
}
