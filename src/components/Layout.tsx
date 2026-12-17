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
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { type NavTab, useApp } from '@/context/AppContext';

const NAV_ITEMS: {
  id: NavTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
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
  } = useApp();

  function getBadge(id: NavTab): number {
    if (id === 'exams') return examAvailableCount;
    if (id === 'submissions') return openSubmissionsCount;
    return 0;
  }

  const initials = (user?.name ?? 'S')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0])
    .join('')
    .toUpperCase();

  return (
    <div className="min-h-dvh bg-background text-foreground flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-20 lg:w-64 shrink-0 border-r border-sidebar-border bg-sidebar text-sidebar-foreground sticky top-0 h-screen">
        {/* Brand */}
        <div className="h-16 flex items-center gap-3 px-4 border-b border-sidebar-border">
          <div className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shrink-0">
            <GraduationCap className="size-5" />
          </div>
          <div className="hidden lg:block min-w-0">
            <div className="font-semibold text-sm leading-tight flex items-center gap-2">
              <span>Přehledný IS</span>
              {user?.demo && (
                <Badge variant="secondary" className="text-[10px] h-4 px-1.5">
                  DEMO
                </Badge>
              )}
            </div>
            <div className="text-xs text-muted-foreground truncate">IS MENDELU</div>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            const badge = getBadge(item.id);
            return (
              <Tooltip key={item.id}>
                <TooltipTrigger
                  render={
                    <Button
                      variant={active ? 'secondary' : 'ghost'}
                      onClick={() => setTab(item.id)}
                      className={`w-full justify-center lg:justify-between px-3 ${
                        active
                          ? 'bg-sidebar-accent text-sidebar-accent-foreground font-semibold'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    />
                  }
                >
                  <span className="flex items-center gap-3">
                    <Icon className={`size-4 shrink-0 ${active ? 'text-primary' : ''}`} />
                    <span className="hidden lg:inline">{item.label}</span>
                  </span>
                  {badge > 0 && (
                    <Badge
                      variant={active ? 'default' : 'secondary'}
                      className="hidden lg:inline-flex font-mono"
                    >
                      {badge}
                    </Badge>
                  )}
                </TooltipTrigger>
                <TooltipContent side="right" className="lg:hidden">
                  {item.label}
                </TooltipContent>
              </Tooltip>
            );
          })}
        </nav>

        {/* Bottom utilities */}
        <div className="p-3 space-y-1 border-t border-sidebar-border">
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-center lg:justify-start text-muted-foreground"
            render={<a href="https://is.mendelu.cz/auth/" target="_blank" rel="noreferrer" />}
          >
            <ExternalLink className="size-4" />
            <span className="hidden lg:inline">Otevřít starý IS</span>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={toggleTheme}
            className="w-full justify-center lg:justify-start text-muted-foreground"
          >
            {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
            <span className="hidden lg:inline">
              {theme === 'dark' ? 'Světlý motiv' : 'Tmavý motiv'}
            </span>
          </Button>

          <Separator className="my-2" />

          <div className="flex items-center justify-center lg:justify-between gap-2 px-1 py-1">
            <div className="hidden lg:flex items-center gap-2.5 min-w-0">
              <Avatar size="default">
                {user?.photoUrl && <AvatarImage src={user.photoUrl} alt={user.name} />}
                <AvatarFallback className="bg-primary/15 text-primary text-xs font-semibold">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <div className="text-xs font-medium truncate">{user?.name}</div>
                <div className="text-[11px] text-muted-foreground truncate">
                  {user?.studyLabel}
                </div>
              </div>
            </div>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={logout}
                    aria-label="Odhlásit se"
                    className="text-muted-foreground hover:text-destructive"
                  />
                }
              >
                <LogOut className="size-4" />
              </TooltipTrigger>
              <TooltipContent side="right">Odhlásit se</TooltipContent>
            </Tooltip>
          </div>
        </div>
      </aside>

      {/* Mobile Top Header — outer pt-safe + inner fixed h-14 so content never clips under Dynamic Island */}
      <header className="md:hidden sticky top-0 z-30 pt-safe bg-background/95 backdrop-blur-md border-b select-none">
        <div className="h-14 px-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex size-8 items-center justify-center rounded-xl bg-primary text-primary-foreground shrink-0">
              <GraduationCap className="size-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold leading-tight flex items-center gap-1.5">
                <span>Přehledný IS</span>
                {user?.demo && (
                  <Badge variant="secondary" className="text-[10px] h-4 px-1.5">
                    DEMO
                  </Badge>
                )}
              </div>
              <div className="text-[11px] text-muted-foreground truncate">
                {user?.activeStudy.periodLabel || user?.studyLabel}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              render={<a href="https://is.mendelu.cz/auth/" target="_blank" rel="noreferrer" aria-label="Starý IS" />}
            >
              <ExternalLink className="size-4" />
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={toggleTheme} aria-label="Přepnout motiv">
              {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={logout}
              aria-label="Odhlásit se"
              className="text-muted-foreground hover:text-destructive"
            >
              <LogOut className="size-4" />
            </Button>
          </div>
        </div>
      </header>

      {/* Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {user && user.studies.length > 1 && (
          <div className="border-b bg-muted/40 px-4 lg:px-8 py-2.5 flex items-center gap-3">
            <span className="text-xs font-medium text-muted-foreground">Aktivní studium</span>
            <Select
              value={user.activeStudy.studiumId}
              onValueChange={(val) => val && switchStudy(String(val))}
            >
              <SelectTrigger size="sm" className="min-w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {user.studies.map((s) => (
                  <SelectItem key={s.studiumId} value={s.studiumId}>
                    {s.faculty} — {s.programme}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 lg:px-8 py-6 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-8">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 pb-safe bg-background/95 backdrop-blur-md border-t grid grid-cols-6 px-1 pt-1.5 select-none">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          const badge = getBadge(item.id);
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl relative transition ${
                active ? 'text-primary' : 'text-muted-foreground'
              }`}
            >
              <div className="relative">
                <Icon className="size-5" />
                {badge > 0 && (
                  <span className="absolute -top-1 -right-2 min-w-[15px] h-[15px] px-1 rounded-full bg-primary text-primary-foreground text-[9px] font-bold flex items-center justify-center">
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
    </div>
  );
}
