import { formatResetDescription } from './pace';
import { AnthropicOauthUsageStrategy } from './strategy/anthropic-oauth-usage.strategy';
import { OpenAiCodexUsageStrategy } from './strategy/openai-codex-usage.strategy';
import { OpenCodeGoUsageStrategy } from './strategy/opencode-go-usage.strategy';
import {
  type RateWindow,
  SUBSCRIPTION_USAGE_MIN_FORCED_REFRESH_MS,
  SUBSCRIPTION_USAGE_TTL_MS,
  type SubscriptionProvider,
  SubscriptionUsageApi,
  type SubscriptionUsageApiLike,
  type SubscriptionUsageStrategy,
  type UsageResult,
} from './subscription-usage-api.util';
import { MemorySubscriptionUsageStore, type SharedUsageEntry, type SubscriptionUsageStore } from './subscription-usage-store';

const STRATEGIES: Record<SubscriptionProvider, SubscriptionUsageStrategy> = {
  anthropic: new AnthropicOauthUsageStrategy(),
  'openai-codex': new OpenAiCodexUsageStrategy(),
  'opencode-go': new OpenCodeGoUsageStrategy(),
};

export type UsageCacheEntry = {
  attemptAt?: number;
  result?: UsageResult;
  lastSuccess?: { windows: RateWindow[]; fetchedAt: number };
  inFlight: boolean;
};

export function resolveSupportedProvider(provider?: string): SubscriptionProvider | undefined {
  switch (provider?.toLowerCase()) {
    case 'opencode-go':
      return 'opencode-go';
    case 'anthropic':
      return 'anthropic';
    case 'openai-codex':
    case 'codex':
    case 'openai':
    case 'chatgpt':
      return 'openai-codex';
    default:
      return undefined;
  }
}

export function pickSubscriptionUsageWindow(windows: readonly RateWindow[]): RateWindow | undefined {
  let earliest: RateWindow | undefined;
  for (const window of windows) {
    if (!window.resetAt || !Number.isFinite(window.resetAt.getTime())) continue;
    if (!earliest?.resetAt || window.resetAt.getTime() <= earliest.resetAt.getTime()) earliest = window;
  }
  return earliest ?? windows[0];
}

function structurallyEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a instanceof Date || b instanceof Date) return a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((value, index) => structurallyEqual(value, b[index]));
  }
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  return [...keys].every(key => structurallyEqual(left[key], right[key]));
}

export class SubscriptionUsageCache {
  private readonly entries = new Map<SubscriptionProvider, UsageCacheEntry>();
  private readonly listeners = new Set<() => void>();
  private readonly lastShared = new Map<SubscriptionProvider, SharedUsageEntry>();
  private readonly api: SubscriptionUsageApiLike;
  private readonly ttlMs: number;
  private readonly minForcedRefreshMs: number;
  private readonly store: SubscriptionUsageStore;
  private readonly now: () => number;

  constructor(
    opts: { api?: SubscriptionUsageApiLike; ttlMs?: number; minForcedRefreshMs?: number; now?: () => number; store?: SubscriptionUsageStore } = {},
  ) {
    this.api = opts.api ?? new SubscriptionUsageApi(async () => undefined);
    this.ttlMs = opts.ttlMs ?? SUBSCRIPTION_USAGE_TTL_MS;
    this.minForcedRefreshMs = opts.minForcedRefreshMs ?? SUBSCRIPTION_USAGE_MIN_FORCED_REFRESH_MS;
    this.store = opts.store ?? new MemorySubscriptionUsageStore();
    this.now = opts.now ?? Date.now;
  }

  private syncFromStore(provider: SubscriptionProvider): void {
    const local = this.entries.get(provider);
    if (local?.inFlight) return;
    let shared: SharedUsageEntry | undefined;
    try {
      shared = this.store.read(provider);
    } catch {
      // An injected store may fail; continue using the local entry.
    }
    // Stores return the same object while unchanged; skip the payload comparison on the hot render path.
    if (!shared || shared === this.lastShared.get(provider)) return;
    this.lastShared.set(provider, shared);
    if (local?.attemptAt !== undefined && shared.attemptAt < local.attemptAt) return;
    // A completed fetch keeps its claim timestamp; adopt its changed payload too.
    if (
      local?.attemptAt === shared.attemptAt &&
      structurallyEqual(local.result, shared.result) &&
      structurallyEqual(local.lastSuccess, shared.lastSuccess)
    )
      return;
    this.entries.set(provider, { ...shared, inFlight: false });
    queueMicrotask(() => this.notify());
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }

  private isDue(provider: SubscriptionProvider, forced: boolean): boolean {
    const entry = this.entries.get(provider);
    if (entry?.inFlight) return false;
    if (entry?.attemptAt === undefined) return true;
    const age = this.now() - entry.attemptAt;
    if (age < -this.ttlMs) return true;
    return forced ? age >= this.minForcedRefreshMs : age > this.ttlMs;
  }

  get(provider: SubscriptionProvider): UsageCacheEntry | undefined {
    this.syncFromStore(provider);
    return this.entries.get(provider);
  }

  ensureFresh(provider: SubscriptionProvider): UsageCacheEntry | undefined {
    this.syncFromStore(provider);
    this.claim(provider, false);
    return this.entries.get(provider);
  }

  refresh(provider: SubscriptionProvider): void {
    this.syncFromStore(provider);
    this.claim(provider, true);
  }

  private unlock(provider: SubscriptionProvider): void {
    try {
      this.store.unlock(provider);
    } catch {
      // A broken store must not prevent local completion or notification.
    }
  }

  private claim(provider: SubscriptionProvider, forced: boolean): void {
    if (!this.isDue(provider, forced)) return;
    try {
      if (!this.store.tryLock(provider)) return;
    } catch {
      return;
    }
    this.syncFromStore(provider);
    if (!this.isDue(provider, forced)) {
      this.unlock(provider);
      return;
    }
    const entry: UsageCacheEntry & SharedUsageEntry = { ...this.entries.get(provider), attemptAt: this.now(), inFlight: true };
    this.entries.set(provider, entry);
    const write = () => {
      try {
        this.store.write(provider, { attemptAt: entry.attemptAt, result: entry.result, lastSuccess: entry.lastSuccess });
      } catch {
        // Keep serving the local cache even if an injected store fails.
      }
    };
    write();
    const strategy = STRATEGIES[provider];
    void Promise.resolve()
      .then(() => this.api.fetchUsage(strategy))
      .catch((): UsageResult => ({ status: 'network', label: strategy.label }))
      .then(result => {
        try {
          entry.result = result;
          if (result.status === 'ok') entry.lastSuccess = { windows: result.windows, fetchedAt: this.now() };
          write();
        } finally {
          this.unlock(provider);
          entry.inFlight = false;
          this.notify();
        }
      });
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  formatResetDescription(date: Date): string {
    return formatResetDescription(date, this.now());
  }
}
