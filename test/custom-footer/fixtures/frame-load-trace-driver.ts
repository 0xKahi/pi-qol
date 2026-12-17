/**
 * Runtime-agnostic trace scenario. Drives the extension through its public default export only.
 * `trace()` returns the animated-icon frame modules loaded so far (supplied by the Bun or jiti launcher).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const FRAME_FILE = /animated-icon[\\/]frames[\\/][^\\/]+\.ts$/;
type Handler = (event: unknown, context: unknown) => unknown;
export type TraceStep = { step: string; frames: string[]; icon?: boolean; pendingIcon?: boolean; repaint?: boolean };

const KITTY_ESCAPE = '\x1b_G';
const REPAINT_TIMEOUT_MS = 2000;
// Negative checks (nothing must load) cannot wait for a signal, so give any unexpected import a bounded window to land.
const SETTLE_MS = 50;

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export async function run(trace: () => string[], srcIndexUrl: string, agentDir: string): Promise<TraceStep[]> {
  const steps: TraceStep[] = [];
  const record = (step: string, extra: Partial<TraceStep> = {}) => steps.push({ step, frames: [...trace()], ...extra });
  const writeConfig = (customFooter: Record<string, unknown>) => {
    const dir = join(agentDir, 'extensions', 'pi-qol');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'config.json'), JSON.stringify({ custom_footer: customFooter }));
  };
  writeConfig({ enabled: false });

  const { getCapabilities, setCapabilities } = await import('@earendil-works/pi-tui');
  const extension = (await import(srcIndexUrl)).default as (pi: unknown) => void;
  record('after import');

  const handlers = new Map<string, Handler[]>();
  let complete: ((prefix: string) => unknown) | undefined;
  const pi = {
    on: (name: string, handler: Handler) => handlers.set(name, [...(handlers.get(name) ?? []), handler]),
    events: { on: () => () => {}, emit: () => {} },
    registerCommand: (name: string, command: { getArgumentCompletions?: (prefix: string) => unknown }) => {
      if (name === 'pi-qol-footer-icon') complete = command.getArgumentCompletions;
    },
    registerShortcut: () => {},
    registerFlag: () => {},
    registerTool: () => {},
    registerMessageRenderer: () => {},
    getThinkingLevel: () => 'off',
    getFlag: () => undefined,
  };
  extension(pi);
  record('after registration');

  let factory: ((tui: unknown, theme: unknown, data: unknown) => { render(width: number): string[]; dispose(): void }) | undefined;
  const ctx = {
    cwd: '/repo/demo',
    isProjectTrusted: () => false,
    hasUI: true,
    model: { id: 'model-id', provider: 'opencode-go', contextWindow: 128_000, reasoning: false },
    sessionManager: { getCwd: () => '/repo/demo', getSessionName: () => undefined, getEntries: () => [] },
    getContextUsage: () => undefined,
    ui: { setFooter: (value: typeof factory) => (factory = value), notify: () => {}, setStatus: () => {} },
  };
  const startSession = async () => {
    factory = undefined;
    for (const handler of handlers.get('session_start') ?? []) await handler({}, ctx);
  };
  let onRender: (() => void) | undefined;
  /** Arm before rendering: resolves true on the next requestRender, false after the bounded timeout. Always cleans up. */
  const armRepaint = () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const done = new Promise<boolean>(resolve => {
      onRender = () => resolve(true);
      timer = setTimeout(() => resolve(false), REPAINT_TIMEOUT_MS);
    }).finally(() => {
      clearTimeout(timer);
      onRender = undefined;
    });
    return done;
  };
  const mount = () => {
    if (!factory) throw new Error('Expected the custom footer factory');
    return factory(
      { requestRender: () => onRender?.(), terminal: { write: () => {} } },
      { fg: (_color: string, text: string) => text },
      {
        getGitBranch: () => null,
        getExtensionStatuses: () => new Map(),
        getAvailableProviderCount: () => 1,
        onBranchChange: () => () => {},
      },
    );
  };
  /** Renders once and reports whether the path line carries a Kitty icon escape, then lets stray imports settle. */
  const renderIneligible = async (footer: ReturnType<typeof mount>, width: number) => {
    const icon = footer.render(width)[0]?.includes(KITTY_ESCAPE) ?? false;
    await sleep(SETTLE_MS);
    return icon;
  };

  const capabilities = getCapabilities();
  setCapabilities({ ...capabilities, images: null });

  // Disabled footer with an icon configured.
  writeConfig({ enabled: false, display: { animatedIcon: 'ruby' } });
  await startSession();
  await sleep(SETTLE_MS);
  record('footer disabled');

  // Enabled footer, no icon configured, Kitty available.
  setCapabilities({ ...capabilities, images: 'kitty' });
  writeConfig({ enabled: true });
  await startSession();
  const footer = mount();
  if (!complete) throw new Error('Missing footer icon completion');
  await complete('');
  await complete('pmux');
  record('no icon configured', { icon: await renderIneligible(footer, 80) });

  // Icon configured but Kitty unsupported, then too narrow.
  writeConfig({ enabled: true, display: { animatedIcon: 'ruby' } });
  setCapabilities({ ...capabilities, images: null });
  await startSession();
  record('kitty unsupported', { icon: await renderIneligible(footer, 80) });

  setCapabilities({ ...capabilities, images: 'kitty' });
  await startSession();
  record('too narrow', { icon: await renderIneligible(footer, 3) });

  // Eligible display: no icon while pending, then a completion repaint draws it.
  const repaint = armRepaint();
  const pendingIcon = footer.render(80)[0]?.includes(KITTY_ESCAPE) ?? false;
  const repainted = await repaint;
  const icon = footer.render(80)[0]?.includes(KITTY_ESCAPE) ?? false;
  record('eligible display', { pendingIcon, repaint: repainted, icon });

  // Same-name session reset must not reimport and must show the cached icon on the first synchronous render.
  await startSession();
  const resetIcon = footer.render(80)[0]?.includes(KITTY_ESCAPE) ?? false;
  await sleep(SETTLE_MS);
  record('same-name session reset', { icon: resetIcon });
  footer.dispose();

  setCapabilities(capabilities);
  return steps;
}
