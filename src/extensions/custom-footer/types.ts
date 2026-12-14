import type { ExtensionContext } from '@earendil-works/pi-coding-agent';
import type { TUI } from '@earendil-works/pi-tui';
import type { ConfigLoader } from '../../config-loader';
import type { SubscriptionProvider, SubscriptionUsageCache } from '../../libs/subscription-usage';
import type { Config } from '../../schemas/config.schema';
import type { AgentActivityState } from './agent-activity-state';
import type { AgentDisplayState } from './agent-display-state';
import type { AnimatedIconState } from './animated-icon/animated-icon-state';
import type { AnimatedIconRegistry } from './animated-icon/icons';

export type SupportedProvider = SubscriptionProvider;

export type CustomFooterConfig = Config['custom_footer'];
export type CustomFooterColors = CustomFooterConfig['colors'];
export type CustomFooterDisplay = CustomFooterConfig['display'];
export type CustomFooterIcons = CustomFooterConfig['icons'];

export type FooterTheme = {
  fg(color: 'accent' | 'dim' | 'error' | 'success' | 'text' | 'warning', text: string): string;
};

export type FooterDataProvider = {
  getGitBranch(): string | null;
  getExtensionStatuses(): ReadonlyMap<string, string>;
  getAvailableProviderCount(): number;
  onBranchChange(cb: () => void): () => void;
};

export type CustomFooterComponentDeps = {
  tui: TUI;
  theme: FooterTheme;
  footerData: FooterDataProvider;
  ctx: ExtensionContext;
  config: ConfigLoader;
  agentDisplayState: AgentDisplayState;
  agentActivityState: AgentActivityState;
  animatedIconState: AnimatedIconState;
  usageCache: SubscriptionUsageCache;
  getThinkingLevel: () => string;
  /** Frame registry override for tests; defaults to the shared lazy registry. */
  animatedIcons?: AnimatedIconRegistry;
  /** Called once when the footer disables itself at runtime and restores the default footer. */
  onDisabled?: () => void;
};

export type UsageTotals = {
  totalInput: number;
  totalOutput: number;
  totalCacheRead: number;
  totalCacheWrite: number;
  totalCost: number;
  latestCacheHitRate?: number;
};
