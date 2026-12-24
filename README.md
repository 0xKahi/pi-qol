# pi-qol

> Quality-of-life extensions for [pi](https://github.com/earendil-works/pi).

A small collection of opt-in extensions that smooth out everyday pi usage. Today
it ships **`auto_session_name`** — automatic, opencode-style session titling,
**`model_select`** — an interactive model picker, **`context_view`** — a context
inspector, **`better_session_tree`** — a Vim-driven session browser, and
**`custom_footer`** — a compact configurable interactive footer.

## Installation

Install the package from npm:

```bash
pi install npm:@0xkahi/pi-qol
```

Then register it in your pi configuration so pi loads `./src/index.ts` as an
extension (see the `pi.extensions` field in `package.json`).

## Features

### `auto_session_name`

Automatically generates a short, human-readable title for a brand-new session from
its first user prompt or whitelisted custom message, using a cheap model call that
runs in the background and never blocks your turn (Pi >=1.2).

- **Non-blocking** — titles are generated asynchronously while the agent responds.
- **Fires once, early** — only until the session branch contains a user message
  or whitelisted custom message with text (image-only/blank messages don't count).
- **Custom triggers** — opt in to custom message types with
  `custom_message_whitelist`; only messages sent with `triggerTurn: true` can
  trigger naming. The default empty list allows only user prompts.
- **Smart guards** — skips sessions that already have a name, forked/child
  sessions, and empty prompts.
- **Model-flexible** — use a configured cheap model, or fall back to the active
  session model automatically.
- **Safe output** — strips `<think>` blocks, unwraps quotes, and truncates titles
  to 100 characters.

### `model_select`

Adds `/select-model`, an interactive model picker with fuzzy search, permanent
Favourites, ordered custom group tabs, provider filtering, and inline or overlay layouts.

- **quick access** to listed favourite models and user-defined favourite subsets
- **shared filtering** across Favourites, group, and Search tabs, using a single-line
  Mini Vim input from [pi-vim-keys](https://github.com/0xKahi/pi-vim-keys). A prefix
  shows the current mode (`N` for Normal, `I` for Insert) when space allows.
  There are no new pi-qol settings. The picker opens in Normal mode: press `i` to edit the query and plain
  `j`/`k` to move the highlight down/up. In Insert, plain `j`/`k` type into the
  query; `Ctrl+J`/`Ctrl+K` move the highlight down/up without leaving Insert or
  changing the query. Enter selects the highlighted model in either mode, unless
  your terminal sends the same LF byte for Enter and `Ctrl+J`. In that case,
  Insert treats LF as `Ctrl+J`; return to Normal mode, then press Enter to confirm.
  With default bindings, Esc returns to Normal with the query intact;
  another Esc closes without changing the model. Tab/Shift+Tab and section
  shortcuts still work in Insert mode.
- **bidirectional tab navigation** with Tab and Shift+Tab
- **provider filtering** for Search without removing models from favourite tabs
- **sections**: opens on Select Model; `Ctrl+L` switches to the next section and
  `Ctrl+H` to the previous (both wrap). `Ctrl+H` needs a terminal that reports it
  distinctly (Kitty, CSI-u, or modifyOtherKeys); otherwise it acts as Backspace.
  `Ctrl+L` works everywhere. Tab/Shift+Tab stay within the active section.
- **Usage**: `[Claude]` `[Codex]` `[OC-GO]` tabs show every subscription rate window,
  separated by blank lines, with a progress bar, used percentage, reset time,
  pace, and data freshness. The bars use the custom footer's bar style and colors
  (even if the custom footer is disabled), but always have 10 segments and keep
  text provider labels. Missing credentials and request failures are shown
  explicitly. Usage shares the footer cache and fetches only when visited; press
  `r` to refresh the active provider.
  Navigate rows with `j`/`k`, arrows, `gg`/`G`; `q` or Esc closes without changing
  the model. In Select Model, `q` types in the filter only in Insert mode.

allow keybindings with [pi-vim-keys](https://github.com/0xKahi/pi-vim-keys) with eventId of `pi.vimKeys.event:pi-qol.model_select`

### Better Session Tree

Enable `better_session_tree.enabled` (off by default), then run
`/better-session-tree` with no arguments in Pi's TUI. It opens inline by default;
set `better_session_tree.layout` to `overlay` for a centered overlay. Pi's
built-in `/tree` is unchanged.

```json
{
  "better_session_tree": {
    "enabled": true,
    "layout": "inline",
    "maxHeight": 0.4
  }
}
```

`maxHeight` caps the whole dialog, including its frame, search, status and
hints, at a fraction of the terminal's rows, rounded down. The default `0.4`
allows 16 rows in a 40-row terminal. Short lists use less, and the cap follows
terminal resizes. When rows run short, the dialog drops blank lines, the tab
label and the title, then the frame, hints and search. The selected entry, or
the empty message, always stays visible. If search or hints are missing in a
small terminal, raise `maxHeight`.

The **Better Session Tree** dialog opens on the current leaf, with the active
branch first and marked with `•`. Search uses a single-line Mini Vim input and matches every
whitespace-separated token, case-insensitively and in any order. The input
starts in Normal mode (`N`); Insert mode is marked `I`.

To bind the command with [pi-vim-keys](https://github.com/0xKahi/pi-vim-keys),
add this to its config, replacing `<key>` with the desired key or sequence:

```json
{
  "keybinds": {
    "<key>": "pi.vimKeys.event:pi-qol.better_session_tree"
  }
}
```

#### Better Session Tree keys

| Mode | Key | Action |
| --- | --- | --- |
| Both | `↑` / `↓`, `Ctrl+K` / `Ctrl+J` | Move selection up/down; wraps. |
| Both | `Ctrl+U` / `Ctrl+D` | Page the tree up/down by the visible entries; stops at the ends. |
| Both | `PgUp` / `PgDn` | Page the tree up/down; in inline fullscreen, scroll the transcript instead. |
| Both | Enter | Open the action menu for the selected entry. |
| Normal | `k` / `j` | Move selection up/down. |
| Normal | `gg` / `G` | Select the first/last visible entry without moving the query caret. |
| Normal | `<leader>j` (Space, `j`) | Jump to the selected message in the fullscreen transcript without closing the tree. |
| Normal | `<leader>of` (Space, `o`, `f`) | Open the filter picker. |
| Normal | `y` | Copy the selected entry's text; the tree stays open. In Visual mode or after a pending command such as `f`, `y` acts on the query instead. |
| Normal | `i` or `/` | Enter Insert mode. Other Vim editing keys act on the query. |
| Normal | `Ctrl+Left` / `Ctrl+Right` | Fold/unfold the selected branch, or move to the previous/next branch segment. |
| Normal | `Shift+L` / `Shift+T` | Edit the label / toggle label timestamps. Save a label with Enter (empty clears it); Esc cancels. |
| Normal | Esc | Close without navigating. If a Vim command is pending, cancel it instead. |
| Normal | `q` | Close without navigating. A pending Vim command (such as `f` or `r`) takes `q` as its argument instead. |
| Insert | Typing, `Ctrl+Left` / `Ctrl+Right` | Edit the query or move the caret by word. |
| Insert | Esc | Return to Normal with the query intact. |

In Normal mode, Space starts a leader chord and does not move the query caret.

#### Better Session Tree mouse

These gestures work in Pi's fullscreen mode, in both layouts. Regular mode is
keyboard-only.

| Target | Gesture | Action |
| --- | --- | --- |
| Search | Click | Move the query caret. |
| Search | Drag | Select query text in Visual mode; `y` then yanks it. |
| Search | Double-click / triple-click | Select the word / the whole query. |
| Entry row | Click | Select the entry without opening it. |
| Entry row | Wheel | Move the selection up/down; stops at the ends. |
| Entry row | Double-click | Same as Enter on that entry. With Pi's `branchSummary.skipPrompt` on, this can navigate immediately. |

Search gestures come from Mini Vim. Set `"mouse": false` in the pi-vim-keys
config to drag-select and copy the search text with Pi instead; row gestures
still work. The filter picker, label editor and action menu are keyboard-only.

In terminals that send LF for Enter, the tree treats LF as `Ctrl+J`. Use an
Enter binding that sends CR or a distinct encoded Enter to confirm.

**Filter picker.** The tree starts with Pi's configured tree filter.
In Normal mode, press Space, `o`, then `f` to open a picker above the tree with
`default`, `no-tools`, `user-only`, `labeled-only`, and `all`. An accent `→`
and accent text highlight the cursor row, and a success-coloured `✓` marks the
active mode. Use `j`/`k`, arrows, or
`Ctrl+J`/`Ctrl+K` to move; Enter applies the highlighted mode, clears folds,
and keeps the query.
Esc closes the picker without applying. Native `/tree` filter
shortcuts do not change this picker's filter.

**Action menu.** The menu uses the configured layout and shows the selected
entry as a tree row above the options. Use `j`/`k` or arrows to move, `gg`/`G`
to jump to the first/last option, and Enter to choose. For an entry other than
the current leaf, choose **No summary**, **Summarize**, or **Summarize with
custom prompt** to navigate there. When Pi's
`branchSummary.skipPrompt` setting is on, **Navigate here** replaces those
options and runs immediately if it is the only action. Esc from the menu
reopens the tree with its selection, filter, query, and folds intact. At the
current leaf, the only possible action is **Jump to message**; if unavailable,
the tree reports that you are already at that point.

**Jump to message** scrolls without moving the session leaf or changing the
editor. It is offered only in fullscreen mode for entries on the active branch
that can be matched unambiguously to a transcript component. This includes live
messages, tool output, and bash executions when they can be matched. Entries
hidden by compaction or with ambiguous matches (such as repeated live user text)
are not eligible. In Normal mode, `<leader>j` (Space, `j`) jumps in place in
both inline and overlay layouts, keeping the tree open with the same selection,
filter, and query. If a jump is unavailable, the tree shows a notice and stays
open. A successful jump from the action menu instead reopens the tree with the
jumped entry selected and the same filter, query, and folds.

**V1 limits:** Search matches are not highlighted. Esc cannot abort a branch
summarization once it starts.

### `custom_footer`

Replaces pi's built-in interactive footer with the same three-line layout, but
shows the current directory as an icon plus basename, supports hex color overrides,
can hide token/cache clusters, and adds a subscription-usage progress bar
for supported providers (Anthropic, OpenAI Codex, and OpenCode Go via model provider
`opencode-go`, not OpenCode Zen `opencode`).
OpenCode Go shows `5h`, `Week`, and `Month` windows and requires an `opencode-go`
entry of type `api_key` in `~/.pi/agent/auth.json`, with the secret in `key`;
`OPENCODE_API_KEY` alone is not used. Claude and Codex require OAuth entries.

- **Directory line** — optional inverse-styled agent badge followed by the
  directory icon + basename, with optional git branch and session name. The branch
  is shown as a rounded Nerd Font pill (plain ` (branch)` when color output is
  disabled). The badge is disabled by default. An optional small animated icon appears at the start of the line,
  before the badge if enabled. It animates only while Pi is working and shows its
  first frame when idle. It requires Kitty graphics support (e.g. Kitty, Ghostty,
  WezTerm, or Rex); otherwise, including inside tmux, no icon is shown and no space
  is reserved. `megamind` shows a front-facing smile while idle and loops a full 1.5-second rotation (15 frames at 100 ms) while Pi is working, returning to the smile when work settles. `pmux-bot-type` loops a typing animation (12 frames at 90 ms). `random` picks one of the eight icons (ruby, emerald, diamond, coin, dehumidifier, megamind, pearl, pmux-bot-type) at each session start.
  The footer loads only the selected icon, and only when it can display it.
  While frames load or if loading fails, the footer leaves out the icon without
  reserving space. A failed load can be retried in the next session.
- **Stats line** — cumulative input/output tokens, cache read/write/hit cluster,
  session cost (or `(sub)` when on a subscription), context-window usage, and the
  right-aligned model name (with provider prefix when multiple providers are
  available).
- **Subscription usage** — an 8-segment bar (`▰` filled, `▱` empty) plus percentage
  and reset time for the active subscription provider. The fill uses the theme's
  `success` color at 60% or less, `warning` above 60% through 80%, and `error` above
  80%, unless overridden in `custom_footer.colors`. On terminals with Kitty graphics
  support, a 2-column provider logo replaces the text label when it fits. Usage is
  fetched lazily and cached, refreshing
  at most once every 60 seconds per provider; auth/network failures simply hide
  the segment.

With the custom footer enabled, type `/pi-qol-footer-icon ` to see all choices.
Use any of the eight icon names listed above, `random` for a fresh pick, or
`off` to hide the icon and reclaim its space. For example:

```text
/pi-qol-footer-icon pmux-bot-type
/pi-qol-footer-icon random
/pi-qol-footer-icon off
```

The command works even if no icon is configured. It changes only the current
session and never writes configuration. The next session restores
`display.animatedIcon` (no icon if unset). `off` is command-only.

Known difference from pi's built-in footer: the `(auto)` compaction suffix is
omitted because extensions do not expose reliable live state for it.

## Configuration

`pi-qol` reads a JSON config file named `config.json` from two locations and merges
them (project overrides global):

| Scope   | Path                                                       |
| ------- | ---------------------------------------------------------- |
| Global  | `<agent-dir>/extensions/pi-qol/config.json`                |
| Project | `<cwd>/.pi/extensions/pi-qol/config.json` (trusted projects only) |


> Project config is only loaded when the project is trusted.

### Example

```json
{
  "$schema": "https://raw.githubusercontent.com/0xKahi/pi-qol/main/assets/config.schema.json",
  "auto_session_name": {
    "enabled": true,
    "custom_message_whitelist": [],
    "model": {
      "provider": "opencode",
      "modelId": "gpt-5-nano",
      "reasoning": "low"
    }
  },
  "model_select": {
    "enabled": true,
    "layout": "overlay",
    "favourite_label": "Pinned",
    "provider_filter": ["anthropic", "openai"],
    "groups": ["work", "fast"],
    "favourite": [
      {
        "provider": "anthropic",
        "modelId": "claude-sonnet-4-5",
        "groups": ["work", "fast"]
      }
    ],
    "hide_tabs": { "groups": false, "search": false }
  },
  "context_view": {
    "enabled": true,
    "layout": "inline",
    "auto_probing": true
  },
  "better_session_tree": {
    "enabled": true,
    "layout": "inline",
    "maxHeight": 0.4
  },
  "custom_footer": {
    "enabled": true,
    "colors": {
      "directory": "#A78BFA",
      "modelName": "#60A5FA",
      "agentName": "#FBBF24",
      "gitBranchBg": "#444a73",
      "subUsageLow": "#22C55E",
      "subUsageMedium": "#EAB308",
      "subUsageHigh": "#EF4444"
    },
    "display": {
      "tokens": true,
      "cache": true,
      "agentName": true,
      "animatedIcon": "ruby",
      "subscriptionProviderIcon": "auto",
      "legacyUsageBar": false
    },
    "defaultAgentName": "DEFAULT"
  }
}
```

### Options

#### `auto_session_name`

| Key                        | Type       | Default | Description                                                                                                       |
| -------------------------- | ---------- | ------- | ----------------------------------------------------------------------------------------------------------------- |
| `enabled`                  | `boolean`  | `false` | Turn the auto session naming feature on.                                                                          |
| `custom_message_whitelist` | `string[]` | `[]`    | Allowed `customType` values for `pi.sendMessage(..., { triggerTurn: true })` runs. Empty means only user prompts. |
| `model`                    | `object`   | —       | Optional model used to generate titles. Falls back to the session model if omitted.                               |


#### `model`

| Key         | Type     | Description                                                            |
| ----------- | -------- | --------------------------------------------------------------------- |
| `provider`  | `string` | Model provider id (e.g. `anthropic`, `openai`).                       |
| `modelId`   | `string` | Model identifier as registered in pi's model registry.               |
| `reasoning` | `enum`   | One of `off`, `minimal`, `low`, `medium`, `high`, `xhigh`.            |


When `model` is set but cannot be found or authenticated, `pi-qol` automatically
falls back to the active session model and surfaces a warning notification.

#### `model_select`

| Key                    | Type       | Default  | Description                                               |
| ---------------------- | ---------- | -------- | --------------------------------------------------------- |
| `enabled`              | `boolean`  | `false`  | Turn the model picker on.                                 |
| `layout`               | `enum`     | `inline` | Picker layout: `inline` or `overlay`.                     |
| `favourite_label`      | `string`   | `Favourites` | Non-empty label for the permanent first tab.          |
| `provider_filter`      | `string[]` | `[]`     | Restrict Search models to these providers; favourite tabs are unaffected. |
| `groups`               | `string[]` | `[]`     | Ordered custom group tabs. Exact duplicate names use their first occurrence. |
| `favourite`            | `object[]` | `[]`     | Favourite models (`provider`, `modelId`, optional `groups`). |
| `favourite[].groups`   | `string[]` | `[]`     | Exact, case-sensitive group memberships for a favourite. Unknown names are ignored. |
| `hide_tabs.groups`     | `boolean`  | `false`  | Hide all custom group tabs.                               |
| `hide_tabs.search`     | `boolean`  | `false`  | Hide the Search tab. Favourites cannot be hidden.         |

The favourites tab is always first, even when empty, and uses `favourite_label`
as its display label. Unique groups follow in configured order, and Search is
last when visible. Use Tab to cycle forward and Shift+Tab to cycle backward
through visible tabs. A favourite can belong to multiple groups; group tabs
contain only resolved, authenticated favourites and preserve favourite order.
Duplicate favourite declarations remain first-entry-wins.

#### `context_view`

| Key       | Type      | Default | Description |
| --------- | --------- | ------- | ----------- |
| `enabled` | `boolean` | `false` | Enable the Context View capture and interface. |
| `layout`  | `enum`    | `inline` | Context View presentation: `inline` or centered `overlay`. |
| `auto_probing` | `boolean` | `true` | Turn the silent initial-capture probe on/off; ordinary turn capture remains enabled. |

### Context View

Context View is a fork of Dmitry Makarov's [pi-context-view](https://github.com/dimk90/pi-context-view), aligned with upstream v0.8.3 and adapted into one unified tabbed interface with Vim-friendly keybindings. **Context View requires Pi 0.87+** for system-inclusive capture. Enable it, then run `/context-view` with no arguments. The Usage tab opens first; Tab and Shift+Tab switch between Usage and Injections. Use `j`/`k` or arrows to move, `Ctrl+u`/`Ctrl+d` to move by a page, `gg`/`G` to jump to the beginning/end, Enter to preview, and Esc or `q` to return or close. By default it opens inline; set `context_view.layout` to `overlay` for a centered overlay. Other extensions can open the same view by emitting `pi.vimKeys.event:pi-qol.context_view`.

#### Context View keys

- **Injections filter**: `/` edits the filter; Tab/Shift+Tab toggles Name/Content mode while editing, Enter confirms, and Esc clears. Name matches retain subtrees; Content matches preview text. Matching is literal and case-insensitive.
- **Preview search**: `/` searches rendered text in injection and complete-content previews; Enter confirms, then `n`/`N` moves to the next/previous match with wrap-around. Esc clears while editing. To clear a confirmed filter or search, press `/` then Esc; outside editing, Esc goes back/closes. The Usage block stream itself does not bind `/`.
- **Copy**: `y` copies the selected injection item's raw text, a group's filter-visible content, a Usage category's chronological entries, the selected Usage block's full text, or the open preview's full raw content. Buffer/free rows have nothing to copy. Clipboard availability depends on the terminal/host; success, empty content, and failures produce a footer notice.
- **Usage percentages**: `p` switches category percentages between share of the context **window** (default) and estimated context **used**, when either denominator is positive. Used mode omits buffer/free percentages; the summary always uses the window. This is independent of `z` map zoom.

#### `better_session_tree`

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `enabled` | `boolean` | `false` | Enable the Better Session Tree command and Vim event. |
| `layout` | `enum` | `inline` | Tree layout: `inline` or centered `overlay`. |
| `maxHeight` | `number` | `0.4` | Cap on the whole dialog as a fraction of terminal rows, greater than 0 and at most 1. |

#### `custom_footer`

| Key                         | Type      | Default   | Description                                      |
| --------------------------- | --------- | --------- | ------------------------------------------------ |
| `enabled`                   | `boolean` | `false`   | Replace pi's built-in interactive footer.        |
| `display.tokens`            | `boolean` | `true`    | Show cumulative input/output token counts.       |
| `display.cache`             | `boolean` | `true`    | Show the custom cache read/write/hit cluster.    |
| `display.agentName`         | `boolean` | `false`   | Prefix the first line with a padded bold inverse agent badge. |
| `display.animatedIcon`       | `"ruby"` \| `"emerald"` \| `"diamond"` \| `"coin"` \| `"dehumidifier"` \| `"megamind"` \| `"pearl"` \| `"pmux-bot-type"` \| `"random"` | — | Show a small animated icon at the start of the first line. |
| `display.subscriptionProviderIcon` | `"auto"` \| `"none"` | `"auto"` | With `"auto"`, show a 2-column provider logo instead of the text label on Kitty-capable terminals when it fits. With `"none"`, always use text. |
| `display.legacyUsageBar`    | `boolean` | `false`   | Use the old 10-segment, provider-colored `█`/`░` bar in the footer and model picker. |
| `defaultAgentName`          | `string`  | `DEFAULT` | Agent name restored at the start of each session. |
| `colors.directory`          | `hex`     | —         | Color the directory icon and basename.           |
| `colors.modelName`          | `hex`     | —         | Color the right-aligned model name.              |
| `colors.agentName`          | `hex`     | —         | Agent badge foreground color before inversion.   |
| `colors.gitBranchBg`        | `hex`     | `#444a73` | `#RRGGBB` background for the git branch pill.    |
| `colors.subUsageLow`        | `#RRGGBB` (optional) | Theme `success` | Segmented bar fill at 60% usage or less. |
| `colors.subUsageMedium`     | `#RRGGBB` (optional) | Theme `warning` | Segmented bar fill above 60% through 80% usage. |
| `colors.subUsageHigh`       | `#RRGGBB` (optional) | Theme `error`   | Segmented bar fill above 80% usage. |
| `icons.directory`           | `string`  | nerd font | Glyph shown before the directory basename.       |
| `icons.cache`               | `string`  | nerd font | Glyph for the cache cluster.                     |
| `icons.cacheRead`           | `string`  | nerd font | Glyph for cache-read tokens.                     |
| `icons.cacheWrite`          | `string`  | nerd font | Glyph for cache-write tokens.                    |
| `icons.refresh`             | `string`  | nerd font | Glyph shown before the subscription reset time.  |

To restore the previous subscription usage look, set `"legacyUsageBar": true`
and `"subscriptionProviderIcon": "none"` in `custom_footer.display`.

When enabled, the badge has no brackets, uses bold and inverse styling, and adds
one styled padding space on each side of the name. One normal, unstyled space
separates the trailing badge padding from the directory. Names are trimmed and
sanitized. Names wider than ten terminal columns are rendered as their first ten
visible columns plus `...`; badge padding does not count toward that limit, and
wide Unicode characters are never split. Badge color precedence is a valid event
color,
`colors.agentName`, then pi's `accent` theme color. Event-selected names and
colors are session-scoped: every `session_start` restores `defaultAgentName` and
clears the event color.

Other extensions can update the current identity through pi's event bus:

```ts
pi.events.emit('pi.qol.event:set-agent-name', {
  agentName: 'Reviewer',
  color: '#FFFFFF', // optional; must be #RRGGBB
});
```

Invalid or empty names are ignored. A missing or invalid event color clears any
previous event color and uses the normal fallback precedence.

Project config shallow-merges each top-level section over global config. Arrays
replace lower-precedence arrays, so project `model_select.favourite` or
`model_select.groups` replaces the corresponding global array. Nested objects are
also replaced as values during that section merge; for example, a project
`hide_tabs` object replaces the global one, then omitted `groups` or `search`
fields receive their default of `false`.

## How it works

On `before_agent_start`, the `auto_session_name` extension checks a series of
guards before doing any work. It only proceeds when **all** of the following hold:

1. The feature is enabled in config.
2. The run starts with a non-empty user prompt, or a custom message whose
   `customType` is in `custom_message_whitelist` and whose text is non-empty
   (image blocks are ignored).
3. The session does not already have a name and is not a fork/child session.
4. The branch has no prior user messages or whitelisted custom messages with
   non-whitespace text. Blank or image-only messages are ignored, using the same
   text rule as step 2, so they never block a later message from naming the session.

Pi >=1.2 emits this event for both user and custom runs, before appending the
starting message to the branch. Non-whitelisted custom runs are skipped before
session guards and their messages do not block later naming.

If those pass, it resolves a model, generates a title via a dedicated
title-generation prompt, cleans the result, and persists it with
`pi.setSessionName()`. The work runs in a cancellable background task that is
aborted on session shutdown.

## Development

This project uses [Bun](https://bun.sh) and [Biome](https://biomejs.dev).

```bash
bun install        # install dependencies
bun run check      # biome fix + type-check
bun test           # run tests
bun run buildSchema # regenerate assets/config.schema.json from the zod schemas
```

### Project structure

```
src/
  index.ts                       # extension entry — lifecycle wiring only
  config-loader.ts               # loads + merges global/project config
  constants.ts                   # EXTENSION_ID
  schemas/                       # zod config schemas (full + partial)
  utils/                         # path + model-resolution helpers
  extensions/
    auto-session-name/           # the auto_session_name feature
    model-select/                # the model_select feature
    context-view/                # the context_view feature
    better-session-tree/         # the better_session_tree feature
    custom-footer/               # the custom_footer feature
scripts/                         # JSON schema generation
assets/config.schema.json        # generated config schema
```

## License

See repository for license details.

## Author

[0xKahi](https://github.com/0xKahi)
