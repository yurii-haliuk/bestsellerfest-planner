import { describe, expect, it } from 'vitest';
import { computeSchedule, findOverlaps, toMin, toTime } from './schedule';
import type { DurationRules, RawEvent, Stage } from '../types';

const stages: Stage[] = [
  { id: 'yarmarok', name: 'Ярмарок', type: 'fair' },
  { id: 'club', name: 'КЛУБ', type: 'stage' },
  { id: 'auto1', name: 'Локація 1', type: 'autograph' },
];
const rules: DurationRules = { capMin: 90, lastMin: 60, fixedByStageType: { autograph: 30 } };

let n = 0;
export function raw(partial: Partial<RawEvent> & { start: string }): RawEvent {
  return {
    id: partial.id ?? `e${n++}`,
    dayId: 'd1',
    stageId: 'club',
    title: 't',
    speakers: [],
    isFeatured: false,
    isOnline: false,
    isPaid: false,
    isBlock: false,
    personSlugs: [],
    ...partial,
  };
}
const run = (evs: RawEvent[], r = rules) => computeSchedule(evs, stages, r);
const get = (evs: ReturnType<typeof run>, id: string) => evs.find((e) => e.id === id)!;

describe('час', () => {
  it('конвертує туди й назад', () => {
    expect(toMin('13:30')).toBe(810);
    expect(toTime(810)).toBe('13:30');
  });
});

describe('computeSchedule — виведення тривалості', () => {
  it('тривалість = до наступної події на сцені', () => {
    const evs = run([raw({ id: 'a', start: '13:00' }), raw({ id: 'b', start: '14:00' })]);
    expect(get(evs, 'a').durationMin).toBe(60);
    expect(get(evs, 'a').end).toBe('14:00');
  });

  it('стеля capMin при великому розриві', () => {
    const evs = run([raw({ id: 'a', start: '13:00' }), raw({ id: 'b', start: '15:00' })]);
    expect(get(evs, 'a').durationMin).toBe(90);
    expect(get(evs, 'a').end).toBe('14:30');
  });

  it('остання подія дня на сцені — lastMin', () => {
    expect(run([raw({ id: 'a', start: '18:00' })])[0].end).toBe('19:00');
  });

  it('короткий розрив меншає без стелі', () => {
    const evs = run([raw({ id: 'a', start: '19:00' }), raw({ id: 'b', start: '19:30' })]);
    expect(get(evs, 'a').durationMin).toBe(30);
  });

  it('фіксований слот для типу сцени не залежить від сусідів', () => {
    const evs = run([
      raw({ id: 'a', start: '14:00', stageId: 'auto1' }),
      raw({ id: 'b', start: '17:00', stageId: 'auto1' }),
    ]);
    expect(get(evs, 'a').durationMin).toBe(30);
    expect(get(evs, 'b').durationMin).toBe(30);
  });

  it('правила беруться з пакета, а не зашиті в код', () => {
    const custom: DurationRules = { capMin: 45, lastMin: 20, fixedByStageType: {} };
    const evs = run(
      [
        raw({ id: 'a', start: '13:00' }),
        raw({ id: 'b', start: '15:00' }),
        raw({ id: 'c', start: '14:00', stageId: 'auto1' }),
      ],
      custom,
    );
    expect(get(evs, 'a').durationMin).toBe(45);
    expect(get(evs, 'b').durationMin).toBe(20);
    expect(get(evs, 'c').durationMin).toBe(20); // без фіксованого слота — звичайні правила
  });

  it('явний end має пріоритет над правилами', () => {
    const evs = run([
      raw({ id: 'a', start: '13:00' }),
      raw({ id: 'blk', start: '15:00', end: '18:00', isBlock: true }),
      raw({ id: 'x', start: '18:00', end: '18:20' }),
      raw({ id: 'z', start: '21:00' }),
    ]);
    expect(get(evs, 'a').durationMin).toBe(90);
    expect(get(evs, 'blk').durationMin).toBe(180);
    expect(get(evs, 'x').durationMin).toBe(20);
    expect(get(evs, 'z').durationMin).toBe(60);
  });

  it('різні сцени і дні не впливають одна на одну', () => {
    const evs = run([
      raw({ id: 'a', start: '13:00' }),
      raw({ id: 'b', start: '13:30', stageId: 'auto1' }),
      raw({ id: 'c', start: '13:15', dayId: 'd2' }),
    ]);
    expect(get(evs, 'a').durationMin).toBe(60);
  });
});

describe('findOverlaps', () => {
  const evs = run([
    raw({ id: 'a', start: '15:00' }), // 15:00–16:00
    raw({ id: 'b', start: '15:00', stageId: 'auto1' }), // 15:00–15:30
    raw({ id: 'c', start: '16:00' }), // стик — не накладка
    raw({ id: 'd', start: '15:30', dayId: 'd2' }), // інший день
    raw({ id: 'blk', start: '10:00', end: '20:00', isBlock: true, stageId: 'yarmarok' }),
  ]);
  const pick = (...ids: string[]) => evs.filter((e) => ids.includes(e.id));

  it('знаходить перетин інтервалів в один день', () => {
    const ov = findOverlaps(pick('a', 'b', 'c', 'd'));
    expect(ov).toHaveLength(1);
    expect([ov[0].a.id, ov[0].b.id].sort()).toEqual(['a', 'b']);
  });
  it('стик кінець-початок не є накладкою', () => {
    expect(findOverlaps(pick('a', 'c'))).toHaveLength(0);
  });
  it('блоки виключені', () => {
    expect(findOverlaps(pick('a', 'blk'))).toHaveLength(0);
  });
});
