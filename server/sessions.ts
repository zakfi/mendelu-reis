import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';
import type { ExamWatch, StoredCertificate, UserSessionInfo } from '../shared/types.js';
import { fetchIsHtml, SessionExpiredError } from './isClient.js';
import { parseMojeStudium } from './parsers/auth.js';

export const SESSION_COOKIE = 'reis_sid';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days (matches IS "secure device 30 days")
const KEEP_ALIVE_INTERVAL_MS = 1000 * 60 * 14; // 14 min keep-alive ping to IS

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

interface PersistedTokenPayload {
  id: string;
  demo?: boolean;
  uisAuth?: string;
  login?: string;
  activeStudiumId?: string | null;
  activeObdobiId?: string | null;
}

export interface ProxySession {
  id: string;
  demo: boolean;
  uisAuth: string;
  loginHint?: string;
  user: UserSessionInfo | null;
  activeStudiumId: string | null;
  activeObdobiId: string | null;
  cache: Map<string, CacheEntry>;
  inFlight: Map<string, Promise<unknown>>;
  pendingTwoFa: PendingTwoFa | null;
  registrationInFlight: boolean;
  demoState?: {
    registeredIds: Set<string>;
    certificates?: StoredCertificate[];
    watches?: ExamWatch[];
  };
  lastAccessedAt: number;
  lastKeepAliveAt: number;
  lastPrefetchAt: number;
}

const sessions = new Map<string, ProxySession>();

let cachedSecretKey: Buffer | null = null;

function getEncryptionKey(): Buffer {
  if (cachedSecretKey) return cachedSecretKey;

  const fromEnv = process.env.SESSION_SECRET?.trim();
  if (fromEnv && fromEnv.length >= 16) {
    cachedSecretKey = crypto.createHash('sha256').update(fromEnv).digest();
    return cachedSecretKey;
  }

  // Persist a local random secret across dev restarts (gitignored)
  const secretPath = path.resolve(process.cwd(), '.session-secret');
  try {
    if (fs.existsSync(secretPath)) {
      const saved = fs.readFileSync(secretPath, 'utf8').trim();
      if (saved.length >= 32) {
        cachedSecretKey = crypto.createHash('sha256').update(saved).digest();
        return cachedSecretKey;
      }
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretPath, generated, { mode: 0o600 });
    cachedSecretKey = crypto.createHash('sha256').update(generated).digest();
    return cachedSecretKey;
  } catch {
    // Fallback for read-only containers without SESSION_SECRET
    cachedSecretKey = crypto.randomBytes(32);
    return cachedSecretKey;
  }
}

/** Stable 32-byte key for another purpose, derived from the same server secret. */
export function deriveKey(purpose: string): Buffer {
  return Buffer.from(crypto.hkdfSync('sha256', getEncryptionKey(), Buffer.alloc(0), purpose, 32));
}

export function sealJson(payload: unknown): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ciphertext]).toString('base64url');
}

export function unsealJson<T>(token: string): T | null {
  try {
    const raw = Buffer.from(token, 'base64url');
    if (raw.length < 29) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const ciphertext = raw.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    return JSON.parse(plaintext) as T;
  } catch {
    return null;
  }
}

export function sealSessionToken(payload: PersistedTokenPayload): string {
  return sealJson(payload);
}

export function unsealSessionToken(token: string): PersistedTokenPayload | null {
  const parsed = unsealJson<PersistedTokenPayload>(token);
  return parsed && typeof parsed.id === 'string' ? parsed : null;
}

// Periodic cleanup & IS keep-alive heartbeat so UISAuth stays warm while server is alive
setInterval(() => {
  const now = Date.now();
  for (const [id, sess] of sessions) {
    if (now - sess.lastAccessedAt > SESSION_TTL_MS) {
      sessions.delete(id);
      continue;
    }
    // Keep live IS sessions warm every 14 minutes (only if active in last 24h)
    if (
      !sess.demo &&
      sess.uisAuth &&
      now - sess.lastAccessedAt < 1000 * 60 * 60 * 24 &&
      now - sess.lastKeepAliveAt >= KEEP_ALIVE_INTERVAL_MS
    ) {
      sess.lastKeepAliveAt = now;
      fetchIsHtml('/auth/', sess.uisAuth, { timeoutMs: 10000 }).catch((err) => {
        if (err instanceof SessionExpiredError) {
          sessions.delete(id);
        }
      });
    }
  }
}, 1000 * 60 * 5).unref();

interface SessionOptions {
  id?: string;
  uisAuth?: string;
  demo?: boolean;
  loginHint?: string;
  activeStudiumId?: string | null;
  activeObdobiId?: string | null;
}

/** Builds a session that no browser cookie can resolve to (used by the background watcher). */
export function createDetachedSession(opts: SessionOptions = {}): ProxySession {
  const id = opts.id ?? crypto.randomBytes(20).toString('hex');
  return {
    id,
    demo: Boolean(opts.demo),
    uisAuth: opts.uisAuth ?? '',
    loginHint: opts.loginHint,
    user: null,
    activeStudiumId: opts.activeStudiumId ?? null,
    activeObdobiId: opts.activeObdobiId ?? null,
    cache: new Map(),
    inFlight: new Map(),
    pendingTwoFa: null,
    registrationInFlight: false,
    lastAccessedAt: Date.now(),
    lastKeepAliveAt: Date.now(),
    lastPrefetchAt: 0,
  };
}

export function createSession(opts: SessionOptions = {}): ProxySession {
  const session = createDetachedSession(opts);
  sessions.set(session.id, session);
  return session;
}

export function getSession(req: Request, res?: Response): ProxySession | null {
  const cookieVal = req.cookies?.[SESSION_COOKIE];
  if (!cookieVal || typeof cookieVal !== 'string') return null;

  // 1. Direct in-memory hit (e.g. pending 2FA session id)
  const direct = sessions.get(cookieVal);
  if (direct) {
    direct.lastAccessedAt = Date.now();
    return direct;
  }

  // 2. Decrypt stateless 30-day token (survives server restarts, Render sleep & redeploys!)
  const payload = unsealSessionToken(cookieVal);
  if (!payload) return null;

  let session = sessions.get(payload.id);
  if (!session) {
    session = createSession({
      id: payload.id,
      demo: payload.demo,
      uisAuth: payload.uisAuth ?? '',
      loginHint: payload.login,
      activeStudiumId: payload.activeStudiumId ?? null,
      activeObdobiId: payload.activeObdobiId ?? null,
    });
  } else {
    session.lastAccessedAt = Date.now();
  }

  // Sliding cookie refresh (at most once per hour per session)
  if (res && !res.headersSent) {
    setSessionCookie(res, session);
  }
  return session;
}

export function setSessionCookie(res: Response, session: ProxySession): void {
  const isHttps =
    process.env.NODE_ENV === 'production' && process.env.DISABLE_SECURE_COOKIE !== '1';

  // Pending 2FA stays strictly in RAM (short-lived id); authenticated sessions are sealed into cookie
  const value =
    session.pendingTwoFa && !session.uisAuth && !session.demo
      ? session.id
      : sealSessionToken({
          id: session.id,
          demo: session.demo,
          uisAuth: session.uisAuth || undefined,
          login: session.loginHint,
          activeStudiumId: session.activeStudiumId,
          activeObdobiId: session.activeObdobiId,
        });

  res.cookie(SESSION_COOKIE, value, {
    httpOnly: true,
    secure: isHttps,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_MS,
  });
}

export function clearSession(req: Request, res: Response): void {
  const cookieVal = req.cookies?.[SESSION_COOKIE];
  if (cookieVal && typeof cookieVal === 'string') {
    sessions.delete(cookieVal);
    const payload = unsealSessionToken(cookieVal);
    if (payload) sessions.delete(payload.id);
  }
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

/**
 * Ensures `session.user`, `activeStudiumId`, and `activeObdobiId` are populated
 * even immediately after a server restart or Render wake-up.
 */
export async function ensureSessionUser(session: ProxySession): Promise<UserSessionInfo> {
  if (session.user) return session.user;
  const html = await fetchIsHtml('/auth/student/moje_studium.pl', session.uisAuth);
  const parsed = parseMojeStudium(html, session.loginHint);

  // Restore previously chosen study if present
  if (session.activeStudiumId) {
    const chosen = parsed.studies.find((s) => s.studiumId === session.activeStudiumId);
    if (chosen) {
      parsed.activeStudy = {
        ...chosen,
        obdobiId: session.activeObdobiId || chosen.obdobiId,
      };
    }
  }

  session.user = parsed;
  session.activeStudiumId = parsed.activeStudy.studiumId;
  session.activeObdobiId = parsed.activeStudy.obdobiId;
  return parsed;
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

/**
 * Deduplicates concurrent in-flight requests for the same IS resource per session.
 */
export function singleflight<T>(
  session: ProxySession,
  key: string,
  task: () => Promise<T>
): Promise<T> {
  const existing = session.inFlight.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const promise = task().finally(() => {
    session.inFlight.delete(key);
  });
  session.inFlight.set(key, promise);
  return promise;
}
