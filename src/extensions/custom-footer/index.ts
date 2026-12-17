import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import type { ConfigLoader } from '../../config-loader';
import { SET_AGENT_NAME_EVENT_ID } from '../../constants';
import type { SubscriptionUsageCache } from '../../libs/subscription-usage';
import { AgentActivityState } from './agent-activity-state';
import { AgentDisplayState } from './agent-display-state';
import { AnimatedIconState } from './animated-icon/animated-icon-state';
import { ANIMATED_ICON_NAMES } from './animated-icon/types';
import { CustomFooterComponent } from './footer-component';

export function registerCustomFooter(pi: ExtensionAPI, deps: { config: ConfigLoader; usageCache: SubscriptionUsageCache }): void {
  let installed = false;
  let footer: CustomFooterComponent | undefined;
  const agentDisplayState = new AgentDisplayState('DEFAULT');
  const agentActivityState = new AgentActivityState();
  const animatedIconState = new AnimatedIconState();

  const choices = [...ANIMATED_ICON_NAMES, 'random', 'off'] as const;
  pi.registerCommand('pi-qol-footer-icon', {
    description: 'Set the custom footer icon for this session',
    getArgumentCompletions: prefix => choices.filter(value => value.startsWith(prefix)).map(value => ({ value, label: value })),
    handler: async (args, ctx) => {
      if (!deps.config.isEnabled('custom_footer')) {
        ctx.ui.notify('The custom footer is disabled.', 'warning');
        return;
      }
      const argument = args.trim();
      const choice = choices.find(value => value === argument);
      if (!choice) {
        ctx.ui.notify(`Usage: /pi-qol-footer-icon <${choices.join('|')}>`, 'warning');
        return;
      }
      animatedIconState.select(choice === 'off' ? undefined : choice);
    },
  });

  pi.events.on(SET_AGENT_NAME_EVENT_ID, payload => {
    agentDisplayState.update(payload);
  });

  pi.on('agent_start', () => {
    agentActivityState.setWorking(true);
  });
  // agent_end can fire between retries or queued runs; only agent_settled marks idle.
  pi.on('agent_settled', () => {
    agentActivityState.setWorking(false);
  });
  pi.on('session_shutdown', () => {
    footer?.clearImages();
    agentActivityState.setWorking(false);
  });

  pi.on('session_start', (_event, ctx) => {
    const { defaultAgentName, display } = deps.config.getCustomFooter();
    agentDisplayState.reset(defaultAgentName);
    agentActivityState.setWorking(false);
    animatedIconState.resetSession(display.animatedIcon);
    if (!deps.config.isEnabled('custom_footer')) return;
    if (installed) return;

    ctx.ui.setFooter((tui, theme, footerData) => {
      footer = new CustomFooterComponent({
        tui,
        theme,
        footerData,
        ctx,
        config: deps.config,
        usageCache: deps.usageCache,
        agentDisplayState,
        agentActivityState,
        animatedIconState,
        getThinkingLevel: () => pi.getThinkingLevel(),
        onDisabled: () => {
          installed = false;
        },
      });
      return footer;
    });
    installed = true;
  });
}
