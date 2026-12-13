# Tasks

## 1. Generate the packaged icon

- [x] 1.1 Copy the supplied `megamind-grid.gif` into `scripts/animated-icons/` and verify the copy is byte-identical with 16 frames at 48x48.
- [x] 1.2 Extend and document `scripts/build-animated-icons.ts` with the Megamind GIF and its 15-frame limit. Run `bun run buildAnimatedIcons` twice and verify reproducible output with no changes to existing GIF-derived modules.
- [x] 1.3 Check in the generated Megamind module and extend `animated-icon-frames.test.ts` to verify 15 distinct 36x36 PNGs and 15 delays of 100 ms. Compare the generated frames against transformed GIF frames 0 through 14 in order.

## 2. Expose Megamind in the footer

- [x] 2.1 Add the name and frame set to the animated-icon registry and selection list. Update state and registration tests to cover direct choice, all six random buckets and stable selection within each session.
- [x] 2.2 Extend the footer config enum, run `bun run buildSchema` and confirm the generated schema and config tests accept megamind while preserving omission and invalid-value behavior.
- [x] 2.3 Extend footer animation tests to check native and timer playback timing, looping and return to the first frame on settle. Run `bun test test/custom-footer` and verify all tests pass.
- [x] 2.4 Update the README options and random pool, plus the custom-footer codemap. Check the names against the generated schema and confirm the docs describe idle and working behavior.

## 3. Integration checks

- [x] 3.1 Run `bun run type-check`, `bun run lint` and `bun test`; verify all pass.
- [x] 3.2 In a Kitty-capable terminal verify the two-column smile, smooth 1.5-second turns and immediate idle reset. Confirm no icon or reserved space on an unsupported terminal.
