import type { FestivalPack } from '../types';
import { buildProgram, type Program } from '../lib/program';

// Кожен *.json у цій теці — окремий фестиваль. Щоб додати подію, достатньо
// покласти сюди пакет (формат — у README.md поруч); реєструвати вручну не треба.
const modules = import.meta.glob<FestivalPack>('./*.json', { eager: true, import: 'default' });

export const PACKS: FestivalPack[] = Object.values(modules).sort((a, b) =>
  // Найновіші зверху.
  b.days[0].date.localeCompare(a.days[0].date),
);

const cache = new Map<string, Program>();

export function getProgram(id: string): Program | null {
  if (!cache.has(id)) {
    const pack = PACKS.find((p) => p.meta.id === id);
    if (!pack) return null;
    cache.set(id, buildProgram(pack));
  }
  return cache.get(id)!;
}

/** Фестиваль за замовчуванням: найближчий майбутній або поточний, інакше останній минулий. */
export function defaultFestivalId(today: string): string {
  const upcoming = PACKS.filter((p) => p.days[p.days.length - 1].date >= today);
  return (upcoming[upcoming.length - 1] ?? PACKS[0]).meta.id;
}
