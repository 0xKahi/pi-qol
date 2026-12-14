import { describe, expect, mock, spyOn, test } from 'bun:test';
import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import { deleteKittyImage, getCapabilities, setCapabilities } from '@earendil-works/pi-tui';
import type { ConfigLoader } from '../../src/config-loader';
import { SET_AGENT_NAME_EVENT_ID } from '../../src/constants';
import { registerCustomFooter } from '../../src/extensions/custom-footer';
import { animatedIcons } from '../../src/extensions/custom-footer/animated-icon/icons';
import type { AnimatedIconSetting } from '../../src/extensions/custom-footer/animated-icon/types';
import type { CustomFooterComponent } from '../../src/extensions/custom-footer/footer-component';
import type { CustomFooterComponentDeps } from '../../src/extensions/custom-footer/types';
import { SubscriptionUsageCache } from '../../src/libs/subscription-usage';
import { DEFAULT_CUSTOM_FOOTER_CONFIG } from '../../src/schemas/custom-footer-config.schema';

type Handler = (...args: any[]) => any;

function harness(usageCache = new SubscriptionUsageCache()) {
  const handlers = new Map<string, Handler[]>();
  const eventHandlers = new Map<string, Handler>();
  const pi = {
    on: (name: string, handler: Handler) => handlers.set(name, [...(handlers.get(name) ?? []), handler]),
    events: { on: (name: string, handler: Handler) => eventHandlers.set(name, handler) },
    getThinkingLevel: () => 'off',
  } as unknown as ExtensionAPI;
  let defaultAgentName = 'DEFAULT';
  let animatedIcon: AnimatedIconSetting | undefined;
  let enabled = true;
  const config = {
    isEnabled: () => enabled,
    getCustomFooter: () => ({
      ...DEFAULT_CUSTOM_FOOTER_CONFIG,
      defaultAgentName,
      display: { ...DEFAULT_CUSTOM_FOOTER_CONFIG.display, animatedIcon },
    }),
  } as unknown as ConfigLoader;
  registerCustomFooter(pi, { config, usageCache });
  return {
    handlers,
    eventHandlers,
    setDefaultAgentName: (name: string) => (defaultAgentName = name),
    setAnimatedIcon: (icon: AnimatedIconSetting | undefined) => (animatedIcon = icon),
    setEnabled: (value: boolean) => (enabled = value),
    emit: (name: string, ...args: any[]) => {
      for (const handler of handlers.get(name) ?? []) handler({}, ...args);
    },
  };
}

function startSession(app: ReturnType<typeof harness>) {
  let factory: ((...args: any[]) => CustomFooterComponent) | undefined;
  const ctx = {
    model: { id: 'model-id', provider: 'opencode-go', contextWindow: 128_000, reasoning: false },
    sessionManager: { getCwd: () => '/repo/demo', getSessionName: () => undefined, getEntries: () => [] },
    getContextUsage: () => undefined,
    ui: { setFooter: (value: typeof factory) => (factory = value) },
  };
  app.handlers.get('session_start')?.[0]?.({}, ctx);
  return { ctx, getFactory: () => factory };
}

function createComponent(factory: (...args: any[]) => CustomFooterComponent) {
  let renders = 0;
  let branchListener: (() => void) | undefined;
  let branchUnsubscribed = false;
  const write = mock((_data: string) => {});
  const component = factory(
    { requestRender: () => renders++, terminal: { write } },
    { fg: (_color: string, text: string) => text },
    {
      getGitBranch: () => null,
      getExtensionStatuses: () => new Map(),
      getAvailableProviderCount: () => 1,
      onBranchChange: (listener: () => void) => {
        branchListener = listener;
        return () => {
          branchUnsubscribed = true;
          branchListener = undefined;
        };
      },
    },
  );
  const { agentActivityState, animatedIconState } = (component as unknown as { deps: CustomFooterComponentDeps }).deps;
  return {
    component,
    write,
    agentActivityState,
    animatedIconState,
    renders: () => renders,
    branchListener: () => branchListener,
    branchUnsubscribed: () => branchUnsubscribed,
  };
}

describe('custom footer registration', () => {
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

      // Every one of the six buckets, with the selection staying stable until the next session start.
      const buckets = [
        [0, 'ruby'],
        [0.17, 'emerald'],
        [0.34, 'diamond'],
        [0.5, 'coin'],
        [0.67, 'dehumidifier'],
        [0.72, 'megamind'],
        [0.99, 'pearl'],
      ] as const;
      for (const [value, icon] of buckets) {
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
