import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test';
import { stripVTControlCharacters } from 'node:util';
import { MiniVimInput } from '@0xkahi/pi-vim-keys/mini';
import { isKittyProtocolActive, setKittyProtocolActive, type TUI } from '@earendil-works/pi-tui';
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
    openFilters: () => actions.push('filters'),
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
    text: () => stripVTControlCharacters(modal.render(160).join('\n')),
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
  const keys = ['\n', '\x0b', KEY.down, KEY.up, ctrlF, ctrlX];
  send(...keys, 'i', ...keys);
  const expected = ['step-forward', 'step-back', 'step-forward', 'step-back', 'filters', 'copy'];
  expect(actions).toEqual([...expected, ...expected]);
  expect(control.getValue()).toBe('text');
  expect(results).toEqual([]);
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
  for (const hint of ['j/k Navigate', 'i or / Insert', 'Ctrl+F Filters', 'Esc Close']) expect(text()).toContain(hint);
  send('i', 'z');
  for (const hint of ['Ctrl+J/Ctrl+K Navigate', 'Ctrl+F Filters', 'Esc Normal']) expect(text()).toContain(hint);
  expect(text()).not.toContain('Shift+L Label');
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
