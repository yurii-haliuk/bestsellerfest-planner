import { useEffect, useMemo, useState } from 'react';
import { eventsOfDay } from '../lib/program';
import { useNav } from '../nav';
import { useStore } from '../store';
import type { Event } from '../types';
import { activate, Badges, EventCard, MemberChips } from './EventCard';
import { RatingButtons } from './RatingButtons';
import { VisibilityPicker } from './VisibilityPicker';

// 1.9 px/хв → 30-хвилинний крок сітки = 57px (див. .stage-col__body у styles.css).
const PX_PER_MIN = 1.9;
const NARROW = '(max-width: 900px)';
type Mode = 'grid' | 'list';

const norm = (s: string) => s.toLocaleLowerCase('uk').replace(/[’'`ʼ]/g, '');

function matches(e: Event, q: string): boolean {
  if (!q) return true;
  const hay = norm([e.title, e.description ?? '', e.speakers.join(' '), e.moderator ?? ''].join(' '));
  return q.split(/\s+/).every((word) => hay.includes(word));
}

export function ProgramView({ onOpen }: { onOpen: (e: Event) => void }) {
  const { program, dayId, go, clock } = useNav();
  const { plan } = useStore();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [onlyFeatured, setOnlyFeatured] = useState(false);
  const [onlyUnrated, setOnlyUnrated] = useState(false);
  const [query, setQuery] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(() => !window.matchMedia(NARROW).matches);
  // На вузькому екрані сітка з десяти колонок нечитабельна — типово список.
  const [mode, setMode] = useState<Mode>(() =>
    window.matchMedia(NARROW).matches ? 'list' : 'grid',
  );
  useEffect(() => {
    const mq = window.matchMedia(NARROW);
    const onChange = () => mq.matches && setMode('list');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const q = norm(query.trim());
  const day = dayId ?? program.days[0].id;
  const events = useMemo(() => eventsOfDay(program, day), [program, day]);
  const passes = (e: Event) =>
    !(onlyFeatured && !e.isFeatured) && !(onlyUnrated && plan.ratings[e.id]) && matches(e, q);

  // Пошук шукає по всій програмі, а не лише в обраному дні.
  const elsewhere = useMemo(() => {
    if (!q) return [];
    return program.days
      .filter((d) => d.id !== day)
      .map((d) => ({
        day: d,
        count: program.ratable.filter((e) => e.dayId === d.id && matches(e, q)).length,
      }))
      .filter((x) => x.count > 0);
  }, [program, day, q]);

  const visibleStages = program.stages.filter((s) => !hidden.has(s.id));
  const gridHeight = (program.dayEndMin - program.dayStartMin) * PX_PER_MIN;
  const hours = Array.from(
    { length: Math.floor((program.dayEndMin - program.dayStartMin) / 60) + 1 },
    (_, i) => program.dayStartMin + i * 60,
  );
  const top = (min: number) => (min - program.dayStartMin) * PX_PER_MIN;
  const showNow =
    clock.phase === 'live' &&
    clock.todayId === day &&
    clock.nowMin >= program.dayStartMin &&
    clock.nowMin <= program.dayEndMin;

  const toggleStage = (id: string) =>
    setHidden((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const listed = events
    .filter((e) => !e.isBlock && !hidden.has(e.stageId) && passes(e))
    .sort((a, b) => a.startMin - b.startMin || a.stageId.localeCompare(b.stageId));
  const slots = [...new Set(listed.map((e) => e.start))];

  return (
    <div className="day-view">
      <div className="day-view__controls">
        <div className="day-view__row">
          <div className="day-tabs" role="tablist" aria-label="День">
            {program.days.map((d) => (
              <button
                key={d.id}
                role="tab"
                aria-selected={day === d.id}
                className={`day-tab ${day === d.id ? 'is-active' : ''}`}
                onClick={() => go({ dayId: d.id })}
              >
                {d.label} <small>{d.weekday}</small>
                {clock.todayId === d.id && <span className="today-dot" title="Сьогодні" />}
              </button>
            ))}
          </div>
          <input
            className="text-input search-input"
            type="search"
            placeholder="Пошук: назва, спікер, модератор…"
            aria-label="Пошук по програмі"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="mode-toggle" role="group" aria-label="Вигляд">
            {(['grid', 'list'] as Mode[]).map((m) => (
              <button
                key={m}
                className={`vis-chip ${mode === m ? 'is-active' : ''}`}
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
              >
                {m === 'grid' ? 'Сітка' : 'Список'}
              </button>
            ))}
          </div>
        </div>
        <details className="filters" open={filtersOpen} onToggle={(e) => setFiltersOpen(e.currentTarget.open)}>
          <summary>
            Фільтри
            {(hidden.size > 0 || onlyFeatured || onlyUnrated) && <span className="filters__on"> · увімкнено</span>}
          </summary>
          <div className="stage-filters">
            {program.stages.map((s) => (
              <label key={s.id} className={`stage-chip ${hidden.has(s.id) ? 'is-off' : ''}`}>
                <input type="checkbox" checked={!hidden.has(s.id)} onChange={() => toggleStage(s.id)} />
                {s.name}
              </label>
            ))}
          </div>
          <div className="flag-filters">
            {program.meta.featuredLabel && (
              <label>
                <input
                  type="checkbox"
                  checked={onlyFeatured}
                  onChange={(e) => setOnlyFeatured(e.target.checked)}
                />
                тільки {program.meta.featuredLabel}
              </label>
            )}
            <label>
              <input
                type="checkbox"
                checked={onlyUnrated}
                onChange={(e) => setOnlyUnrated(e.target.checked)}
              />
              тільки неоцінені
            </label>
          </div>
        </details>
        <VisibilityPicker />
        {q && (
          <p className="search-status" role="status">
            Знайдено в цьому дні: {listed.length}
            {elsewhere.map(({ day: d, count }) => (
              <button key={d.id} className="link-btn" onClick={() => go({ dayId: d.id })}>
                {d.label}: {count}
              </button>
            ))}
          </p>
        )}
      </div>

      {mode === 'grid' ? (
        <div className="timeline-wrap">
          <div className="timeline" style={{ height: gridHeight + 34 }}>
            <div className="timeline__axis">
              <div className="timeline__axis-head" />
              <div className="timeline__axis-body" style={{ height: gridHeight }}>
                {hours.map((m) => (
                  <span key={m} className="timeline__hour" style={{ top: top(m) }}>
                    {`${Math.floor(m / 60)}:00`}
                  </span>
                ))}
              </div>
            </div>
            {visibleStages.map((s) => (
              <div key={s.id} className={`stage-col stage-col--${s.type}`}>
                <div className="stage-col__head" title={s.name}>
                  {s.name}
                </div>
                <div className="stage-col__body" style={{ height: gridHeight }}>
                  {showNow && <div className="now-line" style={{ top: top(clock.nowMin) }} />}
                  {events
                    .filter((e) => e.stageId === s.id)
                    .map((e) =>
                      e.isBlock ? (
                        <div
                          key={e.id}
                          className={`block-bg block-bg--${s.type === 'fair' ? 'fair' : 'biz'}`}
                          style={{ top: top(e.startMin), height: e.durationMin * PX_PER_MIN }}
                        >
                          <span>
                            {e.title}
                            <br />
                            <small>
                              {e.start}–{e.end}
                              {e.description ? ` · ${e.description}` : ''}
                            </small>
                          </span>
                        </div>
                      ) : passes(e) ? (
                        <EventCard
                          key={e.id}
                          e={e}
                          onOpen={onOpen}
                          compact={e.durationMin <= 30}
                          style={{ top: top(e.startMin), height: e.durationMin * PX_PER_MIN }}
                        />
                      ) : null,
                    )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="agenda">
          {listed.length === 0 && <p className="summary__empty">Нічого не знайдено за цими фільтрами.</p>}
          {slots.map((slot) => (
            <section key={slot} className="agenda__slot">
              <h3 className="agenda__time">{slot}</h3>
              <div className="agenda__items">
                {listed
                  .filter((e) => e.start === slot)
                  .map((e) => (
                    <AgendaRow key={e.id} e={e} onOpen={onOpen} />
                  ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function AgendaRow({ e, onOpen }: { e: Event; onOpen: (e: Event) => void }) {
  const { program } = useNav();
  const { plan, rate } = useStore();
  const my = plan.ratings[e.id] ?? null;
  return (
    <div
      className={`agenda-row ${my ? `event-card--${my}` : ''}`}
      role="button"
      tabIndex={0}
      onClick={() => onOpen(e)}
      onKeyDown={activate(() => onOpen(e))}
    >
      <div className="agenda-row__meta">
        <span className="agenda-row__stage">{program.stageById.get(e.stageId)?.name}</span>
        <span>до {e.end}</span>
        <Badges e={e} />
        <MemberChips e={e} />
      </div>
      <div className="agenda-row__title">{e.title}</div>
      {e.speakers.length > 0 && <div className="agenda-row__speakers">{e.speakers.join(', ')}</div>}
      <RatingButtons value={my} onChange={(r) => rate(e.id, r)} size="lg" />
    </div>
  );
}
