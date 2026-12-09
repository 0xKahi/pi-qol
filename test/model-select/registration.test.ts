import { afterEach, beforeEach, expect, test } from 'bun:test';
import type { ExtensionAPI, ExtensionContext, KeybindingsManager, Theme } from '@earendil-works/pi-coding-agent';
import type { ConfigLoader } from '../../src/config-loader';
import { registerModelSelect } from '../../src/extensions/model-select';
import { PI_VIM_KEY_EVENT_ID } from '../../src/extensions/model-select/constants';
import type { ModelSelectModal } from '../../src/extensions/model-select/model-select-modal';
import { SubscriptionUsageCache } from '../../src/libs/subscription-usage';
import { CustomFooterConfigSchema } from '../../src/schemas/custom-footer-config.schema';
import { ModelSelectConfigSchema } from '../../src/schemas/model-select.config.schema';
import { fakeTui, isolateConfig, realKeybindings } from './support';

let env: ReturnType<typeof isolateConfig>;
beforeEach(() => {
  env = isolateConfig();
});
afterEach(() => env.restore());

test('vim event and command mount the same modal and read bar settings on each open', async () => {
  const sessions: Array<(event: unknown, ctx: ExtensionContext) => void> = [];
  let eventHandler: (() => void) | undefined;
  let commandHandler: ((args: string, ctx: ExtensionContext) => Promise<void>) | undefined;
  const opened: ModelSelectModal[] = [];
  const applied: unknown[] = [];
  const usageRows: string[] = [];
  let enabled = true;
  let legacyUsageBar = false;
  const pi = {
    on: (_name: string, handler: (event: unknown, ctx: ExtensionContext) => void) => sessions.push(handler),
    registerCommand: (_name: string, command: { handler: typeof commandHandler }) => {
      commandHandler = command.handler;
    },
    events: {
      on: (name: string, handler: () => void) => {
        expect(name).toBe(PI_VIM_KEY_EVENT_ID);
        eventHandler = handler;
      },
    },
    setModel: async (model: unknown) => {
      applied.push(model);
      return true;
    },
  } as unknown as ExtensionAPI;
  const theme = { fg: (_color: string, text: string) => text, bold: (text: string) => text } as Theme;
  const keys = realKeybindings();
  const ctx = {
    hasUI: true,
    cwd: env.cwd,
    modelRegistry: { refresh: () => undefined, getAvailable: () => [], getError: () => undefined },
    ui: {
      notify: () => undefined,
      custom: async (factory: (tui: unknown, theme: Theme, keys: KeybindingsManager, done: (result: unknown) => void) => ModelSelectModal) => {
        let result: unknown;
        const modal = factory(fakeTui() as never, theme, keys, value => {
          result = value;
        });
        opened.push(modal);
        expect(modal.activeSectionIndex).toBe(0);
        expect(modal.render(120)[0]).toContain('Usage');
        modal.handleInput('\x0c');
        usageRows.push(modal.render(120).find(line => line.includes('81%')) ?? '');
        modal.handleInput('q');
        return result;
      },
    },
  } as unknown as ExtensionContext;
  const config = {
    isEnabled: (feature: string) => feature === 'model_select' && enabled,
    getModelSelect: () => ModelSelectConfigSchema.parse({ enabled: true }),
    getCustomFooter: () => CustomFooterConfigSchema.parse({ enabled: false, display: { legacyUsageBar } }),
  } as unknown as ConfigLoader;
  const usageCache = new SubscriptionUsageCache({
    api: { fetchUsage: async strategy => ({ status: 'ok', label: strategy.label, windows: [{ label: 'Week', usedPercent: 81 }] }) },
  });
  usageCache.ensureFresh('anthropic');
  await Bun.sleep(0);
  registerModelSelect(pi, { config, usageCache });
  expect(eventHandler).toBeUndefined();
  sessions[0]?.({}, ctx);
  eventHandler?.();
  await Bun.sleep(0);
  expect(opened.length).toBe(1);
  legacyUsageBar = true;
  await commandHandler?.('', ctx);
  expect(opened.length).toBe(2);
  expect(usageRows[0]).toMatch(/▰{8}.*▱{2}/);
  expect(usageRows[1]).toMatch(/█{8}.*░{2}/);
  expect(applied).toEqual([]);
  enabled = false;
  eventHandler?.();
  await Bun.sleep(0);
  expect(opened.length).toBe(2);
});
