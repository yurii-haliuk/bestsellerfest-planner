import type { Rating, Ratings, Threshold } from '../types';
import { RATING_WEIGHT } from '../types';

/** Оцінки одного учасника, які враховуються в зведенні. */
export interface Voter {
  id: string;
  ratings: Ratings;
}

const w = (r: Rating | undefined | null) => (r ? RATING_WEIGHT[r] : -1);

/** Учасники, які хочуть на подію (оцінка must/yes). */
export function wanters(eventId: string, voters: Voter[]): string[] {
  return voters.filter((v) => w(v.ratings[eventId]) >= 2).map((v) => v.id);
}

/** Сумарна вага бажання: must=3, yes=2 від кожного, хто хоче. */
export function desire(eventId: string, voters: Voter[]): number {
  let sum = 0;
  for (const v of voters) {
    const x = w(v.ratings[eventId]);
    if (x >= 2) sum += x;
  }
  return sum;
}

/** Чи проходить подія поріг «спільности» для групи з total осіб. */
export function passesThreshold(wantCount: number, total: number, threshold: Threshold): boolean {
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
export function isDisputed(eventId: string, voters: Voter[]): boolean {
  const weights = voters.map((v) => w(v.ratings[eventId])).filter((x) => x >= 0);
  if (weights.length < 2) return false;
  const max = Math.max(...weights);
  const min = Math.min(...weights);
  return max >= 2 && max - min >= 2;
}

/** Скільки учасників ще не оцінили подію. */
export function pendingCount(eventId: string, voters: Voter[]): number {
  return voters.filter((v) => w(v.ratings[eventId]) < 0).length;
}

export const THRESHOLD_LABEL: Record<Threshold, string> = {
  all: 'Хочуть усі',
  majority: 'Хоче більшість',
  two: 'Хочуть хоча б двоє',
  any: 'Хоче хоч хтось',
};
