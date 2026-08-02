import { useMemo, useState } from 'react';
import { DAY_END_MIN, DAY_START_MIN } from '../lib/schedule';
import { DAYS, STAGES, eventsOfDay } from '../program';
import { useStore } from '../store';
import type { DayId, Event } from '../types';
import { EventCard } from './EventCard';
import { VisibilityPicker } from './VisibilityPicker';

// 1.9 px/хв → 30-хвилинний крок сітки = 57px (див. .stage-col__body у styles.css).
// Масштаб підібраний під серифний шрифт карток, щоб назви не обрізались.
const PX_PER_MIN = 1.9;
const HOURS = Array.from(
  { length: (DAY_END_MIN - DAY_START_MIN) / 60 + 1 },
  (_, i) => DAY_START_MIN + i * 60,
);

function top(e: Event) {
  return (e.startMin - DAY_START_MIN) * PX_PER_MIN;
}
function height(e: Event) {
  return e.durationMin * PX_PER_MIN;
}

export function DayView({
  day,
  setDay,
  onOpen,
}: {
  day: DayId;
  setDay: (d: DayId) => void;
  onOpen: (e: Event) => void;
}) {
  const { myPlan } = useStore();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [onlyTop, setOnlyTop] = useState(false);
  const [onlyUnrated, setOnlyUnrated] = useState(false);

  const events = useMemo(() => eventsOfDay(day), [day]);
  const gridHeight = (DAY_END_MIN - DAY_START_MIN) * PX_PER_MIN;
  const visibleStages = STAGES.filter((s) => !hidden.has(s.id));

  const toggleStage = (id: string) =>
    setHidden((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const passes = (e: Event) => {
    if (onlyTop && !e.isTop20) return false;
    if (onlyUnrated && myPlan.ratings[e.id]) return false;
    return true;
  };

  return (
    <div className="day-view">
      <div className="day-view__controls">
        <div className="day-tabs">
          {DAYS.map((d) => (
            <button
              key={d.id}
              className={`day-tab ${day === d.id ? 'is-active' : ''}`}
              onClick={() => setDay(d.id as DayId)}
            >
              {d.label} <small>{d.weekday}</small>
            </button>
          ))}
        </div>
        <div className="stage-filters">
          {STAGES.map((s) => (
            <label key={s.id} className={`stage-chip ${hidden.has(s.id) ? 'is-off' : ''}`}>
              <input
                type="checkbox"
                checked={!hidden.has(s.id)}
                onChange={() => toggleStage(s.id)}
              />
              {s.name}
            </label>
          ))}
        </div>
        <div className="flag-filters">
          <label>
            <input type="checkbox" checked={onlyTop} onChange={(e) => setOnlyTop(e.target.checked)} />
            тільки ТОП-20
          </label>
          <label>
            <input
              type="checkbox"
              checked={onlyUnrated}
              onChange={(e) => setOnlyUnrated(e.target.checked)}
            />
            тільки неоцінені
          </label>
        </div>
        <VisibilityPicker />
      </div>

      <div className="timeline-wrap">
        <div className="timeline" style={{ height: gridHeight + 28 }}>
          <div className="timeline__axis">
            <div className="timeline__axis-head" />
            <div className="timeline__axis-body" style={{ height: gridHeight }}>
              {HOURS.map((m) => (
                <span
                  key={m}
                  className="timeline__hour"
                  style={{ top: (m - DAY_START_MIN) * PX_PER_MIN }}
                >
                  {`${Math.floor(m / 60)}:00`}
                </span>
              ))}
            </div>
          </div>
          {visibleStages.map((s) => {
            const stageEvents = events.filter((e) => e.stageId === s.id);
            return (
              <div key={s.id} className={`stage-col stage-col--${s.type}`}>
                <div className="stage-col__head">{s.name}</div>
                <div className="stage-col__body" style={{ height: gridHeight }}>
                  {stageEvents.map((e) =>
                    e.isBlock ? (
                      <div
                        key={e.id}
                        className={`block-bg block-bg--${s.type === 'fair' ? 'fair' : 'biz'}`}
                        style={{ top: top(e), height: height(e) }}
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
                        style={{ top: top(e), height: height(e) }}
                      />
                    ) : null,
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
