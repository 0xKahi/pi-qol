# Design

## Context

- The footer subscription segment is built by `buildSubscriptionUsageSegment` (`src/extensions/custom-footer/token-stats.ts`) from `renderProgressBar` + `providerUsageColor` (`src/libs/subscription-usage/`). Glyphs and width live in `custom-footer/constants.ts`.
- The model selector Usage tab (`src/extensions/model-select/usage-section/usage-provider-tab.ts`) calls the same `renderProgressBar` with default glyphs and provider color. It only receives `ModelSelectConfig` today.
- `AnimatedIconRenderer` (`custom-footer/animated-icon/renderer.ts`) already does Kitty placement: `getCapabilities().images === 'kitty'`, `encodeKitty(base64, { columns: 2, rows: 1, imageId, moveCursor: false })` followed by two placeholder spaces, and `deleteKittyImage` on dispose. Frames are base64 PNG modules generated at dev time by `scripts/build-animated-icons.ts` (ImageMagick).
- Verified in pi-tui: `visibleWidth` ignores Kitty APC sequences; `truncateToWidth` keeps the escape but may drop the placeholder spaces after it; `getImageLineExtent` reads only the first Kitty sequence per line; image lines skip `applyLineResets` and pass through overlay compositing.
- Measured test rasterization of the provided SVGs at 36x36: 413-700 B PNG, 553-937 B base64; each fits in one Kitty chunk (< 4096 B).

## Goals / Non-Goals

**Goals:**
- Zero runtime image work beyond string concatenation: no decoding, no file I/O, escape strings built once per provider.
- One bar renderer and one severity/color resolver shared by footer and modal.
- One Kitty image helper shared by the animated icon and the provider icon.
- Byte-identical legacy output when `legacyUsageBar: true` and `subscriptionProviderIcon: "none"`.

**Non-Goals:**
- iTerm2 inline images (behaviour matches the animated icon: Kitty only).
- Icons in the model selector.
- Theme-adaptive logo variants.
- Kitty "transmit once, place by id" optimization.

## Decisions

### 1. Shared Kitty image slot (`src/libs/terminal-image/`)
`KittyImageSlot` owns one `allocateImageId()` id and a `placed` flag:
- `supported()` → `getCapabilities().images === 'kitty'` (pi-tui caches capabilities).
- `place(base64, { columns, rows })` → returns the escape, memoized per `(base64, columns, rows)` key so repeated renders return the same string without re-encoding; marks `placed`.
- `dispose(write)` → writes `deleteKittyImage(id)` only if placed; idempotent.

`AnimatedIconRenderer` keeps its timer/state logic and delegates `prefix()`/`dispose()` placement to a slot (frames are memoized by base64 key; at most ~N frames cached per icon, all already in memory as strings). The footer owns a second slot for the provider icon, so the two images never share an id.
*Alternative:* inline Kitty code in the footer again. Rejected: duplicates capability checks and cleanup rules the user explicitly wants unified.

### 2. Provider icon data pipeline
- Source assets live in `scripts/provider-icons/`: `claude-code.svg` (unchanged from `tmp/`), `openai.svg` (reworked into a `#10B981` rounded badge with a white knot, for dark-theme visibility; the change lives in the source, visible in review), and `opencode-dark.png` (the OpenCode dark logo variant, chosen because the default variant is hard to see on dark themes).
- New dev-only `scripts/build-provider-icons.ts`: rasterize SVGs with `rsvg-convert` (accurate SVG rendering, transparent background) or resize PNG sources with `magick`, pad to a centered 36x36 transparent square with `magick`, base64, write `src/libs/subscription-usage/provider-icons.ts` exporting `PROVIDER_ICONS: Record<SubscriptionProvider, string>` with a "Generated, do not edit" header, matching the animated-icon script conventions.
- Mapping: `anthropic` → claude-code, `openai-codex` → openai, `opencode-go` → opencode-dark.
*Alternative:* ship SVGs and rasterize at runtime. Rejected: runtime dependency and CPU cost; spec forbids it.

### 3. Shared usage bar (`src/libs/subscription-usage/usage-bar.ts`)
```
usageSeverity(pct)         -> 'low' | 'medium' | 'high'   (<=60, <=80, >80 on clamped pct)
renderUsageBar(pct, {
  style: 'segmented' | 'legacy',
  width,                     // caller decides: footer 8/10, modal 10/10
  provider,                  // legacy fill color
  colors: { low?, medium?, high? },   // hex overrides
  theme,                     // fg('dim'|'success'|'warning'|'error', text)
}) -> styled string
```
- Glyph splitting reuses `renderProgressBar` (unchanged, still exported).
- Fill color: segmented → `dye.hex(override)` if configured else `theme.fg(token)`; legacy → `dye.hex(providerUsageColor(provider))`. Empty → `theme.fg('dim', ...)`.
- Width constants: `USAGE_BAR_WIDTH = { footer: { segmented: 8, legacy: 10 }, modal: 10 }` co-located with the bar module; `custom-footer/constants.ts` glyph constants are removed in favor of it.
*Alternative:* keep per-consumer bar code with shared thresholds only. Rejected: color/glyph logic would drift between footer and modal.

### 4. Footer segment assembly and width fallback
`buildSubscriptionUsageSegment` takes a `lead` input: either `{ kind: 'text' }` (provider-colored `responseLabel`, as today) or `{ kind: 'icon', escape }` (escape + `'  '`). Other parts are unchanged except the bar, which comes from `renderUsageBar`.
In `renderStatsLine`, when the icon is eligible (`subscriptionProviderIcon === 'auto'` and `slot.supported()`), build `statsLeft` with the icon; if `visibleWidth(statsLeft) > width`, rebuild with the text lead and use existing truncation. Truncation is therefore never applied to a line containing an image escape. The model-name right side is padded from `visibleWidth`, which already ignores the escape.
*Alternative:* strip the escape after truncation. Rejected: leaves stray placeholder spaces or an image over unrelated text.

### 5. Provider icon cleanup
The provider slot is disposed with the component (`dispose()` and the disabled-footer path, alongside the animated icon). When the segment disappears (model switch) pi-tui's line diff rewrites the stats line, but overwriting text cells does not reliably remove a Kitty placement, so the footer writes `deleteKittyImage` for the provider slot when a render transitions from "icon shown" to "icon not shown". Provider switches reuse the same image id (`a=T` with the same `i` replaces the image).

### 6. Config shape and model selector access
- `display.subscriptionProviderIcon: z.enum(['auto','none']).default('auto')`, `display.legacyUsageBar: z.boolean().default(false)`, `colors.subUsageLow|Medium|High: ColorHexSchema.optional()`; mirrored in the partial schema; JSON schema regenerated.
- The model selector reads `config.getCustomFooter()` at modal open and passes `{ style, colors }` to `UsageProviderTab`. Settings come from the resolved custom-footer config even when the custom footer feature is disabled (defaults apply). The tab's render cache is per-opening, so no extra invalidation is needed.

## Risks / Trade-offs

- [Stats line becomes an image line → pi-tui skips the trailing SGR reset and overlays don't composite onto it] → every styled part already closes itself (dye/theme); same trade-off as the existing first-line animated icon. Add a test asserting no unterminated SGR in the segment.
- [Only the first Kitty sequence per line is tracked by pi-tui] → icon is on line 2, animated icon on line 1; never two images on one line.
- [Default behaviour change for existing users (new bar + icon)] → document in README/CHANGELOG with the two settings that restore the old segment.
- [Codex badge departs from brand monochrome] → accepted for dark-theme visibility; source SVG is easy to change.
- [Dev-time tools (`rsvg-convert`, `magick`) needed to regenerate icons] → generated module is committed; tools are only needed when icons change, as with animated icons.
- [Width fallback swaps the icon for a longer text label on narrow terminals] → only happens when the line already overflows; the result is then truncated like today.

## Migration Plan

No config migration: all new keys are optional with defaults. Users who want the previous look set `display.legacyUsageBar: true` and `display.subscriptionProviderIcon: "none"`. Rollback is a plain revert; no persisted state changes.
