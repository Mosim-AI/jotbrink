# Jotbrink Public Roadmap

This roadmap outlines upcoming open-source milestones for **Jotbrink** (`AGPL-3.0-only`) as well as the boundary with our separately maintained commercial edition (**Jotbrink Studio**).

---

## Open-Source Core (`Mosim-AI/jotbrink` — AGPL-3.0)

### `v1.2.1` — Full UI Internationalization (English + 繁體中文 + 简体中文 + Language Pack v1) ✅
- [x] Introduce a lightweight `i18n` dictionary layer across all menus, modals, inspector panels, toasts, and MCP tool descriptions.
- [x] Ship 3 built-in locales (`en`, `zh-TW`, `zh-CN`) with smart browser locale auto-detection (`auto`) and instant switching in Global Settings and Command Palette.
- [x] Define **Jotbrink Language Pack v1** JSON specification (`docs/i18n-language-pack-spec.md`), JSON Schema, CLI validator (`npm run i18n:validate`), and live custom `.json` pack import/export in Global Settings.
- [x] Expand starter templates (8 localized templates) and onboarding welcome workbooks across all 3 built-in locales.

### `v1.2.2` — Non-Invasive Frontend Extension Registry & Server Plugin Hooks ✅
- [x] Introduce zero-overhead frontend extension slots (`TopToolbar`, `TopicNodeView`, `InspectorPanel`, `ExportModal`, `CommandPalette`, side panels, and overlays) and namespaced JSON metadata preservation.
- [x] Export composable `createJotbrinkServer` and `createJotbrinkLocalApiPlugin` factories with `pre-core` / `post-core` HTTP routes, custom WebSocket upgrade channels, and lifecycle hooks.

### `v1.3.0` — UI/UX Streamline, Collaboration Controls & MCP `2025-06-18` Workstation ✅
- [x] Streamline top toolbar and progressive-disclosure XMind-style collapsible Inspector, OpenCode-style dual-pane Global Settings (custom `.ttf/.woff2` fonts + built-in safe GitHub updater), PureRef floating Ink Toolbar, and 6-surface manual UI drag reordering.
- [x] Upgrade canvas ergonomics (0-node empty canvas, free root dragging, MindNode sibling drag-reorder & dynamic 4-side relationship snapping, standalone HTML export, and keyless IG / FB / Threads link previews).
- [x] Ship 3-mode Collaboration Host Controls (LAN toggle, `:443`-safe Tailscale Serve, managed Cloudflare Quick Tunnel, offline SVG QR, and fast summary boot), prebundled `dist/mcp/server.mjs` (`2025-06-18`, live SSE PNG rendering, `outputSchema`/`structuredContent`), and loopback/remote-masking security hardening.

### `v1.4.0` — Plugins, workspace layout and security (in preparation)
- Open the Markdown notes pane and Inspector independently.
- Manage plugins and build the optional Waterfall workspace view.
- Tighten collaboration and export protections, and validate Node.js 24 and 22 LTS builds.

### Future work — Enhanced Agent & Research Workflows
- Richer MCP batch operations (diff previews, structured multi-sheet templates, and selective ink-region exports).
- Improved Markdown / Mermaid / LaTeX rendering inside split notes and exported SVGs.
- Expanded automated integration tests across desktop, mobile PWA, and MCP JSON-RPC flows.

---

## Commercial Edition (`Jotbrink Studio` — Proprietary, Separate Repository)

Maintained separately by **Mosim-AI** under a commercial license (see [`COMMERCIAL-LICENSE.md`](COMMERCIAL-LICENSE.md)) to sustainably fund ongoing development of the open-source core:

- **3D Animation & Media Review Suite**: Frame-accurate video playback, synchronized canvas ink over video frames, shot-by-shot review timelines, and pipeline hooks inspired by studio dailies workflows.
- **Cloud Sync & Team Workspaces**: Managed / self-hosted multi-device sync, conflict audit trails, and shared team libraries.
- **Enterprise Controls**: Role-based access control (RBAC), SSO / SAML, compliance audit logs, and commercial licensing without AGPL copyleft obligations.
- **Turnkey Packaging**: Code-signed Windows / macOS installers, automatic updates, and priority support SLAs.

---

*Have a workflow suggestion for the open-source core? Open a [Feature Request](https://github.com/Mosim-AI/jotbrink/issues/new?template=feature_request.yml) or join [GitHub Discussions](https://github.com/Mosim-AI/jotbrink/discussions).*
