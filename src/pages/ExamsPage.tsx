import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  History,
  Info,
  Lock,
  MapPin,
  RefreshCw,
  Search,
  ShieldAlert,
  User,
  X,
} from 'lucide-react';
import type { ExamDetail, ExamsPayload, ExamTerm } from '@shared/types';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';

type ExamTab = 'registered' | 'available' | 'blocked' | 'history' | 'without';

export function ExamsPage() {
  const { setExamAvailableCount, pushToast, openPerson, openSubject } = useApp();
  const [data, setData] = useState<ExamsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ExamTab>('registered');
  const [query, setQuery] = useState('');
  const [hideClashes, setHideClashes] = useState(false);

  // Detail modal
  const [detailModal, setDetailModal] = useState<{
    term: ExamTerm;
    loading: boolean;
    detail: ExamDetail | null;
    reasons: string[] | null;
    error: string | null;
  } | null>(null);

  // Confirm REAL registration / unregistration modal
  const [confirmAction, setConfirmAction] = useState<{
    term: ExamTerm;
    action: 'register' | 'unregister';
    submitting: boolean;
  } | null>(null);

  async function load(refresh = false) {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await api.getExams(refresh);
      setData(res);
      setExamAvailableCount(res.available.length);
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

  async function openDetail(term: ExamTerm) {
    setDetailModal({ term, loading: true, detail: null, reasons: null, error: null });
    try {
      const [detail, reasonRes] = await Promise.all([
        term.hasInfo ? api.getExamDetail(term.id).catch(() => null) : Promise.resolve(null),
        term.hasReason ? api.getExamReason(term.id).catch(() => null) : Promise.resolve(null),
      ]);
      setDetailModal({
        term,
        loading: false,
        detail,
        reasons: reasonRes?.reasons ?? null,
        error: null,
      });
    } catch (err) {
      setDetailModal({
        term,
        loading: false,
        detail: null,
        reasons: null,
        error: (err as Error).message,
      });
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
      return <span className="font-mono text-xs text-slate-400">{t.capacityRaw || '—'}</span>;
    }
    const pct = Math.min(100, Math.round((t.registeredCount / t.capacity) * 100));
    const barColor =
      pct >= 95 ? 'bg-rose-500' : pct >= 75 ? 'bg-amber-500' : 'bg-emerald-500';
    return (
      <div className="flex items-center gap-2 min-w-[96px]">
        <div className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
        </div>
        <span className="font-mono text-xs font-medium shrink-0">
          {t.registeredCount}/{t.capacity}
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Zkoušky a termíny</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Přihlašování a odhlašování přímo proti IS MENDELU s automatickou kontrolou kolizí
          </p>
        </div>

        <div className="flex items-center gap-2">
          <a
            href="https://is.mendelu.cz/auth/student/terminy_seznam.pl?lang=cz"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Otevřít v IS
          </a>
          <button
            onClick={() => load(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium transition disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Obnovit
          </button>
        </div>
      </div>

      {/* Category Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {[
          { id: 'registered' as ExamTab, label: 'Přihlášené', count: data?.registered.length ?? 0 },
          { id: 'available' as ExamTab, label: 'Kam se mohu přihlásit', count: data?.available.length ?? 0 },
          { id: 'blocked' as ExamTab, label: 'Nedostupné', count: data?.blocked.length ?? 0 },
          { id: 'history' as ExamTab, label: 'Historie', count: data?.history.length ?? 0 },
          { id: 'without' as ExamTab, label: 'Bez termínu', count: data?.withoutTerms.length ?? 0 },
        ].map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition border ${
                active
                  ? 'bg-emerald-600 border-emerald-500 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <span>{t.label}</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[11px] font-mono ${
                  active ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                }`}
              >
                {t.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search & Filter Row */}
      {(activeTab === 'registered' || activeTab === 'available' || activeTab === 'blocked') && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Hledat předmět, kód, místnost nebo vyučujícího…"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-3 py-2.5 text-sm outline-none focus:border-emerald-500"
            />
          </div>
          {activeTab === 'available' && (
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer select-none px-1">
              <input
                type="checkbox"
                checked={hideClashes}
                onChange={(e) => setHideClashes(e.target.checked)}
                className="rounded border-slate-400 accent-emerald-600"
              />
              Skrýt termíny s kolizí v rozvrhu
            </label>
          )}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3 animate-pulse">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />
          ))}
        </div>
      ) : activeTab === 'history' ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          {!data?.history.length ? (
            <div className="p-10 text-center text-sm text-slate-500">
              <History className="w-8 h-8 mx-auto mb-2 opacity-40" />
              Zatím žádná historie termínů v tomto období.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {data.history.map((h, i) => (
                <div key={i} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      {h.code && (
                        <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {h.code}
                        </span>
                      )}
                      <span className="font-semibold text-sm">{h.subject}</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1 flex items-center gap-3 flex-wrap">
                      <span className="font-mono">{h.dateRaw}</span>
                      {h.kind && <span>{h.kind}</span>}
                      {h.room && <span>{h.room}</span>}
                      {h.teacher && <span>{h.teacher}</span>}
                    </div>
                  </div>
                  {h.result && (
                    <span className="self-start sm:self-center text-xs font-semibold px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                      {h.result}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : activeTab === 'without' ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
          {!data?.withoutTerms.length ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Všechny předměty mají vypsané termíny.
            </div>
          ) : (
            data.withoutTerms.map((s, i) => (
              <div key={i} className="p-4 flex items-center justify-between gap-3">
                <div>
                  <span className="font-mono text-xs text-slate-500 mr-2">{s.code}</span>
                  <span className="font-semibold text-sm">{s.subject}</span>
                </div>
                <div className="flex items-center gap-2">
                  {s.completion && (
                    <span className="text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                      {s.completion}
                    </span>
                  )}
                  {s.subjectId && (
                    <button
                      onClick={() => openSubject(s.subjectId!)}
                      className="text-xs font-medium text-emerald-500 hover:underline"
                    >
                      Předmět
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      ) : filteredTerms.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500">
          {activeTab === 'registered'
            ? 'Momentálně nejsi přihlášen na žádný termín.'
            : activeTab === 'available'
              ? 'Žádné dostupné termíny neodpovídají filtru.'
              : 'Žádné blokované termíny.'}
        </div>
      ) : (
        <div className="grid gap-3">
          {filteredTerms.map((t) => (
            <div
              key={t.id}
              className={`rounded-2xl border bg-white dark:bg-slate-900/90 p-4 transition hover:border-slate-300 dark:hover:border-slate-700 ${
                t.section === 'registered'
                  ? 'border-emerald-500/35'
                  : t.clash
                    ? 'border-amber-500/35'
                    : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                {/* Left info */}
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    {t.code && (
                      <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {t.code}
                      </span>
                    )}
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                      {t.kind || 'Termín'}
                    </span>
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                      {t.termTypeLabel}
                    </span>
                    {t.clash && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-300">
                        <AlertTriangle className="w-3 h-3" /> Kolize v rozvrhu
                      </span>
                    )}
                    {t.waitingList && (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-400">
                        Čekárna
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-base leading-snug">{t.subject}</h3>
                  </div>

                  <div className="flex items-center gap-x-4 gap-y-1 flex-wrap text-xs text-slate-600 dark:text-slate-300">
                    <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                      <CalendarClock className="w-3.5 h-3.5" />
                      {t.dateRaw}
                    </span>
                    {t.room && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        {t.room}
                      </span>
                    )}
                    {t.teacher && (
                      <button
                        onClick={() => t.teacherId && openPerson(t.teacherId)}
                        className="inline-flex items-center gap-1 hover:text-emerald-500 transition"
                      >
                        <User className="w-3.5 h-3.5 text-slate-400" />
                        {t.teacher}
                      </button>
                    )}
                  </div>

                  {/* Deadlines */}
                  {(t.regTo || t.unregTo) && (
                    <div className="flex items-center gap-4 flex-wrap text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                      {t.regTo && t.regTo !== '--' && (
                        <span>Přihlašování do: <strong className="font-mono">{t.regTo}</strong></span>
                      )}
                      {t.unregTo && t.unregTo !== '--' && (
                        <span>Odhlašování do: <strong className="font-mono">{t.unregTo}</strong></span>
                      )}
                    </div>
                  )}
                </div>

                {/* Right capacity & actions */}
                <div className="flex flex-wrap sm:flex-nowrap items-center justify-between lg:justify-end gap-3 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100 dark:border-slate-800">
                  {renderCapacity(t)}

                  <div className="flex items-center gap-2">
                    {(t.hasInfo || t.hasReason) && (
                      <button
                        onClick={() => openDetail(t)}
                        className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium transition"
                      >
                        <Info className="w-3.5 h-3.5" />
                        {t.section === 'blocked' ? 'Důvod / Info' : 'Info'}
                      </button>
                    )}

                    {t.section === 'available' && t.oneClick?.action === 'register' && (
                      <button
                        onClick={() => setConfirmAction({ term: t, action: 'register', submitting: false })}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition shadow-sm shadow-emerald-600/20"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Přihlásit se
                      </button>
                    )}

                    {t.section === 'registered' && t.oneClick?.action === 'unregister' && (
                      <button
                        onClick={() => setConfirmAction({ term: t, action: 'unregister', submitting: false })}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600/90 hover:bg-rose-500 text-white text-xs font-semibold transition"
                      >
                        Odhlásit se
                      </button>
                    )}

                    {!t.oneClick && t.section !== 'blocked' && (
                      <a
                        href={t.isAppUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 text-xs font-semibold transition"
                      >
                        V IS <ExternalLink className="w-3 h-3" />
                      </a>
                    )}

                    {t.section === 'blocked' && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 text-xs">
                        <Lock className="w-3 h-3" /> Uzamčeno
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Detail / Block Reason Modal */}
      {detailModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDetailModal(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-mono text-xs text-emerald-500">{detailModal.term.code}</div>
                <h2 className="text-lg font-bold leading-snug">{detailModal.term.subject}</h2>
              </div>
              <button
                onClick={() => setDetailModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {detailModal.loading ? (
              <div className="py-8 text-center text-sm text-slate-400">Načítám detail z IS…</div>
            ) : (
              <div className="space-y-4 text-sm">
                {detailModal.reasons && detailModal.reasons.length > 0 && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 space-y-1.5">
                    <div className="font-semibold text-xs text-amber-600 dark:text-amber-300 flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4" />
                      Proč se nelze přihlásit (dle IS)
                    </div>
                    {detailModal.reasons.map((r, i) => (
                      <p key={i} className="text-xs text-amber-800 dark:text-amber-200">
                        {r}
                      </p>
                    ))}
                  </div>
                )}

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  <div className="p-3 flex justify-between gap-4">
                    <span className="text-slate-500">Datum a čas</span>
                    <span className="font-mono font-semibold">
                      {detailModal.detail?.date || detailModal.term.dateRaw}
                    </span>
                  </div>
                  {detailModal.detail?.duration && (
                    <div className="p-3 flex justify-between gap-4">
                      <span className="text-slate-500">Délka</span>
                      <span>{detailModal.detail.duration}</span>
                    </div>
                  )}
                  <div className="p-3 flex justify-between gap-4">
                    <span className="text-slate-500">Místnost</span>
                    <span>{detailModal.detail?.room || detailModal.term.room || '—'}</span>
                  </div>
                  <div className="p-3 flex justify-between gap-4">
                    <span className="text-slate-500">Vyučující</span>
                    <span>{detailModal.detail?.teacher || detailModal.term.teacher || '—'}</span>
                  </div>
                  <div className="p-3 flex justify-between gap-4">
                    <span className="text-slate-500">Kapacita</span>
                    <span className="font-mono">
                      {detailModal.detail?.capacity || detailModal.term.capacityRaw || '—'}
                    </span>
                  </div>
                </div>

                {detailModal.detail?.note && (
                  <div className="rounded-xl bg-slate-100 dark:bg-slate-800/80 p-3.5 text-xs space-y-1">
                    <div className="font-semibold text-slate-600 dark:text-slate-300">Poznámka k termínu</div>
                    <p className="whitespace-pre-line text-slate-600 dark:text-slate-300 leading-relaxed">
                      {detailModal.detail.note}
                    </p>
                  </div>
                )}

                {detailModal.detail?.requirements && (
                  <div className="rounded-xl bg-slate-100 dark:bg-slate-800/80 p-3.5 text-xs space-y-1">
                    <div className="font-semibold text-slate-600 dark:text-slate-300">Podmínky</div>
                    <p className="whitespace-pre-line text-slate-600 dark:text-slate-300 leading-relaxed">
                      {detailModal.detail.requirements}
                    </p>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <a
                href={detailModal.term.isAppUrl}
                target="_blank"
                rel="noreferrer"
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
              >
                Otevřít v IS <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                onClick={() => setDetailModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
              >
                Zavřít
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm REAL Registration / Unregistration Modal */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !confirmAction.submitting && setConfirmAction(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  confirmAction.action === 'register'
                    ? 'bg-emerald-500/15 text-emerald-500'
                    : 'bg-rose-500/15 text-rose-500'
                }`}
              >
                {confirmAction.action === 'register' ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : (
                  <AlertTriangle className="w-5 h-5" />
                )}
              </div>
              <div>
                <h2 className="text-base font-bold">
                  {confirmAction.action === 'register'
                    ? 'Potvrdit přihlášení na zkoušku'
                    : 'Potvrdit odhlášení ze zkoušky'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Akce se provede přímo v IS MENDELU a stav se ihned ověří.
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5 text-xs space-y-1.5">
              <div className="font-bold text-sm">
                {confirmAction.term.code ? `${confirmAction.term.code} — ` : ''}
                {confirmAction.term.subject}
              </div>
              <div className="text-slate-600 dark:text-slate-300">
                Datum: <strong className="font-mono">{confirmAction.term.dateRaw}</strong>
              </div>
              {confirmAction.term.room && (
                <div className="text-slate-600 dark:text-slate-300">
                  Místnost: <strong>{confirmAction.term.room}</strong>
                </div>
              )}
              <div className="text-slate-600 dark:text-slate-300">
                Typ: <strong>{confirmAction.term.kind}</strong> ({confirmAction.term.termTypeLabel})
              </div>
              {confirmAction.term.unregTo && confirmAction.term.unregTo !== '--' && (
                <div className="text-slate-500">
                  Odhlašování možné do: <span className="font-mono">{confirmAction.term.unregTo}</span>
                </div>
              )}
            </div>

            {confirmAction.term.clash && confirmAction.action === 'register' && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-600 dark:text-amber-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Pozor: IS hlásí časovou kolizi tohoto termínu s tvým rozvrhem.
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                disabled={confirmAction.submitting}
                onClick={() => setConfirmAction(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                Zrušit
              </button>
              <button
                disabled={confirmAction.submitting}
                onClick={executeConfirmedMutation}
                className={`px-4 py-2 rounded-xl text-white text-xs font-semibold transition disabled:opacity-60 ${
                  confirmAction.action === 'register'
                    ? 'bg-emerald-600 hover:bg-emerald-500'
                    : 'bg-rose-600 hover:bg-rose-500'
                }`}
              >
                {confirmAction.submitting
                  ? 'Ověřuji a odesílám do IS…'
                  : confirmAction.action === 'register'
                    ? 'Ano, přihlásit se'
                    : 'Ano, odhlásit se'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
