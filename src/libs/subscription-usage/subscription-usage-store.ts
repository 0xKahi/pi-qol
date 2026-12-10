import type { RateWindow, SubscriptionProvider, UsageResult } from './subscription-usage-api.util';

export const SUBSCRIPTION_USAGE_STORE_VERSION = 1;

/** Persisted per-provider usage state shared across pi processes. `attemptAt` is epoch ms of the latest fetch claim. */
export type SharedUsageEntry = {
  attemptAt: number;
  result?: UsageResult;
  lastSuccess?: { windows: RateWindow[]; fetchedAt: number };
};

export interface SubscriptionUsageStore {
  /** Sync; returns undefined when missing, unreadable, or invalid. */
  read(provider: SubscriptionProvider): SharedUsageEntry | undefined;
  /** Sync, atomic, never throws. */
  write(provider: SubscriptionProvider, entry: SharedUsageEntry): void;
  /** Sync, never throws. True when this caller now owns the provider's fetch claim. */
  tryLock(provider: SubscriptionProvider): boolean;
  /** Sync, never throws. */
  unlock(provider: SubscriptionProvider): void;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function reviveWindow(raw: unknown): RateWindow | undefined {
  if (!isRecord(raw) || typeof raw.label !== 'string' || !isFiniteNumber(raw.usedPercent)) return undefined;
  const window: RateWindow = { label: raw.label, usedPercent: raw.usedPercent };
  if (typeof raw.resetAt === 'string') {
    const resetAt = new Date(raw.resetAt);
    if (Number.isFinite(resetAt.getTime())) window.resetAt = resetAt;
  }
  if (isFiniteNumber(raw.windowSeconds)) window.windowSeconds = raw.windowSeconds;
  return window;
}

function reviveWindows(raw: unknown): RateWindow[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const windows = raw.map(reviveWindow).filter((window): window is RateWindow => window !== undefined);
  return windows.length ? windows : undefined;
}

function reviveResult(raw: unknown): UsageResult | undefined {
  if (!isRecord(raw) || typeof raw.label !== 'string') return undefined;
  const label = raw.label;
  switch (raw.status) {
    case 'ok': {
      const windows = reviveWindows(raw.windows);
      return windows ? { status: 'ok', label, windows } : undefined;
    }
    case 'no-auth':
    case 'expired':
    case 'network':
    case 'unavailable':
      return { status: raw.status, label };
    case 'http-error':
      return isFiniteNumber(raw.httpStatus) ? { status: 'http-error', label, httpStatus: raw.httpStatus } : undefined;
    default:
      return undefined;
  }
}

export function serializeSharedUsageEntry(entry: SharedUsageEntry): string {
  // Date#toJSON serializes resetAt as an ISO string.
  return JSON.stringify({ version: SUBSCRIPTION_USAGE_STORE_VERSION, ...entry });
}

/** Parses a persisted entry; returns undefined for invalid JSON, wrong version, or wrong shape. */
export function deserializeSharedUsageEntry(text: string): SharedUsageEntry | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isRecord(raw) || raw.version !== SUBSCRIPTION_USAGE_STORE_VERSION || !isFiniteNumber(raw.attemptAt)) return undefined;
  const entry: SharedUsageEntry = { attemptAt: raw.attemptAt };
  const result = reviveResult(raw.result);
  if (result) entry.result = result;
  if (isRecord(raw.lastSuccess) && isFiniteNumber(raw.lastSuccess.fetchedAt)) {
    const windows = reviveWindows(raw.lastSuccess.windows);
    if (windows) entry.lastSuccess = { windows, fetchedAt: raw.lastSuccess.fetchedAt };
  }
  return entry;
}

/** In-process store; default for `SubscriptionUsageCache` when no shared store is configured. */
export class MemorySubscriptionUsageStore implements SubscriptionUsageStore {
  private readonly entries = new Map<SubscriptionProvider, SharedUsageEntry | undefined>();
  private readonly locks = new Set<SubscriptionProvider>();

  read(provider: SubscriptionProvider): SharedUsageEntry | undefined {
    // Returns the same object until the next write so readers can skip unchanged entries by identity.
    return this.entries.get(provider);
  }

  write(provider: SubscriptionProvider, entry: SharedUsageEntry): void {
    this.entries.set(provider, deserializeSharedUsageEntry(serializeSharedUsageEntry(entry)));
  }

  tryLock(provider: SubscriptionProvider): boolean {
    if (this.locks.has(provider)) return false;
    this.locks.add(provider);
    return true;
  }

  unlock(provider: SubscriptionProvider): void {
    this.locks.delete(provider);
  }
}

import { closeSync, mkdirSync, openSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SUBSCRIPTION_USAGE_LOCK_STALE_MS } from './subscription-usage-api.util';

/** Atomic file storage and exclusive fetch claims shared by local processes. */
export class FileSubscriptionUsageStore implements SubscriptionUsageStore {
  private directoryReady: boolean | undefined;
  private readonly now: () => number;
  private readonly lockStaleMs: number;
  private readonly entries = new Map<SubscriptionProvider, { ino: number; mtimeMs: number; size: number; entry: SharedUsageEntry | undefined }>();
  // Ownership is a random token stored in the lock file; inode numbers are reused immediately on Linux.
  private readonly ownedLocks = new Map<SubscriptionProvider, { token: string; written: boolean }>();

  constructor(
    private readonly dir: string,
    opts?: { now?: () => number; lockStaleMs?: number },
  ) {
    this.now = opts?.now ?? Date.now;
    this.lockStaleMs = opts?.lockStaleMs ?? SUBSCRIPTION_USAGE_LOCK_STALE_MS;
  }

  private ensureDirectory(): boolean {
    if (this.directoryReady !== undefined) return this.directoryReady;
    try {
      mkdirSync(this.dir, { recursive: true });
      this.directoryReady = true;
    } catch {
      this.directoryReady = false;
    }
    return this.directoryReady;
  }

  read(provider: SubscriptionProvider): SharedUsageEntry | undefined {
    try {
      const path = join(this.dir, `${provider}.json`);
      const { ino, mtimeMs, size } = statSync(path);
      const cached = this.entries.get(provider);
      if (cached && cached.ino === ino && cached.mtimeMs === mtimeMs && cached.size === size) return cached.entry;
      const entry = deserializeSharedUsageEntry(readFileSync(path, 'utf8'));
      this.entries.set(provider, { ino, mtimeMs, size, entry });
      return entry;
    } catch {
      this.entries.delete(provider);
      return undefined;
    }
  }

  write(provider: SubscriptionProvider, entry: SharedUsageEntry): void {
    if (!this.ensureDirectory()) return;
    const path = join(this.dir, `${provider}.json`);
    const tempPath = `${path}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    try {
      writeFileSync(tempPath, serializeSharedUsageEntry(entry));
      renameSync(tempPath, path);
      this.entries.delete(provider);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') this.directoryReady = undefined;
      try {
        unlinkSync(tempPath);
      } catch {
        // Temporary files may not have been created.
      }
    }
  }

  tryLock(provider: SubscriptionProvider): boolean {
    if (!this.ensureDirectory()) return true;
    const path = join(this.dir, `${provider}.lock`);
    for (let attempt = 0; attempt < 2; attempt++) {
      let fd: number;
      try {
        fd = openSync(path, 'wx');
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS') return true;
        if (code === 'ENOENT') {
          this.directoryReady = undefined;
          if (!this.ensureDirectory()) return true;
          if (attempt === 0) continue;
          return false;
        }
        if (attempt !== 0 || code !== 'EEXIST') return false;
        try {
          if (this.now() - statSync(path).mtimeMs <= this.lockStaleMs) return false;
          const stalePath = `${path}.${process.pid}.${Math.random().toString(36).slice(2)}.stale`;
          renameSync(path, stalePath);
          unlinkSync(stalePath);
        } catch (takeoverError) {
          if ((takeoverError as NodeJS.ErrnoException).code !== 'ENOENT') return false;
        }
        continue;
      }
      try {
        const token = `${process.pid}.${Math.random().toString(36).slice(2)}.${Math.random().toString(36).slice(2)}`;
        let written = false;
        try {
          writeFileSync(fd, JSON.stringify({ pid: process.pid, createdAt: this.now(), token }));
          written = true;
        } catch {
          // Exclusive creation acquired the claim even if optional metadata cannot be written.
        }
        this.ownedLocks.set(provider, { token, written });
        return true;
      } finally {
        try {
          closeSync(fd);
        } catch {
          // Closing the descriptor must not surface filesystem errors.
        }
      }
    }
    return false;
  }

  unlock(provider: SubscriptionProvider): void {
    const owned = this.ownedLocks.get(provider);
    if (owned === undefined) return;
    this.ownedLocks.delete(provider);
    try {
      const path = join(this.dir, `${provider}.lock`);
      const text = readFileSync(path, 'utf8');
      const ours = owned.written ? (JSON.parse(text) as { token?: unknown }).token === owned.token : text === '';
      if (ours) unlinkSync(path);
    } catch {
      // Missing, replaced or inaccessible claims require no action.
    }
  }
}
