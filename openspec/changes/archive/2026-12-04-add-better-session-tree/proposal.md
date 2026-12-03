# Proposal

## Why

Pi's native `/tree` selector is the only way to browse and branch a session, but it types every printable key into its search line, spreads filtering across seven Ctrl chords, and can only *navigate* to an entry (moving the leaf). Users who live in Vim keybindings want to move through the tree without modifiers, pick a filter from a visible list, and look back at an earlier message on the active branch without rewinding the session.

## What Changes

- Add an opt-in **Better Session Tree** feature (disabled by default) with its own `/better-session-tree` command and the Vim event `pi.vimKeys.event:pi-qol.better_session_tree`. Pi's built-in `/tree` is left untouched.
- Reproduce native tree behaviour: the same tree rendering (connectors, active-path markers, labels, folding), the same filter modes and filter semantics, the same whitespace-token search, the same select flow (summarize prompt → navigate, user-message editor prefill, "already at this point"), label editing, label timestamps and copying.
- Replace the search line with a Mini Vim input that opens in Normal mode. In Normal, `j`/`k` move the selection; in both modes `Ctrl+J`/`Ctrl+K` move, `Ctrl+D`/`Ctrl+U` page, and Esc in Normal closes the modal.
- Replace the native filter shortcuts and filter cycling with a single `Ctrl+F` that opens a small floating filter picker above the tree, without closing the tree. The picker lists every filter mode and marks the current one.
- Add **Jump to message** to the select menu. It scrolls the fullscreen transcript to the chosen entry without changing the leaf, and is offered only in fullscreen mode for entries on the active branch.
- Search keeps native matching. Highlighting matched text is out of scope for this version.

## Capabilities

### New Capabilities
- `better-session-tree`: an enhanced, Vim-driven session tree browser — activation, configuration, native-parity tree browsing and branching, Mini Vim search, the floating filter picker, and transcript jump-to-message.

### Modified Capabilities

None. The feature builds on the existing `modal-ui` dialog, its mode-aware filter clause and its layer stack without changing their requirements.

## Impact

- New feature module `src/extensions/better-session-tree/`, registered from `src/index.ts`.
- New config section `better_session_tree` (`enabled`, `layout`) in `src/schemas/`, wired through `config.schema.ts` and `config-loader.ts`; regenerate `assets/config.schema.json`.
- New sub-extension id `better_session_tree` in `src/constants.ts`.
- Reuses `@0xkahi/pi-vim-keys/mini` (already a dependency) and `src/libs/modal`.
- Jump to message depends on Pi internals that have no public API: the private fullscreen transcript `ScrollView` and message components' `messageId`. It is isolated behind one module and hidden when those internals cannot be found.
- README feature docs, codemaps and tests for the new module.
