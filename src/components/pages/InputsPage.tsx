import { useState } from 'react';
import { useStore, useAutoNav } from '../../state/Store';
import { BusinessInputs, Industry } from '../../types';
import { INDUSTRY_PRESETS } from '../../data/industries';
import { runBaselineModel, validateInputsAgainstBenchmarks } from '../../engine/baseline';
import { ClipboardList, ArrowRight, AlertCircle, AlertTriangle, Info } from 'lucide-react';

const SECTIONS = [
  {
    title: 'Customers',
    fields: [
      { key: 'customers', label: 'Total active customers', suffix: '' },
      { key: 'newCustomers', label: 'New customers (this period)', suffix: '' },
      { key: 'growthRate', label: 'Monthly growth rate', suffix: '%', isPercent: true },
      { key: 'churnRate', label: 'Monthly churn rate', suffix: '%', isPercent: true },
      { key: 'retentionRate', label: 'Retention rate', suffix: '%', isPercent: true },
      { key: 'ordersPerCustomerPerMonth', label: 'Orders per customer per month', suffix: '' },
    ],
  },
  {
    title: 'Revenue & Pricing',
    fields: [
      { key: 'revenue', label: 'Total revenue (this period)', suffix: '' },
      { key: 'averageOrderValue', label: 'Average order value (AOV)', suffix: '' },
      { key: 'orders', label: 'Total orders (this period)', suffix: '' },
      { key: 'price', label: 'Average product/service price', suffix: '' },
      { key: 'deliveryFee', label: 'Delivery fee', suffix: '' },
      { key: 'discount', label: 'Average discount', suffix: '%', isPercent: true },
      { key: 'competitorPrice', label: 'Competitor price', suffix: '' },
    ],
  },
  {
    title: 'Marketing & Acquisition',
    fields: [
      { key: 'marketingSpend', label: 'Marketing spend', suffix: '' },
      { key: 'cac', label: 'Customer acquisition cost (CAC)', suffix: '' },
      { key: 'conversionRate', label: 'Conversion rate', suffix: '%', isPercent: true },
    ],
  },
  {
    title: 'Operations & Cost',
    fields: [
      { key: 'costPerDelivery', label: 'Cost per delivery', suffix: '' },
      { key: 'variableCostPerOrder', label: 'Variable cost per order', suffix: '' },
      { key: 'fixedOperatingCost', label: 'Fixed operating cost', suffix: '' },
      { key: 'employeeCost', label: 'Employee cost', suffix: '' },
      { key: 'infrastructureCost', label: 'Infrastructure cost', suffix: '' },
    ],
  },
  {
    title: 'Calibration Assumptions',
    fields: [
      { key: 'priceElasticity', label: 'Price elasticity (user override)', suffix: '', hint: 'Default is the industry benchmark mid-value' },
      { key: 'deliveryVolumeThreshold', label: 'Delivery volume threshold', suffix: '' },
      { key: 'deliveryDiscountRate', label: 'Delivery cost step-discount rate', suffix: '%', isPercent: true },
    ],
  },
] as const;

export default function InputsPage() {
  const { state, dispatch } = useStore();
  const nav = useAutoNav();
  const preset = state.company ? INDUSTRY_PRESETS[state.company.industry] : null;
  const [inputs, setInputs] = useState<BusinessInputs>(state.inputs || preset!.inputs);

  const updateField = (key: keyof BusinessInputs, value: string) => {
    const num = parseFloat(value);
    setInputs(prev => ({ ...prev, [key]: isNaN(num) ? 0 : num }));
  };

  const handleSubmit = () => {
    dispatch({ type: 'SET_INPUTS', payload: inputs });
    // Validate against regional/fallback benchmarks
    if (state.company) {
      const marketContext = {
        countryCode: state.company.countryCode,
        country: state.company.country,
        region: state.company.region,
        currency: state.company.currency,
      };
      const warnings = validateInputsAgainstBenchmarks(inputs, state.company.industry, marketContext);
      dispatch({ type: 'SET_VALIDATION_WARNINGS', payload: warnings });
      const baseline = runBaselineModel(inputs, state.company.industry, 'Base', marketContext);
      dispatch({ type: 'SET_BASELINE', payload: baseline });
    }
    nav('baseline');
  };

  const handleResetToPreset = () => {
    if (preset) setInputs(preset.inputs);
  };

  return (
    <div className="space-y-4">
      <div className="card">
        <div className="card-header flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ClipboardList size={16} className="text-blue-600" />
            <span>Business Inputs — {state.company?.name}</span>
          </div>
          <button onClick={handleResetToPreset} className="btn-ghost text-xs">
            Reset to preset
          </button>
        </div>
        <div className="card-body space-y-6">
          {state.validationWarnings.length > 0 && (
            <div className="space-y-2">
              <div className="text-sm font-semibold text-surface-800 flex items-center gap-2">
                <AlertCircle size={14} className="text-amber-500" />
                Benchmark Calibration Notes
              </div>
              {state.validationWarnings.map(v => (
                <div
                  key={v.metric}
                  className={`p-3 rounded-lg text-xs flex items-start gap-2 ${
                    v.severity === 'critical' ? 'bg-red-50 text-red-700 border border-red-200' :
                    v.severity === 'warning' ? 'bg-amber-50 text-amber-700 border border-amber-200' :
                    'bg-blue-50 text-blue-700 border border-blue-200'
                  }`}
                >
                  {v.severity === 'ok' ? <Info size={14} className="flex-shrink-0 mt-0.5" /> : <AlertTriangle size={14} className="flex-shrink-0 mt-0.5" />}
                  <div>
                    <div className="font-semibold">
                      {v.benchmark.displayName}: {v.value.toFixed(3)} {v.benchmark.unit}
                    </div>
                    <div className="mt-0.5">
                      Benchmark range: {v.benchmark.low}–{v.benchmark.high} {v.benchmark.unit}
                      {!v.isInRange && ` — your value is ${v.deviation > 0 ? 'above' : 'below'} the range by ${Math.abs(v.deviation).toFixed(0)}%`}
                    </div>
                    <div className="mt-0.5 text-[10px] opacity-75">
                      Source: {v.benchmark.source}
                      {v.matchedScope && (
                        <> • Scope: <strong className="capitalize">{v.matchedScope}</strong>{v.fallbackUsed ? ' (fallback)' : ''}</>
                      )}
                      {v.benchmark.observationPeriod && <> • Period: {v.benchmark.observationPeriod}</>}
                    </div>
                    {v.fallbackReason && (
                      <div className="mt-0.5 text-[10px] opacity-80 italic">{v.fallbackReason}</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {SECTIONS.map(section => (
            <div key={section.title}>
              <h3 className="text-sm font-semibold text-surface-700 mb-3">{section.title}</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {section.fields.map(field => {
                  const value = inputs[field.key as keyof BusinessInputs];
                  const isPercent = (field as any).isPercent;
                  const displayValue = isPercent ? (value * 100).toFixed(2) : value.toString();
                  return (
                    <div key={field.key}>
                      <label className="label">{field.label}</label>
                      <div className="relative">
                        <input
                          type="number"
                          step={isPercent ? '0.01' : 'any'}
                          className="input-field pr-8"
                          value={displayValue}
                          onChange={e => {
                            const raw = e.target.value;
                            const num = parseFloat(raw);
                            updateField(field.key as keyof BusinessInputs, isPercent ? (num / 100).toString() : raw);
                          }}
                        />
                        {field.suffix && (
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-surface-400">{field.suffix}</span>
                        )}
                      </div>
                      {(field as any).hint && <div className="text-[10px] text-surface-500 mt-1">{(field as any).hint}</div>}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex justify-end gap-2 sticky bottom-4 z-10">
        <div className="card px-4 py-3 flex items-center gap-3">
          <div className="text-xs text-surface-600">
            <span className="font-medium">All inputs are tagged as</span> <span className="badge badge-user text-[10px]">User Assumption</span>
          </div>
          <button onClick={handleSubmit} className="btn-primary">
            Generate Baseline
            <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
