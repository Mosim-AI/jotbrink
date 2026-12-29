# Changelog

All notable changes to **Jotbrink** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [1.4.4] — 2026-12-29

### Changed

- Canvas wheel navigation: mouse wheel without a modifier zooms around the pointer (same default as v1.4.3). **Ctrl + wheel** (Ctrl only, no Shift/Meta/Alt) now pans vertically; previously Ctrl + wheel still zoomed around the cursor with higher sensitivity. **Shift + wheel** continues to pan horizontally. Keyboard shortcut help labels are **Wheel / Ctrl / Shift / 0** (en) and **滾輪 / Ctrl / Shift / 0** (zh-TW) for zoom, vertical pan, horizontal pan, and fit view.

## [1.4.3] — 2026-12-29

### Fixed

- Expose enabled plugins’ workspace views from the top toolbar **Plugin Views** menu and from **Plugins & Marketplace** → **Installed**, and keep the plugin runtime active across UI remounts so disabling a plugin removes its toolbar entries and deactivates its views.
- Keep the Markdown note pane open when returning to a single canvas from dual-file or plugin-view splits (workbook tab **Single**, `Alt+S` while the note pane is open, or other split actions that preserve the note pane).
- Open `http://` and `https://` links on topic nodes in the OS default browser when the app is opened on localhost (`127.0.0.1` / `::1`) via the loopback-only `POST /api/runtime/open-url` endpoint; LAN and mobile clients keep using an in-browser new tab.

## [1.4.2] — 2026-12-29

### Upgrade notes

- Before upgrading from older versions (such as v1.3.0), back up `~/.jotbrink` and run `node -v` to confirm a stable release of Node.js 24 LTS (recommended) or 22 LTS (22.13.0 or newer in 22.x). Restart Jotbrink after switching Node versions. Because in-app updates run inside the currently active server, the new pre/post-pull Node checks and rollback protections take effect after upgrading and restarting into this version.
- If an older version's in-app upgrade fails, inspect `git log -n 1`, `git status`, and `node -v` first while keeping local changes. Stop Jotbrink, run `npm ci` (when `package-lock.json` exists) or `npm install` (without a lockfile), then run `npm run build` before restarting. Avoid hard-resetting if `HEAD` is unclear or local edits are present.

### Fixed

- Preserve unsaved edits across tabs, restarts and peer updates. On a sync conflict, keep both the local draft and the disk version, and offer recovery from the toolbar save status. ([#3](https://github.com/Mosim-AI/jotbrink/pull/3))
- Accept workbook and snapshot requests up to 128 MiB and two-revision pushes up to 256 MiB, and keep oversized drafts exportable as JSON. ([#3](https://github.com/Mosim-AI/jotbrink/pull/3))
- Reconcile milestone requests with an uncertain result before retrying, so retries do not duplicate history entries, and warn when disk or browser history cannot be loaded or the copies differ. ([#3](https://github.com/Mosim-AI/jotbrink/pull/3))
- Cancel a restore when the current state cannot be safely backed up, leaving the canvas unchanged. ([#3](https://github.com/Mosim-AI/jotbrink/pull/3))
- Check Node.js version compatibility in the in-app updater both during preflight (`GET /api/runtime/update/check` and `POST /api/runtime/update/apply`) and immediately after `git pull --ff-only` by running the updated `scripts/check-node.cjs` with `process.execPath`, distinguishing `UNSUPPORTED_NODE` (exit code 2) from `NODE_CHECK_FAILED`.
- Back up existing `dist/` outside the working tree before installing or building, verify both `dist/index.html` and `dist/mcp/server.mjs` after building, and restore `node_modules` (via lockfile-aware `npm ci`/`npm install`) and `dist/` on install or build failure with granular `codeRolledBack`, `depsRollback`, and `distRollback` status reporting in the About update card.
- Serialize concurrent update requests. Check the branch, commit and local edits before rollback. Verify the server loads and the MCP bundle parses before reporting recovery or scheduling a restart.
- Keep the current server running if the restart helper cannot start.

## [1.4.1] — 2026-12-23

### Fixed

- Show a newly created manual milestone in the version history when the history filter is set to auto or agent. Creating one from the history drawer button or the Ctrl+K command palette now switches the filter back to all, so the new backup is visible. ([#1](https://github.com/Mosim-AI/jotbrink/pull/1))

## [1.4.0] — 2026-12-21

### Upgrade notes

- Install Node.js 24 LTS (recommended) or Node.js 22 LTS at version 22.13.0 or later in the 22.x line before updating. Support for Node.js 20 has ended.
- Review the [remote access guide](deploy/MOBILE-REMOTE-GUIDE.md) if you use a manual reverse proxy. Configure the exact external origin and remove it when the tunnel closes.

### Added

- Separate the Markdown note pane from the Inspector so both can stay open alongside the canvas.
- Browse and manage plugins in Settings. The plugin SDK supports workspace views, commands, per-plugin settings and scoped styles.
- Build the optional Waterfall plugin from this repository with `npm run build:plugins`. Its package version is 1.0.0 and it requires Jotbrink 1.4.0 or later.

### Security

- Separate local administration from remote collaboration, check HTTP and WebSocket origins, and hide private settings and host paths from remote clients.
- Verify the HTTPS listener and local destination before trusting a Tailscale Serve origin. Refuse listener changes when status cannot be checked.
- Validate link previews and redirects before connecting. Restrict SVG and HTML export inputs and access to plugin assets.
- Update Vitest and its mocker to 4.1.12 and remove the obsolete tinypool dependency.

## [1.3.0] — 2026-12-17

Major UI/UX streamline, MindNode & PureRef canvas ergonomics, OpenCode-style dual-pane settings with custom fonts & one-click safe updater, 3-mode collaboration host controls, standalone HTML export, Meta social link previews, prebundled MCP `2025-06-18` server with live browser PNG rendering, and runtime security hardening.

### Added
- **Streamlined Workspace UI & Progressive Disclosure**: Consolidated top toolbar controls into an XMind-style collapsible accordion Inspector (including Outliner & full sheet link settings), File Drawer (Export `↑`, Import `↓`, Version History), and Command Palette (`Ctrl+K`), with unified theme-synced chrome colors and drag-and-drop manual reordering across 6 UI surfaces (open workbook tabs, sheet tabs with `Ctrl+Z`, inspector sections, left sidebar tabs, ink layers, and file drawer cards).
- **OpenCode-Style Dual-Pane Settings, Custom Font System & Built-In Safe Updater**: Rebuilt Global Settings with sidebar search, unified `__APP_VERSION__` injection, 7 built-in font presets, `queryLocalFonts()` system font picker, binary `.ttf`/`.otf`/`.woff`/`.woff2` font uploads (`~/.jotbrink/fonts/` via `/api/fonts`), and an About update card (`/api/runtime/update/check` & `/api/runtime/update/apply`) supporting `git pull --ff-only`, automatic lockfile-aware dependency install, build rollback safety, and silent detached restart.
- **3-Mode Collaboration Host Controls & Offline SVG QR (`server/collabControlHandler.ts`, `src/core/qrCode.ts`)**: Added one-click LAN mode (`127.0.0.1` ⇄ `0.0.0.0`) smooth restart toggle, Tailscale Serve status & one-click HTTPS toggle (automatically protecting occupied port `:443` by isolating Jotbrink on `:8443` without `tailscale serve reset`), managed zero-orphan Cloudflare Quick Tunnel process control, zero-dependency ISO/IEC 18004 offline SVG QR codes, `?wb=&sheet=` deep links, and lightweight `GET /api/workbooks?summary=1` fast startup.
- **MindNode & PureRef Canvas Interactions**: Added 0-node empty canvas support with root paste-overwrite, free 60fps root node dragging across all layouts, MindNode-style 2-handle node selection, sibling gap drag-reordering with world-space insertion guides, dynamic 4-side Voronoi relationship anchor snapping with double-click inline label editing & optional borders, default mouse-wheel zoom, and a minimalist PureRef-style floating bottom Ink Toolbar with upward popovers.
- **Standalone HTML Export & Keyless Meta Link Previews**: Added self-contained interactive HTML export (`src/io/exportHtml.ts`), keyless Instagram / Facebook / Threads OpenGraph & embed thumbnail previews with MIME magic-byte & post-redirect SSRF validation, batch X/Twitter card display overrides, and a Top Toolbar Help menu.
- **Prebundled Standalone MCP Server (`dist/mcp/server.mjs`) & Protocol `2025-06-18`**: Added esbuild standalone MCP bundle with build stamps (`1.3.0+<timestamp>-<hash>`) and staleness detection, MCP `2025-06-18` protocol negotiation, `instructions`, structured `APP_UNREACHABLE` hints, localized `title` / `annotations` / `outputSchema` / `structuredContent` across all 15 tools, on-demand SSE browser-rendered PNG snapshots (`jotbrink_export_canvas_snapshot`) with `revision` cache validation, `collapsed` & structured `callout` topic fields, `/api/bridge/health` diagnostics, Standard `mcpServers` / OpenCode `mcp` config snippet switcher, and improved OpenCode Desktop & DeepSeek Harness (`dsh`) CLI auto-discovery.

### Fixed & Security
- **Loopback & Origin Hardening**: Enforced `isLoopbackRemoteAddress` and `isLoopbackOriginHeader` guards across `/api/agent/*`, `/api/collab/*`, and `/api/runtime/*` control endpoints, and masked host filesystem paths (`projectRoot`, `exportsDir`, `logPath`, MCP bundle paths) for non-loopback remote callers.
- **Reliable Multi-Tab & MCP SSE Sync**: Persisted `openWorkbookIds` across reloads, fixed SSE session close race conditions and reconnect presence reporting, fixed click-away text edit commit (`handleCanvasMouseDown` before `onBlur`), fixed `Escape` exit after adjusting Ink range sliders, and fixed dark-mode Markdown split-note layout width.

---

## [1.2.2] — 2026-12-16

Non-invasive frontend **Extension Registry** and backend **Server Plugin Hooks** architecture, allowing downstream extensions and integrations to compose cleanly on top of the open-source Jotbrink core with zero runtime overhead when unused.

### Added
- **Frontend Extension Registry (`src/core/extensions/`)**: Zero-dependency reactive registry built on React 19 `useSyncExternalStore` with referentially stable cached snapshots, deterministic ordering, and single-call bundle registration/disposal (`registerJotbrinkExtension`).
- **7 Zero-Overhead UI Extension Slots**: Wired non-invasive extension slots into `App` (side panels & root overlays), `TopToolbar` (custom toolbar actions), `TopicNodeView` (custom node card renderers), `InspectorPanel` (topic & sheet tab sections), `ExportModal` (custom export formats), and `CommandPalette` (custom commands) — each renders `null` with zero extra DOM nodes when no extensions are registered.
- **Namespaced Workbook/Sheet/Topic Extension Metadata**: Added optional JSON-serializable `extensions?: Record<string, unknown>` fields to `TopicNode`, `Sheet`, and `Workbook` in `src/core/types.ts` with full round-trip preservation in `src/io/jsonCodec.ts`.
- **Backend Server Plugin Hooks (`server/pluginHooks.ts`, `server/serve.ts`, `server/vitePlugin.ts`)**: Refactored `server/serve.ts` to export programmatic `createJotbrinkServer(options)` (preserving standalone CLI execution) and extracted reusable `createJotbrinkLocalApiPlugin(options)` for Vite dev/preview servers, supporting `pre-core` / `post-core` HTTP handlers, custom WebSocket upgrade channels alongside `/ws/collab`, and `onServerReady` / `onShutdown` lifecycle hooks.
- **Extension Integration Tests (`src/__tests__/extensions.test.ts`)**: Added 7 unit and live HTTP + dual-WebSocket integration tests verifying snapshot stability, overwrite-safe disposal, localized labels, JSON round-trip, and concurrent plugin/core server routes.

---

## [1.2.1] — 2026-12-15

Full multi-locale UI internationalization (**English + 繁體中文 + 简体中文**) and an extensible **Jotbrink Language Pack v1** pure-JSON system across the entire application, starter templates, onboarding workbook, and 15-tool MCP v1.0 server.

### Added
- **Lightweight Modular i18n Engine (`src/i18n/`)**: Zero-dependency typed dictionary layer split into 8 domain modules (`common`, `toolbar`, `canvas`, `inspector`, `modals`, `agent`, `mobile`, `store`) plus built-in JSON packs (`src/i18n/packs/zh-CN.json`), with `{param}` interpolation, locale-aware date/time formatting, `html lang`/`dir` sync, and instant reactive switching via `useI18n()`.
- **Three Built-in Locales (`English`, `繁體中文`, `简体中文`) & Smart Auto-Detection**: Defaults to `auto` (`zh-TW`/`zh-HK`/`zh-MO`/`zh-Hant*` → `繁體中文`; `zh-CN`/`zh-SG`/`zh-Hans*`/`zh` → `简体中文`; custom pack match; all others → `English`), persists preference in `~/.jotbrink/settings.json` with instant `localStorage` cache, and exposes a prominent **Interface Language** switcher in **Global Settings** plus quick language commands in the **Command Palette (`Ctrl+K`)**.
- **Jotbrink Language Pack v1 (Extensible Community Localization)**: Pure-JSON schema (`docs/locale-pack.schema.json`), bilingual specification (`docs/i18n-language-pack-spec.md` / `.zh-TW.md`), strict runtime & CLI validator (`npm run i18n:export`, `npm run i18n:validate` with `--list-missing`), and live **Import Language Pack (`.json`)** / **Export Base Template (`en.json`)** controls in **Global Settings** with safe English fallback and UI-evolution key lifecycle rules.
- **Complete Multi-Locale UI & Core Coverage**: Localized all 40 React components and modals (toolbars, canvas, PureRef ink layers, inspector, outline/layers/tags sidebar, outliner, tree table, split panes, AI Agent panel, version history, pitch mode, mobile PWA, and toasts), plus localized built-in theme names, markers, task statuses, 35 customizable shortcuts, and AI prompts across `en`, `zh-TW`, and `zh-CN`.
- **Expanded Multi-Locale Starter Templates & Welcome Workbooks**: Full English, Traditional Chinese, and Mainland Simplified Chinese onboarding welcome workbooks (`createWelcomeWorkbook`) and 8 localized starter templates (including 2 new templates: **System Architecture & RFC** and **AI & Tech Research Hub**).
- **International MCP v1.0 & Server Localization**: All 15 `jotbrink_*` MCP tool descriptions and JSON schema fields default to crisp English for Codex, OpenCode, Claude Code, and Gemini CLI (with opt-in `JOTBRINK_LOCALE=zh-TW` and `JOTBRINK_LOCALE=zh-CN` support), alongside locale-aware link previews and localized PWA `manifest.webmanifest`.
- **Automated i18n Regression, Pack Validation & Leak Guard (`src/__tests__/i18n.test.ts`)**: Verifies 100% EN / ZH-TW / ZH-CN key parity, placeholder parity, Language Pack v1 security & schema validation, custom pack live fallback, zero CJK leaks in English dictionaries/UI components, localized templates, and 3-locale MCP switching.

### Fixed
- Hardened SSRF DNS-rebinding error detection in `server/linkPreviewHandler.ts` to use explicit structured error tracking instead of locale-dependent error message substring matching.

---

## [1.2.0] — 2026-12-14

First public open-source release of **Jotbrink** by **Mosim-AI** under `AGPL-3.0-only` + Commercial Dual Licensing.

### Added
- **Open-Source Release & Brand Identity**: Rebranded as **Jotbrink** (`github.com/Mosim-AI/jotbrink`) with automatic non-destructive migration from legacy `~/.mindflow/` data directories to `~/.jotbrink/` and runtime compatibility for `.mindflow.json`, `MINDFLOW_CONFIG_DIR`, `MINDFLOW_URL`, and `mindflow_*` MCP tool aliases.
- **Native X / Twitter Embedded Tweet Cards**: Keyless 3-tier fetcher (`fxtwitter` → `vxtwitter` → official `oEmbed`) with offline caching for avatars, long-form Note Tweets, media grids, quoted tweets, engagement stats, configurable card widths (`sm` / `md` / `lg`), full-text search, and SVG export.
- **Full UI Chrome Theme Synchronization**: Outer toolbar, sidebars, inspector, and modals dynamically harmonize with any built-in or custom canvas theme (with an option to lock chrome to a fixed theme).
- **35 Customizable Cross-Platform Keyboard Shortcuts**: Interactive key recorder with browser-reserved shortcut guards, conflict detection, one-click reset, and physical `e.code` mapping across Windows `Ctrl` and macOS `⌘ / ⌥`.
- **Silent Windows Desktop Launcher & Multi-Res ICO**: Zero-console background launcher (`Jotbrink.vbs`, `Jotbrink-LAN.vbs`, `stop-jotbrink.bat`, `install-desktop-shortcut.bat`), loopback-only `/api/runtime/shutdown`, ownership-safe PID management, and a 7-resolution crisp `.ico` (`16px`–`256px`).
- **Mobile & Foldable Adaptive PWA**: Responsive portrait outliner with thumb action bar (`< 768px`), touch/stylus canvas for foldables and tablets (`≥ 768px`), two-finger pinch-to-zoom, offline Service Worker, and Docker Compose self-hosting templates.
- **MCP v1.0 (15 Full-Stack Tools) & Spatial Ink Analysis**: Complete stdio JSON-RPC 2.0 MCP server (`jotbrink_*`) with geometric ink enclosure & arrow analysis, multimodal SVG/PNG canvas snapshots, workbook-wide label governance, and AI annotation drawing layers.
- **Real-Time WebSocket Collaboration & PureRef-Style Ink Layers**: Live multi-peer cursors, node editing locks, synchronized world-coordinate ink layers, left Outline / Layers / Labels sidebar, and LAN / Tailscale / Cloudflare Quick Tunnel helpers.
- **Custom WCAG Theme Generator**: Derive contrast-protected light/dark themes from HEX palettes or Coolors URLs with JSON import/export.
- **Split Productivity & Version History**: Dual-file side-by-side split view (`Alt+S`), TipTap WYSIWYG Markdown note split pane (`Alt+N`), automatic `pre-mcp` & interval disk snapshots (`~/.jotbrink/history/`), and pinned manual milestones.
- **Core Canvas Engine & Interoperability**: Mind Map, Right/Left Logic Charts (curved & elbow connectors), Tree Chart, Tree Table, boundaries, summaries, relationships, callouts, 6 starter templates, pitch mode, drill-down focus, and `.xmind` (Zen & legacy XML), OPML 2.0, Markdown, SVG, 2x/3x PNG, and PDF export.
- **Governance & CI**: Official GNU AGPL-3.0 `LICENSE`, `COMMERCIAL-LICENSE.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, GitHub issue forms, and cross-platform CI (`ubuntu-latest` + `windows-latest`, Node 20 & 22).
