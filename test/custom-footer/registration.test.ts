import { describe, expect, mock, spyOn, test } from 'bun:test';
import { deleteKittyImage, getCapabilities, setCapabilities } from '@earendil-works/pi-tui';
import { SET_AGENT_NAME_EVENT_ID } from '../../src/constants';
import { animatedIcons } from '../../src/extensions/custom-footer/animated-icon/icons';
import { ANIMATED_ICON_NAMES } from '../../src/extensions/custom-footer/animated-icon/types';
import { SubscriptionUsageCache } from '../../src/libs/subscription-usage';
import { createComponent, harness, startSession } from './fixtures/footer-harness';

describe('custom footer registration', () => {
  test('completes only matching arguments and reports disabled without loading frames', async () => {
    const app = harness();
    app.setEnabled(false);
    const load = spyOn(animatedIcons, 'load');
    try {
      expect(startSession(app).getFactory()).toBeUndefined();
      const choices = [...ANIMATED_ICON_NAMES, 'random', 'off'];
      expect(await app.complete('')).toEqual(choices.map(value => ({ value, label: value })));
      expect(await app.complete('ear')).toEqual([{ value: 'earth', label: 'earth' }]);
      expect(await app.complete('ruby ')).toEqual([]);
      await app.select('earth');
      expect(app.notify.mock.calls[0]?.[0]).toContain('disabled');
      expect(load).not.toHaveBeenCalled();
    } finally {
      load.mockRestore();
    }
  });

  test('accepts only one exact argument and never changes the configured default', async () => {
    const app = harness();
    app.setAnimatedIcon('diamond');
    const { component, animatedIconState } = createComponent(startSession(app).getFactory()!);
    try {
      for (const name of ANIMATED_ICON_NAMES) {
        await app.select(`  ${name}  `);
        expect(animatedIconState.getIcon()).toBe(name);
      }
      await app.select('off');
      expect(animatedIconState.getIcon()).toBeUndefined();
      await app.select('random');
      const selected = animatedIconState.getIcon();
      expect(ANIMATED_ICON_NAMES).toContain(selected!);
      expect(app.notify).not.toHaveBeenCalled();
      for (const invalid of ['', '  ', 'ear', 'RUBY', 'earth off', 'unknown', 'coin', 'dehumidifier', 'pmux-bot-type']) {
        app.notify.mockClear();
        await app.select(invalid);
        expect(app.notify.mock.calls[0]?.[0]).toContain('Usage: /pi-qol-footer-icon');
        expect(animatedIconState.getIcon()).toBe(selected);
      }
      startSession(app);
      expect(animatedIconState.getIcon()).toBe('diamond');
    } finally {
      component.dispose();
    }
  });

  test('tracks work until the agent settles or the session shuts down', () => {
    const app = harness();
    const mounted = createComponent(startSession(app).getFactory()!);
    const state = mounted.agentActivityState;

    expect(state.isWorking()).toBe(false);
    app.emit('agent_start');
    expect(state.isWorking()).toBe(true);
    app.emit('agent_end');
    expect(state.isWorking()).toBe(true);
    app.emit('agent_settled');
    expect(state.isWorking()).toBe(false);

    app.emit('agent_start');
    expect(state.isWorking()).toBe(true);
    app.emit('session_shutdown');
    expect(state.isWorking()).toBe(false);
    mounted.component.dispose();
  });

  test('session_shutdown clears a placed provider icon', async () => {
    const usageCache = new SubscriptionUsageCache({
      api: { fetchUsage: async () => ({ status: 'ok', label: 'OC-GO', windows: [{ label: '5h', usedPercent: 25 }] }) },
      now: () => 0,
    });
    usageCache.refresh('opencode-go');
    await Bun.sleep(0);
    const app = harness(usageCache);
    const factory = startSession(app).getFactory();
    if (!factory) throw new Error('Expected the custom footer factory');

    const { component, write } = createComponent(factory);
    const capabilities = getCapabilities();
    setCapabilities({ ...capabilities, images: 'kitty' });
    try {
      const statsLine = component.render(80)[1];
      expect(statsLine).toContain('\x1b_G');
      const id = statsLine?.match(/,i=(\d+)[,;]/)?.[1];
      if (!id) throw new Error('Expected a Kitty placement with an image ID');
      app.emit('session_shutdown');
      expect(write.mock.calls).toEqual([[deleteKittyImage(Number(id))]]);
    } finally {
      component.dispose();
      setCapabilities(capabilities);
    }
  });

  test('session_shutdown clears images before marking idle so no render is requested while working', async () => {
    await animatedIcons.load('ruby');
    const app = harness();
    app.setAnimatedIcon('ruby');
    const factory = startSession(app).getFactory();
    if (!factory) throw new Error('Expected the custom footer factory');

    const { component, write, renders } = createComponent(factory);
    const capabilities = getCapabilities();
    setCapabilities({ ...capabilities, images: 'kitty' });
    try {
      const pathLine = component.render(80)[0];
      const id = pathLine?.match(/,i=(\d+)[,;]/)?.[1];
      if (!id) throw new Error('Expected an animated icon placement');
      app.emit('agent_start');
      const rendersBeforeShutdown = renders();
      app.emit('session_shutdown');
      expect(write.mock.calls).toEqual([[deleteKittyImage(Number(id))]]);
      expect(renders()).toBe(rendersBeforeShutdown);
    } finally {
      component.dispose();
      setCapabilities(capabilities);
    }
  });

  test('selects megamind directly when configured', () => {
    const app = harness();
    app.setAnimatedIcon('megamind');
    const mounted = createComponent(startSession(app).getFactory()!);
    expect(mounted.animatedIconState.getIcon()).toBe('megamind');
    mounted.component.dispose();
  });

  test('starts idle with the configured icon even if the footer is already installed or disabled', () => {
    const app = harness();
    app.setAnimatedIcon('ruby');
    const mounted = createComponent(startSession(app).getFactory()!);
    const { agentActivityState, animatedIconState } = mounted;
    expect(animatedIconState.getIcon()).toBe('ruby');

    app.emit('agent_start');
    app.setAnimatedIcon('emerald');
    expect(startSession(app).getFactory()).toBeUndefined();
    expect(agentActivityState.isWorking()).toBe(false);
    expect(animatedIconState.getIcon()).toBe('emerald');

    app.emit('agent_start');
    app.setEnabled(false);
    app.setAnimatedIcon(undefined);
    expect(startSession(app).getFactory()).toBeUndefined();
    expect(agentActivityState.isWorking()).toBe(false);
    expect(animatedIconState.getIcon()).toBeUndefined();
    mounted.component.dispose();
  });

  test('allows re-installation after the footer disables itself at runtime', async () => {
    const app = harness();
    const session = startSession(app);
    const mounted = createComponent(session.getFactory()!);
    app.setEnabled(false);
    expect(mounted.component.render(80)).toEqual([]);
    await Promise.resolve();
    expect(session.getFactory()).toBeUndefined();

    app.setEnabled(true);
    expect(startSession(app).getFactory()).toBeDefined();
    mounted.component.dispose();
  });

  test('re-picks a random icon on each session start', () => {
    let roll = 0;
    const random = spyOn(Math, 'random').mockImplementation(() => roll);
    try {
      const app = harness();
      app.setAnimatedIcon('random');
      const mounted = createComponent(startSession(app).getFactory()!);
      expect(mounted.animatedIconState.getIcon()).toBe('ruby');

      for (const [index, icon] of ANIMATED_ICON_NAMES.entries()) {
        const value = (index + 0.5) / ANIMATED_ICON_NAMES.length;
        roll = value;
        startSession(app);
        expect(mounted.animatedIconState.getIcon()).toBe(icon);
        roll = (value + 0.5) % 1;
        expect(mounted.animatedIconState.getIcon()).toBe(icon);
      }
      mounted.component.dispose();
    } finally {
      random.mockRestore();
    }
  });

  test('handles updates, requests renders, and ignores invalid names', () => {
    const app = harness();
    const session = startSession(app);
    const mounted = createComponent(session.getFactory()!);
    const event = app.eventHandlers.get(SET_AGENT_NAME_EVENT_ID)!;

    event({ agentName: 'Builder', color: '#123456' });
    expect(mounted.renders()).toBe(1);
    event({ agentName: '   ' });
    expect(mounted.renders()).toBe(1);
  });

  test('resets identity on each session and disposes component subscriptions', () => {
    const app = harness();
    const session = startSession(app);
    const mounted = createComponent(session.getFactory()!);
    const event = app.eventHandlers.get(SET_AGENT_NAME_EVENT_ID)!;

    event({ agentName: 'Builder', color: '#123456' });
    app.setDefaultAgentName('Reviewer');
    app.handlers.get('session_start')?.[0]?.({}, session.ctx);
    expect(mounted.renders()).toBe(2);

    mounted.component.dispose();
    event({ agentName: 'After Dispose' });
    mounted.branchListener()?.();
    expect(mounted.renders()).toBe(2);
    expect(mounted.branchUnsubscribed()).toBe(true);
  });
});
