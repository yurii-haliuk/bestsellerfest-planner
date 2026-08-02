import type { GroupInfo, PlanData } from '../types';
import { supabase } from './supabase';

function fail(error: { message: string } | null): asserts error is null {
  if (error) throw new Error(error.message);
}

// ── Мій план ────────────────────────────────────────────────────────────
export async function fetchMyPlan(userId: string): Promise<PlanData | null> {
  const { data, error } = await supabase
    .from('user_plans')
    .select('ratings, notes')
    .eq('user_id', userId)
    .maybeSingle();
  fail(error);
  return data ? { ratings: data.ratings ?? {}, notes: data.notes ?? {} } : null;
}

export async function upsertMyPlan(userId: string, plan: PlanData): Promise<void> {
  const { error } = await supabase.from('user_plans').upsert({
    user_id: userId,
    ratings: plan.ratings,
    notes: plan.notes,
    updated_at: new Date().toISOString(),
  });
  fail(error);
}

// ── Профіль ─────────────────────────────────────────────────────────────
export async function upsertProfile(userId: string, displayName: string): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .upsert({ id: userId, display_name: displayName, updated_at: new Date().toISOString() });
  fail(error);
}

// ── Групи ───────────────────────────────────────────────────────────────
export async function fetchMyGroups(): Promise<GroupInfo[]> {
  const { data, error } = await supabase
    .from('groups')
    .select('id, name, owner_id, invite_code')
    .order('created_at');
  fail(error);
  return (data ?? []).map((g) => ({
    id: g.id,
    name: g.name,
    ownerId: g.owner_id,
    inviteCode: g.invite_code,
  }));
}

export async function createGroup(name: string): Promise<{ id: string }> {
  const { data, error } = await supabase.rpc('create_group', { p_name: name });
  fail(error);
  return { id: (data as any).id };
}

export async function joinGroup(code: string): Promise<{ id: string; name: string }> {
  const { data, error } = await supabase.rpc('join_group', { p_code: code });
  fail(error);
  return data as { id: string; name: string };
}

export async function renameGroup(groupId: string, name: string): Promise<void> {
  const { error } = await supabase.from('groups').update({ name }).eq('id', groupId);
  fail(error);
}

export async function regenerateInvite(groupId: string): Promise<string> {
  const { data, error } = await supabase.rpc('regenerate_invite', { p_group: groupId });
  fail(error);
  return data as string;
}

export async function deleteGroup(groupId: string): Promise<void> {
  const { error } = await supabase.from('groups').delete().eq('id', groupId);
  fail(error);
}

export async function removeMember(groupId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('group_members')
    .delete()
    .eq('group_id', groupId)
    .eq('user_id', userId);
  fail(error);
}

export interface MemberRow {
  userId: string;
  name: string;
}

export async function fetchMembers(groupId: string): Promise<MemberRow[]> {
  const { data, error } = await supabase
    .from('group_members')
    .select('user_id')
    .eq('group_id', groupId)
    .order('joined_at');
  fail(error);
  const ids = (data ?? []).map((r) => r.user_id as string);
  if (ids.length === 0) return [];
  const { data: profs, error: e2 } = await supabase
    .from('profiles')
    .select('id, display_name')
    .in('id', ids);
  fail(e2);
  const names = new Map((profs ?? []).map((p) => [p.id as string, p.display_name as string]));
  return ids.map((id) => ({ userId: id, name: names.get(id) || 'Без імені' }));
}

export async function fetchPlans(userIds: string[]): Promise<Record<string, PlanData>> {
  if (userIds.length === 0) return {};
  const { data, error } = await supabase
    .from('user_plans')
    .select('user_id, ratings, notes')
    .in('user_id', userIds);
  fail(error);
  const out: Record<string, PlanData> = {};
  for (const row of data ?? [])
    out[row.user_id as string] = { ratings: row.ratings ?? {}, notes: row.notes ?? {} };
  return out;
}
