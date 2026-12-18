interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  cachedAt: string;
}

export interface CacheLookup<T> {
  hit: boolean;
  value: T | null;
  stale: boolean;
  cachedAt: string | null;
}

export class TTLCache<T = unknown> {
  private store = new Map<string, CacheEntry<T>>();
  private maxEntries: number;

  constructor(maxEntries = 200) {
    this.maxEntries = maxEntries;
  }

  get(key: string): CacheLookup<T> {
    const entry = this.store.get(key);
    if (!entry) {
      return { hit: false, value: null, stale: false, cachedAt: null };
    }
    const isExpired = Date.now() > entry.expiresAt;
    if (isExpired) {
      return { hit: false, value: entry.value, stale: true, cachedAt: entry.cachedAt };
    }
    return { hit: true, value: entry.value, stale: false, cachedAt: entry.cachedAt };
  }

  set(key: string, value: T, ttlMs: number): string {
    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    const cachedAt = new Date().toISOString();
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
      cachedAt,
    });
    return cachedAt;
  }

  clear(): void {
    this.store.clear();
  }

  size(): number {
    return this.store.size;
  }
}

export const sharedCache = new TTLCache<unknown>(300);
