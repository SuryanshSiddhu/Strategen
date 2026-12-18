import {
  Company,
  SimulationResult,
  Scenario,
  RecommendationScore,
  SensitivityResult,
  Risk,
} from '../types';

export type GeminiTaskType =
  | 'recommendations'
  | 'strategy_analysis'
  | 'scenario_interpretation'
  | 'risk_opportunity'
  | 'business_report';

export interface GeminiAnalysisOutput {
  task: GeminiTaskType;
  headline: string;
  executiveSummary: string;
  keyFindings: string[];
  opportunities: string[];
  risks: string[];
  recommendations: Array<{
    title: string;
    priority: 'High' | 'Medium' | 'Low';
    rationale: string;
    actionStep: string;
  }>;
  assumptionsAndCaveats: string;
  reportSections?: Array<{
    heading: string;
    content: string;
  }>;
  audit: {
    provider: 'Google Gemini';
    model: string;
    provenance: 'AIEstimated';
    groundedInEngineOutputs: true;
    generatedAt: string;
    cached: boolean;
    cachedAt: string | null;
    referencedFigures: {
      baselineRevenue: number;
      baselineProfit: number;
      scenarioName: string | null;
      scenarioProfitDelta: number | null;
      scenarioVerdict: string | null;
    };
  };
}

export interface HealthResponse {
  status: string;
  uptimeSec: number;
  timestamp: string;
  cacheEntries: number;
  providers: {
    gemini: { configured: boolean; model: string };
    alphaVantage: { configured: boolean };
    fred: { configured: boolean };
    worldBank: { configured: boolean; authRequired: boolean };
  };
}

export interface MarketPreset {
  symbol: string;
  name: string;
  category: 'Benchmark' | 'Food Delivery' | 'SaaS' | 'Tech';
}

export interface RateLimitInfo {
  usedInWindow: number;
  maxPerWindow: number;
  usedToday: number;
  maxPerDay: number;
  remainingToday: number;
}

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
    rateLimit: RateLimitInfo;
  };
}

export interface SymbolSearchMatch {
  symbol: string;
  name: string;
  type: string;
  region: string;
  currency: string;
}

export interface FredIndicatorMeta {
  id: string;
  label: string;
  category: 'Inflation' | 'Interest Rates' | 'GDP & Growth' | 'Labor';
  unit: string;
  frequency: string;
  source: string;
  description: string;
}

export interface FredObservation {
  date: string;
  value: number;
}

export interface FredIndicatorsResponse {
  dataScope: 'macroeconomic_us';
  sourceNote: string;
  fetchedAt: string;
  indicators: Array<{
    meta: FredIndicatorMeta;
    latest: FredObservation | null;
    previous: FredObservation | null;
    change: number | null;
    changePct: number | null;
    cached: boolean;
    cachedAt: string | null;
    error?: string;
  }>;
}

export interface FredSeriesResponse {
  meta: FredIndicatorMeta;
  observations: FredObservation[];
  latest: FredObservation | null;
  previous: FredObservation | null;
  change: number | null;
  changePct: number | null;
  cached: boolean;
  cachedAt: string | null;
}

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

export interface WorldBankCompareResponse {
  dataScope: 'macroeconomic_country_level';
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
  cached: boolean;
  cachedAt: string | null;
}

export class ApiClientError extends Error {
  status: number;
  code: string;
  provider?: string;

  constructor(message: string, status = 0, code = 'NETWORK_ERROR', provider?: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.provider = provider;
  }
}

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 20000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(path, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...init.headers,
      },
      signal: controller.signal,
    });
    const text = await res.text();
    let json: Record<string, unknown> = {};
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        const looksLikeHtml = /^\s*<!doctype html|^\s*<html/i.test(text);
        throw new ApiClientError(
          looksLikeHtml
            ? `API endpoint ${path} returned HTML instead of JSON. Ensure the serverless API route is deployed and environment variables are configured.`
            : `Unexpected non-JSON response from API server (HTTP ${res.status}).`,
          res.status,
          'BAD_RESPONSE'
        );
      }
    }
    if (!res.ok) {
      throw new ApiClientError(
        String(json.error || `Request failed with status ${res.status}`),
        res.status,
        String(json.code || 'HTTP_ERROR'),
        json.provider ? String(json.provider) : undefined
      );
    }
    return json as T;
  } catch (err: unknown) {
    if (err instanceof ApiClientError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiClientError(`Request timed out after ${Math.round(timeoutMs / 1000)}s.`, 504, 'TIMEOUT');
    }
    throw new ApiClientError(
      'Unable to reach the Strategen backend API. Ensure the backend server is running (npm run dev).',
      0,
      'BACKEND_UNAVAILABLE'
    );
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  health: () => request<HealthResponse>('/api/health', {}, 6000),

  // Alpha Vantage
  marketPresets: () =>
    request<{ source: string; presets: MarketPreset[]; rateLimit: RateLimitInfo }>('/api/market/presets'),
  marketDaily: (symbol: string) =>
    request<DailySeriesResponse>(`/api/market/daily?symbol=${encodeURIComponent(symbol)}`),
  marketSearch: (keywords: string) =>
    request<{ matches: SymbolSearchMatch[]; source: string; cached: boolean; rateLimit: RateLimitInfo }>(
      `/api/market/search?keywords=${encodeURIComponent(keywords)}`
    ),

  // FRED
  fredIndicators: () => request<FredIndicatorsResponse>('/api/macro/fred/indicators', {}, 25000),
  fredSeries: (id: string, limit = 60) =>
    request<FredSeriesResponse>(`/api/macro/fred/series/${encodeURIComponent(id)}?limit=${limit}`),

  // World Bank
  worldBankCatalog: () =>
    request<{
      dataScope: 'macroeconomic_country_level';
      distinctionNote: string;
      indicators: WorldBankIndicatorMeta[];
      countries: WorldBankCountryMeta[];
    }>('/api/macro/worldbank/catalog'),
  worldBankCompare: (codes: string[], indicator: string, startYear = 2015) =>
    request<WorldBankCompareResponse>(
      `/api/macro/worldbank/countries?codes=${encodeURIComponent(codes.join(','))}&indicator=${encodeURIComponent(indicator)}&startYear=${startYear}`
    ),

  // Gemini AI
  geminiAnalysis: (endpoint: string, payload: Record<string, unknown>) =>
    request<GeminiAnalysisOutput>(
      `/api/ai/${endpoint}`,
      { method: 'POST', body: JSON.stringify(payload) },
      30000
    ),
};

export function buildGeminiPayload(opts: {
  company: Company;
  baseline: SimulationResult;
  scenario?: Scenario;
  scenarioResult?: SimulationResult;
  score?: RecommendationScore;
  sensitivity?: SensitivityResult;
  risks?: Risk[];
  scenarios?: Scenario[];
  allResults?: Record<string, SimulationResult>;
  allScores?: Record<string, RecommendationScore>;
  macroIndicators?: Array<{
    label: string;
    value: string | number;
    unit: string;
    date: string;
    source: string;
  }>;
}): Record<string, unknown> {
  const {
    company,
    baseline,
    scenario,
    scenarioResult,
    score,
    sensitivity,
    risks,
    scenarios,
    allResults,
    allScores,
    macroIndicators,
  } = opts;

  const payload: Record<string, unknown> = {
    company: {
      name: company.name,
      industry: company.industry,
      market: company.market,
      currency: company.currency,
      period: company.period,
    },
    baseline: {
      revenue: Number(baseline.revenue.toFixed(2)),
      orders: Number(baseline.orders.toFixed(2)),
      customers: Number(baseline.customers.toFixed(2)),
      marketingCost: Number(baseline.marketingCost.toFixed(2)),
      deliveryCost: Number(baseline.deliveryCost.toFixed(2)),
      variableCost: Number(baseline.variableCost.toFixed(2)),
      contribution: Number(baseline.contribution.toFixed(2)),
      fixedCost: Number(baseline.fixedCost.toFixed(2)),
      operatingProfit: Number(baseline.operatingProfit.toFixed(2)),
      grossMargin: Number((baseline.grossMargin * 100).toFixed(2)),
      operatingMargin: Number((baseline.operatingMargin * 100).toFixed(2)),
    },
  };

  if (scenario && scenarioResult) {
    payload.scenario = {
      id: scenario.id,
      name: scenario.name,
      description: scenario.description,
      type: scenario.type,
      caseType: scenario.caseType,
      variableChanges: scenario.variableChanges.map((v) => ({
        displayName: v.displayName,
        baselineValue: Number(v.baselineValue.toFixed(4)),
        newValue: Number(v.newValue.toFixed(4)),
        percentChange: Number(v.percentChange.toFixed(2)),
      })),
      result: {
        revenue: Number(scenarioResult.revenue.toFixed(2)),
        orders: Number(scenarioResult.orders.toFixed(2)),
        customers: Number(scenarioResult.customers.toFixed(2)),
        operatingProfit: Number(scenarioResult.operatingProfit.toFixed(2)),
        grossMargin: Number((scenarioResult.grossMargin * 100).toFixed(2)),
        operatingMargin: Number((scenarioResult.operatingMargin * 100).toFixed(2)),
        breakEvenPeriod: scenarioResult.breakEvenPeriod,
        deltas: {
          revenue: Number(scenarioResult.deltas.revenue.toFixed(2)),
          orders: Number(scenarioResult.deltas.orders.toFixed(2)),
          customers: Number(scenarioResult.deltas.customers.toFixed(2)),
          profit: Number(scenarioResult.deltas.profit.toFixed(2)),
          margin: Number((scenarioResult.deltas.margin * 100).toFixed(2)),
        },
      },
      score: score
        ? {
            verdict: score.verdict,
            total: Number(score.total.toFixed(1)),
            confidenceAdjustedTotal: Number(score.confidenceAdjustedTotal.toFixed(1)),
            confidencePenalty: Number(score.confidencePenalty.toFixed(1)),
            financialReturn: Number(score.financialReturn.percentage.toFixed(1)),
            growthPotential: Number(score.growthPotential.percentage.toFixed(1)),
            riskScore: Number(score.riskScore.percentage.toFixed(1)),
          }
        : undefined,
      sensitivity: sensitivity
        ? {
            mostImpactful: sensitivity.mostImpactful
              ? {
                  displayName: sensitivity.mostImpactful.displayName,
                  impact: Number(sensitivity.mostImpactful.impact.toFixed(2)),
                  impactPercent: Number(sensitivity.mostImpactful.impactPercent.toFixed(2)),
                }
              : undefined,
            topVariables: sensitivity.variables.slice(0, 5).map((v) => ({
              displayName: v.displayName,
              impact: Number(v.impact.toFixed(2)),
              impactPercent: Number(v.impactPercent.toFixed(2)),
            })),
          }
        : undefined,
      risks: (risks || []).map((r) => ({
        title: r.title,
        severity: r.severity,
        description: r.description,
        confidence: r.confidence,
      })),
    };
  }

  if (scenarios && allResults && scenarios.length > 0) {
    payload.scenariosSummary = scenarios
      .map((s) => {
        const res = allResults[s.id];
        if (!res) return null;
        const sc = allScores?.[s.id];
        return {
          name: s.name,
          type: s.type,
          caseType: s.caseType,
          revenueDelta: Number(res.deltas.revenue.toFixed(2)),
          profitDelta: Number(res.deltas.profit.toFixed(2)),
          marginDelta: Number((res.deltas.margin * 100).toFixed(2)),
          verdict: sc?.verdict,
          score: sc ? Number(sc.confidenceAdjustedTotal.toFixed(1)) : undefined,
        };
      })
      .filter(Boolean);
  }

  if (macroIndicators && macroIndicators.length > 0) {
    payload.macroContext = {
      note: 'External macroeconomic context (FRED/World Bank) — separate from company-level deterministic model outputs.',
      indicators: macroIndicators,
    };
  }

  return payload;
}
