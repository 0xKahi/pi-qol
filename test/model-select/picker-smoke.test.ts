import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import type { Api, Model } from '@earendil-works/pi-ai';
import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent';
import { type Component, CURSOR_MARKER } from '@earendil-works/pi-tui';
import type { ConfigLoader } from '../../src/config-loader';
import { showModelSelector } from '../../src/extensions/model-select';
import { SubscriptionUsageCache } from '../../src/libs/subscription-usage';
import { DEFAULT_CUSTOM_FOOTER_CONFIG } from '../../src/schemas/custom-footer-config.schema';
import { ModelSelectConfigSchema } from '../../src/schemas/model-select.config.schema';
import { CURSOR_BAR, CURSOR_BLOCK, CURSOR_RESET, fakeTui, highlighted, isolateConfig, KEY, model, realKeybindings, rows, theme } from './support';

let env: ReturnType<typeof isolateConfig>;
beforeEach(() => {
  env = isolateConfig();
});
afterEach(() => env.restore());

const models = [model('test', 'alpha'), model('test', 'beta'), model('test', 'gamma')];

/** Drive the real `/select-model` flow through a fake host `ui.custom`. */
async function runPicker(
  layout: 'inline' | 'overlay',
  script: (modal: Component, tui: ReturnType<typeof fakeTui>, send: (...keys: string[]) => void) => void,
) {
  const tui = fakeTui();
  const applied: Array<Model<Api>> = [];
  let customOptions: unknown;
  let firstLine = '';
  const ctx = {
    hasUI: true,
    cwd: env.cwd,
    model: undefined,
    modelRegistry: {
      refresh: () => undefined,
      getError: () => undefined,
      getAvailable: () => models,
      find: (provider: string, id: string) => models.find(m => m.provider === provider && m.id === id),
      hasConfiguredAuth: () => true,
    },
    ui: {
      notify: () => undefined,
      custom: (
        factory: (tui: unknown, theme: unknown, keys: unknown, done: (value: unknown) => void) => Component & { dispose?(): void; focused?: boolean },
        options?: unknown,
      ) =>
        new Promise(resolve => {
          customOptions = options;
          const modal = factory(tui, theme, realKeybindings(), value => resolve(value));
          modal.focused = true;
          firstLine = modal.render(100)[0] ?? '';
          script(modal, tui, (...keys) => {
            for (const key of keys) modal.handleInput?.(key);
          });
          // Hosts call dispose() once the custom component resolves.
          void Promise.resolve().then(() => modal.dispose?.());
        }),
    },
  } as unknown as ExtensionContext;
  const pi = {
    setModel: async (m: Model<Api>) => {
      applied.push(m);
      return true;
    },
    setThinkingLevel: () => undefined,
  } as unknown as ExtensionAPI;
  const configLoader = {
    getCustomFooter: () => DEFAULT_CUSTOM_FOOTER_CONFIG,
    getModelSelect: () =>
      ModelSelectConfigSchema.parse({ enabled: true, layout, favourite: models.map(m => ({ provider: m.provider, modelId: m.id })) }),
  } as unknown as ConfigLoader;
  await showModelSelector(
    pi,
    '',
    ctx,
    configLoader,
    new SubscriptionUsageCache({ api: { fetchUsage: async s => ({ status: 'no-auth', label: s.label }) } }),
  );
  return { applied, tui, customOptions, firstLine };
}

describe.each(['inline', 'overlay'] as const)('picker smoke (%s)', layout => {
  test('mode prefix, Normal and Insert navigation, filtering, submit and cursor restoration', async () => {
    const run = await runPicker(layout, (modal, tui, send) => {
      const text = () => modal.render(120).join('\n');
      const filterLine = () => {
        const lines = modal.render(120).map(line => stripVTControlCharacters(line.replace(CURSOR_MARKER, '')).replace(/^[│\s]+|[│\s]+$/g, ''));
        const caption = lines.indexOf('Filter:');
        return caption < 0 ? undefined : lines[caption + 1];
      };
      expect(filterLine()).toBe('N');
      expect(highlighted(text())).toBe('→ alpha [test]');
      send('j');
      expect(highlighted(text())).toBe('→ beta [test]');
      send('k');
      expect(highlighted(text())).toBe('→ alpha [test]');
      expect(tui.lastCursorWrite()).toBe(CURSOR_BLOCK);

      send('i', 'a');
      expect(tui.lastCursorWrite()).toBe(CURSOR_BAR);
      expect(filterLine()).toBe('I a');
      const [first, second] = rows(text());
      expect(first).toBe('→ alpha [test]');
      send('\x1b[106;5u'); // Ctrl+J (Kitty CSI-u)
      expect(highlighted(text())).toBe(`→ ${second}`);
      expect(filterLine()).toBe('I a');
      send('\x1b[107;5u'); // Ctrl+K (Kitty CSI-u)
      expect(highlighted(text())).toBe('→ alpha [test]');
      expect(filterLine()).toBe('I a');

      send('m');
      expect(filterLine()).toBe('I am');
      expect(rows(text())).toEqual(['→ gamma [test]']);
      send('\x1b[13u'); // Enter (Kitty CSI-u)
    });
    expect(run.applied).toEqual([models[2] as Model<Api>]);
    expect(run.tui.writes.at(-1)).toBe(CURSOR_RESET);
    expect(run.tui.resets()).toBe(1);
    expect(run.customOptions !== undefined).toBe(layout === 'overlay');
    if (layout === 'overlay') expect(run.firstLine).toMatch(/^╭/);
    else expect(run.firstLine).not.toMatch(/^╭/);
  });

  test('cancellation selects nothing and restores the cursor', async () => {
    const run = await runPicker(layout, (_modal, _tui, send) => {
      send('i', 'a');
      send(KEY.esc, KEY.esc);
    });
    expect(run.applied).toEqual([]);
    expect(run.tui.writes.at(-1)).toBe(CURSOR_RESET);
    expect(run.tui.resets()).toBe(1);
  });
});

describe('picker config isolation', () => {
  test('session cwd reaches Mini Vim: a project kj remap makes Esc in Insert dismiss', async () => {
    const dir = join(env.cwd, '.pi', 'extensions', 'pi-vim-keys');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'config.json'), JSON.stringify({ normalModeRemap: { type: 'sequence', firstKey: 'k', secondKey: 'j' } }));
    const run = await runPicker('inline', (_modal, _tui, send) => {
      send('i', KEY.esc); // sequence remap: Vim does not use Esc, so the picker dismisses
    });
    expect(run.applied).toEqual([]);
  });

  test('default agent dir yields default Esc remap (isolated from developer config)', async () => {
    const run = await runPicker('inline', (modal, _tui, send) => {
      send('i', KEY.esc);
      expect(highlighted((modal.render(120) as string[]).join('\n'))).toBe('→ alpha [test]');
      send(KEY.enter);
    });
    expect(run.applied).toEqual([models[0] as Model<Api>]);
  });
});
