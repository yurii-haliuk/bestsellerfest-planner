import {
  emptyPlan, fromPlanData, isEmpty, mergeLocal, parsePlan, type LocalPlan,
} from './plan';

/**
 * Локальне сховище планів. Ключ — власник + фестиваль:
 *   fp3:plan:anon:<festival>      — план без акаунта
 *   fp3:plan:<userId>:<festival>  — кеш плану акаунта (з чергою невідправленого)
 * Завдяки цьому вихід з акаунта не лишає чужий план наступній людині за цим
 * браузером, а вхід не змішує дані різних людей.
 */
const PLAN = 'fp3:plan:';
export const planKey = (owner: string, festivalId: string) => `${PLAN}${owner}:${festivalId}`;

export function readJson<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* приватний режим або переповнення — працюємо в пам'яті */
  }
}

export function removeKey(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

function keys(prefix: string): string[] {
  const out: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(prefix)) out.push(k);
    }
  } catch {
    /* ignore */
  }
  return out;
}

export function readPlan(owner: string, festivalId: string): LocalPlan {
  return parsePlan(readJson<unknown>(planKey(owner, festivalId), null)) ?? emptyPlan();
}

export function writePlan(owner: string, festivalId: string, plan: LocalPlan): void {
  writeJson(planKey(owner, festivalId), plan);
}

/** Фестивалі, для яких у власника є збережений план. */
export function storedFestivals(owner: string): string[] {
  const prefix = `${PLAN}${owner}:`;
  return keys(prefix).map((k) => k.slice(prefix.length));
}

/**
 * Вхід в акаунт: усе, що людина наоцінювала анонімно, вливається в її акаунт
 * (по кожній події перемагає новіше) і стає в чергу на відправку. Анонімні
 * копії після цього прибираються. Ідемпотентно.
 */
export function adoptAnonPlans(userId: string): void {
  for (const festivalId of storedFestivals('anon')) {
    const anon = readPlan('anon', festivalId);
    if (!isEmpty(anon)) writePlan(userId, festivalId, mergeLocal(readPlan(userId, festivalId), anon));
    removeKey(planKey('anon', festivalId));
  }
}

/**
 * Вихід з акаунта: прибрати кеш цієї людини з браузера. Плани, в яких лишились
 * невідправлені зміни (не було мережі), зберігаємо — вони доїдуть при
 * наступному вході цієї ж людини; якщо force — прибираємо все.
 */
export function purgeUser(userId: string, force = false): void {
  for (const festivalId of storedFestivals(userId)) {
    if (force || readPlan(userId, festivalId).dirty.length === 0)
      removeKey(planKey(userId, festivalId));
  }
  for (const k of keys(`fp3:group:${userId}:`)) removeKey(k);
}

/**
 * Перенесення зі старих версій (v1: два локальні профілі; v2: «мій план» блобом).
 * Обидві існували лише для BestsellerFest 2026.
 */
export function migrateLegacy(): void {
  const LEGACY_FESTIVAL = 'bestsellerfest-2026';
  const v2 = readJson<unknown>('bsf2:myRatings', null);
  const v1 = readJson<unknown>('bsf:ratings:yura', null);
  if (v2 === null && v1 === null) return;
  const old =
    v2 !== null
      ? { ratings: v2, notes: readJson<unknown>('bsf2:myNotes', {}) }
      : { ratings: v1, notes: readJson<unknown>('bsf:notes:yura', {}) };
  // Мітка часу 1: будь-які новіші дані (з акаунта чи нового формату) мають пріоритет.
  const legacy = fromPlanData(old, 1);
  if (!isEmpty(legacy))
    writePlan('anon', LEGACY_FESTIVAL, mergeLocal(readPlan('anon', LEGACY_FESTIVAL), legacy));
  for (const k of [...keys('bsf2:'), ...keys('bsf:')]) removeKey(k);
}
