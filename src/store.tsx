import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  createRoom as apiCreateRoom,
  getRoom,
  parseRoomHash,
  roomLink,
  saveProfile,
  setRevealedRemote,
  syncConfigured,
  type RoomData,
  type RoomRef,
} from './lib/sync';
import type { Notes, ProfileId, Rating, Ratings } from './types';

const SCHEMA_VERSION = 1;
const POLL_MS = 8000;
const PUSH_DEBOUNCE_MS = 800;

const K = {
  activeProfile: 'bsf:activeProfile',
  revealed: 'bsf:revealed',
  ratings: (p: ProfileId) => `bsf:ratings:${p}`,
  notes: (p: ProfileId) => `bsf:notes:${p}`,
  room: 'bsf:room',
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

export type SyncStatus = 'off' | 'syncing' | 'ok' | 'error';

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
  // Онлайн-кімната
  syncAvailable: boolean;
  room: RoomRef | null;
  roomUrl: string | null;
  syncStatus: SyncStatus;
  syncError: string | null;
  createNewRoom: () => Promise<string>;
  leaveRoom: () => void;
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
  const [room, setRoom] = useState<RoomRef | null>(() => read<RoomRef | null>(K.room, null));
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('off');
  const [syncError, setSyncError] = useState<string | null>(null);
  write(K.schemaVersion, SCHEMA_VERSION);

  // Актуальні значення для колбеків/таймерів без переліку залежностей.
  const ref = useRef({ profile, ratings, notes, room, revealed });
  ref.current = { profile, ratings, notes, room, revealed };
  const pushTimer = useRef<number | null>(null);

  const applyProfileData = useCallback(
    (p: ProfileId, r: Ratings, n: Notes) => {
      setRatings((prev) => {
        write(K.ratings(p), r);
        return { ...prev, [p]: r };
      });
      setNotes((prev) => {
        write(K.notes(p), n);
        return { ...prev, [p]: n };
      });
    },
    [],
  );

  /** Втягнути стан кімнати; skipProfile — профіль, який зараз редагується локально. */
  const applyRoom = useCallback(
    (data: RoomData, skipProfile: ProfileId | null) => {
      setRevealedState(data.revealed);
      write(K.revealed, data.revealed);
      for (const p of ['yura', 'dima'] as ProfileId[]) {
        if (p === skipProfile) continue;
        const remote = data.profiles[p];
        if (remote) applyProfileData(p, remote.ratings ?? {}, remote.notes ?? {});
      }
    },
    [applyProfileData],
  );

  const pushOwnProfile = useCallback(async () => {
    const { room, profile, ratings, notes } = ref.current;
    if (!room) return;
    try {
      setSyncStatus('syncing');
      await saveProfile(room, profile, ratings[profile], notes[profile]);
      setSyncStatus('ok');
      setSyncError(null);
    } catch (e: any) {
      setSyncStatus('error');
      setSyncError(e?.message ?? 'помилка збереження');
    }
  }, []);

  const schedulePush = useCallback(() => {
    if (!ref.current.room) return;
    if (pushTimer.current) window.clearTimeout(pushTimer.current);
    pushTimer.current = window.setTimeout(pushOwnProfile, PUSH_DEBOUNCE_MS);
  }, [pushOwnProfile]);

  const pull = useCallback(async () => {
    const { room, profile } = ref.current;
    if (!room) return;
    try {
      const data = await getRoom(room);
      applyRoom(data, profile);
      setSyncStatus('ok');
      setSyncError(null);
    } catch (e: any) {
      setSyncStatus('error');
      setSyncError(e?.message ?? 'кімната недоступна');
    }
  }, [applyRoom]);

  const joinRoom = useCallback(
    async (target: RoomRef) => {
      setSyncStatus('syncing');
      const data = await getRoom(target); // кидає, якщо код хибний
      setRoom(target);
      write(K.room, target);
      // Сервер — джерело правди для всіх профілів, які там уже є;
      // свій профіль, якщо на сервері порожньо, а локально є оцінки — заливаємо.
      applyRoom(data, null);
      const { profile, ratings, notes } = ref.current;
      if (!data.profiles[profile] && Object.keys(ratings[profile]).length > 0) {
        await saveProfile(target, profile, ratings[profile], notes[profile]);
      }
      setSyncStatus('ok');
      setSyncError(null);
    },
    [applyRoom],
  );

  // Старт: кімната з URL-хеша (пріоритет) або збережена раніше.
  useEffect(() => {
    if (!syncConfigured()) return;
    const fromHash = parseRoomHash(location.hash);
    const target = fromHash ?? room;
    if (!target) return;
    joinRoom(target).catch((e) => {
      setSyncStatus('error');
      setSyncError(e?.message ?? 'не вдалося приєднатися до кімнати');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Періодичне опитування + оновлення при поверненні на вкладку.
  useEffect(() => {
    if (!room) {
      setSyncStatus('off');
      return;
    }
    const t = window.setInterval(pull, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') pull();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [room, pull]);

  const setProfile = useCallback(
    (p: ProfileId) => {
      setProfileState(p);
      write(K.activeProfile, p);
      // Новий активний профіль міг редагуватися з іншого пристрою — підтягуємо сервер.
      const { room } = ref.current;
      if (room)
        getRoom(room)
          .then((data) => {
            const remote = data.profiles[p];
            if (remote) applyProfileData(p, remote.ratings ?? {}, remote.notes ?? {});
          })
          .catch(() => {});
    },
    [applyProfileData],
  );

  const setRevealed = useCallback((v: boolean) => {
    setRevealedState(v);
    write(K.revealed, v);
    const { room } = ref.current;
    if (room)
      setRevealedRemote(room, v).catch((e) => {
        setSyncStatus('error');
        setSyncError(e?.message ?? 'помилка синхронізації');
      });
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
      schedulePush();
    },
    [profile, schedulePush],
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
      schedulePush();
    },
    [profile, schedulePush],
  );

  const resetProfile = useCallback(
    (p: ProfileId) => {
      setRatings((prev) => {
        write(K.ratings(p), {});
        return { ...prev, [p]: {} };
      });
      setNotes((prev) => {
        write(K.notes(p), {});
        return { ...prev, [p]: {} };
      });
      const { room } = ref.current;
      if (room) saveProfile(room, p, {}, {}).catch(() => {});
    },
    [],
  );

  const createNewRoom = useCallback(async (): Promise<string> => {
    setSyncStatus('syncing');
    const newRoom = await apiCreateRoom();
    setRoom(newRoom);
    write(K.room, newRoom);
    const { ratings, notes, revealed } = ref.current;
    await Promise.all([
      saveProfile(newRoom, 'yura', ratings.yura, notes.yura),
      saveProfile(newRoom, 'dima', ratings.dima, notes.dima),
      setRevealedRemote(newRoom, revealed),
    ]);
    setSyncStatus('ok');
    setSyncError(null);
    const url = roomLink(newRoom);
    history.replaceState(null, '', url);
    return url;
  }, []);

  const leaveRoom = useCallback(() => {
    setRoom(null);
    write(K.room, null);
    setSyncStatus('off');
    setSyncError(null);
    history.replaceState(null, '', location.pathname + location.search);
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
    // В кімнаті імпорт заливає обидва профілі на сервер.
    const { room } = ref.current;
    if (room) {
      saveProfile(room, 'yura', r.yura, nt.yura).catch(() => {});
      saveProfile(room, 'dima', r.dima, nt.dima).catch(() => {});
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
      syncAvailable: syncConfigured(),
      room,
      roomUrl: room ? roomLink(room) : null,
      syncStatus,
      syncError,
      createNewRoom,
      leaveRoom,
    }),
    [profile, revealed, ratings, notes, setProfile, setRevealed, rate, setNote, resetProfile, exportState, importState, room, syncStatus, syncError, createNewRoom, leaveRoom],
  );

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore(): StoreState {
  const ctx = useContext(StoreCtx);
  if (!ctx) throw new Error('useStore поза StoreProvider');
  return ctx;
}
