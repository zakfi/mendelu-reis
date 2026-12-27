import React, { useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  FileCheck2,
  FolderOpen,
  GraduationCap,
  Inbox,
  Landmark,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Moon,
  Search,
  Sun,
  Users,
} from 'lucide-react';
import { CommandPalette } from '@/components/CommandPalette';
import { PersonDrawer } from '@/components/PersonDrawer';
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { type NavTab, useApp } from '@/context/AppContext';

const DESKTOP_NAV_ITEMS: {
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'dashboard', label: 'Přehled', icon: LayoutDashboard },
  { id: 'schedule', label: 'Rozvrh', icon: CalendarDays },
  { id: 'exams', label: 'Zkoušky', icon: CheckCircle2 },
  { id: 'subjects', label: 'Předměty a studium', icon: BookOpen },
  { id: 'files', label: 'Soubory', icon: FolderOpen },
  { id: 'submissions', label: 'Odevzdávárny', icon: Inbox },
  { id: 'people', label: 'Lidé', icon: Users },
];

const MOBILE_PRIMARY_TABS: {
  id: 'schedule' | 'exams' | 'subjects';
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'schedule', label: 'Rozvrh', icon: CalendarDays },
  { id: 'exams', label: 'Zkoušky', icon: CheckCircle2 },
  { id: 'subjects', label: 'Předměty', icon: BookOpen },
];

const SECONDARY_LABELS: Partial<Record<NavTab, string>> = {
  dashboard: 'Přehled',
  files: 'Soubory',
  submissions: 'Úkoly',
  people: 'Lidé',
  admin: 'Admin',
};

export function Layout({ children }: { children: React.ReactNode }) {
  const {
    user,
    tab,
    setTab,
    navigate,
    logout,
    switchStudy,
    theme,
    toggleTheme,
    setCommandOpen,
    openCertificates,
    examAvailableCount,
    openSubmissionsCount,
    unreadDocsCount,
  } = useApp();

  const [moreOpen, setMoreOpen] = useState(false);

  function getBadge(id: NavTab): number {
    if (id === 'exams') return examAvailableCount;
    if (id === 'submissions') return openSubmissionsCount;
    if (id === 'files') return unreadDocsCount;
    return 0;
  }

  const secondaryBadgeTotal = openSubmissionsCount + unreadDocsCount;
  const isSecondaryActive =
    tab === 'dashboard' ||
    tab === 'files' ||
    tab === 'submissions' ||
    tab === 'people' ||
    tab === 'admin';

  const initials = (user?.name ?? 'S')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0])
    .join('')
    .toUpperCase();

  const activeStudyLabel = user
    ? `${user.activeStudy.faculty} — ${user.activeStudy.programme}`
    : '';

  function goFromMore(path: string) {
    setMoreOpen(false);
    navigate(path);
  }

  return (
    <div className="min-h-dvh bg-background text-foreground flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-20 lg:w-64 shrink-0 border-r border-sidebar-border bg-sidebar text-sidebar-foreground sticky top-0 h-screen">
        {/* Brand */}
        <button
          onClick={() => setTab('dashboard')}
          className="h-16 flex items-center gap-3 px-4 border-b border-sidebar-border text-left hover:bg-sidebar-accent/40 transition"
        >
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
        </button>

        {/* Quick Search Trigger (Cmd+K) */}
        <div className="px-3 pt-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setCommandOpen(true)}
            className="w-full justify-center lg:justify-between text-muted-foreground font-normal"
          >
            <span className="flex items-center gap-2.5">
              <Search className="size-4 shrink-0" />
              <span className="hidden lg:inline">Hledat…</span>
            </span>
            <kbd className="hidden lg:inline-flex items-center rounded-md border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
              ⌘K
            </kbd>
          </Button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {DESKTOP_NAV_ITEMS.map((item) => {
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

        {/* Bottom utilities (Administrativa / Potvrzení o studiu + tools) */}
        <div className="p-3 space-y-1 border-t border-sidebar-border">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant={tab === 'admin' ? 'secondary' : 'ghost'}
                  size="sm"
                  onClick={() => openCertificates()}
                  className={`w-full justify-center lg:justify-start ${
                    tab === 'admin'
                      ? 'bg-sidebar-accent text-sidebar-accent-foreground font-semibold'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                />
              }
            >
              <FileCheck2 className={`size-4 shrink-0 ${tab === 'admin' ? 'text-primary' : ''}`} />
              <span className="hidden lg:inline">Potvrzení a admin</span>
            </TooltipTrigger>
            <TooltipContent side="right" className="lg:hidden">
              Potvrzení o studiu a administrativa
            </TooltipContent>
          </Tooltip>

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
                <div className="text-[11px] text-muted-foreground truncate">{user?.studyLabel}</div>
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

      {/* Mobile Top Header */}
      <header className="md:hidden sticky top-0 z-30 pt-safe-header bg-background/95 backdrop-blur-md border-b select-none">
        <div className="h-14 px-4 flex items-center justify-between gap-2">
          <button
            onClick={() => setTab('dashboard')}
            className="flex items-center gap-2.5 min-w-0 text-left"
          >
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
          </button>

          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setCommandOpen(true)}
              aria-label="Hledat"
            >
              <Search className="size-4" />
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={toggleTheme} aria-label="Přepnout motiv">
              {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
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
                <SelectValue>{activeStudyLabel}</SelectValue>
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

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 lg:px-8 py-6 pb-[calc(5.75rem+env(safe-area-inset-bottom,0px))] md:pb-8">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation — ONLY 4 items: Rozvrh, Zkoušky, Předměty, Ostatní */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 pb-safe bg-background/95 backdrop-blur-md border-t grid grid-cols-4 px-2 pt-1.5 select-none">
        {MOBILE_PRIMARY_TABS.map((item) => {
          const Icon = item.icon;
          const active = !moreOpen && tab === item.id;
          const badge = getBadge(item.id);
          return (
            <button
              key={item.id}
              onClick={() => {
                setMoreOpen(false);
                setTab(item.id);
              }}
              className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-2xl relative transition ${
                active ? 'text-primary font-semibold' : 'text-muted-foreground'
              }`}
            >
              <div className="relative">
                <Icon className="size-5" />
                {badge > 0 && (
                  <span className="absolute -top-1 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-primary text-primary-foreground text-[9px] font-bold flex items-center justify-center tabular-nums">
                    {badge > 9 ? '9+' : badge}
                  </span>
                )}
              </div>
              <span className="text-[11px] leading-tight truncate max-w-full">{item.label}</span>
            </button>
          );
        })}

        {/* 4th Item: Ostatní (opens bottom menu drawer) */}
        <button
          onClick={() => setMoreOpen((prev) => !prev)}
          className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-2xl relative transition ${
            moreOpen || isSecondaryActive ? 'text-primary font-semibold' : 'text-muted-foreground'
          }`}
        >
          <div className="relative">
            <LayoutGrid className="size-5" />
            {secondaryBadgeTotal > 0 && (
              <span className="absolute -top-1 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-primary text-primary-foreground text-[9px] font-bold flex items-center justify-center tabular-nums">
                {secondaryBadgeTotal > 9 ? '9+' : secondaryBadgeTotal}
              </span>
            )}
          </div>
          <span className="text-[11px] leading-tight truncate max-w-full">
            {isSecondaryActive && SECONDARY_LABELS[tab]
              ? `Ostatní · ${SECONDARY_LABELS[tab]}`
              : 'Ostatní'}
          </span>
        </button>
      </nav>

      {/* Mobile "Ostatní" Menu Sheet */}
      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent
          side="bottom"
          className="rounded-t-4xl max-h-[85dvh] overflow-y-auto pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]"
        >
          <SheetHeader className="pb-2">
            <div className="flex items-center gap-3">
              <Avatar size="default">
                {user?.photoUrl && <AvatarImage src={user.photoUrl} alt={user.name} />}
                <AvatarFallback className="bg-primary/15 text-primary text-xs font-semibold">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <SheetTitle className="text-base truncate">{user?.name}</SheetTitle>
                <SheetDescription className="text-xs truncate">
                  {user?.studyLabel}
                </SheetDescription>
              </div>
            </div>
          </SheetHeader>

          <div className="px-4 space-y-3">
            {/* Highlighted primary shortcuts: Potvrzení o studiu & Přehled */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                onClick={() => goFromMore('/admin/potvrzeni')}
                className="w-full text-left p-3.5 rounded-3xl border border-primary/30 bg-primary/10 hover:bg-primary/15 flex items-center justify-between gap-3 transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="size-10 rounded-2xl bg-primary text-primary-foreground flex items-center justify-center shrink-0">
                    <FileCheck2 className="size-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-sm">Potvrzení o studiu</div>
                    <div className="text-xs text-muted-foreground truncate">
                      Vygenerovat a stáhnout PDF (CZ / EN)
                    </div>
                  </div>
                </div>
                <ChevronRight className="size-4 text-primary shrink-0" />
              </button>

              <button
                onClick={() => goFromMore('/')}
                className={`w-full text-left p-3.5 rounded-3xl border flex items-center justify-between gap-3 transition ${
                  tab === 'dashboard' ? 'bg-muted border-primary/40' : 'bg-card hover:bg-muted/60'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="size-10 rounded-2xl bg-muted flex items-center justify-center shrink-0 text-primary">
                    <LayoutDashboard className="size-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-sm">Přehled (Dashboard)</div>
                    <div className="text-xs text-muted-foreground truncate">
                      Dnešní výuka, termíny a kredity
                    </div>
                  </div>
                </div>
                <ChevronRight className="size-4 text-muted-foreground shrink-0" />
              </button>
            </div>

            {/* 2x2 Grid of secondary modules */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                onClick={() => goFromMore('/soubory')}
                className={`text-left p-3.5 rounded-3xl border transition space-y-2 ${
                  tab === 'files' ? 'bg-muted border-primary/40' : 'bg-card hover:bg-muted/60'
                }`}
              >
                <div className="flex items-center justify-between">
                  <FolderOpen className="size-5 text-primary" />
                  {unreadDocsCount > 0 && (
                    <Badge className="font-mono text-[10px] h-5">{unreadDocsCount}</Badge>
                  )}
                </div>
                <div>
                  <div className="font-medium text-sm">Soubory</div>
                  <div className="text-[11px] text-muted-foreground">Materiály a nové PDF</div>
                </div>
              </button>

              <button
                onClick={() => goFromMore('/odevzdavarny')}
                className={`text-left p-3.5 rounded-3xl border transition space-y-2 ${
                  tab === 'submissions' ? 'bg-muted border-primary/40' : 'bg-card hover:bg-muted/60'
                }`}
              >
                <div className="flex items-center justify-between">
                  <Inbox className="size-5 text-primary" />
                  {openSubmissionsCount > 0 && (
                    <Badge className="font-mono text-[10px] h-5">{openSubmissionsCount}</Badge>
                  )}
                </div>
                <div>
                  <div className="font-medium text-sm">Odevzdávárny</div>
                  <div className="text-[11px] text-muted-foreground">Úkoly, deadliny a body</div>
                </div>
              </button>

              <button
                onClick={() => goFromMore('/lide')}
                className={`text-left p-3.5 rounded-3xl border transition space-y-2 ${
                  tab === 'people' ? 'bg-muted border-primary/40' : 'bg-card hover:bg-muted/60'
                }`}
              >
                <Users className="size-5 text-primary" />
                <div>
                  <div className="font-medium text-sm">Lidé</div>
                  <div className="text-[11px] text-muted-foreground">Kontakty a MS Teams</div>
                </div>
              </button>

              <button
                onClick={() => goFromMore('/studium/plan')}
                className="text-left p-3.5 rounded-3xl border bg-card hover:bg-muted/60 transition space-y-2"
              >
                <GraduationCap className="size-5 text-primary" />
                <div>
                  <div className="font-medium text-sm">Studijní plán</div>
                  <div className="text-[11px] text-muted-foreground">Kontrola kreditů</div>
                </div>
              </button>
            </div>

            {/* Extra admin & utilities */}
            <div className="rounded-3xl border divide-y text-sm overflow-hidden">
              <button
                onClick={() => goFromMore('/admin/finance')}
                className="w-full px-4 py-3 flex items-center justify-between hover:bg-muted/50 transition"
              >
                <span className="flex items-center gap-2.5">
                  <Landmark className="size-4 text-primary" />
                  <span>Stipendia, platby a harmonogram</span>
                </span>
                <ChevronRight className="size-4 text-muted-foreground" />
              </button>

              <a
                href="https://is.mendelu.cz/auth/"
                target="_blank"
                rel="noreferrer"
                className="w-full px-4 py-3 flex items-center justify-between hover:bg-muted/50 transition"
              >
                <span className="flex items-center gap-2.5">
                  <ExternalLink className="size-4 text-muted-foreground" />
                  <span>Otevřít klasický IS MENDELU</span>
                </span>
                <ChevronRight className="size-4 text-muted-foreground" />
              </a>

              <button
                onClick={() => {
                  setMoreOpen(false);
                  logout();
                }}
                className="w-full px-4 py-3 flex items-center justify-between text-destructive hover:bg-destructive/10 transition"
              >
                <span className="flex items-center gap-2.5 font-medium">
                  <LogOut className="size-4" />
                  <span>Odhlásit se</span>
                </span>
              </button>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* Global Slide-over Person Profile & Cmd+K Command Palette */}
      <PersonDrawer />
      <CommandPalette />
    </div>
  );
}
