# Jotbrink Language Pack Specification (v1)

**English** | [繁體中文](i18n-language-pack-spec.zh-TW.md)

This specification defines **Jotbrink Language Pack v1** — the pure-JSON localization format validated by [locale-pack.schema.json](locale-pack.schema.json), enforced at runtime by `src/i18n/packSchema.ts`, and supported by the built-in CLI (`npm run i18n:export` / `npm run i18n:validate`).

---

## 1. Overview & Built-in Locales

Jotbrink ships with **three built-in interface languages** and supports **unlimited user-imported custom language packs**:

| Code | Endonym (`name`) | English Name | `<html lang>` | `Intl` Tag | Direction |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `en` | English | English | `en` | `en-US` | `ltr` |
| `zh-TW` | 繁體中文 | Traditional Chinese | `zh-Hant` | `zh-TW` | `ltr` |
| `zh-CN` | 简体中文 | Simplified Chinese | `zh-Hans` | `zh-CN` | `ltr` |

### Browser `auto` Locale Detection

When **Interface Language** is set to `auto` (the default), Jotbrink resolves the active locale from `navigator.languages[0]` (or `navigator.language`; in Node/CLI mode, `process.env.JOTBRINK_LOCALE`) in the following order:

1. **Exact custom pack match** (case-insensitive): if a user-imported custom pack matches the browser tag exactly (e.g. `pt-BR` or `en-GB`), it wins first so regional custom packs take precedence.
2. **Built-in Chinese variant routing**:
   - `zh-TW`, `zh-HK`, `zh-MO`, `zh-Hant`, or `zh-Hant-*` → **`zh-TW`**
   - `zh-CN`, `zh-SG`, `zh-Hans`, `zh-Hans-*`, `zh`, or other `zh-*` → **`zh-CN`**
3. **Base-language custom pack match**: if the primary language subtag matches a registered custom pack (e.g. browser `fr-FR` → custom pack `fr`), that custom pack is selected.
4. **Default fallback**: any other locale resolves to **`en`**.

### Safe Runtime Fallback Chain

Every translation lookup resolves safely without crashing or displaying empty UI controls:

```text
customPack.messages[key]  →  MESSAGES[pack.fallback][key]  →  EN_MESSAGES[key]  →  key
```

This means **partial community translations** work cleanly on day one and stay forward-compatible as Jotbrink adds new keys in future releases.

---

## 2. Tiered Architecture & How to Add Languages

Jotbrink uses a clean **two-tier localization model**:

- **Tier 1 (Built-in Core Locales)**: The main repository (`Mosim-AI/jotbrink`) ships only the three core locales maintained at 100% quality by the core team — **`en` (English)**, **`zh-TW` (Traditional Chinese)**, and **`zh-CN` (Simplified Chinese)** (including full UI, 8 starter templates, welcome workbooks, and 15 MCP tool descriptions). External community packs are **not merged into the main repository**.
- **Tier 2 (Community Language Packs)**: All additional languages live outside the core repository as pure-JSON Language Packs installed on demand onto the user's local machine for permanent offline use, keeping core bundle size flat and decoupling translation fixes from app releases.

### Path A (Available Now) — Local Self-Import & Community Sharing

Best for translating Jotbrink into additional languages (such as Korean `ko`, German `de`, French `fr`, Spanish `es`, Portuguese `pt-BR`) or regional variants **without touching any source code**:

1. **Export the base template**:
   - In the app: open **Global Settings → Interface Language** and click **Export Base Template (en.json)** (`en.jotbrink-locale.json`), **or**
   - From the terminal: run `npm run i18n:export`.
2. **Edit metadata & translate values**:
   - Update `code`, `name`, `englishName`, `htmlLang`, `intlTag`, `direction`, `fallback`, `author`, and `license`.
   - Translate the values inside `messages` (omit any keys you are not ready to translate yet).
3. **Validate locally**:
   ```bash
   npm run i18n:validate -- ./my-lang.jotbrink-locale.json
   ```
4. **Import directly in Jotbrink**:
   - Open **Global Settings → Interface Language** → click **Import Language Pack (.json)** and select your `.json` file.
   - Jotbrink validates the file, activates the language immediately, registers it in both **Settings** and the **Command Palette** (`Ctrl+K` / `⌘K`), and persists it outside the repo in **`~/.jotbrink/settings.json`** (`customLanguagePacks`) so future app updates never erase it.
5. **Share with other users**:
   - Post your `.jotbrink-locale.json` file in GitHub Discussions, a GitHub Gist, or your own repository so anyone can import it in one click.

### Path B (Planned, after `v1.3.0` UI Stabilization) — Standalone Community Locale Registry (`Mosim-AI/jotbrink-locales`) & One-Click UI Install

Once the `v1.3.0` UI/UX streamlining stabilizes, the maintainers will launch a dedicated public repository **`Mosim-AI/jotbrink-locales`** as a zero-backend community locale registry:

1. **Open PRs in the dedicated locale repo**: Translators submit pure `.json` language pack PRs directly to `Mosim-AI/jotbrink-locales`, gated automatically by GitHub Actions running `i18n:validate`.
2. **Static registry index (`index.json`)**: On merge, CI regenerates a static `index.json` manifest (locale metadata, coverage %, target appVersion, author, and SHA-256 digest) served via static hosting.
3. **Opt-in one-click install in Settings**: Jotbrink will offer an **"Install More Languages"** drawer that **only contacts the network when explicitly opened by the user** (preserving strict Local-First privacy), verifies both `packSchema` safety and SHA-256 checksums, and saves installed packs locally to `~/.jotbrink/locales/` for permanent offline use.
4. **Decoupled updates without polluting core**: Translation fixes go live immediately without waiting for a core release, while `Mosim-AI/jotbrink` preserves 100% single-copyright provenance and fixed bundle size.

---

## 3. Exact JSON Format & Metadata Field Reference

### Real Example: Official Built-in Simplified Chinese Pack (excerpt of [`src/i18n/packs/zh-CN.json`](../src/i18n/packs/zh-CN.json))

The following is an excerpt of the Simplified Chinese pack that **actually ships** in this repository (the full file contains 1,897 entries). Community custom packs use exactly the same structure:

```json
{
  "$schema": "../../../docs/locale-pack.schema.json",
  "schemaVersion": 1,
  "code": "zh-CN",
  "name": "简体中文",
  "englishName": "Simplified Chinese",
  "htmlLang": "zh-Hans",
  "intlTag": "zh-CN",
  "direction": "ltr",
  "fallback": "en",
  "author": "Mosim-AI",
  "license": "CC0-1.0",
  "appVersion": "1.2.1",
  "messages": {
    "app.title": "Jotbrink — 视觉思维与 AI 思维导图",
    "common.save": "保存",
    "common.cancel": "取消",
    "settings.language.title": "界面语言",
    "settings.language.detected": "当前检测：{language}"
  }
}
```

> **English reference values**: the keys above map to `"Save"`, `"Cancel"`, `"Interface Language"`, and `"Currently: {language}"` in the English base dictionary. Note that the `{language}` placeholder must be preserved verbatim (see Rule 3 in Section 4).
>
> **Custom import note**: `en`, `zh-TW`, and `zh-CN` are protected built-in codes, so this example validates only in `--builtin` mode. To author a new custom pack, replace `code`, `name`, `englishName`, `htmlLang`, and `intlTag` with your target locale's values and keep the same structure; the fastest starting point is the full English base template exported by `npm run i18n:export`.

### Metadata & Payload Field Reference

| Field | Required | Type / Constraint | Example | Description |
| :--- | :---: | :--- | :--- | :--- |
| `$schema` | No | `string` | `"./locale-pack.schema.json"` | Optional JSON Schema path/URI for IDE validation and autocomplete. |
| `schemaVersion` | **Yes** | Literal `1` | `1` | Schema version of the pack format. Must be `1`. |
| `code` | **Yes** | BCP 47 tag (`^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}\|\d{3}))?$`) | `"en"`, `"zh-TW"`, `"zh-CN"` | Unique locale identifier. `"auto"` is reserved; built-in codes (`en`, `zh-TW`, `zh-CN`) cannot be overwritten by custom user imports. |
| `name` | **Yes** | `string` (1–48 chars) | `"English"`, `"繁體中文"`, `"简体中文"` | Native endonym displayed in the Settings switcher and Command Palette. |
| `englishName` | **Yes** | `string` (1–64 chars) | `"English"`, `"Traditional Chinese"`, `"Simplified Chinese"` | English name used for Command Palette keywords and metadata. |
| `htmlLang` | **Yes** | BCP 47 tag | `"en"`, `"zh-Hant"`, `"zh-Hans"` | Value written to `<html lang="...">` for screen readers, typography, and hyphenation. |
| `intlTag` | **Yes** | BCP 47 tag | `"en-US"`, `"zh-TW"`, `"zh-CN"` | Locale tag passed to `Intl` date, time, and number formatters. |
| `direction` | **Yes** | `"ltr"` \| `"rtl"` | `"ltr"` | Writing direction written to `<html dir="...">`. |
| `fallback` | No | `"en"` \| `"zh-TW"` \| `"zh-CN"` | `"en"` | Built-in fallback locale used when a key is omitted from `messages`. Defaults to `"en"`. |
| `author` | No | `string` (1–80 chars) | `"Mosim-AI"` | Optional translator, team, or organization attribution. |
| `license` | No | `string` (1–48 chars) | `"MIT"`, `"CC0-1.0"` | Optional SPDX license identifier. Self-imported packs may use any license; packs contributed to the upcoming standalone `Mosim-AI/jotbrink-locales` repo follow its permissive license (`MIT` or `CC0-1.0`). |
| `appVersion` | No | `string` (1–32 chars) | `"1.2.1"` | Optional Jotbrink version against which the pack was authored. |
| `messages` | **Yes** | `Record<string, string>` (1–6,000 entries; each 1–4,000 chars) | `{ "common.save": "保存" }` | Flat dictionary of translation key → non-empty translated string. |

---

## 4. Mandatory Validation & Safety Rules

Every pack imported in the UI or checked via CLI is validated against **six mandatory rules**:

1. **Pure Data JSON Only & Size Caps**
   - Serialized pack size must be **≤ 768 KB** (`786,432` bytes), with **≤ 6,000 keys** and **≤ 4,000 characters per value**.
   - Active markup and script injection patterns (`<script>`, `</script>`, `<iframe>`, `javascript:`, and inline `on*=` HTML event handler attributes) are **strictly rejected** in both `name` and `messages`.

2. **Valid BCP 47 Tags & Protected Codes**
   - `code`, `htmlLang`, and `intlTag` must match the strict BCP 47 pattern `^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|\d{3}))?$`.
   - `"auto"` is permanently reserved.
   - Built-in codes (`en`, `zh-TW`, `zh-CN`) cannot be overwritten by user custom imports (only accepted with `--builtin` for official bundled packs).

3. **Strict `{placeholder}` Parity**
   - Every `{token}` set in a translated value must **exactly match** the `{token}` set in the English reference string.
   - You may reorder placeholders to fit target grammar (e.g. `"{count} items"` → `"共 {count} 件"`), but **never translate, rename, add, or drop** token names inside `{...}`.

4. **Never Write Empty Strings (`""`) for Untranslated Keys**
   - Empty or whitespace-only values are rejected as validation errors.
   - Simply **omit** untranslated keys so runtime fallback (`pack.fallback → en → key`) activates cleanly.
   - Unknown keys (such as deprecated keys from older versions) produce a non-fatal warning and are safely ignored for forward compatibility.

5. **Brand & Technical Invariants**
   - Do **not** translate product names, open standards, protocols, or CLI names: `Jotbrink`, `MCP`, `Markdown`, `XMind`, `OPML`, `PureRef`, `Tailscale`, `Cloudflare`, `Codex`, `OpenCode`, `Claude Code`, `Gemini CLI`, `Hermes`, `SVG`, `PNG`, `PDF`, `JSON`, `WCAG`, `PWA`.
   - Keep compact toolbar, tab, and badge labels concise so buttons do not overflow or wrap awkwardly (the validator emits a soft ergonomics warning if a `≤ 20`-char English label grows beyond `96` characters).

6. **Regional Terminology Consistency**
   - Translate using natural software idioms of the target region rather than mechanical character-by-character conversion. For example, between `zh-TW` and `zh-CN`:

| English Concept | Traditional Chinese (`zh-TW`) | Simplified Chinese (`zh-CN`) |
| :--- | :--- | :--- |
| Mind Map | 心智圖 | 思维导图 |
| Settings / Preferences | 設定／偏好 | 设置／偏好 |
| Import / Export | 匯入／匯出 | 导入／导出 |
| Link | 連結 | 链接 |
| Template | 範本 | 模板 |
| Outliner / Outline | 大綱／綱要 | 大纲 |
| Undo / Redo | 復原／重做 | 撤销／重做 |
| Shortcut | 快捷鍵 | 快捷键 |
| Backup / Snapshot | 備份／還原點 | 备份／快照 |
| Local / LAN | 本機／區網 | 本地／局域网 |

---

## 5. Community Sharing & Legal / Dual-Licensing Policy

The main Jotbrink repository (`Mosim-AI/jotbrink`) follows an **Open Source, Not Open Contribution** model (see [CONTRIBUTING.md](../CONTRIBUTING.md)) to preserve clean single-copyright ownership (`C.J. Yen / Mosim-AI`) for its **`AGPL-3.0-only` + Commercial Dual Licensing** without requiring Contributor License Agreements (CLAs).

Under this policy, the main repository bundles only the three core maintainer-owned locales (`en`, `zh-TW`, `zh-CN`) and **does not merge external community language packs into the core tree**. Community localization works through two cleanly isolated channels:

- **Now (`v1.2.x`) — External Sharing for Local User Import (Zero CLA, Any License)**
  - Anyone may author, publish, and share `.jotbrink-locale.json` packs in [GitHub Discussions](https://github.com/Mosim-AI/jotbrink/discussions), GitHub Gists, blogs, or separate repositories for Jotbrink users to import directly via **Settings → Interface Language**.
  - Because these packs are loaded at runtime by end users and never enter the Jotbrink source tree, **no CLA is required** and you may choose **any license** you prefer.

- **Planned (After `v1.3.0` UI Stabilization) — Dedicated Community Locale Repository (`Mosim-AI/jotbrink-locales`)**
  - Community language packs will accept external PRs in a dedicated public repository (`Mosim-AI/jotbrink-locales`). All contribution and licensing terms apply **solely to that locale repository**, leaving the main repository's single-copyright provenance untouched.
  - The standalone locale repository will use a permissive license (**`MIT`** or **`CC0-1.0`** with a single-line PR confirmation, no corporate CLA bot required), allowing both open-source (`AGPL-3.0`) and commercial (`Jotbrink Studio`) users to install community packs on demand via the static `index.json` registry for offline use.

---

## 6. CLI Commands

Jotbrink includes a zero-config CLI tool (`scripts/i18n-pack-tool.ts`) powered by `tsx`:

### Export the English Base Template

```bash
# Exports ./en.jotbrink-locale.json in the current working directory
npm run i18n:export

# Export to a custom file path
npm run i18n:export -- ./translations/my-lang.jotbrink-locale.json
```

### Validate a Language Pack

```bash
# Validate a community/custom language pack (partial coverage allowed; built-in codes blocked)
npm run i18n:validate -- ./translations/my-lang.jotbrink-locale.json

# Print keys added in newer UI releases that are missing from this pack (with English reference text)
npm run i18n:validate -- ./translations/my-lang.jotbrink-locale.json --list-missing

# Require 100% key coverage (0 missing keys)
npm run i18n:validate -- ./translations/my-lang.jotbrink-locale.json --strict

# Validate an official built-in language pack (allows built-in locale codes)
npm run i18n:validate -- src/i18n/packs/zh-CN.json --builtin

# CI release check for a bundled official pack (built-in code + 100% coverage)
npm run i18n:validate -- src/i18n/packs/zh-CN.json --builtin --strict
```

### Exit Codes

- `0` — Validation passed (all mandatory rules satisfied; warnings may still be printed).
- `1` — Validation failed (malformed JSON, schema violation, unsafe pattern, placeholder mismatch, empty value, or missing keys under `--strict`).

---

## 7. UI Evolution, Key Lifecycle & Post-Redesign Upgrade Policy

Jotbrink will continue refining its toolbar, inspector, and visual ergonomics in upcoming milestones (including the `v1.3.0` UI/UX streamlining release). To keep existing community language packs working smoothly across UI redesigns, both core maintainers and translators follow these lifecycle rules:

1. **Key Stability & Non-Reuse Policy (Key Lifecycle)**
   - **Preserve existing keys across layout moves**: When a control moves from one panel or menu to another without changing its meaning, maintainers keep the original translation key so existing packs remain 100% compatible.
   - **Never mutate `{placeholders}` on an existing key**: If a string's meaning changes significantly or its `{token}` placeholders change, maintainers **mint a new key and retire the old key** rather than changing placeholders in place. Retired keys in older packs are harmlessly ignored with a warning, while new keys fall back safely to English.

2. **Schema Versioning Policy (`schemaVersion`)**
   - Adding new keys, refining English source copy, or retiring obsolete keys is non-breaking and stays on `schemaVersion: 1`.
   - `schemaVersion` is bumped to `2` only if the underlying JSON container format itself changes incompatibly (for example, introducing structured plural objects).

3. **Community Registry Launch Cadence During Major UI Refactors**
   - While active UI streamlining (`v1.2.x → v1.3.0`) is underway, strings and labels may still evolve. Community translators are encouraged to publish and iterate via **Path A (local self-import & GitHub Discussions)** during active redesigns.
   - **Path B (the standalone `Mosim-AI/jotbrink-locales` repository and one-click UI registry)** will launch once the `v1.3.0` UI stabilizes, protecting community translators from unnecessary rework during layout refactors.

4. **Fast Incremental Upgrades After a UI Release**
   - After upgrading Jotbrink, translators can list only the newly added keys in one command:
     ```bash
     npm run i18n:validate -- ./my-lang.jotbrink-locale.json --list-missing
     ```
   - Translate the listed keys, optionally prune any warned obsolete keys, bump `"appVersion"`, and re-run validation.
