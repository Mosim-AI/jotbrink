# Jotbrink — AI Agent & Local MCP v1.0 Guide

**English** | [繁體中文](agent-mcp-guide.zh-TW.md)

Jotbrink provides **three collaboration channels** for AI agents so you can integrate your preferred CLI coding agent, MCP-capable IDE/chat host, OpenAI-compatible HTTP API, or GUI assistant without cloud lock-in.

> All agent profiles and API keys are stored locally outside the repository in **`~/.jotbrink/settings.json`** (Windows: `C:\Users\<username>\.jotbrink\settings.json`).

---

## Quick Comparison

| Workflow | Recommended Channel | Supported Tools |
| :--- | :--- | :--- |
| Select a topic (or circle ink notes) inside Jotbrink and trigger a local CLI to expand, break down tasks, or reorganize into a new file | **Channel A: Local CLI Direct** | Codex CLI, OpenCode CLI, Claude Code CLI, Gemini CLI, Hermes, Kimi, Grok, Antigravity CLI, DSH |
| Work in your existing AI chat/IDE and ask the agent to read, search, annotate, or edit your live Jotbrink canvas directly | **Channel B: MCP v1.0 Server (Recommended)** | Codex, Claude Code, OpenCode, Antigravity, DSH, WorkBuddy, any MCP host |
| Call a hosted or local OpenAI-compatible API (including vision models for ink snapshots) | **Channel C1: HTTP OpenAI-Compatible API** | DeepSeek API, OpenCode Server, OneAPI, local proxies, Doubao Ark API |
| Use a desktop/web AI chat without CLI or MCP support | **Channel C2: Zero-Friction GUI Handoff** | Any web or desktop AI chat window |

---

## Channel A: Local CLI Auto-Discovery (Inside Jotbrink Sidebar)

1. Open the **AI Agent** sidebar → switch to the **Agent Settings** tab → click **Deep Scan Local CLIs**.
2. Jotbrink scans your system `PATH` and common install locations (`~/.local/bin`, `AppData/Roaming/npm`, `.cargo/bin`, Scoop, Python `Scripts`, etc.), detects installed tools + versions, and fills in verified non-interactive flags automatically:
   - **Codex CLI**: `codex exec -` (prompt via `stdin`)
   - **OpenCode CLI**: `opencode run {{prompt}}`
   - **Claude Code CLI**: `claude -p {{prompt}}`
   - **Gemini CLI**: `gemini -p {{prompt}}`
   - **Hermes Agent CLI**: `hermes chat -q {{prompt}} -Q`
3. Click **Test** on any ready agent card to verify non-interactive output.
4. Back in the **Dispatch** tab, select a topic on the canvas, pick a task (Expand Subtopics, Action Plan, Summarize Branch, Article-to-Map, or **Multimodal Canvas + Ink Organize to New File**), review the Markdown preview, and insert or create a new workbook.

> **Tip**: Never point a CLI profile to a pure GUI `.exe` desktop app—use **Channel B (MCP)** or **Channel C2 (GUI Handoff)** for GUI apps.

---

## Channel B: Local MCP v1.0 Server (15 Full-Stack Tools)

The MCP channel lets external AI coding agents read and edit your open Jotbrink workbooks with real-time hot reload in the UI.

### 1. Start Jotbrink
Run Jotbrink locally (`npm start` on port `4173`, or `npm run dev` on port `5173`). Open **AI Agent → MCP** to verify the green **Live Bridge Connected** badge.

### 2. Add the MCP Server Config
Click **Copy MCP Config JSON** inside Jotbrink (auto-fills your local absolute path, `cwd`, and active port).

**Recommended (Zero `npx`/`tsx` & Offline-Ready, built automatically by `npm run build` / `npm run build:mcp`)**:

```json
{
  "mcpServers": {
    "jotbrink": {
      "command": "node",
      "args": [
        "/absolute/path/to/jotbrink/dist/mcp/server.mjs"
      ],
      "cwd": "/absolute/path/to/jotbrink",
      "env": {
        "JOTBRINK_URL": "http://127.0.0.1:4173"
      }
    }
  }
}
```

**Dev Mode Alternative (`npx tsx` without prebuild)**:

```json
{
  "mcpServers": {
    "jotbrink": {
      "command": "npx",
      "args": [
        "tsx",
        "/absolute/path/to/jotbrink/server/mcpServer.ts"
      ],
      "cwd": "/absolute/path/to/jotbrink",
      "env": {
        "JOTBRINK_URL": "http://127.0.0.1:4173"
      }
    }
  }
}
```

> **Windows note**: If your MCP host does not support `cwd`, prefer the prebuilt `node <repo>\dist\mcp\server.mjs` config above (no `cwd` or network needed). When running the TypeScript source directly without `cwd`, use `"command": "<repo>\\node_modules\\.bin\\tsx.cmd"` with `"args": ["<repo>\\server\\mcpServer.ts"]`, or `"command": "cmd"`, `"args": ["/c", "npx", "tsx", "<repo>\\server\\mcpServer.ts"]`.
>
> If `JOTBRINK_URL` is omitted, `server/mcpServer.ts` automatically probes `http://127.0.0.1:4173` first and then `http://127.0.0.1:5173`. Legacy `MINDFLOW_URL` and `mindflow_*` tool names remain accepted at runtime for backward compatibility.

### 3. Complete MCP v1.0 Tool Reference (15 Tools)

| Category | Tool Name | Purpose |
| :--- | :--- | :--- |
| **Workbooks & Search** | `jotbrink_list_open_workbooks` | List all open and disk workbooks with `workbookId`, revision, sheet count, ink layer count, and label count |
| | `jotbrink_get_active_map` | Read Markdown outline (including cached tweet text), selected node, sheets, and topic attributes (`collapsed`, `callout`/`calloutText`, labels, tasks, notes, links); set `includeDetails=true` for `snapshot.annotations.{boundaries,summaries,relationships}`, `snapshot.labelStats`, and `snapshot.inkAnalysis` |
| | `jotbrink_search_workbook` | Search across all sheets by keyword, filter preset (`task-todo`, `has-link`, `has-video`, `has-note`), and `#label` (returns `totalMatches` & `matches[]`) |
| | `jotbrink_create_workbook` | Create a standalone `.jotbrink.json` workbook from Markdown and optionally open it in active UI tabs (`openInUi`, returns `commandId`, `revision`, `workbookId`, `deliveredClients`, `notifiedClients`) |
| | `jotbrink_create_sheet` | Add a new sheet to an existing workbook with optional Markdown tree and layout structure. Automatically switches the active sheet to the newly created tab by default (`activate: true`); pass `activate: false` to stay on the current sheet or pair with `jotbrink_switch_view` to switch tabs later. When both `title` and Markdown `# H1` are provided, `title` sets the root topic and `# H1` becomes a child under root; if `title` is omitted and Markdown has a single `# H1`, that heading is absorbed as the sheet & root title. |
| **Nodes & Structure** | `jotbrink_add_branches` | Insert multi-level Markdown branches under a target topic via the conflict-free server queue (creates `pre-mcp` backup) |
| | `jotbrink_add_links` | Batch-add webpage / YouTube / Bilibili / X tweet URLs and trigger local metadata & thumbnail fetching |
| | `jotbrink_update_topic` | Update single (`topicId`) or batch (`topicIds`) title, note, task status, labels, markers, style, callout, collapse state, or logic side |
| | `jotbrink_organize_topics` | Reparent or reorder (`move`; moving into a collapsed parent automatically expands the parent by design), detach to floating (`detach`), create floating subtrees (`add_floating`), or delete (`delete`). Returns `meta.*` |
| **Labels & Annotations** | `jotbrink_manage_labels` | List workbook-wide label stats (`list`), rename & deduplicate across all sheets (`rename`), or remove (`delete`) |
| | `jotbrink_manage_annotations` | Add, update, or remove cross-branch relationships, module boundaries, and branch summaries |
| **View & Themes** | `jotbrink_switch_view` | Switch structure (`mind-map`, `logic-right`, `logic-left`, `tree-chart`, `tree-table`), elbow/curve style, theme, hand-drawn mode, active sheet, or link display mode |
| | `jotbrink_apply_theme_palette` | Generate a WCAG contrast-protected custom theme from HEX colors or a Coolors URL, save it to settings, and apply it at the target workbook/sheet level (returns unified write receipt `commandId`, `revision`, `appliedOnServer`, `theme`, or `ok: false` if target workbook does not exist) |
| **Multimodal & Ink** | `jotbrink_export_canvas_snapshot` | Export merged mind-map + ink SVG/PNG snapshot: actively requests a fresh browser PNG render over SSE matching the latest workbook `revision` (returning MCP `image` + `previewRevision`), or reports `pngUnavailable` (`no_browser_client` / `no_browser_preview` / `render_timeout` / `stale_preview`) with `hint`. Always returns Markdown + `inkAnalysis` |
| | `jotbrink_manage_ink_layers` | List (`analysis.layers`), rename, show/hide, lock, reorder, delete/clear ink layers, or programmatically draw AI annotation boxes/circles/arrows (`meta.layerId`) |

### Conflict-Free L2 Sync Architecture
- **Targeted Routing**: Every read/write tool accepts optional `workbookId` and `sheetId`. When omitted, the server targets the user's most recently focused workbook so edits never bleed into other open tabs.
- **Per-Workbook FIFO Queue + 3-Way Merge**: Concurrent writes from multiple agents and browser tabs are serialized per workbook with optimistic revision tracking and node-level 3-way merge.
- **Authoritative Persistence Rule (`appliedOnServer`)**: Treat `appliedOnServer: true` as the sole authoritative indicator that a write succeeded and persisted to disk. If no browser tab currently has that workbook open, `deliveredClients` will be `0` alongside a `warning` field—**do not retry the write**, as the change is already saved and will appear on next open/reload.
- **Live Bridge Diagnostics**: Inspect `GET /api/bridge/health` on your local Jotbrink server to check `version`, `bundle` staleness (`ready`/`mtime`/`stale`), `exportsDir`, `previews[]` (revision & byte size), `connectedClients`, `activeWorkbookId`, and each connected window's `openWorkbookIds` and `lastSeenAt`.
- **OpenCode MCP Format**: In the **MCP Reverse Bridge** tab, switch between **Standard (`mcpServers`)** and **OpenCode (`mcp` with `type: "local"`)** to copy the exact JSON format required by your host.
- **Automatic Safety Net**: Every MCP mutation writes a `pre-mcp` disk snapshot to `~/.jotbrink/history/` before modifying the workbook, and browser tabs hot-reload changes onto the `Ctrl+Z` undo stack.

---

## Channel C: OpenAI-Compatible HTTP API & GUI Handoff

- **HTTP API**: Configure any OpenAI-compatible Base URL (e.g., `https://api.deepseek.com/v1`, local proxy, or Ark API), Model ID, and API Key inside **Agent Settings**. Keys stay strictly in `~/.jotbrink/settings.json`.
- **GUI Handoff**: Select the **GUI Handoff** profile, click **Copy Task Pack** to copy structured context + Markdown formatting instructions (and ink snapshot paths if present), paste into any AI chat window, then paste the response back into Jotbrink's preview box to insert or create a new workbook.
