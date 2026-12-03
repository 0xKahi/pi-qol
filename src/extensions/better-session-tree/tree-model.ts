import { posix, win32 } from 'node:path';
import type { SessionEntry, SessionTreeNode, Theme, ThemeColor } from '@earendil-works/pi-coding-agent';

// Native references below are to Pi 1.7.0 dist/modes/interactive/components/tree-selector.js.
export const FILTER_MODES = ['default', 'no-tools', 'user-only', 'labeled-only', 'all'] as const;
export type FilterMode = (typeof FILTER_MODES)[number];

interface ToolCall {
  name: string;
  arguments: Record<string, unknown>;
}

export interface TreeModelOptions {
  /** Pass HOME || USERPROFILE from the UI boundary for native path shortening. */
  homeDir?: string;
  /** Pass process.platform === 'win32' alongside homeDir on Windows. */
  windowsPaths?: boolean;
}

export interface TreeModel {
  readonly leafId: string | null;
  readonly nodes: readonly SessionTreeNode[];
  readonly nodesById: ReadonlyMap<string, SessionTreeNode>;
  readonly activePathIds: ReadonlySet<string>;
  readonly toolCalls: ReadonlyMap<string, ToolCall>;
  readonly options: Readonly<TreeModelOptions>;
}

export interface TreeViewOptions {
  filter?: FilterMode;
  query?: string;
  folded?: ReadonlySet<string>;
}

export interface TreeDisplayPart {
  readonly text: string;
  readonly color?: ThemeColor;
  readonly italic?: boolean;
}

export type TreeDisplayStyler = Pick<Theme, 'fg' | 'italic' | 'bold'>;

export interface TreeRow {
  readonly id: string;
  readonly node: SessionTreeNode;
  readonly entry: SessionEntry;
  readonly visibleParentId: string | null;
  /** Structural prefix (dim in Pi); excludes cursor, root fold marker, and active-path marker. */
  readonly prefix: string;
  /** The accent-colored marker for a folded root, otherwise empty. */
  readonly foldMarker: string;
  readonly isOnActivePath: boolean;
  readonly isFoldable: boolean;
  readonly isFolded: boolean;
  readonly label: string | undefined;
  readonly labelTimestamp: string | undefined;
  readonly displayParts: readonly TreeDisplayPart[];
}

/** Native 102–193: determine the active subtree, then flatten depth-first, active siblings first. */
export function buildTreeModel(roots: readonly SessionTreeNode[], leafId: string | null, options: TreeModelOptions = {}): TreeModel {
  const stack = [...roots];
  const allNodes: SessionTreeNode[] = [];
  for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
    allNodes.push(node);
    for (const child of node.children) stack.push(child);
  }
  const containsActive = new Set<SessionTreeNode>();
  for (let i = allNodes.length - 1; i >= 0; i--) {
    const node = allNodes[i];
    if (node && (node.entry.id === leafId || node.children.some(child => containsActive.has(child)))) containsActive.add(node);
  }

  const pushActiveFirst = (siblings: readonly SessionTreeNode[]) => {
    for (const active of [false, true]) {
      for (let i = siblings.length - 1; i >= 0; i--) {
        const node = siblings[i];
        if (node && containsActive.has(node) === active) stack.push(node);
      }
    }
  };
  const nodes: SessionTreeNode[] = [];
  const nodesById = new Map<string, SessionTreeNode>();
  const toolCalls = new Map<string, ToolCall>();
  pushActiveFirst(roots);
  for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
    const entry = node.entry;
    nodes.push(node);
    nodesById.set(entry.id, node);
    if (entry.type === 'message' && entry.message.role === 'assistant' && Array.isArray(entry.message.content)) {
      for (const block of entry.message.content) {
        if (block?.type === 'toolCall') toolCalls.set(block.id, { name: block.name, arguments: block.arguments });
      }
    }
    pushActiveFirst(node.children);
  }

  const activePathIds = new Set<string>();
  for (let id = leafId; id && !activePathIds.has(id); id = nodesById.get(id)?.entry.parentId ?? null) {
    activePathIds.add(id);
  }
  return { leafId, nodes, nodesById, activePathIds, toolCalls, options: { ...options } };
}

const settingsEntries = new Set<SessionEntry['type']>(['label', 'context_edit', 'custom', 'model_change', 'thinking_level_change', 'session_info']);

// Native 241–297: the current-leaf exception only bypasses empty-assistant suppression.
function passesFilter(node: SessionTreeNode, filter: FilterMode, leafId: string | null): boolean {
  const entry = node.entry;
  if (entry.type === 'usage') return false;
  if (entry.type === 'message' && entry.message.role === 'assistant' && entry.id !== leafId) {
    const { stopReason, content } = entry.message;
    const hasText = Array.isArray(content)
      ? content.some(block => block?.type === 'text' && !!block.text?.trim())
      : !!extractFullContent(content).trim();
    if (!hasText && (!stopReason || stopReason === 'stop' || stopReason === 'toolUse')) return false;
  }
  switch (filter) {
    case 'user-only':
      return entry.type === 'message' && entry.message.role === 'user';
    case 'no-tools':
      return !settingsEntries.has(entry.type) && !(entry.type === 'message' && entry.message.role === 'toolResult');
    case 'labeled-only':
      return node.label !== undefined;
    case 'all':
      return true;
    default:
      return !settingsEntries.has(entry.type);
  }
}

interface VisualNode {
  node: SessionTreeNode;
  parentId: string | null;
  children: VisualNode[];
}

interface VisualPosition {
  visual: VisualNode;
  indent: number;
  branched: boolean;
  connector: boolean;
  last: boolean;
  gutters: ReadonlyMap<number, boolean>;
}

/** Native 235–435, 554–597, 961–975: project onto the visible tree before computing geometry and foldability. */
export function getVisibleRows(model: TreeModel, { filter = 'default', query = '', folded }: TreeViewOptions = {}): TreeRow[] {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  const visibleRoots: VisualNode[] = [];
  const nearestVisible = new Map<string, VisualNode | undefined>();
  const skipped = new Set<string>();
  for (const node of model.nodes) {
    const { id, parentId } = node.entry;
    // Traverse the full flat tree so hidden intermediate nodes still transmit a fold.
    if (parentId !== null && parentId !== id && (folded?.has(parentId) || skipped.has(parentId))) {
      skipped.add(id);
      continue;
    }
    const parent = parentId === null ? undefined : nearestVisible.get(parentId);
    if (!passesFilter(node, filter, model.leafId) || !matchesTokens(node, tokens)) {
      nearestVisible.set(id, parent);
      continue;
    }
    const visual: VisualNode = { node, parentId: parent?.node.entry.id ?? null, children: [] };
    (parent?.children ?? visibleRoots).push(visual);
    nearestVisible.set(id, visual);
  }

  const stack: VisualPosition[] = [];
  const pushChildren = (children: VisualNode[], indent: number, branched: boolean, connector: boolean, gutters: ReadonlyMap<number, boolean>) => {
    for (let i = children.length - 1; i >= 0; i--) {
      const visual = children[i];
      if (visual) stack.push({ visual, indent, branched, connector, last: i === children.length - 1, gutters });
    }
  };
  const multipleRoots = visibleRoots.length > 1;
  // The virtual root branches and adds an indentation level, but its children have no connector.
  pushChildren(visibleRoots, multipleRoots ? 1 : 0, multipleRoots, false, new Map());
  const rows: TreeRow[] = [];
  for (let position = stack.pop(); position !== undefined; position = stack.pop()) {
    const { visual, indent, branched, connector, last, gutters } = position;
    const { node, parentId, children } = visual;
    const { entry, label, labelTimestamp } = node;
    const id = entry.id;
    const isFoldable = children.length > 0 && (parentId === null || branched);
    const isFolded = folded?.has(id) ?? false;
    const displayIndent = multipleRoots ? Math.max(0, indent - 1) : indent;
    const connectorPosition = displayIndent - 1;
    let prefix = '';
    for (let level = 0; level < displayIndent; level++) {
      if (gutters.has(level)) prefix += gutters.get(level) ? '│  ' : '   ';
      else if (connector && level === connectorPosition) prefix += `${last ? '└' : '├'}${isFolded ? '⊞' : isFoldable ? '⊟' : '─'} `;
      else prefix += '   ';
    }
    rows.push({
      id,
      node,
      entry,
      visibleParentId: parentId,
      prefix,
      foldMarker: isFolded && !connector ? '⊞ ' : '',
      isOnActivePath: model.activePathIds.has(id),
      isFoldable,
      isFolded,
      label,
      labelTimestamp,
      displayParts: getEntryDisplayParts(model, node),
    });

    const branches = children.length > 1;
    const childIndent = branches || (branched && indent > 0) ? indent + 1 : indent;
    // Gutters win over connectors if their positions overlap; keep the first gutter at each position.
    const gutterLevel = Math.max(0, connectorPosition);
    const childGutters = connector && !gutters.has(gutterLevel) ? new Map(gutters).set(gutterLevel, !last) : gutters;
    pushChildren(children, childIndent, branches, branches, childGutters);
  }
  return rows;
}

/** Native 74–101: exact match, nearest visible ancestor, then last row (0 for an empty list). */
export function findNearestVisibleIndex(model: TreeModel, rows: readonly TreeRow[], entryId: string | null = model.leafId): number {
  if (rows.length === 0) return 0;
  const indices = new Map(rows.map((row, index) => [row.id, index]));
  const visited = new Set<string>();
  for (let id = entryId; id !== null && !visited.has(id); id = model.nodesById.get(id)?.entry.parentId ?? null) {
    const index = indices.get(id);
    if (index !== undefined) return index;
    visited.add(id);
  }
  return rows.length - 1;
}

/** Native 235–240, 311–322: keep the last selected ID through empty results, but adopt any visible fallback. */
export function resolveTreeSelection(
  model: TreeModel,
  rows: readonly TreeRow[],
  selectedId: string | null = model.leafId,
): { index: number; selectedId: string | null } {
  const index = findNearestVisibleIndex(model, rows, selectedId);
  return { index, selectedId: rows[index]?.id ?? selectedId };
}

/** Pass rows after the current folds have been applied. Native 840–858, 961–975. */
export function toggleFold(rows: readonly TreeRow[], folded: ReadonlySet<string>, entryId: string): ReadonlySet<string> {
  const row = rows.find(candidate => candidate.id === entryId);
  if (!row || (!folded.has(entryId) && !row.isFoldable)) return folded;
  const next = new Set(folded);
  if (!next.delete(entryId)) next.add(entryId);
  return next;
}

/** Replace the caller's fold set on filter or query changes (native 877–938, 954–958). */
export function resetFolds(): ReadonlySet<string> {
  return new Set();
}

/** Native 976–1013: fallback motion for fold/unfold keys when no fold action is available. */
export function findBranchSegmentStart(rows: readonly TreeRow[], selectedIndex: number, direction: 'up' | 'down'): number {
  if (!rows[selectedIndex]) return selectedIndex;
  const indices = new Map<string, number>();
  const children = new Map<string, number[]>();
  for (const [index, row] of rows.entries()) {
    indices.set(row.id, index);
    if (row.visibleParentId !== null) {
      const siblings = children.get(row.visibleParentId) ?? [];
      siblings.push(index);
      children.set(row.visibleParentId, siblings);
    }
  }
  let index = selectedIndex;
  if (direction === 'down') {
    while (true) {
      const row = rows[index];
      if (!row) return index;
      const descendants = children.get(row.id);
      if (!descendants || descendants[0] === undefined) return index;
      index = descendants[0];
      if (descendants.length > 1) return index;
    }
  }
  while (true) {
    const parentId = rows[index]?.visibleParentId;
    if (parentId == null) return index;
    if ((children.get(parentId)?.length ?? 0) > 1 && index < selectedIndex) return index;
    const parentIndex = indices.get(parentId);
    if (parentIndex === undefined) return index;
    index = parentIndex;
  }
}

// Native 437–496, 731–746: limits differ intentionally between searchable and copyable text.
export function getSearchableText(node: SessionTreeNode): string {
  const { entry, label } = node;
  const parts: string[] = label ? [label] : [];
  switch (entry.type) {
    case 'message': {
      const msg = entry.message;
      parts.push(msg.role);
      if ('content' in msg && msg.content) parts.push(extractContent(msg.content));
      if (msg.role === 'bashExecution' && msg.command) parts.push(msg.command);
      break;
    }
    case 'custom_message':
      parts.push(entry.customType, typeof entry.content === 'string' ? entry.content : extractContent(entry.content));
      break;
    case 'compaction':
      parts.push('compaction');
      break;
    case 'branch_summary':
      parts.push('branch summary', entry.summary);
      break;
    case 'session_info':
      parts.push('title');
      if (entry.name) parts.push(entry.name);
      break;
    case 'model_change':
      parts.push('model', entry.modelId);
      break;
    case 'thinking_level_change':
      parts.push('thinking', entry.thinkingLevel);
      break;
    case 'custom':
      parts.push('custom', entry.customType);
      break;
    case 'context_edit':
      parts.push('context edit', entry.replacement === null ? 'omit' : 'replace', entry.targetId);
      break;
    case 'label':
      parts.push('label', entry.label ?? '');
      break;
  }
  return parts.join(' ');
}

function matchesTokens(node: SessionTreeNode, tokens: readonly string[]): boolean {
  if (tokens.length === 0) return true;
  const text = getSearchableText(node).toLowerCase();
  return tokens.every(token => text.includes(token));
}

function extractContent(content: unknown): string {
  return extractFullContent(content).slice(0, 200);
}

function extractFullContent(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  let result = '';
  for (const block of content) {
    if (typeof block === 'object' && block !== null && 'type' in block && block.type === 'text') result += block.text;
  }
  return result;
}

/** Native 747–773: keep full unnormalized text, but avoid copying blank content. */
export function getEntryCopyText(node: SessionTreeNode): string | undefined {
  const entry = node.entry;
  let text: string | undefined;
  switch (entry.type) {
    case 'message':
      if (entry.message.role === 'bashExecution') text = entry.message.command;
      else if ('content' in entry.message) {
        text = extractFullContent(entry.message.content);
        if (!text && entry.message.role === 'assistant') text = entry.message.errorMessage;
      }
      break;
    case 'custom_message':
      text = extractFullContent(entry.content);
      break;
    case 'compaction':
    case 'branch_summary':
      text = entry.summary;
      break;
  }
  return text?.trim() ? text : undefined;
}

function normalize(text: string): string {
  return text.replace(/[\n\t]/g, ' ').trim();
}

/** Native 620–711: return semantic color spans, without a dependency on the global theme. */
export function getEntryDisplayParts(model: TreeModel, node: SessionTreeNode): TreeDisplayPart[] {
  const entry = node.entry;
  switch (entry.type) {
    case 'message': {
      const msg = entry.message;
      switch (msg.role) {
        case 'user':
          return [{ text: 'user: ', color: 'accent' }, { text: normalize(extractContent(msg.content)) }];
        case 'assistant': {
          const text = normalize(extractContent(msg.content));
          const prefix: TreeDisplayPart = { text: 'assistant: ', color: 'success' };
          if (text) return [prefix, { text }];
          if (msg.stopReason === 'aborted') return [prefix, { text: '(aborted)', color: 'muted' }];
          if (msg.errorMessage) return [prefix, { text: normalize(msg.errorMessage).slice(0, 80), color: 'error' }];
          return [prefix, { text: '(no content)', color: 'muted' }];
        }
        case 'toolResult': {
          const call = msg.toolCallId ? model.toolCalls.get(msg.toolCallId) : undefined;
          const text = call ? formatToolCall(call, model.options) : `[${msg.toolName ?? 'tool'}]`;
          return [{ text, color: 'muted' }];
        }
        case 'bashExecution':
          return [{ text: `[bash]: ${normalize(msg.command ?? '')}`, color: 'dim' }];
        default:
          return [{ text: `[${msg.role}]`, color: 'dim' }];
      }
    }
    case 'custom_message':
      return [{ text: `[${entry.customType}]: `, color: 'customMessageLabel' }, { text: normalize(extractFullContent(entry.content)) }];
    case 'compaction':
      return [{ text: `[compaction: ${Math.round(entry.tokensBefore / 1000)}k tokens]`, color: 'borderAccent' }];
    case 'branch_summary':
      return [{ text: '[branch summary]: ', color: 'warning' }, { text: normalize(entry.summary) }];
    case 'model_change':
      return [{ text: `[model: ${entry.modelId}]`, color: 'dim' }];
    case 'thinking_level_change':
      return [{ text: `[thinking: ${entry.thinkingLevel}]`, color: 'dim' }];
    case 'custom':
      return [{ text: `[custom: ${entry.customType}]`, color: 'dim' }];
    case 'context_edit':
      return [{ text: `[context ${entry.replacement === null ? 'omit' : 'replace'}: ${entry.targetId}]`, color: 'dim' }];
    case 'label':
      return [{ text: `[label: ${entry.label ?? '(cleared)'}]`, color: 'dim' }];
    case 'session_info':
      return [
        { text: '[title: ', color: 'dim' },
        entry.name ? { text: entry.name, color: 'dim' } : { text: 'empty', color: 'dim', italic: true },
        { text: ']', color: 'dim' },
      ];
    default:
      return [];
  }
}

export function formatDisplayParts(parts: readonly TreeDisplayPart[], styler?: TreeDisplayStyler, isSelected = false): string {
  const text = parts
    .map(part => {
      const colored = part.color && styler ? styler.fg(part.color, part.text) : part.text;
      return part.italic && styler ? styler.italic(colored) : colored;
    })
    .join('');
  return isSelected && styler ? styler.bold(text) : text;
}

/** Native 712–730: caller injects the current time; both timestamps are displayed in local time. */
export function formatLabelTimestamp(timestamp: string, now: Date): string {
  const date = new Date(timestamp);
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  const sameYear = date.getFullYear() === now.getFullYear();
  if (sameYear && date.getMonth() === now.getMonth() && date.getDate() === now.getDate()) return time;
  const day = `${date.getMonth() + 1}/${date.getDate()}`;
  return `${sameYear ? '' : `${String(date.getFullYear()).slice(-2)}/`}${day} ${time}`;
}

// Native 788–830, utils/paths.js 31–60, and core/tools/render-utils.js 24–43.
function formatToolCall({ name, arguments: args }: ToolCall, { homeDir, windowsPaths }: TreeModelOptions): string {
  const pathApi = windowsPaths ? win32 : posix;
  const shorten = (path: string) => {
    if (!homeDir || !pathApi.isAbsolute(path)) return path;
    const relative = pathApi.relative(homeDir, path);
    if (relative === '..' || relative.startsWith(`..${pathApi.sep}`) || pathApi.isAbsolute(relative)) return path;
    return relative ? `~${pathApi.sep}${relative}` : '~';
  };
  switch (name) {
    case 'read':
      return `[read: ${shorten(String(args.path || args.file_path || ''))}${formatReadLineRange(args.offset, args.limit)}]`;
    case 'write':
    case 'edit':
      return `[${name}: ${shorten(String(args.path || args.file_path || ''))}]`;
    case 'bash': {
      const command = String(args.command || '');
      return `[bash: ${normalize(command).slice(0, 50)}${command.length > 50 ? '...' : ''}]`;
    }
    case 'grep':
      return `[grep: /${String(args.pattern || '')}/ in ${shorten(String(args.path || '.'))}]`;
    case 'find':
      return `[find: ${String(args.pattern || '')} in ${shorten(String(args.path || '.'))}]`;
    case 'ls':
      return `[ls: ${shorten(String(args.path || '.'))}]`;
    default: {
      const text = JSON.stringify(args);
      return `[${name}: ${text.slice(0, 40)}${text.length > 40 ? '...' : ''}]`;
    }
  }
}

function formatReadLineRange(offset: unknown, limit: unknown): string {
  const parse = (value: unknown) => {
    const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
    return typeof number === 'number' && Number.isFinite(number) ? number : undefined;
  };
  if (offset == null && limit == null) return '';
  const start = offset == null ? 1 : parse(offset);
  if (start === undefined) return '';
  if (limit == null) return `:${start}`;
  const count = parse(limit);
  if (count === undefined) return '';
  const end = start + count - 1;
  return `:${start}${end ? `-${end}` : ''}`;
}
