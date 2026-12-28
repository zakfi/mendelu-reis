import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  History,
  Info,
  Loader2,
  Lock,
  MapPin,
  RefreshCw,
  Search,
  ShieldAlert,
  User,
  Users,
} from 'lucide-react';
import type { ExamClassmate, ExamDetail, ExamsPayload, ExamTerm } from '@shared/types';
import { api } from '@/api/client';
import { WatchButton } from '@/components/WatchButton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useApp } from '@/context/AppContext';
import { useReconnect } from '@/lib/connection';
import { cacheScope, readSwr, writeSwr } from '@/lib/swrCache';

type ExamTab = 'registered' | 'available' | 'blocked' | 'history' | 'without';

export function ExamsPage() {
  const { user, setExamAvailableCount, pushToast, openPerson, openSubject } = useApp();
  const scope = cacheScope(user);
  const [data, setData] = useState<ExamsPayload | null>(() => readSwr<ExamsPayload>(scope, 'exams'));
  const [loading, setLoading] = useState(() => !readSwr<ExamsPayload>(scope, 'exams'));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ExamTab>('registered');
  const [query, setQuery] = useState('');
  const [hideClashes, setHideClashes] = useState(false);
  const [extrasLoaded, setExtrasLoaded] = useState(false);

  const [detailModal, setDetailModal] = useState<{
    term: ExamTerm;
    loading: boolean;
    detail: ExamDetail | null;
    reasons: string[] | null;
    classmates: ExamClassmate[] | null;
    loadingClassmates: boolean;
    modalTab: 'info' | 'classmates';
  } | null>(null);

  const [confirmAction, setConfirmAction] = useState<{
    term: ExamTerm;
    action: 'register' | 'unregister';
    submitting: boolean;
  } | null>(null);

  async function load(refresh = false, extras = false): Promise<ExamsPayload | null> {
    if (refresh || data) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await api.getExams(refresh, extras);
      setData(res);
      writeSwr(scope, 'exams', res);
      setExamAvailableCount(res.available.length);
      if (extras || res.history.length > 0 || res.withoutTerms.length > 0) {
        setExtrasLoaded(true);
      }
      return res;
    } catch (err) {
      if (!data) setError((err as Error).message);
      return null;
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    if (data) setExamAvailableCount(data.available.length);
    const linkedTermId = new URLSearchParams(window.location.search).get('termin');
    if (linkedTermId) openLinkedTerm(linkedTermId);
    else load(false, false);
  }, [scope]);
  useReconnect(() => load(false));

  /** Opened from a notification: show that term and offer registration straight away. */
  async function openLinkedTerm(termId: string) {
    window.history.replaceState({}, '', '/zkousky');
    const fresh = await load(true);
    if (!fresh) return;
    const term = [...fresh.registered, ...fresh.available, ...fresh.blocked].find((t) => t.id === termId);
    if (!term) {
      pushToast('info', 'Tenhle termín už v ISu není.');
      return;
    }
    setActiveTab(term.section);
    setQuery(term.code || term.subject);
    if (term.oneClick?.action === 'register') {
      setConfirmAction({ term, action: 'register', submitting: false });
    } else if (term.section === 'available') {
      pushToast('info', 'Místo mezitím někdo obsadil.');
    } else if (term.section === 'blocked') {
      openDetail(term);
    }
  }

  // Lazy-fetch History / Without terms tabs on first click
  useEffect(() => {
    if ((activeTab === 'history' || activeTab === 'without') && !extrasLoaded && !loading) {
      load(false, true);
    }
  }, [activeTab, extrasLoaded, loading]);

  async function openDetail(term: ExamTerm) {
    setDetailModal({
      term,
      loading: true,
      detail: null,
      reasons: null,
      classmates: null,
      loadingClassmates: false,
      modalTab: 'info',
    });
    try {
      const [detail, reasonRes] = await Promise.all([
        term.hasInfo ? api.getExamDetail(term.id).catch(() => null) : Promise.resolve(null),
        term.hasReason ? api.getExamReason(term.id).catch(() => null) : Promise.resolve(null),
      ]);
      setDetailModal((prev) =>
        prev
          ? {
              ...prev,
              loading: false,
              detail,
              reasons: reasonRes?.reasons ?? null,
            }
          : null
      );
    } catch {
      setDetailModal((prev) => (prev ? { ...prev, loading: false } : null));
    }
  }

  async function loadClassmatesForModal(termId: string) {
    setDetailModal((prev) =>
      prev ? { ...prev, modalTab: 'classmates', loadingClassmates: prev.classmates === null } : null
    );
    try {
      const res = await api.getExamClassmates(termId);
      setDetailModal((prev) =>
        prev && prev.term.id === termId
          ? { ...prev, classmates: res.classmates, loadingClassmates: false }
          : prev
      );
    } catch {
      setDetailModal((prev) =>
        prev && prev.term.id === termId ? { ...prev, classmates: [], loadingClassmates: false } : prev
      );
    }
  }

  async function executeConfirmedMutation() {
    if (!confirmAction || !confirmAction.term.oneClick) return;
    const { term, action } = confirmAction;
    const oneClickUrl = confirmAction.term.oneClick.url;
    setConfirmAction({ ...confirmAction, submitting: true });

    try {
      const res =
        action === 'register'
          ? await api.registerExam(term.id, oneClickUrl)
          : await api.unregisterExam(term.id, oneClickUrl);

      if (res.exams) {
        setData(res.exams);
        writeSwr(scope, 'exams', res.exams);
        setExamAvailableCount(res.exams.available.length);
      }

      if (res.status === 'done') {
        pushToast('success', res.message);
        setConfirmAction(null);
        if (action === 'register') setActiveTab('registered');
      } else {
        pushToast('error', res.isMessage ? `${res.message} (${res.isMessage})` : res.message);
        setConfirmAction(null);
      }
    } catch (err) {
      pushToast('error', (err as Error).message);
      setConfirmAction(null);
    }
  }

  const filteredTerms = useMemo(() => {
    if (!data) return [];
    const list =
      activeTab === 'registered'
        ? data.registered
        : activeTab === 'available'
          ? data.available
          : activeTab === 'blocked'
            ? data.blocked
            : [];
    const q = query.trim().toLowerCase();
    return list.filter((t) => {
      if (activeTab === 'available' && hideClashes && t.clash) return false;
      if (!q) return true;
      return (
        t.subject.toLowerCase().includes(q) ||
        t.code.toLowerCase().includes(q) ||
        t.teacher.toLowerCase().includes(q) ||
        t.room.toLowerCase().includes(q) ||
        t.kind.toLowerCase().includes(q)
      );
    });
  }, [data, activeTab, query, hideClashes]);

  function renderCapacity(t: ExamTerm) {
    if (t.registeredCount === null || t.capacity === null || t.capacity <= 0) {
      return <span className="font-mono text-xs text-muted-foreground">{t.capacityRaw || '—'}</span>;
    }
    const pct = Math.min(100, Math.round((t.registeredCount / t.capacity) * 100));
    return (
      <div className="flex items-center gap-2.5 min-w-28">
        <Progress value={pct} className="w-16" />
        <span className="font-mono text-xs text-muted-foreground tabular-nums shrink-0">
          {t.registeredCount}/{t.capacity}
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Zkoušky a termíny</h1>
          <p className="text-sm text-muted-foreground">
            Přihlašování a odhlašování přímo proti IS MENDELU s kontrolou kolizí
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            render={
              <a
                href="https://is.mendelu.cz/auth/student/terminy_seznam.pl?lang=cz"
                target="_blank"
                rel="noreferrer"
              />
            }
          >
            <ExternalLink />
            Otevřít v IS
          </Button>
          <Button variant="outline" size="sm" onClick={() => load(true)} disabled={refreshing}>
            <RefreshCw className={refreshing ? 'animate-spin' : ''} />
            Obnovit
          </Button>
        </div>
      </div>

      {/* Category Tabs */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as ExamTab)}>
        <div className="overflow-x-auto pb-1">
          <TabsList>
            <TabsTrigger value="registered">
              Přihlášené
              <Badge variant="secondary" className="font-mono ml-1">
                {data?.registered.length ?? 0}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="available">
              Dostupné
              <Badge variant="secondary" className="font-mono ml-1">
                {data?.available.length ?? 0}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="blocked">
              Nedostupné
              <Badge variant="secondary" className="font-mono ml-1">
                {data?.blocked.length ?? 0}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="history">
              Historie
              <Badge variant="secondary" className="font-mono ml-1">
                {data?.history.length ?? 0}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="without">
              Bez termínu
              <Badge variant="secondary" className="font-mono ml-1">
                {data?.withoutTerms.length ?? 0}
              </Badge>
            </TabsTrigger>
          </TabsList>
        </div>
      </Tabs>

      {/* Search & Filter */}
      {(activeTab === 'registered' || activeTab === 'available' || activeTab === 'blocked') && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="relative flex-1">
            <Search className="size-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Hledat předmět, kód, místnost nebo vyučujícího…"
              className="pl-10"
            />
          </div>
          {activeTab === 'available' && (
            <div className="flex items-center gap-2 shrink-0">
              <Checkbox
                id="hide-clashes"
                checked={hideClashes}
                onCheckedChange={(checked) => setHideClashes(Boolean(checked))}
              />
              <Label htmlFor="hide-clashes" className="cursor-pointer font-normal text-muted-foreground">
                Skrýt kolize v rozvrhu
              </Label>
            </div>
          )}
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
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-4xl" />
          ))}
        </div>
      ) : activeTab === 'history' ? (
        <Card>
          <CardContent className="p-0">
            {!data?.history.length ? (
              <div className="py-12 text-center text-muted-foreground space-y-2">
                <History className="size-8 mx-auto opacity-40" />
                <p>Zatím žádná historie termínů v tomto období.</p>
              </div>
            ) : (
              <div className="divide-y">
                {data.history.map((h, i) => (
                  <div
                    key={i}
                    className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        {h.code && (
                          <Badge variant="outline" className="font-mono">
                            {h.code}
                          </Badge>
                        )}
                        <span className="font-medium">{h.subject}</span>
                      </div>
                      <div className="text-xs text-muted-foreground flex items-center gap-3 flex-wrap">
                        <span className="font-mono">{h.dateRaw}</span>
                        {h.kind && <span>{h.kind}</span>}
                        {h.room && <span>{h.room}</span>}
                        {h.teacher && <span>{h.teacher}</span>}
                      </div>
                    </div>
                    {h.result && <Badge>{h.result}</Badge>}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : activeTab === 'without' ? (
        <Card>
          <CardContent className="p-0">
            {!data?.withoutTerms.length ? (
              <div className="py-12 text-center text-muted-foreground">
                Všechny předměty mají vypsané termíny.
              </div>
            ) : (
              <div className="divide-y">
                {data.withoutTerms.map((s, i) => (
                  <div key={i} className="px-6 py-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      {s.code && (
                        <Badge variant="outline" className="font-mono">
                          {s.code}
                        </Badge>
                      )}
                      <span className="font-medium">{s.subject}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {s.completion && <Badge variant="secondary">{s.completion}</Badge>}
                      <WatchButton target={{ code: s.code, subject: s.subject }} />
                      {s.subjectId && (
                        <Button variant="link" size="xs" onClick={() => openSubject(s.subjectId!)}>
                          Detail předmětu
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : filteredTerms.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            {activeTab === 'registered'
              ? 'Momentálně nejsi přihlášen na žádný termín.'
              : activeTab === 'available'
                ? 'Žádné dostupné termíny neodpovídají filtru.'
                : 'Žádné blokované termíny.'}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filteredTerms.map((t) => (
            <Card
              key={t.id}
              size="sm"
              className={
                t.section === 'registered'
                  ? 'ring-primary/35'
                  : t.clash
                    ? 'ring-destructive/30'
                    : ''
              }
            >
              <CardContent className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-2 min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {t.code && (
                      <Badge variant="outline" className="font-mono">
                        {t.code}
                      </Badge>
                    )}
                    <Badge variant={t.section === 'registered' ? 'default' : 'secondary'}>
                      {t.kind || 'Termín'}
                    </Badge>
                    <Badge variant="secondary">{t.termTypeLabel}</Badge>
                    {t.clash && (
                      <Badge variant="destructive">
                        <AlertTriangle /> Kolize v rozvrhu
                      </Badge>
                    )}
                    {t.waitingList && <Badge variant="outline">Čekárna</Badge>}
                  </div>

                  <h3 className="font-semibold text-base leading-snug">{t.subject}</h3>

                  <div className="flex items-center gap-x-4 gap-y-1 flex-wrap text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5 font-mono font-medium text-primary">
                      <CalendarClock className="size-3.5" />
                      {t.dateRaw}
                    </span>
                    {t.room && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="size-3.5" />
                        {t.room}
                      </span>
                    )}
                    {t.teacher && (
                      <button
                        onClick={() => t.teacherId && openPerson(t.teacherId)}
                        className="inline-flex items-center gap-1 hover:text-foreground transition"
                      >
                        <User className="size-3.5" />
                        {t.teacher}
                      </button>
                    )}
                  </div>

                  {(t.regTo || t.unregTo) && (
                    <div className="flex items-center gap-4 flex-wrap text-xs text-muted-foreground">
                      {t.regTo && t.regTo !== '--' && (
                        <span>
                          Přihlašování do: <strong className="font-mono text-foreground">{t.regTo}</strong>
                        </span>
                      )}
                      {t.unregTo && t.unregTo !== '--' && (
                        <span>
                          Odhlašování do: <strong className="font-mono text-foreground">{t.unregTo}</strong>
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap sm:flex-nowrap items-center justify-between lg:justify-end gap-3 pt-3 lg:pt-0 border-t lg:border-t-0">
                  {renderCapacity(t)}

                  <div className="flex items-center gap-2">
                    {(t.hasInfo || t.hasReason) && (
                      <Button variant="outline" size="sm" onClick={() => openDetail(t)}>
                        <Info />
                        {t.section === 'blocked' ? 'Důvod' : 'Info'}
                      </Button>
                    )}

                    {t.waitingListUrl && t.section !== 'registered' && (
                      <Button
                        variant="outline"
                        size="sm"
                        render={<a href={t.waitingListUrl} target="_blank" rel="noreferrer" />}
                      >
                        Čekárna v IS <ExternalLink />
                      </Button>
                    )}

                    {t.section === 'available' && t.oneClick?.action === 'register' && (
                      <Button
                        size="sm"
                        onClick={() => setConfirmAction({ term: t, action: 'register', submitting: false })}
                      >
                        <CheckCircle2 />
                        Přihlásit se
                      </Button>
                    )}

                    {t.section === 'registered' && t.oneClick?.action === 'unregister' && (
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => setConfirmAction({ term: t, action: 'unregister', submitting: false })}
                      >
                        Odhlásit se
                      </Button>
                    )}

                    {!t.oneClick && t.section !== 'blocked' && (
                      <Button
                        variant="outline"
                        size="sm"
                        render={<a href={t.isAppUrl} target="_blank" rel="noreferrer" />}
                      >
                        V IS <ExternalLink />
                      </Button>
                    )}

                    {t.section !== 'registered' && t.oneClick?.action !== 'register' && (
                      <WatchButton target={{ termId: t.id }} />
                    )}

                    {t.section === 'blocked' && (
                      <Badge variant="outline" className="hidden sm:inline-flex h-8 px-3 text-muted-foreground">
                        <Lock /> Uzamčeno
                      </Badge>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Term Detail / Block Reason Dialog */}
      <Dialog open={Boolean(detailModal)} onOpenChange={(open) => !open && setDetailModal(null)}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
          {detailModal && (
            <>
              <DialogHeader>
                {detailModal.term.code && (
                  <Badge variant="outline" className="font-mono w-fit">
                    {detailModal.term.code}
                  </Badge>
                )}
                <DialogTitle>{detailModal.term.subject}</DialogTitle>
                <DialogDescription>
                  {detailModal.term.kind} · {detailModal.term.termTypeLabel}
                </DialogDescription>
              </DialogHeader>

              {detailModal.loading ? (
                <div className="space-y-3 py-4">
                  <Skeleton className="h-24 w-full rounded-2xl" />
                  <Skeleton className="h-16 w-full rounded-2xl" />
                </div>
              ) : (
                <Tabs
                  value={detailModal.modalTab}
                  onValueChange={(v) => {
                    if (v === 'classmates' && detailModal.classmates === null) {
                      loadClassmatesForModal(detailModal.term.id);
                    } else {
                      setDetailModal((prev) =>
                        prev ? { ...prev, modalTab: v as 'info' | 'classmates' } : null
                      );
                    }
                  }}
                  className="space-y-4"
                >
                  <TabsList>
                    <TabsTrigger value="info">
                      <Info className="size-3.5" />
                      Podrobnosti
                    </TabsTrigger>
                    <TabsTrigger value="classmates">
                      <Users className="size-3.5" />
                      Kdo jde se mnou
                    </TabsTrigger>
                  </TabsList>

                  <TabsContent value="info" className="space-y-4">
                    {detailModal.reasons && detailModal.reasons.length > 0 && (
                      <Alert variant="destructive">
                        <ShieldAlert className="size-4" />
                        <AlertTitle>Proč se nelze přihlásit (dle IS)</AlertTitle>
                        <AlertDescription className="space-y-1">
                          {detailModal.reasons.map((r, i) => (
                            <p key={i}>{r}</p>
                          ))}
                        </AlertDescription>
                      </Alert>
                    )}

                    <div className="rounded-2xl border divide-y text-sm">
                      <div className="p-3 flex justify-between gap-4">
                        <span className="text-muted-foreground">Datum a čas</span>
                        <span className="font-mono font-medium tabular-nums">
                          {detailModal.detail?.date || detailModal.term.dateRaw}
                        </span>
                      </div>
                      {detailModal.detail?.duration && (
                        <div className="p-3 flex justify-between gap-4">
                          <span className="text-muted-foreground">Délka</span>
                          <span>{detailModal.detail.duration}</span>
                        </div>
                      )}
                      <div className="p-3 flex justify-between gap-4">
                        <span className="text-muted-foreground">Místnost</span>
                        <span>{detailModal.detail?.room || detailModal.term.room || '—'}</span>
                      </div>
                      <div className="p-3 flex justify-between gap-4">
                        <span className="text-muted-foreground">Vyučující</span>
                        <span>{detailModal.detail?.teacher || detailModal.term.teacher || '—'}</span>
                      </div>
                      <div className="p-3 flex justify-between gap-4">
                        <span className="text-muted-foreground">Kapacita</span>
                        <span className="font-mono tabular-nums">
                          {detailModal.detail?.capacity || detailModal.term.capacityRaw || '—'}
                        </span>
                      </div>
                    </div>

                    {detailModal.detail?.note && (
                      <div className="space-y-1">
                        <div className="text-xs font-medium text-muted-foreground">Poznámka k termínu</div>
                        <p className="text-sm whitespace-pre-line rounded-2xl bg-muted/60 p-3.5">
                          {detailModal.detail.note}
                        </p>
                      </div>
                    )}

                    {detailModal.detail?.requirements && (
                      <div className="space-y-1">
                        <div className="text-xs font-medium text-muted-foreground">Podmínky</div>
                        <p className="text-sm whitespace-pre-line rounded-2xl bg-muted/60 p-3.5">
                          {detailModal.detail.requirements}
                        </p>
                      </div>
                    )}
                  </TabsContent>

                  <TabsContent value="classmates" className="space-y-2">
                    {detailModal.loadingClassmates ? (
                      <div className="space-y-2 py-2">
                        <Skeleton className="h-12 w-full rounded-2xl" />
                        <Skeleton className="h-12 w-full rounded-2xl" />
                      </div>
                    ) : !detailModal.classmates || detailModal.classmates.length === 0 ? (
                      <p className="py-8 text-center text-sm text-muted-foreground">
                        Seznam přihlášených spolužáků není u tohoto termínu veřejný nebo je termín prázdný.
                      </p>
                    ) : (
                      <div className="rounded-2xl border divide-y text-sm max-h-64 overflow-y-auto">
                        {detailModal.classmates.map((c, idx) => (
                          <div
                            key={idx}
                            className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="font-medium truncate">{c.name}</div>
                              {c.study && (
                                <div className="text-xs text-muted-foreground truncate">{c.study}</div>
                              )}
                            </div>
                            {c.registeredAt && (
                              <span className="font-mono text-xs text-muted-foreground tabular-nums shrink-0">
                                {c.registeredAt}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </TabsContent>
                </Tabs>
              )}

              <DialogFooter>
                <Button
                  variant="outline"
                  render={<a href={detailModal.term.isAppUrl} target="_blank" rel="noreferrer" />}
                >
                  Otevřít v IS <ExternalLink />
                </Button>
                <Button onClick={() => setDetailModal(null)}>Zavřít</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Confirm REAL Registration / Unregistration Dialog */}
      <Dialog
        open={Boolean(confirmAction)}
        onOpenChange={(open) => !open && !confirmAction?.submitting && setConfirmAction(null)}
      >
        <DialogContent>
          {confirmAction && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {confirmAction.action === 'register'
                    ? 'Potvrdit přihlášení na zkoušku'
                    : 'Potvrdit odhlášení ze zkoušky'}
                </DialogTitle>
                <DialogDescription>
                  Akce se provede přímo v IS MENDELU a stav se vzápětí ověří opětovným načtením.
                </DialogDescription>
              </DialogHeader>

              <div className="rounded-2xl border bg-muted/40 p-4 text-sm space-y-1.5">
                <div className="font-semibold">
                  {confirmAction.term.code ? `${confirmAction.term.code} — ` : ''}
                  {confirmAction.term.subject}
                </div>
                <Separator className="my-2" />
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Datum</span>
                  <span className="font-mono font-medium">{confirmAction.term.dateRaw}</span>
                </div>
                {confirmAction.term.room && (
                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground">Místnost</span>
                    <span className="font-medium">{confirmAction.term.room}</span>
                  </div>
                )}
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Typ</span>
                  <span>
                    {confirmAction.term.kind} ({confirmAction.term.termTypeLabel})
                  </span>
                </div>
                {confirmAction.term.unregTo && confirmAction.term.unregTo !== '--' && (
                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground">Odhlašování do</span>
                    <span className="font-mono">{confirmAction.term.unregTo}</span>
                  </div>
                )}
              </div>

              {confirmAction.term.clash && confirmAction.action === 'register' && (
                <Alert variant="destructive">
                  <AlertTriangle className="size-4" />
                  <AlertDescription>
                    IS hlásí časovou kolizi tohoto termínu s tvým rozvrhem.
                  </AlertDescription>
                </Alert>
              )}

              <DialogFooter>
                <Button
                  variant="outline"
                  disabled={confirmAction.submitting}
                  onClick={() => setConfirmAction(null)}
                >
                  Zrušit
                </Button>
                <Button
                  variant={confirmAction.action === 'register' ? 'default' : 'destructive'}
                  disabled={confirmAction.submitting}
                  onClick={executeConfirmedMutation}
                >
                  {confirmAction.submitting && <Loader2 className="animate-spin" />}
                  {confirmAction.submitting
                    ? 'Ověřuji a odesílám…'
                    : confirmAction.action === 'register'
                      ? 'Ano, přihlásit se'
                      : 'Ano, odhlásit se'}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
