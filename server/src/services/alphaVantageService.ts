import { config, TTL } from '../config.js';
import { sharedCache } from '../cache.js';
import { ApiError, fetchJsonWithRetry, SlidingWindowRateLimiter } from '../http.js';

// Free-tier safe limiter: 5 requests/minute, 25 requests/day
const limiter = new SlidingWindowRateLimiter({
  maxPerWindow: 5,
  windowMs: 60 * 1000,
  maxPerDay: 25,
});

export interface MarketPreset {
  symbol: string;
  name: string;
  category: 'Benchmark' | 'Food Delivery' | 'SaaS' | 'Tech';
}

export const MARKET_PRESETS: MarketPreset[] = [
  { symbol: 'SPY', name: 'S&P 500 ETF', category: 'Benchmark' },
  { symbol: 'QQQ', name: 'Nasdaq 100 ETF', category: 'Benchmark' },
  { symbol: 'DASH', name: 'DoorDash Inc.', category: 'Food Delivery' },
  { symbol: 'UBER', name: 'Uber Technologies', category: 'Food Delivery' },
  { symbol: 'MSFT', name: 'Microsoft Corp.', category: 'SaaS' },
  { symbol: 'CRM', name: 'Salesforce Inc.', category: 'SaaS' },
  { symbol: 'IBM', name: 'IBM Corp.', category: 'Tech' },
];

export interface DailyPoint {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  sma20: number | null;
  sma50: number | null;
}

export interface DailySeriesResponse {
  symbol: string;
  source: string;
  lastRefreshed: string;
  series: DailyPoint[];
  analytics: {
    latestDate: string;
    latestClose: number;
    periodStartDate: string;
    periodStartClose: number;
    periodReturnPct: number;
    high: number;
    low: number;
    annualizedVolatilityPct: number;
    maxDrawdownPct: number;
    avgDailyVolume: number;
    trend: 'upward' | 'downward' | 'sideways';
  };
  meta: {
    cached: boolean;
    stale: boolean;
    cachedAt: string | null;
    warning?: string;
    rateLimit: ReturnType<SlidingWindowRateLimiter['status']>;
  };
}

function sanitizeSymbol(symbol: string): string {
  const clean = symbol.trim().toUpperCase();
  if (!/^[A-Z0-9.\-]{1,12}$/.test(clean)) {
    throw new ApiError('Invalid ticker symbol format.', {
      status: 400,
      code: 'VALIDATION_ERROR',
      provider: 'Alpha Vantage',
    });
  }
  return clean;
}

function computeSMA(values: number[], idx: number, window: number): number | null {
  if (idx + 1 < window) return null;
  let sum = 0;
  for (let i = idx - window + 1; i <= idx; i++) sum += values[i];
  return Number((sum / window).toFixed(2));
}

function checkAlphaVantagePayload(data: Record<string, unknown>, symbol: string): void {
  if (data['Error Message']) {
    throw new ApiError(`Alpha Vantage error for ${symbol}: ${String(data['Error Message'])}`, {
      status: 400,
      code: 'PROVIDER_ERROR',
      provider: 'Alpha Vantage',
    });
  }
  if (data['Note'] || data['Information']) {
    throw new ApiError(
      `Alpha Vantage rate limit or quota notice: ${String(data['Note'] || data['Information']).slice(0, 220)}`,
      {
        status: 429,
        code: 'RATE_LIMITED',
        provider: 'Alpha Vantage',
        retryable: true,
      }
    );
  }
}

export async function getDailySeries(rawSymbol: string): Promise<DailySeriesResponse> {
  const symbol = sanitizeSymbol(rawSymbol);
  const cacheKey = `av:daily:${symbol}`;
  const cached = sharedCache.get(cacheKey);

  if (cached.hit && cached.value) {
    const val = cached.value as DailySeriesResponse;
    return {
      ...val,
      meta: {
        cached: true,
        stale: false,
        cachedAt: cached.cachedAt,
        rateLimit: limiter.status(),
      },
    };
  }

  if (!config.alphaVantageApiKey) {
    throw new ApiError('Alpha Vantage API key is not configured on the server.', {
      status: 503,
      code: 'NOT_CONFIGURED',
      provider: 'Alpha Vantage',
    });
  }

  const limitCheck = limiter.check();
  if (!limitCheck.allowed) {
    if (cached.stale && cached.value) {
      const val = cached.value as DailySeriesResponse;
      return {
        ...val,
        meta: {
          cached: true,
          stale: true,
          cachedAt: cached.cachedAt,
          warning: limitCheck.reason,
          rateLimit: limiter.status(),
        },
      };
    }
    throw new ApiError(limitCheck.reason || 'Alpha Vantage rate limit reached.', {
      status: 429,
      code: 'RATE_LIMITED',
      provider: 'Alpha Vantage',
      retryable: true,
    });
  }

  try {
    const url = `https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=${encodeURIComponent(symbol)}&outputsize=compact&apikey=${encodeURIComponent(config.alphaVantageApiKey)}`;
    limiter.record();
    const { data } = await fetchJsonWithRetry<Record<string, unknown>>(url, {
      provider: 'Alpha Vantage',
      maxRetries: 1,
      retryOn429: false,
    });
    checkAlphaVantagePayload(data, symbol);

    const metaData = (data['Meta Data'] || {}) as Record<string, string>;
    const rawSeries = data['Time Series (Daily)'] as Record<string, Record<string, string>> | undefined;
    if (!rawSeries) {
      throw new ApiError(`No daily time series returned for ${symbol}.`, {
        status: 404,
        code: 'NO_DATA',
        provider: 'Alpha Vantage',
      });
    }

    const datesAsc = Object.keys(rawSeries).sort();
    const closes = datesAsc.map((d) => Number.parseFloat(rawSeries[d]['4. close']));
    const series: DailyPoint[] = datesAsc.map((date, idx) => ({
      date,
      open: Number.parseFloat(rawSeries[date]['1. open']),
      high: Number.parseFloat(rawSeries[date]['2. high']),
      low: Number.parseFloat(rawSeries[date]['3. low']),
      close: closes[idx],
      volume: Number.parseInt(rawSeries[date]['5. volume'], 10) || 0,
      sma20: computeSMA(closes, idx, 20),
      sma50: computeSMA(closes, idx, 50),
    }));

    const first = series[0];
    const last = series[series.length - 1];
    const periodReturnPct = first.close > 0 ? ((last.close - first.close) / first.close) * 100 : 0;

    // Daily log returns for annualized volatility
    const returns: number[] = [];
    for (let i = 1; i < closes.length; i++) {
      if (closes[i - 1] > 0) returns.push((closes[i] - closes[i - 1]) / closes[i - 1]);
    }
    const mean = returns.reduce((a, b) => a + b, 0) / Math.max(1, returns.length);
    const variance =
      returns.reduce((acc, r) => acc + (r - mean) ** 2, 0) / Math.max(1, returns.length - 1);
    const annualizedVolatilityPct = Math.sqrt(variance) * Math.sqrt(252) * 100;

    // Max drawdown
    let peak = closes[0];
    let maxDrawdownPct = 0;
    for (const c of closes) {
      if (c > peak) peak = c;
      const dd = peak > 0 ? ((peak - c) / peak) * 100 : 0;
      if (dd > maxDrawdownPct) maxDrawdownPct = dd;
    }

    const high = Math.max(...series.map((p) => p.high));
    const low = Math.min(...series.map((p) => p.low));
    const avgDailyVolume = Math.round(
      series.reduce((acc, p) => acc + p.volume, 0) / Math.max(1, series.length)
    );

    const trend: 'upward' | 'downward' | 'sideways' =
      periodReturnPct > 3 ? 'upward' : periodReturnPct < -3 ? 'downward' : 'sideways';

    const payload: DailySeriesResponse = {
      symbol,
      source: 'Alpha Vantage — TIME_SERIES_DAILY',
      lastRefreshed: metaData['3. Last Refreshed'] || last.date,
      series,
      analytics: {
        latestDate: last.date,
        latestClose: last.close,
        periodStartDate: first.date,
        periodStartClose: first.close,
        periodReturnPct: Number(periodReturnPct.toFixed(2)),
        high: Number(high.toFixed(2)),
        low: Number(low.toFixed(2)),
        annualizedVolatilityPct: Number(annualizedVolatilityPct.toFixed(2)),
        maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
        avgDailyVolume,
        trend,
      },
      meta: {
        cached: false,
        stale: false,
        cachedAt: null,
        rateLimit: limiter.status(),
      },
    };

    payload.meta.cachedAt = sharedCache.set(cacheKey, payload, TTL.alphaVantageDailyMs);
    return payload;
  } catch (err: unknown) {
    if (cached.stale && cached.value) {
      const val = cached.value as DailySeriesResponse;
      return {
        ...val,
        meta: {
          cached: true,
          stale: true,
          cachedAt: cached.cachedAt,
          warning: err instanceof Error ? err.message : 'Serving stale cached data due to upstream error.',
          rateLimit: limiter.status(),
        },
      };
    }
    throw err;
  }
}

export async function getGlobalQuote(rawSymbol: string) {
  const symbol = sanitizeSymbol(rawSymbol);
  const cacheKey = `av:quote:${symbol}`;
  const cached = sharedCache.get(cacheKey);
  if (cached.hit && cached.value) {
    return { ...(cached.value as Record<string, unknown>), cached: true, cachedAt: cached.cachedAt };
  }

  if (!config.alphaVantageApiKey) {
    throw new ApiError('Alpha Vantage API key is not configured on the server.', {
      status: 503,
      code: 'NOT_CONFIGURED',
      provider: 'Alpha Vantage',
    });
  }

  const limitCheck = limiter.check();
  if (!limitCheck.allowed) {
    if (cached.stale && cached.value) {
      return {
        ...(cached.value as Record<string, unknown>),
        cached: true,
        stale: true,
        cachedAt: cached.cachedAt,
        warning: limitCheck.reason,
      };
    }
    throw new ApiError(limitCheck.reason || 'Alpha Vantage rate limit reached.', {
      status: 429,
      code: 'RATE_LIMITED',
      provider: 'Alpha Vantage',
      retryable: true,
    });
  }

  const url = `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${encodeURIComponent(symbol)}&apikey=${encodeURIComponent(config.alphaVantageApiKey)}`;
  limiter.record();
  const { data } = await fetchJsonWithRetry<Record<string, unknown>>(url, {
    provider: 'Alpha Vantage',
    maxRetries: 1,
    retryOn429: false,
  });
  checkAlphaVantagePayload(data, symbol);

  const q = data['Global Quote'] as Record<string, string> | undefined;
  if (!q || !q['05. price']) {
    throw new ApiError(`No quote data found for ${symbol}.`, {
      status: 404,
      code: 'NO_DATA',
      provider: 'Alpha Vantage',
    });
  }

  const payload = {
    symbol: q['01. symbol'] || symbol,
    price: Number.parseFloat(q['05. price']),
    change: Number.parseFloat(q['09. change'] || '0'),
    changePercent: q['10. change percent'] || '0%',
    volume: Number.parseInt(q['06. volume'] || '0', 10),
    latestTradingDay: q['07. latest trading day'],
    source: 'Alpha Vantage — GLOBAL_QUOTE',
    cached: false,
    cachedAt: null as string | null,
    rateLimit: limiter.status(),
  };
  payload.cachedAt = sharedCache.set(cacheKey, payload, TTL.alphaVantageQuoteMs);
  return payload;
}

export async function searchSymbols(keywords: string) {
  const clean = keywords.trim();
  if (clean.length < 1 || clean.length > 40) {
    throw new ApiError('Search keywords must be 1–40 characters.', {
      status: 400,
      code: 'VALIDATION_ERROR',
      provider: 'Alpha Vantage',
    });
  }
  const cacheKey = `av:search:${clean.toLowerCase()}`;
  const cached = sharedCache.get(cacheKey);
  if (cached.hit && cached.value) {
    return { ...(cached.value as Record<string, unknown>), cached: true, cachedAt: cached.cachedAt };
  }

  if (!config.alphaVantageApiKey) {
    throw new ApiError('Alpha Vantage API key is not configured on the server.', {
      status: 503,
      code: 'NOT_CONFIGURED',
      provider: 'Alpha Vantage',
    });
  }

  const limitCheck = limiter.check();
  if (!limitCheck.allowed) {
    throw new ApiError(limitCheck.reason || 'Alpha Vantage rate limit reached.', {
      status: 429,
      code: 'RATE_LIMITED',
      provider: 'Alpha Vantage',
      retryable: true,
    });
  }

  const url = `https://www.alphavantage.co/query?function=SYMBOL_SEARCH&keywords=${encodeURIComponent(clean)}&apikey=${encodeURIComponent(config.alphaVantageApiKey)}`;
  limiter.record();
  const { data } = await fetchJsonWithRetry<Record<string, unknown>>(url, {
    provider: 'Alpha Vantage',
    maxRetries: 1,
    retryOn429: false,
  });
  checkAlphaVantagePayload(data, clean);

  const rawMatches = Array.isArray(data['bestMatches'])
    ? (data['bestMatches'] as Array<Record<string, string>>)
    : [];
  const matches = rawMatches.slice(0, 8).map((m) => ({
    symbol: m['1. symbol'],
    name: m['2. name'],
    type: m['3. type'],
    region: m['4. region'],
    currency: m['8. currency'],
  }));

  const payload = {
    keywords: clean,
    matches,
    source: 'Alpha Vantage — SYMBOL_SEARCH',
    cached: false,
    cachedAt: null as string | null,
    rateLimit: limiter.status(),
  };
  payload.cachedAt = sharedCache.set(cacheKey, payload, TTL.alphaVantageSearchMs);
  return payload;
}

export function getRateLimitStatus() {
  return limiter.status();
}
