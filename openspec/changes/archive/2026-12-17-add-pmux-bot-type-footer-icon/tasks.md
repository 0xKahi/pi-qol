# Tasks

## 1. Package the typing bot

- [x] 1.1 Record baseline frame loads, timer/render counts and native upload bytes for existing icons using the footer test harness over a fixed working and idle interval; retain results for comparison.
- [x] 1.2 Add the supplied GIF to scripts/animated-icons, update scripts/build-animated-icons.ts for hyphenated names and generate the module. Verify a valid PMUX_BOT_TYPE_FRAMES export and no unrelated frame changes.
- [x] 1.3 Extend the name list and lazy registry. Test 12 packaged 36x36 frames at 90 ms, frame zero on settle, random coverage of all eight names and no eager imports.
- [x] 1.4 Update custom-footer-config.schema.ts and run bun run buildSchema. Test full and partial configs accept the bot but reject off. Check README configuration and random pool against the generated schema.

## 2. Switch icons within a session

- [x] 2.1 Share selection resolution in AnimatedIconState. Test live selection, unchanged selections, one random draw per invocation, clearing and unconditional reset to configured or unset on session start.
- [x] 2.2 Register pi-qol-footer-icon in custom-footer/index.ts with native argument completions. Test empty and partial prefixes, exact names, random, off, invalid arguments and disabled footer feedback without modal, config writes or completion-triggered loads.
- [x] 2.3 Exercise the command through the mounted footer. Verify switching from unset, during work and pending loads, off, narrow and unsupported terminals, discarded fullscreen replacements and cleanup without duplicate timers or stale repaints.
- [x] 2.4 Document session scope and examples in README and confirm every documented argument matches the completion list.

## 3. Integration and performance

- [x] 3.1 Repeat the baseline comparison, verifying unchanged existing-icon loads, cadence and upload reuse. Report any regression, generated size and bot upload bytes; confirm 90 ms fallback only while visible and working and no native or idle timer.
- [x] 3.2 Run bun test and bun run type-check; smoke-test Pi autocomplete, switching and session reset on a Kitty-capable terminal and report any unavailable checks.
