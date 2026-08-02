import { useEffect, useMemo, useState } from 'react';
import { useAuth } from './auth';
import { AuthView } from './components/AuthView';
import { DayView } from './components/DayView';
import { ExportView } from './components/ExportView';
import { GroupView } from './components/GroupView';
import { SettingsView } from './components/SettingsView';
import { SidePanel } from './components/SidePanel';
import { SummaryView } from './components/SummaryView';
import { ThemeToggle } from './components/ThemeToggle';
import { RATABLE_TOTAL } from './program';
import { useStore } from './store';
import type { DayId, Event } from './types';

type View = 'day' | 'summary' | 'group' | 'export' | 'settings' | 'auth';

const VIEWS: { id: View; label: string }[] = [
  { id: 'day', label: 'День' },
  { id: 'summary', label: 'Зведення' },
  { id: 'group', label: 'Група' },
  { id: 'export', label: 'PDF' },
  { id: 'settings', label: 'Налаштування' },
];

export default function App() {
  const auth = useAuth();
  const {
    myPlan, activeGroup, groups, setActiveGroupId, syncStatus,
    pendingMigration, resolveMigration,
    joinCode, performJoin, dismissJoin,
  } = useStore();
  const [view, setView] = useState<View>('day');
  const [day, setDay] = useState<DayId>('d1');
  const [selected, setSelected] = useState<Event | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);

  const progress = useMemo(
    () => `оцінено ${Object.keys(myPlan.ratings).length} із ${RATABLE_TOTAL}`,
    [myPlan],
  );

  // Інвайт-лінк: залогінений — приєднуємо одразу; ні — ведемо на вхід.
  useEffect(() => {
    if (!joinCode || auth.loading) return;
    if (!auth.userId) {
      setView('auth');
      return;
    }
    performJoin().then((err) => {
      setJoinError(err);
      if (!err) setView('group');
    });
  }, [joinCode, auth.userId, auth.loading, performJoin]);

  useEffect(() => {
    if (auth.recoveryMode) setView('auth');
  }, [auth.recoveryMode]);

  return (
    <div className="app">
      <header className="header no-print">
        <span className="header__logo">
          BestsellerFest <b>2026</b>
        </span>
        <nav className="header__nav">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              className={`nav-btn ${view === v.id ? 'is-active' : ''}`}
              onClick={() => setView(v.id)}
            >
              {v.label}
            </button>
          ))}
        </nav>
        <span className="header__progress" title="Прогрес не розкриває змісту оцінок">
          {progress}
        </span>
        {auth.userId && groups.length > 1 && (
          <select
            className="group-select"
            value={activeGroup?.id ?? ''}
            onChange={(e) => setActiveGroupId(e.target.value || null)}
            title="Активна група"
          >
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        )}
        {auth.userId && activeGroup && (
          <span
            className={`sync-dot sync-dot--${syncStatus}`}
            title={
              syncStatus === 'ok'
                ? 'Синхронізовано'
                : syncStatus === 'syncing'
                  ? 'Синхронізація…'
                  : syncStatus === 'error'
                    ? 'Помилка синхронізації'
                    : 'Офлайн'
            }
          >
            ●
          </span>
        )}
        <ThemeToggle />
        {auth.available &&
          (auth.userId ? (
            <button className="btn" onClick={() => setView('settings')} title={auth.email ?? ''}>
              {auth.displayName || 'Акаунт'}
            </button>
          ) : (
            <button className="btn btn--primary" onClick={() => setView('auth')}>
              Увійти
            </button>
          ))}
      </header>

      <main className={`main main--${view}`}>
        {view === 'day' && <DayView day={day} setDay={setDay} onOpen={setSelected} />}
        {view === 'summary' && <SummaryView onOpen={setSelected} />}
        {view === 'group' && <GroupView onNeedAuth={() => setView('auth')} />}
        {view === 'export' && <ExportView />}
        {view === 'settings' && <SettingsView onNeedAuth={() => setView('auth')} />}
        {view === 'auth' &&
          (auth.userId && !auth.recoveryMode ? (
            <div className="summary-locked">
              <p>Ви вже увійшли як {auth.displayName || auth.email}.</p>
              <button className="btn" onClick={() => setView('day')}>
                До програми
              </button>
            </div>
          ) : (
            <AuthView joinPending={!!joinCode} onDone={() => setView(joinCode ? 'group' : 'day')} />
          ))}
      </main>

      {selected && <SidePanel e={selected} onClose={() => setSelected(null)} />}

      {pendingMigration && (
        <div className="compare-backdrop">
          <div className="compare">
            <h3>Локальні оцінки проти акаунта</h3>
            <p>
              У цьому браузері є оцінки ({Object.keys(myPlan.ratings).length} подій), які
              відрізняються від збережених у вашому акаунті. Які лишити?
            </p>
            <div className="settings__row">
              <button className="btn btn--primary" onClick={() => resolveMigration(true)}>
                Локальні → записати в акаунт
              </button>
              <button className="btn" onClick={() => resolveMigration(false)}>
                З акаунта → замінити локальні
              </button>
            </div>
          </div>
        </div>
      )}

      {joinError && (
        <div className="compare-backdrop" onClick={() => setJoinError(null)}>
          <div className="compare" onClick={(e) => e.stopPropagation()}>
            <h3>Не вдалося приєднатися</h3>
            <p>{joinError}</p>
            <button
              className="btn"
              onClick={() => {
                setJoinError(null);
                dismissJoin();
              }}
            >
              Зрозуміло
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
