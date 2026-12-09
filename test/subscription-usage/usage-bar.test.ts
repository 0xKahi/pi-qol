import { afterEach, describe, expect, test } from 'bun:test';
import { dye } from '@0xkahi/cli-dye';
import { providerUsageColor, renderProgressBar, renderUsageBar, USAGE_BAR_WIDTH, usageSeverity } from '../../src/libs/subscription-usage';

const identityTheme = { fg: (_color: string, text: string) => text };
const taggedTheme = { fg: (color: string, text: string) => `<${color}>${text}</${color}>` };
const segmented = { style: 'segmented', width: USAGE_BAR_WIDTH.footer.segmented, provider: 'anthropic' } as const;

describe('subscription usage bar', () => {
  afterEach(() => dye.setEnabled(undefined));

  test('classifies severity at the threshold boundaries', () => {
    expect(usageSeverity(60)).toBe('low');
    expect(usageSeverity(61)).toBe('medium');
    expect(usageSeverity(80)).toBe('medium');
    expect(usageSeverity(81)).toBe('high');
  });

  test('clamps percentages below zero and above 100', () => {
    expect(usageSeverity(-10)).toBe('low');
    expect(usageSeverity(130)).toBe('high');
    expect(renderUsageBar(-10, { ...segmented, theme: identityTheme })).toBe('▱▱▱▱▱▱▱▱');
    expect(renderUsageBar(130, { ...segmented, theme: identityTheme })).toBe('▰▰▰▰▰▰▰▰');
  });

  test('rounds the filled segment count to the nearest integer', () => {
    expect(dye.strip(renderUsageBar(25, { ...segmented, theme: identityTheme }))).toBe('▰▰▱▱▱▱▱▱');
  });

  test('uses configured truecolor for the matching severity and theme colors otherwise', () => {
    dye.setEnabled(true);
    const options = { ...segmented, colors: { medium: '#FFAA00' }, theme: taggedTheme };

    expect(renderUsageBar(25, options)).toBe('<success>▰▰</success><dim>▱▱▱▱▱▱</dim>');
    expect(renderUsageBar(70, options)).toBe('\x1b[38;2;255;170;0m▰▰▰▰▰▰\x1b[39m<dim>▱▱</dim>');
    expect(renderUsageBar(81, options)).toBe('<error>▰▰▰▰▰▰</error><dim>▱▱</dim>');
    expect(renderUsageBar(70, { ...segmented, theme: taggedTheme })).toBe('<warning>▰▰▰▰▰▰</warning><dim>▱▱</dim>');
  });

  test.each([0, 30, 95, 100])('matches previous legacy output at %i percent used', pct => {
    const provider = 'anthropic';
    const width = USAGE_BAR_WIDTH.footer.legacy;
    const bar = renderProgressBar(pct, 10, { filled: '█', empty: '░' });
    const foreground = dye.hex(providerUsageColor(provider));
    const options = { style: 'legacy', width, provider, colors: { high: '#FFAA00' }, theme: taggedTheme } as const;

    for (const enabled of [true, false]) {
      dye.setEnabled(enabled);
      const previous = dye.colorize(bar.filled, { fg: foreground }) + taggedTheme.fg('dim', bar.empty);
      expect(renderUsageBar(pct, options)).toBe(previous);
    }
  });
});
