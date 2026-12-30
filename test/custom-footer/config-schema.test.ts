import { describe, expect, test } from 'bun:test';
import { ConfigSchema, PartialConfigSchema } from '../../src/schemas/config.schema';
import { CustomFooterConfigSchema, PartialCustomFooterConfigSchema } from '../../src/schemas/custom-footer-config.schema';

describe('custom-footer config schema', () => {
  test('materializes nested defaults when custom_footer is omitted or partially provided', () => {
    expect(ConfigSchema.parse({}).custom_footer).toMatchObject({
      enabled: false,
      colors: { gitBranchBg: '#444a73' },
      icons: { directory: ' ', refresh: '', cache: ' ', cacheRead: ' ', cacheWrite: ' ' },
      display: { tokens: true, cache: true, agentName: false, subscriptionProviderIcon: 'auto', legacyUsageBar: false },
      defaultAgentName: 'DEFAULT',
    });

    expect(ConfigSchema.parse({ custom_footer: { enabled: true } }).custom_footer.icons.cache).toBe(' ');
  });

  test('accepts agent-name configuration without transforming it', () => {
    const footer = ConfigSchema.parse({
      custom_footer: {
        enabled: true,
        display: { agentName: true },
        colors: { agentName: '#A1b2C3' },
        defaultAgentName: '  Build Bot  ',
      },
    }).custom_footer;

    expect(footer.display.agentName).toBe(true);
    expect(footer.colors.agentName).toBe('#A1b2C3');
    expect(footer.defaultAgentName).toBe('  Build Bot  ');
  });

  test('partial config does not materialize defaults', () => {
    expect(
      PartialConfigSchema.parse({
        custom_footer: {
          colors: { directory: '#ffffff', agentName: '#112233' },
          display: { agentName: true },
          defaultAgentName: ' Reviewer ',
        },
      }).custom_footer,
    ).toEqual({
      colors: { directory: '#ffffff', agentName: '#112233' },
      display: { agentName: true },
      defaultAgentName: ' Reviewer ',
    });
  });

  test('rejects whitespace-only default agent names', () => {
    expect(() => ConfigSchema.parse({ custom_footer: { defaultAgentName: ' \n\t ' } })).toThrow();
  });

  test('strips former usage-color overrides in partial and full configs', () => {
    const legacy = { custom_footer: { colors: { anthropicUsage: '#000000', codexUsage: '#ffffff' } } };
    expect(PartialConfigSchema.parse(legacy).custom_footer?.colors).toEqual({});
    expect(ConfigSchema.parse(legacy).custom_footer.colors).toEqual({ gitBranchBg: '#444a73' });
  });

  test('defaults the git branch background only in the full config', () => {
    expect(CustomFooterConfigSchema.parse({ colors: {} }).colors.gitBranchBg).toBe('#444a73');
    expect(PartialCustomFooterConfigSchema.parse({ colors: {} }).colors).toEqual({});
  });

  test('preserves a configured git branch background in full and partial configs', () => {
    const config = { colors: { gitBranchBg: '#123abc' } };
    expect(CustomFooterConfigSchema.parse(config).colors.gitBranchBg).toBe('#123abc');
    expect(PartialCustomFooterConfigSchema.parse(config).colors?.gitBranchBg).toBe('#123abc');
  });

  test.each(['blue', '#12345'])('rejects invalid git branch background %s', gitBranchBg => {
    const config = { colors: { gitBranchBg } };
    expect(CustomFooterConfigSchema.safeParse(config).success).toBe(false);
    expect(PartialCustomFooterConfigSchema.safeParse(config).success).toBe(false);
  });

  test('leaves animatedIcon unset by default', () => {
    expect(ConfigSchema.parse({}).custom_footer.display.animatedIcon).toBeUndefined();
    expect(ConfigSchema.parse({ custom_footer: { display: { tokens: false } } }).custom_footer.display).not.toHaveProperty('animatedIcon');
    expect(PartialConfigSchema.parse({ custom_footer: { display: {} } }).custom_footer?.display).toEqual({});
  });

  test.each([
    'ruby',
    'emerald',
    'diamond',
    'glass',
    'megamind',
    'pearl',
    'earth',
    'sun',
    'ippon-seo-nagi',
    'random',
  ] as const)('accepts animatedIcon %s in full and partial configs', icon => {
    expect(ConfigSchema.parse({ custom_footer: { display: { animatedIcon: icon } } }).custom_footer.display.animatedIcon).toBe(icon);
    expect(PartialConfigSchema.parse({ custom_footer: { display: { animatedIcon: icon } } }).custom_footer?.display?.animatedIcon).toBe(icon);
  });

  test.each(['off', 'sapphire', 'coin', 'dehumidifier', 'pmux-bot-type', '', 'RUBY', 1, true])('rejects invalid animatedIcon %p', icon => {
    expect(() => ConfigSchema.parse({ custom_footer: { display: { animatedIcon: icon } } })).toThrow();
    expect(() => PartialConfigSchema.parse({ custom_footer: { display: { animatedIcon: icon } } })).toThrow();
  });

  test('defaults subscription usage display settings only in the full config and leaves colors unset', () => {
    const config = { display: {}, colors: {} };
    const footer = CustomFooterConfigSchema.parse(config);
    expect(footer.display).toMatchObject({ subscriptionProviderIcon: 'auto', legacyUsageBar: false });
    expect(footer.colors).toEqual({ gitBranchBg: '#444a73' });
    const { display, colors } = PartialCustomFooterConfigSchema.parse(config);
    expect({ display, colors }).toEqual(config);
  });

  test.each(['auto', 'none'] as const)('accepts subscription usage settings with provider icon mode %s', subscriptionProviderIcon => {
    const config = {
      display: { subscriptionProviderIcon, legacyUsageBar: true },
      colors: { subUsageLow: '#00FF00', subUsageMedium: '#FFAA00', subUsageHigh: '#FF0000' },
    };
    expect(CustomFooterConfigSchema.parse(config)).toMatchObject(config);
    expect(PartialCustomFooterConfigSchema.parse(config)).toMatchObject(config);
  });

  test.each([
    { display: { subscriptionProviderIcon: 'always' } },
    { display: { legacyUsageBar: 'true' } },
    { colors: { subUsageLow: 'green' } },
    { colors: { subUsageMedium: '#fa0' } },
    { colors: { subUsageHigh: 'red' } },
  ])('rejects invalid subscription usage settings %p', config => {
    expect(CustomFooterConfigSchema.safeParse(config).success).toBe(false);
    expect(PartialCustomFooterConfigSchema.safeParse(config).success).toBe(false);
  });

  test('rejects invalid configured agent-name colors', () => {
    expect(() => ConfigSchema.parse({ custom_footer: { colors: { agentName: '#fff' } } })).toThrow();
    expect(() => PartialConfigSchema.parse({ custom_footer: { colors: { agentName: 'red' } } })).toThrow();
  });
});
