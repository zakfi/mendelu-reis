import crypto from 'node:crypto';
import webpush from 'web-push';
import { deriveKey } from '../sessions.js';
import type { AlertMessage } from './logic.js';
import type { PushSub } from './store.js';

const CONTACT = 'https://prehledny-is.onrender.com';

// Only real browser push services, so a crafted subscription cannot make us call arbitrary hosts
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /(^|\.)push\.apple\.com$/,
  /(^|\.)push\.services\.mozilla\.com$/,
  /(^|\.)notify\.windows\.com$/,
];

let keys: { publicKey: string; privateKey: string } | null = null;

/** Derived from SESSION_SECRET so subscriptions survive restarts without another env variable. */
export function vapidKeys(): { publicKey: string; privateKey: string } {
  if (keys) return keys;
  const ecdh = crypto.createECDH('prime256v1');
  const secret = deriveKey('web-push-vapid');
  ecdh.setPrivateKey(secret);
  keys = {
    publicKey: ecdh.getPublicKey().toString('base64url'),
    privateKey: secret.toString('base64url'),
  };
  return keys;
}

export function parseSubscription(raw: unknown): PushSub | null {
  const r = raw as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  const { endpoint, keys: k } = r ?? {};
  if (typeof endpoint !== 'string' || endpoint.length > 2000) return null;
  if (typeof k?.p256dh !== 'string' || typeof k.auth !== 'string') return null;
  if (!/^[\w-]{80,100}=*$/.test(k.p256dh) || !/^[\w-]{20,30}=*$/.test(k.auth)) return null;
  try {
    const url = new URL(endpoint);
    if (url.protocol !== 'https:' || url.port) return null;
    if (!PUSH_HOSTS.some((h) => h.test(url.hostname))) return null;
  } catch {
    return null;
  }
  return { endpoint, keys: { p256dh: k.p256dh, auth: k.auth } };
}

export async function sendPush(sub: PushSub, msg: AlertMessage): Promise<'ok' | 'gone' | 'retry'> {
  const { publicKey, privateKey } = vapidKeys();
  try {
    await webpush.sendNotification(
      sub,
      JSON.stringify({ title: msg.title, body: msg.body, url: msg.url, tag: msg.tag }),
      {
        vapidDetails: { subject: CONTACT, publicKey, privateKey },
        TTL: Math.max(60, Math.round((msg.expiresAt - Date.now()) / 1000)),
        urgency: msg.urgent ? 'high' : 'normal',
        timeout: 15000,
      }
    );
    return 'ok';
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) return 'gone';
    console.error('Push se nepodařilo doručit, HTTP', status ?? 'bez odpovědi');
    return 'retry';
  }
}
