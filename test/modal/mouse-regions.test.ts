import { describe, expect, test } from 'bun:test';
import type { KeybindingsManager, Theme } from '@earendil-works/pi-coding-agent';
import { stripTerminalSequences, type TuiMouseEvent, type TuiMouseEventResult } from '@earendil-works/pi-tui';
import { ModalDialog, type ModalDialogOptions, type ModalLayer, type ModalTab, type ModalTabContext } from '../../src/libs/modal';

const theme = { fg: (_color: string, text: string) => text, bold: (text: string) => text } as Theme;
const keybindings = { matches: () => false } as unknown as KeybindingsManager;
type Handler = (event: TuiMouseEvent) => TuiMouseEventResult | undefined;

function setup(options: Partial<ModalDialogOptions<null>> = {}) {
  const seen: [string, TuiMouseEvent][] = [];
  const results: Record<string, ReturnType<Handler>> = {};
  const handler =
    (name: string): Handler =>
    event => {
      seen.push([name, event]);
      return results[name];
    };
  let context: ModalTabContext | undefined;
  const tab: ModalTab = {
    label: 'Tab',
    render: () => ['CONTENT', 'more'],
    handleInput() {},
    handleNavigation() {},
    hints: () => [],
    attach: value => {
      context = value;
    },
    handleMouse: handler('tab'),
  };
  const other: ModalTab = { ...tab, label: 'Other', attach: undefined, handleMouse: handler('other') };
  const dialog = new ModalDialog<null>({ terminal: { rows: 24 }, requestRender() {} } as never, theme, keybindings, {
    tabs: [tab, other],
    filter: {
      control: {
        focused: false,
        handleInput: () => false,
        handleEscape: () => false,
        handleMouse: handler('filter'),
        getValue: () => '',
        render: () => ['FILTER'],
        invalidate() {},
        dispose() {},
      },
    },
    mouseRegions: true,
    cancelValue: null,
    onComplete() {},
    ...options,
  });
  const width = 30;
  const rowOf = (text: string) => dialog.render(width).findIndex(line => stripTerminalSequences(line).includes(text));
  const send = (type: TuiMouseEvent['type'], x: number, y: number, extra: Partial<TuiMouseEvent> = {}) =>
    dialog.handleMouse({
      type,
      button: 'left',
      x,
      y,
      screenX: x + 100,
      screenY: y + 50,
      width,
      height: 20,
      shift: false,
      alt: false,
      ctrl: false,
      ...extra,
    });
  const layer = (handleMouse?: Handler): ModalLayer => ({
    render: () => ['LAYER'],
    handleInput() {},
    handleNavigation() {},
    hints: () => [],
    handleMouse,
  });
  return { dialog, seen, results, rowOf, send, handler, layer, push: (value: ModalLayer) => context?.pushLayer(value) };
}

describe('region-aware mouse routing', () => {
  test.each([
    ['inline', 0, undefined],
    ['bordered', 1, undefined],
    ['none', 0, undefined],
    ['bordered', 1, 0.5],
    ['bordered', 0, 0.2], // Compact layout without room for the border.
  ] as const)('translates into rendered bounds (%s, inset %i, maxHeight %p)', (frame, inset, maxHeight) => {
    const app = setup({ frame, maxHeight });
    const result = { handled: true, focus: true, render: false };
    app.results.filter = result;
    const filterY = app.rowOf('FILTER');
    const contentY = app.rowOf('CONTENT');
    expect(app.send('click', inset + 3, filterY)).toBe(result);
    app.send('wheel', inset, contentY, { button: 'none', wheelDelta: -3 });
    expect(app.seen).toEqual([
      ['filter', expect.objectContaining({ x: 3, y: 0, screenX: inset + 103, screenY: filterY + 50, width: 30 - inset * 2, height: 1 })],
      ['tab', expect.objectContaining({ x: 0, y: 0, screenX: inset + 100, screenY: contentY + 50, wheelDelta: -3 })],
    ]);
    if (inset) {
      expect(app.send('click', 0, contentY)).toBeUndefined();
      expect(app.send('click', 29, contentY)).toBeUndefined();
      expect(app.seen).toHaveLength(2);
    }
  });

  test('leaves chrome and declined events to the host', () => {
    const app = setup();
    const filterY = app.rowOf('FILTER');
    for (const y of [0, 1, filterY + 1, app.rowOf('Esc Close')]) expect(app.send('click', 4, y)).toBeUndefined();
    expect(app.seen).toEqual([]);
    expect(app.send('press', 4, filterY)).toBeUndefined();
    // The host owns this gesture now, so its drag must not enter the filter.
    expect(app.send('drag', 6, filterY)).toBeUndefined();
    expect(app.send('release', 6, filterY)).toBeUndefined();
    expect(app.seen.map(([, event]) => event.type)).toEqual(['press']);
  });

  test('keeps a captured drag through release, then targets the next press independently', () => {
    const app = setup();
    app.results.filter = { handled: true, capture: true };
    const filterY = app.rowOf('FILTER');
    const contentY = app.rowOf('CONTENT');
    app.send('press', 5, filterY);
    app.send('drag', 9, contentY + 1);
    app.send('drag', -4, filterY - 3);
    app.send('release', 9, contentY);
    // A click whose press belonged to another region is stale.
    expect(app.send('click', 9, contentY)).toBeUndefined();
    app.send('press', 2, contentY);
    expect(app.seen.map(([name, { type, x, y }]) => [name, type, x, y])).toEqual([
      ['filter', 'press', 5, 0],
      ['filter', 'drag', 9, contentY + 1 - filterY],
      ['filter', 'drag', -4, -3],
      ['filter', 'release', 9, contentY - filterY],
      ['tab', 'press', 2, 0],
    ]);
  });

  test('a finished drag does not claim a later drag that began outside the dialog', () => {
    const app = setup();
    app.results.filter = { handled: true, capture: true };
    const filterY = app.rowOf('FILTER');
    app.send('press', 0, filterY);
    app.send('drag', 3, filterY);
    app.send('release', 3, filterY); // No click follows a moved pointer.
    app.seen.length = 0;
    expect(app.send('drag', 1, filterY)).toBeUndefined();
    expect(app.send('release', 1, filterY)).toBeUndefined();
    expect(app.seen).toEqual([]);
  });

  test('a wheel event mid-drag goes to the region under it without ending the drag', () => {
    const app = setup();
    app.results.filter = { handled: true, capture: true };
    const filterY = app.rowOf('FILTER');
    const contentY = app.rowOf('CONTENT');
    app.send('press', 0, filterY);
    app.send('wheel', 0, contentY, { button: 'none', wheelDelta: 1 });
    app.send('drag', 3, contentY);
    app.send('release', 3, contentY);
    expect(app.seen.map(([name, { type }]) => [name, type])).toEqual([
      ['filter', 'press'],
      ['tab', 'wheel'],
      ['filter', 'drag'],
      ['filter', 'release'],
    ]);
  });

  test('the active layer hides the filter and tab, before and after rendering', () => {
    const app = setup();
    app.results.filter = { handled: true, capture: true };
    const filterY = app.rowOf('FILTER');
    const contentY = app.rowOf('CONTENT');
    app.send('press', 0, filterY);
    app.push(app.layer());
    app.seen.length = 0;
    expect(app.send('drag', 1, filterY)).toBeUndefined();
    expect(app.send('click', 0, contentY)).toBeUndefined();
    const layerY = app.rowOf('LAYER');
    expect(app.send('click', 0, app.rowOf('FILTER'))).toBeUndefined();
    expect(app.send('click', 0, layerY)).toBeUndefined();
    expect(app.seen).toEqual([]);

    app.push(app.layer(app.handler('layer')));
    app.results.layer = { handled: true };
    app.rowOf('LAYER');
    expect(app.send('click', 0, layerY)).toEqual({ handled: true });
    expect(app.seen.map(([name]) => name)).toEqual(['layer']);
  });

  test('tab switches and disposal drop stale targets', () => {
    const app = setup();
    const contentY = app.rowOf('CONTENT');
    app.dialog.handleInput('\t');
    expect(app.send('click', 0, contentY)).toBeUndefined();
    app.rowOf('CONTENT');
    app.send('click', 0, contentY);
    expect(app.seen.map(([name]) => name)).toEqual(['other']);
    app.dialog.dispose();
    app.rowOf('CONTENT');
    expect(app.send('click', 0, contentY)).toBeUndefined();
  });

  test('forwards to the built-in filter input', () => {
    const app = setup({ filter: { initialQuery: 'abc' } });
    expect(app.send('press', 3, app.rowOf('abc'))).toEqual({ handled: true, focus: true });
    app.dialog.handleInput('X');
    expect(app.rowOf('aXbc')).toBeGreaterThan(0);
  });

  test('without opting in, events reach the content untranslated', () => {
    const app = setup({ mouseRegions: false });
    app.send('click', 4, app.rowOf('FILTER'));
    app.send('drag', 4, 0);
    expect(app.seen.map(([name, { type, y }]) => [name, type, y])).toEqual([
      ['tab', 'click', app.rowOf('FILTER')],
      ['tab', 'drag', 0],
    ]);
  });
});
