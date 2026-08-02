import { useMemo, useState } from 'react';
import { DayView } from './components/DayView';
import { ExportView } from './components/ExportView';
import { SettingsView } from './components/SettingsView';
import { SidePanel } from './components/SidePanel';
import { SummaryView } from './components/SummaryView';
import { RATABLE_TOTAL } from './program';
import { useStore } from './store';
import type { DayId, Event, ProfileId } from './types';
import { PROFILE_LABEL } from './types';

type View = 'day' | 'summary' | 'export' | 'settings';

const VIEWS: { id: View; label: string }[] = [
  { id: 'day', label: 'День' },
  { id: 'summary', label: 'Зведення' },
  { id: 'export', label: 'PDF' },
  { id: 'settings', label: 'Налаштування' },
];

export default function App() {
  const { profile, setProfile, revealed, setRevealed, ratings, room, syncStatus } = useStore();
  const [view, setView] = useState<View>('day');
  const [day, setDay] = useState<DayId>('d1');
  const [selected, setSelected] = useState<Event | null>(null);

  const progress = useMemo(
    () =>
      `Юра оцінив ${Object.keys(ratings.yura).length} із ${RATABLE_TOTAL} · Діма ${Object.keys(ratings.dima).length} із ${RATABLE_TOTAL}`,
    [ratings],
  );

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
        <span className="header__progress" title="Прогрес оцінювання — видно завжди, зміст оцінок він не розкриває">
          {progress}
        </span>
        {room && (
          <span
            className={`sync-dot sync-dot--${syncStatus}`}
            title={
              syncStatus === 'ok'
                ? 'Онлайн-кімната: синхронізовано'
                : syncStatus === 'syncing'
                  ? 'Онлайн-кімната: синхронізація…'
                  : 'Онлайн-кімната: помилка синхронізації'
            }
          >
            ●
          </span>
        )}
        <div className="header__profile">
          <span className="header__who">Оцінює:</span>
          {(['yura', 'dima'] as ProfileId[]).map((p) => (
            <button
              key={p}
              className={`profile-btn profile-btn--${p} ${profile === p ? 'is-active' : ''}`}
              onClick={() => setProfile(p)}
            >
              {PROFILE_LABEL[p]}
            </button>
          ))}
          <button
            className={`btn reveal-btn ${revealed ? 'is-on' : ''}`}
            onClick={() => setRevealed(!revealed)}
            title="Сліпий режим: кожен бачить лише свої оцінки, доки не розкрито"
          >
            {revealed ? '👁 Оцінки розкрито' : '🙈 Розкрити оцінки'}
          </button>
        </div>
      </header>

      <main className={`main main--${view}`}>
        {view === 'day' && <DayView day={day} setDay={setDay} onOpen={setSelected} />}
        {view === 'summary' && <SummaryView onOpen={setSelected} />}
        {view === 'export' && <ExportView />}
        {view === 'settings' && <SettingsView />}
      </main>

      {selected && <SidePanel e={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
