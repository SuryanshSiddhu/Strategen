import { useState } from 'react';
import { useStore, useAutoNav } from '../../state/Store';
import { formatMoney, formatPercent, getVerdictClasses } from '../../utils/format';
import { generateAIResponse, answerWhatIf } from '../../engine/aiExplainer';
import { Scenario, VariableChange } from '../../types';
import { Sparkles, RefreshCw, ChevronDown, ChevronUp, Zap, AlertTriangle, CheckCircle, ArrowRight, Brain } from 'lucide-react';

type QuestionType = 'what_drives_result' | 'why_profit_fell' | 'what_are_risks' | 'what_recommendation' | 'sensitivity_summary' | 'what_if';

const QUESTION_PRESETS: Array<{ type: QuestionType; label: string; icon: React.ComponentType<{ size?: number | string }> }> = [
  { type: 'what_drives_result', label: 'What drives the result?', icon: Zap },
  { type: 'what_are_risks', label: 'What are the key risks?', icon: AlertTriangle },
  { type: 'what_recommendation', label: 'What is the recommendation?', icon: CheckCircle },
  { type: 'sensitivity_summary', label: 'Sensitivity summary', icon: Sparkles },
];

export default function AIPage() {
  const { state, dispatch } = useStore();
  const nav = useAutoNav();
  const [activeTab, setActiveTab] = useState<'overview' | 'qa'>('overview');
  const [whatIfVar, setWhatIfVar] = useState('cac');
  const [whatIfValue, setWhatIfValue] = useState(0);
  const [whatIfResult, setWhatIfResult] = useState<ReturnType<typeof answerWhatIf> | null>(null);
  const [showFunctionLog, setShowFunctionLog] = useState(false);

  if (!state.selectedScenarioId) {
    return (
      <div className="card card-body text-center py-12">
        <div className="text-surface-400 mb-4">Select a scenario to get AI insights</div>
        <button onClick={() => nav('scenarios')} className="btn-primary text-sm">Go to Scenarios</button>
      </div>
    );
  }

  const scenario = state.scenarios.find(s => s.id === state.selectedScenarioId)!;
  const result = state.results[state.selectedScenarioId]!;
  const score = state.scores[state.selectedScenarioId];
  const risks = state.risks[state.selectedScenarioId] || [];
  const sensitivity = state.sensitivityResults[state.selectedScenarioId];

  if (!scenario || !result || !state.company || !state.baseline || !state.inputs) {
    return <div className="text-surface-400">Loading scenario data...</div>;
  }

  const aiContext = {
    scenario,
    baselineInputs: state.inputs,
    industry: state.company.industry,
    baseline: state.baseline,
    scenarioResult: result,
    sensitivity,
    score,
    risks,
    caseType: scenario.caseType,
  };

  const handleQuestion = (type: QuestionType) => {
    if (type === 'what_if') {
      const res = answerWhatIf(aiContext, whatIfVar, whatIfValue);
      setWhatIfResult(res);
    } else {
      // For other question types, the auto-generated report tab is the source of truth
      // (it always shows the response). Clicking a preset highlights the relevant section
      setActiveTab('overview');
    }
  };

  const scoreColor = (v: number) => {
    if (v >= 75) return 'text-emerald-600';
    if (v >= 60) return 'text-blue-600';
    if (v >= 45) return 'text-amber-600';
    return 'text-red-600';
  };

  return (
    <div className="space-y-4">
      <div className="card">
        <div className="card-header flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles size={16} className="text-purple-600" />
            <span>AI Strategy Assistant — {scenario.name}</span>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className={`badge ${getVerdictClasses(score?.verdict || 'Hold')}`}>{score?.verdict || 'N/A'}</span>
            {score && (
              <span className={`font-semibold ${scoreColor(score.confidenceAdjustedTotal)}`}>
                {score.confidenceAdjustedTotal.toFixed(0)}/100
              </span>
            )}
          </div>
        </div>

        <div className="card-body space-y-4">
          {/* Tab nav */}
          <div className="flex border-b border-surface-200">
            <button
              onClick={() => setActiveTab('overview')}
              className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${activeTab === 'overview' ? 'border-blue-600 text-blue-600' : 'border-transparent text-surface-500 hover:text-surface-700'}`}
            >
              Auto-Generated Report
            </button>
            <button
              onClick={() => setActiveTab('qa')}
              className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${activeTab === 'qa' ? 'border-blue-600 text-blue-600' : 'border-transparent text-surface-500 hover:text-surface-700'}`}
            >
              Ask Questions
            </button>
          </div>

          {activeTab === 'overview' ? (
            <div className="space-y-4">
              {/* Score breakdown */}
              {score && (
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { label: 'Financial Return', value: score.financialReturn.percentage },
                    { label: 'Growth Potential', value: score.growthPotential.percentage },
                    { label: 'Risk', value: score.riskScore.percentage },
                  ].map(dim => (
                    <div key={dim.label} className="card p-3 text-center">
                      <div className="text-xs text-surface-500 mb-1">{dim.label}</div>
                      <div className={`text-2xl font-bold ${scoreColor(dim.value)}`}>{dim.value.toFixed(0)}</div>
                      <div className="mt-1 h-1.5 bg-surface-100 rounded-full overflow-hidden">
                        <div className={`h-full rounded-full transition-all ${scoreColor(dim.value).replace('text-', 'bg-')}`} style={{ width: `${dim.value}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Auto-generated report */}
              <div className="space-y-4">
                {(['what_drives_result', 'what_are_risks', 'what_recommendation'] as const).map((type, idx) => {
                  const response = generateAIResponse(aiContext, type);
                  const callLog = response.functionCalls.map(fc => `${fc.functionName}(${JSON.stringify(fc.inputs)})`);
                  return (
                    <div key={type} className={`rounded-xl p-5 ${idx === 0 ? 'bg-blue-50 border border-blue-200' : 'bg-white border border-surface-200'}`}>
                      <div className="flex items-center gap-2 mb-3">
                        <Brain size={16} className={idx === 0 ? 'text-blue-600' : 'text-surface-500'} />
                        <div className="text-sm font-semibold text-surface-800 capitalize">
                          {type.replace('what_', '').replace('_', ' ')}
                        </div>
                      </div>
                      <div className="text-sm text-surface-700 leading-relaxed whitespace-pre-line">
                        {response.observation || response.impact}
                      </div>
                      {type === 'what_drives_result' && (
                        <div className="mt-3 text-sm text-surface-700 leading-relaxed whitespace-pre-line">
                          {response.driver}
                        </div>
                      )}
                      {type === 'what_are_risks' && (
                        <div className="mt-3 text-sm text-surface-700 whitespace-pre-line">
                          {response.risk}
                        </div>
                      )}
                      {type === 'what_recommendation' && (
                        <div className="mt-3 text-sm text-surface-700 leading-relaxed">
                          {response.recommendation}
                        </div>
                      )}
                      <div className="mt-3 text-[10px] text-surface-400 font-mono">
                        Audit: {callLog.length} engine call(s) — {callLog.join(' → ')}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Risks */}
              {risks.length > 0 && (
                <div>
                  <div className="text-sm font-semibold text-surface-700 mb-2">Identified Risks</div>
                  <div className="space-y-2">
                    {risks.map(risk => (
                      <div key={risk.id} className={`p-3 rounded-lg text-sm ${risk.severity === 'high' ? 'risk-high' : risk.severity === 'medium' ? 'risk-medium' : 'risk-low'}`}>
                        <div className="flex items-center gap-2 mb-1">
                          <span className={`w-1.5 h-1.5 rounded-full ${risk.severity === 'high' ? 'bg-red-500' : risk.severity === 'medium' ? 'bg-amber-500' : 'bg-blue-500'}`} />
                          <span className="font-semibold text-surface-800">{risk.title}</span>
                        </div>
                        <div className="text-xs text-surface-600 ml-3.5 leading-relaxed">{risk.description}</div>
                        <div className="text-[10px] text-surface-400 ml-3.5 mt-1">
                          Confidence: {risk.confidence} • Trigger: {risk.trigger}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Question presets */}
              <div>
                <div className="text-xs font-medium text-surface-500 mb-2 uppercase tracking-wider">Quick Questions</div>
                <div className="flex flex-wrap gap-2">
                  {QUESTION_PRESETS.map(q => {
                    const Icon = q.icon;
                    return (
                      <button
                        key={q.type}
                        onClick={() => handleQuestion(q.type)}
                        className="btn-secondary text-xs"
                      >
                        <Icon size={12} />
                        {q.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* What-if */}
              <div className="card p-4 border border-surface-200">
                <div className="text-xs font-medium text-surface-500 mb-2 uppercase tracking-wider">What-If Query</div>
                <div className="flex items-end gap-3">
                  <div className="flex-1">
                    <label className="label">Variable</label>
                    <select className="input-field" value={whatIfVar} onChange={e => setWhatIfVar(e.target.value)}>
                      <option value="cac">CAC (Customer Acquisition Cost)</option>
                      <option value="churnRate">Churn Rate</option>
                      <option value="priceElasticity">Price Elasticity</option>
                      <option value="costPerDelivery">Cost per Delivery</option>
                      <option value="averageOrderValue">Average Order Value</option>
                    </select>
                  </div>
                  <div className="w-40">
                    <label className="label">New Value</label>
                    <input
                      type="number"
                      className="input-field"
                      value={whatIfValue}
                      onChange={e => setWhatIfValue(parseFloat(e.target.value) || 0)}
                    />
                  </div>
                  <button onClick={() => handleQuestion('what_if')} className="btn-primary">
                    <Sparkles size={14} />
                    Simulate
                  </button>
                </div>
                {whatIfResult && (
                  <div className="mt-3 p-3 bg-purple-50 rounded-lg text-sm text-surface-700">
                    <div className="font-medium text-purple-800 mb-2">What-if result: {whatIfVar} = {whatIfValue}</div>
                    <div className="text-xs space-y-1">
                      <div>Profit: {formatMoney(whatIfResult.newResult.operatingProfit, state.company!.industry)}</div>
                      <div className="text-surface-500">Δ vs baseline: {formatMoney(whatIfResult.newResult.deltas.profit, state.company!.industry)}</div>
                      <div className="text-[10px] text-surface-400 mt-1">
                        {whatIfResult.response.functionCalls.join(' → ')}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Architecture note */}
          <div className="bg-surface-50 rounded-lg p-3 border border-surface-200">
            <div className="text-xs font-medium text-surface-700 mb-1 flex items-center gap-1.5">
              <Sparkles size={12} className="text-purple-500" />
              Architecture guarantee
            </div>
            <div className="text-xs text-surface-600">
              Every number in this report was produced by the deterministic simulation engine. The AI layer reads structured outputs only — it cannot generate a financial figure as free text. Function call logs are included as the audit trail.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
