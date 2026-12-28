import { Loader2 } from 'lucide-react';
import { Layout } from '@/components/Layout';
import { LoginScreen } from '@/components/LoginScreen';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AlertsProvider } from '@/context/AlertsContext';
import { AppProvider, useApp } from '@/context/AppContext';
import { AdminPage } from '@/pages/AdminPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { ExamsPage } from '@/pages/ExamsPage';
import { FilesPage } from '@/pages/FilesPage';
import { PeoplePage } from '@/pages/PeoplePage';
import { SchedulePage } from '@/pages/SchedulePage';
import { SubjectsPage } from '@/pages/SubjectsPage';
import { SubmissionsPage } from '@/pages/SubmissionsPage';

function AppShell() {
  const { user, loadingAuth, tab, theme } = useApp();

  return (
    <>
      {loadingAuth ? (
        <div className="min-h-screen bg-background text-muted-foreground flex items-center justify-center">
          <div className="flex items-center gap-2.5 text-sm">
            <Loader2 className="size-4 animate-spin text-primary" />
            <span>Připojuji k IS MENDELU…</span>
          </div>
        </div>
      ) : !user ? (
        <LoginScreen />
      ) : (
        <Layout>
          {tab === 'dashboard' && <DashboardPage />}
          {tab === 'schedule' && <SchedulePage />}
          {tab === 'exams' && <ExamsPage />}
          {tab === 'subjects' && <SubjectsPage />}
          {tab === 'files' && <FilesPage />}
          {tab === 'submissions' && <SubmissionsPage />}
          {tab === 'people' && <PeoplePage />}
          {tab === 'admin' && <AdminPage />}
        </Layout>
      )}
      <Toaster theme={theme} position="bottom-right" />
    </>
  );
}

export function App() {
  return (
    <TooltipProvider>
      <AppProvider>
        <AlertsProvider>
          <AppShell />
        </AlertsProvider>
      </AppProvider>
    </TooltipProvider>
  );
}
