import type {
  AcademicTimelinePayload,
  CertificateKind,
  CertificatesPayload,
  DashboardExtrasPayload,
  ExamClassmate,
  ExamDetail,
  ExamsPayload,
  ExamTerm,
  FinancePayload,
  FolderFile,
  FolderPayload,
  NewDocumentsPayload,
  PersonProfile,
  PersonSummary,
  RegistrationPreviewPayload,
  ScheduleEvent,
  SchedulePayload,
  StoredCertificate,
  SubjectDetailPayload,
  SubjectPassRateBadge,
  SubjectPassRatesMap,
  SubjectsPayload,
  SubmissionDetailPayload,
  SubmissionsPayload,
  StudyPlanPayload,
  TeachingWeek,
  ThesisPayload,
  UserSessionInfo,
} from '../shared/types.js';
import type { ProxySession } from './sessions.js';

function getMondayOfCurrentWeek(): Date {
  const now = new Date();
  const day = now.getDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  const mon = new Date(now);
  mon.setDate(now.getDate() + diff);
  mon.setHours(0, 0, 0, 0);
  return mon;
}

function addDays(base: Date, days: number): string {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

function czDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${Number(d)}.${Number(m)}.${y}`;
}

export function getDemoUser(): UserSessionInfo {
  return {
    authenticated: true,
    demo: true,
    personId: '999001',
    name: 'Jan Novák (Ukázka)',
    login: 'xnovak42',
    studyLabel: 'PEF B-OAI prez [sem 3, roč 2]',
    activeStudy: {
      studiumId: '142857',
      obdobiId: '245',
      faculty: 'PEF',
      programme: 'Otevřená informatika (Bc.)',
      periodLabel: 'ZS 2026/2027 - PEF',
      state: 'Aktivní',
      active: true,
    },
    studies: [
      {
        studiumId: '142857',
        obdobiId: '245',
        faculty: 'PEF',
        programme: 'Otevřená informatika (Bc.)',
        periodLabel: 'ZS 2026/2027 - PEF',
        state: 'Aktivní',
        active: true,
      },
    ],
    photoUrl: null,
  };
}

export function getDemoSchedule(): SchedulePayload {
  const mon = getMondayOfCurrentWeek();
  const events: ScheduleEvent[] = [];

  for (let weekOffset = -1; weekOffset <= 2; weekOffset++) {
    const wMon = new Date(mon);
    wMon.setDate(mon.getDate() + weekOffset * 7);
    const isOdd = Math.abs(weekOffset) % 2 === 0;

    const add = (
      dayOffset: number,
      startTime: string,
      endTime: string,
      subjectId: string,
      subjectCode: string,
      subjectName: string,
      actionLabel: string,
      type: ScheduleEvent['type'],
      room: string,
      teacher: string,
      teacherId: string
    ) => {
      const date = addDays(wMon, dayOffset);
      events.push({
        id: `demo_${weekOffset}_${dayOffset}_${startTime}_${subjectCode}`,
        date,
        dayOfWeek: dayOffset + 1,
        startTime,
        endTime,
        subjectId,
        subjectCode,
        subjectName,
        faculty: 'PEF',
        actionLabel,
        type,
        room,
        roomId: room,
        teacher,
        teacherId,
        restriction: '2b-oi1',
        capacity: '24/25',
        notes: isOdd ? ['Lichý týden'] : ['Sudý týden'],
      });
    };

    // Monday
    add(0, '09:00', '10:50', '101', 'EBC-ALG', 'Algoritmizace a datové struktury', 'Přednáška', 'lecture', 'Q01', 'doc. Ing. Petr Dvořák, Ph.D.', '501');
    add(0, '11:00', '12:50', '102', 'EBC-DBS', 'Databázové systémy', 'Cvičení', 'seminar', 'Q16', 'Ing. Marek Svoboda', '502');

    // Tuesday
    add(1, '10:00', '11:50', '103', 'EBC-WEB', 'Vývoj webových aplikací', 'Přednáška', 'lecture', 'Q02', 'Ing. Lucie Králová, Ph.D.', '503');
    add(1, '13:00', '14:50', '103', 'EBC-WEB', 'Vývoj webových aplikací', 'Cvičení', 'seminar', 'Q24', 'Ing. Lucie Králová, Ph.D.', '503');

    // Wednesday
    add(2, '08:00', '09:50', '104', 'EBC-OS', 'Operační systémy', 'Přednáška', 'lecture', 'Q01', 'doc. RNDr. Tomáš Veselý', '504');
    if (isOdd) {
      add(2, '11:00', '12:50', '104', 'EBC-OS', 'Operační systémy', 'Cvičení', 'seminar', 'Q18', 'Mgr. Filip Černý', '505');
    }

    // Thursday
    add(3, '09:00', '10:50', '102', 'EBC-DBS', 'Databázové systémy', 'Přednáška', 'lecture', 'Q02', 'prof. Ing. Eva Procházková', '506');
    add(3, '13:00', '14:50', '101', 'EBC-ALG', 'Algoritmizace a datové struktury', 'Cvičení', 'seminar', 'Q14', 'Ing. Marek Svoboda', '502');

    // Friday
    add(4, '10:00', '11:50', '105', 'EBC-MAT2', 'Matematika II', 'Cvičení', 'seminar', 'A31', 'RNDr. Hana Němcová', '507');
  }

  const weeks: TeachingWeek[] = [-1, 0, 1, 2].map((off, idx) => {
    const wMon = new Date(mon);
    wMon.setDate(mon.getDate() + off * 7);
    const num = 12 + idx;
    return {
      weekNumber: num,
      from: addDays(wMon, 0),
      to: addDays(wMon, 6),
      parity: num % 2 === 1 ? 'odd' : 'even',
      label: `${num}. týden`,
    };
  });

  return {
    fetchedAt: new Date().toISOString(),
    validRange: '21. 9. 2026 - 20. 12. 2026',
    lastModified: '17. 12. 2026 08:15',
    periodLabel: 'ZS 2026/2027 - PEF',
    events,
    weeks,
  };
}

function getDemoExamCatalog(): ExamTerm[] {
  const mon = getMondayOfCurrentWeek();
  const d1 = addDays(mon, 3);
  const d2 = addDays(mon, 6);
  const d3 = addDays(mon, 10);
  const d4 = addDays(mon, 12);
  const d5 = addDays(mon, 14);
  const d6 = addDays(mon, 16);

  return [
    {
      id: '9001',
      section: 'registered',
      code: 'EBC-DBS',
      subject: 'Databázové systémy',
      subjectId: '102',
      period: 'ZS 2026/2027',
      dateRaw: `${czDate(d1)} 15:00`,
      startIso: `${d1}T15:00`,
      room: 'Q01 (ČP)',
      roomId: 'Q01',
      kind: 'zkouška (písemná)',
      teacher: 'prof. Ing. Eva Procházková',
      teacherId: '506',
      registeredCount: 42,
      capacity: 60,
      capacityRaw: '42/60',
      termType: 'regular',
      termTypeLabel: 'Řádný',
      regFrom: '01.12.2026 08:00',
      regTo: `${czDate(addDays(mon, 2))} 12:00`,
      unregTo: `${czDate(addDays(mon, 2))} 12:00`,
      clash: false,
      waitingList: false,
      completed: false,
      hasInfo: true,
      hasReason: false,
      oneClick: {
        action: 'unregister',
        url: 'https://is.mendelu.cz/auth/student/terminy_seznam.pl?termin=9001;odhlasit_ihned=1',
      },
      isAppUrl: 'https://is.mendelu.cz/auth/student/terminy_prihlaseni.pl?termin=9001;lang=cz',
    },
    {
      id: '9002',
      section: 'available',
      code: 'EBC-ALG',
      subject: 'Algoritmizace a datové struktury',
      subjectId: '101',
      period: 'ZS 2026/2027',
      dateRaw: `${czDate(d2)} 09:00`,
      startIso: `${d2}T09:00`,
      room: 'Q02 (ČP)',
      roomId: 'Q02',
      kind: 'zkouška (písemná + ústní)',
      teacher: 'doc. Ing. Petr Dvořák, Ph.D.',
      teacherId: '501',
      registeredCount: 18,
      capacity: 40,
      capacityRaw: '18/40',
      termType: 'regular',
      termTypeLabel: 'Řádný',
      regFrom: '01.12.2026 08:00',
      regTo: `${czDate(addDays(mon, 5))} 18:00`,
      unregTo: `${czDate(addDays(mon, 5))} 18:00`,
      clash: false,
      waitingList: false,
      completed: false,
      hasInfo: true,
      hasReason: false,
      oneClick: {
        action: 'register',
        url: 'https://is.mendelu.cz/auth/student/terminy_seznam.pl?termin=9002;prihlasit_ihned=1',
      },
      isAppUrl: 'https://is.mendelu.cz/auth/student/terminy_prihlaseni.pl?termin=9002;lang=cz',
    },
    {
      id: '9003',
      section: 'available',
      code: 'EBC-ALG',
      subject: 'Algoritmizace a datové struktury',
      subjectId: '101',
      period: 'ZS 2026/2027',
      dateRaw: `${czDate(d4)} 13:00`,
      startIso: `${d4}T13:00`,
      room: 'Q01 (ČP)',
      roomId: 'Q01',
      kind: 'zkouška (písemná + ústní)',
      teacher: 'doc. Ing. Petr Dvořák, Ph.D.',
      teacherId: '501',
      registeredCount: 31,
      capacity: 40,
      capacityRaw: '31/40',
      termType: 'regular',
      termTypeLabel: 'Řádný',
      regFrom: '01.12.2026 08:00',
      regTo: `${czDate(addDays(mon, 11))} 18:00`,
      unregTo: `${czDate(addDays(mon, 11))} 18:00`,
      clash: false,
      waitingList: false,
      completed: false,
      hasInfo: true,
      hasReason: false,
      oneClick: {
        action: 'register',
        url: 'https://is.mendelu.cz/auth/student/terminy_seznam.pl?termin=9003;prihlasit_ihned=1',
      },
      isAppUrl: 'https://is.mendelu.cz/auth/student/terminy_prihlaseni.pl?termin=9003;lang=cz',
    },
    {
      id: '9004',
      section: 'available',
      code: 'EBC-OS',
      subject: 'Operační systémy',
      subjectId: '104',
      period: 'ZS 2026/2027',
      dateRaw: `${czDate(d3)} 10:00`,
      startIso: `${d3}T10:00`,
      room: 'Q18 (ČP)',
      roomId: 'Q18',
      kind: 'zkouška (praktická)',
      teacher: 'doc. RNDr. Tomáš Veselý',
      teacherId: '504',
      registeredCount: 22,
      capacity: 24,
      capacityRaw: '22/24',
      termType: 'regular',
      termTypeLabel: 'Řádný',
      regFrom: '05.12.2026 08:00',
      regTo: `${czDate(addDays(mon, 9))} 16:00`,
      unregTo: `${czDate(addDays(mon, 9))} 16:00`,
      clash: true,
      waitingList: false,
      completed: false,
      hasInfo: true,
      hasReason: false,
      oneClick: {
        action: 'register',
        url: 'https://is.mendelu.cz/auth/student/terminy_seznam.pl?termin=9004;prihlasit_ihned=1',
      },
      isAppUrl: 'https://is.mendelu.cz/auth/student/terminy_prihlaseni.pl?termin=9004;lang=cz',
    },
    {
      id: '9005',
      section: 'blocked',
      code: 'EBC-MAT2',
      subject: 'Matematika II',
      subjectId: '105',
      period: 'ZS 2026/2027',
      dateRaw: `${czDate(d5)} 08:30`,
      startIso: `${d5}T08:30`,
      room: 'A31 (ČP)',
      roomId: 'A31',
      kind: 'zkouška (písemná)',
      teacher: 'RNDr. Hana Němcová',
      teacherId: '507',
      registeredCount: 50,
      capacity: 50,
      capacityRaw: '50/50',
      termType: 'regular',
      termTypeLabel: 'Řádný',
      regFrom: '01.12.2026 08:00',
      regTo: `${czDate(addDays(mon, 13))} 12:00`,
      unregTo: `${czDate(addDays(mon, 13))} 12:00`,
      clash: false,
      waitingList: false,
      completed: false,
      hasInfo: true,
      hasReason: true,
      oneClick: null,
      isAppUrl: 'https://is.mendelu.cz/auth/student/terminy_prihlaseni.pl?termin=9005;lang=cz',
    },
    {
      id: '9006',
      section: 'blocked',
      code: 'EBC-WEB',
      subject: 'Vývoj webových aplikací',
      subjectId: '103',
      period: 'ZS 2026/2027',
      dateRaw: `${czDate(d6)} 14:00`,
      startIso: `${d6}T14:00`,
      room: 'Q24 (ČP)',
      roomId: 'Q24',
      kind: 'obhajoba projektu',
      teacher: 'Ing. Lucie Králová, Ph.D.',
      teacherId: '503',
      registeredCount: 8,
      capacity: 15,
      capacityRaw: '8/15',
      termType: 'regular',
      termTypeLabel: 'Řádný',
      regFrom: `${czDate(addDays(mon, 10))} 08:00`,
      regTo: `${czDate(addDays(mon, 15))} 20:00`,
      unregTo: `${czDate(addDays(mon, 15))} 20:00`,
      clash: false,
      waitingList: false,
      completed: false,
      hasInfo: true,
      hasReason: true,
      oneClick: null,
      isAppUrl: 'https://is.mendelu.cz/auth/student/terminy_prihlaseni.pl?termin=9006;lang=cz',
    },
  ];
}

export function getDemoExams(session: ProxySession): ExamsPayload {
  if (!session.demoState) {
    session.demoState = { registeredIds: new Set(['9001']) };
  }
  const regSet = session.demoState.registeredIds;
  const catalog = getDemoExamCatalog();

  const registered: ExamTerm[] = [];
  const available: ExamTerm[] = [];
  const blocked: ExamTerm[] = [];

  for (const item of catalog) {
    if (item.section === 'blocked') {
      blocked.push(item);
      continue;
    }
    const isReg = regSet.has(item.id);
    const updated: ExamTerm = {
      ...item,
      section: isReg ? 'registered' : 'available',
      registeredCount:
        item.registeredCount !== null
          ? item.registeredCount + (isReg && item.id !== '9001' ? 1 : !isReg && item.id === '9001' ? -1 : 0)
          : null,
      oneClick: {
        action: isReg ? 'unregister' : 'register',
        url: `https://is.mendelu.cz/auth/student/terminy_seznam.pl?termin=${item.id};${isReg ? 'odhlasit_ihned=1' : 'prihlasit_ihned=1'}`,
      },
    };
    if (updated.registeredCount !== null && updated.capacity !== null) {
      updated.capacityRaw = `${updated.registeredCount}/${updated.capacity}`;
    }
    if (isReg) registered.push(updated);
    else available.push(updated);
  }

  return {
    fetchedAt: new Date().toISOString(),
    studiumId: '142857',
    obdobiId: '245',
    registered,
    available,
    blocked,
    history: [
      {
        code: 'EBC-WEB',
        subject: 'Vývoj webových aplikací',
        dateRaw: '24.11.2026 13:00',
        kind: 'průběžný test 1',
        teacher: 'Ing. Lucie Králová, Ph.D.',
        room: 'Q24 (ČP)',
        result: '18 / 20 b.',
      },
    ],
    withoutTerms: [
      {
        code: 'EBC-TV',
        subject: 'Tělesná výchova',
        subjectId: '106',
        completion: 'záp',
      },
    ],
  };
}

export function getDemoExamDetail(id: string): ExamDetail {
  const item = getDemoExamCatalog().find((e) => e.id === id);
  return {
    id,
    subject: item ? `${item.code} ${item.subject}` : `Termín #${id}`,
    date: item?.dateRaw ?? '18.12.2026 10:00',
    duration: '90 minut',
    room: item?.room ?? 'Q01 (ČP)',
    teacher: item?.teacher ?? 'doc. Ing. Petr Dvořák, Ph.D.',
    kind: item?.kind ?? 'zkouška',
    capacity: item?.capacityRaw ?? '25/40',
    note: 'S sebou ISIC kartu a psací potřeby. Kalkulačka ani mobilní telefon nejsou povoleny.',
    requirements: 'Podmínkou účasti je získaný zápočet z předmětu (min. 25 bodů ze cvičení).',
  };
}

const DEMO_PASS_RATES: Record<string, SubjectPassRateBadge> = {
  'EBC-ALG': { passPercent: 64, total: 155, passed: 99, failed: 56, periodLabel: 'ZS 2025/2026 - PEF' },
  'EBC-DBS': { passPercent: 52, total: 180, passed: 94, failed: 86, periodLabel: 'ZS 2025/2026 - PEF' },
  'EBC-WEB': { passPercent: 89, total: 142, passed: 126, failed: 16, periodLabel: 'ZS 2025/2026 - PEF' },
  'EBC-OS': { passPercent: 71, total: 138, passed: 98, failed: 40, periodLabel: 'ZS 2025/2026 - PEF' },
  'EBC-MAT2': { passPercent: 43, total: 210, passed: 90, failed: 120, periodLabel: 'ZS 2025/2026 - PEF' },
};

export function getDemoPassRates(codes?: string[]): SubjectPassRatesMap {
  if (!codes || codes.length === 0) return { ...DEMO_PASS_RATES };
  const out: SubjectPassRatesMap = {};
  for (const c of codes) {
    const k = c.trim().toUpperCase();
    out[k] = DEMO_PASS_RATES[k] ?? null;
  }
  return out;
}

export function getDemoSubjects(): SubjectsPayload {
  return {
    fetchedAt: new Date().toISOString(),
    period: 'ZS 2026/2027 - PEF',
    study: 'PEF B-OAI prez [sem 3, roč 2]',
    periods: [
      { id: '245', label: 'ZS 2026/2027 - PEF', active: true },
      { id: '240', label: 'LS 2025/2026 - PEF', active: false },
      { id: '235', label: 'ZS 2025/2026 - PEF', active: false },
    ],
    stats: {
      studyType: 'Bakalářské',
      programme: 'Otevřená informatika',
      form: 'Prezenční',
      state: 'Aktivní',
      creditsRequired: 180,
      creditsEnrolledTotal: 92,
      creditsObtainedTotal: 74,
      periodEnrolled: 30,
      periodObtained: 12,
      periodAverage: 1.42,
    },
    subjects: [
      {
        id: '101',
        code: 'EBC-ALG',
        name: 'Algoritmizace a datové struktury',
        obligation: 'povinny',
        obligationLabel: 'Povinný',
        completionCode: 'zk',
        completion: 'zk',
        attempt: null,
        result: '',
        grade: null,
        resultDate: '',
        creditsObtained: null,
        creditsExpected: 6,
        folderId: '701',
        hasContinuous: true,
        hasTests: true,
        hasAutoGrade: true,
        autoGradeAkce: '1',
        attendanceSummary: 'Přítomen 11×, nepřítomen 1×',
        passRate: DEMO_PASS_RATES['EBC-ALG'],
      },
      {
        id: '102',
        code: 'EBC-DBS',
        name: 'Databázové systémy',
        obligation: 'povinny',
        obligationLabel: 'Povinný',
        completionCode: 'zk',
        completion: 'zk',
        attempt: null,
        result: '',
        grade: null,
        resultDate: '',
        creditsObtained: null,
        creditsExpected: 6,
        folderId: '702',
        hasContinuous: true,
        hasTests: true,
        hasAutoGrade: false,
        autoGradeAkce: null,
        attendanceSummary: 'Přítomen 12×',
        passRate: DEMO_PASS_RATES['EBC-DBS'],
      },
      {
        id: '103',
        code: 'EBC-WEB',
        name: 'Vývoj webových aplikací',
        obligation: 'povinne-volitelny',
        obligationLabel: 'Povinně volitelný',
        completionCode: 'zk',
        completion: 'zk',
        attempt: 1,
        result: 'výborně (A)',
        grade: 'A',
        resultDate: '12.12.2026',
        creditsObtained: 6,
        creditsExpected: 6,
        folderId: '703',
        hasContinuous: true,
        hasTests: true,
        hasAutoGrade: false,
        autoGradeAkce: null,
        attendanceSummary: 'Přítomen 12×',
        passRate: DEMO_PASS_RATES['EBC-WEB'],
      },
      {
        id: '104',
        code: 'EBC-OS',
        name: 'Operační systémy',
        obligation: 'povinny',
        obligationLabel: 'Povinný',
        completionCode: 'zk',
        completion: 'zk',
        attempt: null,
        result: '',
        grade: null,
        resultDate: '',
        creditsObtained: null,
        creditsExpected: 6,
        folderId: '704',
        hasContinuous: true,
        hasTests: false,
        hasAutoGrade: false,
        autoGradeAkce: null,
        attendanceSummary: 'Přítomen 6×',
        passRate: DEMO_PASS_RATES['EBC-OS'],
      },
      {
        id: '105',
        code: 'EBC-MAT2',
        name: 'Matematika II',
        obligation: 'povinny',
        obligationLabel: 'Povinný',
        completionCode: 'zk',
        completion: 'zk',
        attempt: 1,
        result: 'velmi dobře (B)',
        grade: 'B',
        resultDate: '10.12.2026',
        creditsObtained: 6,
        creditsExpected: 6,
        folderId: '705',
        hasContinuous: true,
        hasTests: false,
        hasAutoGrade: false,
        autoGradeAkce: null,
        attendanceSummary: 'Přítomen 10×, nepřítomen 2×',
        passRate: DEMO_PASS_RATES['EBC-MAT2'],
      },
    ],
  };
}

export function getDemoSubjectDetail(subjectId: string): SubjectDetailPayload {
  const subj = getDemoSubjects().subjects.find((s) => s.id === subjectId);
  return {
    subjectId,
    folderId: subj?.folderId ?? '701',
    syllabus: {
      code: subj?.code ?? 'EBC-ALG',
      name: subj?.name ?? 'Algoritmizace a datové struktury',
      credits: `${subj?.creditsExpected ?? 6} ECTS`,
      completion: 'Zkouška + zápočet',
      garant: 'doc. Ing. Petr Dvořák, Ph.D.',
      teachers: ['doc. Ing. Petr Dvořák, Ph.D.', 'Ing. Marek Svoboda'],
      annotation:
        'Předmět pokrývá návrh efektivních algoritmů, asymptotickou složitost, dynamické datové struktury (stromy, grafy, haldy, hashovací tabulky) a optimalizační techniky.',
      objectives:
        'Student dokáže analyzovat časovou a paměťovou složitost algoritmu a zvolit vhodnou datovou strukturu pro reálný problém.',
      requirements:
        'Zápočet: min. 25 ze 40 bodů za průběžné úlohy a semestrální projekt. Zkouška: písemný test (60 bodů), celkem min. 50 bodů.',
      literature: 'Cormen et al.: Introduction to Algorithms (MIT Press).',
      isUrl: `https://is.mendelu.cz/auth/katalog/syllabus.pl?predmet=${subjectId};lang=cz`,
    },
    continuous: [
      {
        section: 'Archy ze cvičení — 2b-oi1',
        title: 'Průběžné bodování úloh',
        headers: ['Úloha 1', 'Úloha 2', 'Úloha 3', 'Projekt', 'Součet'],
        rows: [['8 / 10', '9 / 10', '7 / 10', '14 / 15', '38 / 45 b.']],
        lastModified: '14. 12. 2026',
      },
      {
        section: 'Zápočet',
        title: 'Udělení zápočtu',
        headers: ['Výsledek', 'Datum', 'Udělil'],
        rows: [['započteno', '14.12.2026', 'Ing. Marek Svoboda']],
      },
    ],
    tests: [
      {
        name: 'Průběžný e-test 1 — Složitost a řazení',
        points: '18,5',
        maxPoints: '20',
        interpretation: 'Splněno',
        successRate: '92,5 %',
        submittedAt: '18. 11. 2026 14:22',
        manager: 'Ing. Marek Svoboda',
      },
    ],
    passRate: {
      periodLabel: 'ZS 2025/2026 - PEF',
      isUrl: 'https://is.mendelu.cz/auth/student/hodnoceni.pl?lang=cz',
      summary: {
        total: 155,
        passed: 129,
        failed: 26,
        passPercent: 83,
        grades: [
          { label: 'A', count: 20, isFail: false },
          { label: 'B', count: 29, isFail: false },
          { label: 'C', count: 40, isFail: false },
          { label: 'D', count: 22, isFail: false },
          { label: 'E', count: 18, isFail: false },
          { label: 'F', count: 26, isFail: true },
        ],
      },
      headers: ['A', 'B', 'C', 'D', 'E', 'F'],
      rows: [
        { term: '1. pokus', values: { A: '18', B: '24', C: '31', D: '15', E: '12', F: '22' } },
        { term: '2. pokus', values: { A: '2', B: '5', C: '9', D: '7', E: '6', F: '4' } },
      ],
    },
  };
}

export function getDemoFolder(folderId: string): FolderPayload {
  const names: Record<string, string> = {
    '701': 'EBC-ALG — Algoritmizace a datové struktury',
    '702': 'EBC-DBS — Databázové systémy',
    '703': 'EBC-WEB — Vývoj webových aplikací',
    '704': 'EBC-OS — Operační systémy',
    '705': 'EBC-MAT2 — Matematika II',
    '7011': 'Přednášky (PDF)',
  };

  if (folderId === '7011') {
    return {
      folderId,
      title: names[folderId],
      total: 3,
      subfolders: [],
      files: [
        {
          name: '01_Asymptoticka_slozitost.pdf',
          comment: 'Úvodní přednáška — O, Ω, Θ notace',
          author: 'doc. Ing. Petr Dvořák, Ph.D.',
          date: '2026-09-22',
          modified: '2026-09-22',
          downloadPath: null,
          viewPath: null,
          mimeType: 'pdf',
        },
        {
          name: '02_Stromy_a_Haldy.pdf',
          comment: 'AVL, Red-Black stromy a binární halda',
          author: 'doc. Ing. Petr Dvořák, Ph.D.',
          date: '2026-10-12',
          modified: '2026-10-13',
          downloadPath: null,
          viewPath: null,
          mimeType: 'pdf',
        },
        {
          name: '03_Grafove_algoritmy.pptx',
          comment: 'BFS, DFS, Dijkstra, A*',
          author: 'doc. Ing. Petr Dvořák, Ph.D.',
          date: '2026-11-04',
          modified: '2026-11-05',
          downloadPath: null,
          viewPath: null,
          mimeType: 'pptx',
        },
      ],
    };
  }

  const perFolderFiles: Record<string, FolderFile[]> = {
    '701': [
      {
        name: 'Organizace_EBC-ALG_ZS2026.pdf',
        comment: 'Sylabus, harmonogram a požadavky na zápočet',
        author: 'Ing. Marek Svoboda',
        date: '2026-09-21',
        modified: '2026-09-21',
        downloadPath: null,
        viewPath: null,
        mimeType: 'pdf',
      },
      {
        name: 'Zadani_semestralniho_projektu_ALG.docx',
        comment: 'Specifikace grafového projektu vč. hodnotící rubriky',
        author: 'Ing. Marek Svoboda',
        date: '2026-10-15',
        modified: '2026-10-16',
        downloadPath: null,
        viewPath: null,
        mimeType: 'docx',
      },
      {
        name: 'Priklady_ke_zkousce_ALG_2026.zip',
        comment: 'Ukázkové úlohy + vzorová řešení složitosti',
        author: 'doc. Ing. Petr Dvořák, Ph.D.',
        date: '2026-12-02',
        modified: '2026-12-02',
        downloadPath: null,
        viewPath: null,
        mimeType: 'zip',
      },
    ],
    '702': [
      {
        name: 'DBS_01_Relacni_model_a_SQL.pdf',
        comment: 'Normální formy 1NF–BCNF a relační algebra',
        author: 'prof. Ing. Eva Procházková',
        date: '2026-09-25',
        modified: '2026-09-25',
        downloadPath: null,
        viewPath: null,
        mimeType: 'pdf',
      },
      {
        name: 'DBS_PostgreSQL_cviceni_skripty.zip',
        comment: 'Testovací databáze pro cvičení 1–10',
        author: 'Ing. Marek Svoboda',
        date: '2026-10-08',
        modified: '2026-10-08',
        downloadPath: null,
        viewPath: null,
        mimeType: 'zip',
      },
    ],
    '703': [
      {
        name: 'WEB_React_TypeScript_architektura.pdf',
        comment: 'Moderní SPA, stav a optimalizace výkonu',
        author: 'Ing. Lucie Králová, Ph.D.',
        date: '2026-10-01',
        modified: '2026-10-02',
        downloadPath: null,
        viewPath: null,
        mimeType: 'pdf',
      },
      {
        name: 'WEB_Kriteria_obhajoby_2026.pdf',
        comment: 'Checklist odevzdání semestrální práce',
        author: 'Ing. Lucie Králová, Ph.D.',
        date: '2026-11-20',
        modified: '2026-11-20',
        downloadPath: null,
        viewPath: null,
        mimeType: 'pdf',
      },
    ],
    '704': [
      {
        name: 'OS_Procesy_vlakna_synchronizace.pdf',
        comment: 'POSIX pthreads, mutexy a semafory',
        author: 'doc. RNDr. Tomáš Veselý',
        date: '2026-10-11',
        modified: '2026-10-11',
        downloadPath: null,
        viewPath: null,
        mimeType: 'pdf',
      },
    ],
    '705': [
      {
        name: 'MAT2_Sbirka_integraly_a_rady.pdf',
        comment: 'Řešené příklady ke zkoušce z Matematiky II',
        author: 'RNDr. Hana Němcová',
        date: '2026-11-05',
        modified: '2026-11-06',
        downloadPath: null,
        viewPath: null,
        mimeType: 'pdf',
      },
    ],
  };

  const selectedFiles = perFolderFiles[folderId] ?? perFolderFiles['701'];
  return {
    folderId,
    title: names[folderId] ?? `Studijní materiály #${folderId}`,
    total: selectedFiles.length,
    subfolders: folderId === '701' ? [{ id: '7011', name: 'Přednášky (PDF)' }] : [],
    files: selectedFiles,
  };
}

export function getDemoSubmissions(): SubmissionsPayload {
  const mon = getMondayOfCurrentWeek();
  const soon = addDays(mon, 2);
  const nextWeek = addDays(mon, 8);
  return {
    fetchedAt: new Date().toISOString(),
    open: [
      {
        id: '301',
        bucket: 'open',
        subject: 'EBC-DBS Databázové systémy',
        title: 'Semestrální projekt — SQL skripty a ER diagram',
        type: 'Odevzdávárna',
        assignedFor: 'Po 11.00-12.50 Q16 (cv.)',
        deadline: `${czDate(soon)} 23:59`,
        deadlineIso: `${soon}T23:59`,
        topic: 'Informační systém knihovny',
        filesCount: '0',
        points: '',
        isOpen: true,
        teacher: 'Ing. Marek Svoboda',
        instructions: 'Odevzdejte ZIP obsahující DDL, DML skripty a PDF s ER modelem.',
        detailUrl: null,
        uploadUrl: 'https://is.mendelu.cz/auth/student/odevzdavarny.pl?lang=cz',
      },
      {
        id: '302',
        bucket: 'open',
        subject: 'EBC-OS Operační systémy',
        title: 'Úloha 4 — Synchronizace vláken v C',
        type: 'Odevzdávárna',
        assignedFor: 'St 11.00-12.50 Q18 (cv., lichý)',
        deadline: `${czDate(nextWeek)} 23:59`,
        deadlineIso: `${nextWeek}T23:59`,
        topic: 'Producer-Consumer s mutexy',
        filesCount: '0',
        points: '',
        isOpen: true,
        teacher: 'Mgr. Filip Černý',
        instructions: 'Přiložte Makefile a zdrojový kód bez binárek.',
        detailUrl: null,
        uploadUrl: 'https://is.mendelu.cz/auth/student/odevzdavarny.pl?lang=cz',
      },
    ],
    submitted: [
      {
        id: '303',
        bucket: 'submitted',
        subject: 'EBC-WEB Vývoj webových aplikací',
        title: 'Finální webová aplikace + dokumentace',
        type: 'Odevzdávárna',
        assignedFor: 'Út 13.00-14.50 Q24 (cv.)',
        deadline: '10.12.2026 23:59',
        deadlineIso: '2026-12-10T23:59',
        topic: 'SPA aplikace v Reactu',
        filesCount: '2',
        points: '38 / 40',
        isOpen: false,
        teacher: 'Ing. Lucie Králová, Ph.D.',
        instructions: 'Skvělá práce, čistá architektura i responzivita.',
        detailUrl: null,
        uploadUrl: null,
      },
    ],
    closed: [
      {
        id: '304',
        bucket: 'closed',
        subject: 'EBC-ALG Algoritmizace a datové struktury',
        title: 'Úloha 1 — Časová složitost',
        type: 'Odevzdávárna',
        assignedFor: 'Čt 13.00-14.50 Q14 (cv.)',
        deadline: '15.10.2026 23:59',
        deadlineIso: '2026-10-15T23:59',
        topic: 'Benchmark řadicích algoritmů',
        filesCount: '1',
        points: '10 / 10',
        isOpen: false,
        teacher: 'Ing. Marek Svoboda',
        instructions: '',
        detailUrl: null,
        uploadUrl: null,
      },
    ],
  };
}

const DEMO_PEOPLE: PersonProfile[] = [
  {
    id: '501',
    name: 'doc. Ing. Petr Dvořák, Ph.D.',
    login: 'dvorak',
    email: 'petr.dvorak@mendelu.cz',
    phone: '+420 545 132 210',
    office: 'Q3.14 (Budova Q)',
    departments: ['Ústav informatiky (PEF)'],
    roles: ['Garant předmětu', 'Akademický pracovník'],
    consultationHours: 'Út 13:00–14:30, Čt 10:00–11:00',
    photoUrl: '',
    teamsUrl: 'https://teams.microsoft.com/l/chat/0/0?users=petr.dvorak@mendelu.cz',
    isUrl: 'https://is.mendelu.cz/lide/clovek.pl?id=501;lang=cz',
  },
  {
    id: '502',
    name: 'Ing. Marek Svoboda',
    login: 'svoboda',
    email: 'marek.svoboda@mendelu.cz',
    phone: '+420 545 132 245',
    office: 'Q3.08 (Budova Q)',
    departments: ['Ústav informatiky (PEF)'],
    roles: ['Odborný asistent'],
    consultationHours: 'Po 14:00–15:30 (po domluvě i Teams)',
    photoUrl: '',
    teamsUrl: 'https://teams.microsoft.com/l/chat/0/0?users=marek.svoboda@mendelu.cz',
    isUrl: 'https://is.mendelu.cz/lide/clovek.pl?id=502;lang=cz',
  },
  {
    id: '503',
    name: 'Ing. Lucie Králová, Ph.D.',
    login: 'kralova',
    email: 'lucie.kralova@mendelu.cz',
    phone: '+420 545 132 288',
    office: 'Q4.02 (Budova Q)',
    departments: ['Ústav informatiky (PEF)'],
    roles: ['Odborná asistentka'],
    consultationHours: 'St 10:00–11:30',
    photoUrl: '',
    teamsUrl: 'https://teams.microsoft.com/l/chat/0/0?users=lucie.kralova@mendelu.cz',
    isUrl: 'https://is.mendelu.cz/lide/clovek.pl?id=503;lang=cz',
  },
  {
    id: '504',
    name: 'doc. RNDr. Tomáš Veselý',
    login: 'vesely',
    email: 'tomas.vesely@mendelu.cz',
    phone: '+420 545 132 301',
    office: 'Q2.19 (Budova Q)',
    departments: ['Ústav informatiky (PEF)'],
    roles: ['Docent'],
    consultationHours: 'St 14:00–15:30',
    photoUrl: '',
    teamsUrl: 'https://teams.microsoft.com/l/chat/0/0?users=tomas.vesely@mendelu.cz',
    isUrl: 'https://is.mendelu.cz/lide/clovek.pl?id=504;lang=cz',
  },
];

export function searchDemoPeople(query: string): PersonSummary[] {
  const q = query.trim().toLowerCase();
  return DEMO_PEOPLE.filter(
    (p) =>
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.email.toLowerCase().includes(q) ||
      p.departments.some((d) => d.toLowerCase().includes(q))
  ).map((p) => ({
    id: p.id,
    name: p.name,
    role: p.roles[0] ?? '',
    department: p.departments[0] ?? '',
    email: p.email,
    photoUrl: '',
  }));
}

export function getDemoPerson(id: string): PersonProfile {
  return DEMO_PEOPLE.find((p) => p.id === id) ?? DEMO_PEOPLE[0];
}

export function getDemoExamClassmates(): ExamClassmate[] {
  return [
    { id: null, name: 'Bc. Tereza Kovářová', study: 'PEF B-OAI prez', registeredAt: '02.12.2026 08:01' },
    { id: null, name: 'Jakub Marek', study: 'PEF B-OAI prez', registeredAt: '02.12.2026 08:04' },
    { id: null, name: 'Michaela Horáková', study: 'PEF B-F prez', registeredAt: '03.12.2026 14:22' },
    { id: null, name: 'Ondřej Beneš', study: 'PEF B-OAI prez', registeredAt: '05.12.2026 19:10' },
  ];
}

export function getDemoNewDocuments(): NewDocumentsPayload {
  return {
    fetchedAt: new Date().toISOString(),
    unreadCount: 2,
    items: [
      {
        id: 'nd_1',
        folderId: '701',
        folderName: 'EBC-ALG Algoritmizace',
        name: 'Priklady_ke_zkousce_ALG_2026.zip',
        comment: 'Nová sada vzorových příkladů ke zkoušce',
        author: 'doc. Ing. Petr Dvořák, Ph.D.',
        addedAt: '16.12.2026 14:10',
        unread: true,
        downloadPath: null,
        viewPath: null,
        mimeType: 'zip',
      },
      {
        id: 'nd_2',
        folderId: '703',
        folderName: 'EBC-WEB Vývoj webových aplikací',
        name: 'WEB_Kriteria_obhajoby_2026.pdf',
        comment: 'Pokyny k ústní obhajobě projektu',
        author: 'Ing. Lucie Králová, Ph.D.',
        addedAt: '14.12.2026 09:35',
        unread: true,
        downloadPath: null,
        viewPath: null,
        mimeType: 'pdf',
      },
      {
        id: 'nd_3',
        folderId: '705',
        folderName: 'EBC-MAT2 Matematika II',
        name: 'MAT2_Sbirka_integraly_a_rady.pdf',
        comment: 'Doplněné příklady na řady',
        author: 'RNDr. Hana Němcová',
        addedAt: '10.12.2026 16:50',
        unread: false,
        downloadPath: null,
        viewPath: null,
        mimeType: 'pdf',
      },
    ],
  };
}

export function getDemoSubmissionDetail(id: string): SubmissionDetailPayload {
  return {
    id,
    meta: {
      Název: id === '303' ? 'Finální webová aplikace + dokumentace' : 'Semestrální projekt',
      Stav: id === '303' ? 'Odevzdáno a ohodnoceno' : 'Otevřená pro odevzdávání',
      Kvóta: '25 MB (zbývá 21,4 MB)',
    },
    files:
      id === '303' || id === '304'
        ? [
            {
              name: 'projekt-aplikace.zip',
              fileName: 'projekt-aplikace.zip',
              description: 'Zdrojové kódy React + TypeScript',
              size: '2,8 MB',
              uploadedAt: '09.12.2026 21:44',
              author: 'Jan Novák',
              downloadPath: null,
            },
            {
              name: 'dokumentace.pdf',
              fileName: 'dokumentace.pdf',
              description: 'Architektura a uživatelská příručka',
              size: '780 kB',
              uploadedAt: '09.12.2026 21:46',
              author: 'Jan Novák',
              downloadPath: null,
            },
          ]
        : [],
    feedback:
      id === '303'
        ? [
            {
              state: 'Ohodnoceno',
              when: '12.12.2026 11:20',
              by: 'Ing. Lucie Králová, Ph.D.',
              points: '38 / 40',
              comment: 'Výborná architektura, přehledné UI i kvalitní mobilní zobrazení. Drobná výtka k chybějícímu testu okrajových stavů.',
            },
          ]
        : [],
    isUrl: 'https://is.mendelu.cz/auth/student/odevzdavarny.pl?lang=cz',
  };
}

export function getDemoStudyPlan(): StudyPlanPayload {
  return {
    fetchedAt: new Date().toISOString(),
    creditsAcquired: 74,
    creditsRequired: 180,
    creditsMissing: 106,
    warnings: ['Doporučený průchod: chybí dokončit 3 povinné předměty aktuálního semestru.'],
    isUrl: 'https://is.mendelu.cz/auth/studijni/studijni_povinnosti.pl?lang=cz',
    blocks: [
      {
        id: 'b_mand',
        title: 'Skupina předmětů povinných',
        category: 'mandatory',
        fulfilled: false,
        statusText: 'NESPLNĚNA — probíhá studium',
        creditsAcquired: 54,
        creditsRequired: 132,
        items: [
          {
            code: 'EBC-MAT2',
            name: 'Matematika II',
            subjectId: '105',
            completion: 'zk',
            credits: 6,
            enrolled: 'ZS 26/27',
            status: 'fulfilled',
            statusRaw: 'SPLNĚNO (10.12.2026)',
          },
          {
            code: 'EBC-ALG',
            name: 'Algoritmizace a datové struktury',
            subjectId: '101',
            completion: 'zk',
            credits: 6,
            enrolled: 'ZS 26/27',
            status: 'enrolled',
            statusRaw: 'ZAPSÁNO',
          },
          {
            code: 'EBC-DBS',
            name: 'Databázové systémy',
            subjectId: '102',
            completion: 'zk',
            credits: 6,
            enrolled: 'ZS 26/27',
            status: 'enrolled',
            statusRaw: 'ZAPSÁNO',
          },
          {
            code: 'EBC-OS',
            name: 'Operační systémy',
            subjectId: '104',
            completion: 'zk',
            credits: 6,
            enrolled: 'ZS 26/27',
            status: 'enrolled',
            statusRaw: 'ZAPSÁNO',
          },
        ],
      },
      {
        id: 'b_elec',
        title: 'Skupina předmětů povinně volitelných (min. 30 kr.)',
        category: 'elective_group',
        fulfilled: false,
        statusText: 'Získáno 14 / 30 kr.',
        creditsAcquired: 14,
        creditsRequired: 30,
        items: [
          {
            code: 'EBC-WEB',
            name: 'Vývoj webových aplikací',
            subjectId: '103',
            completion: 'zk',
            credits: 6,
            enrolled: 'ZS 26/27',
            status: 'fulfilled',
            statusRaw: 'SPLNĚNO (12.12.2026)',
          },
        ],
      },
      {
        id: 'b_opt',
        title: 'Volitelné předměty za celé studium (min. 18 kr.)',
        category: 'optional',
        fulfilled: false,
        statusText: 'Získáno 6 / 18 kr.',
        creditsAcquired: 6,
        creditsRequired: 18,
        items: [
          {
            code: 'AGRTSP',
            name: 'Agroturistika speciální',
            subjectId: null,
            completion: 'zk',
            credits: 6,
            enrolled: 'LS 25/26',
            status: 'fulfilled',
            statusRaw: 'SPLNĚNO (28.05.2026)',
          },
        ],
      },
    ],
  };
}

export function getDemoThesis(): ThesisPayload {
  return {
    fetchedAt: new Date().toISOString(),
    hasThesis: true,
    type: 'Bakalářská práce',
    title: 'Moderní progresivní webové rozhraní pro univerzitní informační systém',
    registrationState: 'Přihlášen na téma (schváleno)',
    topicState: 'Rozpracováno',
    supervisor: 'Ing. Lucie Králová, Ph.D.',
    supervisorId: '503',
    department: 'Ústav informatiky (PEF)',
    mode: 'Standardní zadání',
    abstract:
      'Cílem bakalářské práce je navrhnout a implementovat rychlé, mobilně přívětivé webové rozhraní (PWA) pro studenty vysoké školy s důrazem na přehlednost rozvrhu, přihlašování na zkoušky a studijní analytiku.',
    isUrl: 'https://is.mendelu.cz/auth/student/zp_temata.pl?zaverecne=1;moje=1;lang=cz',
    topicsListUrl: 'https://is.mendelu.cz/auth/student/zp_temata.pl?zaverecne=1;seznam=1;lang=cz',
  };
}

export function getDemoRegistrationPreview(): RegistrationPreviewPayload {
  return {
    fetchedAt: new Date().toISOString(),
    windows: [
      { label: 'PEF — Předregistrace LS 2026/2027', range: '18. 01. 2027 08:00 – 29. 01. 2027 23:59' },
      { label: 'PEF — Změny v zápisu LS 2026/2027', range: '08. 02. 2027 08:00 – 21. 02. 2027 23:59' },
    ],
    items: getDemoSubjects().subjects.map((s) => ({
      code: s.code,
      name: s.name,
      subjectId: s.id,
      faculty: 'PEF',
      obligation: s.obligationLabel,
      completion: s.completionCode,
      credits: String(s.creditsExpected ?? 6),
      state: 'Zapsáno',
      capacity: '40 / 45',
    })),
    isUrl: 'https://is.mendelu.cz/auth/student/registrace.pl?lang=cz',
  };
}

export function getDemoDashboardExtras(): DashboardExtrasPayload {
  const docs = getDemoNewDocuments();
  return {
    fetchedAt: new Date().toISOString(),
    alerts: [
      {
        id: 'demo_a1',
        title: 'Zkouškové období ZS 2026/2027',
        description: 'Nezapomeň si včas zkontrolovat vypsané termíny zkoušek a zápočty v záznamníku učitele.',
        href: null,
        kind: 'info',
      },
    ],
    unreadDocsCount: docs.unreadCount,
    recentDocs: docs.items,
    unreadMailCount: 0,
  };
}

export function getDemoCertificates(session: ProxySession): CertificatesPayload {
  if (!session.demoState) session.demoState = { registeredIds: new Set(['9001']) };
  if (!session.demoState.certificates) {
    session.demoState.certificates = [
      {
        id: 'demo_cert_init',
        title: 'Potvrzení o studiu — elektronicky zpečetěné (CZ)',
        createdAt: '21.09.2026 09:15',
        validUntil: '21.09.2027',
        sealed: true,
        downloadPath: '/api/admin/certificates/generated/demo_confirm_cz',
        mimeType: 'pdf',
      },
    ];
  }
  return {
    fetchedAt: new Date().toISOString(),
    items: session.demoState.certificates,
    printIsUrl: 'https://is.mendelu.cz/auth/student/tisk_dokumentu.pl?lang=cz',
    storageIsUrl: 'https://is.mendelu.cz/auth/uloziste/index.pl?rezim=2;lang=cz',
  };
}

export function addDemoGeneratedCertificate(
  session: ProxySession,
  kind: CertificateKind
): { cert: StoredCertificate; payload: CertificatesPayload } {
  const base = getDemoCertificates(session);
  const now = new Date();
  const dateStr = `${String(now.getDate()).padStart(2, '0')}.${String(now.getMonth() + 1).padStart(2, '0')}.${now.getFullYear()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const labels: Record<CertificateKind, string> = {
    confirm_cz: 'Potvrzení o studiu — elektronicky zpečetěné (CZ)',
    confirm_en: 'Confirmation of Study — electronically sealed (EN)',
    transcript_cz: 'Přehled výsledků studia — elektronicky zpečetěný (CZ)',
    classic_pdf: 'Potvrzení o studiu — klasické tiskové PDF',
  };
  const token = `demo_${kind}_${Date.now()}`;
  const cert: StoredCertificate = {
    id: token,
    title: labels[kind],
    createdAt: dateStr,
    validUntil: `${now.getDate()}.${now.getMonth() + 1}.${now.getFullYear() + 1}`,
    sealed: kind !== 'classic_pdf',
    downloadPath: `/api/admin/certificates/generated/${token}`,
    mimeType: 'pdf',
  };
  session.demoState!.certificates = [cert, ...(base.items ?? [])];
  return {
    cert,
    payload: {
      ...base,
      fetchedAt: new Date().toISOString(),
      items: session.demoState!.certificates,
    },
  };
}

/** Builds a clean, valid minimal 1-page PDF document for demo previews & downloads */
export function buildDemoCertificatePdf(kind: string): Buffer {
  const isEn = kind.includes('confirm_en');
  const title = isEn ? 'CONFIRMATION OF STUDY - MENDELU (DEMO)' : 'POTVRZENI O STUDIU - MENDELU (UKAZKA)';
  const line1 = isEn ? 'Student: Jan Novak (ID 999001)' : 'Student: Jan Novak (ID 999001)';
  const line2 = isEn
    ? 'Programme: Open Informatics (Bachelor, Full-time, Active)'
    : 'Program: Otevrena informatika (Bakalarske, Prezencni, Aktivni)';
  const line3 = isEn
    ? 'Academic year: 2026/2027 - Faculty of Business and Economics'
    : 'Akademicky rok: 2026/2027 - Provozne ekonomicka fakulta';
  const stream = [
    'BT',
    '/F1 18 Tf',
    '50 760 Td',
    `(${title}) Tj`,
    '/F1 12 Tf',
    '0 -40 Td',
    `(${line1}) Tj`,
    '0 -22 Td',
    `(${line2}) Tj`,
    '0 -22 Td',
    `(${line3}) Tj`,
    '0 -35 Td',
    '(Generated in Prehledny IS - Demo Mode) Tj',
    'ET',
  ].join('\n');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += obj;
  }
  const xrefStart = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

export function getDemoFinance(): FinancePayload {
  return {
    fetchedAt: new Date().toISOString(),
    financingCodes: [{ code: 'Státní rozpočet — standardní doba studia (bez poplatku)', from: '01.09.2025', to: '—' }],
    fees: [],
    stipends: [
      { title: 'Ubytovací stipendium — podzimní splátka', amount: '4 800 Kč', paidAt: '15.11.2026', period: 'ZS 2026/2027' },
      { title: 'Prospěchové stipendium PEF', amount: '6 000 Kč', paidAt: '25.10.2026', period: 'ZS 2026/2027' },
    ],
    isUrl: 'https://is.mendelu.cz/auth/student/financovani.pl?lang=cz',
  };
}

export function getDemoAcademicTimeline(): AcademicTimelinePayload {
  return {
    fetchedAt: new Date().toISOString(),
    periodLabel: 'ZS 2026/2027 — PEF',
    isUrl: 'https://is.mendelu.cz/auth/student/harmonogram.pl?fakulta=2;lang=cz',
    milestones: [
      {
        label: 'Výuková část zimního semestru',
        dateRange: '21. 9. 2026 – 20. 12. 2026',
        startIso: '2026-09-21',
        endIso: '2026-12-20',
        isCurrent: false,
        isPast: true,
        isNext: false,
      },
      {
        label: 'Vánoční prázdniny',
        dateRange: '21. 12. 2026 – 1. 1. 2027',
        startIso: '2026-12-21',
        endIso: '2027-01-01',
        isCurrent: true,
        isPast: false,
        isNext: false,
      },
      {
        label: 'Zkouškové období ZS 2026/2027',
        dateRange: '2. 1. 2027 – 7. 2. 2027',
        startIso: '2027-01-02',
        endIso: '2027-02-07',
        isCurrent: false,
        isPast: false,
        isNext: true,
      },
      {
        label: 'Předregistrace předmětů na LS 2026/2027',
        dateRange: '18. 1. 2027 – 29. 1. 2027',
        startIso: '2027-01-18',
        endIso: '2027-01-29',
        isCurrent: false,
        isPast: false,
        isNext: false,
      },
      {
        label: 'Zahájení výuky letního semestru',
        dateRange: '15. 2. 2027 – 16. 5. 2027',
        startIso: '2027-02-15',
        endIso: '2027-05-16',
        isCurrent: false,
        isPast: false,
        isNext: false,
      },
    ],
  };
}
