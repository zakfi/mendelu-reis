import React from 'react';
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ExternalLink,
  FolderOpen,
  GraduationCap,
  Inbox,
  LogOut,
  Moon,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { type NavTab, useApp } from '../context/AppContext';

const NAV_ITEMS: { id: NavTab; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'schedule', label: 'Rozvrh', shortLabel: 'Rozvrh', icon: CalendarDays },
  { id: 'exams', label: 'Zkoušky', shortLabel: 'Zkoušky', icon: CheckCircle2 },
  { id: 'subjects', label: 'Předměty', shortLabel: 'Předměty', icon: BookOpen },
  { id: 'files', label: 'Soubory', shortLabel: 'Soubory', icon: FolderOpen },
  { id: 'submissions', label: 'Odevzdávárny', shortLabel: 'Úkoly', icon: Inbox },
  { id: 'people', label: 'Lidé', shortLabel: 'Lidé', icon: Users },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const {
    user,
    tab,
    setTab,
    logout,
    switchStudy,
    theme,
    toggleTheme,
    examAvailableCount,
    openSubmissionsCount,
    toasts,
    dismissToast,
  } = useApp();

  function getBadge(id: NavTab): number {
    if (id === 'exams') return examAvailableCount;
    if (id === 'submissions') return openSubmissionsCount;
    return 0;
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col md:flex-row">
      {/* Desktop Left Rail (reIS style) */}
      <aside className="hidden md:flex md:flex-col md:w-20 lg:w-60 shrink-0 border-r border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/70 sticky top-0 h-screen">
        {/* Logo */}
        <div className="h-16 flex items-center gap-3 px-4 border-b border-slate-200 dark:border-slate-800/80">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shrink-0 shadow-sm shadow-emerald-600/20">
            <GraduationCap className="w-5 h-5 text-white" />
          </div>
          <div className="hidden lg:block min-w-0">
            <div className="font-bold text-sm leading-tight tracking-tight flex items-center gap-1.5">
              reIS
              {user?.demo && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500">
                  DEMO
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              IS MENDELU
            </div>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 py-3 px-2 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            const badge = getBadge(item.id);
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                title={item.label}
                className={`w-full flex items-center justify-center lg:justify-between gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition relative ${
                  active
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-5 h-5 shrink-0" />
                  <span className="hidden lg:inline">{item.label}</span>
                </span>
                {badge > 0 && (
                  <span className="hidden lg:inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold bg-emerald-500/20 text-emerald-600 dark:text-emerald-300">
                    {badge}
                  </span>
                )}
                {badge > 0 && (
                  <span className="lg:hidden absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-500" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom utilities */}
        <div className="p-2 border-t border-slate-200 dark:border-slate-800/80 space-y-1">
          <a
            href="https://is.mendelu.cz/auth/"
            target="_blank"
            rel="noreferrer"
            className="w-full flex items-center justify-center lg:justify-start gap-3 px-3 py-2 rounded-xl text-xs font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-200 transition"
          >
            <ExternalLink className="w-4 h-4 shrink-0" />
            <span className="hidden lg:inline">Otevřít starý IS</span>
          </a>

          <button
            onClick={toggleTheme}
            className="w-full flex items-center justify-center lg:justify-start gap-3 px-3 py-2 rounded-xl text-xs font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-200 transition"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 shrink-0" /> : <Moon className="w-4 h-4 shrink-0" />}
            <span className="hidden lg:inline">{theme === 'dark' ? 'Světlý motiv' : 'Tmavý motiv'}</span>
          </button>

          {/* User Profile & Logout */}
          <div className="pt-1 mt-1 border-t border-slate-200 dark:border-slate-800/60 flex items-center justify-center lg:justify-between gap-2 px-2 py-1.5">
            <div className="hidden lg:flex items-center gap-2.5 min-w-0">
              {user?.photoUrl ? (
                <img
                  src={user.photoUrl}
                  alt={user.name}
                  className="w-8 h-8 rounded-full object-cover border border-slate-700"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                  }}
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-emerald-500/20 text-emerald-500 flex items-center justify-center text-xs font-bold shrink-0">
                  {(user?.name ?? 'S').slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">{user?.name}</div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  {user?.studyLabel}
                </div>
              </div>
            </div>
            <button
              onClick={logout}
              title="Odhlásit se"
              className="p-2 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="md:hidden sticky top-0 z-30 pt-safe bg-white/90 dark:bg-slate-900/90 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 h-14 flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shrink-0">
            <GraduationCap className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold leading-tight truncate flex items-center gap-1.5">
              reIS
              {user?.demo && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500 font-semibold">
                  DEMO
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {user?.activeStudy.periodLabel || user?.studyLabel}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <a
            href="https://is.mendelu.cz/auth/"
            target="_blank"
            rel="noreferrer"
            title="Starý IS"
            className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ExternalLink className="w-4 h-4" />
          </a>
          <button
            onClick={toggleTheme}
            title="Přepnout motiv"
            className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            onClick={logout}
            title="Odhlásit se"
            className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-500"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Study switcher banner if multiple studies exist */}
      <div className="flex-1 min-w-0 flex flex-col">
        {user && user.studies.length > 1 && (
          <div className="border-b border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/40 px-4 lg:px-6 py-2 flex items-center gap-3 text-xs">
            <span className="text-slate-500 dark:text-slate-400 font-medium">Aktivní studium:</span>
            <select
              value={user.activeStudy.studiumId}
              onChange={(e) => switchStudy(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-medium outline-none focus:border-emerald-500"
            >
              {user.studies.map((s) => (
                <option key={s.studiumId} value={s.studiumId}>
                  {s.faculty} — {s.programme} ({s.state || s.studiumId})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Main Content */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-4 lg:px-6 py-5 pb-24 md:pb-8">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 pb-safe bg-white/95 dark:bg-slate-900/95 backdrop-blur border-t border-slate-200 dark:border-slate-800 grid grid-cols-6 px-1 pt-1.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          const badge = getBadge(item.id);
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-lg relative transition ${
                active ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <div className="relative">
                <Icon className="w-5 h-5" />
                {badge > 0 && (
                  <span className="absolute -top-1 -right-2 min-w-[15px] h-[15px] px-1 rounded-full bg-emerald-500 text-white text-[9px] font-bold flex items-center justify-center">
                    {badge > 9 ? '9+' : badge}
                  </span>
                )}
              </div>
              <span className="text-[10px] font-medium leading-tight truncate max-w-full">
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Global Toasts */}
      {toasts.length > 0 && (
        <div className="fixed bottom-20 md:bottom-5 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)]">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium shadow-lg backdrop-blur ${
                t.kind === 'success'
                  ? 'border-emerald-500/30 bg-emerald-950/90 text-emerald-100'
                  : t.kind === 'error'
                    ? 'border-rose-500/30 bg-rose-950/90 text-rose-100'
                    : 'border-slate-700 bg-slate-900/95 text-slate-100'
              }`}
            >
              <span>{t.message}</span>
              <button onClick={() => dismissToast(t.id)} className="opacity-70 hover:opacity-100">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
