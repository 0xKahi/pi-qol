# Design

## Context

- `TreeVimControl` (`tree-vim-control.ts`) is the tree's `ModalFilterControl`. `ModalDialog.handleInput` (`src/libs/modal/modal-dialog.ts:206`) offers every key to the control first; unhandled keys fall to the navigation scheme, then `fallbackAction` (Normal `j`/`k`).
- Today the control handles tree chords itself and passes everything else to `MiniVimInput.handleInput`, so `gg`/`G` move the query caret and Space is a caret motion.
- `@0xkahi/pi-vim-keys` v2.0.1 (`docs/pi-mini-vim.md`, `src/mini/types.ts`) adds three `createInput` options/methods:
  - `keybinds: Partial<Record<'<leader>…' | 'mod+key', () => boolean | void>>`. The leader is fixed to Space; a chord is the leader plus 1–2 keys; handlers run only in Normal mode and a `false` return lets the completing key fall through.
  - `interceptNormalSequence({ leader, seqKey }) => boolean`, which fires for built-in sequences only (`gg`, `ge`, `dd`, `yy`, `f<c>`, `F<c>`, `r<c>`). Returning `true` consumes the sequence before the engine's motion runs.
  - `getPendingKey(): { leader, seqKey? } | null`.
- `G` is a single-key motion and cannot be intercepted or declared as a keybind (Zod rejects it).
- The Jump to message path lives in `select-flow.ts`. It runs `transcript-jump.canJump/scrollTo` only after the tree and action menu close.
- Host investigation (pi-tui `scroll-view.js`, `tui-alt-screen.js`, pi-coding-agent `interactive-mode.js`) found:
  - Inline custom UI replaces the dock editor slot under the transcript `ScrollView`. Overlays are composited over a transcript that is re-laid-out on every frame.
  - `scrollTo(offset, { disableFollow: true })` clamps against metrics refreshed at render time.
  - Nothing resets the scroll position on dialog re-render, focus or input.
  - `tui.renderNow()` is a synchronous, re-entrancy-safe full render.

## Goals / Non-Goals

**Goals:**
- Use the v2.0.1 Mini Vim APIs rather than pre-parsing multi-key sequences in the host.
- Make the in-place jump reuse `transcript-jump.ts` unchanged, keeping its fail-closed behaviour.
- Keep `TreeVimControl` free of transcript knowledge: it only raises tree actions.

**Non-Goals:**
- A which-key popup for leader chords, or a configurable leader key (Mini Vim fixes it to Space).
- Setting `capturesViewportInput` on the tree dialog. PgUp/PgDn keep scrolling the transcript in inline fullscreen; this is only documented in the spec.
- Changing the Enter action menu or `select-flow.ts`.
- Scrubbing the transcript on every `j`/`k` step (auto-follow selection).

## Decisions

### 1. Bindings are declared through Mini Vim options in `createTreeVimControl`
`createInput` receives:
- `keybinds: { '<leader>j': actions.jump, '<leader>of': actions.openFilters }`
- `interceptNormalSequence: s => s.leader === 'g' && s.seqKey === 'g' ? (actions.move('first'), true) : false`

`TreeVimActions.move` widens to include `'first' | 'last'`. `TreeTab.handleNavigation` already implements both.

- Alternative: parse `g`, `g` and Space chords in `TreeVimControl.handleInput` with our own pending state. Rejected because it duplicates Mini Vim's sequencer and fights its pending and Esc semantics.
- No `<leader>o` binding may ever be added, because chords complete on the first exact match and it would shadow `<leader>of`.

### 2. `G` is intercepted host-side, guarded by pending state
In `TreeVimControl.handleInput`, in Normal mode, before delegating: if `data === 'G'` (or `shift+g`) and `input.getPendingKey() === null`, call `actions.move('last')` and consume the key.

The guard keeps `fG`, `FG`, `rG` and `<leader>G` working. This mirrors the existing host-side handling of `L`/`T`.

### 3. In-place jump is owned by `tree-dialog.ts`
`tree-dialog` adds a `jumpSelected()` action:
- It reads `tab.selectedRow`.
- It builds a `TranscriptJumpTarget` from `ctx.sessionManager.getEntry` and `buildContextEntries`, both available on `ReadonlySessionManager`.
- It calls `scrollTo(tui, target)`. On `false`, it shows `dialog.showNotice('Cannot jump to this message', 'warning', 3000)`.

`readJumpTarget` moves from `select-flow.ts` into `transcript-jump.ts` (taking a session-manager-like argument) so both callers share it. `createTreeDialogOpener` gains an optional injected `jump` (defaulting to `transcript-jump`) for tests.

- `scrollTo` alone is enough: it already calls `renderNow()` to refresh viewport metrics and returns `false` outside fullscreen or when the entry is ambiguous. No separate `canJump` pre-check, which avoids locating twice.
- The tree is not closed, the snapshot is not touched and `select-flow` is unchanged.
- Alternative: return a `jump` result from the dialog and let `select-flow` reopen the tree. Rejected by the user in favour of no close/reopen flicker and transcript scrubbing.

### 4. `Ctrl+F` is removed in both places
- `tree-vim-control.ts` drops its `ctrl+f` branch, so the key reaches Mini Vim in Normal mode or the query editor in Insert mode. Both ignore it.
- `filter-picker.ts` drops `ctrl+f` from its dismiss keys.

### 5. Hints are static per mode
- Normal: `j/k` Navigate, `gg/G` Top/Bottom, `i or /` Insert, `␣j` Jump, `␣of` Filters, Esc Close, Enter Select, then the existing fold, label, timestamp and copy hints.
- Insert: drops `Ctrl+F`.
- `␣j` is listed even outside fullscreen, where pressing it shows the notice. This keeps the hints simple and avoids a host-mode probe during render.

## Risks / Trade-offs

- [Space loses its caret motion in Normal mode; Space + an unbound key (e.g. `k`) cancels the chord and the key is consumed, per Mini Vim's pending-key behaviour] → Accepted. This is documented in the spec, and the hints show the bound chords.
- [The leader timeout (1 s) is evaluated only on the next key, so the mode label can keep showing a pending `␣` until the next key] → Accepted. Esc still cancels it cleanly through `handleEscape()`.
- [`renderNow()` does a full re-layout on every `<leader>j`] → Fine for a deliberate chord. Decision 3 makes no per-step scrubbing a non-goal.
- [Inline tree is half the terminal height, so the jumped-to message lands at the top of a shorter transcript viewport] → Expected. In overlay layout the result is mostly hidden until close (user-accepted).
- [`transcript-jump.ts` relies on Pi's private layout protocol] → Unchanged risk, still isolated in the adapter and fail-closed.
- [Users with muscle memory for `Ctrl+F`] → **BREAKING** note in the CHANGELOG, and README key tables updated.

## Migration Plan

No data or config migration. Ship it in the next minor release with a CHANGELOG entry noting the `Ctrl+F` removal. Roll back by reverting the release.
