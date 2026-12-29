<p align="center">
  <img src="public/icons/icon-512.png" alt="Jotbrink Logo" width="88" height="88" />
</p>

<h1 align="center">Jotbrink</h1>

<p align="center">
  <strong>Local-First Visual Thinking, Real-Time Ink Collaboration &amp; 15-Tool MCP v1.0 Workstation for AI Coding Agents</strong>
</p>

<p align="center">
  <strong>English</strong> | <a href="README.zh-TW.md">繁體中文</a>
</p>

<p align="center">
  <a href="https://github.com/Mosim-AI/jotbrink/actions/workflows/ci.yml"><img src="https://github.com/Mosim-AI/jotbrink/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-blue.svg" alt="License: AGPL-3.0" /></a>
  <a href="COMMERCIAL-LICENSE.md"><img src="https://img.shields.io/badge/Commercial%20License-Available-indigo.svg" alt="Commercial License" /></a>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-24%20LTS-339933.svg" alt="Node.js 24 LTS" /></a>
  <a href="docs/agent-mcp-guide.md"><img src="https://img.shields.io/badge/MCP%20v1.0-15%20Tools-7C3AED.svg" alt="MCP v1.0" /></a>
</p>

<p align="center">
  <img src="docs/assets/social-preview.png" alt="Jotbrink — Local-First Mind Mapping & 15-Tool MCP v1.0 Workstation" width="100%" />
</p>

---

**Jotbrink** (by **Mosim-AI**) is a local-first mind mapping and visual thinking studio engineered for developers, researchers, and AI-assisted teams. Every workbook, version snapshot, theme, custom font, and shortcut lives on your own disk (`~/.jotbrink/`), while a built-in **15-tool Model Context Protocol (MCP v1.0)** server lets **Codex CLI, OpenCode, Claude Code, Gemini CLI**, and any MCP-compatible agent read, annotate, reorganize, and synthesize your visual maps in real time.

---

## Why Jotbrink?

- **True Local-First Ownership**: Zero mandatory accounts, zero cloud lock-in. Workbooks (`.jotbrink.json`), settings, version history snapshots, and image exports live outside the repo in `~/.jotbrink/`.
- **AI-Native via MCP v1.0 (15 Full-Stack Tools)**: Instead of copying and pasting outlines manually, let Codex, Claude Code, or OpenCode inspect your map, search tasks/tags, attach links, reorganize branches, draw annotation boxes, or synthesize a brand-new map from your canvas + hand-drawn ink strokes.
- **Spatial Ink-to-Structure Multimodal Workflow**: Sketch circles and arrows directly on top of your mind map in PureRef-style ink layers—Jotbrink computes geometric enclosures and directional arrows against node bounding boxes so multimodal agents understand *which nodes you circled* and *where your arrows point*.
- **Conflict-Free Multi-Window & Multi-Agent Sync**: Server-authoritative FIFO queues, optimistic revision tracking, node-level 3-way merge, and automatic `pre-mcp` disk snapshots guarantee safe concurrent editing across browser windows, mobile devices, and external AI agents.

---

## Key Features

### Visual Thinking & Structured Layouts
- **Multiple Structures**: Mind Map, Right/Left Logic Charts (curved or rounded elbow connectors with per-branch side flip), Tree Chart, Tree Table, and Outline view.
- **Rich Visual Elements**: Floating topics, snap-to-grid positioning, cross-branch relationships, module boundaries, branch summaries, callout bubbles, priority/symbol markers, `#labels`, and task rollups.
- **Dual-Pane Productivity**: Side-by-side Dual-File Split (`Alt+S`), TipTap WYSIWYG Markdown Split Notes (`Alt+N`), Version History Drawer with pinned milestones (`Alt+H`), Zen Mode (`Alt+Z`), Pitch Presentation Mode (`F5`), and Branch Drill-Down (`F6`). The Markdown note pane can stay open alongside dual-file or plugin-view splits and remains visible when you return to a single canvas (**Single** on the workbook tab bar or `Alt+S` with the note pane already open).
- **Smart Clipboard & Embedded Media**: Paste URLs (YouTube, Bilibili, **Instagram / Facebook / Threads**, web pages, and **X / Twitter** public posts) to auto-fetch metadata, thumbnails, and offline-cached tweet cards; paste multi-level Markdown lists directly into subtrees. On localhost (`127.0.0.1` / `::1`), a plain left-click on an `http://` or `https://` topic link opens it in your OS default browser; LAN or mobile clients open the same links in a normal in-app new tab.

### AI Agents & MCP v1.0
- **Local CLI Auto-Discovery**: One-click scan detects installed local coding agents (`Codex CLI`, `OpenCode`, `Claude Code`, `Gemini CLI`, `DeepSeek Harness`, `Hermes`, `Kimi`, `Grok`, etc.) with verified non-interactive flags.
- **15-Tool MCP Server (`dist/mcp/server.mjs` / `server/mcpServer.ts`)**: Full read/write, search, batch update, reorganization, workbook-wide label governance, visual annotations, theme palette generation, ink layer control, and on-demand multimodal SVG/PNG canvas snapshots—with one-click **Standard `mcpServers`** and **OpenCode `mcp`** config snippets.
- **HTTP & GUI Fallbacks**: Supports any OpenAI-compatible API endpoint plus one-click structured Markdown handoff for GUI-only AI apps.

### Collaboration, Cross-Platform & Customization
- **Real-Time WebSocket Collaboration & 3-Mode Host Controls**: Live multi-user cursors, per-node editing locks, synchronized world-coordinate ink layers, offline SVG QR codes, and one-click host controls for **LAN**, **Tailscale Serve** (with automatic port `:443` protection), and **Cloudflare Quick Tunnel**.
- **Theme, Fonts, Shortcuts & Safe Updates**: WCAG contrast-protected custom theme generator with full UI chrome sync, built-in + local system + custom `.ttf/.woff2` font support, 35 customizable cross-platform shortcuts (`e.code`), OpenCode-style dual-pane Settings, and built-in GitHub update check & one-click safe update.
- **Plugins & Marketplace**: Install and manage extensions under Global Settings → **Plugins & Marketplace**. Enabled plugins that provide workspace views appear in the top toolbar **Plugin Views** menu (**Installed Plugin Views**) and on the **Installed** tab, where you can **Open View**, configure settings, or toggle a plugin off to hide its toolbar entries and deactivate its views.
- **Interoperability**: Bidirectional `.xmind` ZIP import/export (including legacy XMind 8 XML), standalone **HTML**, OPML 2.0, Markdown, JSON, Vector SVG, 2x/3x PNG, and Print-to-PDF.
- **Multi-Locale UI & Extensible Language Packs (`en` / `繁體中文` / `简体中文`)**: Full interface, 8 starter templates, onboarding workbook, and 15 MCP tool descriptions with smart browser auto-detection (`auto`), instant switching in Global Settings or Command Palette (`Ctrl+K`), and standard JSON **Language Pack v1** import/export (`docs/i18n-language-pack-spec.md`) for community languages.
- **Desktop & Mobile Ready**: Windows silent desktop launcher (`Jotbrink.vbs` + native Chromium `--app=` window + multi-res `.ico`), macOS/Linux one-click launcher (`start-jotbrink.command`), installable Mobile/Foldable PWA with adaptive outliner/canvas views, and Docker Compose self-hosting.

---

## Quickstart (30 Seconds)

Use **Node.js 24 LTS** (the default in `.nvmrc`) or **22 LTS** (22.13.0 or newer in 22.x). Node 20 is no longer supported.

**Upgrading an existing installation** — Back up your user data (`~/.jotbrink`), check `node -v`, and ensure you are running a stable release of **Node.js 24 LTS** (recommended) or **Node.js 22 LTS** (`22.13.0` or newer in `22.x`) before updating. Stop Jotbrink and restart the server after switching Node versions so the running process uses the new runtime. Because in-app updates are executed by the currently running server, upgrading from an older version (such as v1.3.0) only gains the new Node-check and rollback safeguards after updating and restarting into a release that includes them. After pulling manually, run `npm ci` (or `npm install` if no `package-lock.json` exists) and `npm run build` before restarting.

For the first upgrade from an older updater, keep the old installation intact and build the new release in a separate directory. Stop the old service before switching. If verification fails, stop the new service and reopen the old installation. Preserve both the data backup and any newer edits.

If an older version's in-app upgrade failed mid-way: inspect `git log -n 1`, `git status`, and `node -v` first without discarding local changes. Stop Jotbrink, run `npm ci` (with lockfile) or `npm install` (without lockfile), then `npm run build`, and restart once it succeeds. If `HEAD` is unclear or local modifications exist, inspect them manually instead of running a hard reset.

```bash
git clone https://github.com/Mosim-AI/jotbrink.git
cd jotbrink
npm ci
npm run build
npm start
```

Open **[http://127.0.0.1:4173](http://127.0.0.1:4173)** in your browser.

### Platform Launchers

| Platform | Command / File | Notes |
| :--- | :--- | :--- |
| **Windows (Silent App)** | `Jotbrink.vbs` or `install-desktop-shortcut.bat` | Zero console window, standalone Chromium `--app=` window, Desktop & Start Menu shortcuts. Stop anytime with `stop-jotbrink.bat`. |
| **Windows (LAN / Mobile)** | `Jotbrink-LAN.vbs` or `start-jotbrink.bat --lan` | Binds `0.0.0.0:4173` for Wi-Fi / Tailscale mobile collaboration. |
| **macOS** | `./start-jotbrink.command` (add `--lan` for LAN) | Auto-installs/builds on first run and opens browser (`chmod +x start-jotbrink.command`; double-click in Finder). |
| **Linux (Ubuntu / Debian)** | `./start-jotbrink.command` or `npm start` (x86_64 & ARM64) | Standard Bash launcher (opens browser via `xdg-open` on desktop; add `--lan` or `HOST=0.0.0.0` for headless / remote hosts). |
| **Docker (24/7 Self-Host)** | `cd deploy && docker compose up -d --build` | Published on the host loopback address. Use a clean build context. Data lives in `./deploy/jotbrink-data/`. See [`deploy/MOBILE-REMOTE-GUIDE.md`](deploy/MOBILE-REMOTE-GUIDE.md). |
| **Development Mode** | `npm run dev` | Hot-reloading Vite dev server with full local API & WebSocket hub on port `5173`. |

### Linux (Ubuntu / Debian, x86_64 & ARM64)

1. Install **Node.js 24 LTS** (Ubuntu's default `apt` repository often ships an older version; `nvm` or NodeSource is recommended):
   ```bash
   curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
   source ~/.bashrc
   nvm install 24
   ```
2. Clone and launch:
   ```bash
   git clone https://github.com/Mosim-AI/jotbrink.git
   cd jotbrink
   chmod +x start-jotbrink.command
   ./start-jotbrink.command        # or ./start-jotbrink.command --lan for headless / remote access
   ```
3. For 24/7 background hosting, run `cd deploy && docker compose up -d --build` (native `amd64` and `arm64`) or wrap `npm start` in a `systemd` user service.

---

### Sharing and host permissions

Use **Collab → Start Quick Tunnel** to manage the temporary HTTPS origin automatically. A manual tunnel needs the exact `JOTBRINK_TRUSTED_PROXY_ORIGINS` value and a restart. See the [remote access guide](deploy/MOBILE-REMOTE-GUIDE.md) for setup, revocation and Docker limitations.

## Connect Your AI Agent via MCP v1.0

Run the agent on the host. Keep `JOTBRINK_URL` on direct loopback for MCP writes. Sharing a browser session does not grant host CLI or MCP management access.

1. Start Jotbrink (`npm start` on port `4173`, or `npm run dev` on port `5173`).
2. Add the following to your MCP client configuration (**Codex, Claude Code, OpenCode, Antigravity**, etc.), or copy the auto-populated snippet directly from Jotbrink's **AI Agent → MCP** tab:

```json
{
  "mcpServers": {
    "jotbrink": {
      "command": "node",
      "args": ["/absolute/path/to/jotbrink/dist/mcp/server.mjs"],
      "cwd": "/absolute/path/to/jotbrink",
      "env": {
        "JOTBRINK_URL": "http://127.0.0.1:4173"
      }
    }
  }
}
```

### Included MCP Tools (15)

| Category | Tools |
| :--- | :--- |
| **Workbooks & Search** | `jotbrink_list_open_workbooks`, `jotbrink_get_active_map`, `jotbrink_search_workbook`, `jotbrink_create_workbook`, `jotbrink_create_sheet` |
| **Structure & Content** | `jotbrink_add_branches`, `jotbrink_add_links`, `jotbrink_update_topic`, `jotbrink_organize_topics` |
| **Labels & Annotations** | `jotbrink_manage_labels`, `jotbrink_manage_annotations` |
| **View & Theming** | `jotbrink_switch_view`, `jotbrink_apply_theme_palette` |
| **Multimodal & Ink** | `jotbrink_export_canvas_snapshot`, `jotbrink_manage_ink_layers` |

See the complete **[AI Agent & MCP v1.0 Guide](docs/agent-mcp-guide.md)** for workflows, prompts, and CLI auto-discovery details.

---

## Data Storage & Legacy Compatibility

Jotbrink keeps your personal data strictly separated from source code under **`~/.jotbrink/`** (override anytime with `JOTBRINK_CONFIG_DIR`):

- `workbooks/` — Mind map files (`.jotbrink.json`, also reads legacy `.mindflow.json`)
- `settings.json` — Custom themes, 35 keybindings, agent profiles, and preferences
- `history/` — Automatic `pre-mcp` / interval snapshots and pinned manual milestones
- `exports/` — Canvas + ink PNG/SVG snapshots saved for multimodal AI inspection

> **Upgrading from an earlier local `~/.mindflow/` install?** On first startup, Jotbrink automatically and **non-destructively copies** your `workbooks/`, `settings.json`, `history/`, and `exports/` into `~/.jotbrink/` without modifying or deleting `~/.mindflow/`. Existing `MINDFLOW_CONFIG_DIR`, `MINDFLOW_URL`, and `mindflow_*` MCP tool names also remain supported at runtime.

---

## Testing & Verification

```bash
npm test        # Run the Vitest unit and integration suites
npm run build   # Runs tsc --noEmit + Vite production build + dist/mcp/server.mjs bundle
```

---

## Tech Stack

- **Frontend**: React 19, TypeScript 5.7, Vite 6, Tailwind CSS v4, Zustand 5, Immer, TipTap 3, KaTeX, JSZip, IndexedDB (`idb`)
- **Local Server & MCP**: Node.js 24 or 22.13+ (22.x) native HTTP server, `ws` WebSocket collaboration hub, stdio JSON-RPC 2.0 MCP v1.0 server (`tsx`)
- **Testing**: Vitest 4

---

## Licensing & Contribution Policy

**Copyright (C) 2026 C.J. Yen (Mosim-AI).**

- **Open Source License**: Licensed under the **[GNU Affero General Public License v3.0 (`AGPL-3.0-only`)](LICENSE)**.
- **Commercial Dual License**: Need to embed Jotbrink in a proprietary product, deploy a closed-source SaaS modification, or license upcoming **Jotbrink Studio** commercial features? See **[COMMERCIAL-LICENSE.md](COMMERCIAL-LICENSE.md)**.
- **Open Source, Not Open Contribution**: Bug reports, feature requests, and workflow discussions are warmly welcomed in Issues and Discussions; external code pull requests are not merged to maintain single-copyright dual licensing (no CLA needed). See **[CONTRIBUTING.md](CONTRIBUTING.md)**.

---

## Documentation Index

- **[繁體中文完整指南](README.zh-TW.md)** — Installation, LAN/Tailscale sync, background service guide, and troubleshooting
- **[AI Agent & MCP v1.0 Guide](docs/agent-mcp-guide.md)** ([繁體中文](docs/agent-mcp-guide.zh-TW.md))
- **[Language Pack v1 Specification](docs/i18n-language-pack-spec.md)** ([繁體中文](docs/i18n-language-pack-spec.zh-TW.md)) · **[JSON Schema](docs/locale-pack.schema.json)**
- **[Mobile / Foldable PWA & Docker Self-Hosting Guide](deploy/MOBILE-REMOTE-GUIDE.md)**
- **[Changelog](CHANGELOG.md)** · **[Public Roadmap](ROADMAP.md)** · **[Security Policy](SECURITY.md)** · **[Code of Conduct](CODE_OF_CONDUCT.md)**
