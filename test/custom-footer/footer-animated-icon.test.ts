import { afterEach, beforeAll, beforeEach, expect, mock, spyOn, test } from 'bun:test';
import { dye } from '@0xkahi/cli-dye';
import { deleteKittyImage, encodeKitty, getCapabilities, setCapabilities, visibleWidth } from '@earendil-works/pi-tui';
import { AgentActivityState } from '../../src/extensions/custom-footer/agent-activity-state';
import { AgentDisplayState } from '../../src/extensions/custom-footer/agent-display-state';
import { AnimatedIconState } from '../../src/extensions/custom-footer/animated-icon/animated-icon-state';
import { type AnimatedIconRegistry, animatedIcons } from '../../src/extensions/custom-footer/animated-icon/icons';
import { AnimatedIconRenderer } from '../../src/extensions/custom-footer/animated-icon/renderer';
import { ANIMATED_ICON_NAMES, type AnimatedIconFrames, type AnimatedIconName } from '../../src/extensions/custom-footer/animated-icon/types';
import { CustomFooterComponent } from '../../src/extensions/custom-footer/footer-component';
import { SubscriptionUsageCache } from '../../src/libs/subscription-usage';

function framesOf(icon: AnimatedIconName): AnimatedIconFrames {
  const frames = animatedIcons.get(icon);
  if (!frames) throw new Error(`Frames for ${icon} were not preloaded`);
  return frames;
}

// Most tests exercise ready frames; pending/failed behavior uses controlled registries below.
beforeAll(async () => {
  await Promise.all(ANIMATED_ICON_NAMES.map(name => animatedIcons.load(name)));
});

let previousCapabilities: ReturnType<typeof getCapabilities>;
const cleanups: Array<() => void> = [];
const ENV_KEYS = [
  'KITTY_WINDOW_ID',
  'TERM_PROGRAM',
  'TERM',
  'TMUX',
  'GHOSTTY_RESOURCES_DIR',
  'ORCA_IMAGE_PROTOCOL',
  'WEZTERM_PANE',
  'WARP_SESSION_ID',
  'WARP_TERMINAL_SESSION_UUID',
] as const;
let previousEnv: Record<string, string | undefined>;

function useNativeTerminal() {
  delete process.env.TERM_PROGRAM;
  process.env.KITTY_WINDOW_ID = '1';
}

beforeEach(() => {
  previousEnv = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));
  for (const key of ENV_KEYS) delete process.env[key];
  process.env.TERM_PROGRAM = 'wezterm';
  previousCapabilities = getCapabilities();
  setCapabilities({ ...previousCapabilities, images: 'kitty' });
  dye.setEnabled(true);
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (previousEnv[key] === undefined) delete process.env[key];
    else process.env[key] = previousEnv[key];
  }
  for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  setCapabilities(previousCapabilities);
  dye.setEnabled(undefined);
});

function createFooter(icon?: AnimatedIconName, agentName = false, icons?: AnimatedIconRegistry) {
  const activity = new AgentActivityState();
  const iconState = new AnimatedIconState();
  iconState.resetSession(icon);
  const write = mock((_data: string) => {});
  const requestRender = mock(() => {});
  const setFooter = mock((_footer: undefined) => {});
  const config = {
    enabled: true,
    colors: { gitBranchBg: '#444a73' },
    icons: { directory: 'DIR ', refresh: '↻', cache: 'C ', cacheRead: 'R ', cacheWrite: 'W ' },
    display: { tokens: true, cache: true, agentName },
    defaultAgentName: 'DEFAULT',
  };
  const footer = new CustomFooterComponent({
    tui: { requestRender, terminal: { write } },
    theme: { fg: (_color: string, text: string) => text },
    footerData: {
      getGitBranch: () => 'main',
      getExtensionStatuses: () => new Map([['example', 'extension status']]),
      getAvailableProviderCount: () => 0,
      onBranchChange: () => () => {},
    },
    ctx: {
      sessionManager: {
        getCwd: () => '/repo/demo',
        getSessionName: () => 'session-name',
        getEntries: () => [],
      },
      getContextUsage: () => undefined,
      ui: { setFooter },
    },
    config: {
      isEnabled: () => config.enabled,
      getCustomFooter: () => config,
    },
    agentActivityState: activity,
    animatedIconState: iconState,
    agentDisplayState: new AgentDisplayState(config.defaultAgentName),
    usageCache: new SubscriptionUsageCache(),
    getThinkingLevel: () => 'off',
    animatedIcons: icons,
  } as never);
  cleanups.push(() => footer.dispose());
  return { footer, config, activity, iconState, requestRender, write, setFooter };
}

type Timer = ReturnType<typeof setTimeout>;

function createScheduler() {
  const pending = new Map<number, { callback: () => void; delayMs: number }>();
  let nextId = 0;
  return {
    pending,
    setTimeout(callback: () => void, delayMs = 0): Timer {
      const timer = ++nextId;
      pending.set(timer, { callback, delayMs });
      return timer as unknown as Timer;
    },
    clearTimeout(timer: unknown) {
      if (typeof timer === 'number') pending.delete(timer);
    },
    tick() {
      const next = pending.entries().next().value;
      if (!next) throw new Error('No pending timer');
      const [timer, { callback }] = next;
      pending.delete(timer);
      callback();
    },
  };
}

function createRenderer(
  icon?: AnimatedIconName,
  working = false,
  extra: { fullscreen?: () => boolean; rows?: () => number; screenReset?: () => boolean; icons?: AnimatedIconRegistry } = {},
) {
  const activity = new AgentActivityState();
  const iconState = new AnimatedIconState();
  iconState.resetSession(icon);
  activity.setWorking(working);
  const scheduler = createScheduler();
  const requestRender = mock(() => {});
  const write = mock((_data: string) => {});
  const renderer = new AnimatedIconRenderer({ activity, iconState, requestRender, write, scheduler, ...extra });
  cleanups.push(() => renderer.dispose());
  return { activity, iconState, scheduler, requestRender, write, renderer };
}

function imageId(line: string): number {
  const match = /_G[^;]*,i=(\d+)[,;]/.exec(line);
  if (!match) throw new Error('Expected a Kitty placement with an image ID');
  return Number(match[1]);
}

function placement(icon: AnimatedIconName, frame: number, id: number): string {
  return `${encodeKitty(framesOf(icon).frames[frame]!, { columns: 2, rows: 1, imageId: id, moveCursor: false })}\x1b[2C`;
}

const WIDE = 80;

test('unset icon preserves the first footer line on Kitty', () => {
  expect(dye.strip(createFooter().footer.render(80)[0]!)).toBe('DIR demo \uE0B6\uF418 main\uE0B4 • session-name');
});

test.each([false, true])('Kitty prefixes the path without adding rows (agentName=%s)', agentName => {
  const baseline = createFooter(undefined, agentName).footer.render(80);
  const lines = createFooter('ruby', agentName).footer.render(80);
  const line = lines[0]!;

  expect(line).toBe(`${placement('ruby', 0, imageId(line))} ${baseline[0]}`);
  expect(line).not.toContain('   ');
  expect(dye.strip(baseline[0]!)).toBe(`${agentName ? ' DEFAULT  ' : ''}DIR demo \uE0B6\uF418 main\uE0B4 • session-name`);
  expect(lines.slice(1)).toEqual(baseline.slice(1));
});

test.each([null, 'iterm2'] as const)('preserves the unset output without Kitty support (%s)', images => {
  setCapabilities({ ...previousCapabilities, images });
  expect(createFooter('emerald', true).footer.render(80)).toEqual(createFooter(undefined, true).footer.render(80));
});

test('reserves three columns, truncates with the ellipsis, and deletes inline when narrowing', () => {
  const { footer, write } = createFooter('diamond');

  const baseline = createFooter().footer;
  const line = footer.render(11)[0]!;
  const text = baseline.render(8)[0]!;
  expect(dye.strip(text)).toBe('DIR d...');
  expect(line).toBe(`${placement('diamond', 0, imageId(line))} ${text}`);
  expect(visibleWidth(text) + 3).toBe(11);

  const id = imageId(line);
  expect(footer.render(3)).toEqual(baseline.render(3).map((l, i) => (i === 0 ? `${deleteKittyImage(id)}${l}` : l)));
  expect(write).not.toHaveBeenCalled();
  expect(footer.render(3)).toEqual(baseline.render(3));
  footer.dispose();
  expect(write).not.toHaveBeenCalled();
});

test('disposing a footer with a placed icon deletes it out of band', () => {
  const { footer, write } = createFooter('diamond');
  const id = imageId(footer.render(40)[0]!);
  footer.dispose();
  expect(write.mock.calls).toEqual([[deleteKittyImage(id)]]);
});

test('an iconless renderer never schedules a timer', () => {
  const { activity, scheduler, renderer, requestRender, write } = createRenderer();
  activity.setWorking(true);
  expect(scheduler.pending.size).toBe(0);
  activity.setWorking(false);
  expect(renderer.prefix(WIDE)).toEqual({ escape: '', columns: 0 });
  expect(requestRender).not.toHaveBeenCalled();
  renderer.dispose();
  expect(write).not.toHaveBeenCalled();
});

test.each([null, 'iterm2'] as const)('unsupported terminals never schedule timers or render (%s)', images => {
  setCapabilities({ ...previousCapabilities, images });
  const { activity, iconState, scheduler, renderer, requestRender } = createRenderer('ruby', true);
  expect(renderer.prefix(WIDE)).toEqual({ escape: '', columns: 0 });
  activity.setWorking(false);
  activity.setWorking(true);
  iconState.resetSession('diamond');
  expect(renderer.prefix(WIDE)).toEqual({ escape: '', columns: 0 });
  expect(scheduler.pending.size).toBe(0);
  expect(requestRender).not.toHaveBeenCalled();
});

test('a narrow width hides the icon, schedules nothing, and deletes inline once', () => {
  const { scheduler, renderer, requestRender, write } = createRenderer('ruby', true);
  expect(renderer.prefix(3)).toEqual({ escape: '', columns: 0 });
  expect(scheduler.pending.size).toBe(0);

  const shown = renderer.prefix(WIDE);
  expect(shown.columns).toBe(2);
  const id = imageId(shown.escape);
  expect(scheduler.pending.size).toBe(1);

  expect(renderer.prefix(3)).toEqual({ escape: deleteKittyImage(id), columns: 0 });
  expect(scheduler.pending.size).toBe(0);
  expect(renderer.prefix(3)).toEqual({ escape: '', columns: 0 });
  expect(requestRender).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
});

test('timers do not start before the first visible render', () => {
  const { scheduler, renderer } = createRenderer('ruby', true);
  expect(scheduler.pending.size).toBe(0);
  renderer.prefix(WIDE);
  expect(scheduler.pending.size).toBe(1);
});

test.each([
  ['diamond', 150],
  ['ruby', 100],
  ['dehumidifier', 130],
  ['megamind', 100],
] as const)('%s cycles on source delays and returns to frame zero on settle', (icon, delayMs) => {
  const { activity, scheduler, renderer, requestRender } = createRenderer(icon);
  const first = renderer.prefix(WIDE).escape;
  const id = imageId(first);
  expect(first).toBe(placement(icon, 0, id));
  expect(scheduler.pending.size).toBe(0);
  expect(requestRender).not.toHaveBeenCalled();

  activity.setWorking(true);
  renderer.prefix(WIDE);
  const count = framesOf(icon).frames.length;
  for (let tick = 1; tick <= count; tick++) {
    expect([...scheduler.pending.values()].map(timer => timer.delayMs)).toEqual([delayMs]);
    scheduler.tick();
    expect(renderer.prefix(WIDE).escape).toBe(placement(icon, tick % count, id));
  }
  expect(renderer.prefix(WIDE).escape).toBe(first);
  expect(requestRender).toHaveBeenCalledTimes(count);

  scheduler.tick();
  requestRender.mockClear();
  activity.setWorking(false);
  expect(scheduler.pending.size).toBe(0);
  expect(requestRender).toHaveBeenCalledTimes(1);
  expect(renderer.prefix(WIDE).escape).toBe(first);
});

test('restarts at frame zero when the icon changes and clears when unset', () => {
  const { activity, iconState, scheduler, renderer, requestRender } = createRenderer('ruby', true);
  renderer.prefix(WIDE);
  scheduler.tick();
  const id = imageId(renderer.prefix(WIDE).escape);
  expect(renderer.prefix(WIDE).escape).toBe(placement('ruby', 1, id));

  requestRender.mockClear();
  iconState.resetSession('diamond');
  expect(activity.isWorking()).toBe(true);
  expect(requestRender).toHaveBeenCalledTimes(1);
  expect(renderer.prefix(WIDE).escape).toBe(placement('diamond', 0, id));
  expect([...scheduler.pending.values()].map(timer => timer.delayMs)).toEqual([150]);

  requestRender.mockClear();
  iconState.resetSession(undefined);
  expect(requestRender).toHaveBeenCalledTimes(1);
  expect(scheduler.pending.size).toBe(0);
  expect(renderer.prefix(WIDE)).toEqual({ escape: deleteKittyImage(id), columns: 0 });
  expect(renderer.prefix(WIDE)).toEqual({ escape: '', columns: 0 });
});

test('disposing stops animation, unsubscribes, and deletes the placed image once', () => {
  const { activity, iconState, scheduler, renderer, requestRender, write } = createRenderer('ruby', true);
  const id = imageId(renderer.prefix(WIDE).escape);
  expect(scheduler.pending.size).toBe(1);

  renderer.dispose();
  renderer.dispose();
  activity.setWorking(false);
  iconState.resetSession('diamond');
  activity.setWorking(true);
  expect(scheduler.pending.size).toBe(0);
  expect(renderer.prefix(WIDE)).toEqual({ escape: '', columns: 0 });
  expect(requestRender).not.toHaveBeenCalled();
  expect(write.mock.calls).toEqual([[deleteKittyImage(id)]]);
});

test('clear deletes the image and stops timers but the renderer stays reusable', () => {
  const { scheduler, renderer, write } = createRenderer('ruby', true);
  const id = imageId(renderer.prefix(WIDE).escape);
  renderer.clear();
  expect(scheduler.pending.size).toBe(0);
  expect(write.mock.calls).toEqual([[deleteKittyImage(id)]]);
  expect(renderer.prefix(WIDE).escape).toBe(placement('ruby', 0, id));
  expect(scheduler.pending.size).toBe(1);
});

test('native regular screen replays the complete upload with playback toggles and no timers', () => {
  useNativeTerminal();
  const { activity, scheduler, renderer, requestRender } = createRenderer('ruby');
  const idle = renderer.prefix(WIDE);
  expect(idle.columns).toBe(2);
  expect(idle.escape).toContain('a=f');
  expect(idle.escape).toContain('a=a,s=1,c=1');
  expect(idle.escape.endsWith('\x1b[2C')).toBe(true);
  expect(renderer.prefix(WIDE).escape).toBe(idle.escape);
  expect(renderer.prefix(WIDE).escape).not.toContain('a=p');

  activity.setWorking(true);
  expect(requestRender).toHaveBeenCalledTimes(1);
  const working = renderer.prefix(WIDE).escape;
  expect(working).toContain('a=f');
  expect(working).toContain('a=a,s=3,v=1');
  expect(renderer.prefix(WIDE).escape).toBe(working);
  expect(scheduler.pending.size).toBe(0);

  activity.setWorking(false);
  expect(renderer.prefix(WIDE).escape).toBe(idle.escape);
  expect(scheduler.pending.size).toBe(0);
});

test('native megamind uploads 15 frames at 100 ms, loops while working and stops on the first frame when idle', () => {
  useNativeTerminal();
  const { activity, scheduler, renderer } = createRenderer('megamind');
  const idle = renderer.prefix(WIDE).escape;
  expect(framesOf('megamind').frames).toHaveLength(15);
  expect(idle.match(/a=f,/g)).toHaveLength(14);
  expect(idle.match(/z=100[,;]/g)).toHaveLength(15);
  expect(idle).toContain('a=a,s=1,c=1');
  expect(idle).not.toContain('s=3');

  activity.setWorking(true);
  const working = renderer.prefix(WIDE).escape;
  expect(working).toContain('a=a,s=3,v=1');
  expect(working).not.toContain('s=1,c=1');

  activity.setWorking(false);
  expect(renderer.prefix(WIDE).escape).toBe(idle);
  expect(scheduler.pending.size).toBe(0);
});

test('native fullscreen reuses placements only at unchanged width, height and mode', () => {
  useNativeTerminal();
  let fullscreen = true;
  let rows = 24;
  let screenReset = false;
  const { activity, scheduler, renderer } = createRenderer('ruby', false, {
    fullscreen: () => fullscreen,
    rows: () => rows,
    screenReset: () => screenReset,
  });
  const first = renderer.prefix(WIDE).escape;
  expect(first).toContain('a=f');
  const placed = renderer.prefix(WIDE).escape;
  expect(placed).toContain('a=p');
  expect(placed).not.toContain('f=100');
  expect(placed).not.toContain('a=f');

  activity.setWorking(true);
  const working = renderer.prefix(WIDE).escape;
  expect(working).toContain('a=p');
  expect(working).toContain('a=a,s=3,v=1');

  expect(renderer.prefix(WIDE + 1).escape).toContain('a=f');
  expect(renderer.prefix(WIDE + 1).escape).toContain('a=p');
  rows = 30;
  expect(renderer.prefix(WIDE + 1).escape).toContain('a=f');
  expect(renderer.prefix(WIDE + 1).escape).toContain('a=p');

  fullscreen = false;
  expect(renderer.prefix(WIDE + 1).escape).toContain('a=f');
  expect(renderer.prefix(WIDE + 1).escape).toContain('a=f');
  fullscreen = true;
  expect(renderer.prefix(WIDE + 1).escape).toContain('a=f');
  expect(renderer.prefix(WIDE + 1).escape).toContain('a=p');

  renderer.invalidate();
  expect(renderer.prefix(WIDE + 1).escape).toContain('a=f');
  expect(renderer.prefix(WIDE + 1).escape).toContain('a=p');

  screenReset = true;
  expect(renderer.prefix(WIDE + 1).escape).toContain('a=f');
  screenReset = false;
  expect(renderer.prefix(WIDE + 1).escape).toContain('a=p');
  expect(scheduler.pending.size).toBe(0);
});

test('native animation re-uploads on invalidate, icon change, and after being hidden', () => {
  useNativeTerminal();
  const { iconState, renderer, requestRender } = createRenderer('ruby', false, { fullscreen: () => true, rows: () => 24 });
  const first = renderer.prefix(WIDE).escape;
  expect(renderer.prefix(WIDE).escape).toContain('a=p');

  renderer.invalidate();
  expect(renderer.prefix(WIDE).escape).toBe(first);
  expect(renderer.prefix(WIDE).escape).toContain('a=p');

  iconState.resetSession('diamond');
  expect(requestRender).toHaveBeenCalledTimes(1);
  const changed = renderer.prefix(WIDE).escape;
  expect(changed).toContain('a=f');
  expect(changed).not.toBe(first);

  expect(renderer.prefix(3).escape).toBe(deleteKittyImage(imageId(changed)));
  expect(renderer.prefix(WIDE).escape).toContain('a=f');
});

test.each([false, true])('icon state changes while known narrow request no renders (native=%s)', native => {
  if (native) useNativeTerminal();
  const { activity, iconState, scheduler, renderer, requestRender } = createRenderer('ruby', true);
  renderer.prefix(3);
  iconState.resetSession('diamond');
  iconState.resetSession(undefined);
  iconState.resetSession('emerald');
  activity.setWorking(false);
  activity.setWorking(true);
  expect(requestRender).not.toHaveBeenCalled();
  expect(scheduler.pending.size).toBe(0);
});

test('a newly configured icon renders and animates after a known wide render without an icon', () => {
  const { activity, iconState, scheduler, renderer, requestRender } = createRenderer(undefined, true);
  expect(renderer.prefix(WIDE)).toEqual({ escape: '', columns: 0 });
  iconState.resetSession('ruby');
  expect(requestRender).toHaveBeenCalledTimes(1);
  expect(renderer.prefix(WIDE).columns).toBe(2);
  expect(activity.isWorking()).toBe(true);
  expect(scheduler.pending.size).toBe(1);
});

test('a resize to narrow and back restores the icon and timers', () => {
  const { scheduler, renderer } = createRenderer('ruby', true);
  renderer.prefix(WIDE);
  expect(renderer.prefix(2).columns).toBe(0);
  expect(scheduler.pending.size).toBe(0);
  expect(renderer.prefix(WIDE).columns).toBe(2);
  expect(scheduler.pending.size).toBe(1);
});

test('native animation does not request renders while hidden', () => {
  useNativeTerminal();
  const { activity, renderer, requestRender } = createRenderer('ruby');
  renderer.prefix(3);
  activity.setWorking(true);
  activity.setWorking(false);
  expect(requestRender).not.toHaveBeenCalled();
});

test('runtime disable clears animation and deletes the image before restoring the default footer', async () => {
  const scheduler = createScheduler();
  const setTimeoutMock = spyOn(globalThis, 'setTimeout').mockImplementation(scheduler.setTimeout as typeof setTimeout);
  const clearTimeoutMock = spyOn(globalThis, 'clearTimeout').mockImplementation(scheduler.clearTimeout);
  cleanups.push(() => {
    setTimeoutMock.mockRestore();
    clearTimeoutMock.mockRestore();
  });
  const { footer, config, activity, iconState, requestRender, write, setFooter } = createFooter('ruby');
  activity.setWorking(true);
  const id = imageId(footer.render(80)[0]!);
  expect(scheduler.pending.size).toBe(1);
  setFooter.mockImplementation(() => {
    expect(scheduler.pending.size).toBe(0);
    expect(write.mock.calls).toEqual([[deleteKittyImage(id)]]);
  });

  config.enabled = false;
  expect(footer.render(80)).toEqual([]);
  expect(footer.render(80)).toEqual([]);
  expect(write).not.toHaveBeenCalled();
  await Promise.resolve();
  expect(setFooter.mock.calls).toEqual([[undefined]]);
  expect(requestRender).toHaveBeenCalledTimes(1);

  activity.setWorking(false);
  iconState.resetSession('diamond');
  activity.setWorking(true);
  expect(scheduler.pending.size).toBe(0);
  expect(requestRender).toHaveBeenCalledTimes(1);
  footer.dispose();
  expect(write).toHaveBeenCalledTimes(1);
});

type Deferred = { promise: Promise<AnimatedIconFrames>; resolve: () => void; reject: () => void };

/** Registry whose loads stay pending until the test settles them; never shares state with the default registry. */
function createControlledRegistry() {
  const loaded = new Map<AnimatedIconName, AnimatedIconFrames>();
  const requests: Array<{ name: AnimatedIconName } & Deferred> = [];
  const icons: AnimatedIconRegistry = {
    get: name => loaded.get(name),
    load(name) {
      let resolve = () => {};
      let reject = () => {};
      const promise = new Promise<AnimatedIconFrames>((res, rej) => {
        resolve = () => {
          loaded.set(name, framesOf(name));
          res(framesOf(name));
        };
        reject = () => rej(new Error(`failed ${name}`));
      });
      requests.push({ name, promise, resolve, reject });
      return promise;
    },
  };
  return { icons, requests, loaded };
}

const flush = () => new Promise<void>(resolve => setTimeout(resolve, 0));

test('ineligible states never start a load', () => {
  const { icons, requests } = createControlledRegistry();
  const { renderer } = createRenderer('ruby', false, { icons });
  renderer.prefix(3);
  renderer.prefix(0);
  setCapabilities({ ...previousCapabilities, images: null });
  expect(renderer.prefix(WIDE)).toEqual({ escape: '', columns: 0 });
  const none = createRenderer(undefined, false, { icons });
  expect(none.renderer.prefix(WIDE)).toEqual({ escape: '', columns: 0 });
  expect(requests).toHaveLength(0);
});

test.each([
  'fixed',
  'random',
] as const)('%s selection requests frames once across repaints with no placeholder or timer while pending', async kind => {
  const { icons, requests } = createControlledRegistry();
  const activity = new AgentActivityState();
  const iconState = new AnimatedIconState(() => 0);
  iconState.resetSession(kind === 'fixed' ? 'diamond' : 'random');
  const expected = kind === 'fixed' ? 'diamond' : 'ruby';
  activity.setWorking(true);
  const scheduler = createScheduler();
  const requestRender = mock(() => {});
  const renderer = new AnimatedIconRenderer({ activity, iconState, requestRender, write: () => {}, scheduler, icons });
  cleanups.push(() => renderer.dispose());

  for (let i = 0; i < 3; i++) expect(renderer.prefix(WIDE)).toEqual({ escape: '', columns: 0 });
  expect(requests.map(r => r.name)).toEqual([expected]);
  expect(scheduler.pending.size).toBe(0);
  expect(requestRender).not.toHaveBeenCalled();

  requests[0]!.resolve();
  await flush();
  expect(requestRender).toHaveBeenCalledTimes(1);
  expect(renderer.prefix(WIDE).columns).toBe(2);
  expect(requests).toHaveLength(1);
  expect(scheduler.pending.size).toBe(1);
});

test('a narrow footer that widens requests only the selected icon', () => {
  const { icons, requests } = createControlledRegistry();
  const { renderer } = createRenderer('emerald', false, { icons });
  renderer.prefix(3);
  expect(requests).toHaveLength(0);
  renderer.prefix(WIDE);
  renderer.prefix(WIDE);
  expect(requests.map(r => r.name)).toEqual(['emerald']);
});

test('footer shows its text immediately, then frame zero on the first repaint after loading when idle', async () => {
  const { icons, requests } = createControlledRegistry();
  const { footer, requestRender } = createFooter('ruby', false, icons);
  const baseline = createFooter().footer.render(80);
  expect(footer.render(80)).toEqual(baseline);
  expect(footer.render(80)).toEqual(baseline);
  expect(requests).toHaveLength(1);
  expect(requestRender).not.toHaveBeenCalled();

  requests[0]?.resolve();
  await flush();
  expect(requestRender).toHaveBeenCalledTimes(1);
  const line = footer.render(80)[0] as string;
  expect(line).toBe(`${placement('ruby', 0, imageId(line))} ${baseline[0]}`);
  expect(requests).toHaveLength(1);
});

test('working playback starts after loading even though the agent started mid-load (timer fallback)', async () => {
  const { icons, requests } = createControlledRegistry();
  const { activity, iconState, scheduler, renderer, requestRender } = createRenderer('ruby', false, { icons });
  expect(renderer.prefix(WIDE)).toEqual({ escape: '', columns: 0 });
  activity.setWorking(true);
  expect(scheduler.pending.size).toBe(0);
  expect(requestRender).not.toHaveBeenCalled();

  requests[0]?.resolve();
  await flush();
  expect(scheduler.pending.size).toBe(0);
  expect(requestRender).toHaveBeenCalledTimes(1);

  const id = imageId(renderer.prefix(WIDE).escape);
  expect([...scheduler.pending.values()].map(timer => timer.delayMs)).toEqual([100]);
  scheduler.tick();
  expect(renderer.prefix(WIDE).escape).toBe(placement('ruby', 1, id));
  expect(iconState.getIcon()).toBe('ruby');
});

test('idle at completion, working before the next prefix: activity alone starts no timer', async () => {
  const { icons, requests } = createControlledRegistry();
  const { activity, scheduler, renderer } = createRenderer('ruby', false, { icons });
  renderer.prefix(WIDE);
  requests[0]?.resolve();
  await flush();
  activity.setWorking(true);
  expect(scheduler.pending.size).toBe(0);
  renderer.prefix(WIDE);
  expect(scheduler.pending.size).toBe(1);
});

test('native upload reuse works after an async load and activity changes mid-load', async () => {
  useNativeTerminal();
  const { icons, requests } = createControlledRegistry();
  const { activity, scheduler, renderer, requestRender } = createRenderer('ruby', false, { icons, fullscreen: () => true, rows: () => 24 });
  expect(renderer.prefix(WIDE)).toEqual({ escape: '', columns: 0 });
  activity.setWorking(true);
  activity.setWorking(false);
  expect(requestRender).not.toHaveBeenCalled();

  requests[0]?.resolve();
  await flush();
  expect(requestRender).toHaveBeenCalledTimes(1);
  const first = renderer.prefix(WIDE).escape;
  expect(first).toContain('a=f');
  expect(first).toContain('a=a,s=1,c=1');
  const reused = renderer.prefix(WIDE).escape;
  expect(reused).toContain('a=p');
  expect(reused).not.toContain('a=f');
  activity.setWorking(true);
  expect(renderer.prefix(WIDE).escape).toContain('a=a,s=3,v=1');
  expect(scheduler.pending.size).toBe(0);
});

test('a completion queued before deferred cleanup triggers no icon repaint or synchronous write after disable', async () => {
  const { icons, requests } = createControlledRegistry();
  const { footer, config, requestRender, write, setFooter } = createFooter('ruby', false, icons);
  footer.render(80);
  requests[0]?.resolve();
  config.enabled = false;
  expect(footer.render(80)).toEqual([]);
  await flush();
  expect(write).not.toHaveBeenCalled();
  expect(setFooter.mock.calls).toEqual([[undefined]]);
  // Only the teardown's own repaint request, none from the icon.
  expect(requestRender).toHaveBeenCalledTimes(1);
});

test('rapid re-enable starts a fresh request instead of trusting the invalidated one', async () => {
  const { icons, requests } = createControlledRegistry();
  const { footer, config, requestRender, write } = createFooter('ruby', false, icons);
  footer.render(80);
  config.enabled = false;
  footer.render(80);
  config.enabled = true;
  footer.render(80);
  expect(requests).toHaveLength(2);
  requests[0]?.resolve();
  await flush();
  expect(requestRender).not.toHaveBeenCalled();
  expect(footer.render(80)[0]).not.toContain('_G');
  expect(requests).toHaveLength(2);
  requests[1]?.resolve();
  await flush();
  expect(requestRender).toHaveBeenCalledTimes(1);
  expect(write).not.toHaveBeenCalled();
});

function lateResultSetup() {
  const registry = createControlledRegistry();
  const rig = createRenderer('ruby', true, { icons: registry.icons });
  rig.renderer.prefix(WIDE);
  return { ...registry, ...rig };
}

test('late results after a different-icon reset do nothing', async () => {
  const { requests, iconState, renderer, scheduler, requestRender, write } = lateResultSetup();
  iconState.resetSession('diamond');
  requests[0]?.resolve();
  await flush();
  expect(requestRender).toHaveBeenCalledTimes(1); // the reset's own repaint only
  expect(scheduler.pending.size).toBe(0);
  expect(renderer.prefix(WIDE)).toEqual({ escape: '', columns: 0 });
  expect(requests.map(r => r.name)).toEqual(['ruby', 'diamond']);
  expect(write).not.toHaveBeenCalled();
});

test('late results after a same-icon reset are ignored and a new request is made', async () => {
  const { requests, iconState, renderer, scheduler, requestRender } = lateResultSetup();
  iconState.resetSession('ruby');
  requestRender.mockClear();
  requests[0]?.resolve();
  await flush();
  expect(requestRender).not.toHaveBeenCalled();
  expect(scheduler.pending.size).toBe(0);
  expect(renderer.prefix(WIDE)).toEqual({ escape: '', columns: 0 });
  expect(requests).toHaveLength(2);
  requests[1]?.resolve();
  await flush();
  expect(requestRender).toHaveBeenCalledTimes(1);
  expect(renderer.prefix(WIDE).columns).toBe(2);
});

test('late results after clear or dispose request no render, timer or placement', async () => {
  const cleared = lateResultSetup();
  cleared.renderer.clear();
  cleared.requests[0]?.resolve();
  await flush();
  expect(cleared.requestRender).not.toHaveBeenCalled();
  expect(cleared.scheduler.pending.size).toBe(0);

  const disposed = lateResultSetup();
  disposed.renderer.dispose();
  disposed.requests[0]?.resolve();
  await flush();
  expect(disposed.requestRender).not.toHaveBeenCalled();
  expect(disposed.scheduler.pending.size).toBe(0);
  expect(disposed.write).not.toHaveBeenCalled();
  expect(disposed.renderer.prefix(WIDE)).toEqual({ escape: '', columns: 0 });
});

test('shrinking to zero while pending requests no repaint; widening shows the ready icon', async () => {
  const { icons, requests } = createControlledRegistry();
  const { renderer, scheduler, requestRender } = createRenderer('ruby', true, { icons });
  renderer.prefix(WIDE);
  expect(renderer.prefix(0)).toEqual({ escape: '', columns: 0 });
  requests[0]?.resolve();
  await flush();
  expect(requestRender).not.toHaveBeenCalled();
  expect(scheduler.pending.size).toBe(0);
  expect(renderer.prefix(WIDE).columns).toBe(2);
  expect(requests).toHaveLength(1);
  expect(scheduler.pending.size).toBe(1);
});

test('exactly one completion repaint when eligible, with hidden placement and inline cleanup while pending', async () => {
  const { icons, requests } = createControlledRegistry();
  const { renderer, requestRender, write } = createRenderer('ruby', false, { icons });
  for (let i = 0; i < 3; i++) expect(renderer.prefix(WIDE)).toEqual({ escape: '', columns: 0 });
  renderer.invalidate();
  requests[0]?.resolve();
  await flush();
  expect(requestRender).toHaveBeenCalledTimes(1);
  const shown = renderer.prefix(WIDE);
  expect(shown.columns).toBe(2);
  expect(requestRender).toHaveBeenCalledTimes(1);
  // Ready frames survive a resize to narrow and back.
  expect(renderer.prefix(3).escape).toBe(deleteKittyImage(imageId(shown.escape)));
  expect(renderer.prefix(WIDE).columns).toBe(2);
  expect(requests).toHaveLength(1);
  expect(write).not.toHaveBeenCalled();
});

test('pending icon change inline-cleans the old placement without a placeholder', () => {
  const { icons, loaded, requests } = createControlledRegistry();
  loaded.set('ruby', framesOf('ruby'));
  const { iconState, renderer } = createRenderer('ruby', false, { icons });
  const id = imageId(renderer.prefix(WIDE).escape);
  iconState.resetSession('diamond');
  expect(renderer.prefix(WIDE)).toEqual({ escape: deleteKittyImage(id), columns: 0 });
  expect(requests.map(r => r.name)).toEqual(['diamond']);
});

test('same-name reset and clear/reuse show ready frames immediately; activity before the next prefix cannot animate', async () => {
  const { icons, requests } = createControlledRegistry();
  const { activity, iconState, scheduler, renderer, requestRender } = createRenderer('ruby', false, { icons });
  renderer.prefix(WIDE);
  requests[0]?.resolve();
  await flush();
  const id = imageId(renderer.prefix(WIDE).escape);

  requestRender.mockClear();
  iconState.resetSession('ruby');
  activity.setWorking(true);
  expect(scheduler.pending.size).toBe(0);
  expect(renderer.prefix(WIDE).escape).toBe(placement('ruby', 0, id));
  expect(scheduler.pending.size).toBe(1);

  renderer.clear();
  activity.setWorking(false);
  activity.setWorking(true);
  expect(scheduler.pending.size).toBe(0);
  expect(renderer.prefix(WIDE).escape).toBe(placement('ruby', 0, id));
  expect(requests).toHaveLength(1);
});

test('a failed load leaves the footer usable, raises no unhandled rejection, does not retry, and retries next session', async () => {
  const unhandled = mock(() => {});
  process.on('unhandledRejection', unhandled);
  cleanups.push(() => process.off('unhandledRejection', unhandled));
  const { icons, requests } = createControlledRegistry();
  const { activity, iconState, scheduler, renderer, requestRender } = createRenderer('ruby', true, { icons });
  renderer.prefix(WIDE);
  requests[0]?.reject();
  await flush();
  for (let i = 0; i < 3; i++) expect(renderer.prefix(WIDE)).toEqual({ escape: '', columns: 0 });
  activity.setWorking(false);
  activity.setWorking(true);
  expect(requests).toHaveLength(1);
  expect(requestRender).not.toHaveBeenCalled();
  expect(scheduler.pending.size).toBe(0);

  iconState.resetSession('ruby');
  expect(renderer.prefix(WIDE)).toEqual({ escape: '', columns: 0 });
  expect(requests.map(r => r.name)).toEqual(['ruby', 'ruby']);
  requests[1]?.resolve();
  await flush();
  expect(renderer.prefix(WIDE).columns).toBe(2);
  expect(unhandled).not.toHaveBeenCalled();
});
