import { config, TTL } from '../config.js';
import { sharedCache } from '../cache.js';
import { ApiError, fetchJsonWithRetry } from '../http.js';

export interface FredIndicatorMeta {
  id: string;
  label: string;
  category: 'Inflation' | 'Interest Rates' | 'GDP & Growth' | 'Labor';
  unit: string;
  frequency: string;
  geography: 'United States';
  source: string;
  description: string;
}

export const FRED_INDICATORS: FredIndicatorMeta[] = [
  {
    id: 'CPIAUCSL',
    label: 'CPI (All Urban Consumers)',
    category: 'Inflation',
    unit: 'Index (1982-84=100)',
    frequency: 'Monthly',
    geography: 'United States',
    source: 'U.S. Bureau of Labor Statistics via FRED',
    description: 'Headline U.S. consumer price index tracking broad inflation trends.',
  },
  {
    id: 'CPILFESL',
    label: 'Core CPI (ex Food & Energy)',
    category: 'Inflation',
    unit: 'Index (1982-84=100)',
    frequency: 'Monthly',
    geography: 'United States',
    source: 'U.S. Bureau of Labor Statistics via FRED',
    description: 'Underlying consumer inflation excluding volatile food and energy prices.',
  },
  {
    id: 'FEDFUNDS',
    label: 'Federal Funds Rate',
    category: 'Interest Rates',
    unit: '%',
    frequency: 'Monthly',
    geography: 'United States',
    source: 'Board of Governors of the Federal Reserve System via FRED',
    description: 'Benchmark U.S. overnight policy interest rate.',
  },
  {
    id: 'GS10',
    label: '10-Year Treasury Yield',
    category: 'Interest Rates',
    unit: '%',
    frequency: 'Monthly',
    geography: 'United States',
    source: 'Board of Governors of the Federal Reserve System via FRED',
    description: 'Long-term risk-free yield benchmark affecting cost of capital.',
  },
  {
    id: 'DGS2',
    label: '2-Year Treasury Yield',
    category: 'Interest Rates',
    unit: '%',
    frequency: 'Daily',
    geography: 'United States',
    source: 'Board of Governors of the Federal Reserve System via FRED',
    description: 'Short-term Treasury yield reflecting near-term rate expectations.',
  },
  {
    id: 'A191RL1Q225SBEA',
    label: 'Real GDP Growth Rate',
    category: 'GDP & Growth',
    unit: '% annualized',
    frequency: 'Quarterly',
    geography: 'United States',
    source: 'U.S. Bureau of Economic Analysis via FRED',
    description: 'Annualized quarter-over-quarter change in real U.S. GDP.',
  },
  {
    id: 'GDPC1',
    label: 'Real GDP Level',
    category: 'GDP & Growth',
    unit: 'Billions of 2017 USD',
    frequency: 'Quarterly',
    geography: 'United States',
    source: 'U.S. Bureau of Economic Analysis via FRED',
    description: 'Inflation-adjusted U.S. gross domestic product.',
  },
  {
    id: 'UNRATE',
    label: 'Unemployment Rate',
    category: 'Labor',
    unit: '%',
    frequency: 'Monthly',
    geography: 'United States',
    source: 'U.S. Bureau of Labor Statistics via FRED',
    description: 'Share of the U.S. labor force currently unemployed.',
  },
];

interface FredApiResponse {
  error_code?: number;
  error_message?: string;
  observations?: Array<{ date: string; value: string }>;
}

export interface FredObservation {
  date: string;
  value: number;
}

export interface FredSeriesResult {
  meta: FredIndicatorMeta;
  geography: 'United States';
  observations: FredObservation[];
  latest: FredObservation | null;
  previous: FredObservation | null;
  change: number | null;
  changePct: number | null;
  retrievedAt: string;
  cached: boolean;
  stale?: boolean;
  cachedAt: string | null;
  warning?: string;
}

function getIndicatorMeta(seriesId: string): FredIndicatorMeta {
  const clean = seriesId.trim().toUpperCase();
  const found = FRED_INDICATORS.find((i) => i.id === clean);
  if (found) return found;
  if (!/^[A-Z0-9_]{2,32}$/.test(clean)) {
    throw new ApiError('Invalid FRED series ID format.', {
      status: 400,
      code: 'VALIDATION_ERROR',
      provider: 'FRED',
    });
  }
  return {
    id: clean,
    label: clean,
    category: 'GDP & Growth',
    unit: 'Units',
    frequency: 'Series',
    geography: 'United States',
    source: 'FRED (Federal Reserve Economic Data)',
    description: `Custom FRED economic indicator ${clean} (verify series geography on FRED).`,
  };
}

export async function getFredSeries(
  seriesId: string,
  opts: { start?: string; end?: string; limit?: number } = {}
): Promise<FredSeriesResult> {
  if (!config.fredApiKey) {
    throw new ApiError('FRED API key is not configured on the server.', {
      status: 503,
      code: 'NOT_CONFIGURED',
      provider: 'FRED',
    });
  }

  const meta = getIndicatorMeta(seriesId);
  const start = opts.start && /^\d{4}-\d{2}-\d{2}$/.test(opts.start) ? opts.start : '';
  const end = opts.end && /^\d{4}-\d{2}-\d{2}$/.test(opts.end) ? opts.end : '';
  const limit = Math.min(Math.max(opts.limit ?? 60, 5), 240);

  const cacheKey = `fred:series:${meta.id}:${start}:${end}:${limit}`;
  const cached = sharedCache.get(cacheKey);
  if (cached.hit && cached.value) {
    return {
      ...(cached.value as FredSeriesResult),
      cached: true,
      cachedAt: cached.cachedAt,
    };
  }

  const params = new URLSearchParams({
    series_id: meta.id,
    api_key: config.fredApiKey,
    file_type: 'json',
    sort_order: 'desc',
    limit: String(limit),
  });
  if (start) params.set('observation_start', start);
  if (end) params.set('observation_end', end);

  const url = `https://api.stlouisfed.org/fred/series/observations?${params.toString()}`;
  let data: FredApiResponse;
  try {
    const res = await fetchJsonWithRetry<FredApiResponse>(url, {
      provider: 'FRED',
      maxRetries: 2,
      validate: (payload) => {
        if (!payload || typeof payload !== 'object') {
          throw new ApiError('Unexpected FRED response payload.', {
            status: 502,
            code: 'INVALID_RESPONSE',
            provider: 'FRED',
            retryable: false,
          });
        }
      },
    });
    data = res.data;
  } catch (err) {
    if (cached.stale && cached.value) {
      return {
        ...(cached.value as FredSeriesResult),
        cached: true,
        stale: true,
        cachedAt: cached.cachedAt,
        warning: err instanceof Error ? `Serving stale cached FRED data: ${err.message}` : 'Serving stale cached FRED data.',
      };
    }
    throw err;
  }

  if (data.error_code) {
    throw new ApiError(`FRED error (${data.error_code}): ${data.error_message || 'Unknown error'}`, {
      status: 400,
      code: 'PROVIDER_ERROR',
      provider: 'FRED',
    });
  }

  const observations: FredObservation[] = (data.observations || [])
    .filter((o) => o.value !== '.' && o.value !== '' && Number.isFinite(Number(o.value)))
    .map((o) => ({ date: o.date, value: Number.parseFloat(o.value) }))
    .reverse(); // chronological ascending for charts

  const latest = observations.length > 0 ? observations[observations.length - 1] : null;
  const previous = observations.length > 1 ? observations[observations.length - 2] : null;
  const change = latest && previous ? Number((latest.value - previous.value).toFixed(4)) : null;
  const changePct =
    latest && previous && previous.value !== 0
      ? Number((((latest.value - previous.value) / Math.abs(previous.value)) * 100).toFixed(2))
      : null;

  const result: FredSeriesResult = {
    meta,
    geography: 'United States',
    observations,
    latest,
    previous,
    change,
    changePct,
    retrievedAt: new Date().toISOString(),
    cached: false,
    stale: false,
    cachedAt: null,
  };
  result.cachedAt = sharedCache.set(cacheKey, result, TTL.fredMs);
  return result;
}

export async function getAllFredIndicators(opts: { marketCountry?: string } = {}) {
  const marketCountry = (opts.marketCountry || '').trim().toUpperCase() || null;
  const appliesDirectlyToMarket = marketCountry === null ? true : marketCountry === 'USA';

  const settled = await Promise.allSettled(
    FRED_INDICATORS.map((ind) => getFredSeries(ind.id, { limit: 24 }))
  );

  const indicators: Array<{
    meta: FredIndicatorMeta;
    geography: 'United States';
    latest: FredObservation | null;
    previous: FredObservation | null;
    change: number | null;
    changePct: number | null;
    retrievedAt: string | null;
    cached: boolean;
    stale?: boolean;
    cachedAt: string | null;
    warning?: string;
    error?: string;
  }> = [];

  settled.forEach((s, idx) => {
    const meta = FRED_INDICATORS[idx];
    if (s.status === 'fulfilled') {
      indicators.push({
        meta: s.value.meta,
        geography: 'United States',
        latest: s.value.latest,
        previous: s.value.previous,
        change: s.value.change,
        changePct: s.value.changePct,
        retrievedAt: s.value.retrievedAt,
        cached: s.value.cached,
        stale: s.value.stale,
        cachedAt: s.value.cachedAt,
        warning: s.value.warning,
      });
    } else {
      indicators.push({
        meta,
        geography: 'United States',
        latest: null,
        previous: null,
        change: null,
        changePct: null,
        retrievedAt: null,
        cached: false,
        cachedAt: null,
        error: s.reason instanceof Error ? s.reason.message : 'Failed to load series',
      });
    }
  });

  return {
    dataScope: 'macroeconomic_us' as const,
    geography: 'United States' as const,
    marketCountry,
    appliesDirectlyToMarket,
    guidanceNote: appliesDirectlyToMarket
      ? 'FRED indicators reflect United States macroeconomic conditions and align with a U.S. primary market.'
      : `FRED indicators reflect UNITED STATES macroeconomic conditions only — do NOT treat them as local conditions for ${marketCountry}. Use World Bank indicators for local country context, and treat FRED strictly as global U.S. benchmark comparison.`,
    sourceNote: 'Macroeconomic indicators from St. Louis Fed (FRED). Distinct from company-level industry benchmarks.',
    fetchedAt: new Date().toISOString(),
    indicators,
  };
}
