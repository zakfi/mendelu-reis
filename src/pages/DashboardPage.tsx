import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  FileText,
  FolderOpen,
  Inbox,
  Info,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import type {
  DashboardExtrasPayload,
  ExamsPayload,
  SchedulePayload,
  SubjectsPayload,
  SubmissionsPayload,
} from '@shared/types';
import { api } from '@/api/client';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { NowCard } from '@/components/NowCard';
import { useApp } from '@/context/AppContext';
import { useReconnect } from '@/lib/connection';
import { cacheScope, readSwr, writeSwr } from '@/lib/swrCache';

function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function DashboardPage() {
  const {
    user,
    navigate,
    openSubject,
    openPerson,
    openCertificates,
    setExamAvailableCount,
    setOpenSubmissionsCount,
    setUnreadDocsCount,
  } = useApp();
  const scope = cacheScope(user);

  const [schedule, setSchedule] = useState<SchedulePayload | null>(() =>
    readSwr<SchedulePayload>(scope, 'schedule')
  );
  const [exams, setExams] = useState<ExamsPayload | null>(() =>
    readSwr<ExamsPayload>(scope, 'exams')
  );
  const [subjects, setSubjects] = useState<SubjectsPayload | null>(() =>
    readSwr<SubjectsPayload>(scope, 'subjects')
  );
  const [submissions, setSubmissions] = useState<SubmissionsPayload | null>(() =>
    readSwr<SubmissionsPayload>(scope, 'submissions')
  );
  const [extras, setExtras] = useState<DashboardExtrasPayload | null>(() =>
    readSwr<DashboardExtrasPayload>(scope, 'dashboard-extras')
  );
  const [refreshing, setRefreshing] = useState(false);

  async function loadAll(force = false) {
    if (force) setRefreshing(true);
    await Promise.allSettled([
      api.getSchedule(force).then((r) => {
        setSchedule(r);
        writeSwr(scope, 'schedule', r);
      }),
      api.getExams(force, false).then((r) => {
        setExams(r);
        writeSwr(scope, 'exams', r);
        setExamAvailableCount(r.available.length);
      }),
      api.getSubjects(force ? { refresh: true } : undefined).then((r) => {
        setSubjects(r);
        writeSwr(scope, 'subjects', r);
      }),
      api.getSubmissions(force).then((r) => {
        setSubmissions(r);
        writeSwr(scope, 'submissions', r);
        setOpenSubmissionsCount(r.open.length);
      }),
      api.getDashboardExtras(force).then((r) => {
        setExtras(r);
        writeSwr(scope, 'dashboard-extras', r);
        setUnreadDocsCount(r.unreadDocsCount);
      }),
    ]);
    setRefreshing(false);
  }

  useEffect(() => {
    loadAll(false);
  }, [scope]);

  useReconnect(() => loadAll(false));

  const todayIso = toIsoDate(new Date());

  const upcomingLessons = useMemo(() => {
    const all = schedule?.events ?? [];
    return all.filter((e) => e.date >= todayIso).slice(0, 6);
  }, [schedule, todayIso]);

  const upcomingExams = useMemo(() => {
    return (exams?.registered ?? []).slice(0, 4);
  }, [exams]);

  const openTasks = useMemo(() => {
    return (submissions?.open ?? []).slice(0, 4);
  }, [submissions]);

  const stats = subjects?.stats;
  const creditPct =
    stats?.creditsRequired && stats?.creditsObtainedTotal !== null
      ? Math.min(100, Math.round((stats.creditsObtainedTotal / stats.creditsRequired) * 100))
      : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Přehled studia</h1>
          <p className="text-sm text-muted-foreground">
            {(user?.activeStudy.periodLabel || user?.studyLabel)?.replace(/\s+[-–—]\s+/g, ' ')}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button size="sm" onClick={() => openCertificates()}>
            <FileCheck2 />
            Potvrzení o studiu
          </Button>
          <Button variant="outline" size="sm" onClick={() => loadAll(true)} disabled={refreshing}>
            <RefreshCw className={refreshing ? 'animate-spin' : ''} />
            Obnovit
          </Button>
        </div>
      </div>

      {schedule || exams ? (
        <NowCard
          events={schedule?.events ?? []}
          exams={exams?.registered ?? []}
          submissions={submissions?.open ?? []}
        />
      ) : (
        <Skeleton className="h-44 w-full rounded-4xl" />
      )}

      {/* Portal Alerts */}
      {extras && extras.alerts.length > 0 && (
        <div className="space-y-2">
          {extras.alerts.map((a) => (
            <Alert key={a.id} variant={a.kind === 'warning' ? 'destructive' : 'default'}>
              {a.kind === 'warning' ? (
                <AlertTriangle className="size-4" />
              ) : (
                <Info className="size-4 text-primary" />
              )}
              <AlertTitle className="flex items-center justify-between gap-2">
                <span>{a.title}</span>
                {a.href && (
                  <a
                    href={a.href}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs underline inline-flex items-center gap-1 font-normal"
                  >
                    Otevřít v IS <ExternalLink className="size-3" />
                  </a>
                )}
              </AlertTitle>
              <AlertDescription>{a.description}</AlertDescription>
            </Alert>
          ))}
        </div>
      )}

      {/* 4 KPI Summary Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card
          size="sm"
          onClick={() => navigate('/studium')}
          className="cursor-pointer transition hover:ring-primary/40"
        >
          <CardHeader>
            <CardDescription className="flex items-center justify-between">
              <span>Kredity za studium</span>
              <BookOpen className="size-3.5 text-primary" />
            </CardDescription>
            <CardTitle className="text-2xl font-mono tabular-nums text-primary">
              {stats?.creditsObtainedTotal ?? '—'}
              {stats?.creditsRequired ? (
                <span className="text-sm font-normal text-muted-foreground">
                  {' '}
                  / {stats.creditsRequired}
                </span>
              ) : null}
            </CardTitle>
          </CardHeader>
          {creditPct !== null && (
            <CardContent className="space-y-1">
              <Progress value={creditPct} />
              <div className="text-[11px] text-muted-foreground tabular-nums">
                Průměr období: {stats?.periodAverage !== null && stats?.periodAverage !== undefined ? stats.periodAverage.toFixed(2).replace('.', ',') : '—'}
              </div>
            </CardContent>
          )}
        </Card>

        <Card
          size="sm"
          onClick={() => navigate('/zkousky')}
          className="cursor-pointer transition hover:ring-primary/40"
        >
          <CardHeader>
            <CardDescription className="flex items-center justify-between">
              <span>Přihlášené zkoušky</span>
              <CheckCircle2 className="size-3.5 text-primary" />
            </CardDescription>
            <CardTitle className="text-2xl font-mono tabular-nums">
              {exams ? exams.registered.length : '—'}
            </CardTitle>
            <CardDescription className="text-xs truncate">
              {exams ? `${exams.available.length} dostupných k přihlášení` : 'Načítám termíny…'}
            </CardDescription>
          </CardHeader>
        </Card>

        <Card
          size="sm"
          onClick={() => navigate('/odevzdavarny')}
          className="cursor-pointer transition hover:ring-primary/40"
        >
          <CardHeader>
            <CardDescription className="flex items-center justify-between">
              <span>K odevzdání</span>
              <Inbox className="size-3.5 text-primary" />
            </CardDescription>
            <CardTitle className="text-2xl font-mono tabular-nums">
              {submissions ? submissions.open.length : '—'}
            </CardTitle>
            <CardDescription className="text-xs truncate">
              {submissions?.open[0]
                ? `Nejbližší: ${submissions.open[0].deadline}`
                : 'Žádné otevřené úkoly'}
            </CardDescription>
          </CardHeader>
        </Card>

        <Card
          size="sm"
          onClick={() => navigate('/soubory/nove')}
          className="cursor-pointer transition hover:ring-primary/40"
        >
          <CardHeader>
            <CardDescription className="flex items-center justify-between">
              <span>Nové dokumenty</span>
              <FolderOpen className="size-3.5 text-primary" />
            </CardDescription>
            <CardTitle className="text-2xl font-mono tabular-nums">
              {extras ? extras.unreadDocsCount : '—'}
            </CardTitle>
            <CardDescription className="text-xs truncate">
              Poslední nahrané soubory v IS
            </CardDescription>
          </CardHeader>
        </Card>
      </div>

      {/* Main 2-column content */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Upcoming Schedule */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <CalendarDays className="size-4 text-primary" />
                Nejbližší výuka a rozvrh
              </CardTitle>
              <CardDescription>Dnešní a nadcházející bloky v rozvrhu</CardDescription>
            </div>
            <Button variant="ghost" size="xs" onClick={() => navigate('/rozvrh')}>
              Celý rozvrh <ArrowRight className="size-3.5" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {!schedule ? (
              <div className="space-y-2">
                <Skeleton className="h-16 w-full rounded-2xl" />
                <Skeleton className="h-16 w-full rounded-2xl" />
              </div>
            ) : upcomingLessons.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">
                V nejbližších dnech nemáš v rozvrhu žádnou výuku.
              </p>
            ) : (
              upcomingLessons.map((ev) => (
                <div
                  key={ev.id}
                  onClick={() => (ev.subjectId ? openSubject(ev.subjectId) : navigate('/rozvrh'))}
                  className="p-3.5 rounded-2xl border hover:bg-muted/50 cursor-pointer flex items-center justify-between gap-3 transition"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-xs font-semibold text-primary tabular-nums">
                        {ev.date === todayIso ? 'Dnes' : `${Number(ev.date.slice(8, 10))}. ${Number(ev.date.slice(5, 7))}.`} ·{' '}
                        {ev.startTime}–{ev.endTime}
                      </span>
                      {ev.subjectCode && (
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {ev.subjectCode}
                        </Badge>
                      )}
                      <Badge
                        variant={ev.type === 'exam' ? 'destructive' : 'secondary'}
                        className="text-[10px]"
                      >
                        {ev.actionLabel}
                      </Badge>
                    </div>
                    <div className="font-medium text-sm truncate">{ev.subjectName}</div>
                    <div className="text-xs text-muted-foreground flex items-center gap-3 flex-wrap">
                      {ev.room && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="size-3" />
                          {ev.room}
                        </span>
                      )}
                      {ev.teacher && (
                        <button
                          type="button"
                          onClick={(e) => {
                            if (ev.teacherId) {
                              e.stopPropagation();
                              openPerson(ev.teacherId);
                            }
                          }}
                          className="hover:text-foreground transition"
                        >
                          {ev.teacher}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Right column: Upcoming Exams + Open Submissions + New Documents */}
        <div className="space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <Clock className="size-4 text-primary" />
                  Termíny zkoušek a úkoly
                </CardTitle>
                <CardDescription>Přihlášené zkoušky a otevřené odevzdávárny</CardDescription>
              </div>
              <Button variant="ghost" size="xs" onClick={() => navigate('/zkousky')}>
                Zkoušky <ArrowRight className="size-3.5" />
              </Button>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {upcomingExams.length === 0 && openTasks.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4 text-center">
                  Žádné přihlášené zkoušky ani otevřené odevzdávárny.
                </p>
              ) : (
                <>
                  {upcomingExams.map((t) => (
                    <div
                      key={t.id}
                      onClick={() => navigate('/zkousky')}
                      className="p-3 rounded-2xl border hover:bg-muted/50 cursor-pointer flex items-center justify-between gap-3 transition"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <Badge variant="default" className="text-[10px]">
                            Zkouška
                          </Badge>
                          {t.code && (
                            <span className="font-mono text-xs text-muted-foreground">{t.code}</span>
                          )}
                        </div>
                        <div className="font-medium text-sm truncate pt-0.5">{t.subject}</div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono text-xs font-semibold text-primary tabular-nums">
                          {t.dateRaw}
                        </div>
                        {t.room && <div className="text-[11px] text-muted-foreground">{t.room}</div>}
                      </div>
                    </div>
                  ))}

                  {openTasks.map((sub) => (
                    <div
                      key={sub.id}
                      onClick={() => navigate('/odevzdavarny')}
                      className="p-3 rounded-2xl border hover:bg-muted/50 cursor-pointer flex items-center justify-between gap-3 transition"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <Badge variant="secondary" className="text-[10px]">
                            Úkol
                          </Badge>
                          <span className="text-xs text-muted-foreground truncate">{sub.subject}</span>
                        </div>
                        <div className="font-medium text-sm truncate pt-0.5">{sub.title}</div>
                      </div>
                      <div className="font-mono text-xs text-amber-600 dark:text-amber-400 shrink-0 tabular-nums">
                        {sub.deadline}
                      </div>
                    </div>
                  ))}
                </>
              )}
            </CardContent>
          </Card>

          {/* Recent Documents Widget */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <FileText className="size-4 text-primary" />
                  Nové dokumenty
                </CardTitle>
                <CardDescription>Poslední soubory přidané vyučujícími</CardDescription>
              </div>
              <Button variant="ghost" size="xs" onClick={() => navigate('/soubory/nove')}>
                Všechny <ArrowRight className="size-3.5" />
              </Button>
            </CardHeader>
            <CardContent className="space-y-2">
              {!extras ? (
                <Skeleton className="h-20 w-full rounded-2xl" />
              ) : extras.recentDocs.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4 text-center">
                  Žádné nové nepřečtené dokumenty na dokumentovém serveru.
                </p>
              ) : (
                extras.recentDocs.map((doc) => (
                  <div
                    key={doc.id}
                    className="p-3 rounded-2xl border flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-sm truncate">{doc.name}</div>
                      <div className="text-xs text-muted-foreground truncate">
                        {[doc.folderName, doc.author, doc.addedAt].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                    {doc.downloadPath ? (
                      <Button
                        variant="outline"
                        size="xs"
                        render={<a href={api.fileDownloadUrl(doc.downloadPath)} />}
                      >
                        <Download className="size-3.5" />
                      </Button>
                    ) : (
                      <Button variant="ghost" size="xs" onClick={() => navigate('/soubory/nove')}>
                        Detail
                      </Button>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
