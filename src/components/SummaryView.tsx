import { useState } from 'react';
import { pendingCount, THRESHOLD_LABEL, wanters } from '../lib/group';
import { toTime } from '../lib/schedule';
import { plural } from '../lib/text';
import type { Cluster } from '../lib/route';
import { useSelection } from '../hooks';
import { useNav } from '../nav';
import { useGroupLens, useStore } from '../store';
import type { Event, Threshold } from '../types';
import { RATING_LABEL } from '../types';
import { activate, Badges, MemberChips } from './EventCard';
import { Modal } from './Modal';
import { RatingButtons } from './RatingButtons';
import { VisibilityPicker } from './VisibilityPicker';

type Tab = 'route' | 'chosen' | 'disputed';

export function SummaryView({ onOpen }: { onOpen: (e: Event) => void }) {
  const { program } = useNav();
  const { plan, rate, threshold, setThreshold } = useStore();
  const { isGroup, voters, hidden, nameOf } = useGroupLens();
  const { chosen, disputed, route } = useSelection();
  const [tab, setTab] = useState<Tab>('route');
  const [decide, setDecide] = useState<Cluster | null>(null);

  const skippedIds = new Set(route.skipped.map((e) => e.id));
  const undecidedIds = new Set(route.undecided.flatMap((c) => c.events.map((e) => e.id)));
  const list = tab === 'route' ? route.route : tab === 'chosen' ? chosen : disputed;
  // Модалка рішення живе на свіжих даних: оцінка змінилась — кластер міг зникнути.
  const liveCluster =
    decide && route.undecided.find((c) => c.events.some((e) => decide.events.some((d) => d.id === e.id)));

  const row = (e: Event) => {
    const want = wanters(e.id, voters);
    const pending = pendingCount(e.id, voters);
    const state = undecidedIds.has(e.id) ? 'undecided' : skippedIds.has(e.id) ? 'skipped' : '';
    return (
      <div
        key={e.id}
        className={`summary-row ${state ? `summary-row--${state}` : ''}`}
        role="button"
        tabIndex={0}
        onClick={() => onOpen(e)}
        onKeyDown={activate(() => onOpen(e))}
      >
        <span className="summary-row__time">{e.start}</span>
        <span className="summary-row__body">
          <span className="summary-row__title">
            {e.title} <Badges e={e} />
          </span>
          <span className="summary-row__meta">
            {program.stageById.get(e.stageId)?.name} · до {e.end}
            {isGroup &&
              ` · хочуть ${want.length} з ${voters.length}` +
                (pending > 0 ? ` · без оцінки: ${pending}` : '')}
            {state === 'skipped' && ' · поступається накладці'}
            {state === 'undecided' && ' · накладка без рішення'}
          </span>
        </span>
        <MemberChips e={e} />
      </div>
    );
  };

  return (
    <div className="summary">
      <div className="summary__stats">
        <span>
          {isGroup ? 'Спільних' : 'Обраних'}: <strong>{chosen.length}</strong>
        </span>
        <span>
          У маршруті: <strong>{route.route.length}</strong>
        </span>
        <span className={route.undecided.length ? 'stat--bad' : ''}>
          Чекають рішення: <strong>{route.undecided.length}</strong>
        </span>
        {isGroup && (
          <span className={disputed.length ? 'stat--warn' : ''}>
            Спірні: <strong>{disputed.length}</strong>
          </span>
        )}
        {isGroup && (
          <select
            value={threshold}
            onChange={(e) => setThreshold(e.target.value as Threshold)}
            aria-label="Яку подію вважати спільною"
          >
            {(Object.keys(THRESHOLD_LABEL) as Threshold[]).map((t) => (
              <option key={t} value={t}>
                {THRESHOLD_LABEL[t]}
              </option>
            ))}
          </select>
        )}
      </div>

      {isGroup && hidden.length > 0 && (
        <p className="notice">
          {hidden.map((m) => m.name).join(', ')} —{' '}
          {hidden.length === 1 ? 'ще не відкрив(ла) оцінки групі' : 'ще не відкрили оцінки групі'}.
          Зведення рахується з тих, хто відкрив ({voters.length}), тож може змінитися.
        </p>
      )}

      <div className="summary__tabs">
        <div className="day-tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'route'} className={`day-tab ${tab === 'route' ? 'is-active' : ''}`} onClick={() => setTab('route')}>
            Маршрут
          </button>
          <button role="tab" aria-selected={tab === 'chosen'} className={`day-tab ${tab === 'chosen' ? 'is-active' : ''}`} onClick={() => setTab('chosen')}>
            {isGroup ? 'Усі спільні' : 'Усе обране'}
          </button>
          {isGroup && (
            <button role="tab" aria-selected={tab === 'disputed'} className={`day-tab ${tab === 'disputed' ? 'is-active' : ''}`} onClick={() => setTab('disputed')}>
              Спірні
            </button>
          )}
        </div>
        <VisibilityPicker />
      </div>

      {tab === 'route' && (
        <p className="summary__lead">
          Маршрут — це обране без накладок. Де події перетинаються, лишається та, яку хочуть
          сильніше («маст-хев» важить більше за «так»). Якщо бажання рівні — вирішуєте ви.
        </p>
      )}

      {tab === 'route' && route.undecided.length > 0 && (
        <div className="summary__overlaps">
          {route.undecided.map((c) => (
            <button key={c.events[0].id} className="overlap-line" onClick={() => setDecide(c)}>
              <strong>
                {program.days.find((d) => d.id === c.dayId)?.label}, {toTime(c.startMin)}–{toTime(c.endMin)}
              </strong>{' '}
              — {plural(c.events.length, 'подія', 'події', 'подій')} одночасно, бажання рівні: {c.events.map((e) => `«${e.title}»`).join(' · ')}
            </button>
          ))}
        </div>
      )}

      <div className="summary__days">
        {program.days.map((d) => {
          const dayList = list
            .filter((e) => e.dayId === d.id)
            .sort((a, b) => a.startMin - b.startMin || a.stageId.localeCompare(b.stageId));
          const skipped = tab === 'route' ? route.skipped.filter((e) => e.dayId === d.id) : [];
          return (
            <div key={d.id} className="summary__day">
              <h3>
                {d.label} <small>{d.weekday}</small>
              </h3>
              {dayList.length === 0 && <p className="summary__empty">Порожньо.</p>}
              {dayList.map(row)}
              {skipped.length > 0 && (
                <details className="summary__skipped">
                  <summary>Не влізло через накладки: {skipped.length}</summary>
                  {skipped.map(row)}
                </details>
              )}
            </div>
          );
        })}
      </div>

      {liveCluster && (
        <Modal title="Накладка: куди йдете?" onClose={() => setDecide(null)} wide>
          <p className="modal__lead">
            Ці події перетинаються, і хочуть їх однаково. Підвищте оцінку тієї, на яку йдете
            (або знизьте іншу) — маршрут перерахується сам.
          </p>
          <div className="compare__cols">
            {liveCluster.events.map((e) => (
              <div key={e.id} className="compare__col">
                <div className="summary-row__time">
                  {e.start}–{e.end} · {program.stageById.get(e.stageId)?.name}
                </div>
                <strong>{e.title}</strong> <Badges e={e} />
                {e.description && <p>{e.description}</p>}
                {e.speakers.length > 0 && <p>{e.speakers.join(', ')}</p>}
                {isGroup && (
                  <div className="compare__ratings">
                    {voters
                      .map((v) => {
                        const r = v.ratings[e.id];
                        return r ? `${nameOf(v.id)}: ${RATING_LABEL[r]}` : null;
                      })
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
                <div className="compare__rate">
                  <RatingButtons value={plan.ratings[e.id] ?? null} onChange={(r) => rate(e.id, r)} size="lg" />
                </div>
              </div>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
