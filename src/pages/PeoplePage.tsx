import React, { useEffect, useState } from 'react';
import {
  Building2,
  Clock,
  ExternalLink,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Search,
  Users,
} from 'lucide-react';
import type { PersonProfile, PersonSummary } from '@shared/types';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';

export function PeoplePage() {
  const { selectedPersonId, clearSelectedPerson, pushToast } = useApp();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PersonSummary[]>([]);
  const [searching, setSearching] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [profile, setProfile] = useState<PersonProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);

  async function runSearch(q: string) {
    setSearching(true);
    setHint(null);
    try {
      const res = await api.searchPeople(q);
      setResults(res.results);
      if (res.hint) setHint(res.hint);
    } catch (err) {
      pushToast('error', (err as Error).message);
    } finally {
      setSearching(false);
    }
  }

  async function loadProfile(id: string) {
    setLoadingProfile(true);
    try {
      const p = await api.getPerson(id);
      setProfile(p);
    } catch (err) {
      pushToast('error', (err as Error).message);
    } finally {
      setLoadingProfile(false);
    }
  }

  // Initial load (in demo mode shows sample teachers; in live mode shows search prompt)
  useEffect(() => {
    runSearch('');
  }, []);

  // Deep-link from Schedule or Exams
  useEffect(() => {
    if (!selectedPersonId) return;
    loadProfile(selectedPersonId);
    clearSelectedPerson();
  }, [selectedPersonId]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    runSearch(query);
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Lidé na MENDELU</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Vyhledávání vyučujících i studentů, kancelář, konzultace, e-mail a přímý chat na Teams
        </p>
      </div>

      {/* Search bar */}
      <form onSubmit={handleSubmit} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jméno, příjmení, login nebo UČO (min. 3 znaky)…"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-3 py-2.5 text-sm outline-none focus:border-emerald-500"
          />
        </div>
        <button
          type="submit"
          disabled={searching}
          className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition disabled:opacity-60"
        >
          {searching ? 'Hledám…' : 'Hledat'}
        </button>
      </form>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_380px] gap-4">
        {/* Search Results */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden h-fit">
          {results.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              <Users className="w-8 h-8 mx-auto mb-2 opacity-40" />
              {hint || 'Zadej jméno nebo příjmení pro vyhledání osob na MENDELU.'}
            </div>
          ) : (
            results.map((p) => {
              const selected = profile?.id === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => loadProfile(p.id)}
                  className={`w-full text-left p-4 flex items-center gap-3.5 transition ${
                    selected
                      ? 'bg-emerald-500/10'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="w-10 h-10 rounded-full bg-emerald-500/15 text-emerald-500 flex items-center justify-center font-bold text-sm shrink-0 overflow-hidden">
                    {p.photoUrl ? (
                      <img
                        src={p.photoUrl}
                        alt={p.name}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      p.name.slice(0, 1).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-sm truncate">{p.name}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {[p.role, p.department].filter(Boolean).join(' · ') || p.email}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Profile Detail Card */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 h-fit">
          {loadingProfile ? (
            <div className="py-10 text-center text-sm text-slate-400">Načítám profil…</div>
          ) : !profile ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Klikni na osobu v seznamu pro zobrazení kontaktu, kanceláře a Teams odkazu.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-3.5">
                <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center font-bold text-xl shrink-0 overflow-hidden">
                  {profile.photoUrl ? (
                    <img
                      src={profile.photoUrl}
                      alt={profile.name}
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                    />
                  ) : (
                    profile.name.slice(0, 1).toUpperCase()
                  )}
                </div>
                <div className="min-w-0">
                  <h2 className="font-bold text-base leading-snug">{profile.name}</h2>
                  {profile.login && (
                    <div className="font-mono text-xs text-slate-500">{profile.login}</div>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {profile.email && (
                  <a
                    href={`mailto:${profile.email}`}
                    className="p-3 flex items-center gap-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    <Mail className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span className="font-mono break-all">{profile.email}</span>
                  </a>
                )}
                {profile.phone && (
                  <a
                    href={`tel:${profile.phone}`}
                    className="p-3 flex items-center gap-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    <Phone className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span className="font-mono">{profile.phone}</span>
                  </a>
                )}
                {profile.office && (
                  <div className="p-3 flex items-center gap-2.5">
                    <MapPin className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>{profile.office}</span>
                  </div>
                )}
                {profile.departments.length > 0 && (
                  <div className="p-3 flex items-start gap-2.5">
                    <Building2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      {profile.departments.map((d, i) => (
                        <div key={i}>{d}</div>
                      ))}
                    </div>
                  </div>
                )}
                {profile.consultationHours && (
                  <div className="p-3 flex items-start gap-2.5">
                    <Clock className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-slate-500 mb-0.5">Konzultační hodiny</div>
                      <div>{profile.consultationHours}</div>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2">
                {profile.teamsUrl && (
                  <a
                    href={profile.teamsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-2 transition"
                  >
                    <MessageSquare className="w-4 h-4" />
                    Napsat na Microsoft Teams
                  </a>
                )}
                <a
                  href={profile.isUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full py-2 px-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium flex items-center justify-center gap-1.5 transition"
                >
                  Otevřít vizitku v IS <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
