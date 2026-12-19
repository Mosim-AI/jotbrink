import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const PRIMARY_DATA_DIR_NAME = '.jotbrink';
export const LEGACY_DATA_DIR_NAME = '.mindflow';
export const WORKBOOK_FILE_EXT = '.jotbrink.json';
export const LEGACY_WORKBOOK_FILE_EXT = '.mindflow.json';
export const PLUGINS_DIR_NAME = 'plugins';
export const PLUGINS_STATE_FILENAME = 'state.json';

const PERSONAL_DATA_ITEMS = ['workbooks', 'settings.json', 'history', 'exports'] as const;

export function resolveDataBaseDir(
  env: NodeJS.ProcessEnv = process.env,
  homeDir: string = os.homedir()
): string {
  const customDir = env.JOTBRINK_CONFIG_DIR ?? env.MINDFLOW_CONFIG_DIR;
  return customDir ? path.resolve(customDir) : path.join(homeDir, PRIMARY_DATA_DIR_NAME);
}

export function resolvePluginsDir(
  env: NodeJS.ProcessEnv = process.env,
  homeDir: string = os.homedir()
): string {
  return path.join(resolveDataBaseDir(env, homeDir), PLUGINS_DIR_NAME);
}

export function resolvePluginsStateFilePath(
  env: NodeJS.ProcessEnv = process.env,
  homeDir: string = os.homedir()
): string {
  return path.join(resolvePluginsDir(env, homeDir), PLUGINS_STATE_FILENAME);
}

export function resolveLogFilePath(
  cliLogFile?: string,
  env: NodeJS.ProcessEnv = process.env
): string | undefined {
  return cliLogFile ?? env.JOTBRINK_LOG_PATH ?? env.MINDFLOW_LOG_PATH;
}

export function isWorkbookJsonFilename(filename: string): boolean {
  return filename.endsWith(WORKBOOK_FILE_EXT) || filename.endsWith(LEGACY_WORKBOOK_FILE_EXT);
}

async function pathExists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function dirHasFiles(dirPath: string): Promise<boolean> {
  try {
    const entries = await fs.readdir(dirPath);
    return entries.length > 0;
  } catch {
    return false;
  }
}

/**
 * Non-destructively migrates personal data from legacy ~/.mindflow/ to ~/.jotbrink/
 * if ~/.jotbrink/ has not yet been initialized with user data.
 *
 * - Never modifies or deletes ~/.mindflow/
 * - Skips runtime-only artifacts (app-profile/, logs/, server.pid.json)
 * - Skipped whenever JOTBRINK_CONFIG_DIR or MINDFLOW_CONFIG_DIR is explicitly set
 */
export async function migrateLegacyDataDirIfNeeded(options?: {
  env?: NodeJS.ProcessEnv;
  homeDir?: string;
}): Promise<{
  migrated: boolean;
  copiedItems: string[];
  sourceDir: string;
  targetDir: string;
}> {
  const env = options?.env ?? process.env;
  const homeDir = options?.homeDir ?? os.homedir();
  const sourceDir = path.join(homeDir, LEGACY_DATA_DIR_NAME);
  const targetDir = path.join(homeDir, PRIMARY_DATA_DIR_NAME);

  if (env.JOTBRINK_CONFIG_DIR || env.MINDFLOW_CONFIG_DIR) {
    return { migrated: false, copiedItems: [], sourceDir, targetDir };
  }

  if (!(await pathExists(sourceDir))) {
    return { migrated: false, copiedItems: [], sourceDir, targetDir };
  }

  const targetHasSettings = await pathExists(path.join(targetDir, 'settings.json'));
  const targetHasWorkbooks = await dirHasFiles(path.join(targetDir, 'workbooks'));
  if (targetHasSettings || targetHasWorkbooks) {
    return { migrated: false, copiedItems: [], sourceDir, targetDir };
  }

  const copiedItems: string[] = [];
  await fs.mkdir(targetDir, { recursive: true });

  for (const item of PERSONAL_DATA_ITEMS) {
    const srcItem = path.join(sourceDir, item);
    const dstItem = path.join(targetDir, item);
    if (!(await pathExists(srcItem))) continue;
    const isFile = item.includes('.');
    if (isFile ? await pathExists(dstItem) : await dirHasFiles(dstItem)) continue;

    await fs.cp(srcItem, dstItem, {
      recursive: true,
      force: false,
      errorOnExist: false,
    });
    copiedItems.push(item);
  }

  return {
    migrated: copiedItems.length > 0,
    copiedItems,
    sourceDir,
    targetDir,
  };
}
