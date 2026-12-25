-- Fest planner — схема v3 (універсальна: будь-яка кількість фестивалів).
-- Ідемпотентна; запускати в Supabase SQL Editor на чистому проєкті.
--
-- Принципи:
--   * Жодного прямого доступу до таблиць планів і груп: RLS увімкнено без політик,
--     усе йде через SECURITY DEFINER-функції, які перевіряють auth.uid().
--   * План — рядок на подію з окремими мітками часу для оцінки й нотатки;
--     сервер зливає зміни за правилом «новіше перемагає» по кожному полю,
--     тож застарілий пристрій не може затерти свіжі дані.
--   * Оцінки бачать співучасники групи лише після явної згоди власника оцінок
--     (group_members.shares_ratings). Нотатки не віддаються нікому, крім автора.
--   * Усі розміри обмежені: один користувач не може заповнити базу.

create extension if not exists pgcrypto;

-- ── Оновлення з v2 (плани одним JSON-блобом, прямий доступ до таблиць) ──
-- Стара модель несумісна з v3. Блок спрацьовує лише там, де v2 ще стоїть,
-- і лише на порожній базі: якщо є хоч один користувач, він зупиняється,
-- щоб нічого не знести мовчки.
do $$
begin
  if to_regclass('public.user_plans') is not null then
    if exists (select 1 from auth.users) then
      raise exception 'v2 data present: migrate user_plans to plan_items manually before upgrading';
    end if;
    drop table if exists public.user_plans, public.group_members, public.groups, public.profiles cascade;
    drop function if exists public.create_group(text);
    drop function if exists public.join_group(text);
    drop function if exists public.regenerate_invite(uuid);
    drop function if exists public.is_group_member(uuid);
    drop function if exists public.shares_group_with(uuid);
  end if;
end;
$$;

-- ── Таблиці ────────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 40),
  updated_at timestamptz not null default now()
);

create table if not exists public.plan_items (
  user_id uuid not null references auth.users(id) on delete cascade,
  festival_id text not null check (festival_id ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  item_id text not null check (char_length(item_id) between 1 and 80),
  rating text check (rating in ('must', 'yes', 'maybe', 'no')),
  note text not null default '' check (char_length(note) <= 2000),
  rating_at timestamptz not null default 'epoch',
  note_at timestamptz not null default 'epoch',
  primary key (user_id, festival_id, item_id)
);

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  festival_id text not null check (festival_id ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  name text not null check (char_length(name) between 1 and 40),
  owner_id uuid not null references auth.users(id) on delete cascade,
  invite_code text not null unique,
  created_at timestamptz not null default now()
);
create index if not exists groups_owner_idx on public.groups(owner_id);

create table if not exists public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  shares_ratings boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists group_members_user_idx on public.group_members(user_id);

alter table public.profiles enable row level security;
alter table public.plan_items enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;

-- profiles: лише свій рядок напряму; імена співучасників віддає group_overview().
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid());
drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles
  for insert to authenticated with check (id = auth.uid());
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
-- plan_items, groups, group_members: політик немає навмисно — тільки RPC.

-- ── Хелпери ────────────────────────────────────────────────────────────
create or replace function public._uid() returns uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  return auth.uid();
end;
$$;

create or replace function public._ms(t timestamptz) returns bigint
language sql immutable as $$ select round(extract(epoch from t) * 1000)::bigint $$;

-- ── План ───────────────────────────────────────────────────────────────
-- p_items: [{id, rating|null, note, rating_at(ms), note_at(ms)}]
create or replace function public.save_plan_items(p_festival text, p_items jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := _uid();
  v_n integer;
  v_existing integer;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'bad_request' using errcode = '22023';
  end if;
  v_n := jsonb_array_length(p_items);
  if v_n = 0 then return 0; end if;
  if v_n > 500 then
    raise exception 'too_many_items' using errcode = '54000';
  end if;
  select count(*) into v_existing from plan_items where user_id = v_uid;
  if v_existing + v_n > 20000 then
    raise exception 'too_many_items' using errcode = '54000';
  end if;

  insert into plan_items as t (user_id, festival_id, item_id, rating, note, rating_at, note_at)
  select
    v_uid, p_festival, x.id, x.rating, coalesce(x.note, ''),
    least(to_timestamp(coalesce(x.rating_at, 0) / 1000.0), now() + interval '5 minutes'),
    least(to_timestamp(coalesce(x.note_at, 0) / 1000.0), now() + interval '5 minutes')
  from jsonb_to_recordset(p_items)
    as x(id text, rating text, note text, rating_at double precision, note_at double precision)
  on conflict (user_id, festival_id, item_id) do update set
    rating    = case when excluded.rating_at > t.rating_at then excluded.rating else t.rating end,
    rating_at = greatest(t.rating_at, excluded.rating_at),
    note      = case when excluded.note_at > t.note_at then excluded.note else t.note end,
    note_at   = greatest(t.note_at, excluded.note_at);
  return v_n;
end;
$$;

create or replace function public.get_my_plan(p_festival text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', item_id, 'rating', rating, 'note', note,
    'rating_at', _ms(rating_at), 'note_at', _ms(note_at))), '[]'::jsonb)
  from plan_items
  where user_id = _uid() and festival_id = p_festival;
$$;

-- ── Групи ──────────────────────────────────────────────────────────────
create or replace function public.create_group(p_festival text, p_name text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid uuid := _uid();
  v_id uuid;
begin
  if (select count(*) from group_members where user_id = v_uid) >= 30 then
    raise exception 'too_many_groups' using errcode = '54000';
  end if;
  insert into groups (festival_id, name, owner_id, invite_code)
  values (p_festival, coalesce(nullif(btrim(p_name), ''), 'Група'), v_uid,
          encode(gen_random_bytes(9), 'hex'))
  returning id into v_id;
  insert into group_members (group_id, user_id) values (v_id, v_uid);
  return jsonb_build_object('id', v_id);
end;
$$;

create or replace function public.join_group(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := _uid();
  v_group groups;
begin
  -- Блокуємо рядок групи: два одночасні вступи не проскочать повз ліміт 5.
  select * into v_group from groups where invite_code = p_code for update;
  if not found then
    raise exception 'invite_not_found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from group_members where group_id = v_group.id and user_id = v_uid) then
    if (select count(*) from group_members where group_id = v_group.id) >= 5 then
      raise exception 'group_full' using errcode = 'P0003';
    end if;
    if (select count(*) from group_members where user_id = v_uid) >= 30 then
      raise exception 'too_many_groups' using errcode = '54000';
    end if;
    insert into group_members (group_id, user_id) values (v_group.id, v_uid);
  end if;
  return jsonb_build_object('id', v_group.id, 'festival_id', v_group.festival_id, 'name', v_group.name);
end;
$$;

create or replace function public.my_groups()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', g.id, 'festival_id', g.festival_id, 'name', g.name, 'owner_id', g.owner_id
  ) order by g.created_at), '[]'::jsonb)
  from groups g
  join group_members m on m.group_id = g.id
  where m.user_id = _uid();
$$;

-- Склад групи з прогресом кожного; оцінки — лише тих, хто дозволив, і власні.
create or replace function public.group_overview(p_group uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := _uid();
  v_group groups;
begin
  select g.* into v_group from groups g
  join group_members m on m.group_id = g.id and m.user_id = v_uid
  where g.id = p_group;
  if not found then
    raise exception 'not_member' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'id', v_group.id,
    'festival_id', v_group.festival_id,
    'name', v_group.name,
    'owner_id', v_group.owner_id,
    'invite_code', v_group.invite_code,
    'members', (
      select jsonb_agg(jsonb_build_object(
        'id', m.user_id,
        'name', coalesce(nullif(p.display_name, ''), 'Без імені'),
        'shares', m.shares_ratings,
        'rated', (select count(*) from plan_items i
                  where i.user_id = m.user_id and i.festival_id = v_group.festival_id
                    and i.rating is not null),
        'ratings', case when m.shares_ratings or m.user_id = v_uid then (
            select coalesce(jsonb_object_agg(i.item_id, i.rating), '{}'::jsonb)
            from plan_items i
            where i.user_id = m.user_id and i.festival_id = v_group.festival_id
              and i.rating is not null)
          else null end
      ) order by m.joined_at)
      from group_members m
      left join profiles p on p.id = m.user_id
      where m.group_id = v_group.id
    )
  );
end;
$$;

create or replace function public.set_sharing(p_group uuid, p_share boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  update group_members set shares_ratings = coalesce(p_share, false)
  where group_id = p_group and user_id = _uid();
  if not found then
    raise exception 'not_member' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.rename_group(p_group uuid, p_name text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update groups set name = btrim(p_name) where id = p_group and owner_id = _uid();
  if not found then
    raise exception 'not_owner' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.regenerate_invite(p_group uuid)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare v_code text := encode(gen_random_bytes(9), 'hex');
begin
  update groups set invite_code = v_code where id = p_group and owner_id = _uid();
  if not found then
    raise exception 'not_owner' using errcode = '42501';
  end if;
  return v_code;
end;
$$;

-- Вийти самому або (власнику) виключити іншого. Власник не може вийти,
-- доки не передасть групу або не видалить її.
create or replace function public.remove_member(p_group uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := _uid();
  v_owner uuid;
begin
  select owner_id into v_owner from groups where id = p_group for update;
  if not found then
    raise exception 'not_member' using errcode = '42501';
  end if;
  if p_user = v_uid then
    if v_owner = v_uid then
      raise exception 'owner_cannot_leave' using errcode = '42501';
    end if;
  elsif v_owner <> v_uid then
    raise exception 'not_owner' using errcode = '42501';
  end if;
  delete from group_members where group_id = p_group and user_id = p_user;
end;
$$;

create or replace function public.transfer_ownership(p_group uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from group_members where group_id = p_group and user_id = p_user) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  update groups set owner_id = p_user where id = p_group and owner_id = _uid();
  if not found then
    raise exception 'not_owner' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.delete_group(p_group uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from groups where id = p_group and owner_id = _uid();
  if not found then
    raise exception 'not_owner' using errcode = '42501';
  end if;
end;
$$;

-- ── Акаунт ─────────────────────────────────────────────────────────────
-- Видалення акаунта: групи з іншими учасниками передаються найдавнішому з них,
-- решта даних зникає каскадом.
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := _uid();
begin
  update groups g set owner_id = (
    select m.user_id from group_members m
    where m.group_id = g.id and m.user_id <> v_uid
    order by m.joined_at limit 1)
  where g.owner_id = v_uid
    and exists (select 1 from group_members m where m.group_id = g.id and m.user_id <> v_uid);
  delete from auth.users where id = v_uid;
end;
$$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(new.raw_user_meta_data->>'display_name', ''), 40))
  on conflict (id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Пінг для keep-alive (безкоштовний проєкт засинає після тижня без запитів).
create or replace function public.ping() returns text
language sql stable as $$ select 'ok'::text $$;

-- ── Права ──────────────────────────────────────────────────────────────
revoke execute on all functions in schema public from public, anon;
grant execute on function public.ping() to anon, authenticated;
grant execute on function
  public.save_plan_items(text, jsonb),
  public.get_my_plan(text),
  public.create_group(text, text),
  public.join_group(text),
  public.my_groups(),
  public.group_overview(uuid),
  public.set_sharing(uuid, boolean),
  public.rename_group(uuid, text),
  public.regenerate_invite(uuid),
  public.remove_member(uuid, uuid),
  public.transfer_ownership(uuid, uuid),
  public.delete_group(uuid),
  public.delete_my_account()
to authenticated;
revoke execute on function public._uid(), public._ms(timestamptz), public.handle_new_user()
  from anon, authenticated;
