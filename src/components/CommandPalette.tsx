import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  FileCheck2,
  FolderOpen,
  GraduationCap,
  Inbox,
  LayoutDashboard,
  Loader2,
  Search,
  User,
} from 'lucide-react';
import type { ExamsPayload, PersonSummary, SubjectsPayload, SubmissionsPayload } from '@shared/types';
import { api } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useApp } from '@/context/AppContext';
import { cacheScope, readSwr } from '@/lib/swrCache';

interface SearchEntry {
  id: string;
  group: string;
  title: string;
  subtitle?: string;
  badge?: string;
  icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
}

export function CommandPalette() {
  const {
    user,
    commandOpen,
    setCommandOpen,
    navigate,
    openSubject,
    openFolder,
    openPerson,
    openCertificates,
  } = useApp();
  const [query, setQuery] = useState('');
  const [people, setPeople] = useState<PersonSummary[]>([]);
  const [searchingPeople, setSearchingPeople] = useState(false);

  const scope = cacheScope(user);

  useEffect(() => {
    if (!commandOpen) {
      setQuery('');
      setPeople([]);
    }
  }, [commandOpen]);

  useEffect(() => {
    const q = query.trim();
    if (!commandOpen || q.length < 3) {
      setPeople([]);
      setSearchingPeople(false);
      return;
    }
    setSearchingPeople(true);
    const timer = window.setTimeout(() => {
      api
        .searchPeople(q)
        .then((res) => setPeople(res.results.slice(0, 6)))
        .catch(() => setPeople([]))
        .finally(() => setSearchingPeople(false));
    }, 260);
    return () => window.clearTimeout(timer);
  }, [query, commandOpen]);

  const localEntries = useMemo<SearchEntry[]>(() => {
    if (!commandOpen) return [];
    const subjects = readSwr<SubjectsPayload>(scope, 'subjects')?.subjects ?? [];
    const exams = readSwr<ExamsPayload>(scope, 'exams');
    const submissions = readSwr<SubmissionsPayload>(scope, 'submissions');

    const entries: SearchEntry[] = [
      {
        id: 'act_cert',
        group: 'Rychlé akce',
        title: 'Potvrzení o studiu (vygenerovat PDF CZ / EN)',
        subtitle: 'Elektronicky zpečetěné potvrzení z IS MENDELU',
        icon: FileCheck2,
        onSelect: () => openCertificates(),
      },
      {
        id: 'nav_dash',
        group: 'Navigace',
        title: 'Přehled (Dashboard)',
        subtitle: 'Dnešní výuka, nejbližší zkoušky a nové dokumenty',
        icon: LayoutDashboard,
        onSelect: () => navigate('/'),
      },
      {
        id: 'nav_sched',
        group: 'Navigace',
        title: 'Rozvrh a export .ics',
        icon: CalendarDays,
        onSelect: () => navigate('/rozvrh'),
      },
      {
        id: 'nav_exams',
        group: 'Navigace',
        title: 'Zkoušky a termíny',
        icon: CheckCircle2,
        onSelect: () => navigate('/zkousky'),
      },
      {
        id: 'nav_plan',
        group: 'Navigace',
        title: 'Studijní plán (Kontrola studia)',
        subtitle: 'Povinné, povinně volitelné a volitelné kredity',
        icon: GraduationCap,
        onSelect: () => navigate('/studium/plan'),
      },
      {
        id: 'nav_newdocs',
        group: 'Navigace',
        title: 'Nové dokumenty',
        subtitle: 'Poslední nahrané studijní materiály',
        icon: FolderOpen,
        onSelect: () => navigate('/soubory/nove'),
      },
    ];

    for (const s of subjects) {
      entries.push({
        id: `subj_${s.id}`,
        group: 'Předměty',
        title: s.name,
        subtitle: [s.obligationLabel, s.result || 'Zapsáno'].filter(Boolean).join(' · '),
        badge: s.code,
        icon: BookOpen,
        onSelect: () => openSubject(s.id),
      });
      if (s.folderId) {
        entries.push({
          id: `fold_${s.folderId}`,
          group: 'Složky souborů',
          title: `Soubory: ${s.name}`,
          badge: s.code,
          icon: FolderOpen,
          onSelect: () => openFolder(s.folderId!),
        });
      }
    }

    for (const t of [...(exams?.registered ?? []), ...(exams?.available ?? [])].slice(0, 15)) {
      entries.push({
        id: `exam_${t.id}`,
        group: 'Termíny zkoušek',
        title: `${t.subject} — ${t.dateRaw}`,
        subtitle: [t.kind, t.room, t.teacher].filter(Boolean).join(' · '),
        badge: t.code,
        icon: CheckCircle2,
        onSelect: () => navigate('/zkousky'),
      });
    }

    for (const sub of [...(submissions?.open ?? []), ...(submissions?.submitted ?? [])].slice(0, 10)) {
      entries.push({
        id: `sub_${sub.id}`,
        group: 'Odevzdávárny',
        title: sub.title,
        subtitle: `${sub.subject} · ${sub.deadline}`,
        icon: Inbox,
        onSelect: () => navigate('/odevzdavarny'),
      });
    }

    return entries;
  }, [commandOpen, scope, navigate, openSubject, openFolder, openCertificates]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = !q
      ? localEntries.slice(0, 12)
      : localEntries
          .filter(
            (e) =>
              e.title.toLowerCase().includes(q) ||
              (e.subtitle && e.subtitle.toLowerCase().includes(q)) ||
              (e.badge && e.badge.toLowerCase().includes(q))
          )
          .slice(0, 14);

    const personEntries: SearchEntry[] = people.map((p) => ({
      id: `person_${p.id}`,
      group: 'Lidé na MENDELU',
      title: p.name,
      subtitle: [p.role, p.department].filter(Boolean).join(' · ') || p.email,
      icon: User,
      onSelect: () => openPerson(p.id),
    }));

    return [...base, ...personEntries];
  }, [query, localEntries, people, openPerson]);

  return (
    <Dialog open={commandOpen} onOpenChange={setCommandOpen}>
      <DialogContent className="sm:max-w-xl p-0 overflow-hidden gap-0">
        <DialogHeader className="sr-only">
          <DialogTitle>Rychlé vyhledávání</DialogTitle>
        </DialogHeader>
        <div className="flex items-center gap-2.5 px-4 py-3 border-b">
          <Search className="size-4 text-muted-foreground shrink-0" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Hledat předměty, zkoušky, potvrzení o studiu, soubory nebo lidi…"
            className="border-0 bg-transparent focus-visible:ring-0 px-0 h-8"
          />
          {searchingPeople && <Loader2 className="size-4 animate-spin text-muted-foreground shrink-0" />}
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              Nic nenalezeno. Zkus zadat alespoň 3 znaky pro vyhledání osob v IS.
            </div>
          ) : (
            filtered.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setCommandOpen(false);
                    item.onSelect();
                  }}
                  className="w-full text-left px-3 py-2.5 rounded-2xl hover:bg-muted/70 flex items-center gap-3 transition"
                >
                  <div className="size-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    <Icon className="size-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {item.badge && (
                        <Badge variant="outline" className="font-mono text-[10px] h-4 px-1.5">
                          {item.badge}
                        </Badge>
                      )}
                      <span className="text-sm font-medium truncate">{item.title}</span>
                    </div>
                    {item.subtitle && (
                      <div className="text-xs text-muted-foreground truncate">{item.subtitle}</div>
                    )}
                  </div>
                  <span className="text-[10px] text-muted-foreground shrink-0">{item.group}</span>
                </button>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
