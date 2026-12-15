# Jotbrink 語言包官方規範（v1）

[English](i18n-language-pack-spec.md) | **繁體中文**

本文件定義 **Jotbrink 語言包 v1（Language Pack v1）** 的標準純資料 JSON 格式，完整對應 [locale-pack.schema.json](locale-pack.schema.json)、執行期校驗引擎 `src/i18n/packSchema.ts`，以及內建 CLI 工具（`npm run i18n:export`／`npm run i18n:validate`）。

---

## 1. 總覽與內建語系

Jotbrink 內建 **3 套官方介面語言**，並支援**無限擴充使用者自訂匯入語言包**：

| 語系代碼 (`code`) | 原生名稱 (`name`) | 英文名稱 (`englishName`) | `<html lang>` | `Intl` 標籤 | 書寫方向 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `en` | English | English | `en` | `en-US` | `ltr` |
| `zh-TW` | 繁體中文 | Traditional Chinese | `zh-Hant` | `zh-TW` | `ltr` |
| `zh-CN` | 简体中文 | Simplified Chinese | `zh-Hans` | `zh-CN` | `ltr` |

### 瀏覽器 `auto` 自動偵測規則

當 **介面語言** 設為 `auto`（預設值）時，Jotbrink 會依序讀取 `navigator.languages[0]`（或 `navigator.language`；Node／CLI 環境下讀取 `process.env.JOTBRINK_LOCALE`），按以下優先順序解析：

1. **精準比對自訂語言包**（忽略大小寫）：若已匯入的自訂語言包代碼完全符合瀏覽器標籤（例如 `pt-BR` 或 `en-GB`），優先採用該自訂包，允許區域語系覆寫。
2. **內建中文變體分流**：
   - `zh-TW`、`zh-HK`、`zh-MO`、`zh-Hant` 或 `zh-Hant-*` → **`zh-TW`**（繁體中文）
   - `zh-CN`、`zh-SG`、`zh-Hans`、`zh-Hans-*`、`zh` 或其他 `zh-*` → **`zh-CN`**（简体中文）
3. **主語系比對自訂語言包**：若瀏覽器標籤的主語系符合已匯入的自訂語言包（例如瀏覽器為 `fr-FR` → 匹配自訂包 `fr`），自動套用該語言包。
4. **預設回退**：其餘語系統一解析為 **`en`**（English）。

### 安全執行期回退鏈（Fallback Chain）

每一組詞條查詢都具備多層安全回退機制，確保畫面絕不空白或崩潰：

```text
customPack.messages[key]  →  MESSAGES[pack.fallback][key]  →  EN_MESSAGES[key]  →  key
```

因此**部分翻譯的社群語言包**可以立即啟用，且當未來 Jotbrink 新增功能詞條時也能無縫向下相容。

---

## 2. 分級架構與擴充新語言的方式

Jotbrink 採 **「官方核心三語內建 ＋ 社群語言包外掛擴充」** 的分層設計：

- **Tier 1（主庫內建官方核心語系）**：主庫 `Mosim-AI/jotbrink` 僅內建由維護團隊 100% 長期把關品質的 **`en`（English）**、**`zh-TW`（繁體中文）**、**`zh-CN`（简体中文）**（涵蓋全介面、8 套範本、歡迎檔與 15 支 MCP 工具說明），**不將外部社群語言包併入主庫原始碼**。
- **Tier 2（社群擴充語系）**：所有其他語系均以標準純 JSON 語言包獨立發布、由使用者按需載入至本機永久離線使用，不增加主程式體積，也不受主程式發版節奏限制。

### 方式 A（現已可用）— 本機自訂匯入／社群自由分享

適合立即為 Jotbrink 新增其他語系（例如韓文 `ko`、德文 `de`、法文 `fr`、西班牙文 `es`、葡萄牙文 `pt-BR`）或區域術語版本，**完全不需修改專案程式碼**：

1. **匯出英文基準範本**：
   - 在介面內：開啟 **全局設定 → 介面語言**，點擊 **「匯出標準範本 (en.json)」** 下載 `en.jotbrink-locale.json`；**或**
   - 在終端機執行：`npm run i18n:export`。
2. **填寫中繼資料並翻譯詞條**：
   - 修改 `code`、`name`、`englishName`、`htmlLang`、`intlTag`、`direction`、`fallback`、`author` 與 `license`。
   - 翻譯 `messages` 內的字串（尚未翻譯的 key 直接省略即可，切勿留空字串 `""`）。
3. **本機 CLI 校驗**：
   ```bash
   npm run i18n:validate -- ./my-lang.jotbrink-locale.json
   ```
4. **直接匯入 Jotbrink 立即生效**：
   - 開啟 **全局設定 → 介面語言** → 點擊 **「匯入語言包 (.json)」** 選擇檔案。
   - 通過校驗後系統立即切換為該語系，自動加入 **全局設定** 與 **指令面板（`Ctrl+K` / `⌘K`）** 選項，並永久保存於專案目錄以外的 **`~/.jotbrink/settings.json`**（`customLanguagePacks`），未來升級 Jotbrink 也不會遺失。
5. **分享給其他使用者**：
   - 可將 `.jotbrink-locale.json` 分享至 GitHub Discussions、GitHub Gist 或個人儲存庫，其他使用者下載後即可一鍵匯入。

### 方式 B（規劃中，`v1.3.0` UI 穩定後啟用）— 獨立社群語系庫與 UI 一鍵安裝市集

待 `v1.3.0` UI/UX 精簡重構穩定後，維護團隊將正式開立獨立公開倉庫 **`Mosim-AI/jotbrink-locales`** 作為社群語言包市集：

1. **獨立庫開放社群 PR**：譯者直接對 `Mosim-AI/jotbrink-locales` 提交純 `.json` 語言包 PR，GitHub Actions 自動執行 `i18n:validate` 檢驗。
2. **零伺服器靜態索引（`index.json`）**：PR 合併後由 CI 自動重建靜態 `index.json`（含語系名稱、覆蓋率、適用版本、譯者與 SHA-256 校驗碼）。
3. **UI 按需一鍵安裝與離線落地**：Jotbrink 設定頁將提供「線上安裝更多語系」入口——**僅在使用者主動點擊時才連網讀取目錄**（嚴守 Local-First 隱私），下載後仍須通過本地 `packSchema` 與 SHA-256 雙重驗證並存入 `~/.jotbrink/locales/`，安裝後永久離線可用。
4. **獨立演進不併入主庫**：社群語系更新即時生效，無須等待主程式發版；主庫仍保有 100% 單一著作權與輕量體積。

---

## 3. 標準 JSON 格式與欄位對照表

### 實際範例：官方內建簡體中文包（[`src/i18n/packs/zh-CN.json`](../src/i18n/packs/zh-CN.json) 節錄）

以下為專案中**實際存在**的簡體中文語言包節錄（完整檔案共 1,897 條詞條）。社群自訂語言包採用完全相同的結構：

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

> **對照英文基準**：上述詞條在英文基準字典中分別為 `"Save"`、`"Cancel"`、`"Interface Language"`、`"Currently: {language}"`。請注意 `{language}` 佔位符必須原樣保留（見第 4 節規則 3）。
>
> **自訂匯入注意**：`en`、`zh-TW`、`zh-CN` 為受保護的內建代碼，此範例需以 `--builtin` 模式校驗。若您要製作新的自訂語言包，請將 `code`、`name`、`englishName`、`htmlLang`、`intlTag` 改為目標語系的值，其餘結構完全相同；最快的起點是透過 `npm run i18n:export` 匯出完整英文基準範本。

### 中繼資料與詞條欄位規格

| 欄位 | 必填 | 型別與限制 | 範例 | 說明 |
| :--- | :---: | :--- | :--- | :--- |
| `$schema` | 否 | `string` | `"./locale-pack.schema.json"` | 選填，指定 JSON Schema 路徑或 URI 以啟用編輯器即時校驗與自動補全。 |
| `schemaVersion` | **是** | 常數 `1` | `1` | 語言包結構版本號，固定為 `1`。 |
| `code` | **是** | BCP 47 標籤（`^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}\|\d{3}))?$`） | `"en"`、`"zh-TW"`、`"zh-CN"` | 語系唯一識別碼。`"auto"` 為系統保留字；內建代碼（`en`、`zh-TW`、`zh-CN`）不可被使用者自訂匯入覆蓋。 |
| `name` | **是** | `string`（1–48 字元） | `"English"`、`"繁體中文"`、`"简体中文"` | 顯示於設定介面與指令面板中的原生語系名稱（Endonym）。 |
| `englishName` | **是** | `string`（1–64 字元） | `"English"`、`"Traditional Chinese"`、`"Simplified Chinese"` | 英文語系名稱，供指令面板搜尋關鍵字與文件展示使用。 |
| `htmlLang` | **是** | BCP 47 標籤 | `"en"`、`"zh-Hant"`、`"zh-Hans"` | 切換語系時同步寫入 `<html lang="...">`，影響字體選型、斷詞與無障礙朗讀。 |
| `intlTag` | **是** | BCP 47 標籤 | `"en-US"`、`"zh-TW"`、`"zh-CN"` | 傳入瀏覽器 `Intl` 日期、時間與數字格式化 API 的語系標籤。 |
| `direction` | **是** | `"ltr"` \| `"rtl"` | `"ltr"` | 文字排版方向，會自動套用至 `<html dir="...">`。 |
| `fallback` | 否 | `"en"` \| `"zh-TW"` \| `"zh-CN"` | `"en"` | 詞條缺漏時回退的內建語系，省略時預設為 `"en"`。 |
| `author` | 否 | `string`（1–80 字元） | `"Mosim-AI"` | 選填，譯者、團隊或組織署名。 |
| `license` | 否 | `string`（1–48 字元） | `"MIT"`、`"CC0-1.0"` | 選填，SPDX 授權識別碼；本機匯入包可自由選擇授權，未來提交至獨立社群語系庫 `Mosim-AI/jotbrink-locales` 時依該庫寬鬆授權條款（`MIT` 或 `CC0-1.0`）。 |
| `appVersion` | 否 | `string`（1–32 字元） | `"1.2.1"` | 選填，標註此語言包所對應的 Jotbrink 版本號。 |
| `messages` | **是** | `Record<string, string>`（1–6,000 條；每條 1–4,000 字元） | `{ "common.save": "保存" }` | 扁平鍵值對字典，將 Jotbrink 詞條鍵對應到非空翻譯字串。 |

---

## 4. 強制校驗與安全規範（6 項必守規則）

無論透過介面匯入或 CLI 校驗，所有語言包皆須通過以下 **6 項規範**：

1. **純資料 JSON 與容量安全上限**
   - 序列化大小不得超過 **768 KB**（`786,432` bytes），詞條上限 **6,000 條**，單筆譯文上限 **4,000 字元**。
   - 嚴格禁止任何可執行或 HTML 注入片段：`name` 與 `messages` 中若出現 `<script>`、`</script>`、`<iframe>`、`javascript:` 或行內 `on*=` 事件屬性，將**直接拒絕載入**。

2. **合法 BCP 47 語系代碼與保護清單**
   - `code`、`htmlLang` 與 `intlTag` 均須符合嚴格 BCP 47 格式 `^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|\d{3}))?$`。
   - `"auto"` 為系統保留字，不可作為語言包代碼。
   - 內建代碼（`en`、`zh-TW`、`zh-CN`）受系統保護，使用者自訂匯入不可覆蓋（僅官方內建校驗搭配 `--builtin` 時允許）。

3. **嚴格 `{placeholder}` 佔位符一致性**
   - 譯文中的 `{token}` 集合必須與英文基準字典**完全一致**。
   - 可依目標語言語序自由調整佔位符位置（例如 `"{count} items"` → `"共 {count} 項"`），但**嚴禁翻譯、改名、增刪**大括號 `{...}` 內的變數名稱。

4. **未翻譯詞條請直接省略，切勿寫空字串 `""`**
   - 空白或僅含空白字元的譯文會被判定為校驗錯誤。
   - 尚未翻譯的詞條直接從 `messages` 省略即可，系統將依 `pack.fallback → en → key` 安全回退。
   - 未知或已廢棄的舊版 key 僅發出警告並自動忽略，確保跨版本向前相容。

5. **品牌與技術專有名詞不翻譯**
   - 產品、開放標準、協定與 CLI 工具名稱一律保留原文：`Jotbrink`、`MCP`、`Markdown`、`XMind`、`OPML`、`PureRef`、`Tailscale`、`Cloudflare`、`Codex`、`OpenCode`、`Claude Code`、`Gemini CLI`、`Hermes`、`SVG`、`PNG`、`PDF`、`JSON`、`WCAG`、`PWA`。
   - 工具列按鈕、徽章與標籤譯文請保持精簡，避免狹窄區域換行爆版（若英文原文 `≤ 20` 字元而譯文超過 `96` 字元，校驗器會發出軟性排版警告）。

6. **區域軟體術語在地化一致**
   - 翻譯應符合當地軟體慣用語，避免僅作字面簡繁轉換。以下為 `zh-TW` 與 `zh-CN` 常見對照範例：

| 英文概念 | 繁體中文（`zh-TW`） | 简体中文（`zh-CN`） |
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

## 5. 社群分享與授權／雙重授權合規政策

Jotbrink 主庫（`Mosim-AI/jotbrink`）採取與 SQLite 相同的 **「開源，非開放程式碼貢獻（Open Source, Not Open Contribution）」** 治理原則（詳見 [CONTRIBUTING.md](../CONTRIBUTING.md)），以維持單一著作權人（`C.J. Yen / Mosim-AI`）之 **`AGPL-3.0-only` ＋ 商業授權雙軌制**的乾淨版權鏈，並免除繁瑣的 CLA（貢獻者授權協議）。

在此原則下，主庫僅內建官方核心三語（`en`、`zh-TW`、`zh-CN`），**不將外部社群語言包併入主庫原始碼**；所有社群語系採取完全隔離的兩階段模式：

- **現階段（`v1.2.x`）— 外部發布供使用者本機匯入（免 CLA、授權自選）**
  - 任何人皆可在 [GitHub Discussions](https://github.com/Mosim-AI/jotbrink/discussions)、GitHub Gist、個人部落格或獨立 Repo 發布 `.jotbrink-locale.json` 語言包，供使用者透過 **全局設定 → 介面語言** 自行匯入使用。
  - 此類語言包由終端使用者於執行期載入，不進入 Jotbrink 原始碼庫，因此**完全不需簽署 CLA**，您可自由選擇任何授權條款。

- **規劃中（`v1.3.0` UI 穩定後）— 獨立社群語系庫 `Mosim-AI/jotbrink-locales`（僅對語系庫開放 PR、免企業 CLA Bot）**
  - 未來社群語言包將集中於獨立公開倉庫 `Mosim-AI/jotbrink-locales` 接受外部 PR，所有授權條款**僅適用於該獨立語系庫**，完全不影響主庫單一著作權。
  - 獨立語系庫將採寬鬆授權（**`MIT`** 或 **`CC0-1.0`**，搭配 PR 範本單行確認），使開源版（`AGPL-3.0`）與商業版（`Jotbrink Studio`）使用者皆可合法透過 UI 市集一鍵下載安裝並離線使用。

---

## 6. CLI 指令參考

專案內建免設定 CLI 工具（`scripts/i18n-pack-tool.ts`，透過 `tsx` 執行）：

### 匯出英文基準語言包範本

```bash
# 匯出 ./en.jotbrink-locale.json 至目前工作目錄
npm run i18n:export

# 匯出至指定路徑
npm run i18n:export -- ./translations/my-lang.jotbrink-locale.json
```

### 校驗語言包檔案

```bash
# 校驗社群／自訂語言包（允許部分翻譯，禁止覆蓋內建語系代碼）
npm run i18n:validate -- ./translations/my-lang.jotbrink-locale.json

# 列出新版 UI 新增但本包尚未翻譯的詞條（搭配英文原文，方便改版後快速增量補譯）
npm run i18n:validate -- ./translations/my-lang.jotbrink-locale.json --list-missing

# 強制要求 100% 詞條覆蓋率（0 缺漏）
npm run i18n:validate -- ./translations/my-lang.jotbrink-locale.json --strict

# 校驗官方內建語言包（允許內建語系代碼）
npm run i18n:validate -- src/i18n/packs/zh-CN.json --builtin

# 官方內建包發版 CI 嚴格檢查（允許內建代碼 + 強制 100% 覆蓋率）
npm run i18n:validate -- src/i18n/packs/zh-CN.json --builtin --strict
```

### 結束碼（Exit Codes）

- `0` — 校驗通過（符合全部強制規則；若有非致命警告仍會列印提醒）。
- `1` — 校驗失敗（JSON 格式錯誤、違反 Schema、含不安全片段、佔位符不一致、含空字串，或在 `--strict` 模式下存在缺漏詞條）。

---

## 7. 介面改版演進、詞條鍵名生命週期與版本升級規範

Jotbrink 將於後續版本（例如 `v1.3.0` UI/UX 精簡重構）持續優化工具列、檢查器與互動排版。為確保既有社群語言包不會在介面改版後失效，核心開發與翻譯社群共同遵循以下演進規則：

1. **詞條鍵名穩定與廢棄原則（Key Lifecycle）**
   - **僅調整位置／排版時保留原鍵名**：若某按鈕或選項只是從頂欄搬移至選單或檢查器、語意未變，核心程式碼必須**沿用既有 key**，讓既有語言包免修改即持續生效。
   - **語意大改或 `{placeholder}` 變動時必須新建鍵名**：**嚴禁**在保留舊 key 的前提下變更其 `{token}` 佔位符清單（否則會導致舊語言包因佔位符不符而校驗失敗）。正確做法是**新增新 key 並廢棄舊 key**——舊語言包內殘留的廢棄 key 會被安全忽略（僅出非致命警告），新增 key 則自動回退至英文。

2. **Schema 版本號政策（`schemaVersion`）**
   - 新增、調整文字或廢棄 `messages` 內的詞條鍵屬於**向下相容演進**，一律維持 `schemaVersion: 1`，舊語言包可繼續載入使用。
   - 僅當 JSON 結構本身發生破壞性格式變更（例如未來導入複數物件結構或巢狀格式）時，才會升級為 `schemaVersion: 2`。

3. **大型 UI 改版期間之社群語系市集啟動節奏**
   - 在 `v1.2.x → v1.3.0` 介面重構進行期間，詞條清單仍可能增減。建議社群譯者優先以 **方式 A（本機匯入與 GitHub Discussions 分享）** 發布與迭代。
   - **方式 B（獨立社群語系庫 `Mosim-AI/jotbrink-locales` 與 UI 一鍵安裝市集）** 將於 `v1.3.0` UI 結構穩定後正式啟用，避免社群譯者在介面大幅調整期間反覆重譯。

4. **改版後 1 分鐘增量更新流程**
   - 當 Jotbrink 發布新版後，譯者只需執行：
     ```bash
     npm run i18n:validate -- ./my-lang.jotbrink-locale.json --list-missing
     ```
   - 終端機將直接印出新版新增、尚未翻譯的詞條鍵與英文原文（以及可清理的廢棄舊鍵警告）；補齊新詞條、更新 `"appVersion"` 並再次驗證通過即可完成升級。
