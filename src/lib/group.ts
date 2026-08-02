import type { PlanData, Rating, Threshold } from '../types';
import { RATING_WEIGHT } from '../types';

export interface MemberPlan {
  id: string;
  plan: PlanData;
}

const w = (r: Rating | undefined | null) => (r ? RATING_WEIGHT[r] : -1);

/** Учасники, які хочуть на подію (оцінка must/yes). */
export function wanters(eventId: string, plans: MemberPlan[]): string[] {
  return plans.filter((p) => w(p.plan.ratings[eventId]) >= 2).map((p) => p.id);
}

/** Чи проходить подія поріг «спільности» для групи з total осіб. */
export function passesThreshold(
  wantCount: number,
  total: number,
  threshold: Threshold,
): boolean {
  if (total <= 0 || wantCount <= 0) return false;
  switch (threshold) {
    case 'all':
      return wantCount === total;
    case 'majority':
      return wantCount * 2 > total;
    case 'two':
      return wantCount >= Math.min(2, total);
    case 'any':
      return wantCount >= 1;
  }
}

/**
 * Спірна подія: оцінили щонайменше двоє, хтось хоче (Так+),
 * і розкид оцінок ≥ 2 щаблі (наприклад, must проти no).
 */
export function isDisputed(eventId: string, plans: MemberPlan[]): boolean {
  const weights = plans
    .map((p) => w(p.plan.ratings[eventId]))
    .filter((x) => x >= 0);
  if (weights.length < 2) return false;
  const max = Math.max(...weights);
  const min = Math.min(...weights);
  return max >= 2 && max - min >= 2;
}

/** Скільки учасників ще не оцінили подію. */
export function pendingCount(eventId: string, plans: MemberPlan[]): number {
  return plans.filter((p) => w(p.plan.ratings[eventId]) < 0).length;
}

export const THRESHOLD_LABEL: Record<Threshold, string> = {
  all: 'Хочуть усі',
  majority: 'Хоче більшість',
  two: 'Хочуть хоча б двоє',
  any: 'Хоче хоч хтось',
};
