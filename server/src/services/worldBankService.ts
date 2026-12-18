import { TTL } from '../config.js';
import { sharedCache } from '../cache.js';
import { ApiError, fetchJsonWithTimeout } from '../http.js';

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
  { code: 'JPN', name: 'Japan' },
  { code: 'SGP', name: 'Singapore' },
  { code: 'CHN', name: 'China' },
  { code: 'BRA', name: 'Brazil' },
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

export async function compareCountries(opts: {
  codes?: string;
  indicator?: string;
  startYear?: number;
  endYear?: number;
}) {
  const codes = validateCountryCodes(opts.codes || 'IND,USA,GBR,DEU,JPN');
  const indicator = validateIndicator(opts.indicator || 'NY.GDP.MKTP.KD.ZG');
  const startYear = opts.startYear ?? 2015;
  const endYear = opts.endYear ?? new Date().getFullYear();

  const cacheKey = `wb:compare:${codes.join('-')}:${indicator.code}:${startYear}:${endYear}`;
  const cached = sharedCache.get(cacheKey);
  if (cached.hit && cached.value) {
    return { ...(cached.value as Record<string, unknown>), cached: true, cachedAt: cached.cachedAt };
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
        const { data } = await fetchJsonWithTimeout<unknown[]>(url, {
          provider: 'World Bank',
          timeoutMs: 10000,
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

  const payload = {
    dataScope: 'macroeconomic_country_level' as const,
    distinctionNote:
      'Country-level macroeconomic data from the World Bank Open Data API. Do NOT conflate these figures with Strategen company-level industry benchmarks (e.g., elasticity, churn, CAC payback).',
    source: 'World Bank Open Data API v2 (public, no key required)',
    indicator,
    countries,
    timeline,
    range: { startYear, endYear },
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
