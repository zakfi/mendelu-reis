import { useEffect, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Coins,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  FileText,
  Globe,
  Landmark,
  Loader2,
  Mail,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  AcademicTimelinePayload,
  CertificateKind,
  CertificatesPayload,
  FinancePayload,
} from '@shared/types';
import { api } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { type AdminSubTab, useApp } from '@/context/AppContext';
import { cacheScope, readSwr, writeSwr } from '@/lib/swrCache';

const CERTIFICATE_OPTIONS: {
  kind: CertificateKind;
  title: string;
  subtitle: string;
  badge: string;
  sealed: boolean;
}[] = [
  {
    kind: 'confirm_cz',
    title: 'Potvrzení o studiu (CZ)',
    subtitle:
      'Oficiální PDF s elektronickou pečetí MENDELU — platné pro dopravce, banky, úřady i brigády.',
    badge: 'El. pečeť · Česky',
    sealed: true,
  },
  {
    kind: 'confirm_en',
    title: 'Confirmation of Study (EN)',
    subtitle:
      'Oficiální anglické potvrzení o studiu opatřené elektronickou pečetí univerzity.',
    badge: 'El. pečeť · Anglicky',
    sealed: true,
  },
  {
    kind: 'transcript_cz',
    title: 'Přehled výsledků studia',
    subtitle:
      'Elektronicky zpečetěný výpis všech absolvovaných předmětů, kreditů a známek.',
    badge: 'El. pečeť · Výpis známek',
    sealed: true,
  },
  {
    kind: 'classic_pdf',
    title: 'Klasické potvrzení k tisku',
    subtitle: 'Standardní tiskové PDF bez elektronické pečeti (např. pro ruční potvrzení na studijním).',
    badge: 'Tiskové PDF',
    sealed: false,
  },
];

export function AdminPage() {
  const { user, adminSubTab, setAdminSubTab, pushToast } = useApp();
  const scope = cacheScope(user);

  const [certs, setCerts] = useState<CertificatesPayload | null>(() =>
    readSwr<CertificatesPayload>(scope, 'certificates')
  );
  const [loadingCerts, setLoadingCerts] = useState(() => !readSwr<CertificatesPayload>(scope, 'certificates'));
  const [generatingKind, setGeneratingKind] = useState<CertificateKind | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{ title: string; url: string } | null>(null);

  const [finance, setFinance] = useState<FinancePayload | null>(() =>
    readSwr<FinancePayload>(scope, 'finance')
  );
  const [loadingFinance, setLoadingFinance] = useState(false);

  const [timeline, setTimeline] = useState<AcademicTimelinePayload | null>(() =>
    readSwr<AcademicTimelinePayload>(scope, 'timeline')
  );
  const [loadingTimeline, setLoadingTimeline] = useState(false);

  async function loadCerts(refresh = false) {
    setLoadingCerts(true);
    try {
      const res = await api.getCertificates(refresh);
      setCerts(res);
      writeSwr(scope, 'certificates', res);
    } catch (err) {
      if (!certs) pushToast('error', (err as Error).message);
    } finally {
      setLoadingCerts(false);
    }
  }

  async function loadFinance(refresh = false) {
    setLoadingFinance(true);
    try {
      const res = await api.getFinance(refresh);
      setFinance(res);
      writeSwr(scope, 'finance', res);
    } catch (err) {
      if (!finance) pushToast('error', (err as Error).message);
    } finally {
      setLoadingFinance(false);
    }
  }

  async function loadTimeline(refresh = false) {
    setLoadingTimeline(true);
    try {
      const res = await api.getTimeline(refresh);
      setTimeline(res);
      writeSwr(scope, 'timeline', res);
    } catch (err) {
      if (!timeline) pushToast('error', (err as Error).message);
    } finally {
      setLoadingTimeline(false);
    }
  }

  useEffect(() => {
    if (adminSubTab === 'certificates') loadCerts(false);
    else if (adminSubTab === 'finance' && !finance) loadFinance(false);
    else if (adminSubTab === 'timeline' && !timeline) loadTimeline(false);
  }, [adminSubTab, scope]);

  async function handleGenerate(kind: CertificateKind, label: string) {
    setGeneratingKind(kind);
    try {
      const res = await api.generateCertificate(kind);
      setCerts(res.certificates);
      writeSwr(scope, 'certificates', res.certificates);
      pushToast('success', res.message);

      if (res.directDownloadPath) {
        setPreviewDoc({
          title: label,
          url: api.fileDownloadUrl(res.directDownloadPath, true),
        });
      }
    } catch (err) {
      pushToast('error', (err as Error).message);
    } finally {
      setGeneratingKind(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Potvrzení o studiu a administrativa</h1>
          <p className="text-sm text-muted-foreground">
            Generování elektronicky zpečetěného potvrzení o studiu, stipendia, platby a harmonogram
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            render={<a href="https://outlook.com/mendelu.cz" target="_blank" rel="noreferrer" />}
          >
            <Mail />
            Univerzitní e-mail (O365)
            <ExternalLink />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (adminSubTab === 'certificates') loadCerts(true);
              else if (adminSubTab === 'finance') loadFinance(true);
              else loadTimeline(true);
            }}
            disabled={loadingCerts || loadingFinance || loadingTimeline}
          >
            <RefreshCw
              className={loadingCerts || loadingFinance || loadingTimeline ? 'animate-spin' : ''}
            />
            Obnovit
          </Button>
        </div>
      </div>

      {/* Sub-Tabs */}
      <Tabs value={adminSubTab} onValueChange={(v) => setAdminSubTab(v as AdminSubTab)}>
        <div className="overflow-x-auto pb-1">
          <TabsList>
            <TabsTrigger value="certificates">
              <FileCheck2 className="size-3.5" />
              Potvrzení o studiu
            </TabsTrigger>
            <TabsTrigger value="finance">
              <Coins className="size-3.5" />
              Stipendia a platby
            </TabsTrigger>
            <TabsTrigger value="timeline">
              <CalendarClock className="size-3.5" />
              Harmonogram roku
            </TabsTrigger>
          </TabsList>
        </div>
      </Tabs>

      {/* ==================== TAB 1: POTVRZENÍ O STUDIU ==================== */}
      {adminSubTab === 'certificates' && (
        <div className="space-y-6">
          {/* Instant Generation Cards */}
          <div className="grid sm:grid-cols-2 gap-4">
            {CERTIFICATE_OPTIONS.map((opt) => {
              const busy = generatingKind === opt.kind;
              return (
                <Card
                  key={opt.kind}
                  size="sm"
                  className={opt.kind === 'confirm_cz' ? 'ring-primary/35' : ''}
                >
                  <CardHeader>
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant={opt.sealed ? 'default' : 'secondary'}>
                        {opt.sealed ? <ShieldCheck className="size-3" /> : <FileText className="size-3" />}
                        {opt.badge}
                      </Badge>
                      {opt.kind === 'confirm_en' && <Globe className="size-4 text-muted-foreground" />}
                    </div>
                    <CardTitle className="text-base pt-1">{opt.title}</CardTitle>
                    <CardDescription className="text-xs leading-relaxed">
                      {opt.subtitle}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="pt-0">
                    <Button
                      size="sm"
                      variant={opt.kind === 'confirm_cz' ? 'default' : 'outline'}
                      disabled={Boolean(generatingKind)}
                      onClick={() => handleGenerate(opt.kind, opt.title)}
                      className="w-full"
                    >
                      {busy ? (
                        <>
                          <Loader2 className="animate-spin" />
                          Generuji v IS MENDELU…
                        </>
                      ) : (
                        <>
                          <Sparkles />
                          Vygenerovat PDF
                        </>
                      )}
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Stored / Generated Documents in IS Úložiště */}
          <Card>
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">Vygenerované dokumenty ke stažení</CardTitle>
                <CardDescription>
                  Dokumenty uložené v tvém Úložišti IS MENDELU připravené k okamžitému stažení nebo náhledu
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                {certs?.storageIsUrl && (
                  <Button
                    variant="outline"
                    size="xs"
                    render={<a href={certs.storageIsUrl} target="_blank" rel="noreferrer" />}
                  >
                    Úložiště v IS <ExternalLink />
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="p-0 border-t">
              {loadingCerts && !certs ? (
                <div className="p-5 space-y-3">
                  <Skeleton className="h-14 w-full rounded-2xl" />
                  <Skeleton className="h-14 w-full rounded-2xl" />
                </div>
              ) : !certs || certs.items.length === 0 ? (
                <div className="py-10 px-6 text-center text-sm text-muted-foreground space-y-2">
                  <FileCheck2 className="size-8 mx-auto opacity-40" />
                  <p>Zatím nemáš v Úložišti žádné vygenerované potvrzení.</p>
                  <p className="text-xs">
                    Klikni výše na <strong>Vygenerovat PDF</strong> a dokument se během pár vteřin připraví.
                  </p>
                </div>
              ) : (
                <div className="divide-y">
                  {certs.items.map((doc) => (
                    <div
                      key={doc.id}
                      className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-muted/30 transition"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-sm">{doc.title}</span>
                          {doc.sealed && (
                            <Badge variant="secondary" className="text-[10px]">
                              <ShieldCheck className="size-3 text-primary" />
                              El. pečeť
                            </Badge>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground flex items-center gap-3 flex-wrap font-mono tabular-nums">
                          {doc.createdAt && <span>Vystaveno: {doc.createdAt}</span>}
                          {doc.validUntil && <span>Platnost do: {doc.validUntil}</span>}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setPreviewDoc({
                              title: doc.title,
                              url: api.fileDownloadUrl(doc.downloadPath, true),
                            })
                          }
                        >
                          <Eye />
                          Náhled
                        </Button>
                        <Button
                          size="sm"
                          render={<a href={api.fileDownloadUrl(doc.downloadPath, false)} />}
                        >
                          <Download />
                          Stáhnout PDF
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ==================== TAB 2: STIPENDIA & PLATBY ==================== */}
      {adminSubTab === 'finance' && (
        <div className="space-y-5">
          {loadingFinance && !finance ? (
            <div className="space-y-3">
              <Skeleton className="h-28 w-full rounded-4xl" />
              <Skeleton className="h-44 w-full rounded-4xl" />
            </div>
          ) : (
            <>
              <Card size="sm">
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2">
                      <Landmark className="size-4 text-primary" />
                      Režim financování studia
                    </CardTitle>
                    <CardDescription>Přehled financování a poplatků spojených se studiem</CardDescription>
                  </div>
                  {finance?.isUrl && (
                    <Button
                      variant="outline"
                      size="xs"
                      render={<a href={finance.isUrl} target="_blank" rel="noreferrer" />}
                    >
                      V IS <ExternalLink />
                    </Button>
                  )}
                </CardHeader>
                <CardContent className="space-y-2">
                  {!finance || finance.financingCodes.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Standardní doba studia (žádné vyměřené poplatky).
                    </p>
                  ) : (
                    finance.financingCodes.map((fc, i) => (
                      <div
                        key={i}
                        className="rounded-2xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                      >
                        <span className="font-medium">{fc.code}</span>
                        <span className="text-xs font-mono text-muted-foreground tabular-nums">
                          {/\d/.test(fc.to) ? `${fc.from} – ${fc.to}` : `od ${fc.from}`}
                        </span>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              <div className="grid lg:grid-cols-2 gap-5">
                <Card size="sm">
                  <CardHeader>
                    <CardTitle className="text-base">Vyplacená stipendia</CardTitle>
                    <CardDescription>Přehled přiznaných a vyplacených stipendií</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {!finance || finance.stipends.length === 0 ? (
                      <p className="text-sm text-muted-foreground py-4 text-center">
                        V tomto období zatím nejsou evidována žádná vyplacená stipendia.
                      </p>
                    ) : (
                      finance.stipends.map((st, idx) => (
                        <div
                          key={idx}
                          className="rounded-2xl border p-3.5 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-sm truncate">{st.title}</div>
                            <div className="text-xs text-muted-foreground font-mono tabular-nums">
                              {[st.paidAt, st.period].filter(Boolean).join(' · ')}
                            </div>
                          </div>
                          <Badge className="font-mono tabular-nums shrink-0">{st.amount}</Badge>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>

                <Card size="sm">
                  <CardHeader>
                    <CardTitle className="text-base">Předpisy plateb a poplatky</CardTitle>
                    <CardDescription>Školné, koleje nebo mimořádné poplatky v IS</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {!finance || finance.fees.length === 0 ? (
                      <div className="py-4 text-center text-sm text-muted-foreground flex flex-col items-center gap-1.5">
                        <CheckCircle2 className="size-6 text-primary" />
                        <span>Nemáš žádné neuhrazené poplatky ani předpisy plateb.</span>
                      </div>
                    ) : (
                      finance.fees.map((fee, idx) => (
                        <div key={idx} className="rounded-2xl border p-3.5 space-y-1 text-sm">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium">{fee.type || 'Poplatek'}</span>
                            <span className="font-mono font-semibold tabular-nums">{fee.amount}</span>
                          </div>
                          <div className="text-xs text-muted-foreground font-mono tabular-nums flex flex-wrap gap-3">
                            {fee.account && <span>Účet: {fee.account}</span>}
                            {fee.variableSymbol && <span>VS: {fee.variableSymbol}</span>}
                            {fee.dueDate && <span>Splatnost: {fee.dueDate}</span>}
                          </div>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>
            </>
          )}
        </div>
      )}

      {/* ==================== TAB 3: HARMONOGRAM AKADEMICKÉHO ROKU ==================== */}
      {adminSubTab === 'timeline' && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Harmonogram akademického roku</CardTitle>
              <CardDescription>
                {timeline?.periodLabel || user?.activeStudy.periodLabel} · klíčové termíny semestru
              </CardDescription>
            </div>
            {timeline?.isUrl && (
              <Button
                variant="outline"
                size="xs"
                render={<a href={timeline.isUrl} target="_blank" rel="noreferrer" />}
              >
                V IS <ExternalLink />
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {loadingTimeline && !timeline ? (
              <div className="space-y-3">
                <Skeleton className="h-14 w-full rounded-2xl" />
                <Skeleton className="h-14 w-full rounded-2xl" />
                <Skeleton className="h-14 w-full rounded-2xl" />
              </div>
            ) : !timeline || timeline.milestones.length === 0 ? (
              <p className="text-sm text-muted-foreground py-8 text-center">
                Harmonogram pro toto období nebyl v IS nalezen.
              </p>
            ) : (
              <div className="relative pl-6 space-y-4 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-px before:bg-border">
                {timeline.milestones.map((m, idx) => (
                  <div key={idx} className="relative">
                    <span
                      className={`absolute -left-[19px] top-1.5 size-3 rounded-full ring-4 ring-background ${
                        m.isCurrent
                          ? 'bg-emerald-500'
                          : m.isNext
                            ? 'bg-amber-500'
                            : m.isPast
                              ? 'bg-muted-foreground/40'
                              : 'bg-primary/60'
                      }`}
                    />
                    <div
                      className={`rounded-2xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                        m.isCurrent
                          ? 'border-emerald-500/40 bg-emerald-500/5'
                          : m.isNext
                            ? 'border-amber-500/35 bg-amber-500/5'
                            : m.isPast
                              ? 'opacity-65'
                              : ''
                      }`}
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-sm">{m.label}</span>
                          {m.isCurrent && <Badge>Právě probíhá</Badge>}
                          {m.isNext && <Badge variant="secondary">Nejbližší milník</Badge>}
                        </div>
                      </div>
                      <span className="font-mono text-xs text-muted-foreground tabular-nums shrink-0">
                        {m.dateRange}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Inline PDF Preview Modal for Generated Confirmations */}
      <Dialog open={Boolean(previewDoc)} onOpenChange={(open) => !open && setPreviewDoc(null)}>
        <DialogContent className="sm:max-w-5xl h-[85vh] flex flex-col">
          {previewDoc && (
            <>
              <DialogHeader className="pr-12 flex flex-row items-center justify-between gap-3">
                <DialogTitle className="truncate">{previewDoc.title}</DialogTitle>
                <Button
                  size="xs"
                  render={<a href={previewDoc.url.replace(/[?&]inline=1/, '')} />}
                >
                  <Download />
                  Stáhnout PDF
                </Button>
              </DialogHeader>
              <iframe
                src={previewDoc.url}
                title={previewDoc.title}
                className="flex-1 w-full rounded-2xl border bg-background"
              />
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
