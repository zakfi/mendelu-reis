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
  waitingListUrl?: string | null;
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

export interface ExamClassmate {
  id: string | null;
  name: string;
  study: string;
  registeredAt: string;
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

export interface SubjectPassRateBadge {
  passPercent: number;
  total: number;
  passed: number;
  failed: number;
  periodLabel: string;
}

export type SubjectPassRatesMap = Record<string, SubjectPassRateBadge | null>;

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
  passRate?: SubjectPassRateBadge | null;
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

// ---------- Studium Hub: Study Plan, Thesis, Registration ----------

export type PlanItemStatus = 'fulfilled' | 'enrolled' | 'unfulfilled' | 'unregistered';

export interface StudyPlanSubject {
  code: string;
  name: string;
  subjectId: string | null;
  completion: string;
  credits: number | null;
  enrolled: string;
  status: PlanItemStatus;
  statusRaw: string;
}

export interface StudyPlanBlock {
  id: string;
  title: string;
  category: 'mandatory' | 'elective_group' | 'optional' | 'semester' | 'other';
  fulfilled: boolean;
  statusText: string;
  creditsAcquired: number | null;
  creditsRequired: number | null;
  items: StudyPlanSubject[];
}

export interface StudyPlanPayload {
  fetchedAt: string;
  creditsAcquired: number | null;
  creditsRequired: number | null;
  creditsMissing: number | null;
  warnings: string[];
  blocks: StudyPlanBlock[];
  isUrl: string;
}

export interface ThesisPayload {
  fetchedAt: string;
  hasThesis: boolean;
  type: string;
  title: string;
  registrationState: string;
  topicState: string;
  supervisor: string;
  supervisorId: string | null;
  department: string;
  mode: string;
  abstract: string;
  isUrl: string;
  topicsListUrl: string;
}

export interface RegistrationPreviewRow {
  code: string;
  name: string;
  subjectId: string | null;
  faculty: string;
  obligation: string;
  completion: string;
  credits: string;
  state: string;
  capacity: string;
}

export interface RegistrationPreviewPayload {
  fetchedAt: string;
  windows: { label: string; range: string }[];
  items: RegistrationPreviewRow[];
  isUrl: string;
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

export interface NewDocumentItem {
  id: string;
  folderId: string | null;
  folderName: string;
  name: string;
  comment: string;
  author: string;
  addedAt: string;
  unread: boolean;
  downloadPath: string | null;
  viewPath: string | null;
  mimeType: string;
}

export interface NewDocumentsPayload {
  fetchedAt: string;
  unreadCount: number;
  items: NewDocumentItem[];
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

export interface SubmissionUploadedFile {
  name: string;
  fileName: string;
  description: string;
  size: string;
  uploadedAt: string;
  author: string;
  downloadPath: string | null;
}

export interface SubmissionFeedbackRow {
  state: string;
  when: string;
  by: string;
  points: string;
  comment: string;
}

export interface SubmissionDetailPayload {
  id: string;
  meta: Record<string, string>;
  files: SubmissionUploadedFile[];
  feedback: SubmissionFeedbackRow[];
  isUrl: string;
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

// ---------- Dashboard (Přehled) & Administration (Administrativa / Potvrzení o studiu) ----------

export interface PortalAlert {
  id: string;
  title: string;
  description: string;
  href: string | null;
  kind: 'warning' | 'info';
}

export interface DashboardExtrasPayload {
  fetchedAt: string;
  alerts: PortalAlert[];
  unreadDocsCount: number;
  recentDocs: NewDocumentItem[];
  unreadMailCount: number;
}

export type CertificateKind = 'confirm_cz' | 'confirm_en' | 'transcript_cz' | 'classic_pdf';

export interface StoredCertificate {
  id: string;
  title: string;
  createdAt: string;
  validUntil: string;
  sealed: boolean;
  downloadPath: string;
  mimeType: string;
}

export interface CertificatesPayload {
  fetchedAt: string;
  items: StoredCertificate[];
  printIsUrl: string;
  storageIsUrl: string;
}

export interface GenerateCertificateResponse {
  ok: boolean;
  message: string;
  directDownloadPath?: string | null;
  certificates: CertificatesPayload;
}

export interface FeeRecord {
  status: string;
  account: string;
  variableSymbol: string;
  specificSymbol: string;
  dueDate: string;
  type: string;
  amount: string;
  paid: string;
}

export interface StipendRecord {
  title: string;
  amount: string;
  paidAt: string;
  period: string;
}

export interface FinancePayload {
  fetchedAt: string;
  financingCodes: { code: string; from: string; to: string }[];
  fees: FeeRecord[];
  stipends: StipendRecord[];
  isUrl: string;
}

export interface AcademicMilestone {
  label: string;
  dateRange: string;
  startIso: string | null;
  endIso: string | null;
  isCurrent: boolean;
  isPast: boolean;
  isNext: boolean;
}

export interface AcademicTimelinePayload {
  fetchedAt: string;
  periodLabel: string;
  milestones: AcademicMilestone[];
  isUrl: string;
}

// ---------- Alerts (Hlídač zkoušek a upozornění) ----------

export interface AlertPrefs {
  /** Submission deadlines, registration/unregistration closing, exam tomorrow */
  deadlines: boolean;
  /** New grades and continuous assessment points */
  grades: boolean;
}

export interface ExamWatch {
  id: string;
  /** null = the subject has no term yet, watch for the first one */
  termId: string | null;
  code: string;
  subject: string;
  dateRaw: string;
}

export interface AlertsStatus {
  /** Server holds a subscription for this student (on any device) */
  enabled: boolean;
  demo: boolean;
  vapidPublicKey: string;
  /** false = server may sleep and forget, so background checks are best-effort only */
  reliable: boolean;
  /** IS signed the background session out; student has to sign in again */
  expired: boolean;
  lastCheckedAt: string | null;
  prefs: AlertPrefs;
  watches: ExamWatch[];
}
