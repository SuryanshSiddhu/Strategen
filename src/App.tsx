import { useStore, useAutoNav } from './state/Store';
import { AppView } from './types';
import Layout from './components/Layout';
import SetupPage from './components/pages/SetupPage';
import InputsPage from './components/pages/InputsPage';
import BaselinePage from './components/pages/BaselinePage';
import ScenariosPage from './components/pages/ScenariosPage';
import ComparePage from './components/pages/ComparePage';
import SensitivityPage from './components/pages/SensitivityPage';
import AIPage from './components/pages/AIPage';
import MarketMacroPage from './components/pages/MarketMacroPage';
import ReportPage from './components/pages/ReportPage';

export default function App() {
  const { state } = useStore();

  const renderPage = () => {
    switch (state.view) {
      case 'setup': return <SetupPage />;
      case 'inputs': return <InputsPage />;
      case 'baseline': return <BaselinePage />;
      case 'scenarios': return <ScenariosPage />;
      case 'compare': return <ComparePage />;
      case 'sensitivity': return <SensitivityPage />;
      case 'ai': return <AIPage />;
      case 'market': return <MarketMacroPage />;
      case 'report': return <ReportPage />;
      default: return <SetupPage />;
    }
  };

  return (
    <Layout>
      {renderPage()}
    </Layout>
  );
}
