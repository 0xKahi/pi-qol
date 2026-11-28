# Tasks

## 1. Frame assets

- [x] 1.1 Move source GIFs from `temp/` to `scripts/animated-icons/` as `ruby.gif`, `emerald.gif`, `diamond.gif` (from `blue gem.gif`) and remove `temp/`; verify `package.json` `files` does not publish them
- [x] 1.2 Add `scripts/build-animated-icons.ts` (Bun + `magick`) implementing the D1 pipeline (coalesce, transparent background incl. emerald fuzz, square pad, 36x36, PNG base64, per-frame delays) and a `buildAnimatedIcons` package script; verify it runs cleanly and regenerates identical output on a second run
- [x] 1.3 Generate and commit `src/extensions/custom-footer/animated-icon/frames/{ruby,emerald,diamond}.ts`; add a test asserting each set has ≥1 frame, matching `delaysMs` length, positive delays, and valid PNG signatures/dimensions (36x36)

## 2. Rendering spike

- [x] 2.1 Temporarily render a static first frame (2x1, `moveCursor: false`) plus padding before line 1 in Rex, Ghostty or Kitty; verify alignment, transparency, no halo, legibility of all three icons, and that text after the image is not overwritten; record findings (and the per-frame vs per-slot image-ID decision) in design.md Open Questions

## 3. Configuration

- [x] 3.1 Add optional `display.animatedIcon` enum (`ruby | emerald | diamond | random`, no default) to the full and partial schemas in `src/schemas/custom-footer-config.schema.ts`; extend `test/custom-footer/config-schema.test.ts` for omitted, each valid value, and invalid value
- [x] 3.2 Regenerate `assets/config.schema.json` with `bun run buildSchema` and verify the new enum appears
- [x] 3.3 Document `display.animatedIcon` in README `custom_footer` options table and example (Kitty-protocol terminals only, animates while working, random per session); verify table renders correctly

## 4. Activity state and selection

- [x] 4.1 Add `AgentActivityState` (working/idle, listener pattern like `AgentDisplayState`) and `AnimatedIconState` (`animated-icon/animated-icon-state.ts`, per-session icon selection) with unit tests for transitions, notification, and random resolution stable until reset
- [x] 4.2 Wire `registerCustomFooter`: `agent_start` → working, `agent_settled` → idle, `session_start` → idle + resolve icon (random re-picked), `session_shutdown` → idle; ignore `agent_end`; extend `test/custom-footer/registration.test.ts` covering each event including `agent_end` not stopping animation

## 5. Footer icon rendering and animation

- [x] 5.1 Implement the icon renderer (frame selection, `encodeKitty` 2x1 with stable IDs, delete of replaced IDs, per-frame `setTimeout` chain started on working and cleared on idle with frame reset to 0) and integrate into `renderPathLine`: icon + 2 pad + 1 separator, text truncated to `width - 3`; render nothing when unset or `getCapabilities().images !== "kitty"`
- [x] 5.2 Add footer-component tests: unset → line unchanged; kitty + agentName on/off ordering; non-kitty/tmux → unchanged line; narrow width keeps visible width ≤ `width`; footer line count unchanged; idle schedules no timers; working advances frames using source delays; settle returns to frame 0
- [x] 5.3 Implement cleanup in `dispose()` and the runtime-disabled path (clear timer, unsubscribe, delete placed Kitty IDs); add tests verifying no active timer and delete sequences written after dispose/disable
- [x] 5.4 Update `src/extensions/custom-footer/codemap.md` with the animated-icon module, activity state, and data flow

## 6. Integration verification

- [x] 6.1 Run `bun run check` and `bun test`; verify all pass
- [x] 6.2 Manual check in Rex: each icon (and `random` across two sessions) idles on first frame, animates during a prompt run, keeps animating across a retry/queued message, stops after abort, shows nothing under tmux, and causes no visible flicker
- [x] 6.3 Run `openspec validate add-footer-animated-icon --strict` and verify it passes
