import { afterEach, beforeEach, expect, mock, spyOn, test } from 'bun:test';
import * as tui from '@earendil-works/pi-tui';
import { ICON_COLUMNS, KittyImageSlot } from '../../src/libs/terminal-image';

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

const ESC = '\x1b';
const envKeys = [
  'TMUX',
  'TERM',
  'TERM_PROGRAM',
  'KITTY_WINDOW_ID',
  'GHOSTTY_RESOURCES_DIR',
  'WEZTERM_PANE',
  'ORCA_IMAGE_PROTOCOL',
  'WARP_SESSION_ID',
  'WARP_TERMINAL_SESSION_UUID',
];

function withEnv(env: Record<string, string>, run: () => void): void {
  const saved = Object.fromEntries(envKeys.map(k => [k, process.env[k]]));
  for (const k of envKeys) delete process.env[k];
  Object.assign(process.env, env);
  try {
    run();
  } finally {
    for (const k of envKeys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
}

test('place advances the cursor past the image columns without literal spaces', () => {
  const slot = new KittyImageSlot();
  const placement = slot.place(image, dimensions);
  expect(placement).toContain('C=1');
  expect(placement.endsWith(ESC + '\\' + ESC + '[2C')).toBe(true);
  expect(ICON_COLUMNS).toBe(2);
});

test('clearInline returns the deletion once per placement cycle', () => {
  const slot = new KittyImageSlot();
  expect(slot.clearInline()).toBe('');
  const id = Number(/,i=(\d+)[,;]/.exec(slot.place(image, dimensions))?.[1]);
  expect(slot.clearInline()).toBe(tui.deleteKittyImage(id));
  expect(slot.clearInline()).toBe('');
});

test('uploadAnimation transmits, chunks large frames, sets delays, and controls playback', () => {
  const slot = new KittyImageSlot();
  const big = 'A'.repeat(4096 * 2 + 10);
  const frames = [image, big, 'b3RoZXI='];
  const delays = [100, 150, 0];
  const out = slot.uploadAnimation(frames, delays, true);
  const id = /a=T[^;]*,i=(\d+)/.exec(out)?.[1];
  expect(id).toBeDefined();
  expect(out).toContain('a=f,f=100,q=2,i=' + id + ',z=150,m=1;');
  expect(out).toContain(ESC + '_Gm=1;' + 'A'.repeat(4096) + ESC + '\\');
  expect(out).toContain(ESC + '_Gm=0;' + 'A'.repeat(10) + ESC + '\\');
  expect(out).toContain('a=f,f=100,q=2,i=' + id + ',z=1;b3RoZXI=');
  expect(out).toContain('a=a,s=1,r=1,z=100,i=' + id + ',q=2');
  expect(out).toContain('a=a,s=3,v=1,i=' + id + ',q=2');
  expect(out.endsWith(ESC + '[2C')).toBe(true);
  expect(out.indexOf('a=T')).toBeLessThan(out.indexOf('a=f'));

  const idle = slot.uploadAnimation(frames, delays, false);
  expect(idle).toContain('a=a,s=1,c=1,i=' + id + ',q=2');
  expect(idle).not.toContain('s=3');
});

test('placeAnimation re-places without transmitting and requires an upload', () => {
  const slot = new KittyImageSlot();
  expect(() => slot.placeAnimation(true)).toThrow();
  const up = slot.uploadAnimation([image, 'b3RoZXI='], [100, 100], false);
  const id = /a=T[^;]*,i=(\d+)/.exec(up)?.[1];
  const working = slot.placeAnimation(true);
  expect(working).toBe(ESC + '_Ga=p,q=2,C=1,c=2,r=1,i=' + id + ESC + '\\' + ESC + '_Ga=a,s=3,v=1,i=' + id + ',q=2' + ESC + '\\' + ESC + '[2C');
  expect(slot.placeAnimation(false)).toContain('a=a,s=1,c=1,i=' + id + ',q=2');
  expect(slot.clearInline()).toBe(tui.deleteKittyImage(Number(id)));
  expect(() => slot.placeAnimation(true)).toThrow();
});

test('uploadAnimation validates inputs', () => {
  const slot = new KittyImageSlot();
  expect(() => slot.uploadAnimation([], [], true)).toThrow();
  expect(() => slot.uploadAnimation([image], [1, 2], true)).toThrow();
});

test('native animation detection is conservative', () => {
  tui.setCapabilities({ ...previousCapabilities, images: 'kitty' });
  const slot = new KittyImageSlot();
  withEnv({ KITTY_WINDOW_ID: '1' }, () => expect(slot.supportsNativeAnimation()).toBe(true));
  withEnv({ TERM_PROGRAM: 'ghostty' }, () => expect(slot.supportsNativeAnimation()).toBe(true));
  withEnv({ TERM: 'xterm-ghostty' }, () => expect(slot.supportsNativeAnimation()).toBe(true));
  withEnv({ TERM_PROGRAM: 'WezTerm', WEZTERM_PANE: '1' }, () => expect(slot.supportsNativeAnimation()).toBe(false));
  withEnv({ TERM_PROGRAM: 'herdr', KITTY_WINDOW_ID: '1' }, () => expect(slot.supportsNativeAnimation()).toBe(false));
  withEnv({ TERM_PROGRAM: 'orca', ORCA_IMAGE_PROTOCOL: 'kitty', KITTY_WINDOW_ID: '1' }, () => expect(slot.supportsNativeAnimation()).toBe(false));
  withEnv({ TMUX: '/tmp/tmux', KITTY_WINDOW_ID: '1' }, () => expect(slot.supportsNativeAnimation()).toBe(false));
  withEnv({}, () => expect(slot.supportsNativeAnimation()).toBe(false));
  tui.setCapabilities({ ...previousCapabilities, images: null });
  withEnv({ KITTY_WINDOW_ID: '1' }, () => expect(slot.supportsNativeAnimation()).toBe(false));
});
