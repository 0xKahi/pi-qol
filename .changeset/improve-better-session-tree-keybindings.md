---
"@0xkahi/pi-qol": patch
---

Better Session Tree: In Normal mode, use `gg`/`G` to select the first/last visible entry, `q` to close the tree, and `<leader>j` (Space, `j`) to jump to the selected message in the fullscreen transcript without closing the tree. Ineligible jumps show a notice. Space is now a leader key and no longer moves the query caret in Normal mode.

**BREAKING:** `Ctrl+F` no longer opens or dismisses the filter picker. Use `<leader>of` (Space, `o`, `f`) in Normal mode to open it and Esc to dismiss it.

In inline fullscreen, `PgUp`/`PgDn` scroll the transcript; use `Ctrl+D`/`Ctrl+U` to page the tree.
