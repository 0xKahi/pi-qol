import { describe, expect, mock, test } from 'bun:test';
import { getPngDimensions } from '@earendil-works/pi-tui';
import { ANIMATED_ICON_LOADERS, type AnimatedIconLoaders, createAnimatedIconRegistry } from '../../src/extensions/custom-footer/animated-icon/icons';
import { ANIMATED_ICON_NAMES, type AnimatedIconFrames } from '../../src/extensions/custom-footer/animated-icon/types';

const load = (name: (typeof ANIMATED_ICON_NAMES)[number]) => ANIMATED_ICON_LOADERS[name]();

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

describe('animated icon frames', () => {
  test.each([...ANIMATED_ICON_NAMES])('%s has valid 36x36 PNG frames with matching positive delays', async name => {
    const icon = await load(name);
    expect(icon.frames.length).toBeGreaterThanOrEqual(1);
    expect(icon.delaysMs.length).toBe(icon.frames.length);
    for (const delay of icon.delaysMs) expect(delay).toBeGreaterThan(0);

    for (const frame of icon.frames) {
      const bytes = Buffer.from(frame, 'base64');
      expect([...bytes.subarray(0, 8)]).toEqual(PNG_SIGNATURE);
      expect(getPngDimensions(frame)).toEqual({ widthPx: 36, heightPx: 36 });
    }
  });

  test('preserves source frame timing', async () => {
    expect((await load('ruby')).delaysMs).toEqual([100, 100, 100, 100, 100]);
    expect((await load('emerald')).delaysMs).toEqual([100, 100, 100, 100]);
    expect((await load('diamond')).delaysMs).toEqual([150, 150, 150, 150]);
    expect((await load('glass')).delaysMs).toEqual(Array(8).fill(100));
    expect((await load('pearl')).delaysMs).toEqual(Array(8).fill(100));
    expect((await load('ippon-seo-nagi')).delaysMs).toEqual([...Array(14).fill(100), 500]);
  });

  test('pearl has 8 distinct 36x36 frames', async () => {
    const PEARL_FRAMES = await load('pearl');
    expect(PEARL_FRAMES.frames).toHaveLength(8);
    expect(new Set(PEARL_FRAMES.frames).size).toBe(8);
    for (const frame of PEARL_FRAMES.frames) {
      expect(getPngDimensions(frame)).toEqual({ widthPx: 36, heightPx: 36 });
    }
  });

  test.each(['earth', 'sun'] as const)('%s has 72 distinct 36x36 frames at 100 ms', async name => {
    const icon = await load(name);
    expect(icon.frames).toHaveLength(72);
    expect(new Set(icon.frames).size).toBe(72);
    expect(icon.delaysMs).toEqual(Array(72).fill(100));
    for (const frame of icon.frames) {
      expect(getPngDimensions(frame)).toEqual({ widthPx: 36, heightPx: 36 });
    }
  });

  test.skipIf(!hasMagick()).each(['earth', 'sun'] as const)('%s frames decode with transparent corners and soft edges', async name => {
    const { frames } = await load(name);
    // Decode every frame in one process; spawning ImageMagick per frame is slow.
    const pixels = magick([...frames.map(frame => `inline:data:image/png;base64,${frame}`), '-depth', '8', 'rgba:-']);
    const frameBytes = 36 * 36 * 4;
    expect(pixels).toHaveLength(frames.length * frameBytes);
    for (let index = 0; index < frames.length; index++) {
      const alphas = Array.from({ length: 36 * 36 }, (_, pixel) => pixels.readUInt8(index * frameBytes + pixel * 4 + 3));
      expect([alphas[0], alphas[35], alphas[35 * 36], alphas[36 * 36 - 1]], `frame ${index}`).toEqual([0, 0, 0, 0]);
      const softEdge = alphas.some(alpha => alpha > 0 && alpha < 255);
      expect(softEdge, `frame ${index}`).toBe(true);
    }
  });

  test('megamind has 15 distinct 36x36 frames at 100 ms', async () => {
    const MEGAMIND_FRAMES = await load('megamind');
    expect(MEGAMIND_FRAMES.frames).toHaveLength(15);
    expect(new Set(MEGAMIND_FRAMES.frames).size).toBe(15);
    expect(MEGAMIND_FRAMES.delaysMs).toEqual(Array(15).fill(100));
    for (const frame of MEGAMIND_FRAMES.frames) {
      expect(getPngDimensions(frame)).toEqual({ widthPx: 36, heightPx: 36 });
    }
  });

  test.skipIf(!hasMagick())('megamind frames match transformed GIF frames 0-14 in order', async () => {
    const MEGAMIND_FRAMES = await load('megamind');
    const gif = `${import.meta.dir}/../../scripts/animated-icons/megamind-grid.gif`;
    const coalesced = [gif, '-coalesce', '-delete', '15--1'];
    const bounds = magick([...coalesced, '-background', 'none', '-layers', 'merge', '+repage', '-format', '%@', 'info:'])
      .toString()
      .trim();
    const [, w, h] = /^(\d+)x(\d+)\+\d+\+\d+$/.exec(bounds) ?? [];
    const side = Math.max(Number(w), Number(h));
    const expected = magick([
      ...coalesced,
      '-crop',
      bounds,
      '+repage',
      '-background',
      'none',
      '-gravity',
      'center',
      '-extent',
      `${side}x${side}`,
      '-filter',
      'Triangle',
      '-resize',
      '36x36',
      '-depth',
      '8',
      'rgba:-',
    ]);
    const frameBytes = 36 * 36 * 4;
    expect(expected.length).toBe(15 * frameBytes);
    MEGAMIND_FRAMES.frames.forEach((frame, index) => {
      const actual = magick(['png:-', '-depth', '8', 'rgba:-'], Buffer.from(frame, 'base64'));
      expect(actual).toHaveLength(frameBytes);
      // ImageMagick builds can round resized channels differently.
      const offset = index * frameBytes;
      let maxDelta = 0;
      for (let i = 0; i < frameBytes; i++) {
        maxDelta = Math.max(maxDelta, Math.abs(actual.readUInt8(i) - expected.readUInt8(offset + i)));
      }
      expect(maxDelta, `frame ${index}`).toBeLessThanOrEqual(2);
    });
  });
});

describe('animated icon registry', () => {
  const frames = (tag: string): AnimatedIconFrames => ({ frames: [tag], delaysMs: [1] });
  function createLoaders() {
    const calls: string[] = [];
    const loaders = Object.fromEntries(
      ANIMATED_ICON_NAMES.map(name => [
        name,
        mock(async () => {
          calls.push(name);
          return frames(name);
        }),
      ]),
    ) as unknown as AnimatedIconLoaders;
    return { calls, loaders };
  }

  test('looks up only successfully loaded frames synchronously and reuses the reference', async () => {
    const { calls, loaders } = createLoaders();
    const registry = createAnimatedIconRegistry(loaders);
    expect(registry.get('ruby')).toBeUndefined();
    const first = await registry.load('ruby');
    expect(registry.get('ruby')).toBe(first);
    expect(await registry.load('ruby')).toBe(first);
    expect(calls).toEqual(['ruby']);
    expect(registry.get('diamond')).toBeUndefined();
  });

  test('shares one in-flight request per icon, loads distinct icons separately, and clears in-flight state on both outcomes', async () => {
    const { calls, loaders } = createLoaders();
    const registry = createAnimatedIconRegistry(loaders);
    const [a, b, c] = await Promise.all([registry.load('ruby'), registry.load('ruby'), registry.load('diamond')]);
    expect(a).toBe(b);
    expect(c).not.toBe(a);
    expect(calls.sort()).toEqual(['diamond', 'ruby']);

    let attempts = 0;
    const flaky = mock(async () => {
      attempts++;
      if (attempts === 1) throw new Error('boom');
      return frames('sun');
    });
    const retrying = createAnimatedIconRegistry({ ...loaders, sun: flaky });
    const failures = await Promise.allSettled([retrying.load('sun'), retrying.load('sun')]);
    expect(failures.map(r => r.status)).toEqual(['rejected', 'rejected']);
    expect(flaky).toHaveBeenCalledTimes(1);
    expect(retrying.get('sun')).toBeUndefined();
    const retried = await retrying.load('sun');
    expect(flaky).toHaveBeenCalledTimes(2);
    expect(retrying.get('sun')).toBe(retried);
  });

  test('does not cache synchronous loader failures', async () => {
    const { loaders } = createLoaders();
    const failing = mock(() => {
      throw new Error('boom');
    });
    const registry = createAnimatedIconRegistry({ ...loaders, ruby: failing });
    await expect(registry.load('ruby')).rejects.toThrow('boom');
    expect(registry.get('ruby')).toBeUndefined();
    await expect(registry.load('ruby')).rejects.toThrow('boom');
    expect(failing).toHaveBeenCalledTimes(2);
  });
});

function magick(args: string[], stdin?: Buffer): Buffer {
  const result = Bun.spawnSync([process.env.MAGICK ?? 'magick', ...args], { stdin, stdout: 'pipe', stderr: 'pipe' });
  if (result.exitCode !== 0) throw new Error(result.stderr.toString());
  return Buffer.from(result.stdout);
}

function hasMagick(): boolean {
  try {
    return Bun.spawnSync([process.env.MAGICK ?? 'magick', '-version']).exitCode === 0;
  } catch {
    return false;
  }
}
