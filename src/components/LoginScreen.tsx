import React, { useState } from 'react';
import {
  Eye,
  GraduationCap,
  KeyRound,
  Lock,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';

export function LoginScreen() {
  const { setUser, pushToast } = useApp();
  const [mode, setMode] = useState<'credentials' | 'cookie'>('credentials');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [twoFaRequired, setTwoFaRequired] = useState(false);
  const [twoFaType, setTwoFaType] = useState<'sms' | 'totp' | 'unknown'>('unknown');
  const [twoFaCode, setTwoFaCode] = useState('');
  const [cookieVal, setCookieVal] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCredentialsSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = twoFaRequired
        ? await api.login({ twoFaCode })
        : await api.login({ login, password });

      if (res.status === 'twofa_required') {
        setTwoFaRequired(true);
        setTwoFaType(res.twoFactorType ?? 'unknown');
        if (res.message) setError(res.message);
        return;
      }

      if (res.status === 'ok' && res.user) {
        setUser(res.user);
        pushToast('success', `Vítej zpět, ${res.user.name}!`);
        return;
      }

      setError(res.message ?? 'Přihlášení se nezdařilo.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCookieSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.loginWithCookie(cookieVal);
      if (res.status === 'ok' && res.user) {
        setUser(res.user);
        pushToast('success', `Přihlášeno přes UISAuth jako ${res.user.name}`);
      } else {
        setError(res.message ?? 'Cookie nebyla přijata.');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDemo() {
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.enterDemo();
      if (res.status === 'ok' && res.user) {
        setUser(res.user);
        pushToast('info', 'Spuštěn ukázkový režim s vymyšlenými daty MENDELU.');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 relative overflow-hidden">
      {/* Subtle emerald aura */}
      <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[560px] h-[360px] rounded-full bg-emerald-500/15 blur-3xl" />

      <div className="w-full max-w-md relative z-10">
        {/* Brand */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 shadow-lg shadow-emerald-600/25 mb-4">
            <GraduationCap className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">reIS — IS MENDELU</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Rozvrh, reálné zkoušky, známky, soubory a odevzdávárny na jednom místě
          </p>
        </div>

        {/* Main Card */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 shadow-xl shadow-slate-950/10 p-6 backdrop-blur">
          {/* Mode Tabs */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 mb-5">
            <button
              type="button"
              onClick={() => {
                setMode('credentials');
                setError(null);
              }}
              className={`py-2 px-3 rounded-lg text-xs font-medium transition ${
                mode === 'credentials'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Účet IS MENDELU
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('cookie');
                setError(null);
              }}
              className={`py-2 px-3 rounded-lg text-xs font-medium transition ${
                mode === 'cookie'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Cookie UISAuth (eID/NIA)
            </button>
          </div>

          {error && (
            <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-600 dark:text-rose-300">
              {error}
            </div>
          )}

          {mode === 'credentials' ? (
            <form onSubmit={handleCredentialsSubmit} className="space-y-4">
              {!twoFaRequired ? (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Uživatelské jméno (UČO / login)
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        autoComplete="username"
                        value={login}
                        onChange={(e) => setLogin(e.target.value)}
                        placeholder="např. xnovak12"
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 pl-9 pr-3 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Heslo
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 pl-9 pr-3 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                      />
                    </div>
                  </div>
                </>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Ověřovací kód ({twoFaType === 'sms' ? 'SMS' : twoFaType === 'totp' ? 'TOTP aplikace' : '2FA'})
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-emerald-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      autoFocus
                      value={twoFaCode}
                      onChange={(e) => setTwoFaCode(e.target.value)}
                      placeholder={twoFaType === 'totp' ? '123456' : 'XXXX-XXXX'}
                      className="w-full rounded-xl border border-emerald-500/50 bg-slate-50 dark:bg-slate-950/70 pl-9 pr-3 py-2.5 text-sm font-mono outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTwoFaRequired(false);
                      setTwoFaCode('');
                    }}
                    className="mt-2 text-xs text-slate-400 hover:text-slate-200 underline"
                  >
                    Zpět na zadání loginu
                  </button>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-semibold text-sm transition shadow-md shadow-emerald-600/20"
              >
                {submitting
                  ? 'Přihlašuji do IS MENDELU…'
                  : twoFaRequired
                    ? 'Ověřit kód'
                    : 'Přihlásit se do IS'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleCookieSubmit} className="space-y-4">
              <div className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed space-y-1">
                <p>Ideální pro přihlášení přes <strong>eID (NIA)</strong> nebo bez zadávání hesla:</p>
                <ol className="list-decimal list-inside space-y-0.5">
                  <li>Přihlas se v prohlížeči na <span className="font-mono text-emerald-500">is.mendelu.cz</span></li>
                  <li>Otevři DevTools → Application → Cookies → <span className="font-mono">UISAuth</span></li>
                  <li>Zkopíruj hodnotu sem:</li>
                </ol>
              </div>
              <textarea
                required
                rows={3}
                value={cookieVal}
                onChange={(e) => setCookieVal(e.target.value)}
                placeholder="Vlož hodnotu cookie UISAuth…"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 p-3 text-xs font-mono outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
              />
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-semibold text-sm transition"
              >
                {submitting ? 'Ověřuji session…' : 'Připojit přes UISAuth'}
              </button>
            </form>
          )}

          {/* Divider + Demo CTA */}
          <div className="mt-5 pt-5 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              disabled={submitting}
              onClick={handleDemo}
              className="w-full py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-medium transition flex items-center justify-center gap-2"
            >
              <Eye className="w-4 h-4 text-emerald-500" />
              Prohlédnout ukázku bez přihlášení
            </button>
          </div>
        </div>

        {/* Security Note */}
        <div className="mt-4 flex items-start gap-2.5 px-2 text-xs text-slate-500 dark:text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
          <p>
            Proxy běží lokálně na tvém zařízení. Heslo se nikdy neukládá na disk — komunikuje přímo s{' '}
            <span className="font-mono">https://is.mendelu.cz</span> a v paměti drží jen session token.
          </p>
        </div>

        <div className="mt-2 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
          <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
          Neoficiální studentský wrapper · není provozováno MENDELU
        </div>
      </div>
    </div>
  );
}
