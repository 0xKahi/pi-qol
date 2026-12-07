# Design

## Context

`CustomFooterComponent.renderPathLine` (`src/extensions/custom-footer/footer-component.ts`) builds the directory line. Today the branch is `theme.fg('dim', ' (branch)')`, in one of two code paths depending on whether `colors.directory` is set. Custom colors use `@0xkahi/cli-dye` (`dye.colorize`, `dye.hex`), which returns plain strings when `dye.enabled` is false. Requirements: see `specs/custom-footer-terminal-styling/spec.md`.

## Goals / Non-Goals

**Goals:**
- One branch-segment builder used by both directory-color paths.
- Width calculation and truncation keep working with the pill's ANSI codes.

**Non-Goals:**
- Nerd Font detection (the footer already assumes Nerd Font icons).
- Making the branch icon or caps configurable via `icons.*`.
- Configurable pill foreground (always theme `text`).

## Decisions

- **Default in schema, not render code.** `CustomFooterColorsSchema.gitBranchBg = ColorHexSchema.optional().default('#444a73')`; the partial schema stays `ColorHexSchema.optional()`. Render code reads `config.colors.gitBranchBg` as a guaranteed string. Alternative (fallback `?? '#444a73'` in render) spreads the default across files.
- **Glyph constants in the component module.** `BRANCH_PILL_LEFT = '\uE0B6'`, `BRANCH_ICON = '\uF418'`, `BRANCH_PILL_RIGHT = '\uE0B4'`, written as escapes so they survive editors and reviews.
- **Composition.** A private `renderBranchSegment(branch, config)`:
  - if `!dye.enabled` -> `theme.fg('dim', ' (branch)')` (current behavior).
  - else -> `' ' + dye.colorize(LEFT, { fg: hex(bg) }) + dye.colorize(theme.fg('text', `${ICON} ${branch}`), { bg: hex(bg) }) + dye.colorize(RIGHT, { fg: hex(bg) })`.
  Theme `fg` only emits/reset foreground codes, so wrapping it with a dye background keeps the bg across the body. Both `renderPathLine` branches append this segment; in the uncolored-directory path the branch is removed from the dim `rawLine` and appended separately, before the dim ` • session`.
- **Fallback keyed on `dye.enabled`.** That is the same switch that decides whether custom colors appear; glyphs without background look broken, so the old text is preferable.

## Risks / Trade-offs

- [Theme `text` resets may also clear background in some theme implementations] -> cover with a test asserting the raw (unstripped) body contains the `48;2;` background sequence for the configured color; if it fails, apply bg inside the theme call instead.
- [Truncation can cut the pill mid-way, dropping the right cap] -> acceptable; `truncateToWidth` already handles ANSI and appends `...`.
- [Users without a Nerd Font see tofu boxes] -> consistent with existing default icons; documented in README.
