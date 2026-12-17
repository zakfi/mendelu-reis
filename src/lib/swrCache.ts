import type { UserSessionInfo } from '@shared/types';

const PREFIX = 'prehledny_is_cache_v1:';
const USER_KEY = `${PREFIX}last_user`;
const MAX_AGE_MS = 1000 * 60 * 60 * 24 * 7; // 7 days max offline cache

interface StoredEntry<T> {
  savedAt: number;
  data: T;
}

const mem = new Map<string, StoredEntry<unknown>>();

export function cacheScope(user: UserSessionInfo | null): string {
  if (!user) return 'anon';
  return `${user.demo ? 'demo' : 'live'}:${user.personId || 'u'}:${user.activeStudy.studiumId || 's'}`;
}

export function readSwr<T>(scope: string, key: string): T | null {
  const fullKey = `${PREFIX}${scope}:${key}`;
  const inMem = mem.get(fullKey) as StoredEntry<T> | undefined;
  if (inMem) {
    if (Date.now() - inMem.savedAt < MAX_AGE_MS) return inMem.data;
    mem.delete(fullKey);
  }
  try {
    const raw = localStorage.getItem(fullKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredEntry<T>;
    if (!parsed || Date.now() - parsed.savedAt > MAX_AGE_MS) {
      localStorage.removeItem(fullKey);
      return null;
    }
    mem.set(fullKey, parsed);
    return parsed.data;
  } catch {
    return null;
  }
}

export function writeSwr<T>(scope: string, key: string, data: T): void {
  const fullKey = `${PREFIX}${scope}:${key}`;
  const entry: StoredEntry<T> = { savedAt: Date.now(), data };
  mem.set(fullKey, entry);
  try {
    localStorage.setItem(fullKey, JSON.stringify(entry));
  } catch {
    // Ignore storage quota errors
  }
}

export function readCachedUser(): UserSessionInfo | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredEntry<UserSessionInfo>;
    if (!parsed?.data?.authenticated || Date.now() - parsed.savedAt > MAX_AGE_MS) {
      localStorage.removeItem(USER_KEY);
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

export function writeCachedUser(user: UserSessionInfo | null): void {
  try {
    if (!user) {
      localStorage.removeItem(USER_KEY);
      return;
    }
    localStorage.setItem(USER_KEY, JSON.stringify({ savedAt: Date.now(), data: user }));
  } catch {
    // ignore
  }
}

export function clearAllSwrCache(): void {
  mem.clear();
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIX)) toRemove.push(k);
    }
    for (const k of toRemove) localStorage.removeItem(k);
  } catch {
    // ignore
  }
}
