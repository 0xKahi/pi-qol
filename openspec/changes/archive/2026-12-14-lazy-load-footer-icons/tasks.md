# Tasks

## 1. Load frames on demand

- [x] 1.1 Replace the eager registry with typed per-icon loaders and a synchronous cache of successful results. Verify repeat lookups reuse frame references without reimporting and failures are not cached. Adapt frame tests to await each loader and verify existing frame counts, data and delays.
- [x] 1.2 Route prefix and timer scheduling through renderer-local load state. Use controlled promises to verify zero loads when ineligible, one request for fixed or random selection across repaints, and no placeholder or timer while pending.
- [x] 1.3 Adapt footer-animated-icon.test.ts, footer-component.test.ts and registration.test.ts for async readiness and verify idle frame zero, working playback, native upload reuse and timer fallback even if activity changes mid-load. Update the custom footer codemap to describe the loading boundary.

## 2. Protect the footer lifecycle

- [x] 2.1 Guard completions by request identity and invalidate synchronously on disable. Queue completion before deferred cleanup and verify no icon repaint or synchronous terminal writes, including rapid re-enable. Test late results across different and same-icon resets, clear, disable and disposal; assert no stale render request, timer or placement.
- [x] 2.2 Preserve readiness across resize and repaint invalidation. Test shrinking to zero while pending, widening, inline cleanup and exactly one completion repaint when eligible despite hidden placement. Verify same-name resets and clear/reuse show ready frames immediately, and activity before the next prefix cannot animate a stale icon.
- [x] 2.3 Handle failed imports and document the temporary or failed icon omission in README.md. Test no unhandled rejection or retry loop and a fresh attempt next session.

## 3. Verify integration

- [x] 3.1 Automate isolated frame-load traces without eager fixtures under both Bun (module cache) and Node with Pi-style jiti (moduleCache: false, trace frame file reads). Verify zero at extension import and for disabled icons, then only the selected module on eligible display and no reimport on same-name session reset.
- [x] 3.2 Run bun test and bun run type-check. Smoke-test the packaged extension in Pi to confirm dynamic imports resolve and a selected icon appears and animates.
