# Proposal

## Why

Pi can discard a fullscreen footer render after measuring it. If that render contained the only upload, a terminal such as Ghostty receives playback commands for an image it never received, leaving the icon invisible.

## What Changes

- Include the complete native animation in the first displayed fullscreen frame, even after multiple discarded renders or a deferred icon load.
- Reuse the image for subsequent placement and playback changes without resending all frames until the upload becomes invalid.
- Preserve regular-screen uploads, timer-based animation and existing icon configuration.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `custom-footer-animated-icon`: Define when fullscreen playback may rely on a previous native upload.

## Impact

The custom footer component, animated icon renderer and their tests are affected. No new dependencies, public APIs, configuration or asset changes are needed.
