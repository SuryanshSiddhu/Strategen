// ─── Recommendation Scoring Engine ──────────────────────────────────────────────
// Section 18. Confidence-adjusted 3-dimension scoring (Financial Return, Growth, Risk).
// Score = 0-100 per dimension, weighted, with confidence penalty applied.

import {
  SimulationResult,
  RecommendationScore,
  DimensionScore,
  Confidence,
  Scenario,
} from '../types';

function dimensionScore(value: number, max: number): DimensionScore {
  return {
    value,
    maxValue: max,
    percentage: max > 0 ? Math.min(100, (value / max) * 100) : 0,
    label: '',
  };
}

export function computeRecommendationScore(
  scenario: Scenario,
  result: SimulationResult,
  baseline: SimulationResult,
  allResults: Record<string, SimulationResult>
): RecommendationScore {
  // ─── Financial Return (0–100) ──────────────────────────────────────────────
  // Score = profit delta vs baseline, scaled to best scenario
  const profitDelta = result.operatingProfit - baseline.operatingProfit;
  const profitDeltaPercent = baseline.operatingProfit !== 0
    ? (profitDelta / Math.abs(baseline.operatingProfit)) * 100
    : profitDelta > 0 ? 100 : 0;

  // Also consider margin improvement
  const marginDelta = (result.operatingMargin - baseline.operatingMargin) * 100;

  // Score: base on delta profit %, weight margin improvement
  const financialBase = Math.max(-100, Math.min(100, profitDeltaPercent + marginDelta * 0.5));
  const financialScore = dimensionScore(financialBase, 100);

  // ─── Growth Potential (0–100) ──────────────────────────────────────────────
  // Based on: revenue growth delta, customer growth delta
  const revenueGrowth = baseline.revenue > 0
    ? ((result.revenue - baseline.revenue) / baseline.revenue) * 100
    : 0;
  const customerGrowth = baseline.customers > 0
    ? ((result.customers - baseline.customers) / baseline.customers) * 100
    : 0;

  // Normalize: benchmark is 10% revenue growth = 80 score
  const growthScore = dimensionScore(Math.max(0, revenueGrowth * 8 + customerGrowth * 5), 100);

  // ─── Risk Score (0–100) — lower risk = higher score ──────────────────────────
  // Factors: margin compression, profitability risk, scale of change
  const marginCompression = baseline.operatingMargin > 0
    ? ((baseline.operatingMargin - result.operatingMargin) / baseline.operatingMargin) * 100
    : result.operatingMargin < 0 ? 80 : 0;
  const profitabilityRisk = result.operatingProfit < 0 ? 60 : 0;
  const scaleOfChange = Math.min(50, Math.abs(profitDeltaPercent) * 0.5);
  const rawRisk = Math.min(100, marginCompression + profitabilityRisk + scaleOfChange);
  // Invert: low raw risk → high score
  const riskScore = dimensionScore(Math.max(0, 100 - rawRisk), 100);

  // ─── Total (weighted average) ───────────────────────────────────────────────
  const weights = { financialReturn: 0.4, growthPotential: 0.3, risk: 0.3 };
  const total =
    financialScore.percentage * weights.financialReturn +
    growthScore.percentage * weights.growthPotential +
    riskScore.percentage * weights.risk;

  // ─── Confidence Adjustment ───────────────────────────────────────────────────
  // Collect all confidence levels from the result's tagged values
  const confidences = Object.values(result.taggedValues).map(tv => tv.provenance.confidence);
  const lowCount = confidences.filter(c => c === 'Low').length;
  const mediumCount = confidences.filter(c => c === 'Medium').length;
  const totalCount = confidences.length || 1;
  const confidencePenalty = (lowCount * 10 + mediumCount * 3) / totalCount;
  const confidenceAdjustedTotal = Math.max(0, total - confidencePenalty);

  // ─── Verdict ────────────────────────────────────────────────────────────────
  let verdict: RecommendationScore['verdict'];
  if (confidenceAdjustedTotal >= 75) verdict = 'Strong Buy';
  else if (confidenceAdjustedTotal >= 60) verdict = 'Buy';
  else if (confidenceAdjustedTotal >= 45) verdict = 'Hold';
  else if (confidenceAdjustedTotal >= 30) verdict = 'Cautious';
  else verdict = 'Avoid';

  return {
    scenarioId: scenario.id,
    financialReturn: { ...financialScore, label: 'Financial Return' },
    growthPotential: { ...growthScore, label: 'Growth Potential' },
    riskScore: { ...riskScore, label: 'Risk' },
    total,
    confidencePenalty,
    confidenceAdjustedTotal,
    confidenceAdjusted: confidencePenalty > 0,
    verdict,
  };
}
