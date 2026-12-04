import type { ExtensionContext, SessionEntry } from '@earendil-works/pi-coding-agent';
import type { TUI } from '@earendil-works/pi-tui';

// Private Pi 1.7.0 layout protocol. Keep host shape assumptions in this adapter.
const LAYOUT_NODE = Symbol.for('@earendil-works/pi-tui/layout-node');
const MAX_DEPTH = 32;

interface LayoutComponent {
  [LAYOUT_NODE]?(): LayoutNode;
}

type LayoutNode =
  | { type: 'vstack' | 'hstack'; entries: { component: LayoutComponent }[] }
  | { type: 'scroll'; component: TranscriptComponent; state: ScrollState }
  | { type: 'leaf' };

interface ScrollState {
  primary: boolean;
  getContentWidth(width: number): number;
  scrollTo(offset: number, options: { disableFollow: boolean }): void;
}

export interface TranscriptJumpTarget {
  entryId: string;
  entry?: SessionEntry;
  /** Active, compaction-aware path in transcript order. Required for bash ordinals. */
  pathEntries?: readonly SessionEntry[];
}

type ReadonlySessionManager = ExtensionContext['sessionManager'];

export function readJumpTarget(
  sessionManager: Pick<ReadonlySessionManager, 'getEntry' | 'buildContextEntries'>,
  entryId: string,
): TranscriptJumpTarget {
  return { entryId, entry: sessionManager.getEntry(entryId), pathEntries: sessionManager.buildContextEntries() };
}

interface TranscriptComponent {
  messageId?: string;
  lastMessage?: unknown;
  toolName?: string;
  toolCallId?: string;
  command?: string;
  exitCode?: number | null;
  text?: string;
  children?: TranscriptComponent[];
  render(width: number): string[];
}

function findTranscript(component: LayoutComponent | undefined, depth: number): Extract<LayoutNode, { type: 'scroll' }> | undefined {
  if (depth === 0 || typeof component?.[LAYOUT_NODE] !== 'function') return undefined;
  const node = component[LAYOUT_NODE]();
  if (node?.type === 'scroll') {
    if (node.state?.primary === true && typeof node.state.scrollTo === 'function' && typeof node.state.getContentWidth === 'function') return node;
  } else if ((node?.type === 'vstack' || node?.type === 'hstack') && Array.isArray(node.entries)) {
    for (const entry of node.entries) {
      const transcript = findTranscript(entry?.component, depth - 1);
      if (transcript) return transcript;
    }
  }
  return undefined;
}

function* walkTranscript(component: TranscriptComponent, depth: number): Generator<TranscriptComponent> {
  if (depth === 0) return;
  yield component;
  if (Array.isArray(component.children)) {
    for (const child of component.children) yield* walkTranscript(child, depth - 1);
  }
}

function uniqueMatch(components: TranscriptComponent[], matches: (component: TranscriptComponent) => boolean): TranscriptComponent | undefined {
  const candidates = components.filter(matches);
  return candidates.length === 1 ? candidates[0] : undefined;
}

function findMessage(document: TranscriptComponent, { entryId, entry, pathEntries }: TranscriptJumpTarget): TranscriptComponent | undefined {
  // Text and ordinal fallbacks cannot by themselves tell an active entry from a compacted or off-branch one.
  if (pathEntries && !pathEntries.some(candidate => candidate.id === entryId)) return undefined;
  const components = [...walkTranscript(document, MAX_DEPTH)];
  const byId = components.find(component => component.messageId === entryId);
  if (byId) return byId;
  if (entry?.id !== entryId || entry.type !== 'message') return undefined;

  const { message } = entry;
  switch (message.role) {
    case 'assistant':
      return uniqueMatch(components, component => component.lastMessage === message);
    case 'toolResult':
      return uniqueMatch(components, component => typeof component.toolName === 'string' && component.toolCallId === message.toolCallId);
    case 'bashExecution': {
      if (!pathEntries) return undefined;
      const siblings = pathEntries.filter(
        candidate =>
          candidate.type === 'message' &&
          candidate.message.role === 'bashExecution' &&
          candidate.message.command === message.command &&
          candidate.message.exitCode === message.exitCode,
      );
      const index = siblings.findIndex(candidate => candidate.id === entryId);
      const rendered = components.filter(
        component => component.command === message.command && 'exitCode' in component && component.exitCode === message.exitCode,
      );
      return index >= 0 && siblings.length === rendered.length ? rendered[index] : undefined;
    }
    case 'user': {
      const text =
        typeof message.content === 'string'
          ? message.content
          : message.content
              .filter(block => block.type === 'text')
              .map(block => block.text)
              .join('');
      if (!text) return undefined;
      // UserMessageComponent is a container; its Markdown child (and plain Text) also has text.
      return uniqueMatch(components, component => component.messageId === undefined && Array.isArray(component.children) && component.text === text);
    }
    default:
      return undefined;
  }
}

function findOffset(component: TranscriptComponent, target: TranscriptComponent, width: number, depth: number): number | undefined {
  if (depth === 0) return undefined;
  if (component === target) return 0;
  const { children } = component;
  if (!Array.isArray(children)) return undefined;
  for (const [index, child] of children.entries()) {
    const offset = findOffset(child, target, width, depth - 1);
    if (offset === undefined) continue;
    // Containers add no gaps: explicit Spacer children contribute rows like any sibling.
    return children.slice(0, index).reduce((rows, sibling) => rows + sibling.render(width).length, offset);
  }
  return undefined;
}

function locateMessage(tui: TUI, target: TranscriptJumpTarget): { state: ScrollState; offset: number } | undefined {
  if (tui.mode !== 'fullscreen') return undefined;
  const transcript = findTranscript((tui as TUI & { layoutRoot?: LayoutComponent }).layoutRoot, MAX_DEPTH);
  if (!transcript) return undefined;
  const { state, component } = transcript;
  const width = state.getContentWidth(tui.terminal.columns);
  if (!Number.isFinite(width) || width < 1) return undefined;
  const message = findMessage(component, target);
  if (!message) return undefined;
  const offset = findOffset(component, message, width, MAX_DEPTH);
  return offset !== undefined && Number.isFinite(offset) ? { state, offset } : undefined;
}

export function canJump(tui: TUI, target: TranscriptJumpTarget): boolean {
  try {
    return locateMessage(tui, target) !== undefined;
  } catch {
    return false;
  }
}

export function scrollTo(tui: TUI, target: TranscriptJumpTarget): boolean {
  try {
    if (tui.mode !== 'fullscreen') return false;
    // Refresh the metrics that ScrollView.scrollTo clamps against after the menu closes.
    tui.renderNow?.();
    const message = locateMessage(tui, target);
    if (!message) return false;
    message.state.scrollTo(message.offset, { disableFollow: true });
    tui.requestRender();
    return true;
  } catch {
    return false;
  }
}
