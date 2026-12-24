/**
 * Shared modal contracts: navigation schemes, tabs, and layers.
 *
 * Everything in `src/libs/modal/` imports only from Pi host packages so the
 * directory can be copied unchanged into other Pi plugin projects.
 */

import type { TuiMouseEvent, TuiMouseEventResult } from '@earendil-works/pi-tui';

/** Tone for a transient footer notice. */
export type ModalNoticeTone = 'success' | 'warning' | 'error';

/** Semantic action produced by a navigation scheme for one key press. */
export type NavigationAction = 'step-back' | 'step-forward' | 'page-back' | 'page-forward' | 'first' | 'last' | 'confirm' | 'dismiss';

/** Result of a scheme consuming one raw key: swallowed, mapped, or ignored. */
export type NavigationResult = { handled: boolean; action?: NavigationAction };

/** One `[keys, description]` hint pair for the dialog help footer. */
export type Hint = readonly [string, string];

/**
 * Pure key-to-action mapper. Schemes never see dialog state; stateful chords
 * (for example `gg`) are cleared via `reset()` on tab switches and layer
 * changes. `dismiss` is always intercepted by the dialog shell and is never
 * forwarded to tabs or layers.
 */
export interface NavigationScheme {
  consume(data: string): NavigationResult;
  reset(): void;
  /** Movement key hints; `stepLabel` adapts the step verb (Navigate/Scroll). */
  hints(stepLabel?: string): Hint[];
}

/** Content layer pushed above a tab, for example a scrollable preview. */
export interface ModalLayer {
  render(width: number, height: number | undefined): string[];
  handleInput(data: string): void;
  /** Own raw keyboard input before tab cycling and navigation mapping. */
  capturesInput?(): boolean;
  handleMouse?(event: TuiMouseEvent): TuiMouseEventResult | undefined;
  handleNavigation(action: NavigationAction): void;
  hints(): Hint[];
  invalidate?(): void;
}

/** Per-tab services provided by the dialog shell at attachment time. */
export interface ModalTabContext {
  /** Push a layer above this tab; dismissal pops it before closing the dialog. */
  pushLayer(layer: ModalLayer): void;
}

/**
 * Strategy interface for modal tab content. The shell owns framing, the tab
 * strip, tab cycling, per-tab layer stacks, the optional filter input, and
 * the help footer; a tab owns only its content.
 *
 * `render` receives the content width and, for height-bounded dialogs, the
 * exact content height to fill. Compact dialogs (`maxHeight`) pass the most
 * lines available, and shorter output is not padded. Unbounded dialogs pass
 * `undefined`.
 */
export interface ModalTab {
  /** Tab-strip label, re-read on every render so counts can update live. */
  readonly label: string;
  render(width: number, height: number | undefined): string[];
  /** Raw keys the navigation scheme did not handle. */
  handleInput(data: string): void;
  /** Own raw keyboard input before tab cycling and navigation mapping. */
  capturesInput?(): boolean;
  handleMouse?(event: TuiMouseEvent): TuiMouseEventResult | undefined;
  /** Semantic navigation; never includes `dismiss`. */
  handleNavigation(action: NavigationAction): void;
  /** Re-filter content when the dialog owns a shared filter input. */
  applyFilter?(query: string): void;
  /** Caption lines rendered above the shared filter input, when present. */
  filterCaption?(): string[];
  /** Tab-specific hints for the help footer. */
  hints(): Hint[];
  /** Receive shell services; called once when the dialog is constructed. */
  attach?(context: ModalTabContext): void;
  invalidate?(): void;
}

/**
 * Optional filter control supplied to `ModalDialog` in place of the built-in
 * input (for example a Vim-style single-row input). Structural, so the modal
 * library needs no dependency on the control's package.
 *
 * Ownership: the creator builds the control and wires its change/submit
 * callbacks to `dialog.setQuery` / `dialog.confirmActive`; the dialog forwards
 * focus, rendering, invalidation, and disposal (`dialog.dispose()`).
 */
export interface ModalFilterControl {
  focused: boolean;
  /** Return false when the key was not used. */
  handleInput(data: string): boolean;
  /** Mouse events local to the rendered control; used by dialogs with `mouseRegions`. */
  handleMouse?(event: TuiMouseEvent): TuiMouseEventResult | undefined;
  /** Return false when Esc was not used. */
  handleEscape(): boolean;
  getValue(): string;
  /** Render exactly one row. */
  render(width: number): string[];
  invalidate(): void;
  dispose(): void;
  /** Mode-sensitive footer hints; an `Esc` hint replaces the generic Esc hint. */
  hints?(): Hint[];
  /** Navigation for keys neither the control nor the scheme handled. */
  fallbackAction?(data: string): NavigationAction | undefined;
}
