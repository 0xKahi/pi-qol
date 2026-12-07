import { afterEach, describe, expect, test } from 'bun:test';
import { dye } from '@0xkahi/cli-dye';
import { visibleWidth } from '@earendil-works/pi-tui';
import { AgentActivityState } from '../../src/extensions/custom-footer/agent-activity-state';
import { AgentDisplayState } from '../../src/extensions/custom-footer/agent-display-state';
import { AnimatedIconState } from '../../src/extensions/custom-footer/animated-icon/animated-icon-state';
import { CustomFooterComponent } from '../../src/extensions/custom-footer/footer-component';
import type { CustomFooterColors } from '../../src/extensions/custom-footer/types';
import { SubscriptionUsageCache, type UsageResult } from '../../src/libs/subscription-usage';
import { DEFAULT_CUSTOM_FOOTER_CONFIG } from '../../src/schemas/custom-footer-config.schema';

const colors: CustomFooterColors = {
  ...DEFAULT_CUSTOM_FOOTER_CONFIG.colors,
  directory: '#112233',
  modelName: '#445566',
};

const config = {
  enabled: true,
  colors,
  icons: {
    directory: 'DIR ',
    refresh: '↻',
    cache: 'C ',
    cacheRead: 'R ',
    cacheWrite: 'W ',
  },
  display: { tokens: true, cache: true, agentName: false },
  defaultAgentName: 'DEFAULT',
};

type ComponentOptions = {
  colors?: CustomFooterColors;
  agentName?: boolean;
  branch?: string | null;
  defaultAgentName?: string;
  event?: unknown;
  provider?: string;
  oauth?: boolean;
  isSubscription?: boolean;
  usageCache?: SubscriptionUsageCache;
};

function createComponent(options: ComponentOptions = {}): CustomFooterComponent {
  const agentDisplayState = new AgentDisplayState(options.defaultAgentName ?? config.defaultAgentName);
  if (options.event !== undefined) agentDisplayState.update(options.event);
  const resolvedConfig = {
    ...config,
    colors: options.colors ?? config.colors,
    display: { ...config.display, agentName: options.agentName ?? false },
    defaultAgentName: options.defaultAgentName ?? config.defaultAgentName,
  };

  return new CustomFooterComponent({
    tui: { requestRender: () => {}, terminal: { write: () => {} } },
    theme: {
      fg: (color: string, text: string) => {
        if (color === 'accent') return `\x1b[36m${text}\x1b[39m`;
        if (color === 'text') return `\x1b[37m${text}\x1b[39m`;
        return text;
      },
    },
    footerData: {
      getGitBranch: () => (options.branch === undefined ? 'main' : options.branch),
      getExtensionStatuses: () => new Map(),
      getAvailableProviderCount: () => 1,
      onBranchChange: () => () => {},
    },
    ctx: {
      model: { id: 'model-id', provider: options.provider ?? 'test', contextWindow: 128_000, reasoning: false },
      modelRegistry: {
        isUsingOAuth: () => options.oauth ?? false,
        getProvider: () => (options.isSubscription === undefined ? undefined : { auth: { oauth: { isSubscription: options.isSubscription } } }),
      },
      sessionManager: {
        getCwd: () => '/repo/demo',
        getSessionName: () => 'session-name',
        getEntries: () => [],
      },
      getContextUsage: () => ({ tokens: 0, contextWindow: 128_000, percent: 0 }),
      ui: { setFooter: () => {} },
    },
    config: {
      isEnabled: () => true,
      getCustomFooter: () => resolvedConfig,
    },
    agentDisplayState,
    agentActivityState: new AgentActivityState(),
    animatedIconState: new AnimatedIconState(),
    usageCache: options.usageCache ?? new SubscriptionUsageCache(),
    getThinkingLevel: () => 'off',
  } as never);
}

function withoutOptionalColors(agentName?: string): CustomFooterColors {
  return {
    ...DEFAULT_CUSTOM_FOOTER_CONFIG.colors,
    agentName,
  };
}

describe('CustomFooterComponent styling', () => {
  afterEach(() => dye.setEnabled(undefined));

  test('applies configured truecolor to directory and model while retaining visible text', () => {
    dye.setEnabled(true);

    const [pathLine, statsLine] = createComponent().render(200);

    expect(pathLine).toContain('\x1b[38;2;17;34;51m');
    expect(statsLine).toContain('\x1b[38;2;68;85;102m');
    expect(dye.strip(pathLine!)).toBe('DIR demo \uE0B6\uF418 main\uE0B4 • session-name');
    expect(pathLine).toContain('\x1b[48;2;68;74;115m\x1b[37m\uF418 main\x1b[39m\x1b[49m');
    expect(pathLine).toContain('\x1b[38;2;68;74;115m\uE0B6');
    expect(pathLine).toContain('\x1b[38;2;68;74;115m\uE0B4');
    expect(dye.strip(statsLine!)).toContain('model-id');
  });

  test('uses the configured branch background for the pill body and caps', () => {
    dye.setEnabled(true);

    const [pathLine] = createComponent({ colors: { ...colors, gitBranchBg: '#ABCDEF' } }).render(200);

    expect(pathLine).toContain('\x1b[48;2;171;205;239m');
    expect(pathLine).toContain('\x1b[38;2;171;205;239m\uE0B6');
    expect(pathLine).toContain('\x1b[38;2;171;205;239m\uE0B4');
    expect(pathLine).not.toContain(';2;68;74;115m');
  });

  test('omits the pill when there is no git branch', () => {
    dye.setEnabled(true);

    const [pathLine] = createComponent({ branch: null }).render(200);

    expect(dye.strip(pathLine!)).toBe('DIR demo • session-name');
  });

  test('renders configured text as plain strings when cli-dye is disabled', () => {
    dye.setEnabled(false);

    const [pathLine, statsLine] = createComponent().render(200);

    expect(pathLine).toBe('DIR demo (main) • session-name');
    expect(statsLine).toContain('model-id');
    expect(`${pathLine}${statsLine}`).not.toContain('\x1b');
  });

  test('shows subscription for OAuth providers with subscription auth', () => {
    const [, statsLine] = createComponent({ oauth: true, isSubscription: true }).render(200);
    expect(statsLine).toContain('(sub)');
  });

  test('does not show subscription for OAuth providers without subscription auth', () => {
    const [, statsLine] = createComponent({ oauth: true }).render(200);
    expect(statsLine).not.toContain('(sub)');
  });

  test('hides usage on expired and shows the soonest reset on ok', async () => {
    dye.setEnabled(false);
    let result: UsageResult = { status: 'ok', label: 'Claude', windows: [
      { label: 'Week', usedPercent: 80, resetAt: new Date(100000) },
      { label: '5h', usedPercent: 25, resetAt: new Date(50000) },
    ] };
    const usageCache = new SubscriptionUsageCache({ api: { fetchUsage: async () => result }, now: () => 0 });
    usageCache.refresh('anthropic');
    await new Promise(resolve => setTimeout(resolve, 0));
    const component = createComponent({ provider: 'anthropic', oauth: true, isSubscription: true, usageCache });
    expect(component.render(200)[1]).toContain('Claude 5h');
    expect(component.render(200)[1]).not.toContain('Week');
    for (const status of ['network', 'http-error', 'unavailable', 'no-auth', 'expired'] as const) {
      result = status === 'http-error' ? { status, label: 'Claude', httpStatus: 500 } : { status, label: 'Claude' };
      usageCache.refresh('anthropic');
      await new Promise(resolve => setTimeout(resolve, 0));
      const statsLine = component.render(200)[1];
      if (status === 'no-auth' || status === 'expired') expect(statsLine).not.toContain('Claude');
      else {
        expect(statsLine).toContain('Claude 5h');
        expect(statsLine).not.toContain('Week');
      }
    }
    component.dispose();
  });

  test('hides temporary failures without earlier successful windows', async () => {
    for (const status of ['network', 'http-error', 'unavailable'] as const) {
      const result: UsageResult = status === 'http-error' ? { status, label: 'Claude', httpStatus: 500 } : { status, label: 'Claude' };
      const usageCache = new SubscriptionUsageCache({ api: { fetchUsage: async () => result }, now: () => 0 });
      usageCache.refresh('anthropic');
      await new Promise(resolve => setTimeout(resolve, 0));
      const component = createComponent({ provider: 'anthropic', oauth: true, isSubscription: true, usageCache });
      expect(component.render(200)[1]).not.toContain('Claude');
      component.dispose();
    }
  });

  test('always shows subscription for kimi-coding', () => {
    const [, statsLine] = createComponent({ provider: 'kimi-coding' }).render(200);
    expect(statsLine).toContain('(sub)');
  });

  test('renders the branch pill without a directory color or agent badge', () => {
    dye.setEnabled(true);

    const [pathLine, statsLine] = createComponent({ colors: withoutOptionalColors() }).render(200);

    expect(dye.strip(pathLine!)).toBe('DIR demo \uE0B6\uF418 main\uE0B4 • session-name');
    expect(pathLine).toContain('\x1b[48;2;68;74;115m');
    expect(statsLine).toContain('model-id');
  });

  test('truncates a colored path inside the branch pill at the visible width', () => {
    dye.setEnabled(true);

    const [pathLine] = createComponent().render(16);

    expect(dye.strip(pathLine!)).toBe('DIR demo \uE0B6\uF418 m...');
    expect(visibleWidth(pathLine!)).toBe(16);
  });

  test('renders the default name as a padded bold inverse badge without brackets', () => {
    dye.setEnabled(true);
    const [pathLine] = createComponent({ agentName: true, colors: withoutOptionalColors('#123456') }).render(200);

    expect(pathLine).toContain('\x1b[38;2;18;52;86m');
    expect(pathLine).toContain('\x1b[1m');
    expect(pathLine).toContain('\x1b[7m');
    expect(dye.strip(pathLine!)).toBe(' DEFAULT  DIR demo \uE0B6\uF418 main\uE0B4 • session-name');
    expect(dye.strip(pathLine!)).not.toContain('[DEFAULT]');
  });

  test('prefers the event color over config and falls back to theme accent', () => {
    dye.setEnabled(true);
    const [eventLine] = createComponent({
      agentName: true,
      colors: withoutOptionalColors('#123456'),
      event: { agentName: 'Builder', color: '#ABCDEF' },
    }).render(200);
    const [accentLine] = createComponent({ agentName: true, colors: withoutOptionalColors() }).render(200);

    expect(eventLine).toContain('\x1b[38;2;171;205;239m');
    expect(eventLine).not.toContain('\x1b[38;2;18;52;86m');
    expect(accentLine).toContain('\x1b[36m');
    expect(accentLine).toContain('\x1b[1m');
    expect(accentLine).toContain('\x1b[7m');
  });

  test('renders sanitized and terminal-width-truncated event names', () => {
    dye.setEnabled(false);
    const [longLine] = createComponent({ agentName: true, event: { agentName: '\x1b[31mVERY-LONG-AGENT-NAME\x1b[0m' } }).render(
      200,
    );
    const [wideLine] = createComponent({ agentName: true, event: { agentName: '  界界界界界界\n' } }).render(200);

    expect(dye.strip(longLine!)).toBe(' VERY-LONG-...  DIR demo (main) • session-name');
    expect(dye.strip(wideLine!)).toBe(' 界界界界界...  DIR demo (main) • session-name');
  });

  test('preserves the leftmost badge during whole-line truncation', () => {
    dye.setEnabled(false);
    const [pathLine] = createComponent({ agentName: true }).render(12);

    expect(dye.strip(pathLine!)).toBe(' DEFAULT ...');
    expect(visibleWidth(pathLine!)).toBe(12);
  });
});

test('GO is a subscription with GO usage; Zen is neither', async () => {
  dye.setEnabled(true);
  try {
    const usageCache = new SubscriptionUsageCache({ now: () => 0, api: { fetchUsage: async () => ({
      status: 'ok', label: 'OC-GO', windows: [
        { label: 'Week', usedPercent: 2.4, resetAt: new Date(100000) },
        { label: '5h', usedPercent: 1.8, resetAt: new Date(50000) },
      ],
    }) } });
    usageCache.refresh('opencode-go');
    await Bun.sleep(0);
    for (const provider of ['opencode-go', 'opencode']) {
      const component = createComponent({ provider, usageCache });
      try {
        const line = component.render(200)[1]!;
        if (provider === 'opencode-go') {
          expect(dye.strip(line)).toContain(' (sub)');
          expect(dye.strip(line)).toContain('OC-GO 5h');
          expect(dye.strip(line)).not.toContain('Week');
          expect(line).toContain(dye.colorize('OC-GO', { fg: dye.hex('#00ADD8') }));
        } else {
          expect(dye.strip(line)).not.toContain(' (sub)');
          expect(dye.strip(line)).not.toContain('OC-GO');
        }
      } finally {
        component.dispose();
      }
    }
  } finally {
    dye.setEnabled(undefined);
  }
});
