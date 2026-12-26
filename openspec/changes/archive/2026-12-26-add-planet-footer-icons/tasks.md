# Tasks

## 1. Package the planet frames

- [x] 1.1 Copy `earth.gif` and `sun.gif` from `/Users/kahi/Desktop/code/jojo/jojo-sprite-slop/gifs/planets/final/` into `scripts/animated-icons/` and verify the copies match with `cmp`.
- [x] 1.2 Add the optional `colors` setting to `scripts/build-animated-icons.ts`, add the planets at 64 colours, drop the three removed sources, and delete their GIFs and frame modules. Run `bun run buildAnimatedIcons`; verify two new modules exist and the retained modules have no git diff.

## 2. Replace the icon set

- [x] 2.1 Update `types.ts`, `icons.ts` and `custom-footer-config.schema.ts` to the seven names in design order, then run `bun run buildSchema`. Verify `bun run type-check` passes and `assets/config.schema.json` lists exactly the seven names plus `random`.
- [x] 2.2 Update `animated-icon-frames.test.ts` and `config-schema.test.ts`: each planet has 72 distinct 36x36 frames at 100 ms with transparent corners, and the three removed names are rejected in full and partial configs. Verify both files pass.
- [x] 2.3 Update `animated-icon-state.test.ts`, `registration.test.ts` and `footer-animated-icon.test.ts`: random covers all seven icons, `ear` completes only to `earth`, removed names show command usage, and planets cycle and settle to frame zero. Keep the existing switching, stale-load and discarded-upload coverage using current names. Verify all three files pass.
- [x] 2.4 Update README names, counts, playback text and command example, plus `src/extensions/custom-footer/codemap.md`. Add a changeset that names the added and removed icons and warns that an old name rejects the whole config. Verify `git grep -nE 'pmux-bot|dehumidifier|\bcoin\b'` finds only the changelog, OpenSpec files, the changeset and rejection tests.

## 3. Integration and performance

- [x] 3.1 Measure timer bytes per tick and native upload bytes for each planet through the real renderer and record them in `measurements.md` in this change. Verify no planet exceeds 2,000 timer bytes per tick or 110,000 native upload bytes, and that a confirmed fullscreen upload is reused without frame data.
- [x] 3.2 Run `bun test`, `bun run type-check` and `bun run lint`; verify all pass.
- [x] 3.3 Check both planets in Rex, idle and working, for transparency and smooth playback. Check streaming output in Kitty or Ghostty outside fullscreen if available. Record results and any unavailable checks in `measurements.md`.
