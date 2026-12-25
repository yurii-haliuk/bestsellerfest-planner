import type { Event, FestivalMeta, FestivalPack, Person, Stage, Day } from '../types';
import { computeSchedule, toMin } from './schedule';

/** Пакет фестивалю, підготовлений до роботи: з тривалостями та індексами. */
export interface Program {
  meta: FestivalMeta;
  days: Day[];
  stages: Stage[];
  events: Event[];
  /** Події, які оцінюються (без фонових блоків). */
  ratable: Event[];
  byId: Map<string, Event>;
  stageById: Map<string, Stage>;
  personBySlug: Map<string, Person>;
  dayStartMin: number;
  dayEndMin: number;
}

export function buildProgram(pack: FestivalPack): Program {
  const computed = computeSchedule(pack.events, pack.stages, pack.meta.durations);
  const order = new Map(pack.events.map((e, i) => [e.id, i]));
  computed.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  return {
    meta: pack.meta,
    days: pack.days,
    stages: pack.stages,
    events: computed,
    ratable: computed.filter((e) => !e.isBlock),
    byId: new Map(computed.map((e) => [e.id, e])),
    stageById: new Map(pack.stages.map((s) => [s.id, s])),
    personBySlug: new Map(pack.people.map((p) => [p.slug, p])),
    dayStartMin: toMin(pack.meta.dayStart),
    dayEndMin: toMin(pack.meta.dayEnd),
  };
}

export function eventsOfDay(p: Program, dayId: string): Event[] {
  return p.events.filter((e) => e.dayId === dayId);
}

export function dayLabel(p: Program, dayId: string): string {
  const d = p.days.find((x) => x.id === dayId);
  return d ? `${d.label}, ${d.weekday}` : dayId;
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Той самий формат, що перевіряє сервер (plan_items.festival_id). */
export const FESTIVAL_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

/**
 * Перевірка пакета даних. Повертає список помилок (порожній = усе гаразд).
 * Запускається в тестах для кожного файлу з src/festivals — зіпсований пакет
 * не пройде CI і не потрапить на прод.
 */
export function validatePack(pack: FestivalPack): string[] {
  const err: string[] = [];
  const m = pack.meta;
  if (!FESTIVAL_ID.test(m.id)) err.push(`meta.id «${m.id}» має бути з a-z, 0-9, «-» (до 64 символів)`);
  for (const k of ['title', 'edition', 'city', 'venue', 'sourceUrl'] as const)
    if (!m[k]) err.push(`meta.${k} порожнє`);
  try {
    new Intl.DateTimeFormat('en', { timeZone: m.timezone });
  } catch {
    err.push(`meta.timezone «${m.timezone}» не є IANA-поясом`);
  }
  if (!TIME.test(m.dayStart) || !TIME.test(m.dayEnd) || toMin(m.dayStart) >= toMin(m.dayEnd))
    err.push('meta.dayStart/dayEnd некоректні');
  if (!DATE.test(m.dataAsOf)) err.push('meta.dataAsOf має бути YYYY-MM-DD');

  const uniq = (ids: string[], what: string) => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) err.push(`${what}: дубль id «${id}»`);
      seen.add(id);
    }
    return seen;
  };
  const dayIds = uniq(pack.days.map((d) => d.id), 'days');
  const stageIds = uniq(pack.stages.map((s) => s.id), 'stages');
  const personIds = uniq(pack.people.map((p) => p.slug), 'people');
  uniq(pack.events.map((e) => e.id), 'events');

  if (pack.days.length === 0) err.push('немає жодного дня');
  let prevDate = '';
  for (const d of pack.days) {
    if (!DATE.test(d.date)) err.push(`день ${d.id}: дата «${d.date}» не YYYY-MM-DD`);
    if (d.date <= prevDate) err.push(`день ${d.id}: дати мають зростати`);
    prevDate = d.date;
  }

  const dayStart = toMin(m.dayStart);
  const dayEnd = toMin(m.dayEnd);
  for (const e of pack.events) {
    const at = `подія ${e.id}`;
    if (e.id.length < 1 || e.id.length > 80) err.push(`${at}: довжина id поза 1–80`);
    if (!dayIds.has(e.dayId)) err.push(`${at}: невідомий день «${e.dayId}»`);
    if (!stageIds.has(e.stageId)) err.push(`${at}: невідома сцена «${e.stageId}»`);
    if (!TIME.test(e.start)) {
      err.push(`${at}: час «${e.start}» не HH:MM`);
      continue;
    }
    if (toMin(e.start) < dayStart || toMin(e.start) >= dayEnd)
      err.push(`${at}: початок ${e.start} поза межами дня ${m.dayStart}–${m.dayEnd}`);
    if (e.end !== undefined && (!TIME.test(e.end) || toMin(e.end) <= toMin(e.start)))
      err.push(`${at}: кінець «${e.end}» некоректний`);
    if (e.isBlock && e.end === undefined) err.push(`${at}: блок без явного кінця`);
    if (!e.title.trim()) err.push(`${at}: порожня назва`);
    for (const s of e.personSlugs)
      if (!personIds.has(s)) err.push(`${at}: невідома персона «${s}»`);
  }
  return err;
}
