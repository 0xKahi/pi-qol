/**
 * Modal dialog shell. Owns everything about being a modal — framing, tab
 * strip, tab cycling, per-tab input layers, optional shared filter input,
 * notices, focus plumbing, and the help footer — so tab strategies only
 * implement content. See `types.ts` for the tab/layer/scheme contracts.
 *
 * Input routing order:
 *   0. A capturing content target receives raw input directly.
 *   1. Tab/Shift+Tab cycles tabs (wrapping, scheme reset).
 *   2. The navigation scheme maps a key to a semantic action; `dismiss` pops
 *      the active tab's top layer, or completes the dialog with the cancel
 *      value when no layer is open. Other actions go to the top layer, or the
 *      active tab when no layer is open.
 *   3. Unhandled raw keys go to the top layer, else the filter input, else
 *      the active tab.
 *
 * With `filter.control` and no open layer, step 2 changes: after tab cycling
 * the control sees Esc (`handleEscape`) and other keys (`handleInput`) first;
 * only unconsumed keys reach the scheme, then `control.fallbackAction`.
 * Open layers keep the path above; the control is not consulted.
 */
import type { KeybindingsManager, Theme } from '@earendil-works/pi-coding-agent';
import {
  type Component,
  type Focusable,
  Input,
  Key,
  matchesKey,
  type TUI,
  type TuiMouseEvent,
  type TuiMouseEventResult,
} from '@earendil-works/pi-tui';
import { PiKeybindingsScheme } from './navigation/pi-scheme';
import { renderTabStrip } from './tab-strip';
import { fitToTerminalHeight, hintRow, normalizeTerminalRows, padLine, singleLine } from './text';
import type { Hint, ModalFilterControl, ModalLayer, ModalNoticeTone, ModalTab, NavigationScheme } from './types';

/** Framing style: inline rules, or a rounded border for host-centered overlays. */
export type ModalFrame = 'inline' | 'bordered' | 'none';

/** Height policy: natural content height, or bounded to half the terminal. */
export type ModalHeight = 'auto' | 'half';

export interface ModalDialogFilterOptions {
  /** Query seeded into the filter input and applied to tabs on open. */
  initialQuery?: string;
  /**
   * Replaces the built-in input. The dialog forwards focus, render,
   * invalidate and dispose; `initialQuery` is ignored (the control's value
   * seeds tabs).
   */
  control?: ModalFilterControl;
}

export interface ModalDialogOptions<TResult> {
  tabs: ModalTab[];
  initialTabIndex?: number;
  /** Navigation scheme; defaults to the host keybindings scheme. */
  navigation?: NavigationScheme;
  frame?: ModalFrame;
  /** Additional footer hints, inserted before Esc. */
  extraHints?: Hint[] | (() => Hint[]);
  height?: ModalHeight;
  /** Optional title line rendered above the tab strip. */
  title?: string | (() => string);
  /** Warning-styled notice lines rendered below the tab strip. */
  notices?: readonly string[] | (() => readonly string[]);
  /** Cap on rendered notice lines; overflow is summarized. Defaults to unlimited. */
  maxNoticeLines?: number;
  /** Optional shared text filter between the tab strip and content. */
  filter?: ModalDialogFilterOptions;
  /** Value passed to `onComplete` when the dialog is dismissed. */
  cancelValue: TResult;
  onComplete: (result: TResult) => void;
}

export class ModalDialog<TResult> implements Component, Focusable {
  private readonly scheme: NavigationScheme;
  private readonly frame: ModalFrame;
  private readonly height: ModalHeight;
  private readonly filterInput: Input | undefined;
  private readonly control: ModalFilterControl | undefined;
  private disposed = false;
  private readonly layerStacks = new Map<ModalTab, ModalLayer[]>();
  private activeTabIndex: number;
  private _focused = false;
  private notice: { text: string; tone: ModalNoticeTone } | undefined;
  private noticeGeneration = 0;
  private noticeTimer: ReturnType<typeof setTimeout> | undefined;
  private extraHints: Hint[] | (() => Hint[]);

  public constructor(
    private readonly tui: TUI,
    private readonly theme: Theme,
    private readonly keybindings: KeybindingsManager,
    private readonly options: ModalDialogOptions<TResult>,
  ) {
    if (options.tabs.length === 0) throw new Error('ModalDialog requires at least one tab');
    this.scheme = options.navigation ?? new PiKeybindingsScheme(keybindings);
    this.frame = options.frame ?? 'inline';
    this.height = options.height ?? 'auto';
    this.extraHints = options.extraHints ?? [];
    this.activeTabIndex = Math.min(Math.max(0, options.initialTabIndex ?? 0), options.tabs.length - 1);

    for (const tab of options.tabs) {
      tab.attach?.({
        pushLayer: layer => this.pushLayer(tab, layer),
      });
    }

    this.control = options.filter?.control;
    if (this.control !== undefined) {
      this.control.focused = this._focused;
      this.applyQuery(this.control.getValue());
    } else if (options.filter !== undefined) {
      this.filterInput = new Input();
      this.filterInput.setValue(options.filter.initialQuery ?? '');
      this.filterInput.focused = this._focused;
      this.applyQuery(this.filterInput.getValue());
    }
  }

  public get focused(): boolean {
    return this._focused;
  }

  public set focused(value: boolean) {
    this._focused = value;
    if (this.filterInput) this.filterInput.focused = value;
    if (this.control) this.control.focused = value;
  }

  public get activeTab(): ModalTab {
    const tab = this.options.tabs[this.activeTabIndex];
    if (tab === undefined) throw new Error('ModalDialog requires at least one tab');
    return tab;
  }

  public get activeIndex(): number {
    return this.activeTabIndex;
  }

  public invalidate(): void {
    this.filterInput?.invalidate();
    this.control?.invalidate();
    for (const tab of this.options.tabs) tab.invalidate?.();
    for (const stack of this.layerStacks.values()) {
      for (const layer of stack) layer.invalidate?.();
    }
  }

  /** Complete the dialog with an explicit result (for example a selection). */
  public complete(result: TResult): void {
    this.options.onComplete(result);
  }

  /** Apply a filter query to every tab (for example from a filter control's onChange). */
  public setQuery(query: string): void {
    this.applyQuery(query);
    this.tui.requestRender();
  }

  /** Confirm the active target's selection (for example from a filter control's onSubmit). */
  public confirmActive(): void {
    this.content().handleNavigation('confirm');
    this.tui.requestRender();
  }

  /** Release the filter control and pending notice timer; safe to call repeatedly. */
  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    clearTimeout(this.noticeTimer);
    this.noticeTimer = undefined;
    this.noticeGeneration++;
    this.control?.dispose();
  }

  public setExtraHints(hints: Hint[]): void {
    this.extraHints = hints;
  }

  public resetNavigation(): void {
    this.scheme.reset();
  }

  /** Replace the footer hints temporarily without changing the dialog height. */
  public showNotice(text: string, tone: ModalNoticeTone, ttlMs: number): void {
    const generation = ++this.noticeGeneration;
    clearTimeout(this.noticeTimer);
    this.notice = { text, tone };
    this.noticeTimer = setTimeout(() => {
      if (generation !== this.noticeGeneration) return;
      this.notice = undefined;
      this.noticeTimer = undefined;
      this.tui.requestRender();
    }, ttlMs);
    this.noticeTimer.unref?.();
    this.tui.requestRender();
  }

  public handleMouse(event: TuiMouseEvent): TuiMouseEventResult | undefined {
    return this.content().handleMouse?.(event);
  }

  public handleInput(data: string): void {
    const target = this.content();
    if (target.capturesInput?.()) {
      this.scheme.reset();
      target.handleInput(data);
      this.tui.requestRender();
      return;
    }
    if (this.options.tabs.length > 1) {
      if (matchesKey(data, Key.shift('tab'))) {
        this.switchTab(-1);
        return;
      }
      if (this.keybindings.matches(data, 'tui.input.tab') || matchesKey(data, Key.tab)) {
        this.switchTab(1);
        return;
      }
    }

    const control = this.control;
    if (control !== undefined && this.topLayer() === undefined) {
      const used = matchesKey(data, Key.escape) ? control.handleEscape() : control.handleInput(data);
      if (used) {
        this.scheme.reset();
        this.tui.requestRender();
        return;
      }
    }

    const navigation = this.scheme.consume(data);
    if (navigation.action === 'dismiss') {
      this.dismiss();
    } else if (navigation.action !== undefined) {
      this.content().handleNavigation(navigation.action);
    } else if (!navigation.handled) {
      const fallback = control !== undefined && this.topLayer() === undefined ? control.fallbackAction?.(data) : undefined;
      if (fallback !== undefined) {
        if (fallback === 'dismiss') this.dismiss();
        else this.content().handleNavigation(fallback);
        this.tui.requestRender();
        return;
      }
      const layer = this.topLayer();
      if (layer !== undefined) {
        layer.handleInput(data);
      } else if (control !== undefined) {
        // Unconsumed by the control, scheme, and fallback: ignored.
      } else if (this.filterInput !== undefined) {
        this.filterInput.handleInput(data);
        this.applyQuery(this.filterInput.getValue());
      } else {
        this.activeTab.handleInput(data);
      }
    }
    this.tui.requestRender();
  }

  public render(width: number): string[] {
    const safeWidth = Math.max(3, width);
    if (this.frame === 'bordered') {
      const inner = safeWidth - 2;
      const lines = this.buildContentLines(inner, this.contentHeight());
      const borderColor = (str: string) => this.theme.fg('border', str);
      const horizontal = '─'.repeat(inner);
      const side = borderColor('│');
      return [borderColor(`╭${horizontal}╮`), ...lines.map(line => `${side}${padLine(line, inner)}${side}`), borderColor(`╰${horizontal}╯`)];
    }

    const rule = this.theme.fg('border', '─'.repeat(safeWidth));
    const lines = [rule, ...this.buildContentLines(safeWidth, this.contentHeight()), rule];
    const budget = this.heightBudget();
    const fitted = budget === undefined ? lines : fitToTerminalHeight(lines, budget, rule);
    return this.frame === 'none' ? fitted.slice(1, -1) : fitted;
  }

  // === Input routing internals ===

  private switchTab(direction: -1 | 1): void {
    const count = this.options.tabs.length;
    this.activeTabIndex = (((this.activeTabIndex + direction) % count) + count) % count;
    this.scheme.reset();
    this.tui.requestRender();
  }

  private dismiss(): void {
    const stack = this.layerStacks.get(this.activeTab);
    if (stack !== undefined && stack.length > 0) {
      stack.pop();
      this.scheme.reset();
      return;
    }
    this.options.onComplete(this.options.cancelValue);
  }

  private pushLayer(tab: ModalTab, layer: ModalLayer): void {
    const stack = this.layerStacks.get(tab) ?? [];
    stack.push(layer);
    this.layerStacks.set(tab, stack);
    this.scheme.reset();
  }

  private topLayer(): ModalLayer | undefined {
    const stack = this.layerStacks.get(this.activeTab);
    return stack === undefined || stack.length === 0 ? undefined : stack[stack.length - 1];
  }

  /** The input target for navigation actions: top layer, else active tab. */
  private content(): ModalLayer | ModalTab {
    return this.topLayer() ?? this.activeTab;
  }

  private hasFilter(): boolean {
    return this.filterInput !== undefined || this.control !== undefined;
  }

  private applyQuery(query: string): void {
    for (const tab of this.options.tabs) tab.applyFilter?.(query);
  }

  // === Rendering internals ===

  /** Total framed-line budget for bounded dialogs; undefined when natural. */
  private heightBudget(): number | undefined {
    if (this.height !== 'half') return undefined;
    return Math.max(3, Math.floor(normalizeTerminalRows(this.tui.terminal.rows) / 2));
  }

  /**
   * Exact content-region height handed to the active tab or layer, computed
   * from the budget minus chrome (frame, strip, notices, filter, footer).
   */
  private contentHeight(): number | undefined {
    const budget = this.heightBudget();
    if (budget === undefined) return undefined;
    const titleLines = this.titleText() === undefined ? 0 : 1;
    const noticeLines = this.renderedNoticeCount();
    const captionLines = !this.hasFilter() ? 0 : (this.activeTab.filterCaption?.().length ?? 0);
    // frame rules (2) + strip (1) + blanks around content (2) + footer (1) + filter input row (1 when present)
    const chrome = 2 + 1 + 2 + 1 + titleLines + noticeLines + captionLines + (!this.hasFilter() ? 0 : 1);
    return Math.max(1, budget - chrome);
  }

  private buildContentLines(width: number, contentHeight: number | undefined): string[] {
    const lines: string[] = [];
    const title = this.titleText();
    if (title !== undefined) lines.push(singleLine(title, width));

    const labels = this.options.tabs.map(tab => tab.label);
    lines.push(renderTabStrip(this.theme, labels, this.activeTabIndex, width));
    lines.push(...this.noticeLines(width));

    lines.push('');
    if (this.hasFilter()) {
      for (const caption of this.activeTab.filterCaption?.() ?? []) {
        lines.push(singleLine(caption, width));
      }
      lines.push(...(this.filterInput?.render(width) ?? this.control?.render(width) ?? []), '');
    }

    const content = this.content().render(width, contentHeight);
    if (contentHeight !== undefined) {
      while (content.length < contentHeight) content.push('');
      content.length = Math.min(content.length, contentHeight);
    }
    lines.push(...content, '');

    const footer = this.notice === undefined ? hintRow(this.theme, this.footerHints()) : this.theme.fg(this.notice.tone, this.notice.text);
    lines.push(singleLine(footer, width));
    return lines;
  }

  private titleText(): string | undefined {
    const title = this.options.title;
    if (title === undefined) return undefined;
    return typeof title === 'function' ? title() : title;
  }

  private noticeLines(width: number): string[] {
    const all = this.allNotices();
    const shown = all.slice(0, this.options.maxNoticeLines ?? all.length);
    const lines = shown.map(notice => singleLine(this.theme.fg('warning', `⚠ ${notice}`), width));
    if (all.length > shown.length) {
      lines.push(singleLine(this.theme.fg('warning', `⚠ ${all.length - shown.length} more warning(s)`), width));
    }
    return lines;
  }

  /** Notice count as rendered, including the overflow summary line. */
  private renderedNoticeCount(): number {
    const all = this.allNotices();
    const cap = this.options.maxNoticeLines ?? all.length;
    return Math.min(all.length, cap) + (all.length > cap ? 1 : 0);
  }

  private allNotices(): readonly string[] {
    const notices = this.options.notices;
    if (notices === undefined) return [];
    return typeof notices === 'function' ? notices() : notices;
  }

  private footerHints(): Hint[] {
    const layer = this.topLayer();
    const target = layer ?? this.activeTab;
    if (target.capturesInput?.()) return target.hints();
    const hints: Hint[] = [...this.scheme.hints(layer === undefined ? 'Navigate' : 'Scroll'), ...target.hints()];
    const controlHints = layer === undefined ? (this.control?.hints?.() ?? []) : [];
    hints.push(...controlHints);
    if (this.options.tabs.length > 1) hints.push(['Tab', 'Switch']);
    hints.push(...(typeof this.extraHints === 'function' ? this.extraHints() : this.extraHints));
    if (!controlHints.some(([keys]) => keys === 'Esc')) hints.push(['Esc', layer === undefined ? 'Close' : 'Back']);
    return hints;
  }
}
