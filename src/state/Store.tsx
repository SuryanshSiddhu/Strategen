import { createContext, useContext, useReducer, useEffect, ReactNode } from 'react';
import { AppState, AppAction, AppView, Company, Scenario, SimulationResult, SensitivityResult, RecommendationScore, Risk } from '../types';
import { runBaselineModel, runScenarioSimulation, validateInputsAgainstBenchmarks } from '../engine/baseline';
import { runSensitivityAnalysis } from '../engine/sensitivity';
import { computeRecommendationScore } from '../engine/scoring';
import { generateRisks } from '../engine/risks';
import { getCountryByCode, resolveCountryFromMarketInput, formatPrimaryMarket } from '../data/markets';

function migrateLegacyCompany(company: Company): Company {
  if (company.countryCode) {
    const info = getCountryByCode(company.countryCode);
    if (info) {
      return {
        ...company,
        country: company.country || info.name,
        countryCode: info.code,
        region: company.region || info.region,
        market: formatPrimaryMarket(company.city, info.name, company.market),
        marketResolutionStatus: 'exact',
      };
    }
  }
  const resolved = resolveCountryFromMarketInput(company.market);
  if (resolved.status === 'exact' && resolved.country) {
    return {
      ...company,
      country: resolved.country.name,
      countryCode: resolved.country.code,
      region: resolved.country.region,
      city: company.city || resolved.city,
      market: formatPrimaryMarket(company.city || resolved.city, resolved.country.name, company.market),
      marketResolutionStatus: 'exact',
    };
  }
  return {
    ...company,
    city: company.city || resolved.city,
    marketResolutionStatus: resolved.status,
  };
}

const initialState: AppState = {
  view: 'setup',
  company: null,
  inputs: null,
  baseline: null,
  scenarios: [],
  results: {},
  sensitivityResults: {},
  scores: {},
  risks: {},
  selectedScenarioId: null,
  compareScenarioIds: [],
  validationWarnings: [],
};

function reducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'SET_VIEW':
      return { ...state, view: action.payload };
    case 'SET_COMPANY':
      return { ...state, company: action.payload };
    case 'SET_INPUTS':
      return { ...state, inputs: action.payload };
    case 'SET_BASELINE':
      return { ...state, baseline: action.payload };
    case 'ADD_SCENARIO':
      return { ...state, scenarios: [...state.scenarios, action.payload] };
    case 'UPDATE_SCENARIO':
      return {
        ...state,
        scenarios: state.scenarios.map(s => (s.id === action.payload.id ? action.payload : s)),
      };
    case 'DELETE_SCENARIO':
      return {
        ...state,
        scenarios: state.scenarios.filter(s => s.id !== action.payload),
        results: Object.fromEntries(Object.entries(state.results).filter(([k]) => k !== action.payload)),
        sensitivityResults: Object.fromEntries(Object.entries(state.sensitivityResults).filter(([k]) => k !== action.payload)),
        scores: Object.fromEntries(Object.entries(state.scores).filter(([k]) => k !== action.payload)),
        risks: Object.fromEntries(Object.entries(state.risks).filter(([k]) => k !== action.payload)),
        selectedScenarioId: state.selectedScenarioId === action.payload ? null : state.selectedScenarioId,
        compareScenarioIds: state.compareScenarioIds.filter(id => id !== action.payload),
      };
    case 'SET_RESULT':
      return {
        ...state,
        results: { ...state.results, [action.payload.scenarioId]: action.payload.result },
      };
    case 'SET_SENSITIVITY':
      return {
        ...state,
        sensitivityResults: { ...state.sensitivityResults, [action.payload.scenarioId]: action.payload.result },
      };
    case 'SET_SCORE':
      return {
        ...state,
        scores: { ...state.scores, [action.payload.scenarioId]: action.payload.score },
      };
    case 'SET_RISKS':
      return {
        ...state,
        risks: { ...state.risks, [action.payload.scenarioId]: action.payload.risks },
      };
    case 'SELECT_SCENARIO':
      return { ...state, selectedScenarioId: action.payload };
    case 'SET_COMPARE_SCENARIOS':
      return { ...state, compareScenarioIds: action.payload };
    case 'SET_VALIDATION_WARNINGS':
      return { ...state, validationWarnings: action.payload };
    case 'LOAD_STATE':
      return { ...state, ...action.payload };
    case 'RESET':
      return initialState;
    default:
      return state;
  }
}

const STORAGE_KEY = 'strategen-v1';

interface StoreContextType {
  state: AppState;
  dispatch: React.Dispatch<AppAction>;
}

const StoreContext = createContext<StoreContextType | undefined>(undefined);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);

  // Load from localStorage on mount: migrate legacy Company profiles and recompute deterministic outputs
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<AppState>;
        if (parsed.company) {
          parsed.company = migrateLegacyCompany(parsed.company);
        }
        if (parsed.company && parsed.inputs) {
          const marketContext = {
            countryCode: parsed.company.countryCode,
            country: parsed.company.country,
            region: parsed.company.region,
            currency: parsed.company.currency,
          };
          const baseline = runBaselineModel(parsed.inputs, parsed.company.industry, 'Base', marketContext);
          parsed.baseline = baseline;
          parsed.validationWarnings = validateInputsAgainstBenchmarks(
            parsed.inputs,
            parsed.company.industry,
            marketContext
          );

          if (Array.isArray(parsed.scenarios)) {
            const results: Record<string, SimulationResult> = {};
            const sensitivityResults: Record<string, SensitivityResult> = {};
            const scores: Record<string, RecommendationScore> = {};
            const risks: Record<string, Risk[]> = {};

            for (const scenario of parsed.scenarios as Scenario[]) {
              results[scenario.id] = runScenarioSimulation({
                baseline: parsed.inputs,
                industry: parsed.company.industry,
                scenarioType: scenario.type,
                caseType: scenario.caseType,
                variableChanges: scenario.variableChanges,
                scenarioId: scenario.id,
                marketContext,
              });
            }

            for (const scenario of parsed.scenarios as Scenario[]) {
              const res = results[scenario.id];
              const sens = runSensitivityAnalysis({
                scenarioInputs: parsed.inputs,
                scenarioType: scenario.type,
                industry: parsed.company.industry,
                scenarioId: scenario.id,
                caseType: scenario.caseType,
                variableChanges: scenario.variableChanges,
                marketContext,
              });
              const score = computeRecommendationScore(scenario, res, baseline, results);
              sensitivityResults[scenario.id] = sens;
              scores[scenario.id] = score;
              risks[scenario.id] = generateRisks(scenario.id, res, sens, score, {
                currency: parsed.company.currency,
                industry: parsed.company.industry,
              });
            }

            parsed.results = results;
            parsed.sensitivityResults = sensitivityResults;
            parsed.scores = scores;
            parsed.risks = risks;
          }
        }
        dispatch({ type: 'LOAD_STATE', payload: parsed });
      }
    } catch (err) {
      console.warn('Failed to load saved state:', err);
    }
  }, []);

  // Persist to localStorage on changes
  useEffect(() => {
    try {
      const persistable = {
        company: state.company,
        inputs: state.inputs,
        baseline: state.baseline,
        scenarios: state.scenarios,
        results: state.results,
        sensitivityResults: state.sensitivityResults,
        scores: state.scores,
        risks: state.risks,
        selectedScenarioId: state.selectedScenarioId,
        compareScenarioIds: state.compareScenarioIds,
        validationWarnings: state.validationWarnings,
        view: state.view,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(persistable));
    } catch (err) {
      console.warn('Failed to save state:', err);
    }
  }, [state]);

  return (
    <StoreContext.Provider value={{ state, dispatch }}>
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used within StoreProvider');
  return ctx;
}

export function useAutoNav() {
  const { state, dispatch } = useStore();
  return (view: AppView) => dispatch({ type: 'SET_VIEW', payload: view });
}
