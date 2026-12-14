# Jotbrink Public Roadmap

This roadmap outlines upcoming open-source milestones for **Jotbrink** (`AGPL-3.0-only`) as well as the boundary with our separately maintained commercial edition (**Jotbrink Studio**).

---

## Open-Source Core (`Mosim-AI/jotbrink` — AGPL-3.0)

### `v1.2.1` — Full UI Internationalization (English + 繁體中文)
- Introduce a lightweight `i18n` dictionary layer across all menus, modals, inspector panels, toasts, and MCP tool descriptions.
- Default cleanly to English or auto-detect browser locale (`en` / `zh-TW`), with a one-click language switcher in Global Settings.
- Expand English starter templates and onboarding welcome workbook.

### `v1.3.0` — UI/UX Streamline & Core Extension Hooks
- Simplify top toolbar and inspector ergonomics with progressive disclosure for power-user controls.
- Introduce clean internal extension points (`CanvasOverlayRegistry`, `SidebarPanelRegistry`, `NodeCardRendererRegistry`, and `ServerPluginRouter`) so vertical workflows can plug into the core canvas cleanly without coupling.
- Improve accessibility (ARIA landmarks, focus traps, keyboard navigation) and performance for 2,000+ node maps.

### `v1.4.0` — Enhanced Agent & Research Workflows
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
