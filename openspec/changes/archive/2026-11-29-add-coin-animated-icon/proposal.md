# Proposal

## Why

The custom footer's animated icon currently offers only three gems (ruby, emerald, diamond). A spinning coin animation (`scripts/animated-icons/coin.gif`) has been added as a source asset, and users should be able to pick it, and get it from `random`, without any change to how the icon renders or animates.

## What Changes

- Add `"coin"` as a supported value of `display.animatedIcon`, alongside `"ruby"`, `"emerald"`, `"diamond"`, and `"random"`.
- Ship a built-in coin frame set, generated from `scripts/animated-icons/coin.gif` by the existing animated-icon build pipeline. It renders at the same size and with the same Kitty-graphics, placement, and animation behaviour as the gems.
- `"random"` selects from all four built-in icons (ruby, emerald, diamond, coin) on each session start.
- User-facing documentation refers to the feature as an "animated icon" rather than a "gem", and lists the coin option.
- Regenerate the published JSON Schema so editors accept `"coin"`.

## Capabilities

### New Capabilities

_None._

### Modified Capabilities

- `custom-footer-animated-icon`: the accepted configuration values, the set of built-in icon assets, and the pool used by `random` all grow to include `coin`.

## Impact

- **Config**: `display.animatedIcon` enum in the custom-footer Zod schema and the generated `assets/config.schema.json`. This is additive and existing configs stay valid.
- **Assets / code**: animated-icon build script source list, a new generated frames module, the icon registry, and the icon-name list that drives `random`.
- **Behaviour**: users with `"random"` may now see the coin, and each gem's chance drops from 1/3 to 1/4.
- **Tests**: config schema, frame validity/timing, and random-selection tests.
- **Docs / release**: README, custom-footer codemap, and a minor-version changeset.
- **Dependencies**: none. ImageMagick is still needed only for the dev-time build script.
