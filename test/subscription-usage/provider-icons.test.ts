import { expect, test } from 'bun:test';
import { inflateSync } from 'node:zlib';
import { PROVIDER_ICONS } from '../../src/libs/subscription-usage/provider-icons';

test.each(Object.entries(PROVIDER_ICONS))('%s icon is a transparent 36×36 PNG that fits in one Kitty chunk', (_provider, base64) => {
  expect(base64.length).toBeLessThan(4096);
  const png = Buffer.from(base64, 'base64');
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(png.toString('ascii', 12, 16)).toBe('IHDR');
  expect(png.readUInt32BE(16)).toBe(36);
  expect(png.readUInt32BE(20)).toBe(36);
  expect(png[24]).toBe(8); // Bit depth
  expect(png[25]).toBe(6); // RGBA
  expect(png[28]).toBe(0); // No interlacing

  const idat: Buffer[] = [];
  for (let offset = 8; offset + 12 <= png.length; ) {
    const length = png.readUInt32BE(offset);
    if (png.toString('ascii', offset + 4, offset + 8) === 'IDAT') {
      idat.push(png.subarray(offset + 8, offset + 8 + length));
    }
    offset += 12 + length;
  }
  const scanlines = inflateSync(Buffer.concat(idat));
  expect(scanlines.length).toBe(36 * (1 + 36 * 4));
  // For the top-left pixel, every PNG filter predicts zero (no left or upper neighbor).
  expect(scanlines[4]).toBe(0); // Filter byte, then R, G, B, alpha
});
