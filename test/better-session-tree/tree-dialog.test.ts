import { afterEach, beforeEach, expect, mock, spyOn, test } from 'bun:test';
import { MiniVimInput } from '@0xkahi/pi-vim-keys/mini';
import { type ExtensionAPI, type ExtensionContext, SessionManager } from '@earendil-works/pi-coding-agent';
import { type Component, type Focusable, type OverlayOptions, stripTerminalSequences, type TUI } from '@earendil-works/pi-tui';
import { FilterPicker } from '../../src/extensions/better-session-tree/filter-picker';
import type { TranscriptJumpTarget } from '../../src/extensions/better-session-tree/transcript-jump';
import {
  createTreeDialogOpener,
  type OpenTreeDialogOptions,
  openTreeDialog,
  type TreeDialogSelection,
} from '../../src/extensions/better-session-tree/tree-dialog';
import { fakeTui, isolateConfig, KEY, realKeybindings, theme } from '../model-select/support';

type Mounted = Component & Focusable & { dispose?(): void };
const ctrlF = '\x06';
const ctrlX = '\x18';
const ctrlLeft = '\x1b[1;5D';
const ctrlRight = '\x1b[1;5C';
const treeTheme = { ...theme, italic: (text: string) => text };
let env: ReturnType<typeof isolateConfig>;
let disposeCurrent: (() => void) | undefined;
beforeEach(() => {
  env = isolateConfig();
});
afterEach(() => {
  disposeCurrent?.();
  disposeCurrent = undefined;
  env.restore();
});

function fixture() {
  const sessionManager = SessionManager.inMemory(env.cwd);
  const message = (content: string) => sessionManager.appendMessage({ role: 'user', content, timestamp: 0 });
  const root = message('bug root\nraw text');
  message('different branch');
  sessionManager.branch(root);
  sessionManager.appendModelChange('test', 'bug-model');
  const leaf = message('bug leaf');
  const setLabel = mock((id: string, label: string | undefined) => sessionManager.appendLabelChange(id, label));
  return { sessionManager, root, leaf, setLabel };
}

function mount(session: ReturnType<typeof fixture>, options: OpenTreeDialogOptions, opener: typeof openTreeDialog = openTreeDialog) {
  const base = fakeTui();
  let focused: Mounted | undefined;
  let overlay: Mounted | undefined;
  let dialog: Mounted | undefined;
  let mountingOptions: { overlay?: boolean } | undefined;
  const results: (TreeDialogSelection | undefined)[] = [];
  const focus = (next?: Mounted) => {
    if (focused) focused.focused = false;
    focused = next;
    if (focused) focused.focused = true;
  };
  const showOverlay = mock((component: Mounted, _opts: OverlayOptions) => {
    const previous = focused;
    overlay = component;
    focus(component);
    return {
      hide: () => {
        overlay = undefined;
        focus(previous);
      },
    };
  });
  const tui = Object.assign(base, { showOverlay });
  const ui = {
    custom: (
      factory: (
        tui: TUI,
        theme: typeof treeTheme,
        keybindings: ReturnType<typeof realKeybindings>,
        done: (value: TreeDialogSelection | undefined) => void,
      ) => Mounted,
      hostOptions?: { overlay?: boolean },
    ) =>
      new Promise<TreeDialogSelection | undefined>(resolve => {
        mountingOptions = hostOptions;
        dialog = factory(tui as unknown as TUI, treeTheme, realKeybindings(), value => {
          dialog?.dispose?.(); // Pi also disposes before resolving.
          focus();
          results.push(value);
          resolve(value);
        });
        focus(dialog);
      }),
  };
  const ctx = { cwd: env.cwd, sessionManager: session.sessionManager, ui } as unknown as ExtensionContext;
  const pi = { setLabel: session.setLabel } as unknown as ExtensionAPI;
  const result = opener(pi, ctx, options);
  disposeCurrent = () => dialog?.dispose?.();
  return {
    dialog,
    result,
    results,
    mountingOptions,
    tui,
    showOverlay,
    focused: () => focused,
    overlay: () => overlay,
    send: (...keys: string[]) => {
      for (const key of keys) focused?.handleInput?.(key);
    },
    text: () => stripTerminalSequences(dialog?.render(120).join('\n') ?? ''),
  };
}

test.each(['inline', 'overlay'] as const)('keeps the tree mounted under the picker and returns focus (%s)', async layout => {
  const session = fixture();
  const tree = mount(session, {
    layout,
    initialFilter: 'no-tools',
    snapshot: { selectedId: session.root, filter: 'default', query: 'bug', folded: new Set([session.root]) },
  });
  expect(tree.mountingOptions?.overlay ?? false).toBe(layout === 'overlay');
  expect(tree.text().charAt(0)).toBe(layout === 'overlay' ? '╭' : '─');
  expect(tree.text()).toContain('Better Session Tree');
  expect(tree.text()).toContain('N bug');
  expect(tree.text()).toContain('⊞');
  expect(tree.text()).not.toContain('bug leaf');
  tree.send(' ', 'o', 'f');
  expect(tree.showOverlay).toHaveBeenCalledWith(expect.any(FilterPicker), { anchor: 'center', width: 32 });
  expect(tree.focused()).toBe(tree.overlay());
  expect(tree.text()).toContain('N bug');
  expect(tree.text()).toContain('bug root');
  const picker = tree.overlay();
  tree.send(ctrlF);
  expect(tree.overlay()).toBe(picker);
  expect(tree.focused()).toBe(picker);
  tree.send(KEY.esc);
  expect(tree.focused()).toBe(tree.dialog);
  expect(tree.text()).toContain('⊞');
  expect(tree.text()).not.toContain('bug-model');
  tree.send(' ', 'o', 'f', 'k', KEY.enter); // default -> all
  expect(tree.focused()).toBe(tree.dialog);
  expect(tree.overlay()).toBeUndefined();
  expect(tree.text()).toContain('bug leaf');
  expect(tree.text()).toContain('[model: bug-model]');
  expect(tree.text()).not.toContain('different branch');
  expect(tree.text()).not.toContain('⊞');
  tree.send(KEY.enter); // still Normal
  const result = await tree.result;
  expect(result).toMatchObject({
    entryId: session.root,
    snapshot: { selectedId: session.root, filter: 'all', query: 'bug', folded: new Set() },
  });
  expect(result?.tui).toBe(tree.tui as unknown as TUI);
});

test('G and gg select the last and first visible rows', async () => {
  const session = fixture();
  const tree = mount(session, {
    layout: 'inline',
    initialFilter: 'user-only',
    snapshot: { selectedId: session.root, filter: 'user-only', query: '', folded: new Set() },
  });
  expect(tree.text()).toMatch(/› .*user: bug root/);
  tree.send('G');
  const lastRow = tree
    .text()
    .split('\n')
    .filter(line => line.includes('user:'))
    .at(-1);
  expect(lastRow).toContain('›');
  expect(lastRow).not.toContain('bug root');
  tree.send('g', 'g');
  expect(tree.text()).toMatch(/› .*user: bug root/);
  tree.send(KEY.enter);
  expect((await tree.result)?.entryId).toBe(session.root);
});

test.each(['inline', 'overlay'] as const)('Space j jumps in place and preserves tree state (%s)', async layout => {
  const session = fixture();
  const scrollTo = mock((_tui: TUI, _target: TranscriptJumpTarget) => true);
  const snapshot = { selectedId: session.root, filter: 'user-only', query: 'bug', folded: new Set<string>() } as const;
  const tree = mount(
    session,
    { layout, initialFilter: 'default', snapshot },
    createTreeDialogOpener(() => {}, { scrollTo }),
  );
  const before = tree.text();
  tree.send(' ', 'j');
  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenCalledWith(tree.tui as unknown as TUI, {
    entryId: session.root,
    entry: session.sessionManager.getEntry(session.root),
    pathEntries: session.sessionManager.buildContextEntries(),
  });
  expect(tree.text()).toBe(before);
  expect(tree.focused()).toBe(tree.dialog);
  expect(tree.results).toEqual([]);
  tree.send(KEY.enter);
  expect(await tree.result).toMatchObject({ entryId: session.root, snapshot });
});

test('a failed in-place jump shows a notice and leaves the tree open', async () => {
  const session = fixture();
  const scrollTo = mock(() => false);
  const tree = mount(
    session,
    { layout: 'inline', initialFilter: 'default' },
    createTreeDialogOpener(() => {}, { scrollTo }),
  );
  tree.send(' ', 'j');
  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(tree.text()).toContain('Cannot jump to this message');
  expect(tree.results).toEqual([]);
  tree.send(KEY.enter);
  expect((await tree.result)?.entryId).toBe(session.leaf);
});

test('starts at the leaf and preserves its current selection after a fold/unfold', async () => {
  const session = fixture();
  const tree = mount(session, { layout: 'inline', initialFilter: 'user-only' });
  expect(tree.text()).toContain('› ├─ • user: bug leaf');
  tree.send('k', ctrlLeft);
  expect(tree.text()).toContain('⊞');
  expect(tree.text()).not.toContain('bug leaf');
  tree.send(ctrlRight, 'j', KEY.enter);
  expect((await tree.result)?.entryId).toBe(session.leaf);
});

test('saves and clears a prefilled label, rebuilds the rows, and copies raw text without closing', async () => {
  const session = fixture();
  session.sessionManager.appendLabelChange(session.root, 'before');
  const clipboard = mock((_text: string) => {});
  const tree = mount(
    session,
    {
      layout: 'inline',
      initialFilter: 'default',
      snapshot: { selectedId: session.root, filter: 'default', query: 'bug', folded: new Set() },
    },
    createTreeDialogOpener(clipboard),
  );
  tree.send('L');
  expect(tree.text()).toContain('Label (empty to remove):');
  expect(tree.text()).toContain('before');
  tree.send('X', KEY.esc);
  expect(session.setLabel).not.toHaveBeenCalled();
  expect(tree.text()).toContain('[before]');
  tree.send('L', '\x01', '\x0b', 'after', KEY.enter);
  expect(session.setLabel).toHaveBeenLastCalledWith(session.root, 'after');
  expect(tree.text()).toContain('[after]');
  expect(tree.text()).not.toContain('[before]');
  tree.send('T');
  expect(tree.text()).toMatch(/\[after\] \d\d:\d\d /);
  tree.send('L', '\x01', '\x0b', KEY.enter);
  expect(session.setLabel).toHaveBeenLastCalledWith(session.root, undefined);
  expect(tree.text()).not.toContain('[after]');
  tree.send('i', ctrlX);
  await Promise.resolve();
  expect(clipboard).toHaveBeenCalledWith('bug root\nraw text');
  expect(tree.text()).toContain('Copied to clipboard');
  expect(tree.text()).toContain('I bug');
  expect(tree.results).toEqual([]);
  tree.send(KEY.esc, KEY.esc);
  expect(await tree.result).toBeUndefined();
});

test.each(['confirm', 'dismiss', 'host'])('disposes dialog resources on %s', async path => {
  const dispose = spyOn(MiniVimInput.prototype, 'dispose');
  try {
    const tree = mount(fixture(), { layout: 'inline', initialFilter: 'default' });
    if (path === 'host') tree.send(' ', 'o', 'f');
    else {
      tree.send(path === 'confirm' ? KEY.enter : KEY.esc);
      await tree.result;
    }
    tree.dialog?.dispose?.();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(tree.overlay()).toBeUndefined();
  } finally {
    dispose.mockRestore();
  }
});
