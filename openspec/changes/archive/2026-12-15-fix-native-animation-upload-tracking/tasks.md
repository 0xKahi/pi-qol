# Tasks

## 1. Confirm native uploads from displayed output

- [x] 1.1 Update test/custom-footer/footer-animated-icon.test.ts to model rendered versus committed lines separately. Reproduce the missing upload by discarding multiple renders on a nonempty screen with both cached and asynchronously loaded frames.
- [x] 1.2 Pass fullscreen snapshots from footer-component.ts into animated-icon/renderer.ts and implement pending and confirmed states. Verify full uploads until commit, correct idle or working playback, and placement-only output across subsequent commits and activity changes.
- [x] 1.3 Test that an empty screen permits confirmation after the first committed upload, while an unavailable snapshot forces complete uploads on every eligible render. Verify neither case schedules native timers or extra repaints.

## 2. Invalidate safely

- [x] 2.1 Reset evidence on layout, mode, visibility, selection, explicit invalidation and teardown transitions. Extend renderer tests to discard the first replacement and verify the next visible output still carries all frames.
- [x] 2.2 Check every new candidate for stale matches and replace the entire slot on collision. Test invalidated idle → discarded working → idle with unchanged previous output. Verify fresh IDs in encoded commands, stable retries and no stale confirmation.
- [x] 2.3 Retain all outstanding deletions across replacements and hide passes. Test multiple rotations, discarded hide output, clear and disposal while pending. Verify synchronized cleanup, no leaked IDs and no deletion of the new placement.
- [x] 2.4 Invalidate native evidence before timer-based placement. Test native → timer → native with the same layout and verify a complete upload precedes placement-only playback without throwing.

## 3. Verify integration

- [x] 3.1 Use a real TuiAltScreen with a fake terminal and nested VStack layout (auto-sized dock and footer container). Start with a nonempty screen, verify measurement and paint both render the footer, and assert the first visible icon write includes the base image and all additional frames. Change playback and verify no frame data is retransmitted.
- [x] 3.2 Run bun test, bun run type-check and bun run lint. Confirm regular-screen full uploads, WezTerm timer stepping, provider icons and deferred loading remain covered and passing.
