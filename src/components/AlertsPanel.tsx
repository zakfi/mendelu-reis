import { BellRing, X } from 'lucide-react';
import type { AlertPrefs } from '@shared/types';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { useAlerts, type PushSupport } from '@/context/AlertsContext';

const PREF_ROWS: { key: keyof AlertPrefs; label: string; hint: string }[] = [
  {
    key: 'deadlines',
    label: 'Termíny a zkoušky',
    hint: 'Den předem: odevzdání, konec přihlašování a odhlašování, zkouška.',
  },
  {
    key: 'grades',
    label: 'Známky a body',
    hint: 'Když v ISu přibude hodnocení nebo se změní průběžné body.',
  },
];

const SUPPORT_HELP: Record<Exclude<PushSupport, 'ok'>, string> = {
  'install-first':
    'Na iPhonu chodí upozornění jen appce na ploše. V Safari klepni na Sdílet, vyber Přidat na plochu a otevři appku odtamtud.',
  blocked:
    'Notifikace máš pro tuhle appku zakázané. Povol je v nastavení telefonu nebo prohlížeče a vrať se sem.',
  unsupported: 'Tenhle prohlížeč upozornění neumí. Zkus Chrome, Edge, Firefox nebo aktuální Safari.',
};

export function AlertsPanel() {
  const a = useAlerts();
  const { status } = a;
  const checked = status?.lastCheckedAt ? new Date(status.lastCheckedAt) : null;

  return (
    <Sheet open={a.panelOpen} onOpenChange={a.setPanelOpen}>
      <SheetContent className="data-[side=right]:sm:max-w-md overflow-y-auto pt-safe-header">
        <SheetHeader className="pr-12">
          <SheetTitle>Upozornění</SheetTitle>
          <SheetDescription>Hlídač zkoušek, termíny a nové známky</SheetDescription>
        </SheetHeader>

        <div className="px-6 pb-8 space-y-6">
          {status?.demo ? (
            <p className="text-sm text-muted-foreground">
              V ukázce si hlídání můžeš vyzkoušet, ale notifikace nechodí. Zapneš je po přihlášení
              svým účtem.
            </p>
          ) : a.active ? (
            <>
              {status?.expired && (
                <Alert variant="destructive">
                  <AlertDescription>
                    IS tě odhlásil, takže hlídání stojí. Odhlas se tady a přihlas znovu.
                  </AlertDescription>
                </Alert>
              )}
              <div className="space-y-5">
                {PREF_ROWS.map((row) => (
                  <div key={row.key} className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <Label htmlFor={`alert-${row.key}`}>{row.label}</Label>
                      <p className="text-xs text-muted-foreground">{row.hint}</p>
                    </div>
                    <Switch
                      id={`alert-${row.key}`}
                      checked={status?.prefs[row.key] ?? true}
                      disabled={a.busy}
                      onCheckedChange={(on) => a.setPref({ [row.key]: on })}
                    />
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <p className="text-sm">
                Dám ti vědět, když se uvolní místo na zkoušce, učitel vypíše nový termín, blíží se
                odevzdání nebo přibude známka.
              </p>
              <p className="text-sm text-muted-foreground">
                Aby to šlo i se zavřenou appkou, server si uloží tvoje přihlášení do ISu
                (zašifrované, bez hesla) a bude IS pravidelně kontrolovat. Sám tě nikam nepřihlásí.
                Po vypnutí se přihlášení smaže.
              </p>
              {a.support === 'ok' ? (
                <Button className="w-full" disabled={a.busy} onClick={a.enable}>
                  <BellRing />
                  Zapnout upozornění
                </Button>
              ) : (
                <Alert>
                  <AlertDescription>{SUPPORT_HELP[a.support]}</AlertDescription>
                </Alert>
              )}
            </div>
          )}

          {a.active && (
            <div className="space-y-2">
              <h3 className="text-sm font-medium">Hlídané zkoušky</h3>
              {status?.watches.length ? (
                <ul className="divide-y rounded-2xl border">
                  {status.watches.map((w) => (
                    <li key={w.id} className="pl-4 pr-2 py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{w.subject}</div>
                        <div className="text-xs text-muted-foreground">
                          {w.termId ? w.dateRaw : 'Čekám na první termín'}
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Přestat hlídat ${w.subject}`}
                        disabled={a.busy}
                        onClick={() => a.removeWatch(w.id)}
                      >
                        <X />
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Zatím nic. Ve Zkouškách dej Hlídat u termínu, na který se nejde přihlásit.
                </p>
              )}
            </div>
          )}

          {a.active && !status?.demo && (
            <div className="space-y-4">
              {status && !status.reliable && (
                <Alert>
                  <AlertDescription>
                    Server teď běží v režimu, kdy při nečinnosti usíná. Hlídá, jen když je vzhůru,
                    takže se na upozornění zatím nespoléhej.
                  </AlertDescription>
                </Alert>
              )}
              <p className="text-xs text-muted-foreground">
                {checked
                  ? `Naposledy zkontrolováno ${checked.toLocaleString('cs-CZ', {
                      day: 'numeric',
                      month: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}.`
                  : 'První kontrola proběhne během chvilky.'}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" disabled={a.busy} onClick={a.sendTest}>
                  Poslat zkušební
                </Button>
                <Button variant="ghost" size="sm" disabled={a.busy} onClick={a.disable}>
                  Vypnout na tomhle zařízení
                </Button>
              </div>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
