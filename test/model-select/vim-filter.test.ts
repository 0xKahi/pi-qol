import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import { stripVTControlCharacters } from 'node:util';
import { PiMiniVim } from '@0xkahi/pi-vim-keys/mini';
import { CURSOR_MARKER, isKittyProtocolActive, setKittyProtocolActive } from '@earendil-works/pi-tui';
import { CURSOR_BAR, CURSOR_BLOCK, CURSOR_RESET, fakeTui, highlighted, isolateConfig, item, KEY, openPicker, rows, theme } from './support';

let env: ReturnType<typeof isolateConfig>;
beforeEach(() => {
  env = isolateConfig();
});
afterEach(() => env.restore());

const alpha = item('alpha');
const beta = item('beta');
const gamma = item('gamma');
const all = [alpha, beta, gamma];

function picker(overrides: Parameters<typeof openPicker>[0] = {}, tui = fakeTui()) {
  return openPicker({ cwd: env.cwd, favouriteItems: all, searchItems: all, ...overrides }, tui);
}

function filterLine(rendered: string): string | undefined {
  const lines = rendered.split('\n');
  const caption = lines.findIndex(line => line.trim() === 'Filter:' || line.trim() === 'Search query:');
  const input = caption < 0 ? undefined : lines[caption + 1];
  return input === undefined ? undefined : stripVTControlCharacters(input.replace(CURSOR_MARKER, '')).trimEnd();
}

describe('2.1 factory and input per opening', () => {
  test('creates one factory per opening with tui, theme and cwd, and enables the input mode prefix', () => {
    const real = PiMiniVim.create.bind(PiMiniVim);
    const created: Array<Record<string, unknown>> = [];
    const inputOptions: Array<Record<string, unknown>> = [];
    const spy = spyOn(PiMiniVim, 'create').mockImplementation(opts => {
      created.push(opts as never);
      const factory = real(opts);
      const createInput = factory.createInput.bind(factory);
      factory.createInput = o => {
        inputOptions.push((o ?? {}) as never);
        return createInput(o);
      };
      return factory;
    });
    try {
      const tui = fakeTui();
      picker({ initialSearch: 'gam' }, tui);
      expect(created).toHaveLength(1);
      expect(Object.keys(created[0] ?? {}).sort()).toEqual(['cwd', 'theme', 'tui']);
      expect(created[0]?.cwd).toBe(env.cwd);
      expect(created[0]?.tui).toBe(tui as never);
      expect(created[0]?.theme).toBe(theme);
      expect(inputOptions).toHaveLength(1);
      expect(Object.keys(inputOptions[0] ?? {}).sort()).toEqual(['initialText', 'modePrefix', 'onChange', 'onSubmit']);
      expect(inputOptions[0]?.initialText).toBe('gam');
      expect(inputOptions[0]?.modePrefix).toBe(true);
      picker({}, tui);
      expect(created).toHaveLength(2);
    } finally {
      spy.mockRestore();
    }
  });

  test('applies the initial query immediately on the Search tab', () => {
    const { text } = picker({ initialSearch: 'gam' });
    const rendered = text();
    expect(rows(rendered)).toEqual(['→ gamma [test]']);
    expect(filterLine(rendered)).toBe('N gam');
  });

  test('edits propagate to every model tab', () => {
    const { send, text } = picker({ groupLists: [{ name: 'work', items: all }] });
    send('i', 'g', 'a', 'm');
    expect(rows(text())).toEqual(['→ gamma [test]']);
    for (const _ of ['work', 'Search']) {
      send(KEY.tab);
      expect(rows(text())).toEqual(['→ gamma [test]']);
    }
    send(KEY.shiftTab, KEY.shiftTab);
    expect(rows(text())).toEqual(['→ gamma [test]']);
  });

  test('query and mode survive a Usage round-trip', () => {
    const { send, text, modal } = picker();
    send('i', 'g', 'a');
    send(KEY.ctrlL);
    expect(modal.activeSectionIndex).toBe(1);
    send(KEY.ctrlL);
    expect(modal.activeSectionIndex).toBe(0);
    expect(rows(text())).toEqual(['→ gamma [test]']);
    send('m'); // still Insert mode: appends to the same query
    expect(rows(text())).toEqual(['→ gamma [test]']);
    send(KEY.esc, 'd', 'd'); // Normal-mode dd clears the value
    expect(rows(text())).toHaveLength(3);
  });
});

describe('2.2 key routing with real key data', () => {
  test('opens in Normal mode: plain letters do not edit the query', () => {
    const { send, text } = picker();
    send('x', 'z');
    expect(rows(text())).toHaveLength(3);
  });

  test('j/k move and wrap the highlight in Normal mode without changing the query', () => {
    const { send, text } = picker();
    expect(highlighted(text())).toBe('→ alpha [test]');
    send('j');
    expect(highlighted(text())).toBe('→ beta [test]');
    send('k');
    expect(highlighted(text())).toBe('→ alpha [test]');
    send('k');
    expect(highlighted(text())).toBe('→ gamma [test]'); // wraps up
    send('j');
    expect(highlighted(text())).toBe('→ alpha [test]'); // wraps down
    expect(rows(text())).toHaveLength(3);
  });

  test('arrows move the highlight in Normal and Insert mode', () => {
    const { send, text } = picker();
    send(KEY.down);
    expect(highlighted(text())).toBe('→ beta [test]');
    send('i', KEY.down);
    expect(highlighted(text())).toBe('→ gamma [test]');
    send(KEY.up);
    expect(highlighted(text())).toBe('→ beta [test]');
  });

  test('i then jk inserts text instead of moving the highlight', () => {
    const { send, text } = picker({ favouriteItems: [item('jkl'), item('other')] });
    send('i', 'j', 'k');
    expect(rows(text())).toEqual(['→ jkl [test]']);
    expect(filterLine(text())).toBe('I jk');
    send(KEY.esc);
    expect(filterLine(text())).toBe('N jk');
  });

  test.each([
    // In legacy mode Ctrl+J is LF; the distinct Enter sequence is CR.
    { protocol: 'legacy', kitty: false, down: '\x0a', up: '\x0b', enter: KEY.enter },
    { protocol: 'Kitty CSI-u', kitty: true, down: '\x1b[106;5u', up: '\x1b[107;5u', enter: '\x1b[13u' },
  ])('Insert Ctrl+j/k navigate without editing or submitting ($protocol)', ({ kitty, down, up, enter }) => {
    const first = item('jka');
    const second = item('jkb');
    const { send, text, results, modal } = picker({ favouriteItems: [first, second, alpha] });
    const previousKitty = isKittyProtocolActive();
    setKittyProtocolActive(kitty);
    try {
      send('i', 'j', 'k');
      expect(rows(text())).toEqual(['→ jka [test]', 'jkb [test]']);
      expect(filterLine(text())).toBe('I jk');

      send(down);
      expect(results).toEqual([]);
      expect(highlighted(text())).toBe('→ jkb [test]');
      expect(filterLine(text())).toBe('I jk');

      send(up);
      expect(results).toEqual([]);
      expect(highlighted(text())).toBe('→ jka [test]');
      expect(filterLine(text())).toBe('I jk');

      send(down, enter);
      expect(results).toEqual([second.model]);
    } finally {
      setKittyProtocolActive(previousKitty);
      modal.dispose();
    }
  });

  test('q is text in Insert mode and does not dismiss', () => {
    const { send, text, results } = picker({ favouriteItems: [item('qwen'), item('alpha')] });
    send('i', 'q');
    expect(rows(text())).toEqual(['→ qwen [test]']);
    expect(results).toEqual([]);
  });

  test('Esc leaves Insert first and keeps the query; the next Esc dismisses without a model', () => {
    const { send, text, results } = picker();
    send('i', 'g', 'a');
    send(KEY.esc);
    expect(results).toEqual([]);
    expect(rows(text())).toEqual(['→ gamma [test]']);
    send('j'); // Normal again: j navigates (single row wraps) and does not type
    expect(rows(text())).toEqual(['→ gamma [test]']);
    send(KEY.esc);
    expect(results).toEqual([null]);
  });

  test('Esc from initial Normal mode dismisses immediately', () => {
    const { send, results } = picker();
    send(KEY.esc);
    expect(results).toEqual([null]);
  });

  test('pending d is cancelled by Esc before dismissal', () => {
    const { send, results } = picker();
    send('d', KEY.esc);
    expect(results).toEqual([]);
    send(KEY.esc);
    expect(results).toEqual([null]);
  });

  test('Enter confirms the highlighted model exactly once from Normal and from Insert', () => {
    const normal = picker();
    normal.send('j', KEY.enter);
    expect(normal.results).toEqual([beta.model]);

    const insert = picker();
    insert.send('i', 'g', 'a', KEY.enter);
    expect(insert.results).toEqual([gamma.model]);
  });

  test('Tab, Shift+Tab and Ctrl+L stay reserved in Insert mode', () => {
    const { send, text, modal } = picker({ groupLists: [{ name: 'work', items: [alpha] }] });
    send('i');
    send(KEY.tab);
    expect(text()).toContain('[work');
    expect(rows(text())).toEqual(['→ alpha [test]']);
    send(KEY.shiftTab);
    expect(rows(text())).toHaveLength(3);
    send(KEY.ctrlL);
    expect(modal.activeSectionIndex).toBe(1);
    send(KEY.ctrlL);
    expect(modal.activeSectionIndex).toBe(0);
  });

  test('Usage keeps q, Esc and r semantics', () => {
    const q = picker();
    q.send(KEY.ctrlL, 'q');
    expect(q.results).toEqual([null]);
    const esc = picker();
    esc.send(KEY.ctrlL, KEY.esc);
    expect(esc.results).toEqual([null]);
    const r = picker();
    r.send(KEY.ctrlL, 'r');
    expect(r.results).toEqual([]);
    expect(r.modal.activeSectionIndex).toBe(1);
  });
});

describe('2.3 disposal and cursor restoration', () => {
  function focusedPicker() {
    const tui = fakeTui();
    const p = picker({}, tui);
    expect(tui.lastCursorWrite()).toBe(CURSOR_BLOCK); // opens Normal: steady block
    return p;
  }

  test('cursor shape follows mode and is restored when a selection is confirmed', () => {
    const { tui, send, results } = focusedPicker();
    send('i');
    expect(tui.lastCursorWrite()).toBe(CURSOR_BAR);
    send(KEY.enter);
    expect(results).toHaveLength(1);
    expect(tui.writes.at(-1)).toBe(CURSOR_RESET);
    expect(tui.resets()).toBe(1);
  });

  test('cursor is restored when dismissed from Select Model', () => {
    const { tui, send, results } = focusedPicker();
    send(KEY.esc);
    expect(results).toEqual([null]);
    expect(tui.writes.at(-1)).toBe(CURSOR_RESET);
    expect(tui.resets()).toBe(1);
  });

  test('cursor is restored when dismissed from Usage; switching blurs and refocuses', () => {
    const { tui, send, results } = focusedPicker();
    send(KEY.ctrlL);
    expect(tui.writes.at(-1)).toBe(CURSOR_RESET); // blurred while Usage is active
    send(KEY.ctrlL);
    expect(tui.lastCursorWrite()).toBe(CURSOR_BLOCK); // refocused
    send(KEY.ctrlL, 'q');
    expect(results).toEqual([null]);
    expect(tui.writes.at(-1)).toBe(CURSOR_RESET);
    expect(tui.lastCursorWrite()).toBe(CURSOR_RESET);
  });

  test('host dispose restores the cursor; repeated dispose and later cleanup are no-ops', () => {
    const { tui, modal, results, send } = focusedPicker();
    send('i');
    expect(tui.lastCursorWrite()).toBe(CURSOR_BAR);
    modal.dispose();
    expect(tui.writes.at(-1)).toBe(CURSOR_RESET);
    expect(tui.resets()).toBe(1);
    modal.dispose();
    modal.dispose();
    expect(tui.resets()).toBe(1);
    expect(results).toEqual([]);
  });

  test('confirm then host dispose restores exactly once', () => {
    const { tui, modal, send } = focusedPicker();
    send(KEY.enter);
    modal.dispose();
    expect(tui.resets()).toBe(1);
  });

  test('no shape is written when the host hardware cursor is disabled', () => {
    const tui = fakeTui(false);
    const { send } = picker({}, tui);
    send('i', KEY.enter);
    expect(tui.writes.filter(write => /^\x1b\[\d q$/.test(write))).toEqual([]);
  });
});
