import { useEffect, useState } from 'react';
import { useStore, useAutoNav } from '../../state/Store';
import { nanoid } from 'nanoid';
import { Industry, Currency, Company, Scenario, SimulationResult, SensitivityResult, RecommendationScore, Risk } from '../../types';
import { INDUSTRY_LIST } from '../../data/industries';
import {
  SUPPORTED_COUNTRIES,
  formatPrimaryMarket,
  getCountryByCode,
  validatePrimaryMarketInput,
} from '../../data/markets';
import { runBaselineModel, runScenarioSimulation, validateInputsAgainstBenchmarks } from '../../engine/baseline';
import { runSensitivityAnalysis } from '../../engine/sensitivity';
import { computeRecommendationScore } from '../../engine/scoring';
import { generateRisks } from '../../engine/risks';
import { Building2, ArrowRight, Truck, Cloud, AlertTriangle, MapPin, Globe } from 'lucide-react';

export default function SetupPage() {
  const { state, dispatch } = useStore();
  const nav = useAutoNav();
  const existing = state.company;

  const [step, setStep] = useState<'industry' | 'company'>(existing ? 'company' : 'industry');
  const [selectedIndustry, setSelectedIndustry] = useState<Industry | null>(existing?.industry ?? null);
  const [companyName, setCompanyName] = useState(existing?.name ?? '');
  const [countryCode, setCountryCode] = useState(existing?.countryCode ?? 'IND');
  const [city, setCity] = useState(existing?.city ?? '');
  const [currency, setCurrency] = useState<Currency>(existing?.currency ?? 'INR');
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (existing) {
      setSelectedIndustry(existing.industry);
      setCompanyName(existing.name);
      setCountryCode(existing.countryCode ?? '');
      setCity(existing.city ?? '');
      setCurrency(existing.currency);
    }
  }, [existing?.id]);

  const selectedCountry = getCountryByCode(countryCode);
  const isAmbiguousLegacy =
    existing &&
    (existing.marketResolutionStatus === 'ambiguous' || existing.marketResolutionStatus === 'unknown') &&
    !existing.countryCode;

  const handleCountryChange = (nextCode: string) => {
    setCountryCode(nextCode);
    setErrors((prev) => ({ ...prev, countryCode: '' }));
    const info = getCountryByCode(nextCode);
    if (info && !existing) {
      setCurrency(info.defaultCurrency);
    }
  };

  const handleIndustrySelect = (ind: Industry) => {
    setSelectedIndustry(ind);
    if (!existing && !countryCode) {
      setCountryCode(ind === 'food_delivery' ? 'IND' : 'USA');
      setCurrency(ind === 'food_delivery' ? 'INR' : 'USD');
    }
  };

  const handleContinue = () => {
    if (step === 'industry' && selectedIndustry) {
      setStep('company');
      return;
    }
    if (step === 'company' && selectedIndustry) {
      const validation = validatePrimaryMarketInput({
        companyName,
        countryCode,
        city,
      });
      if (!validation.valid) {
        setErrors(validation.errors);
        return;
      }

      const info = getCountryByCode(countryCode)!;
      const market = formatPrimaryMarket(city, info.name);
      const company: Company = {
        id: existing?.id ?? nanoid(8),
        name: companyName.trim(),
        industry: selectedIndustry,
        market,
        country: info.name,
        countryCode: info.code,
        region: info.region,
        city: city.trim() || undefined,
        currency,
        period: existing?.period ?? new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
        marketResolutionStatus: 'exact',
      };

      dispatch({ type: 'SET_COMPANY', payload: company });

      // If updating an existing company that already has inputs, recompute deterministic outputs & warnings
      if (state.inputs && existing?.industry === selectedIndustry) {
        const marketContext = {
          countryCode: company.countryCode,
          country: company.country,
          region: company.region,
          currency: company.currency,
        };
        const baseline = runBaselineModel(state.inputs, selectedIndustry, 'Base', marketContext);
        const warnings = validateInputsAgainstBenchmarks(state.inputs, selectedIndustry, marketContext);
        dispatch({ type: 'SET_BASELINE', payload: baseline });
        dispatch({ type: 'SET_VALIDATION_WARNINGS', payload: warnings });

        if (state.scenarios.length > 0) {
          const results: Record<string, SimulationResult> = {};
          const sensitivityResults: Record<string, SensitivityResult> = {};
          const scores: Record<string, RecommendationScore> = {};
          const risks: Record<string, Risk[]> = {};

          for (const scenario of state.scenarios as Scenario[]) {
            results[scenario.id] = runScenarioSimulation({
              baseline: state.inputs,
              industry: selectedIndustry,
              scenarioType: scenario.type,
              caseType: scenario.caseType,
              variableChanges: scenario.variableChanges,
              scenarioId: scenario.id,
              marketContext,
            });
          }
          for (const scenario of state.scenarios as Scenario[]) {
            const res = results[scenario.id];
            const sens = runSensitivityAnalysis({
              scenarioInputs: state.inputs,
              scenarioType: scenario.type,
              industry: selectedIndustry,
              scenarioId: scenario.id,
              caseType: scenario.caseType,
              variableChanges: scenario.variableChanges,
              marketContext,
            });
            const score = computeRecommendationScore(scenario, res, baseline, results);
            sensitivityResults[scenario.id] = sens;
            scores[scenario.id] = score;
            risks[scenario.id] = generateRisks(scenario.id, res, sens, score, {
              currency: company.currency,
              industry: selectedIndustry,
            });
            dispatch({ type: 'SET_RESULT', payload: { scenarioId: scenario.id, result: res } });
            dispatch({ type: 'SET_SENSITIVITY', payload: { scenarioId: scenario.id, result: sens } });
            dispatch({ type: 'SET_SCORE', payload: { scenarioId: scenario.id, score } });
            dispatch({ type: 'SET_RISKS', payload: { scenarioId: scenario.id, risks: risks[scenario.id] } });
          }
        }
      }

      nav(state.inputs && existing?.industry === selectedIndustry ? 'baseline' : 'inputs');
    }
  };

  return (
    <div className="max-w-2xl mx-auto">
      <div className="card">
        <div className="card-header flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Building2 size={16} className="text-blue-600" />
            <span>{existing ? 'Company & Market Profile' : 'Company Setup'}</span>
          </div>
          {existing && (
            <span className="badge bg-blue-50 text-blue-700 border border-blue-200 text-[10px]">
              Editing saved profile
            </span>
          )}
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
                      onClick={() => handleIndustrySelect(preset.id)}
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
                <div className="section-title mb-1">Company Details & Primary Market</div>
                <p className="text-sm text-surface-500">
                  Select your primary operating country and city/region. This drives World Bank macro data, regional benchmark lookup, and currency formatting across Strategen.
                </p>
              </div>

              {isAmbiguousLegacy && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
                  <AlertTriangle size={14} className="mt-0.5 flex-shrink-0 text-amber-600" />
                  <div>
                    <strong>Country confirmation needed:</strong> Your saved market string (<em>{existing.market}</em>) could not be mapped unambiguously to a country code. Please select the correct country below.
                  </div>
                </div>
              )}

              <div className="space-y-4">
                <div>
                  <label className="label">Company Name</label>
                  <input
                    type="text"
                    className={`input-field ${errors.companyName ? 'border-red-400 focus:border-red-500' : ''}`}
                    placeholder={INDUSTRY_LIST.find(p => p.id === selectedIndustry)?.exampleCompany || 'Enter company name'}
                    value={companyName}
                    onChange={e => {
                      setCompanyName(e.target.value);
                      setErrors((prev) => ({ ...prev, companyName: '' }));
                    }}
                    autoFocus
                  />
                  {errors.companyName && (
                    <div className="text-xs text-red-600 mt-1">{errors.companyName}</div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="label flex items-center gap-1">
                      <Globe size={12} className="text-surface-400" />
                      Country (Primary Market)
                    </label>
                    <select
                      className={`input-field ${errors.countryCode ? 'border-red-400 focus:border-red-500' : ''}`}
                      value={countryCode}
                      onChange={e => handleCountryChange(e.target.value)}
                    >
                      <option value="">Select a country...</option>
                      {SUPPORTED_COUNTRIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.name} ({c.code}) — {c.region}
                        </option>
                      ))}
                    </select>
                    {errors.countryCode && (
                      <div className="text-xs text-red-600 mt-1">{errors.countryCode}</div>
                    )}
                  </div>

                  <div>
                    <label className="label flex items-center gap-1">
                      <MapPin size={12} className="text-surface-400" />
                      City or Region (optional)
                    </label>
                    <input
                      type="text"
                      className={`input-field ${errors.city ? 'border-red-400 focus:border-red-500' : ''}`}
                      placeholder={
                        selectedCountry
                          ? `e.g., ${selectedCountry.exampleCities.slice(0, 2).join(', ')}`
                          : 'e.g., Mumbai, London, New York'
                      }
                      value={city}
                      onChange={e => {
                        setCity(e.target.value);
                        setErrors((prev) => ({ ...prev, city: '' }));
                      }}
                    />
                    {errors.city && (
                      <div className="text-xs text-red-600 mt-1">{errors.city}</div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                  <div className="flex flex-col justify-end">
                    <div className="p-2.5 bg-blue-50/70 rounded-lg border border-blue-200 text-xs text-blue-900">
                      <div className="font-medium">
                        Resolved Market: {selectedCountry ? formatPrimaryMarket(city, selectedCountry.name) : 'Not selected'}
                      </div>
                      {selectedCountry && (
                        <div className="text-[11px] text-blue-700 mt-0.5">
                          Macro source: {selectedCountry.supportsFredLocal ? 'FRED (U.S.) + World Bank' : `World Bank (${selectedCountry.code})`} • Region: {selectedCountry.region}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="p-3 bg-surface-50 rounded-lg border border-surface-200 text-xs text-surface-600">
                  <span className="font-medium text-surface-700">Currency & benchmark note:</span> Currency selection controls display formatting and keeps monetary values strictly separate — Strategen never silently converts INR, USD, EUR, or GBP inside the simulation engine. Where country-specific benchmarks are not yet verified, Strategen clearly discloses the industry-wide fallback.
                </div>
              </div>
            </>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-surface-100">
            {step === 'company' ? (
              <button onClick={() => setStep('industry')} className="btn-ghost">
                ← Change Industry
              </button>
            ) : <div />}
            <button
              onClick={handleContinue}
              disabled={step === 'industry' ? !selectedIndustry : !companyName.trim() || !countryCode}
              className="btn-primary"
            >
              {step === 'industry'
                ? 'Continue'
                : existing && state.inputs && existing.industry === selectedIndustry
                ? 'Save Market & Update Baseline'
                : 'Proceed to Inputs'}
              <ArrowRight size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
