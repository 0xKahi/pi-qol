# Proposal

## Why

The released Mini Vim input lets users edit the model query with familiar Vim commands and browse results without holding a modifier. Reusing it avoids maintaining another set of Vim bindings or configuration.

## What Changes

- **BREAKING**: Select Model opens in Normal mode rather than typing directly into the filter. Use `i` to type; plain `j`/`k` move the highlight down/up in Normal.
- Display the Mini Vim mode prefix. In Insert, plain `j`/`k` type and `Ctrl+J`/`Ctrl+K` move the highlight down/up without changing the query or mode. Enter confirms in both modes.
- Keep the shared query across tabs, arrows, section switching and the filterless Usage section. Let Vim consume other editing keys and Escape before picker fallback.
- Keep Mini Vim's configuration resolution and add no pi-qol settings.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `model-select-sections`: define mode-sensitive query editing, selection and dismissal for Select Model without changing Usage.
- `modal-ui`: allow a filter to consume editing input before ordinary navigation without changing plain-filter behavior.

## Impact

Adds a runtime dependency on `@0xkahi/pi-vim-keys` (the `/mini` export); affects the shared dialog filter integration, model selector wiring, key hints, documentation and tests. No configuration migration.
