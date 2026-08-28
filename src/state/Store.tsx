import { createContext, useContext, useReducer, useEffect, ReactNode } from 'react';
import { AppState, AppAction, AppView } from '../types';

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

  // Load from localStorage on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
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
