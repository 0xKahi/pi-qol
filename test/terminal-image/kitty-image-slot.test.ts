import { afterEach, beforeEach, expect, mock, spyOn, test } from 'bun:test';
import * as tui from '@earendil-works/pi-tui';
import { KittyImageSlot } from '../../src/libs/terminal-image';

const dimensions = { columns: 2, rows: 1 };
const image = 'aW1hZ2U=';
let previousCapabilities: ReturnType<typeof tui.getCapabilities>;

beforeEach(() => {
  previousCapabilities = tui.getCapabilities();
});

afterEach(() => {
  tui.setCapabilities(previousCapabilities);
});

test('supports only Kitty graphics', () => {
  const slot = new KittyImageSlot();
  tui.setCapabilities({ ...previousCapabilities, images: 'kitty' });
  expect(slot.supported()).toBe(true);
  tui.setCapabilities({ ...previousCapabilities, images: 'iterm2' });
  expect(slot.supported()).toBe(false);
  tui.setCapabilities({ ...previousCapabilities, images: null });
  expect(slot.supported()).toBe(false);
});

test('memoizes escapes by image data, columns, and rows', () => {
  const encode = spyOn(tui, 'encodeKitty');
  try {
    const slot = new KittyImageSlot();
    const first = slot.place(image, dimensions);
    expect(slot.place('b3RoZXI=', dimensions)).not.toBe(first);
    expect(slot.place(image, { ...dimensions, columns: 3 })).not.toBe(first);
    expect(slot.place(image, { ...dimensions, rows: 2 })).not.toBe(first);
    expect(slot.place(image, { ...dimensions })).toBe(first);
    expect(encode).toHaveBeenCalledTimes(4);
  } finally {
    encode.mockRestore();
  }
});

test('disposes only after placement, once per placement cycle', () => {
  const slot = new KittyImageSlot();
  const write = mock((_data: string) => {});
  slot.dispose(write);
  expect(write).not.toHaveBeenCalled();

  const placement = slot.place(image, dimensions);
  const id = /,i=(\d+)[,;]/.exec(placement)?.[1];
  expect(id).toBeDefined();
  const deletion = tui.deleteKittyImage(Number(id));
  slot.dispose(write);
  slot.dispose(write);
  expect(write.mock.calls).toEqual([[deletion]]);

  expect(slot.place(image, dimensions)).toBe(placement);
  slot.dispose(write);
  expect(write.mock.calls).toEqual([[deletion], [deletion]]);
});
