import { Router } from 'express';
import type { SubjectDetailPayload, SubjectsPayload } from '../../shared/types.js';
import { getDemoSubjectDetail, getDemoSubjects } from '../demoData.js';
import { IS_ORIGIN, fetchIsHtml, SessionExpiredError } from '../isClient.js';
import {
  parseContinuousAssessment,
  parseEindex,
  parseETests,
  parseFacultyIdFromHodnoceni,
  parseHodnoceniPeriods,
  parseHodnoceniSubjectIndex,
  parsePassRate,
  parseStudentListLinks,
  parseStudyOverview,
  parseSyllabus,
} from '../parsers/subjects.js';
import {
  ensureSessionUser,
  getCached,
  getSession,
  setCached,
  singleflight,
  type ProxySession,
} from '../sessions.js';

export const subjectsRouter = Router();

const SUBJECTS_TTL = 1000 * 60 * 10;

async function fetchListLinksShared(
  session: ProxySession,
  studiumId: string,
  obdobiId: string,
  forceRefresh = false
) {
  const key = `list-links:${studiumId}:${obdobiId}`;
  if (!forceRefresh) {
    const cached = getCached<ReturnType<typeof parseStudentListLinks>>(session, key);
    if (cached) return cached;
  }
  return singleflight(session, key, async () => {
    const qParts: string[] = [];
    if (studiumId) qParts.push(`studium=${encodeURIComponent(studiumId)}`);
    if (obdobiId) qParts.push(`obdobi=${encodeURIComponent(obdobiId)}`);
    const qs = qParts.join(';');
    const html = await fetchIsHtml(`/auth/student/list.pl${qs ? `?${qs}` : ''}`, session.uisAuth).catch(
      () => ''
    );
    const parsed = html ? parseStudentListLinks(html) : new Map();
    setCached(session, key, parsed, SUBJECTS_TTL);
    return parsed;
  });
}

export async function fetchSubjectsForSession(
  session: ProxySession,
  obdobiOverride?: string,
  forceRefresh = false
): Promise<SubjectsPayload> {
  const user = await ensureSessionUser(session);
  const obdobiParam = obdobiOverride || session.activeObdobiId || '';
  const studiumId = session.activeStudiumId ?? '';
  const cacheKey = `subjects:${studiumId}:${obdobiParam}`;

  if (!forceRefresh) {
    const cached = getCached<SubjectsPayload>(session, cacheKey);
    if (cached) return cached;
  }

  return singleflight(session, cacheKey, async () => {
    const qParts: string[] = [];
    if (studiumId) qParts.push(`studium=${encodeURIComponent(studiumId)}`);
    if (obdobiParam) qParts.push(`obdobi=${encodeURIComponent(obdobiParam)}`);
    const qs = qParts.join(';');

    const [eindexHtml, listMap, overviewHtml] = await Promise.all([
      fetchIsHtml(`/auth/student/pruchod_studiem.pl${qs ? `?${qs}` : ''}`, session.uisAuth),
      fetchListLinksShared(session, studiumId, obdobiParam, forceRefresh),
      fetchIsHtml(
        `/auth/student/studium.pl${studiumId ? `?studium=${encodeURIComponent(studiumId)}` : ''}`,
        session.uisAuth
      ).catch(() => ''),
    ]);

    const eindex = parseEindex(eindexHtml);
    const overview = overviewHtml ? parseStudyOverview(overviewHtml) : {};

    const matchedIds = new Set<string>();
    const subjects = eindex.rows.map((row) => {
      const extra = listMap.get(row.id);
      if (!extra) return row;
      matchedIds.add(row.id);
      return {
        ...row,
        folderId: extra.folderId,
        hasContinuous: extra.hasContinuous,
        hasTests: extra.hasTests,
        hasAutoGrade: extra.hasAutoGrade,
        autoGradeAkce: extra.autoGradeAkce,
        attendanceSummary: extra.attendanceSummary,
      };
    });

    for (const [id, extra] of listMap.entries()) {
      if (matchedIds.has(id) || !extra.name) continue;
      subjects.push({
        id,
        code: extra.code,
        name: extra.name,
        obligation: 'unknown',
        obligationLabel: 'Předmět',
        completionCode: '',
        completion: 'other',
        attempt: null,
        result: '',
        grade: null,
        resultDate: '',
        creditsObtained: null,
        creditsExpected: null,
        folderId: extra.folderId,
        hasContinuous: extra.hasContinuous,
        hasTests: extra.hasTests,
        hasAutoGrade: extra.hasAutoGrade,
        autoGradeAkce: extra.autoGradeAkce,
        attendanceSummary: extra.attendanceSummary,
      });
    }

    const payload: SubjectsPayload = {
      fetchedAt: new Date().toISOString(),
      period: eindex.period || user.activeStudy.periodLabel || '',
      study: eindex.study || user.studyLabel || '',
      periods: eindex.periods,
      stats: {
        studyType: overview.studyType ?? '',
        programme: overview.programme ?? user.activeStudy.programme ?? '',
        form: overview.form ?? '',
        state: overview.state ?? user.activeStudy.state ?? '',
        creditsRequired: overview.creditsRequired ?? null,
        creditsEnrolledTotal: overview.creditsEnrolledTotal ?? null,
        creditsObtainedTotal: overview.creditsObtainedTotal ?? null,
        periodEnrolled: eindex.periodEnrolled,
        periodObtained: eindex.periodObtained,
        periodAverage: eindex.periodAverage,
      },
      subjects,
    };

    setCached(session, cacheKey, payload, SUBJECTS_TTL);
    return payload;
  });
}

subjectsRouter.get('/', async (req, res) => {
  const session = getSession(req);
  if (!session || (!session.demo && !session.uisAuth)) {
    res.status(401).json({ message: 'Nepřihlášen' });
    return;
  }

  if (session.demo) {
    res.json(getDemoSubjects());
    return;
  }

  try {
    const obdobiParam = typeof req.query.obdobi === 'string' && req.query.obdobi ? req.query.obdobi : undefined;
    const payload = await fetchSubjectsForSession(session, obdobiParam, req.query.refresh === '1');
    res.json(payload);
  } catch (err) {
    if (err instanceof SessionExpiredError) {
      res.status(401).json({ message: err.message });
      return;
    }
    res.status(502).json({ message: (err as Error).message });
  }
});

const STATS_TTL = 1000 * 60 * 60 * 24; // 24h for historical pass-rate indexes

async function resolveFacultyId(session: ProxySession, facultyHint: string): Promise<string | null> {
  const normalized = facultyHint.trim().toLowerCase();
  if (!normalized) return null;
  const key = `faculty-id:${normalized}`;
  const cached = getCached<string>(session, key);
  if (cached) return cached;
  return singleflight(session, key, async () => {
    const rootKey = 'hodnoceni-root-html';
    let rootHtml = getCached<string>(session, rootKey);
    if (!rootHtml) {
      rootHtml = await fetchIsHtml('/auth/student/hodnoceni.pl', session.uisAuth).catch(() => '');
      if (rootHtml) setCached(session, rootKey, rootHtml, STATS_TTL);
    }
    const id = parseFacultyIdFromHodnoceni(rootHtml, facultyHint);
    if (id) setCached(session, key, id, STATS_TTL);
    return id;
  });
}

/**
 * Fetches pass-rate statistics for any subject (including cross-faculty electives!) by:
 *  1. Resolving the subject's home faculty from its syllabus (e.g. AF=14, PEF=2, FRRMS=23)
 *  2. Finding the most recent completed matching semester (ZS or LS) in hodnoceni.pl
 *  3. Looking up the subject's historical ID by exact code via pismeno=all (cached 24h per faculty+period)
 *  4. Fetching and parsing the grade/attempt table!
 */
async function fetchHistoricalPassRate(
  session: ProxySession,
  opts: {
    subjectCode: string;
    subjectFaculty: string;
    subjectSemester: string;
    fallbackFaculty: string;
  }
) {
  const code = opts.subjectCode.trim().toUpperCase();
  if (!code) return null;

  const facultyId =
    (await resolveFacultyId(session, opts.subjectFaculty)) ??
    (await resolveFacultyId(session, opts.fallbackFaculty));
  if (!facultyId) return null;

  // Step 1: Fetch available completed periods for this faculty (cached 24h)
  const periodsKey = `hodnoceni-periods:${facultyId}`;
  let periods = getCached<{ id: string; label: string }[]>(session, periodsKey);
  if (!periods) {
    periods = await singleflight(session, periodsKey, async () => {
      const html = await fetchIsHtml(
        `/auth/student/hodnoceni.pl?fakulta=${encodeURIComponent(facultyId)}`,
        session.uisAuth
      ).catch(() => '');
      const parsed = html ? parseHodnoceniPeriods(html) : [];
      if (parsed.length) setCached(session, periodsKey, parsed, STATS_TTL);
      return parsed;
    });
  }
  if (!periods.length) return null;

  // Prefer the newest completed period matching ZS vs LS; try up to 2 candidates
  const isZs = /^ZS\b/i.test(opts.subjectSemester);
  const isLs = /^LS\b/i.test(opts.subjectSemester);
  const preferred = periods.filter((p) => (isZs ? /^ZS\b/i.test(p.label) : isLs ? /^LS\b/i.test(p.label) : true));
  const candidates = [...preferred.slice(0, 2), ...periods.filter((p) => !preferred.includes(p)).slice(0, 1)];

  for (const period of candidates) {
    const idxKey = `hodnoceni-index:${facultyId}:${period.id}`;
    let indexMap = getCached<Map<string, string>>(session, idxKey);
    if (!indexMap) {
      indexMap = await singleflight(session, idxKey, async () => {
        const html = await fetchIsHtml(
          `/auth/student/hodnoceni.pl?fakulta=${encodeURIComponent(facultyId)};obdobi=${encodeURIComponent(period.id)};pismeno=all`,
          session.uisAuth
        ).catch(() => '');
        const parsed = html ? parseHodnoceniSubjectIndex(html) : new Map<string, string>();
        if (parsed.size > 0) setCached(session, idxKey, parsed, STATS_TTL);
        return parsed;
      });
    }

    const histPredmetId = indexMap.get(code);
    if (!histPredmetId) continue;

    const statsPath = `/auth/student/hodnoceni.pl?fakulta=${encodeURIComponent(facultyId)};obdobi=${encodeURIComponent(period.id)};odkud=;program=0;predmet=${encodeURIComponent(histPredmetId)};pismeno=`;
    const statsHtml = await fetchIsHtml(statsPath, session.uisAuth).catch(() => '');
    const parsed = statsHtml
      ? parsePassRate(statsHtml, {
          periodLabel: period.label,
          isUrl: `${IS_ORIGIN}${statsPath};lang=cz`,
        })
      : null;
    if (parsed && parsed.summary.total > 0) {
      return parsed;
    }
  }

  return null;
}

subjectsRouter.get('/:id/detail', async (req, res) => {
  const session = getSession(req);
  if (!session || (!session.demo && !session.uisAuth)) {
    res.status(401).json({ message: 'Nepřihlášen' });
    return;
  }

  const subjectId = req.params.id;
  if (session.demo) {
    res.json(getDemoSubjectDetail(subjectId));
    return;
  }

  try {
    const user = await ensureSessionUser(session);
    const studiumId = session.activeStudiumId ?? '';
    const obdobiId = session.activeObdobiId ?? '';
    const cacheKey = `subject-detail:${subjectId}:${studiumId}:${obdobiId}`;
    if (req.query.refresh !== '1') {
      const cached = getCached<SubjectDetailPayload>(session, cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }
    }

    const baseParams = [
      studiumId ? `studium=${encodeURIComponent(studiumId)}` : '',
      obdobiId ? `obdobi=${encodeURIComponent(obdobiId)}` : '',
      `predmet=${encodeURIComponent(subjectId)}`,
    ]
      .filter(Boolean)
      .join(';');

    const [syllabusHtml, contHtml, testHtml, listMap] = await Promise.all([
      fetchIsHtml(`/auth/katalog/syllabus.pl?predmet=${encodeURIComponent(subjectId)}`, session.uisAuth).catch(() => ''),
      fetchIsHtml(`/auth/student/list.pl?${baseParams};prubezne=1`, session.uisAuth).catch(() => ''),
      fetchIsHtml(`/auth/student/list.pl?${baseParams};test=1`, session.uisAuth).catch(() => ''),
      fetchListLinksShared(session, studiumId, obdobiId, false).catch(() => new Map()),
    ]);

    const syllabus = syllabusHtml ? parseSyllabus(syllabusHtml, subjectId) : null;
    const listLinks = listMap.get(subjectId);

    const passRate = await fetchHistoricalPassRate(session, {
      subjectCode: syllabus?.code || listLinks?.code || '',
      subjectFaculty: syllabus?.faculty || '',
      subjectSemester: syllabus?.semester || user.activeStudy.periodLabel || '',
      fallbackFaculty: user.activeStudy.faculty || user.studyLabel || '',
    }).catch(() => null);

    const payload: SubjectDetailPayload = {
      subjectId,
      syllabus,
      continuous: contHtml ? parseContinuousAssessment(contHtml) : [],
      tests: testHtml ? parseETests(testHtml) : [],
      folderId: listLinks?.folderId ?? null,
      passRate,
    };

    setCached(session, cacheKey, payload, 1000 * 60 * 10);
    res.json(payload);
  } catch (err) {
    if (err instanceof SessionExpiredError) {
      res.status(401).json({ message: err.message });
      return;
    }
    res.status(502).json({ message: (err as Error).message });
  }
});
