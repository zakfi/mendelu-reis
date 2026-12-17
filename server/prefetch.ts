import type { ProxySession } from './sessions.js';
import { fetchExamTab1Shared } from './routes/exams.js';
import { fetchScheduleForSession } from './routes/schedule.js';
import { fetchSubjectsForSession } from './routes/subjects.js';
import { fetchSubmissionsForSession } from './routes/submissions.js';

const PREFETCH_COOLDOWN_MS = 1000 * 60 * 5; // At most once every 5 min per session

/**
 * Politely warms the session's RAM caches in two lightweight waves right after login/resume,
 * so switching to Zkoušky, Předměty, Soubory, or Odevzdávárny responds in ~5 ms.
 * Uses singleflight under the hood so IS is never hit redundantly.
 */
export function warmSessionCaches(session: ProxySession): void {
  if (session.demo || !session.uisAuth) return;
  const now = Date.now();
  if (now - session.lastPrefetchAt < PREFETCH_COOLDOWN_MS) return;
  session.lastPrefetchAt = now;

  // Fire-and-forget; never throws
  (async () => {
    try {
      // Wave 1: Schedule + Exams Tab 1 (shared singleflight)
      await Promise.allSettled([
        fetchScheduleForSession(session, false),
        fetchExamTab1Shared(session, false),
      ]);
      // Wave 2: Subjects (+ list.pl folders) + Submissions
      await Promise.allSettled([
        fetchSubjectsForSession(session, undefined, false),
        fetchSubmissionsForSession(session, false),
      ]);
    } catch {
      // Ignore background prefetch errors
    }
  })();
}
