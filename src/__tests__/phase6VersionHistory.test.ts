import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createSnapshotOnDisk,
  deleteSnapshotFromDisk,
  listSnapshotsFromDisk,
  readSnapshotFromDisk,
  updateSnapshotMetaOnDisk,
} from '../../server/historyHandler';
import {
  addChildTopic,
  createBlankWorkbook,
  createNewSheet,
  deleteTopic,
  getActiveSheet,
} from '../core/treeOps';
import {
  computeWorkbookContentHash,
  computeWorkbookDiff,
  countSubtreeTopics,
} from '../core/versionHistory';
import { useWorkbookStore } from '../store/useWorkbookStore';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
});

describe('Phase 6 — File-Level Version History & Pre-Agent Auto-Snapshots', () => {
  it('computeWorkbookContentHash ignores timestamps and computeWorkbookDiff detects added/removed/renamed nodes', () => {
    const wbA = createBlankWorkbook('測試專案');
    const sheetA = getActiveSheet(wbA);
    const keepId = addChildTopic(sheetA, sheetA.rootTopicId, { title: '保留分支' })!;
    const delId = addChildTopic(sheetA, sheetA.rootTopicId, { title: '將被刪除的舊分支' })!;
    const wbClone = structuredClone(wbA);
    wbClone.updatedAt = wbA.updatedAt + 99_999;

    // Timestamps ignored for content hash
    expect(computeWorkbookContentHash(wbA)).toBe(computeWorkbookContentHash(wbClone));
    expect(computeWorkbookDiff(wbA, wbClone).identical).toBe(true);

    // Mutate current workbook
    const wbB = structuredClone(wbA);
    const sheetB = getActiveSheet(wbB);
    sheetB.topics[keepId].title = '改名後的分支';
    deleteTopic(sheetB, delId);
    addChildTopic(sheetB, sheetB.rootTopicId, { title: 'Agent 新增分支' });
    wbB.sheets.push(createNewSheet('新畫布 2', 'tree-table', sheetB.themeId));

    const diff = computeWorkbookDiff(wbA, wbB);
    expect(diff.identical).toBe(false);
    expect(diff.addedTitles).toContain('Agent 新增分支');
    expect(diff.removedTitles).toContain('將被刪除的舊分支');
    expect(diff.modifiedTitles).toContainEqual({
      before: '保留分支',
      after: '改名後的分支',
    });
    expect(diff.addedSheets).toEqual(['新畫布 2']);
  });

  it('countSubtreeTopics accurately measures subtree size for bulk-delete auto-backup threshold', () => {
    const wb = createBlankWorkbook('子樹測試');
    const sheet = getActiveSheet(wb);
    const branchId = addChildTopic(sheet, sheet.rootTopicId, { title: '大分支' })!;
    const c1 = addChildTopic(sheet, branchId, { title: '子1' })!;
    addChildTopic(sheet, c1, { title: '孫1' });

    expect(countSubtreeTopics(sheet, branchId)).toBe(3);
    expect(countSubtreeTopics(sheet, c1)).toBe(2);
  });

  it('disk history repository persists snapshots, deduplicates unchanged auto-interval, and never prunes pinned milestones', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jotbrink-history-test-'));
    tempDirs.push(tmpDir);

    const wb = createBlankWorkbook('版控測試檔');
    const sheet = getActiveSheet(wb);

    // 1. Create pinned manual milestone
    const m1 = await createSnapshotOnDisk(
      { workbook: wb, trigger: 'manual', label: 'v1 里程碑', maxAutoSnapshots: 2 },
      tmpDir
    );
    expect(m1.skipped).toBe(false);
    expect(m1.meta.pinned).toBe(true);

    // 2. Unchanged auto-interval snapshot should be skipped
    const skippedAuto = await createSnapshotOnDisk(
      { workbook: wb, trigger: 'auto-interval', label: '定時備份', maxAutoSnapshots: 2 },
      tmpDir
    );
    expect(skippedAuto.skipped).toBe(true);

    // 3. Create 3 distinct auto snapshots with maxAutoSnapshots = 2 -> oldest auto pruned, pinned milestone preserved!
    for (let i = 1; i <= 3; i++) {
      addChildTopic(sheet, sheet.rootTopicId, { title: `自動變動 ${i}` });
      await createSnapshotOnDisk(
        {
          workbook: structuredClone(wb),
          trigger: i === 2 ? 'pre-mcp' : 'auto-interval',
          label: `自動點 ${i}`,
          maxAutoSnapshots: 2,
        },
        tmpDir
      );
    }

    const listed = await listSnapshotsFromDisk(wb.id, tmpDir);
    // 1 pinned milestone + 2 newest auto snapshots = 3 total
    expect(listed.snapshots.length).toBe(3);
    expect(listed.snapshots.some((s) => s.id === m1.meta.id && s.pinned)).toBe(true);
    expect(listed.snapshots.some((s) => s.label === '自動點 1')).toBe(false);
    expect(listed.snapshots.some((s) => s.label === '自動點 2')).toBe(true);
    expect(listed.snapshots.some((s) => s.label === '自動點 3')).toBe(true);

    // 4. Read full snapshot, update label & pin, and delete
    const full = await readSnapshotFromDisk(wb.id, m1.meta.id, tmpDir);
    expect(full?.workbook.name).toBe('版控測試檔');

    const patched = await updateSnapshotMetaOnDisk(
      wb.id,
      m1.meta.id,
      { label: 'v1 正式定稿' },
      tmpDir
    );
    expect(patched?.meta.label).toBe('v1 正式定稿');

    const afterDelete = await deleteSnapshotFromDisk(wb.id, m1.meta.id, tmpDir);
    expect(afterDelete.snapshots.length).toBe(2);
  });

  it('store restoreFromSnapshot rolls back workbook cleanly and keeps Undo reversible', async () => {
    const baseWb = createBlankWorkbook('還原驗證檔');
    const baseSheet = getActiveSheet(baseWb);
    addChildTopic(baseSheet, baseSheet.rootTopicId, { title: '原始重要分支' });

    const snapshotRecord = {
      meta: {
        id: 'snap_test_1',
        workbookId: baseWb.id,
        workbookName: baseWb.name,
        createdAt: Date.now() - 60_000,
        trigger: 'pre-agent' as const,
        label: 'Agent 寫入前備份',
        pinned: false,
        sheetCount: 1,
        topicCount: Object.keys(baseSheet.topics).length,
        linkCount: 0,
        sizeBytes: 512,
        contentHash: computeWorkbookContentHash(baseWb),
      },
      workbook: structuredClone(baseWb),
    };

    // Mutate current store state to simulate an unwanted Agent write
    const polluted = structuredClone(baseWb);
    const pollutedSheet = getActiveSheet(polluted);
    addChildTopic(pollutedSheet, pollutedSheet.rootTopicId, { title: '誤寫分支 A' });
    addChildTopic(pollutedSheet, pollutedSheet.rootTopicId, { title: '誤寫分支 B' });

    useWorkbookStore.setState({
      workbook: polluted,
      past: [],
      future: [],
      hasPendingSave: false,
      saveStatus: 'saved',
    });

    await useWorkbookStore.getState().restoreFromSnapshot(snapshotRecord);

    const restoredSheet = getActiveSheet(useWorkbookStore.getState().workbook);
    const titles = Object.values(restoredSheet.topics).map((t) => t.title);
    expect(titles).toContain('原始重要分支');
    expect(titles).not.toContain('誤寫分支 A');
    expect(useWorkbookStore.getState().past.length).toBe(1);

    // Undo brings back the pre-restore state if user changes their mind!
    useWorkbookStore.getState().undo();
    const undoneTitles = Object.values(getActiveSheet(useWorkbookStore.getState().workbook).topics).map(
      (t) => t.title
    );
    expect(undoneTitles).toContain('誤寫分支 A');
  });
});

// --- Regression: a newly created manual milestone must be visible in the history list ---
// Drives the real VersionHistoryDrawer + CommandPalette in headless Chrome (isolated temp profile).

type CdpMessage = { id?: number; result?: any; error?: { message: string }; method?: string };

class Cdp {
  private ws: WebSocket;
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data)) as CdpMessage;
      if (msg.id && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id)!;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message));
        else p.resolve(msg.result);
      }
    });
  }
  static connect(url: string): Promise<Cdp> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.addEventListener('open', () => resolve(new Cdp(ws)));
      ws.addEventListener('error', () => reject(new Error('CDP websocket failed: ' + url)));
    });
  }
  send(method: string, params: Record<string, unknown> = {}): Promise<any> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate<T = unknown>(expression: string): Promise<T> {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(
        'Page evaluation failed: ' +
          (res.exceptionDetails.exception?.description ?? res.exceptionDetails.text)
      );
    }
    return res.result?.value as T;
  }
  close() {
    this.ws.close();
  }
}

const HARNESS_SOURCE = [
  "import React, { useState } from 'react';",
  "import { createRoot } from 'react-dom/client';",
  "import { VersionHistoryDrawer } from '@src/components/History/VersionHistoryDrawer';",
  "import { CommandPalette } from '@src/components/Modals/CommandPalette';",
  "import { BUILTIN_THEMES } from '@src/core/themes';",
  "import { useWorkbookStore } from '@src/store/useWorkbookStore';",
  "const theme = BUILTIN_THEMES[0];",
  "const noop = () => {};",
  "function Harness() {",
  "  const [open, setOpen] = useState(true);",
  "  (window as any).__setHistoryOpen = setOpen;",
  "  (window as any).__store = useWorkbookStore;",
  "  return (",
  "    <>",
  "      <VersionHistoryDrawer open={open} theme={theme} onClose={() => setOpen(false)} />",
  "      <CommandPalette theme={theme} onStartPitch={noop} onOpenAgent={noop} onOpenHistory={noop}",
  "        onOpenTemplates={noop} onOpenExport={noop} onOpenSettings={noop} onOpenCustomTheme={noop}",
  "        onOpenInsertLink={noop} />",
  "    </>",
  "  );",
  "}",
  "createRoot(document.getElementById('root')!).render(<Harness />);",
].join('\n');

function findChrome(): string {
  for (const name of ['CHROME_PATH', 'PUPPETEER_EXECUTABLE_PATH']) {
    const override = process.env[name]?.trim();
    if (!override) continue;
    if (!fs.existsSync(override)) {
      throw new Error(name + ' points to a missing browser executable: ' + override);
    }
    return override;
  }
  const candidates =
    process.platform === 'win32'
      ? [
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        ]
      : process.platform === 'darwin'
        ? [
            '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            '/Applications/Chromium.app/Contents/MacOS/Chromium',
          ]
        : [
            '/usr/bin/google-chrome',
            '/usr/bin/google-chrome-stable',
            '/usr/bin/chromium',
            '/usr/bin/chromium-browser',
            '/snap/bin/chromium',
          ];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    throw new Error(
      'No Chrome/Chromium found for the browser regression test on ' +
        process.platform +
        '. Install Chrome/Chromium or set CHROME_PATH. Checked: ' +
        candidates.join(', ')
    );
  }
  return found;
}

function killBrowser(child: ChildProcess): void {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  // The browser was started detached as its own process group leader; kill the whole group.
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    try {
      child.kill('SIGKILL');
    } catch {
      // already exited
    }
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('Version history drawer shows newly created manual milestones regardless of active filter', () => {
  const tempDirs: string[] = [];
  const children: ChildProcess[] = [];

  afterEach(() => {
    for (const child of children.splice(0)) {
      if (child.pid && child.exitCode === null) {
        killBrowser(child);
      }
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  });

  async function openHarness(): Promise<Cdp> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jotbrink-history-ui-'));
    tempDirs.push(dir);
    const entry = path.join(dir, 'harness.tsx');
    fs.writeFileSync(entry, HARNESS_SOURCE, 'utf-8');
    const bundle = path.join(dir, 'harness.js');
    await esbuild.build({
      entryPoints: [entry],
      bundle: true,
      outfile: bundle,
      format: 'iife',
      platform: 'browser',
      jsx: 'automatic',
      alias: { '@src': path.resolve(process.cwd(), 'src') },
      nodePaths: [path.resolve(process.cwd(), 'node_modules')],
      define: { 'process.env.NODE_ENV': '"development"' },
      logLevel: 'silent',
    });
    const html = path.join(dir, 'index.html');
    fs.writeFileSync(
      html,
      '<!doctype html><html><head><script>' +
        // Count settled /api/history list requests so the test can wait for the first list load.
        'window.__historyLoads = 0;' +
        '(() => { const orig = window.fetch; if (!orig) return;' +
        ' window.fetch = function (...args) {' +
        ' const url = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || "";' +
        ' const done = () => { if (String(url).includes("/api/history/")) window.__historyLoads++; };' +
        ' return orig.apply(this, args).then((r) => { done(); return r; }, (e) => { done(); throw e; });' +
        ' }; })();' +
        '<\/script></head><body><div id="root"></div><script src="harness.js"><\/script></body></html>',
      'utf-8'
    );

    const profile = path.join(dir, 'chrome-profile');
    const child = spawn(
      findChrome(),
      [
        '--headless=new',
        '--disable-gpu',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        '--remote-debugging-port=0',
        '--user-data-dir=' + profile,
        pathToFileURL(html).href,
      ],
      {
        stdio: 'ignore',
        // Unix: own process group so killBrowser can stop Chrome and its child processes together.
        detached: process.platform !== 'win32',
        // Windows only: Chrome refuses remote debugging when USERPROFILE is not the OS profile dir
        // (the isolated test runner overrides it). The browser still uses its own temp --user-data-dir.
        env:
          process.platform === 'win32'
            ? { ...process.env, USERPROFILE: os.userInfo().homedir }
            : process.env,
      }
    );
    children.push(child);

    const portFile = path.join(profile, 'DevToolsActivePort');
    let port = 0;
    for (let i = 0; i < 200 && !port; i++) {
      if (fs.existsSync(portFile)) {
        const first = fs.readFileSync(portFile, 'utf-8').split('\n')[0].trim();
        port = Number(first) || 0;
      }
      if (!port) await sleep(100);
    }
    if (!port) throw new Error('Headless browser did not expose DevToolsActivePort');

    let pageUrl = '';
    for (let i = 0; i < 100 && !pageUrl; i++) {
      try {
        const res = await fetch('http://127.0.0.1:' + port + '/json/list');
        const targets = (await res.json()) as Array<{ type: string; url: string; webSocketDebuggerUrl: string }>;
        const page = targets.find((t) => t.type === 'page' && t.url.startsWith('file:'));
        if (page) pageUrl = page.webSocketDebuggerUrl;
      } catch {
        // browser still starting
      }
      if (!pageUrl) await sleep(100);
    }
    if (!pageUrl) throw new Error('Headless browser page target not found');
    const cdp = await Cdp.connect(pageUrl);
    await cdp.send('Runtime.enable');

    // Wait until the drawer rendered and finished its first list load.
    await waitForPage(
      cdp,
      "!!document.querySelector('[data-history-drawer=\"open\"]') && !!document.querySelector('[data-create-milestone]')"
    );
    // Wait until the snapshot list container exists and the first history list request has settled.
    await waitForPage(
      cdp,
      "!!document.querySelector('[data-history-drawer=\"open\"] .overflow-y-auto.p-3.space-y-2') && window.__historyLoads >= 1"
    );
    return cdp;
  }

  async function waitForPage(cdp: Cdp, condition: string, timeoutMs = 10000): Promise<void> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (await cdp.evaluate<boolean>('Boolean(' + condition + ')')) return;
      await sleep(50);
    }
    throw new Error('Timed out waiting for: ' + condition);
  }

  const LIST = "document.querySelector('[data-history-drawer=\"open\"] .overflow-y-auto.p-3.space-y-2')";

  async function listText(cdp: Cdp): Promise<string> {
    return cdp.evaluate<string>('(' + LIST + ' || {}).textContent || ""');
  }

  async function clickFilter(cdp: Cdp, kind: 'agent' | 'auto'): Promise<void> {
    const needle = kind === 'agent' ? 'Agent/MCP' : '(Safety\\/Auto|安全\\/自動)';
    const clicked = await cdp.evaluate<boolean>(
      "(() => { const re = new RegExp(" +
        JSON.stringify(needle) +
        "); const btn = [...document.querySelectorAll('[data-history-drawer=\"open\"] button')].find((b) => re.test(b.textContent || '')); if (!btn) return false; btn.click(); return true; })()"
    );
    expect(clicked, 'filter pill ' + kind + ' should exist').toBe(true);
    await sleep(100);
  }

  async function createViaDrawer(cdp: Cdp, label: string): Promise<void> {
    await cdp.evaluate(
      "(() => { const input = document.querySelector('[data-history-drawer=\"open\"] form input');" +
        " const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;" +
        ' setter.call(input, ' +
        JSON.stringify(label) +
        "); input.dispatchEvent(new Event('input', { bubbles: true }));" +
        " input.form.requestSubmit(); return true; })()"
    );
  }

  async function createViaPalette(cdp: Cdp): Promise<void> {
    await cdp.evaluate("(() => { window.__store.getState().setCommandPaletteOpen(true); return true; })()");
    await waitForPage(cdp, "[...document.querySelectorAll('input')].some((i) => !i.closest('[data-history-drawer]'))");
    const clicked = await cdp.evaluate<boolean>(
      "(() => { const re = /(Create Pinned Manual Milestone|立即建立手動里程碑|立即建立手动里程碑)/;" +
        " const btn = [...document.querySelectorAll('button')].find((b) => !b.closest('[data-history-drawer]') && re.test(b.textContent || ''));" +
        ' if (!btn) return false; btn.click(); return true; })()'
    );
    expect(clicked, 'palette create-milestone command should exist').toBe(true);
  }

  async function waitForListToContain(cdp: Cdp, needle: RegExp | string, timeoutMs = 5000): Promise<string> {
    const start = Date.now();
    let text = '';
    while (Date.now() - start < timeoutMs) {
      text = await listText(cdp);
      if (typeof needle === 'string' ? text.includes(needle) : needle.test(text)) return text;
      await sleep(100);
    }
    return text;
  }

  const milestoneText = /(Manual Milestone|手動里程碑|手动里程碑)[^\d]{0,8}\d{1,2}:\d{2}/;

  it('drawer button: milestone appears in the visible list while the auto filter is active', async () => {
    const cdp = await openHarness();
    try {
      await clickFilter(cdp, 'auto');
      const label = 'REGRESSION-DRAWER-MILESTONE';
      await createViaDrawer(cdp, label);
      const text = await waitForListToContain(cdp, label);
      expect(text).toContain(label);
    } finally {
      cdp.close();
    }
  }, 60000);

  it('command palette: milestone appears in the visible list while the auto filter is active', async () => {
    const cdp = await openHarness();
    try {
      await clickFilter(cdp, 'auto');
      await createViaPalette(cdp);
      const text = await waitForListToContain(cdp, milestoneText);
      expect(text).toMatch(milestoneText);
    } finally {
      cdp.close();
    }
  }, 60000);

  it('command palette: milestone appears in the visible list while the agent filter is active', async () => {
    const cdp = await openHarness();
    try {
      await clickFilter(cdp, 'agent');
      await createViaPalette(cdp);
      const text = await waitForListToContain(cdp, milestoneText);
      expect(text).toMatch(milestoneText);
    } finally {
      cdp.close();
    }
  }, 60000);
});
