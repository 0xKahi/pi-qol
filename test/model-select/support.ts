/**
 * Shared harness for tests that drive the real model-select modal with real
 * key data, the real Pi keybindings and the real Mini Vim input.
 */
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Api, Model } from '@earendil-works/pi-ai';
import type { KeybindingsManager, Theme } from '@earendil-works/pi-coding-agent';
import { getKeybindings } from '@earendil-works/pi-tui';
import { ModelFormatter } from '../../src/extensions/model-select/model-formatter';
import { ModelSelectModal } from '../../src/extensions/model-select/model-select-modal';
import type { DialogOptions, ModelItem } from '../../src/extensions/model-select/types';
import { SubscriptionUsageCache } from '../../src/libs/subscription-usage';

export const KEY = {
  enter: '\r',
  esc: '\x1b',
  tab: '\t',
  shiftTab: '\x1b[Z',
  up: '\x1b[A',
  down: '\x1b[B',
  ctrlL: '\x0c',
} as const;

export const CURSOR_BLOCK = '\x1b[2 q';
export const CURSOR_BAR = '\x1b[6 q';
export const CURSOR_RESET = '\x1b[0 q';

export function model(provider: string, id: string): Model<Api> {
  return {
    id,
    name: `${provider} ${id}`,
    api: 'test-api',
    provider,
    baseUrl: 'https://example.com',
    reasoning: false,
    input: ['text'],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 128_000,
    maxTokens: 8_192,
  } as Model<Api>;
}

export function item(id: string, provider = 'test'): ModelItem {
  return ModelFormatter.toModelItem(model(provider, id));
}

export const theme = {
  fg: (_color: string, text: string) => text,
  bg: (_color: string, text: string) => text,
  bold: (text: string) => text,
} as Theme;

/** The real pi-tui keybinding registry (default bindings). */
export function realKeybindings(): KeybindingsManager {
  return getKeybindings() as unknown as KeybindingsManager;
}

export interface FakeTui {
  terminal: { rows: number; columns: number; write(data: string): void };
  writes: string[];
  renders: number;
  requestRender(): void;
  getShowHardwareCursor(): boolean;
  /** Count of cursor reset sequences written. */
  resets(): number;
  lastCursorWrite(): string | undefined;
}

export function fakeTui(showHardwareCursor = true): FakeTui {
  const tui: FakeTui = {
    writes: [],
    renders: 0,
    terminal: { rows: 24, columns: 120, write: data => void tui.writes.push(data) },
    requestRender: () => void tui.renders++,
    getShowHardwareCursor: () => showHardwareCursor,
    resets: () => tui.writes.filter(write => write === CURSOR_RESET).length,
    // biome-ignore lint/suspicious/noControlCharactersInRegex: ANSI cursor shape sequences begin with ESC.
    lastCursorWrite: () => tui.writes.findLast(write => /^\x1b\[\d q$/.test(write)),
  };
  return tui;
}

export type PickerOptions = Partial<DialogOptions> & { cwd?: string; frame?: 'inline' | 'bordered' };

export function openPicker(overrides: PickerOptions = {}, tui: FakeTui = fakeTui()) {
  const results: Array<Model<Api> | null> = [];
  const { frame, ...rest } = overrides;
  const modal = new ModelSelectModal(tui as never, theme, realKeybindings(), {
    currentModel: undefined,
    favouriteItems: [],
    favouriteLabel: 'Favourites',
    favouriteWarnings: [],
    groupLists: [],
    searchItems: [],
    hideGroupTabs: false,
    hideSearchTab: false,
    providerFilter: [],
    configWarnings: [],
    initialSearch: '',
    onDone: (result: Model<Api> | null) => void results.push(result),
    ...rest,
    usageBar: { style: 'segmented' },
    usageCache: new SubscriptionUsageCache({ api: { fetchUsage: async strategy => ({ status: 'no-auth', label: strategy.label }) } }),
    frame: frame ?? 'inline',
  } as never);
  modal.focused = true;
  const send = (...keys: string[]) => {
    for (const key of keys) modal.handleInput(key);
  };
  return { modal, tui, results, send, text: (width = 120) => modal.render(width).join('\n') };
}

/** Result rows currently rendered (one `→` marks the highlight). */
export function rows(text: string): string[] {
  return text
    .split('\n')
    .filter(line => / \[test\]/.test(line))
    .map(line => line.replace(/^[│\s]+|[│\s]+$/g, ''));
}

export function highlighted(text: string): string | undefined {
  return rows(text).find(line => line.startsWith('→'));
}

/** Point config discovery at throwaway directories; call from beforeEach/afterEach. */
export function isolateConfig() {
  const previous = process.env.PI_CODING_AGENT_DIR;
  const root = mkdtempSync(join(tmpdir(), 'pi-qol-vim-'));
  const agentDir = join(root, 'agent');
  const cwd = join(root, 'project');
  mkdirSync(agentDir, { recursive: true });
  mkdirSync(cwd, { recursive: true });
  process.env.PI_CODING_AGENT_DIR = agentDir;
  return {
    root,
    agentDir,
    cwd,
    restore() {
      if (previous === undefined) delete process.env.PI_CODING_AGENT_DIR;
      else process.env.PI_CODING_AGENT_DIR = previous;
      rmSync(root, { recursive: true, force: true });
    },
  };
}
