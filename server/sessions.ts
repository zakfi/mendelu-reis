import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import type { UserSessionInfo } from '../shared/types.js';

export const SESSION_COOKIE = 'reis_sid';

interface CacheEntry<T = unknown> {
  value: T;
  expiresAt: number;
}

export interface PendingTwoFa {
  login: string;
  password: string;
  authId: string;
  twoFactorType: 'sms' | 'totp' | 'unknown';
  cookies: string;
  createdAt: number;
}

export interface ProxySession {
  id: string;
  demo: boolean;
  uisAuth: string;
  user: UserSessionInfo | null;
  activeStudiumId: string | null;
  activeObdobiId: string | null;
  cache: Map<string, CacheEntry>;
  pendingTwoFa: PendingTwoFa | null;
  registrationInFlight: boolean;
  demoState?: {
    registeredIds: Set<string>;
  };
  lastAccessedAt: number;
}

const sessions = new Map<string, ProxySession>();
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours idle

// Periodic cleanup of expired sessions
setInterval(() => {
  const now = Date.now();
  for (const [id, sess] of sessions) {
    if (now - sess.lastAccessedAt > SESSION_TTL_MS) {
      sessions.delete(id);
    }
  }
}, 1000 * 60 * 15).unref();

export function createSession(opts: { uisAuth?: string; demo?: boolean } = {}): ProxySession {
  const id = crypto.randomBytes(24).toString('hex');
  const session: ProxySession = {
    id,
    demo: Boolean(opts.demo),
    uisAuth: opts.uisAuth ?? '',
    user: null,
    activeStudiumId: null,
    activeObdobiId: null,
    cache: new Map(),
    pendingTwoFa: null,
    registrationInFlight: false,
    lastAccessedAt: Date.now(),
  };
  sessions.set(id, session);
  return session;
}

export function getSession(req: Request): ProxySession | null {
  const sid = req.cookies?.[SESSION_COOKIE];
  if (!sid || typeof sid !== 'string') return null;
  const session = sessions.get(sid);
  if (!session) return null;
  session.lastAccessedAt = Date.now();
  return session;
}

export function setSessionCookie(res: Response, sid: string): void {
  const isHttps =
    process.env.NODE_ENV === 'production' && process.env.DISABLE_SECURE_COOKIE !== '1';
  res.cookie(SESSION_COOKIE, sid, {
    httpOnly: true,
    secure: isHttps,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_MS,
  });
}

export function clearSession(req: Request, res: Response): void {
  const sid = req.cookies?.[SESSION_COOKIE];
  if (sid && typeof sid === 'string') {
    sessions.delete(sid);
  }
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

export function getCached<T>(session: ProxySession, key: string): T | null {
  const entry = session.cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    session.cache.delete(key);
    return null;
  }
  return entry.value as T;
}

export function setCached<T>(session: ProxySession, key: string, value: T, ttlMs: number): void {
  session.cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export function invalidateCache(session: ProxySession, prefix?: string): void {
  if (!prefix) {
    session.cache.clear();
    return;
  }
  for (const key of session.cache.keys()) {
    if (key.startsWith(prefix)) {
      session.cache.delete(key);
    }
  }
}
