import packageJson from '../../package.json';

/**
 * Single source of truth for the Jotbrink application version.
 * Injected at build time by Vite and the MCP bundler via `define.__APP_VERSION__` from `package.json`,
 * with a direct `package.json` fallback for Node/Vitest/tsx runtimes.
 */
// Keep the build-time branch constant so bundles can omit the package manifest.
export const APP_VERSION = (
  typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : packageJson.version
).trim();

if (!APP_VERSION) throw new Error('Missing Jotbrink version in package.json');
