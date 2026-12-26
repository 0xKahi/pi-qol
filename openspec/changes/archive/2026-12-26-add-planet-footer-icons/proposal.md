# Proposal

## Why

The built-in footer icon set should gain two finished planet animations and drop three icons that are no longer wanted. The planets have far more frames than existing icons, so they need to be packaged without making the footer needlessly heavy.

## What Changes

- Add `earth` and `sun` as built-in footer icons for configuration, `/pi-qol-footer-icon` and `random`. Each plays its full 72-frame, 7.2-second loop while Pi works.
- Package the planets with a reduced 64-colour palette, cutting their frame data to roughly a third with little visible difference at footer size.
- **BREAKING**: Remove `coin`, `dehumidifier` and `pmux-bot-type`. A configuration that still names one fails validation, which rejects the entire pi-qol configuration file. There is no alias or fallback.
- The built-in set becomes seven icons: ruby, emerald, diamond, megamind, pearl, earth and sun.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `custom-footer-animated-icon`: Change the accepted names, packaged assets, random pool, command examples and completions; remove typing bot playback and add planet playback.

## Impact

- Asset generator, source GIFs, generated frame modules, icon names and lazy registry under `src/extensions/custom-footer/animated-icon/`.
- Configuration schema and generated `assets/config.schema.json`.
- Footer tests, README, `src/extensions/custom-footer/codemap.md` and a changeset.
- No new runtime dependencies and no renderer changes. Published frame data grows by roughly 110 KB net; only the selected icon is loaded.
