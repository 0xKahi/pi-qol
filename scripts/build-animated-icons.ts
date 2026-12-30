#!/usr/bin/env bun
/**
 * Dev-only: converts the source GIFs in `scripts/animated-icons/` into base64 PNG frame modules
 * under `src/extensions/custom-footer/animated-icon/frames/`. Requires ImageMagick 7 (`magick`).
 *
 * Pipeline per GIF: coalesce → optional background colour-key → crop to opaque bounds →
 * fit to a centred ICON_SIZE square → strip metadata → base64.
 * A source may set `maxFrames` to keep only its first N frames (and delays); coalescing runs on the
 * full GIF first, and bounds are computed from the kept frames only.
 * A source may set `colors` to quantize each resized frame, without dithering, to an indexed PNG.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AnimatedIconName } from '../src/extensions/custom-footer/animated-icon/types';

const SOURCE_DIR = 'scripts/animated-icons';
const OUTPUT_DIR = 'src/extensions/custom-footer/animated-icon/frames';
const ICON_SIZE = 36;
const DEFAULT_DELAY_MS = 100;
/** Colour type byte in a PNG's IHDR chunk, and its value for indexed images. */
const PNG_COLOR_TYPE_OFFSET = 25;
const PNG_INDEXED = 3;
const MAGICK = process.env.MAGICK ?? 'magick';

type IconSource = {
  name: AnimatedIconName;
  file: string;
  /** Keep only the first N frames (and their delays); the rest are dropped. */
  maxFrames?: number;
  /** Fit each pose individually instead of reserving space for the widest and tallest poses. */
  trimPerFrame?: boolean;
  /** Quantize each frame to this many palette colours; omit to keep full-colour PNG32 output. */
  colors?: number;
  /** Opaque background colour to make transparent (flood-filled from the frame borders). */
  background?: { color: string; fuzz: string };
};

// None of the current sources has an opaque background: emerald's pale green (203,235,179) is
// the gem's own tip facet and edge highlight, and every frame's backdrop is already transparent.
// megamind-grid.gif has 16 frames; the last nearly repeats the first, so only frames 0-14 are kept
// to loop without an extra hold.
// pearl.gif has 8 frames at 100 ms and is used whole.
// earth.gif and sun.gif have 72 distinct frames each, so a 64-colour palette keeps their size down.
const ICONS: IconSource[] = [
  { name: 'ruby', file: 'ruby.gif' },
  { name: 'emerald', file: 'emerald.gif' },
  { name: 'diamond', file: 'diamond.gif' },
  { name: 'glass', file: 'glass-pane.gif' },
  { name: 'megamind', file: 'megamind-grid.gif', maxFrames: 15 },
  { name: 'pearl', file: 'pearl.gif' },
  { name: 'earth', file: 'earth.gif', colors: 64 },
  { name: 'sun', file: 'sun.gif', colors: 64 },
  { name: 'ippon-seo-nagi', file: 'ippon-seoi-nage-v7.gif', trimPerFrame: true },
];

function magick(args: string[]): string {
  const result = Bun.spawnSync([MAGICK, ...args], { stdout: 'pipe', stderr: 'pipe' });
  if (result.exitCode !== 0) {
    throw new Error(`${MAGICK} ${args.join(' ')} failed:\n${result.stderr.toString()}`);
  }
  return result.stdout.toString();
}

function backgroundArgs(source: IconSource): string[] {
  if (!source.background) return [];
  const { color, fuzz } = source.background;
  // Flood-fill from all four corners so only connected background pixels become transparent.
  return ['-alpha', 'set', '-fuzz', fuzz, '-fill', 'none', '-bordercolor', color, '-border', '1', '-draw', 'color 0,0 floodfill', '-shave', '1x1'];
}

function framingArgs(source: IconSource, base: string[]): string[] {
  const size = `${ICON_SIZE}x${ICON_SIZE}`;
  const center = ['-background', 'none', '-gravity', 'center'];
  const resize = ['-filter', 'Triangle', '-resize', size];
  if (source.trimPerFrame) return ['-trim', '+repage', ...center, ...resize, '-extent', size];

  // Shared bounds keep rotating icons steady between frames.
  const bounds = magick([...base, '-background', 'none', '-layers', 'merge', '+repage', '-format', '%@', 'info:']).trim();
  const match = /^(\d+)x(\d+)\+(\d+)\+(\d+)$/.exec(bounds);
  if (!match) throw new Error(`Unexpected trim bounds for ${source.file}: ${bounds}`);
  const side = Math.max(Number(match[1]), Number(match[2]));
  return ['-crop', bounds, '+repage', ...center, '-extent', `${side}x${side}`, ...resize];
}

function convertIcon(source: IconSource, workDir: string): { frames: string[]; delaysMs: number[] } {
  const input = join(SOURCE_DIR, source.file);
  // Coalesce the full GIF first so disposal is resolved, then drop frames beyond the limit.
  const limitArgs = source.maxFrames === undefined ? [] : ['-delete', `${source.maxFrames}--1`];
  const base = [input, '-coalesce', ...limitArgs, ...backgroundArgs(source)];

  const delaysMs = magick([input, '-format', '%T\n', 'info:'])
    .trim()
    .split('\n')
    .slice(0, source.maxFrames)
    .map(value => {
      const centiseconds = Number.parseInt(value, 10);
      return Number.isFinite(centiseconds) && centiseconds > 1 ? centiseconds * 10 : DEFAULT_DELAY_MS;
    });

  const quantizeArgs = source.colors === undefined ? [] : ['+dither', '-colors', String(source.colors)];
  // Plain PNG writes an indexed file with partial alpha; PNG8 would cut the edges to 1-bit alpha.
  const format = source.colors === undefined ? 'PNG32' : 'PNG';
  const outDir = join(workDir, source.name);
  Bun.spawnSync(['mkdir', '-p', outDir]);
  magick([
    ...base,
    ...framingArgs(source, base),
    ...quantizeArgs,
    '-strip',
    '-define',
    'png:exclude-chunks=date,time',
    '+adjoin',
    `${format}:${join(outDir, 'frame-%03d.png')}`,
  ]);

  const files = readdirSync(outDir)
    .filter(file => file.endsWith('.png'))
    .sort();
  const images = files.map(file => readFileSync(join(outDir, file)));
  if (source.colors !== undefined && images.some(image => image[PNG_COLOR_TYPE_OFFSET] !== PNG_INDEXED)) {
    throw new Error(`${source.file}: expected indexed PNG frames`);
  }
  const frames = images.map(image => image.toString('base64'));
  if (frames.length !== delaysMs.length) {
    throw new Error(`${source.file}: ${frames.length} frames but ${delaysMs.length} delays`);
  }
  return { frames, delaysMs };
}

function renderModule(source: IconSource, icon: { frames: string[]; delaysMs: number[] }): string {
  const frames = icon.frames.map(frame => `    '${frame}',`).join('\n');
  return `// Generated by scripts/build-animated-icons.ts from scripts/animated-icons/${source.file}. Do not edit.
import type { AnimatedIconFrames } from '../types';

export const ${source.name.replaceAll('-', '_').toUpperCase()}_FRAMES: AnimatedIconFrames = {
  frames: [
${frames}
  ],
  delaysMs: [${icon.delaysMs.join(', ')}],
};
`;
}

async function main() {
  const workDir = mkdtempSync(join(tmpdir(), 'pi-qol-animated-icons-'));
  try {
    for (const source of ICONS) {
      const icon = convertIcon(source, workDir);
      const outputPath = join(OUTPUT_DIR, `${source.name}.ts`);
      await Bun.write(outputPath, renderModule(source, icon));
      console.log(`✓ ${outputPath} (${icon.frames.length} frames, ${[...new Set(icon.delaysMs)].join('/')} ms)`);
    }
    // Long delay lists exceed the line width, so let Biome wrap them.
    const format = Bun.spawnSync(['bun', 'biome', 'format', '--write', OUTPUT_DIR], { stdout: 'pipe', stderr: 'pipe' });
    if (format.exitCode !== 0) throw new Error(`biome format failed:\n${format.stderr.toString()}`);
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

await main();
