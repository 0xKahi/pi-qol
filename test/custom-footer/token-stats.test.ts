import { afterEach, describe, expect, test } from 'bun:test';
import { dye } from '@0xkahi/cli-dye';
import type { ContextUsage, SessionEntry } from '@earendil-works/pi-coding-agent';
import { buildStatsLeft, buildSubscriptionUsageSegment, calculateUsageTotals, formatTokens } from '../../src/extensions/custom-footer/token-stats';
import type { CustomFooterIcons, FooterTheme, UsageTotals } from '../../src/extensions/custom-footer/types';
import { clampPercent, renderProgressBar } from '../../src/libs/subscription-usage';
import { DEFAULT_CUSTOM_FOOTER_CONFIG } from '../../src/schemas/custom-footer-config.schema';

const { display } = DEFAULT_CUSTOM_FOOTER_CONFIG;
const segmentOptions = { colors: {}, display, lead: { kind: 'text' } } as const;

const identityTheme: FooterTheme = {
  fg: (_color, text) => text,
};

const taggedTheme: FooterTheme = {
  fg: (color, text) => `<${color}>${text}</${color}>`,
};

const icons: CustomFooterIcons = {
  directory: ' ',
  refresh: '',
  cache: 'C ',
  cacheRead: 'R ',
  cacheWrite: 'W ',
};

function context(percent: number | null, contextWindow = 128_000): ContextUsage {
  return {
    tokens: percent === null ? null : 1000,
    contextWindow,
    percent,
  };
}

function stats(overrides: Partial<UsageTotals> = {}): UsageTotals {
  return {
    totalInput: 0,
    totalOutput: 0,
    totalCacheRead: 0,
    totalCacheWrite: 0,
    totalCost: 0,
    ...overrides,
  };
}

function assistantEntry(usage: { input: number; output: number; cacheRead: number; cacheWrite: number; cost: number }): SessionEntry {
  return {
    type: 'message',
    id: 'assistant-entry',
    parentId: null,
    timestamp: '2026-01-01T00:00:00.000Z',
    message: {
      role: 'assistant',
      content: [],
      api: 'test-api',
      provider: 'test-provider',
      model: 'test-model',
      timestamp: Date.now(),
      stopReason: 'stop',
      usage: {
        input: usage.input,
        output: usage.output,
        cacheRead: usage.cacheRead,
        cacheWrite: usage.cacheWrite,
        totalTokens: usage.input + usage.output + usage.cacheRead + usage.cacheWrite,
        cost: {
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          total: usage.cost,
        },
      },
    },
  } as SessionEntry;
}

describe('custom-footer token stats', () => {
  afterEach(() => dye.setEnabled(undefined));

  test('formatTokens matches pi footer thresholds', () => {
    expect(formatTokens(999)).toBe('999');
    expect(formatTokens(1000)).toBe('1.0k');
    expect(formatTokens(1500)).toBe('1.5k');
    expect(formatTokens(10_000)).toBe('10k');
    expect(formatTokens(999_999)).toBe('1000k');
    expect(formatTokens(1_500_000)).toBe('1.5M');
    expect(formatTokens(12_000_000)).toBe('12M');
  });

  test('calculateUsageTotals sums assistant usage and tracks latest cache hit rate', () => {
    const userEntry = {
      type: 'message',
      id: 'user-entry',
      parentId: null,
      timestamp: '2026-01-01T00:00:00.000Z',
      message: { role: 'user', content: 'hello', timestamp: Date.now() },
    } as SessionEntry;

    expect(
      calculateUsageTotals([
        assistantEntry({ input: 100, output: 20, cacheRead: 10, cacheWrite: 5, cost: 0.001 }),
        userEntry,
        assistantEntry({ input: 50, output: 30, cacheRead: 25, cacheWrite: 25, cost: 0.002 }),
      ]),
    ).toEqual({
      totalInput: 150,
      totalOutput: 50,
      totalCacheRead: 35,
      totalCacheWrite: 30,
      totalCost: 0.003,
      latestCacheHitRate: 25,
    });
  });

  test('calculateUsageTotals includes usage, tool result, branch summary, and compaction entries', () => {
    const usage = {
      input: 10,
      output: 20,
      cacheRead: 30,
      cacheWrite: 40,
      totalTokens: 100,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0.01 },
    };
    const entryBase = {
      id: 'entry',
      parentId: null,
      timestamp: '2026-01-01T00:00:00.000Z',
    };
    const entries = [
      { ...entryBase, type: 'usage', kind: 'cache_warm', provider: 'test', model: 'test', usage },
      {
        ...entryBase,
        type: 'message',
        message: { role: 'toolResult', toolCallId: 'tool', toolName: 'test', content: [], isError: false, timestamp: Date.now(), usage },
      },
      { ...entryBase, type: 'branch_summary', fromId: 'source', summary: 'summary', usage },
      { ...entryBase, type: 'compaction', summary: 'summary', firstKeptEntryId: 'kept', tokensBefore: 100, usage },
    ] as SessionEntry[];

    expect(calculateUsageTotals(entries)).toEqual({
      totalInput: 40,
      totalOutput: 80,
      totalCacheRead: 120,
      totalCacheWrite: 160,
      totalCost: 0.04,
    });
  });

  test('buildStatsLeft assembles tokens, cache cluster, cost, and context', () => {
    expect(
      buildStatsLeft({
        totals: stats({
          totalInput: 1500,
          totalOutput: 2000,
          totalCacheRead: 3000,
          totalCacheWrite: 4000,
          totalCost: 0.1234,
          latestCacheHitRate: 42.123,
        }),
        display,
        icons,
        contextUsage: context(50.123),
        contextWindow: 128_000,
        usingSubscription: false,
        theme: identityTheme,
      }),
    ).toBe('↑1.5k ↓2.0k C [R 3.0k W 4.0k 42.1%] $0.123 50.1%/128k');
  });

  test('buildStatsLeft respects token/cache display toggles and subscription cost indicator', () => {
    expect(
      buildStatsLeft({
        totals: stats({ totalInput: 1500, totalOutput: 2000, totalCacheRead: 3000, totalCacheWrite: 4000 }),
        display: { ...display, tokens: false, cache: false },
        icons,
        contextUsage: context(null, 200_000),
        contextWindow: 200_000,
        usingSubscription: true,
        theme: identityTheme,
      }),
    ).toBe('$0.000 (sub) ?/200k');
  });

  test('buildStatsLeft renders cache cluster only for cache activity and omits unknown hit rate', () => {
    expect(
      buildStatsLeft({
        totals: stats({ totalCacheWrite: 100 }),
        display,
        icons,
        contextUsage: context(1, 1000),
        contextWindow: 1000,
        usingSubscription: false,
        theme: identityTheme,
      }),
    ).toBe('C [R 0 W 100] 1.0%/1.0k');
  });

  test('buildStatsLeft colors high context usage and appends subscription usage', () => {
    expect(
      buildStatsLeft({
        totals: stats(),
        display,
        icons,
        contextUsage: context(75),
        contextWindow: 128_000,
        usingSubscription: false,
        subscriptionUsageSegment: 'SUB',
        theme: taggedTheme,
      }),
    ).toBe('<warning>75.0%/128k</warning> <dim>•</dim> SUB');

    expect(
      buildStatsLeft({
        totals: stats(),
        display,
        icons,
        contextUsage: context(95),
        contextWindow: 128_000,
        usingSubscription: false,
        theme: taggedTheme,
      }),
    ).toBe('<error>95.0%/128k</error>');
  });

  test('buildSubscriptionUsageSegment defaults to eight segmented cells and preserves provider text colors', () => {
    dye.setEnabled(true);

    const segment = buildSubscriptionUsageSegment({
      icons,
      ...segmentOptions,
      theme: identityTheme,
      usage: {
        provider: 'anthropic',
        responseLabel: 'Claude',
        windowLabel: '5h',
        usedPercent: 25,
        resetDescription: '45m',
      },
    });

    expect(segment).toContain('\x1b[38;2;217;119;6m25%');
    expect(dye.strip(segment)).toBe('Claude 5h ▰▰▱▱▱▱▱▱ 25%  45m');
  });

  test('buildSubscriptionUsageSegment omits refresh cluster without reset description', () => {
    dye.setEnabled(true);

    const segment = buildSubscriptionUsageSegment({
      icons,
      ...segmentOptions,
      theme: identityTheme,
      usage: {
        provider: 'openai-codex',
        responseLabel: 'Codex',
        windowLabel: 'Week',
        usedPercent: 1000,
      },
    });

    expect(segment).toContain('\x1b[38;2;16;185;129m');
    expect(dye.strip(segment)).toBe(`Codex Week ${'▰'.repeat(8)} 100%`);
  });

  test('buildSubscriptionUsageSegment returns plain text when cli-dye is disabled', () => {
    dye.setEnabled(false);

    const segment = buildSubscriptionUsageSegment({
      icons,
      ...segmentOptions,
      theme: identityTheme,
      usage: {
        provider: 'anthropic',
        responseLabel: 'Claude',
        windowLabel: '5h',
        usedPercent: 50,
      },
    });

    expect(segment).toBe('Claude 5h ▰▰▰▰▱▱▱▱ 50%');
  });

  const usage = {
    provider: 'anthropic',
    responseLabel: 'Claude',
    windowLabel: '5h',
    usedPercent: 49.6,
    resetDescription: '45m',
  } as const;

  test('legacy segment is byte-identical to the old renderer', () => {
    dye.setEnabled(true);
    const pct = clampPercent(usage.usedPercent);
    const bar = renderProgressBar(pct, 10, { filled: '█', empty: '░' });
    const color = (text: string) => dye.colorize(text, { fg: dye.hex('#D97706') });
    const expected = [
      color('Claude'),
      color('5h'),
      color(bar.filled) + taggedTheme.fg('dim', bar.empty),
      color(`${Math.round(pct)}%`),
      taggedTheme.fg('dim', `${icons.refresh} 45m`),
    ].join(' ');

    expect(
      buildSubscriptionUsageSegment({
        ...segmentOptions,
        display: { ...display, legacyUsageBar: true },
        colors: { subUsageLow: '#123456' },
        icons,
        theme: taggedTheme,
        usage,
      }),
    ).toBe(expected);
  });

  test('icon lead replaces only the label, with the join separator after the placement', () => {
    dye.setEnabled(true);
    const placement = '\x1b_Ga=T,f=100,c=2,r=1;data\x1b\\';
    const options = { ...segmentOptions, icons, theme: taggedTheme, usage };
    const text = buildSubscriptionUsageSegment(options);
    const providerLabel = dye.colorize('Claude', { fg: dye.hex('#D97706') });
    const icon = buildSubscriptionUsageSegment({ ...options, lead: { kind: 'icon', escape: placement } });
    expect(icon).toBe(`${placement}${text.slice(providerLabel.length)}`);
    expect(dye.strip(icon)).toContain(`${placement} 5h <success>▰▰▰▰</success><dim>▱▱▱▱</dim> 50%`);
  });
});
