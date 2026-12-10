import { afterEach, expect, test } from 'bun:test';
import { chmodSync, mkdtempSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  deserializeSharedUsageEntry,
  FileSubscriptionUsageStore,
  MemorySubscriptionUsageStore,
  serializeSharedUsageEntry,
  type SharedUsageEntry,
} from '../../src/libs/subscription-usage/subscription-usage-store';

const dirs: string[] = [];
const temporaryDirectory = () => {
  const dir = mkdtempSync(join(tmpdir(), 'pi-qol-usage-store-'));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

test('serialization round-trips results and successful windows with revived dates', () => {
  const windows = [{ label: '5h', usedPercent: 20, resetAt: new Date('2026-01-01T00:00:00Z'), windowSeconds: 18_000 }];
  const entry: SharedUsageEntry = {
    attemptAt: 123,
    result: { status: 'ok', label: 'Claude', windows },
    lastSuccess: { windows, fetchedAt: 120 },
  };
  const revived = deserializeSharedUsageEntry(serializeSharedUsageEntry(entry));
  expect(revived).toEqual(entry);
  expect(revived?.lastSuccess?.windows[0]?.resetAt).toBeInstanceOf(Date);
  if (revived?.result?.status === 'ok') expect(revived.result.windows[0]?.resetAt).toBeInstanceOf(Date);
});

test('invalid JSON, versions and envelope shapes are ignored', () => {
  expect(deserializeSharedUsageEntry('{')).toBeUndefined();
  expect(deserializeSharedUsageEntry('{"version":2,"attemptAt":123}')).toBeUndefined();
  expect(deserializeSharedUsageEntry('{"version":1,"attemptAt":"123"}')).toBeUndefined();
});

test('invalid reset dates are dropped without discarding windows', () => {
  const window = { label: '5h', usedPercent: 20, resetAt: 'not-a-date' };
  const revived = deserializeSharedUsageEntry(JSON.stringify({
    version: 1,
    attemptAt: 123,
    result: { status: 'ok', label: 'Claude', windows: [window] },
    lastSuccess: { windows: [window], fetchedAt: 120 },
  }));
  expect(revived?.result).toEqual({ status: 'ok', label: 'Claude', windows: [{ label: '5h', usedPercent: 20 }] });
  expect(revived?.lastSuccess?.windows).toEqual([{ label: '5h', usedPercent: 20 }]);
});

test('empty or wholly invalid windows drop ok results and last successes', () => {
  for (const windows of [[], [{ label: '5h', usedPercent: 'invalid' }]]) {
    const revived = deserializeSharedUsageEntry(JSON.stringify({
      version: 1,
      attemptAt: 123,
      result: { status: 'ok', label: 'Claude', windows },
      lastSuccess: { windows, fetchedAt: 120 },
    }));
    expect(revived).toEqual({ attemptAt: 123 });
  }
});

test('memory store excludes a second lock until unlock', () => {
  const store = new MemorySubscriptionUsageStore();
  expect(store.tryLock('anthropic')).toBe(true);
  expect(store.tryLock('anthropic')).toBe(false);
  store.unlock('anthropic');
  expect(store.tryLock('anthropic')).toBe(true);
});

test('file store shares entries and notices another instance writing an update', () => {
  const dir = temporaryDirectory();
  const a = new FileSubscriptionUsageStore(dir);
  const b = new FileSubscriptionUsageStore(dir);
  expect(b.read('anthropic')).toBeUndefined();
  a.write('anthropic', { attemptAt: 1 });
  expect(b.read('anthropic')).toEqual({ attemptAt: 1 });
  expect(b.read('anthropic')).toEqual({ attemptAt: 1 });
  a.write('anthropic', { attemptAt: 12345, result: { status: 'network', label: 'Claude' } });
  expect(b.read('anthropic')).toEqual({ attemptAt: 12345, result: { status: 'network', label: 'Claude' } });
});

test('file store treats corrupt entries as empty, including after a cached read', () => {
  const dir = temporaryDirectory();
  const store = new FileSubscriptionUsageStore(dir);
  store.write('anthropic', { attemptAt: 1 });
  expect(store.read('anthropic')).toEqual({ attemptAt: 1 });
  writeFileSync(join(dir, 'anthropic.json'), '{');
  expect(store.read('anthropic')).toBeUndefined();
});

test('an unusable directory degrades gracefully and allows local fetches', () => {
  const dir = temporaryDirectory();
  writeFileSync(join(dir, 'file'), 'not a directory');
  const store = new FileSubscriptionUsageStore(join(dir, 'file', 'sub'));
  expect(() => store.write('anthropic', { attemptAt: 1 })).not.toThrow();
  expect(store.read('anthropic')).toBeUndefined();
  expect(store.tryLock('anthropic')).toBe(true);
  expect(() => store.unlock('anthropic')).not.toThrow();
});

test('file store locks exclude other instances until unlocked', () => {
  const dir = temporaryDirectory();
  const a = new FileSubscriptionUsageStore(dir);
  const b = new FileSubscriptionUsageStore(dir);
  expect(a.tryLock('anthropic')).toBe(true);
  expect(b.tryLock('anthropic')).toBe(false);
  a.unlock('anthropic');
  expect(b.tryLock('anthropic')).toBe(true);
  b.unlock('anthropic');
});

test.skipIf(process.getuid?.() === 0)('an existing read-only directory permits degraded fetching', () => {
  const dir = temporaryDirectory();
  const store = new FileSubscriptionUsageStore(dir);
  chmodSync(dir, 0o555);
  try {
    expect(store.tryLock('anthropic')).toBe(true);
    expect(() => store.write('anthropic', { attemptAt: 1 })).not.toThrow();
    expect(() => store.read('anthropic')).not.toThrow();
    expect(store.read('anthropic')).toBeUndefined();
    expect(() => store.unlock('anthropic')).not.toThrow();
  } finally {
    chmodSync(dir, 0o755);
  }
});

test('a removed directory is recreated when claiming after first use', () => {
  const dir = temporaryDirectory();
  const store = new FileSubscriptionUsageStore(dir);
  expect(store.tryLock('anthropic')).toBe(true);
  store.unlock('anthropic');
  rmSync(dir, { recursive: true });
  expect(store.tryLock('anthropic')).toBe(true);
  expect(new FileSubscriptionUsageStore(dir).tryLock('anthropic')).toBe(false);
  store.unlock('anthropic');
});

test('a write to a removed directory resets directory initialization', () => {
  const dir = temporaryDirectory();
  const store = new FileSubscriptionUsageStore(dir);
  store.write('anthropic', { attemptAt: 1 });
  rmSync(dir, { recursive: true });
  expect(() => store.write('anthropic', { attemptAt: 2 })).not.toThrow();
  store.write('anthropic', { attemptAt: 3 });
  expect(store.read('anthropic')).toEqual({ attemptAt: 3 });
});

test('a stale owner cannot unlock the replacement owner’s claim', () => {
  const dir = temporaryDirectory();
  const a = new FileSubscriptionUsageStore(dir);
  const b = new FileSubscriptionUsageStore(dir);
  const c = new FileSubscriptionUsageStore(dir);
  expect(a.tryLock('anthropic')).toBe(true);
  const old = new Date(Date.now() - 30_000);
  utimesSync(join(dir, 'anthropic.lock'), old, old);
  expect(b.tryLock('anthropic')).toBe(true);
  a.unlock('anthropic');
  expect(c.tryLock('anthropic')).toBe(false);
  b.unlock('anthropic');
  expect(c.tryLock('anthropic')).toBe(true);
  c.unlock('anthropic');
});

test('read cache detects replaced files with unchanged size and mtime', () => {
  const dir = temporaryDirectory();
  const store = new FileSubscriptionUsageStore(dir);
  const path = join(dir, 'anthropic.json');
  store.write('anthropic', { attemptAt: 1 });
  const fixedTime = new Date('2026-01-01T00:00:00Z');
  utimesSync(path, fixedTime, fixedTime);
  const before = statSync(path);
  expect(store.read('anthropic')).toEqual({ attemptAt: 1 });
  const replacement = join(dir, 'replacement.json');
  writeFileSync(replacement, serializeSharedUsageEntry({ attemptAt: 2 }));
  utimesSync(replacement, fixedTime, fixedTime);
  renameSync(replacement, path);
  expect(statSync(path).mtimeMs).toBe(before.mtimeMs);
  expect(statSync(path).size).toBe(before.size);
  expect(store.read('anthropic')).toEqual({ attemptAt: 2 });
});

test('stale locks are reclaimed after the configured timeout', () => {
  const dir = temporaryDirectory();
  const now = Date.now();
  const a = new FileSubscriptionUsageStore(dir);
  const b = new FileSubscriptionUsageStore(dir, { now: () => now, lockStaleMs: 1000 });
  expect(a.tryLock('anthropic')).toBe(true);
  const old = new Date(now - 1001);
  utimesSync(join(dir, 'anthropic.lock'), old, old);
  expect(b.tryLock('anthropic')).toBe(true);
  expect(a.tryLock('anthropic')).toBe(false);
  b.unlock('anthropic');
});
