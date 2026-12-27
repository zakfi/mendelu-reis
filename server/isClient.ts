export const IS_ORIGIN = 'https://is.mendelu.cz';

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export class SessionExpiredError extends Error {
  constructor(message = 'Relace v IS MENDELU vypršela. Přihlas se prosím znovu.') {
    super(message);
    this.name = 'SessionExpiredError';
  }
}

export class UnsafeIsUrlError extends Error {
  constructor(url: string) {
    super(`Blokován potenciálně mutující požadavek na IS: ${url}`);
    this.name = 'UnsafeIsUrlError';
  }
}

export class IsFetchError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = 'IsFetchError';
  }
}

const MUTATING_PATTERNS = [
  /prihlasit_ihned=/i,
  /odhlasit_ihned=/i,
  /email_on=/i,
  /email_off=/i,
  /smazat/i,
  /odstranit/i,
  /registrace\.pl\?.*(?:zapsat|odregistrovat|ulozit|zmena|potvrdit)=/i,
  /potvrzeni_tisk_el=/i,
  /prehled_tisk_el=/i,
];

export function isLoginHtml(html: string): boolean {
  return (
    /action="\/system\/login\.pl"/i.test(html) ||
    /name="credential_1"/i.test(html) ||
    /<title>\s*(Přihlášení do systému|Log in to system)\s*<\/title>/i.test(html)
  );
}

export function ensureLangCz(urlOrPath: string): string {
  const full = urlOrPath.startsWith('http')
    ? urlOrPath
    : `${IS_ORIGIN}${urlOrPath.startsWith('/') ? '' : '/'}${urlOrPath}`;

  if (!full.startsWith(IS_ORIGIN)) {
    throw new UnsafeIsUrlError(full);
  }
  if (/[?;&]lang=/i.test(full)) {
    return full.replace(/([?;&])lang=[a-z]+/i, '$1lang=cz');
  }
  const sep = full.includes('?') ? ';' : '?';
  return `${full}${sep}lang=cz`;
}

export function assertReadOnlyIsUrl(url: string): void {
  if (!url.startsWith(IS_ORIGIN)) {
    throw new UnsafeIsUrlError(url);
  }
  for (const re of MUTATING_PATTERNS) {
    if (re.test(url)) {
      throw new UnsafeIsUrlError(url);
    }
  }
}

export function extractSetCookies(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  const rawList: string[] =
    typeof headers.getSetCookie === 'function'
      ? headers.getSetCookie()
      : headers.get('set-cookie')
        ? [headers.get('set-cookie')!]
        : [];

  for (const header of rawList) {
    const firstPart = header.split(';')[0];
    const eq = firstPart.indexOf('=');
    if (eq > 0) {
      const name = firstPart.slice(0, eq).trim();
      const val = firstPart.slice(eq + 1).trim();
      out[name] = val;
    }
  }
  return out;
}

export async function fetchIsHtml(
  pathOrUrl: string,
  uisAuth: string,
  opts: { timeoutMs?: number } = {}
): Promise<string> {
  const url = ensureLangCz(pathOrUrl);
  assertReadOnlyIsUrl(url);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 20000);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Cookie: `UISAuth=${uisAuth}`,
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'cs-CZ,cs;q=0.9',
      },
      redirect: 'follow',
      signal: controller.signal,
    });

    if (res.status === 403 || res.status === 401) {
      throw new SessionExpiredError();
    }

    const html = await res.text();
    if (isLoginHtml(html)) {
      throw new SessionExpiredError();
    }
    if (!res.ok) {
      throw new IsFetchError(`IS vrátil HTTP ${res.status}`, res.status);
    }
    return html;
  } catch (err) {
    if (err instanceof SessionExpiredError || err instanceof UnsafeIsUrlError || err instanceof IsFetchError) {
      throw err;
    }
    if ((err as Error).name === 'AbortError') {
      throw new IsFetchError('IS MENDELU neodpověděl včas (timeout). Zkus to prosím znovu.');
    }
    throw new IsFetchError(`Nepodařilo se spojit s IS MENDELU: ${(err as Error).message}`);
  } finally {
    clearTimeout(timer);
  }
}

export async function postIsForm(
  pathOrUrl: string,
  uisAuth: string,
  formData: URLSearchParams,
  opts: { timeoutMs?: number } = {}
): Promise<string> {
  const url = ensureLangCz(pathOrUrl);
  assertReadOnlyIsUrl(url);
  if (/\/registrace\.pl\b/i.test(url)) {
    throw new UnsafeIsUrlError(url);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 20000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Cookie: `UISAuth=${uisAuth}`,
        'User-Agent': USER_AGENT,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'cs-CZ,cs;q=0.9',
      },
      body: formData.toString(),
      redirect: 'follow',
      signal: controller.signal,
    });
    if (res.status === 403 || res.status === 401) {
      throw new SessionExpiredError();
    }
    const html = await res.text();
    if (isLoginHtml(html)) {
      throw new SessionExpiredError();
    }
    if (!res.ok) {
      throw new IsFetchError(`IS vrátil HTTP ${res.status}`, res.status);
    }
    return html;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Executes a single validated one-click exam registration/unregistration link.
 * Never retries; callers MUST re-read the term list afterward to verify outcome.
 */
export async function executeExamMutationUrl(
  url: string,
  uisAuth: string
): Promise<{ status: number; html: string }> {
  if (!url.startsWith(`${IS_ORIGIN}/auth/student/terminy_seznam.pl`)) {
    throw new UnsafeIsUrlError(url);
  }
  if (!/[?;&](prihlasit_ihned=1|odhlasit_ihned=1)(?:[;&]|$)/.test(url)) {
    throw new UnsafeIsUrlError(url);
  }

  const finalUrl = ensureLangCz(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const res = await fetch(finalUrl, {
      method: 'GET',
      headers: {
        Cookie: `UISAuth=${uisAuth}`,
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'cs-CZ,cs;q=0.9',
      },
      redirect: 'follow',
      signal: controller.signal,
    });
    const html = await res.text();
    return { status: res.status, html };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchIsBinary(
  pathOrUrl: string,
  uisAuth: string
): Promise<{
  status: number;
  contentType: string;
  contentDisposition: string | null;
  buffer: Buffer;
}> {
  const full = pathOrUrl.startsWith('http')
    ? pathOrUrl
    : `${IS_ORIGIN}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
  assertReadOnlyIsUrl(full);

  const res = await fetch(full, {
    method: 'GET',
    headers: {
      Cookie: `UISAuth=${uisAuth}`,
      'User-Agent': USER_AGENT,
      'Accept-Language': 'cs-CZ,cs;q=0.9',
    },
    redirect: 'follow',
  });
  if (res.status === 403 || res.status === 401) {
    throw new SessionExpiredError();
  }
  const contentType = res.headers.get('content-type') ?? 'application/octet-stream';
  const arrBuf = await res.arrayBuffer();
  const buffer = Buffer.from(arrBuf);
  if (contentType.includes('text/html')) {
    const sample = buffer.toString('utf8', 0, Math.min(buffer.length, 4000));
    if (isLoginHtml(sample)) {
      throw new SessionExpiredError();
    }
  }
  return {
    status: res.status,
    contentType,
    contentDisposition: res.headers.get('content-disposition'),
    buffer,
  };
}

/**
 * Executes an explicit user-triggered study confirmation / transcript generation on tisk_dokumentu.pl.
 * May return either a direct PDF stream or an HTML page (after depositing the signed PDF into uloziste).
 */
export async function executeCertificateAction(
  pathOrUrl: string,
  uisAuth: string
): Promise<{
  status: number;
  contentType: string;
  contentDisposition: string | null;
  buffer: Buffer;
  html: string | null;
}> {
  const finalUrl = ensureLangCz(pathOrUrl);
  if (!finalUrl.startsWith(`${IS_ORIGIN}/auth/student/tisk_dokumentu.pl`)) {
    throw new UnsafeIsUrlError(finalUrl);
  }
  const res = await fetch(finalUrl, {
    method: 'GET',
    headers: {
      Cookie: `UISAuth=${uisAuth}`,
      'User-Agent': USER_AGENT,
      'Accept-Language': 'cs-CZ,cs;q=0.9',
    },
    redirect: 'follow',
  });
  if (res.status === 403 || res.status === 401) {
    throw new SessionExpiredError();
  }
  const contentType = res.headers.get('content-type') ?? 'application/octet-stream';
  const buffer = Buffer.from(await res.arrayBuffer());
  let html: string | null = null;
  if (contentType.includes('text/html')) {
    html = buffer.toString('utf8');
    if (isLoginHtml(html)) {
      throw new SessionExpiredError();
    }
  }
  return {
    status: res.status,
    contentType,
    contentDisposition: res.headers.get('content-disposition'),
    buffer,
    html,
  };
}

/**
 * Login against IS MENDELU /system/login.pl.
 * Supports standard login and 2FA (SMS / TOTP).
 */
export async function loginToIs(params: {
  login: string;
  password: string;
  twoFaCode?: string;
  authId?: string;
  twoFactorType?: string;
  existingCookies?: string;
}): Promise<
  | { kind: 'ok'; uisAuth: string }
  | { kind: 'twofa'; authId: string; twoFactorType: 'sms' | 'totp' | 'unknown'; cookies: string }
  | { kind: 'error'; message: string }
> {
  const loginUrl = `${IS_ORIGIN}/system/login.pl?lang=cz`;

  // Step 1: If no 2FA code yet, first check if IS requires 2FA via its AJAX endpoint or POST directly
  const form = new URLSearchParams();
  form.set('login_hidden', '1');
  form.set('destination', '/auth/?lang=cz');
  form.set('auth_id_hidden', params.authId ?? '0');
  form.set('auth_2fa_type', params.twoFactorType ?? 'no');
  form.set('credential_0', params.login);
  form.set('credential_1', params.password);
  form.set('credential_cookie', '1');
  form.set('login', 'Přihlásit se');
  if (params.twoFaCode) {
    form.set('credential_k', params.twoFaCode.trim());
  }

  const headers: Record<string, string> = {
    'User-Agent': USER_AGENT,
    'Content-Type': 'application/x-www-form-urlencoded',
    'Accept-Language': 'cs-CZ,cs;q=0.9',
    Referer: loginUrl,
    Origin: IS_ORIGIN,
  };
  if (params.existingCookies) {
    headers.Cookie = params.existingCookies;
  }

  const res = await fetch(loginUrl, {
    method: 'POST',
    headers,
    body: form.toString(),
    redirect: 'manual',
  });

  const cookies = extractSetCookies(res.headers);
  if (cookies.UISAuth && cookies.UISAuth !== 'deleted' && cookies.UISAuth.length > 8) {
    return { kind: 'ok', uisAuth: cookies.UISAuth };
  }

  // Some IS flows set UISAuth on 302 redirect target or return 200 with 2FA / error
  const html = await res.text();
  if (/data-inserting-twofa-code="1"/i.test(html) || /overovaci_kod/i.test(html) && !/disabled="disabled"/i.test(html)) {
    const authIdMatch = html.match(/id="auth_id_hidden"[^>]*value="([^"]+)"/i) ?? html.match(/name="auth_id_hidden"[^>]*value="([^"]+)"/i);
    const typeMatch = html.match(/data-two-factor-type="(sms|totp)"/i);
    const cookieHeader = Object.entries(cookies)
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
    return {
      kind: 'twofa',
      authId: authIdMatch?.[1] ?? '0',
      twoFactorType: (typeMatch?.[1]?.toLowerCase() as 'sms' | 'totp') ?? 'unknown',
      cookies: cookieHeader || params.existingCookies || '',
    };
  }

  // Extract IS error box text if present
  const errMatch = html.match(/class="uis_msg\s+ko"[\s\S]*?class="text"[^>]*>([\s\S]*?)<\/div>/i);
  const rawErr = errMatch ? errMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '';

  return {
    kind: 'error',
    message: rawErr || 'Nesprávné uživatelské jméno nebo heslo (nebo IS vyžaduje přihlášení přes eID/cookie).',
  };
}
