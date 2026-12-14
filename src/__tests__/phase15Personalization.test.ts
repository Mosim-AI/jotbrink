import { describe, expect, it } from 'vitest';
import { mergeGlobalSettings } from '../core/linkDisplay';
import {
  checkReservedBrowserCombo,
  findShortcutConflicts,
  formatShortcutDisplay,
  getEffectiveShortcutCombo,
  matchesShortcutEvent,
  SHORTCUT_DEFINITIONS,
} from '../core/shortcuts';
import { deriveThemeFromPalette, getContrastRatio } from '../core/themeGenerator';
import { BUILTIN_THEMES, sanitizeCustomTheme } from '../core/themes';
import { computeUiChromeCssVars } from '../core/uiChromeTheme';

describe('Phase 15 — Full-UI Chrome Theme Engine & Centralized Customizable Shortcuts', () => {
  it('derives complete Tailwind v4 indigo/slate CSS variables and guarantees WCAG white-text contrast on primary buttons', () => {
    const botanical = BUILTIN_THEMES.find((t) => t.id === 'botanical-light')!;
    const computed = computeUiChromeCssVars(botanical);

    expect(computed.vars['--color-indigo-600']).toBeDefined();
    expect(computed.vars['--color-slate-900']).toBeDefined();
    expect(computed.vars['--mf-ui-surface']).toBeDefined();
    expect(computed.vars['--mf-ui-accent']).toBeDefined();
    expect(getContrastRatio(computed.vars['--color-indigo-600'], '#FFFFFF')).toBeGreaterThanOrEqual(
      4.5
    );

    // Even an ultra-bright neon yellow uiAccent must auto-darken primary button 600 for crisp white text
    const yellowCustom = deriveThemeFromPalette({
      palette: ['#FFE066', '#FFD166', '#06D6A0'],
      isDark: false,
      name: 'Bright Yellow Test',
    });
    const extreme = computeUiChromeCssVars({
      ...yellowCustom,
      uiAccent: '#FFE066',
      uiSurface: '#FFFDF5',
    });
    expect(extreme.surfaceHex).toBe('#FFFDF5');
    expect(getContrastRatio(extreme.vars['--color-indigo-600'], '#FFFFFF')).toBeGreaterThanOrEqual(
      4.5
    );
  });

  it('persists Phase 15 theme chrome tokens and GlobalSettings option-1 defaults safely', () => {
    const derived = deriveThemeFromPalette({
      palette: ['#3D2B1F', '#7F4F24', '#B08968', '#9C6644', '#588157'],
      isDark: false,
      name: '焦糖拿鐵',
    });
    expect(derived.uiAccent).toMatch(/^#[0-9A-F]{6}$/);
    expect(derived.uiSurface).toMatch(/^#[0-9A-F]{6}$/);
    expect(derived.uiSurfaceTint).toMatch(/^#[0-9A-F]{6}$/);

    const sanitized = sanitizeCustomTheme({
      ...derived,
      uiAccent: '#8b4513',
      uiSurface: '#fbf8f4',
      uiSurfaceTint: '#f5efe6',
    });
    expect(sanitized?.uiAccent).toBe('#8B4513');
    expect(sanitized?.uiSurface).toBe('#FBF8F4');
    expect(sanitized?.uiSurfaceTint).toBe('#F5EFE6');

    const defaultMerged = mergeGlobalSettings({});
    expect(defaultMerged.syncUiChromeWithTheme).toBe(true);
    expect(defaultMerged.lockedUiThemeId).toBe('rainbow-light');
    expect(defaultMerged.customKeybindings).toEqual({});

    const lockedMerged = mergeGlobalSettings({
      syncUiChromeWithTheme: false,
      lockedUiThemeId: 'aurora-dark',
      customKeybindings: {
        'app.toggleOutline': 'Alt+Shift+O',
        '': 'bad',
      },
    });
    expect(lockedMerged.syncUiChromeWithTheme).toBe(false);
    expect(lockedMerged.lockedUiThemeId).toBe('aurora-dark');
    expect(lockedMerged.customKeybindings).toEqual({
      'app.toggleOutline': 'Alt+Shift+O',
    });
  });

  it('matches shortcuts via physical e.code so macOS Option+Letter symbols (Ω/ø/∂/ƒ) work reliably', () => {
    // On macOS, Option+D produces key='∂' with code='KeyD'
    const macOptionD = {
      key: '∂',
      code: 'KeyD',
      ctrlKey: false,
      metaKey: false,
      altKey: true,
      shiftKey: false,
      isComposing: false,
    };
    expect(matchesShortcutEvent(macOptionD, 'topic.detachFloating')).toBe(true);

    // On macOS, Option+Z produces key='Ω' with code='KeyZ'
    const macOptionZ = {
      key: 'Ω',
      code: 'KeyZ',
      ctrlKey: false,
      metaKey: false,
      altKey: true,
      shiftKey: false,
      isComposing: false,
    };
    expect(matchesShortcutEvent(macOptionZ, 'app.toggleZen')).toBe(true);

    // IME composing event must NEVER trigger a shortcut
    expect(matchesShortcutEvent({ ...macOptionZ, isComposing: true }, 'app.toggleZen')).toBe(false);
  });

  it('supports custom keybinding overrides, reserved-key guards, scope-aware conflict detection & platform display', () => {
    const customKb = {
      'ink.toggleMode': 'Alt+Shift+P',
    };

    expect(getEffectiveShortcutCombo('ink.toggleMode', customKb)).toBe('Alt+Shift+P');

    // Old default Ctrl+Shift+D no longer triggers once customized
    expect(
      matchesShortcutEvent(
        {
          key: 'D',
          code: 'KeyD',
          ctrlKey: true,
          metaKey: false,
          altKey: false,
          shiftKey: true,
          isComposing: false,
        },
        'ink.toggleMode',
        customKb
      )
    ).toBe(false);

    // New custom Alt+Shift+P matches
    expect(
      matchesShortcutEvent(
        {
          key: 'P',
          code: 'KeyP',
          ctrlKey: false,
          metaKey: false,
          altKey: true,
          shiftKey: true,
          isComposing: false,
        },
        'ink.toggleMode',
        customKb
      )
    ).toBe(true);

    // Reserved browser/OS keys blocked
    expect(checkReservedBrowserCombo('Mod+W')).toBeTruthy();
    expect(checkReservedBrowserCombo('Mod+T')).toBeTruthy();
    expect(checkReservedBrowserCombo('Alt+F4')).toBeTruthy();
    expect(checkReservedBrowserCombo('Escape')).toBeTruthy();
    expect(checkReservedBrowserCombo('Alt+Shift+P')).toBeNull();

    // Scope-aware conflicts: Alt+O conflicts with app.toggleOutline (global)
    const conflicts = findShortcutConflicts('app.toggleZen', 'Alt+O', {});
    expect(conflicts.map((c) => c.id)).toContain('app.toggleOutline');

    // Ink-only single key 'B' does NOT conflict with canvas editing shortcuts
    expect(findShortcutConflicts('ink.toolPen', 'B', {})).toHaveLength(0);
    expect(SHORTCUT_DEFINITIONS.length).toBeGreaterThanOrEqual(30);

    // Platform formatting
    expect(formatShortcutDisplay('Mod+Shift+D', false)).toBe('Ctrl+Shift+D');
    expect(formatShortcutDisplay('Mod+Shift+D', true)).toBe('⌘ ⇧ D');
    expect(formatShortcutDisplay('Alt+ArrowUp', false)).toBe('Alt+↑');
    expect(formatShortcutDisplay('Alt+ArrowUp', true)).toBe('⌥ ↑');
  });
});
