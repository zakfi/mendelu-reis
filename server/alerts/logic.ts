import crypto from 'node:crypto';
import type {
  ContinuousSheet,
  ExamTerm,
  ExamWatch,
  SubjectRow,
  SubmissionItem,
} from '../../shared/types.js';
import { parseCzechDateTime } from '../parsers/html.js';
import { pragueIsoToMs } from './pragueTime.js';

export interface AlertMessage {
  title: string;
  body: string;
  url: string;
  tag: string;
  /** Pointless to deliver later than this */
  expiresAt: number;
  urgent?: boolean;
}

export interface TermLists {
  registered: ExamTerm[];
  available: ExamTerm[];
  blocked: ExamTerm[];
}

export interface StoredWatch extends ExamWatch {
  startIso: string | null;
  open: boolean;
  full: boolean;
  knownTermIds: string[];
}

const HOUR = 1000 * 60 * 60;
const DAY = 24 * HOUR;

function isFull(t: ExamTerm): boolean {
  return t.capacity !== null && t.capacity > 0 && (t.registeredCount ?? 0) >= t.capacity;
}

function isOpen(t: ExamTerm): boolean {
  return t.section === 'available' && !isFull(t);
}

function subjectKey(x: { code: string; subject: string }): string {
  return (x.code || x.subject).trim().toUpperCase();
}

function allTerms(lists: TermLists): ExamTerm[] {
  return [...lists.registered, ...lists.available, ...lists.blocked];
}

function termIdsOfSubject(lists: TermLists, key: string): string[] {
  return allTerms(lists)
    .filter((t) => subjectKey(t) === key)
    .map((t) => t.id);
}

function termUrl(id: string): string {
  return `/zkousky?termin=${encodeURIComponent(id)}`;
}

export function createWatch(
  target: { termId: string } | { code: string; subject: string },
  lists: TermLists
): StoredWatch | null {
  const id = crypto.randomBytes(8).toString('hex');
  if ('termId' in target) {
    const term = allTerms(lists).find((t) => t.id === target.termId);
    if (!term || term.section === 'registered') return null;
    return {
      id,
      termId: term.id,
      code: term.code,
      subject: term.subject,
      dateRaw: term.dateRaw,
      startIso: term.startIso,
      open: isOpen(term),
      full: isFull(term),
      knownTermIds: termIdsOfSubject(lists, subjectKey(term)),
    };
  }
  return {
    id,
    termId: null,
    code: target.code,
    subject: target.subject,
    dateRaw: '',
    startIso: null,
    open: false,
    full: false,
    knownTermIds: termIdsOfSubject(lists, subjectKey(target)),
  };
}

export function toPublicWatch(w: StoredWatch): ExamWatch {
  return { id: w.id, termId: w.termId, code: w.code, subject: w.subject, dateRaw: w.dateRaw };
}

/** Compares watched terms with the current IS list. Pure: returns the next state and what to send. */
export function evaluateWatches(
  watches: StoredWatch[],
  lists: TermLists,
  now: number
): { watches: StoredWatch[]; messages: AlertMessage[] } {
  const messages: AlertMessage[] = [];
  const next: StoredWatch[] = [];
  const announced = new Set<string>();
  const byId = new Map(allTerms(lists).map((t) => [t.id, t]));

  for (const w of watches) {
    const term = w.termId ? byId.get(w.termId) : undefined;
    const start = pragueIsoToMs(term?.startIso ?? w.startIso);
    if (w.termId && (term?.section === 'registered' || (start !== null && start < now))) continue;

    const updated: StoredWatch = { ...w };

    if (term) {
      const open = isOpen(term);
      const full = isFull(term);
      const count = term.capacityRaw ? ` Obsazeno ${term.capacityRaw}.` : '';
      if (open && !w.open) {
        messages.push({
          title: w.full ? 'Uvolnilo se místo na zkoušce' : 'Na termín se už dá přihlásit',
          body: `${term.subject}, ${term.dateRaw}.${count} Klepni a přihlas se.`,
          url: termUrl(term.id),
          tag: `term-${term.id}`,
          expiresAt: now + HOUR,
          urgent: true,
        });
      } else if (!open && w.full && !full) {
        messages.push({
          title: 'Na termínu se uvolnilo místo',
          body: `${term.subject}, ${term.dateRaw}.${count} IS tě na něj teď ale nepustí, mrkni na důvod.`,
          url: termUrl(term.id),
          tag: `term-${term.id}`,
          expiresAt: now + HOUR,
          urgent: true,
        });
      }
      Object.assign(updated, {
        open,
        full,
        dateRaw: term.dateRaw,
        startIso: term.startIso,
      });
    }

    const key = subjectKey(w);
    const known = new Set(w.knownTermIds);
    for (const id of termIdsOfSubject(lists, key)) {
      if (known.has(id)) continue;
      known.add(id);
      const fresh = byId.get(id)!;
      if (announced.has(id) || fresh.section === 'registered') continue;
      announced.add(id);
      messages.push({
        title: 'Nový termín zkoušky',
        body: `${fresh.subject}, ${fresh.dateRaw}${fresh.room ? `, ${fresh.room}` : ''}.`,
        url: termUrl(id),
        tag: `term-${id}`,
        expiresAt: now + 12 * HOUR,
        urgent: true,
      });
    }
    updated.knownTermIds = [...known];
    next.push(updated);
  }

  return { watches: next, messages };
}

export interface Reminder extends AlertMessage {
  key: string;
}

/** Everything that closes or happens within the next 24 hours. */
export function collectReminders(
  data: { exams: TermLists | null; submissions: SubmissionItem[] },
  now: number
): Reminder[] {
  const out: Reminder[] = [];
  const add = (key: string, at: number | null, msg: Omit<AlertMessage, 'expiresAt' | 'tag'>) => {
    if (at === null || at <= now || at > now + DAY) return;
    const fullKey = `${key}:${at}`;
    if (out.some((r) => r.key === fullKey)) return;
    out.push({ ...msg, key: fullKey, tag: key, expiresAt: at });
  };

  for (const s of data.submissions) {
    add(`sub-${s.id}`, pragueIsoToMs(s.deadlineIso), {
      title: 'Blíží se odevzdání',
      body: `${s.title} (${s.subject}), do ${s.deadline}.`,
      url: '/odevzdavarny',
    });
  }

  if (data.exams) {
    const taken = new Set(data.exams.registered.map((t) => `${subjectKey(t)}|${t.kind}`));
    for (const t of data.exams.registered) {
      if (t.completed) continue;
      add(`exam-${t.id}`, pragueIsoToMs(t.startIso), {
        title: 'Čeká tě zkouška',
        body: `${t.subject}, ${t.dateRaw}${t.room ? `, ${t.room}` : ''}.`,
        url: termUrl(t.id),
      });
      add(`unreg-${t.id}`, pragueIsoToMs(parseCzechDateTime(t.unregTo)), {
        title: 'Končí odhlašování ze zkoušky',
        body: `${t.subject} (${t.dateRaw}). Odhlásit se jde do ${t.unregTo}.`,
        url: termUrl(t.id),
      });
    }
    for (const t of data.exams.available) {
      if (!isOpen(t) || taken.has(`${subjectKey(t)}|${t.kind}`)) continue;
      // Terms of one subject usually close together, one reminder is enough
      add(`reg-${subjectKey(t)}-${t.kind}`, pragueIsoToMs(parseCzechDateTime(t.regTo)), {
        title: 'Končí přihlašování na zkoušku',
        body: `${t.subject} (${t.dateRaw}). Přihlásit se jde do ${t.regTo}.`,
        url: termUrl(t.id),
      });
    }
  }
  return out;
}

function digest(value: unknown): string {
  return crypto.createHash('sha256').update(JSON.stringify(value)).digest('base64url').slice(0, 22);
}

/** `known` maps subject id to a digest of its last seen result; undefined entry = baseline only. */
export function diffGrades(
  known: Record<string, string>,
  subjects: SubjectRow[],
  now: number
): { known: Record<string, string>; messages: AlertMessage[] } {
  const next = { ...known };
  const messages: AlertMessage[] = [];
  for (const s of subjects) {
    const sig = digest([s.result, s.grade, s.resultDate]);
    const before = known[s.id];
    next[s.id] = sig;
    const shown = s.grade || s.result;
    if (before === undefined || before === sig || !shown) continue;
    messages.push({
      title: 'Nové hodnocení v ISu',
      body: `${s.name}: ${shown}`,
      url: `/studium?predmet=${encodeURIComponent(s.id)}`,
      tag: `grade-${s.id}`,
      expiresAt: now + DAY,
    });
  }
  return { known: next, messages };
}

export function diffPoints(
  known: Record<string, string>,
  subject: { id: string; name: string },
  sheets: ContinuousSheet[],
  now: number
): { known: Record<string, string>; messages: AlertMessage[] } {
  const rows = sheets.map((s) => [s.section, s.title, s.headers, s.rows]);
  const before = known[subject.id];
  // An empty page after real data is a hiccup in IS, not deleted points
  if (sheets.length === 0 && before !== undefined) return { known, messages: [] };
  const sig = digest(rows);
  const changed = before !== undefined && before !== sig;
  return {
    known: { ...known, [subject.id]: sig },
    messages: changed
      ? [
          {
            title: 'Změna průběžného hodnocení',
            body: `${subject.name}: vyučující upravil body.`,
            url: `/studium?predmet=${encodeURIComponent(subject.id)}`,
            tag: `points-${subject.id}`,
            expiresAt: now + DAY,
          },
        ]
      : [],
  };
}
