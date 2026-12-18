import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Award,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FileText,
  FolderOpen,
  RefreshCw,
} from 'lucide-react';
import type { SubjectDetailPayload, SubjectRow, SubjectsPayload } from '@shared/types';
import { api } from '@/api/client';
import { Alert, AlertDescription } from '@/components/ui/alert';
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
import { useApp } from '@/context/AppContext';
import { cacheScope, readSwr, writeSwr } from '@/lib/swrCache';

type DetailTab = 'continuous' | 'tests' | 'syllabus' | 'passrate';

function gradeBadgeVariant(grade: string | null, result: string) {
  if (grade === 'A' || grade === 'B' || /započteno|splněno/i.test(result)) return 'default' as const;
  if (grade === 'C' || grade === 'D' || grade === 'E') return 'secondary' as const;
  if (grade === 'F' || /nezapočteno|nevyhověl/i.test(result)) return 'destructive' as const;
  return 'outline' as const;
}

export function SubjectsPage() {
  const { user, selectedSubjectId, clearSelectedSubject, openFolder } = useApp();
  const scope = cacheScope(user);
  const [data, setData] = useState<SubjectsPayload | null>(() => readSwr<SubjectsPayload>(scope, 'subjects'));
  const [selectedPeriod, setSelectedPeriod] = useState<string>('');
  const [loading, setLoading] = useState(() => !readSwr<SubjectsPayload>(scope, 'subjects'));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeSubject, setActiveSubject] = useState<SubjectRow | null>(null);
  const [detail, setDetail] = useState<SubjectDetailPayload | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailTab, setDetailTab] = useState<DetailTab>('continuous');

  async function load(opts?: { obdobi?: string; refresh?: boolean }) {
    if (opts?.refresh || (data && !opts?.obdobi)) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await api.getSubjects(opts);
      setData(res);
      if (!opts?.obdobi) {
        writeSwr(scope, 'subjects', res);
        const active = res.periods.find((p) => p.active);
        if (active) setSelectedPeriod(active.id);
      }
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

  async function openDetailModal(subject: SubjectRow) {
    setActiveSubject(subject);
    setDetail(null);
    setDetailTab('continuous');
    setLoadingDetail(true);
    try {
      const res = await api.getSubjectDetail(subject.id);
      setDetail(res);
      if (res.continuous.length === 0 && res.tests.length > 0) setDetailTab('tests');
      else if (res.continuous.length === 0 && res.tests.length === 0) setDetailTab('syllabus');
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

  const stats = data?.stats;
  const creditProgress =
    stats?.creditsRequired && stats?.creditsObtainedTotal !== null
      ? Math.min(100, Math.round((stats.creditsObtainedTotal / stats.creditsRequired) * 100))
      : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Předměty a známky</h1>
          <p className="text-sm text-muted-foreground">
            E-index, průběžné bodování, e-testy, sylabus a statistiky úspěšnosti
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {data && data.periods.length > 0 && (
            <Select
              value={selectedPeriod}
              onValueChange={(val) => {
                if (!val) return;
                const next = String(val);
                setSelectedPeriod(next);
                load({ obdobi: next });
              }}
            >
              <SelectTrigger size="sm" className="min-w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {data.periods.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => load({ obdobi: selectedPeriod || undefined, refresh: true })}
            disabled={refreshing}
          >
            <RefreshCw className={refreshing ? 'animate-spin' : ''} />
            Obnovit
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      {stats && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Card size="sm">
            <CardHeader>
              <CardDescription>Kredity v období</CardDescription>
              <CardTitle className="text-2xl font-mono text-primary">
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
              <CardTitle className="text-2xl font-mono">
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
              <CardTitle className="text-2xl font-mono">
                {stats.periodAverage !== null ? stats.periodAverage.toFixed(2) : '—'}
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

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full rounded-4xl" />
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
          {data.subjects.map((s) => (
            <Card
              key={s.id}
              size="sm"
              onClick={() => openDetailModal(s)}
              className="cursor-pointer transition hover:ring-primary/40"
            >
              <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="min-w-0 space-y-1.5">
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
                    {s.creditsExpected !== null && <span>{s.creditsExpected} ECTS</span>}
                    {s.attendanceSummary && <span>{s.attendanceSummary}</span>}
                    {s.resultDate && <span>Zapsáno: {s.resultDate}</span>}
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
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
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Subject Detail Sheet */}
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
                                            <TableCell key={cIdx} className="font-mono">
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
                                  <div className="font-mono font-semibold text-base text-primary">
                                    {test.points} / {test.maxPoints}
                                  </div>
                                  {test.successRate && (
                                    <div className="font-mono text-xs text-muted-foreground">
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
                            {detail.passRate.summary && detail.passRate.summary.total > 0 && (
                              <Card size="sm">
                                <CardHeader>
                                  <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <CardTitle className="text-2xl font-mono text-primary">
                                      {detail.passRate.summary.passPercent ?? 0} % úspěšnost
                                    </CardTitle>
                                    {detail.passRate.periodLabel && (
                                      <Badge variant="secondary">{detail.passRate.periodLabel}</Badge>
                                    )}
                                  </div>
                                  <CardDescription>
                                    {detail.passRate.summary.passed} úspěšných ·{' '}
                                    {detail.passRate.summary.failed} neúspěšných (celkem{' '}
                                    {detail.passRate.summary.total})
                                  </CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-3">
                                  <Progress value={detail.passRate.summary.passPercent ?? 0} />
                                  <div className="flex flex-wrap gap-1.5">
                                    {detail.passRate.summary.grades.map((g) => (
                                      <Badge
                                        key={g.label}
                                        variant={g.isFail ? 'destructive' : 'outline'}
                                        className="font-mono"
                                      >
                                        {g.label}: {g.count}
                                      </Badge>
                                    ))}
                                  </div>
                                </CardContent>
                              </Card>
                            )}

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
                                          <TableCell key={h} className="text-center font-mono">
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
