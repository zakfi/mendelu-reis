import { Bell, BellRing } from 'lucide-react';
import type { WatchTarget } from '@/api/client';
import { Button } from '@/components/ui/button';
import { useAlerts } from '@/context/AlertsContext';

export function WatchButton({ target }: { target: WatchTarget }) {
  const { findWatch, toggleWatch, busy } = useAlerts();
  const watched = Boolean(findWatch(target));
  return (
    <Button
      variant={watched ? 'secondary' : 'outline'}
      size="sm"
      aria-pressed={watched}
      disabled={busy}
      onClick={() => toggleWatch(target)}
    >
      {watched ? <BellRing className="text-primary" /> : <Bell />}
      {watched ? 'Hlídám' : 'Hlídat'}
    </Button>
  );
}
