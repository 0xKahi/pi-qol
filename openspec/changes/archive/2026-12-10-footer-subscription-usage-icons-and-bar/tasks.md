# Tasks

## 1. Config schema

- [x] 1.1 Add `display.subscriptionProviderIcon` (`'auto' | 'none'`, default `'auto'`), `display.legacyUsageBar` (boolean, default `false`), and `colors.subUsageLow|subUsageMedium|subUsageHigh` (optional `ColorHexSchema`) to both full and partial schemas in `src/schemas/custom-footer-config.schema.ts`; extend `test/custom-footer/config-schema.test.ts` for defaults, valid values, and rejected values (`"always"`, non-boolean, non-hex) and verify `bun test test/custom-footer/config-schema.test.ts` passes
- [x] 1.2 Regenerate `assets/config.schema.json` with the schema build script and verify the new keys appear with their enums/defaults

## 2. Shared terminal image helper

- [x] 2.1 Create `src/libs/terminal-image/` with `KittyImageSlot` (`supported()`, memoized `place(base64, { columns, rows })`, idempotent `dispose(write)` that deletes only when placed) plus an index export; add `test/terminal-image/kitty-image-slot.test.ts` covering capability gating, memoized escape identity, and delete-only-if-placed, and verify it passes
- [x] 2.2 Refactor `src/extensions/custom-footer/animated-icon/renderer.ts` to place frames and clean up through `KittyImageSlot` without changing behaviour; verify existing `test/custom-footer/footer-animated-icon.test.ts` and animated-icon tests pass unchanged

## 3. Provider icon assets

- [x] 3.1 Move `tmp/claude-code.svg` and `tmp/openai.svg` to `scripts/provider-icons/`, rework the OpenAI logo into a `#10B981` badge with a white knot, add the OpenCode dark variant as `opencode-dark.png`, and verify the files render (e.g. `rsvg-convert` produces non-empty PNGs)
- [x] 3.2 Add dev-only `scripts/build-provider-icons.ts` (rsvg-convert rasterize SVGs / magick resize PNGs → magick pad to transparent 36x36 → base64) generating `src/libs/subscription-usage/provider-icons.ts` (`PROVIDER_ICONS: Record<SubscriptionProvider, string>`, generated header); run it and verify each entry decodes to a 36x36 PNG with a transparent corner pixel in a new `test/subscription-usage/provider-icons.test.ts`
- [x] 3.3 Document the script in `scripts/codemap.md` and add a `buildProviderIcons` script to `package.json` next to `buildAnimatedIcons`; verify the documented command regenerates an identical file

## 4. Shared usage bar

- [x] 4.1 Add `src/libs/subscription-usage/usage-bar.ts` with `usageSeverity`, `renderUsageBar` (segmented `▰/▱` with severity colors + hex overrides falling back to theme `success`/`warning`/`error`; legacy `█/░` with provider color; dim empty), and width constants (footer 8/10, modal 10); export from the library index
- [x] 4.2 Add `test/subscription-usage/usage-bar.test.ts` covering thresholds at 60/61/80/81, clamping >100 and <0, 25% → `▰▰▱▱▱▱▱▱`, configured vs theme colors, legacy output equal to the previous `renderProgressBar` + provider color output, and verify it passes

## 5. Footer integration

- [x] 5.1 Update `buildSubscriptionUsageSegment` in `src/extensions/custom-footer/token-stats.ts` to take a text-or-icon lead and render the bar via `renderUsageBar` per `legacyUsageBar`/colors; remove the now-unused glyph constants from `custom-footer/constants.ts`; update `test/custom-footer/token-stats.test.ts` for segmented default, legacy byte-equality with old output, and icon lead (`escape + two spaces`, other parts unchanged) and verify it passes
- [x] 5.2 In `src/extensions/custom-footer/footer-component.ts`, own a provider `KittyImageSlot`, use the icon lead when `subscriptionProviderIcon === 'auto'` and supported, fall back to the text lead when the stats line would overflow, delete the placement when the icon stops being shown, and dispose the slot on dispose/disable; extend `test/custom-footer/footer-component.test.ts` for icon shown, `"none"`, unsupported terminal, narrow-width fallback (no image sequence, width ≤ available), model switch deletion, and disable cleanup, and verify it passes
- [x] 5.3 Add a test asserting the icon-bearing stats line has no unterminated SGR styling (image lines skip pi-tui's line reset) and verify it passes

## 6. Model selector integration

- [x] 6.1 Pass resolved custom-footer bar settings (`legacyUsageBar`, severity colors) from `src/extensions/model-select/index.ts` through the modal into `UsageProviderTab`, and render rows with `renderUsageBar` (width 10); update model-select usage tests for segmented default, severity color at 81%, and legacy output matching previous rows, and verify `bun test test/model-select` passes

## 7. Docs

- [x] 7.1 Update `README.md` custom-footer config example and tables (`display.subscriptionProviderIcon`, `display.legacyUsageBar`, `colors.subUsage*`), the Usage-section description, and how to restore the previous look; update `src/extensions/custom-footer/codemap.md`, `src/libs/subscription-usage/codemap.md`, and add `src/libs/terminal-image/codemap.md`; verify documented keys match the schema
- [x] 7.2 Add a changeset describing the new default bar/icon and the opt-out settings, and verify it is listed by `bunx changeset status`

## 8. Integration checks

- [x] 8.1 Run `bun run check`, `bun run type-check`, and `bun test`, and verify all pass
- [x] 8.2 Manually verify in a Kitty-capable terminal: icon shows for each provider, bar colors change across thresholds, `legacyUsageBar: true` + `subscriptionProviderIcon: "none"` reproduces the old segment, and disabling the footer removes the icon
