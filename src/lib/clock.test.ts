import { describe, expect, it } from 'vitest';
import { festivalClock, zonedNow, zonedToUtc } from './clock';
import { buildIcs } from './ics';
import { getProgram } from '../festivals';

const p = getProgram('bestsellerfest-2026')!;

describe('час у поясі фестивалю', () => {
  it('zonedNow не залежить від поясу пристрою', () => {
    // 2026-08-07 21:30 UTC = 00:30 наступного дня в Києві (літній час, UTC+3)
    expect(zonedNow('Europe/Kyiv', new Date('2026-08-07T21:30:00Z'))).toEqual({ date: '2026-08-08', minutes: 30 });
    expect(zonedNow('America/New_York', new Date('2026-08-07T21:30:00Z'))).toEqual({ date: '2026-08-07', minutes: 17 * 60 + 30 });
  });

  it('zonedToUtc: літній і зимовий час Києва', () => {
    expect(zonedToUtc('2026-08-07', 12 * 60, 'Europe/Kyiv').toISOString()).toBe('2026-08-07T09:00:00.000Z');
    expect(zonedToUtc('2026-12-25', 12 * 60, 'Europe/Kyiv').toISOString()).toBe('2026-12-25T10:00:00.000Z');
  });
});

describe('festivalClock — фаза фестивалю', () => {
  it('до початку: upcoming з відліком днів', () => {
    const c = festivalClock(p, new Date('2026-08-02T12:00:00Z'));
    expect(c.phase).toBe('upcoming');
    expect(c.daysUntil).toBe(5);
    expect(c.todayId).toBeNull();
  });

  it('у день події: live, відомий сьогоднішній день і поточна хвилина', () => {
    const c = festivalClock(p, new Date('2026-08-08T12:15:00Z')); // 15:15 у Києві
    expect(c).toMatchObject({ phase: 'live', todayId: 'd2', nowMin: 15 * 60 + 15 });
  });

  it('ніч між днями — ще live', () => {
    expect(festivalClock(p, new Date('2026-08-07T22:30:00Z')).phase).toBe('live'); // 01:30 8 серпня
  });

  it('останній день до закриття — live, після — past', () => {
    expect(festivalClock(p, new Date('2026-08-09T18:59:00Z')).phase).toBe('live'); // 21:59
    expect(festivalClock(p, new Date('2026-08-09T19:00:00Z')).phase).toBe('past'); // 22:00
    expect(festivalClock(p, new Date('2026-12-25T10:00:00Z')).phase).toBe('past');
  });
});

describe('buildIcs — календар', () => {
  const karpa = p.byId.get('d1-club-1700')!;
  const ics = buildIcs(p, [karpa], {
    notes: { 'd1-club-1700': 'місця; спереду, зліва' },
    reminderMin: 15,
    now: new Date('2026-08-01T00:00:00Z'),
  });
  const unfolded = ics.replace(/\r\n /g, '');

  it('час у UTC, перерахований з київського', () => {
    expect(unfolded).toContain('DTSTART:20260807T140000Z'); // 17:00 Київ
    expect(unfolded).toContain('DTEND:20260807T150000Z');
  });

  it('стабільний UID — повторний імпорт оновлює, а не дублює', () => {
    expect(unfolded).toContain('UID:d1-club-1700@bestsellerfest-2026.fest-planner');
  });

  it('спецсимволи екрановано, нотатка й локація на місці', () => {
    expect(unfolded).toContain('SUMMARY:Ірена Карпа: сольний стендап');
    expect(unfolded).toContain('LOCATION:КЛУБ\\, !FESTrepublic\\, Львів');
    expect(unfolded).toContain('Нотатка: місця\\; спереду\\, зліва');
    expect(unfolded).toContain('TRIGGER:-PT15M');
  });

  it('рядки ≤ 75 октетів і закінчуються CRLF', () => {
    const enc = new TextEncoder();
    for (const line of ics.split('\r\n')) expect(enc.encode(line).length).toBeLessThanOrEqual(75);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  it('повна програма збирається без помилок', () => {
    const all = buildIcs(p, p.ratable);
    expect(all.match(/BEGIN:VEVENT/g)).toHaveLength(175);
  });
});
