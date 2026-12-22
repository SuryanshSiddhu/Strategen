import { useStore, useAutoNav } from '../../state/Store';
import { formatMoney } from '../../utils/format';
import TornadoChart from '../../components/charts/TornadoChart';
import { Activity, AlertTriangle } from 'lucide-react';

export default function SensitivityPage() {
  const { state, dispatch } = useStore();
  const nav = useAutoNav();

  if (!state.selectedScenarioId) {
    return (
      <div className="card card-body text-center py-12">
        <div className="text-surface-400 mb-4">Select a scenario to view sensitivity analysis</div>
        <button onClick={() => nav('scenarios')} className="btn-primary text-sm">Go to Scenarios</button>
      </div>
    );
  }

  const sensitivity = state.sensitivityResults[state.selectedScenarioId];
  const scenario = state.scenarios.find(s => s.id === state.selectedScenarioId);
  const result = state.results[state.selectedScenarioId];

  if (!sensitivity || !scenario) {
    return <div className="text-surface-400">No sensitivity data. Run the scenario first.</div>;
  }

  const top3 = sensitivity.variables.slice(0, 5);
  const maxImpact = Math.max(...sensitivity.variables.map(v => v.impact), 1);

  return (
    <div className="space-y-4">
      <div className="card">
        <div className="card-header flex items-center gap-2">
          <Activity size={16} className="text-blue-600" />
          <span>Sensitivity Analysis — {scenario.name}</span>
        </div>
        <div className="card-body space-y-6">
          <div className="bg-surface-50 rounded-lg p-4 border border-surface-200">
            <div className="text-xs font-medium text-surface-700 mb-1">Most Impactful Variable</div>
            <div className="text-2xl font-bold text-surface-900">{sensitivity.mostImpactful.displayName}</div>
            <div className="text-sm text-surface-500 mt-1">
              Profit swings by {formatMoney(sensitivity.mostImpactful.impact, state.company!.industry, true, state.company!.currency)} across the full range of possible values.
              A 20% swing in this variable would materially change the outcome.
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <h3 className="text-sm font-semibold text-surface-700 mb-3">Tornado Chart — Profit Impact by Variable</h3>
              <TornadoChart variables={top3} industry={state.company!.industry} maxImpact={maxImpact} />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-surface-700 mb-3">Variable Detail</h3>
              <div className="space-y-2">
                {top3.map((v, idx) => (
                  <div key={v.name} className={`p-3 rounded-lg border ${idx === 0 ? 'bg-blue-50 border-blue-200' : 'bg-white border-surface-200'}`}>
                    <div className="flex items-center justify-between">
                      <div className="font-medium text-surface-900">{v.displayName}</div>
                      <div className="text-xs text-surface-500">Rank #{idx + 1}</div>
                    </div>
                    <div className="mt-1.5 grid grid-cols-3 gap-2 text-xs">
                      <div className="text-center">
                        <div className="text-surface-500">Low</div>
                        <div className="font-mono text-red-600">{formatValue(v.low, state.company!.industry, state.company!.currency)}</div>
                      </div>
                      <div className="text-center bg-surface-50 rounded py-1">
                        <div className="text-surface-500">Current</div>
                        <div className="font-mono text-surface-900 font-medium">{formatValue(v.currentValue, state.company!.industry, state.company!.currency)}</div>
                      </div>
                      <div className="text-center">
                        <div className="text-surface-500">High</div>
                        <div className="font-mono text-emerald-600">{formatValue(v.high, state.company!.industry, state.company!.currency)}</div>
                      </div>
                    </div>
                    <div className="mt-2 h-2 bg-surface-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-red-400 to-emerald-400 rounded-full"
                        style={{ width: '100%' }}
                      />
                    </div>
                    <div className="mt-1.5 text-xs text-surface-500 flex justify-between">
                      <span className="text-red-500">{((v.impact / maxImpact) * 100).toFixed(0)}% of max impact</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
            <div className="flex items-start gap-2">
              <AlertTriangle size={16} className="text-amber-600 flex-shrink-0 mt-0.5" />
              <div className="text-xs text-amber-800">
                <div className="font-semibold">How to read this chart</div>
                <div className="mt-1 leading-relaxed">
                  The tornado chart ranks variables by how much they affect profit. The widest bar (top) has the largest potential swing.
                  For each variable, the range represents a ±20% change from the current value.
                  The chart shows how much profit could change if each variable were at its high or low extreme — while all others stayed at their current value.
                  Focus risk mitigation efforts on the highest-impact variables.
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function formatValue(value: number, industry: 'food_delivery' | 'saas', currency?: import('../../types').Currency): string {
  if (Math.abs(value) > 1000) return formatMoney(value, industry, true, currency);
  if (Math.abs(value) > 10) return value.toFixed(0);
  return value.toFixed(3);
}
