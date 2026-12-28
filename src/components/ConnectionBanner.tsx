import { CloudOff, Loader2 } from 'lucide-react';
import { lastSyncLabel, useConnection } from '@/lib/connection';

export function ConnectionBanner() {
  const state = useConnection();
  if (state === 'ok') return null;
  const synced = lastSyncLabel();
  return (
    <div
      role="status"
      className="border-b bg-muted/60 px-4 lg:px-8 py-2 text-xs text-muted-foreground flex items-center gap-2"
    >
      {state === 'waking' ? (
        <Loader2 className="size-3.5 shrink-0 animate-spin" />
      ) : (
        <CloudOff className="size-3.5 shrink-0" />
      )}
      <span>
        {state === 'waking' ? 'Server se probouzí, zatím vidíš uložená data' : 'Bez připojení, vidíš uložená data'}
        {synced ? ` (${synced})` : ''}.
      </span>
    </div>
  );
}
