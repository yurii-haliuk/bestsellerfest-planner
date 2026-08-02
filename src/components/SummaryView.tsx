import { useMemo, useState } from 'react';
import { agreement, findOverlaps } from '../lib/schedule';
import { DAYS, RATABLE_EVENTS, STAGE_BY_ID, dayLabel } from '../program';
import { useStore } from '../store';
import type { Agreement, Event, Rating } from '../types';
import { RATING_LABEL, RATING_WEIGHT } from '../types';
import { Badges, BothRatings } from './EventCard';

type FilterMode = 'both-yes' | 'any-yes' | 'no-double-no' | 'must' | 'disagree';

const FILTERS: { id: FilterMode; label: string }[] = [
  { id: 'both-yes', label: 'Обидва «Так+»' },
  { id: 'any-yes', label: 'Хтось «Так+»' },
  { id: 'no-double-no', label: 'Усе, крім подвійного «Ні»' },
  { id: 'must', label: 'Тільки маст-хеви' },
  { id: 'disagree', label: 'Тільки розбіжності' },
];

const AGREE_LABEL: Record<Agreement, string> = {
  agreed: 'згода',
  soft: 'м’яка розбіжність',
  conflict: 'конфлікт',
  pending: 'не всі оцінили',
};

export function SummaryView({ onOpen }: { onOpen: (e: Event) => void }) {
  const { ratings, revealed, setRevealed } = useStore();
  const [mode, setMode] = useState<FilterMode>('both-yes');
  const [compare, setCompare] = useState<[Event, Event] | null>(null);

  const rated = (p: 'yura' | 'dima', e: Event): Rating | null => ratings[p][e.id] ?? null;
  const w = (r: Rating | null) => (r ? RATING_WEIGHT[r] : -1);

  const bothWantIds = useMemo(
    () =>
      new Set(
        RATABLE_EVENTS.filter(
          (e) => w(rated('yura', e)) >= 2 && w(rated('dima', e)) >= 2,
        ).map((e) => e.id),
      ),
    [ratings],
  );

  const overlaps = useMemo(() => findOverlaps(RATABLE_EVENTS, bothWantIds), [bothWantIds]);
  const overlapIds = useMemo(() => {
    const m = new Map<string, Event[]>();
    for (const { a, b } of overlaps) {
      m.set(a.id, [...(m.get(a.id) ?? []), b]);
      m.set(b.id, [...(m.get(b.id) ?? []), a]);
    }
    return m;
  }, [overlaps]);

  const disagreements = useMemo(
    () =>
      RATABLE_EVENTS.filter((e) => {
        const ag = agreement(rated('yura', e), rated('dima', e));
        return ag === 'soft' || ag === 'conflict';
      }),
    [ratings],
  );

  if (!revealed) {
    return (
      <div className="summary-locked">
        <p>
          Зведення порівнює оцінки обох — у сліпому режимі воно закрите, щоб не
          підглядати. Коли обидва закінчите оцінювати, розкрийте оцінки.
        </p>
        <button className="btn btn--primary" onClick={() => setRevealed(true)}>
          Розкрити оцінки
        </button>
      </div>
    );
  }

  const passes = (e: Event): boolean => {
    const y = rated('yura', e);
    const d = rated('dima', e);
    switch (mode) {
      case 'both-yes':
        return w(y) >= 2 && w(d) >= 2;
      case 'any-yes':
        return w(y) >= 2 || w(d) >= 2;
      case 'no-double-no':
        return !(y === 'no' && d === 'no');
      case 'must':
        return y === 'must' || d === 'must';
      case 'disagree': {
        const ag = agreement(y, d);
        return ag === 'soft' || ag === 'conflict';
      }
    }
  };

  return (
    <div className="summary">
      <div className="summary__stats">
        <span>
          Обрано (обидва «Так+»): <strong>{bothWantIds.size}</strong>
        </span>
        <span className={overlaps.length ? 'stat--bad' : ''}>
          Накладки: <strong>{overlaps.length}</strong>
        </span>
        <span className={disagreements.length ? 'stat--warn' : ''}>
          Розбіжності: <strong>{disagreements.length}</strong>
        </span>
        <select value={mode} onChange={(e) => setMode(e.target.value as FilterMode)}>
          {FILTERS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>
      </div>

      {overlaps.length > 0 && (
        <div className="summary__overlaps">
          {overlaps.map(({ a, b }, i) => (
            <button key={i} className="overlap-line" onClick={() => setCompare([a, b])}>
              ⚠ {dayLabel(a.dayId)}, {a.start} — «{a.title}» перетинається з «{b.title}» (
              {b.start})
            </button>
          ))}
        </div>
      )}

      <div className="summary__days">
        {DAYS.map((d) => {
          const list = RATABLE_EVENTS.filter((e) => e.dayId === d.id && passes(e)).sort(
            (a, b) => a.startMin - b.startMin || a.stageId.localeCompare(b.stageId),
          );
          return (
            <div key={d.id} className="summary__day">
              <h3>
                {d.label} <small>{d.weekday}</small>
              </h3>
              {list.length === 0 && <p className="summary__empty">Нічого не підпадає під фільтр.</p>}
              {list.map((e) => {
                const ag = agreement(rated('yura', e), rated('dima', e));
                const ov = overlapIds.get(e.id);
                return (
                  <div
                    key={e.id}
                    className={`summary-row summary-row--${ag} ${ov ? 'summary-row--overlap' : ''}`}
                    onClick={() => onOpen(e)}
                  >
                    <span className="summary-row__time">{e.start}</span>
                    <span className="summary-row__body">
                      <span className="summary-row__title">
                        {e.title} <Badges e={e} />
                      </span>
                      <span className="summary-row__meta">
                        {STAGE_BY_ID.get(e.stageId)?.name} · {AGREE_LABEL[ag]}
                      </span>
                    </span>
                    <BothRatings e={e} />
                    {ov && (
                      <button
                        className="summary-row__ov"
                        title={`Накладка з: ${ov.map((x) => x.title).join('; ')}`}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setCompare([e, ov[0]]);
                        }}
                      >
                        ⚠
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>

      {compare && (
        <div className="compare-backdrop" onClick={() => setCompare(null)}>
          <div className="compare" onClick={(e) => e.stopPropagation()}>
            <div className="compare__head">
              <h3>Накладка — вирішіть, куди йдете</h3>
              <button className="side-panel__close" onClick={() => setCompare(null)}>
                ✕
              </button>
            </div>
            <div className="compare__cols">
              {compare.map((e) => (
                <div key={e.id} className="compare__col" onClick={() => onOpen(e)}>
                  <div className="summary-row__time">
                    {e.start}–{e.end} · {STAGE_BY_ID.get(e.stageId)?.name}
                  </div>
                  <strong>{e.title}</strong> <Badges e={e} />
                  {e.description && <p>{e.description}</p>}
                  {e.speakers.length > 0 && <p>{e.speakers.join(', ')}</p>}
                  <div className="compare__ratings">
                    Юра: {ratings.yura[e.id] ? RATING_LABEL[ratings.yura[e.id]] : '—'} · Діма:{' '}
                    {ratings.dima[e.id] ? RATING_LABEL[ratings.dima[e.id]] : '—'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
