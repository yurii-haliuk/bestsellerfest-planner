import { describe, expect, it } from 'vitest';
import { desire, isDisputed, passesThreshold, pendingCount, wanters, type Voter } from './group';

const voters: Voter[] = [
  { id: 'a', ratings: { e1: 'must', e2: 'must', e3: 'no' } },
  { id: 'b', ratings: { e1: 'yes', e2: 'maybe', e3: 'yes' } },
  { id: 'c', ratings: { e1: 'no', e3: 'maybe' } },
];

describe('wanters — хто хоче на подію', () => {
  it('рахує лише must/yes', () => {
    expect(wanters('e1', voters)).toEqual(['a', 'b']);
    expect(wanters('e2', voters)).toEqual(['a']);
  });
  it('порожньо, якщо ніхто не оцінив', () => {
    expect(wanters('e404', voters)).toEqual([]);
  });
});

describe('desire — сумарна вага бажання', () => {
  it('must=3, yes=2; maybe і no не додають', () => {
    expect(desire('e1', voters)).toBe(5);
    expect(desire('e2', voters)).toBe(3);
    expect(desire('e3', voters)).toBe(2);
    expect(desire('e404', voters)).toBe(0);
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
  it('two: хоча б двоє (а соло — один)', () => {
    expect(passesThreshold(2, 5, 'two')).toBe(true);
    expect(passesThreshold(1, 5, 'two')).toBe(false);
    expect(passesThreshold(1, 1, 'two')).toBe(true);
  });
  it('any: хоч хтось', () => {
    expect(passesThreshold(1, 5, 'any')).toBe(true);
  });
  it('нуль охочих не проходить жоден поріг', () => {
    for (const t of ['all', 'majority', 'two', 'any'] as const)
      expect(passesThreshold(0, 3, t)).toBe(false);
  });
});

describe('isDisputed — спірні події', () => {
  it('must проти no — спірна', () => {
    expect(isDisputed('e1', voters)).toBe(true);
  });
  it('must проти maybe — розкид 2 щаблі, спірна', () => {
    expect(isDisputed('e2', voters)).toBe(true);
  });
  it('yes проти maybe — сусідні щаблі, не спірна', () => {
    expect(isDisputed('e9', [
      { id: 'a', ratings: { e9: 'yes' } },
      { id: 'b', ratings: { e9: 'maybe' } },
    ])).toBe(false);
  });
  it('maybe проти no — ніхто не хоче, не спірна', () => {
    expect(isDisputed('e9', [
      { id: 'a', ratings: { e9: 'maybe' } },
      { id: 'b', ratings: { e9: 'no' } },
    ])).toBe(false);
  });
  it('оцінив лише один — не спірна', () => {
    expect(isDisputed('e2', [voters[0], voters[2]])).toBe(false);
  });
});

describe('pendingCount', () => {
  it('рахує тих, хто ще не оцінив', () => {
    expect(pendingCount('e2', voters)).toBe(1);
    expect(pendingCount('e1', voters)).toBe(0);
  });
});
