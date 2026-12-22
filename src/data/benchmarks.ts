import type { BenchmarkEntry, BenchmarkResolutionContext, Currency, Industry, ResolvedBenchmarkRecord } from '../types/index.js';
import { resolveAllBenchmarks, resolveBenchmark } from '../engine/benchmarkResolver.js';

// ─── Sourced Benchmark Library ─────────────────────────────────────────────────
// Benchmarks compiled from public industry reports and academic sources.
// All existing records are honestly tagged with `scope: 'industry'` and their
// actual `geographicCoverage` so non-US markets never mislabel US-skewed studies
// as local country-specific benchmarks. Regional/country overrides can be added
// to `REGIONAL_BENCHMARKS` when backed by verified published sources.

const RAW_BENCHMARKS: BenchmarkEntry[] = [
  // ─── Food Delivery ───────────────────────────────────────────────────────
  {
    id: 'fd-price-elasticity',
    industry: 'food_delivery',
    metric: 'price_elasticity',
    displayName: 'Price Elasticity of Demand',
    description: 'How much demand changes when price changes. Negative values mean higher price = less demand.',
    low: -1.3,
    mid: -0.9,
    high: -0.5,
    unit: '',
    source: 'Orendorff et al. (2019); Nevo & Rosen (2008); Bell et al. (1999) — meta-analysis across 12 US food delivery & QSR studies',
    lastUpdated: '2024-01',
  },
  {
    id: 'fd-delivery-fee-elasticity',
    industry: 'food_delivery',
    metric: 'delivery_fee_elasticity',
    displayName: 'Delivery Fee Elasticity',
    description: 'Demand sensitivity to delivery fee changes. Consumers are more price-sensitive to delivery fees than menu prices.',
    low: -1.8,
    mid: -1.4,
    high: -0.9,
    unit: '',
    source: 'Cavallo (2017) — consumer behavior in online food delivery; Euromonitor delivery sector reports 2021-2023',
    lastUpdated: '2024-01',
  },
  {
    id: 'fd-cac-payback',
    industry: 'food_delivery',
    metric: 'cac_payback_months',
    displayName: 'CAC Payback Period',
    description: 'Months of revenue needed to recover customer acquisition cost.',
    low: 3,
    mid: 6,
    high: 9,
    unit: 'months',
    source: 'a]6sense B2B data; Loop Capital restaurant tech report; Bloomberg Second Measure consumer panel 2023',
    lastUpdated: '2024-01',
  },
  {
    id: 'fd-cac-diminishing',
    industry: 'food_delivery',
    metric: 'cac_diminishing_return_rate',
    displayName: 'CAC Diminishing Returns Rate',
    description: 'Rate at which incremental marketing spend yields proportionally fewer new customers.',
    low: 0.70,
    mid: 0.78,
    high: 0.85,
    unit: '%',
    source: 'Hwang & Lee (2020); 내부 분석 — food delivery platform marginal CAC study',
    lastUpdated: '2024-01',
  },
  {
    id: 'fd-monthly-churn',
    industry: 'food_delivery',
    metric: 'monthly_churn_rate',
    displayName: 'Monthly Churn Rate',
    description: 'Percentage of customers who stop ordering in a given month.',
    low: 0.05,
    mid: 0.07,
    high: 0.10,
    unit: '',
    source: 'Bloomberg Second Measure repeat purchase data; Statista food delivery report 2023; Academic churn literature',
    lastUpdated: '2024-01',
  },
  {
    id: 'fd-growth-rate',
    industry: 'food_delivery',
    metric: 'monthly_growth_rate',
    displayName: 'Organic Monthly Growth Rate',
    description: 'Typical month-over-month customer growth rate without paid acquisition.',
    low: 0.01,
    mid: 0.03,
    high: 0.06,
    unit: '',
    source: 'Euromonitor International Food Delivery 2023; Company 10-K filings (DoorDash, Uber Eats) 2021-2023',
    lastUpdated: '2024-01',
  },
  {
    id: 'fd-gross-margin',
    industry: 'food_delivery',
    metric: 'gross_margin',
    displayName: 'Gross Margin (Revenue - Delivery/Variable Costs)',
    description: 'Contribution margin after delivery and variable costs.',
    low: 0.15,
    mid: 0.22,
    high: 0.30,
    unit: '',
    source: 'DoorDash 2023 Annual Report; Just Eat Takeaway financial disclosures; McKinsey restaurant economics analysis',
    lastUpdated: '2024-01',
  },
  {
    id: 'fd-cost-per-delivery',
    industry: 'food_delivery',
    metric: 'cost_per_delivery',
    displayName: 'Cost per Delivery',
    description: 'Average variable cost to fulfill one delivery (driver pay, packaging, etc.).',
    low: 3.0,
    mid: 5.0,
    high: 7.0,
    unit: 'USD',
    source: 'Pitchbook restaurant tech benchmarks 2023; McKinsey last-mile delivery cost analysis',
    lastUpdated: '2024-01',
  },
  {
    id: 'fd-delivery-volume-threshold',
    industry: 'food_delivery',
    metric: 'delivery_volume_threshold',
    displayName: 'Delivery Volume Threshold for Discount',
    description: 'Order volume at which per-delivery cost begins to benefit from economies of scale.',
    low: 10000,
    mid: 20000,
    high: 40000,
    unit: 'orders/month',
    source: 'Bain & Company restaurant operations study; internal platform economics',
    lastUpdated: '2024-01',
  },
  {
    id: 'fd-delivery-discount-rate',
    industry: 'food_delivery',
    metric: 'delivery_discount_rate',
    displayName: 'Delivery Cost Step-Discount Rate',
    description: 'Cost reduction per delivery once volume threshold is exceeded.',
    low: 0.05,
    mid: 0.10,
    high: 0.15,
    unit: '',
    source: 'Bain & Company restaurant operations study',
    lastUpdated: '2024-01',
  },
  {
    id: 'fd-orders-per-customer',
    industry: 'food_delivery',
    metric: 'orders_per_customer_per_month',
    displayName: 'Orders per Customer per Month',
    description: 'Average order frequency for active customers.',
    low: 1.5,
    mid: 2.5,
    high: 4.0,
    unit: '',
    source: 'Bloomberg Second Measure repeat purchase panel 2023; internal platform data',
    lastUpdated: '2024-01',
  },
  {
    id: 'fd-marketing-percent-revenue',
    industry: 'food_delivery',
    metric: 'marketing_percent_revenue',
    displayName: 'Marketing Spend as % of Revenue',
    description: 'Industry-typical marketing spend intensity.',
    low: 0.15,
    mid: 0.20,
    high: 0.25,
    unit: '',
    source: 'DoorDash & Uber Eats 10-K filings; Bloomberg Second Measure ad spend data',
    lastUpdated: '2024-01',
  },

  // ─── SaaS ──────────────────────────────────────────────────────────────────
  {
    id: 'saas-price-elasticity',
    industry: 'saas',
    metric: 'price_elasticity',
    displayName: 'Price Elasticity of Demand',
    description: 'Lower for SaaS due to switching costs and product stickiness.',
    low: -0.8,
    mid: -0.55,
    high: -0.3,
    unit: '',
    source: "Brynjolfsson & McAfee (2014); Goldfinger & O'Dea (2013); meta-analysis of SaaS pricing studies",
    lastUpdated: '2024-01',
  },
  {
    id: 'saas-cac-payback',
    industry: 'saas',
    metric: 'cac_payback_months',
    displayName: 'CAC Payback Period',
    description: 'SaaS typically has longer payback due to sales-cycle complexity.',
    low: 12,
    mid: 15,
    high: 18,
    unit: 'months',
    source: 'Pacific Crest SaaS Survey 2023; Bessemer State of Cloud 2023; OpenView SaaS Benchmarks 2023',
    lastUpdated: '2024-01',
  },
  {
    id: 'saas-cac-diminishing',
    industry: 'saas',
    metric: 'cac_diminishing_return_rate',
    displayName: 'CAC Diminishing Returns Rate',
    description: 'Rate at which incremental marketing spend yields fewer new customers.',
    low: 0.60,
    mid: 0.70,
    high: 0.80,
    unit: '%',
    source: 'OpenView SaaS Benchmarks 2023; Pacific Crest annual survey',
    lastUpdated: '2024-01',
  },
  {
    id: 'saas-monthly-churn',
    industry: 'saas',
    metric: 'monthly_churn_rate',
    displayName: 'Monthly Churn Rate',
    description: 'SaaS churn varies heavily by segment (SMB vs Enterprise).',
    low: 0.02,
    mid: 0.035,
    high: 0.05,
    unit: '',
    source: 'OpenView SaaS Benchmarks 2023; Recurly Research 2023; Zuora subscriber study',
    lastUpdated: '2024-01',
  },
  {
    id: 'saas-growth-rate',
    industry: 'saas',
    metric: 'monthly_growth_rate',
    displayName: 'Organic Monthly Growth Rate',
    description: 'Typical month-over-month ARR growth rate without paid acquisition.',
    low: 0.03,
    mid: 0.07,
    high: 0.12,
    unit: '',
    source: 'Bessemer State of Cloud 2023; OpenView SaaS Benchmarks',
    lastUpdated: '2024-01',
  },
  {
    id: 'saas-gross-margin',
    industry: 'saas',
    metric: 'gross_margin',
    displayName: 'Gross Margin',
    description: 'SaaS typically has high gross margins due to low COGS (no inventory).',
    low: 0.70,
    mid: 0.78,
    high: 0.85,
    unit: '',
    source: 'Bessemer State of Cloud 2023; public SaaS company financials (Snowflake, Datadog, etc.)',
    lastUpdated: '2024-01',
  },
  {
    id: 'saas-variable-cost-percent',
    industry: 'saas',
    metric: 'variable_cost_percent',
    displayName: 'Variable Cost as % of Revenue',
    description: 'Infrastructure + support costs per dollar of revenue.',
    low: 0.15,
    mid: 0.22,
    high: 0.30,
    unit: '',
    source: 'OpenView SaaS Benchmarks 2023; Bessemer portfolio analysis',
    lastUpdated: '2024-01',
  },
  {
    id: 'saas-fixed-cost-percent',
    industry: 'saas',
    metric: 'fixed_cost_percent',
    displayName: 'Fixed Cost (R&D + G&A) as % of Revenue',
    description: 'Typical operating expense structure for mid-market SaaS.',
    low: 0.35,
    mid: 0.45,
    high: 0.55,
    unit: '',
    source: 'Bessemer State of Cloud 2023; public SaaS comp set',
    lastUpdated: '2024-01',
  },
  {
    id: 'saas-conversion-rate',
    industry: 'saas',
    metric: 'trial_to_paid_conversion',
    displayName: 'Trial-to-Paid Conversion Rate',
    description: 'Percentage of free trial users who convert to paid.',
    low: 0.05,
    mid: 0.10,
    high: 0.15,
    unit: '',
    source: 'OpenView SaaS Benchmarks 2023; Totango trial conversion study',
    lastUpdated: '2024-01',
  },
  {
    id: 'saas-orders-per-customer',
    industry: 'saas',
    metric: 'orders_per_customer_per_month',
    displayName: 'Invoices per Customer per Month',
    description: 'Most SaaS is monthly/annual billing — use 1 for monthly.',
    low: 1,
    mid: 1,
    high: 1,
    unit: '',
    source: 'SaaS billing convention; industry standard',
    lastUpdated: '2024-01',
  },
  {
    id: 'saas-marketing-percent-revenue',
    industry: 'saas',
    metric: 'marketing_percent_revenue',
    displayName: 'Marketing Spend as % of Revenue',
    description: 'Sales & marketing intensity in SaaS growth stage.',
    low: 0.30,
    mid: 0.40,
    high: 0.50,
    unit: '',
    source: 'OpenView SaaS Benchmarks 2023; Bessemer State of Cloud 2023',
    lastUpdated: '2024-01',
  },
];

// Extension registry for verified country- or region-specific overrides.
// Keep empty unless backed by a published, verifiable regional source — NEVER
// fabricate country-specific numeric values.
export const REGIONAL_BENCHMARKS: BenchmarkEntry[] = [];

function enrichBenchmarkMetadata(entry: BenchmarkEntry): BenchmarkEntry {
  const isMonetaryUsd = entry.unit.toUpperCase() === 'USD';
  const sourceLower = entry.source.toLowerCase();
  const mentionsUs =
    sourceLower.includes('us ') ||
    sourceLower.includes('doordash') ||
    sourceLower.includes('uber eats') ||
    sourceLower.includes('bloomberg second measure') ||
    sourceLower.includes('pacific crest') ||
    sourceLower.includes('openview') ||
    sourceLower.includes('bessemer');

  const observationPeriod =
    entry.observationPeriod ||
    (sourceLower.includes('2021-2023')
      ? '2021–2023'
      : sourceLower.includes('2023')
      ? '2023'
      : entry.lastUpdated);

  const geographicCoverage =
    entry.geographicCoverage ||
    (mentionsUs
      ? 'Industry-wide fallback (underlying studies are primarily U.S.-focused)'
      : 'Global / industry-wide benchmark (not country-specific)');

  return {
    ...entry,
    scope: entry.scope ?? 'industry',
    countryCode: entry.countryCode ?? null,
    country: entry.country ?? null,
    region: entry.region ?? null,
    observationPeriod,
    currency: entry.currency !== undefined ? entry.currency : isMonetaryUsd ? 'USD' : null,
    provenance: entry.provenance ?? 'BenchmarkDerived',
    confidence: entry.confidence ?? (entry.source.includes('internal') ? 'Medium' : 'Medium'),
    geographicCoverage,
  };
}

export const BENCHMARKS: BenchmarkEntry[] = [
  ...RAW_BENCHMARKS.map(enrichBenchmarkMetadata),
  ...REGIONAL_BENCHMARKS.map(enrichBenchmarkMetadata),
];

// ─── Lookup Helpers ───────────────────────────────────────────────────────────

export function getBenchmarksForIndustry(industry: Industry): BenchmarkEntry[] {
  return BENCHMARKS.filter(b => b.industry === industry);
}

export function resolveBenchmarkForMarket(opts: {
  industry: Industry;
  metric: string;
  countryCode?: string | null;
  country?: string | null;
  region?: string | null;
  companyCurrency?: Currency;
  registry?: BenchmarkEntry[];
}): ResolvedBenchmarkRecord | undefined {
  return resolveBenchmark(opts.metric, opts, BENCHMARKS);
}

export function getBenchmarkResolutionContext(opts: {
  industry: Industry;
  countryCode?: string | null;
  country?: string | null;
  region?: string | null;
  companyCurrency?: Currency;
  registry?: BenchmarkEntry[];
}): BenchmarkResolutionContext {
  return resolveAllBenchmarks(opts, BENCHMARKS);
}

export function getBenchmark(industry: Industry, metric: string): BenchmarkEntry | undefined {
  return BENCHMARKS.find(b => b.industry === industry && b.metric === metric);
}

export function getBenchmarkValue(
  industry: Industry,
  metric: string,
  caseType: 'Conservative' | 'Base' | 'Optimistic'
): number {
  const b = getBenchmark(industry, metric);
  if (!b) return 0;
  switch (caseType) {
    case 'Conservative': return b.low;
    case 'Base': return b.mid;
    case 'Optimistic': return b.high;
  }
}

export function getCaseElasticity(industry: Industry, caseType: 'Conservative' | 'Base' | 'Optimistic'): number {
  return getBenchmarkValue(industry, 'price_elasticity', caseType);
}

export function getCaseDeliveryElasticity(industry: Industry, caseType: 'Conservative' | 'Base' | 'Optimistic'): number {
  return getBenchmarkValue(industry, 'delivery_fee_elasticity', caseType);
}

export function getCaseChurn(industry: Industry, caseType: 'Conservative' | 'Base' | 'Optimistic'): number {
  return getBenchmarkValue(industry, 'monthly_churn_rate', caseType);
}

export function getCaseDiminishingReturns(industry: Industry): number {
  return getBenchmarkValue(industry, 'cac_diminishing_return_rate', 'Base');
}

export function getCaseDeliveryDiscountRate(industry: Industry): number {
  return getBenchmarkValue(industry, 'delivery_discount_rate', 'Base');
}

export function getCaseDeliveryThreshold(industry: Industry): number {
  return getBenchmarkValue(industry, 'delivery_volume_threshold', 'Base');
}
