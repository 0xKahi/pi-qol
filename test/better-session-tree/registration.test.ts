import { expect, mock, test } from 'bun:test';
import {
  type ExtensionAPI,
  type ExtensionCommandContext,
  type ExtensionContext,
  SessionManager,
  type SessionStartEvent,
  type Theme,
} from '@earendil-works/pi-coding-agent';
import type { TUI } from '@earendil-works/pi-tui';
import type { ConfigLoader } from '../../src/config-loader';
import { registerBetterSessionTree } from '../../src/extensions/better-session-tree';
import type { ModalLayout } from '../../src/libs/modal';
import { fakeTui, realKeybindings, theme } from '../model-select/support';

const COMMAND = 'better-session-tree';
const VIM_EVENT = 'pi.vimKeys.event:pi-qol.better_session_tree';

function harness(enabled = true, layout: ModalLayout = 'inline', maxHeight = 0.4) {
  const sessionStarts: ((event: SessionStartEvent, ctx: ExtensionContext) => void)[] = [];
  const commands = new Map<string, Parameters<ExtensionAPI['registerCommand']>[1]>();
  const events = new Map<string, () => void>();
  const registerCommand = mock((name: string, command: Parameters<ExtensionAPI['registerCommand']>[1]) => commands.set(name, command));
  const registerEvent = mock((name: string, listener: () => void) => events.set(name, listener));
  const getCommands = mock(() => [...commands.keys()].map(name => ({ name })));
  const sendUserMessage = mock<ExtensionAPI['sendUserMessage']>(() => {});
  const pi = {
    on: (_name: 'session_start', handler: (typeof sessionStarts)[number]) => sessionStarts.push(handler),
    registerCommand,
    events: { on: registerEvent },
    getCommands,
    sendUserMessage,
  } as unknown as ExtensionAPI;
  const config = {
    isEnabled: (key: string) => key === 'better_session_tree' && enabled,
    getBetterSessionTreeConfig: () => ({ enabled, layout, maxHeight }),
  } as unknown as ConfigLoader;
  registerBetterSessionTree(pi, config);
  return {
    commands,
    registerCommand,
    registerEvent,
    getCommands,
    sendUserMessage,
    setEnabled: (value: boolean) => {
      enabled = value;
    },
    start: (ctx: ExtensionContext) => {
      for (const handler of sessionStarts) handler({ type: 'session_start', reason: 'startup' }, ctx);
    },
    emitVim: () => events.get(VIM_EVENT)?.(),
    command: (args: string, ctx: ExtensionCommandContext) => {
      const command = commands.get(COMMAND);
      if (!command) throw new Error(`Missing command ${COMMAND}`);
      return command.handler(args, ctx);
    },
  };
}

interface ContextOptions {
  mode?: ExtensionContext['mode'];
  hasUI?: boolean;
  hasCustom?: boolean;
  empty?: boolean;
}

function context({ mode = 'tui', hasUI = true, hasCustom = true, empty = false }: ContextOptions = {}) {
  const notify = mock<ExtensionContext['ui']['notify']>(() => {});
  const custom = mock(async (..._args: Parameters<ExtensionContext['ui']['custom']>) => undefined);
  const ctx = {
    mode,
    hasUI,
    cwd: process.cwd(),
    ui: { notify, custom: hasCustom ? custom : undefined },
    sessionManager: { getTree: () => (empty ? [] : [{ entry: { id: 'root' }, children: [] }]) },
  } as unknown as ExtensionCommandContext;
  return { ctx, notify, custom };
}

test('registers the command and Vim event only once, after an enabled session starts', () => {
  const app = harness(false);
  const { ctx } = context();
  app.start(ctx);
  app.emitVim();
  expect(app.registerCommand).not.toHaveBeenCalled();
  expect(app.registerEvent).not.toHaveBeenCalled();
  expect(app.sendUserMessage).not.toHaveBeenCalled();

  app.setEnabled(true);
  app.start(ctx);
  app.start(ctx);
  expect(app.registerCommand).toHaveBeenCalledTimes(1);
  expect(app.registerCommand).toHaveBeenCalledWith(COMMAND, expect.objectContaining({ handler: expect.any(Function) }));
  expect(app.registerEvent).toHaveBeenCalledTimes(1);
  expect(app.registerEvent).toHaveBeenCalledWith(VIM_EVENT, expect.any(Function));
});

const commandGuards: (ContextOptions & { name: string; args?: string; disabled?: boolean; message: string; tone: string })[] = [
  { name: 'non-whitespace arguments', args: '  extra ', message: '/better-session-tree accepts no arguments.', tone: 'error' },
  { name: 'disabled after activation', disabled: true, message: '(pi-qol) better_session_tree is disabled', tone: 'warning' },
  { name: 'RPC mode with UI', mode: 'rpc', message: '/better-session-tree requires TUI mode.', tone: 'warning' },
  { name: 'TUI mode without UI', hasUI: false, message: '/better-session-tree requires TUI mode.', tone: 'warning' },
  { name: 'TUI mode without custom components', hasCustom: false, message: '/better-session-tree requires TUI mode.', tone: 'warning' },
  { name: 'empty session', empty: true, message: 'No entries in session', tone: 'info' },
];

test.each(commandGuards)('command rejects $name', async guard => {
  const app = harness();
  const { ctx, notify, custom } = context(guard);
  app.start(ctx);
  if (guard.disabled) app.setEnabled(false);
  await app.command(guard.args ?? '', ctx);
  expect(notify).toHaveBeenCalledWith(guard.message, guard.tone);
  expect(custom).not.toHaveBeenCalled();
});

test.each([
  ['inline', undefined],
  ['overlay', { overlay: true, overlayOptions: { anchor: 'center', width: '85%', margin: 1 } }],
] as const)('opens the configured %s layout with whitespace-only arguments', async (layout, options) => {
  const app = harness(true, layout);
  const { ctx, custom, notify } = context();
  app.start(ctx);
  await app.command(' \t ', ctx);
  expect(custom).toHaveBeenCalledTimes(1);
  expect(custom).toHaveBeenCalledWith(expect.any(Function), options);
  expect(notify).not.toHaveBeenCalled();
});

test('applies the configured maxHeight to the mounted tree', async () => {
  const app = harness(true, 'inline', 0.2);
  const { ctx, custom } = context();
  const sessionManager = SessionManager.inMemory(process.cwd());
  for (let i = 0; i < 40; i++) sessionManager.appendMessage({ role: 'user', content: `message ${i}`, timestamp: 0 });
  Object.assign(ctx, { sessionManager });
  app.start(ctx);
  await app.command('', ctx);
  const factory = custom.mock.calls[0]?.[0];
  const tui = Object.assign(fakeTui(), { terminal: { rows: 50, columns: 80, write() {} } }) as unknown as TUI;
  const dialog = await factory?.(tui, { ...theme, italic: (text: string) => text } as Theme, realKeybindings(), () => {});
  expect(dialog?.render(80)).toHaveLength(10);
  dialog?.dispose?.();
});

test('Vim dispatches the command before it has been invoked manually', () => {
  const app = harness();
  const { ctx, custom } = context();
  app.start(ctx);
  app.emitVim();
  expect(app.sendUserMessage).toHaveBeenCalledTimes(1);
  expect(app.sendUserMessage).toHaveBeenCalledWith('/better-session-tree', { expandPromptTemplates: true });
  expect(custom).not.toHaveBeenCalled();
});

test('Vim does nothing before a session starts', () => {
  const app = harness();
  app.emitVim();
  expect(app.registerEvent).not.toHaveBeenCalled();
  expect(app.sendUserMessage).not.toHaveBeenCalled();
});

test('Vim does nothing if disabled after activation', () => {
  const app = harness();
  app.start(context().ctx);
  app.setEnabled(false);
  app.emitVim();
  expect(app.getCommands).not.toHaveBeenCalled();
  expect(app.sendUserMessage).not.toHaveBeenCalled();
});

test('Vim checks the latest session context and does nothing in RPC mode', () => {
  const app = harness();
  app.start(context().ctx);
  app.start(context({ mode: 'rpc' }).ctx);
  app.emitVim();
  expect(app.getCommands).not.toHaveBeenCalled();
  expect(app.sendUserMessage).not.toHaveBeenCalled();
});

test('Vim uses the most recent command context rather than the session-start context', async () => {
  const app = harness();
  app.start(context().ctx);
  await app.command('', context({ mode: 'rpc' }).ctx);
  app.emitVim();
  expect(app.sendUserMessage).not.toHaveBeenCalled();
});

test('Vim does not send a user message when the command is missing', () => {
  const app = harness();
  app.start(context().ctx);
  app.commands.delete(COMMAND);
  app.emitVim();
  expect(app.getCommands).toHaveBeenCalledTimes(1);
  expect(app.sendUserMessage).not.toHaveBeenCalled();
});
