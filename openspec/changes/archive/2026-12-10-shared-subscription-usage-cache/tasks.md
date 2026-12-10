# Tasks

## 1. Constants and paths

- [x] 1.1 Add `SUBSCRIPTION_USAGE_MIN_FORCED_REFRESH_MS = 15_000` and `SUBSCRIPTION_USAGE_LOCK_STALE_MS = 15_000` to `src/libs/subscription-usage/subscription-usage-api.util.ts`; verify `bun run type-check` passes.
- [x] 1.2 Add a `PathUtil` helper returning `<getAgentDir()>/extensions/pi-qol/usage-cache` (reusing the existing extension path logic in `src/utils/path.util.ts`); verify with a unit test that the path ends in `extensions/pi-qol/usage-cache`.

## 2. Shared usage store

- [x] 2.1 Create `src/libs/subscription-usage/subscription-usage-store.ts` with the `SubscriptionUsageStore` interface, the `SharedUsageEntry` type (`attemptAt`, `result`, `lastSuccess`), and versioned (de)serialization that revives `resetAt` ISO strings to `Date` and drops invalid dates; verify with tests in `test/subscription-usage/store.test.ts` covering round-trip, invalid JSON, wrong version, and invalid `resetAt`.
- [x] 2.2 Implement `MemorySubscriptionUsageStore` (in-process read/write/lock); verify with store tests that a second `tryLock` fails until `unlock`.
- [x] 2.3 Implement `FileSubscriptionUsageStore` with sync `node:fs`: lazy `mkdirSync(recursive)`, `<provider>.json` atomic write via temp file + `renameSync`, read gated by `statSync().mtimeMs`, and all fs errors swallowed; verify with tmp-dir tests that a write from one store instance is read by a second instance and that an unwritable directory does not throw.
- [x] 2.4 Implement file locking: `openSync(<provider>.lock, 'wx')`, stale takeover when the lock's mtime is older than `SUBSCRIPTION_USAGE_LOCK_STALE_MS`, `unlock` via `unlinkSync`, and degraded `true` when the directory cannot be created; verify with tmp-dir tests for contention between two store instances, stale takeover (injected clock or backdated `utimesSync`), and degraded mode.
- [x] 2.5 Export the store module from `src/libs/subscription-usage/index.ts`; verify `bun run type-check` passes.

## 3. Cache integration

- [x] 3.1 Add `store?` (default `MemorySubscriptionUsageStore`) and `minForcedRefreshMs?` options to `SubscriptionUsageCache`; replace the private `lastAttemptAt` map with `attemptAt` on the entry; verify existing `test/subscription-usage/cache.test.ts` still passes (updating the forced-refresh step to respect the 15 s floor).
- [x] 3.2 Implement `syncFromStore(provider)` (adopt the shared entry only when its `attemptAt` is newer; notify via `queueMicrotask`) and call it from `get` and `ensureFresh`; verify with a cache test where store B's write is visible through cache A's `get` and triggers one notification.
- [x] 3.3 Implement the due check: auto when `now - attemptAt > ttlMs`, forced when `now - attemptAt >= minForcedRefreshMs`, never while the local entry is in flight; verify with tests for a failed attempt within 60 s (no request), forced refresh at 5 s (no request), and forced refresh at 20 s (request).
- [x] 3.4 Implement the claim sequence: `tryLock` → re-sync → re-check due → write `attemptAt` + `inFlight` → fetch → write result → `unlock` (in `finally`) → notify; verify with a test where two caches share one store and both call `ensureFresh` on a stale entry, so exactly one API call is made and both caches end with the result.
- [x] 3.5 Verify with a test that a cache constructed on a store already holding a recent entry returns it from `ensureFresh` without calling the API (new-session scenario), and that a stored failure entry still exposes `lastSuccess`.
- [x] 3.6 Update `src/libs/subscription-usage/codemap.md` to describe the shared store, lock, and freshness flow; verify the file mentions `usage-cache/` and the 15 s forced refresh floor.

## 4. Wiring and integration checks

- [x] 4.1 Construct the cache in `src/index.ts` with `FileSubscriptionUsageStore` at the `PathUtil` usage-cache directory; verify `bun run type-check` and `bun run lint` pass.
- [x] 4.2 Add a model-select test showing `r` within 15 s of the latest attempt makes no request and after 15 s does (`test/model-select/usage-section.test.ts`); verify `bun test test/model-select` passes.
- [x] 4.3 Run the full suite (`bun test`, `bun run type-check`, `bun run lint`) and confirm everything passes.
- [ ] 4.4 Manual check: open three pi sessions on a Claude model within a few seconds and confirm only one `anthropic.json` attempt is recorded (`attemptAt` unchanged across the later sessions) and no 429 appears in the footer.

## Workflow follow-up

- Add a changeset for the release.
- Archive the change after review.
