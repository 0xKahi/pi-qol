# Tasks

## 1. Transcript jump spike (de-risk first)

- [x] 1.1 Spike Decision 6 against a live fullscreen Pi 1.7.0 session using a throwaway command:
  - locate the primary transcript `ScrollView` from the custom-factory `tui`;
  - find a child by `messageId`;
  - compute its offset and `scrollTo` it.

  Record the findings in design.md (layout-root access path, any spacing rows between children, which entry types carry `messageId`). Verify that the scroll lands on the target user and assistant messages. If it can't be made to work, stop and revisit the jump requirements with the user before group 6.

## 2. Configuration and wiring

- [x] 2.1 Add `src/schemas/better-session-tree.config.schema.ts` (`enabled` default `false`, `layout` `inline|overlay` default `inline`, plus the partial schema). Wire it into `config.schema.ts` and add a `ConfigLoader` getter. Verify with `test/better-session-tree/config-schema.test.ts`: section omitted, enabled, invalid layout rejected, partial merge.
- [x] 2.2 Regenerate `assets/config.schema.json` with `bun run buildSchema`. Verify the `better_session_tree` section appears with both defaults.
- [x] 2.3 Add `better_session_tree` to `SUB_EXTENSION_IDS`. Create `src/extensions/better-session-tree/constants.ts` (`COMMAND_NAME = 'better-session-tree'`, `PI_VIM_KEY_EVENT_ID`). Verify the event id equals `pi.vimKeys.event:pi-qol.better_session_tree` in a unit test.

## 3. Tree model (native parity port)

- [x] 3.1 Implement `tree-model.ts` flattening: virtual root for multiple roots, active-branch-first ordering, active-path set, connector/gutter prefixes and indentation, ported from native `tree-selector.js`. Verify with `test/better-session-tree/tree-model.test.ts` fixtures covering multiple branches and multiple roots.
- [x] 3.2 Implement filter semantics for `default`, `no-tools`, `user-only`, `labeled-only` and `all`, including the always-hidden `usage` entries and empty assistant messages. Verify with a table-driven test per mode, including the current-leaf and error/aborted exceptions.
- [x] 3.3 Implement searchable text and whitespace-token, case-insensitive substring matching. Verify with tests for multi-token and any-order matches, an empty query, and fields that are searched but not displayed.
- [x] 3.4 Implement fold/unfold rules (foldability, hidden descendants, reset on filter change) and per-entry display text (role prefixes, tool summaries, compaction, branch summary, label, title, model, custom). Verify with unit tests matching native output strings.

## 4. Tree dialog and Mini Vim control

- [x] 4.1 Implement `tree-tab.ts` as a `ModalTab`:
  - renders rows from the model, with the selected-row highlight, active-path marker, labels and optional label timestamps;
  - wrap-around `ListNavigator`;
  - tree list height `max(5, floor(rows/2))`.

  Verify with render tests at several widths and heights, step wrap tests, and page clamp tests (pages clamp at the ends like native).
- [x] 4.2 Implement `tree-vim-control.ts` per design Decision 2:
  - Ctrl chords caught before Mini Vim (`Ctrl+J/K/D/U`, PgUp/PgDn, `Ctrl+F`, `Ctrl+X`) in both modes;
  - Normal-only `Ctrl+Left/Right`, `Shift+L` and `Shift+T`;
  - `/` enters Insert mode;
  - the `j`/`k` fallback;
  - Enter submits;
  - Esc in Normal falls through to dismiss.

  Verify with real key-data tests in `test/better-session-tree/vim-control.test.ts`:
  - Insert `j` types;
  - Insert `Ctrl+D` pages without deleting;
  - Insert `Shift+L` types `L`;
  - Insert `Ctrl+Left` moves the caret, not a fold;
  - Normal Esc with a query closes;
  - Esc after a pending `g` stays open;
  - native filter chords do nothing.
- [x] 4.3 Add the label editor layer (`capturesInput`, pre-filled with the current label, empty clears) saved via `pi.setLabel`, the timestamp toggle, and `Ctrl+X` copy via `copyToClipboard`. Verify with tests for label save, label clear and copy, with the tree still open.
- [x] 4.4 Add mode-aware hints and dispose the Mini Vim input on every close path. Verify the hint tests for Normal and Insert, and that a dispose spy is called on confirm, dismiss and host disposal.

## 5. Floating filter picker

- [x] 5.1 Implement `filter-picker.ts`:
  - lists every mode with a `->` marker on the active one, highlight starting on it;
  - `j`/`k`, arrows and `Ctrl+J`/`Ctrl+K` move; Enter applies; Esc or `Ctrl+F` closes.

  Verify with component tests.
- [x] 5.2 Open the picker with `tui.showOverlay` from the tree dialog. On apply, set the filter, clear folds and keep the query; return focus with `handle.hide()`. Verify with a fake-TUI test that the tree keeps rendering beneath, focus returns after apply and after dismiss, and the filter is unchanged after dismiss. Smoke-test in both inline and overlay layouts.

## 6. Select flow, navigation and jump

- [x] 6.1 Implement `transcript-jump.ts` (`canJump`, `scrollTo`) using the spike findings from 1.1. Both functions fail closed. Verify with unit tests on a fake component tree: regular mode, missing ScrollView, missing `messageId`, offset sum including spacing, and `disableFollow` passed.
- [x] 6.2 Implement `select-flow.ts` per design Decision 4:
  - option building (current leaf, skip-prompt collapse, jump eligibility);
  - "Already at this point";
  - immediate navigation when skip-prompt leaves only one option;
  - menu Esc reopens from the snapshot (selection, filter, query);
  - cancelling custom instructions returns to the menu.

  Verify with table-driven tests using a fake `ctx.ui`.
- [x] 6.3 Wire navigation: when not idle, call `abort` then `waitForIdle`, then `ctx.navigateTree` with the summarize options; report errors with `notify`. Read the skip-prompt setting and the initial filter from `SettingsManager.create(ctx.cwd)`. Verify that tests assert the call order, the options passed, the initial filter used and error notification.

## 7. Activation

- [x] 7.1 Implement `index.ts` `registerBetterSessionTree`:
  - the command handler (argument rejection, disabled, non-TUI, empty-session messages; opens via `presentModal` with the configured layout);
  - `session_start` context caching;
  - registration in `src/index.ts`.

  Verify with `test/better-session-tree/registration.test.ts` covering each guard and both layouts.
- [x] 7.2 Implement the Vim event handler per design Decision 5: the same `latestCtx` and `isEnabled`/`canPresent` guards as model-select and context-view, the `pi.getCommands()` guard, then `pi.sendUserMessage('/better-session-tree', { expandPromptTemplates: true })`. Verify with tests: the event dispatches the command; it does nothing when disabled, before a session exists, or when the command is missing (no message sent). In live Pi, verify that an unsent editor draft survives opening and closing the tree from the vim key, and that navigation works from the vim key before the command has been typed.

## 8. Documentation

- [x] 8.1 Add a Better Session Tree section to README. Cover config, the command, the Vim event binding example, the full keymap per mode, the filter picker, Jump to message conditions, and the v1 limitations (no highlighting, Esc can't abort summarization). Add a CHANGELOG/changeset entry. Verify that the documented config validates against the regenerated schema.
- [x] 8.2 Add `src/extensions/better-session-tree/codemap.md` and update `src/extensions/codemap.md` and the root `codemap.md` directory map. Verify that every new file is listed.

## 9. Integration checks

- [x] 9.1 Run `bun test`, `bun run type-check` and `bun run lint`. Verify all pass.
- [x] 9.2 Manually smoke-test in live Pi, in fullscreen and regular modes, with both layouts:
  - open via the command and via the bound Vim event;
  - Normal/Insert navigation and search;
  - filter picker;
  - label edit and copy;
  - navigate with and without a summary, and a user-message prefill;
  - menu Esc reopening state;
  - Jump to message on the active branch, and its absence in regular mode and for other branches.

  Verify that behaviour matches the spec scenarios.

## 10. Review follow-ups

- [x] 10.1 Title the tree dialog `Better Session Tree`. Verify with a render test.
- [x] 10.2 Restyle the filter picker like model-select (accent `→` cursor and accent text on the highlighted row, success `✓` after the active mode, no selectedBg). Verify with updated component tests.
- [x] 10.3 Add `action-menu.ts`: menu in the configured layout with the selected entry rendered as its tree row above the options, `VimNavigationScheme` (`j`/`k`, `gg`/`G`, Enter, Esc). Use it from `select-flow.ts` in place of `ctx.ui.select`. Verify with tests for the header row, `gg`/`G`, Enter and Esc.
- [x] 10.4 Extend `transcript-jump.ts` matching per the design follow-up rules (assistant identity, tool `toolCallId`, bash ordinal, unique live user text; fail closed). Verify with fake-tree tests for live and rebuilt tool/assistant components, bash ordinal, and ambiguous user text.
- [x] 10.5 After a successful jump, reopen the tree from the snapshot with the jumped entry selected. Verify with a select-flow test.
- [x] 10.6 Update README and codemaps for the changes above. Rerun `bun test`, `bun run type-check`, `bun run lint`.
