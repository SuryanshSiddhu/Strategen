import type {
  BenchmarkEntry,
  BenchmarkResolutionContext,
  BenchmarkScope,
  Currency,
  Industry,
  ResolvedBenchmarkRecord,
} from '../types/index.js';
import { getCountryByCode } from '../data/markets.js';

export interface BenchmarkLookupOptions {
  industry: Industry;
  countryCode?: string | null;
  country?: string | null;
  region?: string | null;
  companyCurrency?: Currency;
  registry?: BenchmarkEntry[];
}

function normalizeScope(entry: BenchmarkEntry): BenchmarkScope {
  if (entry.scope === 'country' || entry.scope === 'region' || entry.scope === 'industry') {
    return entry.scope;
  }
  return 'industry';
}

function resolveGeography(opts: BenchmarkLookupOptions) {
  const cleanCode = (opts.countryCode || '').trim().toUpperCase() || null;
  const info = cleanCode ? getCountryByCode(cleanCode) : undefined;
  return {
    countryCode: cleanCode,
    country: opts.country?.trim() || info?.name || null,
    region: opts.region?.trim() || info?.region || null,
  };
}

/**
 * Resolves a single benchmark metric using the strict hierarchy:
 *   1. Country-specific benchmark (matching industry + metric + countryCode)
 *   2. Documented regional benchmark (matching industry + metric + region)
 *   3. Industry-wide fallback benchmark (matching industry + metric)
 *
 * Never fabricates values and never labels an industry fallback as country-specific.
 */
export function resolveBenchmark(
  metric: string,
  opts: BenchmarkLookupOptions,
  defaultRegistry: BenchmarkEntry[]
): ResolvedBenchmarkRecord | undefined {
  const registry = opts.registry ?? defaultRegistry;
  const geo = resolveGeography(opts);
  const candidates = registry.filter((b) => b.industry === opts.industry && b.metric === metric);
  if (candidates.length === 0) return undefined;

  // Tier 1: Country-specific
  if (geo.countryCode) {
    const countryMatch = candidates.find(
      (b) =>
        normalizeScope(b) === 'country' &&
        (b.countryCode || '').trim().toUpperCase() === geo.countryCode
    );
    if (countryMatch) {
      return {
        metric,
        benchmark: countryMatch,
        requestedCountryCode: geo.countryCode,
        requestedCountry: geo.country,
        requestedRegion: geo.region,
        matchedScope: 'country',
        fallbackUsed: false,
        fallbackReason: null,
      };
    }
  }

  // Tier 2: Documented region-specific
  if (geo.region) {
    const regionLower = geo.region.toLowerCase();
    const regionMatch = candidates.find(
      (b) =>
        normalizeScope(b) === 'region' &&
        (b.region || '').trim().toLowerCase() === regionLower
    );
    if (regionMatch) {
      const targetLabel = geo.country || geo.countryCode || 'selected market';
      return {
        metric,
        benchmark: regionMatch,
        requestedCountryCode: geo.countryCode,
        requestedCountry: geo.country,
        requestedRegion: geo.region,
        matchedScope: 'region',
        fallbackUsed: true,
        fallbackReason: geo.countryCode
          ? `No verified country-specific benchmark available for ${targetLabel}; using documented ${regionMatch.region} regional benchmark.`
          : `Using documented ${regionMatch.region} regional benchmark.`,
      };
    }
  }

  // Tier 3: Industry-wide fallback
  const industryMatch =
    candidates.find((b) => normalizeScope(b) === 'industry') ?? candidates[0];
  const matchedScope = normalizeScope(industryMatch);
  const hasRequestedCountry = Boolean(geo.countryCode || geo.country);
  const targetLabel = geo.country || geo.countryCode || 'selected market';

  return {
    metric,
    benchmark: industryMatch,
    requestedCountryCode: geo.countryCode,
    requestedCountry: geo.country,
    requestedRegion: geo.region,
    matchedScope,
    fallbackUsed: hasRequestedCountry ? matchedScope !== 'country' : false,
    fallbackReason: hasRequestedCountry
      ? `No verified country-specific or ${geo.region || 'regional'} benchmark available for ${targetLabel}; falling back to industry-wide benchmark.`
      : null,
  };
}

/**
 * Resolves all unique metrics available for an industry + primary market.
 */
export function resolveAllBenchmarks(
  opts: BenchmarkLookupOptions,
  defaultRegistry: BenchmarkEntry[]
): BenchmarkResolutionContext {
  const registry = opts.registry ?? defaultRegistry;
  const geo = resolveGeography(opts);
  const metrics = Array.from(
    new Set(registry.filter((b) => b.industry === opts.industry).map((b) => b.metric))
  );

  const records: Record<string, ResolvedBenchmarkRecord> = {};
  let countrySpecificCount = 0;
  let regionSpecificCount = 0;
  let industryFallbackCount = 0;

  for (const metric of metrics) {
    const resolved = resolveBenchmark(metric, opts, defaultRegistry);
    if (!resolved) continue;
    records[metric] = resolved;
    if (resolved.matchedScope === 'country') countrySpecificCount++;
    else if (resolved.matchedScope === 'region') regionSpecificCount++;
    else industryFallbackCount++;
  }

  const anyFallbackUsed = Object.values(records).some((r) => r.fallbackUsed);
  const marketLabel = geo.country || geo.countryCode || 'Unspecified market';

  let summaryNote: string;
  if (countrySpecificCount > 0 && industryFallbackCount === 0 && regionSpecificCount === 0) {
    summaryNote = `All ${countrySpecificCount} benchmarks matched verified country-specific records for ${marketLabel}.`;
  } else if (countrySpecificCount > 0 || regionSpecificCount > 0) {
    summaryNote = `Mixed coverage for ${marketLabel}: ${countrySpecificCount} country-specific, ${regionSpecificCount} regional, ${industryFallbackCount} industry fallback.`;
  } else if (geo.countryCode) {
    summaryNote = `No verified country-specific or ${geo.region || 'regional'} benchmarks are stored for ${marketLabel} (${opts.industry.replace('_', ' ')}). Using ${industryFallbackCount} industry-wide fallback benchmark(s) — treat underlying study geography transparently.`;
  } else {
    summaryNote = `Using ${industryFallbackCount} industry-wide benchmark(s) (no primary country specified).`;
  }

  return {
    industry: opts.industry,
    countryCode: geo.countryCode,
    country: geo.country,
    region: geo.region,
    companyCurrency: opts.companyCurrency ?? (opts.industry === 'saas' ? 'USD' : 'INR'),
    records,
    countrySpecificCount,
    regionSpecificCount,
    industryFallbackCount,
    anyFallbackUsed,
    summaryNote,
  };
}

export function getResolvedBenchmarkValue(
  record: ResolvedBenchmarkRecord | undefined,
  caseType: 'Conservative' | 'Base' | 'Optimistic'
): number {
  if (!record) return 0;
  switch (caseType) {
    case 'Conservative': return record.benchmark.low;
    case 'Base': return record.benchmark.mid;
    case 'Optimistic': return record.benchmark.high;
  }
}
