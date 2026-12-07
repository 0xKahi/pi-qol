# Proposal

## Why

The custom footer shows the git branch as a dim ` (branch)` suffix, which is easy to miss next to the colored directory and agent badge. A rounded Nerd Font "pill" with a branch icon makes the current branch stand out and matches the footer's existing Nerd Font styling.

## What Changes

- Render the git branch on the directory line as a rounded pill: left cap `U+E0B6`, branch icon `U+F418`, a space, the branch name, right cap `U+E0B4`.
- The pill body uses Pi's `text` theme foreground on a configurable background; both caps use the background color as their foreground (no background) so the pill looks rounded.
- Add optional `custom_footer.colors.gitBranchBg` (`#RRGGBB`), defaulting to `#444a73`.
- The pill renders regardless of whether `colors.directory` is configured.
- When terminal color output is disabled, keep the current plain ` (branch)` text instead of bare glyphs.
- Spacing is unchanged: one space before the branch segment, and the session name still follows as ` • name`.
- No Nerd Font detection is added; the footer already assumes a Nerd Font for its default icons.

## Capabilities

### New Capabilities

_None._

### Modified Capabilities

- `custom-footer-terminal-styling`: adds a requirement for git branch pill styling, its configurable background color with default, and its color-disabled fallback.

## Impact

- `src/schemas/custom-footer-config.schema.ts`: new `colors.gitBranchBg` in full (with default) and partial schemas.
- `assets/config.schema.json`: regenerated via `bun run buildSchema`.
- `src/extensions/custom-footer/footer-component.ts`: `renderPathLine` branch segment.
- Tests: `test/custom-footer/footer-component.test.ts`, `test/custom-footer/config-schema.test.ts`.
- Docs: `README.md` custom footer options table and example config.
- No new dependencies; non-breaking (existing configs gain the default color).
