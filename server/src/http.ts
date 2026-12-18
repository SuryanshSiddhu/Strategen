import { config, redactSecrets } from './config.js';

export class ApiError extends Error {
  status: number;
  code: string;
  provider?: string;
  retryable: boolean;

  constructor(
    message: string,
    opts: { status?: number; code?: string; provider?: string; retryable?: boolean } = {}
  ) {
    super(redactSecrets(message));
    this.name = 'ApiError';
    this.status = opts.status ?? 502;
    this.code = opts.code ?? 'UPSTREAM_ERROR';
    this.provider = opts.provider;
    this.retryable = opts.retryable ?? false;
  }
}

export async function fetchJsonWithTimeout<T>(
  url: string,
  options: { timeoutMs?: number; provider: string; headers?: Record<string, string> }
): Promise<{ data: T; status: number; headers: Headers }> {
  const timeoutMs = options.timeoutMs ?? config.requestTimeoutMs;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...options.headers,
      },
      signal: controller.signal,
    });

    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const text = await res.text();
        if (text) detail = redactSecrets(text).slice(0, 240);
      } catch {
        // ignore read error
      }
      throw new ApiError(
        `${options.provider} request failed (${res.status}): ${detail}`,
        {
          status: res.status === 429 ? 429 : 502,
          code: res.status === 429 ? 'RATE_LIMITED' : 'UPSTREAM_HTTP_ERROR',
          provider: options.provider,
          retryable: res.status === 429 || res.status >= 500,
        }
      );
    }

    const data = (await res.json()) as T;
    return { data, status: res.status, headers: res.headers };
  } catch (err: unknown) {
    if (err instanceof ApiError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiError(
        `${options.provider} request timed out after ${timeoutMs}ms`,
        {
          status: 504,
          code: 'TIMEOUT',
          provider: options.provider,
          retryable: true,
        }
      );
    }
    const msg = err instanceof Error ? err.message : String(err);
    throw new ApiError(
      `${options.provider} network error: ${redactSecrets(msg)}`,
      {
        status: 502,
        code: 'NETWORK_ERROR',
        provider: options.provider,
        retryable: true,
      }
    );
  } finally {
    clearTimeout(timer);
  }
}

export class SlidingWindowRateLimiter {
  private timestamps: number[] = [];
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly dailyMax: number;
  private dailyTimestamps: number[] = [];

  constructor(opts: { maxPerWindow: number; windowMs: number; maxPerDay: number }) {
    this.maxRequests = opts.maxPerWindow;
    this.windowMs = opts.windowMs;
    this.dailyMax = opts.maxPerDay;
  }

  private prune(now: number): void {
    this.timestamps = this.timestamps.filter((t) => now - t < this.windowMs);
    this.dailyTimestamps = this.dailyTimestamps.filter((t) => now - t < 24 * 60 * 60 * 1000);
  }

  check(): { allowed: boolean; retryAfterSec?: number; remainingToday: number; reason?: string } {
    const now = Date.now();
    this.prune(now);

    if (this.dailyTimestamps.length >= this.dailyMax) {
      return {
        allowed: false,
        retryAfterSec: 3600,
        remainingToday: 0,
        reason: `Daily limit of ${this.dailyMax} upstream calls reached; serving cached data if available.`,
      };
    }

    if (this.timestamps.length >= this.maxRequests) {
      const oldest = this.timestamps[0];
      const retryAfterSec = Math.max(1, Math.ceil((this.windowMs - (now - oldest)) / 1000));
      return {
        allowed: false,
        retryAfterSec,
        remainingToday: this.dailyMax - this.dailyTimestamps.length,
        reason: `Rate limit reached (${this.maxRequests} req / ${Math.round(this.windowMs / 1000)}s). Retry in ${retryAfterSec}s.`,
      };
    }

    return {
      allowed: true,
      remainingToday: this.dailyMax - this.dailyTimestamps.length,
    };
  }

  record(): void {
    const now = Date.now();
    this.prune(now);
    this.timestamps.push(now);
    this.dailyTimestamps.push(now);
  }

  status() {
    const now = Date.now();
    this.prune(now);
    return {
      usedInWindow: this.timestamps.length,
      maxPerWindow: this.maxRequests,
      usedToday: this.dailyTimestamps.length,
      maxPerDay: this.dailyMax,
      remainingToday: Math.max(0, this.dailyMax - this.dailyTimestamps.length),
    };
  }
}
