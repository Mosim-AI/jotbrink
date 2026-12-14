# Changelog

All notable changes to **Jotbrink** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
