# Tasks

## 1. Coin frame assets

- [x] 1.1 Add `{ name: 'coin', file: 'coin.gif' }` to the `ICONS` list in `scripts/build-animated-icons.ts`, widen `IconSource['name']` to include `'coin'`, and note in the background comment that `coin.gif` already has a transparent backdrop (no colour-key). Verify by `bun run type-check` passing.
- [x] 1.2 Run `bun run buildAnimatedIcons` and verify it reports `src/extensions/custom-footer/animated-icon/frames/coin.ts (7 frames, 100/100/100/100/100/100/100 ms)` and that the regenerated `ruby.ts`, `emerald.ts`, `diamond.ts` show no diff in `git status`.

## 2. Icon registry and random pool

- [x] 2.1 Add `'coin'` to `ANIMATED_ICON_NAMES` in `src/extensions/custom-footer/animated-icon/types.ts` and register `coin: COIN_FRAMES` in `animated-icon/icons.ts`. Verify by `bun run type-check` passing, since the `Record<AnimatedIconName, ...>` must be exhaustive.
- [x] 2.2 Add a coin timing assertion (`[100, 100, 100, 100, 100, 100, 100]`) to `test/custom-footer/animated-icon-frames.test.ts` and verify `bun test test/custom-footer/animated-icon-frames.test.ts` passes. The parameterised frame test then also validates coin's 36x36 PNG frames.
- [x] 2.3 Update the random-selection cases in `test/custom-footer/animated-icon-state.test.ts` for a 4-icon pool (`0` → ruby, `0.25` → emerald, `0.5` → diamond, `0.99` → coin) and verify `bun test test/custom-footer/animated-icon-state.test.ts` passes.

## 3. Configuration schema

- [x] 3.1 Add `'coin'` to `AnimatedIconSchema` in `src/schemas/custom-footer-config.schema.ts`, add `'coin'` to the accepted values in `test/custom-footer/config-schema.test.ts`, and verify `bun test test/custom-footer/config-schema.test.ts` passes (an unsupported value such as `"sapphire"` must still be rejected).
- [x] 3.2 Regenerate `assets/config.schema.json` with `bun run buildSchema` and verify its `animatedIcon` enum lists `ruby`, `emerald`, `diamond`, `coin`, `random`.

## 4. Documentation and release

- [x] 4.1 Update `README.md`: the custom-footer description (around the "small gem" and "`random` picks one of the three gems" text) and the `display.animatedIcon` options table row, so they say "animated icon", list `"coin"`, and state that `random` picks one of the four icons. Verify with `grep -n -i 'gem' README.md` that no stale gem-only wording remains.
- [x] 4.2 Update `src/extensions/custom-footer/codemap.md` to describe an "animated icon" (gems and coin) rather than a "gem icon". Verify by reading the edited lines.
- [x] 4.3 Add a minor changeset in `.changeset/` for `@0xkahi/pi-qol` describing the new `coin` option and its inclusion in `random`. Verify the file has valid changeset frontmatter.

## 5. Integration check

- [x] 5.1 Run `bun run lint`, `bun run type-check`, and `bun test`, and verify they all pass.
- [x] 5.2 Manually set `display.animatedIcon` to `"coin"` in a Kitty-graphics terminal (Kitty, Ghostty, WezTerm, or Rex). Verify the coin shows its face-on frame while idle, spins during an agent run, and stops on its first frame when Pi settles.
