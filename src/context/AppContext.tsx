import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { UserSessionInfo } from '@shared/types';
import { api, setUnauthorizedHandler } from '../api/client';

export type NavTab = 'schedule' | 'exams' | 'subjects' | 'files' | 'submissions' | 'people';

export interface ToastItem {
  id: string;
  kind: 'success' | 'error' | 'info';
  message: string;
}

interface AppContextValue {
  user: UserSessionInfo | null;
  loadingAuth: boolean;
  setUser: (u: UserSessionInfo | null) => void;
  logout: () => Promise<void>;
  switchStudy: (studiumId: string) => Promise<void>;

  tab: NavTab;
  setTab: (t: NavTab) => void;

  // Deep-link helpers across modules
  selectedSubjectId: string | null;
  openSubject: (subjectId: string) => void;
  clearSelectedSubject: () => void;

  selectedPersonId: string | null;
  openPerson: (personId: string) => void;
  clearSelectedPerson: () => void;

  selectedFolderId: string | null;
  openFolder: (folderId: string) => void;

  // Badge counts
  examAvailableCount: number;
  setExamAvailableCount: (n: number) => void;
  openSubmissionsCount: number;
  setOpenSubmissionsCount: (n: number) => void;

  // Theme
  theme: 'dark' | 'light';
  toggleTheme: () => void;

  // Toasts
  toasts: ToastItem[];
  pushToast: (kind: ToastItem['kind'], message: string) => void;
  dismissToast: (id: string) => void;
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
  const [toasts, setToasts] = useState<ToastItem[]>([]);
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

  const pushToast = useCallback((kind: ToastItem['kind'], message: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      pushToast('error', 'Relace v IS MENDELU vypršela. Přihlas se prosím znovu.');
    });
    return () => setUnauthorizedHandler(null);
  }, [pushToast]);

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

  const logout = useCallback(async () => {
    await api.logout().catch(() => {});
    setUser(null);
    setTab('schedule');
    pushToast('info', 'Byl jsi odhlášen.');
  }, [pushToast]);

  const switchStudy = useCallback(
    async (studiumId: string) => {
      try {
        const updated = await api.switchStudy(studiumId);
        setUser(updated);
        pushToast('success', `Přepnuto na studium: ${updated.activeStudy.programme}`);
      } catch (err) {
        pushToast('error', (err as Error).message);
      }
    },
    [pushToast]
  );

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
        toasts,
        pushToast,
        dismissToast,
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
