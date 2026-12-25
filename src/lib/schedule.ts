import type { DurationRules, Event, RawEvent, Stage } from '../types';

export function toMin(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

export function toTime(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Тривалість подій, коли джерело дає лише час початку:
 * до наступної події на тій самій сцені того ж дня, не довше rules.capMin;
 * остання подія дня — rules.lastMin; сцени з фіксованим слотом (автографи) —
 * rules.fixedByStageType; блоки мають явний end.
 */
export function computeSchedule(raw: RawEvent[], stages: Stage[], rules: DurationRules): Event[] {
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
      const type = stageType.get(e.stageId);
      const fixed = type ? rules.fixedByStageType[type] : undefined;
      let endMin: number;
      if (e.end) {
        endMin = toMin(e.end);
      } else if (fixed !== undefined) {
        endMin = startMin + fixed;
      } else {
        const next = sorted[i + 1];
        endMin = next
          ? startMin + Math.min(toMin(next.start) - startMin, rules.capMin)
          : startMin + rules.lastMin;
      }
      out.push({ ...e, end: toTime(endMin), durationMin: endMin - startMin, startMin, endMin });
    });
  }
  return out;
}

/** Чи перетинаються дві події в часі (стик кінець-початок — не перетин). */
export function overlaps(a: Event, b: Event): boolean {
  return a.dayId === b.dayId && a.startMin < b.endMin && b.startMin < a.endMin;
}

export interface Overlap {
  a: Event;
  b: Event;
}

/** Усі пари подій, що перетинаються (блоки не враховуються). */
export function findOverlaps(events: Event[]): Overlap[] {
  const chosen = events.filter((e) => !e.isBlock).sort((a, b) => a.startMin - b.startMin);
  const res: Overlap[] = [];
  for (let i = 0; i < chosen.length; i++)
    for (let j = i + 1; j < chosen.length; j++)
      if (overlaps(chosen[i], chosen[j])) res.push({ a: chosen[i], b: chosen[j] });
  return res;
}
