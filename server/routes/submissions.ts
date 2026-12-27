import { Router } from 'express';
import type { SubmissionDetailPayload, SubmissionsPayload } from '../../shared/types.js';
import { getDemoSubmissionDetail, getDemoSubmissions } from '../demoData.js';
import { IS_ORIGIN, fetchIsHtml, SessionExpiredError } from '../isClient.js';
import { parseSubmissionDetail, parseSubmissions } from '../parsers/submissions.js';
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

submissionsRouter.get('/:id/detail', async (req, res) => {
  const session = getSession(req);
  if (!session || (!session.demo && !session.uisAuth)) {
    res.status(401).json({ message: 'Nepřihlášen' });
    return;
  }
  const id = req.params.id;
  if (session.demo) {
    res.json(getDemoSubmissionDetail(id));
    return;
  }

  try {
    const user = await ensureSessionUser(session);
    const studiumId = session.activeStudiumId ?? '';
    const obdobiId = session.activeObdobiId ?? '';
    const cacheKey = `submission-detail:${id}:${studiumId}:${obdobiId}`;
    if (req.query.refresh !== '1') {
      const cached = getCached<SubmissionDetailPayload>(session, cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }
    }

    const baseParts = [
      studiumId ? `studium=${encodeURIComponent(studiumId)}` : '',
      obdobiId ? `obdobi=${encodeURIComponent(obdobiId)}` : '',
      `odevzdavarna=${encodeURIComponent(id)}`,
    ].filter(Boolean);

    const filesUrl = `/auth/student/odevzdavarny_odevzdani.pl?${baseParts.join(';')}`;
    const feedbackUrl = `/auth/student/odevzdavarny.pl?${[
      ...baseParts,
      user.personId ? `podrobnosti=${encodeURIComponent(user.personId)}` : 'podrobnosti=1',
    ].join(';')}`;

    const [filesHtml, feedbackHtml] = await Promise.all([
      fetchIsHtml(filesUrl, session.uisAuth).catch(() => ''),
      fetchIsHtml(feedbackUrl, session.uisAuth).catch(() => ''),
    ]);

    const detail = parseSubmissionDetail(
      id,
      filesHtml,
      feedbackHtml,
      `${IS_ORIGIN}${filesUrl};lang=cz`
    );
    setCached(session, cacheKey, detail, 1000 * 60 * 5);
    res.json(detail);
  } catch (err) {
    if (err instanceof SessionExpiredError) {
      res.status(401).json({ message: err.message });
      return;
    }
    res.status(502).json({ message: (err as Error).message });
  }
});
