import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const entryPoint = path.join(projectRoot, 'server', 'mcpServer.ts');
const outFile = path.join(projectRoot, 'dist', 'mcp', 'server.mjs');

await fs.mkdir(path.dirname(outFile), { recursive: true });

await build({
  entryPoints: [entryPoint],
  outfile: outFile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  banner: {
    js: '#!/usr/bin/env node',
  },
  legalComments: 'none',
});

const stat = await fs.stat(outFile);
console.log(
  `[build-mcp-server] Bundled ${path.relative(projectRoot, outFile)} (${(stat.size / 1024).toFixed(1)} KB)`
);
