# Design

## Context

See proposal.md - Why. Current state relevant to the approach:

- `SubscriptionUsageCache` (`src/libs/subscription-usage/subscription-usage-cache.ts`) keeps `entries` and `lastAttemptAt` in memory; `src/index.ts` creates one instance per pi process.
- The footer calls `ensureFresh(provider)` on every render (`footer-component.ts`). The Usage section calls `ensureFresh` for all providers on activation and `refresh(provider)` on `r`; its tabs render from `get(provider)`, and the modal re-renders every second while the Usage section is active.
- `ensureFresh`/`get` are synchronous and called from render paths; they must stay synchronous and cheap.
- `UsageResult`/`RateWindow` contain `Date` values (`resetAt`), so persistence needs explicit (de)serialization.
- Fetch timeout is 10 s (`SUBSCRIPTION_USAGE_FETCH_TIMEOUT_MS`); TTL is 60 s (`SUBSCRIPTION_USAGE_TTL_MS`).

## Goals / Non-Goals

**Goals:**
- One automatic request per provider per 60 s across all pi processes, including at startup bursts.
- Keep the existing public surface of `SubscriptionUsageCache` (`get`, `ensureFresh`, `refresh`, `subscribe`, `formatResetDescription`) so consumers do not change.
- Keep tests deterministic via injection (clock, API, store).

**Non-Goals:**
- Real-time push to other processes (no `fs.watch`); propagation happens on the next `get`/`ensureFresh`.
- 429 / `Retry-After` backoff, per-account keys, configurable TTL.
- Cross-machine or network-filesystem correctness.

## Decisions

### 1. Storage layout: one JSON file + one lock file per provider

```
<getAgentDir()>/extensions/pi-qol/usage-cache/
  anthropic.json        { version: 1, attemptAt, result, lastSuccess }
  anthropic.lock        { pid, createdAt }   (exists only while fetching)
  openai-codex.json
  opencode-go.json
```

- Per-provider files mean each file is only ever written by the holder of that provider's lock, so there are no lost updates between providers. A single shared `usage-cache.json` would need a read-modify-write of every provider under a global lock; rejected for that coupling.
- Directory sits next to the existing extension config (`PathUtil.getExtensionConfig` uses `<agentDir>/extensions/pi-qol/`), respecting custom agent dirs. Add a `PathUtil` helper for the directory.
- Timestamps are epoch milliseconds (`Date.now()`), valid across processes on one machine. `resetAt` is stored as an ISO string and revived to `Date` on read; invalid dates are dropped (matching strategy parsing behavior).
- A versioned envelope (`version: 1`); any other version, invalid JSON, or wrong shape is treated as an empty entry.

### 2. A `SubscriptionUsageStore` abstraction injected into the cache

```
interface SubscriptionUsageStore {
  read(provider): SharedUsageEntry | undefined      // sync
  write(provider, entry): void                       // sync, atomic, never throws
  tryLock(provider): boolean                         // sync, never throws
  unlock(provider): void                             // sync, never throws
}
```

- `FileSubscriptionUsageStore` (node:fs, sync APIs) for production; `MemorySubscriptionUsageStore` as the default when no store is given (preserves current single-process behavior and existing tests).
- Sync fs is acceptable: files are < 1 KB and reads are gated by an `mtimeMs` check (Decision 4). Async would force `get()`/`ensureFresh()` to become async and ripple into render code.
- Writes go to `<provider>.json.<pid>.<random>.tmp` then `renameSync` over the target; rename is atomic on the same filesystem, so readers never see partial content. All fs errors are swallowed; the in-memory entry is still updated (spec: Shared cache file resilience).

### 3. Cross-process lock via exclusive create

- `tryLock`: `openSync(lockPath, 'wx')`, write `{ pid, createdAt }`. On `EEXIST`, `statSync` the lock; if `now - mtimeMs > 15_000` (`SUBSCRIPTION_USAGE_LOCK_STALE_MS`), `unlinkSync` and retry the exclusive create once. Any other failure returns `false`.
- Stale timeout 15 s > 10 s fetch timeout, so a live fetch is never taken over.
- `unlock` unlinks in a `finally` after the result is written.
- If the lock directory cannot be created at all (unwritable agent dir), `tryLock` returns `true` in "degraded" mode so the process still fetches with in-memory dedupe only. Rejected alternative: refusing to fetch, which would hide usage permanently on read-only setups.
- Alternatives considered: `proper-lockfile` (new dependency, async), `flock` (not portable from Node). Exclusive create is enough for a single-machine, low-contention case.

### 4. Freshness flow

```
ensureFresh(p) / refresh(p, forced)
   |
   v
syncFromStore(p)            stat <p>.json; if mtimeMs changed -> read, merge into memory,
   |                        schedule notify (queueMicrotask) if newer than memory
   v
due?   auto:   now - attemptAt > 60s
       forced: now - attemptAt >= 15s
   | no -> return cached
   v
local inFlight? -- yes --> return cached
   | no
   v
store.tryLock(p) -- false --> return cached (another process is fetching)
   | true
   v
syncFromStore(p) again; re-evaluate "due?"  -- not due --> unlock, return cached
   | due
   v
attemptAt = now; inFlight = true; store.write(p, entry)   <- claim is visible to others
   |
   v
api.fetchUsage(strategy)  (async)
   |
   v
entry.result = r; if ok -> lastSuccess = { windows, fetchedAt: now }
store.write(p, entry); store.unlock(p); inFlight = false; notify listeners
```

- `attemptAt` is written at claim time, so failed and crashed attempts both count toward the 60 s TTL and the 15 s forced floor (spec: Failed attempts count toward the time-to-live).
- `get(p)` also calls `syncFromStore(p)` so the Usage tabs (which render from `get` on a 1 s tick) pick up another process's result while the modal is open. The footer picks it up through `ensureFresh` on its next render.
- Notifications triggered by a disk sync are deferred with `queueMicrotask` to avoid re-entrant `requestRender` from inside a render.
- `inFlight` stays process-local; it is not persisted. "In progress elsewhere" is represented by the lock file, not the entry.
- A shared entry replaces the in-memory one only if its `attemptAt` is newer, so a process's own in-flight claim is not overwritten by an older file.

### 5. Constants

In `subscription-usage-api.util.ts`, next to the existing TTL:
- `SUBSCRIPTION_USAGE_TTL_MS = 60_000` (unchanged)
- `SUBSCRIPTION_USAGE_MIN_FORCED_REFRESH_MS = 15_000`
- `SUBSCRIPTION_USAGE_LOCK_STALE_MS = 15_000`

`SubscriptionUsageCache` options gain `store?`, `minForcedRefreshMs?`; the existing `ttlMs` and `now` stay injectable.

### 6. Wiring

`src/index.ts` constructs `new SubscriptionUsageCache({ api, store: new FileSubscriptionUsageStore(PathUtil.subscriptionUsageCacheDir()) })`.

## Risks / Trade-offs

- [Sync fs on the render path] → stat-only when unchanged; full read only when `mtimeMs` moves; files are tiny.
- [Other sessions see a result only on their next render] → acceptable; the footer re-renders on normal activity, and the Usage section re-renders every second. Documented non-goal.
- [Crashed process leaves a lock] → stale takeover after 15 s; a crash also leaves `attemptAt` written, so at most one extra request per TTL.
- [Different accounts for the same provider across sessions share one entry] → out of scope; the last writer wins and the next fetch corrects it.
- [Wall clock jumps backwards] → `now - attemptAt` becomes negative, so nothing is due until the clock catches up; bounded by the size of the jump. Treat a negative age larger than the TTL as stale to cap it.
- [Manual `r` within 15 s appears to do nothing] → by design (spec: Forced refresh minimum interval); the cached data stays visible.

## Migration Plan

- No migration: the cache directory is created lazily on first write. Old versions ignore it.
- Rollback: revert the code; the leftover `usage-cache/` directory is harmless and can be deleted.
