import { Router } from 'express';
import type { ExamRegistrationResult, ExamsPayload } from '../../shared/types.js';
import { getDemoExamDetail, getDemoExams } from '../demoData.js';
import {
  executeExamMutationUrl,
  fetchIsHtml,
  isLoginHtml,
  SessionExpiredError,
} from '../isClient.js';
import {
  checkStaleBeforeMutation,
  extractIsMessageBox,
  parseExamBlockReasons,
  parseExamDetail,
  parseExamHistoryTab2,
  parseExamListTab1,
  parseSubjectsWithoutTermsTab3,
  validateOneClickUrl,
} from '../parsers/exams.js';
import {
  ensureSessionUser,
  getCached,
  getSession,
  invalidateCache,
  setCached,
  type ProxySession,
} from '../sessions.js';

export const examsRouter = Router();

const EXAMS_TTL = 1000 * 60 * 3; // 3 min

function buildTermListUrl(session: ProxySession, tab: 1 | 2 | 3): string {
  const parts: string[] = [];
  if (session.activeStudiumId) parts.push(`studium=${encodeURIComponent(session.activeStudiumId)}`);
  if (session.activeObdobiId) parts.push(`obdobi=${encodeURIComponent(session.activeObdobiId)}`);
  parts.push(`zalozka=${tab}`);
  return `/auth/student/terminy_seznam.pl?${parts.join(';')}`;
}

async function fetchFullExams(session: ProxySession, forceRefresh = false): Promise<ExamsPayload> {
  if (session.demo) {
    return getDemoExams(session);
  }

  await ensureSessionUser(session);
  const cacheKey = `exams:${session.activeStudiumId}:${session.activeObdobiId}`;
  if (!forceRefresh) {
    const cached = getCached<ExamsPayload>(session, cacheKey);
    if (cached) return cached;
  }

  const studiumId = session.activeStudiumId ?? '';
  const obdobiId = session.activeObdobiId ?? '';

  const [html1, html2, html3] = await Promise.all([
    fetchIsHtml(buildTermListUrl(session, 1), session.uisAuth, { timeoutMs: 25000 }),
    fetchIsHtml(buildTermListUrl(session, 2), session.uisAuth, { timeoutMs: 20000 }).catch(() => ''),
    fetchIsHtml(buildTermListUrl(session, 3), session.uisAuth, { timeoutMs: 20000 }).catch(() => ''),
  ]);

  const tab1 = parseExamListTab1(html1, studiumId, obdobiId);
  const history = html2 ? parseExamHistoryTab2(html2) : [];
  const withoutTerms = html3 ? parseSubjectsWithoutTermsTab3(html3) : [];

  const payload: ExamsPayload = {
    fetchedAt: new Date().toISOString(),
    studiumId,
    obdobiId,
    registered: tab1.registered,
    available: tab1.available,
    blocked: tab1.blocked,
    history,
    withoutTerms,
  };

  setCached(session, cacheKey, payload, EXAMS_TTL);
  return payload;
}

examsRouter.get('/', async (req, res) => {
  const session = getSession(req);
  if (!session || (!session.demo && !session.uisAuth)) {
    res.status(401).json({ message: 'Nepřihlášen' });
    return;
  }
  try {
    const data = await fetchFullExams(session, req.query.refresh === '1');
    res.json(data);
  } catch (err) {
    if (err instanceof SessionExpiredError) {
      res.status(401).json({ message: err.message });
      return;
    }
    res.status(502).json({ message: (err as Error).message });
  }
});

examsRouter.get('/:id/detail', async (req, res) => {
  const session = getSession(req);
  if (!session || (!session.demo && !session.uisAuth)) {
    res.status(401).json({ message: 'Nepřihlášen' });
    return;
  }
  const termId = req.params.id;
  if (session.demo) {
    res.json(getDemoExamDetail(termId));
    return;
  }
  const cacheKey = `exam-detail:${termId}`;
  const cached = getCached(session, cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }
  try {
    const html = await fetchIsHtml(
      `/auth/student/terminy_info.pl?termin=${encodeURIComponent(termId)}`,
      session.uisAuth
    );
    const detail = parseExamDetail(html, termId);
    setCached(session, cacheKey, detail, 1000 * 60 * 15);
    res.json(detail);
  } catch (err) {
    if (err instanceof SessionExpiredError) {
      res.status(401).json({ message: err.message });
      return;
    }
    res.status(502).json({ message: (err as Error).message });
  }
});

examsRouter.get('/:id/reason', async (req, res) => {
  const session = getSession(req);
  if (!session || (!session.demo && !session.uisAuth)) {
    res.status(401).json({ message: 'Nepřihlášen' });
    return;
  }
  const termId = req.params.id;
  if (session.demo) {
    res.json({
      reasons:
        termId === '9005'
          ? ['Kapacita termínu je již plně obsazena (50/50).']
          : ['Přihlašování na tento termín ještě nebylo zahájeno.'],
    });
    return;
  }
  try {
    const parts = [`termin=${encodeURIComponent(termId)}`, 'zobraz_duvod=1'];
    if (session.activeStudiumId) parts.push(`studium=${encodeURIComponent(session.activeStudiumId)}`);
    if (session.activeObdobiId) parts.push(`obdobi=${encodeURIComponent(session.activeObdobiId)}`);
    const html = await fetchIsHtml(`/auth/student/terminy_seznam.pl?${parts.join(';')}`, session.uisAuth);
    res.json({ reasons: parseExamBlockReasons(html) });
  } catch (err) {
    if (err instanceof SessionExpiredError) {
      res.status(401).json({ message: err.message });
      return;
    }
    res.status(502).json({ message: (err as Error).message });
  }
});

/**
 * Shared safe handler for REAL exam registration and unregistration.
 * Protocol:
 *   1. Serialize mutations (one in flight per session)
 *   2. Validate requested one-click URL strictly
 *   3. Re-read live term list from IS and verify term is still in expected state with same link & no conflict
 *   4. Execute single GET to the exact validated one-click link (NEVER retried)
 *   5. Re-read live term list from IS to verify actual server-side state and update caches
 */
async function handleExamMutation(
  session: ProxySession,
  termId: string,
  action: 'register' | 'unregister',
  expectedUrl: string
): Promise<ExamRegistrationResult> {
  if (session.demo) {
    if (!session.demoState) session.demoState = { registeredIds: new Set(['9001']) };
    const before = getDemoExams(session);
    const stale = checkStaleBeforeMutation(before, termId, action, expectedUrl);
    if (stale) {
      return { status: 'stale', message: stale, exams: before };
    }
    if (action === 'register') session.demoState.registeredIds.add(termId);
    else session.demoState.registeredIds.delete(termId);
    const after = getDemoExams(session);
    return {
      status: 'done',
      message:
        action === 'register'
          ? 'Úspěšně přihlášeno na termín (ukázkový režim).'
          : 'Úspěšně odhlášeno z termínu (ukázkový režim).',
      exams: after,
    };
  }

  const validated = validateOneClickUrl(expectedUrl, termId);
  if (!validated || validated.action !== action) {
    return {
      status: 'failed',
      message: 'Neplatný odkaz pro požadovanou akci na termínu.',
    };
  }

  if (session.registrationInFlight) {
    return {
      status: 'failed',
      message: 'Jiné přihlášení nebo odhlášení právě probíhá. Chvíli počkej.',
    };
  }

  session.registrationInFlight = true;
  try {
    // Step 1: Fresh read before mutating
    const studiumId = session.activeStudiumId ?? '';
    const obdobiId = session.activeObdobiId ?? '';
    let freshBefore: ReturnType<typeof parseExamListTab1>;
    try {
      const freshHtml = await fetchIsHtml(buildTermListUrl(session, 1), session.uisAuth, {
        timeoutMs: 25000,
      });
      freshBefore = parseExamListTab1(freshHtml, studiumId, obdobiId);
    } catch (err) {
      if (err instanceof SessionExpiredError) {
        return { status: 'expired', message: err.message };
      }
      return {
        status: 'failed',
        message: `Nepodařilo se načíst aktuální stav termínů z IS, nic se neodeslalo (${(err as Error).message}).`,
      };
    }

    const staleMsg = checkStaleBeforeMutation(freshBefore, termId, action, validated.url);
    if (staleMsg) {
      invalidateCache(session, 'exams:');
      const updated = await fetchFullExams(session, true).catch(() => undefined);
      return { status: 'stale', message: staleMsg, exams: updated };
    }

    // Step 2: Single non-retried mutation call
    let isMsg: string | undefined;
    try {
      const resp = await executeExamMutationUrl(validated.url, session.uisAuth);
      if (resp.status === 403 || resp.status === 401 || isLoginHtml(resp.html)) {
        return {
          status: 'expired',
          message: 'Relace v IS vypršela před provedením akce. Přihlas se znovu.',
        };
      }
      isMsg = extractIsMessageBox(resp.html);
    } catch {
      // Request may still have reached IS — DO NOT retry; fall through to verify via re-read
    }

    // Step 3: Re-read term list to verify outcome
    invalidateCache(session, 'exams:');
    invalidateCache(session, 'schedule:');
    try {
      const after = await fetchFullExams(session, true);
      const isNowRegistered = after.registered.some((t) => t.id === termId);
      const succeeded = action === 'register' ? isNowRegistered : !isNowRegistered;
      if (succeeded) {
        return {
          status: 'done',
          message:
            action === 'register'
              ? 'Byl jsi úspěšně přihlášen na termín v IS MENDELU.'
              : 'Byl jsi úspěšně odhlášen z termínu v IS MENDELU.',
          isMessage: isMsg,
          exams: after,
        };
      }
      return {
        status: 'failed',
        message:
          isMsg ||
          `IS nepotvrdil ${action === 'register' ? 'přihlášení na termín' : 'odhlášení z termínu'}. Zkontroluj stav přímo v IS.`,
        isMessage: isMsg,
        exams: after,
      };
    } catch (err) {
      return {
        status: 'unverified',
        message:
          'Požadavek byl odeslán, ale nepodařilo se znovu načíst seznam termínů z IS. Zkontroluj výsledek obnovením seznamu.',
        isMessage: isMsg,
      };
    }
  } finally {
    session.registrationInFlight = false;
  }
}

examsRouter.post('/:id/register', async (req, res) => {
  const session = getSession(req);
  if (!session || (!session.demo && !session.uisAuth)) {
    res.status(401).json({ status: 'expired', message: 'Nepřihlášen' } satisfies ExamRegistrationResult);
    return;
  }
  const url = String(req.body?.url ?? '');
  const result = await handleExamMutation(session, req.params.id, 'register', url);
  res.status(result.status === 'expired' ? 401 : 200).json(result);
});

examsRouter.post('/:id/unregister', async (req, res) => {
  const session = getSession(req);
  if (!session || (!session.demo && !session.uisAuth)) {
    res.status(401).json({ status: 'expired', message: 'Nepřihlášen' } satisfies ExamRegistrationResult);
    return;
  }
  const url = String(req.body?.url ?? '');
  const result = await handleExamMutation(session, req.params.id, 'unregister', url);
  res.status(result.status === 'expired' ? 401 : 200).json(result);
});
