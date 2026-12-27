import crypto from 'node:crypto';
import { Router } from 'express';
import type {
  AcademicTimelinePayload,
  CertificateKind,
  CertificatesPayload,
  DashboardExtrasPayload,
  FinancePayload,
  GenerateCertificateResponse,
} from '../../shared/types.js';
import {
  addDemoGeneratedCertificate,
  buildDemoCertificatePdf,
  getDemoAcademicTimeline,
  getDemoCertificates,
  getDemoDashboardExtras,
  getDemoFinance,
} from '../demoData.js';
import { executeCertificateAction, fetchIsHtml, SessionExpiredError } from '../isClient.js';
import {
  parseAcademicTimeline,
  parseFinance,
  parsePortalAlertsAndMail,
  parseStoredCertificates,
} from '../parsers/admin.js';
import { parseNewDocuments } from '../parsers/files.js';
import { parseFacultyIdFromHodnoceni } from '../parsers/subjects.js';
import {
  ensureSessionUser,
  getCached,
  getSession,
  invalidateCache,
  setCached,
  singleflight,
  type ProxySession,
} from '../sessions.js';

export const adminRouter = Router();

/**
 * GET /api/admin/dashboard — portal alerts, new documents widget, unread IS mail badge
 */
adminRouter.get('/dashboard', async (req, res) => {
  const session = getSession(req);
  if (!session || (!session.demo && !session.uisAuth)) {
    res.status(401).json({ message: 'Nepřihlášen' });
    return;
  }

  if (session.demo) {
    res.json(getDemoDashboardExtras());
    return;
  }

  const force = req.query.refresh === '1';
  const cacheKey = `dashboard-extras:${session.activeStudiumId}:${session.activeObdobiId}`;
  if (!force) {
    const cached = getCached<DashboardExtrasPayload>(session, cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }
  }

  try {
    const payload = await singleflight(session, cacheKey, async () => {
      const [portalHtml, newDocsHtml, mailHtml] = await Promise.all([
        fetchIsHtml('/auth/', session.uisAuth).catch(() => ''),
        fetchIsHtml('/auth/dok_server/nove_dok.pl', session.uisAuth).catch(() => ''),
        fetchIsHtml('/auth/posta/slozka.pl', session.uisAuth).catch(() => ''),
      ]);

      const { alerts, unreadMailCount } = parsePortalAlertsAndMail(portalHtml, mailHtml);
      const newDocs = newDocsHtml
        ? parseNewDocuments(newDocsHtml)
        : { unreadCount: 0, items: [] };

      const result: DashboardExtrasPayload = {
        fetchedAt: new Date().toISOString(),
        alerts,
        unreadDocsCount: newDocs.unreadCount,
        recentDocs: newDocs.items.slice(0, 5),
        unreadMailCount,
      };
      setCached(session, cacheKey, result, 1000 * 60 * 5);
      return result;
    });
    res.json(payload);
  } catch (err) {
    if (err instanceof SessionExpiredError) {
      res.status(401).json({ message: err.message });
      return;
    }
    res.status(502).json({ message: (err as Error).message });
  }
});

async function loadCertificates(
  session: ProxySession,
  forceRefresh = false
): Promise<CertificatesPayload> {
  if (session.demo) return getDemoCertificates(session);
  await ensureSessionUser(session);
  const studiumId = session.activeStudiumId ?? '';
  const obdobiId = session.activeObdobiId ?? '';
  const cacheKey = `certificates:${studiumId}:${obdobiId}`;

  if (!forceRefresh) {
    const cached = getCached<CertificatesPayload>(session, cacheKey);
    if (cached) return cached;
  }

  return singleflight(session, cacheKey, async () => {
    const html = await fetchIsHtml('/auth/uloziste/index.pl?rezim=2', session.uisAuth);
    const parsed = parseStoredCertificates(html, studiumId, obdobiId);
    setCached(session, cacheKey, parsed, 1000 * 60 * 3);
    return parsed;
  });
}

/**
 * GET /api/admin/certificates — lists study confirmations & transcripts stored in IS Úložiště
 */
adminRouter.get('/certificates', async (req, res) => {
  const session = getSession(req);
  if (!session || (!session.demo && !session.uisAuth)) {
    res.status(401).json({ message: 'Nepřihlášen' });
    return;
  }
  try {
    const payload = await loadCertificates(session, req.query.refresh === '1');
    res.json(payload);
  } catch (err) {
    if (err instanceof SessionExpiredError) {
      res.status(401).json({ message: err.message });
      return;
    }
    res.status(502).json({ message: (err as Error).message });
  }
});

/**
 * POST /api/admin/certificates/generate — triggers official Potvrzení o studiu / Přehled výsledků in IS
 */
adminRouter.post('/certificates/generate', async (req, res) => {
  const session = getSession(req);
  if (!session || (!session.demo && !session.uisAuth)) {
    res.status(401).json({ message: 'Nepřihlášen' });
    return;
  }

  const kind = String(req.body?.kind ?? 'confirm_cz') as CertificateKind;
  const allowed: CertificateKind[] = ['confirm_cz', 'confirm_en', 'transcript_cz', 'classic_pdf'];
  if (!allowed.includes(kind)) {
    res.status(400).json({ message: 'Neznámý typ potvrzení.' });
    return;
  }

  if (session.demo) {
    const { cert, payload } = addDemoGeneratedCertificate(session, kind);
    const resp: GenerateCertificateResponse = {
      ok: true,
      message: `Vygenerováno: ${cert.title}`,
      directDownloadPath: cert.downloadPath,
      certificates: payload,
    };
    res.json(resp);
    return;
  }

  try {
    await ensureSessionUser(session);
    const studiumId = session.activeStudiumId ?? '';
    const obdobiId = session.activeObdobiId ?? '';

    const params = [
      studiumId ? `studium=${encodeURIComponent(studiumId)}` : '',
      obdobiId ? `obdobi=${encodeURIComponent(obdobiId)}` : '',
    ].filter(Boolean);

    if (kind === 'confirm_cz') {
      params.push('potvrzeni_tisk_el=1');
    } else if (kind === 'confirm_en') {
      params.push('potvrzeni_tisk_el=1', 'jazyk=eng');
    } else if (kind === 'transcript_cz') {
      params.push('prehled_tisk_el=1');
    } else {
      params.push('potvrzeni_tisk=1');
    }

    const actionPath = `/auth/student/tisk_dokumentu.pl?${params.join(';')}`;
    const actionRes = await executeCertificateAction(actionPath, session.uisAuth);

    let directDownloadPath: string | null = null;

    // Case A: IS returned a PDF binary stream directly (e.g. classic PDF or direct download)
    if (
      actionRes.contentType.includes('pdf') ||
      actionRes.buffer.subarray(0, 5).toString('utf8') === '%PDF-'
    ) {
      const token = crypto.randomBytes(12).toString('hex');
      setCached(
        session,
        `generated-pdf:${token}`,
        {
          buffer: actionRes.buffer,
          contentType: 'application/pdf',
          fileName: `potvrzeni-o-studiu-${kind}.pdf`,
        },
        1000 * 60 * 30
      );
      directDownloadPath = `/api/admin/certificates/generated/${token}`;
    } else {
      // Case B: IS queued/saved the electronically sealed PDF into /auth/uloziste/index.pl?rezim=2
      await new Promise((r) => setTimeout(r, 900));
    }

    invalidateCache(session, 'certificates:');
    const certificates = await loadCertificates(session, true);
    if (!directDownloadPath && certificates.items.length > 0) {
      directDownloadPath = `/api/files/download?path=${encodeURIComponent(certificates.items[0].downloadPath)}`;
    }

    const resp: GenerateCertificateResponse = {
      ok: true,
      message:
        kind === 'classic_pdf'
          ? 'Potvrzení o studiu v PDF bylo vygenerováno.'
          : 'Elektronicky zpečetěný dokument byl vygenerován do Úložiště a je připraven ke stažení.',
      directDownloadPath,
      certificates,
    };
    res.json(resp);
  } catch (err) {
    if (err instanceof SessionExpiredError) {
      res.status(401).json({ message: err.message });
      return;
    }
    res.status(502).json({ message: (err as Error).message });
  }
});

/**
 * GET /api/admin/certificates/generated/:token — streams direct generated PDF (or demo PDF)
 */
adminRouter.get('/certificates/generated/:token', (req, res) => {
  const session = getSession(req);
  if (!session || (!session.demo && !session.uisAuth)) {
    res.status(401).json({ message: 'Nepřihlášen' });
    return;
  }

  const token = req.params.token;
  const inline = req.query.inline === '1';

  if (session.demo || token.startsWith('demo_')) {
    const pdf = buildDemoCertificatePdf(token);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${inline ? 'inline' : 'attachment'}; filename="potvrzeni-o-studiu-mendelu.pdf"`
    );
    res.send(pdf);
    return;
  }

  const cached = getCached<{ buffer: Buffer; contentType: string; fileName: string }>(
    session,
    `generated-pdf:${token}`
  );
  if (!cached) {
    res.status(404).json({ message: 'Vygenerovaný dokument vypršel, vygeneruj jej prosím znovu.' });
    return;
  }

  res.setHeader('Content-Type', cached.contentType);
  res.setHeader(
    'Content-Disposition',
    `${inline ? 'inline' : 'attachment'}; filename="${cached.fileName}"`
  );
  res.send(cached.buffer);
});

/**
 * GET /api/admin/finance — stipends and fees
 */
adminRouter.get('/finance', async (req, res) => {
  const session = getSession(req);
  if (!session || (!session.demo && !session.uisAuth)) {
    res.status(401).json({ message: 'Nepřihlášen' });
    return;
  }
  if (session.demo) {
    res.json(getDemoFinance());
    return;
  }

  try {
    await ensureSessionUser(session);
    const studiumId = session.activeStudiumId ?? '';
    const obdobiId = session.activeObdobiId ?? '';
    const cacheKey = `finance:${studiumId}:${obdobiId}`;
    if (req.query.refresh !== '1') {
      const cached = getCached<FinancePayload>(session, cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }
    }

    const qs = [
      obdobiId ? `obdobi=${encodeURIComponent(obdobiId)}` : '',
      studiumId ? `studium=${encodeURIComponent(studiumId)}` : '',
    ]
      .filter(Boolean)
      .join(';');

    const [finHtml, stipHtml] = await Promise.all([
      fetchIsHtml(`/auth/student/financovani.pl${qs ? `?${qs}` : ''}`, session.uisAuth).catch(() => ''),
      fetchIsHtml(`/auth/student/vypl_stip_student.pl${qs ? `?${qs}` : ''}`, session.uisAuth).catch(() => ''),
    ]);

    const payload = parseFinance(finHtml, stipHtml, studiumId, obdobiId);
    setCached(session, cacheKey, payload, 1000 * 60 * 15);
    res.json(payload);
  } catch (err) {
    if (err instanceof SessionExpiredError) {
      res.status(401).json({ message: err.message });
      return;
    }
    res.status(502).json({ message: (err as Error).message });
  }
});

/**
 * GET /api/admin/timeline — academic year schedule timeline
 */
adminRouter.get('/timeline', async (req, res) => {
  const session = getSession(req);
  if (!session || (!session.demo && !session.uisAuth)) {
    res.status(401).json({ message: 'Nepřihlášen' });
    return;
  }
  if (session.demo) {
    res.json(getDemoAcademicTimeline());
    return;
  }

  try {
    const user = await ensureSessionUser(session);
    const obdobiId = session.activeObdobiId ?? '';
    const facId =
      parseFacultyIdFromHodnoceni('', user.activeStudy.faculty || user.studyLabel || 'PEF') ?? '2';
    const cacheKey = `timeline:${obdobiId}:${facId}`;
    if (req.query.refresh !== '1') {
      const cached = getCached<AcademicTimelinePayload>(session, cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }
    }

    const qs = [
      obdobiId ? `obdobi=${encodeURIComponent(obdobiId)}` : '',
      `fakulta=${encodeURIComponent(facId)}`,
    ]
      .filter(Boolean)
      .join(';');

    const html = await fetchIsHtml(`/auth/student/harmonogram.pl?${qs}`, session.uisAuth);
    const payload = parseAcademicTimeline(
      html,
      obdobiId,
      facId,
      user.activeStudy.periodLabel || 'Aktuální semestr'
    );
    setCached(session, cacheKey, payload, 1000 * 60 * 60);
    res.json(payload);
  } catch (err) {
    if (err instanceof SessionExpiredError) {
      res.status(401).json({ message: err.message });
      return;
    }
    res.status(502).json({ message: (err as Error).message });
  }
});
