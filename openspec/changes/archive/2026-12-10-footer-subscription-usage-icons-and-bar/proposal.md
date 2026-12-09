# Proposal

## Why

The footer's subscription usage segment spends horizontal space on a text provider label (`Claude`, `Codex`, `OpenCode Go`) and uses a single provider color for the whole bar, so it does not signal how close the user is to a rate limit. Terminals with Kitty graphics can show a compact provider logo instead, and a severity-colored bar communicates risk at a glance in both the footer and the model selector Usage section.

## What Changes

- Add `custom_footer.display.subscriptionProviderIcon` (`"auto"` | `"none"`, default `"auto"`). With `"auto"` on a Kitty-capable terminal, the footer subscription segment shows a 2-column provider logo (Claude, OpenAI Codex, OpenCode Go) in place of the text provider label. Otherwise the existing text label is shown. Logos ship as packaged, pre-encoded transparent PNG data; for dark-theme visibility the OpenAI Codex logo is a `#10B981` badge with a white knot and OpenCode Go uses its dark logo variant; the Claude logo keeps its original colors.
- Add a new default "segmented" usage bar: `▰` filled / `▱` empty segments, 8 segments in the footer. Filled segments are colored by severity: `<= 60%` low, `> 60% and <= 80%` medium, `> 80%` high. Empty segments keep the dim styling of the current bar.
- Add `custom_footer.colors.subUsageLow`, `subUsageMedium`, `subUsageHigh` (`#RRGGBB`, optional). When omitted, the theme `success`, `warning`, and `error` colors are used.
- Add `custom_footer.display.legacyUsageBar` (boolean, default `false`). When `true`, the bar is rendered exactly as before: `█`/`░`, 10 segments in the footer, provider-colored fill.
- The model selector Usage section uses the same bar style, severity colors, and `legacyUsageBar` setting as the footer (bar width unchanged at 10). It keeps text provider labels; no icons in the modal.
- Unchanged: window label, percentage, refresh icon, and reset text keep their current content and provider/dim colors; the provider label text keeps its provider color when shown.
- Internal: a shared Kitty image helper used by both the animated icon and the provider icon, and a shared usage-bar renderer used by both the footer and the model selector.
- **Behavior change (non-breaking config)**: with default settings, existing users see the new segmented bar and, on Kitty terminals, the provider icon. Setting `legacyUsageBar: true` and `subscriptionProviderIcon: "none"` restores the previous segment exactly.

## Capabilities

### New Capabilities
- `custom-footer-provider-icon`: Optional provider logo shown in the footer subscription usage segment, its configuration, terminal-support fallback to the text label, width handling, and image cleanup.
- `subscription-usage-bar`: The shared subscription usage progress bar: segmented and legacy styles, severity thresholds, configurable severity colors, and the `legacyUsageBar` setting used by the footer and model selector.

### Modified Capabilities
- `subscription-usage`: "Fixed provider usage colors" no longer applies to the filled bar segments when the segmented bar is in use.
- `custom-footer-terminal-styling`: "Configured truecolor styling" and "ANSI-compatible visible text" change so the bar fill follows the usage-bar style and the provider label may be an image.
- `model-select-sections`: "Usage window display" bar fill and glyphs follow the shared usage-bar style instead of always using the provider color.

## Impact

- Config schema: `src/schemas/custom-footer-config.schema.ts` (new `display` and `colors` keys, partial schema), regenerated `assets/config.schema.json`, README config tables.
- Footer: `src/extensions/custom-footer/token-stats.ts`, `footer-component.ts`, `constants.ts`, `animated-icon/renderer.ts` (moved onto the shared image helper).
- Model selector: `src/extensions/model-select/usage-section/*` and its registration now read the custom-footer bar settings.
- Shared libs: new `src/libs/terminal-image/`, new usage-bar module and generated provider icon data in `src/libs/subscription-usage/`.
- Build tooling: new dev-only script converting `scripts/provider-icons/*.{svg,png}` to base64 PNG modules (requires ImageMagick and rsvg-convert at dev time only); source assets move out of `tmp/`.
- No new runtime dependencies; no network or file reads at render time.
