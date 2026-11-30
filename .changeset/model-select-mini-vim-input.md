---
"@0xkahi/pi-qol": minor
---

**Breaking:** Select Model now opens in Normal mode with a Mini Vim mode prefix. Press `i` to edit and use plain `j`/`k` to move down/up in Normal. In Insert, plain `j`/`k` type into the query; `Ctrl+J`/`Ctrl+K` move down/up without changing the query or leaving Insert. Enter selects in either mode. With default bindings, Esc returns to Normal before a second Esc dismisses. Usage is unchanged, and no pi-qol settings were added.
