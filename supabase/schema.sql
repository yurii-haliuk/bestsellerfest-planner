-- BestsellerFest planner — схема v2: акаунти (Supabase Auth) + групи 2–5 з інвайтами.
-- Ідемпотентна; запускати в Supabase SQL Editor. Прибирає стару модель кімнат (v1).

create extension if not exists pgcrypto;

-- ── Прибрати v1 (кімнати за секретом) ─────────────────────────────────
drop function if exists public.create_room(text);
drop function if exists public.get_room(uuid, text);
drop function if exists public.save_profile(uuid, text, text, jsonb, jsonb);
drop function if exists public.set_revealed(uuid, text, boolean);
drop function if exists public._room_authorized(uuid, text);
drop table if exists public.room_profiles;
drop table if exists public.rooms;

-- ── Таблиці ────────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.user_plans (
  user_id uuid primary key references auth.users(id) on delete cascade,
  ratings jsonb not null default '{}'::jsonb,
  notes jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Група',
  owner_id uuid not null references auth.users(id) on delete cascade,
  invite_code text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

alter table public.profiles enable row level security;
alter table public.user_plans enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;

-- ── Хелпери (security definer, щоб уникнути рекурсії RLS) ─────────────
create or replace function public.is_group_member(p_group uuid)
returns boolean language sql security definer set search_path = public as $$
  select exists (
    select 1 from group_members
    where group_id = p_group and user_id = auth.uid()
  );
$$;

create or replace function public.shares_group_with(p_user uuid)
returns boolean language sql security definer set search_path = public as $$
  select exists (
    select 1 from group_members a
    join group_members b using (group_id)
    where a.user_id = auth.uid() and b.user_id = p_user
  );
$$;

-- ── Політики ───────────────────────────────────────────────────────────
-- profiles: своє ім'я + імена співучасників спільних груп. Ширший доступ дозволив би
-- будь-якому зареєстрованому перелічити всіх користувачів сервісу.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = auth.uid() or shares_group_with(id));
drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles
  for insert to authenticated with check (id = auth.uid());
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = auth.uid());

-- user_plans: свій план + плани співучасників спільних груп.
drop policy if exists plans_select on public.user_plans;
create policy plans_select on public.user_plans
  for select to authenticated
  using (user_id = auth.uid() or shares_group_with(user_id));
drop policy if exists plans_insert_own on public.user_plans;
create policy plans_insert_own on public.user_plans
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists plans_update_own on public.user_plans;
create policy plans_update_own on public.user_plans
  for update to authenticated using (user_id = auth.uid());

-- groups: бачать учасники; керує власник.
drop policy if exists groups_select on public.groups;
create policy groups_select on public.groups
  for select to authenticated
  using (owner_id = auth.uid() or is_group_member(id));
drop policy if exists groups_update_owner on public.groups;
create policy groups_update_owner on public.groups
  for update to authenticated using (owner_id = auth.uid());
drop policy if exists groups_delete_owner on public.groups;
create policy groups_delete_owner on public.groups
  for delete to authenticated using (owner_id = auth.uid());
-- insert лише через create_group()

-- group_members: склад бачать учасники; вийти може сам, видалити — власник.
drop policy if exists members_select on public.group_members;
create policy members_select on public.group_members
  for select to authenticated using (is_group_member(group_id));
drop policy if exists members_delete on public.group_members;
create policy members_delete on public.group_members
  for delete to authenticated
  using (
    user_id = auth.uid()
    or exists (select 1 from groups g where g.id = group_id and g.owner_id = auth.uid())
  );
-- insert лише через create_group()/join_group()

-- ── RPC ────────────────────────────────────────────────────────────────
create or replace function public.create_group(p_name text)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare
  v_id uuid;
  v_code text;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  v_code := encode(gen_random_bytes(9), 'hex');
  insert into groups (name, owner_id, invite_code)
  values (coalesce(nullif(trim(p_name), ''), 'Група'), auth.uid(), v_code)
  returning id into v_id;
  insert into group_members (group_id, user_id) values (v_id, auth.uid());
  return json_build_object('id', v_id, 'invite_code', v_code);
end;
$$;

create or replace function public.join_group(p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_group groups;
  v_count int;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  select * into v_group from groups where invite_code = p_code;
  if not found then
    raise exception 'invite not found' using errcode = 'P0002';
  end if;
  select count(*) into v_count from group_members where group_id = v_group.id;
  if v_count >= 5 and not exists (
    select 1 from group_members where group_id = v_group.id and user_id = auth.uid()
  ) then
    raise exception 'group is full (max 5)' using errcode = 'P0003';
  end if;
  insert into group_members (group_id, user_id)
  values (v_group.id, auth.uid())
  on conflict do nothing;
  return json_build_object('id', v_group.id, 'name', v_group.name);
end;
$$;

create or replace function public.regenerate_invite(p_group uuid)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare v_code text;
begin
  v_code := encode(gen_random_bytes(9), 'hex');
  update groups set invite_code = v_code
  where id = p_group and owner_id = auth.uid();
  if not found then
    raise exception 'not owner' using errcode = '28000';
  end if;
  return v_code;
end;
$$;

-- Профіль створюється автоматично при реєстрації.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── Права ──────────────────────────────────────────────────────────────
grant execute on function public.create_group(text) to authenticated;
grant execute on function public.join_group(text) to authenticated;
grant execute on function public.regenerate_invite(uuid) to authenticated;
revoke execute on function public.create_group(text) from anon;
revoke execute on function public.join_group(text) from anon;
revoke execute on function public.regenerate_invite(uuid) from anon;
revoke execute on function public.is_group_member(uuid) from anon;
revoke execute on function public.shares_group_with(uuid) from anon;
revoke execute on function public.handle_new_user() from anon, authenticated, public;
