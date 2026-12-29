import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  getSplitModeClickOptions,
  isSplitModeOptionSelected,
} from '../components/Toolbar/WorkbookTabBar';
import { createBlankWorkbook } from '../core/treeOps';
import {
  computeWorkspacePaneLayout,
  useWorkbookStore,
} from '../store/useWorkbookStore';

describe('Wave 0: 4-Zone Simultaneous Workspace & Right Inspector Preservation', () => {
  beforeEach(() => {
    const wb = createBlankWorkbook('Four Zone Test');
    const rootId = wb.sheets[0].rootTopicId;
    useWorkbookStore.setState({
      workbook: wb,
      openWorkbookIds: [wb.id],
      openWorkbooks: { [wb.id]: wb },
      leftWorkbookId: wb.id,
      rightWorkbookId: null,
      splitMode: 'off',
      splitRatio: 0.5,
      notePaneOpen: false,
      notePaneRatio: 0.3,
      activePane: 'left',
      inspectorOpen: false,
      selectedTopicId: rootId,
      selectedTopicIds: [rootId],
      notePinnedTarget: null,
    });
  });

  it('preserves inspectorOpen when opening MD Note via openNoteInSplit, toggleNotePane, or setSplitMode("note")', async () => {
    const store = useWorkbookStore.getState();
    store.setInspectorOpen(true);
    expect(useWorkbookStore.getState().inspectorOpen).toBe(true);

    // 1. openNoteInSplit must NOT close inspector
    useWorkbookStore.getState().openNoteInSplit(undefined, false);
    expect(useWorkbookStore.getState().notePaneOpen).toBe(true);
    expect(useWorkbookStore.getState().inspectorOpen).toBe(true);

    // 2. toggleNotePane closes then reopens without touching inspector
    useWorkbookStore.getState().toggleNotePane();
    expect(useWorkbookStore.getState().notePaneOpen).toBe(false);
    expect(useWorkbookStore.getState().inspectorOpen).toBe(true);

    useWorkbookStore.getState().toggleNotePane();
    expect(useWorkbookStore.getState().notePaneOpen).toBe(true);
    expect(useWorkbookStore.getState().inspectorOpen).toBe(true);

    // 3. legacy setSplitMode('note') keeps inspectorOpen true
    useWorkbookStore.getState().setNotePaneOpen(false);
    await useWorkbookStore.getState().setSplitMode('note');
    expect(useWorkbookStore.getState().notePaneOpen).toBe(true);
    expect(useWorkbookStore.getState().inspectorOpen).toBe(true);
  });

  it('supports 4 simultaneous zones: Left Canvas + Middle MD Note + Right Secondary View + Right Inspector', async () => {
    const store = useWorkbookStore.getState();
    store.setInspectorOpen(true);

    // Open secondary view first
    await useWorkbookStore.getState().setSplitMode('view');
    expect(useWorkbookStore.getState().splitMode).toBe('view');
    expect(useWorkbookStore.getState().inspectorOpen).toBe(true);

    // Now open MD Note -> all 4 zones are active simultaneously
    useWorkbookStore.getState().openNoteInSplit(undefined, true);
    const state = useWorkbookStore.getState();
    expect(state.splitMode).toBe('view');
    expect(state.notePaneOpen).toBe(true);
    expect(state.inspectorOpen).toBe(true);
    expect(state.notePinnedTarget?.topicId).toBe(state.selectedTopicId);

    // Closing only the secondary split keeps MD Note & Inspector open
    await useWorkbookStore.getState().setSplitMode('off', { keepNotePane: true });
    expect(useWorkbookStore.getState().splitMode).toBe('off');
    expect(useWorkbookStore.getState().notePaneOpen).toBe(true);
    expect(useWorkbookStore.getState().inspectorOpen).toBe(true);

    // Re-open secondary view, then close only MD Note -> keeps secondary view & Inspector open
    await useWorkbookStore.getState().setSplitMode('view');
    useWorkbookStore.getState().setNotePaneOpen(false);
    expect(useWorkbookStore.getState().splitMode).toBe('view');
    expect(useWorkbookStore.getState().notePaneOpen).toBe(false);
    expect(useWorkbookStore.getState().inspectorOpen).toBe(true);

    // Single-pane reset closes both splitMode & notePaneOpen while preserving inspectorOpen
    useWorkbookStore.getState().setNotePaneOpen(true);
    await useWorkbookStore.getState().setSplitMode('off');
    expect(useWorkbookStore.getState().splitMode).toBe('off');
    expect(useWorkbookStore.getState().notePaneOpen).toBe(false);
    expect(useWorkbookStore.getState().inspectorOpen).toBe(true);
  });

  it('computes normalized workspace pane percentages across 1-pane, 2-pane, and 3-pane layouts', () => {
    // 1-pane
    expect(computeWorkspacePaneLayout(0.5, 0.3, false, false)).toEqual({
      leftPercent: 100,
      notePercent: 0,
      rightPercent: 0,
    });

    // 2-pane: Left + Note
    const noteTwo = computeWorkspacePaneLayout(0.5, 0.3, true, false);
    expect(noteTwo.leftPercent).toBeCloseTo(70, 5);
    expect(noteTwo.notePercent).toBeCloseTo(30, 5);
    expect(noteTwo.rightPercent).toBe(0);

    // 2-pane: Left + Secondary View
    const viewTwo = computeWorkspacePaneLayout(0.45, 0.3, false, true);
    expect(viewTwo.leftPercent).toBeCloseTo(45, 5);
    expect(viewTwo.notePercent).toBe(0);
    expect(viewTwo.rightPercent).toBeCloseTo(55, 5);

    // 3-pane default: 35% Left / 30% Note / 35% Secondary
    const threeDefault = computeWorkspacePaneLayout(0.5, 0.3, true, true);
    expect(threeDefault.leftPercent).toBeCloseTo(35, 5);
    expect(threeDefault.notePercent).toBeCloseTo(30, 5);
    expect(threeDefault.rightPercent).toBeCloseTo(35, 5);

    // Extreme values stay >= 18% each and sum to exactly 100%
    const extreme = computeWorkspacePaneLayout(0.95, 0.9, true, true);
    expect(extreme.leftPercent).toBeGreaterThanOrEqual(17.99);
    expect(extreme.notePercent).toBeGreaterThanOrEqual(17.99);
    expect(extreme.rightPercent).toBeGreaterThanOrEqual(17.99);
    expect(extreme.leftPercent + extreme.notePercent + extreme.rightPercent).toBeCloseTo(100, 5);
  });

  it('keeps MD note pane open when clicking Single (單格) in WorkbookTabBar', async () => {
    expect(getSplitModeClickOptions('off')).toEqual({ keepNotePane: true });
    expect(getSplitModeClickOptions('workbook')).toBeUndefined();
    expect(getSplitModeClickOptions('view')).toBeUndefined();

    expect(isSplitModeOptionSelected('off', 'off')).toBe(true);
    expect(isSplitModeOptionSelected('off', 'note')).toBe(true);
    expect(isSplitModeOptionSelected('off', 'view')).toBe(false);
    expect(isSplitModeOptionSelected('view', 'view')).toBe(true);

    // MD note open + single-pane canvas: clicking Single keeps MD note open
    useWorkbookStore.getState().openNoteInSplit(undefined, false);
    expect(useWorkbookStore.getState().notePaneOpen).toBe(true);
    await useWorkbookStore.getState().setSplitMode('off', getSplitModeClickOptions('off'));
    expect(useWorkbookStore.getState().splitMode).toBe('off');
    expect(useWorkbookStore.getState().notePaneOpen).toBe(true);

    // MD note open + secondary view: clicking Single closes secondary view and keeps MD note open
    await useWorkbookStore.getState().setSplitMode('view');
    expect(useWorkbookStore.getState().splitMode).toBe('view');
    expect(useWorkbookStore.getState().notePaneOpen).toBe(true);
    await useWorkbookStore.getState().setSplitMode('off', getSplitModeClickOptions('off'));
    expect(useWorkbookStore.getState().splitMode).toBe('off');
    expect(useWorkbookStore.getState().notePaneOpen).toBe(true);

    // MD note open + dual workbook split: clicking Single closes split and keeps MD note open
    await useWorkbookStore.getState().setSplitMode('workbook');
    expect(useWorkbookStore.getState().splitMode).toBe('workbook');
    expect(useWorkbookStore.getState().notePaneOpen).toBe(true);
    await useWorkbookStore.getState().setSplitMode('off', getSplitModeClickOptions('off'));
    expect(useWorkbookStore.getState().splitMode).toBe('off');
    expect(useWorkbookStore.getState().notePaneOpen).toBe(true);
  });

  it('orders panes left-to-right as Left, Secondary, MD Note, then Right Inspector sidebar', () => {
    const appSource = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    const leftPaneIdx = appSource.indexOf('key="pane-left"');
    const secondaryDividerIdx = appSource.indexOf('data-split-divider="secondary"');
    const rightPaneIdx = appSource.indexOf('key="pane-right"');
    const noteDividerIdx = appSource.indexOf('data-split-divider="note"');
    const notePaneIdx = appSource.indexOf('<NoteSplitPane');
    const rightSidebarIdx = appSource.indexOf('Right Side Panels:');

    expect(leftPaneIdx).toBeGreaterThan(-1);
    expect(secondaryDividerIdx).toBeGreaterThan(leftPaneIdx);
    expect(rightPaneIdx).toBeGreaterThan(secondaryDividerIdx);
    expect(noteDividerIdx).toBeGreaterThan(rightPaneIdx);
    expect(notePaneIdx).toBeGreaterThan(noteDividerIdx);
    expect(rightSidebarIdx).toBeGreaterThan(notePaneIdx);
  });
});
