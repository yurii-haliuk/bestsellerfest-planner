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
import type {
  GroupInfo,
  Member,
  Notes,
  PlanData,
  Rating,
  Ratings,
  Threshold,
  Visibility,
} from './types';

const SCHEMA_VERSION = 2;
const POLL_MS = 10000;
const PUSH_DEBOUNCE_MS = 800;

const K = {
  myRatings: 'bsf2:myRatings',
  myNotes: 'bsf2:myNotes',
  activeGroup: 'bsf2:activeGroup',
  visibility: (g: string) => `bsf2:visibility:${g}`,
  threshold: 'bsf2:threshold',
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
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* приватний режим тощо — працюємо в пам'яті */
  }
}

function readLegacyOrNew(): PlanData {
  const ratings = read<Ratings | null>(K.myRatings, null);
  if (ratings !== null) return { ratings, notes: read<Notes>(K.myNotes, {}) };
  // Міграція з v1 (два локальні профілі): беремо план Юри як «мій».
  const legacy = read<Ratings | null>('bsf:ratings:yura', null);
  if (legacy !== null) return { ratings: legacy, notes: read<Notes>('bsf:notes:yura', {}) };
  return { ratings: {}, notes: {} };
}

const planIsEmpty = (p: PlanData) =>
  Object.keys(p.ratings).length === 0 && Object.keys(p.notes).length === 0;
const plansEqual = (a: PlanData, b: PlanData) =>
  JSON.stringify(a.ratings) === JSON.stringify(b.ratings) &&
  JSON.stringify(a.notes) === JSON.stringify(b.notes);

export type SyncStatus = 'off' | 'syncing' | 'ok' | 'error';

export interface StoreState {
  myPlan: PlanData;
  rate: (eventId: string, r: Rating | null) => void;
  setNote: (eventId: string, text: string) => void;
  resetMyPlan: () => void;
  exportState: () => string;
  importState: (json: string) => string | null;

  groups: GroupInfo[];
  activeGroup: GroupInfo | null;
  setActiveGroupId: (id: string | null) => void;
  members: Member[];
  memberPlans: Record<string, PlanData>; // плани інших учасників (без мене)
  refreshGroups: () => Promise<void>;
  createNewGroup: (name: string) => Promise<void>;
  renameActiveGroup: (name: string) => Promise<void>;
  regenerateActiveInvite: () => Promise<void>;
  deleteActiveGroup: () => Promise<void>;
  leaveActiveGroup: () => Promise<void>;
  kickMember: (userId: string) => Promise<void>;

  visibility: Visibility;
  setVisibility: (v: Visibility) => void;
  threshold: Threshold;
  setThreshold: (t: Threshold) => void;

  syncStatus: SyncStatus;
  syncError: string | null;

  pendingMigration: boolean;
  resolveMigration: (useLocal: boolean) => Promise<void>;
  joinCode: string | null;
  performJoin: () => Promise<string | null>;
  dismissJoin: () => void;
}

const StoreCtx = createContext<StoreState | null>(null);

function parseJoinHash(): string | null {
  const m = location.hash.match(/#join=([0-9a-f]{12,})/i);
  return m ? m[1] : null;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const { userId } = useAuth();
  const [myPlan, setMyPlan] = useState<PlanData>(readLegacyOrNew);
  const [groups, setGroups] = useState<GroupInfo[]>([]);
  const [activeGroupId, setActiveGroupIdState] = useState<string | null>(() =>
    read<string | null>(K.activeGroup, null),
  );
  const [members, setMembers] = useState<Member[]>([]);
  const [memberPlans, setMemberPlans] = useState<Record<string, PlanData>>({});
  const [visibility, setVisibilityState] = useState<Visibility>('mine');
  const [threshold, setThresholdState] = useState<Threshold>(() =>
    read<Threshold>(K.threshold, 'all'),
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('off');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [serverPlanSnapshot, setServerPlanSnapshot] = useState<PlanData | null>(null);
  const [pendingMigration, setPendingMigration] = useState(false);
  const [joinCode, setJoinCode] = useState<string | null>(parseJoinHash);

  write(K.schemaVersion, SCHEMA_VERSION);

  const ref = useRef({ myPlan, userId, activeGroupId });
  ref.current = { myPlan, userId, activeGroupId };
  const pushTimer = useRef<number | null>(null);

  const persistLocal = (plan: PlanData) => {
    write(K.myRatings, plan.ratings);
    write(K.myNotes, plan.notes);
  };

  const pushMyPlan = useCallback(async () => {
    const { userId, myPlan } = ref.current;
    if (!userId) return;
    try {
      setSyncStatus('syncing');
      await api.upsertMyPlan(userId, myPlan);
      setSyncStatus('ok');
      setSyncError(null);
    } catch (e: any) {
      setSyncStatus('error');
      setSyncError(e?.message ?? 'помилка збереження');
    }
  }, []);

  const schedulePush = useCallback(() => {
    if (!ref.current.userId) return;
    if (pushTimer.current) window.clearTimeout(pushTimer.current);
    pushTimer.current = window.setTimeout(pushMyPlan, PUSH_DEBOUNCE_MS);
  }, [pushMyPlan]);

  const updatePlan = useCallback(
    (fn: (p: PlanData) => PlanData) => {
      setMyPlan((prev) => {
        const next = fn(prev);
        persistLocal(next);
        return next;
      });
      schedulePush();
    },
    [schedulePush],
  );

  const rate = useCallback(
    (eventId: string, r: Rating | null) =>
      updatePlan((p) => {
        const ratings = { ...p.ratings };
        if (r === null) delete ratings[eventId];
        else ratings[eventId] = r;
        return { ...p, ratings };
      }),
    [updatePlan],
  );

  const setNote = useCallback(
    (eventId: string, text: string) =>
      updatePlan((p) => {
        const notes = { ...p.notes };
        if (text.trim() === '') delete notes[eventId];
        else notes[eventId] = text;
        return { ...p, notes };
      }),
    [updatePlan],
  );

  const resetMyPlan = useCallback(() => {
    const empty = { ratings: {}, notes: {} };
    setMyPlan(empty);
    persistLocal(empty);
    schedulePush();
  }, [schedulePush]);

  // ── Вхід: підтягнути план з акаунта; за потреби — діалог міграції ────
  useEffect(() => {
    if (!userId) {
      setGroups([]);
      setMembers([]);
      setMemberPlans({});
      setSyncStatus('off');
      setPendingMigration(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        setSyncStatus('syncing');
        const server = await api.fetchMyPlan(userId);
        if (cancelled) return;
        const local = ref.current.myPlan;
        if (!planIsEmpty(local) && (!server || !plansEqual(local, server))) {
          setServerPlanSnapshot(server);
          setPendingMigration(true); // питаємо користувача (рішення Q6)
        } else if (server && planIsEmpty(local)) {
          setMyPlan(server);
          persistLocal(server);
        }
        await refreshGroupsInner();
        setSyncStatus('ok');
        setSyncError(null);
      } catch (e: any) {
        if (!cancelled) {
          setSyncStatus('error');
          setSyncError(e?.message ?? 'не вдалося завантажити акаунт');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const resolveMigration = useCallback(
    async (useLocal: boolean) => {
      setPendingMigration(false);
      if (useLocal) {
        await pushMyPlan();
      } else {
        const server = serverPlanSnapshot ?? { ratings: {}, notes: {} };
        setMyPlan(server);
        persistLocal(server);
      }
      setServerPlanSnapshot(null);
    },
    [pushMyPlan, serverPlanSnapshot],
  );

  // ── Групи ──────────────────────────────────────────────────────────────
  const refreshGroupsInner = async () => {
    const gs = await api.fetchMyGroups();
    setGroups(gs);
    const current = ref.current.activeGroupId;
    if (current && !gs.some((g) => g.id === current)) {
      setActiveGroupIdState(gs[0]?.id ?? null);
      write(K.activeGroup, gs[0]?.id ?? null);
    } else if (!current && gs.length > 0) {
      setActiveGroupIdState(gs[0].id);
      write(K.activeGroup, gs[0].id);
    }
  };

  const refreshGroups = useCallback(async () => {
    await refreshGroupsInner();
  }, []);

  const setActiveGroupId = useCallback((id: string | null) => {
    setActiveGroupIdState(id);
    write(K.activeGroup, id);
    setMembers([]);
    setMemberPlans({});
  }, []);

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === activeGroupId) ?? null,
    [groups, activeGroupId],
  );

  // Видимість оцінок — на кожну групу окремо, типово «тільки свої».
  useEffect(() => {
    setVisibilityState(activeGroupId ? read<Visibility>(K.visibility(activeGroupId), 'mine') : 'mine');
  }, [activeGroupId]);

  const setVisibility = useCallback(
    (v: Visibility) => {
      setVisibilityState(v);
      if (ref.current.activeGroupId) write(K.visibility(ref.current.activeGroupId), v);
    },
    [],
  );

  const setThreshold = useCallback((t: Threshold) => {
    setThresholdState(t);
    write(K.threshold, t);
  }, []);

  // ── Поллінг складу групи і планів учасників ───────────────────────────
  const pullGroup = useCallback(async () => {
    const { userId, activeGroupId } = ref.current;
    if (!userId || !activeGroupId) return;
    try {
      const rows = await api.fetchMembers(activeGroupId);
      const g = await api.fetchMyGroups();
      setGroups(g);
      const owner = g.find((x) => x.id === activeGroupId)?.ownerId;
      setMembers(
        rows.map((r) => ({
          id: r.userId,
          name: r.name,
          isOwner: r.userId === owner,
          isMe: r.userId === userId,
        })),
      );
      const otherIds = rows.map((r) => r.userId).filter((id) => id !== userId);
      setMemberPlans(await api.fetchPlans(otherIds));
      setSyncStatus('ok');
      setSyncError(null);
    } catch (e: any) {
      setSyncStatus('error');
      setSyncError(e?.message ?? 'група недоступна');
    }
  }, []);

  useEffect(() => {
    if (!userId || !activeGroupId) return;
    pullGroup();
    const t = window.setInterval(pullGroup, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') pullGroup();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [userId, activeGroupId, pullGroup]);

  const createNewGroup = useCallback(
    async (name: string) => {
      const { id } = await api.createGroup(name);
      await refreshGroupsInner();
      setActiveGroupId(id);
    },
    [setActiveGroupId],
  );

  const renameActiveGroup = useCallback(async (name: string) => {
    if (!ref.current.activeGroupId) return;
    await api.renameGroup(ref.current.activeGroupId, name);
    await refreshGroupsInner();
  }, []);

  const regenerateActiveInvite = useCallback(async () => {
    if (!ref.current.activeGroupId) return;
    await api.regenerateInvite(ref.current.activeGroupId);
    await refreshGroupsInner();
  }, []);

  const deleteActiveGroup = useCallback(async () => {
    if (!ref.current.activeGroupId) return;
    await api.deleteGroup(ref.current.activeGroupId);
    setActiveGroupId(null);
    await refreshGroupsInner();
  }, [setActiveGroupId]);

  const leaveActiveGroup = useCallback(async () => {
    const { activeGroupId, userId } = ref.current;
    if (!activeGroupId || !userId) return;
    await api.removeMember(activeGroupId, userId);
    setActiveGroupId(null);
    await refreshGroupsInner();
  }, [setActiveGroupId]);

  const kickMember = useCallback(
    async (memberId: string) => {
      if (!ref.current.activeGroupId) return;
      await api.removeMember(ref.current.activeGroupId, memberId);
      await pullGroup();
    },
    [pullGroup],
  );

  // ── Приєднання за інвайт-лінком ───────────────────────────────────────
  const performJoin = useCallback(async (): Promise<string | null> => {
    if (!joinCode) return null;
    try {
      const { id } = await api.joinGroup(joinCode);
      setJoinCode(null);
      history.replaceState(null, '', location.pathname + location.search);
      await refreshGroupsInner();
      setActiveGroupId(id);
      return null;
    } catch (e: any) {
      const msg: string = e?.message ?? '';
      if (msg.includes('full')) return 'Група вже повна (максимум 5 осіб).';
      if (msg.includes('not found')) return 'Запрошення недійсне або вже скасоване.';
      return msg || 'Не вдалося приєднатися.';
    }
  }, [joinCode, setActiveGroupId]);

  const dismissJoin = useCallback(() => {
    setJoinCode(null);
    history.replaceState(null, '', location.pathname + location.search);
  }, []);

  // ── Експорт / імпорт ──────────────────────────────────────────────────
  const exportState = useCallback(
    () =>
      JSON.stringify(
        {
          schemaVersion: SCHEMA_VERSION,
          exportedAt: new Date().toISOString(),
          ratings: myPlan.ratings,
          notes: myPlan.notes,
        },
        null,
        2,
      ),
    [myPlan],
  );

  const importState = useCallback(
    (json: string): string | null => {
      let data: any;
      try {
        data = JSON.parse(json);
      } catch {
        return 'Файл не є валідним JSON.';
      }
      // v2 (мій план) або v1 (два профілі — беремо yura)
      const ratings: Ratings | undefined = data.ratings?.yura ?? data.ratings;
      const notes: Notes = data.notes?.yura ?? data.notes ?? {};
      if (!ratings || typeof ratings !== 'object')
        return 'У файлі немає оцінок — це не експорт планувальника.';
      const plan = { ratings, notes };
      setMyPlan(plan);
      persistLocal(plan);
      schedulePush();
      return null;
    },
    [schedulePush],
  );

  const value = useMemo<StoreState>(
    () => ({
      myPlan,
      rate,
      setNote,
      resetMyPlan,
      exportState,
      importState,
      groups,
      activeGroup,
      setActiveGroupId,
      members,
      memberPlans,
      refreshGroups,
      createNewGroup,
      renameActiveGroup,
      regenerateActiveInvite,
      deleteActiveGroup,
      leaveActiveGroup,
      kickMember,
      visibility,
      setVisibility,
      threshold,
      setThreshold,
      syncStatus,
      syncError,
      pendingMigration,
      resolveMigration,
      joinCode,
      performJoin,
      dismissJoin,
    }),
    [
      myPlan, rate, setNote, resetMyPlan, exportState, importState,
      groups, activeGroup, setActiveGroupId, members, memberPlans,
      refreshGroups, createNewGroup, renameActiveGroup, regenerateActiveInvite,
      deleteActiveGroup, leaveActiveGroup, kickMember,
      visibility, setVisibility, threshold, setThreshold,
      syncStatus, syncError, pendingMigration, resolveMigration,
      joinCode, performJoin, dismissJoin,
    ],
  );

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore(): StoreState {
  const ctx = useContext(StoreCtx);
  if (!ctx) throw new Error('useStore поза StoreProvider');
  return ctx;
}
