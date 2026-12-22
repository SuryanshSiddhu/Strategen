// ─── Risk Generator ─────────────────────────────────────────────────────────────
// Section 19 risk layer. Auto-populates 2–4 risks from Low-confidence assumptions
// and highest-impact sensitivity variables.

import {
  Risk,
  SimulationResult,
  SensitivityResult,
  RecommendationScore,
  Confidence,
  Currency,
  Industry,
} from '../types';
import { nanoid } from 'nanoid';
import { formatMoney } from '../utils/format';

export function generateRisks(
  scenarioId: string,
  result: SimulationResult,
  sensitivity: SensitivityResult,
  score: RecommendationScore,
  opts?: { currency?: Currency; industry?: Industry }
): Risk[] {
  const risks: Risk[] = [];
  const industry: Industry = opts?.industry ?? 'food_delivery';
  const currency: Currency | undefined = opts?.currency ?? result.currency;

  // ─── Risk 1: Low-confidence assumptions ───────────────────────────────────
  const lowConfidenceAssumptions = Object.entries(result.taggedValues)
    .filter(([, tv]) => tv.provenance.confidence === 'Low')
    .map(([key, tv]) => ({ key, tv }));

  if (lowConfidenceAssumptions.length > 0) {
    const top = lowConfidenceAssumptions[0];
    risks.push({
      id: nanoid(8),
      title: `${top.tv.provenance.type} assumption on ${formatVariableName(top.key)}`,
      description: `This scenario relies on an assumption with Low confidence: ${top.tv.provenance.note || 'AI-estimated value'}. If this assumption is wrong, the financial impact could be significantly different.`,
      severity: 'medium',
      trigger: `Actual ${formatVariableName(top.key)} differs by >20% from assumed`,
      relatedAssumption: top.key,
      confidence: 'Low' as Confidence,
    });
  }

  // ─── Risk 2: High-impact assumption ──────────────────────────────────────
  if (sensitivity.mostImpactful) {
    const mv = sensitivity.mostImpactful;
    risks.push({
      id: nanoid(8),
      title: `${mv.displayName} is the most sensitive variable`,
      description: `The sensitivity analysis shows ${mv.displayName} has the largest potential impact on profit (${formatMoney(mv.impact, industry, true, currency)} range). A 20% swing in this variable would materially change the outcome.`,
      severity: 'high',
      trigger: `${mv.displayName} moves to ${formatRange(mv.low, mv.high, industry, currency)} from current ${mv.currentValue.toFixed(2)}`,
      relatedAssumption: mv.name,
      confidence: 'Medium' as Confidence,
    });
  }

  // ─── Risk 3: Profitability risk ────────────────────────────────────────────
  if (result.operatingProfit < 0) {
    risks.push({
      id: nanoid(8),
      title: 'Scenario creates operating loss',
      description: `This scenario results in an operating loss of ${formatMoney(Math.abs(result.operatingProfit), industry, true, currency)}. The scenario should not be pursued without a clear path to profitability.`,
      severity: 'high',
      trigger: 'Operating profit remains negative',
      relatedAssumption: 'operatingProfit',
      confidence: 'High' as Confidence,
    });
  } else if (result.operatingMargin < 0.05) {
    risks.push({
      id: nanoid(8),
      title: 'Very thin operating margin',
      description: `The operating margin of ${(result.operatingMargin * 100).toFixed(1)}% is below 5%, leaving little room for unexpected cost increases or demand shocks.`,
      severity: 'medium',
      trigger: 'Operating margin falls below 5%',
      relatedAssumption: 'operatingMargin',
      confidence: 'High' as Confidence,
    });
  }

  // ─── Risk 4: Churn risk ───────────────────────────────────────────────────
  const churnTV = result.taggedValues['churnRate'];
  if (churnTV && churnTV.value > 0.08) {
    risks.push({
      id: nanoid(8),
      title: 'Elevated churn rate',
      description: `The churn rate of ${(churnTV.value * 100).toFixed(1)}% per month implies the customer base has a short half-life. If this is driven by pricing changes, consider the LTV/CAC tradeoff carefully.`,
      severity: churnTV.value > 0.12 ? 'high' : 'medium',
      trigger: `Monthly churn exceeds ${(churnTV.value * 100).toFixed(1)}%`,
      relatedAssumption: 'churnRate',
      confidence: churnTV.provenance.confidence,
    });
  }

  // ─── Risk 5: Confidence-adjusted score penalty ─────────────────────────────
  if (score.confidencePenalty > 5) {
    risks.push({
      id: nanoid(8),
      title: 'Low-confidence inputs affect reliability',
      description: `The scenario's recommendation score was reduced by ${score.confidencePenalty.toFixed(0)} points due to ${score.confidenceAdjusted ? 'Low-confidence' : 'Medium-confidence'} assumptions. Seek more measured data to improve reliability.`,
      severity: 'low',
      trigger: 'Any Low-confidence assumption changes materially',
      relatedAssumption: 'multiple',
      confidence: 'Medium' as Confidence,
    });
  }

  return risks.slice(0, 4); // max 4 risks as per spec
}

function formatVariableName(key: string): string {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, s => s.toUpperCase())
    .trim();
}

function formatRange(low: number, high: number, industry: Industry, currency?: Currency): string {
  if (high > 1000) return `${formatMoney(low, industry, true, currency)}–${formatMoney(high, industry, true, currency)}`;
  if (high > 1) return `${low.toFixed(2)}–${high.toFixed(2)}`;
  return `${(low * 100).toFixed(0)}%–${(high * 100).toFixed(0)}%`;
}
