import { describe, expect, it } from 'vitest';
import type { ExamTerm, SubjectRow, SubmissionItem } from '../shared/types.js';
import {
  collectReminders,
  createWatch,
  diffGrades,
  diffPoints,
  evaluateWatches,
  type TermLists,
} from '../server/alerts/logic.js';
import { pragueHour, pragueIsoToMs } from '../server/alerts/pragueTime.js';
import { parseSubscription, vapidKeys } from '../server/alerts/push.js';
import { parseCzechDateTime } from '../server/parsers/html.js';

const NOW = Date.parse('2027-01-10T10:00:00Z'); // 11:00 in Prague

function term(over: Partial<ExamTerm>): ExamTerm {
  return {
    id: '1', section: 'blocked', code: 'EBC-DBS', subject: 'Databázové systémy', subjectId: '102',
    period: '', dateRaw: '20.01.2027 09:00', startIso: '2027-01-20T09:00', room: 'Q01', roomId: null,
    kind: 'zkouška', teacher: '', teacherId: null, registeredCount: 40, capacity: 40,
    capacityRaw: '40/40', termType: 'regular', termTypeLabel: 'Řádný', regFrom: '', regTo: '',
    unregTo: '', clash: false, waitingList: false, completed: false, hasInfo: true, hasReason: true,
    oneClick: null, isAppUrl: '', ...over,
  };
}
const lists = (over: Partial<TermLists>): TermLists => ({ registered: [], available: [], blocked: [], ...over });
const freed = term({ section: 'available', registeredCount: 39, capacityRaw: '39/40' });

describe('parseCzechDateTime', () => {
  it('reads the time, not the day and month', () => {
    expect(parseCzechDateTime('24.12.2026 09:30 (čt)')).toBe('2026-12-24T09:30');
    expect(parseCzechDateTime('po 4.1.2027 8.00')).toBe('2027-01-04T08:00');
    expect(parseCzechDateTime('4.1.2027')).toBe('2027-01-04T00:00');
    expect(parseCzechDateTime('--')).toBeNull();
  });
});

describe('Prague time', () => {
  it('converts IS wall clock to real time in winter and summer', () => {
    expect(pragueIsoToMs('2027-01-10T11:00')).toBe(NOW);
    expect(pragueIsoToMs('2027-07-10T12:00')).toBe(Date.parse('2027-07-10T10:00:00Z'));
    expect(pragueHour(NOW)).toBe(11);
  });
});

describe('exam watcher', () => {
  it('announces a freed seat once', () => {
    const watch = createWatch({ termId: '1' }, lists({ blocked: [term({})] }))!;
    const first = evaluateWatches([watch], lists({ available: [freed] }), NOW);
    expect(first.messages).toHaveLength(1);
    expect(first.messages[0]).toMatchObject({ title: 'Uvolnilo se místo na zkoušce', url: '/zkousky?termin=1' });
    expect(evaluateWatches(first.watches, lists({ available: [freed] }), NOW).messages).toHaveLength(0);
  });

  it('announces again after the term filled up in between', () => {
    const watch = createWatch({ termId: '1' }, lists({ blocked: [term({})] }))!;
    const a = evaluateWatches([watch], lists({ available: [freed] }), NOW);
    const b = evaluateWatches(a.watches, lists({ blocked: [term({})] }), NOW);
    expect(b.messages).toHaveLength(0);
    expect(evaluateWatches(b.watches, lists({ available: [freed] }), NOW).messages).toHaveLength(1);
  });

  it('reports a free seat even if IS still blocks the student', () => {
    const watch = createWatch({ termId: '1' }, lists({ blocked: [term({})] }))!;
    const res = evaluateWatches([watch], lists({ blocked: [term({ registeredCount: 39 })] }), NOW);
    expect(res.messages[0].title).toBe('Na termínu se uvolnilo místo');
  });

  it('announces a new term of the watched subject only', () => {
    const watch = createWatch({ code: 'EBC-DBS', subject: 'Databázové systémy' }, lists({}))!;
    const res = evaluateWatches(
      [watch],
      lists({ available: [term({ id: '2', section: 'available', registeredCount: 0 }), term({ id: '3', code: 'EBC-OS' })] }),
      NOW
    );
    expect(res.messages.map((m) => m.url)).toEqual(['/zkousky?termin=2']);
  });

  it('stays quiet and keeps the watch when IS returns an empty page', () => {
    const watch = createWatch({ termId: '1' }, lists({ blocked: [term({})] }))!;
    const gap = evaluateWatches([watch], lists({}), NOW);
    expect(gap.watches).toHaveLength(1);
    expect(evaluateWatches(gap.watches, lists({ blocked: [term({})] }), NOW).messages).toHaveLength(0);
  });

  it('stops watching after registration or once the term is over', () => {
    const watch = createWatch({ termId: '1' }, lists({ blocked: [term({})] }))!;
    expect(evaluateWatches([watch], lists({ registered: [term({ section: 'registered' })] }), NOW).watches).toEqual([]);
    expect(evaluateWatches([watch], lists({}), NOW + 1000 * 60 * 60 * 24 * 30).watches).toEqual([]);
  });
});

describe('reminders', () => {
  const sub = (deadlineIso: string) =>
    ({ id: '7', title: 'Projekt', subject: 'DBS', deadline: 'x', deadlineIso }) as SubmissionItem;

  it('covers only the next 24 hours', () => {
    const keys = (iso: string) => collectReminders({ exams: null, submissions: [sub(iso)] }, NOW).length;
    expect(keys('2027-01-10T23:59')).toBe(1);
    expect(keys('2027-01-12T23:59')).toBe(0);
    expect(keys('2027-01-10T10:30')).toBe(0);
  });

  it('merges closing registration of one subject and skips subjects already taken', () => {
    const open = (id: string) =>
      term({ id, section: 'available', registeredCount: 1, regTo: '10.01.2027 20:00' });
    const exams = lists({ available: [open('1'), open('2')] });
    expect(collectReminders({ exams, submissions: [] }, NOW)).toHaveLength(1);
    const taken = { ...exams, registered: [term({ id: '9', section: 'registered' })] };
    expect(collectReminders({ exams: taken, submissions: [] }, NOW)).toHaveLength(0);
  });
});

describe('grades and points', () => {
  const subject = (grade: string | null) => ({ id: '102', name: 'DBS', grade, result: '', resultDate: '' }) as SubjectRow;

  it('takes the first look as a baseline, then reports changes', () => {
    const base = diffGrades({}, [subject(null)], NOW);
    expect(base.messages).toHaveLength(0);
    const next = diffGrades(base.known, [subject('B')], NOW);
    expect(next.messages[0].body).toBe('DBS: B');
    expect(diffGrades(next.known, [subject('B')], NOW).messages).toHaveLength(0);
  });

  it('ignores an empty sheet page after real points', () => {
    const sheet = (v: string) => [{ section: '', title: 'Test', headers: ['b'], rows: [[v]] }];
    const base = diffPoints({}, { id: '1', name: 'OS' }, sheet('5'), NOW);
    const gap = diffPoints(base.known, { id: '1', name: 'OS' }, [], NOW);
    expect(gap.messages).toHaveLength(0);
    expect(diffPoints(gap.known, { id: '1', name: 'OS' }, sheet('5'), NOW).messages).toHaveLength(0);
    expect(diffPoints(gap.known, { id: '1', name: 'OS' }, sheet('9'), NOW).messages).toHaveLength(1);
  });
});

describe('push', () => {
  const keys = { p256dh: 'A'.repeat(87), auth: 'B'.repeat(22) };
  it('accepts browser push services and nothing else', () => {
    expect(parseSubscription({ endpoint: 'https://web.push.apple.com/abc', keys })).not.toBeNull();
    for (const endpoint of [
      'http://web.push.apple.com/abc',
      'https://169.254.169.254/latest',
      'https://web.push.apple.com.evil.cz/x',
      'https://evilpush.apple.com/x',
    ]) {
      expect(parseSubscription({ endpoint, keys })).toBeNull();
    }
  });
  it('derives a valid P-256 key pair', () => {
    expect(Buffer.from(vapidKeys().publicKey, 'base64url')).toHaveLength(65);
    expect(Buffer.from(vapidKeys().privateKey, 'base64url')).toHaveLength(32);
  });
});
