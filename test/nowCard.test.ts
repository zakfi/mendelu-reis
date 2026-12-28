import { describe, expect, it } from 'vitest';
import { describeWhen, pickNow, type NowItem } from '../src/lib/nowCard.js';

const NOW = new Date(2027, 0, 11, 9, 0).getTime();
const at = (day: number, h: number, m = 0) => new Date(2027, 0, day, h, m).getTime();
const item = (kind: NowItem['kind'], start: number, minutes: number | null = 90): NowItem => ({
  kind, title: kind, place: '', start, end: minutes === null ? null : start + minutes * 60_000, subjectId: null, termId: null,
});

describe('Co teď', () => {
  it('prefers what is running', () => {
    const lesson = item('lesson', at(11, 8, 30));
    const { main, next } = pickNow([lesson, item('exam', at(12, 8))], NOW);
    expect(main).toBe(lesson);
    expect(next?.kind).toBe('exam');
    expect(describeWhen(lesson, NOW)).toBe('Teď, končí za 60 min');
  });

  it('puts an exam this week above a lesson tomorrow, but not above one in an hour', () => {
    const exam = item('exam', at(14, 8));
    expect(pickNow([item('lesson', at(12, 8)), exam], NOW).main).toBe(exam);
    const soon = item('lesson', at(11, 10));
    expect(pickNow([soon, exam], NOW).main).toBe(soon);
  });

  it('describes distance in natural Czech', () => {
    expect(describeWhen(item('lesson', at(11, 9, 25)), NOW)).toBe('Za 25 min');
    expect(describeWhen(item('lesson', at(11, 10, 30)), NOW)).toBe('Za 1 h 30 min');
    expect(describeWhen(item('lesson', at(11, 15)), NOW)).toBe('Dnes v 15:00');
    expect(describeWhen(item('exam', at(12, 8)), NOW)).toBe('Zítra v 8:00');
    expect(describeWhen(item('exam', at(14, 8)), NOW)).toBe('Za 3 dny');
    expect(describeWhen(item('exam', at(20, 8)), NOW)).toBe('Za 9 dní');
  });

  it('handles an empty agenda', () => {
    expect(pickNow([], NOW)).toEqual({ main: null, next: null });
  });
});
