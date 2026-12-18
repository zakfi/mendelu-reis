import { Router } from 'express';
import type { SubjectDetailPayload, SubjectsPayload } from '../../shared/types.js';
import { getDemoSubjectDetail, getDemoSubjects } from '../demoData.js';
import { fetchIsHtml, SessionExpiredError } from '../isClient.js';
import {
  parseContinuousAssessment,
  parseEindex,
  parseETests,
  parseFacultyIdFromHodnoceni,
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

async function resolveFacultyId(session: ProxySession, facultyHint: string): Promise<string | null> {
  const key = `faculty-id:${facultyHint}`;
  const cached = getCached<string | null>(session, key);
  if (cached !== null) return cached;
  return singleflight(session, key, async () => {
    const html = await fetchIsHtml('/auth/student/hodnoceni.pl', session.uisAuth).catch(() => '');
    const id = parseFacultyIdFromHodnoceni(html, facultyHint);
    if (id) setCached(session, key, id, 1000 * 60 * 60 * 24);
    return id;
  });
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

    const facultyId = await resolveFacultyId(
      session,
      user.activeStudy.faculty || user.studyLabel || ''
    );

    const hodnoceniUrl = [
      facultyId ? `fakulta=${encodeURIComponent(facultyId)}` : '',
      obdobiId ? `obdobi=${encodeURIComponent(obdobiId)}` : '',
      'odkud=',
      'program=0',
      `predmet=${encodeURIComponent(subjectId)}`,
      'pismeno=',
    ]
      .filter(Boolean)
      .join(';');

    const [syllabusHtml, contHtml, testHtml, listMap, passHtml] = await Promise.all([
      fetchIsHtml(`/auth/katalog/syllabus.pl?predmet=${encodeURIComponent(subjectId)}`, session.uisAuth).catch(() => ''),
      fetchIsHtml(`/auth/student/list.pl?${baseParams};prubezne=1`, session.uisAuth).catch(() => ''),
      fetchIsHtml(`/auth/student/list.pl?${baseParams};test=1`, session.uisAuth).catch(() => ''),
      fetchListLinksShared(session, studiumId, obdobiId, false).catch(() => new Map()),
      fetchIsHtml(`/auth/student/hodnoceni.pl?${hodnoceniUrl}`, session.uisAuth).catch(() => ''),
    ]);

    const listLinks = listMap.get(subjectId);

    const payload: SubjectDetailPayload = {
      subjectId,
      syllabus: syllabusHtml ? parseSyllabus(syllabusHtml, subjectId) : null,
      continuous: contHtml ? parseContinuousAssessment(contHtml) : [],
      tests: testHtml ? parseETests(testHtml) : [],
      folderId: listLinks?.folderId ?? null,
      passRate: passHtml ? parsePassRate(passHtml) : null,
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
