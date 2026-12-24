import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent';
import type { ConfigLoader } from '../../config-loader';
import { COMMAND_NAME, PI_VIM_KEY_EVENT_ID } from './constants';
import { runBetterSessionTree } from './select-flow';

function canPresent(ctx: ExtensionContext): boolean {
  return ctx.mode === 'tui' && ctx.hasUI && typeof ctx.ui.custom === 'function';
}

/** Lazily registers Better Session Tree after the first enabled session starts. */
export function registerBetterSessionTree(pi: ExtensionAPI, configLoader: ConfigLoader): void {
  let registered = false;
  let latestCtx: ExtensionContext | undefined;
  const enabled = () => configLoader.isEnabled('better_session_tree');

  pi.on('session_start', (_event, ctx) => {
    latestCtx = ctx;
    if (registered || !enabled()) return;
    registered = true;

    pi.registerCommand(COMMAND_NAME, {
      description: 'Browse, navigate, and jump to messages in the session tree',
      handler: async (args, ctx) => {
        latestCtx = ctx;
        if (args.trim()) {
          ctx.ui.notify(`/${COMMAND_NAME} accepts no arguments.`, 'error');
          return;
        }
        if (!enabled()) {
          ctx.ui.notify('(pi-qol) better_session_tree is disabled', 'warning');
          return;
        }
        if (!canPresent(ctx)) {
          ctx.ui.notify(`/${COMMAND_NAME} requires TUI mode.`, 'warning');
          return;
        }
        if (ctx.sessionManager.getTree().length === 0) {
          ctx.ui.notify('No entries in session', 'info');
          return;
        }
        const { layout, maxHeight } = configLoader.getBetterSessionTreeConfig();
        await runBetterSessionTree({ pi, ctx, layout, maxHeight });
      },
    });

    pi.events.on(PI_VIM_KEY_EVENT_ID, () => {
      if (!latestCtx || !enabled() || !canPresent(latestCtx)) return;
      if (!pi.getCommands().some(command => command.name === COMMAND_NAME)) return;
      // Dispatch via Pi so navigation receives an ExtensionCommandContext.
      pi.sendUserMessage(`/${COMMAND_NAME}`, { expandPromptTemplates: true });
    });
  });
}
