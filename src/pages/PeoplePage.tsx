import React, { useEffect, useState } from 'react';
import {
  Building2,
  Clock,
  ExternalLink,
  Loader2,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Search,
  Users,
} from 'lucide-react';
import type { PersonProfile, PersonSummary } from '@shared/types';
import { api } from '@/api/client';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useApp } from '@/context/AppContext';
import { nameInitial } from '@/lib/utils';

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

  useEffect(() => {
    runSearch('');
  }, []);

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
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Lidé na MENDELU</h1>
        <p className="text-sm text-muted-foreground">
          Vyhledávání vyučujících i studentů, kancelář, konzultace, e-mail a chat na Teams
        </p>
      </div>

      <form onSubmit={handleSubmit} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="size-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jméno, příjmení, login nebo UČO (min. 3 znaky)…"
            className="pl-10"
          />
        </div>
        <Button type="submit" disabled={searching}>
          {searching && <Loader2 className="animate-spin" />}
          {searching ? 'Hledám…' : 'Hledat'}
        </Button>
      </form>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_380px] gap-6 items-start">
        {/* Results List */}
        <Card className="py-0">
          <CardContent className="p-0 divide-y">
            {results.length === 0 ? (
              <div className="py-12 text-center text-muted-foreground space-y-2">
                <Users className="size-8 mx-auto opacity-40" />
                <p>{hint || 'Zadej jméno nebo příjmení pro vyhledání osob na MENDELU.'}</p>
              </div>
            ) : (
              results.map((p) => {
                const selected = profile?.id === p.id;
                return (
                  <button
                    key={p.id}
                    onClick={() => loadProfile(p.id)}
                    className={`w-full text-left px-6 py-4 flex items-center gap-3.5 transition ${
                      selected ? 'bg-muted/70' : 'hover:bg-muted/40'
                    }`}
                  >
                    <Avatar size="lg">
                      {p.photoUrl && <AvatarImage src={p.photoUrl} alt={p.name} />}
                      <AvatarFallback className="bg-primary/15 text-primary font-semibold">
                        {nameInitial(p.name)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="font-medium truncate">{p.name}</div>
                      <div className="text-xs text-muted-foreground truncate">
                        {[p.role, p.department].filter(Boolean).join(' · ') || p.email}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Profile Detail Card */}
        <Card>
          {loadingProfile ? (
            <CardContent className="space-y-4">
              <div className="flex items-center gap-3">
                <Skeleton className="size-12 rounded-full" />
                <div className="space-y-2 flex-1">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
              <Skeleton className="h-32 w-full rounded-2xl" />
            </CardContent>
          ) : !profile ? (
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              Klikni na osobu v seznamu pro zobrazení kontaktu, kanceláře a odkazu na Teams.
            </CardContent>
          ) : (
            <>
              <CardHeader className="flex flex-row items-center gap-3.5">
                <Avatar size="lg" className="size-12">
                  {profile.photoUrl && <AvatarImage src={profile.photoUrl} alt={profile.name} />}
                  <AvatarFallback className="bg-primary/15 text-primary text-base font-semibold">
                    {nameInitial(profile.name)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 space-y-0.5">
                  <CardTitle className="leading-snug">{profile.name}</CardTitle>
                  {profile.login && (
                    <CardDescription className="font-mono text-xs">{profile.login}</CardDescription>
                  )}
                  {profile.roles.length > 0 && (
                    <p className="text-xs text-muted-foreground leading-snug pt-0.5">
                      {profile.roles.join(' · ')}
                    </p>
                  )}
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="rounded-2xl border divide-y text-xs">
                  {profile.email && (
                    <a
                      href={`mailto:${profile.email}`}
                      className="p-3.5 flex items-center gap-2.5 hover:bg-muted/50 transition"
                    >
                      <Mail className="size-4 text-primary shrink-0" />
                      <span className="font-mono break-all">{profile.email}</span>
                    </a>
                  )}
                  {profile.phone && (
                    <a
                      href={`tel:${profile.phone}`}
                      className="p-3.5 flex items-center gap-2.5 hover:bg-muted/50 transition"
                    >
                      <Phone className="size-4 text-primary shrink-0" />
                      <span className="font-mono">{profile.phone}</span>
                    </a>
                  )}
                  {profile.office && (
                    <div className="p-3.5 flex items-center gap-2.5">
                      <MapPin className="size-4 text-primary shrink-0" />
                      <span>{profile.office}</span>
                    </div>
                  )}
                  {profile.departments.length > 0 && (
                    <div className="p-3.5 flex items-start gap-2.5">
                      <Building2 className="size-4 text-primary shrink-0 mt-0.5" />
                      <div className="space-y-0.5">
                        {profile.departments.map((d, i) => (
                          <div key={i}>{d}</div>
                        ))}
                      </div>
                    </div>
                  )}
                  {profile.consultationHours && (
                    <div className="p-3.5 flex items-start gap-2.5">
                      <Clock className="size-4 text-primary shrink-0 mt-0.5" />
                      <div>
                        <div className="text-muted-foreground mb-0.5">Konzultační hodiny</div>
                        <div className="whitespace-pre-line">{profile.consultationHours}</div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  {profile.teamsUrl && (
                    <Button
                      className="w-full"
                      render={<a href={profile.teamsUrl} target="_blank" rel="noreferrer" />}
                    >
                      <MessageSquare />
                      Napsat na Microsoft Teams
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    className="w-full"
                    render={<a href={profile.isUrl} target="_blank" rel="noreferrer" />}
                  >
                    Otevřít vizitku v IS <ExternalLink />
                  </Button>
                </div>
              </CardContent>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
