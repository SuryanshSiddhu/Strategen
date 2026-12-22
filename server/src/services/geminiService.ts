import { GoogleGenAI, Type } from '@google/genai';
import crypto from 'node:crypto';
import { config, redactSecrets, TTL } from '../config.js';
import { sharedCache } from '../cache.js';
import { ApiError, computeBackoffDelayMs, parseRetryAfterMs } from '../http.js';

export type GeminiTaskType =
  | 'recommendations'
  | 'strategy_analysis'
  | 'scenario_interpretation'
  | 'risk_opportunity'
  | 'business_report';

export interface GeminiAnalysisRequest {
  company: {
    name: string;
    industry: string;
    market: string;
    country?: string;
    countryCode?: string;
    region?: string;
    city?: string;
    currency: string;
    period: string;
  };
  benchmarks?: {
    summaryNote?: string;
    countrySpecificCount: number;
    regionSpecificCount: number;
    industryFallbackCount: number;
    anyFallbackUsed: boolean;
    records: Array<{
      metric: string;
      displayName: string;
      low: number;
      mid: number;
      high: number;
      unit: string;
      matchedScope: string;
      fallbackUsed: boolean;
      fallbackReason?: string | null;
      source: string;
      observationPeriod: string;
      currency?: string | null;
      confidence?: string;
      geographicCoverage?: string;
    }>;
  };
  baseline: {
    revenue: number;
    orders: number;
    customers: number;
    marketingCost: number;
    deliveryCost: number;
    variableCost: number;
    contribution: number;
    fixedCost: number;
    operatingProfit: number;
    grossMargin: number;
    operatingMargin: number;
  };
  scenario?: {
    id: string;
    name: string;
    description: string;
    type: string;
    caseType: string;
    variableChanges: Array<{
      displayName: string;
      baselineValue: number;
      newValue: number;
      percentChange: number;
    }>;
    result: {
      revenue: number;
      orders: number;
      customers: number;
      operatingProfit: number;
      grossMargin: number;
      operatingMargin: number;
      breakEvenPeriod: number;
      deltas: {
        revenue: number;
        orders: number;
        customers: number;
        profit: number;
        margin: number;
      };
    };
    score?: {
      verdict: string;
      total: number;
      confidenceAdjustedTotal: number;
      confidencePenalty: number;
      financialReturn: number;
      growthPotential: number;
      riskScore: number;
    };
    sensitivity?: {
      mostImpactful?: {
        displayName: string;
        impact: number;
        impactPercent: number;
      };
      topVariables: Array<{
        displayName: string;
        impact: number;
        impactPercent: number;
      }>;
    };
    risks?: Array<{
      title: string;
      severity: string;
      description: string;
      confidence: string;
    }>;
  };
  scenariosSummary?: Array<{
    name: string;
    type: string;
    caseType: string;
    revenueDelta: number;
    profitDelta: number;
    marginDelta: number;
    verdict?: string;
    score?: number;
  }>;
  macroContext?: {
    primaryCountry?: string;
    geography?: string;
    note?: string;
    indicators?: Array<{
      label: string;
      value: string | number;
      unit: string;
      date: string;
      source: string;
      geography?: string;
    }>;
    globalComparisonNote?: string;
    globalComparisonIndicators?: Array<{
      label: string;
      value: string | number;
      unit: string;
      date: string;
      source: string;
      geography?: string;
    }>;
  };
}

export interface GeminiAnalysisOutput {
  task: GeminiTaskType;
  headline: string;
  executiveSummary: string;
  keyFindings: string[];
  opportunities: string[];
  risks: string[];
  marketConsiderations?: string[];
  shortTermPlan?: string[];
  longTermPlan?: string[];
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
      primaryMarket?: string | null;
      countryCode?: string | null;
      benchmarkFallbackUsed?: boolean | null;
    };
  };
}

const SYSTEM_INSTRUCTION = `You are Strategen's executive strategy analyst.
CRITICAL ARCHITECTURAL RULE — "AI explains, model calculates":
1. Every financial figure comes strictly from the structured deterministic simulation engine outputs provided in the JSON input.
2. NEVER invent, estimate, extrapolate, or alter any financial number, percentage, currency value, margin, benchmark, economic indicator, or source citation not explicitly present in the input payload.
3. When citing a metric, reproduce the exact figure supplied in the input (formatted cleanly with the company's given currency — e.g. INR, USD, EUR, GBP) or describe the relationship qualitatively without fabricating new numbers.
4. Respect geography strictly:
   - Frame recommendations specifically for the company's stated primary market, country, city/region, and currency.
   - NEVER treat United States FRED indicators as local conditions for a non-U.S. company (e.g., India, United Kingdom, Singapore). Only reference globalComparisonIndicators explicitly as external U.S. comparison context.
   - Acknowledge whenever benchmark records are industry-wide fallbacks rather than country-specific verified benchmarks (especially when underlying studies are primarily U.S.-focused).
5. Clearly distinguish between: (a) deterministic company model outputs, (b) sourced benchmarks & their scope/fallback status, (c) national macroeconomic data with exact geography and year/date, and (d) your AI-generated strategic recommendations.
6. Write in crisp, board-ready consulting language. Do not include markdown fences inside JSON strings.`;

const TASK_DIRECTIVES: Record<GeminiTaskType, string> = {
  recommendations:
    'Provide prioritized strategic recommendations grounded in the deterministic simulation outputs, sensitivity ranking, confidence-adjusted score, and the company primary market. Populate shortTermPlan (0–90 day pilots/validation), longTermPlan (6–18 month strategic execution), and marketConsiderations.',
  strategy_analysis:
    'Analyze the business strategy, unit economics trade-offs (margin vs. growth vs. CAC/churn sensitivity), how the company primary market and national macro context shape pacing, and any benchmark fallback caveats. Populate marketConsiderations, shortTermPlan, and longTermPlan.',
  scenario_interpretation:
    'Interpret the selected scenario versus baseline: explain what moved revenue, orders, costs, contribution, and operating profit, why the confidence-adjusted verdict landed where it did, which variable drives the widest variance, and how local market context affects interpretation. Populate marketConsiderations.',
  risk_opportunity:
    'Produce a balanced risk and opportunity analysis strictly referencing the model risks, low-confidence assumptions, benchmark fallback limitations, sensitivity drivers, and macroeconomic indicators supplied for the primary market. Populate marketConsiderations, shortTermPlan, and longTermPlan.',
  business_report:
    'Write a polished, client-ready executive business report narrative tailored to the company primary market and currency. Populate reportSections with 5 structured sections: "Strategic & Market Context", "Financial Simulation Synthesis", "Benchmark Coverage & Macro Backdrop", "Risk & Sensitivity Assessment", and "Short- & Long-Term Action Roadmap". Also populate marketConsiderations, shortTermPlan, and longTermPlan.',
};

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    headline: { type: Type.STRING },
    executiveSummary: { type: Type.STRING },
    keyFindings: { type: Type.ARRAY, items: { type: Type.STRING } },
    opportunities: { type: Type.ARRAY, items: { type: Type.STRING } },
    risks: { type: Type.ARRAY, items: { type: Type.STRING } },
    marketConsiderations: { type: Type.ARRAY, items: { type: Type.STRING } },
    shortTermPlan: { type: Type.ARRAY, items: { type: Type.STRING } },
    longTermPlan: { type: Type.ARRAY, items: { type: Type.STRING } },
    recommendations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          priority: { type: Type.STRING, enum: ['High', 'Medium', 'Low'] },
          rationale: { type: Type.STRING },
          actionStep: { type: Type.STRING },
        },
        required: ['title', 'priority', 'rationale', 'actionStep'],
      },
    },
    assumptionsAndCaveats: { type: Type.STRING },
    reportSections: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          heading: { type: Type.STRING },
          content: { type: Type.STRING },
        },
        required: ['heading', 'content'],
      },
    },
  },
  required: [
    'headline',
    'executiveSummary',
    'keyFindings',
    'opportunities',
    'risks',
    'marketConsiderations',
    'shortTermPlan',
    'longTermPlan',
    'recommendations',
    'assumptionsAndCaveats',
  ],
};

function cacheKeyFor(task: GeminiTaskType, payload: GeminiAnalysisRequest): string {
  const hash = crypto
    .createHash('sha256')
    .update(JSON.stringify({ task, model: config.geminiModel, payload }))
    .digest('hex')
    .slice(0, 24);
  return `gemini:${task}:${hash}`;
}

export async function runGeminiAnalysis(
  task: GeminiTaskType,
  payload: GeminiAnalysisRequest
): Promise<GeminiAnalysisOutput> {
  if (!config.geminiApiKey) {
    throw new ApiError('Gemini API key is not configured on the server.', {
      status: 503,
      code: 'NOT_CONFIGURED',
      provider: 'Gemini',
      retryable: false,
    });
  }

  const key = cacheKeyFor(task, payload);
  const cached = sharedCache.get(key);
  if (cached.hit && cached.value) {
    const val = cached.value as GeminiAnalysisOutput;
    return {
      ...val,
      audit: {
        ...val.audit,
        cached: true,
        cachedAt: cached.cachedAt,
      },
    };
  }

  const ai = new GoogleGenAI({
    apiKey: config.geminiApiKey,
    httpOptions: { timeout: config.requestTimeoutMs },
  });

  const prompt = [
    `Task: ${TASK_DIRECTIVES[task]}`,
    '',
    'Deterministic engine outputs & context (single source of truth for all numbers):',
    JSON.stringify(payload),
  ].join('\n');

  let lastErr: unknown;
  const maxAttempts = 3;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: config.geminiModel,
        contents: prompt,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
          temperature: 0.2,
        },
      });

      const rawText = (response.text || '').trim();
      if (!rawText) {
        throw new ApiError('Gemini returned an empty response.', {
          status: 502,
          code: 'EMPTY_RESPONSE',
          provider: 'Gemini',
          retryable: true,
        });
      }

      let parsed: Omit<GeminiAnalysisOutput, 'task' | 'audit'>;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        throw new ApiError('Gemini returned malformed JSON output.', {
          status: 502,
          code: 'INVALID_JSON',
          provider: 'Gemini',
          retryable: true,
        });
      }

      const output: GeminiAnalysisOutput = {
        task,
        headline: String(parsed.headline || ''),
        executiveSummary: String(parsed.executiveSummary || ''),
        keyFindings: Array.isArray(parsed.keyFindings) ? parsed.keyFindings.map(String) : [],
        opportunities: Array.isArray(parsed.opportunities) ? parsed.opportunities.map(String) : [],
        risks: Array.isArray(parsed.risks) ? parsed.risks.map(String) : [],
        marketConsiderations: Array.isArray(parsed.marketConsiderations)
          ? parsed.marketConsiderations.map(String)
          : undefined,
        shortTermPlan: Array.isArray(parsed.shortTermPlan)
          ? parsed.shortTermPlan.map(String)
          : undefined,
        longTermPlan: Array.isArray(parsed.longTermPlan)
          ? parsed.longTermPlan.map(String)
          : undefined,
        recommendations: Array.isArray(parsed.recommendations)
          ? parsed.recommendations.map((r) => ({
              title: String(r.title || ''),
              priority: r.priority === 'High' || r.priority === 'Low' ? r.priority : 'Medium',
              rationale: String(r.rationale || ''),
              actionStep: String(r.actionStep || ''),
            }))
          : [],
        assumptionsAndCaveats: String(parsed.assumptionsAndCaveats || ''),
        reportSections: Array.isArray(parsed.reportSections)
          ? parsed.reportSections.map((s) => ({
              heading: String(s.heading || ''),
              content: String(s.content || ''),
            }))
          : undefined,
        audit: {
          provider: 'Google Gemini',
          model: config.geminiModel,
          provenance: 'AIEstimated',
          groundedInEngineOutputs: true,
          generatedAt: new Date().toISOString(),
          cached: false,
          cachedAt: null,
          referencedFigures: {
            baselineRevenue: payload.baseline.revenue,
            baselineProfit: payload.baseline.operatingProfit,
            scenarioName: payload.scenario?.name ?? null,
            scenarioProfitDelta: payload.scenario?.result.deltas.profit ?? null,
            scenarioVerdict: payload.scenario?.score?.verdict ?? null,
            primaryMarket: payload.company.market || null,
            countryCode: payload.company.countryCode || null,
            benchmarkFallbackUsed: payload.benchmarks?.anyFallbackUsed ?? null,
          },
        },
      };

      const cachedAt = sharedCache.set(key, output, TTL.geminiMs);
      output.audit.cachedAt = cachedAt;
      return output;
    } catch (err: unknown) {
      lastErr = err;
      if (err instanceof ApiError) throw err;
      const errObj = err as { status?: number; headers?: { get?: (k: string) => string | null } };
      const msg = redactSecrets(err instanceof Error ? err.message : String(err)).toLowerCase();
      const isTransient =
        errObj?.status === 503 ||
        errObj?.status === 429 ||
        msg.includes('503') ||
        msg.includes('unavailable') ||
        msg.includes('high demand') ||
        msg.includes('timeout');
      if (isTransient && attempt < maxAttempts - 1) {
        const retryHeader = errObj?.headers?.get?.('retry-after') ?? null;
        const retryAfterMatch = msg.match(/retry[- ]after[:\s]+(\d+)/i);
        const retryAfterMs = parseRetryAfterMs(retryHeader ?? (retryAfterMatch ? retryAfterMatch[1] : null));
        const delayMs = computeBackoffDelayMs(attempt, 600, 6000, retryAfterMs);
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
      break;
    }
  }

  const msg = redactSecrets(lastErr instanceof Error ? lastErr.message : String(lastErr));
  const lower = msg.toLowerCase();
  const isRateLimit = lower.includes('429') || lower.includes('quota') || lower.includes('resource_exhausted');
  const isUnavailable = lower.includes('503') || lower.includes('unavailable') || lower.includes('high demand');
  const isTimeout = lower.includes('timeout') || lower.includes('aborted');
  throw new ApiError(
    isUnavailable
      ? 'Gemini is temporarily experiencing high demand (503). Please retry in a few moments.'
      : `Gemini request failed: ${msg.slice(0, 280)}`,
    {
      status: isRateLimit ? 429 : isUnavailable ? 503 : isTimeout ? 504 : 502,
      code: isRateLimit ? 'RATE_LIMITED' : isUnavailable ? 'SERVICE_UNAVAILABLE' : isTimeout ? 'TIMEOUT' : 'GEMINI_ERROR',
      provider: 'Gemini',
      retryable: isRateLimit || isUnavailable || isTimeout,
    }
  );
}
