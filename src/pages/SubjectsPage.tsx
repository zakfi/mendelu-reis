import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  BarChart3,
  BookOpen,
  CalendarRange,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FileCheck2,
  FileText,
  FolderOpen,
  GraduationCap,
  RefreshCw,
  ScrollText,
  User,
} from 'lucide-react';
import type {
  RegistrationPreviewPayload,
  StudyPlanPayload,
  StudyPlanSubject,
  SubjectDetailPayload,
  SubjectPassRateBadge,
  SubjectPassRatesMap,
  SubjectRow,
  SubjectsPayload,
  ThesisPayload,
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
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { type StudiumSubTab, useApp } from '@/context/AppContext';
import { cacheScope, readSwr, writeSwr } from '@/lib/swrCache';

type DetailTab = 'continuous' | 'tests' | 'syllabus' | 'passrate';

/** "SPLNĚNO (16.12.2024)" -> "Splněno 16.12.2024", "NESPLNĚNO (1. O.)" -> "Nesplněno (1. O.)" */
function planStatusLabel(item: StudyPlanSubject): string {
  if (!item.statusRaw) return item.status === 'fulfilled' ? 'Splněno' : 'Nezapsáno';
  return item.statusRaw
    .replace(/^\p{Lu}{2,}/u, (word) => word.charAt(0) + word.slice(1).toLowerCase())
    .replace(/\((\d{1,2}\.\s*\d{1,2}\.\s*\d{4})\)/, '$1');
}

function gradeBadgeVariant(grade: string | null, result: string) {
  if (/nezapočteno|nesplněno|nevyhověl/i.test(result)) return 'destructive' as const;
  if (grade === 'A' || grade === 'B' || /započteno|splněno/i.test(result)) return 'default' as const;
  if (grade === 'C' || grade === 'D' || grade === 'E') return 'secondary' as const;
  if (grade === 'F') return 'destructive' as const;
  return 'outline' as const;
}

/** Returns consistent semantic colors for a subject pass-rate percentage (high = green, medium = amber, hard = rose) */
export function passRateTone(pct: number) {
  if (pct >= 75) {
    return {
      label: 'Vysoká úspěšnost',
      text: 'text-emerald-600 dark:text-emerald-400',
      bar: 'bg-emerald-500',
      stroke: 'stroke-emerald-500',
      pill: 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300',
    };
  }
  if (pct >= 55) {
    return {
      label: 'Střední obtížnost',
      text: 'text-amber-600 dark:text-amber-400',
      bar: 'bg-amber-500',
      stroke: 'stroke-amber-500',
      pill: 'bg-amber-500/10 border-amber-500/25 text-amber-700 dark:text-amber-300',
    };
  }
  return {
    label: 'Náročný předmět',
    text: 'text-rose-600 dark:text-rose-400',
    bar: 'bg-rose-500',
    stroke: 'stroke-rose-500',
    pill: 'bg-rose-500/10 border-rose-500/25 text-rose-700 dark:text-rose-300',
  };
}

function PassRateRing({ percent, size = 32 }: { percent: number; size?: number }) {
  const tone = passRateTone(percent);
  const strokeWidth = 3.2;
  const r = (size - strokeWidth) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ - (Math.max(0, Math.min(100, percent)) / 100) * circ;

  return (
    <svg width={size} height={size} className="-rotate-90 shrink-0" aria-hidden="true">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={strokeWidth}
        className="stroke-muted-foreground/20"
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={strokeWidth}
        strokeDasharray={circ}
        strokeDashoffset={offset}
        strokeLinecap="round"
        className={`${tone.stroke} transition-all duration-500`}
      />
    </svg>
  );
}

export function SubjectsPage() {
  const {
    user,
    studiumSubTab,
    setStudiumSubTab,
    selectedSubjectId,
    clearSelectedSubject,
    openFolder,
    openPerson,
    openCertificates,
  } = useApp();
  const scope = cacheScope(user);

  const [data, setData] = useState<SubjectsPayload | null>(() => readSwr<SubjectsPayload>(scope, 'subjects'));
  const [passRates, setPassRates] = useState<SubjectPassRatesMap>(
    () => readSwr<SubjectPassRatesMap>(scope, 'pass-rates') ?? {}
  );
  const [loadingPassRates, setLoadingPassRates] = useState(false);

  const [selectedPeriod, setSelectedPeriod] = useState<string>(() => {
    const cached = readSwr<SubjectsPayload>(scope, 'subjects');
    return cached?.periods.find((p) => p.active)?.id ?? user?.activeStudy.obdobiId ?? '';
  });
  const [loading, setLoading] = useState(() => !readSwr<SubjectsPayload>(scope, 'subjects'));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Study Plan / Thesis / Registration sub-tab states
  const [plan, setPlan] = useState<StudyPlanPayload | null>(() => readSwr<StudyPlanPayload>(scope, 'study-plan'));
  const [loadingPlan, setLoadingPlan] = useState(false);
  const [onlyUnfulfilled, setOnlyUnfulfilled] = useState(false);

  const [thesis, setThesis] = useState<ThesisPayload | null>(() => readSwr<ThesisPayload>(scope, 'thesis'));
  const [loadingThesis, setLoadingThesis] = useState(false);

  const [regPreview, setRegPreview] = useState<RegistrationPreviewPayload | null>(() =>
    readSwr<RegistrationPreviewPayload>(scope, 'reg-preview')
  );
  const [loadingReg, setLoadingReg] = useState(false);

  // Subject detail drawer
  const [activeSubject, setActiveSubject] = useState<SubjectRow | null>(null);
  const [detail, setDetail] = useState<SubjectDetailPayload | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailTab, setDetailTab] = useState<DetailTab>('continuous');

  async function hydratePassRatesForSubjects(rows: SubjectRow[]) {
    const immediate: SubjectPassRatesMap = {};
    const missingCodes: string[] = [];

    for (const r of rows) {
      const code = r.code.trim().toUpperCase();
      if (!code) continue;
      if (r.passRate !== undefined) {
        immediate[code] = r.passRate;
      } else if (passRates[code] === undefined) {
        missingCodes.push(code);
      }
    }

    if (Object.keys(immediate).length > 0) {
      setPassRates((prev) => {
        const merged = { ...prev, ...immediate };
        writeSwr(scope, 'pass-rates', merged);
        return merged;
      });
    }

    if (missingCodes.length === 0) return;
    setLoadingPassRates(true);
    try {
      const fetched = await api.getSubjectPassRates(missingCodes);
      setPassRates((prev) => {
        const merged = { ...prev, ...fetched };
        writeSwr(scope, 'pass-rates', merged);
        return merged;
      });
    } catch {
      // Non-fatal: individual subject detail drawer still loads passRate on demand
    } finally {
      setLoadingPassRates(false);
    }
  }

  async function load(opts?: { obdobi?: string; refresh?: boolean }) {
    if (opts?.refresh || (data && !opts?.obdobi)) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await api.getSubjects(opts);
      setData(res);
      if (!opts?.obdobi) {
        writeSwr(scope, 'subjects', res);
        const active = res.periods.find((p) => p.active) ?? res.periods[0];
        if (active) setSelectedPeriod(active.id);
      }
      hydratePassRatesForSubjects(res.subjects);
    } catch (err) {
      if (!data) setError((err as Error).message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    load();
  }, [scope]);

  // Lazy load sub-tabs when selected
  useEffect(() => {
    if (studiumSubTab === 'plan' && !plan && !loadingPlan) {
      setLoadingPlan(true);
      api
        .getStudyPlan()
        .then((res) => {
          setPlan(res);
          writeSwr(scope, 'study-plan', res);
        })
        .catch((err) => setError((err as Error).message))
        .finally(() => setLoadingPlan(false));
    } else if (studiumSubTab === 'thesis' && !thesis && !loadingThesis) {
      setLoadingThesis(true);
      api
        .getThesis()
        .then((res) => {
          setThesis(res);
          writeSwr(scope, 'thesis', res);
        })
        .catch((err) => setError((err as Error).message))
        .finally(() => setLoadingThesis(false));
    } else if (studiumSubTab === 'registration' && !regPreview && !loadingReg) {
      setLoadingReg(true);
      api
        .getRegistrationPreview()
        .then((res) => {
          setRegPreview(res);
          writeSwr(scope, 'reg-preview', res);
        })
        .catch((err) => setError((err as Error).message))
        .finally(() => setLoadingReg(false));
    }
  }, [studiumSubTab, scope]);

  async function openDetailModal(subject: SubjectRow, initialTab: DetailTab = 'continuous') {
    setActiveSubject(subject);
    setDetail(null);
    setDetailTab(initialTab);
    setLoadingDetail(true);
    try {
      const res = await api.getSubjectDetail(subject.id);
      setDetail(res);
      if (res.passRate?.summary?.passPercent !== null && res.passRate?.summary?.passPercent !== undefined && subject.code) {
        const badge: SubjectPassRateBadge = {
          passPercent: res.passRate.summary.passPercent,
          total: res.passRate.summary.total,
          passed: res.passRate.summary.passed,
          failed: res.passRate.summary.failed,
          periodLabel: res.passRate.periodLabel || '',
        };
        setPassRates((prev) => {
          const next = { ...prev, [subject.code.trim().toUpperCase()]: badge };
          writeSwr(scope, 'pass-rates', next);
          return next;
        });
      }
      if (initialTab === 'continuous') {
        if (res.continuous.length === 0 && res.tests.length > 0) setDetailTab('tests');
        else if (res.continuous.length === 0 && res.tests.length === 0) setDetailTab('syllabus');
      }
    } catch {
      setDetail(null);
    } finally {
      setLoadingDetail(false);
    }
  }

  useEffect(() => {
    if (!selectedSubjectId || !data) return;
    const match = data.subjects.find((s) => s.id === selectedSubjectId);
    openDetailModal(
      match ?? {
        id: selectedSubjectId,
        code: '',
        name: `Předmět #${selectedSubjectId}`,
        obligation: 'unknown',
        obligationLabel: '',
        completionCode: '',
        completion: 'other',
        attempt: null,
        result: '',
        grade: null,
        resultDate: '',
        creditsObtained: null,
        creditsExpected: null,
        folderId: null,
        hasContinuous: false,
        hasTests: false,
        hasAutoGrade: false,
        autoGradeAkce: null,
        attendanceSummary: '',
      }
    );
    clearSelectedSubject();
  }, [selectedSubjectId, data]);

  // Resolve human-readable period label so raw IDs like "829" NEVER appear in the Select trigger!
  const selectedPeriodLabel = useMemo(() => {
    const found = data?.periods.find((p) => p.id === selectedPeriod);
    if (found && found.label && !/^\d+$/.test(found.label.trim())) return found.label;
    return data?.period || user?.activeStudy.periodLabel || 'Aktuální semestr';
  }, [data, selectedPeriod, user]);

  const stats = data?.stats;
  const creditProgress =
    stats?.creditsRequired && stats?.creditsObtainedTotal !== null
      ? Math.min(100, Math.round((stats.creditsObtainedTotal / stats.creditsRequired) * 100))
      : null;

  function getBadgeForSubject(s: SubjectRow): SubjectPassRateBadge | null | undefined {
    if (s.passRate) return s.passRate;
    const key = s.code.trim().toUpperCase();
    return key ? passRates[key] : null;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Předměty a studium</h1>
          <p className="text-sm text-muted-foreground">
            E-index, úspěšnost předmětů, kontrola studijního plánu a závěrečná práce
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={() => openCertificates()}>
            <FileCheck2 className="size-4 text-primary" />
            Potvrzení o studiu
          </Button>

          {studiumSubTab === 'grades' && data && data.periods.length > 0 && (
            <Select
              value={selectedPeriod}
              onValueChange={(val) => {
                if (!val) return;
                const next = String(val);
                setSelectedPeriod(next);
                load({ obdobi: next });
              }}
            >
              <SelectTrigger size="sm" className="min-w-52">
                <SelectValue>{selectedPeriodLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {data.periods.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.label && !/^\d+$/.test(p.label.trim())
                      ? p.label
                      : data.period || user?.activeStudy.periodLabel || `Období ${p.id}`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (studiumSubTab === 'grades') load({ obdobi: selectedPeriod || undefined, refresh: true });
              else if (studiumSubTab === 'plan') {
                setLoadingPlan(true);
                api
                  .getStudyPlan(true)
                  .then((r) => {
                    setPlan(r);
                    writeSwr(scope, 'study-plan', r);
                  })
                  .finally(() => setLoadingPlan(false));
              } else if (studiumSubTab === 'thesis') {
                setLoadingThesis(true);
                api
                  .getThesis(true)
                  .then((r) => {
                    setThesis(r);
                    writeSwr(scope, 'thesis', r);
                  })
                  .finally(() => setLoadingThesis(false));
              } else {
                setLoadingReg(true);
                api
                  .getRegistrationPreview(true)
                  .then((r) => {
                    setRegPreview(r);
                    writeSwr(scope, 'reg-preview', r);
                  })
                  .finally(() => setLoadingReg(false));
              }
            }}
            disabled={refreshing || loadingPlan || loadingThesis || loadingReg}
          >
            <RefreshCw
              className={
                refreshing || loadingPlan || loadingThesis || loadingReg ? 'animate-spin' : ''
              }
            />
            Obnovit
          </Button>
        </div>
      </div>

      {/* Studium Hub Sub-Tabs */}
      <Tabs value={studiumSubTab} onValueChange={(v) => setStudiumSubTab(v as StudiumSubTab)}>
        <div className="overflow-x-auto pb-1">
          <TabsList>
            <TabsTrigger value="grades">
              <BookOpen className="size-3.5" />
              Předměty a známky
            </TabsTrigger>
            <TabsTrigger value="plan">
              <GraduationCap className="size-3.5" />
              Studijní plán
            </TabsTrigger>
            <TabsTrigger value="thesis">
              <ScrollText className="size-3.5" />
              Závěrečná práce
            </TabsTrigger>
            <TabsTrigger value="registration">
              <CalendarRange className="size-3.5" />
              Registrace
            </TabsTrigger>
          </TabsList>
        </div>
      </Tabs>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* ==================== TAB 1: PŘEDMĚTY & ZNÁMKY ==================== */}
      {studiumSubTab === 'grades' && (
        <>
          {stats && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <Card size="sm">
                <CardHeader>
                  <CardDescription>Kredity v období</CardDescription>
                  <CardTitle className="text-2xl font-mono tabular-nums text-primary">
                    {stats.periodObtained ?? '—'}
                    {stats.periodEnrolled !== null && (
                      <span className="text-sm text-muted-foreground font-normal">
                        {' '}
                        / {stats.periodEnrolled}
                      </span>
                    )}
                  </CardTitle>
                </CardHeader>
              </Card>

              <Card size="sm">
                <CardHeader>
                  <CardDescription>Celkem za studium</CardDescription>
                  <CardTitle className="text-2xl font-mono tabular-nums">
                    {stats.creditsObtainedTotal ?? '—'}
                    {stats.creditsRequired !== null && (
                      <span className="text-sm text-muted-foreground font-normal">
                        {' '}
                        / {stats.creditsRequired}
                      </span>
                    )}
                  </CardTitle>
                </CardHeader>
                {creditProgress !== null && (
                  <CardContent>
                    <Progress value={creditProgress} />
                  </CardContent>
                )}
              </Card>

              <Card size="sm">
                <CardHeader>
                  <CardDescription>Studijní průměr</CardDescription>
                  <CardTitle className="text-2xl font-mono tabular-nums">
                    {stats.periodAverage !== null ? stats.periodAverage.toFixed(2).replace('.', ',') : '—'}
                  </CardTitle>
                </CardHeader>
              </Card>

              <Card size="sm">
                <CardHeader>
                  <CardDescription>Studium</CardDescription>
                  <CardTitle className="truncate">{stats.programme || data?.study}</CardTitle>
                  <CardDescription className="truncate">
                    {[stats.studyType, stats.form, stats.state].filter(Boolean).join(' · ') || 'Aktivní'}
                  </CardDescription>
                </CardHeader>
              </Card>
            </div>
          )}

          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-28 w-full rounded-4xl" />
              ))}
            </div>
          ) : !data?.subjects.length ? (
            <Card>
              <CardContent className="py-12 text-center text-muted-foreground">
                V tomto období nebyly nalezeny žádné zapsané předměty.
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {data.subjects.map((s) => {
                const pr = getBadgeForSubject(s);
                const tone = pr ? passRateTone(pr.passPercent) : null;

                return (
                  <Card
                    key={s.id}
                    size="sm"
                    onClick={() => openDetailModal(s)}
                    className="cursor-pointer transition hover:ring-primary/40"
                  >
                    <CardContent className="space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
                        <div className="min-w-0 space-y-1.5 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {s.code && (
                              <Badge variant="outline" className="font-mono">
                                {s.code}
                              </Badge>
                            )}
                            <Badge variant="secondary">{s.obligationLabel}</Badge>
                            <Badge variant="secondary" className="font-mono">
                              {s.completionCode}
                            </Badge>
                          </div>

                          <h3 className="font-semibold text-base leading-snug">{s.name}</h3>

                          <div className="flex items-center gap-3 flex-wrap text-xs text-muted-foreground">
                            {s.creditsExpected !== null && (
                              <span className="tabular-nums">{s.creditsExpected} ECTS</span>
                            )}
                            {s.attendanceSummary && <span>{s.attendanceSummary}</span>}
                            {s.resultDate && (
                              <span className="tabular-nums">Zapsáno: {s.resultDate}</span>
                            )}
                          </div>
                        </div>

                        {/* Right side: Desktop Graphical Pass-Rate + Files + Result */}
                        <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0 flex-wrap">
                          {/* Desktop Color-Coded Graphical Pass-Rate Widget */}
                          {pr && tone ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openDetailModal(s, 'passrate');
                              }}
                              title={`Historická úspěšnost: ${pr.passPercent} % (${pr.passed}/${pr.total} studentů · ${pr.periodLabel})`}
                              className={`hidden sm:flex items-center gap-2.5 rounded-2xl border px-3 py-1.5 transition hover:opacity-90 ${tone.pill}`}
                            >
                              <PassRateRing percent={pr.passPercent} size={28} />
                              <div className="text-left leading-tight">
                                <div className="text-xs font-bold font-mono tabular-nums">
                                  {pr.passPercent} %
                                </div>
                                <div className="text-[10px] opacity-80">úspěšnost</div>
                              </div>
                            </button>
                          ) : loadingPassRates && s.code ? (
                            <Skeleton className="hidden sm:block h-10 w-28 rounded-2xl" />
                          ) : null}

                          {s.folderId && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                openFolder(s.folderId!);
                              }}
                            >
                              <FolderOpen />
                              Soubory
                            </Button>
                          )}

                          <Badge
                            variant={gradeBadgeVariant(s.grade, s.result)}
                            className="h-8 px-3 text-xs"
                          >
                            {s.result ? (
                              <>
                                <CheckCircle2 />
                                {s.result}
                              </>
                            ) : (
                              'Čeká na výsledek'
                            )}
                          </Badge>
                        </div>
                      </div>

                      {/* Mobile Graphical Pass-Rate Bar Strip */}
                      {pr && tone ? (
                        <div
                          onClick={(e) => {
                            e.stopPropagation();
                            openDetailModal(s, 'passrate');
                          }}
                          className={`sm:hidden rounded-2xl border px-3 py-2 space-y-1.5 ${tone.pill}`}
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium flex items-center gap-1.5">
                              <BarChart3 className="size-3.5" />
                              Úspěšnost předmětu
                            </span>
                            <span className="font-mono font-bold tabular-nums">
                              {pr.passPercent} %{' '}
                              <span className="font-normal opacity-75 text-[10px]">
                                ({pr.passed}/{pr.total})
                              </span>
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-background/60 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${tone.bar} transition-all duration-500`}
                              style={{ width: `${Math.max(4, Math.min(100, pr.passPercent))}%` }}
                            />
                          </div>
                        </div>
                      ) : loadingPassRates && s.code ? (
                        <Skeleton className="sm:hidden h-11 w-full rounded-2xl" />
                      ) : null}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ==================== TAB 2: STUDIJNÍ PLÁN ==================== */}
      {studiumSubTab === 'plan' && (
        <div className="space-y-5">
          {loadingPlan && !plan ? (
            <div className="space-y-3">
              <Skeleton className="h-28 w-full rounded-4xl" />
              <Skeleton className="h-48 w-full rounded-4xl" />
            </div>
          ) : !plan ? (
            <Card>
              <CardContent className="py-12 text-center text-muted-foreground">
                Kontrolu studijního plánu se nepodařilo načíst.
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="grid sm:grid-cols-3 gap-4">
                <Card size="sm" className="sm:col-span-2">
                  <CardHeader>
                    <div className="flex items-center justify-between gap-2">
                      <CardDescription>Celkový postup studiem (Kontrola plánu)</CardDescription>
                      <Button
                        variant="outline"
                        size="xs"
                        render={<a href={plan.isUrl} target="_blank" rel="noreferrer" />}
                      >
                        V IS <ExternalLink />
                      </Button>
                    </div>
                    <CardTitle className="text-2xl font-mono tabular-nums text-primary">
                      {plan.creditsAcquired ?? stats?.creditsObtainedTotal ?? '—'} /{' '}
                      {plan.creditsRequired ?? stats?.creditsRequired ?? 180} kr.
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <Progress
                      value={Math.min(
                        100,
                        Math.round(
                          (((plan.creditsAcquired ?? stats?.creditsObtainedTotal ?? 0) as number) /
                            ((plan.creditsRequired ?? stats?.creditsRequired ?? 180) as number)) *
                            100
                        )
                      )}
                    />
                    {plan.creditsMissing !== null && plan.creditsMissing > 0 && (
                      <p className="text-xs text-muted-foreground">
                        Do splnění studijního plánu zbývá získat{' '}
                        <strong className="font-mono text-foreground">{plan.creditsMissing} kr.</strong>
                      </p>
                    )}
                  </CardContent>
                </Card>

                <Card size="sm">
                  <CardHeader>
                    <CardDescription>Filtrování plánu</CardDescription>
                    <CardTitle className="text-base">Přehled povinností</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <div className="flex items-center gap-2">
                      <Checkbox
                        id="only-unfulfilled"
                        checked={onlyUnfulfilled}
                        onCheckedChange={(c) => setOnlyUnfulfilled(Boolean(c))}
                      />
                      <Label htmlFor="only-unfulfilled" className="cursor-pointer text-xs">
                        Zobrazit jen nesplněné předměty
                      </Label>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Počet skupin v plánu: {plan.blocks.length}
                    </p>
                  </CardContent>
                </Card>
              </div>

              {plan.warnings.length > 0 && (
                <Alert>
                  <AlertCircle className="size-4" />
                  <AlertTitle>Stav kontroly v IS</AlertTitle>
                  <AlertDescription className="space-y-1 text-xs">
                    {plan.warnings.map((w, idx) => (
                      <p key={idx}>{w}</p>
                    ))}
                  </AlertDescription>
                </Alert>
              )}

              <div className="space-y-4">
                {plan.blocks.map((block) => {
                  const visibleItems = onlyUnfulfilled
                    ? block.items.filter((i) => i.status !== 'fulfilled')
                    : block.items;
                  if (onlyUnfulfilled && visibleItems.length === 0) return null;

                  return (
                    <Card key={block.id} size="sm">
                      <CardHeader>
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <CardTitle className="text-base">{block.title}</CardTitle>
                            {block.statusText && (
                              <CardDescription className="text-xs">{block.statusText}</CardDescription>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            {block.creditsAcquired !== null && (
                              <Badge variant="outline" className="font-mono tabular-nums">
                                {block.creditsAcquired}
                                {block.creditsRequired ? ` / ${block.creditsRequired}` : ''} kr.
                              </Badge>
                            )}
                            <Badge variant={block.fulfilled ? 'default' : 'secondary'}>
                              {block.fulfilled ? 'Splněno' : 'Probíhá'}
                            </Badge>
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent className="p-0 border-t">
                        <div className="divide-y">
                          {visibleItems.map((item, idx) => (
                            <div
                              key={`${item.code}_${idx}`}
                              className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                            >
                              <div className="flex items-center gap-2 flex-wrap min-w-0">
                                {item.code && (
                                  <Badge variant="outline" className="font-mono">
                                    {item.code}
                                  </Badge>
                                )}
                                <span className="font-medium">{item.name}</span>
                                {item.credits !== null && (
                                  <span className="text-xs text-muted-foreground font-mono tabular-nums">
                                    ({item.credits} kr. · {item.completion})
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <Badge
                                  variant={
                                    item.status === 'fulfilled'
                                      ? 'default'
                                      : item.status === 'enrolled'
                                        ? 'secondary'
                                        : item.status === 'unfulfilled'
                                          ? 'destructive'
                                          : 'outline'
                                  }
                                  className="text-xs"
                                >
                                  {planStatusLabel(item)}
                                </Badge>
                              </div>
                            </div>
                          ))}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* ==================== TAB 3: ZÁVĚREČNÁ PRÁCE ==================== */}
      {studiumSubTab === 'thesis' && (
        <div>
          {loadingThesis && !thesis ? (
            <Skeleton className="h-56 w-full rounded-4xl" />
          ) : !thesis || !thesis.hasThesis ? (
            <Card>
              <CardContent className="py-12 text-center space-y-4">
                <ScrollText className="size-8 mx-auto text-muted-foreground opacity-50" />
                <div className="space-y-1">
                  <p className="font-medium">Zatím nemáš přiřazené téma závěrečné práce</p>
                  <p className="text-xs text-muted-foreground">
                    Vypsaná témata ústavů si můžeš prohlédnout přímo v katalogu témat IS MENDELU.
                  </p>
                </div>
                {thesis?.topicsListUrl && (
                  <Button
                    variant="outline"
                    size="sm"
                    render={<a href={thesis.topicsListUrl} target="_blank" rel="noreferrer" />}
                  >
                    Prohlédnout vypsaná témata v IS <ExternalLink />
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2 flex-wrap">
                  {thesis.type && <Badge>{thesis.type}</Badge>}
                  {thesis.registrationState && (
                    <Badge variant="secondary">{thesis.registrationState}</Badge>
                  )}
                  {thesis.topicState && <Badge variant="outline">{thesis.topicState}</Badge>}
                </div>
                <CardTitle className="text-lg leading-snug pt-1">{thesis.title}</CardTitle>
                <CardDescription className="flex items-center gap-4 flex-wrap pt-1">
                  {thesis.supervisor && (
                    <button
                      type="button"
                      onClick={() => thesis.supervisorId && openPerson(thesis.supervisorId)}
                      className="inline-flex items-center gap-1.5 text-foreground hover:text-primary font-medium transition"
                    >
                      <User className="size-3.5" />
                      Vedoucí: {thesis.supervisor}
                    </button>
                  )}
                  {thesis.department && <span>{thesis.department}</span>}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {thesis.abstract && (
                  <div className="rounded-2xl bg-muted/50 p-4 text-sm leading-relaxed whitespace-pre-line">
                    {thesis.abstract}
                  </div>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  render={<a href={thesis.isUrl} target="_blank" rel="noreferrer" />}
                >
                  Otevřít detail práce v IS <ExternalLink />
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* ==================== TAB 4: REGISTRACE (READ-ONLY) ==================== */}
      {studiumSubTab === 'registration' && (
        <div className="space-y-4">
          {loadingReg && !regPreview ? (
            <Skeleton className="h-56 w-full rounded-4xl" />
          ) : (
            <>
              <Card size="sm">
                <CardHeader>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <CardTitle className="text-base">Registrace a zápis předmětů</CardTitle>
                      <CardDescription>
                        Přehled registračního archu (samotný zápis probíhá přímo v IS kvůli časovým frontám)
                      </CardDescription>
                    </div>
                    {regPreview?.isUrl && (
                      <Button
                        size="sm"
                        render={<a href={regPreview.isUrl} target="_blank" rel="noreferrer" />}
                      >
                        Otevřít registraci v IS <ExternalLink />
                      </Button>
                    )}
                  </div>
                </CardHeader>
                {regPreview && regPreview.windows.length > 0 && (
                  <CardContent className="space-y-2 border-t pt-3">
                    <div className="text-xs font-medium text-muted-foreground">Termínová okna</div>
                    <div className="grid sm:grid-cols-2 gap-2">
                      {regPreview.windows.map((w, i) => (
                        <div key={i} className="rounded-2xl border p-3 text-xs space-y-0.5">
                          <div className="font-medium">{w.label}</div>
                          <div className="font-mono text-muted-foreground">{w.range}</div>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                )}
              </Card>

              {regPreview && regPreview.items.length > 0 && (
                <Card className="py-0">
                  <CardContent className="p-0 divide-y">
                    {regPreview.items.map((item, idx) => (
                      <div
                        key={`${item.code}_${idx}`}
                        className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                      >
                        <div className="flex items-center gap-2 flex-wrap">
                          {item.code && (
                            <Badge variant="outline" className="font-mono">
                              {item.code}
                            </Badge>
                          )}
                          <span className="font-medium">{item.name}</span>
                          {item.credits && (
                            <span className="text-xs text-muted-foreground font-mono">
                              ({item.credits} kr.)
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {item.capacity && (
                            <span className="text-xs font-mono text-muted-foreground">
                              {item.capacity}
                            </span>
                          )}
                          {item.state && <Badge variant="secondary">{item.state}</Badge>}
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}
            </>
          )}
        </div>
      )}

      {/* ==================== SUBJECT DETAIL SHEET ==================== */}
      <Sheet open={Boolean(activeSubject)} onOpenChange={(open) => !open && setActiveSubject(null)}>
        <SheetContent className="data-[side=right]:sm:max-w-2xl overflow-y-auto">
          {activeSubject && (
            <>
              <SheetHeader className="pr-14">
                <div className="flex items-center gap-2 flex-wrap">
                  {activeSubject.code && (
                    <Badge variant="outline" className="font-mono">
                      {activeSubject.code}
                    </Badge>
                  )}
                  {activeSubject.result && <Badge>{activeSubject.result}</Badge>}
                  {(() => {
                    const pr = getBadgeForSubject(activeSubject);
                    if (!pr) return null;
                    const t = passRateTone(pr.passPercent);
                    return (
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-mono font-semibold tabular-nums ${t.pill}`}
                      >
                        {pr.passPercent} % úspěšnost
                      </span>
                    );
                  })()}
                </div>
                <SheetTitle>{detail?.syllabus?.name || activeSubject.name}</SheetTitle>
                {(detail?.folderId || activeSubject.folderId) && (
                  <SheetDescription className="pt-1">
                    <Button
                      size="xs"
                      onClick={() => {
                        const fid = (detail?.folderId || activeSubject.folderId)!;
                        setActiveSubject(null);
                        openFolder(fid);
                      }}
                    >
                      <FolderOpen />
                      Otevřít soubory předmětu
                    </Button>
                  </SheetDescription>
                )}
              </SheetHeader>

              <div className="px-6 pb-6">
                <Tabs
                  value={detailTab}
                  onValueChange={(v) => setDetailTab(v as DetailTab)}
                  className="space-y-4"
                >
                  <div className="overflow-x-auto">
                    <TabsList variant="line" className="w-full justify-start border-b">
                      <TabsTrigger value="continuous">
                        <ClipboardList />
                        Průběžné
                      </TabsTrigger>
                      <TabsTrigger value="tests">
                        <Award />
                        E-testy
                      </TabsTrigger>
                      <TabsTrigger value="syllabus">
                        <BookOpen />
                        Sylabus
                      </TabsTrigger>
                      <TabsTrigger value="passrate">
                        <BarChart3 />
                        Úspěšnost
                      </TabsTrigger>
                    </TabsList>
                  </div>

                  {loadingDetail ? (
                    <div className="space-y-3 pt-2">
                      <Skeleton className="h-28 w-full rounded-2xl" />
                      <Skeleton className="h-28 w-full rounded-2xl" />
                    </div>
                  ) : (
                    <>
                      <TabsContent value="continuous" className="space-y-4">
                        {!detail?.continuous.length ? (
                          <div className="py-10 text-center text-muted-foreground">
                            Zatím žádné průběžné hodnocení v poznámkovém bloku IS.
                          </div>
                        ) : (
                          detail.continuous.map((sheet, idx) => (
                            <Card key={idx} size="sm">
                              <CardHeader>
                                <CardDescription>{sheet.section}</CardDescription>
                                <CardTitle>{sheet.title}</CardTitle>
                              </CardHeader>
                              <CardContent>
                                {sheet.emptyMessage ? (
                                  <p className="text-xs text-muted-foreground">{sheet.emptyMessage}</p>
                                ) : (
                                  <Table>
                                    {sheet.headers.length > 0 && (
                                      <TableHeader>
                                        <TableRow>
                                          {sheet.headers.map((h, i) => (
                                            <TableHead key={i}>{h}</TableHead>
                                          ))}
                                        </TableRow>
                                      </TableHeader>
                                    )}
                                    <TableBody>
                                      {sheet.rows.map((row, rIdx) => (
                                        <TableRow key={rIdx}>
                                          {row.map((cell, cIdx) => (
                                            <TableCell key={cIdx} className="font-mono tabular-nums">
                                              {cell}
                                            </TableCell>
                                          ))}
                                        </TableRow>
                                      ))}
                                    </TableBody>
                                  </Table>
                                )}
                              </CardContent>
                            </Card>
                          ))
                        )}
                      </TabsContent>

                      <TabsContent value="tests" className="space-y-3">
                        {!detail?.tests.length ? (
                          <div className="py-10 text-center text-muted-foreground">
                            Žádné výsledky e-testů pro tento předmět.
                          </div>
                        ) : (
                          detail.tests.map((test, idx) => (
                            <Card key={idx} size="sm">
                              <CardContent className="flex items-center justify-between gap-4">
                                <div className="space-y-1">
                                  <div className="font-medium">{test.name}</div>
                                  <div className="text-xs text-muted-foreground space-x-3">
                                    {test.submittedAt && <span>Odevzdáno: {test.submittedAt}</span>}
                                    {test.interpretation && <span>{test.interpretation}</span>}
                                  </div>
                                </div>
                                <div className="text-right shrink-0">
                                  <div className="font-mono tabular-nums font-semibold text-base text-primary">
                                    {test.points} / {test.maxPoints}
                                  </div>
                                  {test.successRate && (
                                    <div className="font-mono tabular-nums text-xs text-muted-foreground">
                                      {test.successRate}
                                    </div>
                                  )}
                                </div>
                              </CardContent>
                            </Card>
                          ))
                        )}
                      </TabsContent>

                      <TabsContent value="syllabus" className="space-y-4">
                        {!detail?.syllabus ? (
                          <div className="py-10 text-center text-muted-foreground">
                            Sylabus se nepodařilo načíst.
                          </div>
                        ) : (
                          <>
                            <div className="rounded-2xl border divide-y text-sm">
                              {detail.syllabus.garant && (
                                <div className="p-3.5 flex justify-between gap-4">
                                  <span className="text-muted-foreground">Garant</span>
                                  <span className="font-medium text-right">{detail.syllabus.garant}</span>
                                </div>
                              )}
                              {detail.syllabus.faculty && (
                                <div className="p-3.5 flex justify-between gap-4">
                                  <span className="text-muted-foreground">Fakulta</span>
                                  <span className="text-right">{detail.syllabus.faculty}</span>
                                </div>
                              )}
                              {detail.syllabus.department && (
                                <div className="p-3.5 flex justify-between gap-4">
                                  <span className="text-muted-foreground">Ústav</span>
                                  <span className="text-right">{detail.syllabus.department}</span>
                                </div>
                              )}
                              {detail.syllabus.credits && (
                                <div className="p-3.5 flex justify-between gap-4">
                                  <span className="text-muted-foreground">Kredity</span>
                                  <span className="font-mono">{detail.syllabus.credits}</span>
                                </div>
                              )}
                              {detail.syllabus.completion && (
                                <div className="p-3.5 flex justify-between gap-4">
                                  <span className="text-muted-foreground">Ukončení</span>
                                  <span>{detail.syllabus.completion}</span>
                                </div>
                              )}
                            </div>

                            {[
                              { title: 'Cíle předmětu', text: detail.syllabus.objectives },
                              { title: 'Obsah předmětu', text: detail.syllabus.annotation },
                              { title: 'Požadavky na ukončení', text: detail.syllabus.requirements },
                              { title: 'Literatura', text: detail.syllabus.literature },
                            ]
                              .filter((sec) => Boolean(sec.text))
                              .map((sec, i) => (
                                <div key={i} className="space-y-1.5">
                                  <h4 className="text-xs font-medium text-muted-foreground">
                                    {sec.title}
                                  </h4>
                                  <div className="text-sm leading-6 rounded-2xl bg-muted/50 p-4 space-y-1.5">
                                    {sec.text.split('\n').map((line, li) => {
                                      if (!line.trim()) return <div key={li} className="h-1.5" />;
                                      const isNumberedHeading = /^\d+\.\s/.test(line);
                                      const isSubItem = /^\s+[a-z]\.\s/.test(line);
                                      return (
                                        <p
                                          key={li}
                                          className={
                                            isNumberedHeading
                                              ? 'font-medium text-foreground'
                                              : isSubItem
                                                ? 'pl-4 text-muted-foreground'
                                                : 'text-foreground/90'
                                          }
                                        >
                                          {line.trim()}
                                        </p>
                                      );
                                    })}
                                  </div>
                                </div>
                              ))}

                            <Button
                              variant="outline"
                              size="sm"
                              render={
                                <a href={detail.syllabus.isUrl} target="_blank" rel="noreferrer" />
                              }
                            >
                              <FileText />
                              Otevřít celý sylabus v IS
                              <ExternalLink />
                            </Button>
                          </>
                        )}
                      </TabsContent>

                      <TabsContent value="passrate" className="space-y-4">
                        {!detail?.passRate ? (
                          <div className="py-10 text-center text-muted-foreground space-y-3">
                            <p>Statistiky úspěšnosti pro tento předmět nebyly v IS nalezeny.</p>
                            <Button
                              variant="outline"
                              size="sm"
                              render={
                                <a
                                  href="https://is.mendelu.cz/auth/student/hodnoceni.pl?lang=cz"
                                  target="_blank"
                                  rel="noreferrer"
                                />
                              }
                            >
                              Otevřít úspěšnost v IS <ExternalLink />
                            </Button>
                          </div>
                        ) : (
                          <>
                            {detail.passRate.summary && detail.passRate.summary.total > 0 && (() => {
                              const pct = detail.passRate.summary.passPercent ?? 0;
                              const tone = passRateTone(pct);
                              const maxGradeCount = Math.max(
                                1,
                                ...detail.passRate.summary.grades.map((g) => g.count)
                              );

                              return (
                                <Card size="sm">
                                  <CardHeader>
                                    <div className="flex items-center justify-between gap-3 flex-wrap">
                                      <div className="flex items-center gap-3">
                                        <PassRateRing percent={pct} size={44} />
                                        <div>
                                          <CardTitle className={`text-2xl font-mono tabular-nums ${tone.text}`}>
                                            {pct} % úspěšnost
                                          </CardTitle>
                                          <CardDescription>
                                            {tone.label} · {detail.passRate.summary.passed} úspěšných /{' '}
                                            {detail.passRate.summary.failed} neúspěšných (celkem{' '}
                                            {detail.passRate.summary.total})
                                          </CardDescription>
                                        </div>
                                      </div>
                                      {detail.passRate.periodLabel && (
                                        <Badge variant="secondary">{detail.passRate.periodLabel}</Badge>
                                      )}
                                    </div>
                                  </CardHeader>

                                  <CardContent className="space-y-4">
                                    {/* Color-coded overall bar */}
                                    <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
                                      <div
                                        className={`h-full rounded-full ${tone.bar} transition-all duration-500`}
                                        style={{ width: `${Math.max(3, Math.min(100, pct))}%` }}
                                      />
                                    </div>

                                    {/* Interactive A–F Distribution Bar Chart */}
                                    <div className="pt-2">
                                      <div className="text-xs font-medium text-muted-foreground mb-3">
                                        Rozložení známek (A–F)
                                      </div>
                                      <div className="grid grid-cols-6 gap-2 items-end h-32 pt-4 px-1">
                                        {detail.passRate.summary.grades.map((g) => {
                                          const heightPct = Math.round((g.count / maxGradeCount) * 100);
                                          const barColor = g.isFail
                                            ? 'bg-rose-500'
                                            : g.label === 'A' || g.label === 'B'
                                              ? 'bg-emerald-500'
                                              : 'bg-amber-500';
                                          return (
                                            <div
                                              key={g.label}
                                              className="flex flex-col items-center justify-end h-full gap-1.5"
                                            >
                                              <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                                                {g.count}
                                              </span>
                                              <div className="w-full max-w-9 bg-muted/60 rounded-t-xl flex items-end h-20 overflow-hidden">
                                                <div
                                                  className={`w-full rounded-t-xl ${barColor} transition-all duration-500`}
                                                  style={{ height: `${g.count > 0 ? Math.max(10, heightPct) : 0}%` }}
                                                />
                                              </div>
                                              <span className="text-xs font-mono font-semibold">
                                                {g.label}
                                              </span>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  </CardContent>
                                </Card>
                              );
                            })()}

                            <Card size="sm">
                              <CardContent>
                                <Table>
                                  <TableHeader>
                                    <TableRow>
                                      <TableHead>Termín</TableHead>
                                      {detail.passRate.headers.map((h) => (
                                        <TableHead key={h} className="text-center font-mono">
                                          {h}
                                        </TableHead>
                                      ))}
                                    </TableRow>
                                  </TableHeader>
                                  <TableBody>
                                    {detail.passRate.rows.map((r, i) => (
                                      <TableRow key={i}>
                                        <TableCell className="font-medium">{r.term}</TableCell>
                                        {detail.passRate!.headers.map((h) => (
                                          <TableCell key={h} className="text-center font-mono tabular-nums">
                                            {r.values[h] || '0'}
                                          </TableCell>
                                        ))}
                                      </TableRow>
                                    ))}
                                  </TableBody>
                                </Table>
                              </CardContent>
                            </Card>

                            {detail.passRate.isUrl && (
                              <Button
                                variant="outline"
                                size="sm"
                                render={
                                  <a href={detail.passRate.isUrl} target="_blank" rel="noreferrer" />
                                }
                              >
                                Otevřít tabulku úspěšnosti v IS <ExternalLink />
                              </Button>
                            )}
                          </>
                        )}
                      </TabsContent>
                    </>
                  )}
                </Tabs>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
