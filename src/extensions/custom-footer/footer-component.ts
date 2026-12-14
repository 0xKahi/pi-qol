import { basename } from 'node:path';
import { dye } from '@0xkahi/cli-dye';
import type { Component } from '@earendil-works/pi-tui';
import { truncateToWidth, visibleWidth } from '@earendil-works/pi-tui';
import { PROVIDER_ICONS, pickSubscriptionUsageWindow, resolveSupportedProvider } from '../../libs/subscription-usage';
import { ICON_COLUMNS, KittyImageSlot } from '../../libs/terminal-image';
import { AnimatedIconRenderer } from './animated-icon/renderer';
import { buildStatsLeft, buildSubscriptionUsageSegment, calculateUsageTotals, type SubscriptionUsageSegmentInput } from './token-stats';
import type { CustomFooterComponentDeps, CustomFooterConfig } from './types';

const MIN_STATS_MODEL_PADDING = 2;
// Non-empty (so the segment keeps its separator) but zero-width, standing in for the real placement while measuring.
const ZERO_WIDTH_PLACEHOLDER = '\x1b_G\x1b\\';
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
  private disableGeneration = 0;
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
      icons: deps.animatedIcons,
      requestRender: () => {
        if (!this.disposed && !this.restoredDefaultFooter) deps.tui.requestRender();
      },
      write: data => deps.tui.terminal.write(data),
      fullscreen: () => deps.tui.mode === 'fullscreen',
      rows: () => deps.tui.terminal.rows,
      screenLines: () => {
        const tui = deps.tui as { getScreenLines?: () => string[] };
        return typeof tui.getScreenLines === 'function' ? tui.getScreenLines() : undefined;
      },
    });
  }

  invalidate(): void {
    // Footer data is read live on each render; only native icon uploads may need resending.
    this.animatedIcon.invalidate();
  }

  dispose(): void {
    this.disposed = true;
    this.clearImages();
    this.animatedIcon.dispose();
    this.unsubscribeUsage();
    this.unsubscribeBranch();
    this.unsubscribeAgentDisplay();
  }

  /** Out-of-band cleanup of every image this footer placed. Never call from render(). */
  clearImages(): void {
    this.animatedIcon.clear();
    this.providerIcon.dispose(data => this.deps.tui.terminal.write(data));
  }

  render(width: number): string[] {
    if (this.disposed) return [];

    if (!this.deps.config.isEnabled('custom_footer')) {
      if (!this.restoredDefaultFooter) {
        this.restoredDefaultFooter = true;
        // Invalidate pending frame loads now so a completion queued before the deferred cleanup cannot repaint or place an icon.
        this.animatedIcon.cancelPending();
        // Defer teardown so no terminal write happens inside the synchronous render frame.
        const generation = ++this.disableGeneration;
        queueMicrotask(() => {
          // Skip if disposed or the footer was re-enabled before the microtask ran.
          if (this.disposed || !this.restoredDefaultFooter || generation !== this.disableGeneration) return;
          this.clearImages();
          this.deps.onDisabled?.();
          this.deps.ctx.ui.setFooter(undefined);
          this.deps.tui.requestRender();
        });
      }
      return [];
    }

    this.restoredDefaultFooter = false;
    if (width <= 0) {
      // Hidden: emit inline deletions so they ride inside Pi's synchronized frame.
      const cleanup = this.animatedIcon.prefix(0).escape + this.providerIcon.clearInline();
      return cleanup ? [cleanup] : [];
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
    const { escape: iconEscape, columns } = this.animatedIcon.prefix(width);
    if (columns > 0) return `${iconEscape} ${truncateToWidth(line, width - columns - 1, ellipsis)}`;
    return `${iconEscape}${truncateToWidth(line, width, ellipsis)}`;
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

    // visibleWidth() does not understand CSI cursor-forward, so measure the text-only layout and add the image columns explicitly.
    const iconTextWidth = usage ? visibleWidth(buildLeft({ kind: 'icon', escape: ZERO_WIDTH_PLACEHOLDER })) + ICON_COLUMNS : 0;
    const iconFits = usage && config.display.subscriptionProviderIcon === 'auto' && this.providerIcon.supported() && iconTextWidth <= width;
    let statsLeft: string;
    let statsLeftWidth: number;
    if (iconFits) {
      const placement = this.providerIcon.place(PROVIDER_ICONS[usage.provider], { columns: ICON_COLUMNS, rows: 1 });
      statsLeft = buildLeft({ kind: 'icon', escape: placement });
      statsLeftWidth = iconTextWidth;
    } else {
      statsLeft = buildLeft({ kind: 'text' });
      if (visibleWidth(statsLeft) > width) {
        statsLeft = truncateToWidth(statsLeft, width, this.deps.theme.fg('dim', '...'));
      }
      statsLeftWidth = visibleWidth(statsLeft);
      statsLeft = `${this.providerIcon.clearInline()}${statsLeft}`;
    }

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
