import { expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileSubscriptionUsageStore, type SubscriptionUsageStore, MemorySubscriptionUsageStore, pickSubscriptionUsageWindow, resolveSupportedProvider, SUBSCRIPTION_USAGE_TTL_MS, SubscriptionUsageCache, type UsageResult } from '../../src/libs/subscription-usage';

const settle = () => new Promise(resolve => setTimeout(resolve, 0));
test('shared cache deduplicates, honors TTL, forces refresh and retains success on failure', async () => {
  let now = 0;
  let calls = 0;
  let complete: ((result: UsageResult) => void) | undefined;
  const cache = new SubscriptionUsageCache({ ttlMs: 100, minForcedRefreshMs: 0, now: () => now, api: { fetchUsage: () => { calls++; return new Promise(resolve => { complete = resolve; }); } } });
  let notifications = 0;
  const unsubscribe = cache.subscribe(() => notifications++);
  cache.ensureFresh('anthropic');
  cache.ensureFresh('anthropic');
  cache.refresh('anthropic');
  await settle();
  expect(calls).toBe(1);
  expect(cache.get('anthropic')?.inFlight).toBe(true);
  const windows = [{ label: '5h', usedPercent: 30 }];
  complete?.({ status: 'ok', label: 'Claude', windows });
  await settle();
  expect(notifications).toBe(1);
  expect(cache.get('anthropic')?.lastSuccess).toEqual({ windows, fetchedAt: 0 });
  now = 50;
  expect(cache.ensureFresh('anthropic')?.result?.status).toBe('ok');
  await settle();
  expect(calls).toBe(1);
  cache.refresh('anthropic');
  await settle();
  expect(calls).toBe(2);
  complete?.({ status: 'expired', label: 'Claude' });
  await settle();
  expect(cache.get('anthropic')?.result?.status).toBe('expired');
  expect(cache.get('anthropic')?.lastSuccess).toEqual({ windows, fetchedAt: 0 });
  unsubscribe();
  now = 151;
  cache.ensureFresh('anthropic');
  await settle();
  expect(calls).toBe(3);
  complete?.({ status: 'network', label: 'Claude' });
  await settle();
  expect(notifications).toBe(2);
});

test('default TTL uses the shared lib constant', async () => {
  let now = 0;
  let calls = 0;
  const cache = new SubscriptionUsageCache({ now: () => now, api: { fetchUsage: async () => {
    calls++;
    return { status: 'no-auth', label: 'Claude' };
  } } });
  cache.ensureFresh('anthropic');
  await settle();
  now = SUBSCRIPTION_USAGE_TTL_MS;
  cache.ensureFresh('anthropic');
  await settle();
  expect(calls).toBe(1);
  now++;
  cache.ensureFresh('anthropic');
  await settle();
  expect(calls).toBe(2);
});

test('another cache write is adopted by get with exactly one deferred notification', async () => {
  const store = new MemorySubscriptionUsageStore();
  const a = new SubscriptionUsageCache({ store });
  const b = new SubscriptionUsageCache({ store, api: { fetchUsage: async () => ({ status: 'network', label: 'Claude' }) } });
  let notifications = 0;
  a.subscribe(() => notifications++);
  b.ensureFresh('anthropic');
  await settle();
  expect(a.get('anthropic')?.result?.status).toBe('network');
  a.get('anthropic');
  expect(notifications).toBe(0);
  await settle();
  expect(notifications).toBe(1);
});

test('failed attempts remain fresh until strictly older than 60 seconds', async () => {
  let now = 30000;
  let calls = 0;
  const store = new MemorySubscriptionUsageStore();
  store.write('anthropic', { attemptAt: 0, result: { status: 'network', label: 'Claude' } });
  const cache = new SubscriptionUsageCache({ store, now: () => now, api: { fetchUsage: async () => {
    calls++;
    return { status: 'network', label: 'Claude' };
  } } });
  expect(cache.ensureFresh('anthropic')?.result?.status).toBe('network');
  await settle();
  expect(calls).toBe(0);
  now = 60000;
  cache.ensureFresh('anthropic');
  await settle();
  expect(calls).toBe(0);
  now++;
  cache.ensureFresh('anthropic');
  await settle();
  expect(calls).toBe(1);
});

test('forced refresh respects the 15 second floor', async () => {
  let now = 0;
  let calls = 0;
  const cache = new SubscriptionUsageCache({ now: () => now, api: { fetchUsage: async () => {
    calls++;
    return { status: 'network', label: 'Claude' };
  } } });
  cache.ensureFresh('anthropic');
  await settle();
  now = 5000;
  cache.refresh('anthropic');
  await settle();
  expect(calls).toBe(1);
  now = 20000;
  cache.refresh('anthropic');
  await settle();
  expect(calls).toBe(2);
});

test('two caches share one fetch and both adopt its completed result', async () => {
  const store = new MemorySubscriptionUsageStore();
  store.write('anthropic', { attemptAt: 0, result: { status: 'network', label: 'Claude' } });
  let calls = 0;
  let complete: ((result: UsageResult) => void) | undefined;
  const opts = { store, now: () => 60001, api: { fetchUsage: () => {
    calls++;
    return new Promise<UsageResult>(resolve => { complete = resolve; });
  } } };
  const a = new SubscriptionUsageCache(opts);
  const b = new SubscriptionUsageCache(opts);
  a.ensureFresh('anthropic');
  b.ensureFresh('anthropic');
  await settle();
  expect(calls).toBe(1);
  const result: UsageResult = { status: 'ok', label: 'Claude', windows: [{ label: '5h', usedPercent: 30 }] };
  complete?.(result);
  await settle();
  expect(a.get('anthropic')?.result).toEqual(result);
  expect(b.get('anthropic')?.result).toEqual(result);
  expect(b.get('anthropic')?.inFlight).toBe(false);
});

test('new cache reuses recent shared success and failure retains last success', async () => {
  const store = new MemorySubscriptionUsageStore();
  const windows = [{ label: '5h', usedPercent: 30 }];
  const lastSuccess = { windows, fetchedAt: 0 };
  store.write('anthropic', { attemptAt: 0, result: { status: 'ok', label: 'Claude', windows }, lastSuccess });
  let calls = 0;
  const opts = { store, now: () => 5000, api: { fetchUsage: async (): Promise<UsageResult> => {
    calls++;
    return { status: 'network', label: 'Claude' };
  } } };
  const cache = new SubscriptionUsageCache(opts);
  expect(cache.ensureFresh('anthropic')?.lastSuccess).toEqual(lastSuccess);
  await settle();
  expect(calls).toBe(0);
  store.write('anthropic', { attemptAt: 1000, result: { status: 'network', label: 'Claude' }, lastSuccess });
  const restarted = new SubscriptionUsageCache(opts);
  expect(restarted.ensureFresh('anthropic')?.result?.status).toBe('network');
  expect(restarted.get('anthropic')?.lastSuccess).toEqual(lastSuccess);
  await settle();
  expect(calls).toBe(0);
});

test('re-check after claiming reuses a newly written entry and releases the lock', async () => {
  const memory = new MemorySubscriptionUsageStore();
  memory.write('anthropic', { attemptAt: 0, result: { status: 'network', label: 'Claude' } });
  let unlocks = 0;
  let calls = 0;
  const store: SubscriptionUsageStore = {
    read: provider => memory.read(provider),
    write: (provider, entry) => memory.write(provider, entry),
    tryLock: provider => {
      memory.write(provider, { attemptAt: 60001, result: { status: 'no-auth', label: 'Claude' } });
      return memory.tryLock(provider);
    },
    unlock: provider => { unlocks++; memory.unlock(provider); },
  };
  const cache = new SubscriptionUsageCache({ store, now: () => 60001, api: { fetchUsage: async () => {
    calls++;
    return { status: 'network', label: 'Claude' };
  } } });
  expect(cache.ensureFresh('anthropic')?.result?.status).toBe('no-auth');
  await settle();
  expect(calls).toBe(0);
  expect(unlocks).toBe(1);
  expect(memory.tryLock('anthropic')).toBe(true);
});

test('a rejected lock preserves the cached result without fetching', async () => {
  const store = new MemorySubscriptionUsageStore();
  store.write('anthropic', { attemptAt: 0, result: { status: 'expired', label: 'Claude' } });
  store.tryLock = () => false;
  let calls = 0;
  const cache = new SubscriptionUsageCache({ store, now: () => 60001, api: { fetchUsage: async () => {
    calls++;
    return { status: 'network', label: 'Claude' };
  } } });
  expect(cache.ensureFresh('anthropic')?.result?.status).toBe('expired');
  await settle();
  expect(calls).toBe(0);
});

test('backwards clock jumps are stale only when larger than the TTL', async () => {
  const store = new MemorySubscriptionUsageStore();
  store.write('anthropic', { attemptAt: 100000, result: { status: 'network', label: 'Claude' } });
  let now = 99999;
  let calls = 0;
  const cache = new SubscriptionUsageCache({ store, now: () => now, api: { fetchUsage: async () => {
    calls++;
    return { status: 'network', label: 'Claude' };
  } } });
  cache.ensureFresh('anthropic');
  await settle();
  expect(calls).toBe(0);
  now = 40000;
  cache.ensureFresh('anthropic');
  await settle();
  expect(calls).toBe(0);
  now--;
  cache.ensureFresh('anthropic');
  await settle();
  expect(calls).toBe(1);
});

test('Anthropic windows do not cause redundant adoption after completion', async () => {
  const cache = new SubscriptionUsageCache({ now: () => 0, api: { fetchUsage: async () => ({
    status: 'ok', label: 'Claude', windows: [
      { label: '5h', usedPercent: 30, windowSeconds: 18000, resetAt: new Date(50000) },
      { label: 'Week', usedPercent: 10, windowSeconds: undefined, resetAt: undefined },
    ],
  }) } });
  let notifications = 0;
  cache.subscribe(() => notifications++);
  cache.ensureFresh('anthropic');
  await settle();
  expect(notifications).toBe(1);
  const entry = cache.get('anthropic');
  cache.get('anthropic');
  await settle();
  expect(cache.get('anthropic')).toBe(entry);
  expect(notifications).toBe(1);
});

test('two file-backed caches deduplicate and share the completed result', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'usage-cache-'));
  try {
    const first = new FileSubscriptionUsageStore(dir);
    const second = new FileSubscriptionUsageStore(dir);
    first.write('anthropic', { attemptAt: 0, result: { status: 'network', label: 'Claude' } });
    let calls = 0;
    let complete: ((result: UsageResult) => void) | undefined;
    const api = { fetchUsage: () => {
      calls++;
      return new Promise<UsageResult>(resolve => { complete = resolve; });
    } };
    const a = new SubscriptionUsageCache({ store: first, now: () => 60001, api });
    const b = new SubscriptionUsageCache({ store: second, now: () => 60001, api });
    a.ensureFresh('anthropic');
    b.ensureFresh('anthropic');
    await settle();
    expect(calls).toBe(1);
    const result: UsageResult = { status: 'ok', label: 'Claude', windows: [{ label: '5h', usedPercent: 30, windowSeconds: 18000, resetAt: new Date(100000) }] };
    complete?.(result);
    await settle();
    expect(a.get('anthropic')?.result).toEqual(result);
    expect(b.get('anthropic')?.result).toEqual(result);
    expect(b.get('anthropic')?.inFlight).toBe(false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('throwing stores reject unsafe claims but still complete locally after a valid claim', async () => {
  const fail = (): never => { throw new Error('store failure'); };
  let rejectClaim = true;
  let reads = 0;
  let writes = 0;
  let unlocks = 0;
  let calls = 0;
  const store: SubscriptionUsageStore = {
    read: () => { reads++; return fail(); },
    write: () => { writes++; fail(); },
    tryLock: () => rejectClaim ? fail() : true,
    unlock: () => { unlocks++; fail(); },
  };
  const cache = new SubscriptionUsageCache({ store, api: { fetchUsage: async () => {
    calls++;
    return { status: 'network', label: 'Claude' };
  } } });
  let notifications = 0;
  cache.subscribe(() => notifications++);
  expect(() => cache.ensureFresh('anthropic')).not.toThrow();
  await settle();
  expect(calls).toBe(0);
  rejectClaim = false;
  cache.ensureFresh('anthropic');
  expect(cache.get('anthropic')?.inFlight).toBe(true);
  await settle();
  expect(calls).toBe(1);
  expect(reads).toBeGreaterThanOrEqual(3);
  expect(writes).toBe(2);
  expect(unlocks).toBe(1);
  expect(cache.get('anthropic')?.inFlight).toBe(false);
  expect(cache.get('anthropic')?.result?.status).toBe('network');
  expect(notifications).toBe(1);
});

test('provider aliases and soonest-reset window selection', () => {
  for (const alias of ['openai-codex', 'codex', 'openai', 'chatgpt']) expect(resolveSupportedProvider(alias)).toBe('openai-codex');
  expect(resolveSupportedProvider('anthropic')).toBe('anthropic');
  expect(resolveSupportedProvider('opencode-go')).toBe('opencode-go');
  expect(resolveSupportedProvider('opencode')).toBeUndefined();
  expect(resolveSupportedProvider('other')).toBeUndefined();
  expect(resolveSupportedProvider()).toBeUndefined();
  const windows = [{ label: 'Week', usedPercent: 20, resetAt: new Date(1000) }, { label: '5h', usedPercent: 10, resetAt: new Date(500) }];
  expect(pickSubscriptionUsageWindow(windows)).toBe(windows[1]);
  expect(pickSubscriptionUsageWindow([{ label: 'first', usedPercent: 0 }])?.label).toBe('first');
  expect(pickSubscriptionUsageWindow([])).toBeUndefined();
});

test('cache routes GO fetches to the GO strategy', async () => {
  const cache = new SubscriptionUsageCache({ api: { fetchUsage: async strategy => {
    expect(strategy.provider).toBe('opencode-go');
    expect(strategy.label).toBe('OC-GO');
    expect(strategy.request({ token: 'key' }).url).toBe('https://opencode.ai/console/api/go/status');
    return { status: 'ok', label: strategy.label, windows: strategy.parse({ access: { meters: {
      fiveHour: { limitMicroCents: '100', usedMicroCents: '10', resetsAt: '2026-10-12T05:00:00Z' },
    } } }) };
  } } });
  cache.refresh('opencode-go');
  await settle();
  expect(cache.get('opencode-go')?.result?.status).toBe('ok');
  expect(cache.get('opencode-go')?.lastSuccess?.windows[0]?.usedPercent).toBe(10);
});
