# Proposal

## Why

Better Session Tree is Vim-driven, but it lacks the most common Vim list motions (`gg`, `G`) and needs two round-trips through the action menu to jump the transcript to an entry. `@0xkahi/pi-vim-keys` v2.0.1 lets a Mini Vim host intercept Normal-mode sequences and register `<leader>` keybinds, so the tree can now offer Vim-native shortcuts and replace the `Ctrl+F` chord with a leader binding.

## What Changes

- `gg` in Normal mode moves the tree selection to the first visible row; the query caret does not move.
- `G` in Normal mode moves the selection to the last visible row when no Vim sequence is pending (`fG`, `rG` and similar still reach Mini Vim).
- `<leader>j` (leader is Space) in Normal mode scrolls the fullscreen transcript to the selected entry **in place**: the tree stays open with the same selection, filter and query. The transcript scrolls behind the tree in both `inline` and `overlay` layouts. If the entry is not eligible, the tree shows a notice and stays open. Jump to message stays in the Enter action menu.
- `q` in Normal mode closes the tree (unless a Vim command is pending).
- `<leader>of` in Normal mode opens the floating filter picker.
- **BREAKING**: `Ctrl+F` no longer opens or dismisses the filter picker; the picker cannot be opened from Insert mode. Esc still dismisses it.
- Space no longer acts as a Mini Vim motion in Normal mode; a Space chord followed by an unbound key is cancelled and that key is consumed (Mini Vim's pending-key behaviour).
- Footer hints show `gg/G`, `␣j` and `␣of` in Normal mode and drop `Ctrl+F` from both modes.
- Spec clarification: in inline fullscreen layout, `PageUp`/`PageDown` are consumed by Pi's transcript viewport (they scroll the transcript) before reaching the tree; `Ctrl+D`/`Ctrl+U` remain the tree's page keys everywhere. No code change for this.

## Capabilities

### New Capabilities

_None._

### Modified Capabilities

- `better-session-tree`: adds first/last selection motions, an in-place Jump to message leader binding, moves the filter picker to `<leader>of` (removing `Ctrl+F`), updates mode-aware key hints, and clarifies `PageUp`/`PageDown` routing in inline fullscreen.

## Impact

- `src/extensions/better-session-tree/tree-vim-control.ts`: Mini Vim `keybinds`, `interceptNormalSequence`, host-side `G`, removal of `Ctrl+F`, hints.
- `src/extensions/better-session-tree/tree-dialog.ts`: new `first`/`last`/`jump` actions wired to `TreeTab` and `transcript-jump`; filter picker no longer closes on `Ctrl+F`.
- `src/extensions/better-session-tree/filter-picker.ts`: drop `Ctrl+F` dismissal.
- `src/extensions/better-session-tree/transcript-jump.ts`: reused as-is from inside the mounted dialog.
- Tests in `test/better-session-tree/`, `codemap.md`, README/CHANGELOG key tables.
- Dependency: requires `@0xkahi/pi-vim-keys` `^2.0.1` (already declared).
