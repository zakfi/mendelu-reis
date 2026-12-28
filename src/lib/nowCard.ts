import type { ExamTerm, ScheduleEvent, SubmissionItem } from '@shared/types';

export type NowKind = 'lesson' | 'exam' | 'submission';

export interface NowItem {
  kind: NowKind;
  title: string;
  place: string;
  start: number;
  /** null = a moment (deadline), not a block of time */
  end: number | null;
  subjectId: string | null;
  termId: string | null;
}

const HOUR = 1000 * 60 * 60;
const DAY = 24 * HOUR;

function toMs(iso: string): number {
  return new Date(iso).getTime();
}

export function collectNowItems(data: {
  events: ScheduleEvent[];
  exams: ExamTerm[];
  submissions: SubmissionItem[];
}): NowItem[] {
  const items: NowItem[] = [];
  // Registered exams are merged into the schedule too, take them from the exam list only
  for (const e of data.events) {
    if (e.examTermId) continue;
    items.push({
      kind: e.type === 'exam' ? 'exam' : 'lesson',
      title: e.subjectName,
      place: e.room,
      start: toMs(`${e.date}T${e.startTime}`),
      end: toMs(`${e.date}T${e.endTime}`),
      subjectId: e.subjectId,
      termId: null,
    });
  }
  for (const t of data.exams) {
    if (!t.startIso || t.completed) continue;
    const start = toMs(t.startIso);
    items.push({
      kind: 'exam',
      title: t.subject,
      place: t.room,
      start,
      end: start + 1.5 * HOUR,
      subjectId: t.subjectId,
      termId: t.id,
    });
  }
  for (const s of data.submissions) {
    if (!s.deadlineIso) continue;
    items.push({
      kind: 'submission',
      title: s.title,
      place: s.subject,
      start: toMs(s.deadlineIso),
      end: null,
      subjectId: null,
      termId: null,
    });
  }
  return items.filter((i) => !Number.isNaN(i.start)).sort((a, b) => a.start - b.start);
}

/**
 * What the student should care about right now: whatever is running, then anything in the next
 * 3 hours, then a close exam or deadline (it beats tomorrow's lecture), then simply what is next.
 */
export function pickNow(items: NowItem[], now: number): { main: NowItem | null; next: NowItem | null } {
  const running = items.filter((i) => i.end !== null && i.start <= now && now < i.end);
  const upcoming = items.filter((i) => i.start > now);
  const main =
    running.find((i) => i.kind === 'exam') ??
    running[0] ??
    upcoming.find((i) => i.start - now <= 3 * HOUR) ??
    upcoming.find(
      (i) =>
        (i.kind === 'exam' && i.start - now <= 7 * DAY) ||
        (i.kind === 'submission' && i.start - now <= 3 * DAY)
    ) ??
    upcoming[0] ??
    null;
  return { main, next: upcoming.find((i) => i !== main) ?? null };
}

function plural(n: number, one: string, few: string, many: string): string {
  return `${n} ${n === 1 ? one : n >= 2 && n <= 4 ? few : many}`;
}

function calendarDays(from: number, to: number): number {
  const a = new Date(from).setHours(0, 0, 0, 0);
  const b = new Date(to).setHours(0, 0, 0, 0);
  return Math.round((b - a) / DAY);
}

export function describeWhen(item: NowItem, now: number): string {
  if (item.end !== null && item.start <= now) {
    return `Teď, končí za ${Math.max(1, Math.ceil((item.end - now) / 60_000))} min`;
  }
  const minutes = Math.ceil((item.start - now) / 60_000);
  if (minutes < 60) return `Za ${minutes} min`;
  const days = calendarDays(now, item.start);
  if (minutes < 180) {
    const rest = minutes % 60;
    return `Za ${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ''}`;
  }
  const time = clock(item.start);
  if (days === 0) return `Dnes v ${time}`;
  if (days === 1) return `Zítra v ${time}`;
  return `Za ${plural(days, 'den', 'dny', 'dní')}`;
}

export function clock(ms: number): string {
  const d = new Date(ms);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function dayAndClock(ms: number): string {
  const d = new Date(ms);
  const day = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'][d.getDay()];
  return `${day} ${d.getDate()}. ${d.getMonth() + 1}. ${clock(ms)}`;
}
