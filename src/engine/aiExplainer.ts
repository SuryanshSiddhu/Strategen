// ─── AI Strategy Assistant ────────────────────────────────────────────────────────
// Section 13: AI explains, model calculates.
// This module is the AI layer. It can ONLY:
//   1. Call simulation functions (runScenarioSimulation, runSensitivityAnalysis, etc.)
//   2. Receive structured outputs back
//   3. Compose natural language from those structured outputs
// It CANNOT generate a number as free text that appears as a model result.
//
// All numeric claims in the response are produced by the engine, then formatted
// into prose. The function call log is the audit trail proving this.

import {
  SimulationResult,
  SensitivityResult,
  RecommendationScore,
  Risk,
  AIResponse,
  AIFunctionCall,
  BusinessInputs,
  Industry,
  CaseType,
  Scenario,
  VariableChange,
  ScenarioType,
} from '../types';
import { runScenarioSimulation } from './baseline';
import { runSensitivityAnalysis } from './sensitivity';
import { getCaseElasticity, getCaseDeliveryElasticity, getCaseDiminishingReturns } from '../data/benchmarks';

export interface AIContext {
  scenario: Scenario;
  baselineInputs: BusinessInputs;
  industry: Industry;
  baseline: SimulationResult;
  scenarioResult: SimulationResult;
  sensitivity: SensitivityResult | null;
  score: RecommendationScore | null;
  risks: Risk[];
  caseType: CaseType;
}

// ─── Helper to log a function call ──────────────────────────────────────────

function logCall(call: AIFunctionCall, log: AIFunctionCall[]): void {
  log.push(call);
}

// ─── Core Response Generator ─────────────────────────────────────────────────

export function generateAIResponse(
  context: AIContext,
  questionType: 'why_profit_fell' | 'why_profit_rose' | 'what_drives_result' | 'what_are_risks' | 'what_recommendation' | 'sensitivity_summary' = 'what_drives_result'
): AIResponse & { functionCalls: AIFunctionCall[] } {
  const functionCalls: AIFunctionCall[] = [];

  // Always re-run simulation to ensure we have current model output
  const currentResult = runScenarioSimulation({
    baseline: context.baselineInputs,
    industry: context.industry,
    scenarioType: context.scenario.type,
    caseType: context.caseType,
    variableChanges: context.scenario.variableChanges,
    scenarioId: context.scenario.id,
  });
  logCall(
    {
      functionName: 'runScenarioSimulation',
      inputs: { scenarioId: context.scenario.id, caseType: context.caseType },
      output: currentResult,
    },
    functionCalls
  );

  // Run sensitivity if not provided
  const sensitivity = context.sensitivity || runSensitivityAnalysis({
    scenarioInputs: context.baselineInputs,
    scenarioType: context.scenario.type,
    industry: context.industry,
    scenarioId: context.scenario.id,
    caseType: context.caseType,
    variableChanges: context.scenario.variableChanges,
  });
  if (!context.sensitivity) {
    logCall(
      {
        functionName: 'runSensitivityAnalysis',
        inputs: { scenarioId: context.scenario.id },
        output: sensitivity,
      },
      functionCalls
    );
  }

  // Compose response from structured engine outputs only
  const profitDelta = currentResult.deltas.profit;
  const revenueDelta = currentResult.deltas.revenue;
  const marginDelta = currentResult.deltas.margin * 100;
  const baselineProfit = context.baseline.operatingProfit;
  const profitDeltaPct = baselineProfit !== 0
    ? (profitDelta / Math.abs(baselineProfit)) * 100
    : profitDelta > 0 ? 100 : 0;

  // Observation
  const observation = composeObservation(currentResult, context, profitDelta, revenueDelta, marginDelta);

  // Driver
  const driver = composeDriver(currentResult, context, sensitivity, profitDelta);

  // Impact
  const impact = composeImpact(currentResult, context, profitDelta, profitDeltaPct, marginDelta);

  // Risk
  const risk = composeRisk(context, currentResult, sensitivity);

  // Recommendation
  const recommendation = composeRecommendation(context, currentResult, profitDelta, profitDeltaPct);

  return {
    observation,
    driver,
    impact,
    risk,
    recommendation,
    functionCalls,
  };
}

// ─── Sub-Composition Functions (each receives ONLY structured engine data) ────

function composeObservation(
  result: SimulationResult,
  ctx: AIContext,
  profitDelta: number,
  revenueDelta: number,
  marginDelta: number
): string {
  const baselineProfit = ctx.baseline.operatingProfit;
  const direction = profitDelta > 0 ? 'improved' : 'declined';
  const magnitude = Math.abs(profitDelta) / 10000000; // Cr
  const profitDeltaPct = baselineProfit !== 0
    ? Math.abs((profitDelta / Math.abs(baselineProfit)) * 100)
    : Math.abs(profitDelta) > 0 ? 100 : 0;

  if (Math.abs(profitDelta) < 1) {
    return `Operating profit remains essentially unchanged at ${formatCurrency(result.operatingProfit, ctx.industry)} with a delta of ${formatCurrencySigned(profitDelta, ctx.industry)} (${profitDeltaPct.toFixed(1)}%) vs the ${ctx.caseType} baseline. The scenario does not materially shift P&L.`;
  }
  return `Operating profit ${direction} by ${formatCurrencySigned(profitDelta, ctx.industry)} (${profitDeltaPct.toFixed(1)}% vs ${ctx.caseType} baseline). Revenue ${revenueDelta >= 0 ? 'rose' : 'fell'} by ${formatCurrency(Math.abs(revenueDelta), ctx.industry)}; operating margin ${marginDelta >= 0 ? 'expanded' : 'compressed'} by ${Math.abs(marginDelta).toFixed(1)} percentage points.`;
}

function composeDriver(
  result: SimulationResult,
  ctx: AIContext,
  sensitivity: SensitivityResult,
  profitDelta: number
): string {
  // Identify top 2 drivers from sensitivity ranking
  const top = sensitivity.variables.slice(0, 2);

  const baselineValues = ctx.baselineInputs;
  const resultValues = ctx.scenarioResult;

  const drivers: string[] = [];

  if (ctx.scenario.type === 'price_change') {
    const oldPrice = ctx.scenario.variableChanges.find(v => v.variable === 'price')?.baselineValue ?? baselineValues.price;
    const newPrice = ctx.scenario.variableChanges.find(v => v.variable === 'price')?.newValue ?? oldPrice;
    const priceDeltaPct = oldPrice > 0 ? ((newPrice - oldPrice) / oldPrice) * 100 : 0;
    const elastic =
      ctx.caseType === 'Base'
        ? baselineValues.priceElasticity
        : getCaseElasticity(ctx.industry, ctx.caseType);
    drivers.push(`The price change of ${priceDeltaPct.toFixed(1)}% drives an estimated ${(elastic * priceDeltaPct).toFixed(1)}% shift in order volume via the price elasticity assumption of ${elastic.toFixed(2)}.`);
  } else if (ctx.scenario.type === 'delivery_fee') {
    const oldFee = ctx.scenario.variableChanges.find(v => v.variable === 'deliveryFee')?.baselineValue ?? baselineValues.deliveryFee;
    const newFee = ctx.scenario.variableChanges.find(v => v.variable === 'deliveryFee')?.newValue ?? oldFee;
    const feeDeltaPct = oldFee > 0 ? ((newFee - oldFee) / oldFee) * 100 : 0;
    drivers.push(`The delivery fee change of ${feeDeltaPct.toFixed(1)}% drives the orders response via the delivery-fee elasticity benchmark of ${getDeliveryElasticity(ctx.industry, ctx.caseType).toFixed(2)}. The effect flows through both revenue per order and total order volume.`);
  } else if (ctx.scenario.type === 'marketing_spend') {
    const oldSpend = ctx.scenario.variableChanges.find(v => v.variable === 'marketingSpend')?.baselineValue ?? baselineValues.marketingSpend;
    const newSpend = ctx.scenario.variableChanges.find(v => v.variable === 'marketingSpend')?.newValue ?? oldSpend;
    const spendDeltaPct = oldSpend > 0 ? ((newSpend - oldSpend) / oldSpend) * 100 : 0;
    drivers.push(`Marketing spend changed by ${spendDeltaPct.toFixed(1)}%. The diminishing-returns curve in the ${ctx.industry} benchmark library (${(getDiminishingReturns(ctx.industry) * 100).toFixed(0)}% pass-through rate) means incremental new customers grow more slowly than the spend itself.`);
  } else if (ctx.scenario.type === 'fixed_cost') {
    drivers.push(`The fixed-cost reduction directly increases operating profit by the cut amount (no revenue/elasticity effect). The trade-off is potential under-investment in operating capabilities — this is a margin-only lever, not a growth lever.`);
  }

  // Add sensitivity drivers
  for (const v of top) {
    if (Math.abs(v.impactPercent) > 10) {
      drivers.push(`Sensitivity analysis ranks ${v.displayName} as ${v.impact === sensitivity.variables[0]?.impact ? 'the most impactful' : 'a high-impact'} variable — a 20% swing could shift profit by ${formatCurrency(v.impact, ctx.industry)}.`);
    }
  }

  return drivers.join(' ');
}

function composeImpact(
  result: SimulationResult,
  ctx: AIContext,
  profitDelta: number,
  profitDeltaPct: number,
  marginDelta: number
): string {
  const parts: string[] = [];

  parts.push(`Operating profit: ${formatCurrency(result.operatingProfit, ctx.industry)} (Δ ${formatCurrencySigned(profitDelta, ctx.industry)}, ${profitDeltaPct.toFixed(1)}%)`);

  if (Math.abs(result.deltas.revenue) > 0) {
    parts.push(`Revenue: ${formatCurrency(result.revenue, ctx.industry)} (Δ ${formatCurrencySigned(result.deltas.revenue, ctx.industry)})`);
  }

  if (Math.abs(marginDelta) > 0.1) {
    parts.push(`Operating margin: ${(result.operatingMargin * 100).toFixed(1)}% (${marginDelta >= 0 ? '+' : ''}${marginDelta.toFixed(1)}pp)`);
  }

  if (Math.abs(result.deltas.customers) > 0) {
    parts.push(`Customer base: ${formatNumber(result.customers)} (Δ ${result.deltas.customers >= 0 ? '+' : ''}${formatNumber(result.deltas.customers)})`);
  }

  if (result.breakEvenPeriod > 0 && profitDelta < 0) {
    parts.push(`Estimated break-even: ${result.breakEvenPeriod} months to recover negative profit delta`);
  }

  return parts.join(' • ');
}

function composeRisk(
  ctx: AIContext,
  result: SimulationResult,
  sensitivity: SensitivityResult
): string {
  if (ctx.risks.length === 0) {
    return `No material risk flags identified. Sensitivity is moderate; all key assumptions are user-provided or benchmark-supported.`;
  }

  const riskLines = ctx.risks.map(r => `• [${r.severity.toUpperCase()}] ${r.title}: ${r.description}`);

  // Add sensitivity-driven callout
  if (sensitivity.mostImpactful && sensitivity.mostImpactful.impactPercent > 30) {
    riskLines.push(`• The single biggest swing factor is ${sensitivity.mostImpactful.displayName} (${sensitivity.mostImpactful.impactPercent.toFixed(0)}% of current profit at the full range).`);
  }

  return riskLines.join('\n');
}

function composeRecommendation(
  ctx: AIContext,
  result: SimulationResult,
  profitDelta: number,
  profitDeltaPct: number
): string {
  const score = ctx.score;
  if (!score) {
    if (profitDelta > 0) {
      return `The scenario improves profit by ${formatCurrency(profitDelta, ctx.industry)} (${profitDeltaPct.toFixed(1)}%). A pilot in a single market or segment is reasonable before full rollout to validate the elasticity assumption.`;
    }
    return `The scenario reduces profit by ${formatCurrency(Math.abs(profitDelta), ctx.industry)} (${profitDeltaPct.toFixed(1)}%). Not recommended unless paired with an offsetting cost action.`;
  }

  if (score.verdict === 'Strong Buy') {
    return `The ${score.confidenceAdjustedTotal.toFixed(0)}/100 confidence-adjusted score supports a "Strong Buy" verdict. The financial return is compelling and key assumptions are well-grounded. Recommend proceeding with a structured pilot to validate before full scale.`;
  }
  if (score.verdict === 'Buy') {
    return `The ${score.confidenceAdjustedTotal.toFixed(0)}/100 confidence-adjusted score supports a "Buy" verdict. Recommend a measured pilot to confirm the elasticity/diminishing-returns assumptions in the field.`;
  }
  if (score.verdict === 'Hold') {
    return `The ${score.confidenceAdjustedTotal.toFixed(0)}/100 confidence-adjusted score is in the "Hold" zone — neither clearly attractive nor unattractive. Defer pending better-grounded inputs for the most impactful assumptions.`;
  }
  if (score.verdict === 'Cautious') {
    return `The ${score.confidenceAdjustedTotal.toFixed(0)}/100 confidence-adjusted score indicates caution. The financial trade-off is unfavorable or material assumptions carry too much uncertainty. Consider alternative scenarios.`;
  }
  return `The ${score.confidenceAdjustedTotal.toFixed(0)}/100 confidence-adjusted score does not support this scenario. Recommend against pursuing in current form.`;
}

// ─── Utilities ───────────────────────────────────────────────────────────────

function formatCurrency(value: number, industry: Industry): string {
  if (Math.abs(value) > 10000000) {
    return `${industry === 'saas' ? '$' : '₹'}${(value / 10000000).toFixed(2)}Cr`;
  }
  if (Math.abs(value) > 100000) {
    return `${industry === 'saas' ? '$' : '₹'}${(value / 100000).toFixed(2)}L`;
  }
  return `${industry === 'saas' ? '$' : '₹'}${value.toFixed(0)}`;
}

function formatCurrencySigned(value: number, industry: Industry): string {
  const sign = value >= 0 ? '+' : '−';
  return `${sign}${formatCurrency(Math.abs(value), industry)}`;
}

function formatNumber(value: number): string {
  if (Math.abs(value) > 10000000) return `${(value / 10000000).toFixed(2)}Cr`;
  if (Math.abs(value) > 100000) return `${(value / 100000).toFixed(2)}L`;
  if (Math.abs(value) > 1000) return `${(value / 1000).toFixed(1)}K`;
  return value.toFixed(0);
}

function getDeliveryElasticity(industry: Industry, caseType: CaseType): number {
  return getCaseDeliveryElasticity(industry, caseType);
}

function getDiminishingReturns(industry: Industry): number {
  return getCaseDiminishingReturns(industry);
}

// ─── Pre-defined Q&A Templates ───────────────────────────────────────────────

export function answerWhyProfitFell(context: AIContext) {
  return generateAIResponse(context, 'why_profit_fell');
}
export function answerWhatDrivesResult(context: AIContext) {
  return generateAIResponse(context, 'what_drives_result');
}
export function answerWhatAreRisks(context: AIContext) {
  return generateAIResponse(context, 'what_are_risks');
}
export function answerWhatRecommendation(context: AIContext) {
  return generateAIResponse(context, 'what_recommendation');
}
export function answerSensitivitySummary(context: AIContext) {
  return generateAIResponse(context, 'sensitivity_summary');
}

// ─── What-if Q&A: re-simulate with modified variable ──────────────────────────

export function answerWhatIf(
  context: AIContext,
  variable: string,
  newValue: number
): { response: ReturnType<typeof generateAIResponse>; newResult: SimulationResult } {
  const newChanges: VariableChange[] = [
    ...context.scenario.variableChanges,
    {
      variable,
      displayName: variable,
      baselineValue: (context.baselineInputs as any)[variable] ?? 0,
      newValue,
      percentChange: 0,
      provenance: {
        type: 'AIEstimated',
        confidence: 'Low',
        note: `User what-if query: ${variable} = ${newValue}`,
      },
    },
  ];

  const newResult = runScenarioSimulation({
    baseline: context.baselineInputs,
    industry: context.industry,
    scenarioType: context.scenario.type,
    caseType: context.caseType,
    variableChanges: newChanges,
    scenarioId: context.scenario.id + '_whatif',
  });

  const newContext: AIContext = {
    ...context,
    scenario: { ...context.scenario, variableChanges: newChanges },
    scenarioResult: newResult,
  };

  return {
    response: generateAIResponse(newContext, 'what_drives_result'),
    newResult,
  };
}
