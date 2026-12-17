import { describe, expect, it } from 'vitest';
import type { ExamTerm } from '../shared/types.js';
import { checkStaleBeforeMutation, validateOneClickUrl } from '../server/parsers/exams.js';

function makeTerm(overrides: Partial<ExamTerm>): ExamTerm {
  return {
    id: '100',
    section: 'available',
    code: 'EBC-ALG',
    subject: 'Algoritmizace',
    subjectId: '101',
    period: 'ZS 2026/2027',
    dateRaw: '20.12.2026 09:00',
    startIso: '2026-12-20T09:00',
    room: 'Q01',
    roomId: 'Q01',
    kind: 'zkouška',
    teacher: 'Dvořák',
    teacherId: '501',
    registeredCount: 10,
    capacity: 40,
    capacityRaw: '10/40',
    termType: 'regular',
    termTypeLabel: 'Řádný',
    regFrom: '',
    regTo: '',
    unregTo: '',
    clash: false,
    waitingList: false,
    completed: false,
    hasInfo: true,
    hasReason: false,
    oneClick: {
      action: 'register',
      url: 'https://is.mendelu.cz/auth/student/terminy_seznam.pl?termin=100;prihlasit_ihned=1',
    },
    isAppUrl: 'https://is.mendelu.cz/auth/student/terminy_prihlaseni.pl?termin=100',
    ...overrides,
  };
}

describe('Exam registration safety protocol', () => {
  it('strictly validates one-click URLs against expected term id and origin', () => {
    expect(
      validateOneClickUrl('terminy_seznam.pl?termin=100;prihlasit_ihned=1', '100')
    ).toEqual({
      action: 'register',
      url: 'https://is.mendelu.cz/auth/student/terminy_seznam.pl?termin=100;prihlasit_ihned=1',
    });

    // Wrong term ID rejected
    expect(validateOneClickUrl('terminy_seznam.pl?termin=999;prihlasit_ihned=1', '100')).toBeNull();
    // External origin rejected
    expect(
      validateOneClickUrl('https://evil.test/auth/student/terminy_seznam.pl?termin=100;prihlasit_ihned=1', '100')
    ).toBeNull();
    // Non-mutating URL rejected
    expect(validateOneClickUrl('terminy_seznam.pl?termin=100;zalozka=1', '100')).toBeNull();
  });

  it('allows registration when fresh state matches and no conflict exists', () => {
    const avail = makeTerm({ id: '100' });
    const reason = checkStaleBeforeMutation(
      { registered: [], available: [avail], blocked: [] },
      '100',
      'register',
      avail.oneClick!.url
    );
    expect(reason).toBeNull();
  });

  it('blocks registration if student already holds a term of the same subject & kind', () => {
    const held = makeTerm({
      id: '99',
      section: 'registered',
      dateRaw: '18.12.2026 09:00',
      oneClick: {
        action: 'unregister',
        url: 'https://is.mendelu.cz/auth/student/terminy_seznam.pl?termin=99;odhlasit_ihned=1',
      },
    });
    const avail = makeTerm({ id: '100' });
    const reason = checkStaleBeforeMutation(
      { registered: [held], available: [avail], blocked: [] },
      '100',
      'register',
      avail.oneClick!.url
    );
    expect(reason).toContain('už máš přihlášený termín');
  });

  it('blocks registration if term became blocked or disappeared in fresh list', () => {
    const blocked = makeTerm({ id: '100', section: 'blocked', oneClick: null });
    const reason = checkStaleBeforeMutation(
      { registered: [], available: [], blocked: [blocked] },
      '100',
      'register',
      'https://is.mendelu.cz/auth/student/terminy_seznam.pl?termin=100;prihlasit_ihned=1'
    );
    expect(reason).toContain('nelze přihlásit');
  });

  it('blocks mutation if IS changed the one-click URL', () => {
    const avail = makeTerm({ id: '100' });
    const reason = checkStaleBeforeMutation(
      { registered: [], available: [avail], blocked: [] },
      '100',
      'register',
      'https://is.mendelu.cz/auth/student/terminy_seznam.pl?termin=100;prihlasit_ihned=1;extra=1'
    );
    expect(reason).toContain('změnil');
  });
});
