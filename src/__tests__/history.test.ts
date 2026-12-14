import { describe, expect, it } from 'vitest';
import { getActiveSheet } from '../core/treeOps';
import { useWorkbookStore } from '../store/useWorkbookStore';

describe('useWorkbookStore history & per-file link settings', () => {
  it('supports undo and redo for topic edits and per-file link display overrides', () => {
    const store = useWorkbookStore.getState();
    const initialCount = Object.keys(getActiveSheet(store.workbook).topics).length;

    const newId = store.addChild(undefined, false);
    expect(newId).toBeTruthy();
    expect(Object.keys(getActiveSheet(useWorkbookStore.getState().workbook).topics).length).toBe(
      initialCount + 1
    );

    useWorkbookStore.getState().setWorkbookLinkDisplayMode('thumbnail-only');
    expect(useWorkbookStore.getState().workbook.linkSettings.displayMode).toBe('thumbnail-only');

    // Undo file link mode change
    useWorkbookStore.getState().undo();
    expect(useWorkbookStore.getState().workbook.linkSettings.displayMode).toBe('inherit');

    // Undo topic creation
    useWorkbookStore.getState().undo();
    expect(Object.keys(getActiveSheet(useWorkbookStore.getState().workbook).topics).length).toBe(
      initialCount
    );

    // Redo both
    useWorkbookStore.getState().redo();
    useWorkbookStore.getState().redo();
    expect(useWorkbookStore.getState().workbook.linkSettings.displayMode).toBe('thumbnail-only');
    expect(Object.keys(getActiveSheet(useWorkbookStore.getState().workbook).topics).length).toBe(
      initialCount + 1
    );
  });
});
