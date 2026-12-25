import { useState } from 'react';
import { useAuth } from '../auth';
import { explain } from '../lib/api';
import { inviteUrl } from '../lib/nav';
import { useNav } from '../nav';
import { useGroupLens, useStore } from '../store';
import { initials } from './EventCard';

export function GroupView() {
  const { userId, available } = useAuth();
  const { program, go } = useNav();
  const {
    groups, group, setActiveGroupId, createGroup, renameGroup, regenerateInvite,
    deleteGroup, leaveGroup, kickMember, transferOwnership, setSharing,
  } = useStore();
  const { me } = useGroupLens();
  const [newName, setNewName] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!available) {
    return (
      <div className="summary-locked">
        <p>Групи зараз недоступні: сервер синхронізації не підключено. Особистий план працює як завжди.</p>
      </div>
    );
  }
  if (!userId) {
    return (
      <div className="summary-locked">
        <p>
          Групи доступні з акаунтом: створюєте групу, надсилаєте друзям посилання-запрошення
          (до 5 осіб) — і плануєте разом з будь-яких пристроїв.
        </p>
        <button className="btn btn--primary" onClick={() => go({ view: 'account' })}>
          Увійти / зареєструватися
        </button>
      </div>
    );
  }

  const iAmOwner = group?.ownerId === userId;
  const total = program.ratable.length;
  const link = group ? inviteUrl(`${location.origin}${location.pathname}`, group.inviteCode) : '';

  const run = async (fn: () => Promise<unknown>, okMsg?: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (okMsg) setMsg(okMsg);
    } catch (e) {
      setMsg(explain(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="settings">
      <section>
        <h3>Мої групи · {program.meta.title} {program.meta.edition}</h3>
        {groups.length === 0 && (
          <p>Груп ще немає — створіть першу і запросіть друзів (до 5 осіб разом із вами).</p>
        )}
        {groups.length > 0 && (
          <div className="settings__row">
            {groups.map((g) => (
              <button
                key={g.id}
                className={`day-tab ${group?.id === g.id ? 'is-active' : ''}`}
                onClick={() => setActiveGroupId(g.id)}
              >
                {g.name}
              </button>
            ))}
          </div>
        )}
        <form
          className="settings__row settings__row--gap"
          onSubmit={(ev) => {
            ev.preventDefault();
            run(async () => {
              await createGroup(newName.trim() || 'Група');
              setNewName('');
            }, 'Групу створено. Надішліть друзям запрошення нижче.');
          }}
        >
          <input
            className="text-input"
            placeholder="Назва нової групи"
            aria-label="Назва нової групи"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            maxLength={40}
          />
          <button className="btn btn--primary" disabled={busy}>
            Створити групу
          </button>
        </form>
      </section>

      {!group && groups.length > 0 && (
        <section className="skeleton skeleton--inline" role="status" aria-label="Завантажуємо групу">
          <div className="skeleton__row" />
          <div className="skeleton__row" />
        </section>
      )}

      {group && (
        <>
          <section>
            <h3>Мої оцінки в групі «{group.name}»</h3>
            <label className="settings__toggle">
              <input
                type="checkbox"
                checked={!!me?.shares}
                disabled={busy}
                onChange={(e) =>
                  run(
                    () => setSharing(e.target.checked),
                    e.target.checked
                      ? 'Тепер група бачить ваші оцінки.'
                      : 'Ваші оцінки знову приховані від групи.',
                  )
                }
              />
              Показувати мої оцінки цій групі
            </label>
            <p className="export__hint">
              Поки вимкнено, інші бачать лише, скільки подій ви оцінили — самі оцінки сервер їм не
              віддає. Нотатки не бачить ніхто, крім вас, за будь-яких налаштувань.
            </p>
          </section>

          <section>
            <h3>Учасники ({group.members.length} із 5)</h3>
            {group.members.map((m) => (
              <div key={m.id} className="member-row">
                <span className="who-chip who-chip--none member-row__avatar">{initials(m.name)}</span>
                <span className="member-row__name">
                  {m.name}
                  {m.isMe ? ' (я)' : ''}
                  {m.isOwner ? ' · власник' : ''}
                </span>
                <span className="member-row__progress">
                  оцінено {m.rated} із {total} · {m.shares ? 'оцінки відкрито' : 'оцінки приховано'}
                </span>
                {iAmOwner && !m.isMe && (
                  <>
                    <button
                      className="btn"
                      disabled={busy}
                      onClick={() => {
                        if (confirm(`Передати групу учаснику ${m.name}? Ви залишитесь у групі, але керуватиме вона/він.`))
                          run(() => transferOwnership(m.id), `Власник групи тепер — ${m.name}.`);
                      }}
                    >
                      Зробити власником
                    </button>
                    <button
                      className="btn btn--danger"
                      disabled={busy}
                      onClick={() => {
                        if (confirm(`Видалити ${m.name} з групи?`)) run(() => kickMember(m.id));
                      }}
                    >
                      Видалити
                    </button>
                  </>
                )}
              </div>
            ))}
          </section>

          <section>
            <h3>Запрошення</h3>
            <p>Посилання діє, доки власник не згенерує нове. Хто його має — може приєднатися.</p>
            <p className="room-link">
              <code>{link}</code>
            </p>
            <div className="settings__row">
              <button
                className="btn"
                onClick={() =>
                  navigator.clipboard
                    .writeText(link)
                    .then(() => setMsg('Посилання скопійовано.'))
                    .catch(() => setMsg('Не вдалося скопіювати — виділіть посилання вручну.'))
                }
              >
                Скопіювати посилання
              </button>
              {iAmOwner && (
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() => run(regenerateInvite, 'Нове посилання готове — старе більше не діє.')}
                >
                  Згенерувати нове
                </button>
              )}
            </div>
          </section>

          <section>
            <h3>Керування</h3>
            <div className="settings__row">
              {iAmOwner && (
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() => {
                    const name = prompt('Нова назва групи:', group.name)?.trim();
                    if (name) run(() => renameGroup(name.slice(0, 40)));
                  }}
                >
                  Перейменувати
                </button>
              )}
              {!iAmOwner && (
                <button
                  className="btn btn--danger"
                  disabled={busy}
                  onClick={() => {
                    if (confirm('Вийти з групи? Ваш план залишиться з вами.')) run(leaveGroup);
                  }}
                >
                  Вийти з групи
                </button>
              )}
              {iAmOwner && (
                <button
                  className="btn btn--danger"
                  disabled={busy}
                  onClick={() => {
                    if (confirm(`Видалити групу «${group.name}» для всіх? Особисті плани учасників залишаться.`))
                      run(deleteGroup);
                  }}
                >
                  Видалити групу
                </button>
              )}
            </div>
            {iAmOwner && group.members.length > 1 && (
              <p className="export__hint">
                Щоб вийти з групи, не видаляючи її, спершу зробіть власником когось іншого.
              </p>
            )}
          </section>
        </>
      )}
      {msg && (
        <p className="settings__msg" role="status">
          {msg}
        </p>
      )}
    </div>
  );
}
