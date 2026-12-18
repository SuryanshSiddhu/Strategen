import { GoogleGenAI, Type } from '@google/genai';
import crypto from 'node:crypto';
import { config, redactSecrets, TTL } from '../config.js';
import { sharedCache } from '../cache.js';
import { ApiError } from '../http.js';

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
    currency: string;
    period: string;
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
    note?: string;
    indicators?: Array<{
      label: string;
      value: string | number;
      unit: string;
      date: string;
      source: string;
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

const SYSTEM_INSTRUCTION = `You are Strategen's executive strategy analyst.
CRITICAL ARCHITECTURAL RULE — "AI explains, model calculates":
1. Every financial figure comes strictly from the structured deterministic simulation engine outputs provided in the JSON input.
2. NEVER invent, estimate, extrapolate, or alter any financial number, percentage, currency value, margin, or score not explicitly present in the input payload.
3. When citing a metric, reproduce the exact figure supplied in the input (formatted cleanly with the given currency) or describe the relationship qualitatively without fabricating new numbers.
4. Distinguish clearly between company-level deterministic model outputs and any supplied macroeconomic context (FRED/World Bank).
5. Write in crisp, board-ready consulting language. Do not include markdown fences inside JSON strings.`;

const TASK_DIRECTIVES: Record<GeminiTaskType, string> = {
  recommendations:
    'Provide prioritized strategic recommendations grounded in the deterministic simulation outputs, sensitivity ranking, and confidence-adjusted score. Include concrete pilot steps before full rollout.',
  strategy_analysis:
    'Analyze the business strategy, unit economics trade-offs (margin vs. growth vs. CAC/churn sensitivity), and how any supplied macroeconomic context should frame strategic pacing.',
  scenario_interpretation:
    'Interpret the selected scenario versus baseline: explain what moved revenue, orders, costs, contribution, and operating profit, why the confidence-adjusted verdict landed where it did, and which variable drives the widest variance.',
  risk_opportunity:
    'Produce a balanced risk and opportunity analysis strictly referencing the model risks, low-confidence assumptions, sensitivity drivers, and macroeconomic indicators supplied.',
  business_report:
    'Write a polished, client-ready executive business report narrative. Populate reportSections with 4 structured sections: "Strategic Context", "Financial Simulation Synthesis", "Risk & Sensitivity Assessment", and "Action Roadmap".',
};

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    headline: { type: Type.STRING },
    executiveSummary: { type: Type.STRING },
    keyFindings: { type: Type.ARRAY, items: { type: Type.STRING } },
    opportunities: { type: Type.ARRAY, items: { type: Type.STRING } },
    risks: { type: Type.ARRAY, items: { type: Type.STRING } },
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
  for (let attempt = 0; attempt < 2; attempt++) {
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
          },
        },
      };

      const cachedAt = sharedCache.set(key, output, TTL.geminiMs);
      output.audit.cachedAt = cachedAt;
      return output;
    } catch (err: unknown) {
      lastErr = err;
      if (err instanceof ApiError) throw err;
      const msg = redactSecrets(err instanceof Error ? err.message : String(err)).toLowerCase();
      const isTransient503 = msg.includes('503') || msg.includes('unavailable') || msg.includes('high demand');
      if (isTransient503 && attempt === 0) {
        await new Promise((r) => setTimeout(r, 800));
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
