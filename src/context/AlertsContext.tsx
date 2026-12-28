import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { AlertPrefs, AlertsStatus, ExamWatch } from '@shared/types';
import { api, type WatchTarget } from '@/api/client';
import { useApp } from '@/context/AppContext';
import { cacheScope, readSwr, writeSwr } from '@/lib/swrCache';

/** Whether this browser can receive notifications at all */
export type PushSupport = 'ok' | 'install-first' | 'blocked' | 'unsupported';

interface AlertsContextValue {
  status: AlertsStatus | null;
  /** This device is subscribed and the server knows about it */
  active: boolean;
  busy: boolean;
  support: PushSupport;
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
  enable: () => Promise<void>;
  disable: () => Promise<void>;
  setPref: (prefs: Partial<AlertPrefs>) => Promise<void>;
  sendTest: () => Promise<void>;
  findWatch: (target: WatchTarget) => ExamWatch | undefined;
  toggleWatch: (target: WatchTarget) => Promise<void>;
  removeWatch: (id: string) => Promise<void>;
}

const AlertsContext = createContext<AlertsContextValue | null>(null);

function detectSupport(): PushSupport {
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  if (ios && !standalone) return 'install-first';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission === 'denied' ? 'blocked' : 'ok';
}

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const bin = atob(base64url.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function usesKey(sub: PushSubscription, key: string): boolean {
  const used = sub.options.applicationServerKey;
  if (!used) return true;
  const a = new Uint8Array(used);
  const b = keyBytes(key);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

async function subscribeDevice(key: string): Promise<PushSubscription> {
  const existing = await currentSubscription();
  if (existing && usesKey(existing, key)) return existing;
  await existing?.unsubscribe();
  if (!(await navigator.serviceWorker.getRegistration())) {
    throw new Error('Appka se ještě instaluje. Načti ji znovu a zkus to.');
  }
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
}

function toTarget(w: ExamWatch): WatchTarget {
  return w.termId ? { termId: w.termId } : { code: w.code, subject: w.subject };
}

export function AlertsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useApp();
  const scope = cacheScope(user);
  const [status, setStatus] = useState<AlertsStatus | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [support, setSupport] = useState<PushSupport>(detectSupport);
  const [panelOpen, setPanelOpen] = useState(false);
  const pendingWatch = useRef<WatchTarget | null>(null);

  const apply = useCallback(
    (next: AlertsStatus) => {
      setStatus(next);
      writeSwr(scope, 'alerts', next);
    },
    [scope]
  );

  useEffect(() => {
    if (!user) {
      setStatus(null);
      return;
    }
    let cancelled = false;
    const remembered = readSwr<AlertsStatus>(scope, 'alerts');
    setStatus(remembered);
    (async () => {
      const sub = await currentSubscription().catch(() => null);
      const server = await api.getAlerts();
      let next = server;
      // The server forgot us (restart without a disk) or changed its key: sign up again quietly
      if (
        sub &&
        !user.demo &&
        remembered?.enabled &&
        (!server.enabled || !usesKey(sub, server.vapidPublicKey))
      ) {
        const fresh = await subscribeDevice(server.vapidPublicKey);
        next = await api.subscribeAlerts({
          subscription: fresh.toJSON(),
          prefs: remembered.prefs,
          watches: remembered.watches.map(toTarget),
        });
      }
      if (cancelled) return;
      setSubscribed(Boolean(sub));
      apply(next);
    })().catch(() => {
      // Offline or server waking up: the remembered status stays on screen
    });
    return () => {
      cancelled = true;
    };
  }, [user, scope, apply]);

  const run = useCallback(async (task: () => Promise<void>) => {
    setBusy(true);
    try {
      await task();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  const enable = useCallback(
    () =>
      run(async () => {
        // Must be the first await: Safari only shows the prompt directly after a tap
        const permission = await Notification.requestPermission();
        setSupport(detectSupport());
        if (permission !== 'granted') {
          throw new Error('Bez povolení notifikací ti nemám jak dát vědět.');
        }
        const key = status?.vapidPublicKey ?? (await api.getAlerts()).vapidPublicKey;
        const sub = await subscribeDevice(key);
        let next = await api.subscribeAlerts({ subscription: sub.toJSON() });
        setSubscribed(true);
        apply(next);
        const target = pendingWatch.current;
        pendingWatch.current = null;
        if (target) {
          next = await api.addWatch(target);
          apply(next);
          setPanelOpen(false);
          toast.success('Upozornění jsou zapnutá a termín hlídám.');
        } else {
          toast.success('Upozornění jsou zapnutá.');
        }
      }),
    [apply, run, status]
  );

  const disable = useCallback(
    () =>
      run(async () => {
        const sub = await currentSubscription();
        if (sub) {
          apply(await api.unsubscribeAlerts(sub.endpoint));
          await sub.unsubscribe();
        }
        setSubscribed(false);
        toast.info('Upozornění jsou na tomhle zařízení vypnutá.');
      }),
    [apply, run]
  );

  const active = Boolean(status?.demo || (status?.enabled && subscribed));

  const findWatch = useCallback(
    (target: WatchTarget) =>
      status?.watches.find((w) =>
        'termId' in target
          ? w.termId === target.termId
          : w.termId === null && w.code === target.code && w.subject === target.subject
      ),
    [status]
  );

  const removeWatch = useCallback(
    (id: string) => run(async () => apply(await api.removeWatch(id))),
    [apply, run]
  );

  const toggleWatch = useCallback(
    async (target: WatchTarget) => {
      const existing = findWatch(target);
      if (existing) return removeWatch(existing.id);
      if (!active) {
        pendingWatch.current = target;
        setPanelOpen(true);
        return;
      }
      await run(async () => {
        apply(await api.addWatch(target));
        toast.success('Hlídám. Dám ti vědět, až se něco změní.');
      });
    },
    [active, apply, findWatch, removeWatch, run]
  );

  return (
    <AlertsContext.Provider
      value={{
        status,
        active,
        busy,
        support,
        panelOpen,
        setPanelOpen: (open) => {
          if (!open) pendingWatch.current = null;
          setPanelOpen(open);
        },
        enable,
        disable,
        setPref: (prefs) => run(async () => apply(await api.setAlertPrefs(prefs))),
        sendTest: () =>
          run(async () => {
            const sub = await currentSubscription();
            if (!sub) throw new Error('Tohle zařízení nemá upozornění zapnutá.');
            await api.testAlert(sub.endpoint);
          }),
        findWatch,
        toggleWatch,
        removeWatch,
      }}
    >
      {children}
    </AlertsContext.Provider>
  );
}

export function useAlerts(): AlertsContextValue {
  const ctx = useContext(AlertsContext);
  if (!ctx) throw new Error('useAlerts must be used inside AlertsProvider');
  return ctx;
}
