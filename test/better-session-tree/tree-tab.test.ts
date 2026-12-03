import { describe, expect, test } from 'bun:test';
import type { SessionTreeNode, Theme } from '@earendil-works/pi-coding-agent';
import { visibleWidth } from '@earendil-works/pi-tui';
import { buildTreeModel } from '../../src/extensions/better-session-tree/tree-model';
import { TreeTab } from '../../src/extensions/better-session-tree/tree-tab';

const theme = {
  fg: (_color: string, text: string) => text,
  bg: (_color: string, text: string) => `{${text}}`,
  bold: (text: string) => text,
  italic: (text: string) => text,
} as Theme;

function user(id: string, children: SessionTreeNode[] = [], content = id): SessionTreeNode {
  for (const child of children) child.entry.parentId = id;
  return { entry: { type: 'message', message: { role: 'user', content, timestamp: 0 }, id, parentId: null, timestamp: '' }, children };
}

describe('TreeTab', () => {
  test.each([
    [8, 5],
    [19, 9],
    [34, 17],
  ])('resizes its row window at %i terminal rows', (terminalRows, expected) => {
    let root = user('row-19');
    for (let i = 18; i >= 0; i--) root = user(`row-${i}`, [root]);
    const tab = new TreeTab(theme, buildTreeModel([root], 'row-19'), {
      initialFilter: 'default',
      terminalRows: () => terminalRows,
      onConfirm() {},
    });
    for (const width of [5, 26, 100]) {
      const lines = tab.render(width);
      expect(lines).toHaveLength(expected + 1);
      expect(lines.every(line => visibleWidth(line) <= width)).toBe(true);
      expect(lines.filter(line => line.startsWith('{›'))).toHaveLength(1);
    }
    expect(tab.render(100).at(-2)).toContain('row-19');
  });

  test('highlights the active leaf with connectors and a label, and toggles its timestamp', () => {
    const active = user('active', [], 'selected content');
    active.label = 'target';
    active.labelTimestamp = new Date(2020, 2, 2, 10, 15).toISOString();
    const root = user('root', [user('alt'), active]);
    const tab = new TreeTab(theme, buildTreeModel([root], 'active'), {
      initialFilter: 'default',
      terminalRows: () => 20,
      onConfirm() {},
    });
    expect(tab.render(62)).toEqual(['  • user: root', '{› ├─ • [target] user: selected content}', '  └─ user: alt', '  (2/3)']);
    tab.toggleTimestamps();
    expect(tab.render(62).at(1)).toContain('[target] 20/3/2 10:15 user:');
    expect(tab.render(62).at(-1)).toContain('[+label time]');
  });

  test('pans deeply nested bodies at narrow widths while keeping the selection gutter', () => {
    let root = user('leaf', [], 'readable content');
    for (let i = 0; i < 8; i++) root = user(`fork-${i}`, [user(`other-${i}`), root]);
    const tab = new TreeTab(theme, buildTreeModel([root], 'leaf'), { initialFilter: 'default', terminalRows: () => 30, onConfirm() {} });
    const selected = tab.render(22).find(line => line.startsWith('{›'));
    expect(selected).toContain('user:');
    expect(visibleWidth(selected ?? '')).toBeLessThanOrEqual(22);
  });

  test('wraps steps, clamps pages and retains selection across an empty query result', () => {
    let root = user('row-11');
    for (let i = 10; i >= 0; i--) root = user(`row-${i}`, [root]);
    const confirmed: string[] = [];
    const tab = new TreeTab(theme, buildTreeModel([root], 'row-11'), {
      initialFilter: 'default',
      terminalRows: () => 10,
      onConfirm: id => confirmed.push(id),
    });
    const selected = () => tab.snapshot().selectedId;
    expect(selected()).toBe('row-11');
    tab.handleNavigation('step-forward');
    expect(selected()).toBe('row-0');
    tab.handleNavigation('step-back');
    expect(selected()).toBe('row-11');
    // At the bottom, Ctrl+D stays put instead of wrapping to the top.
    tab.handleNavigation('page-forward');
    expect(selected()).toBe('row-11');
    tab.handleNavigation('page-back');
    expect(selected()).toBe('row-6');
    tab.handleNavigation('page-back');
    expect(selected()).toBe('row-1');
    tab.handleNavigation('page-back');
    expect(selected()).toBe('row-0');
    tab.handleNavigation('page-forward');
    expect(selected()).toBe('row-5');
    tab.applyFilter('no results');
    expect(tab.render(45).join('\n')).toContain('No entries found');
    tab.handleNavigation('confirm');
    expect(confirmed).toEqual([]);
    tab.applyFilter('row');
    tab.handleNavigation('confirm');
    expect(confirmed).toEqual(['row-5']);
  });
});
