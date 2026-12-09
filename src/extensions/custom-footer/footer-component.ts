import { basename } from 'node:path';
import { dye } from '@0xkahi/cli-dye';
import type { Component } from '@earendil-works/pi-tui';
import { truncateToWidth, visibleWidth } from '@earendil-works/pi-tui';
import { PROVIDER_ICONS, pickSubscriptionUsageWindow, resolveSupportedProvider } from '../../libs/subscription-usage';
import { KittyImageSlot } from '../../libs/terminal-image';
import { AnimatedIconRenderer } from './animated-icon/renderer';
import { buildStatsLeft, buildSubscriptionUsageSegment, calculateUsageTotals, type SubscriptionUsageSegmentInput } from './token-stats';
import type { CustomFooterComponentDeps, CustomFooterConfig } from './types';

const MIN_STATS_MODEL_PADDING = 2;
const BRANCH_PILL_LEFT = '\uE0B6';
const BRANCH_ICON = '\uF418';
const BRANCH_PILL_RIGHT = '\uE0B4';

function sanitizeStatusText(text: string): string {
  return text
    .replace(/[\r\n\t]/g, ' ')
    .replace(/ +/g, ' ')
    .trim();
}

export class CustomFooterComponent implements Component {
  private readonly unsubscribeUsage: () => void;
  private readonly unsubscribeBranch: () => void;
  private readonly unsubscribeAgentDisplay: () => void;
  private readonly animatedIcon: AnimatedIconRenderer;
  private readonly providerIcon = new KittyImageSlot();
  private restoredDefaultFooter = false;
  private disposed = false;

  constructor(private readonly deps: CustomFooterComponentDeps) {
    this.unsubscribeUsage = deps.usageCache.subscribe(() => {
      if (!this.disposed) deps.tui.requestRender();
    });
    this.unsubscribeBranch = deps.footerData.onBranchChange(() => deps.tui.requestRender());
    this.unsubscribeAgentDisplay = deps.agentDisplayState.onChange(() => {
      if (!this.disposed) deps.tui.requestRender();
    });
    this.animatedIcon = new AnimatedIconRenderer({
      activity: deps.agentActivityState,
      iconState: deps.animatedIconState,
      requestRender: () => {
        if (!this.disposed) deps.tui.requestRender();
      },
      write: data => deps.tui.terminal.write(data),
    });
  }

  invalidate(): void {
    // All footer data is read live on each render.
  }

  dispose(): void {
    this.disposed = true;
    this.animatedIcon.dispose();
    this.clearProviderIcon();
    this.unsubscribeUsage();
    this.unsubscribeBranch();
    this.unsubscribeAgentDisplay();
  }

  clearProviderIcon(): void {
    this.providerIcon.dispose(data => this.deps.tui.terminal.write(data));
  }

  render(width: number): string[] {
    if (this.disposed) return [];

    if (!this.deps.config.isEnabled('custom_footer')) {
      if (!this.restoredDefaultFooter) {
        this.restoredDefaultFooter = true;
        this.animatedIcon.dispose();
        this.clearProviderIcon();
        this.deps.ctx.ui.setFooter(undefined);
        this.deps.tui.requestRender();
      }
      return [];
    }

    this.restoredDefaultFooter = false;
    if (width <= 0) {
      this.clearProviderIcon();
      return [];
    }

    const config = this.deps.config.getCustomFooter();
    const lines = [this.renderPathLine(width, config), this.renderStatsLine(width, config)];

    const extensionStatuses = this.deps.footerData.getExtensionStatuses();
    if (extensionStatuses.size > 0) {
      const statusLine = Array.from(extensionStatuses.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([, text]) => sanitizeStatusText(text))
        .join(' ');
      lines.push(truncateToWidth(statusLine, width, this.deps.theme.fg('dim', '...')));
    }

    return lines;
  }

  private renderPathLine(width: number, config: CustomFooterConfig): string {
    const cwd = this.deps.ctx.sessionManager.getCwd();
    const directoryText = `${config.icons.directory}${basename(cwd) || cwd}`;
    const branch = this.deps.footerData.getGitBranch();
    const sessionName = this.deps.ctx.sessionManager.getSessionName();

    let line = config.colors.directory
      ? dye.colorize(directoryText, { fg: dye.hex(config.colors.directory) })
      : this.deps.theme.fg('dim', directoryText);
    if (branch) line += this.renderBranchSegment(branch, config);
    if (sessionName) line += this.deps.theme.fg('dim', ` • ${sessionName}`);

    if (config.display.agentName) {
      line = `${this.renderAgentBadge(config)} ${line}`;
    }

    const ellipsis = this.deps.theme.fg('dim', '...');
    const prefix = width > 3 ? this.animatedIcon.prefix() : '';
    if (prefix) return `${prefix}   ${truncateToWidth(line, width - 3, ellipsis)}`;
    return truncateToWidth(line, width, ellipsis);
  }

  private renderBranchSegment(branch: string, config: CustomFooterConfig): string {
    if (!dye.enabled) return this.deps.theme.fg('dim', ` (${branch})`);

    const color = dye.hex(config.colors.gitBranchBg);
    const left = dye.colorize(BRANCH_PILL_LEFT, { fg: color });
    const body = dye.colorize(this.deps.theme.fg('text', `${BRANCH_ICON} ${branch}`), { bg: color });
    const right = dye.colorize(BRANCH_PILL_RIGHT, { fg: color });
    return ` ${left}${body}${right}`;
  }

  private renderAgentBadge(config: CustomFooterConfig): string {
    const agentDisplay = this.deps.agentDisplayState.snapshot();
    const badgeText = ` ${agentDisplay.name} `;
    const color = agentDisplay.eventColor ?? config.colors.agentName;
    if (color) {
      return dye
        .colorize({ fg: dye.hex(color) })
        .bold()
        .inverse(badgeText);
    }
    return dye.inverse(dye.bold(this.deps.theme.fg('accent', badgeText)));
  }

  private renderStatsLine(width: number, config: CustomFooterConfig): string {
    const model = this.deps.ctx.model;
    const usingSubscription = model ? this.isUsingSubscription(model) : false;
    const contextUsage = this.deps.ctx.getContextUsage();
    const contextWindow = contextUsage?.contextWindow ?? model?.contextWindow ?? 0;
    const usage = this.getSubscriptionUsage(usingSubscription);
    const statsOptions = {
      totals: calculateUsageTotals(this.deps.ctx.sessionManager.getEntries()),
      display: config.display,
      icons: config.icons,
      contextUsage,
      contextWindow,
      usingSubscription,
      theme: this.deps.theme,
    };
    const buildLeft = (lead: Parameters<typeof buildSubscriptionUsageSegment>[0]['lead']) =>
      buildStatsLeft({
        ...statsOptions,
        subscriptionUsageSegment: usage ? buildSubscriptionUsageSegment({ ...statsOptions, colors: config.colors, lead, usage }) : undefined,
      });

    const iconFits =
      usage &&
      config.display.subscriptionProviderIcon === 'auto' &&
      this.providerIcon.supported() &&
      visibleWidth(buildLeft({ kind: 'icon', escape: '' })) <= width;
    let statsLeft: string;
    if (iconFits) {
      const placement = this.providerIcon.place(PROVIDER_ICONS[usage.provider], { columns: 2, rows: 1 });
      statsLeft = buildLeft({ kind: 'icon', escape: placement });
    } else {
      this.clearProviderIcon();
      statsLeft = buildLeft({ kind: 'text' });
      if (visibleWidth(statsLeft) > width) {
        statsLeft = truncateToWidth(statsLeft, width, this.deps.theme.fg('dim', '...'));
      }
    }
    const statsLeftWidth = visibleWidth(statsLeft);

    const rightWithoutProvider = this.buildModelNameSegment(config);
    let rightSide = rightWithoutProvider;

    if (this.deps.footerData.getAvailableProviderCount() > 1 && model) {
      const candidate = `${this.deps.theme.fg('dim', `(${model.provider}) `)}${rightWithoutProvider}`;
      if (statsLeftWidth + MIN_STATS_MODEL_PADDING + visibleWidth(candidate) <= width) {
        rightSide = candidate;
      }
    }

    const rightSideWidth = visibleWidth(rightSide);
    const totalNeeded = statsLeftWidth + MIN_STATS_MODEL_PADDING + rightSideWidth;

    if (totalNeeded <= width) {
      return `${statsLeft}${' '.repeat(width - statsLeftWidth - rightSideWidth)}${rightSide}`;
    }

    const availableForRight = width - statsLeftWidth - MIN_STATS_MODEL_PADDING;
    if (availableForRight <= 0) return statsLeft;

    const truncatedRight = truncateToWidth(rightSide, availableForRight, '');
    const truncatedRightWidth = visibleWidth(truncatedRight);
    return `${statsLeft}${' '.repeat(Math.max(0, width - statsLeftWidth - truncatedRightWidth))}${truncatedRight}`;
  }

  private isUsingSubscription(model: NonNullable<CustomFooterComponentDeps['ctx']['model']>): boolean {
    if (model.provider === 'kimi-coding' || model.provider === 'opencode-go') return true;

    return (
      this.deps.ctx.modelRegistry.isUsingOAuth(model) && this.deps.ctx.modelRegistry.getProvider(model.provider)?.auth?.oauth?.isSubscription === true
    );
  }

  private buildModelNameSegment(config: CustomFooterConfig): string {
    const model = this.deps.ctx.model;
    const modelName = model?.id ?? 'no-model';
    const modelNameSegment = config.colors.modelName
      ? dye.colorize(modelName, { fg: dye.hex(config.colors.modelName) })
      : this.deps.theme.fg('dim', modelName);

    if (!model?.reasoning) return modelNameSegment;

    const thinkingLevel = this.deps.getThinkingLevel() || 'off';
    const thinkingLabel = thinkingLevel === 'off' ? 'thinking off' : thinkingLevel;
    return `${modelNameSegment}${this.deps.theme.fg('dim', ` • ${thinkingLabel}`)}`;
  }

  private getSubscriptionUsage(usingSubscription: boolean): SubscriptionUsageSegmentInput | undefined {
    const model = this.deps.ctx.model;
    if (!model || !usingSubscription) return undefined;

    const provider = resolveSupportedProvider(model.provider);
    if (!provider) return undefined;

    const entry = this.deps.usageCache.ensureFresh(provider);
    const response = entry?.result;
    if (!response || response.status === 'no-auth' || response.status === 'expired') return undefined;

    const windows = response.status === 'ok' ? response.windows : entry?.lastSuccess?.windows;
    const window = pickSubscriptionUsageWindow(windows ?? []);
    if (!window) return undefined;

    return {
      provider,
      responseLabel: response.label,
      windowLabel: window.label,
      usedPercent: window.usedPercent,
      resetDescription: window.resetAt ? this.deps.usageCache.formatResetDescription(window.resetAt) : undefined,
    };
  }
}
