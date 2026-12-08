import { WarningCircle } from '@phosphor-icons/react';
import { Navbar } from './components/Navbar';
import { ToastStack } from './components/ToastStack';
import { UploadModal } from './components/UploadModal';
import { DashboardPage } from './pages/DashboardPage';
import { GoalsPage } from './pages/GoalsPage';
import { InsightsPage } from './pages/InsightsPage';
import { LandingPage } from './pages/LandingPage';
import { ModelPage } from './pages/ModelPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { useWorkspace, WorkspaceProvider } from './state/workspace';

function AppShell() {
  const { page, error, refreshState } = useWorkspace();

  return (
    <div className="min-h-dvh bg-[var(--ground)] text-[var(--ink)]">
      <Navbar />

      {error && (
        <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 lg:px-8">
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--ink)]"
          >
            <div className="flex items-center gap-2.5">
              <WarningCircle size={18} weight="regular" className="shrink-0 text-[var(--danger)]" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => void refreshState()}
              className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm font-medium text-[var(--ink)] transition-colors duration-200 hover:bg-[var(--subtle)]"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      <main>
        {page === 'landing' && <LandingPage />}
        {page === 'dashboard' && <DashboardPage />}
        {page === 'transactions' && <TransactionsPage />}
        {page === 'insights' && <InsightsPage />}
        {page === 'goals' && <GoalsPage />}
        {page === 'model' && <ModelPage />}
      </main>

      <UploadModal />
      <ToastStack />
    </div>
  );
}

export function App() {
  return (
    <WorkspaceProvider>
      <AppShell />
    </WorkspaceProvider>
  );
}

export default App;
