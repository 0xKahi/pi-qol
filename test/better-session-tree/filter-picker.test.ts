import { expect, mock, test } from 'bun:test';
import type { Theme } from '@earendil-works/pi-coding-agent';
import { visibleWidth } from '@earendil-works/pi-tui';
import { FilterPicker } from '../../src/extensions/better-session-tree/filter-picker';
import { FILTER_MODES, type FilterMode } from '../../src/extensions/better-session-tree/tree-model';

const foreground = mock((_color: string, text: string) => text);
const background = mock((_color: string, text: string) => text);
const theme = { fg: foreground, bg: background, bold: (text: string) => text } as unknown as Theme;

test('lists all modes with an active marker and a highlight starting on the active mode', () => {
  const apply = mock((_filter: FilterMode) => {});
  const picker = new FilterPicker(
    theme,
    'labeled-only',
    apply,
    mock(() => {}),
  );
  const lines = picker.render(32);
  expect(lines[0]).toMatch(/^╭─+╮$/);
  expect(lines.at(-1)).toMatch(/^╰─+╯$/);
  expect(lines.every(line => visibleWidth(line) === 32)).toBe(true);
  expect(lines.slice(2, -1).map(line => line.slice(3, -1).trim().replace(/ ✓$/, ''))).toEqual([...FILTER_MODES]);
  expect(lines.find(line => line.includes('→'))).toContain('→ labeled-only ✓');
  expect(foreground).toHaveBeenCalledWith('accent', '→ ');
  expect(foreground).toHaveBeenCalledWith('accent', 'labeled-only');
  expect(foreground).toHaveBeenCalledWith('success', ' ✓');
  expect(background).not.toHaveBeenCalled();
  picker.handleInput('j');
  const moved = picker.render(32);
  expect(moved.find(line => line.includes('→'))).toContain('→ all');
  expect(moved.find(line => line.includes('✓'))).toContain('  labeled-only ✓');
  picker.handleInput('\r');
  expect(apply).toHaveBeenCalledWith('all');
});

test.each([
  ['j', 'no-tools'],
  ['k', 'all'],
  ['\x1b[B', 'no-tools'],
  ['\x1b[A', 'all'],
  ['\x0a', 'no-tools'],
  ['\x0b', 'all'],
])('moves for %j and confirms', (key, filter) => {
  const apply = mock((_filter: FilterMode) => {});
  const picker = new FilterPicker(theme, 'default', apply, () => {});
  picker.handleInput(key);
  picker.handleInput('\r');
  expect(apply).toHaveBeenCalledWith(filter);
});

test('dismisses on Esc without applying', () => {
  const apply = mock((_filter: FilterMode) => {});
  const dismiss = mock(() => {});
  const picker = new FilterPicker(theme, 'all', apply, dismiss);
  picker.handleInput('\x1b');
  expect(dismiss).toHaveBeenCalledTimes(1);
  expect(apply).not.toHaveBeenCalled();
});

test('Ctrl+F neither dismisses nor applies', () => {
  const apply = mock((_filter: FilterMode) => {});
  const dismiss = mock(() => {});
  const picker = new FilterPicker(theme, 'all', apply, dismiss);
  const before = picker.render(32);
  picker.handleInput('\x06');
  expect(dismiss).not.toHaveBeenCalled();
  expect(apply).not.toHaveBeenCalled();
  expect(picker.render(32)).toEqual(before);
});
