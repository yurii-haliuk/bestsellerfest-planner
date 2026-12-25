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
import { useAuth } from './auth';
import * as api from './lib/api';
import type { Voter } from './lib/group';
import {
  clearAll, dirtyItems, fromPlanData, markPushed, mergeLocal, mergeRemote, parsePlan,
  setNote as planSetNote, setRating as planSetRating, toPlanData, type LocalPlan,
} from './lib/plan';
import {
  adoptAnonPlans, migrateLegacy, purgeUser, readJson, readPlan, removeKey, storedFestivals,
  writeJson, writePlan,
} from './lib/storage';
import { useNav } from './nav';
import type { GroupDetail, GroupRef, Member, PlanData, Rating, Threshold, Visibility } from './types';

const POLL_MS = 20_000;
const PUSH_DEBOUNCE_MS = 800;

const K = {
  group: (userId: string, festivalId: string) => `fp3:group:${userId}:${festivalId}`,
  visibility: (groupId: string) => `fp3:vis:${groupId}`,
  threshold: 'fp3:threshold',
};

/**
 * local   — без акаунта, план лише в цьому браузері
 * synced  — усе на сервері
 * pending — є зміни, які ще не відправлено (відправляються)
 * offline — немає зв'язку; зміни збережено локально і підуть пізніше
 * error   — сервер відмовив
 */
export type SyncStatus = 'local' | 'synced' | 'pending' | 'offline' | 'error';

export interface StoreState {
  plan: PlanData;
  rate: (eventId: string, r: Rating | null) => void;
  setNote: (eventId: string, text: string) => void;
  resetPlan: () => void;
  exportPlan: () => string;
  /** Повертає текст помилки або null. */
  importPlan: (json: string) => string | null;

  syncStatus: SyncStatus;
  syncError: string | null;
  /** Скільки подій чекають на відправку. */
  pending: number;
  syncNow: () => void;

  /** Групи цього фестивалю. */
  groups: GroupRef[];
  group: GroupDetail | null;
  setActiveGroupId: (id: string | null) => void;
  createGroup: (name: string) => Promise<void>;
  joinByCode: (code: string) => Promise<{ festivalId: string }>;
  renameGroup: (name: string) => Promise<void>;
  regenerateInvite: () => Promise<void>;
  deleteGroup: () => Promise<void>;
  leaveGroup: () => Promise<void>;
  kickMember: (userId: string) => Promise<void>;
  transferOwnership: (userId: string) => Promise<void>;
  setSharing: (share: boolean) => Promise<void>;

  visibility: Visibility;
  setVisibility: (v: Visibility) => void;
  threshold: Threshold;
  setThreshold: (t: Threshold) => void;

  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

const StoreCtx = createContext<StoreState | null>(null);

/**
 * Стан прив'язаний до пари «власник + фестиваль». При зміні будь-чого з двох
 * внутрішній провайдер перемонтовується з нуля: таймери й запити старої пари
 * скасовуються, і відповідь, що запізнилась, не може потрапити в чужий план.
 */
export function StoreProvider({ children }: { children: ReactNode }) {
  const { userId, loading } = useAuth();
  const { festivalId } = useNav();
  // Поки відновлюється сесія, не знаємо, чий це план, — показуємо каркас.
  if (loading)
    return (
      <div className="skeleton" role="status" aria-label="Завантаження">
        <div className="skeleton__bar" />
        <div className="skeleton__row" />
        <div className="skeleton__block" />
      </div>
    );
  return (
    <StoreScope key={`${userId ?? 'anon'}:${festivalId}`} userId={userId} festivalId={festivalId}>
      {children}
    </StoreScope>
  );
}

function StoreScope({
  userId,
  festivalId,
  children,
}: {
  userId: string | null;
  festivalId: string;
  children: ReactNode;
}) {
  const auth = useAuth();
  const { program } = useNav();
  const owner = userId ?? 'anon';

  const [plan, setPlanState] = useState<LocalPlan>(() => {
    migrateLegacy();
    if (userId) adoptAnonPlans(userId);
    return readPlan(owner, festivalId);
  });
  const planRef = useRef(plan);
  const alive = useRef(true);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const pushTimer = useRef<number | null>(null);

  const [status, setStatus] = useState<'idle' | 'offline' | 'error'>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);

  const [allGroups, setAllGroups] = useState<GroupRef[]>([]);
  const [activeGroupId, setActiveGroupIdState] = useState<string | null>(() =>
    userId ? readJson<string | null>(K.group(userId, festivalId), null) : null,
  );
  const activeRef = useRef(activeGroupId);
  const [group, setGroup] = useState<GroupDetail | null>(null);
  const [visibility, setVisibilityState] = useState<Visibility>('mine');
  const [threshold, setThresholdState] = useState<Threshold>(() => {
    const t = readJson<string>(K.threshold, 'all');
    return (['all', 'majority', 'two', 'any'] as string[]).includes(t) ? (t as Threshold) : 'all';
  });

  /** Єдине місце, де змінюється план: стан, ref для асинхронного коду і диск разом. */
  const commit = useCallback(
    (fn: (p: LocalPlan) => LocalPlan) => {
      const next = fn(planRef.current);
      if (next === planRef.current) return;
      planRef.current = next;
      writePlan(owner, festivalId, next);
      setPlanState(next);
    },
    [owner, festivalId],
  );

  // ── Синхронізація плану ───────────────────────────────────────────────
  /** Усі мережеві операції йдуть строго одна за одною. */
  const enqueue = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const run = chain.current.then(task, task);
    chain.current = run.catch(() => {});
    return run;
  }, []);

  const fail = useCallback((e: unknown) => {
    if (!alive.current) return;
    setStatus(api.isNetworkError(e) ? 'offline' : 'error');
    setSyncError(api.explain(e));
  }, []);

  const push = useCallback(async () => {
    const sent = dirtyItems(planRef.current);
    if (Object.keys(sent).length === 0) return;
    await api.pushPlan(festivalId, sent);
    if (alive.current) commit((p) => markPushed(p, sent));
  }, [festivalId, commit]);

  const pull = useCallback(async () => {
    const remote = await api.fetchPlan(festivalId);
    if (alive.current) commit((p) => mergeRemote(p, remote));
  }, [festivalId, commit]);

  const pullGroups = useCallback(async () => {
    if (!userId) return;
    const all = await api.fetchGroups();
    if (!alive.current) return;
    setAllGroups(all);
    const mine = all.filter((g) => g.festivalId === festivalId);
    let id = activeRef.current;
    if (!id || !mine.some((g) => g.id === id)) {
      id = mine[0]?.id ?? null;
      activeRef.current = id;
      setActiveGroupIdState(id);
      writeJson(K.group(userId, festivalId), id);
    }
    if (!id) {
      setGroup(null);
      return;
    }
    try {
      const detail = await api.fetchGroup(id, userId);
      if (alive.current && activeRef.current === id) setGroup(detail);
    } catch (e) {
      // Виключили з групи між двома запитами — наступний цикл це підхопить.
      if (e instanceof api.ApiError && e.code === 'not_member') {
        if (alive.current) setGroup(null);
      } else throw e;
    }
  }, [userId, festivalId]);

  /** Повний цикл: відправити своє → забрати серверне → довідправити → оновити групу. */
  const sync = useCallback(
    () =>
      userId
        ? enqueue(async () => {
            try {
              await push();
              await pull();
              await push();
              await pullGroups();
              if (alive.current) {
                setStatus('idle');
                setSyncError(null);
              }
            } catch (e) {
              fail(e);
            }
          })
        : Promise.resolve(),
    [userId, enqueue, push, pull, pullGroups, fail],
  );

  const flush = useCallback(() => {
    if (pushTimer.current) {
      window.clearTimeout(pushTimer.current);
      pushTimer.current = null;
    }
    if (!userId) return Promise.resolve();
    return enqueue(async () => {
      try {
        await push();
        if (alive.current) {
          setStatus('idle');
          setSyncError(null);
        }
      } catch (e) {
        fail(e);
      }
    });
  }, [userId, enqueue, push, fail]);

  const schedulePush = useCallback(() => {
    if (!userId) return;
    if (pushTimer.current) window.clearTimeout(pushTimer.current);
    pushTimer.current = window.setTimeout(flush, PUSH_DEBOUNCE_MS);
  }, [userId, flush]);

  useEffect(() => {
    alive.current = true;
    if (!userId) return;
    sync();
    // Плани інших фестивалів із невідправленими змінами (напр. щойно влиті анонімні).
    for (const other of storedFestivals(userId)) {
      if (other === festivalId) continue;
      const stored = readPlan(userId, other);
      const sent = dirtyItems(stored);
      if (Object.keys(sent).length === 0) continue;
      enqueue(async () => {
        try {
          await api.pushPlan(other, sent);
          writePlan(userId, other, markPushed(readPlan(userId, other), sent));
        } catch {
          /* лишається в черзі до наступного разу */
        }
      });
    }
    const tick = window.setInterval(() => {
      if (document.visibilityState === 'visible') sync();
    }, POLL_MS);
    const onVisibility = () => {
      // Ховаємо вкладку — одразу відправляємо недослане; повертаємось — оновлюємось.
      if (document.visibilityState === 'hidden') flush();
      else sync();
    };
    const onOnline = () => sync();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);
    window.addEventListener('online', onOnline);
    return () => {
      alive.current = false;
      window.clearInterval(tick);
      if (pushTimer.current) window.clearTimeout(pushTimer.current);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('online', onOnline);
    };
  }, [userId, festivalId, sync, flush, enqueue]);

  // ── Дії з планом ──────────────────────────────────────────────────────
  const rate = useCallback(
    (eventId: string, r: Rating | null) => {
      commit((p) => planSetRating(p, eventId, r, Date.now()));
      schedulePush();
    },
    [commit, schedulePush],
  );

  const setNote = useCallback(
    (eventId: string, text: string) => {
      commit((p) => planSetNote(p, eventId, text, Date.now()));
      schedulePush();
    },
    [commit, schedulePush],
  );

  const resetPlan = useCallback(() => {
    commit((p) => clearAll(p, Date.now()));
    schedulePush();
  }, [commit, schedulePush]);

  const exportPlan = useCallback(
    () =>
      JSON.stringify(
        {
          app: 'fest-planner',
          schemaVersion: 3,
          festivalId,
          exportedAt: new Date().toISOString(),
          items: planRef.current.items,
        },
        null,
        2,
      ),
    [festivalId],
  );

  const importPlan = useCallback(
    (json: string): string | null => {
      let data: any;
      try {
        data = JSON.parse(json);
      } catch {
        return 'Файл не є валідним JSON.';
      }
      if (typeof data !== 'object' || data === null) return 'Це не експорт планувальника.';
      if (typeof data.festivalId === 'string' && data.festivalId !== festivalId)
        return `Це план для іншої події («${data.festivalId}»). Перемкніться на неї й імпортуйте ще раз.`;
      const known = new Set(program.ratable.map((e) => e.id));
      let incoming: LocalPlan | null = null;
      if (data.items) {
        // Власний формат: зберігає мітки часу, тож зливається чесно.
        const parsed = parsePlan({ items: data.items });
        if (parsed)
          incoming = {
            items: Object.fromEntries(Object.entries(parsed.items).filter(([id]) => known.has(id))),
            dirty: [],
          };
      } else if (data.ratings) {
        // Старі експорти (v1 — два профілі, v2 — один): файл вважаємо найсвіжішим.
        const old = data.ratings.yura
          ? { ratings: data.ratings.yura, notes: data.notes?.yura }
          : { ratings: data.ratings, notes: data.notes };
        incoming = fromPlanData(old, Date.now(), known);
      }
      if (!incoming || Object.keys(incoming.items).length === 0)
        return 'У файлі немає оцінок для цієї події.';
      const merged = incoming;
      commit((p) => mergeLocal(p, merged));
      schedulePush();
      return null;
    },
    [festivalId, program, commit, schedulePush],
  );

  // ── Групи ─────────────────────────────────────────────────────────────
  const groups = useMemo(
    () => allGroups.filter((g) => g.festivalId === festivalId),
    [allGroups, festivalId],
  );

  const setActiveGroupId = useCallback(
    (id: string | null) => {
      activeRef.current = id;
      setActiveGroupIdState(id);
      setGroup(null);
      if (userId) writeJson(K.group(userId, festivalId), id);
      sync();
    },
    [userId, festivalId, sync],
  );

  useEffect(() => {
    setVisibilityState(activeGroupId ? readJson<Visibility>(K.visibility(activeGroupId), 'all') : 'mine');
  }, [activeGroupId]);

  const setVisibility = useCallback((v: Visibility) => {
    setVisibilityState(v);
    if (activeRef.current) writeJson(K.visibility(activeRef.current), v);
  }, []);

  const setThreshold = useCallback((t: Threshold) => {
    setThresholdState(t);
    writeJson(K.threshold, t);
  }, []);

  /** Дія над групою: виконати в загальній черзі й одразу оновити склад. */
  const groupAction = useCallback(
    async (fn: () => Promise<unknown>) => {
      await enqueue(fn);
      await sync();
    },
    [enqueue, sync],
  );
  const needGroup = () => {
    if (!activeRef.current) throw new api.ApiError('not_member', 'no active group');
    return activeRef.current;
  };

  const createGroup = useCallback(
    (name: string) =>
      groupAction(async () => {
        const { id } = await api.createGroup(festivalId, name);
        activeRef.current = id;
        setActiveGroupIdState(id);
        if (userId) writeJson(K.group(userId, festivalId), id);
      }),
    [groupAction, festivalId, userId],
  );

  const joinByCode = useCallback(
    async (code: string) => {
      const g = await enqueue(() => api.joinGroup(code));
      if (userId) writeJson(K.group(userId, g.festivalId), g.id);
      if (g.festivalId === festivalId) {
        activeRef.current = g.id;
        setActiveGroupIdState(g.id);
        await sync();
      }
      return { festivalId: g.festivalId };
    },
    [enqueue, sync, userId, festivalId],
  );

  const renameGroup = useCallback(
    (name: string) => groupAction(() => api.renameGroup(needGroup(), name)),
    [groupAction],
  );
  const regenerateInvite = useCallback(
    () => groupAction(() => api.regenerateInvite(needGroup())),
    [groupAction],
  );
  const kickMember = useCallback(
    (memberId: string) => groupAction(() => api.removeMember(needGroup(), memberId)),
    [groupAction],
  );
  const transferOwnership = useCallback(
    (memberId: string) => groupAction(() => api.transferOwnership(needGroup(), memberId)),
    [groupAction],
  );
  const setSharing = useCallback(
    (share: boolean) => groupAction(() => api.setSharing(needGroup(), share)),
    [groupAction],
  );
  const dropActive = useCallback(
    (fn: (groupId: string) => Promise<unknown>) =>
      groupAction(async () => {
        const id = needGroup();
        await fn(id);
        removeKey(K.visibility(id));
        activeRef.current = null;
        setActiveGroupIdState(null);
        setGroup(null);
      }),
    [groupAction],
  );
  const deleteGroup = useCallback(() => dropActive((id) => api.deleteGroup(id)), [dropActive]);
  const leaveGroup = useCallback(
    () => dropActive((id) => api.removeMember(id, userId!)),
    [dropActive, userId],
  );

  // ── Акаунт ────────────────────────────────────────────────────────────
  const signOut = useCallback(async () => {
    await flush(); // дослати останні зміни, поки сесія ще дійсна
    if (userId) purgeUser(userId);
    await auth.signOut();
  }, [flush, userId, auth]);

  const deleteAccount = useCallback(async () => {
    await api.deleteAccount();
    if (userId) purgeUser(userId, true);
    await auth.signOut();
  }, [userId, auth]);

  const data = useMemo(() => toPlanData(plan), [plan]);
  const pending = userId ? plan.dirty.length : 0;
  const syncStatus: SyncStatus = !userId
    ? 'local'
    : status === 'offline' || status === 'error'
      ? status
      : pending > 0
        ? 'pending'
        : 'synced';

  const value: StoreState = {
    plan: data,
    rate,
    setNote,
    resetPlan,
    exportPlan,
    importPlan,
    syncStatus,
    syncError,
    pending,
    syncNow: sync,
    groups,
    group,
    setActiveGroupId,
    createGroup,
    joinByCode,
    renameGroup,
    regenerateInvite,
    deleteGroup,
    leaveGroup,
    kickMember,
    transferOwnership,
    setSharing,
    visibility,
    setVisibility,
    threshold,
    setThreshold,
    signOut,
    deleteAccount,
  };

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore(): StoreState {
  const ctx = useContext(StoreCtx);
  if (!ctx) throw new Error('useStore поза StoreProvider');
  return ctx;
}

/** Зріз групи для екранів: хто враховується в зведенні й чиї оцінки показувати. */
export interface GroupLens {
  /** Є група, і в ній, крім мене, ще хтось. */
  isGroup: boolean;
  me: Member | null;
  others: Member[];
  /** Учасники, що відкрили оцінки. */
  sharing: Member[];
  /** Учасники, що ще не відкрили оцінки (у зведенні не враховуються). */
  hidden: Member[];
  /** Я + ті, хто відкрив оцінки: з них рахуються спільні події й маршрут. */
  voters: Voter[];
  /** Ті з відкритих, кого обрано показувати у фільтрі. */
  visible: Member[];
  nameOf: (voterId: string) => string;
}

export function useGroupLens(): GroupLens {
  const { plan, group, visibility } = useStore();
  return useMemo(() => {
    const members = group?.members ?? [];
    const me = members.find((m) => m.isMe) ?? null;
    const others = members.filter((m) => !m.isMe);
    const sharing = others.filter((m) => m.ratings !== null);
    const hidden = others.filter((m) => m.ratings === null);
    const voters: Voter[] = [
      { id: 'me', ratings: plan.ratings },
      ...sharing.map((m) => ({ id: m.id, ratings: m.ratings! })),
    ];
    const visible =
      visibility === 'mine'
        ? []
        : visibility === 'all'
          ? sharing
          : sharing.filter((m) => visibility.includes(m.id));
    const names = new Map(members.map((m) => [m.id, m.name]));
    return {
      isGroup: others.length > 0,
      me,
      others,
      sharing,
      hidden,
      voters,
      visible,
      nameOf: (id: string) => (id === 'me' ? 'Я' : (names.get(id) ?? '?')),
    };
  }, [plan, group, visibility]);
}
