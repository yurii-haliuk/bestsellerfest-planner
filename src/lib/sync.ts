import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../config';
import type { Notes, ProfileId, Ratings } from '../types';

export interface RoomRef {
  id: string;
  secret: string;
}

export interface RoomProfileData {
  ratings: Ratings;
  notes: Notes;
  updated_at: string;
}

export interface RoomData {
  revealed: boolean;
  updated_at: string;
  profiles: Partial<Record<ProfileId, RoomProfileData>>;
}

/** Чи налаштований бекенд (URL і ключ вшиваються при збірці). */
export function syncConfigured(): boolean {
  return SUPABASE_URL.length > 0 && SUPABASE_ANON_KEY.length > 0;
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    },
    body: JSON.stringify(args),
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      if (body?.message) msg = body.message;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export function generateSecret(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function createRoom(): Promise<RoomRef> {
  const secret = generateSecret();
  const id = await rpc<string>('create_room', { p_secret: secret });
  return { id, secret };
}

export function getRoom(ref: RoomRef): Promise<RoomData> {
  return rpc<RoomData>('get_room', { p_id: ref.id, p_secret: ref.secret });
}

export function saveProfile(
  ref: RoomRef,
  profile: ProfileId,
  ratings: Ratings,
  notes: Notes,
): Promise<void> {
  return rpc<void>('save_profile', {
    p_id: ref.id,
    p_secret: ref.secret,
    p_profile: profile,
    p_ratings: ratings,
    p_notes: notes,
  });
}

export function setRevealedRemote(ref: RoomRef, revealed: boolean): Promise<void> {
  return rpc<void>('set_revealed', {
    p_id: ref.id,
    p_secret: ref.secret,
    p_revealed: revealed,
  });
}

/** Лінк кімнати — і запрошення, і спосіб відновити доступ з іншого пристрою. */
export function roomLink(ref: RoomRef): string {
  const base = `${location.origin}${location.pathname}`;
  return `${base}#room=${ref.id}:${ref.secret}`;
}

export function parseRoomHash(hash: string): RoomRef | null {
  const m = hash.match(/#room=([0-9a-f-]{36}):([0-9a-f]{16,})/i);
  return m ? { id: m[1], secret: m[2] } : null;
}
