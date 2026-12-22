import { TTL } from '../config.js';
import { sharedCache } from '../cache.js';
import { ApiError, fetchJsonWithRetry } from '../http.js';

export interface WorldBankIndicatorMeta {
  code: string;
  label: string;
  unit: string;
  description: string;
}

export interface WorldBankCountryMeta {
  code: string;
  name: string;
}

export const WORLD_BANK_INDICATORS: WorldBankIndicatorMeta[] = [
  {
    code: 'NY.GDP.MKTP.KD.ZG',
    label: 'GDP Growth (Annual %)',
    unit: '%',
    description: 'Annual percentage growth rate of GDP at market prices based on constant local currency.',
  },
  {
    code: 'NY.GDP.PCAP.CD',
    label: 'GDP per Capita (Current US$)',
    unit: 'USD',
    description: 'Gross domestic product divided by midyear population.',
  },
  {
    code: 'FP.CPI.TOTL.ZG',
    label: 'Inflation (Consumer Prices, Annual %)',
    unit: '%',
    description: 'Annual percentage change in the cost to the average consumer of acquiring a basket of goods.',
  },
  {
    code: 'SL.UEM.TOTL.ZS',
    label: 'Unemployment (% of Labor Force)',
    unit: '%',
    description: 'Share of the labor force that is without work but available for and seeking employment.',
  },
  {
    code: 'FR.INR.RINR',
    label: 'Real Interest Rate (%)',
    unit: '%',
    description: 'Lending interest rate adjusted for inflation as measured by the GDP deflator.',
  },
];

export const WORLD_BANK_COUNTRIES: WorldBankCountryMeta[] = [
  { code: 'IND', name: 'India' },
  { code: 'USA', name: 'United States' },
  { code: 'GBR', name: 'United Kingdom' },
  { code: 'DEU', name: 'Germany' },
  { code: 'FRA', name: 'France' },
  { code: 'NLD', name: 'Netherlands' },
  { code: 'IRL', name: 'Ireland' },
  { code: 'ESP', name: 'Spain' },
  { code: 'SGP', name: 'Singapore' },
  { code: 'JPN', name: 'Japan' },
  { code: 'CHN', name: 'China' },
  { code: 'AUS', name: 'Australia' },
  { code: 'CAN', name: 'Canada' },
  { code: 'BRA', name: 'Brazil' },
  { code: 'ARE', name: 'United Arab Emirates' },
];

interface WBRow {
  indicator: { id: string; value: string };
  country: { id: string; value: string };
  countryiso3code: string;
  date: string;
  value: number | null;
}

function validateIndicator(code: string): WorldBankIndicatorMeta {
  const clean = code.trim().toUpperCase();
  const found = WORLD_BANK_INDICATORS.find((i) => i.code === clean);
  if (found) return found;
  if (!/^[A-Z0-9._]{4,32}$/.test(clean)) {
    throw new ApiError('Invalid World Bank indicator code.', {
      status: 400,
      code: 'VALIDATION_ERROR',
      provider: 'World Bank',
    });
  }
  return {
    code: clean,
    label: clean,
    unit: '',
    description: `World Bank indicator ${clean}.`,
  };
}

function validateCountryCodes(raw: string): string[] {
  const codes = raw
    .split(/[,;]+/)
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
  if (codes.length === 0 || codes.length > 8) {
    throw new ApiError('Provide 1 to 8 ISO-3 country codes.', {
      status: 400,
      code: 'VALIDATION_ERROR',
      provider: 'World Bank',
    });
  }
  for (const c of codes) {
    if (!/^[A-Z]{3}$/.test(c)) {
      throw new ApiError(`Invalid ISO-3 country code: ${c}`, {
        status: 400,
        code: 'VALIDATION_ERROR',
        provider: 'World Bank',
      });
    }
  }
  return [...new Set(codes)];
}

export interface WorldBankCompareResult {
  dataScope: 'macroeconomic_country_level';
  geography: string;
  distinctionNote: string;
  source: string;
  indicator: WorldBankIndicatorMeta;
  countries: Array<{
    code: string;
    name: string;
    points: Array<{ year: string; value: number }>;
    latest: { year: string; value: number } | null;
    previous: { year: string; value: number } | null;
    change: number | null;
  }>;
  timeline: Array<Record<string, string | number | null>>;
  range: { startYear: number; endYear: number };
  retrievedAt: string;
  warnings?: string[];
  cached: boolean;
  cachedAt: string | null;
}

export async function compareCountries(opts: {
  codes?: string;
  indicator?: string;
  startYear?: number;
  endYear?: number;
}): Promise<WorldBankCompareResult> {
  const codes = validateCountryCodes(opts.codes || 'IND,USA,GBR,DEU,JPN');
  const indicator = validateIndicator(opts.indicator || 'NY.GDP.MKTP.KD.ZG');
  const startYear = opts.startYear ?? 2015;
  const endYear = opts.endYear ?? new Date().getFullYear();

  const cacheKey = `wb:compare:${codes.join('-')}:${indicator.code}:${startYear}:${endYear}`;
  const cached = sharedCache.get(cacheKey);
  if (cached.hit && cached.value) {
    return { ...(cached.value as WorldBankCompareResult), cached: true, cachedAt: cached.cachedAt };
  }

  const perPage = Math.min(Math.max(endYear - startYear + 2, 10), 20);
  const byCountry = new Map<string, { code: string; name: string; points: Array<{ year: string; value: number }> }>();
  const warnings: string[] = [];

  // Fetch sequentially per country with a small per_page for reliable World Bank edge/CDN latency
  for (const code of codes) {
    const countryCacheKey = `wb:country:${code}:${indicator.code}:${perPage}`;
    let rows: WBRow[] = [];
    const countryCached = sharedCache.get(countryCacheKey);

    if (countryCached.hit && Array.isArray(countryCached.value)) {
      rows = countryCached.value as WBRow[];
    } else {
      try {
        const url = `https://api.worldbank.org/v2/country/${encodeURIComponent(code)}/indicator/${encodeURIComponent(indicator.code)}?format=json&per_page=${perPage}`;
        const { data } = await fetchJsonWithRetry<unknown[]>(url, {
          provider: 'World Bank',
          timeoutMs: 10000,
          maxRetries: 2,
          validate: (payload) => {
            if (!Array.isArray(payload)) {
              throw new ApiError('Unexpected World Bank response format.', {
                status: 502,
                code: 'INVALID_RESPONSE',
                provider: 'World Bank',
                retryable: false,
              });
            }
          },
        });
        rows = Array.isArray(data?.[1]) ? (data[1] as WBRow[]) : [];
        sharedCache.set(countryCacheKey, rows, TTL.worldBankMs);
      } catch (err) {
        if (countryCached.stale && Array.isArray(countryCached.value)) {
          rows = countryCached.value as WBRow[];
          warnings.push(`${code}: serving cached data`);
        } else {
          warnings.push(`${code}: ${err instanceof Error ? err.message : 'unavailable'}`);
          continue;
        }
      }
    }

    for (const row of rows) {
      const yearNum = Number.parseInt(row.date, 10);
      if (row.value === null || !Number.isFinite(row.value)) continue;
      if (yearNum < startYear || yearNum > endYear) continue;
      const iso = row.countryiso3code || code;
      if (!byCountry.has(iso)) {
        byCountry.set(iso, { code: iso, name: row.country.value, points: [] });
      }
      byCountry.get(iso)!.points.push({
        year: row.date,
        value: Number(row.value.toFixed(2)),
      });
    }
  }

  if (byCountry.size === 0 && warnings.length > 0) {
    throw new ApiError(`World Bank data unavailable: ${warnings.join('; ')}`, {
      status: 502,
      code: 'UPSTREAM_ERROR',
      provider: 'World Bank',
      retryable: true,
    });
  }

  const countries = Array.from(byCountry.values()).map((entry) => {
    entry.points.sort((a, b) => Number(a.year) - Number(b.year));
    const latest = entry.points[entry.points.length - 1] ?? null;
    const previous = entry.points.length > 1 ? entry.points[entry.points.length - 2] : null;
    return {
      ...entry,
      latest,
      previous,
      change: latest && previous ? Number((latest.value - previous.value).toFixed(2)) : null,
    };
  });

  // Build unified year-by-year table for multi-line Recharts plotting
  const yearSet = new Set<string>();
  for (const c of countries) for (const p of c.points) yearSet.add(p.year);
  const years = Array.from(yearSet).sort((a, b) => Number(a) - Number(b));
  const timeline = years.map((year) => {
    const point: Record<string, string | number | null> = { year };
    for (const c of countries) {
      const found = c.points.find((p) => p.year === year);
      point[c.code] = found ? found.value : null;
    }
    return point;
  });

  const retrievedAt = new Date().toISOString();
  const payload = {
    dataScope: 'macroeconomic_country_level' as const,
    geography: countries.map((c) => c.name).join(', '),
    distinctionNote:
      'Country-level macroeconomic data from the World Bank Open Data API. Do NOT conflate these figures with Strategen company-level industry benchmarks (e.g., elasticity, churn, CAC payback).',
    source: 'World Bank Open Data API v2 (public, no key required)',
    indicator,
    countries,
    timeline,
    range: { startYear, endYear },
    retrievedAt,
    warnings: warnings.length > 0 ? warnings : undefined,
    cached: false,
    cachedAt: null as string | null,
  };
  payload.cachedAt = sharedCache.set(cacheKey, payload, TTL.worldBankMs);
  return payload;
}

export async function getCountryHistory(opts: {
  country: string;
  indicator: string;
  startYear?: number;
  endYear?: number;
}) {
  return compareCountries({
    codes: opts.country,
    indicator: opts.indicator,
    startYear: opts.startYear ?? 2010,
    endYear: opts.endYear ?? new Date().getFullYear(),
  });
}

export async function getCountryMacroProfile(opts: {
  country: string;
  startYear?: number;
  endYear?: number;
}) {
  const [countryCode] = validateCountryCodes(opts.country);
  const countryMeta = WORLD_BANK_COUNTRIES.find((c) => c.code === countryCode) || {
    code: countryCode,
    name: countryCode,
  };
  const startYear = opts.startYear ?? 2018;
  const endYear = opts.endYear ?? new Date().getFullYear();

  const cacheKey = `wb:profile:${countryCode}:${startYear}:${endYear}`;
  const cached = sharedCache.get(cacheKey);
  if (cached.hit && cached.value) {
    return { ...(cached.value as Record<string, unknown>), cached: true, cachedAt: cached.cachedAt };
  }

  const settled = await Promise.allSettled(
    WORLD_BANK_INDICATORS.map((ind) =>
      compareCountries({ codes: countryCode, indicator: ind.code, startYear, endYear })
    )
  );

  const indicators = WORLD_BANK_INDICATORS.map((meta, idx) => {
    const res = settled[idx];
    if (res.status === 'fulfilled') {
      const entry = res.value.countries?.[0] as
        | {
            code: string;
            name: string;
            latest: { year: string; value: number } | null;
            previous: { year: string; value: number } | null;
            change: number | null;
            points: Array<{ year: string; value: number }>;
          }
        | undefined;
      return {
        meta,
        country: entry?.name || countryMeta.name,
        countryCode,
        geography: `${entry?.name || countryMeta.name} (National Macro)`,
        latest: entry?.latest ?? null,
        previous: entry?.previous ?? null,
        change: entry?.change ?? null,
        points: entry?.points ?? [],
        source: 'World Bank Open Data API v2',
        retrievedAt: res.value.retrievedAt,
        cached: Boolean(res.value.cached),
        cachedAt: res.value.cachedAt,
        error: entry?.latest ? undefined : 'No recent observation available from World Bank.',
      };
    }
    return {
      meta,
      country: countryMeta.name,
      countryCode,
      geography: `${countryMeta.name} (National Macro)`,
      latest: null,
      previous: null,
      change: null,
      points: [],
      source: 'World Bank Open Data API v2',
      retrievedAt: new Date().toISOString(),
      cached: false,
      cachedAt: null,
      error: res.reason instanceof Error ? res.reason.message : 'Indicator unavailable',
    };
  });

  const payload = {
    dataScope: 'macroeconomic_country_level' as const,
    countryCode,
    country: countryMeta.name,
    geography: `${countryMeta.name} (National Macro)`,
    source: 'World Bank Open Data API v2 (public, no key required)',
    distinctionNote:
      'Country-level macroeconomic indicators from World Bank Open Data. Distinct from company financials and company-level industry benchmarks.',
    range: { startYear, endYear },
    retrievedAt: new Date().toISOString(),
    indicators,
    cached: false,
    cachedAt: null as string | null,
  };
  payload.cachedAt = sharedCache.set(cacheKey, payload, TTL.worldBankMs);
  return payload;
}
