import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { PACKS, defaultFestivalId, getProgram } from './festivals';
import { festivalClock, zonedNow, type FestivalClock } from './lib/clock';
import { formatHash, parseHash, type Route, type View } from './lib/nav';
import type { Program } from './lib/program';

const JOIN_KEY = 'fp3:join';

interface NavState extends Route {
  program: Program;
  clock: FestivalClock;
  go: (next: Partial<Route>) => void;
  /** Код запрошення, який чекає на вхід користувача. */
  joinCode: string | null;
  clearJoin: () => void;
}

const Ctx = createContext<NavState | null>(null);

function resolve(partial: Partial<Route> | null, prev?: Route): Route {
  const wanted = partial?.festivalId ?? prev?.festivalId;
  const festivalId =
    wanted && getProgram(wanted)
      ? wanted
      : defaultFestivalId(zonedNow(PACKS[0].meta.timezone).date);
  const program = getProgram(festivalId)!;
  const sameFestival = prev?.festivalId === festivalId;
  const wantedDay = partial?.dayId ?? (sameFestival ? prev?.dayId : null);
  const dayId =
    wantedDay && program.days.some((d) => d.id === wantedDay)
      ? wantedDay
      : (festivalClock(program).todayId ?? program.days[0].id);
  return { festivalId, view: partial?.view ?? prev?.view ?? 'program', dayId };
}

function readJoin(): string | null {
  try {
    return sessionStorage.getItem(JOIN_KEY);
  } catch {
    return null;
  }
}

export function NavProvider({ children }: { children: ReactNode }) {
  const [route, setRoute] = useState<Route>(() => resolve(parseHash(location.hash).route));
  const [joinCode, setJoinCode] = useState<string | null>(() => {
    const fromHash = parseHash(location.hash).joinCode;
    if (fromHash) {
      // Код переживає реєстрацію і перезавантаження, а з адресного рядка зникає.
      try {
        sessionStorage.setItem(JOIN_KEY, fromHash);
      } catch {
        /* приватний режим */
      }
      return fromHash;
    }
    return readJoin();
  });
  const [, setTick] = useState(0);

  useEffect(() => {
    if (parseHash(location.hash).joinCode)
      history.replaceState(null, '', location.pathname + location.search);
    const onHash = () => {
      const parsed = parseHash(location.hash);
      if (parsed.joinCode) {
        try {
          sessionStorage.setItem(JOIN_KEY, parsed.joinCode);
        } catch {
          /* приватний режим */
        }
        setJoinCode(parsed.joinCode);
        history.replaceState(null, '', location.pathname + location.search);
      } else if (parsed.route) setRoute((prev) => resolve(parsed.route, prev));
    };
    window.addEventListener('hashchange', onHash);
    // Раз на хвилину перераховуємо «зараз» (лінія часу, фаза фестивалю).
    const t = window.setInterval(() => setTick((n) => n + 1), 60_000);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.clearInterval(t);
    };
  }, []);

  const go = useCallback((next: Partial<Route>) => {
    setRoute((prev) => {
      const r = resolve(next, prev);
      const hash = formatHash(r);
      if (location.hash !== hash) history.pushState(null, '', hash);
      return r;
    });
  }, []);

  // Кнопки «назад/вперед».
  useEffect(() => {
    const onPop = () => {
      const parsed = parseHash(location.hash);
      if (parsed.route) setRoute((prev) => resolve(parsed.route, prev));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const clearJoin = useCallback(() => {
    try {
      sessionStorage.removeItem(JOIN_KEY);
    } catch {
      /* приватний режим */
    }
    setJoinCode(null);
  }, []);

  const program = getProgram(route.festivalId)!;
  const clock = festivalClock(program);
  const value = useMemo<NavState>(
    () => ({ ...route, program, clock, go, joinCode, clearJoin }),
    // clock перераховується щохвилини через tick; порівнюємо за змістом
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [route, program, clock.phase, clock.todayId, clock.nowMin, go, joinCode, clearJoin],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useNav(): NavState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useNav поза NavProvider');
  return ctx;
}

export type { View };
