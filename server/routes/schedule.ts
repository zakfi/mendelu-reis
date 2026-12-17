import { Router } from 'express';
import type { ScheduleEvent, SchedulePayload } from '../../shared/types.js';
import { getDemoExams, getDemoSchedule } from '../demoData.js';
import { fetchIsHtml, SessionExpiredError } from '../isClient.js';
import { parseExamListTab1 } from '../parsers/exams.js';
import {
  generateScheduleIcs,
  parseScheduleList,
  parseTeachingWeeks,
} from '../parsers/schedule.js';
import { ensureSessionUser, getCached, getSession, setCached } from '../sessions.js';

export const scheduleRouter = Router();

const SCHEDULE_TTL = 1000 * 60 * 10; // 10 min

function formatIsDateParam(d: Date): string {
  return `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`;
}

async function loadScheduleForSession(
  req: Parameters<typeof getSession>[0],
  forceRefresh = false
): Promise<SchedulePayload> {
  const session = getSession(req);
  if (!session || (!session.demo && !session.uisAuth)) {
    throw new SessionExpiredError();
  }

  if (session.demo) {
    const base = getDemoSchedule();
    const exams = getDemoExams(session);
    const examEvents: ScheduleEvent[] = exams.registered
      .filter((t) => Boolean(t.startIso))
      .map((t) => {
        const [date, time] = t.startIso!.split('T');
        const [hh, mm] = time.split(':').map(Number);
        const endDate = new Date(2026, 0, 1, hh, mm + 90);
        const endTime = `${String(endDate.getHours()).padStart(2, '0')}:${String(endDate.getMinutes()).padStart(2, '0')}`;
        const [y, m, d] = date.split('-').map(Number);
        const jsDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
        return {
          id: `exam_${t.id}`,
          date,
          dayOfWeek: jsDay === 0 ? 7 : jsDay,
          startTime: time,
          endTime,
          subjectId: t.subjectId,
          subjectCode: t.code,
          subjectName: t.subject,
          faculty: '',
          actionLabel: t.kind || 'Zkouška',
          type: 'exam',
          room: t.room,
          roomId: t.roomId,
          teacher: t.teacher,
          teacherId: t.teacherId,
          restriction: t.capacityRaw ? `Přihlášeno ${t.capacityRaw}` : '',
          capacity: t.capacityRaw,
          notes: [`Termín zkoušky (${t.termTypeLabel})`],
          examTermId: t.id,
        };
      });
    return {
      ...base,
      events: [...base.events, ...examEvents].sort((a, b) =>
        a.date !== b.date ? a.date.localeCompare(b.date) : a.startTime.localeCompare(b.startTime)
      ),
    };
  }

  const user = await ensureSessionUser(session);
  const cacheKey = `schedule:${session.activeStudiumId}:${session.activeObdobiId}`;
  if (!forceRefresh) {
    const cached = getCached<SchedulePayload>(session, cacheKey);
    if (cached) return cached;
  }

  const personId = user.personId;
  const studiumId = session.activeStudiumId ?? '';
  const obdobiId = session.activeObdobiId ?? '';

  // Window: 30 days back through 120 days forward covers whole semester + exam period
  const now = new Date();
  const from = new Date(now);
  from.setDate(now.getDate() - 30);
  const to = new Date(now);
  to.setDate(now.getDate() + 120);

  const scheduleUrl = `/auth/katalog/rozvrhy_view.pl?rozvrh_student=${encodeURIComponent(personId)};zobraz=1;format=list;typ_vypisu=konani;konani_od=${formatIsDateParam(from)};konani_do=${formatIsDateParam(to)}`;
  const weeksUrl = `/auth/ca/prehled_tydnu.pl?${studiumId ? `studium=${encodeURIComponent(studiumId)};` : ''}${obdobiId ? `obdobi=${encodeURIComponent(obdobiId)};` : ''}`;
  const examsUrl = `/auth/student/terminy_seznam.pl?${studiumId ? `studium=${encodeURIComponent(studiumId)};` : ''}${obdobiId ? `obdobi=${encodeURIComponent(obdobiId)};` : ''}zalozka=1`;

  const [schedHtml, weeksHtml, examsHtml] = await Promise.all([
    fetchIsHtml(scheduleUrl, session.uisAuth),
    fetchIsHtml(weeksUrl, session.uisAuth).catch(() => ''),
    fetchIsHtml(examsUrl, session.uisAuth).catch(() => ''),
  ]);

  const parsedSched = parseScheduleList(schedHtml);
  const parsedWeeks = weeksHtml ? parseTeachingWeeks(weeksHtml) : { periodLabel: '', weeks: [] };

  const events = [...parsedSched.events];

  // Merge registered exams directly into the calendar
  if (examsHtml) {
    const { registered } = parseExamListTab1(examsHtml, studiumId, obdobiId);
    for (const term of registered) {
      if (!term.startIso) continue;
      const [date, time] = term.startIso.split('T');
      const [hh, mm] = time.split(':').map(Number);
      const endDt = new Date(2026, 0, 1, hh, mm + 90);
      const endTime = `${String(endDt.getHours()).padStart(2, '0')}:${String(endDt.getMinutes()).padStart(2, '0')}`;
      const [y, m, d] = date.split('-').map(Number);
      const jsDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      events.push({
        id: `exam_${term.id}`,
        date,
        dayOfWeek: jsDay === 0 ? 7 : jsDay,
        startTime: time,
        endTime,
        subjectId: term.subjectId,
        subjectCode: term.code,
        subjectName: term.subject,
        faculty: '',
        actionLabel: term.kind || 'Zkouška',
        type: 'exam',
        room: term.room,
        roomId: term.roomId,
        teacher: term.teacher,
        teacherId: term.teacherId,
        restriction: term.capacityRaw ? `Přihlášeno ${term.capacityRaw}` : '',
        capacity: term.capacityRaw,
        notes: [`Přihlášený termín (${term.termTypeLabel})`],
        examTermId: term.id,
      });
    }
  }

  events.sort((a, b) =>
    a.date !== b.date ? a.date.localeCompare(b.date) : a.startTime.localeCompare(b.startTime)
  );

  const payload: SchedulePayload = {
    fetchedAt: new Date().toISOString(),
    validRange: parsedSched.validRange,
    lastModified: parsedSched.lastModified,
    periodLabel: parsedWeeks.periodLabel || user.activeStudy.periodLabel,
    events,
    weeks: parsedWeeks.weeks,
  };

  setCached(session, cacheKey, payload, SCHEDULE_TTL);
  return payload;
}

scheduleRouter.get('/', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const data = await loadScheduleForSession(req, force);
    res.json(data);
  } catch (err) {
    if (err instanceof SessionExpiredError) {
      res.status(401).json({ message: err.message });
      return;
    }
    res.status(502).json({ message: (err as Error).message });
  }
});

scheduleRouter.get('/ics', async (req, res) => {
  try {
    const data = await loadScheduleForSession(req, false);
    const ics = generateScheduleIcs(data.events, `Rozvrh MENDELU (${data.periodLabel || 'Aktuální'})`);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="rozvrh-mendelu.ics"');
    res.send(ics);
  } catch (err) {
    if (err instanceof SessionExpiredError) {
      res.status(401).json({ message: err.message });
      return;
    }
    res.status(502).json({ message: (err as Error).message });
  }
});
