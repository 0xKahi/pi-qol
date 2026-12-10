# Proposal

## Why

The subscription usage cache lives in memory per pi process with a 60-second time-to-live. Every new pi session starts cold and fetches immediately, and every running session polls independently, so opening 2-3 sessions shortly after a refresh bursts the Claude usage endpoint and triggers HTTP 429 rate limits.

## What Changes

- Persist subscription usage cache entries in files shared by every pi process on the machine, one per provider (`<agentDir>/extensions/pi-qol/usage-cache/<provider>.json`).
- Measure the 60-second time-to-live from the last fetch attempt by **any** process, failures included, so at most one automatic request per provider is made per minute across all sessions.
- Guard fetches with a per-provider cross-process lock so concurrent sessions never request the same provider at the same time; a lock held longer than a stale timeout is taken over.
- Re-check the shared entry after acquiring the lock so a process that lost the race uses the winner's result instead of fetching again.
- New sessions show the last shared result immediately instead of waiting for their first fetch.
- Other sessions pick up results written by another process on their next freshness check, without file watching.
- **Manual refresh (`r` in the Usage section) changes**: it still bypasses the 60-second time-to-live, but is skipped when any process attempted a fetch for that provider within the last 15 seconds; the cached result is shown instead.
- If a shared cache file is missing, unreadable, or corrupt, the cache behaves as if empty and still works in memory.

Out of scope: HTTP 429 / `Retry-After` backoff, per-account cache keys, file watching, and configurable time-to-live.

## Capabilities

### New Capabilities

_None._

### Modified Capabilities

- `subscription-usage`: the "Shared usage cache" requirement changes from per-plugin-instance in-memory caching to a cache shared across pi processes, with a cross-process time-to-live, cross-process fetch deduplication, and a minimum interval for forced refreshes.
- `model-select-sections`: the "Usage fetching and refresh" requirement changes so pressing `r` is skipped within 15 seconds of the provider's last fetch attempt.

## Impact

- `src/libs/subscription-usage/subscription-usage-cache.ts`: TTL decisions, persistence, locking, and forced-refresh floor.
- New file-store module under `src/libs/subscription-usage/` for reading/writing the shared per-provider JSON and lock files (atomic temp-file + rename, `Date` serialization).
- `src/libs/subscription-usage/subscription-usage-api.util.ts`: new constants (manual refresh floor, stale lock timeout).
- `src/index.ts`: wires the shared store path into `SubscriptionUsageCache`.
- `test/subscription-usage/cache.test.ts` and new store tests.
- No new dependencies; uses `node:fs` only. Writes a new `usage-cache/` directory under the pi agent directory.
