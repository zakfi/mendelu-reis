import { useEffect, useRef, useSyncExternalStore } from 'react';

export type ConnectionState = 'ok' | 'waking' | 'offline';

const SYNC_KEY = 'prehledny_is_cache_v1:last_sync';
const SLOW_AFTER_MS = 4000;

let state: ConnectionState =
  typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'ok';
let hasResponded = false;
const listeners = new Set<() => void>();

function setState(next: ConnectionState): void {
  if (next === state) return;
  state = next;
  listeners.forEach((l) => l());
}

if (typeof window !== 'undefined') {
  window.addEventListener('offline', () => setState('offline'));
  window.addEventListener('online', () => setState('ok'));
}

/** Watches API calls to tell a sleeping server and a missing connection apart from normal loading. */
export async function trackRequest(send: () => Promise<Response>): Promise<Response> {
  // Once the server has answered, a slow response means slow IS, not a cold start
  const timer = hasResponded
    ? undefined
    : setTimeout(() => {
        if (!hasResponded && state === 'ok') setState('waking');
      }, SLOW_AFTER_MS);
  try {
    const res = await send();
    hasResponded = true;
    setState('ok');
    if (res.ok) {
      try {
        localStorage.setItem(SYNC_KEY, String(Date.now()));
      } catch {
        // Storage may be full or blocked
      }
    }
    return res;
  } catch (err) {
    setState('offline');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function useConnection(): ConnectionState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state
  );
}

export function lastSyncLabel(): string | null {
  const at = Number(localStorage.getItem(SYNC_KEY));
  if (!at) return null;
  const d = new Date(at);
  const time = d.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString()
    ? `dnes ${time}`
    : `${d.getDate()}. ${d.getMonth() + 1}. ${time}`;
}

/** Runs the callback when the device gets its connection back. */
export function useReconnect(callback: () => void): void {
  const latest = useRef(callback);
  latest.current = callback;
  useEffect(() => {
    const run = () => latest.current();
    window.addEventListener('online', run);
    return () => window.removeEventListener('online', run);
  }, []);
}
