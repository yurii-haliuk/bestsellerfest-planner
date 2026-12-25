// Інтеграційні тести схеми на справжньому Postgres (PGlite, у процесі).
// Перевіряють саме SQL, який виконується в Supabase: злиття плану, приватність
// оцінок у групах, права власника, ліміти. Supabase-специфіку (schema auth,
// ролі anon/authenticated, auth.uid()) тут замінено мінімальною заглушкою.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { beforeAll, describe, expect, it } from 'vitest';

const schema = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'schema.sql'), 'utf8');
const FEST = 'testfest-2030';
const T = Date.now() - 3_600_000; // годину тому — щоб мітки не впиралися в обрізання майбутнього

let db: PGlite;
const users: Record<string, string> = {};

/** Виконати запит від імені користувача (або без входу, якщо uid = null). */
async function as<R = any>(uid: string | null, sql: string, params: unknown[] = []): Promise<R[]> {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
  return (await db.query<R>(sql, params)).rows;
}
const call = async (uid: string | null, fn: string, ...args: unknown[]) => {
  const ph = args.map((_, i) => `$${i + 1}`).join(', ');
  const rows = await as<{ r: any }>(uid, `select ${fn}(${ph}) as r`, args);
  return rows[0].r;
};
const item = (id: string, o: Record<string, unknown> = {}) => ({
  id, rating: null, note: '', rating_at: 0, note_at: 0, ...o,
});
const save = (uid: string, items: unknown[], fest = FEST) =>
  call(uid, 'save_plan_items', fest, JSON.stringify(items));
const plan = async (uid: string, fest = FEST) => {
  const rows: any[] = await call(uid, 'get_my_plan', fest);
  return Object.fromEntries(rows.map((r) => [r.id, r]));
};
const overview = (uid: string, group: string) => call(uid, 'group_overview', group);
const member = (ov: any, uid: string) => ov.members.find((m: any) => m.id === uid);

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users (
      id uuid primary key default gen_random_uuid(),
      raw_user_meta_data jsonb not null default '{}'
    );
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  `);
  await db.exec(schema);
  await db.exec(schema); // ідемпотентність: повторний запуск не падає
  // Як у Supabase: ролі API мають табличні права, а захищає RLS.
  await db.exec(`
    grant usage on schema public, auth to anon, authenticated;
    grant all on all tables in schema public to anon, authenticated;
  `);
  for (const name of ['yura', 'dima', 'olia', 'ira', 'max', 'zoia', 'stranger']) {
    const { rows } = await db.query<{ id: string }>(
      `insert into auth.users (raw_user_meta_data) values ($1) returning id`,
      [JSON.stringify({ display_name: name })],
    );
    users[name] = rows[0].id;
  }
}, 60_000);

describe('профіль', () => {
  it('створюється тригером з імені при реєстрації, обрізаним до 40 символів', async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into auth.users (raw_user_meta_data) values ($1) returning id`,
      [JSON.stringify({ display_name: 'я'.repeat(100) })],
    );
    const p = await db.query<{ display_name: string }>(`select display_name from profiles where id = $1`, [rows[0].id]);
    expect(p.rows[0].display_name).toHaveLength(40);
    await db.query(`delete from auth.users where id = $1`, [rows[0].id]);
  });
});

describe('план: збереження і злиття', () => {
  it('без входу — відмова', async () => {
    await expect(save(null as any, [item('e1', { rating: 'yes', rating_at: T })])).rejects.toThrow(/not_authenticated/);
    await expect(call(null, 'get_my_plan', FEST)).rejects.toThrow(/not_authenticated/);
  });

  it('зберігає і повертає з мітками в мілісекундах', async () => {
    await save(users.yura, [item('e1', { rating: 'must', rating_at: T, note: 'взяти книжку', note_at: T + 5 })]);
    expect((await plan(users.yura)).e1).toEqual({
      id: 'e1', rating: 'must', note: 'взяти книжку', rating_at: T, note_at: T + 5,
    });
  });

  it('застарілий запис не затирає свіжіший', async () => {
    await save(users.yura, [item('e1', { rating: 'no', rating_at: T - 1000 })]);
    expect((await plan(users.yura)).e1.rating).toBe('must');
  });

  it('свіжіший запис перемагає', async () => {
    await save(users.yura, [item('e1', { rating: 'yes', rating_at: T + 100 })]);
    expect((await plan(users.yura)).e1).toMatchObject({ rating: 'yes', rating_at: T + 100 });
  });

  it('оцінка й нотатка зливаються незалежно: зміна оцінки не чіпає новішу нотатку', async () => {
    // Пристрій, що не знає про нотатку, шле нову оцінку з порожньою нотаткою (note_at = 0).
    await save(users.yura, [item('e1', { rating: 'maybe', rating_at: T + 200 })]);
    expect((await plan(users.yura)).e1).toMatchObject({
      rating: 'maybe', note: 'взяти книжку', note_at: T + 5,
    });
  });

  it('зняття оцінки зберігається як надгробок', async () => {
    await save(users.yura, [item('e2', { rating: 'yes', rating_at: T })]);
    await save(users.yura, [item('e2', { rating: null, rating_at: T + 10 })]);
    expect((await plan(users.yura)).e2).toMatchObject({ rating: null, rating_at: T + 10 });
  });

  it('мітка з майбутнього обрізається — зламаний годинник не блокує план назавжди', async () => {
    const year = 365 * 86_400_000;
    await save(users.yura, [item('e3', { rating: 'must', rating_at: Date.now() + year })]);
    const stored = (await plan(users.yura)).e3.rating_at;
    expect(stored).toBeLessThan(Date.now() + 10 * 60_000);
    // …і нормальний запис через кілька хвилин після цього вже зможе його перебити.
    await save(users.yura, [item('e3', { rating: 'no', rating_at: stored + 1 })]);
    expect((await plan(users.yura)).e3.rating).toBe('no');
  });

  it('плани різних фестивалів і різних людей не змішуються', async () => {
    await save(users.yura, [item('e1', { rating: 'no', rating_at: T })], 'otherfest-2031');
    await save(users.dima, [item('e1', { rating: 'no', rating_at: T })]);
    expect((await plan(users.yura)).e1.rating).toBe('maybe');
    expect((await plan(users.yura, 'otherfest-2031')).e1.rating).toBe('no');
    expect(Object.keys(await plan(users.dima))).toEqual(['e1']);
  });
});

describe('план: обмеження', () => {
  it('некоректна оцінка', async () => {
    await expect(save(users.yura, [item('x', { rating: 'superb', rating_at: T })])).rejects.toThrow(/rating/);
  });
  it('нотатка понад 2000 символів', async () => {
    await expect(save(users.yura, [item('x', { note: 'я'.repeat(2001), note_at: T })])).rejects.toThrow(/note/);
  });
  it('некоректний ключ фестивалю чи події', async () => {
    await expect(save(users.yura, [item('x', { rating: 'yes', rating_at: T })], 'Bad Fest!')).rejects.toThrow(/festival_id/);
    await expect(save(users.yura, [item('x'.repeat(81), { rating: 'yes', rating_at: T })])).rejects.toThrow(/item_id/);
  });
  it('понад 500 подій за один запит', async () => {
    const many = Array.from({ length: 501 }, (_, i) => item(`m${i}`, { rating: 'yes', rating_at: T }));
    await expect(save(users.yura, many)).rejects.toThrow(/too_many_items/);
  });
  it('не масив', async () => {
    await expect(call(users.yura, 'save_plan_items', FEST, '{"a":1}')).rejects.toThrow(/bad_request/);
  });
  it('загальна стеля рядків на користувача', async () => {
    const batch = (n: number) =>
      Array.from({ length: 500 }, (_, i) => item(`b${n}-${i}`, { rating: 'no', rating_at: T }));
    for (let n = 0; n < 40; n++) await save(users.stranger, batch(n), `spam-${n}`);
    await expect(save(users.stranger, batch(99), 'spam-99')).rejects.toThrow(/too_many_items/);
  });
});

describe('групи: вступ і ліміт', () => {
  let group: string;
  let code: string;

  it('створення: автор стає власником і учасником', async () => {
    group = (await call(users.yura, 'create_group', FEST, '  Банда  ')).id;
    const ov = await overview(users.yura, group);
    code = ov.invite_code;
    expect(ov).toMatchObject({ name: 'Банда', festival_id: FEST, owner_id: users.yura });
    expect(ov.members.map((m: any) => m.name)).toEqual(['yura']);
    expect(code).toMatch(/^[0-9a-f]{18}$/);
  });

  it('порожня назва → типова; задовга — відмова', async () => {
    const g = (await call(users.yura, 'create_group', FEST, '   ')).id;
    expect((await overview(users.yura, g)).name).toBe('Група');
    await call(users.yura, 'delete_group', g);
    await expect(call(users.yura, 'create_group', FEST, 'н'.repeat(41))).rejects.toThrow(/name/);
  });

  it('вступ за кодом; повторний вступ нічого не ламає', async () => {
    expect(await call(users.dima, 'join_group', code)).toMatchObject({ id: group, festival_id: FEST });
    await call(users.dima, 'join_group', code);
    expect((await overview(users.dima, group)).members).toHaveLength(2);
  });

  it('хибний код', async () => {
    await expect(call(users.olia, 'join_group', 'deadbeefdeadbeef00')).rejects.toThrow(/invite_not_found/);
  });

  it('шостий не влазить, а чинний учасник може «зайти» ще раз', async () => {
    for (const n of ['olia', 'ira', 'max']) await call(users[n], 'join_group', code);
    await expect(call(users.zoia, 'join_group', code)).rejects.toThrow(/group_full/);
    await call(users.max, 'join_group', code);
    expect((await overview(users.yura, group)).members).toHaveLength(5);
  });

  it('список моїх груп', async () => {
    expect(await call(users.dima, 'my_groups')).toEqual([
      { id: group, festival_id: FEST, name: 'Банда', owner_id: users.yura },
    ]);
    expect(await call(users.zoia, 'my_groups')).toEqual([]);
  });

  it('сторонній не бачить групу', async () => {
    await expect(overview(users.zoia, group)).rejects.toThrow(/not_member/);
  });

  describe('приватність оцінок', () => {
    it('типово оцінки закриті: видно лише прогрес', async () => {
      const d = member(await overview(users.dima, group), users.yura);
      expect(d.shares).toBe(false);
      expect(d.ratings).toBeNull();
      expect(d.rated).toBe(2); // e1 і e3; надгробок e2 не рахується
    });

    it('свої оцінки видно собі завжди', async () => {
      const me = member(await overview(users.yura, group), users.yura);
      expect(me.ratings).toEqual({ e1: 'maybe', e3: 'no' });
    });

    it('після згоди — оцінки відкриті групі, але без нотаток і без інших фестивалів', async () => {
      await call(users.yura, 'set_sharing', group, true);
      const ov = await overview(users.dima, group);
      expect(member(ov, users.yura).ratings).toEqual({ e1: 'maybe', e3: 'no' });
      expect(JSON.stringify(ov)).not.toContain('взяти книжку');
    });

    it('згоду можна забрати', async () => {
      await call(users.yura, 'set_sharing', group, false);
      expect(member(await overview(users.dima, group), users.yura).ratings).toBeNull();
    });

    it('згода діє на одну групу, а не на всі', async () => {
      const g2 = (await call(users.yura, 'create_group', FEST, 'Друга')).id;
      const code2 = (await overview(users.yura, g2)).invite_code;
      await call(users.dima, 'join_group', code2);
      await call(users.yura, 'set_sharing', group, true);
      expect(member(await overview(users.dima, g2), users.yura).ratings).toBeNull();
      await call(users.yura, 'set_sharing', group, false);
      await call(users.yura, 'delete_group', g2);
    });

    it('чужинець не може змінити чиюсь згоду', async () => {
      await expect(call(users.zoia, 'set_sharing', group, true)).rejects.toThrow(/not_member/);
    });
  });

  describe('права власника', () => {
    it('перейменувати, оновити інвайт, видалити групу може лише власник', async () => {
      await expect(call(users.dima, 'rename_group', group, 'Хак')).rejects.toThrow(/not_owner/);
      await expect(call(users.dima, 'regenerate_invite', group)).rejects.toThrow(/not_owner/);
      await expect(call(users.dima, 'delete_group', group)).rejects.toThrow(/not_owner/);
      await call(users.yura, 'rename_group', group, 'Нова назва');
      expect((await overview(users.dima, group)).name).toBe('Нова назва');
    });

    it('новий інвайт скасовує старий', async () => {
      const fresh = await call(users.yura, 'regenerate_invite', group);
      expect(fresh).not.toBe(code);
      await call(users.yura, 'remove_member', group, users.max);
      await expect(call(users.zoia, 'join_group', code)).rejects.toThrow(/invite_not_found/);
      await call(users.zoia, 'join_group', fresh);
      code = fresh;
    });

    it('учасник не може виключити іншого, але може вийти сам', async () => {
      await expect(call(users.dima, 'remove_member', group, users.olia)).rejects.toThrow(/not_owner/);
      await call(users.zoia, 'remove_member', group, users.zoia);
      expect((await overview(users.yura, group)).members.map((m: any) => m.name)).toEqual(['yura', 'dima', 'olia', 'ira']);
    });

    it('власник не може вийти, доки не передасть групу', async () => {
      await expect(call(users.yura, 'remove_member', group, users.yura)).rejects.toThrow(/owner_cannot_leave/);
      await expect(call(users.yura, 'transfer_ownership', group, users.zoia)).rejects.toThrow(/not_member/);
      await expect(call(users.dima, 'transfer_ownership', group, users.dima)).rejects.toThrow(/not_owner/);
      await call(users.yura, 'transfer_ownership', group, users.dima);
      await call(users.yura, 'remove_member', group, users.yura);
      const ov = await overview(users.dima, group);
      expect(ov.owner_id).toBe(users.dima);
      expect(ov.members).toHaveLength(3);
    });
  });

  describe('видалення акаунта', () => {
    it('група переходить найдавнішому учаснику, план зникає', async () => {
      await call(users.dima, 'delete_my_account');
      const ov = await overview(users.olia, group);
      expect(ov.owner_id).toBe(users.olia);
      expect(ov.members.map((m: any) => m.name)).toEqual(['olia', 'ira']);
      const left = await db.query(`select 1 from plan_items where user_id = $1`, [users.dima]);
      expect(left.rows).toHaveLength(0);
    });

    it('група, де власник був сам, зникає разом з акаунтом', async () => {
      const solo = (await call(users.max, 'create_group', FEST, 'Сам')).id;
      await call(users.max, 'delete_my_account');
      const left = await db.query(`select 1 from groups where id = $1`, [solo]);
      expect(left.rows).toHaveLength(0);
    });
  });
});

describe('доступ напряму, повз RPC', () => {
  const asRole = async (role: string, uid: string | null, sql: string) => {
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
    await db.exec(`set role ${role}`);
    try {
      return (await db.query(sql)).rows;
    } finally {
      await db.exec('reset role');
    }
  };

  it('залогінений не читає плани, групи й склад груп із таблиць', async () => {
    for (const t of ['plan_items', 'groups', 'group_members'])
      expect(await asRole('authenticated', users.yura, `select * from ${t}`)).toEqual([]);
  });

  it('залогінений не пише в таблиці напряму', async () => {
    await expect(
      asRole('authenticated', users.yura,
        `insert into plan_items (user_id, festival_id, item_id, rating) values ('${users.yura}', '${FEST}', 'hack', 'yes')`),
    ).rejects.toThrow(/row-level security/);
    await expect(
      asRole('authenticated', users.yura,
        `insert into group_members (group_id, user_id) select id, '${users.yura}' from groups`),
    ).resolves.toEqual([]); // груп не видно → вставляти нічого
  });

  it('бачить і змінює тільки свій профіль', async () => {
    const rows = await asRole('authenticated', users.yura, `select display_name from profiles`);
    expect(rows).toEqual([{ display_name: 'yura' }]);
    await asRole('authenticated', users.yura, `update profiles set display_name = 'PWNED'`);
    const all = await db.query<{ display_name: string }>(`select display_name from profiles where display_name = 'PWNED'`);
    expect(all.rows).toHaveLength(1); // зачепило лише власний рядок
    await db.query(`update profiles set display_name = 'yura' where id = $1`, [users.yura]);
  });

  it('анонім: жодної функції, крім ping', async () => {
    expect(await asRole('anon', null, `select ping() as r`)).toEqual([{ r: 'ok' }]);
    for (const q of [
      `select get_my_plan('${FEST}')`,
      `select create_group('${FEST}', 'x')`,
      `select my_groups()`,
      `select delete_my_account()`,
    ])
      await expect(asRole('anon', null, q)).rejects.toThrow(/permission denied/);
    for (const t of ['plan_items', 'groups', 'group_members', 'profiles'])
      expect(await asRole('anon', null, `select * from ${t}`)).toEqual([]);
  });

  it('службові функції закриті від API-ролей', async () => {
    await expect(asRole('authenticated', users.yura, `select _uid()`)).rejects.toThrow(/permission denied/);
  });
});
