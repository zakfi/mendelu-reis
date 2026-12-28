import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AlertPrefs } from '../../shared/types.js';
import { sealJson, unsealJson, type ProxySession } from '../sessions.js';
import type { AlertMessage, StoredWatch } from './logic.js';

export interface PushSub {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface AlertRecord {
  id: string;
  personId: string;
  login: { uisAuth: string; loginHint?: string; studiumId: string | null; obdobiId: string | null };
  subs: PushSub[];
  prefs: AlertPrefs;
  watches: StoredWatch[];
  /** Reminder key -> when it was sent */
  sent: Record<string, number>;
  /** Digests of last seen results, per study and period */
  grades: Record<string, Record<string, string>>;
  points: Record<string, Record<string, string>>;
  outbox: AlertMessage[];
  expired: boolean;
  strikes: number;
  nextExams: number;
  nextDeadlines: number;
  nextGrades: number;
  lastCheckedAt: number | null;
  lastSeenAt: number;
}

const DATA_DIR = process.env.ALERTS_DATA_DIR || path.resolve(process.cwd(), '.data');
const FILE = path.join(DATA_DIR, 'alerts.sealed');

/** Without a mounted disk the host wipes our file on every restart and may put us to sleep. */
export const alertsReliable =
  process.env.NODE_ENV !== 'production' || Boolean(process.env.ALERTS_DATA_DIR);

let records: Map<string, AlertRecord> | null = null;

export function alertRecords(): Map<string, AlertRecord> {
  if (records) return records;
  let list: AlertRecord[] = [];
  if (fs.existsSync(FILE)) {
    const opened = unsealJson<AlertRecord[]>(fs.readFileSync(FILE, 'utf8'));
    if (opened) list = opened;
    else console.error('Uložená upozornění nejde rozšifrovat (změnil se SESSION_SECRET?).');
  }
  records = new Map(list.map((r) => [r.personId, r]));
  return records;
}

export function saveAlerts(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    const tmp = `${FILE}.tmp`;
    fs.writeFileSync(tmp, sealJson([...alertRecords().values()]), { mode: 0o600 });
    fs.renameSync(tmp, FILE);
  } catch (err) {
    console.error('Upozornění se nepodařilo uložit:', (err as Error).message);
  }
}

function loginOf(session: ProxySession): AlertRecord['login'] {
  return {
    uisAuth: session.uisAuth,
    loginHint: session.loginHint,
    studiumId: session.activeStudiumId,
    obdobiId: session.activeObdobiId,
  };
}

export function upsertRecord(session: ProxySession, personId: string): AlertRecord {
  const existing = alertRecords().get(personId);
  if (existing) {
    adoptLogin(session, personId);
    return existing;
  }
  const record: AlertRecord = {
    id: crypto.randomBytes(8).toString('hex'),
    personId,
    login: loginOf(session),
    subs: [],
    prefs: { deadlines: true, grades: true },
    watches: [],
    sent: {},
    grades: {},
    points: {},
    outbox: [],
    expired: false,
    strikes: 0,
    nextExams: 0,
    nextDeadlines: 0,
    nextGrades: 0,
    lastCheckedAt: null,
    lastSeenAt: Date.now(),
  };
  alertRecords().set(personId, record);
  return record;
}

/** Points the watcher at a login that has just been proven valid. */
export function adoptLogin(session: ProxySession, personId: string): void {
  const record = alertRecords().get(personId);
  if (!record || session.demo) return;
  record.login = loginOf(session);
  record.expired = false;
  record.strikes = 0;
  record.lastSeenAt = Date.now();
}

/** Resuming a browser does not prove its token is newer, so it only replaces an expired one. */
export function touchRecord(session: ProxySession, personId: string): void {
  const record = alertRecords().get(personId);
  if (!record || session.demo) return;
  if (record.expired && record.login.uisAuth !== session.uisAuth) adoptLogin(session, personId);
  record.lastSeenAt = Date.now();
  saveAlerts();
}

export function removeEndpoint(endpoint: string): void {
  for (const [personId, r] of alertRecords()) {
    const kept = r.subs.filter((s) => s.endpoint !== endpoint);
    if (kept.length === r.subs.length) continue;
    r.subs = kept;
    // Nobody left to notify: forget the student including the stored login
    if (kept.length === 0) alertRecords().delete(personId);
  }
}
