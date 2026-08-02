-- BestsellerFest planner: спільні кімнати-плани.
-- Доступ лише через SECURITY DEFINER-функції; секрет кімнати зберігається як sha256-хеш.
-- Запускати в Supabase SQL Editor (ідемпотентно).

create extension if not exists pgcrypto;

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  secret_hash bytea not null,
  revealed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.room_profiles (
  room_id uuid not null references public.rooms(id) on delete cascade,
  profile text not null check (profile in ('yura', 'dima')),
  ratings jsonb not null default '{}'::jsonb,
  notes jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (room_id, profile)
);

-- RLS без політик = прямого доступу через REST немає взагалі.
alter table public.rooms enable row level security;
alter table public.room_profiles enable row level security;

create or replace function public._room_authorized(p_id uuid, p_secret text)
returns boolean language sql security definer set search_path = public, extensions as $$
  select exists (
    select 1 from rooms
    where id = p_id and secret_hash = digest(p_secret, 'sha256')
  );
$$;

create or replace function public.create_room(p_secret text)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid;
begin
  if length(p_secret) < 16 then
    raise exception 'secret too short';
  end if;
  insert into rooms (secret_hash) values (digest(p_secret, 'sha256'))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.get_room(p_id uuid, p_secret text)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare v_room rooms;
begin
  select * into v_room from rooms
  where id = p_id and secret_hash = digest(p_secret, 'sha256');
  if not found then
    raise exception 'room not found or wrong secret' using errcode = '28000';
  end if;
  return json_build_object(
    'revealed', v_room.revealed,
    'updated_at', v_room.updated_at,
    'profiles', coalesce(
      (select json_object_agg(profile, json_build_object(
          'ratings', ratings, 'notes', notes, 'updated_at', updated_at))
       from room_profiles where room_id = p_id),
      '{}'::json)
  );
end;
$$;

create or replace function public.save_profile(
  p_id uuid, p_secret text, p_profile text, p_ratings jsonb, p_notes jsonb)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not _room_authorized(p_id, p_secret) then
    raise exception 'room not found or wrong secret' using errcode = '28000';
  end if;
  insert into room_profiles (room_id, profile, ratings, notes, updated_at)
  values (p_id, p_profile, coalesce(p_ratings, '{}'), coalesce(p_notes, '{}'), now())
  on conflict (room_id, profile) do update
    set ratings = excluded.ratings, notes = excluded.notes, updated_at = now();
  update rooms set updated_at = now() where id = p_id;
end;
$$;

create or replace function public.set_revealed(p_id uuid, p_secret text, p_revealed boolean)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not _room_authorized(p_id, p_secret) then
    raise exception 'room not found or wrong secret' using errcode = '28000';
  end if;
  update rooms set revealed = p_revealed, updated_at = now() where id = p_id;
end;
$$;

-- Функції доступні анонімному ключу; таблиці — ні.
grant execute on function public.create_room(text) to anon;
grant execute on function public.get_room(uuid, text) to anon;
grant execute on function public.save_profile(uuid, text, text, jsonb, jsonb) to anon;
grant execute on function public.set_revealed(uuid, text, boolean) to anon;
revoke execute on function public._room_authorized(uuid, text) from anon, public;
