import { expect, mock, test } from 'bun:test';
import type { SessionMessageEntry } from '@earendil-works/pi-coding-agent';
import type { TUI } from '@earendil-works/pi-tui';
import { canJump, scrollTo } from '../../src/extensions/better-session-tree/transcript-jump';

const LAYOUT_NODE = Symbol.for('@earendil-works/pi-tui/layout-node');

interface FakeComponent {
  messageId?: string;
  lastMessage?: SessionMessageEntry['message'];
  toolName?: string;
  toolCallId?: string;
  command?: string;
  exitCode?: number;
  text?: string;
  children?: FakeComponent[];
  render(width: number): string[];
}

function rows(height: number, messageId?: string): FakeComponent {
  return { messageId, render: () => Array<string>(height).fill('') };
}

function container(...children: FakeComponent[]): FakeComponent {
  return { children, render: width => children.flatMap(child => child.render(width)) };
}

function fixture(chat = container(rows(2, 'earlier'), rows(1), container(rows(2), rows(1), rows(4, 'target')))) {
  const calls: string[] = [];
  const header = rows(3);
  const document = container(container(header), container(rows(2)), chat);
  const state = {
    primary: true,
    getContentWidth: mock((columns: number) => columns - 1),
    scrollTo: mock((_offset: number, _options: { disableFollow: boolean }) => {
      calls.push('scrollTo');
    }),
  };
  const view = { [LAYOUT_NODE]: () => ({ type: 'scroll', component: document, state }) };
  const dock = { [LAYOUT_NODE]: () => ({ type: 'vstack', entries: [{ component: rows(1) }] }) };
  const root = {
    [LAYOUT_NODE]: () => ({
      type: 'vstack',
      entries: [{ component: dock }, { component: view }],
    }),
  };
  const host = {
    mode: 'fullscreen',
    layoutRoot: root as { [LAYOUT_NODE](): unknown },
    terminal: { columns: 80 },
    renderNow: mock(() => {
      calls.push('renderNow');
    }),
    requestRender: mock(() => {
      calls.push('requestRender');
    }),
  };
  return { host, tui: host as unknown as TUI, state, header, calls };
}

const unavailable = [
  { name: 'regular mode', change: ({ host }: ReturnType<typeof fixture>) => (host.mode = 'regular'), id: 'target' },
  { name: 'missing layout root', change: ({ host }: ReturnType<typeof fixture>) => Reflect.deleteProperty(host, 'layoutRoot'), id: 'target' },
  {
    name: 'no ScrollView',
    change: ({ host }: ReturnType<typeof fixture>) => (host.layoutRoot = { [LAYOUT_NODE]: () => ({ type: 'vstack', entries: [] }) }),
    id: 'target',
  },
  { name: 'non-primary ScrollView', change: ({ state }: ReturnType<typeof fixture>) => (state.primary = false), id: 'target' },
  { name: 'no matching messageId', change: () => {}, id: 'off-branch' },
];

test.each(unavailable)('fails closed with $name', ({ change, id }) => {
  const f = fixture();
  change(f);
  expect(canJump(f.tui, { entryId: id })).toBe(false);
  expect(scrollTo(f.tui, { entryId: id })).toBe(false);
  expect(f.state.scrollTo).not.toHaveBeenCalled();
  expect(f.host.requestRender).not.toHaveBeenCalled();
});

test('refreshes layout and adds the heights of preceding siblings, including spacers at every level', () => {
  const { host, tui, state, calls, header } = fixture();
  const renderHeader = mock((_width: number) => ['', '', '']);
  header.render = renderHeader;
  host.renderNow.mockImplementation(() => {
    calls.push('renderNow');
    renderHeader.mockImplementation(() => ['', '', '', '']);
  });
  expect(canJump(tui, { entryId: 'target' })).toBe(true);
  expect(calls).toEqual([]);
  expect(scrollTo(tui, { entryId: 'target' })).toBe(true);
  expect(state.getContentWidth).toHaveBeenLastCalledWith(80);
  expect(renderHeader).toHaveBeenLastCalledWith(79);
  expect(state.scrollTo).toHaveBeenCalledWith(4 + 2 + 2 + 1 + 2 + 1, { disableFollow: true });
  expect(calls).toEqual(['renderNow', 'scrollTo', 'requestRender']);
});

test('rejects layout and document matches beyond the depth limit', () => {
  const layout = fixture();
  for (let i = 0; i < 40; i++) {
    const component = layout.host.layoutRoot;
    layout.host.layoutRoot = { [LAYOUT_NODE]: () => ({ type: 'vstack', entries: [{ component }] }) };
  }
  expect(canJump(layout.tui, { entryId: 'target' })).toBe(false);

  const { tui, header, state } = fixture();
  let deep = rows(1, 'deep');
  for (let i = 0; i < 40; i++) deep = container(deep);
  header.children = [deep];
  expect(canJump(tui, { entryId: 'deep' })).toBe(false);
  expect(scrollTo(tui, { entryId: 'deep' })).toBe(false);
  expect(state.scrollTo).not.toHaveBeenCalled();
});

test('returns false when rendering a preceding sibling throws', () => {
  const { tui, header, state } = fixture();
  header.render = () => {
    throw new Error('stale component');
  };
  expect(canJump(tui, { entryId: 'target' })).toBe(false);
  expect(scrollTo(tui, { entryId: 'target' })).toBe(false);
  expect(state.scrollTo).not.toHaveBeenCalled();
});

function messageEntry(id: string, message: SessionMessageEntry['message']): SessionMessageEntry {
  return { type: 'message', id, parentId: null, timestamp: '', message };
}

const assistant = messageEntry('answer', {
  role: 'assistant',
  api: 'anthropic-messages',
  provider: 'anthropic',
  model: 'fixture',
  timestamp: 0,
  usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
  content: [{ type: 'text', text: 'Answer' }],
  stopReason: 'stop',
});
const tool = messageEntry('tool-result', {
  role: 'toolResult',
  toolName: 'read',
  toolCallId: 'call-1',
  content: [{ type: 'text', text: 'File contents' }],
  isError: false,
  timestamp: 0,
});

test.each([
  { name: 'live assistant', entry: assistant, component: { ...rows(2), lastMessage: assistant.message } },
  { name: 'rebuilt assistant', entry: assistant, component: { ...rows(2, assistant.id), lastMessage: assistant.message } },
  { name: 'live tool result', entry: tool, component: { ...rows(2), toolName: 'read', toolCallId: 'call-1' } },
  { name: 'rebuilt tool result', entry: tool, component: { ...rows(2), toolCallId: 'call-1', toolName: 'read' } },
])('locates a $name at its transcript offset', ({ entry, component }) => {
  const copy = { ...rows(2), lastMessage: { ...assistant.message }, toolCallId: 'call-1' };
  const wrongTool = { ...rows(1), toolName: 'read', toolCallId: 'call-2' };
  const { tui, state } = fixture(container(copy, wrongTool, component));
  const target = { entryId: entry.id, entry, pathEntries: [entry] };
  expect(canJump(tui, target)).toBe(true);
  expect(scrollTo(tui, target)).toBe(true);
  expect(state.scrollTo).toHaveBeenCalledWith(8, { disableFollow: true });
});

test('prefers an exact assistant messageId to an identity match', () => {
  const live = { ...rows(2), lastMessage: assistant.message };
  const rebuilt = { ...rows(2, assistant.id), lastMessage: assistant.message };
  const { tui, state } = fixture(container(live, rebuilt));
  expect(scrollTo(tui, { entryId: assistant.id, entry: assistant })).toBe(true);
  expect(state.scrollTo).toHaveBeenCalledWith(7, { disableFollow: true });
});

test('rejects a cloned live assistant message and duplicate tool call ids', () => {
  const clone = { ...rows(2), lastMessage: { ...assistant.message } };
  const toolComponent = { ...rows(2), toolName: 'read', toolCallId: 'call-1' };
  const { tui } = fixture(container(clone, toolComponent, { ...toolComponent }));
  expect(canJump(tui, { entryId: assistant.id, entry: assistant })).toBe(false);
  expect(canJump(tui, { entryId: tool.id, entry: tool })).toBe(false);
});

function bash(id: string, command = 'echo test', exitCode = 0) {
  return messageEntry(id, { role: 'bashExecution', command, exitCode, output: '', timestamp: 0, cancelled: false, truncated: false });
}

test.each([1, 2, 3])('uses the bash ordinal only when matching entry and component counts agree (%i components)', count => {
  const earlier = bash('earlier');
  const later = bash('later');
  const pathEntries = [earlier, bash('different-command', 'false'), bash('different-exit-code', 'echo test', 1), later];
  const matching = Array.from({ length: count }, () => ({ ...rows(3), command: 'echo test', exitCode: 0 }));
  const other = { ...rows(2), command: 'echo test', exitCode: 1 };
  const { tui, state } = fixture(container(other, ...matching));
  const target = { entryId: later.id, entry: later, pathEntries };
  expect(canJump(tui, target)).toBe(count === 2);
  expect(scrollTo(tui, target)).toBe(count === 2);
  if (count === 2) expect(state.scrollTo).toHaveBeenCalledWith(10, { disableFollow: true });
  else expect(state.scrollTo).not.toHaveBeenCalled();
});

test.each([false, true])('matches live user text only when unambiguous (repeated: %s)', repeated => {
  const text = 'Hello world';
  const entry = messageEntry('user', {
    role: 'user',
    content: [
      { type: 'text', text: 'Hello ' },
      { type: 'image', data: '', mimeType: 'image/png' },
      { type: 'text', text: 'world' },
    ],
    timestamp: 0,
  });
  const markdown = { ...rows(2), text };
  const live = { ...container(markdown), text };
  const rebuilt = { ...live, messageId: 'other-entry' };
  const { tui, state } = fixture(container(rebuilt, live, ...(repeated ? [{ ...live }] : [])));
  expect(canJump(tui, { entryId: entry.id, entry, pathEntries: [] })).toBe(false); // off-branch or compacted
  const target = { entryId: entry.id, entry, pathEntries: [entry] };
  expect(canJump(tui, target)).toBe(!repeated);
  expect(scrollTo(tui, target)).toBe(!repeated);
  if (repeated) expect(state.scrollTo).not.toHaveBeenCalled();
  else expect(state.scrollTo).toHaveBeenCalledWith(7, { disableFollow: true });
});
