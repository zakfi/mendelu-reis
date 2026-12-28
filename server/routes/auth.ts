import { Router } from 'express';
import type { LoginResponse } from '../../shared/types.js';
import { adoptLogin, saveAlerts, touchRecord } from '../alerts/store.js';
import { getDemoUser } from '../demoData.js';
import { fetchIsHtml, loginToIs, SessionExpiredError } from '../isClient.js';
import { parseMojeStudium } from '../parsers/auth.js';
import { warmSessionCaches } from '../prefetch.js';
import {
  clearSession,
  createSession,
  ensureSessionUser,
  getSession,
  invalidateCache,
  setSessionCookie,
} from '../sessions.js';

export const authRouter = Router();

authRouter.get('/me', async (req, res) => {
  const session = getSession(req, res);
  if (!session || (!session.demo && !session.uisAuth)) {
    res.json({ authenticated: false });
    return;
  }

  if (session.demo) {
    res.json(getDemoUser());
    return;
  }

  try {
    const user = await ensureSessionUser(session);
    touchRecord(session, user.personId);
    setSessionCookie(res, session);
    warmSessionCaches(session);
    res.json(user);
  } catch (err) {
    if (err instanceof SessionExpiredError) {
      clearSession(req, res);
      res.status(401).json({ authenticated: false, message: err.message });
      return;
    }
    res.status(502).json({ authenticated: false, message: (err as Error).message });
  }
});

authRouter.post('/login', async (req, res) => {
  const { login, password, twoFaCode } = req.body ?? {};

  // Handle 2FA completion step if a pending 2FA session exists
  const existing = getSession(req);
  if (twoFaCode && existing?.pendingTwoFa) {
    const pending = existing.pendingTwoFa;
    try {
      const result = await loginToIs({
        login: pending.login,
        password: pending.password,
        twoFaCode: String(twoFaCode),
        authId: pending.authId,
        twoFactorType: pending.twoFactorType,
        existingCookies: pending.cookies,
      });

      if (result.kind === 'ok') {
        existing.pendingTwoFa = null;
        existing.uisAuth = result.uisAuth;
        existing.loginHint = pending.login;
        existing.demo = false;
        const html = await fetchIsHtml('/auth/student/moje_studium.pl', result.uisAuth);
        const user = parseMojeStudium(html, pending.login);
        existing.user = user;
        existing.activeStudiumId = user.activeStudy.studiumId;
        existing.activeObdobiId = user.activeStudy.obdobiId;
        adoptLogin(existing, user.personId);
        saveAlerts();
        setSessionCookie(res, existing);
        warmSessionCaches(existing);
        const payload: LoginResponse = { status: 'ok', user };
        res.json(payload);
        return;
      }

      if (result.kind === 'twofa') {
        const payload: LoginResponse = {
          status: 'twofa_required',
          twoFactorType: result.twoFactorType,
          authId: result.authId,
          message: 'Ověřovací kód nebyl přijat. Zkus zadat nový kód.',
        };
        res.json(payload);
        return;
      }

      existing.pendingTwoFa = null;
      const payload: LoginResponse = { status: 'error', message: result.message };
      res.status(401).json(payload);
      return;
    } catch (err) {
      res.status(502).json({ status: 'error', message: (err as Error).message } satisfies LoginResponse);
      return;
    }
  }

  if (!login || !password) {
    res.status(400).json({ status: 'error', message: 'Zadej uživatelské jméno i heslo.' } satisfies LoginResponse);
    return;
  }

  try {
    const result = await loginToIs({
      login: String(login).trim(),
      password: String(password),
    });

    if (result.kind === 'twofa') {
      const sess = createSession();
      sess.pendingTwoFa = {
        login: String(login).trim(),
        password: String(password),
        authId: result.authId,
        twoFactorType: result.twoFactorType,
        cookies: result.cookies,
        createdAt: Date.now(),
      };
      setSessionCookie(res, sess);
      const payload: LoginResponse = {
        status: 'twofa_required',
        twoFactorType: result.twoFactorType,
        authId: result.authId,
      };
      res.json(payload);
      return;
    }

    if (result.kind === 'error') {
      res.status(401).json({ status: 'error', message: result.message } satisfies LoginResponse);
      return;
    }

    const sess = createSession({ uisAuth: result.uisAuth, loginHint: String(login).trim() });
    const html = await fetchIsHtml('/auth/student/moje_studium.pl', result.uisAuth);
    const user = parseMojeStudium(html, String(login).trim());
    sess.user = user;
    sess.activeStudiumId = user.activeStudy.studiumId;
    sess.activeObdobiId = user.activeStudy.obdobiId;
    adoptLogin(sess, user.personId);
    saveAlerts();
    setSessionCookie(res, sess);
    warmSessionCaches(sess);

    res.json({ status: 'ok', user } satisfies LoginResponse);
  } catch (err) {
    res.status(502).json({ status: 'error', message: (err as Error).message } satisfies LoginResponse);
  }
});

/**
 * Alternative sign-in using an existing UISAuth cookie (ideal for eID/NIA or zero-password sign-in).
 */
authRouter.post('/cookie', async (req, res) => {
  const raw = String(req.body?.uisAuth ?? '').trim();
  const token = raw.replace(/^UISAuth=/i, '').split(';')[0].trim();
  if (!token || token.length < 8) {
    res.status(400).json({ status: 'error', message: 'Zadej platnou hodnotu cookie UISAuth.' } satisfies LoginResponse);
    return;
  }

  try {
    const html = await fetchIsHtml('/auth/student/moje_studium.pl', token);
    const user = parseMojeStudium(html);
    const sess = createSession({ uisAuth: token });
    sess.user = user;
    sess.activeStudiumId = user.activeStudy.studiumId;
    sess.activeObdobiId = user.activeStudy.obdobiId;
    adoptLogin(sess, user.personId);
    saveAlerts();
    setSessionCookie(res, sess);
    warmSessionCaches(sess);
    res.json({ status: 'ok', user } satisfies LoginResponse);
  } catch (err) {
    const msg =
      err instanceof SessionExpiredError
        ? 'Cookie UISAuth je neplatná nebo vypršela. Zkopíruj čerstvou z přihlášeného IS.'
        : (err as Error).message;
    res.status(401).json({ status: 'error', message: msg } satisfies LoginResponse);
  }
});

authRouter.post('/demo', (_req, res) => {
  const sess = createSession({ demo: true });
  const user = getDemoUser();
  sess.user = user;
  sess.activeStudiumId = user.activeStudy.studiumId;
  sess.activeObdobiId = user.activeStudy.obdobiId;
  setSessionCookie(res, sess);
  res.json({ status: 'ok', user } satisfies LoginResponse);
});

authRouter.post('/study', async (req, res) => {
  const session = getSession(req);
  if (!session || (!session.demo && !session.uisAuth)) {
    res.status(401).json({ message: 'Nepřihlášen' });
    return;
  }
  const user = session.demo ? (session.user ?? getDemoUser()) : await ensureSessionUser(session);
  const { studiumId, obdobiId } = req.body ?? {};
  const match = user.studies.find((s) => s.studiumId === studiumId);
  if (!match) {
    res.status(404).json({ message: 'Studium nebylo nalezeno' });
    return;
  }
  session.activeStudiumId = match.studiumId;
  session.activeObdobiId = obdobiId || match.obdobiId;
  session.user = {
    ...user,
    activeStudy: { ...match, obdobiId: session.activeObdobiId || match.obdobiId },
  };
  invalidateCache(session);
  adoptLogin(session, user.personId);
  saveAlerts();
  setSessionCookie(res, session);
  res.json(session.user);
});

authRouter.post('/refresh-cache', (req, res) => {
  const session = getSession(req);
  if (session) invalidateCache(session);
  res.json({ ok: true });
});

authRouter.post('/logout', (req, res) => {
  clearSession(req, res);
  res.json({ ok: true });
});
