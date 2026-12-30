# @0xkahi/pi-qol

## 1.7.15

### Patch Changes

- ff58ad6: Add `glass` as an animated footer icon, available by name or through random selection.

## 1.7.14

### Patch Changes

- 7729031: Add the `ippon-seo-nagi` animated footer icon with tighter framing for each pose in the judo throw.

## 1.7.13

### Patch Changes

- 93b2442: Add `earth` and `sun` as animated footer icons and include them in `random` selection.
  
  **Breaking:** Remove the `coin`, `dehumidifier` and `pmux-bot-type` icons. If `custom_footer.display.animatedIcon` still uses one of these names, the whole pi-qol configuration file is rejected. Change it to `ruby`, `emerald`, `diamond`, `megamind`, `pearl`, `earth`, `sun` or `random`, or remove the setting.

## 1.7.12

### Patch Changes

- 9584ecb: Improve Better Session Tree:
  
  - Cap the whole dialog with `better_session_tree.maxHeight`, a fraction of the terminal's rows. The default is `0.4`; raise it to show more entries.
  - Copy the selected entry with `y` in Normal mode. This replaces `Ctrl+X`, which no longer copies.
  - Use the mouse in fullscreen mode: click or drag in search, click a row to select it, scroll to browse, and double-click for the same result as Enter.

## 1.7.11

### Patch Changes

- fa9f86d: Add the `pmux-bot-type` animated footer icon and `/pi-qol-footer-icon` with autocomplete. Choose an icon, pick `random`, or turn it `off` for the current session without changing your configuration.

## 1.7.10

### Patch Changes

- 575ca98: Add `pearl` as an animated footer icon and include it in `random` selection.

## 1.7.9

### Patch Changes

- 04f0e62: Fix animated footer icons disappearing in fullscreen on terminals such as Ghostty when Pi measures the footer before displaying it.

## 1.7.8

### Patch Changes

- a6fd9d7: Load only the selected animated footer icon when it can be displayed, avoiding unused frame imports at startup. The footer stays usable while frames load or if loading fails.

## 1.7.7

### Patch Changes

- acfdbcb: Add `megamind` to the custom footer’s `display.animatedIcon` options and random selection. It smiles while idle and rotates every 1.5 seconds while Pi is working.

## 1.7.6

### Patch Changes

- 0b64a85: Fix footer icons disappearing on Kitty-compatible terminals and lingering after the footer is hidden. Use native animation where supported to reduce flicker, and stop animation timers when icons cannot be displayed.

## 1.7.5

### Patch Changes

- 58a4b6c: Add `dehumidifier` as an animated custom footer icon and include it in `random` selection.

## 1.7.4

### Patch Changes

- 0548b2f: Share the subscription usage cache across pi sessions to avoid 429 rate limits: per-provider cache files under `<agentDir>/extensions/pi-qol/usage-cache/`, a cross-process fetch lock with stale takeover, a 60 s TTL measured from the last attempt by any session, and a 15 s minimum interval for manual `r` refreshes.

## 1.7.3

### Patch Changes

- a4a4fa3: Subscription usage now defaults to a segmented `▰`/`▱` bar whose fill changes color as usage approaches the limit. The footer uses eight segments and shows a compact provider logo in place of the text label on Kitty-capable terminals when it fits. The model picker's Usage section uses the same bar style and colors, with ten segments and text labels.
  
  Override the theme's success, warning, and error colors with `custom_footer.colors.subUsageLow`, `subUsageMedium`, and `subUsageHigh`. To restore the old provider-colored bar and footer text label, set `legacyUsageBar: true` and `subscriptionProviderIcon: "none"` under `custom_footer.display`.

## 1.7.2

### Patch Changes

- d2980dd: Custom footer: render the git branch as a rounded Nerd Font pill with a configurable `colors.gitBranchBg` background (default `#444a73`); falls back to plain ` (branch)` when color output is disabled.

## 1.7.1

### Patch Changes

- cebcb4f: Better Session Tree: In Normal mode, use `gg`/`G` to select the first/last visible entry, `q` to close the tree, and `<leader>j` (Space, `j`) to jump to the selected message in the fullscreen transcript without closing the tree. Ineligible jumps show a notice. Space is now a leader key and no longer moves the query caret in Normal mode.
  
  **BREAKING:** `Ctrl+F` no longer opens or dismisses the filter picker. Use `<leader>of` (Space, `o`, `f`) in Normal mode to open it and Esc to dismiss it.
  
  In inline fullscreen, `PgUp`/`PgDn` scroll the transcript; use `Ctrl+D`/`Ctrl+U` to page the tree.

## 1.7.0

### Minor Changes

- 9cc371c: Add opt-in Better Session Tree (`/better-session-tree`), a Vim-driven session browser with inline and overlay layouts. Search and filter entries, fold branches, and label or copy messages without changing Pi's built-in `/tree`. Navigate with or without a branch summary, or jump to an eligible fullscreen transcript message without changing the session leaf.

## 1.6.0

### Minor Changes

- 39f5870: **Breaking:** Select Model now opens in Normal mode with a Mini Vim mode prefix. Press `i` to edit and use plain `j`/`k` to move down/up in Normal. In Insert, plain `j`/`k` type into the query; `Ctrl+J`/`Ctrl+K` move down/up without changing the query or leaving Insert. Enter selects in either mode. With default bindings, Esc returns to Normal before a second Esc dismisses. Usage is unchanged, and no pi-qol settings were added.

## 1.5.1

### Patch Changes

- 2ce5b15: feat(custom-footer): add a spinning `coin` option to `display.animatedIcon` (`ruby` | `emerald` | `diamond` | `coin` | `random`). `random` now picks from all four built-in icons at each session start.

## 1.5.0

### Minor Changes

- bf2fb6f: feat(custom-footer): optional animated gem icon (`display.animatedIcon`: `ruby` | `emerald` | `diamond` | `random`) at the start of the footer's first line. Renders via the Kitty graphics protocol (Kitty, Ghostty, WezTerm, Rex; nothing shown under tmux), animates only while Pi is working, and shows a static first frame when idle.

## 1.4.2

### Patch Changes

- bde4aef: ci: publish via npm trusted publishing

## 1.4.1

### Patch Changes

- 5ce5198: Align Context View with upstream pi-context-view v0.8.3 while retaining frozen Initial capture and Vim-friendly navigation. Requires Pi 0.87+ for system-inclusive capture. Improve silent-probe safety, normalized wheel input, hidden-tool exclusion, and per-path extension attribution.

  Add `/` Injections filtering and preview search, `n`/`N` wrapped search navigation, `y` clipboard copy with result notices, and `p` Usage window/used percentage switching. Add `context_view.auto_probing` (default `true`) to turn the silent initial-capture probe on/off.

## 1.4.0

### Minor Changes

- a5ab758: Add OpenCode Go (`opencode-go`) subscription usage: a new `[OC-GO]` Usage tab in the model selector and an OC-GO footer segment with 5h, Week, and Month windows from the OpenCode Go status API (color `#00ADD8`). OpenCode Go reads an `api_key` entry from `auth.json`, while Claude and Codex still require `oauth` entries. `opencode-go` models now show ` (sub)` in the footer cost. OpenCode Zen (`opencode`) is unchanged.

### Patch Changes

- fdb6b9f: Switch model selector sections with Vim-style keys: `Ctrl+L` moves to the next section and `Ctrl+H` to the previous one, both wrapping. `Ctrl+]` and `Ctrl+[` no longer switch sections. `Ctrl+H` needs a terminal that reports it as its own key (Kitty, CSI-u, or modifyOtherKeys); otherwise it stays Backspace. The section hint now reads `^L/^H Section`.

## 1.3.0

### Minor Changes

- 00988bf: auto_session_name: support naming sessions from extension custom messages (Pi >=1.2)

  - Handle the Pi >=1.2 `before_agent_start` user/custom event union. User prompts work as before; custom messages sent with `pi.sendMessage(..., { triggerTurn: true })` can now trigger naming.
  - New `auto_session_name.custom_message_whitelist` option (`string[]`, default `[]`). Only custom messages whose `customType` is listed can name a session; the empty default keeps the previous user-prompt-only behavior.
  - Naming text is taken from the trimmed prompt, or from a whitelisted custom message's text blocks (images ignored). Blank or image-only messages never trigger naming.
  - Fix: blank, whitespace-only, or image-only opening messages no longer permanently block naming. Only earlier user/whitelisted custom messages that contain text count as "already started".
  - Fix: project/global partial configs no longer inject a default whitelist that could overwrite the other layer when merged.
  - Remove the dead, commented-out `message_start` naming attempt.
  - Dev: bump Pi packages to `^1.3.0` and TypeScript to `^7`.

## 1.2.0

### Minor Changes

- d02040e: `/select-model` now opens a sectioned modal with **Select Model** and **Usage** sections. Switch sections with `Ctrl+]` / `Ctrl+[`; `Tab` still cycles tabs within a section.

  The Usage section shows every Claude and Codex subscription rate window. Each window has a progress bar, the used percentage, the time until reset, and a pace indicator (`on pace` / `ahead` / `limit`). The section also shows live "updated N ago" and reset countdowns, a `refreshing…` state, and a clear message when there is no data (not logged in, expired auth, request or network failure); `r` refreshes. The footer and the Usage section share one usage cache, OAuth tokens are resolved through Pi so expired tokens get refreshed, and the footer keeps showing the last good usage after a temporary fetch failure.

  **BREAKING:** `custom_footer.colors.anthropicUsage` and `custom_footer.colors.codexUsage` were removed. Usage colors are now fixed per provider (Claude `#D97706`, Codex `#10B981`). Configs that still set these keys load normally; the keys are ignored.

## 1.1.3

### Patch Changes

- 011c9c7: Fix custom footer usage reporting: include usage, tool-result, branch-summary, and compaction entries in session totals; only mark subscription-backed OAuth providers as `(sub)`; keep cached Anthropic usage on failed responses; and add a 10s timeout to subscription usage requests so a hung fetch no longer blocks refreshes.

## 1.1.2

### Patch Changes

- 935a321: improve workmux extension

## 1.1.1

### Patch Changes

- cf6dec5: upgrade pi deps to v0.87.0

## 1.1.0

### Minor Changes

- a51fc83: updated pi to 0.86.1 and updated context view to match pi-context-view 0.6.0

## 1.0.6

### Patch Changes

- 7ce26ca: added custom agentName to footer

## 1.0.5

### Patch Changes

- 1810591: improve context-view based on dimk90/pi-context-view v0.4.3 fork

## 1.0.4

### Patch Changes

- ed514ae: added workmux extension

## 1.0.3

### Patch Changes

- e015d46: increase pi version to v0.84.0
- a805c4a: fix auto_session_name empty user messages

## 1.0.2

### Patch Changes

- 3bc67d4: moved layout handling to its own component

## 1.0.1

### Patch Changes

- 5c0b97e: refactor: extract shared modal library (`src/libs/modal/`) powering the model-select and context-view dialogs — standardized tab strip, navigation schemes, preview layers, and help footers; no behavior change intended

## 1.0.0

### Major Changes

- 0fc6f1a: added pi context view extension

## 0.1.1

### Patch Changes

- 490308c: added default model reasoning for model select

## 0.1.0

### Minor Changes

- c60b7e9: added grouping to model_select

## 0.0.6

### Patch Changes

- fb6e04c: use dye package instead of crayon

## 0.0.5

### Patch Changes

- 3257e0d: added filter search on model-select

## 0.0.4

### Patch Changes

- a137e94: fix config schema to allow optional properties

## 0.0.3

### Patch Changes

- 8d098bb: added custom-footer extension

## 0.0.2

### Patch Changes

- 1d43976: added model-select

## 0.0.1

### Patch Changes

- 1e6b956: added auto session name extension
