import { describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { TraceStep } from './fixtures/frame-load-trace-driver';

const root = resolve(import.meta.dir, '../..');
const fixtures = join(import.meta.dir, 'fixtures');
const srcIndex = join(root, 'src/index.ts');
const driver = join(fixtures, 'frame-load-trace-driver.ts');

async function trace(command: (agentDir: string) => string[]): Promise<TraceStep[]> {
  const agentDir = mkdtempSync(join(tmpdir(), 'pi-qol-frame-trace-'));
  try {
    const proc = Bun.spawn(command(agentDir), {
      cwd: root,
      env: { ...process.env, PI_CODING_AGENT_DIR: agentDir },
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const [stdout, stderr, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
    if (code !== 0) throw new Error(`trace process exited ${code}\n${stderr}`);
    const line = stdout.split('\n').find(l => l.startsWith('TRACE:'));
    if (!line) throw new Error(`no trace output\n${stdout}\n${stderr}`);
    return JSON.parse(line.slice('TRACE:'.length));
  } finally {
    rmSync(agentDir, { recursive: true, force: true });
  }
}

const names = (step: TraceStep) => step.frames.map(file => file.split(/[\\/]/).pop());

function expectLazyTrace(steps: TraceStep[]) {
  const byStep = new Map(steps.map(s => [s.step, s]));
  const get = (name: string) => {
    const step = byStep.get(name);
    if (!step) throw new Error(`missing step ${name}`);
    return step;
  };
  for (const name of ['after import', 'after registration', 'footer disabled', 'no icon configured', 'kitty unsupported', 'too narrow']) {
    expect({ step: name, frames: names(get(name)) }).toEqual({ step: name, frames: [] });
  }
  for (const name of ['no icon configured', 'kitty unsupported', 'too narrow']) {
    expect({ step: name, icon: get(name).icon }).toEqual({ step: name, icon: false });
  }
  // Only the selected module is loaded on eligible display, and a same-name reset does not load or reload anything.
  expect(names(get('eligible display'))).toEqual(['ruby.ts']);
  expect(names(get('same-name session reset'))).toEqual(['ruby.ts']);
  // No icon escape before frames are ready, then a completion repaint draws it; a same-name reset draws it synchronously.
  expect(get('eligible display')).toMatchObject({ pendingIcon: false, repaint: true, icon: true });
  expect(get('same-name session reset').icon).toBe(true);
}

describe('animated icon frame-load traces', () => {
  test('Bun (module cache) loads only the selected icon module on eligible display', async () => {
    expectLazyTrace(await trace(dir => ['bun', join(fixtures, 'frame-load-trace-bun.ts'), srcIndex, dir]));
  }, 60_000);

  test('Node with Pi-style jiti (moduleCache: false) reads only the selected module once', async () => {
    expectLazyTrace(await trace(dir => ['node', join(fixtures, 'frame-load-trace-node.mjs'), driver, srcIndex, dir]));
  }, 60_000);
});
