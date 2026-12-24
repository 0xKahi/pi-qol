import { expect, mock, test } from 'bun:test';
import type { ExtensionAPI, ExtensionCommandContext, ExtensionContext, SessionEntry } from '@earendil-works/pi-coding-agent';
import type { TUI } from '@earendil-works/pi-tui';
import type { ActionMenuOptions } from '../../src/extensions/better-session-tree/action-menu';
import { type BetterSessionTreeDeps, runBetterSessionTree } from '../../src/extensions/better-session-tree/select-flow';
import type { TranscriptJumpTarget } from '../../src/extensions/better-session-tree/transcript-jump';
import type { OpenTreeDialogOptions, TreeSnapshot } from '../../src/extensions/better-session-tree/tree-dialog';

const summaries = ['No summary', 'Summarize', 'Summarize with custom prompt'];
const jumpOption = 'Jump to message';

function fixture({
  currentLeaf = false,
  skipPrompt = false,
  eligible = false,
  scrollSuccess = true,
  idle = true,
  choices = [],
  prompts = [],
  navigationError,
}: {
  currentLeaf?: boolean;
  skipPrompt?: boolean;
  eligible?: boolean;
  scrollSuccess?: boolean;
  idle?: boolean;
  choices?: (string | undefined)[];
  prompts?: (string | undefined)[];
  navigationError?: Error;
} = {}) {
  const entryId = 'picked';
  const entry: SessionEntry = {
    type: 'message',
    id: entryId,
    parentId: null,
    timestamp: '',
    message: { role: 'user', content: 'look here', timestamp: 0 },
  };
  const pathEntries = [entry];
  const target = { entryId, entry, pathEntries };
  const snapshot: TreeSnapshot = { selectedId: 'previous', filter: 'labeled-only', query: 'look here', folded: new Set(['branch']) };
  const tui = {} as TUI;
  const calls: string[] = [];
  const selectAction = mock(async (_ctx: ExtensionContext, _options: ActionMenuOptions) => choices.shift());
  const editor = mock(async (_title: string) => prompts.shift());
  const notify = mock<ExtensionCommandContext['ui']['notify']>(() => {});
  const navigateTree = mock<ExtensionCommandContext['navigateTree']>(async () => {
    calls.push('navigate');
    if (navigationError) throw navigationError;
    return { cancelled: false };
  });
  const ctx = {
    cwd: '/workspace',
    ui: { editor, notify },
    sessionManager: {
      getLeafId: () => (currentLeaf ? entryId : 'leaf'),
      getEntry: (id: string) => (id === entryId ? entry : undefined),
      buildContextEntries: () => pathEntries,
    },
    isIdle: () => idle,
    abort: () => calls.push('abort'),
    waitForIdle: async () => {
      await Promise.resolve();
      calls.push('idle');
    },
    navigateTree,
  } as unknown as ExtensionCommandContext;
  const openTree = mock<NonNullable<BetterSessionTreeDeps['openTree']>>(
    async (_pi: ExtensionAPI, _ctx: ExtensionContext, options: OpenTreeDialogOptions) => (options.snapshot ? undefined : { entryId, snapshot, tui }),
  );
  const canJump = mock((_tui: TUI, _target: TranscriptJumpTarget) => eligible);
  const scrollTo = mock((_tui: TUI, _target: TranscriptJumpTarget) => scrollSuccess);
  const readSettings = mock((_cwd: string) => ({ skipPrompt, initialFilter: 'user-only' as const }));
  const pi = {} as ExtensionAPI;
  const run = () =>
    runBetterSessionTree({ pi, ctx, layout: 'overlay', maxHeight: 0.6, openTree, selectAction, jump: { canJump, scrollTo }, readSettings });
  return {
    run,
    pi,
    ctx,
    selectAction,
    editor,
    notify,
    navigateTree,
    snapshot,
    tui,
    entryId,
    target,
    openTree,
    canJump,
    scrollTo,
    readSettings,
    calls,
  };
}

test.each([
  { name: 'another entry without jump', options: summaries, title: 'Summarize branch?' },
  { name: 'another entry with jump', eligible: true, options: [...summaries, jumpOption], title: 'Summarize branch?' },
  { name: 'current leaf with jump', currentLeaf: true, eligible: true, options: [jumpOption], title: 'Select action' },
  {
    name: 'current leaf with skip prompt and jump',
    currentLeaf: true,
    skipPrompt: true,
    eligible: true,
    options: [jumpOption],
    title: 'Select action',
  },
  { name: 'skip prompt with jump', skipPrompt: true, eligible: true, options: ['Navigate here', jumpOption], title: 'Select action' },
])('offers the expected menu for $name', async ({ options, title, ...settings }) => {
  const f = fixture(settings);
  await f.run();
  expect(f.canJump).toHaveBeenCalledWith(f.tui, f.target);
  expect(f.selectAction).toHaveBeenCalledTimes(1);
  expect(f.selectAction).toHaveBeenCalledWith(f.ctx, { layout: 'overlay', title, entryId: f.entryId, options });
  expect(f.navigateTree).not.toHaveBeenCalled();
  expect(f.scrollTo).not.toHaveBeenCalled();
});

test('notifies when already at the current leaf without a jump target', async () => {
  const f = fixture({ currentLeaf: true });
  await f.run();
  expect(f.notify).toHaveBeenCalledWith('Already at this point', 'info');
  expect(f.selectAction).not.toHaveBeenCalled();
  expect(f.navigateTree).not.toHaveBeenCalled();
});

test('skip prompt immediately navigates without a summary when jump is unavailable', async () => {
  const f = fixture({ skipPrompt: true });
  await f.run();
  expect(f.selectAction).not.toHaveBeenCalled();
  expect(f.navigateTree).toHaveBeenCalledWith(f.entryId, { summarize: false, customInstructions: undefined });
  expect(f.calls).toEqual(['navigate']);
});

test('Navigate here from the menu navigates without summarizing or jumping', async () => {
  const f = fixture({ skipPrompt: true, eligible: true, choices: ['Navigate here'] });
  await f.run();
  expect(f.navigateTree).toHaveBeenCalledWith(f.entryId, { summarize: false, customInstructions: undefined });
  expect(f.scrollTo).not.toHaveBeenCalled();
});

test('uses the configured initial filter and reopens the tree from its snapshot on menu Esc', async () => {
  const f = fixture();
  await f.run();
  expect(f.readSettings.mock.calls).toEqual([['/workspace'], ['/workspace']]);
  expect(f.openTree.mock.calls).toEqual([
    [f.pi, f.ctx, { layout: 'overlay', maxHeight: 0.6, initialFilter: 'user-only' }],
    [f.pi, f.ctx, { layout: 'overlay', maxHeight: 0.6, initialFilter: 'user-only', snapshot: f.snapshot }],
  ]);
  expect(f.openTree.mock.calls[1]?.[2].snapshot).toBe(f.snapshot);
  expect(f.selectAction).toHaveBeenCalledTimes(1);
});

test('cancelling custom instructions returns to the menu without reopening the tree', async () => {
  const f = fixture({ choices: ['Summarize with custom prompt', 'No summary'] });
  await f.run();
  expect(f.editor).toHaveBeenCalledWith('Custom summarization instructions');
  const menu: ActionMenuOptions = { layout: 'overlay', title: 'Summarize branch?', entryId: f.entryId, options: summaries };
  expect(f.selectAction.mock.calls).toEqual([
    [f.ctx, menu],
    [f.ctx, menu],
  ]);
  expect(f.openTree).toHaveBeenCalledTimes(1);
  expect(f.navigateTree).toHaveBeenCalledWith(f.entryId, { summarize: false, customInstructions: undefined });
});

test.each([
  { choice: 'No summary', summarize: false, instructions: undefined },
  { choice: 'Summarize', summarize: true, instructions: undefined },
  { choice: 'Summarize with custom prompt', summarize: true, instructions: 'Keep outcomes only' },
])('aborts and waits before navigating with $choice', async ({ choice, summarize, instructions }) => {
  const f = fixture({ choices: [choice], prompts: [instructions], idle: false });
  await f.run();
  expect(f.calls).toEqual(['abort', 'idle', 'navigate']);
  expect(f.navigateTree).toHaveBeenCalledWith(f.entryId, { summarize, customInstructions: instructions });
});

test('reports a navigation error', async () => {
  const f = fixture({ choices: ['No summary'], navigationError: new Error('Navigation failed') });
  await f.run();
  expect(f.notify).toHaveBeenCalledWith('Navigation failed', 'error');
});

test.each([true, false])('reopens the tree after jumping without navigating (scroll success: %s)', async scrollSuccess => {
  const f = fixture({ choices: [jumpOption], eligible: true, scrollSuccess, idle: false });
  await f.run();
  expect(f.scrollTo).toHaveBeenCalledWith(f.tui, f.target);
  expect(f.calls).toEqual([]);
  expect(f.openTree).toHaveBeenCalledTimes(2);
  expect(f.openTree).toHaveBeenLastCalledWith(f.pi, f.ctx, {
    layout: 'overlay',
    maxHeight: 0.6,
    initialFilter: 'user-only',
    snapshot: scrollSuccess ? { ...f.snapshot, selectedId: f.entryId } : f.snapshot,
  });
  expect(f.openTree.mock.calls[1]?.[2].snapshot?.folded).toBe(f.snapshot.folded);
  if (scrollSuccess) expect(f.notify).not.toHaveBeenCalled();
  else expect(f.notify).toHaveBeenCalledWith('Could not locate the message in the transcript', 'warning');
});
