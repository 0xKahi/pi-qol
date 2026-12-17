# Proposal

## Why

Changing a footer icon currently requires configuration and a session start. Users want to switch during a session, including to a typing pmux bot, without changing defaults or slowing down existing icons.

## What Changes

- Package `pmux-bot-type` as the eighth built-in icon for explicit and random selection. Play the supplied 12-frame GIF at 90 ms per frame while working.
- Add `/pi-qol-footer-icon <icon-name>` with Pi argument completion, no modal and no config writes. Accept built-in names, `random` and command-only `off`. Restore configuration at the next session start.
- Keep existing frame loading, caching and playback behavior. Test that completion does not load frames and switching does not leave old playback running.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `custom-footer-animated-icon`: Extend packaged assets and configuration, reconcile the existing Pearl icon with the spec, and allow explicit session overrides of the initial selection.

## Impact

Touches the asset generator, generated frames, footer registration and icon state, configuration schema and generated JSON, tests and README. No new runtime dependencies. The new icon adds package bytes and, when visible and working on timer fallback, can request about 11.1 frames/s versus 10 for the fastest existing icons.
