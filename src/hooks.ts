import { useMemo } from 'react';
import { desire, isDisputed, passesThreshold, wanters } from './lib/group';
import { suggestRoute, type RoutePlan } from './lib/route';
import { useNav } from './nav';
import { useGroupLens, useStore } from './store';
import type { Event } from './types';

export interface Selection {
  /** Обрані події: мої «Так+» (соло) або ті, що проходять поріг групи. */
  chosen: Event[];
  /** Події з розкидом оцінок у групі. */
  disputed: Event[];
  /** Пропозиція маршруту з обраних. */
  route: RoutePlan;
}

/** Спільний для «Зведення» та експорту розрахунок: що обрано і як це пройти. */
export function useSelection(): Selection {
  const { program } = useNav();
  const { threshold } = useStore();
  const { voters, isGroup } = useGroupLens();
  return useMemo(() => {
    const chosen = program.ratable.filter((e) =>
      passesThreshold(wanters(e.id, voters).length, voters.length, isGroup ? threshold : 'any'),
    );
    const disputed = isGroup ? program.ratable.filter((e) => isDisputed(e.id, voters)) : [];
    const route = suggestRoute(chosen, (e) => desire(e.id, voters));
    return { chosen, disputed, route };
  }, [program, voters, isGroup, threshold]);
}
