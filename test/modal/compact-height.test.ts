import { describe, expect, test } from 'bun:test';
import type { KeybindingsManager, Theme } from '@earendil-works/pi-coding-agent';
import { stripTerminalSequences, visibleWidth } from '@earendil-works/pi-tui';
import { ModalDialog, type ModalDialogOptions, type ModalFrame, type ModalTab, type ModalTabContext } from '../../src/libs/modal';

const theme = { fg: (_color: string, text: string) => text, bold: (text: string) => text } as Theme;
const keybindings = { matches: () => false } as unknown as KeybindingsManager;

/** Fills the offered height up to `rows`, like a windowed list. */
function rowsTab(rows: number, label = 'Rows'): ModalTab {
  return {
    label,
    render: (_width, height) => Array.from({ length: Math.min(rows, height ?? rows) }, (_, i) => `row ${i}`),
    handleInput() {},
    handleNavigation() {},
    hints: () => [],
  };
}

function open(tabs: ModalTab[], terminalRows: number, options: Partial<ModalDialogOptions<null>> = {}) {
  const terminal = { rows: terminalRows };
  const dialog = new ModalDialog<null>({ terminal, requestRender() {} } as never, theme, keybindings, {
    tabs,
    title: 'Title',
    filter: {},
    maxHeight: 0.4,
    cancelValue: null,
    onComplete() {},
    ...options,
  });
  return { dialog, terminal, lines: (width = 40) => dialog.render(width) };
}

describe('compact fractional height', () => {
  test.each(['inline', 'bordered', 'none'] as ModalFrame[])('caps the complete %s dialog and follows resizes', frame => {
    const { terminal, lines } = open([rowsTab(100)], 40, { frame });
    expect(lines()).toHaveLength(16);
    terminal.rows = 30;
    expect(lines()).toHaveLength(12);
    terminal.rows = 40;
    expect(lines()).toHaveLength(16);
  });

  test.each(['inline', 'bordered'] as ModalFrame[])('does not pad short %s content', frame => {
    const compact = open([rowsTab(2)], 100, { frame }).lines();
    expect(compact).toEqual(open([rowsTab(2)], 100, { frame, maxHeight: undefined }).lines());
    expect(compact.length).toBeLessThan(40);
  });

  test.each(['inline', 'bordered'] as ModalFrame[])('keeps content at every budget (%s)', frame => {
    for (let rows = 1; rows <= 60; rows++) {
      const rendered = open([rowsTab(100)], rows, { frame, notices: ['careful'] }).lines();
      expect(rendered.length).toBeLessThanOrEqual(Math.max(1, Math.floor(rows * 0.4)));
      expect(rendered.join('\n')).toContain('row 0');
      expect(rendered.every(line => visibleWidth(line) <= 40)).toBe(true);
    }
  });

  test('drops blanks and the single-tab strip first, then the title, framing, hints and filter', () => {
    const at = (budget: number) =>
      open([rowsTab(100)], budget, { maxHeight: 1 })
        .lines()
        .map(line => stripTerminalSequences(line).trim());
    const rule = '─'.repeat(40);
    expect(at(17).slice(0, 4)).toEqual([rule, 'Title', 'Rows', '']);
    expect(at(12).slice(0, 4)).toEqual([rule, 'Title', '>', 'row 0']);
    expect(at(8).slice(0, 3)).toEqual([rule, '>', 'row 0']);
    expect(at(4)).toEqual(['>', 'row 0', 'row 1', expect.stringContaining('Navigate')]);
    expect(at(2)).toEqual(['>', 'row 0']);
    expect(at(1)).toEqual(['row 0']);
  });

  test('keeps a multi-tab strip longer than the title', () => {
    const rendered = open([rowsTab(100, 'One'), rowsTab(100, 'Two')], 8, { maxHeight: 1 })
      .lines()
      .join('\n');
    expect(rendered).toContain('One  Two');
    expect(rendered).not.toContain('Title');
  });

  test('leaves the overlay margin free and tolerates binary fractions', () => {
    expect(open([rowsTab(100)], 40, { maxHeight: 1, frame: 'bordered' }).lines()).toHaveLength(38);
    expect(open([rowsTab(100)], 50, { maxHeight: 0.58 }).lines()).toHaveLength(29);
  });

  test('takes precedence over half height', () => {
    const rendered = open([rowsTab(100)], 40, { maxHeight: 0.8, height: 'half' }).lines();
    expect(rendered).toHaveLength(32);
    expect(rendered.at(-2)).toContain('Navigate');
  });

  test('bounds layers', () => {
    let context: ModalTabContext | undefined;
    const attach = (value: ModalTabContext) => {
      context = value;
    };
    const { lines } = open([{ ...rowsTab(3), attach }], 20);
    const { render, handleInput, handleNavigation, hints } = rowsTab(100);
    context?.pushLayer({ render, handleInput, handleNavigation, hints });
    expect(lines()).toHaveLength(8);
  });

  test('auto and half heights are unchanged without maxHeight', () => {
    expect(open([rowsTab(30)], 24, { maxHeight: undefined }).lines()).toHaveLength(39);
    const half = open([rowsTab(3)], 24, { maxHeight: undefined, height: 'half', filter: undefined }).lines();
    expect(half).toHaveLength(12);
    expect(half.slice(3, 9)).toEqual(['', 'row 0', 'row 1', 'row 2', '', '']);
  });
});
