import { describe, expect, it } from 'vitest';
import { formatHash, inviteUrl, parseHash } from './nav';

describe('маршрут у хеші', () => {
  it('розбирає фестиваль, екран і день', () => {
    expect(parseHash('#/bestsellerfest-2026/program/d2')).toEqual({
      route: { festivalId: 'bestsellerfest-2026', view: 'program', dayId: 'd2' },
      joinCode: null,
    });
    expect(parseHash('#/bestsellerfest-2026/summary').route).toEqual({
      festivalId: 'bestsellerfest-2026', view: 'summary',
    });
  });

  it('невідомий екран ігнорується, фестиваль лишається', () => {
    expect(parseHash('#/fest-1/hack').route).toEqual({ festivalId: 'fest-1' });
  });

  it('туди й назад', () => {
    const r = { festivalId: 'fest-1', view: 'program' as const, dayId: 'd3' };
    expect(parseHash(formatHash(r)).route).toEqual(r);
    expect(formatHash({ festivalId: 'fest-1', view: 'group', dayId: 'd3' })).toBe('#/fest-1/group');
  });

  it('інвайт: новий і старий формат', () => {
    expect(parseHash('#/join/9BE1ce59f46f5f043d')).toEqual({ route: null, joinCode: '9be1ce59f46f5f043d' });
    expect(parseHash('#join=9be1ce59f46f5f043d')).toEqual({ route: null, joinCode: '9be1ce59f46f5f043d' });
    expect(parseHash('#/join/<script>').joinCode).toBeNull();
    expect(parseHash(inviteUrl('https://x.test/app/', 'abcdef012345').replace(/^[^#]*/, '')).joinCode).toBe('abcdef012345');
  });

  it('чужий хеш (токени відновлення пароля) не чіпаємо', () => {
    expect(parseHash('#access_token=abc&type=recovery')).toEqual({ route: null, joinCode: null });
    expect(parseHash('')).toEqual({ route: null, joinCode: null });
  });
});
