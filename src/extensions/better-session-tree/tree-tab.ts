import type { Theme } from '@earendil-works/pi-coding-agent';
import { sliceByColumn, type TuiMouseEvent, type TuiMouseEventResult, truncateToWidth, visibleWidth } from '@earendil-works/pi-tui';
import { type Hint, ListNavigator, type ModalLayer, type ModalTab, type ModalTabContext, type NavigationAction } from '../../libs/modal';
import type { TreeSnapshot } from './tree-dialog';
import {
  type FilterMode,
  findBranchSegmentStart,
  formatDisplayParts,
  formatLabelTimestamp,
  getVisibleRows,
  resetFolds,
  resolveTreeSelection,
  type TreeModel,
  type TreeRow,
  toggleFold,
} from './tree-model';

export interface TreeTabOptions {
  initialFilter: FilterMode;
  snapshot?: TreeSnapshot;
  onConfirm(entryId: string): void;
}

export class TreeTab implements ModalTab {
  readonly label = 'Tree';
  private readonly navigation = new ListNavigator(0, 1, 0, { wrap: true });
  private rows: TreeRow[] = [];
  private filter: FilterMode;
  private query: string;
  private folded: ReadonlySet<string>;
  private selectedId: string | null;
  private showLabelTimestamps = false;
  private context?: ModalTabContext;
  /** Entry rows that fit in the last render; also the page size. */
  private capacity = 1;
  private windowStart = 0;
  /** Pointer selection holds the window still; keyboard navigation recenters it. */
  private holdWindow = false;
  /** Entry ids of the last rendered rows, indexed by local y. */
  private renderedIds: readonly string[] = [];
  private pressedId?: string;
  private clickedId?: string;

  constructor(
    private readonly theme: Theme,
    private model: TreeModel,
    private readonly options: TreeTabOptions,
  ) {
    const { snapshot, initialFilter } = options;
    this.filter = snapshot?.filter ?? initialFilter;
    this.query = snapshot?.query ?? '';
    this.folded = snapshot ? new Set(snapshot.folded) : resetFolds();
    this.selectedId = snapshot ? snapshot.selectedId : model.leafId;
    this.refresh();
  }

  get currentFilter(): FilterMode {
    return this.filter;
  }

  get selectedRow(): TreeRow | undefined {
    return this.rows[this.navigation.selected];
  }

  snapshot(): TreeSnapshot {
    return { selectedId: this.selectedId, filter: this.filter, query: this.query, folded: new Set(this.folded) };
  }

  attach(context: ModalTabContext): void {
    this.context = context;
  }

  pushLayer(layer: ModalLayer): void {
    this.context?.pushLayer(layer);
  }

  setModel(model: TreeModel): void {
    this.model = model;
    this.refresh();
  }

  setFilter(filter: FilterMode): void {
    this.filter = filter;
    this.folded = resetFolds();
    this.refresh();
  }

  applyFilter(query: string): void {
    if (query === this.query) return; // Preserve snapshot folds when the shell seeds its input.
    this.query = query;
    this.folded = resetFolds();
    this.refresh();
  }

  fold(direction: 'up' | 'down'): void {
    const row = this.selectedRow;
    if (!row) return;
    if (direction === 'up' ? row.isFoldable && !row.isFolded : row.isFolded) {
      this.folded = toggleFold(this.rows, this.folded, row.id);
      this.refresh();
    } else {
      this.navigation.moveTo(findBranchSegmentStart(this.rows, this.navigation.selected, direction));
      this.syncSelection(false);
    }
  }

  toggleTimestamps(): void {
    this.showLabelTimestamps = !this.showLabelTimestamps;
  }

  private refresh(): void {
    this.rows = getVisibleRows(this.model, { filter: this.filter, query: this.query, folded: this.folded });
    const selection = resolveTreeSelection(this.model, this.rows, this.selectedId);
    this.navigation.setRowCount(this.rows.length);
    this.navigation.moveTo(selection.index);
    this.selectedId = selection.selectedId;
    this.holdWindow = false;
  }

  /** Record the navigator's row as the selection after moving it. */
  private syncSelection(holdWindow: boolean): void {
    this.selectedId = this.selectedRow?.id ?? this.selectedId;
    this.holdWindow = holdWindow;
  }

  private selectWithPointer(index: number): void {
    this.navigation.moveTo(index);
    this.syncSelection(true);
  }

  handleMouse(event: TuiMouseEvent): TuiMouseEventResult | undefined {
    const hitId = this.renderedIds[event.y];
    if (event.type === 'wheel') {
      if (hitId === undefined || !event.wheelDelta) return undefined;
      this.selectWithPointer(this.navigation.selected + event.wheelDelta);
      return { handled: true, render: true };
    }
    if (event.button !== 'left') return undefined;
    if (event.type === 'press') {
      // Claim the press: Pi's screen selection only reports double-clicks at the start of a word.
      this.pressedId = hitId;
      return hitId === undefined ? undefined : { handled: true, render: false };
    }
    if (event.type !== 'click') return undefined;

    const pressedId = this.pressedId;
    const clickedId = this.clickedId;
    this.pressedId = undefined;
    this.clickedId = undefined;
    if (hitId === undefined) return undefined;
    const index = this.rows.findIndex(row => row.id === hitId);
    // Rows changed since the press or the last render: the user aimed at another entry.
    if (index < 0 || (pressedId !== undefined && pressedId !== hitId)) return { handled: true };

    this.selectWithPointer(index);
    if (event.clickCount === 2 && clickedId === hitId) {
      this.options.onConfirm(hitId);
      return { handled: true }; // Claiming focus here would refocus the closed dialog.
    }
    this.clickedId = hitId;
    return { handled: true, focus: true };
  }

  handleInput(): void {}

  handleNavigation(action: NavigationAction): void {
    switch (action) {
      case 'step-forward':
        this.navigation.moveBy(1);
        break;
      case 'step-back':
        this.navigation.moveBy(-1);
        break;
      // Native pages clamp at the ends; only single steps wrap (tree-selector.js:860-866).
      case 'page-forward':
        this.navigation.moveTo(this.navigation.selected + this.capacity);
        break;
      case 'page-back':
        this.navigation.moveTo(this.navigation.selected - this.capacity);
        break;
      case 'first':
        this.navigation.moveTo(0);
        break;
      case 'last':
        this.navigation.moveTo(this.rows.length - 1);
        break;
      case 'confirm':
        if (this.selectedRow) this.options.onConfirm(this.selectedRow.id);
        return;
      default:
        return;
    }
    this.syncSelection(false);
  }

  hints(): Hint[] {
    return [];
  }

  /** Render up to `height` lines (all rows when undefined). The status line goes first when space is tight. */
  render(width: number, height?: number): string[] {
    this.renderedIds = [];
    if (width <= 0) return [];
    const { selected } = this.navigation;
    const showStatus = height === undefined || height > 1;
    const count = height === undefined ? Math.max(1, this.rows.length) : Math.max(1, height - (showStatus ? 1 : 0));
    this.capacity = count;

    const status = `  (${this.rows.length ? selected + 1 : 0}/${this.rows.length})${this.filter === 'default' ? '' : ` [${this.filter}]`}${this.showLabelTimestamps ? ' [+label time]' : ''}`;
    const footer = showStatus ? [fitTreeLine(this.theme.fg('muted', status), width)] : [];
    if (this.rows.length === 0) return [fitTreeLine(this.theme.fg('muted', '  No entries found'), width), ...footer];

    const start = this.holdWindow ? Math.min(selected, Math.max(this.windowStart, selected - count + 1)) : selected - Math.floor(count / 2);
    this.windowStart = Math.max(0, Math.min(start, this.rows.length - count));
    const rows = this.rows.slice(this.windowStart, this.windowStart + count);
    this.renderedIds = rows.map(row => row.id);
    return [...renderTreeRows(this.theme, rows, width, selected - this.windowStart, this.showLabelTimestamps ? new Date() : undefined), ...footer];
  }
}

/** Render a tree window (or a single action-menu header) with the same row styling and clipping. */
export function renderTreeRows(theme: Theme, rows: readonly TreeRow[], width: number, selectedIndex: number, labelTimestampNow?: Date): string[] {
  if (width <= 0 || rows.length === 0) return [];
  const visible = rows.map((row, index) => {
    const active = index === selectedIndex;
    const prefix =
      theme.fg('dim', row.prefix) + (row.foldMarker ? theme.fg('accent', row.foldMarker) : '') + (row.isOnActivePath ? theme.fg('accent', '• ') : '');
    const label = row.label ? theme.fg('warning', `[${row.label}] `) : '';
    const time =
      labelTimestampNow && row.label && row.labelTimestamp
        ? theme.fg('muted', `${formatLabelTimestamp(row.labelTimestamp, labelTimestampNow)} `)
        : '';
    const body = prefix + label + time + formatDisplayParts(row.displayParts, theme, active);
    return { active, anchor: visibleWidth(prefix), body };
  });

  // Keep Pi's two-column cursor gutter fixed when the body pans.
  const viewport = Math.max(0, width - 2);
  const maxScroll = Math.max(0, ...visible.map(row => visibleWidth(row.body) - viewport));
  const anchor = visible[selectedIndex]?.anchor ?? 0;
  const minContent = Math.min(20, Math.max(4, Math.floor(viewport / 3)));
  const context = Math.min(12, Math.max(2, Math.floor(viewport / 4)));
  const scroll = anchor > viewport - minContent ? Math.max(0, Math.min(maxScroll, anchor - context)) : 0;
  return visible.map(row => {
    const cursor = row.active ? theme.fg('accent', '› ') : '  ';
    const body = scroll > 0 ? sliceByColumn(row.body, scroll, viewport, true) : row.body;
    const text = cursor + body;
    return fitTreeLine(row.active ? theme.bg('selectedBg', text) : text, width);
  });
}

function fitTreeLine(text: string, width: number): string {
  return truncateToWidth(text.replace(/[\r\n]/g, ' '), width, '');
}
