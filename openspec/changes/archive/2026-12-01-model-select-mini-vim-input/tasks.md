# Tasks

## 1. Dependency and dialog filter contract

- [x] 1.1 Add the released `@0xkahi/pi-vim-keys` dependency and update `bun.lock`; verify the `/mini` export resolves without activating the full extension.
- [x] 1.2 Add the optional filter-control interface and dispatch path in `src/libs/modal/`. Test consumption, fallback, captured input, reserved shortcuts, layer priority and unchanged plain-filter routing in `test/modal/`.
- [x] 1.3 Forward focus, rendering, invalidation and disposal to the control; document the ownership and routing contract in the modal README and codemap and verify the modal dependency audit still passes.

## 2. Select Model integration

- [x] 2.1 Create one factory and input per picker opening using the modal TUI, theme and session cwd, with no config override. Test that an initial query is applied immediately, edits propagate to every model tab, and the query survives a Usage round-trip.
- [x] 2.2 Route unconsumed Normal-mode `j`/`k` to the same down/up actions as arrows. Verify with real key data that Insert-mode `jk` edits text, Esc leaves editing before dismissal under defaults, submit confirms once, and changing tabs/sections still works.
- [x] 2.3 Dispose the control on all close paths. Test confirmation, dismissal from Usage and host disposal, including repeated cleanup, using isolated config directories.
- [x] 2.4 Update picker hints, README, model-select codemap and release note; document `i` to edit and plain Normal-mode `j`/`k` for navigation without adding settings.
- [x] 2.5 Enable the Mini Vim mode prefix and advertise Insert-mode `Ctrl+J`/`Ctrl+K` navigation in the picker hints. Route those shortcuts down/up before Mini Vim can consume them. Verify with real key data that they preserve Insert mode and query text, plain `j`/`k` still type, Enter confirms once in either mode, and the rendered prefix tracks the mode without affecting the query.

## 3. Integration checks

- [x] 3.1 Run the full Bun test suite, type check and lint; smoke-test the picker in inline and overlay layouts, checking highlight movement, filtering, submit, cancellation and cursor restoration.
- [x] 3.2 Re-run integration checks after 2.5, including mode prefix and Insert navigation in both layouts and Ctrl+J/Enter key encoding coverage.
