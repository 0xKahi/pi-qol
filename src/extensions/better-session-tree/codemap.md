# src/extensions/better-session-tree/

## Responsibility

Provides an opt-in session browser in Pi's TUI. `/better-session-tree` and the Vim event `pi.vimKeys.event:pi-qol.better_session_tree` open the same browser, inline by default or as a centered overlay. The browser reproduces Pi's tree display, search, filters, folding, and navigation without replacing the built-in `/tree`. It adds Mini Vim search, a floating filter picker, and a non-mutating transcript jump.

## Architecture & Design Patterns

- **Pure tree projection:** The model owns native ordering, visibility, text, connector, and selection rules independently of the modal and Mini Vim.
- **Retained modal state:** The tab owns the query, filter, fold set, and selection. Snapshots restore those values when a user cancels the action menu. The filter picker is a TUI overlay; the label editor is a capturing modal layer.
- **Command context for navigation:** The Vim event routes through the registered slash command rather than navigating from the cached lifecycle context.
- **Fail-closed host adapter:** All private fullscreen transcript access is isolated in `transcript-jump.ts`. If the host layout or entry id cannot be resolved, the menu omits the jump and an attempted in-place jump shows a notice.

## Module Roles

| File | Role |
| --- | --- |
| `index.ts` | Exports `registerBetterSessionTree(pi, configLoader)`. Caches `latestCtx` on `session_start`, registers the command and Vim event once when enabled, and routes eligible Vim events through `pi.sendUserMessage` after checking that the command exists. |
| `constants.ts` | Defines the command name and derives the Vim event id from the shared event-id helper. |
| `tree-model.ts` | Ports Pi's tree rules: active-first flattening, visible branches and gutters, filters, token search, folding, selection fallback, and display and copy text. |
| `tree-tab.ts` | Projects model rows into a window sized by the shell's content height, owns selection and fold state, maps clicks and wheel events to the entry ids last rendered (double-click confirms through `onConfirm`), and exports `renderTreeRows` for consistent row markers, labels, timestamps, and clipping in both the tree and action menu. |
| `tree-vim-control.ts` | Wraps Mini Vim as a `ModalFilterControl`, registers leader chords through `keybinds`, intercepts `gg` through `interceptNormalSequence`, and handles `G` and `y` (copy) on the host side only in Normal mode with no Mini Vim key pending. Forwards mouse events to Mini Vim. Supplies mode-specific footer hints. |
| `filter-picker.ts` | Renders all five filter modes in a floating frame, with an accent `→` cursor and a success-coloured `✓` for the active mode. |
| `label-editor.ts` | Capturing `ModalLayer` with a prefilled label input; Enter saves or clears and Esc cancels. |
| `tree-dialog.ts` | Mounts the single-tab `ModalDialog` via `presentModal` with the configured `maxHeight` and `mouseRegions`, ignores new mouse gestures while the filter picker is open, wires first/last actions to tab navigation and the jump action to `jumpSelected`, and owns the filter overlay, label persistence, clipboard notices, and disposal. `createTreeDialogOpener` accepts an optional injected `jump` dependency for in-place scrolling. Returns the selected entry, state snapshot, and the host TUI. |
| `action-menu.ts` | Opens a `ModalDialog` in the configured layout with a shared tree-row header and a wrapping `ListTab` of actions under `VimNavigationScheme`. |
| `select-flow.ts` | Reads Pi's tree filter and branch-summary settings, opens the dialog and action menu, and restores the tree snapshot on menu cancel or successful jump. Stops and awaits a running turn before navigating with `ctx.navigateTree`. |
| `transcript-jump.ts` | Exports `readJumpTarget` for both `select-flow.ts` and `tree-dialog.ts`. Locates the primary fullscreen transcript via Pi's private layout protocol. Matches entry ids or uses active-path fallbacks (assistant message identity, tool call id, bash ordinal, or unique user text), then scrolls to the resolved offset with follow disabled. |
| `codemap.md` | Feature architecture, module roles, and host integration map. |

## Data & Control Flow

1. The plugin entry in `src/index.ts` registers the feature. The Vim event checks the config, cached interactive context, and command availability, then dispatches `/better-session-tree` with prompt-template expansion enabled.
2. The command validates its arguments, config, and session context, then passes the configured layout and `maxHeight` to the select flow. The flow uses Pi's initial filter unless restoring a snapshot.
3. The dialog reads `sessionManager.getTree()` and `getLeafId()`. The tab derives visible rows from the model, keeping the nearest visible selection when filtering. Filter changes clear folds but preserve the query.
4. Enter closes the tree and returns a selection snapshot. The select flow offers navigation, a transcript jump when eligible, or both. Esc from the menu restores the tree from the snapshot. A successful jump scrolls without changing the leaf, then restores the tree with the jumped entry selected.
5. In Normal mode, `<leader>j` calls `jumpSelected` in the mounted dialog. It builds the selected row's target with `readJumpTarget` and calls `jump.scrollTo`. The fullscreen transcript scrolls behind the tree without changing the leaf or tree state. If scrolling fails, the dialog shows `Cannot jump to this message` and remains open.

## Integration Points

- **Config:** `better_session_tree.enabled` defaults to `false`; `getBetterSessionTreeConfig().layout` defaults to `inline` and `maxHeight` to `0.4`.
- **Pi:** `ExtensionAPI` for command/event dispatch and `setLabel`; `ExtensionCommandContext` for `navigateTree`; `SettingsManager` for tree and branch-summary preferences; `copyToClipboard` for raw entry text.
- **TUI and Mini Vim:** `ctx.ui.custom`, `tui.showOverlay`, `@0xkahi/pi-vim-keys/mini`, and the shared `src/libs/modal/` shell, presenter, and list navigation.
- **Tests:** `test/better-session-tree/` covers config, registration, model behavior, key routing, fullscreen mouse input through `TuiAltScreen`, rendering, overlay focus, action flow, and transcript lookup.

## Constraints

- Jump is fullscreen-only and requires an unambiguous match to a transcript component on the active branch. It can resolve live messages, bash, and tool output; it excludes entries hidden by compaction, entries with no component, and ambiguous matches.
- Search has no match highlighting. Esc cannot abort branch summarization.
