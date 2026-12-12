import { afterEach, beforeEach, expect, mock, spyOn, test } from 'bun:test';
import { dye } from '@0xkahi/cli-dye';
import { deleteKittyImage, encodeKitty, getCapabilities, setCapabilities, visibleWidth } from '@earendil-works/pi-tui';
import { AgentActivityState } from '../../src/extensions/custom-footer/agent-activity-state';
import { AgentDisplayState } from '../../src/extensions/custom-footer/agent-display-state';
import { AnimatedIconState } from '../../src/extensions/custom-footer/animated-icon/animated-icon-state';
import { ANIMATED_ICONS } from '../../src/extensions/custom-footer/animated-icon/icons';
import { AnimatedIconRenderer } from '../../src/extensions/custom-footer/animated-icon/renderer';
import type { AnimatedIconName } from '../../src/extensions/custom-footer/animated-icon/types';
import { CustomFooterComponent } from '../../src/extensions/custom-footer/footer-component';
import { SubscriptionUsageCache } from '../../src/libs/subscription-usage';

let previousCapabilities: ReturnType<typeof getCapabilities>;
const cleanups: Array<() => void> = [];

beforeEach(() => {
  previousCapabilities = getCapabilities();
  setCapabilities({ ...previousCapabilities, images: 'kitty' });
  dye.setEnabled(true);
});

afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  setCapabilities(previousCapabilities);
  dye.setEnabled(undefined);
});

function createFooter(icon?: AnimatedIconName, agentName = false) {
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

function createRenderer(icon?: AnimatedIconName, working = false) {
  const activity = new AgentActivityState();
  const iconState = new AnimatedIconState();
  iconState.resetSession(icon);
  activity.setWorking(working);
  const scheduler = createScheduler();
  const requestRender = mock(() => {});
  const write = mock((_data: string) => {});
  const renderer = new AnimatedIconRenderer({ activity, iconState, requestRender, write, scheduler });
  cleanups.push(() => renderer.dispose());
  return { activity, iconState, scheduler, requestRender, write, renderer };
}

function imageId(line: string): number {
  const match = /^\x1b_G[^;]*,i=(\d+)[,;]/.exec(line);
  if (!match) throw new Error('Expected a Kitty placement with an image ID');
  return Number(match[1]);
}

function placement(icon: AnimatedIconName, frame: number, id: number): string {
  return encodeKitty(ANIMATED_ICONS[icon].frames[frame]!, { columns: 2, rows: 1, imageId: id, moveCursor: false });
}

test('unset icon preserves the first footer line on Kitty', () => {
  expect(dye.strip(createFooter().footer.render(80)[0]!)).toBe('DIR demo \uE0B6\uF418 main\uE0B4 • session-name');
});

test.each([false, true])('Kitty prefixes the path without adding rows (agentName=%s)', agentName => {
  const baseline = createFooter(undefined, agentName).footer.render(80);
  const lines = createFooter('ruby', agentName).footer.render(80);
  const line = lines[0]!;

  expect(line).toBe(`${placement('ruby', 0, imageId(line))}   ${baseline[0]}`);
  expect(dye.strip(baseline[0]!)).toBe(`${agentName ? ' DEFAULT  ' : ''}DIR demo \uE0B6\uF418 main\uE0B4 • session-name`);
  expect(lines.slice(1)).toEqual(baseline.slice(1));
});

test.each([null, 'iterm2'] as const)('preserves the unset output without Kitty support (%s)', images => {
  setCapabilities({ ...previousCapabilities, images });
  expect(createFooter('emerald', true).footer.render(80)).toEqual(createFooter(undefined, true).footer.render(80));
});

test('reserves three columns and truncates the text with the existing ellipsis', () => {
  const { footer, write } = createFooter('diamond');

  const baseline = createFooter().footer;
  expect(footer.render(3)).toEqual(baseline.render(3));
  const line = footer.render(11)[0]!;
  const text = baseline.render(8)[0]!;
  expect(dye.strip(text)).toBe('DIR d...');
  expect(line).toBe(`${placement('diamond', 0, imageId(line))}   ${text}`);
  expect(visibleWidth(line)).toBe(11);
  footer.dispose();
  expect(write.mock.calls).toEqual([[deleteKittyImage(imageId(line))]]);
});

test('an iconless renderer never schedules a timer', () => {
  const { activity, scheduler, renderer, requestRender, write } = createRenderer();
  activity.setWorking(true);
  expect(scheduler.pending.size).toBe(0);
  activity.setWorking(false);
  expect(renderer.prefix()).toBe('');
  expect(requestRender).not.toHaveBeenCalled();
  renderer.dispose();
  expect(write).not.toHaveBeenCalled();
});

test.each([
  ['diamond', 150],
  ['ruby', 100],
  ['dehumidifier', 130],
] as const)('%s cycles on source delays and returns to frame zero on settle', (icon, delayMs) => {
  const { activity, scheduler, renderer, requestRender } = createRenderer(icon);
  const first = renderer.prefix();
  const id = imageId(first);
  expect(first).toBe(placement(icon, 0, id));
  expect(scheduler.pending.size).toBe(0);
  expect(requestRender).not.toHaveBeenCalled();

  activity.setWorking(true);
  const count = ANIMATED_ICONS[icon].frames.length;
  for (let tick = 1; tick <= count; tick++) {
    expect([...scheduler.pending.values()].map(timer => timer.delayMs)).toEqual([delayMs]);
    scheduler.tick();
    expect(renderer.prefix()).toBe(placement(icon, tick % count, id));
    if (tick < count) expect(renderer.prefix()).not.toBe(first);
  }
  expect(renderer.prefix()).toBe(first);
  expect(requestRender).toHaveBeenCalledTimes(count);

  scheduler.tick();
  requestRender.mockClear();
  activity.setWorking(false);
  expect(scheduler.pending.size).toBe(0);
  expect(requestRender).toHaveBeenCalledTimes(1);
  expect(renderer.prefix()).toBe(first);
});

test('a renderer created while working starts immediately and restarts at frame zero when the icon changes', () => {
  const { activity, iconState, scheduler, renderer, requestRender } = createRenderer('ruby', true);
  expect(scheduler.pending.size).toBe(1);
  scheduler.tick();
  const id = imageId(renderer.prefix());
  expect(renderer.prefix()).toBe(placement('ruby', 1, id));

  requestRender.mockClear();
  iconState.resetSession('diamond');
  expect(activity.isWorking()).toBe(true);
  expect(requestRender).toHaveBeenCalledTimes(1);
  expect(renderer.prefix()).toBe(placement('diamond', 0, id));
  expect([...scheduler.pending.values()].map(timer => timer.delayMs)).toEqual([150]);
  scheduler.tick();
  expect(renderer.prefix()).toBe(placement('diamond', 1, id));

  requestRender.mockClear();
  iconState.resetSession(undefined);
  expect(requestRender).toHaveBeenCalledTimes(1);
  expect(scheduler.pending.size).toBe(0);
  expect(renderer.prefix()).toBe('');
});

test('a session reset after settling shows the new icon without scheduling a timer', () => {
  const { activity, iconState, scheduler, renderer, requestRender } = createRenderer('ruby', true);
  scheduler.tick();
  const id = imageId(renderer.prefix());

  activity.setWorking(false);
  requestRender.mockClear();
  iconState.resetSession('diamond');
  expect(requestRender).toHaveBeenCalledTimes(1);
  expect(scheduler.pending.size).toBe(0);
  expect(renderer.prefix()).toBe(placement('diamond', 0, id));
});

test('disposing stops animation, unsubscribes, and deletes the placed image once', () => {
  const { activity, iconState, scheduler, renderer, requestRender, write } = createRenderer('ruby', true);
  const id = imageId(renderer.prefix());
  expect(scheduler.pending.size).toBe(1);

  renderer.dispose();
  renderer.dispose();
  activity.setWorking(false);
  iconState.resetSession('diamond');
  activity.setWorking(true);
  expect(scheduler.pending.size).toBe(0);
  expect(renderer.prefix()).toBe('');
  expect(requestRender).not.toHaveBeenCalled();
  expect(write.mock.calls).toEqual([[deleteKittyImage(id)]]);
});

test('runtime disable clears animation and deletes the image before restoring the default footer', () => {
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
