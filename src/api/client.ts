import type {
  AcademicTimelinePayload,
  AlertPrefs,
  AlertsStatus,
  CertificateKind,
  CertificatesPayload,
  DashboardExtrasPayload,
  ExamClassmate,
  ExamDetail,
  ExamRegistrationResult,
  ExamsPayload,
  FinancePayload,
  FolderPayload,
  GenerateCertificateResponse,
  LoginResponse,
  NewDocumentsPayload,
  PersonProfile,
  PersonSummary,
  RegistrationPreviewPayload,
  SchedulePayload,
  StudyPlanPayload,
  SubjectDetailPayload,
  SubjectPassRatesMap,
  SubjectsPayload,
  SubmissionDetailPayload,
  SubmissionsPayload,
  ThesisPayload,
  UserSessionInfo,
} from '@shared/types';
import { trackRequest } from '@/lib/connection';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** One exam term, or a whole subject that has no term yet */
export type WatchTarget = { termId: string } | { code: string; subject: string };

type UnauthorizedListener = () => void;
let onUnauthorized: UnauthorizedListener | null = null;

export function setUnauthorizedHandler(fn: UnauthorizedListener | null): void {
  onUnauthorized = fn;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await trackRequest(() => fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  })).catch(() => {
    throw new ApiError('Nepodařilo se spojit se serverem. Zkontroluj připojení.', 0);
  });

  if (res.status === 401 && !url.startsWith('/api/auth/')) {
    onUnauthorized?.();
  }

  let body: unknown = null;
  const ct = res.headers.get('content-type') ?? '';
  if (ct.includes('application/json')) {
    body = await res.json();
  } else {
    body = await res.text();
  }

  if (!res.ok) {
    const msg =
      typeof body === 'object' && body && 'message' in body
        ? String((body as { message: unknown }).message)
        : `Chyba požadavku (HTTP ${res.status})`;
    throw new ApiError(msg, res.status);
  }
  return body as T;
}

export const api = {
  // Auth
  me: () => request<UserSessionInfo | { authenticated: false }>('/api/auth/me'),
  login: (payload: { login?: string; password?: string; twoFaCode?: string }) =>
    request<LoginResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  loginWithCookie: (uisAuth: string) =>
    request<LoginResponse>('/api/auth/cookie', {
      method: 'POST',
      body: JSON.stringify({ uisAuth }),
    }),
  enterDemo: () =>
    request<LoginResponse>('/api/auth/demo', {
      method: 'POST',
    }),
  switchStudy: (studiumId: string, obdobiId?: string) =>
    request<UserSessionInfo>('/api/auth/study', {
      method: 'POST',
      body: JSON.stringify({ studiumId, obdobiId }),
    }),
  refreshCache: () =>
    request<{ ok: boolean }>('/api/auth/refresh-cache', { method: 'POST' }),
  logout: () =>
    request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  // Schedule
  getSchedule: (refresh = false) =>
    request<SchedulePayload>(`/api/schedule${refresh ? '?refresh=1' : ''}`),

  // Exams
  getExams: (refresh = false, extras = false) => {
    const qs = new URLSearchParams();
    if (refresh) qs.set('refresh', '1');
    if (extras) qs.set('extras', '1');
    const q = qs.toString();
    return request<ExamsPayload>(`/api/exams${q ? `?${q}` : ''}`);
  },
  getExamDetail: (id: string) =>
    request<ExamDetail>(`/api/exams/${encodeURIComponent(id)}/detail`),
  getExamClassmates: (id: string) =>
    request<{ classmates: ExamClassmate[] }>(`/api/exams/${encodeURIComponent(id)}/classmates`),
  getExamReason: (id: string) =>
    request<{ reasons: string[] }>(`/api/exams/${encodeURIComponent(id)}/reason`),
  registerExam: (id: string, url: string) =>
    request<ExamRegistrationResult>(`/api/exams/${encodeURIComponent(id)}/register`, {
      method: 'POST',
      body: JSON.stringify({ url }),
    }),
  unregisterExam: (id: string, url: string) =>
    request<ExamRegistrationResult>(`/api/exams/${encodeURIComponent(id)}/unregister`, {
      method: 'POST',
      body: JSON.stringify({ url }),
    }),

  // Subjects & Studium Hub
  getSubjects: (opts?: { obdobi?: string; refresh?: boolean }) => {
    const qs = new URLSearchParams();
    if (opts?.obdobi) qs.set('obdobi', opts.obdobi);
    if (opts?.refresh) qs.set('refresh', '1');
    const q = qs.toString();
    return request<SubjectsPayload>(`/api/subjects${q ? `?${q}` : ''}`);
  },
  getSubjectPassRates: (codes: string[]) =>
    request<SubjectPassRatesMap>(
      `/api/subjects/pass-rates?codes=${encodeURIComponent(codes.join(','))}`
    ),
  getSubjectDetail: (id: string, refresh = false) =>
    request<SubjectDetailPayload>(
      `/api/subjects/${encodeURIComponent(id)}/detail${refresh ? '?refresh=1' : ''}`
    ),
  getStudyPlan: (refresh = false) =>
    request<StudyPlanPayload>(`/api/subjects/plan${refresh ? '?refresh=1' : ''}`),
  getThesis: (refresh = false) =>
    request<ThesisPayload>(`/api/subjects/thesis${refresh ? '?refresh=1' : ''}`),
  getRegistrationPreview: (refresh = false) =>
    request<RegistrationPreviewPayload>(`/api/subjects/registration${refresh ? '?refresh=1' : ''}`),

  // Files
  getFolder: (id: string, refresh = false) =>
    request<FolderPayload>(`/api/files/folder/${encodeURIComponent(id)}${refresh ? '?refresh=1' : ''}`),
  getNewDocuments: (refresh = false) =>
    request<NewDocumentsPayload>(`/api/files/new${refresh ? '?refresh=1' : ''}`),
  fileDownloadUrl: (path: string, inline = false) => {
    if (path.startsWith('/api/')) {
      const sep = path.includes('?') ? '&' : '?';
      return inline ? `${path}${sep}inline=1` : path;
    }
    return `/api/files/download?path=${encodeURIComponent(path)}${inline ? '&inline=1' : ''}`;
  },

  // Submissions
  getSubmissions: (refresh = false) =>
    request<SubmissionsPayload>(`/api/submissions${refresh ? '?refresh=1' : ''}`),
  getSubmissionDetail: (id: string, refresh = false) =>
    request<SubmissionDetailPayload>(
      `/api/submissions/${encodeURIComponent(id)}/detail${refresh ? '?refresh=1' : ''}`
    ),

  // People
  searchPeople: (q: string) =>
    request<{ results: PersonSummary[]; hint?: string }>(
      `/api/people/search?q=${encodeURIComponent(q)}`
    ),
  getPerson: (id: string) =>
    request<PersonProfile>(`/api/people/${encodeURIComponent(id)}`),

  // Alerts
  getAlerts: () => request<AlertsStatus>('/api/alerts'),
  subscribeAlerts: (payload: {
    subscription: PushSubscriptionJSON;
    prefs?: AlertPrefs;
    watches?: WatchTarget[];
  }) => request<AlertsStatus>('/api/alerts/subscribe', { method: 'POST', body: JSON.stringify(payload) }),
  unsubscribeAlerts: (endpoint: string) =>
    request<AlertsStatus>('/api/alerts/unsubscribe', {
      method: 'POST',
      body: JSON.stringify({ endpoint }),
    }),
  setAlertPrefs: (prefs: Partial<AlertPrefs>) =>
    request<AlertsStatus>('/api/alerts/prefs', { method: 'POST', body: JSON.stringify(prefs) }),
  addWatch: (target: WatchTarget) =>
    request<AlertsStatus>('/api/alerts/watch', { method: 'POST', body: JSON.stringify(target) }),
  removeWatch: (id: string) =>
    request<AlertsStatus>(`/api/alerts/watch/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  testAlert: (endpoint: string) =>
    request<{ ok: boolean }>('/api/alerts/test', {
      method: 'POST',
      body: JSON.stringify({ endpoint }),
    }),

  // Dashboard & Administration (Potvrzení o studiu, Stipendia, Harmonogram)
  getDashboardExtras: (refresh = false) =>
    request<DashboardExtrasPayload>(`/api/admin/dashboard${refresh ? '?refresh=1' : ''}`),
  getCertificates: (refresh = false) =>
    request<CertificatesPayload>(`/api/admin/certificates${refresh ? '?refresh=1' : ''}`),
  generateCertificate: (kind: CertificateKind) =>
    request<GenerateCertificateResponse>('/api/admin/certificates/generate', {
      method: 'POST',
      body: JSON.stringify({ kind }),
    }),
  getFinance: (refresh = false) =>
    request<FinancePayload>(`/api/admin/finance${refresh ? '?refresh=1' : ''}`),
  getTimeline: (refresh = false) =>
    request<AcademicTimelinePayload>(`/api/admin/timeline${refresh ? '?refresh=1' : ''}`),
};
