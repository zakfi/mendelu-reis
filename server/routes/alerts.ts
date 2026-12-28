import { Router, type Request, type Response } from 'express';
import type { AlertsStatus, ExamWatch } from '../../shared/types.js';
import { createWatch, toPublicWatch, type TermLists } from '../alerts/logic.js';
import { parseSubscription, sendPush, vapidKeys } from '../alerts/push.js';
import {
  alertRecords,
  alertsReliable,
  removeEndpoint,
  saveAlerts,
  upsertRecord,
  type AlertRecord,
} from '../alerts/store.js';
import { getDemoExams } from '../demoData.js';
import { SessionExpiredError } from '../isClient.js';
import { ensureSessionUser, getSession, type ProxySession } from '../sessions.js';
import { fetchExamTab1Shared } from './exams.js';

export const alertsRouter = Router();

const MAX_WATCHES = 20;
const MAX_DEVICES = 5;

function statusOf(session: ProxySession, record: AlertRecord | undefined): AlertsStatus {
  return {
    enabled: Boolean(record),
    demo: session.demo,
    vapidPublicKey: vapidKeys().publicKey,
    reliable: alertsReliable,
    expired: record?.expired ?? false,
    lastCheckedAt: record?.lastCheckedAt ? new Date(record.lastCheckedAt).toISOString() : null,
    prefs: record?.prefs ?? { deadlines: true, grades: true },
    watches: session.demo
      ? (session.demoState?.watches ?? [])
      : (record?.watches.map(toPublicWatch) ?? []),
  };
}

function route(
  handler: (ctx: { req: Request; res: Response; session: ProxySession; personId: string }) => unknown
) {
  return async (req: Request, res: Response) => {
    const session = getSession(req);
    if (!session || (!session.demo && !session.uisAuth)) {
      res.status(401).json({ message: 'Nepřihlášen' });
      return;
    }
    try {
      const personId = session.demo ? 'demo' : (await ensureSessionUser(session)).personId;
      if (!personId) {
        res.status(502).json({ message: 'IS nevrátil tvoje ID, zkus to prosím znovu.' });
        return;
      }
      await handler({ req, res, session, personId });
    } catch (err) {
      const expired = err instanceof SessionExpiredError;
      res.status(expired ? 401 : 502).json({ message: (err as Error).message });
    }
  };
}

function parseTarget(raw: unknown): { termId: string } | { code: string; subject: string } | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  if (typeof r.termId === 'string' && /^\d{1,12}$/.test(r.termId)) return { termId: r.termId };
  const code = typeof r.code === 'string' ? r.code.slice(0, 40) : '';
  const subject = typeof r.subject === 'string' ? r.subject.slice(0, 200) : '';
  return code || subject ? { code, subject } : null;
}

function sameWatch(w: ExamWatch, target: NonNullable<ReturnType<typeof parseTarget>>): boolean {
  if ('termId' in target) return w.termId === target.termId;
  return w.termId === null && w.code === target.code && w.subject === target.subject;
}

function addWatch(record: AlertRecord, raw: unknown, lists: TermLists): string | null {
  const target = parseTarget(raw);
  if (!target) return 'Chybí termín nebo předmět.';
  if (record.watches.some((w) => sameWatch(w, target))) return null;
  if (record.watches.length >= MAX_WATCHES) return `Najednou jde hlídat nejvýš ${MAX_WATCHES} termínů.`;
  const watch = createWatch(target, lists);
  if (!watch) return 'Termín už v ISu není, nebo na něm jsi přihlášený.';
  record.watches.push(watch);
  return null;
}

alertsRouter.get(
  '/',
  route(({ res, session, personId }) => {
    res.json(statusOf(session, alertRecords().get(personId)));
  })
);

alertsRouter.post(
  '/subscribe',
  route(async ({ req, res, session, personId }) => {
    if (session.demo) {
      res.status(400).json({ message: 'V ukázce upozornění nechodí. Přihlas se svým účtem.' });
      return;
    }
    const sub = parseSubscription(req.body?.subscription);
    if (!sub) {
      res.status(400).json({ message: 'Tenhle prohlížeč poslal neplatné údaje pro notifikace.' });
      return;
    }
    // Sent when the server lost its data and the browser still remembers what it watched
    const restore = Array.isArray(req.body?.watches) ? req.body.watches.slice(0, MAX_WATCHES) : [];
    const lists = restore.length > 0 ? await fetchExamTab1Shared(session) : null;

    // One device belongs to one student, even when two people share it
    const previous = alertRecords().get(personId);
    for (const r of [...alertRecords().values()]) {
      if (r !== previous && r.subs.some((s) => s.endpoint === sub.endpoint)) removeEndpoint(sub.endpoint);
    }
    const record = upsertRecord(session, personId);
    record.subs = [...record.subs.filter((s) => s.endpoint !== sub.endpoint), sub].slice(-MAX_DEVICES);
    setPrefs(record, req.body?.prefs);
    if (lists) for (const w of restore) addWatch(record, w, lists);
    saveAlerts();
    res.json(statusOf(session, record));
  })
);

function setPrefs(record: AlertRecord, raw: unknown): void {
  const p = (raw ?? {}) as Record<string, unknown>;
  if (typeof p.deadlines === 'boolean') record.prefs.deadlines = p.deadlines;
  if (typeof p.grades === 'boolean') {
    // Turning it back on starts from a clean slate instead of replaying old changes
    if (p.grades && !record.prefs.grades) {
      record.grades = {};
      record.points = {};
    }
    record.prefs.grades = p.grades;
  }
}

alertsRouter.post(
  '/unsubscribe',
  route(({ req, res, session, personId }) => {
    const endpoint = String(req.body?.endpoint ?? '');
    const record = alertRecords().get(personId);
    if (record?.subs.some((s) => s.endpoint === endpoint)) {
      removeEndpoint(endpoint);
      saveAlerts();
    }
    res.json(statusOf(session, alertRecords().get(personId)));
  })
);

alertsRouter.post(
  '/prefs',
  route(({ req, res, session, personId }) => {
    const record = alertRecords().get(personId);
    if (!record) {
      res.status(409).json({ message: 'Nejdřív zapni upozornění.' });
      return;
    }
    setPrefs(record, req.body);
    saveAlerts();
    res.json(statusOf(session, record));
  })
);

alertsRouter.post(
  '/watch',
  route(async ({ req, res, session, personId }) => {
    if (session.demo) {
      const target = parseTarget(req.body);
      const exams = getDemoExams(session);
      const watches = (session.demoState!.watches ??= []);
      const watch = target && createWatch(target, exams);
      if (watch && !watches.some((w) => sameWatch(w, target))) watches.push(toPublicWatch(watch));
      res.json(statusOf(session, undefined));
      return;
    }
    const lists = await fetchExamTab1Shared(session);
    const record = alertRecords().get(personId);
    if (!record) {
      res.status(409).json({ message: 'Nejdřív zapni upozornění.' });
      return;
    }
    const problem = addWatch(record, req.body, lists);
    if (problem) {
      res.status(400).json({ message: problem });
      return;
    }
    saveAlerts();
    res.json(statusOf(session, record));
  })
);

alertsRouter.delete(
  '/watch/:id',
  route(({ req, res, session, personId }) => {
    const record = alertRecords().get(personId);
    if (session.demo && session.demoState?.watches) {
      session.demoState.watches = session.demoState.watches.filter((w) => w.id !== req.params.id);
    } else if (record) {
      record.watches = record.watches.filter((w) => w.id !== req.params.id);
      saveAlerts();
    }
    res.json(statusOf(session, record));
  })
);

alertsRouter.post(
  '/test',
  route(async ({ req, res, personId }) => {
    const sub = alertRecords()
      .get(personId)
      ?.subs.find((s) => s.endpoint === req.body?.endpoint);
    const result =
      sub &&
      (await sendPush(sub, {
        title: 'Upozornění fungují',
        body: 'Takhle ti dám vědět, až se něco změní.',
        url: '/',
        tag: 'test',
        expiresAt: Date.now() + 1000 * 60 * 5,
      }));
    if (result === 'ok') res.json({ ok: true });
    else res.status(502).json({ message: 'Zkušební upozornění se nepodařilo poslat.' });
  })
);
