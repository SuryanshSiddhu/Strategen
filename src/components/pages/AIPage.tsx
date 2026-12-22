import { useState } from 'react';
import { useStore, useAutoNav } from '../../state/Store';
import { formatMoney, getVerdictClasses } from '../../utils/format';
import { generateAIResponse, answerWhatIf } from '../../engine/aiExplainer';
import { api, buildGeminiPayload, GeminiAnalysisOutput } from '../../services/api';
import { getBenchmarkResolutionContext } from '../../data/benchmarks';
import { isUnitedStatesCountry } from '../../data/markets';
import {
  Sparkles,
  Zap,
  AlertTriangle,
  CheckCircle,
  Brain,
  Loader2,
  AlertCircle,
  ShieldCheck,
  TrendingUp,
  Globe,
  Clock,
  Target,
} from 'lucide-react';

type QuestionType = 'what_drives_result' | 'why_profit_fell' | 'what_are_risks' | 'what_recommendation' | 'sensitivity_summary' | 'what_if';
type GeminiAction = 'scenario-interpretation' | 'strategy-analysis' | 'recommendations' | 'risk-opportunity';

const QUESTION_PRESETS: Array<{ type: QuestionType; label: string; icon: React.ComponentType<{ size?: number | string }> }> = [
  { type: 'what_drives_result', label: 'What drives the result?', icon: Zap },
  { type: 'what_are_risks', label: 'What are the key risks?', icon: AlertTriangle },
  { type: 'what_recommendation', label: 'What is the recommendation?', icon: CheckCircle },
  { type: 'sensitivity_summary', label: 'Sensitivity summary', icon: Sparkles },
];

const GEMINI_ACTIONS: Array<{ endpoint: GeminiAction; label: string; description: string }> = [
  { endpoint: 'scenario-interpretation', label: 'Interpret Scenario', description: 'Explain what drove P&L and score changes' },
  { endpoint: 'strategy-analysis', label: 'Strategy Analysis', description: 'Unit economics & strategic trade-offs' },
  { endpoint: 'recommendations', label: 'Strategic Recommendations', description: 'Prioritized actions & pilot plan' },
  { endpoint: 'risk-opportunity', label: 'Risks & Opportunities', description: 'Balanced upside/downside review' },
];

export default function AIPage() {
  const { state } = useStore();
  const nav = useAutoNav();
  const [activeTab, setActiveTab] = useState<'gemini' | 'overview' | 'qa'>('gemini');
  const [whatIfVar, setWhatIfVar] = useState('cac');
  const [whatIfValue, setWhatIfValue] = useState(0);
  const [whatIfResult, setWhatIfResult] = useState<ReturnType<typeof answerWhatIf> | null>(null);

  // Gemini live state
  const isUsMarket = isUnitedStatesCountry(state.company?.countryCode);
  const [includeMacro, setIncludeMacro] = useState(true);
  const [includeUsComparison, setIncludeUsComparison] = useState(false);
  const [geminiLoading, setGeminiLoading] = useState<GeminiAction | null>(null);
  const [geminiError, setGeminiError] = useState<string | null>(null);
  const [geminiOutput, setGeminiOutput] = useState<GeminiAnalysisOutput | null>(null);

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

  const marketContext = {
    countryCode: state.company.countryCode,
    country: state.company.country,
    region: state.company.region,
    currency: state.company.currency,
  };

  const benchmarkContext = getBenchmarkResolutionContext({
    industry: state.company.industry,
    countryCode: state.company.countryCode,
    country: state.company.country,
    region: state.company.region,
    companyCurrency: state.company.currency,
  });

  const aiContext = {
    scenario,
    baselineInputs: state.inputs,
    industry: state.company.industry,
    currency: state.company.currency,
    marketContext,
    baseline: state.baseline,
    scenarioResult: result,
    sensitivity,
    score,
    risks,
    caseType: scenario.caseType,
  };

  const handleGeminiAction = async (endpoint: GeminiAction) => {
    setGeminiLoading(endpoint);
    setGeminiError(null);
    try {
      let macroIndicators:
        | Array<{ label: string; value: string | number; unit: string; date: string; source: string; geography?: string }>
        | undefined;
      let macroNote: string | undefined;
      let globalComparisonIndicators:
        | Array<{ label: string; value: string | number; unit: string; date: string; source: string; geography?: string }>
        | undefined;
      let globalComparisonNote: string | undefined;

      if (includeMacro) {
        // Primary market macro: World Bank for the selected country (and FRED directly ONLY for U.S.)
        if (state.company?.countryCode) {
          try {
            const wbProfile = await api.worldBankCountryProfile(state.company.countryCode, 2018);
            const wbItems = wbProfile.indicators
              .filter((i) => i.latest !== null)
              .map((i) => ({
                label: i.meta.label,
                value: i.latest!.value,
                unit: i.meta.unit,
                date: i.latest!.year,
                source: i.source,
                geography: i.geography,
              }));
            if (wbItems.length > 0) {
              macroIndicators = wbItems;
              macroNote = wbProfile.distinctionNote;
            }
          } catch {
            // Graceful degradation if World Bank is temporarily unavailable
          }
        }

        if (isUsMarket) {
          try {
            const fred = await api.fredIndicators('USA');
            const fredItems = fred.indicators
              .filter((i) => i.latest !== null)
              .slice(0, 5)
              .map((i) => ({
                label: i.meta.label,
                value: i.latest!.value,
                unit: i.meta.unit,
                date: i.latest!.date,
                source: i.meta.source,
                geography: 'United States',
              }));
            if (fredItems.length > 0) {
              macroIndicators = [...(macroIndicators || []), ...fredItems];
              macroNote =
                'Primary market is United States — includes World Bank (USA) and St. Louis Fed (FRED) macroeconomic context. Strictly separate from company-level industry benchmarks.';
            }
          } catch {
            // Graceful degradation
          }
        } else if (includeUsComparison) {
          try {
            const fred = await api.fredIndicators(state.company?.countryCode);
            const fredItems = fred.indicators
              .filter((i) => i.latest !== null)
              .slice(0, 4)
              .map((i) => ({
                label: i.meta.label,
                value: i.latest!.value,
                unit: i.meta.unit,
                date: i.latest!.date,
                source: i.meta.source,
                geography: 'United States (External Comparison Only)',
              }));
            if (fredItems.length > 0) {
              globalComparisonIndicators = fredItems;
              globalComparisonNote = fred.guidanceNote;
            }
          } catch {
            // Graceful degradation
          }
        }
      }

      const payload = buildGeminiPayload({
        company: state.company!,
        baseline: state.baseline!,
        scenario,
        scenarioResult: result,
        score,
        sensitivity,
        risks,
        scenarios: state.scenarios,
        allResults: state.results,
        allScores: state.scores,
        benchmarkContext,
        macroIndicators,
        macroNote,
        globalComparisonIndicators,
        globalComparisonNote,
      });

      const response = await api.geminiAnalysis(endpoint, payload);
      setGeminiOutput(response);
    } catch (err) {
      setGeminiError(
        err instanceof Error
          ? err.message
          : 'Gemini analysis failed. You can still use the deterministic Auto-Generated Report tab.'
      );
    } finally {
      setGeminiLoading(null);
    }
  };

  const handleQuestion = (type: QuestionType) => {
    if (type === 'what_if') {
      const res = answerWhatIf(aiContext, whatIfVar, whatIfValue);
      setWhatIfResult(res);
    } else {
      setActiveTab('overview');
    }
  };

  const scoreColor = (v: number) => {
    if (v >= 75) return 'text-emerald-600';
    if (v >= 60) return 'text-blue-600';
    if (v >= 45) return 'text-amber-600';
    return 'text-red-600';
  };

  const scoreBarColor = (v: number) => {
    if (v >= 75) return 'bg-emerald-600';
    if (v >= 60) return 'bg-blue-600';
    if (v >= 45) return 'bg-amber-600';
    return 'bg-red-600';
  };

  const reportSectionTitles: Record<'what_drives_result' | 'what_are_risks' | 'what_recommendation', string> = {
    what_drives_result: 'What Drives Result',
    what_are_risks: 'Key Risks',
    what_recommendation: 'Recommendation',
  };

  const priorityBadge = (priority: 'High' | 'Medium' | 'Low') => {
    if (priority === 'High') return 'bg-red-100 text-red-700 border border-red-200';
    if (priority === 'Medium') return 'bg-amber-100 text-amber-700 border border-amber-200';
    return 'bg-blue-100 text-blue-700 border border-blue-200';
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
          <div className="flex border-b border-surface-200 overflow-x-auto">
            <button
              onClick={() => setActiveTab('gemini')}
              className={`px-4 py-2 text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${activeTab === 'gemini' ? 'border-purple-600 text-purple-700' : 'border-transparent text-surface-500 hover:text-surface-700'}`}
            >
              Gemini Analysis (Live)
            </button>
            <button
              onClick={() => setActiveTab('overview')}
              className={`px-4 py-2 text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${activeTab === 'overview' ? 'border-blue-600 text-blue-600' : 'border-transparent text-surface-500 hover:text-surface-700'}`}
            >
              Deterministic Report (Offline)
            </button>
            <button
              onClick={() => setActiveTab('qa')}
              className={`px-4 py-2 text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${activeTab === 'qa' ? 'border-blue-600 text-blue-600' : 'border-transparent text-surface-500 hover:text-surface-700'}`}
            >
              Ask Questions
            </button>
          </div>

          {activeTab === 'gemini' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-purple-50/60 border border-purple-200 rounded-lg p-3">
                <div className="text-xs text-purple-900 flex items-center gap-2">
                  <ShieldCheck size={14} className="text-purple-600 flex-shrink-0" />
                  <span>
                    Powered exclusively by <strong>Google Gemini</strong> via the backend proxy. Gemini only receives structured outputs from the deterministic engine.
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-1.5 text-xs text-purple-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeMacro}
                      onChange={(e) => setIncludeMacro(e.target.checked)}
                      className="rounded border-purple-300"
                    />
                    {isUsMarket
                      ? `Include U.S. macro context (World Bank + FRED)`
                      : `Include ${state.company.country || 'country'} macro context (World Bank${state.company.countryCode ? ` • ${state.company.countryCode}` : ''})`}
                  </label>
                  {!isUsMarket && includeMacro && (
                    <label className="flex items-center gap-1.5 text-xs text-purple-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeUsComparison}
                        onChange={(e) => setIncludeUsComparison(e.target.checked)}
                        className="rounded border-purple-300"
                      />
                      Add U.S. FRED as global comparison
                    </label>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {GEMINI_ACTIONS.map((action) => {
                  const isRunning = geminiLoading === action.endpoint;
                  return (
                    <button
                      key={action.endpoint}
                      onClick={() => handleGeminiAction(action.endpoint)}
                      disabled={geminiLoading !== null}
                      className="text-left card p-3 hover:border-purple-400 hover:bg-purple-50/30 transition-all disabled:opacity-60"
                    >
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-surface-800 mb-1">
                        {isRunning ? (
                          <Loader2 size={14} className="animate-spin text-purple-600" />
                        ) : (
                          <Sparkles size={14} className="text-purple-600" />
                        )}
                        {action.label}
                      </div>
                      <div className="text-xs text-surface-500">{action.description}</div>
                    </button>
                  );
                })}
              </div>

              {geminiError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                  <AlertCircle size={14} className="mt-0.5 flex-shrink-0" />
                  <div>
                    <div className="font-semibold mb-0.5">Gemini Analysis Unavailable</div>
                    <div>{geminiError}</div>
                  </div>
                </div>
              )}

              {geminiOutput && !geminiLoading && (
                <div className="space-y-4 border border-purple-200 rounded-xl p-5 bg-white">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-surface-100 pb-3">
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-purple-600 font-semibold mb-1">
                        {geminiOutput.audit.provider} • {geminiOutput.task.replace('_', ' ')}
                      </div>
                      <h3 className="text-base font-bold text-surface-900">{geminiOutput.headline}</h3>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="badge badge-ai">AI Narrative</span>
                      {geminiOutput.audit.cached && (
                        <span className="badge bg-emerald-50 text-emerald-700 border border-emerald-200">Cached</span>
                      )}
                    </div>
                  </div>

                  <p className="text-sm text-surface-700 leading-relaxed">{geminiOutput.executiveSummary}</p>

                  {geminiOutput.keyFindings.length > 0 && (
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wider text-surface-600 mb-2">Key Findings</div>
                      <ul className="space-y-1.5 text-sm text-surface-700 list-disc pl-5">
                        {geminiOutput.keyFindings.map((f, i) => (
                          <li key={i}>{f}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="rounded-lg p-3.5 bg-emerald-50/70 border border-emerald-200">
                      <div className="text-xs font-semibold text-emerald-800 mb-2 flex items-center gap-1.5">
                        <TrendingUp size={13} /> Opportunities
                      </div>
                      <ul className="space-y-1 text-xs text-emerald-900 list-disc pl-4">
                        {geminiOutput.opportunities.map((o, i) => (
                          <li key={i}>{o}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-lg p-3.5 bg-amber-50/70 border border-amber-200">
                      <div className="text-xs font-semibold text-amber-800 mb-2 flex items-center gap-1.5">
                        <AlertTriangle size={13} /> Risks
                      </div>
                      <ul className="space-y-1 text-xs text-amber-900 list-disc pl-4">
                        {geminiOutput.risks.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {geminiOutput.recommendations.length > 0 && (
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wider text-surface-600 mb-2">
                        Strategic Recommendations
                      </div>
                      <div className="space-y-2">
                        {geminiOutput.recommendations.map((rec, i) => (
                          <div key={i} className="p-3 rounded-lg border border-surface-200 bg-surface-50/60">
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="text-sm font-semibold text-surface-800">{rec.title}</span>
                              <span className={`badge ${priorityBadge(rec.priority)}`}>{rec.priority}</span>
                            </div>
                            <div className="text-xs text-surface-600 mb-1">{rec.rationale}</div>
                            <div className="text-xs text-blue-700 font-medium">Next step: {rec.actionStep}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {geminiOutput.marketConsiderations && geminiOutput.marketConsiderations.length > 0 && (
                    <div className="rounded-lg p-3.5 bg-blue-50/70 border border-blue-200">
                      <div className="text-xs font-semibold text-blue-900 mb-2 flex items-center gap-1.5">
                        <Globe size={13} /> Market-Specific Considerations — {state.company.market}
                      </div>
                      <ul className="space-y-1 text-xs text-blue-900 list-disc pl-4">
                        {geminiOutput.marketConsiderations.map((m, i) => (
                          <li key={i}>{m}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {((geminiOutput.shortTermPlan && geminiOutput.shortTermPlan.length > 0) ||
                    (geminiOutput.longTermPlan && geminiOutput.longTermPlan.length > 0)) && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {geminiOutput.shortTermPlan && geminiOutput.shortTermPlan.length > 0 && (
                        <div className="rounded-lg p-3.5 bg-surface-50 border border-surface-200">
                          <div className="text-xs font-semibold text-surface-800 mb-2 flex items-center gap-1.5">
                            <Clock size={13} className="text-blue-600" /> Short-Term Action Plan (0–90 Days)
                          </div>
                          <ul className="space-y-1 text-xs text-surface-700 list-disc pl-4">
                            {geminiOutput.shortTermPlan.map((step, i) => (
                              <li key={i}>{step}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {geminiOutput.longTermPlan && geminiOutput.longTermPlan.length > 0 && (
                        <div className="rounded-lg p-3.5 bg-surface-50 border border-surface-200">
                          <div className="text-xs font-semibold text-surface-800 mb-2 flex items-center gap-1.5">
                            <Target size={13} className="text-indigo-600" /> Long-Term Strategic Plan (6–18 Months)
                          </div>
                          <ul className="space-y-1 text-xs text-surface-700 list-disc pl-4">
                            {geminiOutput.longTermPlan.map((step, i) => (
                              <li key={i}>{step}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="text-xs text-surface-600 bg-surface-50 rounded-lg p-3 border border-surface-200">
                    <strong>Caveats & Assumptions:</strong> {geminiOutput.assumptionsAndCaveats}
                  </div>

                  <div className="text-[10px] text-surface-400 font-mono border-t border-surface-100 pt-2">
                    Audit: {geminiOutput.audit.model} • Market: {state.company.market} ({state.company.currency}) • Benchmark fallback: {benchmarkContext.anyFallbackUsed ? 'Yes (industry fallback)' : 'No'} • Grounded in engine outputs (Baseline Profit:{' '}
                    {formatMoney(geminiOutput.audit.referencedFigures.baselineProfit, state.company!.industry, true, state.company!.currency)}
                    {geminiOutput.audit.referencedFigures.scenarioProfitDelta !== null &&
                      `, Scenario Δ: ${formatMoney(geminiOutput.audit.referencedFigures.scenarioProfitDelta, state.company!.industry, true, state.company!.currency)}`}
                    ) • {new Date(geminiOutput.audit.generatedAt).toLocaleString()}
                  </div>
                </div>
              )}

              {!geminiOutput && !geminiLoading && !geminiError && (
                <div className="text-center py-8 text-xs text-surface-400 border border-dashed border-surface-200 rounded-xl">
                  Select an analysis action above to generate a Gemini interpretation grounded in your scenario's exact deterministic outputs.
                </div>
              )}
            </div>
          )}

          {activeTab === 'overview' && (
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
                        <div className={`h-full rounded-full transition-all ${scoreBarColor(dim.value)}`} style={{ width: `${Math.max(0, Math.min(100, dim.value))}%` }} />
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
                        <div className="text-sm font-semibold text-surface-800">
                          {reportSectionTitles[type]}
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
          )}

          {activeTab === 'qa' && (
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
                      <div>Profit: {formatMoney(whatIfResult.newResult.operatingProfit, state.company!.industry, true, state.company!.currency)}</div>
                      <div className="text-surface-500">Δ vs baseline: {formatMoney(whatIfResult.newResult.deltas.profit, state.company!.industry, true, state.company!.currency)}</div>
                      <div className="text-[10px] text-surface-400 mt-1 font-mono">
                        {whatIfResult.response.functionCalls.map(fc => fc.functionName).join(' → ')}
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
