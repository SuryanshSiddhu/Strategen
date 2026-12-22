// ─── Sensitivity Analysis Engine ─────────────────────────────────────────────────
// Section 15. Single- and multi-variable sensitivity via deterministic re-simulation.

import {
  SimulationResult,
  SensitivityResult,
  SensitivityVariable,
  BusinessInputs,
  Industry,
  CaseType,
  ScenarioType,
  VariableChange,
} from '../types';
import { runScenarioSimulation, MarketContextInput } from './baseline';

export interface SensitivityInputs {
  scenarioInputs: BusinessInputs;
  scenarioType: ScenarioType;
  industry: Industry;
  scenarioId: string;
  caseType: CaseType;
  variableChanges: VariableChange[];
  marketContext?: MarketContextInput;
}

// ─── Variables to test ────────────────────────────────────────────────────────

const SENSITIVITY_VARIABLES: Array<{
  variable: string;
  displayName: string;
  lowMult: number;
  highMult: number;
}> = [
  { variable: 'priceElasticity', displayName: 'Price Elasticity', lowMult: 1.0, highMult: 1.0 }, // varied by case
  { variable: 'churnRate', displayName: 'Churn Rate', lowMult: 0.5, highMult: 1.5 },
  { variable: 'costPerDelivery', displayName: 'Cost per Delivery', lowMult: 0.8, highMult: 1.2 },
  { variable: 'averageOrderValue', displayName: 'Average Order Value', lowMult: 0.9, highMult: 1.1 },
  { variable: 'marketingSpend', displayName: 'Marketing Spend', lowMult: 0.8, highMult: 1.2 },
  { variable: 'fixedOperatingCost', displayName: 'Fixed Cost', lowMult: 0.9, highMult: 1.1 },
  { variable: 'newCustomers', displayName: 'New Customers', lowMult: 0.8, highMult: 1.2 },
  { variable: 'cac', displayName: 'Customer Acquisition Cost', lowMult: 0.8, highMult: 1.2 },
];

export function runSensitivityAnalysis(inputs: SensitivityInputs): SensitivityResult {
  const baselineInputs = inputs.scenarioInputs;
  const baselineResult = runScenarioSimulation({
    baseline: baselineInputs,
    industry: inputs.industry,
    scenarioType: inputs.scenarioType,
    caseType: inputs.caseType,
    variableChanges: inputs.variableChanges,
    scenarioId: inputs.scenarioId,
    marketContext: inputs.marketContext,
  });

  const baselineProfit = baselineResult.operatingProfit;
  const sensitivityVariables: SensitivityVariable[] = [];

  for (const spec of SENSITIVITY_VARIABLES) {
    const baseValue = (baselineInputs as any)[spec.variable] as number;
    if (typeof baseValue !== 'number' || baseValue === 0) continue;

    const lowValue = baseValue * spec.lowMult;
    const highValue = baseValue * spec.highMult;

    // Run simulation with low value
    const lowInputs = JSON.parse(JSON.stringify(baselineInputs));
    (lowInputs as any)[spec.variable] = lowValue;
    const lowResult = runScenarioSimulation({
      baseline: lowInputs,
      industry: inputs.industry,
      scenarioType: inputs.scenarioType,
      caseType: inputs.caseType,
      variableChanges: [],
      scenarioId: inputs.scenarioId + '_sens_low',
      marketContext: inputs.marketContext,
    });

    // Run simulation with high value
    const highInputs = JSON.parse(JSON.stringify(baselineInputs));
    (highInputs as any)[spec.variable] = highValue;
    const highResult = runScenarioSimulation({
      baseline: highInputs,
      industry: inputs.industry,
      scenarioType: inputs.scenarioType,
      caseType: inputs.caseType,
      variableChanges: [],
      scenarioId: inputs.scenarioId + '_sens_high',
      marketContext: inputs.marketContext,
    });

    // Impact = range of profit outcomes (high profit - low profit)
    // Positive impact = variable range increases profit
    const impact = Math.abs(highResult.operatingProfit - lowResult.operatingProfit);
    const impactPercent = baselineProfit !== 0
      ? (impact / Math.abs(baselineProfit)) * 100
      : 0;

    sensitivityVariables.push({
      name: spec.variable,
      displayName: spec.displayName,
      low: lowValue,
      mid: baseValue,
      high: highValue,
      currentValue: baseValue,
      impact,
      impactPercent,
    });
  }

  // Sort by impact descending
  sensitivityVariables.sort((a, b) => b.impact - a.impact);

  const mostImpactful = sensitivityVariables[0] || sensitivityVariables[sensitivityVariables.length - 1];

  return {
    scenarioId: inputs.scenarioId,
    variables: sensitivityVariables,
    mostImpactful,
  };
}
