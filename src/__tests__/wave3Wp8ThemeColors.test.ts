import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUILTIN_THEMES } from '../core/themes';
import { computeUiChromeCssVars } from '../core/uiChromeTheme';

const COMPONENTS_ROOT = path.resolve(process.cwd(), 'src/components');

function collectTsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectTsxFiles(full));
    } else if (entry.name.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

describe('WP8 (F10): Theme-Adaptive UI Chrome Colors & Semantic Preservation', () => {
  it('keeps decorative non-theme Tailwind palettes out of UI components (except rainbow palette studio badge)', () => {
    const strayColorRegex =
      /\b(?:text|bg|border|ring|from|via|to)-(?:violet|purple|pink|fuchsia|teal|cyan|blue|sky)-\d{2,3}\b/g;

    const violations: string[] = [];
    for (const filePath of collectTsxFiles(COMPONENTS_ROOT)) {
      const rel = path.relative(process.cwd(), filePath).replace(/\\/g, '/');
      const content = fs.readFileSync(filePath, 'utf8');
      const lines = content.split(/\r?\n/);
      lines.forEach((line, idx) => {
        // Intentional rainbow studio icon badge inside CustomThemeModal
        if (rel === 'src/components/Modals/CustomThemeModal.tsx' && line.includes('via-purple-500')) {
          return;
        }
        const matches = line.match(strayColorRegex);
        if (matches) {
          violations.push(`${rel}:${idx + 1} -> ${matches.join(', ')}`);
        }
      });
    }

    expect(violations).toEqual([]);
  });

  it('keeps TopToolbar default icons monochrome via subtleBtnCls and preserves semantic save badges', () => {
    const toolbarSrc = fs.readFileSync(
      path.resolve(COMPONENTS_ROOT, 'Toolbar/TopToolbar.tsx'),
      'utf8'
    );
    expect(toolbarSrc).toContain('<FolderOpen className="h-4 w-4 shrink-0" />');
    expect(toolbarSrc).toContain('<Presentation className="h-4 w-4" />');
    expect(toolbarSrc).not.toContain('<LayoutTemplate');
    expect(toolbarSrc).not.toContain('<Presentation className="h-4 w-4 text-indigo-500" />');
    expect(toolbarSrc).not.toContain('<FolderOpen className="h-4 w-4 shrink-0 text-indigo-500" />');
    // Semantic save status badges remain protected
    expect(toolbarSrc).toContain('bg-amber-500/15 text-amber-500');
    expect(toolbarSrc).toContain('text-emerald-600');
  });

  it('computes distinct --color-indigo-500 accent variables across different built-in themes', () => {
    const accents = new Set(
      BUILTIN_THEMES.map((th) => computeUiChromeCssVars(th).vars['--color-indigo-500'])
    );
    expect(accents.size).toBeGreaterThanOrEqual(4);
  });
});
