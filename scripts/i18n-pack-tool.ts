import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createBaseLanguagePackTemplate,
  EN_MESSAGES,
  validateJotbrinkLanguagePack,
} from '../src/i18n/messages.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');

function printUsage(): void {
  console.log(`Jotbrink Language Pack CLI (v1)

Usage:
  npm run i18n:export [-- <outputPath>]
  npm run i18n:validate -- <packPath> [--strict] [--builtin] [--list-missing]

Direct tsx usage:
  npx tsx scripts/i18n-pack-tool.ts export [outputPath]
  npx tsx scripts/i18n-pack-tool.ts validate <packPath> [--strict] [--builtin] [--list-missing]

Options:
  --strict        Enforce 100% key coverage (0 missing keys)
  --builtin       Allow built-in locale codes (en, zh-TW, zh-CN)
  --list-missing  Print keys missing from this pack (helpful after UI updates)
  -h, --help      Show this help message`);
}

async function readAppVersion(): Promise<string> {
  try {
    const pkgRaw = await fs.readFile(path.join(projectRoot, 'package.json'), 'utf8');
    const pkg = JSON.parse(pkgRaw) as { version?: unknown };
    if (typeof pkg.version === 'string' && pkg.version.trim()) {
      return pkg.version.trim();
    }
  } catch {
    // Fallback to default version string
  }
  return '1.2.1';
}

async function handleExport(args: string[]): Promise<number> {
  const positional = args.filter((a) => !a.startsWith('-'));
  const targetArg = positional[0] ?? 'en.jotbrink-locale.json';
  const outputPath = path.resolve(process.cwd(), targetArg);
  const appVersion = await readAppVersion();
  const tpl = createBaseLanguagePackTemplate(appVersion);

  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, JSON.stringify(tpl, null, 2) + '\n', 'utf8');

  const keyCount = Object.keys(tpl.messages).length;
  console.log(`Exported Jotbrink Language Pack v${tpl.schemaVersion} template:`);
  console.log(`  File:       ${outputPath}`);
  console.log(`  AppVersion: ${tpl.appVersion ?? appVersion}`);
  console.log(`  Keys:       ${keyCount}`);
  return 0;
}

async function handleValidate(args: string[]): Promise<number> {
  let requireFullCoverage = false;
  let allowBuiltinCode = false;
  let listMissing = false;
  const positional: string[] = [];

  for (const arg of args) {
    if (arg === '--strict') {
      requireFullCoverage = true;
    } else if (arg === '--builtin') {
      allowBuiltinCode = true;
    } else if (arg === '--list-missing') {
      listMissing = true;
    } else if (arg === '-h' || arg === '--help') {
      printUsage();
      return 0;
    } else if (arg.startsWith('-')) {
      console.error(`Unknown option: ${arg}`);
      return 1;
    } else {
      positional.push(arg);
    }
  }

  const packArg = positional[0];
  if (!packArg) {
    console.error('Error: missing <packPath> argument.\n');
    printUsage();
    return 1;
  }

  const resolvedPath = path.resolve(process.cwd(), packArg);
  let rawText: string;
  try {
    rawText = await fs.readFile(resolvedPath, 'utf8');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`Error reading "${resolvedPath}": ${msg}`);
    return 1;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`Error parsing JSON in "${resolvedPath}": ${msg}`);
    return 1;
  }

  const result = validateJotbrinkLanguagePack(parsed, {
    allowBuiltinCode,
    requireFullCoverage,
  });

  const rawObj =
    parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  const displayCode =
    result.pack?.code ?? (typeof rawObj.code === 'string' && rawObj.code.trim() ? rawObj.code : '(unknown)');
  const displayName =
    result.pack?.name ?? (typeof rawObj.name === 'string' && rawObj.name.trim() ? rawObj.name : '(unknown)');
  const displayEnglishName =
    result.pack?.englishName ??
    (typeof rawObj.englishName === 'string' && rawObj.englishName.trim() ? rawObj.englishName : '');

  const modeSummary = [
    allowBuiltinCode ? 'builtin' : 'custom',
    requireFullCoverage ? 'strict (100% required)' : 'partial allowed',
  ].join(', ');

  console.log(`Jotbrink Language Pack Validation (${modeSummary})`);
  console.log(`  File:     ${resolvedPath}`);
  console.log(`  Code:     ${displayCode}`);
  console.log(`  Name:     ${displayName}${displayEnglishName ? ` (${displayEnglishName})` : ''}`);
  console.log(
    `  Coverage: ${result.stats.coveragePercent}% (${result.stats.translatedKeys}/${result.stats.totalReferenceKeys} translated, ${result.stats.missingKeys} missing, ${result.stats.unknownKeys} unknown)`
  );

  if (listMissing) {
    const providedMessages =
      rawObj.messages && typeof rawObj.messages === 'object' && !Array.isArray(rawObj.messages)
        ? (rawObj.messages as Record<string, unknown>)
        : {};
    const missingKeyList = Object.keys(EN_MESSAGES)
      .sort()
      .filter((key) => typeof providedMessages[key] !== 'string' || !providedMessages[key].trim());
    if (missingKeyList.length > 0) {
      console.log(`\nMissing Keys (${missingKeyList.length}):`);
      for (const key of missingKeyList) {
        const refText = EN_MESSAGES[key as keyof typeof EN_MESSAGES].replace(/\r?\n/g, '\\n');
        console.log(`  - ${key}: ${JSON.stringify(refText)}`);
      }
    } else {
      console.log('\nMissing Keys: none (100% complete)');
    }
  }

  if (result.warnings.length > 0) {
    console.log(`\nWarnings (${result.warnings.length}):`);
    for (const warning of result.warnings) {
      console.log(`  - ${warning}`);
    }
  }

  if (result.errors.length > 0) {
    console.error(`\nErrors (${result.errors.length}):`);
    for (const error of result.errors) {
      console.error(`  - ${error}`);
    }
    console.error('\nResult: INVALID');
    return 1;
  }

  console.log('\nResult: VALID');
  return 0;
}

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);

  if (!command || command === '-h' || command === '--help') {
    printUsage();
    process.exit(0);
  }

  if (command === 'export') {
    process.exit(await handleExport(rest));
  }

  if (command === 'validate') {
    process.exit(await handleValidate(rest));
  }

  console.error(`Unknown command: "${command}"\n`);
  printUsage();
  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
