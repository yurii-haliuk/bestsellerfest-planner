import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Notes, ProfileId, Rating, Ratings } from './types';

const SCHEMA_VERSION = 1;

const K = {
  activeProfile: 'bsf:activeProfile',
  revealed: 'bsf:revealed',
  ratings: (p: ProfileId) => `bsf:ratings:${p}`,
  notes: (p: ProfileId) => `bsf:notes:${p}`,
  schemaVersion: 'bsf:schemaVersion',
};

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  // Якщо сховище недоступне (приватний режим тощо) — працюємо в пам'яті сесії.
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

export interface StoreState {
  profile: ProfileId;
  revealed: boolean;
  ratings: Record<ProfileId, Ratings>;
  notes: Record<ProfileId, Notes>;
  setProfile: (p: ProfileId) => void;
  setRevealed: (v: boolean) => void;
  rate: (eventId: string, r: Rating | null) => void;
  setNote: (eventId: string, text: string) => void;
  resetProfile: (p: ProfileId) => void;
  exportState: () => string;
  importState: (json: string) => string | null; // повертає текст помилки або null
}

const StoreCtx = createContext<StoreState | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [profile, setProfileState] = useState<ProfileId>(() =>
    read<ProfileId>(K.activeProfile, 'yura'),
  );
  const [revealed, setRevealedState] = useState<boolean>(() => read(K.revealed, false));
  const [ratings, setRatings] = useState<Record<ProfileId, Ratings>>(() => ({
    yura: read<Ratings>(K.ratings('yura'), {}),
    dima: read<Ratings>(K.ratings('dima'), {}),
  }));
  const [notes, setNotes] = useState<Record<ProfileId, Notes>>(() => ({
    yura: read<Notes>(K.notes('yura'), {}),
    dima: read<Notes>(K.notes('dima'), {}),
  }));
  write(K.schemaVersion, SCHEMA_VERSION);

  const setProfile = useCallback((p: ProfileId) => {
    setProfileState(p);
    write(K.activeProfile, p);
  }, []);

  const setRevealed = useCallback((v: boolean) => {
    setRevealedState(v);
    write(K.revealed, v);
  }, []);

  const rate = useCallback(
    (eventId: string, r: Rating | null) => {
      setRatings((prev) => {
        const mine = { ...prev[profile] };
        if (r === null) delete mine[eventId];
        else mine[eventId] = r;
        write(K.ratings(profile), mine);
        return { ...prev, [profile]: mine };
      });
    },
    [profile],
  );

  const setNote = useCallback(
    (eventId: string, text: string) => {
      setNotes((prev) => {
        const mine = { ...prev[profile] };
        if (text.trim() === '') delete mine[eventId];
        else mine[eventId] = text;
        write(K.notes(profile), mine);
        return { ...prev, [profile]: mine };
      });
    },
    [profile],
  );

  const resetProfile = useCallback((p: ProfileId) => {
    setRatings((prev) => {
      write(K.ratings(p), {});
      return { ...prev, [p]: {} };
    });
    setNotes((prev) => {
      write(K.notes(p), {});
      return { ...prev, [p]: {} };
    });
  }, []);

  const exportState = useCallback(() => {
    return JSON.stringify(
      {
        schemaVersion: SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        activeProfile: profile,
        revealed,
        ratings,
        notes,
      },
      null,
      2,
    );
  }, [profile, revealed, ratings, notes]);

  const importState = useCallback((json: string): string | null => {
    let data: any;
    try {
      data = JSON.parse(json);
    } catch {
      return 'Файл не є валідним JSON.';
    }
    if (typeof data !== 'object' || data === null || !data.ratings)
      return 'У файлі немає поля ratings — це не експорт планувальника.';
    const r: Record<ProfileId, Ratings> = {
      yura: data.ratings.yura ?? {},
      dima: data.ratings.dima ?? {},
    };
    const nt: Record<ProfileId, Notes> = {
      yura: data.notes?.yura ?? {},
      dima: data.notes?.dima ?? {},
    };
    setRatings(r);
    setNotes(nt);
    write(K.ratings('yura'), r.yura);
    write(K.ratings('dima'), r.dima);
    write(K.notes('yura'), nt.yura);
    write(K.notes('dima'), nt.dima);
    if (data.activeProfile === 'yura' || data.activeProfile === 'dima') {
      setProfileState(data.activeProfile);
      write(K.activeProfile, data.activeProfile);
    }
    if (typeof data.revealed === 'boolean') {
      setRevealedState(data.revealed);
      write(K.revealed, data.revealed);
    }
    return null;
  }, []);

  const value = useMemo<StoreState>(
    () => ({
      profile,
      revealed,
      ratings,
      notes,
      setProfile,
      setRevealed,
      rate,
      setNote,
      resetProfile,
      exportState,
      importState,
    }),
    [profile, revealed, ratings, notes, setProfile, setRevealed, rate, setNote, resetProfile, exportState, importState],
  );

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore(): StoreState {
  const ctx = useContext(StoreCtx);
  if (!ctx) throw new Error('useStore поза StoreProvider');
  return ctx;
}
