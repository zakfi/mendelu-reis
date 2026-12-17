import React from 'react';
import { Layout } from './components/Layout';
import { LoginScreen } from './components/LoginScreen';
import { AppProvider, useApp } from './context/AppContext';
import { ExamsPage } from './pages/ExamsPage';
import { FilesPage } from './pages/FilesPage';
import { PeoplePage } from './pages/PeoplePage';
import { SchedulePage } from './pages/SchedulePage';
import { SubjectsPage } from './pages/SubjectsPage';
import { SubmissionsPage } from './pages/SubmissionsPage';

function AppShell() {
  const { user, loadingAuth, tab } = useApp();

  if (loadingAuth) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm">
          <span className="w-4 h-4 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin" />
          Připojuji k IS MENDELU…
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  return (
    <Layout>
      {tab === 'schedule' && <SchedulePage />}
      {tab === 'exams' && <ExamsPage />}
      {tab === 'subjects' && <SubjectsPage />}
      {tab === 'files' && <FilesPage />}
      {tab === 'submissions' && <SubmissionsPage />}
      {tab === 'people' && <PeoplePage />}
    </Layout>
  );
}

export function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
