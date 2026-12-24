# Tasks

## 1. Configurable tree height

- [x] 1.1 Add maxHeight to full and partial tree schemas, run `bun run buildSchema`, and verify generated bounds, 0.4 default, independent overrides and invalid inputs with config tests.
- [x] 1.2 Add compact fractional sizing to ModalDialog and document it in src/libs/modal/README.md. Test both frames, short content, tiny budgets and unchanged auto/half behavior in test/modal.
- [x] 1.3 Pass the cap through registration, selection flow and dialog reopens. Replace TreeTab's half-height calculation with available capacity including status. Test paging, filtering, empty state, selection visibility and resize from 40 to 30 terminal rows (16 to 12 total lines maximum) in both layouts.
- [x] 1.4 Update README.md with a validated inline config example and confirm it describes the whole-dialog limit and tiny-terminal behavior.

## 2. Copy shortcut

- [x] 2.1 Update TreeVimControl and footer hints. Verify Normal y copies once without closing, Ctrl+X no longer copies, and Insert typing, pending commands and Visual yanks reach Mini Vim in vim-control and dialog tests.
- [x] 2.2 Update the README shortcut table and verify copy is listed only for Normal y, matching the rendered hints.

## 3. Fullscreen mouse support

- [x] 3.1 Add opt-in region targeting and filter mouse forwarding to the shared modal contracts and document them in the modal README. Test translated bounds, screen coordinates, focus, capture through release, layer isolation, fallback and unchanged legacy routing.
- [x] 3.2 Connect tree search to Mini Vim. Test clicks, word and whole-query selection, drag across rows, and mouse-disabled host fallback in both layouts.
- [x] 3.3 Map primary clicks to rendered entry IDs and wheel deltas to bounded selection. Test scrolled, folded and filtered results, boundaries, non-entry clicks, picker and label editor isolation, and unchanged query and session.
- [x] 3.4 Route double-click through existing confirmation. Test a redraw between clicks, stale targets, exactly-once activation, menu cancellation and skip-prompt parity with Enter.
- [x] 3.5 Document fullscreen mouse gestures in README.md and verify the table distinguishes search selection, row selection and double-click confirmation.

## 4. Integration

- [x] 4.1 Run `bun test`, `bun run type-check` and `bun run lint`; verify all pass including modal self-containment and other dialog regressions.
- [x] 4.2 Smoke-test both layouts in fullscreen Pi with a long session: verify resize, search drag then Visual yank, wheel without transcript movement, row double-click and return from the menu. Confirm keyboard-only browsing in regular Pi.
