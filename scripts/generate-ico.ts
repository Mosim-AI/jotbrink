import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildIcoFromPngBuffers, inspectIcoBuffer, type IcoPngFrame } from '../server/icoBuilder.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const sourcePngPath = path.join(projectRoot, 'public', 'icons', 'icon-512.png');
const fallback192Path = path.join(projectRoot, 'public', 'icons', 'icon-192.png');
const outputIcoPath = path.join(projectRoot, 'public', 'icons', 'jotbrink.ico');

const TARGET_SIZES = [16, 24, 32, 48, 64, 128, 256];

async function renderResizedFramesWindows(srcPath: string, sizes: number[]): Promise<IcoPngFrame[]> {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jotbrink-ico-'));
  try {
    const psScript = [
      'param([string]$Src, [string]$OutDir, [string]$SizesCsv)',
      'Add-Type -AssemblyName System.Drawing',
      '$srcImg = [System.Drawing.Image]::FromFile($Src)',
      'try {',
      '  foreach ($s in ($SizesCsv -split ",")) {',
      '    $sz = [int]$s',
      '    $bmp = New-Object System.Drawing.Bitmap($sz, $sz, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)',
      '    $g = [System.Drawing.Graphics]::FromImage($bmp)',
      '    try {',
      '      $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality',
      '      $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic',
      '      $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality',
      '      $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality',
      '      $g.Clear([System.Drawing.Color]::Transparent)',
      '      $g.DrawImage($srcImg, 0, 0, $sz, $sz)',
      '      $dest = Join-Path $OutDir ("icon_" + $sz + ".png")',
      '      $bmp.Save($dest, [System.Drawing.Imaging.ImageFormat]::Png)',
      '    } finally {',
      '      $g.Dispose()',
      '      $bmp.Dispose()',
      '    }',
      '  }',
      '} finally {',
      '  $srcImg.Dispose()',
      '}',
    ].join('\n');

    const psFile = path.join(tempDir, 'resize.ps1');
    await fs.writeFile(psFile, psScript, 'utf8');

    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        psFile,
        '-Src',
        srcPath,
        '-OutDir',
        tempDir,
        '-SizesCsv',
        sizes.join(','),
      ],
      { stdio: 'pipe' }
    );

    const frames: IcoPngFrame[] = [];
    for (const size of sizes) {
      const png = await fs.readFile(path.join(tempDir, `icon_${size}.png`));
      frames.push({ size, png });
    }
    return frames;
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

async function main() {
  let frames: IcoPngFrame[];
  if (process.platform === 'win32') {
    frames = await renderResizedFramesWindows(sourcePngPath, TARGET_SIZES);
  } else {
    const png192 = await fs.readFile(fallback192Path);
    frames = [{ size: 192, png: png192 }];
  }

  const icoBuffer = buildIcoFromPngBuffers(frames);
  const check = inspectIcoBuffer(icoBuffer);
  if (!check.valid || check.count !== frames.length) {
    throw new Error('Generated ICO failed validation.');
  }

  await fs.writeFile(outputIcoPath, icoBuffer);
  const sizesList = check.entries.map((e) => `${e.width}x${e.height}`).join(', ');
  console.log(`Generated ${outputIcoPath} (${icoBuffer.length} bytes, ${check.count} sizes: ${sizesList})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
