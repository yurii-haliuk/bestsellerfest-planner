import { describe, expect, it } from 'vitest';
import { isDisputed, passesThreshold, pendingCount, wanters, type MemberPlan } from './group';
import type { Rating } from '../types';

function mp(id: string, ratings: Record<string, Rating>): MemberPlan {
  return { id, plan: { ratings, notes: {} } };
}

const plans: MemberPlan[] = [
  mp('a', { e1: 'must', e2: 'must', e3: 'no' }),
  mp('b', { e1: 'yes', e2: 'maybe', e3: 'yes' }),
  mp('c', { e1: 'no', e3: 'maybe' }),
];

describe('wanters — хто хоче на подію', () => {
  it('рахує лише must/yes', () => {
    expect(wanters('e1', plans)).toEqual(['a', 'b']);
    expect(wanters('e2', plans)).toEqual(['a']);
  });
  it('порожньо, якщо ніхто не оцінив', () => {
    expect(wanters('e404', plans)).toEqual([]);
  });
});

describe('passesThreshold — поріг спільности', () => {
  it('all: потрібні всі', () => {
    expect(passesThreshold(3, 3, 'all')).toBe(true);
    expect(passesThreshold(2, 3, 'all')).toBe(false);
  });
  it('majority: більше половини', () => {
    expect(passesThreshold(2, 3, 'majority')).toBe(true);
    expect(passesThreshold(2, 4, 'majority')).toBe(false);
    expect(passesThreshold(3, 5, 'majority')).toBe(true);
  });
  it('two: хоча б двоє (або всі, якщо соло)', () => {
    expect(passesThreshold(2, 5, 'two')).toBe(true);
    expect(passesThreshold(1, 5, 'two')).toBe(false);
    expect(passesThreshold(1, 1, 'two')).toBe(true); // соло: min(2, total)
  });
  it('any: хоч хтось', () => {
    expect(passesThreshold(1, 5, 'any')).toBe(true);
    expect(passesThreshold(0, 5, 'any')).toBe(false);
  });
});

describe('isDisputed — спірні події', () => {
  it('must проти no — спірна', () => {
    expect(isDisputed('e1', plans)).toBe(true); // a: must, c: no
  });
  it('must проти maybe — спірна (розкид 2)', () => {
    expect(isDisputed('e2', plans)).toBe(true); // must vs maybe
  });
  it('yes проти maybe — не спірна (розкид 1)', () => {
    expect(isDisputed('e3', [mp('a', { e3: 'yes' }), mp('b', { e3: 'maybe' })])).toBe(false);
  });
  it('одна оцінка — не спірна', () => {
    expect(isDisputed('x', [mp('a', { x: 'must' }), mp('b', {})])).toBe(false);
  });
  it('ніхто не хоче — не спірна, навіть із розкидом', () => {
    expect(isDisputed('x', [mp('a', { x: 'maybe' }), mp('b', { x: 'no' })])).toBe(false);
  });
});

describe('pendingCount', () => {
  it('рахує тих, хто не оцінив', () => {
    expect(pendingCount('e2', plans)).toBe(1); // c не оцінив e2
    expect(pendingCount('e1', plans)).toBe(0);
  });
});
