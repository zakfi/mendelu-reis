import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, MapPin } from 'lucide-react';
import type { ExamTerm, ScheduleEvent, SubmissionItem } from '@shared/types';
import { Card } from '@/components/ui/card';
import { useApp } from '@/context/AppContext';
import {
  collectNowItems,
  dayAndClock,
  describeWhen,
  pickNow,
  type NowItem,
  type NowKind,
} from '@/lib/nowCard';

const KIND_LABEL: Record<NowKind, string> = {
  lesson: 'Výuka',
  exam: 'Zkouška',
  submission: 'Odevzdání',
};

export function NowCard({
  events,
  exams,
  submissions,
}: {
  events: ScheduleEvent[];
  exams: ExamTerm[];
  submissions: SubmissionItem[];
}) {
  const { navigate, openSubject } = useApp();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 1000 * 20);
    // iOS freezes timers in the background, so refresh right after returning to the app
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);

  const items = useMemo(
    () => collectNowItems({ events, exams, submissions }),
    [events, exams, submissions]
  );
  const { main, next } = pickNow(items, now);

  function open(item: NowItem) {
    if (item.kind === 'exam') navigate('/zkousky');
    else if (item.kind === 'submission') navigate('/odevzdavarny');
    else if (item.subjectId) openSubject(item.subjectId);
    else navigate('/rozvrh');
  }

  if (!main) {
    return (
      <Card className="px-6">
        <div className="text-2xl font-semibold tracking-tight">Máš volno</div>
        <p className="text-sm text-muted-foreground">
          V rozvrhu, zkouškách ani odevzdávárnách teď nic nečeká.
        </p>
      </Card>
    );
  }

  return (
    <Card className="gap-0 py-0 bg-primary/10 ring-primary/30">
      <button
        type="button"
        onClick={() => open(main)}
        className="w-full text-left p-6 flex items-center justify-between gap-4 transition hover:bg-primary/5"
      >
        <div className="min-w-0 space-y-1.5">
          <div className="text-sm text-muted-foreground">
            {KIND_LABEL[main.kind]}, {dayAndClock(main.start)}
          </div>
          <div className="text-3xl font-semibold tracking-tight">
            {describeWhen(main, now)}
          </div>
          <div className="font-medium text-pretty">{main.title}</div>
          {main.place && (
            <div className="text-sm text-muted-foreground flex items-center gap-1.5">
              {main.kind !== 'submission' && <MapPin className="size-3.5 shrink-0" />}
              <span className="truncate">{main.place}</span>
            </div>
          )}
        </div>
        <ChevronRight className="size-5 text-muted-foreground shrink-0" />
      </button>
      {next && (
        <button
          type="button"
          onClick={() => open(next)}
          className="w-full text-left px-6 py-3.5 border-t border-primary/20 text-sm flex items-center justify-between gap-3 transition hover:bg-primary/5"
        >
          <span className="truncate">
            <span className="text-muted-foreground">
              {next.start < main.start ? 'Ještě předtím' : 'Potom'}{' '}
            </span>
            {next.title}
          </span>
          <span className="text-muted-foreground shrink-0">{dayAndClock(next.start)}</span>
        </button>
      )}
    </Card>
  );
}
