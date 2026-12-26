# Design

## Context

See proposal.md for motivation. Existing icons have 4 to 16 frames. Both planet GIFs are 152x152, transparent, and have 72 distinct frames at 100 ms each. The current pipeline accepts them unchanged and emits 36x36 PNG32 frames.

Playback has two paths:

- **Timer** (Rex, WezTerm and other Kitty-graphics terminals without known native animation): sends one frame per tick. Frame count does not affect the rate; bytes per frame do.
- **Native** (Kitty, Ghostty): uploads every frame. Fullscreen uploads once and then only sends placement. The regular screen carries the complete upload in the footer line, so Pi resends it whenever it redraws that line, including when a new line of output shifts the footer.

Planning measurements used the real renderer with pi-tui's main screen, a stub 100x40 terminal and a 20-line body directly above the footer. Bytes written:

| Icon | Timer, per tick | Native, regular screen, per new output line |
| --- | ---: | ---: |
| ruby | 2,127 | 10,463 |
| dehumidifier (heaviest today) | 3,224 | 50,660 |
| earth, PNG32 / 64 colours | 4,397 / 1,457 | 312,093 / 100,381 |
| sun, PNG32 / 64 colours | 3,332 / 1,372 | 235,099 / 94,070 |

Pi's own render time stayed at or below 0.05 ms per redraw in every case. Terminal-side decode cost was not measured.

## Goals / Non-Goals

**Goals:**

- Keep all 72 frames and source timing.
- Keep timer-path traffic at or below the existing icons.
- Leave the retained icons' generated frames byte-identical.

**Non-Goals:**

- Changing the renderer, upload tracking or regular-screen native resend behaviour.
- Compatibility aliases for removed names.
- Re-encoding the retained icons.

## Decisions

### Use a 64-colour palette for the planets

Add an optional per-source `colors` setting to `scripts/build-animated-icons.ts`. When set, quantize each resized frame without dithering and write an indexed PNG with transparency; otherwise keep the current PNG32 output. Set it to 64 for the two planets only.

This cuts raw PNG data from about 405 KB to 141 KB across the two icons. A side-by-side check at footer resolution showed little difference.

Alternatives:

- Full-colour PNG32: exact, but about three times the traffic.
- Every second frame at 200 ms: halves native uploads but looks choppier and does not reduce timer traffic per tick.
- Maximum PNG compression: saved about 1%.

### Ship only earth and sun

Black hole and saturn animations were also built, then dropped after viewing them: their wide shapes shrink the body to fit the square icon, and the motion was hard to see at footer size. Cropping them to earth's 120 px square helped only modestly.

### Keep all 72 frames

Every frame is distinct, so there is no shorter hidden loop to extract. Use every GIF frame, without `maxFrames` or a background colour-key.

### Remove old names outright

Delete the source GIFs, generated modules, loaders, names and schema values. An alias or silent fallback would leave permanent compatibility code, and breaking old configurations was explicitly accepted.

### Order the names with the planets last

Use ruby, emerald, diamond, megamind, pearl, earth, sun. Retained icons keep their relative order and completions list the new icons together.

## Risks / Trade-offs

- [Kitty and Ghostty outside fullscreen can still resend 94 to 100 KB when output shifts the footer, up to twice the heaviest current icon] → Smoke-test streaming output there if such a terminal is available. If it lags, address regular-screen uploads or frame count in a follow-up instead of silently changing the animation.
- [A removed name in configuration rejects the whole file] → State this in the changeset, with the replacement names.
- [Terminals could handle indexed PNG transparency differently] → Test that packaged frames decode with transparent corners and check the icons in Rex.
- [ImageMagick versions may quantize slightly differently] → Commit generated modules and test properties, not exact planet bytes.

## Migration Plan

Users replace `coin`, `dehumidifier` or `pmux-bot-type` in `custom_footer.display.animatedIcon` with a supported name, or remove the setting. To roll back, revert the change and remove any planet names from configuration.
