import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test';
import { stripVTControlCharacters } from 'node:util';
import { MiniVimInput } from '@0xkahi/pi-vim-keys/mini';
import { CURSOR_MARKER, isKittyProtocolActive, setKittyProtocolActive, type TUI } from '@earendil-works/pi-tui';
import { createTreeVimControl, type TreeVimActions } from '../../src/extensions/better-session-tree/tree-vim-control';
import { ModalDialog, type NavigationAction } from '../../src/libs/modal';
import { fakeTui, isolateConfig, KEY, realKeybindings, theme } from '../model-select/support';

let env: ReturnType<typeof isolateConfig>;
let dialog: ModalDialog<'submit' | 'dismiss'> | undefined;
beforeEach(() => {
  env = isolateConfig();
});
afterEach(() => {
  dialog?.dispose();
  dialog = undefined;
  env.restore();
});

function open(query = '') {
  const tui = fakeTui() as unknown as TUI;
  const actions: string[] = [];
  const results: string[] = [];
  const callbacks: TreeVimActions = {
    move: action => actions.push(action),
    jump: () => {
      actions.push('jump');
    },
    openFilters: () => {
      actions.push('filters');
    },
    copy: () => actions.push('copy'),
    fold: direction => actions.push(`fold-${direction}`),
    editLabel: () => actions.push('label'),
    toggleTimestamps: () => actions.push('timestamps'),
  };
  const confirm = (action: NavigationAction) => {
    if (action === 'confirm') dialog?.complete('submit');
    else actions.push(action);
  };
  const queries: string[] = [];
  const control = createTreeVimControl(tui, theme, {
    cwd: env.cwd,
    query,
    onChange: q => dialog?.setQuery(q),
    onSubmit: () => dialog?.confirmActive(),
    actions: callbacks,
  });
  const modal = new ModalDialog<'submit' | 'dismiss'>(tui, theme, realKeybindings(), {
    tabs: [
      {
        label: 'Tree',
        render: () => [],
        hints: () => [],
        handleInput() {},
        handleNavigation: confirm,
        applyFilter: q => queries.push(q),
      },
    ],
    filter: { control },
    cancelValue: 'dismiss',
    onComplete: result => {
      results.push(result);
      modal.dispose();
    },
  });
  dialog = modal;
  modal.focused = true;
  return {
    actions,
    results,
    queries,
    control,
    modal,
    send: (...keys: string[]) => {
      for (const key of keys) modal.handleInput(key);
    },
    text: () => stripVTControlCharacters(modal.render(260).join('\n')),
  };
}

const ctrlLeft = '\x1b[1;5D';
const ctrlRight = '\x1b[1;5C';
const ctrlD = '\x04';
const ctrlU = '\x15';
const ctrlF = '\x06';
const ctrlX = '\x18';

test('normal j/k navigate, / enters Insert, and j and Shift+L type instead of acting', () => {
  const { send, actions, control } = open();
  send('j', 'k', '/', 'j', 'L');
  expect(actions).toEqual(['step-forward', 'step-back']);
  expect(control.getValue()).toBe('jL');
});

test('Insert Ctrl+D/U and pages move without changing the query', () => {
  const { send, actions, control } = open();
  send('i', 'q', ctrlD, ctrlU, '\x1b[6~', '\x1b[5~');
  expect(actions).toEqual(['page-forward', 'page-back', 'page-forward', 'page-back']);
  expect(control.getValue()).toBe('q');
});

test('Insert Ctrl+Left moves the caret, not the fold; Normal-only keys act after Esc', () => {
  const { send, actions, control } = open();
  send('i', 'one two', ctrlLeft, 'X');
  expect(control.getValue()).toBe('one Xtwo');
  expect(actions).toEqual([]);
  send(KEY.esc, ctrlLeft, ctrlRight, 'L', 'T');
  expect(actions).toEqual(['fold-up', 'fold-down', 'label', 'timestamps']);
});

test('the reserved chords and arrows act in both modes', () => {
  const { send, actions, control, results } = open('text');
  const keys = ['\n', '\x0b', KEY.down, KEY.up];
  send(...keys, 'i', ...keys);
  const expected = ['step-forward', 'step-back', 'step-forward', 'step-back'];
  expect(actions).toEqual([...expected, ...expected]);
  expect(control.getValue()).toBe('text');
  expect(results).toEqual([]);
});

test.each(['y', '\x1b[121u'])('Normal %j copies the entry once without changing the query', key => {
  const { send, actions, control, results } = open('one two');
  send(key);
  expect(actions).toEqual(['copy']);
  expect(control.getValue()).toBe('one two');
  expect(control.handleEscape()).toBe(false); // Nothing is pending.
  expect(results).toEqual([]);
});

test('Ctrl+X copies nothing in Normal or Insert', () => {
  const { send, actions, control } = open('text');
  send(ctrlX, 'i', ctrlX);
  expect(actions).toEqual([]);
  expect(control.getValue()).toBe('text');
});

test('Insert y, fy and a Visual yank belong to the query', () => {
  const { send, actions, control } = open('');
  send('i', 'say hey', KEY.esc, '0', 'f', 'y', 'x');
  expect(control.getValue()).toBe('sa hey');
  send('0', 'v', 'l', 'y');
  send('$', 'p');
  expect(control.getValue()).toBe('sa heysa');
  expect(actions).toEqual([]);
});

test('Kitty-encoded Ctrl+J/K navigate in Insert without intercepting Enter', () => {
  const kitty = isKittyProtocolActive();
  setKittyProtocolActive(true);
  try {
    const { send, actions, control, results } = open();
    send('i', 'z', '\x1b[106;5u', '\x1b[107;5u');
    expect(control.getValue()).toBe('z');
    expect(actions).toEqual(['step-forward', 'step-back']);
    expect(results).toEqual([]);
    send('\x1b[13u');
    expect(results).toEqual(['submit']);
  } finally {
    setKittyProtocolActive(kitty);
  }
});

test.each([
  [['g', 'g'], 'first'],
  [['G'], 'last'],
  [['\x1b[103;2u'], 'last'],
] as const)('Normal %j moves the selection without changing the query or caret', (keys, move) => {
  const { send, control, actions, queries } = open('abcGdef');
  send('0', 'l');
  const before = control.render(40);
  expect(before[0]).toContain(CURSOR_MARKER);
  send(...keys);
  expect(actions).toEqual([move]);
  expect(control.render(40)).toEqual(before);
  expect(control.getValue()).toBe('abcGdef');
  expect(queries).toEqual(['abcGdef']);
});

test('G completes f on the query rather than moving the selection', () => {
  const { send, actions, control } = open('abcGdef');
  send('0', 'f', 'G', 'x');
  expect(actions).toEqual([]);
  expect(control.getValue()).toBe('abcdef');
});

test('Insert g and G type into the query', () => {
  const { send, actions, control } = open();
  send('i', 'g', 'G');
  expect(actions).toEqual([]);
  expect(control.getValue()).toBe('gG');
});

test('Normal Space j jumps once instead of stepping forward', () => {
  const { send, actions, results } = open();
  send(' ', 'j');
  expect(actions).toEqual(['jump']);
  expect(results).toEqual([]);
});

test('Normal q closes; Insert q types; pending f takes q as its argument', () => {
  const pending = open('text');
  pending.send('f', 'q');
  expect(pending.results).toEqual([]);
  pending.send('i', 'q');
  expect(pending.results).toEqual([]);
  expect(pending.control.getValue()).toContain('q');
  pending.send(KEY.esc, 'q');
  expect(pending.results).toEqual(['dismiss']);
});

test('Esc cancels a pending Space chord without closing', () => {
  const { send, actions, results } = open();
  send(' ', KEY.esc);
  expect(results).toEqual([]);
  send('j');
  expect(actions).toEqual(['step-forward']);
  send(KEY.esc);
  expect(results).toEqual(['dismiss']);
});

test('Unbound Space k cancels the chord without moving the selection or query caret', () => {
  const { send, actions, control } = open('text');
  send('0');
  const before = control.render(40);
  send(' ', 'k');
  expect(actions).toEqual([]);
  expect(control.render(40)).toEqual(before);
  send('k');
  expect(actions).toEqual(['step-back']);
});

test('Normal Space o f opens the filter picker', () => {
  const { send, actions } = open();
  send(' ', 'o');
  expect(actions).toEqual([]);
  send('f');
  expect(actions).toEqual(['filters']);
});

test('Ctrl+F opens no picker in Normal or Insert', () => {
  const { send, actions, control } = open('text');
  send(ctrlF, 'i', ctrlF);
  expect(actions).toEqual([]);
  expect(control.getValue()).toBe('text');
});

test.each([
  [[' ', 'j'], ' j'],
  [[' ', 'o', 'f'], ' of'],
] as const)('Insert %j types into the query instead of invoking a binding', (keys, query) => {
  const { send, actions, control } = open();
  send('i', ...keys);
  expect(actions).toEqual([]);
  expect(control.getValue()).toBe(query);
});

test('Esc closes in Normal even with a query, but first cancels a pending g', () => {
  const { send, results, control } = open('existing');
  send('g', KEY.esc);
  expect(results).toEqual([]);
  expect(control.getValue()).toBe('existing');
  send(KEY.esc);
  expect(results).toEqual(['dismiss']);
});

test('native filter chords do not act as filters (Ctrl+U is page back)', () => {
  const { send, actions, queries, results } = open();
  send('\x14', '\x0f', '\x0c', ctrlU);
  expect(actions).toEqual(['page-back']);
  expect(queries).toEqual(['']);
  expect(results).toEqual([]);
});

test('hints change with mode and leaving Insert keeps the query', () => {
  const { send, text, control, results } = open();
  for (const hint of ['j/k Navigate', 'gg/G Top/Bottom', 'i or / Insert', '␣j Jump', '␣of Filters', 'Esc Close', 'q Quit', 'y Copy'])
    expect(text()).toContain(hint);
  expect(text()).not.toContain('Ctrl+F');
  expect(text()).not.toContain('Ctrl+X');
  send('i', 'z');
  for (const hint of ['Ctrl+J/Ctrl+K Navigate', 'Esc Normal']) expect(text()).toContain(hint);
  for (const hint of ['Ctrl+F', 'Ctrl+X', 'Copy', 'gg/G Top/Bottom', '␣j Jump', '␣of Filters', 'Shift+L Label']) expect(text()).not.toContain(hint);
  send(KEY.esc);
  expect(results).toEqual([]);
  expect(control.getValue()).toBe('z');
  expect(text()).toContain('Esc Close');
});

test.each(['normal', 'insert'])('Enter submits in %s mode', mode => {
  const { send, results } = open();
  if (mode === 'insert') send('i');
  send(KEY.enter);
  expect(results).toEqual(['submit']);
});

test.each(['confirm', 'dismiss', 'host'])('disposes the real Mini Vim input once on %s', path => {
  const dispose = spyOn(MiniVimInput.prototype, 'dispose');
  try {
    const { send, modal } = open();
    if (path !== 'host') send(path === 'confirm' ? KEY.enter : KEY.esc);
    modal.dispose();
    modal.dispose();
    expect(dispose).toHaveBeenCalledTimes(1);
  } finally {
    dispose.mockRestore();
  }
});
