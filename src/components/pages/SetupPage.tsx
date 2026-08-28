import { useState } from 'react';
import { useStore, useAutoNav } from '../../state/Store';
import { nanoid } from 'nanoid';
import { Industry, Currency, Company, BusinessInputs } from '../../types';
import { INDUSTRY_LIST } from '../../data/industries';
import { Building2, ArrowRight, Truck, Cloud } from 'lucide-react';

export default function SetupPage() {
  const { dispatch } = useStore();
  const nav = useAutoNav();
  const [step, setStep] = useState<'industry' | 'company'>('industry');
  const [selectedIndustry, setSelectedIndustry] = useState<Industry | null>(null);
  const [companyName, setCompanyName] = useState('');
  const [market, setMarket] = useState('');
  const [currency, setCurrency] = useState<Currency>('INR');

  const handleContinue = () => {
    if (step === 'industry' && selectedIndustry) {
      setStep('company');
    } else if (step === 'company' && companyName.trim()) {
      const company: Company = {
        id: nanoid(8),
        name: companyName.trim(),
        industry: selectedIndustry!,
        market: market.trim() || 'Domestic',
        currency,
        period: new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
      };
      dispatch({ type: 'SET_COMPANY', payload: company });
      nav('inputs');
    }
  };

  return (
    <div className="max-w-2xl mx-auto">
      <div className="card">
        <div className="card-header flex items-center gap-2">
          <Building2 size={16} className="text-blue-600" />
          <span>Company Setup</span>
        </div>
        <div className="card-body space-y-6">
          {step === 'industry' ? (
            <>
              <div>
                <div className="section-title mb-1">Select Industry</div>
                <p className="text-sm text-surface-500">Choose the industry that matches your business model. This loads the appropriate benchmark library for calibration.</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {INDUSTRY_LIST.map(preset => {
                  const Icon = preset.id === 'food_delivery' ? Truck : Cloud;
                  return (
                    <button
                      key={preset.id}
                      onClick={() => setSelectedIndustry(preset.id)}
                      className={`text-left p-4 rounded-xl border-2 transition-all ${
                        selectedIndustry === preset.id
                          ? 'border-blue-500 bg-blue-50 ring-2 ring-blue-200'
                          : 'border-surface-200 hover:border-surface-300 hover:bg-surface-50'
                      }`}
                    >
                      <div className="flex items-center gap-3 mb-2">
                        <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                          preset.id === 'food_delivery' ? 'bg-orange-100 text-orange-600' : 'bg-indigo-100 text-indigo-600'
                        }`}>
                          <Icon size={20} />
                        </div>
                        <div>
                          <div className="font-semibold text-surface-900">{preset.name}</div>
                          <div className="text-xs text-surface-500">{preset.exampleCompany} — example</div>
                        </div>
                      </div>
                      <p className="text-xs text-surface-600 leading-relaxed">{preset.description}</p>
                    </button>
                  );
                })}
              </div>
              <div className="bg-surface-50 rounded-lg p-3 text-xs text-surface-600 border border-surface-200">
                <span className="font-medium text-surface-700">Platform note:</span> Launch scope covers 2 industries. Additional industries (Retail, Healthcare, Logistics) are documented as post-launch extensions — each requires sourcing a new benchmark library.
              </div>
            </>
          ) : (
            <>
              <div>
                <div className="section-title mb-1">Company Details</div>
                <p className="text-sm text-surface-500">Enter your company information. You can use a real company name or a fictional example for testing.</p>
              </div>
              <div className="space-y-4">
                <div>
                  <label className="label">Company Name</label>
                  <input
                    type="text"
                    className="input-field"
                    placeholder={INDUSTRY_LIST.find(p => p.id === selectedIndustry)?.exampleCompany || 'Enter company name'}
                    value={companyName}
                    onChange={e => setCompanyName(e.target.value)}
                    autoFocus
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="label">Primary Market</label>
                    <input
                      type="text"
                      className="input-field"
                      placeholder="e.g., Mumbai, India"
                      value={market}
                      onChange={e => setMarket(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="label">Currency</label>
                    <select
                      className="input-field"
                      value={currency}
                      onChange={e => setCurrency(e.target.value as Currency)}
                    >
                      <option value="INR">₹ INR — Indian Rupee</option>
                      <option value="USD">$ USD — US Dollar</option>
                      <option value="EUR">€ EUR — Euro</option>
                      <option value="GBP">£ GBP — British Pound</option>
                    </select>
                  </div>
                </div>
                <div className="p-3 bg-surface-50 rounded-lg border border-surface-200 text-xs text-surface-600">
                  <span className="font-medium text-surface-700">Currency note:</span> Currency selection affects display format only. The benchmark library uses USD as the reference currency for cross-industry comparison. INR values are entered in absolute terms; USD/EUR/GBP are shown as-is.
                </div>
              </div>
            </>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-surface-100">
            {step === 'company' ? (
              <button onClick={() => setStep('industry')} className="btn-ghost">
                ← Back
              </button>
            ) : <div />}
            <button
              onClick={handleContinue}
              disabled={step === 'industry' ? !selectedIndustry : !companyName.trim()}
              className="btn-primary"
            >
              {step === 'industry' ? 'Continue' : 'Proceed to Inputs'}
              <ArrowRight size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
