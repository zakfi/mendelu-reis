import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { UserSessionInfo } from '@shared/types';
import { api, setUnauthorizedHandler } from '@/api/client';

export type NavTab = 'schedule' | 'exams' | 'subjects' | 'files' | 'submissions' | 'people';

interface AppContextValue {
  user: UserSessionInfo | null;
  loadingAuth: boolean;
  setUser: (u: UserSessionInfo | null) => void;
  logout: () => Promise<void>;
  switchStudy: (studiumId: string) => Promise<void>;

  tab: NavTab;
  setTab: (t: NavTab) => void;

  selectedSubjectId: string | null;
  openSubject: (subjectId: string) => void;
  clearSelectedSubject: () => void;

  selectedPersonId: string | null;
  openPerson: (personId: string) => void;
  clearSelectedPerson: () => void;

  selectedFolderId: string | null;
  openFolder: (folderId: string) => void;

  examAvailableCount: number;
  setExamAvailableCount: (n: number) => void;
  openSubmissionsCount: number;
  setOpenSubmissionsCount: (n: number) => void;

  theme: 'dark' | 'light';
  toggleTheme: () => void;

  pushToast: (kind: 'success' | 'error' | 'info', message: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserSessionInfo | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [tab, setTab] = useState<NavTab>('schedule');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [examAvailableCount, setExamAvailableCount] = useState(0);
  const [openSubmissionsCount, setOpenSubmissionsCount] = useState(0);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('reis-theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem('reis-theme', theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const pushToast = useCallback((kind: 'success' | 'error' | 'info', message: string) => {
    if (kind === 'success') toast.success(message);
    else if (kind === 'error') toast.error(message);
    else toast.info(message);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      toast.error('Relace v IS MENDELU vypršela. Přihlas se prosím znovu.');
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    api
      .me()
      .then((res) => {
        if ('authenticated' in res && res.authenticated) {
          setUser(res as UserSessionInfo);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingAuth(false));
  }, []);

  // Gentle keep-alive every 12 minutes while app is open to keep IS session & sliding cookie fresh
  useEffect(() => {
    if (!user || user.demo) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        api.me().catch(() => {});
      }
    }, 1000 * 60 * 12);
    return () => window.clearInterval(timer);
  }, [user]);

  const logout = useCallback(async () => {
    await api.logout().catch(() => {});
    setUser(null);
    setTab('schedule');
    toast.info('Byl jsi odhlášen.');
  }, []);

  const switchStudy = useCallback(async (studiumId: string) => {
    try {
      const updated = await api.switchStudy(studiumId);
      setUser(updated);
      toast.success(`Přepnuto na studium: ${updated.activeStudy.programme}`);
    } catch (err) {
      toast.error((err as Error).message);
    }
  }, []);

  const openSubject = useCallback((subjectId: string) => {
    setSelectedSubjectId(subjectId);
    setTab('subjects');
  }, []);

  const openPerson = useCallback((personId: string) => {
    setSelectedPersonId(personId);
    setTab('people');
  }, []);

  const openFolder = useCallback((folderId: string) => {
    setSelectedFolderId(folderId);
    setTab('files');
  }, []);

  return (
    <AppContext.Provider
      value={{
        user,
        loadingAuth,
        setUser,
        logout,
        switchStudy,
        tab,
        setTab,
        selectedSubjectId,
        openSubject,
        clearSelectedSubject: () => setSelectedSubjectId(null),
        selectedPersonId,
        openPerson,
        clearSelectedPerson: () => setSelectedPersonId(null),
        selectedFolderId,
        openFolder,
        examAvailableCount,
        setExamAvailableCount,
        openSubmissionsCount,
        setOpenSubmissionsCount,
        theme,
        toggleTheme,
        pushToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
