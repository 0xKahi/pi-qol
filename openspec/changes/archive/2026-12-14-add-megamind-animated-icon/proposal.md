# Proposal

## Why

The supplied Megamind GIF gives the footer a recognizable idle pose and a full rotation that signals when Pi is working. Users cannot currently select it among the five built-in icons.

## What Changes

- Accept `display.animatedIcon: "megamind"` and include it in per-session random selection.
- Show the front-facing smile while idle. While working, loop 15 distinct poses at 100 ms each, or 1.5 seconds per turn.
- Generate packaged frames from the first 15 frames of the supplied GIF at build time without changing existing GIF playback or requiring local artwork at runtime.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `custom-footer-animated-icon`: Extend accepted values, packaged assets and selection to include Megamind and define its playback.

## Impact

The icon builder, generated frames, registry, configuration schema and published JSON schema, footer tests and README change. The icon stays optional. Existing placement, terminal support, activity tracking and cleanup remain unchanged.
