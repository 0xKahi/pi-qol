import { describe, expect, test } from 'bun:test';
import { getPngDimensions } from '@earendil-works/pi-tui';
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
});
