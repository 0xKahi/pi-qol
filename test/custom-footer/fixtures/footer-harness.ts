import { mock } from 'bun:test';
import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import type { ConfigLoader } from '../../../src/config-loader';
import { registerCustomFooter } from '../../../src/extensions/custom-footer';
import type { AnimatedIconSetting } from '../../../src/extensions/custom-footer/animated-icon/types';
import type { CustomFooterComponent } from '../../../src/extensions/custom-footer/footer-component';
import type { CustomFooterComponentDeps } from '../../../src/extensions/custom-footer/types';
import { SubscriptionUsageCache } from '../../../src/libs/subscription-usage';
import { DEFAULT_CUSTOM_FOOTER_CONFIG } from '../../../src/schemas/custom-footer-config.schema';

type Handler = (...args: any[]) => any;

export function harness(usageCache = new SubscriptionUsageCache()) {
  const handlers = new Map<string, Handler[]>();
  const eventHandlers = new Map<string, Handler>();
  const commands = new Map<string, Parameters<ExtensionAPI['registerCommand']>[1]>();
  const pi = {
    registerCommand: (name: string, command: Parameters<ExtensionAPI['registerCommand']>[1]) => commands.set(name, command),
    on: (name: string, handler: Handler) => handlers.set(name, [...(handlers.get(name) ?? []), handler]),
    events: { on: (name: string, handler: Handler) => eventHandlers.set(name, handler) },
    getThinkingLevel: () => 'off',
  } as unknown as ExtensionAPI;
  let defaultAgentName = 'DEFAULT';
  let animatedIcon: AnimatedIconSetting | undefined;
  let enabled = true;
  const config = {
    isEnabled: () => enabled,
    getCustomFooter: () => ({
      ...DEFAULT_CUSTOM_FOOTER_CONFIG,
      defaultAgentName,
      display: { ...DEFAULT_CUSTOM_FOOTER_CONFIG.display, animatedIcon },
    }),
  } as unknown as ConfigLoader;
  registerCustomFooter(pi, { config, usageCache });
  const command = commands.get('pi-qol-footer-icon')!;
  const notify = mock((_message: string, _level: string) => {});
  return {
    notify,
    complete: (prefix: string) => command.getArgumentCompletions!(prefix),
    select: (args: string) => command.handler(args, { ui: { notify } } as never),
    handlers,
    eventHandlers,
    setDefaultAgentName: (name: string) => (defaultAgentName = name),
    setAnimatedIcon: (icon: AnimatedIconSetting | undefined) => (animatedIcon = icon),
    setEnabled: (value: boolean) => (enabled = value),
    emit: (name: string, ...args: any[]) => {
      for (const handler of handlers.get(name) ?? []) handler({}, ...args);
    },
  };
}

export function startSession(app: ReturnType<typeof harness>) {
  let factory: ((...args: any[]) => CustomFooterComponent) | undefined;
  const ctx = {
    model: { id: 'model-id', provider: 'opencode-go', contextWindow: 128_000, reasoning: false },
    sessionManager: { getCwd: () => '/repo/demo', getSessionName: () => undefined, getEntries: () => [] },
    getContextUsage: () => undefined,
    ui: { setFooter: (value: typeof factory) => (factory = value) },
  };
  app.handlers.get('session_start')?.[0]?.({}, ctx);
  return { ctx, getFactory: () => factory };
}

export function createComponent(factory: (...args: any[]) => CustomFooterComponent, tui: Record<string, unknown> = {}) {
  let renders = 0;
  let branchListener: (() => void) | undefined;
  let branchUnsubscribed = false;
  const write = mock((_data: string) => {});
  const component = factory(
    { requestRender: () => renders++, terminal: { write }, ...tui },
    { fg: (_color: string, text: string) => text },
    {
      getGitBranch: () => null,
      getExtensionStatuses: () => new Map(),
      getAvailableProviderCount: () => 1,
      onBranchChange: (listener: () => void) => {
        branchListener = listener;
        return () => {
          branchUnsubscribed = true;
          branchListener = undefined;
        };
      },
    },
  );
  const { agentActivityState, animatedIconState } = (component as unknown as { deps: CustomFooterComponentDeps }).deps;
  return {
    component,
    write,
    agentActivityState,
    animatedIconState,
    renders: () => renders,
    branchListener: () => branchListener,
    branchUnsubscribed: () => branchUnsubscribed,
  };
}
