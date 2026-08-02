import { useState } from 'react';
import { useAuth } from '../auth';
import { RATABLE_TOTAL } from '../program';
import { useStore } from '../store';
import { initials } from './EventCard';

export function GroupView({ onNeedAuth }: { onNeedAuth: () => void }) {
  const { userId } = useAuth();
  const {
    groups, activeGroup, setActiveGroupId, members, memberPlans, myPlan,
    createNewGroup, renameActiveGroup, regenerateActiveInvite,
    deleteActiveGroup, leaveActiveGroup, kickMember, syncStatus,
  } = useStore();
  const [newName, setNewName] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!userId) {
    return (
      <div className="summary-locked">
        <p>
          Групи доступні з акаунтом: створюєте групу, надсилаєте друзям інвайт-посилання
          (до 5 осіб) — і плануєте разом з будь-яких пристроїв.
        </p>
        <button className="btn btn--primary" onClick={onNeedAuth}>
          Увійти / зареєструватися
        </button>
      </div>
    );
  }

  const me = members.find((m) => m.isMe);
  const iAmOwner = activeGroup?.ownerId === userId;
  const inviteUrl = activeGroup
    ? `${location.origin}${location.pathname}#join=${activeGroup.inviteCode}`
    : '';

  const run = async (fn: () => Promise<void>, okMsg?: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (okMsg) setMsg(okMsg);
    } catch (e: any) {
      setMsg(e?.message ?? 'Помилка');
    } finally {
      setBusy(false);
    }
  };

  const ratedCount = (id: string) =>
    Object.keys((id === userId ? myPlan : memberPlans[id])?.ratings ?? {}).length;

  return (
    <div className="settings">
      <section>
        <h3>Мої групи</h3>
        {groups.length === 0 && (
          <p>Груп ще немає — створіть першу і запросіть друзів (до 5 осіб разом із вами).</p>
        )}
        {groups.length > 0 && (
          <div className="settings__row">
            {groups.map((g) => (
              <button
                key={g.id}
                className={`day-tab ${activeGroup?.id === g.id ? 'is-active' : ''}`}
                onClick={() => setActiveGroupId(g.id)}
              >
                {g.name}
              </button>
            ))}
          </div>
        )}
        <div className="settings__row" style={{ marginTop: 10 }}>
          <input
            className="text-input"
            placeholder="Назва нової групи"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            maxLength={40}
          />
          <button
            className="btn btn--primary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await createNewGroup(newName.trim() || 'Група');
                setNewName('');
              }, 'Групу створено. Скопіюйте інвайт нижче.')
            }
          >
            Створити групу
          </button>
        </div>
      </section>

      {activeGroup && (
        <>
          <section>
            <h3>
              {activeGroup.name}{' '}
              <span className={`sync-badge sync-badge--${syncStatus}`}>
                {syncStatus === 'ok' ? 'синхронізовано' : syncStatus === 'syncing' ? 'синхронізація…' : syncStatus === 'error' ? 'помилка' : 'офлайн'}
              </span>
            </h3>
            <p>Інвайт-посилання (дійсне, доки власник не згенерує нове):</p>
            <p className="room-link">
              <code>{inviteUrl}</code>
            </p>
            <div className="settings__row">
              <button
                className="btn"
                onClick={() =>
                  navigator.clipboard
                    .writeText(inviteUrl)
                    .then(() => setMsg('Посилання скопійовано.'))
                    .catch(() => setMsg('Скопіюйте лінк вручну.'))
                }
              >
                Скопіювати інвайт
              </button>
              {iAmOwner && (
                <>
                  <button
                    className="btn"
                    disabled={busy}
                    onClick={() =>
                      run(
                        regenerateActiveInvite,
                        'Нове посилання згенеровано — старе більше не діє.',
                      )
                    }
                  >
                    Згенерувати нове
                  </button>
                  <button
                    className="btn"
                    disabled={busy}
                    onClick={() => {
                      const name = prompt('Нова назва групи:', activeGroup.name);
                      if (name?.trim()) run(() => renameActiveGroup(name.trim()));
                    }}
                  >
                    Перейменувати
                  </button>
                </>
              )}
            </div>
          </section>

          <section>
            <h3>Учасники ({members.length} із 5)</h3>
            {members.map((m) => (
              <div key={m.id} className="member-row">
                <span className="who-chip who-chip--none member-row__avatar">{initials(m.name)}</span>
                <span className="member-row__name">
                  {m.name}
                  {m.isMe ? ' (я)' : ''}
                  {m.isOwner ? ' · власник' : ''}
                </span>
                <span className="member-row__progress">
                  оцінено {ratedCount(m.id)} із {RATABLE_TOTAL}
                </span>
                {iAmOwner && !m.isMe && (
                  <button
                    className="btn btn--danger"
                    disabled={busy}
                    onClick={() => {
                      if (confirm(`Видалити ${m.name} з групи?`)) run(() => kickMember(m.id));
                    }}
                  >
                    Видалити
                  </button>
                )}
              </div>
            ))}
            <p className="export__hint">
              Прогрес видно всім — він не розкриває, які саме оцінки поставлені. Чужі оцінки
              з’являться лише коли увімкнете їх у фільтрі «Показувати оцінки».
            </p>
          </section>

          <section>
            <h3>Небезпечна зона</h3>
            <div className="settings__row">
              {!iAmOwner && me && (
                <button
                  className="btn btn--danger"
                  disabled={busy}
                  onClick={() => {
                    if (confirm('Вийти з групи? Ваш план залишиться з вами.'))
                      run(leaveActiveGroup);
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
                    if (
                      confirm(
                        `Видалити групу «${activeGroup.name}» для всіх? Особисті плани учасників залишаться.`,
                      )
                    )
                      run(deleteActiveGroup);
                  }}
                >
                  Видалити групу
                </button>
              )}
            </div>
          </section>
        </>
      )}
      {msg && <p className="settings__msg">{msg}</p>}
    </div>
  );
}
