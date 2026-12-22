import { useRef, useState } from 'react';
import { useStore, useAutoNav } from '../../state/Store';
import { formatMoney, formatPercent, formatNumber, getVerdictClasses } from '../../utils/format';
import { api, buildGeminiPayload, GeminiAnalysisOutput } from '../../services/api';
import { getBenchmarkResolutionContext } from '../../data/benchmarks';
import { isUnitedStatesCountry } from '../../data/markets';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import { Download, AlertTriangle, Sparkles, Loader2, AlertCircle } from 'lucide-react';

export default function ReportPage() {
  const { state } = useStore();
  const nav = useAutoNav();
  const printRef = useRef<HTMLDivElement>(null);
  const [aiReport, setAiReport] = useState<GeminiAnalysisOutput | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const generatePDF = async () => {
    const el = printRef.current;
    if (!el) return;
    const canvas = await html2canvas(el, { scale: 2, useCORS: true, logging: false });
    const imgData = canvas.toDataURL('image/png');
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
    pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
    const companyName = state.company?.name || 'company';
    pdf.save(`${companyName.replace(/\s+/g, '_')}_Strategen_Report.pdf`);
  };

  const generateAiNarrative = async () => {
    if (!state.company || !state.baseline) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const selectedScenario = state.selectedScenarioId
        ? state.scenarios.find(s => s.id === state.selectedScenarioId)
        : state.scenarios[0];
      const benchmarkContext = getBenchmarkResolutionContext({
        industry: state.company.industry,
        countryCode: state.company.countryCode,
        country: state.company.country,
        region: state.company.region,
        companyCurrency: state.company.currency,
      });

      let macroIndicators:
        | Array<{ label: string; value: string | number; unit: string; date: string; source: string; geography?: string }>
        | undefined;
      let macroNote: string | undefined;

      if (state.company.countryCode) {
        try {
          const wbProfile = await api.worldBankCountryProfile(state.company.countryCode, 2018);
          macroIndicators = wbProfile.indicators
            .filter((i) => i.latest !== null)
            .map((i) => ({
              label: i.meta.label,
              value: i.latest!.value,
              unit: i.meta.unit,
              date: i.latest!.year,
              source: i.source,
              geography: i.geography,
            }));
          macroNote = wbProfile.distinctionNote;
        } catch {
          // Graceful degradation
        }
      }

      if (isUnitedStatesCountry(state.company.countryCode)) {
        try {
          const fred = await api.fredIndicators('USA');
          const fredItems = fred.indicators
            .filter((i) => i.latest !== null)
            .slice(0, 4)
            .map((i) => ({
              label: i.meta.label,
              value: i.latest!.value,
              unit: i.meta.unit,
              date: i.latest!.date,
              source: i.meta.source,
              geography: 'United States',
            }));
          macroIndicators = [...(macroIndicators || []), ...fredItems];
        } catch {
          // Graceful degradation
        }
      }

      const payload = buildGeminiPayload({
        company: state.company,
        baseline: state.baseline,
        scenario: selectedScenario,
        scenarioResult: selectedScenario ? state.results[selectedScenario.id] : undefined,
        score: selectedScenario ? state.scores[selectedScenario.id] : undefined,
        sensitivity: selectedScenario ? state.sensitivityResults[selectedScenario.id] : undefined,
        risks: selectedScenario ? state.risks[selectedScenario.id] : undefined,
        scenarios: state.scenarios,
        allResults: state.results,
        allScores: state.scores,
        benchmarkContext,
        macroIndicators,
        macroNote,
      });
      const res = await api.geminiAnalysis('business-report', payload);
      setAiReport(res);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate Gemini narrative.');
    } finally {
      setAiLoading(false);
    }
  };

  if (!state.company || !state.baseline) {
    return (
      <div className="card card-body text-center py-12">
        <div className="text-surface-400 mb-4">Complete the workflow to generate a report</div>
        <button onClick={() => nav('setup')} className="btn-primary text-sm">Start Setup</button>
      </div>
    );
  }

  const baseline = state.baseline;
  const scenarios = state.scenarios;
  const company = state.company;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm text-surface-500">
          Export a client-ready PDF summary of your decision analysis
        </div>
        <div className="flex items-center gap-2">
          <button onClick={generateAiNarrative} disabled={aiLoading} className="btn-secondary text-sm">
            {aiLoading ? <Loader2 size={14} className="animate-spin text-purple-600" /> : <Sparkles size={14} className="text-purple-600" />}
            {aiReport ? 'Regenerate AI Narrative' : 'Add Gemini Executive Narrative'}
          </button>
          <button onClick={generatePDF} className="btn-primary text-sm">
            <Download size={14} />
            Export PDF
          </button>
        </div>
      </div>

      {aiError && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
          <AlertCircle size={14} className="mt-0.5 flex-shrink-0" />
          <span>{aiError} — deterministic report and PDF export remain fully usable.</span>
        </div>
      )}

      {/* Printable report */}
      <div
        ref={printRef}
        className="bg-white p-8 max-w-[800px] mx-auto shadow-lg rounded-xl"
        style={{ fontFamily: 'system-ui, sans-serif' }}
      >
        {/* Header */}
        <div className="border-b-2 border-blue-600 pb-4 mb-6">
          <div className="text-[10px] uppercase tracking-widest text-blue-600 font-semibold mb-1">Strategen Report</div>
          <h1 className="text-2xl font-bold text-surface-900">{company.name}</h1>
          <div className="text-sm text-surface-500">
            <span className="capitalize">{company.industry.replace('_', ' ')}</span>
            {company.market ? ` • ${company.market}` : ''}
            {` • ${company.currency} • ${company.period}`}
          </div>
          <div className="text-xs text-surface-400 mt-1">Generated {new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
        </div>

        {/* Executive Summary */}
        <div className="mb-6">
          <h2 className="text-sm font-bold text-surface-900 border-b border-surface-200 pb-1 mb-3 uppercase tracking-wide">Executive Summary</h2>
          <p className="text-sm text-surface-700 leading-relaxed">
            This report analyzes {scenarios.length} strategic scenario{scenarios.length !== 1 ? 's' : ''} against the {company.name} {company.industry.replace('_', ' ')} baseline.
            Each scenario is evaluated using the deterministic simulation engine with industry-benchmark calibration.
            Every number is traceable to measured inputs, user assumptions, benchmark-derived values, or AI estimates (each tagged with provenance and confidence).
          </p>
        </div>

        {/* Baseline */}
        <div className="mb-6">
          <h2 className="text-sm font-bold text-surface-900 border-b border-surface-200 pb-1 mb-3 uppercase tracking-wide">Business Baseline</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Revenue', value: formatMoney(baseline.revenue, company.industry, true, company.currency) },
              { label: 'Operating Profit', value: formatMoney(baseline.operatingProfit, company.industry, true, company.currency) },
              { label: 'Gross Margin', value: formatPercent(baseline.grossMargin) },
              { label: 'Operating Margin', value: formatPercent(baseline.operatingMargin) },
            ].map(item => (
              <div key={item.label} className="bg-surface-50 rounded p-2.5">
                <div className="text-[10px] text-surface-500 uppercase">{item.label}</div>
                <div className="text-base font-bold text-surface-900">{item.value}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Scenarios */}
        <div className="mb-6">
          <h2 className="text-sm font-bold text-surface-900 border-b border-surface-200 pb-1 mb-3 uppercase tracking-wide">Scenario Analysis</h2>
          <div className="space-y-3">
            {scenarios.map(scenario => {
              const result = state.results[scenario.id];
              const score = state.scores[scenario.id];
              const risks = state.risks[scenario.id] || [];
              if (!result || !score) return null;
              return (
                <div key={scenario.id} className="border border-surface-200 rounded-lg p-4">
                  <div className="flex items-start justify-between mb-3">
                    <div>
                      <div className="font-semibold text-surface-900">{scenario.name}</div>
                      <div className="text-xs text-surface-500">{scenario.description}</div>
                    </div>
                    <div className="text-right">
                      <div className={`badge text-sm ${getVerdictClasses(score.verdict)}`}>{score.verdict}</div>
                      <div className="text-xs text-surface-500 mt-1">{score.confidenceAdjustedTotal.toFixed(0)}/100</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 mb-3">
                    {[
                      { label: 'Revenue Δ', value: formatMoney(result.deltas.revenue, company.industry, true, company.currency), pos: result.deltas.revenue >= 0 },
                      { label: 'Profit Δ', value: formatMoney(result.deltas.profit, company.industry, true, company.currency), pos: result.deltas.profit >= 0 },
                      { label: 'Margin Δ', value: formatPercent(result.deltas.margin), pos: result.deltas.margin >= 0 },
                    ].map(item => (
                      <div key={item.label} className="text-center bg-surface-50 rounded p-2">
                        <div className="text-[10px] text-surface-500">{item.label}</div>
                        <div className={`text-sm font-bold ${item.pos ? 'text-emerald-600' : 'text-red-600'}`}>{item.value}</div>
                      </div>
                    ))}
                  </div>
                  {risks.length > 0 && (
                    <div>
                      <div className="text-[10px] font-semibold text-surface-600 uppercase mb-1">Key Risks</div>
                      {risks.slice(0, 2).map(r => (
                        <div key={r.id} className="text-xs text-surface-600 flex items-start gap-1.5">
                          <AlertTriangle size={10} className="flex-shrink-0 mt-0.5" />
                          <span>{r.title}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* AI Executive Narrative (optional, Gemini-generated from engine outputs) */}
        {aiReport && (
          <div className="mb-6 border border-purple-200 bg-purple-50/40 rounded-lg p-4">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-bold text-purple-900 uppercase tracking-wide">
                Executive Narrative (Gemini)
              </h2>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 border border-purple-200">
                AI-Narrated • Engine-Grounded
              </span>
            </div>
            <p className="text-xs font-semibold text-surface-800 mb-1.5">{aiReport.headline}</p>
            <p className="text-xs text-surface-700 leading-relaxed mb-3">{aiReport.executiveSummary}</p>
            {aiReport.reportSections && aiReport.reportSections.length > 0 && (
              <div className="space-y-2.5">
                {aiReport.reportSections.map((sec, idx) => (
                  <div key={idx}>
                    <div className="text-xs font-semibold text-surface-800">{sec.heading}</div>
                    <p className="text-xs text-surface-700 leading-relaxed">{sec.content}</p>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-3 text-[10px] text-surface-400">
              Generated by {aiReport.audit.model} • Market: {company.market} ({company.currency}) • Grounded strictly in deterministic engine outputs • {new Date(aiReport.audit.generatedAt).toLocaleString()}
            </div>
          </div>
        )}

        {/* Assumption provenance note */}
        <div className="bg-surface-50 rounded-lg p-4 text-xs text-surface-600 mb-4">
          <div className="font-semibold text-surface-800 mb-1.5">Assumption Provenance</div>
          <p>Every financial figure in this report is tagged with one of four provenance levels: <strong>Measured</strong> (from your inputs), <strong>User Assumption</strong> (explicit forward-looking guess), <strong>Benchmark-Derived</strong> (from the sourced industry library), or <strong>AI-Estimated</strong> (labelled lowest-confidence). Confidence levels (High/Medium/Low) reflect the reliability of each number's source.</p>
        </div>

        {/* Footer */}
        <div className="border-t border-surface-200 pt-3 text-[10px] text-surface-400 text-center">
          <p>Strategen — AI explains. The model calculates.</p>
          <p className="mt-0.5">This report is for analytical purposes only and does not constitute financial, legal, or investment advice.</p>
        </div>
      </div>
    </div>
  );
}
