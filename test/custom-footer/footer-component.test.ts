import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test';
import { dye } from '@0xkahi/cli-dye';
import { deleteKittyImage, encodeKitty, getCapabilities, setCapabilities, visibleWidth } from '@earendil-works/pi-tui';
import { AgentActivityState } from '../../src/extensions/custom-footer/agent-activity-state';
import { AgentDisplayState } from '../../src/extensions/custom-footer/agent-display-state';
import { AnimatedIconState } from '../../src/extensions/custom-footer/animated-icon/animated-icon-state';
import { animatedIcons } from '../../src/extensions/custom-footer/animated-icon/icons';
import { CustomFooterComponent } from '../../src/extensions/custom-footer/footer-component';
import type { CustomFooterColors, CustomFooterDisplay } from '../../src/extensions/custom-footer/types';
import { PROVIDER_ICONS, SubscriptionUsageCache, type UsageResult } from '../../src/libs/subscription-usage';
import { KittyImageSlot } from '../../src/libs/terminal-image';
import { DEFAULT_CUSTOM_FOOTER_CONFIG } from '../../src/schemas/custom-footer-config.schema';

/** Strips Kitty APC sequences and turns the CSI cursor advance into the two real columns it occupies. */
function withoutImagesAdvanceAsSpaces(line: string): string {
  const esc = String.fromCharCode(27);
  const apc = new RegExp(`${esc}_G[^${esc}]*${esc}\\\\`, 'g');
  return line.replace(apc, '').replace(`${esc}[2C`, '  ');
}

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
  display: DEFAULT_CUSTOM_FOOTER_CONFIG.display,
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
  subscriptionProviderIcon?: CustomFooterDisplay['subscriptionProviderIcon'];
  enabled?: boolean;
  write?: (data: string) => void;
  setFooter?: (footer: undefined) => void;
  styledStats?: boolean;
};

function createComponent(options: ComponentOptions = {}): CustomFooterComponent {
  const agentDisplayState = new AgentDisplayState(options.defaultAgentName ?? config.defaultAgentName);
  if (options.event !== undefined) agentDisplayState.update(options.event);
  const resolvedConfig = {
    ...config,
    colors: options.colors ?? config.colors,
    display: {
      ...config.display,
      agentName: options.agentName ?? false,
      get subscriptionProviderIcon() {
        return options.subscriptionProviderIcon ?? config.display.subscriptionProviderIcon;
      },
    },
    defaultAgentName: options.defaultAgentName ?? config.defaultAgentName,
  };

  return new CustomFooterComponent({
    tui: { requestRender: () => {}, mode: 'regular', terminal: { rows: 24, write: options.write ?? (() => {}) } },
    theme: {
      fg: (color: string, text: string) => {
        if (color === 'accent') return `\x1b[36m${text}\x1b[39m`;
        if (color === 'text') return `\x1b[37m${text}\x1b[39m`;
        if (options.styledStats && color === 'dim') return `\x1b[90m${text}\x1b[39m`;
        if (options.styledStats && color === 'success') return `\x1b[32m${text}\x1b[39m`;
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
      get model() {
        return { id: 'model-id', provider: options.provider ?? 'test', contextWindow: 128_000, reasoning: false };
      },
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
      ui: { setFooter: options.setFooter ?? (() => {}) },
    },
    config: {
      isEnabled: () => options.enabled ?? true,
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
    let result: UsageResult = {
      status: 'ok',
      label: 'Claude',
      windows: [
        { label: 'Week', usedPercent: 80, resetAt: new Date(100000) },
        { label: '5h', usedPercent: 25, resetAt: new Date(50000) },
      ],
    };
    const usageCache = new SubscriptionUsageCache({ api: { fetchUsage: async () => result }, now: () => 0, minForcedRefreshMs: 0 });
    usageCache.refresh('anthropic');
    await new Promise(resolve => setTimeout(resolve, 0));
    const component = createComponent({ provider: 'anthropic', oauth: true, isSubscription: true, usageCache, subscriptionProviderIcon: 'none' });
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
    const [longLine] = createComponent({ agentName: true, event: { agentName: '\x1b[31mVERY-LONG-AGENT-NAME\x1b[0m' } }).render(200);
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

describe('CustomFooterComponent provider icons', () => {
  let previousCapabilities: ReturnType<typeof getCapabilities>;
  let usageCache: SubscriptionUsageCache;
  const components: CustomFooterComponent[] = [];

  beforeEach(async () => {
    previousCapabilities = getCapabilities();
    setCapabilities({ ...previousCapabilities, images: 'kitty' });
    dye.setEnabled(true);
    usageCache = new SubscriptionUsageCache({
      api: {
        fetchUsage: async strategy => ({ status: 'ok', label: strategy.label, windows: [{ label: '5h', usedPercent: 25 }] }),
      },
      now: () => 0,
    });
    usageCache.refresh('anthropic');
    await Bun.sleep(0);
  });

  afterEach(() => {
    for (const component of components.splice(0)) component.dispose();
    setCapabilities(previousCapabilities);
    dye.setEnabled(undefined);
  });

  function subscriptionComponent(options: ComponentOptions = {}) {
    Object.assign(options, { provider: 'anthropic', oauth: true, isSubscription: true, usageCache });
    const component = createComponent(options);
    components.push(component);
    return component;
  }

  function requireStatsLine(lines: string[]): string {
    const line = lines[1];
    if (line === undefined) throw new Error('Expected a stats line');
    return line;
  }

  function imageId(line: string): number {
    const match = line.match(new RegExp(`${String.fromCharCode(27)}_G[^;]*,i=(\\d+)[,;]`));
    if (!match) throw new Error('Expected a Kitty placement with an image ID');
    return Number(match[1]);
  }

  test('replaces the label with the two-column Kitty logo without adding a row', () => {
    const lines = subscriptionComponent().render(80);
    const statsLine = requireStatsLine(lines);
    const placement = `${encodeKitty(PROVIDER_ICONS.anthropic, { columns: 2, rows: 1, imageId: imageId(statsLine), moveCursor: false })}\x1b[2C`;
    const baseline = subscriptionComponent({ subscriptionProviderIcon: 'none' }).render(80);
    expect(lines).toHaveLength(baseline.length);
    expect(lines[0]).toBe(baseline[0]);
    expect(dye.strip(statsLine.replace(placement, ''))).toContain('•  5h ▰▰▱▱▱▱▱▱ 25%');
    expect(statsLine).toContain(`${placement} `);
    expect(statsLine).not.toContain(`${placement}  `);
    expect(statsLine).not.toContain('Claude');
  });

  test('stats line width is exact when the cursor advance is replaced by two spaces (themed and plain)', () => {
    for (const styled of [true, false]) {
      const line = requireStatsLine(subscriptionComponent({ styledStats: styled }).render(80));
      const measured = withoutImagesAdvanceAsSpaces(line);
      expect(line).toContain('\x1b[2C');
      expect(visibleWidth(measured)).toBe(80);
    }
  });

  test('path line keeps the icon separator outside truncation, even at width 4', async () => {
    await animatedIcons.load('ruby');
    for (const width of [4, 5, 12, 40]) {
      const component = subscriptionComponent();
      (component as unknown as { deps: { animatedIconState: AnimatedIconState } }).deps.animatedIconState.resetSession('ruby');
      const pathLine = component.render(width)[0] as string;
      expect(pathLine).toContain('\x1b[2C ');
      const measured = withoutImagesAdvanceAsSpaces(pathLine);
      expect(visibleWidth(measured)).toBeLessThanOrEqual(width);
      if (width === 4) expect(visibleWidth(measured)).toBe(4);
    }
  });

  test('re-enabling before the deferred teardown runs cancels it', async () => {
    const write = mock((_data: string) => {});
    const setFooter = mock((_footer: undefined) => {});
    const options = { enabled: true, write, setFooter };
    const component = subscriptionComponent(options);
    component.render(80);
    options.enabled = false;
    component.render(80);
    options.enabled = true;
    component.render(80);
    await Promise.resolve();
    expect(setFooter).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  test('none retains the text label on Kitty', () => {
    const statsLine = requireStatsLine(subscriptionComponent({ subscriptionProviderIcon: 'none' }).render(80));
    expect(dye.strip(statsLine)).toContain('• Claude 5h');
    expect(statsLine).not.toContain('\x1b_G');
  });

  test('auto retains the text label without Kitty support', () => {
    setCapabilities({ ...previousCapabilities, images: null });
    const statsLine = requireStatsLine(subscriptionComponent().render(80));
    expect(dye.strip(statsLine)).toContain('• Claude 5h');
    expect(statsLine).not.toContain('\x1b_G');
  });

  test('narrow width falls back to truncated text without placing or deleting an image', () => {
    const write = mock((_data: string) => {});
    const place = spyOn(KittyImageSlot.prototype, 'place');
    try {
      const width = 35;
      const narrowLine = requireStatsLine(subscriptionComponent({ write }).render(width));
      expect(narrowLine).not.toContain('\x1b_G');
      expect(dye.strip(narrowLine)).toContain('Claude');
      expect(dye.strip(narrowLine)).toEndWith('...');
      expect(visibleWidth(narrowLine)).toBeLessThanOrEqual(width);
      expect(place).not.toHaveBeenCalled();
      expect(narrowLine).not.toContain('\x1b_Ga=d');
      expect(write).not.toHaveBeenCalled();
    } finally {
      place.mockRestore();
    }
  });

  test('narrow width removes a previously shown image', () => {
    const write = mock((_data: string) => {});
    const component = subscriptionComponent({ write });
    const width = 35;
    const id = imageId(requireStatsLine(component.render(80)));
    const narrowLine = requireStatsLine(component.render(width));
    expect(narrowLine).toStartWith(deleteKittyImage(id));
    expect(write).not.toHaveBeenCalled();
  });

  test('switching to a model without usage deletes the old image once', () => {
    const write = mock((_data: string) => {});
    const options: ComponentOptions = { write };
    const component = subscriptionComponent(options);
    const id = imageId(requireStatsLine(component.render(80)));
    options.provider = 'test';
    expect(component.render(80)[1]).toStartWith(deleteKittyImage(id));
    expect(component.render(80)[1]).not.toContain(deleteKittyImage(id));
    expect(write).not.toHaveBeenCalled();
  });

  test('switching providers replaces the logo under the same image ID without a delete', async () => {
    usageCache.refresh('openai-codex');
    await Bun.sleep(0);
    const write = mock((_data: string) => {});
    const options: ComponentOptions = { write };
    const component = subscriptionComponent(options);
    const initial = requireStatsLine(component.render(80));
    const id = imageId(initial);
    expect(initial).toContain(encodeKitty(PROVIDER_ICONS.anthropic, { columns: 2, rows: 1, imageId: id, moveCursor: false }));
    expect(initial).toContain('\x1b[2C');

    options.provider = 'openai-codex';
    const switched = requireStatsLine(component.render(80));
    expect(switched).toContain(encodeKitty(PROVIDER_ICONS['openai-codex'], { columns: 2, rows: 1, imageId: id, moveCursor: false }));
    expect(switched).not.toContain(PROVIDER_ICONS.anthropic);
    expect(write).not.toHaveBeenCalled();
  });

  test('changing icon mode from auto to none deletes the shown image', () => {
    const write = mock((_data: string) => {});
    const options: ComponentOptions = { write, subscriptionProviderIcon: 'auto' };
    const component = subscriptionComponent(options);
    const id = imageId(requireStatsLine(component.render(80)));

    options.subscriptionProviderIcon = 'none';
    const statsLine = requireStatsLine(component.render(80));
    expect(dye.strip(statsLine)).toContain('• Claude 5h');
    expect(statsLine).toStartWith(deleteKittyImage(id));
    expect(write).not.toHaveBeenCalled();
  });

  test('rendering at zero width deletes the shown image', () => {
    const write = mock((_data: string) => {});
    const component = subscriptionComponent({ write });
    const id = imageId(requireStatsLine(component.render(80)));
    expect(component.render(0)).toEqual([deleteKittyImage(id)]);
    expect(component.render(0)).toEqual([]);
    expect(write).not.toHaveBeenCalled();
  });

  test('disabling the footer defers image deletion out of render, then restores the default footer', async () => {
    const write = mock((_data: string) => {});
    const setFooter = mock((_footer: undefined) => {});
    const options = { enabled: true, write, setFooter };
    const component = subscriptionComponent(options);
    const id = imageId(requireStatsLine(component.render(80)));
    setFooter.mockImplementation(() => {
      expect(write.mock.calls).toEqual([[deleteKittyImage(id)]]);
    });

    options.enabled = false;
    expect(component.render(80)).toEqual([]);
    expect(write).not.toHaveBeenCalled();
    expect(setFooter).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(setFooter.mock.calls).toEqual([[undefined]]);
    component.dispose();
    expect(write).toHaveBeenCalledTimes(1);
  });

  test('disposing the footer deletes a shown image once', () => {
    const write = mock((_data: string) => {});
    const component = subscriptionComponent({ write });
    const id = imageId(requireStatsLine(component.render(80)));
    component.dispose();
    component.dispose();
    expect(write.mock.calls).toEqual([[deleteKittyImage(id)]]);
  });

  test('rendering after disposal returns no lines and does not place an image', () => {
    const component = subscriptionComponent();
    expect(requireStatsLine(component.render(80))).toContain('\x1b_G');
    component.dispose();
    const place = spyOn(KittyImageSlot.prototype, 'place');
    try {
      expect(component.render(80)).toEqual([]);
      expect(place).not.toHaveBeenCalled();
    } finally {
      place.mockRestore();
    }
  });

  test('the icon-bearing stats line closes all SGR styles without a host reset', () => {
    const component = subscriptionComponent({ styledStats: true, colors: { ...colors, subUsageLow: '#123456' } });
    const statsLine = requireStatsLine(component.render(80));
    expect(statsLine).toContain('\x1b_G');
    expect(statsLine).toContain('\x1b[38;2;18;52;86m▰▰');
    const sgr = new RegExp(`${String.fromCharCode(27)}\\[([0-9;]*)m`, 'g');
    const sequences = [...statsLine.matchAll(sgr)];
    expect(sequences.length).toBeGreaterThan(2);
    let foregroundActive = false;
    for (const [, code] of sequences) {
      if (code === '' || code === '0' || code === '39') foregroundActive = false;
      else {
        expect(code).toMatch(/^(?:90|38;2;\d+;\d+;\d+)$/);
        foregroundActive = true;
      }
    }
    expect(foregroundActive).toBe(false);
  });
});

test('GO is a subscription with GO usage; Zen is neither', async () => {
  dye.setEnabled(true);
  try {
    const usageCache = new SubscriptionUsageCache({
      now: () => 0,
      api: {
        fetchUsage: async () => ({
          status: 'ok',
          label: 'OC-GO',
          windows: [
            { label: 'Week', usedPercent: 2.4, resetAt: new Date(100000) },
            { label: '5h', usedPercent: 1.8, resetAt: new Date(50000) },
          ],
        }),
      },
    });
    usageCache.refresh('opencode-go');
    await Bun.sleep(0);
    for (const provider of ['opencode-go', 'opencode']) {
      const component = createComponent({ provider, usageCache, subscriptionProviderIcon: 'none' });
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
