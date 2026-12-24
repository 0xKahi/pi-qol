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
 *
 * Mouse events go to the top layer or active tab untranslated. With
 * `mouseRegions` they are instead targeted by the last rendered filter and
 * content bounds; see `routeMouse`.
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

/** Optional dialog lines a compact layout can drop when rows run short. */
type ChromePart = 'strip-gap' | 'filter-gap' | 'footer-gap' | 'strip' | 'title' | 'caption' | 'notices' | 'frame' | 'footer' | 'filter';

interface CompactLayout {
  visible: ReadonlySet<ChromePart>;
  contentHeight: number;
}

/** Content rows worth more than blank lines and the strip of a single-tab dialog. */
const ROOMY_CONTENT_ROWS = 8;
/** Content rows worth more than the title and filter captions. */
const USABLE_CONTENT_ROWS = 4;

type MouseTarget = Pick<ModalLayer, 'handleMouse'>;

/** Last rendered bounds of a mouse target, relative to the dialog. */
interface MouseRegion {
  target: MouseTarget;
  x: number;
  y: number;
  width: number;
  height: number;
}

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
  /**
   * Cap the whole rendered dialog at this fraction (0-1] of terminal rows.
   * Short content is not padded. Takes precedence over `height`. When rows run
   * short, optional lines and then framing are dropped before content.
   */
  maxHeight?: number;
  /** Route mouse events by rendered filter and content bounds, with local coordinates. */
  mouseRegions?: boolean;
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
  private regions: MouseRegion[] = [];
  /** Target that handled the current press; it owns drags and the release. */
  private gestureTarget: MouseTarget | undefined;
  /** Target of the gesture just released; only an immediately following click consults it. */
  private releasedTarget: MouseTarget | undefined;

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
    this.clearMouseTargets();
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
    return this.options.mouseRegions === true ? this.routeMouse(event) : this.content().handleMouse?.(event);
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
    const compact = this.compactLayout();
    const framed = this.frame !== 'none' && (compact?.visible.has('frame') ?? true);
    const inset = framed && this.frame === 'bordered' ? 1 : 0;
    const { lines, regions } = this.buildContentLines(safeWidth - inset * 2, compact?.contentHeight ?? this.contentHeight(), compact);
    const rendered = compact !== undefined && !framed ? lines.map(line => padLine(line, safeWidth)) : this.renderFrame(lines, safeWidth);

    // Regions are relative to the dialog and exclude the frame and clipped rows.
    const border = framed ? 1 : 0;
    const innerHeight = rendered.length - border * 2;
    this.regions = regions
      .map(region => ({ ...region, x: inset, y: region.y + border, height: Math.min(region.height, innerHeight - region.y) }))
      .filter(region => region.height > 0);
    return rendered;
  }

  private renderFrame(content: string[], safeWidth: number): string[] {
    if (this.frame === 'bordered') {
      const inner = safeWidth - 2;
      const borderColor = (str: string) => this.theme.fg('border', str);
      const horizontal = '─'.repeat(inner);
      const side = borderColor('│');
      return [borderColor(`╭${horizontal}╮`), ...content.map(line => `${side}${padLine(line, inner)}${side}`), borderColor(`╰${horizontal}╯`)];
    }

    const rule = this.theme.fg('border', '─'.repeat(safeWidth));
    const lines = [rule, ...content, rule];
    const budget = this.heightBudget();
    const fitted = budget === undefined ? lines : fitToTerminalHeight(lines, budget, rule);
    return this.frame === 'none' ? fitted.slice(1, -1) : fitted;
  }

  // === Input routing internals ===

  /**
   * Target a mouse event by the last rendered regions. The target that handles
   * a press owns the drag, release and click that follow, even outside its
   * bounds. Events without a target are left to the host.
   */
  private routeMouse(event: TuiMouseEvent): TuiMouseEventResult | undefined {
    if (this.disposed) return undefined;
    const hit = this.regions.find(({ x, y, width, height }) => event.x >= x && event.x < x + width && event.y >= y && event.y < y + height);
    // Scrolling mid-drag must not end the gesture.
    if (event.type === 'wheel') return hit && this.sendMouse(hit, event);
    const owner = this.gestureTarget;
    const released = this.releasedTarget;
    this.releasedTarget = undefined;
    let region = hit;
    if (event.type === 'drag' || event.type === 'release') {
      region = owner === undefined ? undefined : this.regions.find(({ target }) => target === owner);
    }
    if (event.type !== 'drag') this.gestureTarget = undefined;
    // The host sends a click after the release, unless the pointer moved.
    if (event.type === 'release') this.releasedTarget = owner;
    if (event.type === 'click' && released !== undefined && hit?.target !== released) return undefined;
    if (region === undefined) return undefined;

    const result = this.sendMouse(region, event);
    // Handling may have closed the dialog or changed layers.
    if (event.type === 'press' && (result?.handled || result?.capture || result?.focus) && this.regions.includes(region)) {
      this.gestureTarget = region.target;
    }
    return result;
  }

  /** Deliver an event in the region's local coordinates. */
  private sendMouse({ target, x, y, width, height }: MouseRegion, event: TuiMouseEvent): TuiMouseEventResult | undefined {
    return target.handleMouse?.({ ...event, x: event.x - x, y: event.y - y, width, height });
  }

  /** Forget rendered targets until the next render, for example when layers change. */
  private clearMouseTargets(): void {
    this.regions = [];
    this.gestureTarget = undefined;
    this.releasedTarget = undefined;
  }

  private switchTab(direction: -1 | 1): void {
    const count = this.options.tabs.length;
    this.activeTabIndex = (((this.activeTabIndex + direction) % count) + count) % count;
    this.scheme.reset();
    this.clearMouseTargets();
    this.tui.requestRender();
  }

  private dismiss(): void {
    const stack = this.layerStacks.get(this.activeTab);
    if (stack !== undefined && stack.length > 0) {
      stack.pop();
      this.scheme.reset();
      this.clearMouseTargets();
      return;
    }
    this.options.onComplete(this.options.cancelValue);
  }

  private pushLayer(tab: ModalTab, layer: ModalLayer): void {
    const stack = this.layerStacks.get(tab) ?? [];
    stack.push(layer);
    this.layerStacks.set(tab, stack);
    this.scheme.reset();
    this.clearMouseTargets();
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

  /**
   * Fit a `maxHeight` dialog by dropping optional lines, least useful first,
   * until the content has enough rows. Undefined without `maxHeight`.
   */
  private compactLayout(): CompactLayout | undefined {
    const fraction = this.options.maxHeight;
    if (fraction === undefined) return undefined;
    const rows = normalizeTerminalRows(this.tui.terminal.rows);
    // Tolerate binary fractions: 50 * 0.58 is 28.999999999999996.
    const cap = Math.floor(rows * fraction + 1e-9);
    // Bordered dialogs are mounted with a one-cell overlay margin.
    const budget = Math.max(1, this.frame === 'bordered' ? Math.min(cap, rows - 2) : cap);

    const hasFilter = this.hasFilter();
    const singleTab = this.options.tabs.length === 1;
    const lineCounts: Record<ChromePart, number> = {
      'strip-gap': 1,
      'filter-gap': hasFilter ? 1 : 0,
      'footer-gap': 1,
      strip: 1,
      title: this.titleText() === undefined ? 0 : 1,
      caption: hasFilter ? (this.activeTab.filterCaption?.().length ?? 0) : 0,
      notices: this.renderedNoticeCount(),
      frame: this.frame === 'none' ? 0 : 2,
      footer: 1,
      filter: hasFilter ? 1 : 0,
    };
    // Each part is dropped if keeping it would leave fewer content rows than this.
    const dropOrder: ReadonlyArray<readonly [part: ChromePart, contentRows: number]> = [
      ['strip-gap', ROOMY_CONTENT_ROWS],
      ['footer-gap', ROOMY_CONTENT_ROWS],
      ['filter-gap', ROOMY_CONTENT_ROWS],
      ...(singleTab ? [['strip', ROOMY_CONTENT_ROWS] as const] : []),
      ['caption', USABLE_CONTENT_ROWS],
      ['title', USABLE_CONTENT_ROWS],
      ['notices', 1],
      ...(singleTab ? [] : [['strip', 1] as const]),
      ['frame', 1],
      ['footer', 1],
      ['filter', 1],
    ];

    const visible = new Set(dropOrder.map(([part]) => part));
    let contentHeight = budget - Object.values(lineCounts).reduce((sum, count) => sum + count, 0);
    for (const [part, contentRows] of dropOrder) {
      if (contentHeight >= contentRows) continue;
      visible.delete(part);
      contentHeight += lineCounts[part];
    }
    return { visible, contentHeight };
  }

  /** Total framed-line budget for bounded dialogs; undefined when natural. */
  private heightBudget(): number | undefined {
    if (this.height !== 'half' || this.options.maxHeight !== undefined) return undefined;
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

  /** Unframed dialog lines, plus the mouse regions within them. */
  private buildContentLines(
    width: number,
    contentHeight: number | undefined,
    compact: CompactLayout | undefined,
  ): { lines: string[]; regions: Omit<MouseRegion, 'x'>[] } {
    const shows = (part: ChromePart) => compact === undefined || compact.visible.has(part);
    const lines: string[] = [];
    const regions: Omit<MouseRegion, 'x'>[] = [];
    const title = this.titleText();
    if (title !== undefined && shows('title')) lines.push(singleLine(title, width));

    if (shows('strip')) {
      const labels = this.options.tabs.map(tab => tab.label);
      lines.push(renderTabStrip(this.theme, labels, this.activeTabIndex, width));
    }
    if (shows('notices')) lines.push(...this.noticeLines(width));

    if (shows('strip-gap')) lines.push('');
    if (this.hasFilter()) {
      if (shows('caption')) {
        for (const caption of this.activeTab.filterCaption?.() ?? []) {
          lines.push(singleLine(caption, width));
        }
      }
      const filter = this.filterInput ?? this.control;
      if (filter !== undefined && shows('filter')) {
        const filterLines = filter.render(width);
        // An open layer covers the filter for input purposes.
        if (this.topLayer() === undefined) regions.push({ target: filter, y: lines.length, width, height: filterLines.length });
        lines.push(...filterLines);
      }
      if (shows('filter-gap')) lines.push('');
    }

    const target = this.content();
    let content = target.render(width, contentHeight);
    if (compact !== undefined) {
      content = content.slice(0, contentHeight);
    } else if (contentHeight !== undefined) {
      while (content.length < contentHeight) content.push('');
      content.length = Math.min(content.length, contentHeight);
    }
    regions.push({ target, y: lines.length, width, height: content.length });
    lines.push(...content);
    if (shows('footer-gap')) lines.push('');

    if (shows('footer')) {
      const footer = this.notice === undefined ? hintRow(this.theme, this.footerHints()) : this.theme.fg(this.notice.tone, this.notice.text);
      lines.push(singleLine(footer, width));
    }
    return { lines, regions };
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
