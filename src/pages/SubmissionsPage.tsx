import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Inbox,
  Lock,
  RefreshCw,
  Upload,
} from 'lucide-react';
import type { SubmissionItem, SubmissionsPayload } from '@shared/types';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';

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
  const { setOpenSubmissionsCount } = useApp();
  const [data, setData] = useState<SubmissionsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<SubTab>('open');

  async function load(refresh = false) {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await api.getSubmissions(refresh);
      setData(res);
      setOpenSubmissionsCount(res.open.length);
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

  const list: SubmissionItem[] =
    activeTab === 'open'
      ? data?.open ?? []
      : activeTab === 'submitted'
        ? data?.submitted ?? []
        : data?.closed ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Odevzdávárny</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Otevřené úkoly, deadliny a bodování odevzdaných prací
          </p>
        </div>

        <div className="flex items-center gap-2">
          <a
            href="https://is.mendelu.cz/auth/student/odevzdavarny.pl?lang=cz"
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

      {/* Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {[
          { id: 'open' as SubTab, label: 'K odevzdání', count: data?.open.length ?? 0 },
          { id: 'submitted' as SubTab, label: 'Odevzdané', count: data?.submitted.length ?? 0 },
          { id: 'closed' as SubTab, label: 'Uzavřené', count: data?.closed.length ?? 0 },
        ].map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition shrink-0 ${
                active
                  ? 'bg-emerald-600 border-emerald-500 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              <span>{t.label}</span>
              <span
                className={`px-1.5 rounded-full text-[11px] font-mono ${
                  active ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                }`}
              >
                {t.count}
              </span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3 animate-pulse">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-28 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500">
          <Inbox className="w-8 h-8 mx-auto mb-2 opacity-40" />
          V této kategorii nemáš žádné odevzdávárny.
        </div>
      ) : (
        <div className="grid gap-3">
          {list.map((item) => {
            const countdown = activeTab === 'open' ? deadlineCountdown(item.deadlineIso) : null;
            return (
              <div
                key={item.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      {item.subject}
                    </span>
                    {countdown && (
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                          countdown.urgent
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                            : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                        }`}
                      >
                        <Clock className="w-3 h-3" />
                        {countdown.label}
                      </span>
                    )}
                    {item.points && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                        <CheckCircle2 className="w-3 h-3" />
                        {item.points} b.
                      </span>
                    )}
                  </div>

                  <h3 className="font-bold text-base leading-snug">{item.title}</h3>

                  {item.topic && (
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Téma: <strong className="text-slate-700 dark:text-slate-200">{item.topic}</strong>
                    </div>
                  )}

                  {item.instructions && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {item.instructions}
                    </p>
                  )}

                  <div className="flex items-center gap-4 flex-wrap text-[11px] text-slate-500 pt-0.5">
                    {item.deadline && (
                      <span>
                        Termín: <strong className="font-mono">{item.deadline}</strong>
                      </span>
                    )}
                    {item.teacher && <span>Vypsal: {item.teacher}</span>}
                    {item.filesCount && <span>Souborů: {item.filesCount}</span>}
                    {item.assignedFor && <span>{item.assignedFor}</span>}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {item.uploadUrl ? (
                    <a
                      href={item.uploadUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Odevzdat v IS
                    </a>
                  ) : item.detailUrl ? (
                    <a
                      href={item.detailUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium"
                    >
                      Detail v IS <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                      <Lock className="w-3.5 h-3.5" /> Uzavřeno
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
