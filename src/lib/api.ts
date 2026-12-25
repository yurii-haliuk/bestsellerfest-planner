import type { GroupDetail, GroupRef, Ratings } from '../types';
import { isRating } from '../types';
import type { PlanItem } from './plan';
import { getClient } from './supabase';

/** Помилка бекенду зі стабільним кодом — щоб інтерфейс міг пояснити її людині. */
export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

const KNOWN = [
  'not_authenticated', 'invite_not_found', 'group_full', 'not_owner', 'not_member',
  'owner_cannot_leave', 'too_many_items', 'too_many_groups', 'bad_request',
];

function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  const msg = (e as { message?: string })?.message ?? String(e);
  if (/failed to fetch|networkerror|load failed|fetch failed|backend_off/i.test(msg))
    return new ApiError('network', msg);
  const code = KNOWN.find((k) => msg.includes(k));
  return new ApiError(code ?? 'unknown', msg);
}

const TEXT: Record<string, string> = {
  network: 'Немає зв’язку із сервером. Зміни збережено на цьому пристрої — відправимо, щойно з’явиться мережа.',
  not_authenticated: 'Сесія закінчилась — увійдіть ще раз.',
  invite_not_found: 'Запрошення недійсне або власник уже згенерував нове.',
  group_full: 'Група вже повна (максимум 5 осіб).',
  not_owner: 'Це може зробити лише власник групи.',
  not_member: 'Ви більше не в цій групі.',
  owner_cannot_leave: 'Власник не може вийти: спершу передайте групу іншому учаснику або видаліть її.',
  too_many_items: 'Забагато даних у плані.',
  too_many_groups: 'Забагато груп на один акаунт (максимум 30).',
  bad_request: 'Некоректний запит.',
};

export function explain(e: unknown): string {
  const err = toApiError(e);
  return TEXT[err.code] ?? err.message;
}
export const isNetworkError = (e: unknown) => toApiError(e).code === 'network';

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  try {
    const sb = await getClient();
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw error;
    return data as T;
  } catch (e) {
    throw toApiError(e);
  }
}

// ── План ────────────────────────────────────────────────────────────────
interface WireItem {
  id: string;
  rating: unknown;
  note: unknown;
  rating_at: unknown;
  note_at: unknown;
}

export async function fetchPlan(festivalId: string): Promise<Record<string, PlanItem>> {
  const rows = await rpc<WireItem[]>('get_my_plan', { p_festival: festivalId });
  const out: Record<string, PlanItem> = {};
  for (const r of rows ?? [])
    out[r.id] = {
      rating: isRating(r.rating) ? r.rating : null,
      note: typeof r.note === 'string' ? r.note : '',
      ratingAt: Number(r.rating_at) || 0,
      noteAt: Number(r.note_at) || 0,
    };
  return out;
}

export async function pushPlan(festivalId: string, items: Record<string, PlanItem>): Promise<void> {
  const entries = Object.entries(items);
  // Сервер приймає до 500 подій за запит.
  for (let i = 0; i < entries.length; i += 400)
    await rpc('save_plan_items', {
      p_festival: festivalId,
      p_items: entries.slice(i, i + 400).map(([id, it]) => ({
        id,
        rating: it.rating,
        note: it.note,
        rating_at: it.ratingAt,
        note_at: it.noteAt,
      })),
    });
}

// ── Профіль ─────────────────────────────────────────────────────────────
export async function upsertProfile(userId: string, displayName: string): Promise<void> {
  try {
    const sb = await getClient();
    const { error } = await sb
      .from('profiles')
      .upsert({ id: userId, display_name: displayName.slice(0, 40), updated_at: new Date().toISOString() });
    if (error) throw error;
  } catch (e) {
    throw toApiError(e);
  }
}

export async function fetchDisplayName(userId: string): Promise<string | null> {
  const sb = await getClient();
  const { data } = await sb.from('profiles').select('display_name').eq('id', userId).maybeSingle();
  return (data?.display_name as string | undefined) || null;
}

export const deleteAccount = () => rpc<void>('delete_my_account');

// ── Групи ───────────────────────────────────────────────────────────────
interface WireGroup {
  id: string;
  festival_id: string;
  name: string;
  owner_id: string;
}
const toRef = (g: WireGroup): GroupRef => ({
  id: g.id,
  festivalId: g.festival_id,
  name: g.name,
  ownerId: g.owner_id,
});

export async function fetchGroups(): Promise<GroupRef[]> {
  return ((await rpc<WireGroup[]>('my_groups')) ?? []).map(toRef);
}

export async function fetchGroup(groupId: string, myId: string): Promise<GroupDetail> {
  const g = await rpc<
    WireGroup & {
      invite_code: string;
      members: { id: string; name: string; shares: boolean; rated: number; ratings: Record<string, unknown> | null }[];
    }
  >('group_overview', { p_group: groupId });
  return {
    ...toRef(g),
    inviteCode: g.invite_code,
    members: (g.members ?? []).map((m) => {
      let ratings: Ratings | null = null;
      if (m.ratings) {
        ratings = {};
        for (const [id, r] of Object.entries(m.ratings)) if (isRating(r)) ratings[id] = r;
      }
      return {
        id: m.id,
        name: m.name,
        isOwner: m.id === g.owner_id,
        isMe: m.id === myId,
        shares: !!m.shares,
        rated: Number(m.rated) || 0,
        ratings,
      };
    }),
  };
}

export const createGroup = (festivalId: string, name: string) =>
  rpc<{ id: string }>('create_group', { p_festival: festivalId, p_name: name });
export const joinGroup = async (code: string) => {
  const g = await rpc<{ id: string; festival_id: string; name: string }>('join_group', { p_code: code });
  return { id: g.id, festivalId: g.festival_id, name: g.name };
};
export const setSharing = (groupId: string, share: boolean) =>
  rpc<void>('set_sharing', { p_group: groupId, p_share: share });
export const renameGroup = (groupId: string, name: string) =>
  rpc<void>('rename_group', { p_group: groupId, p_name: name });
export const regenerateInvite = (groupId: string) =>
  rpc<string>('regenerate_invite', { p_group: groupId });
export const removeMember = (groupId: string, userId: string) =>
  rpc<void>('remove_member', { p_group: groupId, p_user: userId });
export const transferOwnership = (groupId: string, userId: string) =>
  rpc<void>('transfer_ownership', { p_group: groupId, p_user: userId });
export const deleteGroup = (groupId: string) => rpc<void>('delete_group', { p_group: groupId });
