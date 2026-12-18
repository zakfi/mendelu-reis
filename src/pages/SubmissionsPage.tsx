import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Inbox,
  Lock,
  RefreshCw,
  Upload,
} from 'lucide-react';
import type { SubmissionItem, SubmissionsPayload } from '@shared/types';
import { api } from '@/api/client';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useApp } from '@/context/AppContext';
import { cacheScope, readSwr, writeSwr } from '@/lib/swrCache';

type SubTab = 'open' | 'submitted' | 'closed';

function deadlineCountdown(iso: string | null): { label: string; urgent: boolean } | null {
  if (!iso) return null;
  const target = new Date(iso).getTime();
  if (Number.isNaN(target)) return null;
  const diffMs = target - Date.now();
  if (diffMs < 0) return { label: 'Po termínu', urgent: true };
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  if (hours < 24) return { label: `Zbývá ${hours} hod`, urgent: true };
  const days = Math.ceil(hours / 24);
  return { label: `Zbývá ${days} dní`, urgent: days <= 3 };
}

export function SubmissionsPage() {
  const { user, setOpenSubmissionsCount } = useApp();
  const scope = cacheScope(user);
  const [data, setData] = useState<SubmissionsPayload | null>(() =>
    readSwr<SubmissionsPayload>(scope, 'submissions')
  );
  const [loading, setLoading] = useState(() => !readSwr<SubmissionsPayload>(scope, 'submissions'));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<SubTab>('open');

  async function load(refresh = false) {
    if (refresh || data) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await api.getSubmissions(refresh);
      setData(res);
      writeSwr(scope, 'submissions', res);
      setOpenSubmissionsCount(res.open.length);
    } catch (err) {
      if (!data) setError((err as Error).message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    if (data) setOpenSubmissionsCount(data.open.length);
    load(false);
  }, [scope]);

  const list: SubmissionItem[] =
    activeTab === 'open'
      ? data?.open ?? []
      : activeTab === 'submitted'
        ? data?.submitted ?? []
        : data?.closed ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Odevzdávárny</h1>
          <p className="text-sm text-muted-foreground">
            Otevřené úkoly, deadliny a bodování odevzdaných prací
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            render={
              <a
                href="https://is.mendelu.cz/auth/student/odevzdavarny.pl?lang=cz"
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

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as SubTab)}>
        <div className="overflow-x-auto pb-1">
          <TabsList>
            <TabsTrigger value="open">
              K odevzdání
              <Badge variant="secondary" className="font-mono ml-1">
                {data?.open.length ?? 0}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="submitted">
              Odevzdané
              <Badge variant="secondary" className="font-mono ml-1">
                {data?.submitted.length ?? 0}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="closed">
              Uzavřené
              <Badge variant="secondary" className="font-mono ml-1">
                {data?.closed.length ?? 0}
              </Badge>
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

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-4xl" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground space-y-2">
            <Inbox className="size-8 mx-auto opacity-40" />
            <p>V této kategorii nemáš žádné odevzdávárny.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {list.map((item) => {
            const countdown = activeTab === 'open' ? deadlineCountdown(item.deadlineIso) : null;
            return (
              <Card key={item.id} size="sm">
                <CardContent className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-2 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Badge variant="secondary">{item.subject}</Badge>
                      {countdown && (
                        <Badge variant={countdown.urgent ? 'destructive' : 'default'}>
                          <Clock />
                          {countdown.label}
                        </Badge>
                      )}
                      {item.points && (
                        <Badge className="font-mono">
                          <CheckCircle2 />
                          {item.points} b.
                        </Badge>
                      )}
                    </div>

                    <h3 className="font-semibold text-base leading-snug">{item.title}</h3>

                    {item.topic && (
                      <div className="text-xs text-muted-foreground">
                        Téma: <span className="font-medium text-foreground">{item.topic}</span>
                      </div>
                    )}

                    {item.instructions && (
                      <p className="text-xs text-muted-foreground leading-relaxed whitespace-pre-line">
                        {item.instructions}
                      </p>
                    )}

                    <div className="flex items-center gap-4 flex-wrap text-xs text-muted-foreground">
                      {item.deadline && (
                        <span>
                          Termín: <strong className="font-mono text-foreground">{item.deadline}</strong>
                        </span>
                      )}
                      {item.teacher && <span>Vypsal: {item.teacher}</span>}
                      {item.filesCount && <span>Souborů: {item.filesCount}</span>}
                      {item.assignedFor && <span>{item.assignedFor}</span>}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {item.uploadUrl ? (
                      <Button
                        size="sm"
                        render={<a href={item.uploadUrl} target="_blank" rel="noreferrer" />}
                      >
                        <Upload />
                        Odevzdat v IS
                      </Button>
                    ) : item.detailUrl ? (
                      <Button
                        variant="outline"
                        size="sm"
                        render={<a href={item.detailUrl} target="_blank" rel="noreferrer" />}
                      >
                        Detail v IS <ExternalLink />
                      </Button>
                    ) : (
                      <Badge variant="outline" className="h-8 px-3 text-muted-foreground">
                        <Lock /> Uzavřeno
                      </Badge>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
