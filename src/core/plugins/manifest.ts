/**
 * Jotbrink Plugin Manifest v1 — Types, constants, and strict runtime validator.
 *
 * Pure module with zero React/Zustand/Node dependencies so it can be shared
 * identically by the browser frontend, local Express/HTTP backend, and CLI tools.
 */

export const PLUGIN_API_VERSION = '1' as const;
export const SUPPORTED_PLUGIN_API_VERSIONS = [PLUGIN_API_VERSION] as const;
export type PluginApiVersion = (typeof SUPPORTED_PLUGIN_API_VERSIONS)[number];

/** Plugin ID: 2-63 chars, lowercase alphanumeric and hyphens, starts with alphanumeric. */
export const PLUGIN_ID_REGEX = /^[a-z0-9][a-z0-9-]{1,62}$/;

/** Standard SemVer 2.0.0 (no leading `v`). */
export const SEMVER_REGEX =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

/** Safe setting key identifier. */
export const PLUGIN_SETTING_KEY_REGEX = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;

/** Safe contribution identifier within a plugin. */
export const PLUGIN_CONTRIBUTION_ID_REGEX = /^[a-z0-9][a-z0-9._-]{0,63}$/;

/** Lucide-style icon identifier (e.g. `layout-grid`). */
export const PLUGIN_ICON_NAME_REGEX = /^[a-z][a-z0-9-]{0,47}$/;

/** GitHub `owner/repo` shorthand accepted for `repository`. */
export const GITHUB_SHORTHAND_REGEX =
  /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}\/[A-Za-z0-9._-]{1,100}$/;

export const PLUGIN_PERMISSIONS = [
  'workbook:read',
  'workbook:write',
  'view:workspace',
  'ui:toolbar',
  'ui:inspector',
  'ui:command',
  'settings:own',
] as const;

export type PluginPermission = (typeof PLUGIN_PERMISSIONS)[number];

export type PluginSettingFieldType = 'boolean' | 'string' | 'number' | 'select';

export interface PluginSettingOption {
  value: string;
  label: string;
  labelI18n?: Record<string, string>;
}

interface PluginSettingFieldBase {
  key: string;
  label: string;
  description?: string;
  labelI18n?: Record<string, string>;
  descriptionI18n?: Record<string, string>;
}

export interface BooleanPluginSettingField extends PluginSettingFieldBase {
  type: 'boolean';
  default?: boolean;
}

export interface StringPluginSettingField extends PluginSettingFieldBase {
  type: 'string';
  default?: string;
  placeholder?: string;
  maxLength?: number;
}

export interface NumberPluginSettingField extends PluginSettingFieldBase {
  type: 'number';
  default?: number;
  min?: number;
  max?: number;
  step?: number;
}

export interface SelectPluginSettingField extends PluginSettingFieldBase {
  type: 'select';
  default?: string;
  options: PluginSettingOption[];
}

export type PluginSettingField =
  | BooleanPluginSettingField
  | StringPluginSettingField
  | NumberPluginSettingField
  | SelectPluginSettingField;

export interface PluginWorkspaceViewContribution {
  id: string;
  title: string;
  titleI18n?: Record<string, string>;
  icon?: string;
  order?: number;
}

export interface PluginCommandContribution {
  id: string;
  title: string;
  titleI18n?: Record<string, string>;
  shortcut?: string;
  icon?: string;
  order?: number;
}

export interface PluginToolbarActionContribution {
  id: string;
  title: string;
  titleI18n?: Record<string, string>;
  icon?: string;
  order?: number;
}

export interface PluginInspectorSectionContribution {
  id: string;
  title: string;
  titleI18n?: Record<string, string>;
  tab: 'topic' | 'sheet';
  order?: number;
}

export interface PluginExportFormatContribution {
  id: string;
  label: string;
  labelI18n?: Record<string, string>;
  description?: string;
  extension?: string;
  order?: number;
}

export interface PluginContributes {
  workspaceViews?: PluginWorkspaceViewContribution[];
  commands?: PluginCommandContribution[];
  toolbarActions?: PluginToolbarActionContribution[];
  inspectorSections?: PluginInspectorSectionContribution[];
  exportFormats?: PluginExportFormatContribution[];
}

export interface JotbrinkPluginManifest {
  $schema?: string;
  id: string;
  name: string;
  version: string;
  apiVersion: PluginApiVersion;
  minAppVersion?: string;
  description: string;
  author: string;
  license?: string;
  homepage?: string;
  repository?: string;
  icon?: string;
  entry: string;
  styles?: string[];
  permissions: PluginPermission[];
  contributes?: PluginContributes;
  settingsSchema?: PluginSettingField[];
}

export type PluginManifestValidationResult =
  | { ok: true; manifest: JotbrinkPluginManifest }
  | { ok: false; errors: string[] };

const MAX_MANIFEST_SERIALIZED_BYTES = 128 * 1024;
const MAX_RELATIVE_PATH_LENGTH = 200;
const MAX_STYLES_COUNT = 16;
const MAX_SETTINGS_COUNT = 64;
const MAX_OPTIONS_COUNT = 64;
const MAX_CONTRIBUTE_ITEMS = 32;

const ENTRY_ALLOWED_EXTS = ['.mjs', '.js'] as const;
const STYLE_ALLOWED_EXTS = ['.css'] as const;
const ICON_IMAGE_ALLOWED_EXTS = ['.svg', '.png', '.webp', '.jpg', '.jpeg'] as const;

const UNSAFE_HTML_PATTERNS = [
  /<script\b/i,
  /<\/script>/i,
  /<iframe\b/i,
  /javascript\s*:/i,
  /\bon[a-z]+\s*=/i,
];

const CONTROL_CHAR_REGEX = /[\x00-\x1f\x7f]/;
const WINDOWS_DRIVE_REGEX = /^[a-zA-Z]:/;
const URL_SCHEME_REGEX = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const ENCODED_TRAVERSAL_REGEX = /%(?:2e|2f|5c)/i;

export function isPluginPermission(value: string): value is PluginPermission {
  return (PLUGIN_PERMISSIONS as readonly string[]).includes(value);
}

export function isValidSemver(value: string): boolean {
  return SEMVER_REGEX.test(value);
}

interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
}

function parseSemver(version: string): ParsedSemver | null {
  if (!isValidSemver(version)) return null;
  const withoutBuild = version.split('+', 1)[0];
  const dashIdx = withoutBuild.indexOf('-');
  const core = dashIdx === -1 ? withoutBuild : withoutBuild.slice(0, dashIdx);
  const pre = dashIdx === -1 ? [] : withoutBuild.slice(dashIdx + 1).split('.');
  const [majorStr, minorStr, patchStr] = core.split('.');
  return {
    major: Number(majorStr),
    minor: Number(minorStr),
    patch: Number(patchStr),
    prerelease: pre,
  };
}

/**
 * Compares two valid SemVer 2.0.0 strings.
 * Returns -1 if a < b, 0 if a == b, 1 if a > b.
 */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) {
    return a.localeCompare(b);
  }
  if (pa.major !== pb.major) return pa.major < pb.major ? -1 : 1;
  if (pa.minor !== pb.minor) return pa.minor < pb.minor ? -1 : 1;
  if (pa.patch !== pb.patch) return pa.patch < pb.patch ? -1 : 1;

  const aHasPre = pa.prerelease.length > 0;
  const bHasPre = pb.prerelease.length > 0;
  if (!aHasPre && !bHasPre) return 0;
  if (!aHasPre && bHasPre) return 1;
  if (aHasPre && !bHasPre) return -1;

  const len = Math.max(pa.prerelease.length, pb.prerelease.length);
  for (let i = 0; i < len; i += 1) {
    const ai = pa.prerelease[i];
    const bi = pb.prerelease[i];
    if (ai === undefined) return -1;
    if (bi === undefined) return 1;
    if (ai === bi) continue;

    const aNum = /^\d+$/.test(ai);
    const bNum = /^\d+$/.test(bi);
    if (aNum && bNum) {
      const diff = Number(ai) - Number(bi);
      if (diff !== 0) return diff < 0 ? -1 : 1;
    } else if (aNum !== bNum) {
      return aNum ? -1 : 1;
    } else {
      return ai < bi ? -1 : 1;
    }
  }
  return 0;
}

export function containsUnsafeHtml(text: string): boolean {
  return UNSAFE_HTML_PATTERNS.some((re) => re.test(text));
}

export function isValidHttpsUrl(raw: string, maxLength = 512): boolean {
  if (!raw || raw.length > maxLength || CONTROL_CHAR_REGEX.test(raw)) return false;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    if (!parsed.hostname || parsed.username || parsed.password) return false;
    return true;
  } catch {
    return false;
  }
}

export function isValidRepositoryField(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return false;
  if (GITHUB_SHORTHAND_REGEX.test(trimmed)) {
    const [, repo] = trimmed.split('/');
    if (!repo || repo === '.' || repo === '..' || repo.includes('..')) {
      return false;
    }
    return true;
  }
  return isValidHttpsUrl(trimmed);
}

/**
 * Strictly validates and normalizes a relative path inside a plugin package.
 * - Rejects absolute paths, Windows drive letters, backslashes, URL schemes,
 *   `..` traversal, encoded traversal (`%2e`, `%2f`, `%5c`), empty segments,
 *   query/hash tokens, and control characters.
 * - Allows a single leading `./` prefix which is stripped in the returned path.
 */
export function normalizePluginRelativePath(
  rawPath: string,
  allowedExts?: readonly string[]
): string | null {
  if (typeof rawPath !== 'string') return null;
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.length > MAX_RELATIVE_PATH_LENGTH) return null;
  if (CONTROL_CHAR_REGEX.test(trimmed)) return null;
  if (trimmed.includes('\\') || trimmed.includes('?') || trimmed.includes('#')) return null;
  if (ENCODED_TRAVERSAL_REGEX.test(trimmed)) return null;
  if (trimmed.startsWith('/') || trimmed.startsWith('~')) return null;
  if (WINDOWS_DRIVE_REGEX.test(trimmed) || URL_SCHEME_REGEX.test(trimmed)) return null;

  const stripped = trimmed.startsWith('./') ? trimmed.slice(2) : trimmed;
  if (!stripped || stripped.startsWith('/') || stripped.startsWith('./')) return null;

  const segments = stripped.split('/');
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..') {
      return null;
    }
  }

  if (allowedExts && allowedExts.length > 0) {
    const lower = stripped.toLowerCase();
    if (!allowedExts.some((ext) => lower.endsWith(ext))) {
      return null;
    }
  }

  return stripped;
}

export function isSafePluginRelativePath(
  rawPath: string,
  allowedExts?: readonly string[]
): boolean {
  return normalizePluginRelativePath(rawPath, allowedExts) !== null;
}

function validateI18nMap(
  raw: unknown,
  fieldPath: string,
  errors: string[]
): Record<string, string> | undefined {
  if (raw === undefined) return undefined;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    errors.push(`Field "${fieldPath}" must be an object mapping locale codes to strings.`);
    return undefined;
  }
  const out: Record<string, string> = {};
  for (const [locale, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[a-zA-Z0-9-]{2,20}$/.test(locale)) {
      errors.push(`Invalid locale key "${locale}" in "${fieldPath}".`);
      continue;
    }
    if (typeof val !== 'string' || !val.trim() || val.trim().length > 240) {
      errors.push(`Invalid localized string for "${locale}" in "${fieldPath}".`);
      continue;
    }
    if (containsUnsafeHtml(val)) {
      errors.push(`Localized string "${locale}" in "${fieldPath}" contains unsafe HTML.`);
      continue;
    }
    out[locale] = val.trim();
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function validateOptionalOrder(raw: unknown, fieldPath: string, errors: string[]): number | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    errors.push(`Field "${fieldPath}" must be a finite number.`);
    return undefined;
  }
  return raw;
}

function validateOptionalIcon(raw: unknown, fieldPath: string, errors: string[]): string | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string' || !raw.trim()) {
    errors.push(`Field "${fieldPath}" must be a non-empty icon name or relative image path.`);
    return undefined;
  }
  const trimmed = raw.trim();
  if (PLUGIN_ICON_NAME_REGEX.test(trimmed)) {
    return trimmed;
  }
  const normalizedPath = normalizePluginRelativePath(trimmed, ICON_IMAGE_ALLOWED_EXTS);
  if (normalizedPath) {
    return normalizedPath;
  }
  errors.push(
    `Invalid "${fieldPath}": "${trimmed}". Must be a Lucide icon slug (e.g. "layout-grid") or a safe relative image path (.svg/.png/.webp/.jpg).`
  );
  return undefined;
}

function validateContributes(raw: unknown, errors: string[]): PluginContributes | undefined {
  if (raw === undefined) return undefined;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    errors.push('Field "contributes" must be a JSON object.');
    return undefined;
  }

  const obj = raw as Record<string, unknown>;
  const allowedKeys = new Set([
    'workspaceViews',
    'commands',
    'toolbarActions',
    'inspectorSections',
    'exportFormats',
  ]);
  for (const key of Object.keys(obj)) {
    if (!allowedKeys.has(key)) {
      errors.push(`Unknown contribution slot "contributes.${key}".`);
    }
  }

  const result: PluginContributes = {};

  const validateTitledList = <T extends { id: string }>(
    listRaw: unknown,
    slotName: string,
    parseItem: (item: Record<string, unknown>, idx: number) => T | null
  ): T[] | undefined => {
    if (listRaw === undefined) return undefined;
    if (!Array.isArray(listRaw)) {
      errors.push(`Field "contributes.${slotName}" must be an array.`);
      return undefined;
    }
    if (listRaw.length > MAX_CONTRIBUTE_ITEMS) {
      errors.push(`"contributes.${slotName}" exceeds maximum of ${MAX_CONTRIBUTE_ITEMS} items.`);
      return undefined;
    }
    const seenIds = new Set<string>();
    const items: T[] = [];
    listRaw.forEach((entry, idx) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        errors.push(`"contributes.${slotName}[${idx}]" must be an object.`);
        return;
      }
      const parsed = parseItem(entry as Record<string, unknown>, idx);
      if (!parsed) return;
      if (seenIds.has(parsed.id)) {
        errors.push(`Duplicate id "${parsed.id}" in "contributes.${slotName}".`);
        return;
      }
      seenIds.add(parsed.id);
      items.push(parsed);
    });
    return items;
  };

  const parseCommonIdTitle = (
    item: Record<string, unknown>,
    pathPrefix: string,
    titleField: 'title' | 'label' = 'title'
  ): { id: string; title: string; titleI18n?: Record<string, string>; order?: number } | null => {
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    if (!id || !PLUGIN_CONTRIBUTION_ID_REGEX.test(id)) {
      errors.push(`Invalid "${pathPrefix}.id": must match ${PLUGIN_CONTRIBUTION_ID_REGEX.source}.`);
      return null;
    }
    const titleVal = typeof item[titleField] === 'string' ? (item[titleField] as string).trim() : '';
    if (!titleVal || titleVal.length > 80 || containsUnsafeHtml(titleVal)) {
      errors.push(`Invalid "${pathPrefix}.${titleField}": required non-empty safe string (1-80 chars).`);
      return null;
    }
    const i18nField = titleField === 'label' ? 'labelI18n' : 'titleI18n';
    const titleI18n = validateI18nMap(item[i18nField], `${pathPrefix}.${i18nField}`, errors);
    const order = validateOptionalOrder(item.order, `${pathPrefix}.order`, errors);
    return { id, title: titleVal, titleI18n, order };
  };

  result.workspaceViews = validateTitledList(obj.workspaceViews, 'workspaceViews', (item, idx) => {
    const prefix = `contributes.workspaceViews[${idx}]`;
    const base = parseCommonIdTitle(item, prefix, 'title');
    if (!base) return null;
    const icon = validateOptionalIcon(item.icon, `${prefix}.icon`, errors);
    return {
      id: base.id,
      title: base.title,
      ...(base.titleI18n ? { titleI18n: base.titleI18n } : {}),
      ...(icon ? { icon } : {}),
      ...(base.order !== undefined ? { order: base.order } : {}),
    };
  });

  result.commands = validateTitledList(obj.commands, 'commands', (item, idx) => {
    const prefix = `contributes.commands[${idx}]`;
    const base = parseCommonIdTitle(item, prefix, 'title');
    if (!base) return null;
    const icon = validateOptionalIcon(item.icon, `${prefix}.icon`, errors);
    let shortcut: string | undefined;
    if (item.shortcut !== undefined) {
      if (typeof item.shortcut !== 'string' || !item.shortcut.trim() || item.shortcut.length > 32) {
        errors.push(`Invalid "${prefix}.shortcut": must be a string (1-32 chars).`);
      } else {
        shortcut = item.shortcut.trim();
      }
    }
    return {
      id: base.id,
      title: base.title,
      ...(base.titleI18n ? { titleI18n: base.titleI18n } : {}),
      ...(shortcut ? { shortcut } : {}),
      ...(icon ? { icon } : {}),
      ...(base.order !== undefined ? { order: base.order } : {}),
    };
  });

  result.toolbarActions = validateTitledList(obj.toolbarActions, 'toolbarActions', (item, idx) => {
    const prefix = `contributes.toolbarActions[${idx}]`;
    const base = parseCommonIdTitle(item, prefix, 'title');
    if (!base) return null;
    const icon = validateOptionalIcon(item.icon, `${prefix}.icon`, errors);
    return {
      id: base.id,
      title: base.title,
      ...(base.titleI18n ? { titleI18n: base.titleI18n } : {}),
      ...(icon ? { icon } : {}),
      ...(base.order !== undefined ? { order: base.order } : {}),
    };
  });

  result.inspectorSections = validateTitledList(
    obj.inspectorSections,
    'inspectorSections',
    (item, idx) => {
      const prefix = `contributes.inspectorSections[${idx}]`;
      const base = parseCommonIdTitle(item, prefix, 'title');
      if (!base) return null;
      const rawTab = item.tab;
      if (rawTab !== 'topic' && rawTab !== 'sheet') {
        errors.push(`Field "${prefix}.tab" must be "topic" or "sheet".`);
        return null;
      }
      return {
        id: base.id,
        title: base.title,
        tab: rawTab,
        ...(base.titleI18n ? { titleI18n: base.titleI18n } : {}),
        ...(base.order !== undefined ? { order: base.order } : {}),
      };
    }
  );

  result.exportFormats = validateTitledList(obj.exportFormats, 'exportFormats', (item, idx) => {
    const prefix = `contributes.exportFormats[${idx}]`;
    const base = parseCommonIdTitle(item, prefix, 'label');
    if (!base) return null;
    let description: string | undefined;
    if (item.description !== undefined) {
      if (
        typeof item.description !== 'string' ||
        !item.description.trim() ||
        item.description.trim().length > 240 ||
        containsUnsafeHtml(item.description)
      ) {
        errors.push(`Invalid "${prefix}.description".`);
      } else {
        description = item.description.trim();
      }
    }
    let extension: string | undefined;
    if (item.extension !== undefined) {
      if (typeof item.extension !== 'string' || !/^\.?[a-z0-9]{1,16}$/i.test(item.extension.trim())) {
        errors.push(`Invalid "${prefix}.extension": must be a file extension like ".html" or "json".`);
      } else {
        extension = item.extension.trim();
      }
    }
    return {
      id: base.id,
      label: base.title,
      ...(base.titleI18n ? { labelI18n: base.titleI18n } : {}),
      ...(description ? { description } : {}),
      ...(extension ? { extension } : {}),
      ...(base.order !== undefined ? { order: base.order } : {}),
    };
  });

  const cleaned: PluginContributes = {};
  if (result.workspaceViews !== undefined) cleaned.workspaceViews = result.workspaceViews;
  if (result.commands !== undefined) cleaned.commands = result.commands;
  if (result.toolbarActions !== undefined) cleaned.toolbarActions = result.toolbarActions;
  if (result.inspectorSections !== undefined) cleaned.inspectorSections = result.inspectorSections;
  if (result.exportFormats !== undefined) cleaned.exportFormats = result.exportFormats;
  return cleaned;
}

function validateSettingsSchema(raw: unknown, errors: string[]): PluginSettingField[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) {
    errors.push('Field "settingsSchema" must be an array.');
    return undefined;
  }
  if (raw.length > MAX_SETTINGS_COUNT) {
    errors.push(`"settingsSchema" exceeds maximum of ${MAX_SETTINGS_COUNT} fields.`);
    return undefined;
  }

  const seenKeys = new Set<string>();
  const fields: PluginSettingField[] = [];

  raw.forEach((entry, idx) => {
    const prefix = `settingsSchema[${idx}]`;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      errors.push(`"${prefix}" must be an object.`);
      return;
    }
    const item = entry as Record<string, unknown>;
    const key = typeof item.key === 'string' ? item.key.trim() : '';
    if (!key || !PLUGIN_SETTING_KEY_REGEX.test(key)) {
      errors.push(`Invalid "${prefix}.key": must match ${PLUGIN_SETTING_KEY_REGEX.source}.`);
      return;
    }
    if (seenKeys.has(key)) {
      errors.push(`Duplicate setting key "${key}" in "settingsSchema".`);
      return;
    }
    seenKeys.add(key);

    const label = typeof item.label === 'string' ? item.label.trim() : '';
    if (!label || label.length > 100 || containsUnsafeHtml(label)) {
      errors.push(`Invalid "${prefix}.label": required non-empty safe string (1-100 chars).`);
      return;
    }

    let description: string | undefined;
    if (item.description !== undefined) {
      if (
        typeof item.description !== 'string' ||
        !item.description.trim() ||
        item.description.trim().length > 300 ||
        containsUnsafeHtml(item.description)
      ) {
        errors.push(`Invalid "${prefix}.description": must be a safe string (1-300 chars).`);
      } else {
        description = item.description.trim();
      }
    }

    const labelI18n = validateI18nMap(item.labelI18n, `${prefix}.labelI18n`, errors);
    const descriptionI18n = validateI18nMap(
      item.descriptionI18n,
      `${prefix}.descriptionI18n`,
      errors
    );

    const base: PluginSettingFieldBase = {
      key,
      label,
      ...(description ? { description } : {}),
      ...(labelI18n ? { labelI18n } : {}),
      ...(descriptionI18n ? { descriptionI18n } : {}),
    };

    const type = item.type;
    switch (type) {
      case 'boolean': {
        let defVal: boolean | undefined;
        if (item.default !== undefined) {
          if (typeof item.default !== 'boolean') {
            errors.push(`"${prefix}.default" must be a boolean for type "boolean".`);
            return;
          }
          defVal = item.default;
        }
        fields.push({
          ...base,
          type: 'boolean',
          ...(defVal !== undefined ? { default: defVal } : {}),
        });
        break;
      }
      case 'string': {
        let defVal: string | undefined;
        if (item.default !== undefined) {
          if (typeof item.default !== 'string') {
            errors.push(`"${prefix}.default" must be a string for type "string".`);
            return;
          }
          defVal = item.default;
        }
        let placeholder: string | undefined;
        if (item.placeholder !== undefined) {
          if (typeof item.placeholder !== 'string' || containsUnsafeHtml(item.placeholder)) {
            errors.push(`Invalid "${prefix}.placeholder".`);
          } else {
            placeholder = item.placeholder;
          }
        }
        let maxLength: number | undefined;
        if (item.maxLength !== undefined) {
          if (
            typeof item.maxLength !== 'number' ||
            !Number.isInteger(item.maxLength) ||
            item.maxLength < 1 ||
            item.maxLength > 4000
          ) {
            errors.push(`"${prefix}.maxLength" must be an integer between 1 and 4000.`);
          } else {
            maxLength = item.maxLength;
          }
        }
        if (defVal !== undefined && maxLength !== undefined && defVal.length > maxLength) {
          errors.push(`"${prefix}.default" exceeds maxLength (${maxLength}).`);
        }
        fields.push({
          ...base,
          type: 'string',
          ...(defVal !== undefined ? { default: defVal } : {}),
          ...(placeholder !== undefined ? { placeholder } : {}),
          ...(maxLength !== undefined ? { maxLength } : {}),
        });
        break;
      }
      case 'number': {
        let min: number | undefined;
        let max: number | undefined;
        let step: number | undefined;

        if (item.min !== undefined) {
          if (typeof item.min !== 'number' || !Number.isFinite(item.min)) {
            errors.push(`"${prefix}.min" must be a finite number.`);
          } else {
            min = item.min;
          }
        }
        if (item.max !== undefined) {
          if (typeof item.max !== 'number' || !Number.isFinite(item.max)) {
            errors.push(`"${prefix}.max" must be a finite number.`);
          } else {
            max = item.max;
          }
        }
        if (min !== undefined && max !== undefined && min > max) {
          errors.push(`"${prefix}.min" (${min}) cannot be greater than "${prefix}.max" (${max}).`);
        }
        if (item.step !== undefined) {
          if (typeof item.step !== 'number' || !Number.isFinite(item.step) || item.step <= 0) {
            errors.push(`"${prefix}.step" must be a positive finite number.`);
          } else {
            step = item.step;
          }
        }
        let defVal: number | undefined;
        if (item.default !== undefined) {
          if (typeof item.default !== 'number' || !Number.isFinite(item.default)) {
            errors.push(`"${prefix}.default" must be a finite number for type "number".`);
            return;
          }
          if (min !== undefined && item.default < min) {
            errors.push(`"${prefix}.default" (${item.default}) is less than min (${min}).`);
          }
          if (max !== undefined && item.default > max) {
            errors.push(`"${prefix}.default" (${item.default}) is greater than max (${max}).`);
          }
          defVal = item.default;
        }
        fields.push({
          ...base,
          type: 'number',
          ...(defVal !== undefined ? { default: defVal } : {}),
          ...(min !== undefined ? { min } : {}),
          ...(max !== undefined ? { max } : {}),
          ...(step !== undefined ? { step } : {}),
        });
        break;
      }
      case 'select': {
        if (!Array.isArray(item.options) || item.options.length === 0) {
          errors.push(`"${prefix}.options" must be a non-empty array for type "select".`);
          return;
        }
        if (item.options.length > MAX_OPTIONS_COUNT) {
          errors.push(`"${prefix}.options" exceeds maximum of ${MAX_OPTIONS_COUNT} entries.`);
          return;
        }
        const seenValues = new Set<string>();
        const options: PluginSettingOption[] = [];
        item.options.forEach((optRaw, optIdx) => {
          const optPrefix = `${prefix}.options[${optIdx}]`;
          if (!optRaw || typeof optRaw !== 'object' || Array.isArray(optRaw)) {
            errors.push(`"${optPrefix}" must be an object with "value" and "label".`);
            return;
          }
          const opt = optRaw as Record<string, unknown>;
          const optValue = typeof opt.value === 'string' ? opt.value.trim() : '';
          const optLabel = typeof opt.label === 'string' ? opt.label.trim() : '';
          if (!optValue || optValue.length > 64) {
            errors.push(`Invalid "${optPrefix}.value": required non-empty string (1-64 chars).`);
            return;
          }
          if (seenValues.has(optValue)) {
            errors.push(`Duplicate option value "${optValue}" in "${prefix}.options".`);
            return;
          }
          if (!optLabel || optLabel.length > 100 || containsUnsafeHtml(optLabel)) {
            errors.push(`Invalid "${optPrefix}.label": required non-empty safe string.`);
            return;
          }
          const optLabelI18n = validateI18nMap(opt.labelI18n, `${optPrefix}.labelI18n`, errors);
          seenValues.add(optValue);
          options.push({
            value: optValue,
            label: optLabel,
            ...(optLabelI18n ? { labelI18n: optLabelI18n } : {}),
          });
        });

        let defVal: string | undefined;
        if (item.default !== undefined) {
          if (typeof item.default !== 'string') {
            errors.push(`"${prefix}.default" must be a string for type "select".`);
          } else if (!seenValues.has(item.default)) {
            errors.push(
              `"${prefix}.default" ("${item.default}") must match one of the declared option values.`
            );
          } else {
            defVal = item.default;
          }
        }
        fields.push({
          ...base,
          type: 'select',
          options,
          ...(defVal !== undefined ? { default: defVal } : {}),
        });
        break;
      }
      default: {
        errors.push(
          `Invalid "${prefix}.type": "${String(type)}". Must be one of "boolean", "string", "number", "select".`
        );
      }
    }
  });

  return fields;
}

/**
 * Strictly validates an untrusted `jotbrink-plugin.json` manifest object.
 */
export function validatePluginManifest(raw: unknown): PluginManifestValidationResult {
  const errors: string[] = [];

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errors: ['Plugin manifest root must be a JSON object.'] };
  }

  try {
    const serializedLen = JSON.stringify(raw).length;
    if (serializedLen > MAX_MANIFEST_SERIALIZED_BYTES) {
      return {
        ok: false,
        errors: [
          `Plugin manifest exceeds maximum size limit (${MAX_MANIFEST_SERIALIZED_BYTES} bytes).`,
        ],
      };
    }
  } catch {
    return { ok: false, errors: ['Plugin manifest is not serializable JSON.'] };
  }

  const obj = raw as Record<string, unknown>;

  const $schema =
    typeof obj.$schema === 'string' && obj.$schema.trim() ? obj.$schema.trim() : undefined;

  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  if (!id || !PLUGIN_ID_REGEX.test(id)) {
    errors.push(
      `Invalid "id": "${id}". Must match ${PLUGIN_ID_REGEX.source} (2-63 lowercase alphanumeric/hyphen chars).`
    );
  }

  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name || name.length > 80) {
    errors.push('Field "name" is required and must be 1-80 characters.');
  } else if (containsUnsafeHtml(name)) {
    errors.push('Field "name" contains disallowed HTML/script content.');
  }

  const version = typeof obj.version === 'string' ? obj.version.trim() : '';
  if (!version || !isValidSemver(version)) {
    errors.push(`Invalid "version": "${version}". Must be a valid SemVer 2.0.0 string (e.g. "1.0.0").`);
  }

  const apiVersionRaw = obj.apiVersion;
  let apiVersion: PluginApiVersion = PLUGIN_API_VERSION;
  if (
    typeof apiVersionRaw !== 'string' ||
    !(SUPPORTED_PLUGIN_API_VERSIONS as readonly string[]).includes(apiVersionRaw)
  ) {
    errors.push(
      `Unsupported "apiVersion": expected string "${PLUGIN_API_VERSION}", received ${JSON.stringify(apiVersionRaw)}.`
    );
  } else {
    apiVersion = apiVersionRaw as PluginApiVersion;
  }

  let minAppVersion: string | undefined;
  if (obj.minAppVersion !== undefined) {
    if (typeof obj.minAppVersion !== 'string' || !isValidSemver(obj.minAppVersion.trim())) {
      errors.push(
        `Invalid "minAppVersion": "${String(obj.minAppVersion)}". Must be a valid SemVer string (e.g. "1.4.0").`
      );
    } else {
      minAppVersion = obj.minAppVersion.trim();
    }
  }

  const description = typeof obj.description === 'string' ? obj.description.trim() : '';
  if (!description || description.length > 500) {
    errors.push('Field "description" is required and must be 1-500 characters.');
  } else if (containsUnsafeHtml(description)) {
    errors.push('Field "description" contains disallowed HTML/script content.');
  }

  const author = typeof obj.author === 'string' ? obj.author.trim() : '';
  if (!author || author.length > 80) {
    errors.push('Field "author" is required and must be 1-80 characters.');
  } else if (containsUnsafeHtml(author)) {
    errors.push('Field "author" contains disallowed HTML/script content.');
  }

  let license: string | undefined;
  if (obj.license !== undefined) {
    if (
      typeof obj.license !== 'string' ||
      !obj.license.trim() ||
      obj.license.trim().length > 64 ||
      containsUnsafeHtml(obj.license)
    ) {
      errors.push('Field "license" must be a non-empty safe string (1-64 chars).');
    } else {
      license = obj.license.trim();
    }
  }

  let homepage: string | undefined;
  if (obj.homepage !== undefined) {
    if (typeof obj.homepage !== 'string' || !isValidHttpsUrl(obj.homepage.trim())) {
      errors.push('Field "homepage" must be a valid https:// URL without embedded credentials.');
    } else {
      homepage = obj.homepage.trim();
    }
  }

  let repository: string | undefined;
  if (obj.repository !== undefined) {
    if (typeof obj.repository !== 'string' || !isValidRepositoryField(obj.repository)) {
      errors.push(
        'Field "repository" must be a valid GitHub "owner/repo" shorthand or an https:// URL.'
      );
    } else {
      repository = obj.repository.trim();
    }
  }

  const icon = validateOptionalIcon(obj.icon, 'icon', errors);

  const normalizedEntry =
    typeof obj.entry === 'string' ? normalizePluginRelativePath(obj.entry, ENTRY_ALLOWED_EXTS) : null;
  if (!normalizedEntry) {
    errors.push(
      `Invalid "entry": "${String(obj.entry ?? '')}". Must be a safe relative .mjs or .js path without "..", absolute prefixes, or URL schemes.`
    );
  }

  let styles: string[] | undefined;
  if (obj.styles !== undefined) {
    if (!Array.isArray(obj.styles)) {
      errors.push('Field "styles" must be an array of relative .css paths.');
    } else if (obj.styles.length > MAX_STYLES_COUNT) {
      errors.push(`Field "styles" exceeds maximum of ${MAX_STYLES_COUNT} stylesheets.`);
    } else {
      const normalizedStyles: string[] = [];
      const seenStyles = new Set<string>();
      obj.styles.forEach((stylePath, idx) => {
        const norm =
          typeof stylePath === 'string'
            ? normalizePluginRelativePath(stylePath, STYLE_ALLOWED_EXTS)
            : null;
        if (!norm) {
          errors.push(
            `Invalid "styles[${idx}]": "${String(stylePath)}". Must be a safe relative .css path.`
          );
          return;
        }
        if (seenStyles.has(norm)) {
          errors.push(`Duplicate stylesheet "${norm}" in "styles".`);
          return;
        }
        seenStyles.add(norm);
        normalizedStyles.push(norm);
      });
      styles = normalizedStyles;
    }
  }

  const permissions: PluginPermission[] = [];
  if (!Array.isArray(obj.permissions)) {
    errors.push('Field "permissions" is required and must be an array.');
  } else {
    const seenPerms = new Set<string>();
    obj.permissions.forEach((perm, idx) => {
      if (typeof perm !== 'string' || !isPluginPermission(perm)) {
        errors.push(
          `Unknown permission at "permissions[${idx}]": "${String(perm)}". Allowed: ${PLUGIN_PERMISSIONS.join(', ')}.`
        );
        return;
      }
      if (seenPerms.has(perm)) {
        errors.push(`Duplicate permission "${perm}" in "permissions".`);
        return;
      }
      seenPerms.add(perm);
      permissions.push(perm);
    });
  }

  const contributes = validateContributes(obj.contributes, errors);
  const settingsSchema = validateSettingsSchema(obj.settingsSchema, errors);

  if (errors.length > 0 || !normalizedEntry) {
    return { ok: false, errors };
  }

  const manifest: JotbrinkPluginManifest = {
    ...($schema ? { $schema } : {}),
    id,
    name,
    version,
    apiVersion,
    ...(minAppVersion ? { minAppVersion } : {}),
    description,
    author,
    ...(license ? { license } : {}),
    ...(homepage ? { homepage } : {}),
    ...(repository ? { repository } : {}),
    ...(icon ? { icon } : {}),
    entry: normalizedEntry,
    ...(styles ? { styles } : {}),
    permissions,
    ...(contributes ? { contributes } : {}),
    ...(settingsSchema ? { settingsSchema } : {}),
  };

  return { ok: true, manifest };
}
