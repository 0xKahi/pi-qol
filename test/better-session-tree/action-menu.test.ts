import { expect, mock, test } from 'bun:test';
import type { ExtensionContext, SessionTreeNode, Theme } from '@earendil-works/pi-coding-agent';
import { type Component, type TUI, visibleWidth } from '@earendil-works/pi-tui';
import { type ActionMenuOptions, openActionMenu } from '../../src/extensions/better-session-tree/action-menu';
import { buildTreeModel } from '../../src/extensions/better-session-tree/tree-model';
import { TreeTab } from '../../src/extensions/better-session-tree/tree-tab';
import { fakeTui, KEY, realKeybindings, theme } from '../model-select/support';

const options = ['No summary', 'Summarize', 'Jump to message'] as const;
const title = 'Summarize branch?';

function user(id: string, parentId: string | null, content: string): SessionTreeNode {
  return { entry: { type: 'message', id, parentId, timestamp: '', message: { role: 'user', content, timestamp: 0 } }, children: [] };
}

function mount(layout: ActionMenuOptions['layout'], entryId = 'target') {
  const root = user('root', null, 'Starting point');
  const target = user('target', 'root', 'Selected message with extra words');
  target.label = 'bookmark';
  root.children.push(user('alt', 'root', 'Other branch'), target);
  const sessionManager = { getTree: () => [root], getLeafId: () => target.entry.id };
  const fg = mock((_color: string, text: string) => text);
  const bold = mock((text: string) => text);
  const menuTheme = { ...theme, fg, bold, italic: (text: string) => text } as unknown as Theme;
  let component: Component | undefined;
  let overlay: boolean | undefined;
  const ctx = {
    sessionManager,
    ui: {
      custom: (
        factory: (tui: TUI, theme: Theme, keybindings: ReturnType<typeof realKeybindings>, done: (choice: string | undefined) => void) => Component,
        config?: { overlay: boolean },
      ) =>
        new Promise<string | undefined>(resolve => {
          component = factory(fakeTui() as unknown as TUI, menuTheme, realKeybindings(), resolve);
          overlay = config?.overlay;
        }),
    },
  } as unknown as ExtensionContext;
  const result = openActionMenu(ctx, { layout, title, entryId, options });
  const tree = new TreeTab(menuTheme, buildTreeModel(sessionManager.getTree(), sessionManager.getLeafId()), {
    initialFilter: 'all',
    terminalRows: () => 24,
    onConfirm() {},
  });
  return {
    result,
    overlay,
    fg,
    bold,
    tree,
    render: (width = 80) => component?.render(width) ?? [],
    send: (...keys: string[]) => {
      for (const key of keys) component?.handleInput?.(key);
    },
  };
}

test.each(['inline', 'overlay'] as const)('renders a styled title and the selected tree row above the options (%s)', layout => {
  const menu = mount(layout);
  const lines = menu.render();
  expect(menu.overlay ?? false).toBe(layout === 'overlay');
  expect(lines[0]?.startsWith(layout === 'overlay' ? '╭' : '─')).toBe(true);
  expect(menu.fg).toHaveBeenCalledWith('customMessageLabel', title);
  expect(menu.bold).toHaveBeenCalledWith(title);
  expect(menu.fg).toHaveBeenCalledWith('warning', '[bookmark] ');
  expect(menu.fg).toHaveBeenCalledWith('accent', 'user: ');
  expect(menu.fg).toHaveBeenCalledWith('accent', 'No summary');
  const header = '› ├─ • [bookmark] user: Selected message with extra words';
  expect(lines.some(line => line.includes(header))).toBe(true);
  expect(lines.findIndex(line => line.includes(header))).toBeLessThan(lines.findIndex(line => line.includes('→ No summary')));
  const width = 30;
  const reference = menu.tree.render(width - (layout === 'overlay' ? 2 : 0)).find(line => line.includes('›'));
  expect(reference).toBeDefined();
  expect(menu.render(width).find(line => line.includes('›'))).toContain(reference ?? '');
  expect(menu.render(width).every(line => visibleWidth(line) <= width)).toBe(true);
});

test('moves with G and gg, steps with arrows and j/k, and Enter resolves the selected option label', async () => {
  const menu = mount('inline');
  const highlighted = () => menu.render().find(line => line.startsWith('→ '));
  expect(highlighted()).toBe('→ No summary');
  menu.send('G');
  expect(highlighted()).toBe('→ Jump to message');
  menu.send('g');
  expect(highlighted()).toBe('→ Jump to message');
  menu.send('g');
  expect(highlighted()).toBe('→ No summary');
  menu.send('k');
  expect(highlighted()).toBe('→ Jump to message');
  menu.send(KEY.down, 'j');
  expect(highlighted()).toBe('→ Summarize');
  menu.send(KEY.enter);
  expect(await menu.result).toBe('Summarize');
});

test('omits the header when the entry is missing, and Esc resolves undefined', async () => {
  const menu = mount('inline', 'missing');
  expect(menu.render().join('\n')).not.toContain('›');
  expect(menu.render().join('\n')).toContain('→ No summary');
  menu.send(KEY.esc);
  expect(await menu.result).toBeUndefined();
});
