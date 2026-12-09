import { dye } from '@0xkahi/cli-dye';
import { clampPercent, renderProgressBar } from './progress-bar';
import { providerUsageColor } from './provider-color';
import type { SubscriptionProvider } from './subscription-usage-api.util';

export type UsageSeverity = 'low' | 'medium' | 'high';
export type UsageBarStyle = 'segmented' | 'legacy';

export interface UsageBarColors {
  low?: string;
  medium?: string;
  high?: string;
}

export const USAGE_BAR_WIDTH = { footer: { segmented: 8, legacy: 10 }, modal: 10 } as const;
export const USAGE_BAR_GLYPHS = {
  segmented: { filled: '▰', empty: '▱' },
  legacy: { filled: '█', empty: '░' },
} as const;

const SEVERITY_THEME_COLOR = { low: 'success', medium: 'warning', high: 'error' } as const;

export function usageSeverity(pct: number): UsageSeverity {
  const clamped = clampPercent(pct);
  if (clamped <= 60) return 'low';
  if (clamped <= 80) return 'medium';
  return 'high';
}

export function renderUsageBar(
  pct: number,
  {
    style,
    width,
    provider,
    colors,
    theme,
  }: {
    style: UsageBarStyle;
    width: number;
    provider: SubscriptionProvider;
    colors?: UsageBarColors;
    theme: { fg(token: 'dim' | 'success' | 'warning' | 'error', text: string): string };
  },
): string {
  const bar = renderProgressBar(pct, width, USAGE_BAR_GLYPHS[style]);
  const severity = usageSeverity(pct);
  const color = style === 'legacy' ? providerUsageColor(provider) : colors?.[severity];
  const filled = color === undefined ? theme.fg(SEVERITY_THEME_COLOR[severity], bar.filled) : dye.colorize(bar.filled, { fg: dye.hex(color) });
  return filled + theme.fg('dim', bar.empty);
}
