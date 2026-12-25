import { describe, expect, it } from 'vitest';
import { PACKS, defaultFestivalId, getProgram } from './index';
import { validatePack } from '../lib/program';

describe('пакети фестивалів', () => {
  it('є хоча б один', () => {
    expect(PACKS.length).toBeGreaterThan(0);
  });

  it('id не повторюються', () => {
    const ids = PACKS.map((p) => p.meta.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  for (const pack of PACKS) {
    describe(pack.meta.id, () => {
      it('проходить перевірку формату', () => {
        expect(validatePack(pack)).toEqual([]);
      });
      it('жодна подія не виходить за межі дня і має додатну тривалість', () => {
        const p = getProgram(pack.meta.id)!;
        for (const e of p.events) {
          expect(e.durationMin, e.id).toBeGreaterThan(0);
          expect(e.endMin, e.id).toBeLessThanOrEqual(p.dayEndMin);
        }
      });
    });
  }

  it('BestsellerFest 2026: обсяг програми', () => {
    const p = getProgram('bestsellerfest-2026')!;
    expect(p.ratable).toHaveLength(175);
    expect(p.events.filter((e) => e.isBlock)).toHaveLength(5);
  });

  it('фестиваль за замовчуванням: найближчий майбутній, інакше найсвіжіший', () => {
    expect(defaultFestivalId('2026-01-01')).toBe('bestsellerfest-2026');
    expect(defaultFestivalId('2099-01-01')).toBe(PACKS[0].meta.id);
  });
});
