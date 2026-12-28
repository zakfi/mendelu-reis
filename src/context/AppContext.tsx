import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { UserSessionInfo } from '@shared/types';
import { api, setUnauthorizedHandler } from '@/api/client';
import { clearAllSwrCache, readCachedUser, writeCachedUser } from '@/lib/swrCache';

export type NavTab =
  | 'dashboard'
  | 'schedule'
  | 'exams'
  | 'subjects'
  | 'files'
  | 'submissions'
  | 'people'
  | 'admin';

export type StudiumSubTab = 'grades' | 'plan' | 'thesis' | 'registration';
export type FilesSubTab = 'folders' | 'new';
export type AdminSubTab = 'certificates' | 'finance' | 'timeline';

interface RouteState {
  tab: NavTab;
  studiumSubTab: StudiumSubTab;
  filesSubTab: FilesSubTab;
  adminSubTab: AdminSubTab;
  folderId: string | null;
  subjectId: string | null;
}

function parseLocationToRoute(pathname: string, search: string): RouteState {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search);
  const subjectParam = params.get('predmet');

  const base: RouteState = {
    tab: 'dashboard',
    studiumSubTab: 'grades',
    filesSubTab: 'folders',
    adminSubTab: 'certificates',
    folderId: null,
    subjectId: subjectParam,
  };

  if (clean === '/' || clean === '/prehled') {
    return { ...base, tab: 'dashboard' };
  }
  if (clean.startsWith('/rozvrh')) {
    return { ...base, tab: 'schedule' };
  }
  if (clean.startsWith('/zkousky')) {
    return { ...base, tab: 'exams' };
  }
  if (clean.startsWith('/studium') || clean.startsWith('/predmety')) {
    let sub: StudiumSubTab = 'grades';
    if (clean.includes('/plan')) sub = 'plan';
    else if (clean.includes('/prace')) sub = 'thesis';
    else if (clean.includes('/registrace')) sub = 'registration';
    return { ...base, tab: 'subjects', studiumSubTab: sub };
  }
  if (clean.startsWith('/soubory')) {
    if (clean === '/soubory/nove') {
      return { ...base, tab: 'files', filesSubTab: 'new' };
    }
    const m = clean.match(/^\/soubory\/([^/]+)$/);
    return {
      ...base,
      tab: 'files',
      filesSubTab: 'folders',
      folderId: m ? decodeURIComponent(m[1]) : null,
    };
  }
  if (clean.startsWith('/odevzdavarny')) {
    return { ...base, tab: 'submissions' };
  }
  if (clean.startsWith('/lide')) {
    return { ...base, tab: 'people' };
  }
  if (clean.startsWith('/admin') || clean.startsWith('/potvrzeni')) {
    let sub: AdminSubTab = 'certificates';
    if (clean.includes('/finance') || clean.includes('/stipendia')) sub = 'finance';
    else if (clean.includes('/harmonogram')) sub = 'timeline';
    return { ...base, tab: 'admin', adminSubTab: sub };
  }
  return base;
}

function tabToDefaultPath(tab: NavTab): string {
  switch (tab) {
    case 'dashboard':
      return '/';
    case 'schedule':
      return '/rozvrh';
    case 'exams':
      return '/zkousky';
    case 'subjects':
      return '/studium';
    case 'files':
      return '/soubory';
    case 'submissions':
      return '/odevzdavarny';
    case 'people':
      return '/lide';
    case 'admin':
      return '/admin';
  }
}

interface AppContextValue {
  user: UserSessionInfo | null;
  loadingAuth: boolean;
  setUser: (u: UserSessionInfo | null) => void;
  logout: () => Promise<void>;
  switchStudy: (studiumId: string) => Promise<void>;

  tab: NavTab;
  setTab: (t: NavTab) => void;
  navigate: (path: string) => void;

  studiumSubTab: StudiumSubTab;
  setStudiumSubTab: (sub: StudiumSubTab) => void;
  filesSubTab: FilesSubTab;
  setFilesSubTab: (sub: FilesSubTab) => void;
  adminSubTab: AdminSubTab;
  setAdminSubTab: (sub: AdminSubTab) => void;

  selectedSubjectId: string | null;
  openSubject: (subjectId: string) => void;
  clearSelectedSubject: () => void;

  selectedPersonId: string | null;
  drawerPersonId: string | null;
  openPerson: (personId: string) => void;
  closePersonDrawer: () => void;
  clearSelectedPerson: () => void;

  selectedFolderId: string | null;
  openFolder: (folderId: string) => void;
  openCertificates: () => void;

  commandOpen: boolean;
  setCommandOpen: (open: boolean) => void;

  examAvailableCount: number;
  setExamAvailableCount: (n: number) => void;
  openSubmissionsCount: number;
  setOpenSubmissionsCount: (n: number) => void;
  unreadDocsCount: number;
  setUnreadDocsCount: (n: number) => void;

  theme: 'dark' | 'light';
  toggleTheme: () => void;

  pushToast: (kind: 'success' | 'error' | 'info', message: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUserState] = useState<UserSessionInfo | null>(() => readCachedUser());
  const [loadingAuth, setLoadingAuth] = useState(() => !readCachedUser());

  const initialRoute =
    typeof window !== 'undefined'
      ? parseLocationToRoute(window.location.pathname, window.location.search)
      : {
          tab: 'dashboard' as NavTab,
          studiumSubTab: 'grades' as StudiumSubTab,
          filesSubTab: 'folders' as FilesSubTab,
          adminSubTab: 'certificates' as AdminSubTab,
          folderId: null,
          subjectId: null,
        };

  const [tab, setTabState] = useState<NavTab>(initialRoute.tab);
  const [studiumSubTab, setStudiumSubTabState] = useState<StudiumSubTab>(initialRoute.studiumSubTab);
  const [filesSubTab, setFilesSubTabState] = useState<FilesSubTab>(initialRoute.filesSubTab);
  const [adminSubTab, setAdminSubTabState] = useState<AdminSubTab>(initialRoute.adminSubTab);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(initialRoute.subjectId);
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [drawerPersonId, setDrawerPersonId] = useState<string | null>(null);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(initialRoute.folderId);
  const [commandOpen, setCommandOpen] = useState(false);

  const [examAvailableCount, setExamAvailableCount] = useState(0);
  const [openSubmissionsCount, setOpenSubmissionsCount] = useState(0);
  const [unreadDocsCount, setUnreadDocsCount] = useState(0);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('reis-theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  const applyRouteFromWindow = useCallback(() => {
    const next = parseLocationToRoute(window.location.pathname, window.location.search);
    setTabState(next.tab);
    setStudiumSubTabState(next.studiumSubTab);
    setFilesSubTabState(next.filesSubTab);
    setAdminSubTabState(next.adminSubTab);
    if (next.folderId) setSelectedFolderId(next.folderId);
    if (next.subjectId) setSelectedSubjectId(next.subjectId);
  }, []);

  useEffect(() => {
    window.addEventListener('popstate', applyRouteFromWindow);
    return () => window.removeEventListener('popstate', applyRouteFromWindow);
  }, [applyRouteFromWindow]);

  // Global Cmd+K / Ctrl+K shortcut
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const navigate = useCallback(
    (path: string) => {
      if (typeof window !== 'undefined') {
        const current = `${window.location.pathname}${window.location.search}`;
        if (current !== path) {
          window.history.pushState({}, '', path);
        }
        applyRouteFromWindow();
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      }
    },
    [applyRouteFromWindow]
  );

  const setTab = useCallback(
    (t: NavTab) => {
      navigate(tabToDefaultPath(t));
    },
    [navigate]
  );

  const setStudiumSubTab = useCallback(
    (sub: StudiumSubTab) => {
      const path =
        sub === 'plan'
          ? '/studium/plan'
          : sub === 'thesis'
            ? '/studium/prace'
            : sub === 'registration'
              ? '/studium/registrace'
              : '/studium';
      navigate(path);
    },
    [navigate]
  );

  const setFilesSubTab = useCallback(
    (sub: FilesSubTab) => {
      navigate(sub === 'new' ? '/soubory/nove' : '/soubory');
    },
    [navigate]
  );

  const setAdminSubTab = useCallback(
    (sub: AdminSubTab) => {
      const path =
        sub === 'finance'
          ? '/admin/finance'
          : sub === 'timeline'
            ? '/admin/harmonogram'
            : '/admin/potvrzeni';
      navigate(path);
    },
    [navigate]
  );

  const setUser = useCallback((u: UserSessionInfo | null) => {
    setUserState(u);
    writeCachedUser(u);
  }, []);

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
    // Someone else may use this device next, so it must stop receiving this student's alerts
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      const sub = await reg?.pushManager?.getSubscription();
      if (sub) {
        await api.unsubscribeAlerts(sub.endpoint).catch(() => {});
        await sub.unsubscribe();
      }
    } catch {
      // Push is optional, logging out is not
    }
    await api.logout().catch(() => {});
    clearAllSwrCache();
    setUser(null);
    navigate('/');
    toast.info('Byl jsi odhlášen.');
  }, [setUser, navigate]);

  const switchStudy = useCallback(
    async (studiumId: string) => {
      try {
        const updated = await api.switchStudy(studiumId);
        setUser(updated);
        toast.success(`Přepnuto na studium: ${updated.activeStudy.programme}`);
      } catch (err) {
        toast.error((err as Error).message);
      }
    },
    [setUser]
  );

  const openSubject = useCallback(
    (subjectId: string) => {
      setSelectedSubjectId(subjectId);
      navigate(`/studium?predmet=${encodeURIComponent(subjectId)}`);
    },
    [navigate]
  );

  const openPerson = useCallback((personId: string) => {
    setDrawerPersonId(personId);
  }, []);

  const openFolder = useCallback(
    (folderId: string) => {
      setSelectedFolderId(folderId);
      navigate(`/soubory/${encodeURIComponent(folderId)}`);
    },
    [navigate]
  );

  const openCertificates = useCallback(() => {
    navigate('/admin/potvrzeni');
  }, [navigate]);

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
        navigate,
        studiumSubTab,
        setStudiumSubTab,
        filesSubTab,
        setFilesSubTab,
        adminSubTab,
        setAdminSubTab,
        selectedSubjectId,
        openSubject,
        clearSelectedSubject: () => setSelectedSubjectId(null),
        selectedPersonId,
        drawerPersonId,
        openPerson,
        closePersonDrawer: () => setDrawerPersonId(null),
        clearSelectedPerson: () => setSelectedPersonId(null),
        selectedFolderId,
        openFolder,
        openCertificates,
        commandOpen,
        setCommandOpen,
        examAvailableCount,
        setExamAvailableCount,
        openSubmissionsCount,
        setOpenSubmissionsCount,
        unreadDocsCount,
        setUnreadDocsCount,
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
