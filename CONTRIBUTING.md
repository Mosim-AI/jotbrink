# Contributing to Jotbrink

Thank you for your interest in **Jotbrink**!

## Open Source, Not Open Contribution

Like [SQLite](https://www.sqlite.org/copyright.html) and [Litestream](https://litestream.io/), **Jotbrink is Open Source, Not Open Contribution**:

- **We warmly welcome** bug reports, reproducible test cases, feature requests, workflow ideas, MCP integration feedback, and discussions in [GitHub Issues](https://github.com/Mosim-AI/jotbrink/issues) and [GitHub Discussions](https://github.com/Mosim-AI/jotbrink/discussions).
- **We do not merge external code Pull Requests.**

### Why?

1. **Dual-Licensing Integrity**: Jotbrink is dual-licensed under `AGPL-3.0-only` and a [Commercial License](./COMMERCIAL-LICENSE.md). Keeping copyright consolidated under a single copyright holder (`C.J. Yen / Mosim-AI`) eliminates the friction of Contributor License Agreements (CLAs) and ensures clean provenance for both open-source and commercial users.
2. **Focused Maintenance**: Keeping implementation within the core maintainer team allows rapid iteration across the canvas engine, real-time collaboration hub, and 15-tool MCP v1.0 server without multi-week PR review bottlenecks.

Because we do not accept external code contributions, **no CLA is required** to participate in Issues or Discussions.

### Ideas & Snippets in Issues

If you share a bug reproduction, design suggestion, or short diagnostic snippet in an Issue, we treat it strictly as a problem description or feature request and re-implement any resulting fix independently from scratch.

You are always welcome to **fork Jotbrink** and build your own modifications under the terms of the [GNU AGPL v3.0](./LICENSE).

---

## How You Can Help

- **Report Bugs**: Use the [Bug Report](https://github.com/Mosim-AI/jotbrink/issues/new?template=bug_report.yml) form with OS, browser, Node.js version, and clear reproduction steps.
- **Request Features**: Share concrete visual-thinking or AI-agent / MCP workflows via the [Feature Request](https://github.com/Mosim-AI/jotbrink/issues/new?template=feature_request.yml) form.
- **Report Security Issues Privately**: See [SECURITY.md](./SECURITY.md).

---

## Building & Testing Locally (For Verification & Forks)

Use **Node.js 24 LTS** by default (`nvm use` with `.nvmrc`). Node 22 LTS is supported from 22.13.0 through 22.x. CI checks the minimum and current patch releases of both lines on Windows and Ubuntu. Node 20 support has ended.

```bash
npm ci --engine-strict
npm test        # Run the Vitest unit & integration suite
npm run build   # Type-check (tsc --noEmit) and build production bundle
npm run dev     # Start local Vite dev server with full API & WS hub
```
