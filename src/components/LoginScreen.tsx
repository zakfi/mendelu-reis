import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Download,
  Eye,
  GraduationCap,
  KeyRound,
  Loader2,
  Monitor,
  Moon,
  PlusSquare,
  Share,
  ShieldCheck,
  Smartphone,
  Sun,
} from 'lucide-react';
import { api } from '@/api/client';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useApp } from '@/context/AppContext';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function detectInitialPlatform(): 'ios' | 'android' | 'desktop' {
  if (typeof navigator === 'undefined') return 'ios';
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return 'ios';
  if (/android/.test(ua)) return 'android';
  return 'ios';
}

export function LoginScreen() {
  const { setUser, pushToast, theme, toggleTheme } = useApp();
  const [mode, setMode] = useState<string>('credentials');
  const [installTab, setInstallTab] = useState<string>(() => detectInitialPlatform());
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);

  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [twoFaRequired, setTwoFaRequired] = useState(false);
  const [twoFaType, setTwoFaType] = useState<'sms' | 'totp' | 'unknown'>('unknown');
  const [twoFaCode, setTwoFaCode] = useState('');
  const [cookieVal, setCookieVal] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    setIsStandalone(standalone);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  async function handleNativeInstall() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      pushToast('success', 'Přehledný IS byl přidán na plochu jako aplikace.');
      setInstallPrompt(null);
    }
  }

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
    <div className="min-h-screen flex flex-col items-center justify-center p-6 bg-background text-foreground relative">
      <div className="absolute top-4 right-4">
        <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Přepnout motiv">
          {theme === 'dark' ? <Sun /> : <Moon />}
        </Button>
      </div>

      <div className="w-full max-w-md space-y-6 py-6">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center gap-3">
          <div className="flex size-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
            <GraduationCap className="size-6" />
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight">Přehledný IS</h1>
            <p className="text-sm text-muted-foreground">
              Rozvrh, reálné zkoušky, známky, soubory a odevzdávárny
            </p>
          </div>
        </div>

        {/* Auth Card */}
        <Card>
          <CardHeader>
            <CardTitle>Přihlášení</CardTitle>
            <CardDescription>
              Připoj se svým účtem IS MENDELU nebo si projdi interaktivní ukázku.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <Tabs
              value={mode}
              onValueChange={(v) => {
                setMode(String(v));
                setError(null);
              }}
            >
              <TabsList className="w-full">
                <TabsTrigger value="credentials">Účet IS</TabsTrigger>
                <TabsTrigger value="cookie">Cookie UISAuth</TabsTrigger>
              </TabsList>

              {error && (
                <Alert variant="destructive" className="mt-4">
                  <AlertCircle className="size-4" />
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <TabsContent value="credentials" className="mt-4">
                <form onSubmit={handleCredentialsSubmit} className="space-y-4">
                  {!twoFaRequired ? (
                    <>
                      <div className="grid gap-2">
                        <Label htmlFor="login">Uživatelské jméno (UČO / login)</Label>
                        <Input
                          id="login"
                          type="text"
                          required
                          autoComplete="username"
                          value={login}
                          onChange={(e) => setLogin(e.target.value)}
                          placeholder="např. xnovak12"
                        />
                      </div>

                      <div className="grid gap-2">
                        <Label htmlFor="password">Heslo</Label>
                        <Input
                          id="password"
                          type="password"
                          required
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                        />
                      </div>
                    </>
                  ) : (
                    <div className="grid gap-2">
                      <Label htmlFor="twofa" className="flex items-center gap-1.5">
                        <KeyRound className="size-3.5 text-primary" />
                        Ověřovací kód (
                        {twoFaType === 'sms' ? 'SMS' : twoFaType === 'totp' ? 'TOTP' : '2FA'})
                      </Label>
                      <Input
                        id="twofa"
                        type="text"
                        required
                        autoFocus
                        className="font-mono"
                        value={twoFaCode}
                        onChange={(e) => setTwoFaCode(e.target.value)}
                        placeholder={twoFaType === 'totp' ? '123456' : 'XXXX-XXXX'}
                      />
                      <Button
                        type="button"
                        variant="link"
                        size="xs"
                        className="w-fit px-0"
                        onClick={() => {
                          setTwoFaRequired(false);
                          setTwoFaCode('');
                        }}
                      >
                        Zpět na zadání loginu
                      </Button>
                    </div>
                  )}

                  <Button type="submit" disabled={submitting} className="w-full">
                    {submitting && <Loader2 className="animate-spin" />}
                    {submitting
                      ? 'Přihlašuji do IS MENDELU…'
                      : twoFaRequired
                        ? 'Ověřit kód'
                        : 'Přihlásit se do IS'}
                  </Button>
                </form>
              </TabsContent>

              <TabsContent value="cookie" className="mt-4">
                <form onSubmit={handleCookieSubmit} className="space-y-4">
                  <div className="text-xs text-muted-foreground leading-relaxed space-y-1">
                    <p>Pro přihlášení přes eID (NIA) nebo bez zadání hesla:</p>
                    <ol className="list-decimal list-inside space-y-0.5">
                      <li>
                        Přihlas se na <span className="font-mono text-foreground">is.mendelu.cz</span>
                      </li>
                      <li>
                        DevTools → Application → Cookies →{' '}
                        <span className="font-mono text-foreground">UISAuth</span>
                      </li>
                      <li>Zkopíruj hodnotu níže</li>
                    </ol>
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="cookie">Hodnota UISAuth</Label>
                    <Textarea
                      id="cookie"
                      required
                      rows={3}
                      className="font-mono text-xs"
                      value={cookieVal}
                      onChange={(e) => setCookieVal(e.target.value)}
                      placeholder="Vlož hodnotu cookie UISAuth…"
                    />
                  </div>
                  <Button type="submit" disabled={submitting} className="w-full">
                    {submitting && <Loader2 className="animate-spin" />}
                    {submitting ? 'Ověřuji session…' : 'Připojit přes UISAuth'}
                  </Button>
                </form>
              </TabsContent>
            </Tabs>

            <div className="relative flex items-center gap-3 py-1">
              <Separator className="flex-1" />
              <span className="text-xs text-muted-foreground">nebo</span>
              <Separator className="flex-1" />
            </div>

            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={handleDemo}
              className="w-full"
            >
              <Eye />
              Prohlédnout ukázku bez přihlášení
            </Button>
          </CardContent>

          <CardFooter className="border-t">
            <div className="flex items-start gap-2.5 text-xs text-muted-foreground">
              <ShieldCheck className="size-4 text-primary shrink-0 mt-0.5" />
              <p>
                Heslo se nikdy neukládá na disk — komunikace jde přímo na{' '}
                <span className="font-mono">is.mendelu.cz</span> a session žije jen v RAM.
              </p>
            </div>
          </CardFooter>
        </Card>

        {/* Add to Home Screen (PWA) Guide */}
        {!isStandalone && (
          <Card size="sm">
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Smartphone className="size-4 text-primary" />
                  Přidat na plochu jako aplikaci
                </CardTitle>
                <Badge variant="secondary">PWA</Badge>
              </div>
              <CardDescription className="text-xs">
                Spustí se přes celou obrazovku bez lišty prohlížeče — přesně jako klasická appka.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-3">
              {installPrompt && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleNativeInstall}
                  className="w-full"
                >
                  <Download />
                  Nainstalovat aplikaci jedním kliknutím
                </Button>
              )}

              <Tabs value={installTab} onValueChange={(v) => setInstallTab(String(v))}>
                <TabsList className="w-full">
                  <TabsTrigger value="ios">iPhone</TabsTrigger>
                  <TabsTrigger value="android">Android</TabsTrigger>
                  <TabsTrigger value="desktop">Počítač</TabsTrigger>
                </TabsList>

                <TabsContent value="ios" className="mt-3">
                  <ol className="space-y-2 text-xs text-muted-foreground">
                    <li className="flex items-start gap-2">
                      <Badge variant="outline" className="font-mono shrink-0">
                        1
                      </Badge>
                      <span>
                        Otevři tuhle stránku v prohlížeči <strong className="text-foreground">Safari</strong>.
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Badge variant="outline" className="font-mono shrink-0">
                        2
                      </Badge>
                      <span className="inline-flex items-center gap-1 flex-wrap">
                        Klepni dole na tlačítko <strong className="text-foreground">Sdílet</strong>{' '}
                        <Share className="size-3.5 text-primary inline" />.
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Badge variant="outline" className="font-mono shrink-0">
                        3
                      </Badge>
                      <span className="inline-flex items-center gap-1 flex-wrap">
                        Vyber <strong className="text-foreground">Přidat na plochu</strong>{' '}
                        <PlusSquare className="size-3.5 text-primary inline" /> a potvrď{' '}
                        <strong className="text-foreground">Přidat</strong>.
                      </span>
                    </li>
                  </ol>
                </TabsContent>

                <TabsContent value="android" className="mt-3">
                  <ol className="space-y-2 text-xs text-muted-foreground">
                    <li className="flex items-start gap-2">
                      <Badge variant="outline" className="font-mono shrink-0">
                        1
                      </Badge>
                      <span>
                        Otevři stránku v <strong className="text-foreground">Chrome</strong> a klepni
                        na menu <strong className="text-foreground">⋮</strong> vpravo nahoře.
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Badge variant="outline" className="font-mono shrink-0">
                        2
                      </Badge>
                      <span>
                        Vyber <strong className="text-foreground">Přidat na plochu</strong> nebo{' '}
                        <strong className="text-foreground">Nainstalovat aplikaci</strong>.
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Badge variant="outline" className="font-mono shrink-0">
                        3
                      </Badge>
                      <span>
                        Potvrď <strong className="text-foreground">Nainstalovat</strong> — na ploše
                        přibude ikona Přehledný IS.
                      </span>
                    </li>
                  </ol>
                </TabsContent>

                <TabsContent value="desktop" className="mt-3">
                  <ol className="space-y-2 text-xs text-muted-foreground">
                    <li className="flex items-start gap-2">
                      <Badge variant="outline" className="font-mono shrink-0">
                        1
                      </Badge>
                      <span className="inline-flex items-center gap-1 flex-wrap">
                        V Chrome / Edge klikni na ikonu instalace{' '}
                        <Monitor className="size-3.5 text-primary inline" /> vpravo v adresním řádku.
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Badge variant="outline" className="font-mono shrink-0">
                        2
                      </Badge>
                      <span>
                        V Safari na Macu: menu <strong className="text-foreground">Soubor → Přidat do Docku</strong>.
                      </span>
                    </li>
                  </ol>
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        )}

        <p className="text-center text-xs text-muted-foreground">
          Neoficiální studentský wrapper · není provozováno MENDELU
        </p>
      </div>
    </div>
  );
}
