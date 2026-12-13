# Design

## Context

The ImageMagick builder derives timing from GIFs and resizes cropped artwork to 36x36 PNGs. The supplied 48x48 GIF contains 16 frames at 100 ms each. Its final pose nearly repeats the first.

## Goals / Non-Goals

**Goals:** Preserve pixel alignment and transparency and produce the same frame and delay format as existing icons.

**Non-Goals:** Runtime image loading, user-defined icons, configurable speed, or changes to terminal rendering.

## Decisions

- Keep the original GIF in `scripts/animated-icons/megamind-grid.gif`. Reuse the existing GIF builder and preserve all other icons.
- Use only frames 0 through 14 and their corresponding delays. Exclude frame 15 for this icon alone to avoid an extra hold.
- Resize the coalesced frames to 36x36 with consistent alignment and transparency.
- Register the generated data through the existing icon map and append the name to the selection list. Use the same data for native and timer playback rather than adding renderer branches.

## Risks / Trade-offs

- Scaling may affect pixel detail → check readability at two columns on a Kitty-capable terminal.
- A sixth entry changes seeded random index boundaries → exercise all six buckets and verify selection stays stable within a session.

## Migration Plan

Ship generated frames and schema together. Existing settings need no migration. Before downgrading, users who explicitly selected Megamind should unset it or select a previously supported icon.
