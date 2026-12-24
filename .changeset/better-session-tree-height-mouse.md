---
"@0xkahi/pi-qol": patch
---

Improve Better Session Tree:

- Cap the whole dialog with `better_session_tree.maxHeight`, a fraction of the terminal's rows. The default is `0.4`; raise it to show more entries.
- Copy the selected entry with `y` in Normal mode. This replaces `Ctrl+X`, which no longer copies.
- Use the mouse in fullscreen mode: click or drag in search, click a row to select it, scroll to browse, and double-click for the same result as Enter.
