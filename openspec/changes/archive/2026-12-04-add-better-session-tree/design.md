# Design

## Context

See proposal.md for motivation and specs/better-session-tree/spec.md for behaviour. Facts that shape the approach (Pi 1.7.0):

- **Native selector internals are private.** `TreeSelectorComponent` is exported, but its `TreeList` holds filter mode, query, folds and flattening as TypeScript-private state (`pi-coding-agent/dist/modes/interactive/components/tree-selector.js:41-1016`). Neither the filter nor the query can be changed after construction.
- **Navigation exists only on command contexts.** `ctx.navigateTree(id, {summarize, customInstructions})` exists only on `ExtensionCommandContext`. On that path, Pi itself re-renders the transcript and fills an empty editor with the user-message text (`interactive-mode.js:1653-1670`). `navigateTree` throws while the agent is streaming.
- **Native select flow** (`interactive-mode.js:4837-4935`):
  1. The tree closes.
  2. A "Summarize branch?" selector opens; Esc there reopens the tree.
  3. A custom-instructions editor follows if chosen; cancelling it returns to the selector.
  4. Streaming is aborted.
  5. The session navigates.

  The selector is skipped when `SettingsManager.getBranchSummarySkipPrompt()` is on. The initial filter comes from `getTreeFilterMode()`. `SettingsManager` is exported.
- **`ModalDialog` routing.** When a mode-aware filter `control` is present, keys go: control → navigation scheme → `fallbackAction`. Anything left over is **ignored** and never reaches the tab (`src/libs/modal/modal-dialog.ts:225-258`). Layers that report `capturesInput()` receive raw keys first.
- **Mini Vim input in Normal mode** passes these keys through to the host: `j`, `k`, `t`, `T`, `H`, `J`, `K`, `L`, `/`, `?`, `n`, `N`, `q`, Space, digits, Tab, arrows, PgUp/PgDn and every Ctrl chord. It handles `h`, `l`, `g`/`gg`, `G`, `f`, `F` and the editing commands. A pending sequence swallows the next key. In Insert mode it handles every key except ↑/↓ (confirmed with the pi-vim-keys maintainer agent).
- **Transcript scrolling has no public API.** In fullscreen (`tui.mode === 'fullscreen'`), the transcript is a primary `ScrollView` built in `chat-viewport.js` around Pi's private document container. Message components carry the entry id as a public-but-undocumented `messageId` field (`interactive-mode.js:3338-3390`). `ScrollView.scrollTo(top, {disableFollow})` and `getContentWidth(width)` are public on the class. Only the active path, after the last compaction, is rendered.

## Goals / Non-Goals

**Goals:**
- Native-parity behaviour from a self-owned, unit-testable tree model.
- No changes to `modal-ui` requirements and no changes to Pi's `/tree`.
- Keep every use of Pi internals in one module that fails closed.

**Non-Goals:**
- Search-match highlighting and fuzzy matching (deferred).
- Aborting a running branch summary with Esc (the native editor hook is not reachable from extensions).
- Restoring queued follow-up messages to the editor when navigation aborts streaming (native-only behaviour).
- Persisting the chosen filter to Pi settings.

## Decisions

### 1. Port the tree logic instead of wrapping `TreeSelectorComponent`
Port the native `TreeList` behaviour into pure functions in `tree-model.ts`:
- flatten with active-branch-first ordering;
- connector and gutter prefixes;
- filter semantics;
- token search over searchable text;
- fold and visibility rules;
- per-entry display text.

`tree-tab.ts` renders the result.

- *Alternative: wrap the native component and drive it with synthetic keys.* Rejected. Its filter and query can't be set directly, it consumes every printable key, and Vim normal mode, the picker and jump can't be layered on top.
- *Alternative: reach into its private fields.* Rejected as more fragile than a port.
- Cost: about 600 lines of port. Parity is enforced by unit tests built on the native rules, cited by line in code comments.

### 2. Host the tree in a single-tab `ModalDialog` with a feature-local Mini Vim control
Reuse `presentModal` (inline or overlay layout), `ModalDialog`, `ListNavigator` (with `wrap: true`, as native selection wraps) and the default Pi keybindings scheme. The search line is a feature-local `TreeVimControl implements ModalFilterControl`, modelled on `model-select/mini-vim-filter.ts`.

Because `ModalDialog` drops keys the control leaves unhandled, the control is the routing point for every tree key. Its `handleInput` does this:

```
any mode   : Ctrl+J/K step, Ctrl+D/U & PgDn/PgUp page,
             Ctrl+F open picker, Ctrl+X copy           -> handle, return true
normal mode: Ctrl+Left/Right fold/unfold,
             Shift+L label, Shift+T timestamps         -> handle, return true
otherwise  : delegate to MiniVimInput
fallbackAction (normal): j -> step-forward, k -> step-back
onSubmit   : confirm selection (Enter, both modes)
handleEscape returns false in Normal -> dialog dismisses (Esc closes)
```

- `/` in Normal mode passes through Mini Vim, so the control maps it to `setMode('insert')`.
- *Alternative: change `ModalDialog` so leftover keys reach the tab when a control exists.* Rejected. It changes `modal-ui` behaviour for model-select too, for no gain.
- *Alternative: move the control into `src/libs/modal`.* Rejected. The library must import only Pi host packages, and `@0xkahi/pi-vim-keys` is not one.
- Extracting a shared Mini Vim control for model-select and the tree can come later.

### 3. Floating filter picker via `tui.showOverlay`
`Ctrl+F` shows a small `FilterPicker` component through the `tui` received by the `ctx.ui.custom` factory:
- `tui.showOverlay(picker, { anchor: 'center', width: 32 })`;
- the picker takes focus, and the tree keeps rendering underneath;
- Enter applies the filter through a callback; Esc or `Ctrl+F` closes;
- closing calls `handle.hide()`, which returns focus to the dialog, then requests a render.

The picker renders the spec's list (`->` marks the active mode, the highlight starts on it) with a bordered frame matching overlay styling.

- *Alternative: a `ModalLayer` inside the dialog.* Rejected. Layers replace the body, but the request is a floating picker that keeps the tree visible.
- In `overlay` layout, Pi's overlay stack places the picker above the tree overlay.

### 4. Action menu after closing, mirroring native control flow
The menu is a feature-local `action-menu.ts` (not `ctx.ui.select`): `presentModal` with the configured layout, a `ModalDialog` titled with the menu title, a header showing the selected entry's tree row (reusing the tree row renderer), and a `ListTab` of options under `VimNavigationScheme` (`j`/`k`, arrows, `gg`/`G`, Enter, Esc). Choosing Jump to message scrolls, then reopens the tree from the snapshot (selection = jumped entry).
The tree dialog resolves with `{ entryId, snapshot }`, where the snapshot holds the selected id, filter, query and fold set. Then `runSelectFlow` runs:

```
eligible = jump.canJump(entryId)        (Decision 6)
options  = nav options (unless entry is the current leaf)
           + "Jump to message" (if eligible)
           (skip-prompt setting: nav options -> ["Navigate here"])
0 options                   -> notify "Already at this point"
1 option, nav-only, skip    -> navigate immediately
otherwise ctx.ui.select(...)
  Esc      -> reopen tree from snapshot
  custom   -> ctx.ui.editor(...); cancel -> back to menu
  jump     -> jump.scrollTo(entryId)
  navigate -> if !ctx.isIdle(): ctx.abort(); await ctx.waitForIdle()
              ctx.navigateTree(entryId, { summarize, customInstructions })
```

- Pi already handles transcript refresh and the user-message editor prefill on the extension `navigateTree` path.
- Errors are reported through `ctx.ui.notify`.
- Settings are read on each open via `SettingsManager.create(ctx.cwd)`.

### 5. Vim event follows the shared pattern, routed through the command
model-select (`src/extensions/model-select/index.ts:82-115`) and context-view (`src/extensions/context-view/index.ts:130-154`) share one activation pattern:

```
session_start     --> latestCtx = ctx
/command handler  --> latestCtx = ctx; open(ctx)
vim event         --> if enabled && canPresent(latestCtx): open(latestCtx)
```

This feature keeps that pattern: the same `latestCtx` caching, the same lazy registration and the same `enabled`/`canPresent(latestCtx)` guards. It changes only the event's final step:

```
vim event --> guards --> pi.getCommands() has 'better-session-tree'?
          --> pi.sendUserMessage('/better-session-tree', { expandPromptTemplates: true })
          --> command handler: latestCtx = ctx; open(ctx)
```

**Why it differs:** event and `session_start` handlers receive `createContext()` (`core/extensions/runner.js:627`). `navigateTree` is added only by `createCommandContext()` (`runner.js:738-761`). So a cached `latestCtx` can open the tree but usually cannot navigate. Model-select and context-view don't hit this, because `pi.setModel` and read-only views need no command context.

Pi runs extension commands at the very start of `AgentSession.prompt`, even while streaming, and returns before any user message is created (`agent-session.js:1704-1720, 1791-1812`).

**Effect on the editor:**
- Every editor clear in Pi lives in the editor's own submit handler (`interactive-mode.js:2705+`), so the user's unsent draft is untouched.
- Nothing reaches the transcript, the session or the model.
- A later navigation to a user message fills in its text only when the editor is empty, so an existing draft wins.

- *Alternative: cache a command context.* Rejected. None exists until the command is first run, and a cached one can go stale.
- *Alternative: a read-only event path, i.e. call `open(latestCtx)` directly and offer navigation only when `latestCtx` happens to be a command context.* Rejected. Navigation from the vim key would work only sometimes.
- *Alternative: open directly, and dispatch the command with the entry id as arguments only when navigating.* Rejected. It adds a public argument surface and contradicts the argument-free command.
- The `getCommands` guard keeps the event from sending `/better-session-tree` to the model as text if the command name is missing.

### 6. Transcript jump isolated in `transcript-jump.ts`
The module's API is `canJump(tui, entryId)` and `scrollTo(tui, entryId)`, both returning `false` or `undefined` instead of throwing:
1. Require `tui.mode === 'fullscreen'`.
2. Find the primary transcript `ScrollView` by a bounded duck-typed walk from `tui.layoutRoot` (see spike findings below): an object with `primary === true` and functions `scrollTo` and `getContentWidth`. Duck typing avoids `instanceof` failures if two copies of pi-tui are loaded.
3. Take its document child and find the first descendant (bounded depth) whose `messageId === entryId`.
4. Offset = the sum of `render(contentWidth).length` over the preceding siblings at every level, with `contentWidth = scrollView.getContentWidth(terminal.columns)`.
5. Call `scrollTo(offset, { disableFollow: true })`, then `tui.requestRender()`.

Eligibility is "the lookup succeeds now". That covers fullscreen-only, active-path-only, compaction and no-own-message with one rule. The jump runs after the tree and menu close, so the transcript reflects the current layout. The `tui` reference is captured from the tree's custom factory.

#### Spike findings (1.1, static analysis of Pi 1.7.0; live check pending)
- **Access:** the `tui` from `ctx.ui.custom` is a Proxy to the live `TuiAltScreen` (`interactive-mode.js:464`, `tui-renderer.js:37-66`). Check `tui.mode === 'fullscreen'`. `tui.children` does **not** contain the transcript. Walk the private `tui.layoutRoot` (`tui-alt-screen.js:52,150-156`) using the layout-node protocol `Symbol.for('@earendil-works/pi-tui/layout-node')` (`layout-node.js:1`): a VStack yields `{type:'vstack', entries}`, a ScrollView yields `{type:'scroll', component, state}` (`scroll-view.js:191-193`). Accept `state.primary === true` with a `scrollTo` function.
- **Document:** `scroll.component` is `documentContainer` = `[headerContainer, loadedResourcesContainer, chatContainer]` (`interactive-mode.js:468-472`). Messages are **grandchildren**, under `chatContainer`. Offset = sum of `render(contentWidth).length` over all preceding siblings at each level, recursing into the matching container. `contentWidth = scroll.getContentWidth(tui.terminal.columns)`. Containers add no gaps; spacing is explicit `Spacer` siblings, counted by the sum.
- **Match:** first component with `messageId === entryId`. `messageId` is the session entry id, set on user, skill-invocation, assistant, displayed custom, compaction-summary and branch-summary components built by `renderSessionEntries`. Bash, tool, custom-entry and notice components never carry it.
- **Live components:** components created live in the current process have no `messageId` until a rebuild. Follow-up matching (first rule that applies wins, fail closed on ambiguity):
  1. `component.messageId === entryId`.
  2. assistant: `component.lastMessage === entry.message` (same object reference, live and rebuilt).
  3. toolResult: a `ToolExecutionComponent` (`toolName` + `toolCallId`) with `toolCallId === message.toolCallId`; works live and rebuilt (`tool-execution.js:20-21`, `interactive-mode.js:3456,3107`).
  4. bashExecution: the nth `BashExecutionComponent` with equal `command`/`exitCode`, n = the entry's rank among same-keyed bash entries on the rendered path; fail closed if counts differ.
  5. user without `messageId`: the single component without `messageId` whose `text` equals the message text; fail closed if not unique.
- **After a jump** the tree reopens from the snapshot with the jumped entry selected; the viewport `scrollTop` is kept, so the message stays at the top while the inline dialog occupies the dock.
- **Scroll:** `scrollTo` clamps against the last layout's metrics, which are stale right after the dialog closes. Call `tui.renderNow()` first, then `scrollTo(offset, { disableFollow: true })`, then `tui.requestRender()`.

- *Alternative: OSC 133 prompt jumps.* Rejected. They're private, and they only reach user prompts.
- *Alternative: wait for an upstream `scrollToEntry` API.* Not available now. The module is shaped so it can switch to that API later.

### 7. Feature wiring follows context-view
The wiring copies context-view:
- `src/schemas/better-session-tree.config.schema.ts` with `enabled` (default `false`) and `layout` (`inline`/`overlay`, default `inline`), plus the partial schema;
- sections added to `config.schema.ts`, and a getter on `ConfigLoader`;
- a `better_session_tree` entry in `SUB_EXTENSION_IDS`;
- `constants.ts` holding `COMMAND_NAME` and `PI_VIM_KEY_EVENT_ID`;
- `registerBetterSessionTree(pi, configLoader)` in `src/index.ts`.

## Risks / Trade-offs

- **Pi internals for jump may change** (`messageId`, the ScrollView layout, the document container). → Everything lives in one module, eligibility fails closed and hides the option, and unit tests cover a fake component tree. A spike task checks the walk against the live TUI before the feature is built on it.
- **Native parity drift**: the port may diverge from future Pi versions. → Comments cite native line numbers, unit tests encode the native rules, and the tests are re-checked when the Pi peer version is bumped.
- **Offset accuracy**: summing child render heights assumes the document is a plain vertical stack without extra spacing. → The spike checks this. If spacing exists, include those rows in the sum. The worst case is landing a few rows off, never a crash.
- **`Ctrl+D`/`Ctrl+U` claimed in Insert mode** removes Mini Vim's delete-forward and delete-to-start while typing. → Accepted. Normal-mode `x`/`dd` cover these edits for a short query.
- **A pending Vim key swallows the next key** (`g` then `j` does not move). → Accepted. This matches Mini Vim behaviour elsewhere in pi-qol.
- **Branch summarization cannot be aborted with Esc**, unlike native. → Accepted for v1 and documented in the README.
- **The event path relies on `sendUserMessage` running commands.** → The `getCommands` guard prevents leaking text to the model, and a test covers the guard.

## Migration Plan

This is a new opt-in feature, disabled by default, so no migration is needed. To roll back, set `better_session_tree.enabled: false`. Users bind the event in pi-vim-keys config (`"<key>": "pi.vimKeys.event:pi-qol.better_session_tree"`).

## Open Questions

- The exact width and border styling of the filter picker, and the wording of the action-menu title, can be tuned during implementation without changing the spec.
