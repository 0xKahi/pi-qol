/** Drives the tree through Pi's fullscreen TUI with raw terminal mouse input. */
import { afterEach, beforeEach, expect, mock, spyOn, test } from 'bun:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type ExtensionAPI, type ExtensionCommandContext, type ExtensionContext, SessionManager } from '@earendil-works/pi-coding-agent';
import {
  type Component,
  type OverlayOptions,
  ScrollView,
  stripTerminalSequences,
  type Terminal,
  type TUI,
  TuiAltScreen,
  VStack,
} from '@earendil-works/pi-tui';
import { runBetterSessionTree } from '../../src/extensions/better-session-tree/select-flow';
import { openTreeDialog, type TreeDialogSelection } from '../../src/extensions/better-session-tree/tree-dialog';
import type { FilterMode } from '../../src/extensions/better-session-tree/tree-model';
import type { ModalLayout } from '../../src/libs/modal';
import { isolateConfig, KEY, realKeybindings, theme } from '../model-select/support';

const LAYOUTS: ModalLayout[] = ['inline', 'overlay'];
const treeTheme = { ...theme, italic: (text: string) => text };
let env: ReturnType<typeof isolateConfig>;
let cleanup: (() => void) | undefined;
let clock: ReturnType<typeof spyOn<DateConstructor, 'now'>>;
let now = 1_000_000;

beforeEach(() => {
  env = isolateConfig();
  clock = spyOn(Date, 'now').mockImplementation(() => now);
});
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  clock.mockRestore();
  env.restore();
});

interface MountOptions {
  layout: ModalLayout;
  query?: string;
  filter?: FilterMode;
  selected?: number;
  /** Add an active branch (message 90, message 91) after message 5. */
  fork?: boolean;
}

function host() {
  let input: (data: string) => void = () => {};
  const terminal = {
    ...Object.fromEntries(
      [
        'stop',
        'moveBy',
        'hideCursor',
        'showCursor',
        'clearLine',
        'clearFromCursor',
        'clearScreen',
        'setTitle',
        'setProgress',
        'setProgramStatus',
        'write',
      ].map(name => [name, () => {}]),
    ),
    start: (onInput: (data: string) => void) => {
      input = onInput;
    },
    drainInput: async () => {},
    columns: 100,
    rows: 40,
    kittyProtocolActive: false,
  } as unknown as Terminal;
  const copySelection = mock(async (_text: string) => true);
  const tui = new TuiAltScreen(terminal, false, undefined, { copySelection });
  const transcript = new ScrollView(
    { render: () => Array.from({ length: 200 }, (_, i) => `transcript ${i}`), invalidate() {} },
    { follow: 'end', primary: true },
  );
  const dock = new VStack([]);
  tui.setLayoutRoot(
    new VStack([
      { component: transcript, basis: 0, grow: 1 },
      { component: dock, basis: 'auto' },
    ]),
  );
  tui.start();
  const render = () => (tui as unknown as { doRender(): void }).doRender();

  /** Pi's custom-UI mounting, reduced to placement, focus and disposal. */
  const custom = <T>(
    factory: (tui: TUI, theme: unknown, keybindings: unknown, done: (value: T) => void) => Component & { dispose?(): void },
    options?: { overlay?: boolean; overlayOptions?: OverlayOptions },
  ) =>
    new Promise<T>(resolve => {
      const component = factory(tui as unknown as TUI, treeTheme, realKeybindings(), value => {
        if (handle) handle.hide();
        else {
          dock.removeChild(component);
          tui.setFocus(null);
        }
        component.dispose?.();
        resolve(value);
      });
      const handle = options?.overlay ? tui.showOverlay(component, options.overlayOptions) : undefined;
      if (!handle) {
        dock.addChild(component);
        tui.setFocus(component);
      }
      cleanup = () => {
        component.dispose?.();
        tui.stop();
      };
      render();
    });

  const screen = () => {
    render();
    return tui.getScreenLines().map(line => stripTerminalSequences(line));
  };
  const at = (text: string, offset = 0) => {
    const lines = screen();
    // Search from the bottom: the inline tree sits below the transcript.
    const y = lines.findLastIndex(line => line.includes(text));
    if (y < 0) throw new Error(`"${text}" is not on screen:\n${lines.join('\n')}`);
    return { x: (lines[y] ?? '').indexOf(text) + offset, y };
  };
  type Point = ReturnType<typeof at>;
  const sgr = (button: number, { x, y }: Point, end = 'M') => {
    input(`\x1b[<${button};${x + 1};${y + 1}${end}`);
    render();
  };
  const click = (point: Point, count = 1) => {
    now += 10_000; // Separate this from earlier clicks.
    for (let i = 0; i < count; i++) {
      now += 50;
      sgr(0, point);
      sgr(0, point, 'm');
    }
  };
  const drag = (from: Point, ...path: Point[]) => {
    now += 10_000;
    sgr(0, from);
    for (const point of path) sgr(32, point);
    sgr(0, path.at(-1) ?? from, 'm');
  };
  return {
    tui,
    custom,
    transcript,
    copySelection,
    screen,
    at,
    sgr,
    click,
    drag,
    wheel: (point: Point, direction: -1 | 1, alt = false) => sgr((direction < 0 ? 64 : 65) + (alt ? 8 : 0), point),
    send: (...keys: string[]) => {
      for (const key of keys) input(key);
      render();
    },
    selected: () => /› .*?(message \d+)/.exec(screen().join('\n'))?.[1],
    query: () => /(?:^|│)[NIVL] (.*?)\s*(?:│.*)?$/m.exec(screen().join('\n'))?.[1],
  };
}

function session(fork = false) {
  const sessionManager = SessionManager.inMemory(env.cwd);
  const ids: string[] = [];
  for (let i = 0; i < 40; i++) ids.push(sessionManager.appendMessage({ role: 'user', content: `message ${i}`, timestamp: 0 }));
  if (fork) {
    sessionManager.branch(ids[5] ?? '');
    for (const n of [90, 91]) ids.push(sessionManager.appendMessage({ role: 'user', content: `message ${n}`, timestamp: 0 }));
  }
  return { sessionManager, ids, leaf: ids.at(-1) };
}

function open({ layout, query = '', filter = 'default', selected = 39, fork }: MountOptions) {
  const app = host();
  const { sessionManager, ids, leaf } = session(fork);
  const results: (TreeDialogSelection | undefined)[] = [];
  const setLabel = mock((id: string, label: string | undefined) => void sessionManager.appendLabelChange(id, label));
  const ctx = { cwd: env.cwd, sessionManager, ui: { custom: app.custom } } as unknown as ExtensionContext;
  const result = openTreeDialog({ setLabel } as unknown as ExtensionAPI, ctx, {
    layout,
    maxHeight: 0.4,
    initialFilter: filter,
    snapshot: { selectedId: ids[selected] ?? null, filter, query, folded: new Set() },
  });
  void result.then(value => results.push(value));
  return { ...app, sessionManager, ids, leaf, results, result };
}

test.each(LAYOUTS)('search clicks place the caret and select a word or the whole query (%s)', layout => {
  const tree = open({ layout, query: 'one two three' });
  tree.click(tree.at('one two', 4));
  tree.send('i', 'X', KEY.esc);
  expect(tree.at('one Xtwo three')).toBeDefined();

  tree.click(tree.at('three', 1), 2);
  tree.send('d');
  expect(tree.query()).toBe('one Xtwo');

  tree.click(tree.at('one', 1), 3);
  tree.send('d');
  expect(tree.query()).toBe('');
  expect(tree.results).toEqual([]);
  expect(tree.copySelection).not.toHaveBeenCalled();
});

test.each(LAYOUTS)('a search drag keeps the gesture over the list and yanks from Visual mode (%s)', layout => {
  const tree = open({ layout, query: 'message' });
  const before = tree.selected();
  const row = tree.at('message 38');
  tree.drag(tree.at('N message', 2), { x: row.x, y: row.y - 1 }, { x: tree.at('N message', 5).x, y: row.y });
  expect(tree.selected()).toBe(before);
  tree.send('y', '$', 'p');
  expect(tree.query()).toBe('messagemess');
  expect(tree.results).toEqual([]);
  expect(tree.copySelection).not.toHaveBeenCalled();
});

test.each(LAYOUTS)('with Mini Vim mouse support off, a search drag selects and copies screen text (%s)', layout => {
  const dir = join(env.agentDir, 'extensions', 'pi-vim-keys');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ mouse: false }));
  const tree = open({ layout, query: 'message' });
  tree.drag(tree.at('N message', 2), tree.at('N message', 5));
  expect(tree.copySelection).toHaveBeenCalledWith('mess');
  expect(tree.at('N message')).toBeDefined();
});

test.each(LAYOUTS)('a click selects the rendered entry in a scrolled list without moving the window (%s)', layout => {
  const tree = open({ layout, selected: 20 });
  const target = tree.at('message 22');
  tree.click(target);
  expect(tree.selected()).toBe('message 22');
  expect(tree.at('message 22').y).toBe(target.y);
  tree.send('j'); // The dialog keeps keyboard focus.
  expect(tree.selected()).toBe('message 23');
  expect(tree.results).toEqual([]);
  expect(tree.sessionManager.getLeafId()).toBe(tree.leaf ?? null);
});

test.each(LAYOUTS)('clicks and wheel follow filtered and folded rows and keep the query (%s)', layout => {
  const tree = open({ layout, query: 'message 1', filter: 'user-only', selected: 14 });
  tree.click(tree.at('message 12'));
  expect(tree.selected()).toBe('message 12');
  tree.wheel(tree.at('message 12'), -1);
  expect(tree.selected()).toBe('message 11');
  for (let i = 0; i < 4; i++) tree.wheel(tree.at('message 12'), -1);
  expect(tree.selected()).toBe('message 1');
  expect(tree.query()).toBe('message 1');
  expect(tree.screen().join('\n')).toContain('[user-only]');
});

test.each(LAYOUTS)('clicks map to the rows left after folding a branch (%s)', layout => {
  const tree = open({ layout, fork: true, selected: 40 });
  expect(tree.selected()).toBe('message 90');
  tree.send('\x1b[1;5D'); // Fold.
  expect(tree.screen().join('\n')).not.toContain('message 91');
  tree.click(tree.at('message 7'));
  expect(tree.selected()).toBe('message 7');
});

test.each(LAYOUTS)('wheel over entries stops at the ends without scrolling the transcript (%s)', layout => {
  const tree = open({ layout, selected: 38 });
  const top = tree.transcript.scrollTop;
  const row = tree.at('message 38');
  tree.wheel(row, 1);
  expect(tree.selected()).toBe('message 39');
  for (let i = 0; i < 3; i++) tree.wheel(row, 1);
  expect(tree.selected()).toBe('message 39');
  tree.wheel(row, -1, true); // Alt scrolls several lines per event.
  const selected = Number(tree.selected()?.split(' ')[1]);
  expect(selected).toBeLessThan(38);
  for (let i = 0; i < 60; i++) tree.wheel(row, -1);
  expect(tree.selected()).toBe('message 0');
  expect(tree.transcript.scrollTop).toBe(top);
  expect(tree.results).toEqual([]);
});

test.each(LAYOUTS)('clicks on the frame, title, status, hints and empty state do nothing (%s)', layout => {
  const tree = open({ layout, selected: 20 });
  const title = tree.at('Better Session Tree');
  for (const point of [title, { x: title.x, y: title.y - 1 }, tree.at('(21/40)'), tree.at('Navigate')]) tree.click(point, 2);
  expect(tree.selected()).toBe('message 20');
  tree.send('i', 'nothing matches');
  tree.click(tree.at('No entries found'), 2);
  expect(tree.results).toEqual([]);
});

test.each(
  LAYOUTS.flatMap(layout => [
    { layout, place: 'the middle of a word', offset: 3 },
    { layout, place: 'the space between words', offset: 7 },
    { layout, place: 'the blank end of the row', offset: 30 },
  ]),
)('double-click on $place confirms the clicked entry once and releases focus ($layout)', async ({ layout, offset }) => {
  const tree = open({ layout, selected: 20 });
  tree.click(tree.at('message 18', offset), 3);
  expect(await tree.result).toMatchObject({ entryId: tree.ids[18], snapshot: { selectedId: tree.ids[18] } });
  expect(tree.results).toHaveLength(1);
  expect((tree.tui as unknown as { getFocusedComponent(): unknown }).getFocusedComponent() ?? null).toBeNull();
});

test('two clicks on different entries, or on a row that changed between clicks, do not confirm', () => {
  const tree = open({ layout: 'inline', selected: 20 });
  const point = tree.at('message 18');
  tree.click(point);
  tree.click(tree.at('message 19'));
  expect(tree.selected()).toBe('message 19');

  // The rows shift under a stationary pointer between the two clicks.
  tree.click(point);
  tree.send('G');
  now += 50;
  tree.sgr(0, point);
  tree.sgr(0, point, 'm');
  expect(tree.selected()).not.toBe('message 18');

  // They also shift between press and release.
  tree.send('g', 'g');
  const row = tree.at('message 3');
  now += 10_000;
  tree.sgr(0, row);
  tree.send('G');
  tree.sgr(0, row, 'm');
  expect(tree.selected()).toBe('message 39');
  expect(tree.results).toEqual([]);
});

test.each(LAYOUTS)('the filter picker and label editor isolate the tree (%s)', layout => {
  const tree = open({ layout, selected: 20 });
  const row = tree.at('message 19');
  const edge = { x: layout === 'overlay' ? 12 : 3, y: row.y };
  tree.send(' ', 'o', 'f');
  tree.click(edge, 2);
  tree.click(tree.at('no-tools'), 2);
  tree.send('j', KEY.enter); // The picker still has focus.
  expect(tree.screen().join('\n')).toContain('[no-tools]');
  expect(tree.selected()).toBe('message 20');

  tree.send('L');
  tree.click(tree.at('Label (empty'), 2);
  tree.click(row, 2);
  tree.send('note', KEY.enter);
  expect(tree.screen().join('\n')).toMatch(/› .*\[note\] user: message 20/);
  expect(tree.results).toEqual([]);
});

test.each([false, true])('double-click matches Enter through the action menu (skip prompt: %s)', async skipPrompt => {
  const outcomes: unknown[] = [];
  for (const gesture of ['enter', 'double-click']) {
    const app = host();
    const { sessionManager, ids } = session();
    const navigateTree = mock(async (_id: string, _options: unknown) => ({ cancelled: false }));
    const choices = [undefined, 'No summary']; // Cancel the first menu, then choose.
    const selectAction = mock(async () => choices.shift());
    const ctx = {
      cwd: env.cwd,
      sessionManager,
      ui: { custom: app.custom, notify() {} },
      isIdle: () => true,
      navigateTree,
    } as unknown as ExtensionCommandContext;
    const run = runBetterSessionTree({
      pi: {} as ExtensionAPI,
      ctx,
      layout: 'inline',
      maxHeight: 0.4,
      openTree: openTreeDialog,
      selectAction,
      jump: { canJump: () => false, scrollTo: () => false },
      readSettings: () => ({ skipPrompt, initialFilter: 'default' }),
    });
    const settle = () => new Promise(resolve => setTimeout(resolve, 0));
    const activate = () => {
      if (gesture === 'enter') app.send(KEY.enter);
      else app.click(app.at('message 37', 3), 2);
    };
    await settle();
    if (gesture === 'enter') app.send('k', 'k');
    else app.click(app.at('message 37'));
    expect(navigateTree).not.toHaveBeenCalled();
    activate();
    await settle();
    if (!skipPrompt) {
      expect(app.selected()).toBe('message 37'); // Reopened after the cancelled menu.
      expect(navigateTree).not.toHaveBeenCalled();
      activate();
    }
    await run;
    outcomes.push([navigateTree.mock.calls.map(([id, options]) => [ids.indexOf(id), options]), selectAction.mock.calls.length]);
    cleanup?.();
  }
  expect(outcomes[1]).toEqual(outcomes[0]);
  expect(outcomes[0]).toEqual([[[37, { summarize: false, customInstructions: undefined }]], skipPrompt ? 0 : 2]);
});
