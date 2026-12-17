import type {
  ExamDetail,
  ExamRegistrationResult,
  ExamsPayload,
  FolderPayload,
  LoginResponse,
  PersonProfile,
  PersonSummary,
  SchedulePayload,
  SubjectDetailPayload,
  SubjectsPayload,
  SubmissionsPayload,
  UserSessionInfo,
} from '@shared/types';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type UnauthorizedListener = () => void;
let onUnauthorized: UnauthorizedListener | null = null;

export function setUnauthorizedHandler(fn: UnauthorizedListener | null): void {
  onUnauthorized = fn;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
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

  // Subjects
  getSubjects: (opts?: { obdobi?: string; refresh?: boolean }) => {
    const qs = new URLSearchParams();
    if (opts?.obdobi) qs.set('obdobi', opts.obdobi);
    if (opts?.refresh) qs.set('refresh', '1');
    const q = qs.toString();
    return request<SubjectsPayload>(`/api/subjects${q ? `?${q}` : ''}`);
  },
  getSubjectDetail: (id: string, refresh = false) =>
    request<SubjectDetailPayload>(
      `/api/subjects/${encodeURIComponent(id)}/detail${refresh ? '?refresh=1' : ''}`
    ),

  // Files
  getFolder: (id: string, refresh = false) =>
    request<FolderPayload>(`/api/files/folder/${encodeURIComponent(id)}${refresh ? '?refresh=1' : ''}`),
  fileDownloadUrl: (path: string, inline = false) =>
    `/api/files/download?path=${encodeURIComponent(path)}${inline ? '&inline=1' : ''}`,

  // Submissions
  getSubmissions: (refresh = false) =>
    request<SubmissionsPayload>(`/api/submissions${refresh ? '?refresh=1' : ''}`),

  // People
  searchPeople: (q: string) =>
    request<{ results: PersonSummary[]; hint?: string }>(
      `/api/people/search?q=${encodeURIComponent(q)}`
    ),
  getPerson: (id: string) =>
    request<PersonProfile>(`/api/people/${encodeURIComponent(id)}`),
};
