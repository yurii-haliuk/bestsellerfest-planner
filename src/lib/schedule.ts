import type {
  Agreement,
  Event,
  ProgramData,
  Rating,
  RawEvent,
  Stage,
} from '../types';
import { RATING_WEIGHT } from '../types';

export const DAY_START_MIN = 10 * 60; // 10:00
export const DAY_END_MIN = 22 * 60; // 22:00

export function toMin(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

export function toTime(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

const CAP_MIN = 90; // стеля тривалості при великих розривах
const LAST_MIN = 60; // остання подія дня на сцені
const AUTOGRAPH_MIN = 30; // фіксований автограф-слот

/**
 * Правило 2.4: тривалість = час до наступної події на тій самій сцені
 * того ж дня, зі стелею 90 хв; остання подія — 60 хв; автографи — 30 хв;
 * блоки (ярмарок, бізнес-програма) мають явний end.
 */
export function computeSchedule(raw: RawEvent[], stages: Stage[]): Event[] {
  const stageType = new Map(stages.map((s) => [s.id, s.type]));
  const byStageDay = new Map<string, RawEvent[]>();
  for (const e of raw) {
    const key = `${e.dayId}|${e.stageId}`;
    if (!byStageDay.has(key)) byStageDay.set(key, []);
    byStageDay.get(key)!.push(e);
  }

  const out: Event[] = [];
  for (const group of byStageDay.values()) {
    const sorted = [...group].sort((a, b) => toMin(a.start) - toMin(b.start));
    sorted.forEach((e, i) => {
      const startMin = toMin(e.start);
      let endMin: number;
      if (e.isBlock && e.end) {
        endMin = toMin(e.end);
      } else if (stageType.get(e.stageId) === 'autograph') {
        endMin = startMin + AUTOGRAPH_MIN;
      } else {
        const next = sorted[i + 1];
        if (!next) {
          endMin = startMin + LAST_MIN;
        } else {
          endMin = startMin + Math.min(toMin(next.start) - startMin, CAP_MIN);
        }
      }
      out.push({
        ...e,
        end: toTime(endMin),
        durationMin: endMin - startMin,
        startMin,
        endMin,
      });
    });
  }
  return out;
}

export function loadProgram(data: ProgramData): {
  events: Event[];
  byId: Map<string, Event>;
} {
  const events = computeSchedule(data.events, data.stages);
  const order = new Map(data.events.map((e, i) => [e.id, i]));
  events.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  return { events, byId: new Map(events.map((e) => [e.id, e])) };
}

/** Події, які взагалі оцінюються (без ярмарку та блоків). */
export function isRatable(e: Event | RawEvent): boolean {
  return !e.isBlock;
}

/** Розбіжність між двома оцінками однієї події. */
export function agreement(a: Rating | null, b: Rating | null): Agreement {
  if (!a || !b) return 'pending';
  const wa = RATING_WEIGHT[a];
  const wb = RATING_WEIGHT[b];
  if (wa >= 2 && wb >= 2) return 'agreed';
  if (wa === wb) return 'agreed';
  if (Math.abs(wa - wb) === 1) return 'soft';
  return 'conflict';
}

export interface Overlap {
  a: Event;
  b: Event;
}

/**
 * Накладки: пари подій з idSet, що перетинаються в часі в один день.
 * Блоки виключені (isRatable).
 */
export function findOverlaps(events: Event[], ids: Set<string>): Overlap[] {
  const chosen = events
    .filter((e) => ids.has(e.id) && isRatable(e))
    .sort((a, b) => a.startMin - b.startMin);
  const res: Overlap[] = [];
  for (let i = 0; i < chosen.length; i++) {
    for (let j = i + 1; j < chosen.length; j++) {
      const a = chosen[i];
      const b = chosen[j];
      if (a.dayId !== b.dayId) continue;
      if (a.startMin < b.endMin && b.startMin < a.endMin) res.push({ a, b });
    }
  }
  return res;
}

/** Наступна оцінка по циклу: null → must → yes → maybe → no → null. */
export function cycleRating(r: Rating | null): Rating | null {
  const order: (Rating | null)[] = [null, 'must', 'yes', 'maybe', 'no'];
  return order[(order.indexOf(r) + 1) % order.length];
}
