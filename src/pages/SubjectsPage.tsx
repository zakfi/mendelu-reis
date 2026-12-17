import React, { useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FileText,
  FolderOpen,
  RefreshCw,
  X,
} from 'lucide-react';
import type { SubjectDetailPayload, SubjectRow, SubjectsPayload } from '@shared/types';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';

type DetailTab = 'continuous' | 'tests' | 'syllabus' | 'passrate';

function gradeBadgeColor(grade: string | null, result: string) {
  if (grade === 'A' || grade === 'B' || /započteno|splněno/i.test(result)) {
    return 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30';
  }
  if (grade === 'C' || grade === 'D' || grade === 'E') {
    return 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/30';
  }
  if (grade === 'F' || /nezapočteno|nevyhověl/i.test(result)) {
    return 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30';
  }
  return 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700';
}

export function SubjectsPage() {
  const { selectedSubjectId, clearSelectedSubject, openFolder } = useApp();
  const [data, setData] = useState<SubjectsPayload | null>(null);
  const [selectedPeriod, setSelectedPeriod] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeSubject, setActiveSubject] = useState<SubjectRow | null>(null);
  const [detail, setDetail] = useState<SubjectDetailPayload | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailTab, setDetailTab] = useState<DetailTab>('continuous');

  async function load(opts?: { obdobi?: string; refresh?: boolean }) {
    if (opts?.refresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await api.getSubjects(opts);
      setData(res);
      if (!opts?.obdobi) {
        const active = res.periods.find((p) => p.active);
        if (active) setSelectedPeriod(active.id);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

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

  // Deep-link from Schedule or Exams
  useEffect(() => {
    if (!selectedSubjectId || !data) return;
    const match = data.subjects.find((s) => s.id === selectedSubjectId);
    if (match) {
      openDetailModal(match);
    } else {
      openDetailModal({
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
      });
    }
    clearSelectedSubject();
  }, [selectedSubjectId, data]);

  const stats = data?.stats;
  const creditProgress =
    stats?.creditsRequired && stats?.creditsObtainedTotal !== null
      ? Math.min(100, Math.round((stats.creditsObtainedTotal / stats.creditsRequired) * 100))
      : null;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Předměty a známky</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            E-index, průběžné bodování, e-testy, sylabus a statistiky úspěšnosti
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {data && data.periods.length > 0 && (
            <select
              value={selectedPeriod}
              onChange={(e) => {
                setSelectedPeriod(e.target.value);
                load({ obdobi: e.target.value });
              }}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium outline-none focus:border-emerald-500"
            >
              {data.periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          )}

          <button
            onClick={() => load({ obdobi: selectedPeriod || undefined, refresh: true })}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium transition disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Obnovit
          </button>
        </div>
      </div>

      {/* KPI Stats Strip */}
      {stats && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Kredity v období
            </div>
            <div className="text-2xl font-bold font-mono mt-1 text-emerald-500">
              {stats.periodObtained ?? '—'}
              {stats.periodEnrolled !== null && (
                <span className="text-sm text-slate-400 font-normal"> / {stats.periodEnrolled}</span>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Kredity za celé studium
            </div>
            <div className="text-2xl font-bold font-mono mt-1">
              {stats.creditsObtainedTotal ?? '—'}
              {stats.creditsRequired !== null && (
                <span className="text-sm text-slate-400 font-normal"> / {stats.creditsRequired}</span>
              )}
            </div>
            {creditProgress !== null && (
              <div className="mt-2 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full"
                  style={{ width: `${creditProgress}%` }}
                />
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Studijní průměr
            </div>
            <div className="text-2xl font-bold font-mono mt-1">
              {stats.periodAverage !== null ? stats.periodAverage.toFixed(2) : '—'}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Studium
            </div>
            <div className="text-sm font-semibold mt-1.5 truncate">{stats.programme || data?.study}</div>
            <div className="text-[11px] text-slate-500 truncate mt-0.5">
              {[stats.studyType, stats.form, stats.state].filter(Boolean).join(' · ') || 'Aktivní'}
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3 animate-pulse">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-20 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />
          ))}
        </div>
      ) : !data?.subjects.length ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500">
          V tomto období nebyly nalezeny žádné zapsané předměty.
        </div>
      ) : (
        <div className="grid gap-3">
          {data.subjects.map((s) => (
            <div
              key={s.id}
              onClick={() => openDetailModal(s)}
              className="cursor-pointer rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 hover:border-emerald-500/40 p-4 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  {s.code && (
                    <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      {s.code}
                    </span>
                  )}
                  <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                    {s.obligationLabel}
                  </span>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                    {s.completionCode}
                  </span>
                </div>
                <h3 className="font-bold text-base leading-snug">{s.name}</h3>
                <div className="flex items-center gap-3 flex-wrap text-xs text-slate-500 dark:text-slate-400">
                  {s.creditsExpected !== null && <span>{s.creditsExpected} ECTS</span>}
                  {s.attendanceSummary && <span>{s.attendanceSummary}</span>}
                  {s.resultDate && <span>Zapsáno: {s.resultDate}</span>}
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
                {s.folderId && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      openFolder(s.folderId!);
                    }}
                    title="Otevřít soubory předmětu"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium transition"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-emerald-500" />
                    Soubory
                  </button>
                )}

                <div
                  className={`px-3 py-1.5 rounded-xl border text-xs font-semibold min-w-[110px] text-center ${gradeBadgeColor(
                    s.grade,
                    s.result
                  )}`}
                >
                  {s.result ? (
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {s.result}
                    </span>
                  ) : (
                    'Čeká na výsledek'
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Slide-over Subject Detail Drawer */}
      {activeSubject && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex justify-end"
          onClick={() => setActiveSubject(null)}
        >
          <div
            className="w-full max-w-2xl bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 h-full flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  {activeSubject.code && (
                    <span className="font-mono text-xs font-semibold text-emerald-500">
                      {activeSubject.code}
                    </span>
                  )}
                  {activeSubject.result && (
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-500">
                      {activeSubject.result}
                    </span>
                  )}
                </div>
                <h2 className="text-lg font-bold mt-1 leading-snug">
                  {detail?.syllabus?.name || activeSubject.name}
                </h2>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {(detail?.folderId || activeSubject.folderId) && (
                  <button
                    onClick={() => {
                      const fid = (detail?.folderId || activeSubject.folderId)!;
                      setActiveSubject(null);
                      openFolder(fid);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Soubory
                  </button>
                )}
                <button
                  onClick={() => setActiveSubject(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Sub-tabs */}
            <div className="px-5 pt-3 border-b border-slate-200 dark:border-slate-800 flex gap-1 overflow-x-auto">
              {[
                { id: 'continuous' as DetailTab, label: 'Průběžné body', icon: ClipboardList, count: detail?.continuous.length },
                { id: 'tests' as DetailTab, label: 'E-testy', icon: Award, count: detail?.tests.length },
                { id: 'syllabus' as DetailTab, label: 'Sylabus', icon: BookOpen },
                { id: 'passrate' as DetailTab, label: 'Úspěšnost', icon: BarChart3 },
              ].map((t) => {
                const Icon = t.icon;
                const active = detailTab === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => setDetailTab(t.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition shrink-0 ${
                      active
                        ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400'
                        : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {t.label}
                    {typeof t.count === 'number' && t.count > 0 && (
                      <span className="font-mono text-[10px] px-1.5 rounded-full bg-slate-100 dark:bg-slate-800">
                        {t.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {loadingDetail ? (
                <div className="py-12 text-center text-sm text-slate-400">
                  Načítám data předmětu z IS MENDELU…
                </div>
              ) : detailTab === 'continuous' ? (
                !detail?.continuous.length ? (
                  <div className="py-10 text-center text-sm text-slate-500">
                    Zatím žádné průběžné hodnocení v poznámkovém bloku IS.
                  </div>
                ) : (
                  detail.continuous.map((sheet, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                    >
                      <div className="bg-slate-50 dark:bg-slate-800/60 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800">
                        <div className="text-[11px] text-slate-500">{sheet.section}</div>
                        <div className="text-sm font-bold">{sheet.title}</div>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          {sheet.headers.length > 0 && (
                            <thead className="bg-slate-50/50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-800">
                              <tr>
                                {sheet.headers.map((h, i) => (
                                  <th key={i} className="px-3 py-2 text-left font-semibold text-slate-500">
                                    {h}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                          )}
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                            {sheet.rows.map((row, rIdx) => (
                              <tr key={rIdx}>
                                {row.map((cell, cIdx) => (
                                  <td key={cIdx} className="px-3 py-2.5 font-mono">
                                    {cell}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))
                )
              ) : detailTab === 'tests' ? (
                !detail?.tests.length ? (
                  <div className="py-10 text-center text-sm text-slate-500">
                    Žádné výsledky e-testů pro tento předmět.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {detail.tests.map((test, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-4"
                      >
                        <div>
                          <div className="font-semibold text-sm">{test.name}</div>
                          <div className="text-xs text-slate-500 mt-1 space-x-3">
                            {test.submittedAt && <span>Odevzdáno: {test.submittedAt}</span>}
                            {test.interpretation && <span>{test.interpretation}</span>}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono font-bold text-base text-emerald-500">
                            {test.points} / {test.maxPoints}
                          </div>
                          {test.successRate && (
                            <div className="font-mono text-xs text-slate-400">{test.successRate}</div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : detailTab === 'syllabus' ? (
                !detail?.syllabus ? (
                  <div className="py-10 text-center text-sm text-slate-500">
                    Sylabus se nepodařilo načíst.
                  </div>
                ) : (
                  <div className="space-y-4 text-sm">
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                      {detail.syllabus.garant && (
                        <div className="p-3 flex justify-between gap-4">
                          <span className="text-slate-500">Garant</span>
                          <span className="font-medium text-right">{detail.syllabus.garant}</span>
                        </div>
                      )}
                      {detail.syllabus.credits && (
                        <div className="p-3 flex justify-between gap-4">
                          <span className="text-slate-500">Kredity</span>
                          <span className="font-mono">{detail.syllabus.credits}</span>
                        </div>
                      )}
                      {detail.syllabus.completion && (
                        <div className="p-3 flex justify-between gap-4">
                          <span className="text-slate-500">Ukončení</span>
                          <span>{detail.syllabus.completion}</span>
                        </div>
                      )}
                    </div>

                    {[
                      { title: 'Anotace / Obsah', text: detail.syllabus.annotation },
                      { title: 'Cíle předmětu', text: detail.syllabus.objectives },
                      { title: 'Požadavky na ukončení', text: detail.syllabus.requirements },
                      { title: 'Literatura', text: detail.syllabus.literature },
                    ]
                      .filter((s) => Boolean(s.text))
                      .map((sec, i) => (
                        <div key={i} className="space-y-1">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                            {sec.title}
                          </h4>
                          <p className="text-xs leading-relaxed whitespace-pre-line text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3.5">
                            {sec.text}
                          </p>
                        </div>
                      ))}

                    <a
                      href={detail.syllabus.isUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-500 hover:underline"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Otevřít celý sylabus v IS MENDELU
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )
              ) : !detail?.passRate ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  Statistiky úspěšnosti nejsou pro tento předmět k dispozici.
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="px-3 py-2 text-left">Termín</th>
                        {detail.passRate.headers.map((h) => (
                          <th key={h} className="px-3 py-2 text-center font-mono">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {detail.passRate.rows.map((r, i) => (
                        <tr key={i}>
                          <td className="px-3 py-2 font-medium">{r.term}</td>
                          {detail.passRate!.headers.map((h) => (
                            <td key={h} className="px-3 py-2 text-center font-mono">
                              {r.values[h] || '0'}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
