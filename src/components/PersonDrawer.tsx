import { useEffect, useState } from 'react';
import {
  Building2,
  Clock,
  ExternalLink,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
} from 'lucide-react';
import type { PersonProfile } from '@shared/types';
import { api } from '@/api/client';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { useApp } from '@/context/AppContext';
import { nameInitial } from '@/lib/utils';

export function PersonDrawer() {
  const { drawerPersonId, closePersonDrawer, pushToast } = useApp();
  const [profile, setProfile] = useState<PersonProfile | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!drawerPersonId) {
      setProfile(null);
      return;
    }
    setLoading(true);
    api
      .getPerson(drawerPersonId)
      .then((p) => setProfile(p))
      .catch((err) => pushToast('error', (err as Error).message))
      .finally(() => setLoading(false));
  }, [drawerPersonId]);

  return (
    <Sheet open={Boolean(drawerPersonId)} onOpenChange={(open) => !open && closePersonDrawer()}>
      <SheetContent className="data-[side=right]:sm:max-w-md overflow-y-auto">
        <SheetHeader className="pr-12">
          <SheetTitle>{profile?.name || 'Vizitka osoby'}</SheetTitle>
          <SheetDescription>Kontakt, kancelář, konzultační hodiny a Teams</SheetDescription>
        </SheetHeader>

        <div className="px-6 pb-6 space-y-5">
          {loading || !profile ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <Skeleton className="size-14 rounded-full" />
                <div className="space-y-2 flex-1">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
              <Skeleton className="h-40 w-full rounded-2xl" />
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3.5">
                <Avatar size="lg" className="size-14">
                  {profile.photoUrl && <AvatarImage src={profile.photoUrl} alt={profile.name} />}
                  <AvatarFallback className="bg-primary/15 text-primary text-lg font-semibold">
                    {nameInitial(profile.name)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 space-y-0.5">
                  <div className="font-semibold text-base leading-snug">{profile.name}</div>
                  {profile.login && (
                    <div className="font-mono text-xs text-muted-foreground">{profile.login}</div>
                  )}
                  {profile.roles.length > 0 && (
                    <p className="text-xs text-muted-foreground leading-snug pt-0.5">
                      {profile.roles.join(' · ')}
                    </p>
                  )}
                </div>
              </div>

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
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
