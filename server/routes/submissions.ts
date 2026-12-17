import { Router } from 'express';
import type { SubmissionsPayload } from '../../shared/types.js';
import { getDemoSubmissions } from '../demoData.js';
import { fetchIsHtml, SessionExpiredError } from '../isClient.js';
import { parseSubmissions } from '../parsers/submissions.js';
import {
  ensureSessionUser,
  getCached,
  getSession,
  setCached,
  singleflight,
  type ProxySession,
} from '../sessions.js';

export const submissionsRouter = Router();

export async function fetchSubmissionsForSession(
  session: ProxySession,
  forceRefresh = false
): Promise<SubmissionsPayload> {
  await ensureSessionUser(session);
  const studiumId = session.activeStudiumId ?? '';
  const obdobiId = session.activeObdobiId ?? '';
  const cacheKey = `submissions:${studiumId}:${obdobiId}`;

  if (!forceRefresh) {
    const cached = getCached<SubmissionsPayload>(session, cacheKey);
    if (cached) return cached;
  }

  return singleflight(session, cacheKey, async () => {
    const parts: string[] = [];
    if (studiumId) parts.push(`studium=${encodeURIComponent(studiumId)}`);
    if (obdobiId) parts.push(`obdobi=${encodeURIComponent(obdobiId)}`);
    const html = await fetchIsHtml(
      `/auth/student/odevzdavarny.pl${parts.length ? `?${parts.join(';')}` : ''}`,
      session.uisAuth
    );
    const parsed = parseSubmissions(html);
    const payload: SubmissionsPayload = {
      fetchedAt: new Date().toISOString(),
      ...parsed,
    };
    setCached(session, cacheKey, payload, 1000 * 60 * 5);
    return payload;
  });
}

submissionsRouter.get('/', async (req, res) => {
  const session = getSession(req);
  if (!session || (!session.demo && !session.uisAuth)) {
    res.status(401).json({ message: 'Nepřihlášen' });
    return;
  }

  if (session.demo) {
    res.json(getDemoSubmissions());
    return;
  }

  try {
    const payload = await fetchSubmissionsForSession(session, req.query.refresh === '1');
    res.json(payload);
  } catch (err) {
    if (err instanceof SessionExpiredError) {
      res.status(401).json({ message: err.message });
      return;
    }
    res.status(502).json({ message: (err as Error).message });
  }
});
