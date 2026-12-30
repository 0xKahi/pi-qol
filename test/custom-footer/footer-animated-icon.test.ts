import { afterEach, beforeAll, beforeEach, expect, mock, spyOn, test } from 'bun:test';
import { dye } from '@0xkahi/cli-dye';
import {
  type Component,
  deleteKittyImage,
  encodeKitty,
  getCapabilities,
  setCapabilities,
  type Terminal,
  TuiAltScreen,
  VStack,
  visibleWidth,
} from '@earendil-works/pi-tui';
import { AgentActivityState } from '../../src/extensions/custom-footer/agent-activity-state';
import { AgentDisplayState } from '../../src/extensions/custom-footer/agent-display-state';
import { AnimatedIconState } from '../../src/extensions/custom-footer/animated-icon/animated-icon-state';
import { type AnimatedIconRegistry, animatedIcons } from '../../src/extensions/custom-footer/animated-icon/icons';
import { AnimatedIconRenderer } from '../../src/extensions/custom-footer/animated-icon/renderer';
import { ANIMATED_ICON_NAMES, type AnimatedIconFrames, type AnimatedIconName } from '../../src/extensions/custom-footer/animated-icon/types';
import { CustomFooterComponent } from '../../src/extensions/custom-footer/footer-component';
import { SubscriptionUsageCache } from '../../src/libs/subscription-usage';
import { createComponent, harness, startSession } from './fixtures/footer-harness';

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

function createFooter(
  icon?: AnimatedIconName,
  agentName = false,
  icons?: AnimatedIconRegistry,
  tuiExtra: Record<string, unknown> = {},
  realTui?: unknown,
) {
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
    tui: realTui ?? { requestRender, terminal: { write }, ...tuiExtra },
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
  extra: {
    fullscreen?: () => boolean;
    rows?: () => number;
    screenLines?: () => readonly string[] | undefined;
    icons?: AnimatedIconRegistry;
  } = {},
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

/** Models Pi's fullscreen screen: renders can be measured and discarded; only commit() updates the snapshot. */
function createScreen(initial: string[] = []) {
  let committed = initial;
  return {
    lines: () => committed,
    /** Pi displayed these rendered footer lines. */
    commit(...rendered: string[]) {
      committed = rendered.map(output => `${output} footer`);
    },
    reset() {
      committed = [];
    },
  };
}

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
  ['glass', 100],
  ['ruby', 100],
  ['megamind', 100],
  ['pearl', 100],
  ['earth', 100],
  ['sun', 100],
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

test.each([
  ['megamind', 15],
  ['earth', 72],
  ['sun', 72],
] as const)('native %s uploads %i frames at 100 ms, loops while working and stops on the first frame when idle', (icon, count) => {
  useNativeTerminal();
  const { activity, scheduler, renderer } = createRenderer(icon);
  const idle = renderer.prefix(WIDE).escape;
  expect(framesOf(icon).frames).toHaveLength(count);
  expect(idle.match(/a=f,/g)).toHaveLength(count - 1);
  expect(idle.match(/z=100[,;]/g)).toHaveLength(count);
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

const fullscreenRig = (screen: ReturnType<typeof createScreen>, extra: Parameters<typeof createRenderer>[2] = {}) => ({
  fullscreen: () => true,
  rows: () => 24,
  screenLines: screen.lines,
  ...extra,
});

/** Render and let Pi display (commit) the result. */
function display(screen: ReturnType<typeof createScreen>, renderer: AnimatedIconRenderer, width = WIDE): string {
  const output = renderer.prefix(width).escape;
  screen.commit(output);
  return output;
}

test('native fullscreen reuses placements only at unchanged width, height and mode', () => {
  useNativeTerminal();
  let fullscreen = true;
  let rows = 24;
  const screen = createScreen();
  const { activity, scheduler, renderer } = createRenderer('ruby', false, fullscreenRig(screen, { fullscreen: () => fullscreen, rows: () => rows }));
  const first = display(screen, renderer);
  expect(first).toContain('a=f');
  const placed = display(screen, renderer);
  expect(placed).toContain('a=p');
  expect(placed).not.toContain('f=100');
  expect(placed).not.toContain('a=f');

  activity.setWorking(true);
  const working = display(screen, renderer);
  expect(working).toContain('a=p');
  expect(working).toContain('a=a,s=3,v=1');

  expect(display(screen, renderer, WIDE + 1)).toContain('a=f');
  expect(display(screen, renderer, WIDE + 1)).toContain('a=p');
  rows = 30;
  expect(display(screen, renderer, WIDE + 1)).toContain('a=f');
  expect(display(screen, renderer, WIDE + 1)).toContain('a=p');

  fullscreen = false;
  expect(display(screen, renderer, WIDE + 1)).toContain('a=f');
  expect(display(screen, renderer, WIDE + 1)).toContain('a=f');
  fullscreen = true;
  expect(display(screen, renderer, WIDE + 1)).toContain('a=f');
  expect(display(screen, renderer, WIDE + 1)).toContain('a=p');

  renderer.invalidate();
  expect(display(screen, renderer, WIDE + 1)).toContain('a=f');
  expect(display(screen, renderer, WIDE + 1)).toContain('a=p');

  screen.reset();
  expect(display(screen, renderer, WIDE + 1)).toContain('a=f');
  expect(display(screen, renderer, WIDE + 1)).toContain('a=p');
  expect(scheduler.pending.size).toBe(0);
});

test('native animation re-uploads on invalidate, icon change, and after being hidden', () => {
  useNativeTerminal();
  const screen = createScreen();
  const { iconState, renderer, requestRender } = createRenderer('ruby', false, fullscreenRig(screen));
  const first = display(screen, renderer);
  expect(display(screen, renderer)).toContain('a=p');

  renderer.invalidate();
  expect(display(screen, renderer)).toContain('a=f');
  expect(display(screen, renderer)).toContain('a=p');

  iconState.resetSession('diamond');
  expect(requestRender).toHaveBeenCalledTimes(1);
  const changed = display(screen, renderer);
  expect(changed).toContain('a=f');
  expect(changed).not.toBe(first);

  expect(renderer.prefix(3).escape).toBe(deleteKittyImage(imageId(changed)));
  expect(display(screen, renderer)).toContain('a=f');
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

function mockTimers() {
  const scheduler = createScheduler();
  const setTimeoutMock = spyOn(globalThis, 'setTimeout').mockImplementation(scheduler.setTimeout as typeof setTimeout);
  const clearTimeoutMock = spyOn(globalThis, 'clearTimeout').mockImplementation(scheduler.clearTimeout);
  cleanups.push(() => {
    setTimeoutMock.mockRestore();
    clearTimeoutMock.mockRestore();
  });
  return scheduler;
}

test('mounted icon command gates loads, ignores stale results and stops playback on off or session reset', async () => {
  const scheduler = mockTimers();
  const usage = new SubscriptionUsageCache();
  spyOn(usage, 'ensureFresh').mockReturnValue(undefined);
  const app = harness(usage);
  const { component, renders, agentActivityState } = createComponent(startSession(app).getFactory()!);
  cleanups.push(() => component.dispose());
  const { icons, requests } = createControlledRegistry();
  const get = spyOn(animatedIcons, 'get').mockImplementation(icons.get);
  const load = spyOn(animatedIcons, 'load').mockImplementation(icons.load);
  cleanups.push(() => {
    get.mockRestore();
    load.mockRestore();
  });
  const plain = component.render(80)[0];
  app.emit('agent_start');
  setCapabilities({ ...previousCapabilities, images: null });
  await app.select('ruby');
  expect(component.render(80)[0]).toBe(plain);
  setCapabilities({ ...previousCapabilities, images: 'kitty' });
  await app.select('sun');
  component.render(3);
  expect(requests).toHaveLength(0);
  expect(component.render(80)[0]).toBe(plain);
  await app.select('earth');
  expect(component.render(80)[0]).toBe(plain);
  expect(requests.map(r => r.name)).toEqual(['sun', 'earth']);
  get.mockRestore();
  const before = renders();
  requests[0]!.resolve();
  await requests[0]!.promise;
  expect(renders()).toBe(before);
  expect(scheduler.pending.size).toBe(0);
  requests[1]!.resolve();
  await requests[1]!.promise;
  expect(renders()).toBe(before + 1);
  const line = component.render(80)[0]!;
  expect(line).toContain(framesOf('earth').frames[0]!);
  expect([...scheduler.pending.values()].map(t => t.delayMs)).toEqual([100]);
  await app.select('diamond');
  expect(scheduler.pending.size).toBe(0);
  const id = imageId(component.render(80)[0]!);
  expect([...scheduler.pending.values()].map(t => t.delayMs)).toEqual([150]);
  await app.select('off');
  expect(agentActivityState.isWorking()).toBe(true);
  expect(scheduler.pending.size).toBe(0);
  expect(component.render(80)[0]?.replace(deleteKittyImage(id), '')).toBe(plain);
  await app.select('sun');
  component.render(80);
  startSession(app);
  expect(scheduler.pending.size).toBe(0);
  component.render(80);
  expect(component.render(80)[0]).toBe(plain);
});

test('mounted fullscreen command replays a discarded replacement until displayed', async () => {
  useNativeTerminal();
  const scheduler = mockTimers();
  const app = harness();
  let screen: string[] = [];
  const { component, write } = createComponent(startSession(app).getFactory()!, {
    mode: 'fullscreen',
    getScreenLines: () => screen,
  });
  cleanups.push(() => component.dispose());
  await app.select('ruby');
  screen = component.render(80);
  app.emit('agent_start');
  await app.select('earth');
  const discarded = component.render(80)[0]!;
  expect(discarded).toContain('a=f');
  expect(discarded).toContain('a=a,s=3');
  screen = component.render(80);
  expect(screen[0]).toBe(discarded);
  expect(component.render(80)[0]).not.toContain('a=f');
  expect(scheduler.pending.size).toBe(0);
  component.dispose();
  expect(write.mock.calls).toEqual([[deleteKittyImage(imageId(discarded))]]);
});

test('runtime disable clears animation and deletes the image before restoring the default footer', async () => {
  const scheduler = mockTimers();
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
  const screen = createScreen();
  const { activity, scheduler, renderer, requestRender } = createRenderer('ruby', false, fullscreenRig(screen, { icons }));
  expect(renderer.prefix(WIDE)).toEqual({ escape: '', columns: 0 });
  activity.setWorking(true);
  activity.setWorking(false);
  expect(requestRender).not.toHaveBeenCalled();

  requests[0]?.resolve();
  await flush();
  expect(requestRender).toHaveBeenCalledTimes(1);
  const first = display(screen, renderer);
  expect(first).toContain('a=f');
  expect(first).toContain('a=a,s=1,c=1');
  const reused = display(screen, renderer);
  expect(reused).toContain('a=p');
  expect(reused).not.toContain('a=f');
  activity.setWorking(true);
  expect(display(screen, renderer)).toContain('a=a,s=3,v=1');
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

test('fullscreen discarded renders on a nonempty screen keep uploading until a render is committed', () => {
  useNativeTerminal();
  const screen = createScreen(['previous output']);
  const { renderer, scheduler, requestRender } = createRenderer('ruby', false, fullscreenRig(screen));
  const measured = renderer.prefix(WIDE).escape;
  expect(measured).toContain('a=f');
  expect(renderer.prefix(WIDE).escape).toBe(measured);
  expect(renderer.prefix(WIDE).escape).toBe(measured);
  expect(measured.match(/a=f,/g)).toHaveLength(framesOf('ruby').frames.length - 1);
  expect(measured).toContain('a=a,s=1,c=1');
  expect(measured).not.toContain('a=p');

  screen.commit(measured);
  const next = renderer.prefix(WIDE).escape;
  expect(next).toContain('a=p');
  expect(next).not.toContain('a=f');
  expect(scheduler.pending.size).toBe(0);
  expect(requestRender).not.toHaveBeenCalled();
});

test('fullscreen frames that finish loading while working are uploaded in the first displayed render', async () => {
  useNativeTerminal();
  const { icons, requests } = createControlledRegistry();
  const screen = createScreen(['previous output']);
  const { activity, renderer } = createRenderer('ruby', true, fullscreenRig(screen, { icons }));
  expect(renderer.prefix(WIDE)).toEqual({ escape: '', columns: 0 });
  requests[0]?.resolve();
  await flush();

  const first = renderer.prefix(WIDE).escape;
  expect(first).toContain('a=f');
  expect(first).toContain('a=a,s=3,v=1');
  expect(renderer.prefix(WIDE).escape).toBe(first);

  screen.commit(first);
  const reused = renderer.prefix(WIDE).escape;
  expect(reused).toContain('a=p');
  expect(reused).not.toContain('a=f');
  expect(reused).toContain('a=a,s=3,v=1');

  activity.setWorking(false);
  expect(renderer.prefix(WIDE).escape).toContain('a=a,s=1,c=1');
});

test('footer passes the fullscreen snapshot so discarded renders still upload', () => {
  useNativeTerminal();
  const screen = createScreen(['previous output']);
  const { footer } = createFooter('ruby', false, undefined, {
    mode: 'fullscreen',
    getScreenLines: screen.lines,
    terminal: { rows: 24, write: () => {} },
  });
  const first = footer.render(WIDE)[0] as string;
  expect(first).toContain('a=f');
  expect(footer.render(WIDE)[0]).toBe(first);
  screen.commit(first);
  const next = footer.render(WIDE)[0] as string;
  expect(next).toContain('a=p');
  expect(next).not.toContain('a=f');
});

test('an empty screen confirms the first committed upload and then reuses it', () => {
  useNativeTerminal();
  const screen = createScreen();
  const { activity, renderer, scheduler, requestRender } = createRenderer('ruby', false, fullscreenRig(screen));
  const first = renderer.prefix(WIDE).escape;
  expect(renderer.prefix(WIDE).escape).toBe(first);
  expect(first).toContain('a=f');

  screen.commit(first);
  for (const working of [false, true, false]) {
    activity.setWorking(working);
    const next = display(screen, renderer);
    expect(next).toContain('a=p');
    expect(next).not.toContain('a=f');
  }
  expect(scheduler.pending.size).toBe(0);
  // Only the two real activity transitions request repaints; confirmation adds none.
  expect(requestRender).toHaveBeenCalledTimes(2);
});

test('an unavailable snapshot uploads on every eligible render without timers or extra repaints', () => {
  useNativeTerminal();
  const { activity, renderer, scheduler, requestRender } = createRenderer('ruby', false, {
    fullscreen: () => true,
    rows: () => 24,
    screenLines: () => undefined,
  });
  for (let i = 0; i < 3; i++) {
    const output = renderer.prefix(WIDE).escape;
    expect(output).toContain('a=f');
    expect(output).not.toContain('a=p');
  }
  activity.setWorking(true);
  requestRender.mockClear();
  for (let i = 0; i < 3; i++) expect(renderer.prefix(WIDE).escape).toContain('a=f');
  expect(scheduler.pending.size).toBe(0);
  expect(requestRender).not.toHaveBeenCalled();
});

type InvalidationContext = {
  renderer: AnimatedIconRenderer;
  screen: ReturnType<typeof createScreen>;
  state: { rows: number; fullscreen: boolean; width: number };
  iconState: AnimatedIconState;
};

const invalidations: Array<[string, (ctx: InvalidationContext) => void]> = [
  [
    'width change',
    ({ state }) => {
      state.width += 1;
    },
  ],
  [
    'row change',
    ({ state }) => {
      state.rows += 1;
    },
  ],
  [
    're-entering fullscreen',
    ({ state, renderer }) => {
      state.fullscreen = false;
      renderer.prefix(state.width);
      state.fullscreen = true;
    },
  ],
  ['hiding the icon', ({ renderer, screen }) => screen.commit(renderer.prefix(3).escape)],
  ['icon change', ({ iconState }) => iconState.resetSession('diamond')],
  ['explicit invalidation', ({ renderer }) => renderer.invalidate()],
  ['screen reset', ({ screen }) => screen.reset()],
  ['clear', ({ renderer }) => renderer.clear()],
];

test.each(invalidations)('after %s, a discarded replacement does not count as the upload', (_name, invalidate) => {
  useNativeTerminal();
  const screen = createScreen();
  const state = { rows: 24, fullscreen: true, width: WIDE };
  const { renderer, iconState } = createRenderer(
    'ruby',
    false,
    fullscreenRig(screen, { fullscreen: () => state.fullscreen, rows: () => state.rows }),
  );
  display(screen, renderer);
  expect(display(screen, renderer)).toContain('a=p');

  invalidate({ renderer, screen, state, iconState });
  const discarded = renderer.prefix(state.width).escape;
  expect(discarded).toContain('a=f');
  const retried = renderer.prefix(state.width).escape;
  expect(retried).toContain('a=f');
  expect(retried).toContain('a=a,s=1,c=1');

  const shown = renderer.prefix(state.width).escape;
  screen.commit(shown);
  expect(shown).toContain('a=f');
  expect(renderer.prefix(state.width).escape).toContain('a=p');
});

function ids(output: string): Set<number> {
  return new Set([...output.matchAll(/_G[^;\\]*?\bi=(\d+)/g)].map(match => Number(match[1])));
}

test('invalidated idle, discarded working, then idle never confirms from the unchanged previous output', () => {
  useNativeTerminal();
  const screen = createScreen();
  const { activity, renderer } = createRenderer('ruby', false, fullscreenRig(screen));
  const idle = display(screen, renderer);
  // Confirmed, but Pi keeps the original upload on screen (placement output is not committed).
  expect(renderer.prefix(WIDE).escape).toContain('a=p');
  const [oldId] = [...ids(idle)];

  renderer.invalidate();
  activity.setWorking(true);
  const discardedWorking = renderer.prefix(WIDE).escape;
  expect(discardedWorking).toContain('a=a,s=3,v=1');
  expect(discardedWorking).toContain(`i=${oldId}`);
  activity.setWorking(false);

  // Screen still holds the old idle bytes: the identical sequence must not count as the new upload.
  const replacement = renderer.prefix(WIDE).escape;
  expect(replacement).toContain('a=f');
  expect(replacement).toContain('a=a,s=1,c=1');
  expect(replacement).toContain(deleteKittyImage(oldId as number));
  const newIds = [...ids(replacement)].filter(id => id !== oldId);
  expect(newIds).toHaveLength(1);
  expect(replacement).not.toContain(idle);
  expect(placementIds(replacement, oldId as number)).toBe(false);

  // Retries keep the same fresh slot and nothing stale confirms it.
  expect(renderer.prefix(WIDE).escape).toBe(replacement);
  screen.commit(replacement);
  const confirmed = renderer.prefix(WIDE).escape;
  expect(confirmed).toContain('a=p');
  expect(confirmed).toContain(`i=${newIds[0]}`);
  expect(confirmed).not.toContain('a=f');
  expect(confirmed).not.toContain('a=d');
});

/** True when the escape transmits or places an image with the given ID (deletions excluded). */
function placementIds(output: string, id: number): boolean {
  return output.replace(deleteKittyImage(id), '').includes(`i=${id}`);
}

function deletedIds(output: string): number[] {
  return [...output.matchAll(/a=d,d=I,i=(\d+)/g)].map(match => Number(match[1]));
}

test('multiple discarded rotations keep every outstanding deletion until the screen shows them', () => {
  useNativeTerminal();
  const screen = createScreen();
  const { activity, renderer } = createRenderer('ruby', false, fullscreenRig(screen));
  const original = display(screen, renderer);
  const [id0] = [...ids(original)] as [number];
  renderer.prefix(WIDE);

  // First replacement collides with the displayed upload and is discarded.
  renderer.invalidate();
  activity.setWorking(true);
  renderer.prefix(WIDE);
  activity.setWorking(false);
  const first = renderer.prefix(WIDE).escape;
  const [id1] = [...ids(first)].filter(id => id !== id0) as [number];
  expect(deletedIds(first)).toEqual([id0]);

  // Pi displays the upload but not its cleanup; the next replacement must still carry both deletions.
  const uploadOnly = first.replace(deleteKittyImage(id0), '');
  screen.commit(uploadOnly);
  renderer.prefix(WIDE);
  renderer.invalidate();
  activity.setWorking(true);
  renderer.prefix(WIDE);
  activity.setWorking(false);
  const second = renderer.prefix(WIDE).escape;
  const id2 = [...ids(second)].find(id => id !== id0 && id !== id1) as number;
  expect(id2).toBeDefined();
  expect(deletedIds(second).sort()).toEqual([id0, id1].sort());
  expect(deletedIds(second)).not.toContain(id2);
  expect(renderer.prefix(WIDE).escape).toBe(second);

  screen.commit(second);
  const confirmed = renderer.prefix(WIDE).escape;
  expect(confirmed).toContain('a=p');
  expect(deletedIds(confirmed)).toEqual([]);
});

test('discarded hide output is replayed and a returning icon never deletes its new image', () => {
  useNativeTerminal();
  const screen = createScreen();
  const { renderer, write } = createRenderer('ruby', false, fullscreenRig(screen));
  const [oldId] = [...ids(display(screen, renderer))] as [number];
  display(screen, renderer);

  const hidden = renderer.prefix(3).escape;
  expect(hidden).toBe(deleteKittyImage(oldId));
  expect(renderer.prefix(3).escape).toBe(hidden);
  expect(renderer.prefix(0).escape).toBe(hidden);

  // Returning before the deletion is displayed carries it, without touching the new image.
  const shown = renderer.prefix(WIDE).escape;
  expect(deletedIds(shown)).toEqual([oldId]);
  const [newId] = [...ids(shown)].filter(id => id !== oldId) as [number];
  expect(newId).toBeDefined();
  expect(placementIds(shown, oldId)).toBe(false);

  screen.commit(shown);
  expect(renderer.prefix(3).escape).toBe(deleteKittyImage(newId));
  screen.commit(deleteKittyImage(newId));
  expect(renderer.prefix(3).escape).toBe('');
  expect(write).not.toHaveBeenCalled();
});

test.each(['clear', 'dispose'] as const)('%s while a replacement is pending releases the active and retired images together', method => {
  useNativeTerminal();
  const screen = createScreen();
  const { activity, renderer, write } = createRenderer('ruby', false, fullscreenRig(screen));
  const [id0] = [...ids(display(screen, renderer))] as [number];
  renderer.prefix(WIDE);
  renderer.invalidate();
  activity.setWorking(true);
  renderer.prefix(WIDE);
  activity.setWorking(false);
  const pending = renderer.prefix(WIDE).escape;
  const [id1] = [...ids(pending)].filter(id => id !== id0) as [number];

  renderer[method]();
  expect(write).toHaveBeenCalledTimes(1);
  expect(deletedIds(write.mock.calls[0]?.[0] as string).sort()).toEqual([id0, id1].sort());
  renderer.dispose();
  expect(write).toHaveBeenCalledTimes(1);
  if (method === 'clear') expect(renderer.prefix(3).escape).toBe('');
});

test('native, timer, native at the same layout uploads completely before placement-only playback', () => {
  useNativeTerminal();
  const screen = createScreen();
  const { activity, renderer, scheduler } = createRenderer('ruby', false, fullscreenRig(screen));
  display(screen, renderer);
  expect(display(screen, renderer)).toContain('a=p');

  // Same layout, but the terminal now only supports timer-based placement.
  delete process.env.KITTY_WINDOW_ID;
  process.env.TERM_PROGRAM = 'wezterm';
  const timer = display(screen, renderer);
  expect(timer).not.toContain('a=f');
  expect(timer).not.toContain('a=p');
  activity.setWorking(true);
  expect(scheduler.pending.size).toBe(1);

  useNativeTerminal();
  let upload = '';
  expect(() => {
    upload = display(screen, renderer);
  }).not.toThrow();
  expect(upload).toContain('a=f');
  expect(upload).toContain('a=a,s=3,v=1');
  const reused = display(screen, renderer);
  expect(reused).toContain('a=p');
  expect(reused).not.toContain('a=f');
});

/** Native fullscreen rig whose retired deletion (the old image) is outstanding because the replacement was discarded. */
function outstandingRetirement() {
  useNativeTerminal();
  const screen = createScreen();
  const state = { snapshot: true, fullscreen: true };
  const rig = createRenderer('ruby', false, {
    fullscreen: () => state.fullscreen,
    rows: () => 24,
    screenLines: () => (state.snapshot ? screen.lines() : undefined),
  });
  const [oldId] = [...ids(display(screen, rig.renderer))] as [number];
  rig.renderer.prefix(WIDE);
  rig.renderer.invalidate();
  rig.activity.setWorking(true);
  rig.renderer.prefix(WIDE);
  rig.activity.setWorking(false);
  const replacement = rig.renderer.prefix(WIDE).escape;
  expect(deletedIds(replacement)).toEqual([oldId]);
  return { ...rig, screen, state, oldId, replacement };
}

test('native fullscreen without a snapshot keeps outstanding and hide deletions until teardown', () => {
  const { renderer, write, state, oldId, replacement } = outstandingRetirement();
  const [newId] = [...ids(replacement)].filter(id => id !== oldId) as [number];
  state.snapshot = false;

  for (let i = 0; i < 2; i++) {
    const unavailable = renderer.prefix(WIDE).escape;
    expect(unavailable).toContain('a=f');
    expect(deletedIds(unavailable)).toEqual([oldId]);
  }
  for (let i = 0; i < 2; i++) {
    const hidden = renderer.prefix(3).escape;
    expect(deletedIds(hidden).sort()).toEqual([oldId, newId].sort());
  }
  // The hidden slot stays outstanding too, so a later teardown releases everything exactly once.
  renderer.clear();
  expect(write).toHaveBeenCalledTimes(1);
  expect(deletedIds(write.mock.calls[0]?.[0] as string).sort()).toEqual([oldId, newId].sort());
});

test('timer and regular-screen output keep outstanding retired cleanup until it is displayed', () => {
  const { renderer, screen, state, oldId, activity } = outstandingRetirement();
  state.snapshot = false;
  state.fullscreen = false;

  // Regular-screen native replacement.
  for (let i = 0; i < 2; i++) expect(deletedIds(renderer.prefix(WIDE).escape)).toEqual([oldId]);

  // Timer-based replacement.
  delete process.env.KITTY_WINDOW_ID;
  process.env.TERM_PROGRAM = 'wezterm';
  for (let i = 0; i < 2; i++) expect(deletedIds(renderer.prefix(WIDE).escape)).toEqual([oldId]);
  activity.setWorking(false);
  expect(deletedIds(renderer.prefix(3).escape)).toContain(oldId);
  expect(deletedIds(renderer.prefix(3).escape)).toEqual([oldId]);

  // A snapshot that shows the cleanup finally settles it.
  state.snapshot = true;
  screen.commit(deleteKittyImage(oldId));
  expect(deletedIds(renderer.prefix(WIDE).escape)).toEqual([]);
  expect(deletedIds(renderer.prefix(3).escape)).not.toContain(oldId);
});

function createFakeTerminal(columns = 100, rows = 24) {
  const writes: string[] = [];
  const terminal: Terminal = {
    start: () => {},
    stop: () => {},
    drainInput: async () => {},
    write: data => void writes.push(data),
    columns,
    rows,
    kittyProtocolActive: false,
    moveBy: () => {},
    hideCursor: () => {},
    showCursor: () => {},
    clearLine: () => {},
    clearFromCursor: () => {},
    clearScreen: () => {},
    setTitle: () => {},
    setProgress: () => {},
    setProgramStatus: () => {},
  };
  return { terminal, writes };
}

test('real TuiAltScreen uploads the complete animation in the first displayed footer, then reuses it', () => {
  useNativeTerminal();
  const { terminal, writes } = createFakeTerminal();
  const tui = new TuiAltScreen(terminal);
  const { footer, activity } = createFooter('ruby', false, undefined, {}, tui);
  tui.start();
  cleanups.push(() => tui.stop());

  let footerRenders = 0;
  const countedFooter: Component = {
    render: width => {
      footerRenders++;
      return footer.render(width);
    },
    invalidate: () => footer.invalidate(),
  };
  const body: Component = { render: () => ['transcript line one', 'transcript line two'], invalidate: () => {} };
  const footerContainer = new VStack([]);
  const dock = new VStack([{ component: footerContainer, basis: 'auto' }]);
  tui.setLayoutRoot(
    new VStack([
      { component: body, grow: 1 },
      { component: dock, basis: 'auto' },
    ]),
  );
  const doRender = () => (tui as unknown as { doRender(): void }).doRender();

  // Nonempty screen without the footer.
  doRender();
  expect(tui.getScreenLines().some(line => line.includes('transcript'))).toBe(true);

  footerContainer.addChild(countedFooter);
  tui.requestRender();
  const before = writes.length;
  doRender();
  expect(footerRenders).toBeGreaterThanOrEqual(2); // measurement and paint
  const first = writes.slice(before).join('');
  const frameCount = framesOf('ruby').frames.length;
  expect(first).toContain('a=T');
  expect(first.match(/a=f,/g)).toHaveLength(frameCount - 1);
  expect(first).toContain('a=a,s=1,c=1');

  // Playback changes after the displayed upload are placement-only.
  for (const working of [true, false, true]) {
    activity.setWorking(working);
    const mark = writes.length;
    doRender();
    const next = writes.slice(mark).join('');
    expect(next).toContain('a=p');
    expect(next).toContain(working ? 'a=a,s=3,v=1' : 'a=a,s=1,c=1');
    expect(next).not.toContain('a=f');
    expect(next).not.toContain('a=T');
  }
});
