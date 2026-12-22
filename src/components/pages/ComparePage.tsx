import { useState } from 'react';
import { useStore, useAutoNav } from '../../state/Store';
import { formatMoney, formatPercent, formatNumber, getVerdictClasses } from '../../utils/format';
import ProvenanceBadge from '../../components/ProvenanceBadge';
import ComparisonChart from '../../components/charts/ComparisonChart';
import { Columns2, CheckSquare } from 'lucide-react';

export default function ComparePage() {
  const { state, dispatch } = useStore();
  const nav = useAutoNav();

  const [selected, setSelected] = useState<string[]>(
    state.compareScenarioIds.length > 0
      ? state.compareScenarioIds
      : state.scenarios.length > 0 ? [state.scenarios[0].id] : []
  );

  const toggleScenario = (id: string) => {
    const next = selected.includes(id) ? selected.filter(s => s !== id) : [...selected, id];
    setSelected(next);
    dispatch({ type: 'SET_COMPARE_SCENARIOS', payload: next });
  };

  if (!state.baseline || state.scenarios.length === 0) {
    return (
      <div className="card card-body text-center py-12">
        <div className="text-surface-400 mb-2">No scenarios to compare</div>
        <button onClick={() => nav('scenarios')} className="btn-primary text-sm">Create a scenario first</button>
      </div>
    );
  }

  const baseline = state.baseline;
  const scenarios = state.scenarios;
  const allItems = [
    { id: 'baseline', name: 'Baseline', scenario: null, result: baseline },
    ...scenarios.map(s => ({ id: s.id, name: s.name, scenario: s, result: state.results[s.id] || null })),
  ];

  const visible = allItems.filter(item => selected.includes(item.id));
  const displayItems = visible.length > 0 ? visible : allItems.slice(0, Math.min(4, allItems.length));

  const currency = state.company?.currency;
  const comparisonMetrics = [
    {
      label: 'Operating Profit',
      key: 'operatingProfit',
      formatter: (v: number) => formatMoney(v, state.company!.industry, true, currency),
      baseline: baseline.operatingProfit,
    },
    {
      label: 'Revenue',
      key: 'revenue',
      formatter: (v: number) => formatMoney(v, state.company!.industry, true, currency),
      baseline: baseline.revenue,
    },
    {
      label: 'Orders',
      key: 'orders',
      formatter: (v: number) => formatNumber(v, currency),
      baseline: baseline.orders,
    },
    {
      label: 'Customers',
      key: 'customers',
      formatter: (v: number) => formatNumber(v, currency),
      baseline: baseline.customers,
    },
    {
      label: 'Gross Margin',
      key: 'grossMargin',
      formatter: (v: number) => formatPercent(v),
      baseline: baseline.grossMargin,
    },
    {
      label: 'Operating Margin',
      key: 'operatingMargin',
      formatter: (v: number) => formatPercent(v),
      baseline: baseline.operatingMargin,
    },
    {
      label: 'Marketing Cost',
      key: 'marketingCost',
      formatter: (v: number) => formatMoney(v, state.company!.industry, true, currency),
      baseline: baseline.marketingCost,
    },
    {
      label: 'Delivery Cost',
      key: 'deliveryCost',
      formatter: (v: number) => formatMoney(v, state.company!.industry, true, currency),
      baseline: baseline.deliveryCost,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="card">
        <div className="card-header flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Columns2 size={16} className="text-blue-600" />
            <span>Scenario Comparison</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-surface-500">
            Select scenarios to compare:
            {scenarios.map(s => (
              <button
                key={s.id}
                onClick={() => toggleScenario(s.id)}
                className={`flex items-center gap-1 px-2 py-1 rounded border transition-colors ${
                  selected.includes(s.id)
                    ? 'border-blue-500 bg-blue-50 text-blue-700'
                    : 'border-surface-200 text-surface-600 hover:border-surface-300'
                }`}
              >
                <CheckSquare size={12} />
                {s.name}
              </button>
            ))}
          </div>
        </div>
        <div className="card-body">
          {/* Comparison table */}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-surface-200">
                  <th className="text-left py-2 pr-4 font-medium text-surface-600 w-40">Metric</th>
                  {displayItems.map(item => (
                    <th key={item.id} className="text-right py-2 px-3 font-semibold text-surface-900 min-w-[120px]">
                      {item.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {comparisonMetrics.map(metric => (
                  <tr key={metric.key} className="border-b border-surface-100 hover:bg-surface-50">
                    <td className="py-2.5 pr-4 text-surface-700">{metric.label}</td>
                    {displayItems.map(item => {
                      const value = (item.result as any)?.[metric.key] ?? 0;
                      const delta = value - metric.baseline;
                      const isBaseline = item.id === 'baseline';
                      return (
                        <td key={item.id} className="py-2.5 px-3 text-right">
                          <div className={`font-medium ${isBaseline ? 'text-surface-900' : delta >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                            {metric.formatter(value)}
                          </div>
                          {!isBaseline && (
                            <div className={`text-xs ${delta >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                              {delta >= 0 ? '+' : ''}{metric.formatter(delta)}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                {/* Score row */}
                <tr className="border-b border-surface-100">
                  <td className="py-2.5 pr-4 text-surface-700">Recommendation</td>
                  {displayItems.map(item => {
                    if (item.id === 'baseline') return <td key={item.id} className="py-2.5 px-3 text-right text-surface-400">—</td>;
                    const score = state.scores[item.id];
                    return (
                      <td key={item.id} className="py-2.5 px-3 text-right">
                        {score && (
                          <div className="flex flex-col items-end gap-1">
                            <span className={`badge text-xs ${getVerdictClasses(score.verdict)}`}>{score.verdict}</span>
                            <span className="text-xs text-surface-500">
                              {score.confidenceAdjustedTotal.toFixed(0)}/100
                              {score.confidenceAdjusted && <span className="text-red-500"> (penalty: {score.confidencePenalty.toFixed(0)})</span>}
                            </span>
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>

          {/* Comparison chart */}
          <div className="mt-6">
            <h3 className="text-sm font-semibold text-surface-700 mb-3">Revenue & Profit Comparison</h3>
            <ComparisonChart
              baseline={baseline}
              scenarios={scenarios.filter(s => displayItems.some(d => d.id === s.id))}
              results={state.results}
              industry={state.company!.industry}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
