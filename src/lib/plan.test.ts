import { describe, expect, it } from 'vitest';
import {
  clearAll, dirtyItems, emptyPlan, fromPlanData, isEmpty, markPushed, mergeLocal,
  mergeRemote, parsePlan, setNote, setRating, toPlanData, type LocalPlan, type PlanItem,
} from './plan';

const item = (p: Partial<PlanItem>): PlanItem => ({ rating: null, note: '', ratingAt: 0, noteAt: 0, ...p });

describe('локальні зміни', () => {
  it('оцінка стає в чергу на відправку', () => {
    const p = setRating(emptyPlan(), 'e1', 'must', 100);
    expect(p.items.e1).toEqual(item({ rating: 'must', ratingAt: 100 }));
    expect(p.dirty).toEqual(['e1']);
  });

  it('та сама оцінка вдруге нічого не змінює', () => {
    const a = setRating(emptyPlan(), 'e1', 'yes', 100);
    expect(setRating(a, 'e1', 'yes', 200)).toBe(a);
  });

  it('зняття оцінки лишає надгробок із новою міткою', () => {
    let p = setRating(emptyPlan(), 'e1', 'yes', 100);
    p = setRating(p, 'e1', null, 200);
    expect(p.items.e1).toEqual(item({ rating: null, ratingAt: 200 }));
    expect(toPlanData(p).ratings).toEqual({});
  });

  it('мітка росте, навіть якщо годинник пішов назад', () => {
    let p = setRating(emptyPlan(), 'e1', 'yes', 1000);
    p = setRating(p, 'e1', 'no', 500);
    expect(p.items.e1.ratingAt).toBe(1001);
  });

  it('оцінка й нотатка мають незалежні мітки', () => {
    let p = setRating(emptyPlan(), 'e1', 'yes', 100);
    p = setNote(p, 'e1', 'взяти книжку', 300);
    expect(p.items.e1).toEqual(item({ rating: 'yes', ratingAt: 100, note: 'взяти книжку', noteAt: 300 }));
  });

  it('нотатка з самих пробілів — це порожня нотатка; довга обрізається', () => {
    let p = setNote(emptyPlan(), 'e1', 'x', 1);
    p = setNote(p, 'e1', '   ', 2);
    expect(p.items.e1.note).toBe('');
    expect(setNote(emptyPlan(), 'e2', 'я'.repeat(3000), 1).items.e2.note).toHaveLength(2000);
  });
});

describe('mergeRemote — злиття з сервером', () => {
  it('порожній локальний план приймає серверний без черги', () => {
    const p = mergeRemote(emptyPlan(), { e1: item({ rating: 'yes', ratingAt: 50 }) });
    expect(toPlanData(p).ratings).toEqual({ e1: 'yes' });
    expect(p.dirty).toEqual([]);
  });

  it('подія без локальних змін береться з сервера, навіть якщо локальна мітка більша', () => {
    // Сервер міг обрізати мітку з годинника, що поспішає: чистий стан = серверний.
    const local: LocalPlan = { items: { e1: item({ rating: 'yes', ratingAt: 9999 }) }, dirty: [] };
    const p = mergeRemote(local, { e1: item({ rating: 'yes', ratingAt: 500 }) });
    expect(p.items.e1.ratingAt).toBe(500);
    expect(p.dirty).toEqual([]);
  });

  it('свіжіша локальна зміна перемагає і лишається в черзі', () => {
    const local = setRating(emptyPlan(), 'e1', 'must', 200);
    const p = mergeRemote(local, { e1: item({ rating: 'no', ratingAt: 100 }) });
    expect(p.items.e1.rating).toBe('must');
    expect(p.dirty).toEqual(['e1']);
  });

  it('свіжіша серверна зміна перемагає, локальна знімається з черги', () => {
    const local = setRating(emptyPlan(), 'e1', 'must', 100);
    const p = mergeRemote(local, { e1: item({ rating: 'no', ratingAt: 200 }) });
    expect(p.items.e1.rating).toBe('no');
    expect(p.dirty).toEqual([]);
  });

  it('два пристрої: оцінка з одного, нотатка з іншого — виживають обидві', () => {
    // Телефон змінив нотатку пізніше, ноут — оцінку ще пізніше.
    const laptop = setRating(emptyPlan(), 'e1', 'must', 300);
    const p = mergeRemote(laptop, {
      e1: item({ rating: 'yes', ratingAt: 100, note: 'з телефона', noteAt: 250 }),
    });
    expect(p.items.e1).toEqual(item({ rating: 'must', ratingAt: 300, note: 'з телефона', noteAt: 250 }));
    expect(p.dirty).toEqual(['e1']); // оцінку ще треба відправити
  });

  it('зняття оцінки на іншому пристрої доїжджає', () => {
    const local: LocalPlan = { items: { e1: item({ rating: 'yes', ratingAt: 100 }) }, dirty: [] };
    const p = mergeRemote(local, { e1: item({ rating: null, ratingAt: 200 }) });
    expect(toPlanData(p).ratings).toEqual({});
  });

  it('подія, якої сервер не знає, не губиться і стає в чергу', () => {
    const local: LocalPlan = { items: { e1: item({ rating: 'yes', ratingAt: 100 }) }, dirty: [] };
    const p = mergeRemote(local, {});
    expect(p.items.e1.rating).toBe('yes');
    expect(p.dirty).toEqual(['e1']);
  });

  it('старий пристрій не скасовує свіжі серверні дані своєю давньою чергою', () => {
    // Ноут тиждень лежав офлайн із невідправленою оцінкою; телефон відтоді все змінив.
    const stale = setRating(emptyPlan(), 'e1', 'maybe', 100);
    const p = mergeRemote(stale, {
      e1: item({ rating: 'must', ratingAt: 5000 }),
      e2: item({ rating: 'yes', ratingAt: 4000 }),
    });
    expect(toPlanData(p).ratings).toEqual({ e1: 'must', e2: 'yes' });
    expect(p.dirty).toEqual([]);
  });
});

describe('mergeLocal — анонімний план при вході в акаунт', () => {
  it('анонімні оцінки вливаються в акаунт і стають у чергу', () => {
    const account: LocalPlan = { items: { e1: item({ rating: 'yes', ratingAt: 100 }) }, dirty: [] };
    const anon = setRating(setRating(emptyPlan(), 'e2', 'must', 300), 'e1', 'no', 50);
    const p = mergeLocal(account, anon);
    expect(toPlanData(p).ratings).toEqual({ e1: 'yes', e2: 'must' }); // e1: акаунт новіший
    expect(p.dirty).toEqual(['e2']);
  });

  it('порожній анонімний план нічого не змінює', () => {
    const account: LocalPlan = { items: { e1: item({ rating: 'yes', ratingAt: 100 }) }, dirty: [] };
    expect(mergeLocal(account, emptyPlan())).toEqual(account);
  });
});

describe('черга відправки', () => {
  it('підтверджений знімок знімається з черги', () => {
    const p = setRating(emptyPlan(), 'e1', 'yes', 100);
    expect(markPushed(p, dirtyItems(p)).dirty).toEqual([]);
  });

  it('зміна, зроблена під час запиту, лишається в черзі', () => {
    let p = setRating(emptyPlan(), 'e1', 'yes', 100);
    const sent = dirtyItems(p);
    p = setRating(p, 'e1', 'must', 150); // користувач клікнув, поки йшов запит
    p = setRating(p, 'e2', 'no', 160);
    expect(markPushed(p, sent).dirty).toEqual(['e1', 'e2']);
  });
});

describe('скидання плану', () => {
  it('стирає все надгробками, щоб розійшлося по пристроях', () => {
    let p: LocalPlan = {
      items: { e1: item({ rating: 'yes', ratingAt: 100, note: 'n', noteAt: 100 }), e2: item({ rating: 'no', ratingAt: 90 }) },
      dirty: [],
    };
    p = clearAll(p, 500);
    expect(isEmpty(p)).toBe(true);
    expect(p.dirty.sort()).toEqual(['e1', 'e2']);
    expect(p.items.e1.ratingAt).toBe(500);
    // Інший пристрій зі старою копією отримує стирання, а не воскрешає дані.
    const other: LocalPlan = { items: { e1: item({ rating: 'yes', ratingAt: 100 }) }, dirty: [] };
    expect(isEmpty(mergeRemote(other, p.items))).toBe(true);
  });
});

describe('розбір збережених даних', () => {
  it('відсіює сміття і некоректні оцінки', () => {
    const p = parsePlan({
      items: {
        ok: { rating: 'yes', note: 'n', ratingAt: 5, noteAt: 6 },
        bad: { rating: 'hack', note: 42, ratingAt: -1, noteAt: 'x' },
        ['x'.repeat(81)]: { rating: 'yes' },
        nope: 'string',
      },
      dirty: ['ok', 'ghost', 'ok'],
    })!;
    expect(Object.keys(p.items).sort()).toEqual(['bad', 'ok']);
    expect(p.items.bad).toEqual(item({}));
    expect(p.dirty).toEqual(['ok']);
  });

  it('не план — null', () => {
    expect(parsePlan(null)).toBeNull();
    expect(parsePlan({ ratings: {} })).toBeNull();
    expect(parsePlan('{}')).toBeNull();
  });

  it('старий формат {ratings, notes}: лише відомі події й валідні оцінки', () => {
    const p = fromPlanData(
      { ratings: { e1: 'must', e2: 'wat', ghost: 'yes' }, notes: { e1: 'n', e3: 7 } },
      10,
      new Set(['e1', 'e2', 'e3']),
    );
    expect(toPlanData(p)).toEqual({ ratings: { e1: 'must' }, notes: { e1: 'n' } });
    expect(p.dirty).toEqual(['e1']);
  });
});
