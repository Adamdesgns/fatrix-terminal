/**
 * Rasterises assets/icon.svg into everything the app and installer need:
 *   build/icon.ico  — electron-builder picks this up by convention
 *   src/icon.png    — the BrowserWindow icon
 *   assets/preview-*.png — sanity renders at real display sizes
 *
 * Run with: npm run icon
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import pngToIco from 'png-to-ico';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const svgPath = path.join(root, 'assets', 'icon.svg');

// Windows shells pick whichever of these fits the surface; 256 is the one that
// shows up in the installer and Alt-Tab, 16 is the taskbar and title bar.
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];
const PREVIEW_SIZES = [16, 32, 48, 256];

async function render(svg, size) {
  return sharp(svg, { density: 384 })
    .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
}

async function main() {
  const svg = await readFile(svgPath);

  await mkdir(path.join(root, 'build'), { recursive: true });
  await mkdir(path.join(root, 'src'), { recursive: true });

  const pngs = await Promise.all(ICO_SIZES.map((s) => render(svg, s)));
  const ico = await pngToIco(pngs);
  await writeFile(path.join(root, 'build', 'icon.ico'), ico);

  await writeFile(path.join(root, 'src', 'icon.png'), await render(svg, 512));

  for (const size of PREVIEW_SIZES) {
    await writeFile(path.join(root, 'assets', `preview-${size}.png`), await render(svg, size));
  }

  console.log(`icon.ico written (${ICO_SIZES.join(', ')}px) — ${ico.length} bytes`);
  console.log(`previews: ${PREVIEW_SIZES.map((s) => `preview-${s}.png`).join(', ')}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
