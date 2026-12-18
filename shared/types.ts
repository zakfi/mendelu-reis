// Shared TypeScript models between Node proxy server and React PWA frontend

export interface StudyInfo {
  studiumId: string;
  obdobiId: string;
  faculty: string;
  programme: string;
  periodLabel: string;
  state: string;
  active: boolean;
}

export interface UserSessionInfo {
  authenticated: boolean;
  demo: boolean;
  personId: string;
  name: string;
  login?: string;
  studyLabel: string;
  activeStudy: StudyInfo;
  studies: StudyInfo[];
  photoUrl: string | null;
}

export interface LoginResponse {
  status: 'ok' | 'twofa_required' | 'error';
  user?: UserSessionInfo;
  twoFactorType?: 'sms' | 'totp' | 'unknown';
  authId?: string;
  message?: string;
}

// ---------- Schedule (Rozvrh) ----------

export type LessonType = 'lecture' | 'seminar' | 'exam' | 'other';

export interface ScheduleEvent {
  id: string;
  date: string; // YYYY-MM-DD
  dayOfWeek: number; // 1=Mon .. 7=Sun
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  subjectId: string | null;
  subjectCode: string;
  subjectName: string;
  faculty: string;
  actionLabel: string; // Přednáška, Cvičení, Seminář, Zkouška...
  type: LessonType;
  room: string;
  roomId: string | null;
  teacher: string;
  teacherId: string | null;
  restriction: string;
  capacity: string;
  notes: string[];
  examTermId?: string;
}

export interface TeachingWeek {
  weekNumber: number;
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD
  parity: 'odd' | 'even' | 'unknown';
  label: string;
}

export interface SchedulePayload {
  fetchedAt: string;
  validRange: string;
  lastModified: string;
  periodLabel: string;
  events: ScheduleEvent[];
  weeks: TeachingWeek[];
}

// ---------- Exams (Zkoušky) ----------

export type ExamSection = 'registered' | 'available' | 'blocked';
export type ExamTermType = 'regular' | 'resit1' | 'resit2' | 'mandatory' | 'other';

export interface OneClickLink {
  action: 'register' | 'unregister';
  url: string;
}

export interface ExamTerm {
  id: string;
  section: ExamSection;
  code: string;
  subject: string;
  subjectId: string | null;
  period: string;
  dateRaw: string;
  startIso: string | null; // YYYY-MM-DDTHH:MM
  room: string;
  roomId: string | null;
  kind: string; // zkouška, zápočet - průběžný, ...
  teacher: string;
  teacherId: string | null;
  registeredCount: number | null;
  capacity: number | null;
  capacityRaw: string;
  termType: ExamTermType;
  termTypeLabel: string;
  regFrom: string;
  regTo: string;
  unregTo: string;
  clash: boolean;
  waitingList: boolean;
  completed: boolean;
  hasInfo: boolean;
  hasReason: boolean;
  oneClick: OneClickLink | null;
  isAppUrl: string;
}

export interface ExamHistoryItem {
  code: string;
  subject: string;
  dateRaw: string;
  kind: string;
  teacher: string;
  result: string;
  room: string;
}

export interface SubjectWithoutTerm {
  code: string;
  subject: string;
  subjectId: string | null;
  completion: string;
}

export interface ExamsPayload {
  fetchedAt: string;
  studiumId: string;
  obdobiId: string;
  registered: ExamTerm[];
  available: ExamTerm[];
  blocked: ExamTerm[];
  history: ExamHistoryItem[];
  withoutTerms: SubjectWithoutTerm[];
}

export interface ExamDetail {
  id: string;
  subject: string;
  date: string;
  duration: string;
  room: string;
  teacher: string;
  kind: string;
  note: string;
  capacity: string;
  requirements: string;
}

export interface ExamRegistrationResult {
  status: 'done' | 'failed' | 'stale' | 'expired' | 'unverified';
  message: string;
  isMessage?: string;
  exams?: ExamsPayload;
}

// ---------- Subjects & Grades (Předměty & Známky) ----------

export type CompletionType = 'zk' | 'zap' | 'zak' | 'kz' | 'other';
export type ObligationType = 'povinny' | 'povinne-volitelny' | 'volitelny' | 'unknown';

export interface SubjectRow {
  id: string;
  code: string;
  name: string;
  obligation: ObligationType;
  obligationLabel: string;
  completionCode: string;
  completion: CompletionType;
  attempt: number | null;
  result: string;
  grade: string | null;
  resultDate: string;
  creditsObtained: number | null;
  creditsExpected: number | null;
  folderId: string | null;
  hasContinuous: boolean;
  hasTests: boolean;
  hasAutoGrade: boolean;
  autoGradeAkce: string | null;
  attendanceSummary: string;
}

export interface StudyOverviewStats {
  studyType: string;
  programme: string;
  form: string;
  state: string;
  creditsRequired: number | null;
  creditsEnrolledTotal: number | null;
  creditsObtainedTotal: number | null;
  periodEnrolled: number | null;
  periodObtained: number | null;
  periodAverage: number | null;
}

export interface PeriodOption {
  id: string;
  label: string;
  active: boolean;
}

export interface SubjectsPayload {
  fetchedAt: string;
  period: string;
  study: string;
  periods: PeriodOption[];
  stats: StudyOverviewStats;
  subjects: SubjectRow[];
}

export interface ContinuousSheet {
  section: string;
  title: string;
  headers: string[];
  rows: string[][];
  emptyMessage?: string;
  lastModified?: string;
}

export interface ETestResult {
  name: string;
  points: string;
  maxPoints: string;
  interpretation: string;
  successRate: string;
  submittedAt: string;
  manager: string;
}

export interface SyllabusInfo {
  code: string;
  name: string;
  faculty?: string;
  department?: string;
  semester?: string;
  credits: string;
  completion: string;
  garant: string;
  teachers: string[];
  annotation: string;
  objectives: string;
  requirements: string;
  literature: string;
  isUrl: string;
}

export interface PassRateRow {
  term: string;
  values: Record<string, string>;
}

export interface PassRateSummary {
  total: number;
  passed: number;
  failed: number;
  passPercent: number | null;
  grades: { label: string; count: number; isFail: boolean }[];
}

export interface SubjectDetailPayload {
  subjectId: string;
  syllabus: SyllabusInfo | null;
  continuous: ContinuousSheet[];
  tests: ETestResult[];
  folderId: string | null;
  passRate: {
    periodLabel?: string;
    isUrl?: string;
    summary?: PassRateSummary;
    headers: string[];
    rows: PassRateRow[];
  } | null;
}

// ---------- Files (Soubory / dok_server) ----------

export interface FolderFile {
  name: string;
  comment: string;
  author: string;
  date: string | null;
  modified: string | null;
  downloadPath: string | null;
  viewPath: string | null;
  mimeType: string;
  attachmentOf?: string;
}

export interface FolderSubfolder {
  id: string;
  name: string;
}

export interface FolderPayload {
  folderId: string;
  title: string;
  total: number | null;
  files: FolderFile[];
  subfolders: FolderSubfolder[];
}

// ---------- Submissions (Odevzdávárny) ----------

export type SubmissionBucket = 'open' | 'submitted' | 'closed';

export interface SubmissionItem {
  id: string;
  bucket: SubmissionBucket;
  subject: string;
  title: string;
  type: string;
  assignedFor: string;
  deadline: string;
  deadlineIso: string | null;
  topic: string;
  filesCount: string;
  points: string;
  isOpen: boolean;
  teacher: string;
  instructions: string;
  detailUrl: string | null;
  uploadUrl: string | null;
}

export interface SubmissionsPayload {
  fetchedAt: string;
  open: SubmissionItem[];
  submitted: SubmissionItem[];
  closed: SubmissionItem[];
}

// ---------- People (Lidé) ----------

export interface PersonSummary {
  id: string;
  name: string;
  role: string;
  department: string;
  email: string;
  photoUrl: string;
}

export interface PersonProfile {
  id: string;
  name: string;
  login: string;
  email: string;
  phone: string;
  office: string;
  departments: string[];
  roles: string[];
  consultationHours: string;
  photoUrl: string;
  teamsUrl: string | null;
  isUrl: string;
}
