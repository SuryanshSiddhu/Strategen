import { ReactNode } from 'react';
import { useStore } from '../state/Store';
import { AppView } from '../types';
import {
  Building2,
  ClipboardList,
  BarChart3,
  GitBranch,
  Columns2,
  Activity,
  Sparkles,
  Globe,
  FileText,
  RotateCcw,
} from 'lucide-react';

interface NavStep {
  view: AppView;
  label: string;
  icon: React.ComponentType<{ size?: number | string; className?: string }>;
  enabled: (state: any) => boolean;
}

const NAV_STEPS: NavStep[] = [
  { view: 'setup', label: 'Company', icon: Building2, enabled: () => true },
  { view: 'inputs', label: 'Business Inputs', icon: ClipboardList, enabled: (s) => !!s.company },
  { view: 'baseline', label: 'Baseline', icon: BarChart3, enabled: (s) => !!s.inputs && !!s.baseline },
  { view: 'scenarios', label: 'Scenarios', icon: GitBranch, enabled: (s) => !!s.baseline },
  { view: 'compare', label: 'Compare', icon: Columns2, enabled: (s) => s.scenarios.length > 0 },
  { view: 'sensitivity', label: 'Sensitivity', icon: Activity, enabled: (s) => !!s.selectedScenarioId },
  { view: 'ai', label: 'AI Insights', icon: Sparkles, enabled: (s) => !!s.selectedScenarioId },
  { view: 'market', label: 'Market & Macro', icon: Globe, enabled: () => true },
  { view: 'report', label: 'Report', icon: FileText, enabled: (s) => s.scenarios.length > 0 },
];

export default function Layout({ children }: { children: ReactNode }) {
  const { state, dispatch } = useStore();

  const handleReset = () => {
    if (confirm('Reset all data and start over?')) {
      dispatch({ type: 'RESET' });
    }
  };

  return (
    <div className="min-h-screen bg-surface-50">
      {/* Top header */}
      <header className="bg-white border-b border-surface-200 sticky top-0 z-20">
        <div className="max-w-[1400px] mx-auto px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center">
              <Sparkles size={18} className="text-white" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-surface-900 leading-tight">Strategen</h1>
              <p className="text-xs text-surface-500 leading-tight">AI explains. The model calculates.</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {state.company && (
              <div className="text-right hidden sm:block">
                <div className="text-sm font-medium text-surface-800">{state.company.name}</div>
                <div className="text-xs text-surface-500">
                  <span className="capitalize">{state.company.industry.replace('_', ' ')}</span>
                  {state.company.market ? ` • ${state.company.market}` : ''}
                  {` • ${state.company.currency} • ${state.company.period}`}
                </div>
              </div>
            )}
            <button onClick={handleReset} className="btn-ghost" title="Reset all data">
              <RotateCcw size={14} />
              <span className="hidden sm:inline">Reset</span>
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[1400px] mx-auto px-6 py-6 flex gap-6">
        {/* Sidebar nav */}
        <nav className="w-52 flex-shrink-0 hidden md:block">
          <div className="card overflow-hidden sticky top-20">
            <div className="py-2">
              {NAV_STEPS.map((step, idx) => {
                const enabled = step.enabled(state);
                const active = state.view === step.view;
                const Icon = step.icon;
                return (
                  <button
                    key={step.view}
                    onClick={() => enabled && dispatch({ type: 'SET_VIEW', payload: step.view })}
                    disabled={!enabled}
                    className={`w-full flex items-center gap-3 px-4 py-2.5 text-sm transition-colors text-left ${
                      active
                        ? 'bg-blue-50 text-blue-700 font-medium border-l-2 border-blue-600'
                        : enabled
                        ? 'text-surface-700 hover:bg-surface-50'
                        : 'text-surface-300 cursor-not-allowed'
                    }`}
                  >
                    <span className={`w-5 h-5 rounded-full flex items-center justify-center text-xs ${
                      active ? 'bg-blue-600 text-white' : 'bg-surface-100 text-surface-500'
                    }`}>
                      {idx + 1}
                    </span>
                    <Icon size={14} className={active ? 'text-blue-600' : ''} />
                    <span>{step.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-4 card p-4 text-xs text-surface-600">
            <div className="font-semibold text-surface-800 mb-1.5">Architecture</div>
            <p className="leading-relaxed">Every number displayed is produced by the deterministic simulation engine. The AI layer can only consume structured engine outputs — it never invents a financial figure.</p>
          </div>
        </nav>

        {/* Main content */}
        <main className="flex-1 min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
}
