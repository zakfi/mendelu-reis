import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  MapPin,
  RefreshCw,
  User,
} from 'lucide-react';
import type { ScheduleEvent, SchedulePayload } from '@shared/types';
import { api } from '@/api/client';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { useApp } from '@/context/AppContext';
import { useReconnect } from '@/lib/connection';
import { cacheScope, readSwr, writeSwr } from '@/lib/swrCache';
import { formatIsoDate } from '@/lib/utils';

const DAY_NAMES = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'];
const DAY_FULL = ['Pondělí', 'Úterý', 'Středa', 'Čtvrtek', 'Pátek', 'Sobota', 'Neděle'];

const START_HOUR = 7;
const END_HOUR = 20;
const HOUR_HEIGHT = 60;

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getMonday(d: Date): Date {
  const copy = new Date(d);
  const jsDay = copy.getDay();
  const diff = jsDay === 0 ? -6 : 1 - jsDay;
  copy.setDate(copy.getDate() + diff);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function addDays(d: Date, n: number): Date {
  const copy = new Date(d);
  copy.setDate(copy.getDate() + n);
  return copy;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

interface PositionedEvent {
  event: ScheduleEvent;
  lane: number;
  totalLanes: number;
  topPx: number;
  heightPx: number;
}

function layoutDayEvents(events: ScheduleEvent[]): PositionedEvent[] {
  const sorted = [...events].sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));
  const active: { end: number; lane: number }[] = [];
  const placed: { event: ScheduleEvent; lane: number; start: number; end: number }[] = [];

  for (const ev of sorted) {
    const start = toMinutes(ev.startTime);
    const end = Math.max(start + 30, toMinutes(ev.endTime));
    for (let i = active.length - 1; i >= 0; i--) {
      if (active[i].end <= start) active.splice(i, 1);
    }
    const used = new Set(active.map((a) => a.lane));
    let lane = 0;
    while (used.has(lane)) lane++;
    active.push({ end, lane });
    placed.push({ event: ev, lane, start, end });
  }

  return placed.map((item) => {
    const overlapping = placed.filter((other) => other.start < item.end && other.end > item.start);
    const totalLanes = Math.max(1, ...overlapping.map((o) => o.lane + 1));
    const topPx = Math.max(0, ((item.start - START_HOUR * 60) / 60) * HOUR_HEIGHT);
    const heightPx = Math.max(38, ((item.end - item.start) / 60) * HOUR_HEIGHT);
    return { event: item.event, lane: item.lane, totalLanes, topPx, heightPx };
  });
}

function eventAccent(type: ScheduleEvent['type']) {
  switch (type) {
    case 'lecture':
      return {
        block: 'bg-secondary/90 hover:bg-secondary border-border text-foreground',
        bar: 'bg-chart-3',
        badgeVariant: 'secondary' as const,
      };
    case 'seminar':
      return {
        block: 'bg-primary/10 hover:bg-primary/15 border-primary/25 text-foreground',
        bar: 'bg-primary',
        badgeVariant: 'default' as const,
      };
    case 'exam':
      return {
        block: 'bg-destructive/10 hover:bg-destructive/15 border-destructive/30 text-foreground',
        bar: 'bg-destructive',
        badgeVariant: 'destructive' as const,
      };
    default:
      return {
        block: 'bg-muted/80 hover:bg-muted border-border text-foreground',
        bar: 'bg-muted-foreground',
        badgeVariant: 'outline' as const,
      };
  }
}

export function SchedulePage() {
  const { user, openSubject, openPerson, setTab, pushToast } = useApp();
  const scope = cacheScope(user);
  const [data, setData] = useState<SchedulePayload | null>(() => readSwr<SchedulePayload>(scope, 'schedule'));
  const [loading, setLoading] = useState(() => !readSwr<SchedulePayload>(scope, 'schedule'));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [weekMonday, setWeekMonday] = useState<Date>(() => getMonday(new Date()));
  const [selectedDayIso, setSelectedDayIso] = useState<string>(() => toIsoDate(new Date()));
  const [selectedEvent, setSelectedEvent] = useState<ScheduleEvent | null>(null);

  const todayIso = toIsoDate(new Date());

  async function load(refresh = false) {
    if (refresh || data) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await api.getSchedule(refresh);
      setData(res);
      writeSwr(scope, 'schedule', res);
    } catch (err) {
      if (!data) setError((err as Error).message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    load(false);
  }, [scope]);
  useReconnect(() => load(false));

  const weekDates = useMemo(
    () =>
      Array.from({ length: 5 }, (_, i) => {
        const d = addDays(weekMonday, i);
        return {
          date: d,
          iso: toIsoDate(d),
          shortName: DAY_NAMES[i],
          fullName: DAY_FULL[i],
          label: `${d.getDate()}. ${d.getMonth() + 1}.`,
        };
      }),
    [weekMonday]
  );

  const weekendEvents = useMemo(() => {
    if (!data) return [];
    const sat = toIsoDate(addDays(weekMonday, 5));
    const sun = toIsoDate(addDays(weekMonday, 6));
    return data.events.filter((e) => e.date === sat || e.date === sun);
  }, [data, weekMonday]);

  const currentTeachingWeek = useMemo(() => {
    if (!data) return null;
    const monIso = toIsoDate(weekMonday);
    return data.weeks.find((w) => monIso >= w.from && monIso <= w.to) ?? null;
  }, [data, weekMonday]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, ScheduleEvent[]>();
    for (const ev of data?.events ?? []) {
      const arr = map.get(ev.date) ?? [];
      arr.push(ev);
      map.set(ev.date, arr);
    }
    return map;
  }, [data]);

  const nextEvent = useMemo(() => {
    if (!data) return null;
    const now = new Date();
    const nowIso = toIsoDate(now);
    const nowMin = now.getHours() * 60 + now.getMinutes();
    return (
      data.events.find(
        (ev) => ev.date > nowIso || (ev.date === nowIso && toMinutes(ev.endTime) > nowMin)
      ) ?? null
    );
  }, [data]);

  function jumpToToday() {
    const now = new Date();
    setWeekMonday(getMonday(now));
    setSelectedDayIso(toIsoDate(now));
  }

  function shiftWeek(delta: number) {
    const next = addDays(weekMonday, delta * 7);
    setWeekMonday(next);
    setSelectedDayIso(toIsoDate(next));
  }

  const rangeLabel = `${weekDates[0].label} – ${weekDates[4].label} ${addDays(weekMonday, 4).getFullYear()}`;
  const hours = Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, i) => START_HOUR + i);
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const showNowLine = nowMinutes >= START_HOUR * 60 && nowMinutes <= END_HOUR * 60;
  const nowLineTop = ((nowMinutes - START_HOUR * 60) / 60) * HOUR_HEIGHT;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-semibold tracking-tight">Rozvrh</h1>
            {currentTeachingWeek && (
              <Badge variant="secondary">
                {currentTeachingWeek.weekNumber}. týden
                {currentTeachingWeek.parity !== 'unknown'
                  ? ` · ${currentTeachingWeek.parity === 'odd' ? 'lichý' : 'sudý'}`
                  : ''}
              </Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            {data?.periodLabel || 'Aktuální semestr'} · {rangeLabel}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center rounded-full border bg-card p-0.5">
            <Button variant="ghost" size="icon-sm" onClick={() => shiftWeek(-1)} aria-label="Předchozí týden">
              <ChevronLeft />
            </Button>
            <Button variant="ghost" size="sm" onClick={jumpToToday}>
              Dnes
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={() => shiftWeek(1)} aria-label="Další týden">
              <ChevronRight />
            </Button>
          </div>

          <Button
            variant="outline"
            size="sm"
            render={
              <a
                href="/api/schedule/ics"
                download="rozvrh-mendelu.ics"
                onClick={() => pushToast('info', 'Stahuji rozvrh ve formátu .ics…')}
              />
            }
          >
            <Download />
            <span className="hidden sm:inline">Export .ics</span>
          </Button>

          <Button variant="outline" size="sm" onClick={() => load(true)} disabled={refreshing}>
            <RefreshCw className={refreshing ? 'animate-spin' : ''} />
            <span className="hidden sm:inline">Obnovit</span>
          </Button>
        </div>
      </div>

      {/* Next Event Card */}
      {nextEvent && !loading && (
        <Card
          size="sm"
          onClick={() => setSelectedEvent(nextEvent)}
          className="cursor-pointer transition hover:ring-primary/40"
        >
          <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="size-2.5 rounded-full bg-primary shrink-0 animate-pulse" />
              <div className="min-w-0">
                <div className="text-xs font-medium text-primary">
                  Nejbližší událost · {nextEvent.date === todayIso ? 'Dnes' : formatIsoDate(nextEvent.date)}
                </div>
                <div className="font-medium truncate">
                  {nextEvent.subjectCode && (
                    <span className="font-mono text-xs text-muted-foreground mr-2">
                      {nextEvent.subjectCode}
                    </span>
                  )}
                  {nextEvent.subjectName}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 pl-5 sm:pl-0">
              <Badge variant="outline" className="font-mono">
                {nextEvent.startTime}–{nextEvent.endTime}
              </Badge>
              {nextEvent.room && (
                <Badge variant="secondary">
                  <MapPin className="size-3" />
                  {nextEvent.room}
                </Badge>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {loading ? (
        <Card>
          <CardContent className="grid grid-cols-5 gap-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-[420px] rounded-2xl" />
            ))}
          </CardContent>
        </Card>
      ) : (
        <>
          {/* MOBILE: Day Picker + Agenda */}
          <div className="md:hidden space-y-4">
            <div className="grid grid-cols-5 gap-1.5">
              {weekDates.map((d) => {
                const count = (eventsByDate.get(d.iso) ?? []).length;
                const active = selectedDayIso === d.iso;
                const isToday = d.iso === todayIso;
                return (
                  <Button
                    key={d.iso}
                    variant={active ? 'default' : isToday ? 'secondary' : 'outline'}
                    onClick={() => setSelectedDayIso(d.iso)}
                    className="h-auto flex-col gap-0.5 py-2.5 rounded-2xl"
                  >
                    <span className="text-xs font-semibold">{d.shortName}</span>
                    <span className="text-[11px] opacity-80">{d.date.getDate()}.</span>
                    <div className="flex gap-0.5 mt-1 h-1.5">
                      {Array.from({ length: Math.min(count, 4) }).map((_, i) => (
                        <span
                          key={i}
                          className={`size-1 rounded-full ${
                            active ? 'bg-primary-foreground' : 'bg-primary'
                          }`}
                        />
                      ))}
                    </div>
                  </Button>
                );
              })}
            </div>

            <div className="space-y-3">
              {(eventsByDate.get(selectedDayIso) ?? []).length === 0 ? (
                <Card>
                  <CardContent className="py-10 text-center text-muted-foreground">
                    V tento den nemáš naplánovanou žádnou výuku ani zkoušku.
                  </CardContent>
                </Card>
              ) : (
                (eventsByDate.get(selectedDayIso) ?? []).map((ev) => {
                  const style = eventAccent(ev.type);
                  return (
                    <Card
                      key={ev.id}
                      size="sm"
                      onClick={() => setSelectedEvent(ev)}
                      className="cursor-pointer transition hover:ring-foreground/20"
                    >
                      <CardContent className="flex gap-3">
                        <div className={`w-1 rounded-full shrink-0 ${style.bar}`} />
                        <div className="flex-1 min-w-0 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-medium text-muted-foreground">
                              {ev.startTime} – {ev.endTime}
                            </span>
                            <Badge variant={style.badgeVariant}>{ev.actionLabel}</Badge>
                          </div>
                          <div className="font-semibold leading-snug">{ev.subjectName}</div>
                          <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                            {ev.room && (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="size-3" />
                                {ev.room}
                              </span>
                            )}
                            {ev.teacher && (
                              <span className="inline-flex items-center gap-1 truncate">
                                <User className="size-3" />
                                {ev.teacher}
                              </span>
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })
              )}
            </div>
          </div>

          {/* DESKTOP: Week Grid inside shadcn Card */}
          <Card className="hidden md:flex py-0 gap-0">
            {/* Day Header */}
            <div className="grid grid-cols-[60px_repeat(5,minmax(0,1fr))] border-b bg-muted/40">
              <div className="p-3 text-xs font-mono text-muted-foreground text-center">Čas</div>
              {weekDates.map((d) => {
                const isToday = d.iso === todayIso;
                return (
                  <div
                    key={d.iso}
                    className={`px-3.5 py-3 border-l flex items-center justify-between ${
                      isToday ? 'bg-primary/5' : ''
                    }`}
                  >
                    <div>
                      <div className={`text-sm font-medium ${isToday ? 'text-primary' : ''}`}>
                        {d.fullName}
                      </div>
                      <div className="text-xs text-muted-foreground">{d.label}</div>
                    </div>
                    {isToday && <Badge>Dnes</Badge>}
                  </div>
                );
              })}
            </div>

            {/* Grid Body */}
            <div className="grid grid-cols-[60px_repeat(5,minmax(0,1fr))] relative">
              <div
                className="relative select-none"
                style={{ height: `${(END_HOUR - START_HOUR) * HOUR_HEIGHT}px` }}
              >
                {hours.slice(0, -1).map((h) => (
                  <div
                    key={h}
                    style={{ top: `${(h - START_HOUR) * HOUR_HEIGHT}px`, height: `${HOUR_HEIGHT}px` }}
                    className="absolute inset-x-0 pr-2.5 pt-1 text-right text-[11px] font-mono text-muted-foreground border-t border-border/60"
                  >
                    {String(h).padStart(2, '0')}:00
                  </div>
                ))}
              </div>

              {weekDates.map((d) => {
                const isToday = d.iso === todayIso;
                const dayEvents = layoutDayEvents(eventsByDate.get(d.iso) ?? []);
                return (
                  <div
                    key={d.iso}
                    style={{ height: `${(END_HOUR - START_HOUR) * HOUR_HEIGHT}px` }}
                    className={`relative border-l ${isToday ? 'bg-primary/[0.025]' : ''}`}
                  >
                    {hours.slice(0, -1).map((h) => (
                      <div
                        key={h}
                        style={{ top: `${(h - START_HOUR) * HOUR_HEIGHT}px`, height: `${HOUR_HEIGHT}px` }}
                        className="absolute inset-x-0 border-t border-border/60 pointer-events-none"
                      />
                    ))}

                    {isToday && showNowLine && (
                      <div
                        style={{ top: `${nowLineTop}px` }}
                        className="absolute inset-x-0 z-20 flex items-center pointer-events-none"
                      >
                        <span className="size-2 -ml-1 rounded-full bg-destructive" />
                        <div className="flex-1 h-0.5 bg-destructive/80" />
                      </div>
                    )}

                    {dayEvents.map(({ event: ev, lane, totalLanes, topPx, heightPx }) => {
                      const style = eventAccent(ev.type);
                      const widthPct = 100 / totalLanes;
                      const leftPct = lane * widthPct;
                      return (
                        <button
                          key={ev.id}
                          onClick={() => setSelectedEvent(ev)}
                          style={{
                            top: `${topPx + 3}px`,
                            height: `${heightPx - 6}px`,
                            left: `calc(${leftPct}% + 4px)`,
                            width: `calc(${widthPct}% - 8px)`,
                          }}
                          className={`absolute z-10 text-left rounded-2xl border p-2.5 overflow-hidden transition flex flex-col justify-between ${style.block}`}
                        >
                          <div className={`absolute inset-y-2 left-1.5 w-1 rounded-full ${style.bar}`} />
                          <div className="pl-2.5 min-w-0">
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-mono text-[10px] text-muted-foreground truncate">
                                {ev.startTime}–{ev.endTime}
                              </span>
                              {ev.room && (
                                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-background/80 text-foreground shrink-0">
                                  {ev.room.split(' ')[0]}
                                </span>
                              )}
                            </div>
                            <div className="font-medium text-xs leading-tight mt-0.5 line-clamp-2">
                              {ev.subjectName}
                            </div>
                          </div>
                          {heightPx >= 78 && (
                            <div className="pl-2.5 text-[11px] text-muted-foreground truncate">
                              {ev.actionLabel}
                              {ev.teacher ? ` · ${ev.teacher}` : ''}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Weekend Events */}
          {weekendEvents.length > 0 && (
            <Card size="sm">
              <CardContent className="space-y-3">
                <div className="text-xs font-medium text-muted-foreground">Víkendové akce / zkoušky</div>
                <div className="grid sm:grid-cols-2 gap-3">
                  {weekendEvents.map((ev) => (
                    <Button
                      key={ev.id}
                      variant="outline"
                      onClick={() => setSelectedEvent(ev)}
                      className="h-auto flex-col items-start p-3.5 rounded-2xl text-left whitespace-normal"
                    >
                      <span className="font-mono text-xs text-primary">
                        {formatIsoDate(ev.date)} · {ev.startTime}–{ev.endTime}
                      </span>
                      <span className="font-medium text-sm">{ev.subjectName}</span>
                      <span className="text-xs text-muted-foreground">
                        {ev.actionLabel}
                        {ev.room ? ` · ${ev.room}` : ''}
                      </span>
                    </Button>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Legend */}
          <div className="flex items-center gap-5 text-xs text-muted-foreground flex-wrap px-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-chart-3" /> Přednáška
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-primary" /> Cvičení / Seminář
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-destructive" /> Přihlášená zkouška / zápočet
            </span>
          </div>
        </>
      )}

      {/* Event Detail Sheet */}
      <Sheet open={Boolean(selectedEvent)} onOpenChange={(open) => !open && setSelectedEvent(null)}>
        <SheetContent className="data-[side=right]:sm:max-w-md overflow-y-auto">
          {selectedEvent && (
            <>
              <SheetHeader>
                <div className="flex items-center gap-2">
                  <Badge variant={eventAccent(selectedEvent.type).badgeVariant}>
                    {selectedEvent.actionLabel}
                  </Badge>
                  {selectedEvent.subjectCode && (
                    <Badge variant="outline" className="font-mono">
                      {selectedEvent.subjectCode}
                    </Badge>
                  )}
                </div>
                <SheetTitle className="mt-1">{selectedEvent.subjectName}</SheetTitle>
                {selectedEvent.faculty && (
                  <SheetDescription>Fakulta: {selectedEvent.faculty}</SheetDescription>
                )}
              </SheetHeader>

              <div className="px-6 space-y-4">
                <div className="rounded-2xl border divide-y text-sm">
                  <div className="p-3.5 flex items-center gap-3">
                    <Calendar className="size-4 text-primary shrink-0" />
                    <span>{formatIsoDate(selectedEvent.date)}</span>
                  </div>
                  <div className="p-3.5 flex items-center gap-3">
                    <Clock className="size-4 text-primary shrink-0" />
                    <span className="font-mono">
                      {selectedEvent.startTime} – {selectedEvent.endTime}
                    </span>
                  </div>
                  {selectedEvent.room && (
                    <div className="p-3.5 flex items-center gap-3">
                      <MapPin className="size-4 text-primary shrink-0" />
                      <span>
                        Místnost: <strong className="font-medium">{selectedEvent.room}</strong>
                      </span>
                    </div>
                  )}
                  {selectedEvent.teacher && (
                    <div className="p-3.5 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-3 min-w-0">
                        <User className="size-4 text-primary shrink-0" />
                        <span className="truncate">{selectedEvent.teacher}</span>
                      </span>
                      {selectedEvent.teacherId && (
                        <Button
                          variant="link"
                          size="xs"
                          onClick={() => {
                            const tid = selectedEvent.teacherId!;
                            setSelectedEvent(null);
                            openPerson(tid);
                          }}
                        >
                          Profil
                        </Button>
                      )}
                    </div>
                  )}
                  {selectedEvent.restriction && (
                    <div className="p-3.5 text-xs text-muted-foreground">
                      Skupina / omezení:{' '}
                      <span className="font-mono text-foreground">{selectedEvent.restriction}</span>
                    </div>
                  )}
                </div>

                {selectedEvent.notes.length > 0 && (
                  <>
                    <Separator />
                    <div className="space-y-1.5">
                      <div className="text-xs font-medium text-muted-foreground">Poznámky</div>
                      {selectedEvent.notes.map((n, i) => (
                        <p key={i} className="text-sm">
                          {n}
                        </p>
                      ))}
                    </div>
                  </>
                )}
              </div>

              <SheetFooter>
                {selectedEvent.subjectId && (
                  <Button
                    className="w-full"
                    onClick={() => {
                      const sid = selectedEvent.subjectId!;
                      setSelectedEvent(null);
                      openSubject(sid);
                    }}
                  >
                    <BookOpen />
                    Otevřít předmět (soubory, body, sylabus)
                  </Button>
                )}
                {selectedEvent.examTermId && (
                  <Button
                    variant="destructive"
                    className="w-full"
                    onClick={() => {
                      setSelectedEvent(null);
                      setTab('exams');
                    }}
                  >
                    Spravovat termín v Zkouškách
                  </Button>
                )}
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
