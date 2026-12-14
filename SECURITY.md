# Security Policy

## Supported Versions

Security fixes are provided for the latest minor release on the `main` branch:

| Version | Supported |
| ------- | --------- |
| `1.2.x` | Yes       |
| `< 1.2` | No        |

---

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub Issues.**

Instead, please report them privately using GitHub's native **Private Vulnerability Reporting**:

1. Visit **[https://github.com/Mosim-AI/jotbrink/security/advisories/new](https://github.com/Mosim-AI/jotbrink/security/advisories/new)** (or open the **Security** tab → **Advisories** → **Report a vulnerability**).
2. Provide a clear description of the vulnerability, affected component(s), steps to reproduce, and potential impact.

### What to Expect

- **Acknowledgement**: Within 3–5 business days.
- **Triage & Fix**: Critical and high-severity issues affecting local-network boundaries, command execution, or filesystem safety are prioritized immediately.
- **Coordinated Disclosure**: Once a fix is released, we will publish a GitHub Security Advisory crediting the reporter (unless anonymity is requested).

---

## Security Architecture & Scope

Jotbrink is designed as a **local-first** application (`127.0.0.1` by default, with optional opt-in LAN mode `0.0.0.0`). Key security boundaries in scope include:

- **Loopback Enforcement**: Runtime shutdown (`/api/runtime/shutdown`) strictly rejects non-loopback requests.
- **SSRF Prevention**: Local link-preview fetching (`server/linkPreviewHandler.ts`) validates URLs and blocks private/loopback IP ranges.
- **Filesystem Isolation**: Workbook (`server/workbooksHandler.ts`) and snapshot history (`server/historyHandler.ts`) handlers sanitize IDs against path traversal and write atomically within the configured data directory (`~/.jotbrink/`).
- **Local CLI Execution**: Agent CLI invocation (`server/agentBridgeHandler.ts`) rejects unsafe shell metacharacters and executes configured binaries without a shell wrapper.

> **Deployment Note**: When running Jotbrink with `HOST=0.0.0.0` (LAN / Docker mode), place it behind a private mesh VPN (such as Tailscale) or an authenticated HTTPS reverse proxy (such as Caddy or Cloudflare Access) rather than exposing port `4173` directly to the public internet.
