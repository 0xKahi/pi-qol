# Proposal

## Why

Better Session Tree gives the list alone half the terminal, then adds controls and framing that obscure the transcript. The installed Mini Vim 2.1.3 supports mouse gestures, but the tree does not yet route them to search or support browsing rows by mouse.

## What Changes

- Cap the complete tree dialog at `better_session_tree.maxHeight` (default 0.4 of terminal rows) in both layouts. Replace the five-entry minimum, shrink for short lists and adapt on resize.
- **BREAKING** Replace Ctrl+X entry copy in both modes with standalone Normal-mode `y`. Preserve query typing, pending commands and Visual yanks.
- Enable fullscreen search clicks and text selection. Click a row to select, wheel to browse and double-click to invoke the same flow as Enter, including existing skip-prompt behavior.
- Provide opt-in modal sizing and mouse routing without changing other dialogs.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `better-session-tree`: Configure total height, revise copy and hints, and specify fullscreen search and row gestures.
- `modal-ui`: Support compact fractional bounds and opt-in mouse targeting for filter and content regions.

## Impact

Affects the tree schema and generated JSON schema, command and selection flow, tree tab and Vim wrapper, shared modal shell, tests and README. Reuses Pi TUI events and the installed Mini Vim dependency. No new dependency or change to native /tree, Model Select or Context View behavior.
