# Design

## Context

See proposal.md for motivation and scope; specs/model-select-sections/spec.md for requirements.

Before the Mini Vim integration:

- `createSelectModelSection` (`model-select/model-select-dialog.ts`) builds a `ModalDialog` with `filter: { initialQuery }` and one `ListTab` per tab. `ModalDialog` owns a pi-tui `Input` and calls `applyQuery` on every tab after each keystroke.
- `ModalDialog.handleInput` routes in this order: capturing target → `Tab`/`Shift+Tab` → navigation scheme (`consume`, where `Esc` is `dismiss`) → top layer → filter `Input`. The scheme therefore sees every key first, so a Vim control would never see `Esc`, and the filter is only reached for keys the scheme leaves unhandled.
- `PiKeybindingsScheme` maps only host `tui.select.*` keys. `j`/`k` are unmapped, so in the current picker they type into the filter.
- `ModelSelectModal` (a `SectionedModal`) routes `Ctrl+L` / disambiguated `Ctrl+H` before dialog input and owns an idempotent `cleanup` (usage subscription and tick). Every completion path (`onDone`, host `dispose()`) already goes through it.
- `src/libs/modal/` may import only Pi host packages, and a dependency-audit test enforces this. The `@0xkahi/pi-vim-keys` dependency therefore cannot be imported there.

`@0xkahi/pi-vim-keys/mini` (read from the sibling checkout, `docs/pi-mini-vim.md`):

- `PiMiniVim.create({ tui, theme, cwd })` resolves config once (defaults → global → project) and returns a factory. Call it once per modal open.
- `factory.createInput(opts)` returns a single-row `MiniVimInput`. It starts in `normal` mode and supports `initialText`, `onChange` (user edits only) and `onSubmit` (Enter, any of normal or insert).
- `handleInput(data): boolean` returns `false` for keys Vim did not use. In the input's normal mode that includes `j`, `k`, `↑`, `↓` and non-commands such as `q`. In insert mode only `↑`/`↓` and an unused `Esc` fall through.
- `handleEscape(): boolean` is true only when Vim used Esc. With the default remap the first Esc leaves insert and the second falls through.
- `dispose()` restores the cursor shape. `focused` applies and clears the cursor shape.

## Goals / Non-Goals

**Goals:**

- Select Model uses a Mini Vim filter with `modePrefix: true` and standard Mini Vim configuration resolution. No pi-qol config, schema or JSON-schema changes.
- Plain `j`/`k` navigate in Normal and type in Insert. In Insert, `Ctrl+J`/`Ctrl+K` navigate without changing the query or mode. Enter confirms from either mode.
- The filter control sees keys before the navigation scheme, but only keys that are not reserved by the modal.
- The modal library stays free of the Vim dependency.
- One factory and one input per picker opening, with disposal on every exit path.

**Non-Goals:**

- No Vim input for Usage (it has no filter), the Context View, or any other modal.
- No picker-specific `Ctrl+J` / `Ctrl+K` row navigation outside Insert mode.
- No editor (multi-line) control, config pass-through, or surfacing of `factory.configErrors`.
- No changes to `PiKeybindingsScheme` or `VimNavigationScheme`.

## Decisions

### 1. Pluggable filter control in the shared modal, not a Vim import

`ModalDialogOptions.filter` gains an optional `control` field of a structural interface defined in `src/libs/modal/types.ts`:

```ts
interface ModalFilterControl {
  focused: boolean;
  handleInput(data: string): boolean;   // false = not consumed
  handleEscape(): boolean;              // false = not consumed
  getValue(): string;
  render(width: number): string[];      // one row
  invalidate(): void;
  dispose(): void;
  hints?(): Hint[];                     // mode-sensitive footer hints
  fallbackAction?(data: string): NavigationAction | undefined; // unconsumed-key navigation
}
```

`MiniVimInput` satisfies the Vim-facing part structurally. An adapter in `model-select/` adds Insert-mode navigation, Normal-mode `fallbackAction`, and mode-sensitive `hints` (see decisions 3 and 5). When `control` is absent, `ModalDialog` keeps creating the pi-tui `Input` and all routing is unchanged, so Context View and any plain filter behave as before.

The control's `onChange` is wired by its creator to `dialog.setQuery(text)` (a new public method that calls `applyQuery`). The control's `onSubmit` is wired to a dialog-level `confirmActive()` that calls `content().handleNavigation('confirm')`.

Alternatives:
- Import `@0xkahi/pi-vim-keys` in `libs/modal`: breaks the self-contained library and its audit test.
- Subclass or fork `ModalDialog` in model-select: duplicates tab cycling, layers, notices, footer and focus.
- Replace the filter with a custom `ModalTab`: the filter is shared across all tabs, and per-tab input would need capture plumbing and duplicated state.

### 2. Routing order when a control is present

```
capturing target      (unchanged, first)
Tab / Shift+Tab       (unchanged: reserved, before Vim, in every mode)
top layer open?       → layers keep their existing path (scheme → layer); control not consulted
Esc                   → control.handleEscape(); consumed ⇒ stop
other keys            → control.handleInput(data); consumed ⇒ stop
                        (picker adapter handles Insert Ctrl+J/Ctrl+K before Mini Vim)
unconsumed            → scheme.consume (arrows, PgUp/PgDn, Esc ⇒ dismiss, confirm)
                        → else control.fallbackAction(data) (Normal j/k)
                        → else ignored
```

`SectionedModal` already handles `Ctrl+L` / `Ctrl+H` before any dialog, so section switching is reserved with no change. `Tab`/`Shift+Tab` stay ahead of the control, so tab cycling works in Insert mode too.

The control is given only keys that are not reserved. This is the whole "consume editing input before ordinary navigation" change to `modal-ui`: the filter now sits ahead of the scheme only when a control is supplied.

Consequences worth stating:
- Enter is consumed by the control (submit) and routed through `onSubmit` → `confirmActive()`, so the highlighted row is confirmed exactly once. The scheme's `confirm` is not reached for Enter. Pi's configured submit binding is what Vim uses, so a remapped `tui.input.submit` still confirms.
- `↑`/`↓` are unconsumed in Normal and Insert, so the existing wrap-around navigation keeps working. `PgUp`/`PgDn` fall through to the scheme unless Vim consumes them. Except for the picker's Insert navigation shortcuts, a key consumed by Vim does not reach navigation.
- Esc: Insert → Normal (consumed, query preserved); Normal with nothing pending → unconsumed → scheme `dismiss` → picker closes with no model. A pending `d`/`g` is cancelled by Esc first.
- With a user-configured sequence remap (for example `kj`), Vim does not consume Esc in Insert, so Esc dismisses. This is documented package behavior, accepted; the spec scenarios assume default bindings.
- In Insert mode every non-reserved printable key (including `q`, `j`, `k`) is text.

Alternatives:
- Give Vim Esc only after the scheme: the scheme maps Esc to `dismiss` first, so Insert would close the picker.
- Remap the scheme conditionally by mode: couples the scheme to Vim mode; the control-first ordering is simpler and testable in the dialog.

### 3. Mode-specific row navigation lives with the control adapter

After the scheme returns unhandled, the dialog asks `control.fallbackAction(data)`. For plain `j`/`k` in Normal mode, the adapter returns `step-forward`/`step-back`. Keys that Vim consumes never reach this fallback. Plain `j`/`k` in Insert remain text.

In Insert, recognize `Ctrl+J`/`Ctrl+K` in the picker adapter before passing input to Mini Vim. These shortcuts use the same down/up row actions as arrows, including wrap-around. Handle each key once and do not edit the query or change mode. Do not rely on the post-Vim fallback: Mini Vim can consume these keys, including Ctrl+J as a newline binding.

Keep Enter on the submit path. Test the actual Pi key data for Ctrl+J, Ctrl+K and Enter: legacy LF can match both Ctrl+J and Enter, so an Enter test or check that also accepts LF is not enough to distinguish them. A terminal that sends identical bytes for both keys cannot support both meanings for that sequence.

Keep these shortcuts out of the shared schemes: the picker adapter knows the filter mode, and other consumers must keep their existing behavior.

### 4. Lifecycle: factory and input per opening

`ModelSelectModal` receives `cwd` (from `ctx.cwd`, threaded through `showModelSelector` into `DialogOptions`). `createSelectModelSection` calls `PiMiniVim.create({ tui, theme, cwd })` once per construction and `factory.createInput({ initialText: options.initialSearch, onChange, onSubmit, modePrefix: true })`. Other input behavior stays at defaults: `initialMode: 'normal'`, `cursor: 'end'`, no `submit.trim` / `submit.clear`, and no placeholder. Config is therefore re-resolved each opening (users' pi-vim-keys edits apply next time) and no developer overrides are passed, so `create()` cannot throw on schema failure.

The factory is not kept. Only the input is owned by the dialog. `ModalDialog.dispose()` (new) calls `control.dispose()` and `clearTimeout` on any notice timer. `ModelSelectModal`'s existing idempotent `cleanup` calls `dispose()` on the Select Model dialog, so confirm, cancel, section-level completion and host `dispose()` all restore the cursor shape exactly once.

Focus: `ModalDialog.focused` forwards to `control.focused`. `SectionedModal` already focuses only the active dialog, so switching to Usage blurs the control (cursor restored) and returning refocuses it. Mode and text persist across section switches because the dialogs are retained.

Alternative: create the factory in `showModelSelector` and pass it down. Rejected: `tui`/`theme` are only available inside the `ctx.ui.custom` callback, which is where the modal is built.

### 5. Mode-sensitive footer hints

`ModalDialog.footerHints` takes hints from `control.hints?.()` when present, inserted before the Tab/Esc hints. The adapter reports:
- Normal: `i` Edit, `j/k` Navigate, `Enter` Select.
- Insert: `Ctrl+J/Ctrl+K` Navigate, `Esc` Normal (replacing the generic Close), `Enter` Select.

The default `↑↓`/`PgUp/PgDn` scheme hints remain. The enabled Mini Vim prefix shows the mode (for example, `N` or `I`); it is rendered separately from the query and may be omitted when the row is too narrow to fit it and the caret.

### 6. Rendering and caption

`ModalDialog` renders `control.render(width)` in the existing filter slot (it already reserves one row and the captions). `invalidate()` forwards to the control. Layout budget code is unchanged because the control always renders exactly one row.

### 7. Dependency

Add `@0xkahi/pi-vim-keys` to `dependencies` (not peer), at the released mini-export version. It ships TypeScript source; its host imports resolve to Pi's copies, and its own `pi.extensions` manifest is not loaded, so the main Vim editor is not installed as a side effect. Update `bun.lock`. Document the Normal-mode default, mode prefix and mode-specific navigation in the README, model-select codemap and changeset.

## Risks / Trade-offs

- [Breaking change: picker opens in Normal, so typing immediately does nothing useful] → Noted as BREAKING in proposal; `i` hint in the footer; README and CHANGELOG/changeset entry.
- [Legacy Ctrl+J and Enter may both match LF] → Verify the terminal encodings and preserve Enter confirmation when it is distinguishable from the navigation shortcut.
- [`j`/`k` fallback triggers mid-sequence (for example after `d`)] → Vim consumes `j`/`k` while a sequence is pending, so the fallback never fires then.
- [Reserved shortcuts must beat Vim in Insert] → `Tab`/`Shift+Tab` stay ahead of the control; `Ctrl+L`/`Ctrl+H` are handled in `SectionedModal` before dialogs; tests assert both in Insert mode.
- [Vim consumes some keys the scheme used before (for example Ctrl+n/p, PgUp/PgDn in some modes)] → Behavior change is limited to keys the Vim input treats as commands; arrows and Enter are covered by tests. Accepted as part of adopting Vim ownership.
- [Sequence remap (`kj`) makes Esc dismiss from Insert] → Package-defined behavior; not worked around.
- [Broken user pi-vim-keys config silently falls back to defaults] → `factory.configErrors` is ignored, matching "no pi-qol settings". Surfacing it is a deferrable follow-up.
- [Missed `dispose()` leaves a non-default cursor shape] → Single owned cleanup path; test covers confirm, cancel, host dispose and double dispose.
- [Shared modal grows a second filter mode] → Default path is untouched and keeps existing tests; the new path is gated on `control`.

## Migration Plan

1. Add dependency and lockfile.
2. Add `ModalFilterControl`, routing, `setQuery`, `confirmActive`, `dispose`, hints in `src/libs/modal/`; keep plain-filter tests green.
3. Wire the adapter and per-opening factory in `model-select-dialog.ts`; thread `cwd` and dispose through `ModelSelectModal`.
4. Update specs-aligned tests, README, codemaps, changeset.
5. Rollback: revert the change; there is no stored data or configuration to migrate.

## Test Plan Sketch

- Modal: with a stub control, reserved keys and layers precede it; unconsumed keys reach the scheme; plain filter path unchanged.
- Model select: opens with `N`; plain `j`/`k` move and wrap with query unchanged. `i` shows `I` and plain `jk` inserts. Insert `Ctrl+J`/`Ctrl+K` move and wrap with query and mode unchanged. Test Enter distinctly from Ctrl+J and confirm exactly once in both modes. Insert `Esc` stays open, second `Esc` dismisses without a model; Insert-mode `Tab` and `Ctrl+L` still switch; Usage `q`/`Esc`/`r` unchanged.
- Lifecycle: `create` once per opening; `dispose` once on every exit path.
- Use isolated `PI_CODING_AGENT_DIR` and `cwd` temp dirs, since `create()` reads real config files.

## Open Questions

- Whether to surface `factory.configErrors` as dialog notices later (no spec impact).
