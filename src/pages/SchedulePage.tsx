import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  MapPin,
  RefreshCw,
  User,
  X,
} from 'lucide-react';
import type { ScheduleEvent, SchedulePayload } from '@shared/types';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';

const DAY_NAMES = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'];
const DAY_FULL = ['Pondělí', 'Úterý', 'Středa', 'Čtvrtek', 'Pátek', 'Sobota', 'Neděle'];

const START_HOUR = 7;
const END_HOUR = 20;
const HOUR_HEIGHT = 60; // px per hour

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
  const sorted = [...events].sort(
    (a, b) => toMinutes(a.startTime) - toMinutes(b.startTime)
  );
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
    const overlapping = placed.filter(
      (other) => other.start < item.end && other.end > item.start
    );
    const totalLanes = Math.max(1, ...overlapping.map((o) => o.lane + 1));
    const topPx = Math.max(0, ((item.start - START_HOUR * 60) / 60) * HOUR_HEIGHT);
    const heightPx = Math.max(36, ((item.end - item.start) / 60) * HOUR_HEIGHT);
    return {
      event: item.event,
      lane: item.lane,
      totalLanes,
      topPx,
      heightPx,
    };
  });
}

function eventColors(type: ScheduleEvent['type']) {
  switch (type) {
    case 'lecture':
      return {
        card: 'bg-sky-500/15 dark:bg-sky-500/15 border-sky-500/35 hover:bg-sky-500/20 text-sky-950 dark:text-sky-100',
        bar: 'bg-sky-500',
        badge: 'bg-sky-500/20 text-sky-700 dark:text-sky-300',
      };
    case 'seminar':
      return {
        card: 'bg-emerald-500/15 dark:bg-emerald-500/15 border-emerald-500/35 hover:bg-emerald-500/20 text-emerald-950 dark:text-emerald-100',
        bar: 'bg-emerald-500',
        badge: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300',
      };
    case 'exam':
      return {
        card: 'bg-rose-500/15 dark:bg-rose-500/20 border-rose-500/45 hover:bg-rose-500/25 text-rose-950 dark:text-rose-100',
        bar: 'bg-rose-500',
        badge: 'bg-rose-500/20 text-rose-700 dark:text-rose-300',
      };
    default:
      return {
        card: 'bg-violet-500/15 border-violet-500/35 hover:bg-violet-500/20 text-violet-950 dark:text-violet-100',
        bar: 'bg-violet-500',
        badge: 'bg-violet-500/20 text-violet-700 dark:text-violet-300',
      };
  }
}

export function SchedulePage() {
  const { openSubject, openPerson, setTab, pushToast } = useApp();
  const [data, setData] = useState<SchedulePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [weekMonday, setWeekMonday] = useState<Date>(() => getMonday(new Date()));
  const [selectedDayIso, setSelectedDayIso] = useState<string>(() => toIsoDate(new Date()));
  const [selectedEvent, setSelectedEvent] = useState<ScheduleEvent | null>(null);

  const todayIso = toIsoDate(new Date());

  async function load(refresh = false) {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await api.getSchedule(refresh);
      setData(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    load(false);
  }, []);

  const weekDates = useMemo(() => {
    return Array.from({ length: 5 }, (_, i) => {
      const d = addDays(weekMonday, i);
      return {
        date: d,
        iso: toIsoDate(d),
        shortName: DAY_NAMES[i],
        fullName: DAY_FULL[i],
        label: `${d.getDate()}. ${d.getMonth() + 1}.`,
      };
    });
  }, [weekMonday]);

  // Also check if weekend has any exams/events in this week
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

  // Upcoming next class / exam banner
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

  const rangeLabel = `${weekDates[0].label} – ${weekDates[4].label} ${weekMonday.getFullYear()}`;
  const hours = Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, i) => START_HOUR + i);

  // Current time red line position
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const showNowLine = nowMinutes >= START_HOUR * 60 && nowMinutes <= END_HOUR * 60;
  const nowLineTop = ((nowMinutes - START_HOUR * 60) / 60) * HOUR_HEIGHT;

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl font-bold tracking-tight">Rozvrh</h1>
            {currentTeachingWeek && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/20">
                {currentTeachingWeek.weekNumber}. týden
                {currentTeachingWeek.parity !== 'unknown' && (
                  <span className="opacity-80">
                    · {currentTeachingWeek.parity === 'odd' ? 'lichý' : 'sudý'}
                  </span>
                )}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {data?.periodLabel || 'Aktuální semestr'} · {rangeLabel}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0.5">
            <button
              onClick={() => shiftWeek(-1)}
              title="Předchozí týden"
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={jumpToToday}
              className="px-2.5 py-1 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition"
            >
              Dnes
            </button>
            <button
              onClick={() => shiftWeek(1)}
              title="Další týden"
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <a
            href="/api/schedule/ics"
            download="rozvrh-mendelu.ics"
            onClick={() => pushToast('info', 'Stahuji rozvrh ve formátu .ics pro kalendář…')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium transition"
          >
            <Download className="w-3.5 h-3.5 text-emerald-500" />
            <span className="hidden sm:inline">Export .ics</span>
          </a>

          <button
            onClick={() => load(true)}
            disabled={refreshing}
            title="Obnovit z IS"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium transition disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Obnovit</span>
          </button>
        </div>
      </div>

      {/* Next Up Banner */}
      {nextEvent && !loading && (
        <button
          onClick={() => setSelectedEvent(nextEvent)}
          className="w-full text-left rounded-2xl border border-emerald-500/25 bg-gradient-to-r from-emerald-500/10 via-teal-500/5 to-transparent px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:border-emerald-500/45 transition"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0 animate-pulse" />
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Nejbližší událost · {nextEvent.date === todayIso ? 'Dnes' : nextEvent.date}
              </div>
              <div className="text-sm font-semibold truncate">
                {nextEvent.subjectCode && (
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400 mr-1.5">
                    {nextEvent.subjectCode}
                  </span>
                )}
                {nextEvent.subjectName}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300 shrink-0 pl-5 sm:pl-0">
            <span className="font-mono font-medium">
              {nextEvent.startTime}–{nextEvent.endTime}
            </span>
            {nextEvent.room && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800 font-medium">
                <MapPin className="w-3 h-3 text-emerald-500" />
                {nextEvent.room}
              </span>
            )}
          </div>
        </button>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3 animate-pulse">
          <div className="h-5 w-48 bg-slate-200 dark:bg-slate-800 rounded" />
          <div className="grid grid-cols-5 gap-3 h-[420px]">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="bg-slate-100 dark:bg-slate-800/50 rounded-xl" />
            ))}
          </div>
        </div>
      ) : (
        <>
          {/* MOBILE: Day Selector + Agenda View */}
          <div className="md:hidden space-y-3">
            <div className="grid grid-cols-5 gap-1.5">
              {weekDates.map((d) => {
                const count = (eventsByDate.get(d.iso) ?? []).length;
                const active = selectedDayIso === d.iso;
                const isToday = d.iso === todayIso;
                return (
                  <button
                    key={d.iso}
                    onClick={() => setSelectedDayIso(d.iso)}
                    className={`flex flex-col items-center py-2 px-1 rounded-xl border text-xs transition ${
                      active
                        ? 'bg-emerald-600 border-emerald-500 text-white shadow-sm'
                        : isToday
                          ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-600 dark:text-emerald-300'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <span className="font-semibold">{d.shortName}</span>
                    <span className="text-[11px] opacity-80">{d.date.getDate()}.</span>
                    <div className="flex gap-0.5 mt-1 h-1.5">
                      {Array.from({ length: Math.min(count, 4) }).map((_, i) => (
                        <span
                          key={i}
                          className={`w-1.5 h-1.5 rounded-full ${
                            active ? 'bg-white' : 'bg-emerald-500'
                          }`}
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="space-y-2.5">
              {(eventsByDate.get(selectedDayIso) ?? []).length === 0 ? (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
                  V tento den nemáš naplánovanou žádnou výuku ani zkoušku.
                </div>
              ) : (
                (eventsByDate.get(selectedDayIso) ?? []).map((ev) => {
                  const col = eventColors(ev.type);
                  return (
                    <button
                      key={ev.id}
                      onClick={() => setSelectedEvent(ev)}
                      className={`w-full text-left rounded-2xl border p-3.5 flex gap-3 transition relative overflow-hidden ${col.card}`}
                    >
                      <div className={`w-1 rounded-full shrink-0 ${col.bar}`} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold">
                            {ev.startTime} – {ev.endTime}
                          </span>
                          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${col.badge}`}>
                            {ev.actionLabel}
                          </span>
                        </div>
                        <div className="font-semibold text-sm mt-1 leading-snug">
                          {ev.subjectName}
                        </div>
                        <div className="flex items-center gap-3 mt-1.5 text-xs opacity-80 flex-wrap">
                          {ev.room && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3 h-3" />
                              {ev.room}
                            </span>
                          )}
                          {ev.teacher && (
                            <span className="inline-flex items-center gap-1 truncate">
                              <User className="w-3 h-3" />
                              {ev.teacher}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* DESKTOP: Week Grid */}
          <div className="hidden md:block rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 overflow-hidden shadow-sm">
            {/* Day Header Row */}
            <div className="grid grid-cols-[56px_repeat(5,minmax(0,1fr))] border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900">
              <div className="p-3 text-[11px] font-mono text-slate-400 text-center">Čas</div>
              {weekDates.map((d) => {
                const isToday = d.iso === todayIso;
                return (
                  <div
                    key={d.iso}
                    className={`px-3 py-2.5 border-l border-slate-200 dark:border-slate-800 flex items-center justify-between ${
                      isToday ? 'bg-emerald-500/10' : ''
                    }`}
                  >
                    <div>
                      <div
                        className={`text-xs font-bold ${
                          isToday ? 'text-emerald-600 dark:text-emerald-400' : ''
                        }`}
                      >
                        {d.fullName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{d.label}</div>
                    </div>
                    {isToday && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500 text-white">
                        Dnes
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Time Grid Body */}
            <div className="grid grid-cols-[56px_repeat(5,minmax(0,1fr))] relative">
              {/* Hours gutter */}
              <div
                className="relative select-none"
                style={{ height: `${(END_HOUR - START_HOUR) * HOUR_HEIGHT}px` }}
              >
                {hours.slice(0, -1).map((h) => (
                  <div
                    key={h}
                    style={{ top: `${(h - START_HOUR) * HOUR_HEIGHT}px`, height: `${HOUR_HEIGHT}px` }}
                    className="absolute inset-x-0 pr-2 pt-1 text-right text-[11px] font-mono text-slate-400 border-t border-slate-100 dark:border-slate-800/60"
                  >
                    {String(h).padStart(2, '0')}:00
                  </div>
                ))}
              </div>

              {/* 5 Day Columns */}
              {weekDates.map((d) => {
                const isToday = d.iso === todayIso;
                const dayEvents = layoutDayEvents(eventsByDate.get(d.iso) ?? []);
                return (
                  <div
                    key={d.iso}
                    style={{ height: `${(END_HOUR - START_HOUR) * HOUR_HEIGHT}px` }}
                    className={`relative border-l border-slate-200 dark:border-slate-800 ${
                      isToday ? 'bg-emerald-500/[0.03]' : ''
                    }`}
                  >
                    {/* Hour horizontal rules */}
                    {hours.slice(0, -1).map((h) => (
                      <div
                        key={h}
                        style={{ top: `${(h - START_HOUR) * HOUR_HEIGHT}px`, height: `${HOUR_HEIGHT}px` }}
                        className="absolute inset-x-0 border-t border-slate-100 dark:border-slate-800/60 pointer-events-none"
                      />
                    ))}

                    {/* Now indicator line */}
                    {isToday && showNowLine && (
                      <div
                        style={{ top: `${nowLineTop}px` }}
                        className="absolute inset-x-0 z-20 flex items-center pointer-events-none"
                      >
                        <span className="w-2 h-2 -ml-1 rounded-full bg-rose-500" />
                        <div className="flex-1 h-[2px] bg-rose-500/80" />
                      </div>
                    )}

                    {/* Positioned Event Cards */}
                    {dayEvents.map(({ event: ev, lane, totalLanes, topPx, heightPx }) => {
                      const col = eventColors(ev.type);
                      const widthPct = 100 / totalLanes;
                      const leftPct = lane * widthPct;
                      return (
                        <button
                          key={ev.id}
                          onClick={() => setSelectedEvent(ev)}
                          style={{
                            top: `${topPx + 2}px`,
                            height: `${heightPx - 4}px`,
                            left: `calc(${leftPct}% + 3px)`,
                            width: `calc(${widthPct}% - 6px)`,
                          }}
                          className={`absolute z-10 text-left rounded-xl border p-2 overflow-hidden transition flex flex-col justify-between shadow-xs ${col.card}`}
                        >
                          <div className={`absolute inset-y-0 left-0 w-1 ${col.bar}`} />
                          <div className="pl-1.5 min-w-0">
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-mono text-[10px] font-semibold opacity-80 truncate">
                                {ev.startTime}–{ev.endTime}
                              </span>
                              {ev.room && (
                                <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-black/10 dark:bg-white/10 shrink-0">
                                  {ev.room.split(' ')[0]}
                                </span>
                              )}
                            </div>
                            <div className="font-semibold text-xs leading-tight mt-0.5 line-clamp-2">
                              {ev.subjectName}
                            </div>
                          </div>
                          {heightPx >= 75 && (
                            <div className="pl-1.5 text-[10px] opacity-75 truncate">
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
          </div>

          {/* Weekend events if any */}
          {weekendEvents.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Víkendové akce / zkoušky
              </h3>
              <div className="grid sm:grid-cols-2 gap-2">
                {weekendEvents.map((ev) => (
                  <button
                    key={ev.id}
                    onClick={() => setSelectedEvent(ev)}
                    className="text-left rounded-xl border border-slate-200 dark:border-slate-800 p-3 hover:border-emerald-500/40 transition"
                  >
                    <div className="text-xs font-mono text-emerald-500">
                      {ev.date} · {ev.startTime}–{ev.endTime}
                    </div>
                    <div className="font-semibold text-sm mt-0.5">{ev.subjectName}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {ev.actionLabel} {ev.room ? `· ${ev.room}` : ''}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Legend */}
          <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 flex-wrap px-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-sky-500" /> Přednáška
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Cvičení / Seminář
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" /> Přihlášená zkouška / zápočet
            </span>
          </div>
        </>
      )}

      {/* Slide-over Detail Drawer */}
      {selectedEvent && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex justify-end"
          onClick={() => setSelectedEvent(null)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 h-full p-6 overflow-y-auto shadow-2xl flex flex-col justify-between"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span
                    className={`inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                      eventColors(selectedEvent.type).badge
                    }`}
                  >
                    {selectedEvent.actionLabel}
                  </span>
                  <h2 className="text-lg font-bold mt-2 leading-snug">
                    {selectedEvent.subjectName}
                  </h2>
                  {selectedEvent.subjectCode && (
                    <div className="font-mono text-xs text-slate-500 mt-0.5">
                      {selectedEvent.subjectCode}
                      {selectedEvent.faculty ? ` · ${selectedEvent.faculty}` : ''}
                    </div>
                  )}
                </div>
                <button
                  onClick={() => setSelectedEvent(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                <div className="p-3 flex items-center gap-3">
                  <Calendar className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>{selectedEvent.date}</span>
                </div>
                <div className="p-3 flex items-center gap-3">
                  <Clock className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span className="font-mono">
                    {selectedEvent.startTime} – {selectedEvent.endTime}
                  </span>
                </div>
                {selectedEvent.room && (
                  <div className="p-3 flex items-center gap-3">
                    <MapPin className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>Místnost: <strong>{selectedEvent.room}</strong></span>
                  </div>
                )}
                {selectedEvent.teacher && (
                  <div className="p-3 flex items-center justify-between gap-3">
                    <span className="flex items-center gap-3 min-w-0">
                      <User className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span className="truncate">{selectedEvent.teacher}</span>
                    </span>
                    {selectedEvent.teacherId && (
                      <button
                        onClick={() => {
                          const tid = selectedEvent.teacherId!;
                          setSelectedEvent(null);
                          openPerson(tid);
                        }}
                        className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline shrink-0"
                      >
                        Profil
                      </button>
                    )}
                  </div>
                )}
                {selectedEvent.restriction && (
                  <div className="p-3 text-xs text-slate-500 dark:text-slate-400">
                    Skupina / omezení: <span className="font-mono">{selectedEvent.restriction}</span>
                  </div>
                )}
              </div>

              {selectedEvent.notes.length > 0 && (
                <div className="rounded-xl bg-slate-100 dark:bg-slate-800/70 p-3.5 text-xs space-y-1">
                  <div className="font-semibold text-slate-600 dark:text-slate-300">Poznámky</div>
                  {selectedEvent.notes.map((n, i) => (
                    <p key={i} className="text-slate-600 dark:text-slate-400">
                      {n}
                    </p>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-5 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-2">
              {selectedEvent.subjectId && (
                <button
                  onClick={() => {
                    const sid = selectedEvent.subjectId!;
                    setSelectedEvent(null);
                    openSubject(sid);
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold flex items-center justify-center gap-2 transition"
                >
                  <BookOpen className="w-4 h-4" />
                  Otevřít předmět (soubory, body, sylabus)
                </button>
              )}
              {selectedEvent.examTermId && (
                <button
                  onClick={() => {
                    setSelectedEvent(null);
                    setTab('exams');
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold transition"
                >
                  Spravovat termín v Zkouškách
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
