import { describe, expect, test } from 'bun:test';
import { getPngDimensions } from '@earendil-works/pi-tui';
import { MEGAMIND_FRAMES } from '../../src/extensions/custom-footer/animated-icon/frames/megamind';
import { ANIMATED_ICONS } from '../../src/extensions/custom-footer/animated-icon/icons';
import { ANIMATED_ICON_NAMES } from '../../src/extensions/custom-footer/animated-icon/types';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

describe('animated icon frames', () => {
  test.each([...ANIMATED_ICON_NAMES])('%s has valid 36x36 PNG frames with matching positive delays', name => {
    const icon = ANIMATED_ICONS[name];
    expect(icon.frames.length).toBeGreaterThanOrEqual(1);
    expect(icon.delaysMs.length).toBe(icon.frames.length);
    for (const delay of icon.delaysMs) expect(delay).toBeGreaterThan(0);

    for (const frame of icon.frames) {
      const bytes = Buffer.from(frame, 'base64');
      expect([...bytes.subarray(0, 8)]).toEqual(PNG_SIGNATURE);
      expect(getPngDimensions(frame)).toEqual({ widthPx: 36, heightPx: 36 });
    }
  });

  test('preserves source frame timing', () => {
    expect(ANIMATED_ICONS.ruby.delaysMs).toEqual([100, 100, 100, 100, 100]);
    expect(ANIMATED_ICONS.emerald.delaysMs).toEqual([100, 100, 100, 100]);
    expect(ANIMATED_ICONS.diamond.delaysMs).toEqual([150, 150, 150, 150]);
    expect(ANIMATED_ICONS.coin.delaysMs).toEqual([100, 100, 100, 100, 100, 100, 100]);
    expect(ANIMATED_ICONS.dehumidifier.delaysMs).toEqual(Array(16).fill(130));
  });

  test('megamind has 15 distinct 36x36 frames at 100 ms', () => {
    expect(MEGAMIND_FRAMES.frames).toHaveLength(15);
    expect(new Set(MEGAMIND_FRAMES.frames).size).toBe(15);
    expect(MEGAMIND_FRAMES.delaysMs).toEqual(Array(15).fill(100));
    for (const frame of MEGAMIND_FRAMES.frames) {
      expect(getPngDimensions(frame)).toEqual({ widthPx: 36, heightPx: 36 });
    }
  });

  test.skipIf(!hasMagick())('megamind frames match transformed GIF frames 0-14 in order', () => {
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
