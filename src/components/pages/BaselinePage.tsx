import { useStore, useAutoNav } from '../../state/Store';
import { formatMoney, formatPercent, formatNumber } from '../../utils/format';
import KPI from '../../components/KPI';
import ProvenanceBadge from '../../components/ProvenanceBadge';
import RevenueCostChart from '../../components/charts/RevenueCostChart';
import ProfitWaterfall from '../../components/charts/ProfitWaterfall';
import { BarChart3, ArrowRight, TrendingUp, Users, ShoppingCart, DollarSign, Percent } from 'lucide-react';

export default function BaselinePage() {
  const { state } = useStore();
  const nav = useAutoNav();
  const baseline = state.baseline;
  const inputs = state.inputs;
  const company = state.company;
  if (!baseline || !inputs || !company) return <div>No baseline</div>;

  // Baseline already has taggedValues
  const tags = baseline.taggedValues;
  const orderGrowth = inputs.ordersPerCustomerPerMonth * 12;

  return (
    <div className="space-y-4">
      <div className="card">
        <div className="card-header flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart3 size={16} className="text-blue-600" />
            <span>Baseline Business Model — {company.name}</span>
          </div>
          <button onClick={() => nav('scenarios')} className="btn-primary text-sm">
            Create Scenario
            <ArrowRight size={14} />
          </button>
        </div>
        <div className="card-body space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <KPI
              label="Revenue"
              value={formatMoney(baseline.revenue, company.industry, true, company.currency)}
              badge={<ProvenanceBadge provenance={tags['revenue'].provenance.type} confidence={tags['revenue'].provenance.confidence} />}
            />
            <KPI
              label="Orders"
              value={formatNumber(baseline.orders, company.currency)}
              badge={<ProvenanceBadge provenance={tags['orders'].provenance.type} confidence={tags['orders'].provenance.confidence} />}
            />
            <KPI
              label="Customers"
              value={formatNumber(baseline.customers, company.currency)}
              badge={<ProvenanceBadge provenance={tags['customers'].provenance.type} confidence={tags['customers'].provenance.confidence} />}
            />
            <KPI
              label="Operating Profit"
              value={formatMoney(baseline.operatingProfit, company.industry, true, company.currency)}
              badge={<ProvenanceBadge provenance={tags['operatingProfit'].provenance.type} confidence={tags['operatingProfit'].provenance.confidence} />}
            />
            <KPI
              label="Gross Margin"
              value={formatPercent(baseline.grossMargin)}
              badge={<ProvenanceBadge provenance={tags['grossMargin'].provenance.type} confidence={tags['grossMargin'].provenance.confidence} />}
            />
            <KPI
              label="Operating Margin"
              value={formatPercent(baseline.operatingMargin)}
              badge={<ProvenanceBadge provenance={tags['operatingMargin'].provenance.type} confidence={tags['operatingMargin'].provenance.confidence} />}
            />
            <KPI
              label="CAC"
              value={formatMoney(tags['cac'].value, company.industry, true, company.currency)}
              badge={<ProvenanceBadge provenance={tags['cac'].provenance.type} confidence={tags['cac'].provenance.confidence} />}
            />
            <KPI
              label="Marketing Cost"
              value={formatMoney(baseline.marketingCost, company.industry, true, company.currency)}
              badge={<ProvenanceBadge provenance={tags['marketingSpend'].provenance.type} confidence={tags['marketingSpend'].provenance.confidence} />}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="card p-4">
              <h3 className="text-sm font-semibold text-surface-700 mb-3">Revenue vs Costs</h3>
              <RevenueCostChart result={baseline} industry={company.industry} />
            </div>
            <div className="card p-4">
              <h3 className="text-sm font-semibold text-surface-700 mb-3">Profit Waterfall</h3>
              <ProfitWaterfall result={baseline} industry={company.industry} />
            </div>
          </div>

          {baseline.benchmarkContext && (
            <div className="p-3 rounded-lg bg-surface-50 border border-surface-200 text-xs text-surface-600 flex flex-wrap items-center justify-between gap-2">
              <div>
                <strong className="text-surface-800">Market & Benchmark Basis:</strong>{' '}
                {company.market} ({company.currency}) — {baseline.benchmarkContext.countrySpecificCount} country-specific,{' '}
                {baseline.benchmarkContext.regionSpecificCount} regional,{' '}
                {baseline.benchmarkContext.industryFallbackCount} industry fallback record(s).
              </div>
              {baseline.benchmarkContext.anyFallbackUsed && (
                <span className="badge bg-amber-50 text-amber-700 border border-amber-200 text-[10px]">
                  Industry Fallback Used
                </span>
              )}
            </div>
          )}

          <div className="card p-4 bg-surface-50">
            <h3 className="text-sm font-semibold text-surface-700 mb-3">Calculation Detail</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {Object.entries(tags).slice(0, 14).map(([key, tv]) => (
                <div key={key} className="flex items-start justify-between gap-2 py-1.5 border-b border-surface-200">
                  <div className="flex-1">
                    <div className="font-medium text-surface-800">{formatLabel(key)}</div>
                    {tv.provenance.note && <div className="text-[10px] text-surface-500 mt-0.5 leading-tight">{tv.provenance.note}</div>}
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-surface-900 text-sm">{formatValueDisplay(key, tv.value, company.industry, company.currency)}</div>
                    <ProvenanceBadge
                      provenance={tv.provenance.type}
                      confidence={tv.provenance.confidence}
                      showSource
                      source={tv.provenance.source}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function formatLabel(key: string): string {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, s => s.toUpperCase())
    .trim();
}

function formatValueDisplay(key: string, value: number, industry: 'food_delivery' | 'saas', currency?: import('../../types').Currency): string {
  if (key.includes('Rate') || key === 'discount' || key === 'grossMargin' || key === 'operatingMargin' || key === 'churnRate' || key === 'retentionRate' || key === 'growthRate' || key === 'conversionRate') {
    return `${(value * 100).toFixed(2)}%`;
  }
  if (key === 'priceElasticity' || key === 'deliveryDiscountRate') return value.toFixed(2);
  return formatMoney(value, industry, true, currency);
}
