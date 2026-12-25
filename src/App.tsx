import { useEffect, useState } from 'react';
import { useAuth } from './auth';
import { AuthView } from './components/AuthView';
import { ExportView } from './components/ExportView';
import { GroupView } from './components/GroupView';
import { Modal } from './components/Modal';
import { ProgramView } from './components/ProgramView';
import { SettingsView } from './components/SettingsView';
import { SidePanel } from './components/SidePanel';
import { SummaryView } from './components/SummaryView';
import { ThemeToggle } from './components/ThemeToggle';
import { PACKS } from './festivals';
import { explain } from './lib/api';
import type { View } from './lib/nav';
import { humanDate, plural } from './lib/text';
import { useNav } from './nav';
import { useStore } from './store';
import type { Event } from './types';

const TABS: { id: View; label: string }[] = [
  { id: 'program', label: 'Програма' },
  { id: 'summary', label: 'Зведення' },
  { id: 'group', label: 'Група' },
  { id: 'export', label: 'Експорт' },
  { id: 'settings', label: 'Налаштування' },
];

const SYNC_TITLE = {
  local: '',
  synced: 'Синхронізовано',
  pending: 'Відправляємо зміни…',
  offline: 'Немає зв’язку — зміни збережено на пристрої й підуть пізніше',
  error: 'Помилка синхронізації',
} as const;

export default function App() {
  const auth = useAuth();
  const { program, view, go, clock, festivalId, joinCode, clearJoin } = useNav();
  const { plan, groups, group, setActiveGroupId, syncStatus, joinByCode } = useStore();
  const [selected, setSelected] = useState<Event | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const { meta, days } = program;

  // Запрошення: залогінений — приєднуємо одразу; ні — ведемо на реєстрацію.
  useEffect(() => {
    if (!joinCode || auth.loading) return;
    if (!auth.userId) {
      go({ view: 'account' });
      return;
    }
    let cancelled = false;
    joinByCode(joinCode)
      .then((g) => {
        if (cancelled) return;
        clearJoin();
        go({ festivalId: g.festivalId, view: 'group' });
      })
      .catch((e) => {
        if (cancelled) return;
        clearJoin();
        setJoinError(explain(e));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joinCode, auth.userId, auth.loading]);

  useEffect(() => {
    if (auth.recoveryMode) go({ view: 'account' });
  }, [auth.recoveryMode, go]);

  // Залогіненому на екрані входу робити нічого.
  useEffect(() => {
    if (view === 'account' && auth.userId && !auth.recoveryMode && !joinCode) go({ view: 'settings' });
  }, [view, auth.userId, auth.recoveryMode, joinCode, go]);

  // Картка події належить конкретній програмі.
  useEffect(() => setSelected(null), [festivalId]);

  const rated = Object.keys(plan.ratings).length;
  const lastDay = days[days.length - 1];

  return (
    <div className="app">
      <header className="header no-print">
        <span className="header__logo">
          {meta.title} <b>{meta.edition}</b>
        </span>
        {PACKS.length > 1 && (
          <select
            className="group-select"
            value={festivalId}
            onChange={(e) => go({ festivalId: e.target.value, view: 'program', dayId: null })}
            aria-label="Подія"
          >
            {PACKS.map((p) => (
              <option key={p.meta.id} value={p.meta.id}>
                {p.meta.title} {p.meta.edition}
              </option>
            ))}
          </select>
        )}
        <nav className="header__nav" aria-label="Розділи">
          {TABS.map((t) => (
            <button
              key={t.id}
              className={`nav-btn ${view === t.id ? 'is-active' : ''}`}
              aria-current={view === t.id ? 'page' : undefined}
              onClick={() => go({ view: t.id })}
            >
              {t.label}
            </button>
          ))}
        </nav>
        <span className="header__progress" title="Скільки подій ви оцінили">
          оцінено {rated} із {program.ratable.length}
        </span>
        {auth.userId && groups.length > 1 && (
          <select
            className="group-select"
            value={group?.id ?? ''}
            onChange={(e) => setActiveGroupId(e.target.value || null)}
            aria-label="Активна група"
          >
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        )}
        {syncStatus !== 'local' && (
          <span className={`sync-dot sync-dot--${syncStatus}`} title={SYNC_TITLE[syncStatus]} role="status" aria-label={SYNC_TITLE[syncStatus]}>
            ●
          </span>
        )}
        <ThemeToggle />
        {auth.available &&
          (auth.userId ? (
            <button className="btn" onClick={() => go({ view: 'settings' })} title={auth.email ?? ''}>
              {auth.displayName || 'Акаунт'}
            </button>
          ) : (
            <button className="btn btn--primary" onClick={() => go({ view: 'account' })}>
              Увійти
            </button>
          ))}
      </header>

      {clock.phase !== 'live' && (
        <div className={`phase-banner phase-banner--${clock.phase} no-print`} role="status">
          {clock.phase === 'past'
            ? `Подія завершилась ${humanDate(lastDay.date)}. Програма й ваші оцінки лишаються як архів.`
            : clock.daysUntil === 0
              ? 'Починається сьогодні.'
              : `До початку — ${plural(clock.daysUntil, 'день', 'дні', 'днів')}. Саме час оцінити програму.`}
        </div>
      )}

      <main className={`main main--${view}`}>
        {view === 'program' && <ProgramView onOpen={setSelected} />}
        {view === 'summary' && <SummaryView onOpen={setSelected} />}
        {view === 'group' && <GroupView />}
        {view === 'export' && <ExportView />}
        {view === 'settings' && <SettingsView />}
        {view === 'account' && (
          <AuthView joinPending={!!joinCode} onDone={() => go({ view: joinCode ? 'group' : 'program' })} />
        )}
      </main>

      <footer className="footer no-print">
        {meta.official ? 'Офіційний' : 'Неофіційний'} планувальник · дані станом на {humanDate(meta.dataAsOf)} ·{' '}
        <a href={meta.sourceUrl} target="_blank" rel="noreferrer">
          офіційна програма
        </a>
      </footer>

      {selected && <SidePanel e={selected} onClose={() => setSelected(null)} />}

      {joinError && (
        <Modal title="Не вдалося приєднатися" onClose={() => setJoinError(null)}>
          <p className="modal__lead">{joinError}</p>
          <button className="btn" onClick={() => setJoinError(null)}>
            Зрозуміло
          </button>
        </Modal>
      )}
    </div>
  );
}
