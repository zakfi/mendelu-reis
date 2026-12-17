import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { UserSessionInfo } from '@shared/types';
import { api, setUnauthorizedHandler } from '@/api/client';
import { clearAllSwrCache, readCachedUser, writeCachedUser } from '@/lib/swrCache';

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
  const [user, setUserState] = useState<UserSessionInfo | null>(() => readCachedUser());
  const [loadingAuth, setLoadingAuth] = useState(() => !readCachedUser());

  const setUser = useCallback((u: UserSessionInfo | null) => {
    setUserState(u);
    writeCachedUser(u);
  }, []);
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
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#171717' : '#ffffff');
    }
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
      clearAllSwrCache();
      setUser(null);
      toast.error('Relace v IS MENDELU vypršela. Přihlas se prosím znovu.');
    });
    return () => setUnauthorizedHandler(null);
  }, [setUser]);

  useEffect(() => {
    api
      .me()
      .then((res) => {
        if ('authenticated' in res && res.authenticated) {
          setUser(res as UserSessionInfo);
        } else {
          clearAllSwrCache();
          setUser(null);
        }
      })
      .catch(() => {
        // Keep cached user on transient network/Render wake-up error; 401 handler handles expiry
      })
      .finally(() => setLoadingAuth(false));
  }, [setUser]);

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
    clearAllSwrCache();
    setUser(null);
    setTab('schedule');
    toast.info('Byl jsi odhlášen.');
  }, [setUser]);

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
