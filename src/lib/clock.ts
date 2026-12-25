import type { Program } from './program';

/** Поточні дата й час у заданому поясі (без залежності від поясу пристрою). */
export function zonedNow(timeZone: string, now: Date = new Date()): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

/** Момент часу для «настінного» часу фестивалю (date + хвилини від півночі). */
export function zonedToUtc(date: string, minutes: number, timeZone: string): Date {
  const [y, mo, d] = date.split('-').map(Number);
  const wall = Date.UTC(y, mo - 1, d, Math.floor(minutes / 60), minutes % 60);
  // Зсув поясу в цей момент: різниця між «настінним» часом поясу та UTC.
  const offsetAt = (t: number) => {
    const z = zonedNow(timeZone, new Date(t));
    const [zy, zm, zd] = z.date.split('-').map(Number);
    return Date.UTC(zy, zm - 1, zd, Math.floor(z.minutes / 60), z.minutes % 60) - t;
  };
  let utc = wall - offsetAt(wall);
  utc = wall - offsetAt(utc); // друга ітерація — для меж переходу на літній час
  return new Date(utc);
}

export type FestivalPhase = 'upcoming' | 'live' | 'past';

export interface FestivalClock {
  phase: FestivalPhase;
  /** День програми, що припадає на сьогодні (у поясі фестивалю). */
  todayId: string | null;
  /** Хвилини від півночі в поясі фестивалю — для лінії «зараз». */
  nowMin: number;
  /** Скільки днів до початку (для upcoming). */
  daysUntil: number;
}

export function festivalClock(p: Program, now: Date = new Date()): FestivalClock {
  const z = zonedNow(p.meta.timezone, now);
  const first = p.days[0].date;
  const last = p.days[p.days.length - 1].date;
  const today = p.days.find((d) => d.date === z.date) ?? null;
  let phase: FestivalPhase;
  if (z.date < first) phase = 'upcoming';
  else if (z.date > last || (z.date === last && z.minutes >= p.dayEndMin)) phase = 'past';
  else phase = 'live';
  const dayMs = 86400000;
  const daysUntil =
    phase === 'upcoming'
      ? Math.round((Date.parse(first + 'T00:00:00Z') - Date.parse(z.date + 'T00:00:00Z')) / dayMs)
      : 0;
  return { phase, todayId: today?.id ?? null, nowMin: z.minutes, daysUntil };
}
