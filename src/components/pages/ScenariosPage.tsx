import { useState } from 'react';
import { useStore, useAutoNav } from '../../state/Store';
import { nanoid } from 'nanoid';
import { Scenario, ScenarioType, CaseType, VariableChange, CURRENCY_SYMBOLS } from '../../types';
import { runScenarioSimulation } from '../../engine/baseline';
import { runSensitivityAnalysis } from '../../engine/sensitivity';
import { computeRecommendationScore } from '../../engine/scoring';
import { generateRisks } from '../../engine/risks';
import ProvenanceBadge from '../../components/ProvenanceBadge';
import { formatMoneySigned as formatCurrencySigned, getVerdictClasses } from '../../utils/format';
import { GitBranch, Plus, Trash2, ArrowRight, ChevronDown } from 'lucide-react';

const SCENARIO_TYPES: Array<{
  type: ScenarioType;
  label: string;
  description: string;
  variable: string;
  displayName: string;
  unit: string;
  defaultChange: number;
  changeType: 'percent' | 'absolute';
}> = [
  {
    type: 'price_change',
    label: 'Change Price',
    description: 'Adjust product/service pricing and estimate demand response via price elasticity.',
    variable: 'price',
    displayName: 'Price',
    unit: '₹',
    defaultChange: 10,
    changeType: 'percent',
  },
  {
    type: 'delivery_fee',
    label: 'Change Delivery Fee',
    description: 'Adjust delivery fee to estimate volume impact and margin trade-off.',
    variable: 'deliveryFee',
    displayName: 'Delivery Fee',
    unit: '₹',
    defaultChange: 15,
    changeType: 'percent',
  },
  {
    type: 'marketing_spend',
    label: 'Change Marketing Spend',
    description: 'Adjust marketing budget and estimate customer acquisition with diminishing returns.',
    variable: 'marketingSpend',
    displayName: 'Marketing Spend',
    unit: '₹',
    defaultChange: 20,
    changeType: 'percent',
  },
  {
    type: 'fixed_cost',
    label: 'Reduce Fixed Cost',
    description: 'Cut fixed cost base (operations, headcount, infrastructure) and estimate margin impact.',
    variable: 'fixedOperatingCost',
    displayName: 'Fixed Operating Cost',
    unit: '₹',
    defaultChange: 10,
    changeType: 'percent',
  },
];

export default function ScenariosPage() {
  const { state, dispatch } = useStore();
  const nav = useAutoNav();
  const [selectedType, setSelectedType] = useState<ScenarioType>('price_change');
  const [scenarioName, setScenarioName] = useState('');
  const [changePercent, setChangePercent] = useState<number>(10);
  const [caseType, setCaseType] = useState<CaseType>('Base');
  const [showCreate, setShowCreate] = useState(false);

  if (!state.company || !state.inputs || !state.baseline) {
    return <div className="text-surface-500">Please complete setup and baseline first.</div>;
  }

  const createScenario = () => {
    if (!state.company || !state.inputs) return;
    const spec = SCENARIO_TYPES.find(s => s.type === selectedType)!;
    const currentValue = (state.inputs as any)[spec.variable] as number;
    const newValue = spec.changeType === 'percent'
      ? currentValue * (1 + changePercent / 100)
      : currentValue + changePercent;
    const pctChange = currentValue > 0 ? (newValue - currentValue) / currentValue : 0;

    const change: VariableChange = {
      variable: spec.variable,
      displayName: spec.displayName,
      baselineValue: currentValue,
      newValue,
      percentChange: pctChange,
      provenance: { type: 'UserAssumption', confidence: 'Medium', note: `User-created scenario: ${scenarioName || spec.label}` },
    };

    const currencySymbol = CURRENCY_SYMBOLS[state.company.currency];
    const marketContext = {
      countryCode: state.company.countryCode,
      country: state.company.country,
      region: state.company.region,
      currency: state.company.currency,
    };

    const scenario: Scenario = {
      id: nanoid(8),
      name: scenarioName || `${spec.label} ${changePercent >= 0 ? '+' : ''}${changePercent}%`,
      description: `${spec.displayName} changed by ${changePercent >= 0 ? '+' : ''}${changePercent}% from ${currencySymbol}${currentValue.toLocaleString()} to ${currencySymbol}${newValue.toLocaleString()}`,
      type: selectedType,
      variableChanges: [change],
      caseType,
      createdAt: new Date().toISOString(),
    };

    // Run simulation with regional benchmark context
    const result = runScenarioSimulation({
      baseline: state.inputs,
      industry: state.company.industry,
      scenarioType: selectedType,
      caseType,
      variableChanges: [change],
      scenarioId: scenario.id,
      marketContext,
    });

    // Run sensitivity
    const sensitivity = runSensitivityAnalysis({
      scenarioInputs: state.inputs,
      scenarioType: selectedType,
      industry: state.company.industry,
      scenarioId: scenario.id,
      caseType,
      variableChanges: [change],
      marketContext,
    });

    // Score
    const score = computeRecommendationScore(scenario, result, state.baseline!, state.results);

    // Risks
    const risks = generateRisks(scenario.id, result, sensitivity, score, {
      currency: state.company.currency,
      industry: state.company.industry,
    });

    dispatch({ type: 'ADD_SCENARIO', payload: scenario });
    dispatch({ type: 'SET_RESULT', payload: { scenarioId: scenario.id, result } });
    dispatch({ type: 'SET_SENSITIVITY', payload: { scenarioId: scenario.id, result: sensitivity } });
    dispatch({ type: 'SET_SCORE', payload: { scenarioId: scenario.id, score } });
    dispatch({ type: 'SET_RISKS', payload: { scenarioId: scenario.id, risks } });
    dispatch({ type: 'SELECT_SCENARIO', payload: scenario.id });

    setShowCreate(false);
    setScenarioName('');
    nav('compare');
  };

  const deleteScenario = (id: string) => {
    dispatch({ type: 'DELETE_SCENARIO', payload: id });
  };

  return (
    <div className="space-y-4">
      {/* Create new scenario */}
      <div className="card">
        <div className="card-header flex items-center justify-between">
          <div className="flex items-center gap-2">
            <GitBranch size={16} className="text-blue-600" />
            <span>Scenarios</span>
          </div>
          <button onClick={() => setShowCreate(!showCreate)} className="btn-primary text-sm">
            <Plus size={14} />
            New Scenario
          </button>
        </div>

        {showCreate && (
          <div className="card-body border-t border-surface-100 space-y-4">
            <div>
              <div className="section-title mb-3">Choose Scenario Type</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {SCENARIO_TYPES.map(spec => (
                  <button
                    key={spec.type}
                    onClick={() => setSelectedType(spec.type)}
                    className={`text-left p-4 rounded-xl border-2 transition-all ${
                      selectedType === spec.type
                        ? 'border-blue-500 bg-blue-50 ring-2 ring-blue-200'
                        : 'border-surface-200 hover:border-surface-300'
                    }`}
                  >
                    <div className="font-semibold text-surface-900 mb-1">{spec.label}</div>
                    <p className="text-xs text-surface-600">{spec.description}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="label">Scenario Name (optional)</label>
                <input
                  type="text"
                  className="input-field"
                  placeholder="e.g., Aggressive price cut"
                  value={scenarioName}
                  onChange={e => setScenarioName(e.target.value)}
                />
              </div>
              <div>
                <label className="label">Change % ({CURRENCY_SYMBOLS[state.company.currency]})</label>
                <input
                  type="number"
                  className="input-field"
                  value={changePercent}
                  onChange={e => setChangePercent(parseFloat(e.target.value) || 0)}
                  step={1}
                />
                <div className="text-[10px] text-surface-500 mt-1">
                  Current: {CURRENCY_SYMBOLS[state.company.currency]}{((state.inputs as any)[SCENARIO_TYPES.find(s => s.type === selectedType)!.variable] as number).toLocaleString()}
                  → New: {CURRENCY_SYMBOLS[state.company.currency]}{((state.inputs as any)[SCENARIO_TYPES.find(s => s.type === selectedType)!.variable] as number * (1 + changePercent / 100)).toLocaleString()}
                </div>
              </div>
              <div>
                <label className="label">Case Type</label>
                <select className="input-field" value={caseType} onChange={e => setCaseType(e.target.value as CaseType)}>
                  <option value="Conservative">Conservative (worst-case elasticity)</option>
                  <option value="Base">Base (mid-range elasticity)</option>
                  <option value="Optimistic">Optimistic (best-case elasticity)</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="btn-ghost">Cancel</button>
              <button onClick={createScenario} className="btn-primary">
                <GitBranch size={14} />
                Run Scenario
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Existing scenarios */}
      {state.scenarios.length > 0 && (
        <div className="card">
          <div className="card-header">
            Your Scenarios ({state.scenarios.length})
          </div>
          <div className="divide-y divide-surface-100">
            {state.scenarios.map(scenario => {
              const result = state.results[scenario.id];
              const score = state.scores[scenario.id];
              const delta = result?.deltas;
              return (
                <div key={scenario.id} className="px-5 py-4 flex items-center justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <div className="font-semibold text-surface-900">{scenario.name}</div>
                      <span className="badge bg-surface-100 text-surface-600">{scenario.type.replace('_', ' ')}</span>
                      <span className="badge bg-surface-100 text-surface-600">{scenario.caseType}</span>
                      {score && (
                        <span className={`badge text-[10px] ${getVerdictClasses(score.verdict)}`}>
                          {score.verdict}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-surface-500 mt-0.5">
                      {scenario.description}
                    </div>
                    {delta && (
                      <div className="text-xs mt-1 flex items-center gap-3">
                        <span className={delta.profit >= 0 ? 'text-emerald-600 font-medium' : 'text-red-600 font-medium'}>
                          Profit: {formatCurrencySigned(delta.profit, state.company!.industry, state.company!.currency)}
                        </span>
                        <span className={delta.revenue >= 0 ? 'text-emerald-600' : 'text-red-600'}>
                          Revenue: {formatCurrencySigned(delta.revenue, state.company!.industry, state.company!.currency)}
                        </span>
                        <span className={delta.orders >= 0 ? 'text-emerald-600' : 'text-red-600'}>
                          Orders: {delta.orders >= 0 ? '+' : ''}{delta.orders.toFixed(0)}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 ml-4">
                    <button
                      onClick={() => { dispatch({ type: 'SELECT_SCENARIO', payload: scenario.id }); nav('sensitivity'); }}
                      className="btn-ghost text-xs"
                    >
                      Sensitivity
                    </button>
                    <button
                      onClick={() => { dispatch({ type: 'SELECT_SCENARIO', payload: scenario.id }); nav('ai'); }}
                      className="btn-ghost text-xs"
                    >
                      AI
                    </button>
                    <button
                      onClick={() => { dispatch({ type: 'SELECT_SCENARIO', payload: scenario.id }); nav('compare'); }}
                      className="btn-secondary text-xs"
                    >
                      Compare <ArrowRight size={12} />
                    </button>
                    <button onClick={() => deleteScenario(scenario.id)} className="btn-ghost text-red-500 hover:bg-red-50">
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
