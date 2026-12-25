import type { Event } from '../types';
import { overlaps } from './schedule';

/** Група подій одного дня, пов'язаних перетинами в часі (компонента зв'язності). */
export interface Cluster {
  dayId: string;
  events: Event[];
  startMin: number;
  endMin: number;
}

/**
 * Збирає накладки в кластери. П'ять одночасних подій — це один кластер,
 * а не десять пар. Події без перетинів у результат не потрапляють.
 */
export function overlapClusters(events: Event[]): Cluster[] {
  const chosen = events.filter((e) => !e.isBlock);
  const parent = new Map<string, string>(chosen.map((e) => [e.id, e.id]));
  const find = (x: string): string => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(x, r);
    return r;
  };
  for (let i = 0; i < chosen.length; i++)
    for (let j = i + 1; j < chosen.length; j++)
      if (overlaps(chosen[i], chosen[j])) parent.set(find(chosen[i].id), find(chosen[j].id));

  const groups = new Map<string, Event[]>();
  for (const e of chosen) {
    const r = find(e.id);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r)!.push(e);
  }
  return [...groups.values()]
    .filter((g) => g.length > 1)
    .map((g) => {
      const sorted = [...g].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
      return {
        dayId: sorted[0].dayId,
        events: sorted,
        startMin: Math.min(...sorted.map((e) => e.startMin)),
        endMin: Math.max(...sorted.map((e) => e.endMin)),
      };
    })
    .sort((a, b) => a.dayId.localeCompare(b.dayId) || a.startMin - b.startMin);
}

export interface Resolution {
  /** Події, які варто лишити (сумісні між собою, максимум сумарної ваги). */
  keep: Event[];
  /** Події кластера, якими доведеться пожертвувати. */
  skip: Event[];
  /**
   * true — є кілька рівноцінних варіантів, вибір за людиною
   * (достатньо підвищити одну з оцінок до «маст-хев»).
   */
  tie: boolean;
}

/**
 * Найкращий набір подій кластера без перетинів (weighted interval scheduling).
 * Вага події — наскільки її хочуть: більша вага перемагає, за рівних — нічия.
 * Події мають бути одного дня; вага має бути додатною.
 */
export function resolveCluster(events: Event[], score: (e: Event) => number): Resolution {
  const sorted = [...events].sort((a, b) => a.endMin - b.endMin || a.startMin - b.startMin);
  const n = sorted.length;
  // prev[i] — скільки подій (за порядком кінця) закінчуються не пізніше початку i-ї.
  const prev = sorted.map((e) => {
    let k = 0;
    for (let j = 0; j < n; j++) if (sorted[j].endMin <= e.startMin) k = Math.max(k, j + 1);
    return k;
  });
  const best = new Array<number>(n + 1).fill(0);
  const ways = new Array<number>(n + 1).fill(1);
  for (let i = 1; i <= n; i++) {
    const take = score(sorted[i - 1]) + best[prev[i - 1]];
    const skip = best[i - 1];
    if (take > skip) {
      best[i] = take;
      ways[i] = ways[prev[i - 1]];
    } else if (take < skip) {
      best[i] = skip;
      ways[i] = ways[i - 1];
    } else {
      best[i] = take;
      ways[i] = ways[prev[i - 1]] + ways[i - 1];
    }
  }
  const keep: Event[] = [];
  for (let i = n; i > 0; ) {
    const take = score(sorted[i - 1]) + best[prev[i - 1]];
    if (take >= best[i - 1]) {
      keep.push(sorted[i - 1]);
      i = prev[i - 1];
    } else i--;
  }
  keep.sort((a, b) => a.startMin - b.startMin);
  const kept = new Set(keep.map((e) => e.id));
  return {
    keep,
    skip: sorted.filter((e) => !kept.has(e.id)).sort((a, b) => a.startMin - b.startMin),
    tie: ways[n] > 1,
  };
}

export interface RoutePlan {
  /** Підсумковий маршрут: усе без накладок + переможці кластерів. */
  route: Event[];
  /** Чим жертвуємо в однозначно розв'язаних кластерах. */
  skipped: Event[];
  /** Кластери з однозначним рішенням. */
  resolved: { cluster: Cluster; resolution: Resolution }[];
  /** Кластери, де потрібне рішення людини. */
  undecided: Cluster[];
}

/**
 * Пропозиція маршруту з обраних подій. Нічого не вирішує за людей там, де
 * варіанти рівноцінні: такі кластери повертаються в undecided і в маршрут
 * не потрапляють, доки хтось не змінить оцінку.
 */
export function suggestRoute(chosen: Event[], score: (e: Event) => number): RoutePlan {
  const clusters = overlapClusters(chosen);
  const inCluster = new Set(clusters.flatMap((c) => c.events.map((e) => e.id)));
  const route = chosen.filter((e) => !e.isBlock && !inCluster.has(e.id));
  const skipped: Event[] = [];
  const resolved: RoutePlan['resolved'] = [];
  const undecided: Cluster[] = [];
  for (const cluster of clusters) {
    const resolution = resolveCluster(cluster.events, score);
    if (resolution.tie) undecided.push(cluster);
    else {
      resolved.push({ cluster, resolution });
      route.push(...resolution.keep);
      skipped.push(...resolution.skip);
    }
  }
  const byTime = (a: Event, b: Event) => a.dayId.localeCompare(b.dayId) || a.startMin - b.startMin;
  return { route: route.sort(byTime), skipped: skipped.sort(byTime), resolved, undecided };
}
