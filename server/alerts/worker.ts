import { SessionExpiredError } from '../isClient.js';
import { fetchExamTab1Shared } from '../routes/exams.js';
import { fetchContinuousForSession, fetchSubjectsForSession } from '../routes/subjects.js';
import { fetchSubmissionsForSession } from '../routes/submissions.js';
import { createDetachedSession, type ProxySession } from '../sessions.js';
import { collectReminders, diffGrades, diffPoints, evaluateWatches } from './logic.js';
import { pragueHour } from './pragueTime.js';
import { sendPush } from './push.js';
import { alertRecords, removeEndpoint, saveAlerts, type AlertRecord } from './store.js';

const MINUTE = 1000 * 60;
const DAY = MINUTE * 60 * 24;
const TICK = MINUTE;
const EXAMS_EVERY = 5 * MINUTE;
const DEADLINES_EVERY = 30 * MINUTE;
const GRADES_EVERY = 60 * MINUTE;
const FORGET_AFTER = 60 * DAY;
const PARALLEL = 3;

const sessions = new Map<string, { uisAuth: string; session: ProxySession }>();

function sessionFor(r: AlertRecord): ProxySession {
  const cached = sessions.get(r.id);
  if (
    cached?.uisAuth === r.login.uisAuth &&
    cached.session.activeStudiumId === r.login.studiumId &&
    cached.session.activeObdobiId === r.login.obdobiId
  ) {
    return cached.session;
  }
  const session = createDetachedSession({
    uisAuth: r.login.uisAuth,
    loginHint: r.login.loginHint,
    activeStudiumId: r.login.studiumId,
    activeObdobiId: r.login.obdobiId,
  });
  sessions.set(r.id, { uisAuth: r.login.uisAuth, session });
  return session;
}

async function flushOutbox(r: AlertRecord): Promise<void> {
  const queue = r.outbox;
  r.outbox = [];
  for (const msg of queue) {
    if (msg.expiresAt <= Date.now()) continue;
    const results = await Promise.all(
      r.subs.map(async (sub) => ({ sub, result: await sendPush(sub, msg) }))
    );
    for (const { sub, result } of results) if (result === 'gone') removeEndpoint(sub.endpoint);
    const delivered = results.some((x) => x.result === 'ok');
    if (!delivered && results.some((x) => x.result === 'retry')) r.outbox.push(msg);
  }
}

async function check(r: AlertRecord): Promise<void> {
  const now = Date.now();
  const session = sessionFor(r);
  const hour = pragueHour(now);
  const daytime = hour >= 7 && hour < 22;

  const wantsDeadlines = r.prefs.deadlines && daytime && now >= r.nextDeadlines;
  const wantsExams = r.watches.length > 0 && now >= r.nextExams;
  const wantsGrades = r.prefs.grades && daytime && now >= r.nextGrades;
  if (!wantsDeadlines && !wantsExams && !wantsGrades) return;

  // Schedule the next round first, so an IS outage does not turn into a retry storm
  if (wantsExams) r.nextExams = now + EXAMS_EVERY;
  if (wantsDeadlines) r.nextDeadlines = now + DEADLINES_EVERY;
  if (wantsGrades) r.nextGrades = now + GRADES_EVERY;

  if (wantsExams || wantsDeadlines) {
    const exams = await fetchExamTab1Shared(session, true);
    // Read r.watches only after the await: the student may have edited them meanwhile
    const result = evaluateWatches(r.watches, exams, now);
    r.watches = result.watches;
    r.outbox.push(...result.messages);

    if (wantsDeadlines) {
      const submissions = await fetchSubmissionsForSession(session, true);
      for (const reminder of collectReminders({ exams, submissions: submissions.open }, now)) {
        const { key, ...msg } = reminder;
        if (r.sent[key]) continue;
        r.sent[key] = now;
        r.outbox.push(msg);
      }
      for (const [key, at] of Object.entries(r.sent)) if (now - at > 3 * DAY) delete r.sent[key];
    }
  }

  if (wantsGrades) {
    const { subjects } = await fetchSubjectsForSession(session, undefined, true);
    const scope = `${session.activeStudiumId}:${session.activeObdobiId}`;
    const grades = diffGrades(r.grades[scope] ?? {}, subjects, now);
    r.grades = { [scope]: grades.known };
    r.outbox.push(...grades.messages);

    let known = r.points[scope] ?? {};
    for (const s of subjects.filter((x) => x.hasContinuous)) {
      const points = diffPoints(known, s, await fetchContinuousForSession(session, s.id), now);
      known = points.known;
      r.points = { [scope]: known };
      r.outbox.push(...points.messages);
    }
  }

  r.strikes = 0;
  r.lastCheckedAt = Date.now();
}

async function handleRecord(r: AlertRecord): Promise<void> {
  if (!r.expired) {
    try {
      await check(r);
    } catch (err) {
      if (err instanceof SessionExpiredError) {
        // A single 403 can be one page misbehaving, so ask twice before giving up
        r.strikes += 1;
        if (r.strikes < 2) {
          r.nextExams = r.nextDeadlines = r.nextGrades = 0;
        } else {
          r.expired = true;
          sessions.delete(r.id);
          r.outbox.push({
            title: 'Hlídání se zastavilo',
            body: 'IS tě odhlásil. Otevři appku a přihlas se znovu, ať můžu hlídat dál.',
            url: '/',
            tag: 'expired',
            expiresAt: Date.now() + DAY,
          });
        }
      } else {
        console.error('Kontrola upozornění selhala:', (err as Error).message);
      }
    }
  }
  if (r.outbox.length > 0) await flushOutbox(r);
}

let running = false;

export async function runAlertsTick(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const now = Date.now();
    for (const [personId, r] of alertRecords()) {
      if (now - r.lastSeenAt > FORGET_AFTER) alertRecords().delete(personId);
    }
    const queue = [...alertRecords().values()];
    if (queue.length === 0) return;
    await Promise.all(
      Array.from({ length: PARALLEL }, async () => {
        for (let r = queue.shift(); r; r = queue.shift()) await handleRecord(r);
      })
    );
    saveAlerts();
  } finally {
    running = false;
  }
}

export function startAlertsWorker(): void {
  setInterval(() => {
    runAlertsTick().catch((err) => console.error('Hlídač spadl:', (err as Error).message));
  }, TICK);
}
