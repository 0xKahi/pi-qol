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

/** A linear session row-0 → row-(count-1). */
function chain(count: number): SessionTreeNode {
  let root = user(`row-${count - 1}`);
  for (let i = count - 2; i >= 0; i--) root = user(`row-${i}`, [root]);
  return root;
}

describe('TreeTab', () => {
  test.each([1, 2, 5, 17])('fits its rows and status line in %i lines', height => {
    const tab = new TreeTab(theme, buildTreeModel([chain(20)], 'row-19'), { initialFilter: 'default', onConfirm() {} });
    for (const width of [5, 26, 100]) {
      const lines = tab.render(width, height);
      expect(lines).toHaveLength(height);
      expect(lines.every(line => visibleWidth(line) <= width)).toBe(true);
      expect(lines.filter(line => line.startsWith('{›'))).toHaveLength(1);
    }
    expect(tab.render(100, height).at(height === 1 ? 0 : -2)).toContain('row-19');
    expect(tab.render(100, height).some(line => line.includes('(20/20)'))).toBe(height > 1);
    tab.applyFilter('nothing');
    expect(tab.render(100, height)[0]).toContain('No entries found');
    expect(tab.render(100, height)).toHaveLength(Math.min(height, 2));
  });

  test('renders every row without a height and does not pad short lists', () => {
    const tab = new TreeTab(theme, buildTreeModel([chain(20)], 'row-19'), { initialFilter: 'default', onConfirm() {} });
    expect(tab.render(80)).toHaveLength(21);
    tab.applyFilter('row-7');
    expect(tab.render(80, 10)).toHaveLength(2);
  });

  test('highlights the active leaf with connectors and a label, and toggles its timestamp', () => {
    const active = user('active', [], 'selected content');
    active.label = 'target';
    active.labelTimestamp = new Date(2020, 2, 2, 10, 15).toISOString();
    const root = user('root', [user('alt'), active]);
    const tab = new TreeTab(theme, buildTreeModel([root], 'active'), {
      initialFilter: 'default',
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
    const tab = new TreeTab(theme, buildTreeModel([root], 'leaf'), { initialFilter: 'default', onConfirm() {} });
    const selected = tab.render(22).find(line => line.startsWith('{›'));
    expect(selected).toContain('user:');
    expect(visibleWidth(selected ?? '')).toBeLessThanOrEqual(22);
  });

  test('wraps steps, clamps pages and retains selection across an empty query result', () => {
    const confirmed: string[] = [];
    const tab = new TreeTab(theme, buildTreeModel([chain(12)], 'row-11'), {
      initialFilter: 'default',
      onConfirm: id => confirmed.push(id),
    });
    const selected = () => tab.snapshot().selectedId;
    tab.render(45, 6); // Five entries and the status line.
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
