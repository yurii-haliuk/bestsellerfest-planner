import { describe, expect, it } from 'vitest';
import { computeSchedule } from './schedule';
import { overlapClusters, resolveCluster, suggestRoute } from './route';
import type { Event, RawEvent, Stage } from '../types';

const stages: Stage[] = ['s1', 's2', 's3', 's4'].map((id) => ({ id, name: id, type: 'stage' as const }));

/** Подія з явними межами — щоб тести не залежали від правил тривалості. */
function ev(id: string, start: string, end: string, stageId = 's1', dayId = 'd1'): RawEvent {
  return {
    id, dayId, stageId, start, end, title: id, speakers: [],
    isFeatured: false, isOnline: false, isPaid: false, isBlock: false, personSlugs: [],
  };
}
const build = (raws: RawEvent[]): Event[] =>
  computeSchedule(raws, stages, { capMin: 90, lastMin: 60, fixedByStageType: {} });
const ids = (evs: Event[]) => evs.map((e) => e.id);

describe('overlapClusters', () => {
  it('п’ять одночасних подій — один кластер, а не десять пар', () => {
    const evs = build([
      ev('a', '15:00', '16:00', 's1'), ev('b', '15:00', '16:00', 's2'),
      ev('c', '15:00', '16:00', 's3'), ev('d', '15:00', '16:00', 's4'),
      ev('e', '15:30', '16:30', 's1', 'd1'),
    ]);
    const cl = overlapClusters(evs);
    expect(cl).toHaveLength(1);
    expect(cl[0].events).toHaveLength(5);
    expect([cl[0].startMin, cl[0].endMin]).toEqual([900, 990]);
  });

  it('ланцюжок A–B–C зливається в один кластер, хоча A і C не перетинаються', () => {
    const evs = build([ev('a', '15:00', '16:00'), ev('b', '15:30', '16:30', 's2'), ev('c', '16:00', '17:00', 's3')]);
    expect(overlapClusters(evs).map((c) => ids(c.events))).toEqual([['a', 'b', 'c']]);
  });

  it('різні дні й події без перетинів кластерів не утворюють', () => {
    const evs = build([
      ev('a', '15:00', '16:00'), ev('b', '16:00', '17:00', 's2'),
      ev('c', '15:00', '16:00', 's1', 'd2'),
    ]);
    expect(overlapClusters(evs)).toEqual([]);
  });
});

describe('resolveCluster', () => {
  it('маст-хев перемагає «так»', () => {
    const evs = build([ev('a', '15:00', '16:00'), ev('b', '15:00', '16:00', 's2')]);
    const r = resolveCluster(evs, (e) => (e.id === 'a' ? 3 : 2));
    expect(ids(r.keep)).toEqual(['a']);
    expect(ids(r.skip)).toEqual(['b']);
    expect(r.tie).toBe(false);
  });

  it('рівні оцінки — нічия, вибір за людиною', () => {
    const evs = build([ev('a', '15:00', '16:00'), ev('b', '15:00', '16:00', 's2')]);
    expect(resolveCluster(evs, () => 2).tie).toBe(true);
  });

  it('ланцюжок: два «так» по краях разом важать більше за один маст-хев посередині', () => {
    const evs = build([ev('a', '15:00', '16:00'), ev('b', '15:30', '16:30', 's2'), ev('c', '16:00', '17:00', 's3')]);
    const r = resolveCluster(evs, (e) => (e.id === 'b' ? 3 : 2));
    expect(ids(r.keep)).toEqual(['a', 'c']);
    expect(ids(r.skip)).toEqual(['b']);
    expect(r.tie).toBe(false);
  });

  it('ланцюжок: коли середня подія важить стільки ж, скільки краї разом, — нічия', () => {
    const evs = build([ev('a', '15:00', '16:00'), ev('b', '15:30', '16:30', 's2'), ev('c', '16:00', '17:00', 's3')]);
    expect(resolveCluster(evs, (e) => (e.id === 'b' ? 4 : 2)).tie).toBe(true);
  });

  it('короткий слот усередині довгої події', () => {
    const evs = build([ev('talk', '15:00', '16:00'), ev('sign', '15:00', '15:30', 's2')]);
    const r = resolveCluster(evs, (e) => (e.id === 'sign' ? 3 : 2));
    expect(ids(r.keep)).toEqual(['sign']);
  });
});

describe('suggestRoute', () => {
  const evs = build([
    ev('free', '11:00', '12:00'),
    ev('a', '15:00', '16:00'), ev('b', '15:00', '16:00', 's2'),
    ev('x', '18:00', '19:00'), ev('y', '18:00', '19:00', 's2'),
    ev('other-day', '15:00', '16:00', 's1', 'd2'),
  ]);
  const weight: Record<string, number> = { free: 2, a: 3, b: 2, x: 2, y: 2, 'other-day': 2 };
  const plan = suggestRoute(evs, (e) => weight[e.id]);

  it('маршрут = події без накладок + переможці однозначних кластерів', () => {
    expect(ids(plan.route)).toEqual(['free', 'a', 'other-day']);
    expect(ids(plan.skipped)).toEqual(['b']);
  });

  it('нічийні кластери не вирішує за людей', () => {
    expect(plan.undecided.map((c) => ids(c.events))).toEqual([['x', 'y']]);
    expect(ids(plan.route)).not.toContain('x');
    expect(ids(plan.route)).not.toContain('y');
  });

  it('у готовому маршруті немає жодної накладки', () => {
    expect(overlapClusters(plan.route)).toEqual([]);
  });
});
