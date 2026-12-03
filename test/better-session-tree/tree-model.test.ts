import { describe, expect, test } from 'bun:test';
import type { AssistantMessage, ToolCall, Usage } from '@earendil-works/pi-ai';
import type { SessionEntry, SessionTreeNode } from '@earendil-works/pi-coding-agent';
import {
  buildTreeModel,
  FILTER_MODES,
  type FilterMode,
  findBranchSegmentStart,
  findNearestVisibleIndex,
  formatDisplayParts,
  formatLabelTimestamp,
  getEntryCopyText,
  getEntryDisplayParts,
  getSearchableText,
  getVisibleRows,
  resetFolds,
  resolveTreeSelection,
  toggleFold,
  type TreeRow,
} from '../../src/extensions/better-session-tree/tree-model';

const timestamp = '2025-01-02T10:12:00Z';
const usage: Usage = {
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  totalTokens: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
};

type Payload<T extends SessionEntry = SessionEntry> = T extends SessionEntry ? Omit<T, 'id' | 'parentId' | 'timestamp'> : never;

function node(id: string, entry: Payload, children: SessionTreeNode[] = [], label?: string): SessionTreeNode {
  for (const child of children) child.entry.parentId = id;
  return { entry: { ...entry, id, parentId: null, timestamp }, children, label, labelTimestamp: label ? timestamp : undefined };
}

function user(id: string, children: SessionTreeNode[] = [], content = id, label?: string): SessionTreeNode {
  return node(id, { type: 'message', message: { role: 'user', content, timestamp: 0 } }, children, label);
}

function assistant(
  id: string,
  stopReason: AssistantMessage['stopReason'],
  content: AssistantMessage['content'] = [],
  errorMessage?: string,
  label?: string,
): SessionTreeNode {
  return node(
    id,
    {
      type: 'message',
      message: {
        role: 'assistant',
        api: 'anthropic-messages',
        provider: 'anthropic',
        model: 'fixture',
        timestamp: 0,
        usage,
        content,
        stopReason,
        errorMessage,
      },
    },
    [],
    label,
  );
}

function toolResult(id: string, toolCallId: string, toolName = 'read'): SessionTreeNode {
  return node(id, {
    type: 'message',
    message: { role: 'toolResult', toolCallId, toolName, content: [{ type: 'text', text: 'raw output' }], isError: false, timestamp: 0 },
  });
}

const ids = (rows: readonly TreeRow[]) => rows.map(row => row.id);
const nonTextTool: ToolCall = { type: 'toolCall', id: 'read-call', name: 'read', arguments: { path: 'test.txt' } };

function branchFixture() {
  const inactive = user('inactive', [user('inactive-tip')]);
  const live = user('live', [user('middle', [user('tip')])]);
  const active = user('active', [user('old'), live], 'active', 'bookmark');
  const bridge = node('bridge', { type: 'custom', customType: 'hidden' }, [active]);
  const root = user('root', [inactive, bridge]);
  const orphan = user('orphan', [user('orphan-child')]);
  orphan.entry.parentId = 'missing';
  return buildTreeModel([orphan, root], 'tip');
}

describe('native tree projection', () => {
  test('orders the active root and branches first, with native gutters and indentation', () => {
    const model = branchFixture();
    expect(model.nodes.map(n => n.entry.id)).toEqual([
      'root',
      'bridge',
      'active',
      'live',
      'middle',
      'tip',
      'old',
      'inactive',
      'inactive-tip',
      'orphan',
      'orphan-child',
    ]);
    expect(model.activePathIds).toEqual(new Set(['tip', 'middle', 'live', 'active', 'bridge', 'root']));
    const rows = getVisibleRows(model);
    expect(rows.map(row => [row.id, row.prefix, row.isOnActivePath])).toEqual([
      ['root', '', true],
      ['active', '├⊟ ', true],
      ['live', '│  ├⊟ ', true],
      ['middle', '│  │     ', true],
      ['tip', '│  │     ', true],
      ['old', '│  └─ ', false],
      ['inactive', '└⊟ ', false],
      ['inactive-tip', '      ', false],
      ['orphan', '', false],
      ['orphan-child', '   ', false],
    ]);
    expect(rows[1]).toMatchObject({ visibleParentId: 'root', label: 'bookmark', labelTimestamp: timestamp });
    expect(rows[1]?.entry).toBe(rows[1]?.node.entry);
    expect(findNearestVisibleIndex(model, rows)).toBe(4);
    expect(findNearestVisibleIndex(model, rows, 'bridge')).toBe(0);
    expect(findNearestVisibleIndex(model, rows, 'unknown')).toBe(rows.length - 1);
  });

  test('recomputes the visible roots and indentation when search hides ancestors', () => {
    const root = user('root', [user('child', [user('grandchild')])]);
    const model = buildTreeModel([root, user('other')], 'grandchild');
    expect(getVisibleRows(model).map(row => row.prefix)).toEqual(['', '   ', '   ', '']);
    const rows = getVisibleRows(model, { query: 'child' });
    expect(rows.map(row => [row.id, row.prefix, row.visibleParentId])).toEqual([['child', '', null], ['grandchild', '', 'child']]);
  });

  test('remembers selection through no results and adopts a visible ancestor when available', () => {
    const model = branchFixture();
    const full = getVisibleRows(model);
    expect(resolveTreeSelection(model, [], 'old')).toEqual({ index: 0, selectedId: 'old' });
    expect(resolveTreeSelection(model, full, 'old')).toEqual({ index: 5, selectedId: 'old' });
    const roots = getVisibleRows(model, { query: 'root' });
    const fallback = resolveTreeSelection(model, roots, 'old');
    expect(fallback).toEqual({ index: 0, selectedId: 'root' });
    expect(resolveTreeSelection(model, full, fallback.selectedId)).toEqual(fallback);
    expect(resolveTreeSelection(buildTreeModel([], null), [])).toEqual({ index: 0, selectedId: null });
  });
});

function filterFixture() {
  const nodes = [
    user('user', [], 'BuG report: quick fix', 'triage'),
    assistant('text', 'stop', [{ type: 'text', text: 'Welcome' }]),
    assistant('empty-stop', 'stop', [{ type: 'text', text: '\t \n' }], undefined, 'hidden-label'),
    assistant('empty-tool', 'toolUse', [nonTextTool]),
    toolResult('result', nonTextTool.id),
    assistant('error', 'error', [], 'Example error', 'check'),
    assistant('aborted', 'aborted'),
    assistant('length', 'length'),
    node('usage', { type: 'usage', kind: 'cache_warm', usage, provider: 'test', model: 'test' }, [], 'usage-label'),
    node('label', { type: 'label', targetId: 'user', label: 'triage' }),
    node('context-edit', { type: 'context_edit', targetId: 'user', replacement: null }),
    node('custom', { type: 'custom', customType: 'stash' }, [], ''),
    node('model', { type: 'model_change', modelId: 'example', provider: 'not-searchable-provider' }),
    node('thinking', { type: 'thinking_level_change', thinkingLevel: 'low' }),
    node('title', { type: 'session_info', name: 'Runbook' }),
    node('custom-message', { type: 'custom_message', customType: 'notice', content: 'attention', display: false }),
    node('compaction', { type: 'compaction', firstKeptEntryId: 'user', tokensBefore: 1600, summary: 'hidden-summary' }),
    node('branch-summary', { type: 'branch_summary', fromId: 'user', summary: 'nested\nsummary' }),
    assistant('leaf', 'toolUse', [nonTextTool]),
  ];
  for (let i = 0; i < nodes.length - 1; i++) {
    const parent = nodes[i]!;
    const child = nodes[i + 1]!;
    parent.children.push(child);
    child.entry.parentId = parent.entry.id;
  }
  return buildTreeModel(nodes.slice(0, 1), 'leaf');
}

const defaultIds = ['user', 'text', 'result', 'error', 'aborted', 'length', 'custom-message', 'compaction', 'branch-summary', 'leaf'];

describe('native filters and search', () => {
  const cases: Record<FilterMode, string[]> = {
    default: defaultIds,
    'no-tools': defaultIds.filter(id => id !== 'result'),
    'user-only': ['user'],
    'labeled-only': ['user', 'error', 'custom'],
    all: [...defaultIds.slice(0, 6), 'label', 'context-edit', 'custom', 'model', 'thinking', 'title', ...defaultIds.slice(6)],
  };
  test.each([...FILTER_MODES])('%s', filter => {
    const model = filterFixture();
    expect(ids(getVisibleRows(model, { filter }))).toEqual(cases[filter]);
  });

  test('usage stays hidden even when current; a current empty assistant must still match query and mode', () => {
    const model = filterFixture();
    expect(ids(getVisibleRows(model, { filter: 'all', query: 'leaf' }))).toEqual([]);
    const usageNode = model.nodesById.get('usage')!;
    expect(getVisibleRows(buildTreeModel([usageNode], 'usage'), { filter: 'all' }).some(row => row.id === 'usage')).toBe(false);
    expect(findNearestVisibleIndex(model, getVisibleRows(model, { filter: 'user-only' }))).toBe(0);
  });

  test('matches all case-insensitive substring tokens in any order, including role and label', () => {
    const model = filterFixture();
    for (const query of ['FIX bug', '  bUg\t fiX\n', 'tria quick USER']) {
      expect(ids(getVisibleRows(model, { query }))).toEqual(['user']);
    }
    expect(ids(getVisibleRows(model, { query: 'fix absent' }))).toEqual([]);
    for (const query of ['', '  \t\n']) expect(ids(getVisibleRows(model, { query }))).toEqual(defaultIds);
  });

  test('matches raw tool output but not the tool display summary or compaction copy text', () => {
    const model = filterFixture();
    const rows = getVisibleRows(model, { query: 'OUTPUT raw' });
    expect(ids(rows)).toEqual(['result']);
    expect(formatDisplayParts(rows[0]!.displayParts)).toBe('[read: test.txt]');
    expect(getSearchableText(rows[0]!.node)).toBe('toolResult raw output');
    expect(getEntryCopyText(rows[0]!.node)).toBe('raw output');
    for (const query of ['test.txt', 'hidden-summary', 'example error', 'not-searchable-provider']) {
      expect(ids(getVisibleRows(model, { filter: 'all', query }))).toEqual([]);
    }
    expect(ids(getVisibleRows(model, { filter: 'all', query: 'model example' }))).toEqual(['model']);
    expect(ids(getVisibleRows(model, { query: 'summary nested' }))).toEqual(['branch-summary']);
  });

  test('normal message search and display clip at 200 characters, unlike copy', () => {
    const content = `\n${'x'.repeat(199)}tail`;
    const root = user('user', [], content);
    const custom = node('notice', { type: 'custom_message', customType: 'notice', content, display: false });
    const model = buildTreeModel([root, custom], null);
    expect(ids(getVisibleRows(model, { query: 'tail' }))).toEqual(['notice']);
    expect(formatDisplayParts(getEntryDisplayParts(model, root))).toBe(`user: ${'x'.repeat(199)}`);
    expect(getEntryCopyText(root)).toBe(content);
  });
});

describe('folding and branch segments', () => {
  test('only roots and segment starts with visible children can fold; folded rows can unfold', () => {
    const model = branchFixture();
    let rows = getVisibleRows(model);
    let folded = resetFolds();
    expect(rows.filter(row => row.isFoldable).map(row => row.id)).toEqual(['root', 'active', 'live', 'inactive', 'orphan']);
    expect(toggleFold(rows, folded, 'middle')).toBe(folded);
    expect(toggleFold(rows, folded, 'tip')).toBe(folded);
    expect(toggleFold(rows, folded, 'bridge')).toBe(folded);
    folded = toggleFold(rows, folded, 'active');
    rows = getVisibleRows(model, { folded });
    expect(ids(rows)).toEqual(['root', 'active', 'inactive', 'inactive-tip', 'orphan', 'orphan-child']);
    expect(rows[1]).toMatchObject({ prefix: '├⊞ ', isFoldable: false, isFolded: true });
    expect(rows[1]?.foldMarker).toBe('');
    expect(resolveTreeSelection(model, rows, 'tip').selectedId).toBe('active');
    folded = toggleFold(rows, folded, 'active');
    expect(ids(getVisibleRows(model, { folded }))).toContain('tip');
  });

  test('folds hide descendants through hidden intermediates; caller resets them keeping the query', () => {
    const model = branchFixture();
    const query = 'user';
    const rows = getVisibleRows(model, { query });
    const folded = toggleFold(rows, resetFolds(), 'root');
    const compact = getVisibleRows(model, { query, folded });
    expect(ids(compact)).toEqual(['root', 'orphan', 'orphan-child']);
    expect(compact[0]).toMatchObject({ prefix: '', foldMarker: '⊞ ' });
    expect(ids(getVisibleRows(model, { query, filter: 'user-only', folded: resetFolds() }))).toEqual(ids(rows));
    expect(folded.has('root')).toBe(true);
  });

  test('moves to the next branch segment start or its nearest endpoint', () => {
    const rows = getVisibleRows(branchFixture());
    for (const [selected, direction, target] of [
      ['root', 'down', 'active'],
      ['active', 'down', 'live'],
      ['live', 'down', 'tip'],
      ['tip', 'up', 'live'],
      ['live', 'up', 'active'],
      ['active', 'up', 'root'],
    ] as const) {
      const index = findBranchSegmentStart(rows, ids(rows).indexOf(selected), direction);
      expect(rows[index]?.id).toBe(target);
    }
  });
});

describe('native display and copying', () => {
  test('renders per-entry text with native spacing, casing and fallbacks', () => {
    const model = filterFixture();
    const display = (id: string) => formatDisplayParts(getEntryDisplayParts(model, model.nodesById.get(id)!));
    for (const [id, expected] of Object.entries({
      user: 'user: BuG report: quick fix',
      text: 'assistant: Welcome',
      leaf: 'assistant: (no content)',
      error: 'assistant: Example error',
      aborted: 'assistant: (aborted)',
      result: '[read: test.txt]',
      label: '[label: triage]',
      'context-edit': '[context omit: user]',
      custom: '[custom: stash]',
      model: '[model: example]',
      thinking: '[thinking: low]',
      title: '[title: Runbook]',
      'custom-message': '[notice]: attention',
      compaction: '[compaction: 2k tokens]',
      'branch-summary': '[branch summary]: nested summary',
    })) {
      expect(display(id)).toBe(expected);
    }
    expect(getEntryCopyText(model.nodesById.get('error')!)).toBe('Example error');
    expect(getEntryCopyText(model.nodesById.get('empty-stop')!)).toBeUndefined();
    expect(getEntryCopyText(model.nodesById.get('compaction')!)).toBe('hidden-summary');
    expect(getEntryCopyText(model.nodesById.get('branch-summary')!)).toBe('nested\nsummary');
  });

  test('injects native colors/bold/italics and handles cleared labels, bash and tool fallbacks', () => {
    const empty = node('title', { type: 'session_info' });
    const cleared = node('label', { type: 'label', targetId: 'title', label: undefined });
    const bash = node('bash', {
      type: 'message',
      message: { role: 'bashExecution', command: ' echo\tx\n', output: 'x', exitCode: 0, cancelled: false, truncated: false, timestamp: 0 },
    });
    const missing = toolResult('missing', 'unknown', 'grep');
    const model = buildTreeModel([empty, cleared, bash, missing], null);
    const display = (entry: SessionTreeNode) => formatDisplayParts(getEntryDisplayParts(model, entry));
    expect(display(empty)).toBe('[title: empty]');
    expect(display(cleared)).toBe('[label: (cleared)]');
    expect(display(bash)).toBe('[bash]: echo x');
    expect(display(missing)).toBe('[grep]');
    expect(getEntryCopyText(bash)).toBe(' echo\tx\n');
    const styler = {
      fg: (color: string, text: string) => `<${color}>${text}</${color}>`,
      italic: (text: string) => `_${text}_`,
      bold: (text: string) => `*${text}*`,
    };
    expect(formatDisplayParts(getEntryDisplayParts(model, empty), styler, true)).toBe('*<dim>[title: </dim>_<dim>empty</dim>_<dim>]</dim>*');
  });

  test('formats tool calls from hidden assistants with native ranges, truncation and home paths', () => {
    const cases: [string, ToolCall['arguments'], string][] = [
      ['read', { file_path: '/home/pi/file', offset: '3', limit: '2' }, '[read: ~/file:3-4]'],
      ['read', { path: '/home/piano/file', offset: 'bad', limit: 2 }, '[read: /home/piano/file]'],
      ['read', { path: 'src/a', offset: null, limit: 2 }, '[read: src/a:1-2]'],
      ['write', { path: '/home/pi' }, '[write: ~]'],
      ['edit', { path: 'relative' }, '[edit: relative]'],
      ['bash', { command: `a\t${'x'.repeat(50)}` }, `[bash: a ${'x'.repeat(48)}...]`],
      ['grep', { pattern: 'needle' }, '[grep: /needle/ in .]'],
      ['find', { pattern: '*.md', path: '/home/pi/docs' }, '[find: *.md in ~/docs]'],
      ['ls', {}, '[ls: .]'],
      ['custom-tool', { value: 'x'.repeat(40) }, `[custom-tool: {"value":"${'x'.repeat(30)}...]`],
    ];
    const calls = cases.map(([name, args], i): ToolCall => ({ type: 'toolCall', id: `call-${i}`, name, arguments: args }));
    const model = buildTreeModel([assistant('calls', 'toolUse', calls), ...calls.map(call => toolResult(call.id, call.id))], null, {
      homeDir: '/home/pi',
    });
    expect(getVisibleRows(model).map(row => formatDisplayParts(row.displayParts))).toEqual(cases.map(([, , expected]) => expected));
  });

  test('formats label time with the native same-day, same-year and prior-year forms', () => {
    const now = new Date(2025, 4, 20, 23);
    expect(formatLabelTimestamp(new Date(2025, 4, 20, 9, 5).toISOString(), now)).toBe('09:05');
    expect(formatLabelTimestamp(new Date(2025, 3, 2, 13, 7).toISOString(), now)).toBe('4/2 13:07');
    expect(formatLabelTimestamp(new Date(2024, 0, 6, 0, 1).toISOString(), now)).toBe('24/1/6 00:01');
  });
});
