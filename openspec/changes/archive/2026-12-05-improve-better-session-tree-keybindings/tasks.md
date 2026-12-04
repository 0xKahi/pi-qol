# Tasks

## 1. First and last entry motions

- [x] 1.1 In `src/extensions/better-session-tree/tree-vim-control.ts`, widen `TreeVimActions.move` to accept `'first' | 'last'`. Pass `interceptNormalSequence` to `createInput` so that `gg` calls `move('first')` and returns `true`, while every other sequence returns `false`. Wire `move` through to `tab.handleNavigation` in `tree-dialog.ts`. Verify with a `test/better-session-tree/vim-control.test.ts` case: Normal `g`,`g` calls `move('first')`, and the query and caret are unchanged.
- [x] 1.2 In `TreeVimControl.handleInput`, in Normal mode, consume `G`/`shift+g` as `move('last')` only when `input.getPendingKey() === null`. Verify with vim-control tests:
  - `G` selects the last row.
  - `f` then `G` runs on the query and does not move the selection.
  - Insert-mode `G` types into the query.
- [x] 1.3 Add a `test/better-session-tree/tree-dialog.test.ts` case that mounts the dialog with several rows and checks that `G` then `gg` select the last row, then the first. Verify that `bun test test/better-session-tree` passes.

- [x] 1.4 Return `dismiss` for `q` from `TreeVimControl.fallbackAction` in Normal mode and add a `q` Quit hint. Verify with vim-control tests: Normal `q` closes, `f`,`q` does not, Insert `q` types.

## 2. In-place Jump to message

- [x] 2.1 Move `readJumpTarget` from `select-flow.ts` into `transcript-jump.ts`, taking `Pick<ReadonlySessionManager, 'getEntry' | 'buildContextEntries'>`, and update `select-flow.ts` to import it. Verify that the existing `select-flow.test.ts` and `transcript-jump.test.ts` pass unchanged.
- [x] 2.2 Add `jump()` to `TreeVimActions` and register `'<leader>j': actions.jump` in `createInput` `keybinds`. Verify with vim-control tests:
  - Normal Space,`j` calls `jump` once.
  - Space then Esc cancels the chord and the control stays open.
  - Space then `k` cancels the chord and is consumed (no step-back).
  - Insert Space,`j` types ` j`.
- [x] 2.3 In `tree-dialog.ts`, add `jumpSelected()`. It calls the injected `jump.scrollTo(tui, readJumpTarget(ctx.sessionManager, row.id))` and, on `false`, shows the notice `Cannot jump to this message`. Add an optional `jump` dependency to `createTreeDialogOpener`, defaulting to `transcript-jump`. Verify with tree-dialog tests:
  - Space,`j` calls `scrollTo` with the selected entry's target and the dialog stays open with the same selection and query.
  - A `false` result shows the notice and does not close the dialog.

## 3. Filter picker on `<leader>of`

- [x] 3.1 Register `'<leader>of': actions.openFilters` in `keybinds` and remove the `ctrl+f` branch from `TreeVimControl.handleInput`. Verify with vim-control tests:
  - Normal Space,`o`,`f` calls `openFilters`.
  - `Ctrl+F` in either mode does not call it.
  - Insert Space,`o`,`f` types ` of`.
- [x] 3.2 Remove `ctrl+f` from the dismiss keys in `filter-picker.ts`. Verify that `test/better-session-tree/filter-picker.test.ts` dismisses on Esc only, and add a case where `\x06` neither dismisses nor applies.
- [x] 3.3 Update `tree-dialog.test.ts` so it opens the picker with Space,`o`,`f` instead of `ctrlF`, and checks that `Ctrl+F` leaves the picker open. Verify that `bun test test/better-session-tree` passes.

## 4. Hints and documentation

- [x] 4.1 Update `TreeVimControl.hints()`:
  - Normal mode adds `gg/G` Top/Bottom, `␣j` Jump and `␣of` Filters, and removes `Ctrl+F`.
  - Insert mode removes `Ctrl+F`.

  Update the hint assertions in `vim-control.test.ts` (lines ~152–154) to match, and verify the test passes.
- [x] 4.2 Update `README.md` (key table around line 106 and the filter-picker section around lines 121–126) for `gg`/`G`, `<leader>j`, `<leader>of` and the PgUp/PgDn note for inline fullscreen. Remove the `Ctrl+F` mentions. Verify that `grep -n "Ctrl+F" README.md` returns nothing.
- [x] 4.3 Update `src/extensions/better-session-tree/codemap.md` (the `tree-vim-control.ts`, `tree-dialog.ts` and `transcript-jump.ts` roles, and the in-place jump in Data & Control Flow). Add a CHANGELOG entry with a **BREAKING** note for the `Ctrl+F` removal. Verify by reading both files.

## 5. Integration checks

- [x] 5.1 Run `bun test`, the typecheck (`bunx tsc --noEmit` or the package script), and `bunx biome check`, and verify all pass.
- [x] 5.2 Run `openspec validate improve-better-session-tree-keybindings --strict` and verify it passes.
- [x] 5.3 Manual check in fullscreen Pi, in both `inline` and `overlay` layouts:
  - `gg`/`G` move the selection.
  - `<leader>j` scrolls the transcript while the tree stays open, and the position persists after Esc.
  - `<leader>j` on an off-branch entry shows the notice.
  - `<leader>of` opens the picker.
  - `Ctrl+F` does nothing.
  - PgDn scrolls the transcript in inline layout.

## Workflow follow-up

- Archive the change after review, syncing the delta into `openspec/specs/better-session-tree/spec.md`.
