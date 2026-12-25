import type { PlanData, Rating } from '../types';
import { isRating } from '../types';

/**
 * Рушій плану: локальний стан + злиття з сервером.
 *
 * Одиниця синхронізації — подія, а в ній окремо оцінка й нотатка, кожна зі
 * своєю міткою часу. Правило злиття — «новіше перемагає» по кожному полю,
 * тому два пристрої одного користувача не затирають зміни один одного.
 * Зняття оцінки зберігається як rating: null зі свіжою міткою (надгробок),
 * інакше видалення не доїхало б до інших пристроїв.
 */
export interface PlanItem {
  rating: Rating | null;
  note: string;
  /** Коли востаннє змінювали оцінку / нотатку, мс від епохи. 0 — ніколи. */
  ratingAt: number;
  noteAt: number;
}

export interface LocalPlan {
  items: Record<string, PlanItem>;
  /**
   * Події з локальними змінами, яких сервер ще не підтвердив. Список
   * зберігається разом із планом, тож закрита вкладка чи офлайн нічого не
   * гублять: зміни підуть на сервер при наступній нагоді.
   */
  dirty: string[];
}

export const emptyPlan = (): LocalPlan => ({ items: {}, dirty: [] });

const blank: PlanItem = { rating: null, note: '', ratingAt: 0, noteAt: 0 };
const addDirty = (dirty: string[], id: string) => (dirty.includes(id) ? dirty : [...dirty, id]);

/** Мітка, гарантовано новіша за попередню — навіть якщо годинник пішов назад. */
const tick = (now: number, prev: number) => Math.max(now, prev + 1);

export function setRating(plan: LocalPlan, id: string, rating: Rating | null, now: number): LocalPlan {
  const cur = plan.items[id] ?? blank;
  if (cur.rating === rating) return plan;
  return {
    items: { ...plan.items, [id]: { ...cur, rating, ratingAt: tick(now, cur.ratingAt) } },
    dirty: addDirty(plan.dirty, id),
  };
}

export function setNote(plan: LocalPlan, id: string, note: string, now: number): LocalPlan {
  const cur = plan.items[id] ?? blank;
  const text = note.trim() === '' ? '' : note.slice(0, 2000);
  if (cur.note === text) return plan;
  return {
    items: { ...plan.items, [id]: { ...cur, note: text, noteAt: tick(now, cur.noteAt) } },
    dirty: addDirty(plan.dirty, id),
  };
}

/** Стерти весь план так, щоб стирання розійшлося по всіх пристроях. */
export function clearAll(plan: LocalPlan, now: number): LocalPlan {
  let next = plan;
  for (const id of Object.keys(plan.items)) {
    next = setRating(next, id, null, now);
    next = setNote(next, id, '', now);
  }
  return next;
}

function mergeItem(a: PlanItem, b: PlanItem): PlanItem {
  const r = b.ratingAt > a.ratingAt ? b : a;
  const n = b.noteAt > a.noteAt ? b : a;
  return { rating: r.rating, ratingAt: r.ratingAt, note: n.note, noteAt: n.noteAt };
}

const same = (a: PlanItem, b: PlanItem) =>
  a.rating === b.rating && a.note === b.note && a.ratingAt === b.ratingAt && a.noteAt === b.noteAt;

/**
 * Злиття з тим, що прийшло з сервера.
 * - Події без локальних змін беруться з сервера як є (сервер — джерело правди).
 * - Події з локальними змінами зливаються по полях; якщо сервер виявився
 *   новішим в усьому, локальна зміна знімається з черги.
 * - Подія, якої сервер не знає, лишається і стає в чергу на відправку.
 */
export function mergeRemote(plan: LocalPlan, remote: Record<string, PlanItem>): LocalPlan {
  const dirty = new Set(plan.dirty);
  const items: Record<string, PlanItem> = {};
  const nextDirty: string[] = [];
  for (const id of new Set([...Object.keys(plan.items), ...Object.keys(remote)])) {
    const local = plan.items[id];
    const server = remote[id];
    if (!server) {
      items[id] = local;
      nextDirty.push(id);
    } else if (!local || !dirty.has(id)) {
      items[id] = server;
    } else {
      const merged = mergeItem(server, local);
      items[id] = merged;
      if (!same(merged, server)) nextDirty.push(id);
    }
  }
  return { items, dirty: nextDirty };
}

/**
 * Влити один локальний план в інший (анонімний — в акаунт при вході).
 * Усе, що змінилося в цільовому плані, стає в чергу на відправку.
 */
export function mergeLocal(target: LocalPlan, source: LocalPlan): LocalPlan {
  const items = { ...target.items };
  let dirty = target.dirty;
  for (const [id, incoming] of Object.entries(source.items)) {
    const cur = items[id];
    const merged = cur ? mergeItem(cur, incoming) : incoming;
    if (!cur || !same(merged, cur)) {
      items[id] = merged;
      dirty = addDirty(dirty, id);
    }
  }
  return { items, dirty };
}

/** Знімок того, що треба відправити. */
export function dirtyItems(plan: LocalPlan): Record<string, PlanItem> {
  const out: Record<string, PlanItem> = {};
  for (const id of plan.dirty) if (plan.items[id]) out[id] = plan.items[id];
  return out;
}

/**
 * Сервер підтвердив знімок: знімаємо з черги ті події, які відтоді не
 * змінювалися. Якщо користувач устиг змінити подію, поки тривав запит,
 * вона лишається в черзі.
 */
export function markPushed(plan: LocalPlan, pushed: Record<string, PlanItem>): LocalPlan {
  const dirty = plan.dirty.filter((id) => {
    const sent = pushed[id];
    return !sent || !plan.items[id] || !same(plan.items[id], sent);
  });
  return dirty.length === plan.dirty.length ? plan : { items: plan.items, dirty };
}

/** Зріз для відображення: без надгробків і службових полів. */
export function toPlanData(plan: LocalPlan): PlanData {
  const data: PlanData = { ratings: {}, notes: {} };
  for (const [id, it] of Object.entries(plan.items)) {
    if (it.rating) data.ratings[id] = it.rating;
    if (it.note) data.notes[id] = it.note;
  }
  return data;
}

export const isEmpty = (plan: LocalPlan) =>
  !Object.values(plan.items).some((it) => it.rating !== null || it.note !== '');

/** Розбір збереженого/імпортованого плану з відсіюванням сміття. */
export function parsePlan(value: unknown): LocalPlan | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as { items?: unknown; dirty?: unknown };
  if (typeof v.items !== 'object' || v.items === null) return null;
  const items: Record<string, PlanItem> = {};
  for (const [id, raw] of Object.entries(v.items as Record<string, unknown>)) {
    if (id.length < 1 || id.length > 80 || typeof raw !== 'object' || raw === null) continue;
    const r = raw as Partial<PlanItem>;
    const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : 0);
    items[id] = {
      rating: isRating(r.rating) ? r.rating : null,
      note: typeof r.note === 'string' ? r.note.slice(0, 2000) : '',
      ratingAt: num(r.ratingAt),
      noteAt: num(r.noteAt),
    };
  }
  const dirty = Array.isArray(v.dirty)
    ? [...new Set(v.dirty.filter((x): x is string => typeof x === 'string' && x in items))]
    : [];
  return { items, dirty };
}

/**
 * План зі старого формату {ratings, notes} (експорт v1/v2, старий localStorage).
 * knownIds відсікає події, яких у програмі немає.
 */
export function fromPlanData(
  data: { ratings?: unknown; notes?: unknown },
  now: number,
  knownIds?: Set<string>,
): LocalPlan {
  let plan = emptyPlan();
  const ok = (id: string) => id.length >= 1 && id.length <= 80 && (!knownIds || knownIds.has(id));
  if (typeof data.ratings === 'object' && data.ratings !== null)
    for (const [id, r] of Object.entries(data.ratings as Record<string, unknown>))
      if (ok(id) && isRating(r)) plan = setRating(plan, id, r, now);
  if (typeof data.notes === 'object' && data.notes !== null)
    for (const [id, n] of Object.entries(data.notes as Record<string, unknown>))
      if (ok(id) && typeof n === 'string') plan = setNote(plan, id, n, now);
  return plan;
}
