/**
 * Jotbrink Plugin Registry Schema v1 & GitHub Repository Spec Parser.
 *
 * Aligns strictly with `https://raw.githubusercontent.com/Mosim-AI/jotbrink-plugins/main/registry.json`.
 */

import {
  containsUnsafeHtml,
  isPluginPermission,
  isValidHttpsUrl,
  isValidRepositoryField,
  isValidSemver,
  PLUGIN_ICON_NAME_REGEX,
  PLUGIN_ID_REGEX,
  PLUGIN_PERMISSIONS,
  type PluginPermission,
} from './manifest';

export const PLUGIN_REGISTRY_SCHEMA_VERSION = 1 as const;

export const OFFICIAL_PLUGIN_REGISTRY_URL =
  'https://raw.githubusercontent.com/Mosim-AI/jotbrink-plugins/main/registry.json';

export const RECOMMENDED_PLUGIN_CATEGORIES = [
  'views',
  'productivity',
  'media',
  'export',
  'import',
  'themes',
  'ai',
  'utilities',
  'other',
] as const;

export const REGISTRY_ID_REGEX = /^[a-z0-9][a-z0-9-]{1,62}$/;
export const CATEGORY_SLUG_REGEX = /^[a-z0-9][a-z0-9-]{0,31}$/;
export const SHA256_HEX_REGEX = /^[a-fA-F0-9]{64}$/;

/** Strict ISO 8601 UTC/offset timestamp check (e.g. `2026-12-20T00:00:00Z`). */
const ISO_DATETIME_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

const GITHUB_OWNER_REGEX = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
const GITHUB_REPO_REGEX = /^[A-Za-z0-9._-]{1,100}$/;
const GITHUB_REF_REGEX = /^[A-Za-z0-9._/-]{1,128}$/;

const MAX_REGISTRY_SERIALIZED_BYTES = 2 * 1024 * 1024;
const MAX_REGISTRY_PLUGINS = 1000;
const MAX_TAGS_PER_PLUGIN = 20;

export interface PluginRegistryEntry {
  id: string;
  name: string;
  summary: string;
  description?: string;
  author: string;
  license?: string;
  repository: string;
  homepage?: string;
  icon?: string;
  latestVersion: string;
  downloadUrl: string;
  sha256: string;
  category: string;
  tags: string[];
  permissions: PluginPermission[];
  minAppVersion: string;
  updatedAt: string;
}

export interface PluginRegistryIndex {
  $schema?: string;
  schemaVersion: typeof PLUGIN_REGISTRY_SCHEMA_VERSION;
  registryId?: string;
  name: string;
  homepage?: string;
  updatedAt: string;
  plugins: PluginRegistryEntry[];
}

export type PluginRegistryEntryValidationResult =
  | { ok: true; entry: PluginRegistryEntry }
  | { ok: false; errors: string[] };

export type PluginRegistryValidationResult =
  | { ok: true; index: PluginRegistryIndex }
  | { ok: false; errors: string[] };

export interface ParsedGitHubRepoSpec {
  owner: string;
  repo: string;
  /** Normalized `owner/repo` */
  canonical: string;
  /** Optional Git tag, branch, or commit ref */
  ref?: string;
  /** Normalized `https://github.com/owner/repo` */
  url: string;
}

export type GitHubRepoSpecResult =
  | { ok: true; spec: ParsedGitHubRepoSpec }
  | { ok: false; error: string };

export function isValidIsoDateTime(value: string): boolean {
  if (!ISO_DATETIME_REGEX.test(value)) return false;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed);
}

function isValidGitHubOwner(owner: string): boolean {
  return GITHUB_OWNER_REGEX.test(owner);
}

function isValidGitHubRepo(repo: string): boolean {
  if (!GITHUB_REPO_REGEX.test(repo)) return false;
  if (repo === '.' || repo === '..' || repo.includes('..')) return false;
  return true;
}

function isValidGitHubRef(ref: string): boolean {
  if (!GITHUB_REF_REGEX.test(ref)) return false;
  if (
    ref.startsWith('-') ||
    ref.startsWith('/') ||
    ref.endsWith('/') ||
    ref.endsWith('.lock') ||
    ref.includes('..') ||
    ref.includes('//')
  ) {
    return false;
  }
  return true;
}

/**
 * Parses and validates user input for direct GitHub plugin installation.
 *
 * Accepted formats:
 * - `owner/repo`
 * - `owner/repo@v1.0.0` (or `@main`, `@release/v1`)
 * - `github:owner/repo` / `github:owner/repo@v1.0.0`
 * - `https://github.com/owner/repo` (optional trailing `/` or `.git`)
 * - `https://www.github.com/owner/repo`
 * - `https://github.com/owner/repo/tree/<ref>`
 * - `https://github.com/owner/repo/releases/tag/<tag>`
 *
 * Rejects non-GitHub hosts, non-HTTPS schemes, embedded credentials, query/hash
 * parameters, traversal segments, and unsupported GitHub sub-routes.
 */
export function parseGitHubRepoSpec(input: string): GitHubRepoSpecResult {
  if (typeof input !== 'string') {
    return { ok: false, error: 'GitHub repository specification must be a string.' };
  }
  const trimmed = input.trim();
  if (!trimmed) {
    return { ok: false, error: 'GitHub repository specification cannot be empty.' };
  }
  if (trimmed.length > 300 || /[\x00-\x1f\x7f\s]/.test(trimmed)) {
    return { ok: false, error: 'GitHub repository specification contains invalid whitespace or control characters.' };
  }

  // Case 1: URL input
  if (trimmed.includes('://')) {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return { ok: false, error: 'Invalid URL syntax for GitHub repository.' };
    }

    if (parsed.protocol !== 'https:') {
      return { ok: false, error: 'Only https:// GitHub URLs are supported.' };
    }
    const host = parsed.hostname.toLowerCase();
    if (host !== 'github.com' && host !== 'www.github.com') {
      return { ok: false, error: `Unsupported host "${parsed.hostname}". Only github.com is allowed.` };
    }
    if (parsed.port) {
      return { ok: false, error: 'Custom ports are not allowed on GitHub URLs.' };
    }
    if (parsed.username || parsed.password) {
      return { ok: false, error: 'Embedded credentials are not allowed in GitHub URLs.' };
    }
    if (parsed.search || parsed.hash) {
      return { ok: false, error: 'Query parameters and URL fragments are not allowed in GitHub repository URLs.' };
    }

    const rawSegments = parsed.pathname.split('/').filter((s) => s.length > 0);
    if (rawSegments.length < 2) {
      return { ok: false, error: 'GitHub URL must include both owner and repository name.' };
    }

    const owner = rawSegments[0];
    let repo = rawSegments[1];
    let ref: string | undefined;

    if (rawSegments.length === 2) {
      if (repo.endsWith('.git') && repo.length > 4) {
        repo = repo.slice(0, -4);
      }
    } else if (rawSegments[2] === 'tree' && rawSegments.length >= 4) {
      ref = rawSegments.slice(3).join('/');
    } else if (
      rawSegments[2] === 'releases' &&
      rawSegments[3] === 'tag' &&
      rawSegments.length >= 5
    ) {
      ref = rawSegments.slice(4).join('/');
    } else {
      return {
        ok: false,
        error:
          'Unsupported GitHub URL path. Use https://github.com/owner/repo, /tree/<ref>, or /releases/tag/<tag>.',
      };
    }

    if (!isValidGitHubOwner(owner)) {
      return { ok: false, error: `Invalid GitHub owner "${owner}".` };
    }
    if (!isValidGitHubRepo(repo)) {
      return { ok: false, error: `Invalid GitHub repository name "${repo}".` };
    }
    if (ref !== undefined && !isValidGitHubRef(ref)) {
      return { ok: false, error: `Invalid Git ref "${ref}".` };
    }

    return {
      ok: true,
      spec: {
        owner,
        repo,
        canonical: `${owner}/${repo}`,
        ...(ref ? { ref } : {}),
        url: `https://github.com/${owner}/${repo}`,
      },
    };
  }

  // Reject other URL schemes (e.g., javascript:, file:, ssh:, http:) except explicit `github:` prefix
  let shorthand = trimmed;
  if (shorthand.toLowerCase().startsWith('github:')) {
    shorthand = shorthand.slice('github:'.length);
  } else if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(shorthand)) {
    return { ok: false, error: 'Unsupported URI scheme. Use "owner/repo" or "https://github.com/owner/repo".' };
  }

  if (shorthand.includes('?') || shorthand.includes('#') || shorthand.includes('\\')) {
    return { ok: false, error: 'Invalid characters in GitHub repository specification.' };
  }

  // Case 2: Shorthand `owner/repo` or `owner/repo@ref`
  const atIndex = shorthand.indexOf('@');
  let repoPart = shorthand;
  let ref: string | undefined;

  if (atIndex !== -1) {
    if (shorthand.indexOf('@', atIndex + 1) !== -1) {
      return { ok: false, error: 'Multiple "@" ref separators are not allowed.' };
    }
    repoPart = shorthand.slice(0, atIndex);
    ref = shorthand.slice(atIndex + 1);
    if (!ref) {
      return { ok: false, error: 'Git ref after "@" cannot be empty.' };
    }
  }

  const slashParts = repoPart.split('/');
  if (slashParts.length !== 2) {
    return {
      ok: false,
      error: 'Expected "owner/repo", "owner/repo@ref", or a full "https://github.com/owner/repo" URL.',
    };
  }

  const owner = slashParts[0];
  let repo = slashParts[1];
  if (repo.endsWith('.git') && repo.length > 4) {
    repo = repo.slice(0, -4);
  }

  if (!isValidGitHubOwner(owner)) {
    return { ok: false, error: `Invalid GitHub owner "${owner}".` };
  }
  if (!isValidGitHubRepo(repo)) {
    return { ok: false, error: `Invalid GitHub repository name "${repo}".` };
  }
  if (ref !== undefined && !isValidGitHubRef(ref)) {
    return { ok: false, error: `Invalid Git ref "${ref}".` };
  }

  return {
    ok: true,
    spec: {
      owner,
      repo,
      canonical: `${owner}/${repo}`,
      ...(ref ? { ref } : {}),
      url: `https://github.com/${owner}/${repo}`,
    },
  };
}

/**
 * Validates a single plugin entry inside a registry index.
 */
export function validatePluginRegistryEntry(
  raw: unknown,
  pathPrefix = 'entry'
): PluginRegistryEntryValidationResult {
  const errors: string[] = [];

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errors: [`"${pathPrefix}" must be a JSON object.`] };
  }

  const obj = raw as Record<string, unknown>;

  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  if (!id || !PLUGIN_ID_REGEX.test(id)) {
    errors.push(`Invalid "${pathPrefix}.id": "${id}". Must match ${PLUGIN_ID_REGEX.source}.`);
  }

  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name || name.length > 80 || containsUnsafeHtml(name)) {
    errors.push(`Invalid "${pathPrefix}.name": required non-empty safe string (1-80 chars).`);
  }

  const summary = typeof obj.summary === 'string' ? obj.summary.trim() : '';
  if (!summary || summary.length > 240 || containsUnsafeHtml(summary)) {
    errors.push(`Invalid "${pathPrefix}.summary": required non-empty safe string (1-240 chars).`);
  }

  let description: string | undefined;
  if (obj.description !== undefined) {
    if (
      typeof obj.description !== 'string' ||
      !obj.description.trim() ||
      obj.description.trim().length > 2000 ||
      containsUnsafeHtml(obj.description)
    ) {
      errors.push(`Invalid "${pathPrefix}.description": must be a safe string (1-2000 chars).`);
    } else {
      description = obj.description.trim();
    }
  }

  const author = typeof obj.author === 'string' ? obj.author.trim() : '';
  if (!author || author.length > 80 || containsUnsafeHtml(author)) {
    errors.push(`Invalid "${pathPrefix}.author": required non-empty safe string (1-80 chars).`);
  }

  let license: string | undefined;
  if (obj.license !== undefined) {
    if (
      typeof obj.license !== 'string' ||
      !obj.license.trim() ||
      obj.license.trim().length > 64 ||
      containsUnsafeHtml(obj.license)
    ) {
      errors.push(`Invalid "${pathPrefix}.license": must be a non-empty safe string (1-64 chars).`);
    } else {
      license = obj.license.trim();
    }
  }

  const repository = typeof obj.repository === 'string' ? obj.repository.trim() : '';
  if (!repository || !isValidRepositoryField(repository)) {
    errors.push(
      `Invalid "${pathPrefix}.repository": must be a GitHub "owner/repo" shorthand or https:// URL.`
    );
  }

  let homepage: string | undefined;
  if (obj.homepage !== undefined) {
    if (typeof obj.homepage !== 'string' || !isValidHttpsUrl(obj.homepage.trim())) {
      errors.push(`Invalid "${pathPrefix}.homepage": must be a valid https:// URL.`);
    } else {
      homepage = obj.homepage.trim();
    }
  }

  let icon: string | undefined;
  if (obj.icon !== undefined) {
    const iconStr = typeof obj.icon === 'string' ? obj.icon.trim() : '';
    if (iconStr && (PLUGIN_ICON_NAME_REGEX.test(iconStr) || isValidHttpsUrl(iconStr))) {
      icon = iconStr;
    } else {
      errors.push(
        `Invalid "${pathPrefix}.icon": must be a Lucide icon slug (e.g. "layout-grid") or https:// URL.`
      );
    }
  }

  const latestVersion = typeof obj.latestVersion === 'string' ? obj.latestVersion.trim() : '';
  if (!latestVersion || !isValidSemver(latestVersion)) {
    errors.push(
      `Invalid "${pathPrefix}.latestVersion": "${latestVersion}". Must be a valid SemVer 2.0.0 string.`
    );
  }

  const downloadUrl = typeof obj.downloadUrl === 'string' ? obj.downloadUrl.trim() : '';
  if (!downloadUrl || !isValidHttpsUrl(downloadUrl)) {
    errors.push(
      `Invalid "${pathPrefix}.downloadUrl": must be a valid https:// URL without embedded credentials.`
    );
  }

  const sha256Raw = typeof obj.sha256 === 'string' ? obj.sha256.trim() : '';
  const sha256 = SHA256_HEX_REGEX.test(sha256Raw) ? sha256Raw.toLowerCase() : '';
  if (!sha256) {
    errors.push(
      `Invalid "${pathPrefix}.sha256": must be a 64-character hexadecimal SHA-256 digest.`
    );
  }

  const category = typeof obj.category === 'string' ? obj.category.trim() : '';
  if (!category || !CATEGORY_SLUG_REGEX.test(category)) {
    errors.push(
      `Invalid "${pathPrefix}.category": "${category}". Must be a lowercase slug (e.g. "views").`
    );
  }

  const tags: string[] = [];
  if (!Array.isArray(obj.tags)) {
    errors.push(`Field "${pathPrefix}.tags" is required and must be an array of strings.`);
  } else if (obj.tags.length > MAX_TAGS_PER_PLUGIN) {
    errors.push(`Field "${pathPrefix}.tags" exceeds maximum of ${MAX_TAGS_PER_PLUGIN} tags.`);
  } else {
    const seenTags = new Set<string>();
    obj.tags.forEach((tagRaw, idx) => {
      const tag = typeof tagRaw === 'string' ? tagRaw.trim() : '';
      if (!tag || tag.length > 32 || containsUnsafeHtml(tag)) {
        errors.push(`Invalid "${pathPrefix}.tags[${idx}]": must be a non-empty safe string (1-32 chars).`);
        return;
      }
      const lowerKey = tag.toLowerCase();
      if (!seenTags.has(lowerKey)) {
        seenTags.add(lowerKey);
        tags.push(tag);
      }
    });
  }

  const permissions: PluginPermission[] = [];
  if (!Array.isArray(obj.permissions)) {
    errors.push(`Field "${pathPrefix}.permissions" is required and must be an array.`);
  } else {
    const seenPerms = new Set<string>();
    obj.permissions.forEach((perm, idx) => {
      if (typeof perm !== 'string' || !isPluginPermission(perm)) {
        errors.push(
          `Unknown permission at "${pathPrefix}.permissions[${idx}]": "${String(perm)}". Allowed: ${PLUGIN_PERMISSIONS.join(', ')}.`
        );
        return;
      }
      if (seenPerms.has(perm)) {
        errors.push(`Duplicate permission "${perm}" in "${pathPrefix}.permissions".`);
        return;
      }
      seenPerms.add(perm);
      permissions.push(perm);
    });
  }

  const minAppVersion = typeof obj.minAppVersion === 'string' ? obj.minAppVersion.trim() : '';
  if (!minAppVersion || !isValidSemver(minAppVersion)) {
    errors.push(
      `Invalid "${pathPrefix}.minAppVersion": "${minAppVersion}". Must be a valid SemVer 2.0.0 string.`
    );
  }

  const updatedAt = typeof obj.updatedAt === 'string' ? obj.updatedAt.trim() : '';
  if (!updatedAt || !isValidIsoDateTime(updatedAt)) {
    errors.push(
      `Invalid "${pathPrefix}.updatedAt": "${updatedAt}". Must be a valid ISO 8601 timestamp (e.g. "2026-12-20T00:00:00Z").`
    );
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    entry: {
      id,
      name,
      summary,
      ...(description ? { description } : {}),
      author,
      ...(license ? { license } : {}),
      repository,
      ...(homepage ? { homepage } : {}),
      ...(icon ? { icon } : {}),
      latestVersion,
      downloadUrl,
      sha256,
      category,
      tags,
      permissions,
      minAppVersion,
      updatedAt,
    },
  };
}

/**
 * Strictly validates an untrusted plugin registry JSON index (e.g. `registry.json`).
 */
export function validatePluginRegistryIndex(raw: unknown): PluginRegistryValidationResult {
  const errors: string[] = [];

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errors: ['Plugin registry root must be a JSON object.'] };
  }

  try {
    const serializedLen = JSON.stringify(raw).length;
    if (serializedLen > MAX_REGISTRY_SERIALIZED_BYTES) {
      return {
        ok: false,
        errors: [
          `Plugin registry exceeds maximum size limit (${MAX_REGISTRY_SERIALIZED_BYTES} bytes).`,
        ],
      };
    }
  } catch {
    return { ok: false, errors: ['Plugin registry is not serializable JSON.'] };
  }

  const obj = raw as Record<string, unknown>;

  const $schema =
    typeof obj.$schema === 'string' && obj.$schema.trim() ? obj.$schema.trim() : undefined;

  if (obj.schemaVersion !== PLUGIN_REGISTRY_SCHEMA_VERSION) {
    errors.push(
      `Unsupported "schemaVersion": expected ${PLUGIN_REGISTRY_SCHEMA_VERSION}, received ${JSON.stringify(obj.schemaVersion)}.`
    );
  }

  let registryId: string | undefined;
  if (obj.registryId !== undefined) {
    const regId = typeof obj.registryId === 'string' ? obj.registryId.trim() : '';
    if (!regId || !REGISTRY_ID_REGEX.test(regId)) {
      errors.push(
        `Invalid "registryId": "${regId}". Must match ${REGISTRY_ID_REGEX.source}.`
      );
    } else {
      registryId = regId;
    }
  }

  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name || name.length > 100 || containsUnsafeHtml(name)) {
    errors.push('Field "name" is required and must be a safe string (1-100 chars).');
  }

  let homepage: string | undefined;
  if (obj.homepage !== undefined) {
    if (typeof obj.homepage !== 'string' || !isValidHttpsUrl(obj.homepage.trim())) {
      errors.push('Field "homepage" must be a valid https:// URL without embedded credentials.');
    } else {
      homepage = obj.homepage.trim();
    }
  }

  const updatedAt = typeof obj.updatedAt === 'string' ? obj.updatedAt.trim() : '';
  if (!updatedAt || !isValidIsoDateTime(updatedAt)) {
    errors.push(
      `Invalid "updatedAt": "${updatedAt}". Must be a valid ISO 8601 timestamp (e.g. "2026-12-20T00:00:00Z").`
    );
  }

  const plugins: PluginRegistryEntry[] = [];
  if (!Array.isArray(obj.plugins)) {
    errors.push('Field "plugins" is required and must be an array.');
  } else if (obj.plugins.length > MAX_REGISTRY_PLUGINS) {
    errors.push(`Field "plugins" exceeds maximum of ${MAX_REGISTRY_PLUGINS} entries.`);
  } else {
    const seenIds = new Set<string>();
    obj.plugins.forEach((entryRaw, idx) => {
      const res = validatePluginRegistryEntry(entryRaw, `plugins[${idx}]`);
      if (!res.ok) {
        errors.push(...res.errors);
        return;
      }
      if (seenIds.has(res.entry.id)) {
        errors.push(`Duplicate plugin id "${res.entry.id}" in registry "plugins".`);
        return;
      }
      seenIds.add(res.entry.id);
      plugins.push(res.entry);
    });
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    index: {
      ...($schema ? { $schema } : {}),
      schemaVersion: PLUGIN_REGISTRY_SCHEMA_VERSION,
      ...(registryId ? { registryId } : {}),
      name,
      ...(homepage ? { homepage } : {}),
      updatedAt,
      plugins,
    },
  };
}
