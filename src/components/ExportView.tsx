import { useState } from 'react';
import { wanters } from '../lib/group';
import { downloadFile } from '../lib/download';
import { buildIcs } from '../lib/ics';
import { overlapClusters } from '../lib/route';
import { plural } from '../lib/text';
import { useSelection } from '../hooks';
import { useNav } from '../nav';
import { useGroupLens, useStore } from '../store';
import type { Event, Ratings } from '../types';
import { RATING_LABEL, RATING_WEIGHT } from '../types';
import { Icon } from './Icon';

function PrintEvent({ e, note, extra, clash }: { e: Event; note?: string; extra?: string; clash?: Event[] }) {
  const { program } = useNav();
  const { featuredLabel } = program.meta;
  return (
    <div className={`p-event ${clash?.length ? 'p-event--overlap' : ''}`}>
      <div className="p-event__body">
        <div className="p-event__time">
          {e.start}–{e.end} · {program.stageById.get(e.stageId)?.name}
          {e.isFeatured && featuredLabel ? ` · ${featuredLabel}` : ''}
          {e.isOnline ? ' · онлайн' : ''}
          {e.isPaid ? ' · окремий квиток' : ''}
        </div>
        <div className="p-event__title">{e.title}</div>
        {e.speakers.length > 0 && <div className="p-event__detail">{e.speakers.join(', ')}</div>}
        {e.moderator && <div className="p-event__detail">Модерує: {e.moderator}</div>}
        {extra && <div className="p-event__detail">{extra}</div>}
        {note && (
          <div className="p-event__note">
            <Icon name="note" size={11} /> {note}
          </div>
        )}
        {clash && clash.length > 0 && (
          <div className="p-event__overlap">
            <Icon name="alert" size={11} /> Накладка з: {clash.map((o) => `«${o.title}» (${o.start})`).join('; ')}
          </div>
        )}
      </div>
    </div>
  );
}

function PlanSection({
  title,
  events,
  descriptions,
  notes,
  extraFor,
}: {
  title: string;
  events: Event[];
  descriptions: boolean;
  notes?: Record<string, string>;
  extraFor?: (e: Event) => string | undefined;
}) {
  const { program } = useNav();
  const clashes = new Map<string, Event[]>();
  for (const c of overlapClusters(events))
    for (const e of c.events)
      clashes.set(e.id, c.events.filter((o) => o.id !== e.id && o.startMin < e.endMin && e.startMin < o.endMin));
  return (
    <>
      {program.days.map((d) => {
        const list = events
          .filter((e) => e.dayId === d.id)
          .sort((a, b) => a.startMin - b.startMin || a.stageId.localeCompare(b.stageId));
        if (list.length === 0) return null;
        return (
          <section key={d.id} className="p-page">
            <h1 className="p-title">{title}</h1>
            <h2 className="p-day">
              {program.meta.title} {program.meta.edition} · {d.label}, {d.weekday}
            </h2>
            {list.map((e) => (
              <PrintEvent
                key={e.id}
                e={e}
                note={notes?.[e.id]}
                clash={clashes.get(e.id)}
                extra={[descriptions ? e.description : undefined, extraFor?.(e)].filter(Boolean).join(' · ') || undefined}
              />
            ))}
          </section>
        );
      })}
    </>
  );
}

const yesPlus = (events: Event[], ratings: Ratings) =>
  events.filter((e) => {
    const r = ratings[e.id];
    return r && RATING_WEIGHT[r] >= 2;
  });

export function ExportView() {
  const { program } = useNav();
  const { plan } = useStore();
  const { isGroup, voters, sharing, nameOf } = useGroupLens();
  const { chosen, disputed, route } = useSelection();

  const [showRoute, setShowRoute] = useState(true);
  const [showChosen, setShowChosen] = useState(false);
  const [showMine, setShowMine] = useState(false);
  const [perMember, setPerMember] = useState(false);
  const [showDisputes, setShowDisputes] = useState(false);
  const [descriptions, setDescriptions] = useState(true);
  const [reminder, setReminder] = useState(true);

  const mine = yesPlus(program.ratable, plan.ratings);
  const who = (e: Event) =>
    isGroup ? `Хочуть: ${wanters(e.id, voters).map(nameOf).join(', ')}` : undefined;
  const base = `${program.meta.id}`;

  const saveIcs = (events: Event[], suffix: string) =>
    downloadFile(
      `${base}-${suffix}.ics`,
      buildIcs(program, events, { notes: plan.notes, reminderMin: reminder ? 15 : 0 }),
      'text/calendar;charset=utf-8',
    );

  return (
    <div className="export">
      <div className="export__controls no-print">
        <h3>У календар</h3>
        <p className="export__hint">
          Файл .ics відкривається в Google, Apple та Outlook-календарях: події стануть у ваш
          розклад із місцем і нотатками. Повторний імпорт оновлює події, а не дублює.
        </p>
        <label>
          <input type="checkbox" checked={reminder} onChange={(e) => setReminder(e.target.checked)} />
          Нагадування за 15 хв
        </label>
        <button className="btn btn--primary" disabled={route.route.length === 0} onClick={() => saveIcs(route.route, 'route')}>
          Маршрут у календар — {route.route.length}
        </button>
        <button className="btn" disabled={chosen.length === 0} onClick={() => saveIcs(chosen, 'all')}>
          Усе обране (з накладками) — {chosen.length}
        </button>
        {route.undecided.length > 0 && (
          <p className="export__hint">
            Поза маршрутом — {plural(route.undecided.length, 'накладка', 'накладки', 'накладок')} без рішення: розв’яжіть їх у «Зведенні».
          </p>
        )}

        <hr />
        <h3>PDF для телефона</h3>
        <label>
          <input type="checkbox" checked={showRoute} onChange={(e) => setShowRoute(e.target.checked)} />
          Маршрут — {route.route.length}
        </label>
        <label>
          <input type="checkbox" checked={showChosen} onChange={(e) => setShowChosen(e.target.checked)} />
          {isGroup ? 'Усі спільні' : 'Усе обране'} — {chosen.length}
        </label>
        {isGroup && (
          <>
            <label>
              <input type="checkbox" checked={showMine} onChange={(e) => setShowMine(e.target.checked)} />
              Лише мої «Так+» — {mine.length}
            </label>
            <label>
              <input type="checkbox" checked={perMember} disabled={sharing.length === 0} onChange={(e) => setPerMember(e.target.checked)} />
              План кожного, хто відкрив оцінки — {sharing.length}
            </label>
            <label>
              <input type="checkbox" checked={showDisputes} onChange={(e) => setShowDisputes(e.target.checked)} />
              Спірні місця — {disputed.length}
            </label>
          </>
        )}
        <label>
          <input type="checkbox" checked={descriptions} onChange={(e) => setDescriptions(e.target.checked)} />
          З описами подій
        </label>
        <button className="btn btn--primary" onClick={() => window.print()}>
          Друк / Зберегти як PDF
        </button>
        <p className="export__hint">
          Сторінка 100×177 мм — під екран телефона. У діалозі друку виберіть «Зберегти як PDF» і
          вимкніть колонтитули.
        </p>
      </div>

      <div className="print-root">
        {showRoute && (
          <PlanSection title="Маршрут" events={route.route} descriptions={descriptions} notes={plan.notes} extraFor={who} />
        )}
        {showChosen && (
          <PlanSection
            title={isGroup ? 'Усі спільні події' : 'Усе обране'}
            events={chosen}
            descriptions={descriptions}
            notes={plan.notes}
            extraFor={who}
          />
        )}
        {isGroup && showMine && (
          <PlanSection title="Мої «Так+»" events={mine} descriptions={descriptions} notes={plan.notes} />
        )}
        {isGroup &&
          perMember &&
          sharing.map((m) => (
            <PlanSection
              key={m.id}
              title={`План: ${m.name}`}
              events={yesPlus(program.ratable, m.ratings ?? {})}
              descriptions={descriptions}
            />
          ))}
        {isGroup && showDisputes && (
          <PlanSection
            title="Спірні місця"
            events={disputed}
            descriptions={false}
            extraFor={(e) =>
              voters
                .map((v) => `${nameOf(v.id)}: ${v.ratings[e.id] ? RATING_LABEL[v.ratings[e.id]] : '—'}`)
                .join(' · ')
            }
          />
        )}
      </div>
    </div>
  );
}
