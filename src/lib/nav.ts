/** Маршрут у хеші: #/<фестиваль>/<екран>[/<день>]. Працює на статичному хостингу. */
export type View = 'program' | 'summary' | 'group' | 'export' | 'settings' | 'account';
export const VIEWS: View[] = ['program', 'summary', 'group', 'export', 'settings', 'account'];

export interface Route {
  festivalId: string;
  view: View;
  dayId: string | null;
}

export interface ParsedHash {
  /** null — хеш не наш (порожній або службовий, напр. токени відновлення пароля). */
  route: Partial<Route> | null;
  /** Код запрошення в групу, якщо лінк був інвайтом. */
  joinCode: string | null;
}

const CODE = /^[0-9a-f]{12,64}$/i;

export function parseHash(hash: string): ParsedHash {
  // Інвайти: новий формат #/join/<код> і старий #join=<код>.
  const legacy = hash.match(/^#join=([0-9a-f]{12,64})$/i);
  if (legacy) return { route: null, joinCode: legacy[1].toLowerCase() };
  if (!hash.startsWith('#/')) return { route: null, joinCode: null };
  const parts = hash.slice(2).split('/').filter(Boolean).map(decodeURIComponent);
  if (parts[0] === 'join')
    return { route: null, joinCode: parts[1] && CODE.test(parts[1]) ? parts[1].toLowerCase() : null };
  const [festivalId, view, dayId] = parts;
  const route: Partial<Route> = {};
  if (festivalId) route.festivalId = festivalId;
  if (view && (VIEWS as string[]).includes(view)) route.view = view as View;
  if (dayId) route.dayId = dayId;
  return { route, joinCode: null };
}

export function formatHash(r: Route): string {
  const day = r.view === 'program' && r.dayId ? `/${encodeURIComponent(r.dayId)}` : '';
  return `#/${encodeURIComponent(r.festivalId)}/${r.view}${day}`;
}

export function inviteUrl(base: string, code: string): string {
  return `${base}#/join/${code}`;
}
