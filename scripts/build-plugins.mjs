import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import JSZip from 'jszip';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const defaultPluginsDir = path.join(projectRoot, 'plugins');
const defaultOutDir = path.join(projectRoot, 'dist', 'plugins');

const HOST_RUNTIME_KEY = '__JOTBRINK_PLUGIN_RUNTIME__';

/**
 * esbuild plugin that redirects `react`, `react/jsx-runtime`,
 * `react/jsx-dev-runtime`, and `react-dom/client` to the Jotbrink Host
 * React singleton exposed on `globalThis.__JOTBRINK_PLUGIN_RUNTIME__`.
 *
 * This guarantees dynamically loaded ESM plugins share one React instance
 * with the Host and never trigger duplicate-hook runtime errors.
 */
function createJotbrinkHostRuntimePlugin() {
  const ns = 'jotbrink-host-runtime';

  const reactNamedExports = [
    'Children',
    'Component',
    'Fragment',
    'Profiler',
    'PureComponent',
    'StrictMode',
    'Suspense',
    'act',
    'cache',
    'cloneElement',
    'createContext',
    'createElement',
    'createRef',
    'forwardRef',
    'isValidElement',
    'lazy',
    'memo',
    'startTransition',
    'use',
    'useActionState',
    'useCallback',
    'useContext',
    'useDebugValue',
    'useDeferredValue',
    'useEffect',
    'useId',
    'useImperativeHandle',
    'useInsertionEffect',
    'useLayoutEffect',
    'useMemo',
    'useOptimistic',
    'useReducer',
    'useRef',
    'useState',
    'useSyncExternalStore',
    'useTransition',
    'version',
  ];

  const reactShim = [
    `const __rt = globalThis[${JSON.stringify(HOST_RUNTIME_KEY)}];`,
    `if (!__rt || !__rt.React) {`,
    `  throw new Error('Jotbrink Plugin Runtime is not initialized (missing React singleton).');`,
    `}`,
    `const __React = __rt.React;`,
    `export default __React;`,
    ...reactNamedExports.map((name) => `export const ${name} = __React.${name};`),
  ].join('\n');

  const jsxRuntimeShim = [
    `const __rt = globalThis[${JSON.stringify(HOST_RUNTIME_KEY)}];`,
    `if (!__rt || !__rt.jsxRuntime) {`,
    `  throw new Error('Jotbrink Plugin Runtime is not initialized (missing jsxRuntime singleton).');`,
    `}`,
    `const __jsx = __rt.jsxRuntime;`,
    `export const Fragment = __jsx.Fragment;`,
    `export const jsx = __jsx.jsx;`,
    `export const jsxs = __jsx.jsxs;`,
    `export const jsxDEV = __jsx.jsxDEV || __jsx.jsx;`,
    `export default __jsx;`,
  ].join('\n');

  const reactDomClientShim = [
    `const __rt = globalThis[${JSON.stringify(HOST_RUNTIME_KEY)}];`,
    `if (!__rt || !__rt.ReactDOMClient) {`,
    `  throw new Error('Jotbrink Plugin Runtime is not initialized (missing ReactDOMClient singleton).');`,
    `}`,
    `const __RDC = __rt.ReactDOMClient;`,
    `export default __RDC;`,
    `export const createRoot = __RDC.createRoot;`,
    `export const hydrateRoot = __RDC.hydrateRoot;`,
  ].join('\n');

  return {
    name: 'jotbrink-host-runtime',
    setup(pluginBuild) {
      pluginBuild.onResolve({ filter: /^react$/ }, () => ({
        path: 'react',
        namespace: ns,
      }));
      pluginBuild.onResolve({ filter: /^react\/jsx-(dev-)?runtime$/ }, () => ({
        path: 'react/jsx-runtime',
        namespace: ns,
      }));
      pluginBuild.onResolve({ filter: /^react-dom\/client$/ }, () => ({
        path: 'react-dom/client',
        namespace: ns,
      }));

      pluginBuild.onLoad({ filter: /^react$/, namespace: ns }, () => ({
        contents: reactShim,
        loader: 'js',
      }));
      pluginBuild.onLoad({ filter: /^react\/jsx-runtime$/, namespace: ns }, () => ({
        contents: jsxRuntimeShim,
        loader: 'js',
      }));
      pluginBuild.onLoad({ filter: /^react-dom\/client$/, namespace: ns }, () => ({
        contents: reactDomClientShim,
        loader: 'js',
      }));
    },
  };
}

function parseCliArgs(argv) {
  const opts = {
    pluginDirs: [],
    outDir: defaultOutDir,
    minify: true,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--plugin' && argv[i + 1]) {
      opts.pluginDirs.push(path.resolve(projectRoot, argv[i + 1]));
      i += 1;
    } else if (arg === '--out' && argv[i + 1]) {
      opts.outDir = path.resolve(projectRoot, argv[i + 1]);
      i += 1;
    } else if (arg === '--no-minify') {
      opts.minify = false;
    }
  }
  return opts;
}

async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function discoverPluginDirs(pluginsRoot) {
  if (!(await fileExists(pluginsRoot))) return [];
  const entries = await fs.readdir(pluginsRoot, { withFileTypes: true });
  const dirs = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const candidate = path.join(pluginsRoot, entry.name);
    if (await fileExists(path.join(candidate, 'jotbrink-plugin.json'))) {
      dirs.push(candidate);
    }
  }
  return dirs.sort();
}

function isRelativeAssetPath(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  const trimmed = value.trim();
  if (/^https?:\/\//i.test(trimmed)) return false;
  return trimmed.includes('/') || /\.(svg|png|jpe?g|webp|css|mjs|js|json)$/i.test(trimmed);
}

function normalizeArchiveEntryPath(relPath) {
  const normalized = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('..')) {
    throw new Error(`Unsafe relative asset path in plugin manifest: "${relPath}"`);
  }
  return normalized;
}

async function resolveSourceEntry(pluginDir, manifestEntry) {
  const candidates = [
    path.join(pluginDir, 'src', 'index.ts'),
    path.join(pluginDir, 'src', 'index.tsx'),
    path.join(pluginDir, 'src', 'index.mjs'),
    path.join(pluginDir, 'src', 'index.js'),
    path.join(pluginDir, manifestEntry),
  ];
  for (const candidate of candidates) {
    if (await fileExists(candidate)) {
      return candidate;
    }
  }
  throw new Error(
    `Could not locate plugin source entry in ${path.relative(projectRoot, pluginDir)} (expected src/index.ts or ${manifestEntry})`
  );
}

async function collectFilesRecursive(dir, baseDir = dir) {
  const out = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await collectFilesRecursive(fullPath, baseDir)));
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, fullPath).replace(/\\/g, '/');
      out.push({ fullPath, rel });
    }
  }
  return out;
}

async function buildSinglePlugin(pluginDir, outRoot, minify) {
  const manifestPath = path.join(pluginDir, 'jotbrink-plugin.json');
  const manifestRaw = await fs.readFile(manifestPath, 'utf8');
  const manifest = JSON.parse(manifestRaw);

  if (!manifest || typeof manifest !== 'object') {
    throw new Error(`Invalid manifest JSON in ${manifestPath}`);
  }
  for (const field of ['id', 'name', 'version', 'apiVersion', 'entry']) {
    if (typeof manifest[field] !== 'string' || !manifest[field].trim()) {
      throw new Error(`Missing required manifest field "${field}" in ${manifestPath}`);
    }
  }

  const pluginId = manifest.id.trim();
  const pluginVersion = manifest.version.trim();
  const entryRel = normalizeArchiveEntryPath(manifest.entry.trim());
  const sourceEntry = await resolveSourceEntry(pluginDir, entryRel);

  const stageDir = path.join(outRoot, pluginId);
  await fs.rm(stageDir, { recursive: true, force: true });
  await fs.mkdir(stageDir, { recursive: true });

  const bundledEntryOut = path.join(stageDir, entryRel);
  await fs.mkdir(path.dirname(bundledEntryOut), { recursive: true });

  await build({
    entryPoints: [sourceEntry],
    outfile: bundledEntryOut,
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: ['es2022', 'chrome114', 'safari16', 'firefox115'],
    jsx: 'automatic',
    minify,
    legalComments: 'none',
    plugins: [createJotbrinkHostRuntimePlugin()],
    define: {
      'process.env.NODE_ENV': JSON.stringify('production'),
    },
    banner: {
      js: `/* ${pluginId}@${pluginVersion} — Built for Jotbrink Plugin API v${manifest.apiVersion} */`,
    },
  });

  // Copy manifest
  await fs.writeFile(
    path.join(stageDir, 'jotbrink-plugin.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8'
  );

  // Copy declared styles
  const styleList = Array.isArray(manifest.styles) ? manifest.styles : [];
  for (const styleEntry of styleList) {
    const relStyle = normalizeArchiveEntryPath(String(styleEntry));
    const srcStyle = path.join(pluginDir, relStyle);
    if (!(await fileExists(srcStyle))) {
      throw new Error(`Declared style file not found: ${path.relative(projectRoot, srcStyle)}`);
    }
    const dstStyle = path.join(stageDir, relStyle);
    await fs.mkdir(path.dirname(dstStyle), { recursive: true });
    await fs.copyFile(srcStyle, dstStyle);
  }

  // Copy icon asset if it is a relative file path (not a lucide icon name)
  if (isRelativeAssetPath(manifest.icon)) {
    const relIcon = normalizeArchiveEntryPath(manifest.icon);
    const srcIcon = path.join(pluginDir, relIcon);
    if (await fileExists(srcIcon)) {
      const dstIcon = path.join(stageDir, relIcon);
      await fs.mkdir(path.dirname(dstIcon), { recursive: true });
      await fs.copyFile(srcIcon, dstIcon);
    }
  }

  // Copy LICENSE / README if present in pluginDir
  for (const docName of ['LICENSE', 'README.md']) {
    const srcDoc = path.join(pluginDir, docName);
    if (await fileExists(srcDoc)) {
      await fs.copyFile(srcDoc, path.join(stageDir, docName));
    }
  }

  // Package deterministic .jbplugin ZIP archive
  const zip = new JSZip();
  const stagedFiles = await collectFilesRecursive(stageDir);
  const fixedDate = new Date('2026-01-01T00:00:00.000Z');
  for (const file of stagedFiles) {
    const data = await fs.readFile(file.fullPath);
    zip.file(file.rel, data, { date: fixedDate, compression: 'DEFLATE', compressionOptions: { level: 9 } });
  }

  const archiveBuffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });

  const archiveFileName = `${pluginId}-${pluginVersion}.jbplugin`;
  const archiveOutPath = path.join(outRoot, archiveFileName);
  await fs.writeFile(archiveOutPath, archiveBuffer);

  const sha256 = crypto.createHash('sha256').update(archiveBuffer).digest('hex');
  const entryStat = await fs.stat(bundledEntryOut);

  console.log(
    `[build-plugins] ${pluginId}@${pluginVersion} -> ${path.relative(projectRoot, archiveOutPath)} ` +
      `(entry ${(entryStat.size / 1024).toFixed(1)} KB, zip ${(archiveBuffer.length / 1024).toFixed(1)} KB, sha256 ${sha256.slice(0, 16)}...)`
  );

  return {
    id: pluginId,
    name: manifest.name,
    version: pluginVersion,
    apiVersion: manifest.apiVersion,
    minAppVersion: manifest.minAppVersion ?? null,
    archiveFile: archiveFileName,
    bytes: archiveBuffer.length,
    sha256,
    files: stagedFiles.map((f) => f.rel),
    manifest,
  };
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const pluginDirs =
    opts.pluginDirs.length > 0 ? opts.pluginDirs : await discoverPluginDirs(defaultPluginsDir);

  if (pluginDirs.length === 0) {
    console.log('[build-plugins] No plugins found to build.');
    return;
  }

  await fs.mkdir(opts.outDir, { recursive: true });
  const results = [];
  for (const dir of pluginDirs) {
    results.push(await buildSinglePlugin(dir, opts.outDir, opts.minify));
  }

  const releaseManifestPath = path.join(opts.outDir, 'release-manifest.json');
  await fs.writeFile(
    releaseManifestPath,
    `${JSON.stringify({ builtAt: new Date().toISOString(), plugins: results }, null, 2)}\n`,
    'utf8'
  );
  console.log(
    `[build-plugins] Built ${results.length} plugin(s). Summary: ${path.relative(projectRoot, releaseManifestPath)}`
  );
}

main().catch((err) => {
  console.error('[build-plugins] Build failed:', err);
  process.exit(1);
});
