import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import net from 'node:net';
import path from 'node:path';
import JSZip from 'jszip';
import {
  compareSemver,
  isValidHttpsUrl,
  normalizePluginRelativePath,
  PLUGIN_ID_REGEX,
  PLUGIN_SETTING_KEY_REGEX,
  validatePluginManifest,
  type JotbrinkPluginManifest,
  type PluginSettingField,
} from '../src/core/plugins/manifest.ts';
import {
  OFFICIAL_PLUGIN_REGISTRY_URL,
  parseGitHubRepoSpec,
  SHA256_HEX_REGEX,
  validatePluginRegistryIndex,
  type PluginRegistryEntry,
  type PluginRegistryIndex,
} from '../src/core/plugins/registrySchema.ts';
import { PLUGINS_STATE_FILENAME, resolvePluginsDir } from './dataPaths.ts';
import { isPrivateIp } from './linkPreviewHandler.ts';
import { allowHostWrite } from './endpointPermissions.ts';

export const PLUGIN_MANIFEST_FILENAME = 'jotbrink-plugin.json';
export const DEFAULT_CATALOG_CACHE_TTL_MS = 5 * 60 * 1000;
export const MAX_PLUGIN_ARCHIVE_BYTES = 15 * 1024 * 1024;
export const MAX_PLUGIN_JSON_BODY_BYTES = 22 * 1024 * 1024; // accommodates 15 MB base64 zip payload
export const MAX_REMOTE_JSON_BYTES = 2 * 1024 * 1024;
export const MAX_EXTRACTED_FILES = 200;
export const MAX_EXTRACTED_TOTAL_BYTES = 30 * 1024 * 1024;
export const MAX_EXTRACTED_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_PLUGIN_CONFIG_BYTES = 64 * 1024;
export const MAX_CUSTOM_REGISTRIES = 20;

const REMOTE_JSON_TIMEOUT_MS = 12_000;
const REMOTE_ARCHIVE_TIMEOUT_MS = 60_000;
const MAX_REDIRECTS = 5;
const PLUGIN_USER_AGENT = 'Jotbrink-Plugin-Manager/1.0';

const PLUGIN_ASSET_CSP =
  "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox";

const ASSET_MIME_TYPES: Record<string, string> = {
  '.mjs': 'application/javascript; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

const CONTROL_CHAR_REGEX = /[\x00-\x1f\x7f]/;
const WINDOWS_DRIVE_REGEX = /^[a-zA-Z]:/;
const URL_SCHEME_REGEX = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const ENCODED_TRAVERSAL_REGEX = /%(?:2e|2f|5c)/i;

export type PluginInstallSourceType = 'official' | 'github' | 'custom' | 'local';

export interface CustomPluginRegistry {
  id: string;
  name?: string;
  url: string;
  addedAt: string;
}

export interface InstalledPluginStateRecord {
  id: string;
  enabled: boolean;
  sourceType: PluginInstallSourceType;
  sourceRef?: string;
  repository?: string;
  gitRef?: string;
  sha256?: string;
  installedAt: string;
  updatedAt: string;
  config: Record<string, unknown>;
}

export interface PluginsStateFile {
  schemaVersion: 1;
  registries: CustomPluginRegistry[];
  plugins: Record<string, InstalledPluginStateRecord>;
}

export interface InstalledPluginInfo {
  id: string;
  manifest: JotbrinkPluginManifest;
  enabled: boolean;
  sourceType: PluginInstallSourceType;
  sourceRef?: string;
  repository?: string;
  gitRef?: string;
  sha256?: string;
  installedAt: string;
  updatedAt: string;
  config: Record<string, unknown>;
  assetsBaseUrl: string;
  entryUrl: string;
  styleUrls: string[];
  updateAvailable: boolean;
  latestVersion: string | null;
}

export interface CatalogSourceStatus {
  url: string;
  name: string;
  isOfficial: boolean;
  ok: boolean;
  cached: boolean;
  staleFallback?: boolean;
  pluginCount: number;
  updatedAt?: string;
  error?: string;
}

export interface CatalogPluginEntry extends PluginRegistryEntry {
  registryUrl: string;
  registryName: string;
  isOfficial: boolean;
  installed: boolean;
  installedVersion: string | null;
  updateAvailable: boolean;
}

export interface PluginFetchResponse {
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  json?: () => Promise<unknown>;
  text?: () => Promise<string>;
  arrayBuffer?: () => Promise<ArrayBuffer>;
}

export type PluginFetchFn = (
  input: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    redirect?: 'manual' | 'follow' | 'error';
    signal?: AbortSignal;
  }
) => Promise<PluginFetchResponse>;

export interface PluginsHandlerOptions {
  pluginsDir?: string;
  officialRegistryUrl?: string;
  catalogCacheTtlMs?: number;
  fetchImpl?: PluginFetchFn;
  assertSafeUrl?: (rawUrl: string) => Promise<URL>;
  now?: () => number;
}

export class PluginApiError extends Error {
  statusCode: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'PluginApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

interface CatalogCacheEntry {
  fetchedAt: number;
  index: PluginRegistryIndex;
}

interface GitHubReleaseAsset {
  name?: unknown;
  browser_download_url?: unknown;
  size?: unknown;
}

interface GitHubReleasePayload {
  tag_name?: unknown;
  assets?: unknown;
}

export function computeSha256Hex(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function verifySha256Hex(buffer: Buffer, expectedHex: string): boolean {
  const normalizedExpected = expectedHex.trim().toLowerCase();
  if (!SHA256_HEX_REGEX.test(normalizedExpected)) {
    return false;
  }
  const actualHex = computeSha256Hex(buffer);
  const expectedBuf = Buffer.from(normalizedExpected, 'hex');
  const actualBuf = Buffer.from(actualHex, 'hex');
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

const MAX_REMOTE_HTTPS_URL_LENGTH = 4096;

/**
 * Strictly validates that a remote URL is HTTPS and does not target localhost,
 * internal hostnames, or private IP addresses (anti-SSRF).
 *
 * Allows longer URLs (up to 4096 chars) because CDN / GitHub Releases 302
 * redirects carry signed SAS/JWT query strings that routinely exceed 512 chars.
 */
export async function assertSafePluginHttpsUrl(
  rawUrl: string,
  options?: { skipDns?: boolean }
): Promise<URL> {
  if (!isValidHttpsUrl(rawUrl, MAX_REMOTE_HTTPS_URL_LENGTH)) {
    throw new PluginApiError(
      400,
      'INVALID_URL',
      'Only valid https:// URLs without embedded credentials are allowed.'
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new PluginApiError(400, 'INVALID_URL', 'Invalid URL syntax.');
  }

  if (parsed.protocol !== 'https:') {
    throw new PluginApiError(400, 'HTTPS_REQUIRED', 'Only https:// URLs are allowed.');
  }

  const host = parsed.hostname.toLowerCase();
  const bareHost = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;

  if (
    bareHost === 'localhost' ||
    bareHost.endsWith('.localhost') ||
    bareHost.endsWith('.local') ||
    bareHost.endsWith('.internal')
  ) {
    throw new PluginApiError(
      400,
      'SSRF_BLOCKED',
      'Access to local or internal network hostnames is not allowed.'
    );
  }

  if (net.isIP(bareHost)) {
    if (isPrivateIp(bareHost)) {
      throw new PluginApiError(
        400,
        'SSRF_BLOCKED',
        'Access to private IP addresses is not allowed.'
      );
    }
    return parsed;
  }

  if (options?.skipDns) {
    return parsed;
  }

  let records: Array<{ address: string }>;
  try {
    records = await dns.lookup(bareHost, { all: true });
  } catch {
    throw new PluginApiError(502, 'DNS_LOOKUP_FAILED', `Unable to resolve hostname "${bareHost}".`);
  }

  if (records.length === 0) {
    throw new PluginApiError(502, 'DNS_LOOKUP_FAILED', `No DNS records found for "${bareHost}".`);
  }

  for (const rec of records) {
    if (isPrivateIp(rec.address)) {
      throw new PluginApiError(
        400,
        'SSRF_BLOCKED',
        'Target domain resolves to a private network address; access blocked.'
      );
    }
  }

  return parsed;
}

function isZipEntrySymlink(entry: JSZip.JSZipObject): boolean {
  const perms = (entry as unknown as { unixPermissions?: number | null }).unixPermissions;
  if (typeof perms !== 'number') return false;
  // POSIX file type mask 0o170000; symlink is 0o120000
  return (perms & 0o170000) === 0o120000;
}

function assertRawZipEntrySafe(rawName: string): void {
  if (typeof rawName !== 'string' || !rawName) {
    throw new PluginApiError(400, 'ZIP_SLIP_DETECTED', 'Archive contains an empty entry path.');
  }
  if (CONTROL_CHAR_REGEX.test(rawName)) {
    throw new PluginApiError(
      400,
      'ZIP_SLIP_DETECTED',
      'Archive entry path contains disallowed control characters.'
    );
  }
  if (
    rawName.startsWith('/') ||
    rawName.startsWith('\\') ||
    rawName.startsWith('~') ||
    WINDOWS_DRIVE_REGEX.test(rawName) ||
    URL_SCHEME_REGEX.test(rawName) ||
    ENCODED_TRAVERSAL_REGEX.test(rawName)
  ) {
    throw new PluginApiError(
      400,
      'ZIP_SLIP_DETECTED',
      `Unsafe archive entry path rejected: "${rawName}".`
    );
  }

  // Check traversal across both POSIX and Windows separators before rejecting backslashes
  const rawSegments = rawName.split(/[/\\]/);
  for (const seg of rawSegments) {
    if (seg === '..') {
      throw new PluginApiError(
        400,
        'ZIP_SLIP_DETECTED',
        `Path traversal ("..") rejected in archive entry: "${rawName}".`
      );
    }
  }

  if (rawName.includes('\\')) {
    throw new PluginApiError(
      400,
      'ZIP_SLIP_DETECTED',
      `Backslash path separator rejected in archive entry: "${rawName}".`
    );
  }
}

function isIgnorableArchiveMetaPath(entryName: string): boolean {
  if (entryName.startsWith('__MACOSX/')) return true;
  const base = entryName.split('/').pop() ?? '';
  return base === '.DS_Store' || base === 'Thumbs.db';
}

export interface ExtractedPluginPackage {
  manifest: JotbrinkPluginManifest;
  sha256: string;
  files: Map<string, Buffer>;
}

/**
 * Verifies archive integrity (optional SHA-256), scans every ZIP entry against
 * Zip-Slip / symlinks / zip-bomb limits, validates `jotbrink-plugin.json`, and
 * ensures all manifest-declared entry/style/icon assets exist inside the package.
 */
export async function extractAndValidatePluginArchive(
  zipBuffer: Buffer,
  options?: {
    expectedSha256?: string;
    expectedPluginId?: string;
    allowDistSubdir?: boolean;
  }
): Promise<ExtractedPluginPackage> {
  if (!Buffer.isBuffer(zipBuffer) || zipBuffer.length === 0) {
    throw new PluginApiError(400, 'EMPTY_ARCHIVE', 'Plugin archive is empty.');
  }
  if (zipBuffer.length > MAX_PLUGIN_ARCHIVE_BYTES) {
    throw new PluginApiError(
      413,
      'ARCHIVE_TOO_LARGE',
      `Plugin archive exceeds maximum size limit (${MAX_PLUGIN_ARCHIVE_BYTES} bytes).`
    );
  }

  const actualSha256 = computeSha256Hex(zipBuffer);
  if (options?.expectedSha256 !== undefined) {
    if (!verifySha256Hex(zipBuffer, options.expectedSha256)) {
      throw new PluginApiError(
        400,
        'SHA256_MISMATCH',
        'Plugin archive SHA-256 digest does not match expected checksum.'
      );
    }
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(zipBuffer);
  } catch {
    throw new PluginApiError(
      400,
      'INVALID_ARCHIVE',
      'File is not a valid .jbplugin / .zip archive.'
    );
  }

  const allEntries = Object.values(zip.files);

  // Pass 1: Strict security scan on EVERY entry (including raw `unsafeOriginalName` before JSZip path normalization)
  for (const entry of allEntries) {
    if (isZipEntrySymlink(entry)) {
      throw new PluginApiError(
        400,
        'ZIP_SYMLINK_REJECTED',
        `Symlink entry rejected in plugin archive: "${entry.name}".`
      );
    }
    const unsafeOriginal = (entry as unknown as { unsafeOriginalName?: string }).unsafeOriginalName;
    if (typeof unsafeOriginal === 'string') {
      const origToCheck =
        entry.dir && unsafeOriginal.length > 1
          ? unsafeOriginal.replace(/\/+$/, '')
          : unsafeOriginal;
      assertRawZipEntrySafe(origToCheck);
    }
    const nameToCheck =
      entry.dir && entry.name.length > 1
        ? entry.name.replace(/\/+$/, '')
        : entry.name;
    assertRawZipEntrySafe(nameToCheck);
  }

  // Pass 2: Collect real file entries and detect manifest root prefix
  const fileEntries = allEntries.filter(
    (entry) => !entry.dir && !isIgnorableArchiveMetaPath(entry.name)
  );

  if (fileEntries.length === 0) {
    throw new PluginApiError(400, 'EMPTY_ARCHIVE', 'Plugin archive contains no files.');
  }
  if (fileEntries.length > MAX_EXTRACTED_FILES) {
    throw new PluginApiError(
      400,
      'TOO_MANY_FILES',
      `Plugin archive exceeds maximum file count (${MAX_EXTRACTED_FILES}).`
    );
  }

  const fileNameSet = new Set(fileEntries.map((e) => e.name));
  let stripPrefix = '';

  if (fileNameSet.has(PLUGIN_MANIFEST_FILENAME)) {
    stripPrefix = '';
  } else {
    const firstSegments = new Set(
      fileEntries.map((e) => {
        const slashIdx = e.name.indexOf('/');
        return slashIdx > 0 ? e.name.slice(0, slashIdx) : '';
      })
    );
    const singleRoot =
      firstSegments.size === 1 ? Array.from(firstSegments)[0] : '';

    if (singleRoot && fileNameSet.has(`${singleRoot}/${PLUGIN_MANIFEST_FILENAME}`)) {
      stripPrefix = `${singleRoot}/`;
    } else if (
      options?.allowDistSubdir &&
      singleRoot &&
      fileNameSet.has(`${singleRoot}/dist/${PLUGIN_MANIFEST_FILENAME}`)
    ) {
      stripPrefix = `${singleRoot}/dist/`;
    } else if (
      options?.allowDistSubdir &&
      fileNameSet.has(`dist/${PLUGIN_MANIFEST_FILENAME}`)
    ) {
      stripPrefix = 'dist/';
    } else {
      throw new PluginApiError(
        400,
        'MANIFEST_NOT_FOUND',
        `Plugin archive does not contain "${PLUGIN_MANIFEST_FILENAME}" at the package root.`
      );
    }
  }

  // Pass 3: Normalize paths, enforce size limits, prevent case-collision overwrites
  const files = new Map<string, Buffer>();
  const lowerCasePaths = new Set<string>();
  let totalBytes = 0;

  for (const entry of fileEntries) {
    if (stripPrefix && !entry.name.startsWith(stripPrefix)) {
      continue;
    }
    const rawRelative = stripPrefix ? entry.name.slice(stripPrefix.length) : entry.name;
    const normalized = normalizePluginRelativePath(rawRelative);
    if (!normalized) {
      throw new PluginApiError(
        400,
        'ZIP_SLIP_DETECTED',
        `Archive entry path failed normalization: "${entry.name}".`
      );
    }

    const lowerKey = normalized.toLowerCase();
    if (lowerCasePaths.has(lowerKey)) {
      throw new PluginApiError(
        400,
        'DUPLICATE_ENTRY',
        `Archive contains colliding file path: "${normalized}".`
      );
    }
    lowerCasePaths.add(lowerKey);

    const content = await entry.async('nodebuffer');
    if (content.length > MAX_EXTRACTED_FILE_BYTES) {
      throw new PluginApiError(
        413,
        'EXTRACTED_FILE_TOO_LARGE',
        `File "${normalized}" exceeds maximum uncompressed file size (${MAX_EXTRACTED_FILE_BYTES} bytes).`
      );
    }
    totalBytes += content.length;
    if (totalBytes > MAX_EXTRACTED_TOTAL_BYTES) {
      throw new PluginApiError(
        413,
        'EXTRACTED_SIZE_EXCEEDED',
        `Uncompressed archive size exceeds maximum limit (${MAX_EXTRACTED_TOTAL_BYTES} bytes).`
      );
    }
    files.set(normalized, content);
  }

  // Pass 4: Parse and strictly validate manifest + verify declared assets exist
  const manifestBuf = files.get(PLUGIN_MANIFEST_FILENAME);
  if (!manifestBuf) {
    throw new PluginApiError(
      400,
      'MANIFEST_NOT_FOUND',
      `Plugin archive is missing "${PLUGIN_MANIFEST_FILENAME}".`
    );
  }

  let parsedManifestRaw: unknown;
  try {
    parsedManifestRaw = JSON.parse(manifestBuf.toString('utf8'));
  } catch {
    throw new PluginApiError(
      400,
      'INVALID_MANIFEST_JSON',
      `"${PLUGIN_MANIFEST_FILENAME}" is not valid JSON.`
    );
  }

  const validation = validatePluginManifest(parsedManifestRaw);
  if (!validation.ok) {
    throw new PluginApiError(
      400,
      'INVALID_MANIFEST',
      `Invalid plugin manifest: ${validation.errors.join(' ')}`,
      { errors: validation.errors }
    );
  }

  const manifest = validation.manifest;

  if (options?.expectedPluginId && manifest.id !== options.expectedPluginId) {
    throw new PluginApiError(
      400,
      'PLUGIN_ID_MISMATCH',
      `Manifest id "${manifest.id}" does not match expected plugin id "${options.expectedPluginId}".`
    );
  }

  if (!files.has(manifest.entry)) {
    throw new PluginApiError(
      400,
      'MISSING_ENTRY_FILE',
      `Manifest entry file "${manifest.entry}" was not found in the archive.`
    );
  }

  for (const stylePath of manifest.styles ?? []) {
    if (!files.has(stylePath)) {
      throw new PluginApiError(
        400,
        'MISSING_STYLE_FILE',
        `Manifest stylesheet "${stylePath}" was not found in the archive.`
      );
    }
  }

  if (manifest.icon && (manifest.icon.includes('.') || manifest.icon.includes('/'))) {
    if (!files.has(manifest.icon)) {
      throw new PluginApiError(
        400,
        'MISSING_ICON_FILE',
        `Manifest icon asset "${manifest.icon}" was not found in the archive.`
      );
    }
  }

  return {
    manifest,
    sha256: actualSha256,
    files,
  };
}

function defaultStateFile(): PluginsStateFile {
  return {
    schemaVersion: 1,
    registries: [],
    plugins: {},
  };
}

function sanitizeConfigObject(
  incoming: unknown,
  schema: PluginSettingField[] | undefined,
  baseConfig: Record<string, unknown>,
  merge: boolean
): Record<string, unknown> {
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
    throw new PluginApiError(400, 'INVALID_CONFIG', 'Config payload must be a JSON object.');
  }

  const schemaMap = new Map<string, PluginSettingField>();
  for (const field of schema ?? []) {
    schemaMap.set(field.key, field);
  }

  const next: Record<string, unknown> = merge ? { ...baseConfig } : {};

  for (const [key, value] of Object.entries(incoming as Record<string, unknown>)) {
    if (!PLUGIN_SETTING_KEY_REGEX.test(key)) {
      throw new PluginApiError(400, 'INVALID_CONFIG_KEY', `Invalid config key "${key}".`);
    }
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      throw new PluginApiError(400, 'INVALID_CONFIG_KEY', `Disallowed config key "${key}".`);
    }
    if (value === undefined) {
      delete next[key];
      continue;
    }

    const field = schemaMap.get(key);
    if (field) {
      switch (field.type) {
        case 'boolean':
          if (typeof value !== 'boolean') {
            throw new PluginApiError(
              400,
              'INVALID_CONFIG_VALUE',
              `Setting "${key}" must be a boolean.`
            );
          }
          next[key] = value;
          break;
        case 'string':
          if (typeof value !== 'string') {
            throw new PluginApiError(
              400,
              'INVALID_CONFIG_VALUE',
              `Setting "${key}" must be a string.`
            );
          }
          if (field.maxLength !== undefined && value.length > field.maxLength) {
            throw new PluginApiError(
              400,
              'INVALID_CONFIG_VALUE',
              `Setting "${key}" exceeds maxLength of ${field.maxLength}.`
            );
          }
          next[key] = value;
          break;
        case 'number':
          if (typeof value !== 'number' || !Number.isFinite(value)) {
            throw new PluginApiError(
              400,
              'INVALID_CONFIG_VALUE',
              `Setting "${key}" must be a finite number.`
            );
          }
          if (field.min !== undefined && value < field.min) {
            throw new PluginApiError(
              400,
              'INVALID_CONFIG_VALUE',
              `Setting "${key}" must be >= ${field.min}.`
            );
          }
          if (field.max !== undefined && value > field.max) {
            throw new PluginApiError(
              400,
              'INVALID_CONFIG_VALUE',
              `Setting "${key}" must be <= ${field.max}.`
            );
          }
          next[key] = value;
          break;
        case 'select':
          if (
            typeof value !== 'string' ||
            !field.options.some((opt) => opt.value === value)
          ) {
            throw new PluginApiError(
              400,
              'INVALID_CONFIG_VALUE',
              `Setting "${key}" must be one of the allowed option values.`
            );
          }
          next[key] = value;
          break;
      }
    } else {
      next[key] = value;
    }
  }

  let serialized: string;
  try {
    serialized = JSON.stringify(next);
  } catch {
    throw new PluginApiError(400, 'INVALID_CONFIG', 'Config payload is not serializable JSON.');
  }
  if (Buffer.byteLength(serialized, 'utf8') > MAX_PLUGIN_CONFIG_BYTES) {
    throw new PluginApiError(
      413,
      'CONFIG_TOO_LARGE',
      `Plugin config exceeds maximum size (${MAX_PLUGIN_CONFIG_BYTES} bytes).`
    );
  }

  return next;
}

function buildEffectiveConfig(
  manifest: JotbrinkPluginManifest,
  storedConfig: Record<string, unknown>
): Record<string, unknown> {
  const effective: Record<string, unknown> = {};
  for (const field of manifest.settingsSchema ?? []) {
    if (field.default !== undefined) {
      effective[field.key] = field.default;
    }
  }
  for (const [k, v] of Object.entries(storedConfig)) {
    effective[k] = v;
  }
  return effective;
}

function makeRegistrySlugId(url: string, existingIds: Set<string>): string {
  const hash = crypto.createHash('sha256').update(url).digest('hex').slice(0, 8);
  let hostPart = 'custom';
  try {
    hostPart = new URL(url).hostname
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24) || 'custom';
  } catch {
    // fallback
  }
  let candidate = `${hostPart}-${hash}`;
  let suffix = 1;
  while (existingIds.has(candidate)) {
    candidate = `${hostPart}-${hash}-${suffix++}`;
  }
  return candidate;
}

async function readRequestBuffer(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new PluginApiError(
        413,
        'PAYLOAD_TOO_LARGE',
        `Request body exceeds maximum size (${maxBytes} bytes).`
      );
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

async function readJsonBody(req: IncomingMessage, maxBytes: number): Promise<Record<string, unknown>> {
  const buf = await readRequestBuffer(req, maxBytes);
  const text = buf.toString('utf8').trim();
  if (!text) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new PluginApiError(400, 'INVALID_JSON', 'Request body is not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new PluginApiError(400, 'INVALID_JSON', 'Request body must be a JSON object.');
  }
  return parsed as Record<string, unknown>;
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(payload));
}

function extractSemverFromTag(tag: string): string | null {
  const trimmed = tag.trim();
  const stripped = trimmed.startsWith('v') || trimmed.startsWith('V') ? trimmed.slice(1) : trimmed;
  // Also handle monorepo tags like `waterfall-v1.0.0`
  const embedded = stripped.match(/(?:^|[-_])v?((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?)$/);
  return embedded ? embedded[1] : null;
}

export function createPluginsHandler(options: PluginsHandlerOptions = {}) {
  const getPluginsDir = () => path.resolve(options.pluginsDir ?? resolvePluginsDir());
  const getStateFilePath = () => path.join(getPluginsDir(), PLUGINS_STATE_FILENAME);
  const officialRegistryUrl = options.officialRegistryUrl ?? OFFICIAL_PLUGIN_REGISTRY_URL;
  const catalogCacheTtlMs = options.catalogCacheTtlMs ?? DEFAULT_CATALOG_CACHE_TTL_MS;
  const nowFn = options.now ?? (() => Date.now());
  const fetchImpl: PluginFetchFn =
    options.fetchImpl ??
    ((input, init) => globalThis.fetch(input, init) as Promise<PluginFetchResponse>);
  const assertSafeUrlFn =
    options.assertSafeUrl ?? ((rawUrl: string) => assertSafePluginHttpsUrl(rawUrl));

  const catalogCache = new Map<string, CatalogCacheEntry>();

  async function readState(): Promise<PluginsStateFile> {
    const filePath = getStateFilePath();
    try {
      const raw = await fs.readFile(filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PluginsStateFile>;
      const registries = Array.isArray(parsed.registries)
        ? parsed.registries.filter(
            (r): r is CustomPluginRegistry =>
              Boolean(
                r &&
                  typeof r === 'object' &&
                  typeof r.id === 'string' &&
                  typeof r.url === 'string' &&
                  isValidHttpsUrl(r.url)
              )
          )
        : [];
      const plugins: Record<string, InstalledPluginStateRecord> = {};
      if (parsed.plugins && typeof parsed.plugins === 'object' && !Array.isArray(parsed.plugins)) {
        for (const [id, rec] of Object.entries(parsed.plugins)) {
          if (
            PLUGIN_ID_REGEX.test(id) &&
            rec &&
            typeof rec === 'object' &&
            typeof rec.enabled === 'boolean'
          ) {
            plugins[id] = {
              id,
              enabled: rec.enabled,
              sourceType:
                rec.sourceType === 'official' ||
                rec.sourceType === 'github' ||
                rec.sourceType === 'custom' ||
                rec.sourceType === 'local'
                  ? rec.sourceType
                  : 'local',
              ...(typeof rec.sourceRef === 'string' ? { sourceRef: rec.sourceRef } : {}),
              ...(typeof rec.repository === 'string' ? { repository: rec.repository } : {}),
              ...(typeof rec.gitRef === 'string' ? { gitRef: rec.gitRef } : {}),
              ...(typeof rec.sha256 === 'string' ? { sha256: rec.sha256 } : {}),
              installedAt:
                typeof rec.installedAt === 'string'
                  ? rec.installedAt
                  : new Date(nowFn()).toISOString(),
              updatedAt:
                typeof rec.updatedAt === 'string'
                  ? rec.updatedAt
                  : new Date(nowFn()).toISOString(),
              config:
                rec.config && typeof rec.config === 'object' && !Array.isArray(rec.config)
                  ? (rec.config as Record<string, unknown>)
                  : {},
            };
          }
        }
      }
      return {
        schemaVersion: 1,
        registries,
        plugins,
      };
    } catch {
      return defaultStateFile();
    }
  }

  async function writeState(state: PluginsStateFile): Promise<void> {
    const dir = getPluginsDir();
    await fs.mkdir(dir, { recursive: true });
    const filePath = getStateFilePath();
    const tmpPath = `${filePath}.${process.pid}.${nowFn()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    const serialized = `${JSON.stringify(state, null, 2)}\n`;
    await fs.writeFile(tmpPath, serialized, 'utf8');
    try {
      await fs.rename(tmpPath, filePath);
    } catch (err) {
      await fs.unlink(tmpPath).catch(() => {});
      throw err;
    }
  }

  async function safeFetch(
    initialUrl: string,
    opts: {
      accept?: string;
      timeoutMs: number;
    }
  ): Promise<PluginFetchResponse> {
    let currentUrl = initialUrl;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const validated = await assertSafeUrlFn(currentUrl);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), opts.timeoutMs);
      timer.unref?.();

      let response: PluginFetchResponse;
      try {
        response = await fetchImpl(validated.toString(), {
          method: 'GET',
          redirect: 'manual',
          headers: {
            'User-Agent': PLUGIN_USER_AGENT,
            ...(opts.accept ? { Accept: opts.accept } : {}),
          },
          signal: controller.signal,
        });
      } catch (err) {
        clearTimeout(timer);
        if (err instanceof PluginApiError) throw err;
        const msg = err instanceof Error ? err.message : 'Network request failed';
        throw new PluginApiError(502, 'FETCH_FAILED', `Failed to fetch remote resource: ${msg}`);
      } finally {
        clearTimeout(timer);
      }

      if (
        response.status === 301 ||
        response.status === 302 ||
        response.status === 303 ||
        response.status === 307 ||
        response.status === 308
      ) {
        const location = response.headers.get('location');
        if (!location) {
          throw new PluginApiError(502, 'INVALID_REDIRECT', 'Remote server sent redirect without Location header.');
        }
        if (hop === MAX_REDIRECTS) {
          throw new PluginApiError(502, 'TOO_MANY_REDIRECTS', 'Too many HTTP redirects while fetching plugin resource.');
        }
        try {
          currentUrl = new URL(location, validated).toString();
        } catch {
          throw new PluginApiError(502, 'INVALID_REDIRECT', 'Remote server sent an invalid redirect URL.');
        }
        continue;
      }

      return response;
    }

    throw new PluginApiError(502, 'TOO_MANY_REDIRECTS', 'Too many HTTP redirects.');
  }

  async function safeFetchJson(rawUrl: string, accept = 'application/json'): Promise<{ status: number; ok: boolean; data: unknown }> {
    const response = await safeFetch(rawUrl, {
      accept,
      timeoutMs: REMOTE_JSON_TIMEOUT_MS,
    });

    if (!response.ok) {
      return { status: response.status, ok: false, data: null };
    }

    let text: string;
    if (typeof response.text === 'function') {
      text = await response.text();
    } else if (typeof response.json === 'function') {
      const data = await response.json();
      text = JSON.stringify(data);
    } else {
      throw new PluginApiError(502, 'FETCH_FAILED', 'Fetch response cannot be read as JSON.');
    }

    if (Buffer.byteLength(text, 'utf8') > MAX_REMOTE_JSON_BYTES) {
      throw new PluginApiError(
        502,
        'REMOTE_JSON_TOO_LARGE',
        `Remote JSON response exceeds limit (${MAX_REMOTE_JSON_BYTES} bytes).`
      );
    }

    try {
      return { status: response.status, ok: true, data: JSON.parse(text) };
    } catch {
      throw new PluginApiError(502, 'INVALID_REMOTE_JSON', 'Remote endpoint returned invalid JSON.');
    }
  }

  async function safeFetchBuffer(rawUrl: string, maxBytes: number): Promise<Buffer> {
    const response = await safeFetch(rawUrl, {
      accept: 'application/octet-stream, application/zip, */*',
      timeoutMs: REMOTE_ARCHIVE_TIMEOUT_MS,
    });

    if (!response.ok) {
      throw new PluginApiError(
        502,
        'DOWNLOAD_FAILED',
        `Failed to download plugin package (HTTP ${response.status}).`
      );
    }

    const contentLengthHeader = response.headers.get('content-length');
    if (contentLengthHeader) {
      const declaredLen = Number(contentLengthHeader);
      if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
        throw new PluginApiError(
          413,
          'ARCHIVE_TOO_LARGE',
          `Remote plugin package exceeds maximum size (${maxBytes} bytes).`
        );
      }
    }

    if (typeof response.arrayBuffer !== 'function') {
      throw new PluginApiError(502, 'DOWNLOAD_FAILED', 'Fetch response does not support binary reading.');
    }

    const arrayBuf = await response.arrayBuffer();
    const buf = Buffer.from(arrayBuf);
    if (buf.length > maxBytes) {
      throw new PluginApiError(
        413,
        'ARCHIVE_TOO_LARGE',
        `Downloaded plugin package exceeds maximum size (${maxBytes} bytes).`
      );
    }
    return buf;
  }

  async function readInstalledManifestOnDisk(pluginId: string): Promise<JotbrinkPluginManifest | null> {
    if (!PLUGIN_ID_REGEX.test(pluginId)) return null;
    const pluginDir = path.join(getPluginsDir(), pluginId);
    const manifestPath = path.join(pluginDir, PLUGIN_MANIFEST_FILENAME);
    try {
      const raw = await fs.readFile(manifestPath, 'utf8');
      const parsed = JSON.parse(raw);
      const res = validatePluginManifest(parsed);
      if (!res.ok || res.manifest.id !== pluginId) return null;
      return res.manifest;
    } catch {
      return null;
    }
  }

  function findCachedLatestVersion(pluginId: string): string | null {
    let best: string | null = null;
    for (const entry of catalogCache.values()) {
      const found = entry.index.plugins.find((p) => p.id === pluginId);
      if (found) {
        if (!best || compareSemver(found.latestVersion, best) > 0) {
          best = found.latestVersion;
        }
      }
    }
    return best;
  }

  function buildInstalledPluginInfo(
    manifest: JotbrinkPluginManifest,
    stateRec: InstalledPluginStateRecord | undefined,
    latestVersionOverride?: string | null
  ): InstalledPluginInfo {
    const id = manifest.id;
    const nowIso = new Date(nowFn()).toISOString();
    const versionParam = encodeURIComponent(manifest.version);
    const assetsBaseUrl = `/api/plugins/assets/${id}`;
    const latestVersion =
      latestVersionOverride !== undefined ? latestVersionOverride : findCachedLatestVersion(id);
    const updateAvailable =
      latestVersion !== null && compareSemver(latestVersion, manifest.version) > 0;

    return {
      id,
      manifest,
      enabled: stateRec ? stateRec.enabled : false,
      sourceType: stateRec?.sourceType ?? 'local',
      ...(stateRec?.sourceRef ? { sourceRef: stateRec.sourceRef } : {}),
      ...(stateRec?.repository
        ? { repository: stateRec.repository }
        : manifest.repository
          ? { repository: manifest.repository }
          : {}),
      ...(stateRec?.gitRef ? { gitRef: stateRec.gitRef } : {}),
      ...(stateRec?.sha256 ? { sha256: stateRec.sha256 } : {}),
      installedAt: stateRec?.installedAt ?? nowIso,
      updatedAt: stateRec?.updatedAt ?? nowIso,
      config: buildEffectiveConfig(manifest, stateRec?.config ?? {}),
      assetsBaseUrl,
      entryUrl: `${assetsBaseUrl}/${manifest.entry}?v=${versionParam}`,
      styleUrls: (manifest.styles ?? []).map((s) => `${assetsBaseUrl}/${s}?v=${versionParam}`),
      updateAvailable,
      latestVersion,
    };
  }

  async function listInstalledPlugins(
    state: PluginsStateFile,
    opts?: { checkGithubUpdates?: boolean }
  ): Promise<InstalledPluginInfo[]> {
    const dir = getPluginsDir();
    let entries: string[] = [];
    try {
      const dirents = await fs.readdir(dir, { withFileTypes: true });
      entries = dirents
        .filter((d) => d.isDirectory() && !d.name.startsWith('.') && PLUGIN_ID_REGEX.test(d.name))
        .map((d) => d.name)
        .sort();
    } catch {
      return [];
    }

    const result: InstalledPluginInfo[] = [];
    for (const pluginId of entries) {
      const manifest = await readInstalledManifestOnDisk(pluginId);
      if (!manifest) continue;
      const rec = state.plugins[pluginId];
      let latestVersion = findCachedLatestVersion(pluginId);

      if (opts?.checkGithubUpdates && !latestVersion && rec?.sourceType === 'github' && rec.repository) {
        const parsedSpec = parseGitHubRepoSpec(rec.repository);
        if (parsedSpec.ok) {
          try {
            const releaseRes = await safeFetchJson(
              `https://api.github.com/repos/${parsedSpec.spec.owner}/${parsedSpec.spec.repo}/releases/latest`,
              'application/vnd.github+json'
            );
            if (releaseRes.ok && releaseRes.data && typeof releaseRes.data === 'object') {
              const tag = (releaseRes.data as GitHubReleasePayload).tag_name;
              if (typeof tag === 'string') {
                const ver = extractSemverFromTag(tag);
                if (ver) latestVersion = ver;
              }
            }
          } catch {
            // Non-fatal: keep latestVersion as null when offline / rate-limited
          }
        }
      }

      result.push(buildInstalledPluginInfo(manifest, rec, latestVersion));
    }
    return result;
  }

  async function fetchRegistryByUrl(
    registryUrl: string,
    forceRefresh: boolean
  ): Promise<{
    index: PluginRegistryIndex | null;
    cached: boolean;
    staleFallback: boolean;
    error?: string;
  }> {
    const now = nowFn();
    const cachedEntry = catalogCache.get(registryUrl);
    if (!forceRefresh && cachedEntry && now - cachedEntry.fetchedAt < catalogCacheTtlMs) {
      return {
        index: cachedEntry.index,
        cached: true,
        staleFallback: false,
      };
    }

    try {
      const res = await safeFetchJson(registryUrl, 'application/json');
      if (!res.ok) {
        throw new PluginApiError(
          502,
          'REGISTRY_FETCH_FAILED',
          `Registry returned HTTP ${res.status}.`
        );
      }
      const validation = validatePluginRegistryIndex(res.data);
      if (!validation.ok) {
        throw new PluginApiError(
          502,
          'INVALID_REGISTRY_SCHEMA',
          `Invalid registry index: ${validation.errors.slice(0, 3).join(' ')}`
        );
      }
      catalogCache.set(registryUrl, {
        fetchedAt: now,
        index: validation.index,
      });
      return {
        index: validation.index,
        cached: false,
        staleFallback: false,
      };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Failed to fetch registry';
      if (cachedEntry) {
        return {
          index: cachedEntry.index,
          cached: true,
          staleFallback: true,
          error: errMsg,
        };
      }
      return {
        index: null,
        cached: false,
        staleFallback: false,
        error: errMsg,
      };
    }
  }

  async function buildCatalogResponse(forceRefresh: boolean) {
    const state = await readState();
    const installedList = await listInstalledPlugins(state);
    const installedMap = new Map(installedList.map((p) => [p.id, p]));

    const targets: Array<{ url: string; fallbackName: string; isOfficial: boolean }> = [
      {
        url: officialRegistryUrl,
        fallbackName: 'Jotbrink Official Plugin Registry',
        isOfficial: true,
      },
      ...state.registries.map((r) => ({
        url: r.url,
        fallbackName: r.name || r.id,
        isOfficial: false,
      })),
    ];

    const sources: CatalogSourceStatus[] = [];
    const mergedPlugins: CatalogPluginEntry[] = [];
    const seenKeys = new Set<string>();
    let allCached = true;

    for (const target of targets) {
      const fetched = await fetchRegistryByUrl(target.url, forceRefresh);
      if (!fetched.cached) allCached = false;

      if (fetched.index) {
        sources.push({
          url: target.url,
          name: fetched.index.name || target.fallbackName,
          isOfficial: target.isOfficial,
          ok: !fetched.staleFallback,
          cached: fetched.cached,
          ...(fetched.staleFallback ? { staleFallback: true } : {}),
          pluginCount: fetched.index.plugins.length,
          updatedAt: fetched.index.updatedAt,
          ...(fetched.error ? { error: fetched.error } : {}),
        });

        for (const entry of fetched.index.plugins) {
          const dedupKey = `${target.url}::${entry.id}`;
          if (seenKeys.has(dedupKey)) continue;
          seenKeys.add(dedupKey);

          const inst = installedMap.get(entry.id);
          const installedVersion = inst ? inst.manifest.version : null;
          const updateAvailable =
            installedVersion !== null &&
            compareSemver(entry.latestVersion, installedVersion) > 0;

          mergedPlugins.push({
            ...entry,
            registryUrl: target.url,
            registryName: fetched.index.name || target.fallbackName,
            isOfficial: target.isOfficial,
            installed: Boolean(inst),
            installedVersion,
            updateAvailable,
          });
        }
      } else {
        sources.push({
          url: target.url,
          name: target.fallbackName,
          isOfficial: target.isOfficial,
          ok: false,
          cached: false,
          pluginCount: 0,
          error: fetched.error ?? 'Unknown registry error',
        });
      }
    }

    return {
      ok: true,
      fetchedAt: nowFn(),
      cached: allCached,
      sources,
      plugins: mergedPlugins,
    };
  }

  async function commitExtractedPluginToDisk(
    pkg: ExtractedPluginPackage,
    meta: {
      sourceType: PluginInstallSourceType;
      sourceRef?: string;
      repository?: string;
      gitRef?: string;
      enable?: boolean;
    }
  ): Promise<{ plugin: InstalledPluginInfo; upgraded: boolean }> {
    const pluginsDir = getPluginsDir();
    await fs.mkdir(pluginsDir, { recursive: true });

    const pluginId = pkg.manifest.id;
    const targetDir = path.resolve(pluginsDir, pluginId);
    if (!targetDir.startsWith(pluginsDir + path.sep)) {
      throw new PluginApiError(400, 'INVALID_PLUGIN_ID', 'Target plugin directory escapes plugins root.');
    }

    const rand = crypto.randomBytes(4).toString('hex');
    const stagingDir = path.join(pluginsDir, `.staging-${pluginId}-${rand}`);
    const backupDir = path.join(pluginsDir, `.backup-${pluginId}-${rand}`);

    await fs.mkdir(stagingDir, { recursive: true });
    let hadExisting = false;

    try {
      // Write all validated files into stagingDir with defense-in-depth containment check
      for (const [relPath, content] of pkg.files.entries()) {
        const destFile = path.resolve(stagingDir, relPath);
        if (!destFile.startsWith(stagingDir + path.sep)) {
          throw new PluginApiError(
            400,
            'ZIP_SLIP_DETECTED',
            `Resolved path escapes staging directory: "${relPath}".`
          );
        }
        await fs.mkdir(path.dirname(destFile), { recursive: true });
        await fs.writeFile(destFile, content);
      }

      try {
        await fs.access(targetDir);
        hadExisting = true;
      } catch {
        hadExisting = false;
      }

      if (hadExisting) {
        await fs.rename(targetDir, backupDir);
      }

      try {
        await fs.rename(stagingDir, targetDir);
      } catch (swapErr) {
        if (hadExisting) {
          await fs.rename(backupDir, targetDir).catch(() => {});
        }
        throw swapErr;
      }

      if (hadExisting) {
        await fs.rm(backupDir, { recursive: true, force: true }).catch(() => {});
      }
    } catch (err) {
      await fs.rm(stagingDir, { recursive: true, force: true }).catch(() => {});
      throw err;
    }

    const state = await readState();
    const prev = state.plugins[pluginId];
    const nowIso = new Date(nowFn()).toISOString();

    const nextRecord: InstalledPluginStateRecord = {
      id: pluginId,
      enabled:
        meta.enable !== undefined
          ? meta.enable
          : prev
            ? prev.enabled
            : true,
      sourceType: meta.sourceType,
      ...(meta.sourceRef ? { sourceRef: meta.sourceRef } : {}),
      ...(meta.repository
        ? { repository: meta.repository }
        : pkg.manifest.repository
          ? { repository: pkg.manifest.repository }
          : {}),
      ...(meta.gitRef ? { gitRef: meta.gitRef } : {}),
      sha256: pkg.sha256,
      installedAt: prev?.installedAt ?? nowIso,
      updatedAt: nowIso,
      config: prev?.config ?? {},
    };

    state.plugins[pluginId] = nextRecord;
    await writeState(state);

    return {
      plugin: buildInstalledPluginInfo(pkg.manifest, nextRecord),
      upgraded: hadExisting,
    };
  }

  async function installFromRegistry(body: Record<string, unknown>) {
    const pluginId = typeof body.pluginId === 'string' ? body.pluginId.trim() : '';
    const registryUrlArg = typeof body.registryUrl === 'string' ? body.registryUrl.trim() : '';
    const enable = typeof body.enable === 'boolean' ? body.enable : undefined;

    let downloadUrl = typeof body.downloadUrl === 'string' ? body.downloadUrl.trim() : '';
    let expectedSha256 = typeof body.sha256 === 'string' ? body.sha256.trim() : '';
    let expectedPluginId = pluginId || undefined;
    let sourceType: PluginInstallSourceType = 'official';
    let sourceRef = registryUrlArg || officialRegistryUrl;
    let repository = typeof body.repository === 'string' ? body.repository.trim() : undefined;

    // Look up entry from catalog when pluginId is provided without explicit downloadUrl/sha256
    if (pluginId && (!downloadUrl || !expectedSha256)) {
      if (!PLUGIN_ID_REGEX.test(pluginId)) {
        throw new PluginApiError(400, 'INVALID_PLUGIN_ID', `Invalid pluginId "${pluginId}".`);
      }
      const catalog = await buildCatalogResponse(false);
      const entry = catalog.plugins.find(
        (p) => p.id === pluginId && (!registryUrlArg || p.registryUrl === registryUrlArg)
      );
      if (!entry) {
        throw new PluginApiError(
          404,
          'PLUGIN_NOT_IN_CATALOG',
          `Plugin "${pluginId}" was not found in any configured registry.`
        );
      }
      downloadUrl = entry.downloadUrl;
      expectedSha256 = entry.sha256;
      sourceType = entry.isOfficial ? 'official' : 'custom';
      sourceRef = entry.registryUrl;
      repository = entry.repository;
    } else if (registryUrlArg && registryUrlArg !== officialRegistryUrl) {
      sourceType = 'custom';
    }

    if (!downloadUrl || !isValidHttpsUrl(downloadUrl)) {
      throw new PluginApiError(
        400,
        'INVALID_DOWNLOAD_URL',
        'A valid https:// downloadUrl is required for registry installation.'
      );
    }
    if (!expectedSha256 || !SHA256_HEX_REGEX.test(expectedSha256)) {
      throw new PluginApiError(
        400,
        'SHA256_REQUIRED',
        'A valid 64-character SHA-256 digest is required for registry installation.'
      );
    }

    const zipBuffer = await safeFetchBuffer(downloadUrl, MAX_PLUGIN_ARCHIVE_BYTES);
    const extracted = await extractAndValidatePluginArchive(zipBuffer, {
      expectedSha256,
      expectedPluginId,
      allowDistSubdir: false,
    });

    return commitExtractedPluginToDisk(extracted, {
      sourceType,
      sourceRef,
      repository,
      enable,
    });
  }

  async function installFromGitHub(body: Record<string, unknown>) {
    const repoInput =
      typeof body.repo === 'string'
        ? body.repo
        : typeof body.repository === 'string'
          ? body.repository
          : '';
    const enable = typeof body.enable === 'boolean' ? body.enable : undefined;

    const specRes = parseGitHubRepoSpec(repoInput);
    if (!specRes.ok) {
      throw new PluginApiError(400, 'INVALID_GITHUB_SPEC', specRes.error);
    }
    const spec = specRes.spec;

    let archiveBuffer: Buffer | null = null;
    let allowDistSubdir = false;

    // Step 1: Query GitHub Releases API (prefer compiled .jbplugin or .zip release asset)
    const releaseApiUrl = spec.ref
      ? `https://api.github.com/repos/${spec.owner}/${spec.repo}/releases/tags/${encodeURIComponent(spec.ref)}`
      : `https://api.github.com/repos/${spec.owner}/${spec.repo}/releases/latest`;

    const releaseRes = await safeFetchJson(releaseApiUrl, 'application/vnd.github+json');
    if (releaseRes.ok && releaseRes.data && typeof releaseRes.data === 'object') {
      const releasePayload = releaseRes.data as GitHubReleasePayload;
      const assets = Array.isArray(releasePayload.assets)
        ? (releasePayload.assets as GitHubReleaseAsset[])
        : [];

      const pickAsset =
        assets.find(
          (a) =>
            typeof a?.name === 'string' &&
            a.name.toLowerCase().endsWith('.jbplugin') &&
            typeof a.browser_download_url === 'string'
        ) ??
        assets.find(
          (a) =>
            typeof a?.name === 'string' &&
            a.name.toLowerCase().endsWith('.zip') &&
            typeof a.browser_download_url === 'string'
        );

      if (pickAsset && typeof pickAsset.browser_download_url === 'string') {
        archiveBuffer = await safeFetchBuffer(
          pickAsset.browser_download_url,
          MAX_PLUGIN_ARCHIVE_BYTES
        );
        allowDistSubdir = false;
      }
    }

    // Step 2: Fallback to repository zipball archive (supports built artifacts at repo root or dist/)
    if (!archiveBuffer) {
      const zipballUrl = spec.ref
        ? `https://api.github.com/repos/${spec.owner}/${spec.repo}/zipball/${encodeURIComponent(spec.ref)}`
        : `https://api.github.com/repos/${spec.owner}/${spec.repo}/zipball`;
      archiveBuffer = await safeFetchBuffer(zipballUrl, MAX_PLUGIN_ARCHIVE_BYTES);
      allowDistSubdir = true;
    }

    const extracted = await extractAndValidatePluginArchive(archiveBuffer, {
      allowDistSubdir,
    });

    return commitExtractedPluginToDisk(extracted, {
      sourceType: 'github',
      sourceRef: spec.ref ? `${spec.canonical}@${spec.ref}` : spec.canonical,
      repository: spec.canonical,
      gitRef: spec.ref,
      enable,
    });
  }

  async function installFromZipBuffer(
    zipBuffer: Buffer,
    opts: {
      filename?: string;
      expectedSha256?: string;
      enable?: boolean;
    }
  ) {
    const cleanFilename = opts.filename
      ? path.basename(opts.filename).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120)
      : 'local-upload.jbplugin';

    const extracted = await extractAndValidatePluginArchive(zipBuffer, {
      expectedSha256: opts.expectedSha256,
      allowDistSubdir: false,
    });

    return commitExtractedPluginToDisk(extracted, {
      sourceType: 'local',
      sourceRef: cleanFilename,
      enable: opts.enable,
    });
  }

  async function handleAssetRequest(
    req: IncomingMessage,
    res: ServerResponse,
    pathname: string
  ): Promise<boolean> {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: 'Only GET/HEAD allowed for plugin assets.' });
      return true;
    }

    const prefix = '/api/plugins/assets/';
    const remainder = pathname.slice(prefix.length);
    const slashIdx = remainder.indexOf('/');
    if (slashIdx <= 0) {
      sendJson(res, 400, { ok: false, code: 'INVALID_ASSET_PATH', error: 'Missing pluginId or asset path.' });
      return true;
    }

    const rawPluginId = remainder.slice(0, slashIdx);
    const rawRelEncoded = remainder.slice(slashIdx + 1);

    if (!PLUGIN_ID_REGEX.test(rawPluginId)) {
      sendJson(res, 400, { ok: false, code: 'INVALID_PLUGIN_ID', error: 'Invalid plugin ID.' });
      return true;
    }

    // Reject encoded traversal before decoding
    if (ENCODED_TRAVERSAL_REGEX.test(rawRelEncoded)) {
      sendJson(res, 400, { ok: false, code: 'INVALID_ASSET_PATH', error: 'Unsafe asset path rejected.' });
      return true;
    }

    let decodedRel: string;
    try {
      decodedRel = decodeURIComponent(rawRelEncoded);
    } catch {
      sendJson(res, 400, { ok: false, code: 'INVALID_ASSET_PATH', error: 'Malformed URL encoding in asset path.' });
      return true;
    }

    const normalizedRel = normalizePluginRelativePath(decodedRel);
    if (!normalizedRel) {
      sendJson(res, 400, { ok: false, code: 'INVALID_ASSET_PATH', error: 'Unsafe asset path rejected.' });
      return true;
    }

    const pluginsRoot = getPluginsDir();
    const pluginRoot = path.resolve(pluginsRoot, rawPluginId);
    if (!pluginRoot.startsWith(pluginsRoot + path.sep)) {
      sendJson(res, 403, { ok: false, code: 'FORBIDDEN', error: 'Plugin directory escape rejected.' });
      return true;
    }

    const candidate = path.resolve(pluginRoot, normalizedRel);
    if (!candidate.startsWith(pluginRoot + path.sep)) {
      sendJson(res, 403, { ok: false, code: 'FORBIDDEN', error: 'Asset path escape rejected.' });
      return true;
    }

    const ext = path.extname(normalizedRel).toLowerCase();
    const requiresEnabled = ext === '.mjs' || ext === '.js' || ext === '.css';
    if (requiresEnabled) {
      // Check every request, including HEAD and previously issued versioned URLs.
      // A leftover file or state record alone is not an installed, enabled plugin.
      const state = await readState();
      if (state.plugins[rawPluginId]?.enabled !== true || !(await readInstalledManifestOnDisk(rawPluginId))) {
        sendJson(res, 403, { ok: false, code: 'PLUGIN_DISABLED', error: 'Plugin is not enabled.' });
        return true;
      }
    }

    let realPluginRoot: string;
    let realCandidate: string;
    try {
      const realPluginsRoot = await fs.realpath(pluginsRoot);
      realPluginRoot = await fs.realpath(pluginRoot);
      if (path.relative(path.join(realPluginsRoot, rawPluginId), realPluginRoot) !== '') {
        sendJson(res, 403, { ok: false, code: 'FORBIDDEN', error: 'Plugin directory alias rejected.' });
        return true;
      }
      realCandidate = await fs.realpath(candidate);
    } catch {
      sendJson(res, 404, { ok: false, code: 'ASSET_NOT_FOUND', error: 'Plugin asset not found.' });
      return true;
    }

    if (!realCandidate.startsWith(realPluginRoot + path.sep)) {
      sendJson(res, 403, { ok: false, code: 'FORBIDDEN', error: 'Symlink escape rejected.' });
      return true;
    }

    let stat;
    try {
      stat = await fs.stat(realCandidate);
    } catch {
      sendJson(res, 404, { ok: false, code: 'ASSET_NOT_FOUND', error: 'Plugin asset not found.' });
      return true;
    }

    if (!stat.isFile()) {
      sendJson(res, 404, { ok: false, code: 'ASSET_NOT_FOUND', error: 'Plugin asset is not a file.' });
      return true;
    }

    // Never serve a different file type under the policy for the requested one.
    if (path.extname(realCandidate).toLowerCase() !== ext) {
      sendJson(res, 403, { ok: false, code: 'FORBIDDEN', error: 'Asset type mismatch.' });
      return true;
    }
    const mime = ASSET_MIME_TYPES[ext];
    if (!mime) {
      sendJson(res, 403, {
        ok: false,
        code: 'UNSUPPORTED_ASSET_TYPE',
        error: `Asset file extension "${ext || '(none)'}" is not allowed.`,
      });
      return true;
    }

    const content = req.method === 'HEAD' ? undefined : await fs.readFile(realCandidate);
    res.statusCode = 200;
    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Length', String(content?.length ?? stat.size));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', requiresEnabled ? 'no-store' : 'no-cache');
    if (!requiresEnabled) res.setHeader('Content-Security-Policy', PLUGIN_ASSET_CSP);
    res.end(content);
    return true;
  }

  return async function handlePluginsHttp(
    req: IncomingMessage,
    res: ServerResponse
  ): Promise<boolean> {
    const rawUrl = req.url ?? '/';
    const parsedUrl = new URL(rawUrl, 'http://localhost');
    const pathname = parsedUrl.pathname;

    if (!pathname.startsWith('/api/plugins')) {
      return false;
    }

    try {
      // Static plugin assets: GET /api/plugins/assets/:pluginId/*
      if (pathname.startsWith('/api/plugins/assets/')) {
        return await handleAssetRequest(req, res, pathname);
      }

      // GET /api/plugins/installed
      if (pathname === '/api/plugins/installed' && req.method === 'GET') {
        const checkUpdates = parsedUrl.searchParams.get('checkUpdates') === '1';
        if (checkUpdates) {
          await buildCatalogResponse(true).catch(() => {});
        }
        const state = await readState();
        const plugins = await listInstalledPlugins(state, { checkGithubUpdates: checkUpdates });
        sendJson(res, 200, {
          ok: true,
          plugins,
          registries: state.registries,
          officialRegistryUrl,
        });
        return true;
      }

      // GET /api/plugins/catalog
      if (pathname === '/api/plugins/catalog' && req.method === 'GET') {
        const forceRefresh = parsedUrl.searchParams.get('refresh') === '1';
        const catalog = await buildCatalogResponse(forceRefresh);
        sendJson(res, 200, catalog);
        return true;
      }

      // GET /api/plugins/registries
      if (pathname === '/api/plugins/registries' && req.method === 'GET') {
        const state = await readState();
        sendJson(res, 200, {
          ok: true,
          officialRegistryUrl,
          registries: state.registries,
        });
        return true;
      }

      // All state-mutating endpoints require loopback + same-origin
      if (
        pathname === '/api/plugins/install' ||
        pathname === '/api/plugins/toggle' ||
        pathname === '/api/plugins/config' ||
        pathname === '/api/plugins/uninstall' ||
        pathname === '/api/plugins/registries'
      ) {
        if (req.method !== 'POST') {
          sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: 'Expected POST method.' });
          return true;
        }
        if (!allowHostWrite(req, res)) {
          return true;
        }
      }

      // POST /api/plugins/install
      if (pathname === '/api/plugins/install' && req.method === 'POST') {
        const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
        const querySource = parsedUrl.searchParams.get('source');

        if (
          querySource === 'zip' &&
          (contentType.includes('application/zip') ||
            contentType.includes('application/octet-stream'))
        ) {
          const zipBuffer = await readRequestBuffer(req, MAX_PLUGIN_ARCHIVE_BYTES);
          const filename = parsedUrl.searchParams.get('filename') ?? undefined;
          const expectedSha256 = parsedUrl.searchParams.get('sha256') ?? undefined;
          const enableParam = parsedUrl.searchParams.get('enable');
          const enable =
            enableParam === 'false' ? false : enableParam === 'true' ? true : undefined;
          const installed = await installFromZipBuffer(zipBuffer, {
            filename,
            expectedSha256,
            enable,
          });
          sendJson(res, 200, { ok: true, ...installed });
          return true;
        }

        const body = await readJsonBody(req, MAX_PLUGIN_JSON_BODY_BYTES);
        const source = typeof body.source === 'string' ? body.source.trim().toLowerCase() : '';

        if (source === 'registry') {
          const installed = await installFromRegistry(body);
          sendJson(res, 200, { ok: true, ...installed });
          return true;
        }

        if (source === 'github') {
          const installed = await installFromGitHub(body);
          sendJson(res, 200, { ok: true, ...installed });
          return true;
        }

        if (source === 'zip') {
          const rawB64 =
            typeof body.dataBase64 === 'string'
              ? body.dataBase64.trim()
              : typeof body.zipBase64 === 'string'
                ? body.zipBase64.trim()
                : '';
          if (!rawB64) {
            throw new PluginApiError(
              400,
              'MISSING_ZIP_DATA',
              'Base64 archive payload ("dataBase64") is required for zip install.'
            );
          }
          // Strip optional data URL prefix if sent from FileReader
          const cleanB64 = rawB64.includes(',') && rawB64.startsWith('data:')
            ? rawB64.slice(rawB64.indexOf(',') + 1)
            : rawB64;
          const zipBuffer = Buffer.from(cleanB64, 'base64');
          const filename = typeof body.filename === 'string' ? body.filename : undefined;
          const expectedSha256 =
            typeof body.sha256 === 'string' && body.sha256.trim()
              ? body.sha256.trim()
              : undefined;
          const enable = typeof body.enable === 'boolean' ? body.enable : undefined;
          const installed = await installFromZipBuffer(zipBuffer, {
            filename,
            expectedSha256,
            enable,
          });
          sendJson(res, 200, { ok: true, ...installed });
          return true;
        }

        throw new PluginApiError(
          400,
          'UNSUPPORTED_INSTALL_SOURCE',
          'Field "source" must be one of "registry", "github", or "zip".'
        );
      }

      // POST /api/plugins/toggle
      if (pathname === '/api/plugins/toggle' && req.method === 'POST') {
        const body = await readJsonBody(req, 64 * 1024);
        const pluginId = String(body.pluginId ?? body.id ?? '').trim();
        if (!PLUGIN_ID_REGEX.test(pluginId)) {
          throw new PluginApiError(400, 'INVALID_PLUGIN_ID', `Invalid pluginId "${pluginId}".`);
        }
        if (typeof body.enabled !== 'boolean') {
          throw new PluginApiError(400, 'INVALID_ENABLED', 'Field "enabled" must be a boolean.');
        }

        const manifest = await readInstalledManifestOnDisk(pluginId);
        if (!manifest) {
          throw new PluginApiError(404, 'PLUGIN_NOT_FOUND', `Plugin "${pluginId}" is not installed.`);
        }

        const state = await readState();
        const nowIso = new Date(nowFn()).toISOString();
        const prev = state.plugins[pluginId];
        const nextRec: InstalledPluginStateRecord = prev
          ? { ...prev, enabled: body.enabled, updatedAt: nowIso }
          : {
              id: pluginId,
              enabled: body.enabled,
              sourceType: 'local',
              installedAt: nowIso,
              updatedAt: nowIso,
              config: {},
            };
        state.plugins[pluginId] = nextRec;
        await writeState(state);

        sendJson(res, 200, {
          ok: true,
          plugin: buildInstalledPluginInfo(manifest, nextRec),
        });
        return true;
      }

      // POST /api/plugins/config
      if (pathname === '/api/plugins/config' && req.method === 'POST') {
        const body = await readJsonBody(req, MAX_PLUGIN_CONFIG_BYTES * 2);
        const pluginId = String(body.pluginId ?? body.id ?? '').trim();
        if (!PLUGIN_ID_REGEX.test(pluginId)) {
          throw new PluginApiError(400, 'INVALID_PLUGIN_ID', `Invalid pluginId "${pluginId}".`);
        }

        const manifest = await readInstalledManifestOnDisk(pluginId);
        if (!manifest) {
          throw new PluginApiError(404, 'PLUGIN_NOT_FOUND', `Plugin "${pluginId}" is not installed.`);
        }

        const state = await readState();
        const nowIso = new Date(nowFn()).toISOString();
        const prev = state.plugins[pluginId];
        const merge = body.merge !== false;
        const sanitizedConfig = sanitizeConfigObject(
          body.config,
          manifest.settingsSchema,
          prev?.config ?? {},
          merge
        );

        const nextRec: InstalledPluginStateRecord = prev
          ? { ...prev, config: sanitizedConfig, updatedAt: nowIso }
          : {
              id: pluginId,
              enabled: false,
              sourceType: 'local',
              installedAt: nowIso,
              updatedAt: nowIso,
              config: sanitizedConfig,
            };
        state.plugins[pluginId] = nextRec;
        await writeState(state);

        const pluginInfo = buildInstalledPluginInfo(manifest, nextRec);
        sendJson(res, 200, {
          ok: true,
          plugin: pluginInfo,
          config: pluginInfo.config,
        });
        return true;
      }

      // POST /api/plugins/uninstall
      if (pathname === '/api/plugins/uninstall' && req.method === 'POST') {
        const body = await readJsonBody(req, 64 * 1024);
        const pluginId = String(body.pluginId ?? body.id ?? '').trim();
        if (!PLUGIN_ID_REGEX.test(pluginId)) {
          throw new PluginApiError(400, 'INVALID_PLUGIN_ID', `Invalid pluginId "${pluginId}".`);
        }

        const pluginsDir = getPluginsDir();
        const targetDir = path.resolve(pluginsDir, pluginId);
        if (!targetDir.startsWith(pluginsDir + path.sep)) {
          throw new PluginApiError(403, 'FORBIDDEN', 'Plugin path escapes plugins directory.');
        }

        const state = await readState();
        let existedOnDisk = false;
        try {
          await fs.access(targetDir);
          existedOnDisk = true;
        } catch {
          existedOnDisk = false;
        }

        if (!existedOnDisk && !state.plugins[pluginId]) {
          throw new PluginApiError(404, 'PLUGIN_NOT_FOUND', `Plugin "${pluginId}" is not installed.`);
        }

        if (existedOnDisk) {
          await fs.rm(targetDir, { recursive: true, force: true });
        }
        if (state.plugins[pluginId]) {
          delete state.plugins[pluginId];
          await writeState(state);
        }

        sendJson(res, 200, {
          ok: true,
          pluginId,
          uninstalled: true,
        });
        return true;
      }

      // POST /api/plugins/registries
      if (pathname === '/api/plugins/registries' && req.method === 'POST') {
        const body = await readJsonBody(req, 64 * 1024);
        const action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : '';
        const state = await readState();

        if (action === 'add') {
          const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
          await assertSafeUrlFn(rawUrl);

          if (rawUrl === officialRegistryUrl) {
            throw new PluginApiError(
              400,
              'DUPLICATE_REGISTRY',
              'The official Jotbrink registry is already built in.'
            );
          }
          if (state.registries.some((r) => r.url === rawUrl)) {
            throw new PluginApiError(
              409,
              'DUPLICATE_REGISTRY',
              'This registry URL is already configured.'
            );
          }
          if (state.registries.length >= MAX_CUSTOM_REGISTRIES) {
            throw new PluginApiError(
              400,
              'REGISTRY_LIMIT_REACHED',
              `Maximum of ${MAX_CUSTOM_REGISTRIES} custom registries allowed.`
            );
          }

          let derivedName =
            typeof body.name === 'string' && body.name.trim()
              ? body.name.trim().slice(0, 100)
              : undefined;

          if (body.skipVerify !== true) {
            const resFetch = await safeFetchJson(rawUrl, 'application/json');
            if (!resFetch.ok) {
              throw new PluginApiError(
                502,
                'REGISTRY_FETCH_FAILED',
                `Could not fetch registry URL (HTTP ${resFetch.status}).`
              );
            }
            const validated = validatePluginRegistryIndex(resFetch.data);
            if (!validated.ok) {
              throw new PluginApiError(
                400,
                'INVALID_REGISTRY_SCHEMA',
                `Registry JSON failed validation: ${validated.errors.slice(0, 3).join(' ')}`,
                { errors: validated.errors }
              );
            }
            if (!derivedName) {
              derivedName = validated.index.name;
            }
            catalogCache.set(rawUrl, {
              fetchedAt: nowFn(),
              index: validated.index,
            });
          } else {
            catalogCache.delete(rawUrl);
          }

          const existingIds = new Set(state.registries.map((r) => r.id));
          const record: CustomPluginRegistry = {
            id: makeRegistrySlugId(rawUrl, existingIds),
            ...(derivedName ? { name: derivedName } : {}),
            url: rawUrl,
            addedAt: new Date(nowFn()).toISOString(),
          };
          state.registries.push(record);
          await writeState(state);

          sendJson(res, 200, {
            ok: true,
            added: record,
            officialRegistryUrl,
            registries: state.registries,
          });
          return true;
        }

        if (action === 'remove') {
          const targetUrl = typeof body.url === 'string' ? body.url.trim() : '';
          const targetId = typeof body.id === 'string' ? body.id.trim() : '';
          if (!targetUrl && !targetId) {
            throw new PluginApiError(
              400,
              'MISSING_REGISTRY_SELECTOR',
              'Provide either "url" or "id" to remove a custom registry.'
            );
          }
          if (targetUrl === officialRegistryUrl) {
            throw new PluginApiError(
              400,
              'CANNOT_REMOVE_OFFICIAL',
              'The official Jotbrink registry cannot be removed.'
            );
          }
          const idx = state.registries.findIndex(
            (r) => (targetId && r.id === targetId) || (targetUrl && r.url === targetUrl)
          );
          if (idx === -1) {
            throw new PluginApiError(
              404,
              'REGISTRY_NOT_FOUND',
              'Custom registry was not found.'
            );
          }
          const [removed] = state.registries.splice(idx, 1);
          catalogCache.delete(removed.url);
          await writeState(state);

          sendJson(res, 200, {
            ok: true,
            removed,
            officialRegistryUrl,
            registries: state.registries,
          });
          return true;
        }

        throw new PluginApiError(
          400,
          'INVALID_ACTION',
          'Field "action" must be "add" or "remove".'
        );
      }

      sendJson(res, 404, {
        ok: false,
        code: 'ROUTE_NOT_FOUND',
        error: `Plugin API route not found: ${req.method} ${pathname}`,
      });
      return true;
    } catch (err) {
      if (err instanceof PluginApiError) {
        sendJson(res, err.statusCode, {
          ok: false,
          code: err.code,
          error: err.message,
          ...(err.details ? { details: err.details } : {}),
        });
        return true;
      }
      sendJson(res, 500, {
        ok: false,
        code: 'INTERNAL_ERROR',
        error: err instanceof Error ? err.message : 'Internal plugin manager error.',
      });
      return true;
    }
  };
}

export const handlePluginsHttp = createPluginsHandler();
