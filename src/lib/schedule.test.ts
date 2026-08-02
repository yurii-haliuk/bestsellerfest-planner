import { describe, expect, it } from 'vitest';
import { agreement, computeSchedule, findOverlaps, toMin, toTime } from './schedule';
import type { RawEvent, Stage } from '../types';

const stages: Stage[] = [
  { id: 'yarmarok', name: 'Ярмарок', type: 'fair' },
  { id: 'club', name: 'КЛУБ', type: 'stage' },
  { id: 'auto1', name: 'Локація 1', type: 'autograph' },
];

let n = 0;
function raw(partial: Partial<RawEvent> & { start: string }): RawEvent {
  return {
    id: partial.id ?? `e${n++}`,
    dayId: 'd1',
    stageId: 'club',
    title: 't',
    speakers: [],
    isTop20: false,
    isOnline: false,
    isPaid: false,
    isBlock: false,
    authorSlugs: [],
    ...partial,
  };
}

describe('час', () => {
  it('конвертує туди й назад', () => {
    expect(toMin('13:30')).toBe(810);
    expect(toTime(810)).toBe('13:30');
  });
});

describe('computeSchedule — правило 2.4', () => {
  it('тривалість = до наступної події на сцені', () => {
    const [a] = computeSchedule(
      [raw({ id: 'a', start: '13:00' }), raw({ id: 'b', start: '14:00' })],
      stages,
    );
    expect(a.durationMin).toBe(60);
    expect(a.end).toBe('14:00');
  });

  it('стеля 90 хв при розриві 2 години (d3 УКРИТТЯ 13:00 → 15:00)', () => {
    const [a] = computeSchedule(
      [raw({ id: 'a', start: '13:00' }), raw({ id: 'b', start: '15:00' })],
      stages,
    );
    expect(a.durationMin).toBe(90);
    expect(a.end).toBe('14:30');
  });

  it('остання подія дня на сцені — 60 хв', () => {
    const evs = computeSchedule([raw({ id: 'a', start: '18:00' })], stages);
    expect(evs[0].durationMin).toBe(60);
    expect(evs[0].end).toBe('19:00');
  });

  it('короткий розрив меншає без стелі (19:00 → 19:30)', () => {
    const [a] = computeSchedule(
      [raw({ id: 'a', start: '19:00' }), raw({ id: 'b', start: '19:30' })],
      stages,
    );
    expect(a.durationMin).toBe(30);
  });

  it('автограф-слот — фіксовані 30 хв, правило «до наступної» не діє', () => {
    const evs = computeSchedule(
      [
        raw({ id: 'a', start: '14:00', stageId: 'auto1' }),
        raw({ id: 'b', start: '17:00', stageId: 'auto1' }),
      ],
      stages,
    );
    expect(evs.find((e) => e.id === 'a')!.durationMin).toBe(30);
    expect(evs.find((e) => e.id === 'b')!.durationMin).toBe(30);
  });

  it('блок має явний кінець і обмежує попередню подію стелею', () => {
    const evs = computeSchedule(
      [
        raw({ id: 'a', start: '13:00' }),
        raw({ id: 'blk', start: '15:00', end: '18:00', isBlock: true }),
        raw({ id: 'z', start: '21:00' }),
      ],
      stages,
    );
    const a = evs.find((e) => e.id === 'a')!;
    const blk = evs.find((e) => e.id === 'blk')!;
    const z = evs.find((e) => e.id === 'z')!;
    expect(a.durationMin).toBe(90); // розрив 120 → стеля
    expect(blk.end).toBe('18:00');
    expect(blk.durationMin).toBe(180);
    expect(z.durationMin).toBe(60); // остання після блоку
  });

  it('різні сцени і дні не впливають одна на одну', () => {
    const evs = computeSchedule(
      [
        raw({ id: 'a', start: '13:00' }),
        raw({ id: 'b', start: '13:30', stageId: 'auto1' }),
        raw({ id: 'c', start: '13:15', dayId: 'd2' }),
      ],
      stages,
    );
    expect(evs.find((e) => e.id === 'a')!.durationMin).toBe(60);
  });
});

describe('agreement — розбіжності', () => {
  it('pending, коли хтось не оцінив', () => {
    expect(agreement('must', null)).toBe('pending');
    expect(agreement(null, null)).toBe('pending');
  });
  it('agreed: обидва must/yes', () => {
    expect(agreement('must', 'yes')).toBe('agreed');
    expect(agreement('yes', 'yes')).toBe('agreed');
  });
  it('agreed: однакові оцінки будь-якого рівня', () => {
    expect(agreement('maybe', 'maybe')).toBe('agreed');
    expect(agreement('no', 'no')).toBe('agreed');
  });
  it('soft: різниця в один щабель', () => {
    expect(agreement('yes', 'maybe')).toBe('soft');
    expect(agreement('maybe', 'no')).toBe('soft');
  });
  it('conflict: різниця два і більше щаблів', () => {
    expect(agreement('must', 'no')).toBe('conflict');
    expect(agreement('must', 'maybe')).toBe('conflict');
    expect(agreement('yes', 'no')).toBe('conflict');
  });
});

describe('findOverlaps — накладки', () => {
  const evs = computeSchedule(
    [
      raw({ id: 'a', start: '15:00' }), // 15:00–16:00
      raw({ id: 'b', start: '15:00', stageId: 'auto1' }), // 15:00–15:30
      raw({ id: 'c', start: '16:00' }), // стик — не накладка
      raw({ id: 'd', start: '15:30', dayId: 'd2' }), // інший день
      raw({ id: 'blk', start: '10:00', end: '20:00', isBlock: true, stageId: 'yarmarok' }),
    ],
    stages,
  );

  it('знаходить перетин інтервалів в один день', () => {
    const ov = findOverlaps(evs, new Set(['a', 'b', 'c', 'd']));
    expect(ov).toHaveLength(1);
    expect([ov[0].a.id, ov[0].b.id].sort()).toEqual(['a', 'b']);
  });

  it('стик кінець-початок не є накладкою', () => {
    expect(findOverlaps(evs, new Set(['a', 'c']))).toHaveLength(0);
  });

  it('блоки та ярмарок виключені', () => {
    expect(findOverlaps(evs, new Set(['a', 'blk']))).toHaveLength(0);
  });
});
