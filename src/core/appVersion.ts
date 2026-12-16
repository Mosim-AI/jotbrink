import packageJson from '../../package.json';

/**
 * Single source of truth for the Jotbrink application version.
 * Injected at build time by Vite `define.__APP_VERSION__` from `package.json`,
 * with a direct `package.json` fallback for Node/Vitest/tsx runtimes.
 */
export const APP_VERSION: string =
  typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim()
    ? __APP_VERSION__.trim()
    : typeof packageJson.version === 'string' && packageJson.version.trim()
      ? packageJson.version.trim()
      : '1.2.2';
