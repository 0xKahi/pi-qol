import { describe, expect, test } from 'bun:test';
import type { KeybindingsManager, Theme } from '@earendil-works/pi-coding-agent';
import {
  ModalDialog,
  type ModalFilterControl,
  type ModalLayer,
  type ModalTab,
  type ModalTabContext,
  type NavigationAction,
} from '../../src/libs/modal';

const theme = { fg: (_c: string, t: string) => t, bold: (t: string) => t } as Theme;
const keybindings = {
  matches: (data: string, action: string) =>
    ({ tab: 'tui.input.tab', up: 'tui.select.up', down: 'tui.select.down', enter: 'tui.select.confirm', '\x1b': 'tui.select.cancel' })[data] ===
    action,
} as unknown as KeybindingsManager;

// Minimal scheme-compatible keys: 'up'/'down'/'enter' via keybindings stub; '\x1b' is Esc.
interface Stub extends ModalFilterControl {
  seen: string[];
  escapes: number;
  disposed: number;
  invalidated: number;
  consume: Set<string>;
  consumeEscape: boolean;
  fallback: Record<string, NavigationAction>;
  hintList: Array<readonly [string, string]> | undefined;
}

function stubControl(): Stub {
  const c: Stub = {
    focused: false,
    seen: [],
    escapes: 0,
    disposed: 0,
    invalidated: 0,
    consume: new Set(),
    consumeEscape: false,
    fallback: {},
    hintList: undefined,
    handleInput(data) {
      c.seen.push(data);
      return c.consume.has(data);
    },
    handleEscape() {
      c.escapes++;
      return c.consumeEscape;
    },
    getValue: () => 'init',
    render: () => ['<control>'],
    invalidate() {
      c.invalidated++;
    },
    dispose() {
      c.disposed++;
    },
    hints: () => c.hintList ?? [],
    fallbackAction: data => c.fallback[data],
  };
  return c;
}

function tab(label = 'T') {
  const nav: NavigationAction[] = [];
  const queries: string[] = [];
  const raw: string[] = [];
  let ctx: ModalTabContext | undefined;
  const t: ModalTab = {
    label,
    render: () => ['content'],
    handleInput: d => {
      raw.push(d);
    },
    handleNavigation: a => {
      nav.push(a);
    },
    applyFilter: q => {
      queries.push(q);
    },
    hints: () => [['Enter', 'Select']],
    attach: c => {
      ctx = c;
    },
  };
  return { t, nav, queries, raw, ctx: () => ctx };
}

function make(control: ModalFilterControl | undefined, tabs: ModalTab[], onComplete: (r: string | null) => void = () => undefined) {
  const tui = { terminal: { rows: 24 }, requestRender: () => undefined };
  return new ModalDialog<string | null>(tui as never, theme, keybindings, {
    tabs,
    filter: { control },
    cancelValue: null,
    onComplete,
  });
}

describe('ModalDialog filter control', () => {
  test('seeds tabs, renders, forwards focus/invalidate/dispose once', () => {
    const c = stubControl();
    const a = tab();
    const d = make(c, [a.t]);
    expect(a.queries).toEqual(['init']);
    expect(d.render(40).some(l => l.includes('<control>'))).toBe(true);
    d.focused = true;
    expect(c.focused).toBe(true);
    d.invalidate();
    expect(c.invalidated).toBe(1);
    d.dispose();
    d.dispose();
    expect(c.disposed).toBe(1);
  });

  test('consumed keys stop; unconsumed keys reach the scheme then fallback then are ignored', () => {
    const c = stubControl();
    const a = tab();
    const closed: Array<string | null> = [];
    const d = make(c, [a.t], r => closed.push(r));
    c.consume.add('x');
    d.handleInput('x');
    expect(a.nav).toEqual([]);
    d.handleInput('down');
    expect(a.nav).toEqual(['step-forward']);
    c.fallback.j = 'step-forward';
    d.handleInput('j');
    expect(a.nav).toEqual(['step-forward', 'step-forward']);
    d.handleInput('z');
    expect(a.raw).toEqual([]);
    expect(c.seen).toEqual(['x', 'down', 'j', 'z']);
    expect(closed).toEqual([]);
  });

  test('Esc goes to handleEscape first; unconsumed Esc dismisses', () => {
    const c = stubControl();
    const closed: Array<string | null> = [];
    const d = make(c, [tab().t], r => closed.push(r));
    c.consumeEscape = true;
    d.handleInput('\x1b');
    expect(closed).toEqual([]);
    c.consumeEscape = false;
    d.handleInput('\x1b');
    expect(c.escapes).toBe(2);
    expect(c.seen).toEqual([]);
    expect(closed).toEqual([null]);
  });

  test('Tab is reserved before the control; captured input precedes both', () => {
    const c = stubControl();
    const d = make(c, [tab('A').t, tab('B').t]);
    c.consume.add('tab');
    d.handleInput('tab');
    expect(d.activeIndex).toBe(1);
    expect(c.seen).toEqual([]);

    const cap = tab('C');
    cap.t.capturesInput = () => true;
    const d2 = make(c, [cap.t]);
    d2.handleInput('q');
    expect(cap.raw).toEqual(['q']);
    expect(c.seen).toEqual([]);
  });

  test('open layer keeps its own path and bypasses the control', () => {
    const c = stubControl();
    const a = tab();
    const d = make(c, [a.t]);
    const layerRaw: string[] = [];
    const layer: ModalLayer = {
      render: () => ['layer'],
      handleInput: x => {
        layerRaw.push(x);
      },
      handleNavigation: () => undefined,
      hints: () => [],
    };
    a.ctx()?.pushLayer(layer);
    c.fallback.j = 'step-forward';
    d.handleInput('j');
    d.handleInput('\x1b'); // scheme dismiss pops the layer
    expect(layerRaw).toEqual(['j']);
    expect(c.seen).toEqual([]);
    expect(c.escapes).toBe(0);
    expect(a.nav).toEqual([]);
  });

  test('setQuery and confirmActive drive tabs; control hints replace Esc hint', () => {
    const c = stubControl();
    const a = tab();
    const d = make(c, [a.t]);
    d.setQuery('abc');
    d.confirmActive();
    expect(a.queries).toEqual(['init', 'abc']);
    expect(a.nav).toEqual(['confirm']);
    c.hintList = [['Esc', 'Normal']];
    const footer = d.render(100).at(-2) ?? '';
    expect(footer).toContain('Esc Normal');
    expect(footer).not.toContain('Esc Close');
    c.hintList = [['i', 'Edit']];
    expect(d.render(100).at(-2)).toContain('i Edit · Esc Close');
  });

  test('plain filter path is unchanged without a control', () => {
    const a = tab();
    const d = make(undefined, [a.t]);
    d.handleInput('x');
    expect(a.queries.at(-1)).toBe('x');
    expect(d.render(40).length).toBeGreaterThan(3);
  });
});
