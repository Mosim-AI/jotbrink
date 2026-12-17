import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const entryPoint = path.join(projectRoot, 'server', 'mcpServer.ts');
const outFile = path.join(projectRoot, 'dist', 'mcp', 'server.mjs');

let appVersion = '1.3.0';
try {
  const pkgRaw = await fs.readFile(path.join(projectRoot, 'package.json'), 'utf8');
  const pkg = JSON.parse(pkgRaw);
  if (typeof pkg.version === 'string' && pkg.version.trim()) {
    appVersion = pkg.version.trim();
  }
} catch {
  // fallback
}

const sourceBytes = await fs.readFile(entryPoint);
const sourceHash = crypto.createHash('sha256').update(sourceBytes).digest('hex').slice(0, 8);
const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
const buildId = `${stamp}-${sourceHash}`;

await fs.mkdir(path.dirname(outFile), { recursive: true });

await build({
  entryPoints: [entryPoint],
  outfile: outFile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  define: {
    __MCP_APP_VERSION__: JSON.stringify(appVersion),
    __MCP_BUILD_ID__: JSON.stringify(buildId),
  },
  banner: {
    js: '#!/usr/bin/env node',
  },
  legalComments: 'none',
});

const stat = await fs.stat(outFile);
console.log(
  `[build-mcp-server] Bundled ${path.relative(projectRoot, outFile)} (${(stat.size / 1024).toFixed(1)} KB, v${appVersion}+${buildId})`
);
