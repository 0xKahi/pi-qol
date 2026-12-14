# Proposal

## Why

The footer imports every built-in animation even when no icon is configured. As the catalog grows, startup should not require loading unused frame data.

## What Changes

- Load only the session's selected frames, and only when the icon can be displayed.
- Keep the footer usable without a placeholder during loading or on failure.
- Ignore obsolete results and preserve existing random selection, timing and terminal behavior once ready.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `custom-footer-animated-icon`: Define when frame data loads and how pending, failed and obsolete requests affect the footer.

## Impact

Changes the animated-icon registry, renderer and footer tests. Generated modules still ship in the package. No configuration, dependency or asset format changes.
