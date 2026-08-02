import { useMemo, useState } from 'react';
import { agreement, findOverlaps } from '../lib/schedule';
import { DAYS, RATABLE_EVENTS, STAGE_BY_ID } from '../program';
import { useStore } from '../store';
import { useTop20 } from '../top20';
import type { Event, Rating } from '../types';
import { RATING_LABEL, RATING_WEIGHT } from '../types';
import { AuthorPhoto } from './AuthorPhoto';

interface Options {
  photos: boolean;
  descriptions: boolean;
}

function PrintEvent({
  e,
  opts,
  overlapWith,
  note,
}: {
  e: Event;
  opts: Options;
  overlapWith?: Event[];
  note?: string;
}) {
  const { bySlug } = useTop20();
  const author = e.authorSlugs.map((s) => bySlug.get(s)).find(Boolean);
  return (
    <div className={`p-event ${overlapWith?.length ? 'p-event--overlap' : ''}`}>
      {opts.photos && author && (
        <div className="p-event__photo">
          <AuthorPhoto name={author.name} photo={author.photo} size={56} />
        </div>
      )}
      <div className="p-event__body">
        <div className="p-event__time">
          {e.start}–{e.end} · {STAGE_BY_ID.get(e.stageId)?.name}
          {e.isTop20 ? ' · ★ТОП-20' : ''}
          {e.isOnline ? ' · онлайн' : ''}
          {e.isPaid ? ' · окремий квиток' : ''}
        </div>
        <div className="p-event__title">{e.title}</div>
        {e.speakers.length > 0 && <div className="p-event__detail">{e.speakers.join(', ')}</div>}
        {e.moderator && <div className="p-event__detail">Модерує: {e.moderator}</div>}
        {opts.descriptions && e.description && (
          <div className="p-event__detail">{e.description}</div>
        )}
        {note && <div className="p-event__note">✎ {note}</div>}
        {overlapWith && overlapWith.length > 0 && (
          <div className="p-event__overlap">
            ⚠ Накладка з: {overlapWith.map((o) => `«${o.title}» (${o.start})`).join('; ')}
          </div>
        )}
      </div>
    </div>
  );
}

function PlanSection({
  title,
  events,
  opts,
  markOverlaps,
  annotate,
  notes,
}: {
  title: string;
  events: Event[];
  opts: Options;
  markOverlaps: boolean;
  annotate?: (e: Event) => string | undefined;
  notes?: Record<string, string>;
}) {
  const ids = new Set(events.map((e) => e.id));
  const overlapMap = useMemo(() => {
    if (!markOverlaps) return new Map<string, Event[]>();
    const m = new Map<string, Event[]>();
    for (const { a, b } of findOverlaps(events, ids)) {
      m.set(a.id, [...(m.get(a.id) ?? []), b]);
      m.set(b.id, [...(m.get(b.id) ?? []), a]);
    }
    return m;
  }, [events, markOverlaps]);

  return (
    <>
      {DAYS.map((d) => {
        const list = events
          .filter((e) => e.dayId === d.id)
          .sort((a, b) => a.startMin - b.startMin || a.stageId.localeCompare(b.stageId));
        if (list.length === 0) return null;
        return (
          <section key={d.id} className="p-page">
            <h1 className="p-title">{title}</h1>
            <h2 className="p-day">
              {d.label} · {d.weekday}
            </h2>
            {list.map((e) => (
              <PrintEvent
                key={e.id}
                e={e}
                opts={opts}
                overlapWith={overlapMap.get(e.id)}
                note={annotate ? annotate(e) : notes?.[e.id]}
              />
            ))}
          </section>
        );
      })}
    </>
  );
}

export function ExportView() {
  const { ratings, revealed, notes } = useStore();
  const [joint, setJoint] = useState(true);
  const [planYura, setPlanYura] = useState(false);
  const [planDima, setPlanDima] = useState(false);
  const [disputes, setDisputes] = useState(true);
  const [full, setFull] = useState(false);
  const [photos, setPhotos] = useState(true);
  const [descriptions, setDescriptions] = useState(true);
  const opts: Options = { photos, descriptions };

  const w = (r: Rating | null | undefined) => (r ? RATING_WEIGHT[r] : -1);
  const yesPlus = (p: 'yura' | 'dima') =>
    RATABLE_EVENTS.filter((e) => w(ratings[p][e.id]) >= 2);
  const jointEvents = useMemo(
    () => RATABLE_EVENTS.filter((e) => w(ratings.yura[e.id]) >= 2 && w(ratings.dima[e.id]) >= 2),
    [ratings],
  );
  const disputeEvents = useMemo(
    () =>
      RATABLE_EVENTS.filter((e) => {
        const ag = agreement(ratings.yura[e.id] ?? null, ratings.dima[e.id] ?? null);
        return ag === 'soft' || ag === 'conflict';
      }),
    [ratings],
  );
  const ratedAny = useMemo(
    () => RATABLE_EVENTS.filter((e) => ratings.yura[e.id] || ratings.dima[e.id]),
    [ratings],
  );

  const marks = (e: Event) => {
    const y = ratings.yura[e.id];
    const d = ratings.dima[e.id];
    return `Юра: ${y ? RATING_LABEL[y] : '—'} · Діма: ${d ? RATING_LABEL[d] : '—'}`;
  };

  return (
    <div className="export">
      <div className="export__controls no-print">
        <h3>Що друкуємо?</h3>
        {!revealed && (
          <p className="export__hint">
            Оцінки зараз у сліпому режимі — спільні секції все одно використовують оцінки обох.
          </p>
        )}
        <label><input type="checkbox" checked={joint} onChange={(e) => setJoint(e.target.checked)} /> Спільний план (обидва «Так+») — {jointEvents.length} подій</label>
        <label><input type="checkbox" checked={planYura} onChange={(e) => setPlanYura(e.target.checked)} /> Окремо план Юри — {yesPlus('yura').length}</label>
        <label><input type="checkbox" checked={planDima} onChange={(e) => setPlanDima(e.target.checked)} /> Окремо план Діми — {yesPlus('dima').length}</label>
        <label><input type="checkbox" checked={disputes} onChange={(e) => setDisputes(e.target.checked)} /> Спірні місця та накладки — {disputeEvents.length}</label>
        <label><input type="checkbox" checked={full} onChange={(e) => setFull(e.target.checked)} /> Весь розклад із позначками — {ratedAny.length}</label>
        <hr />
        <label><input type="checkbox" checked={photos} onChange={(e) => setPhotos(e.target.checked)} /> Включити фото</label>
        <label><input type="checkbox" checked={descriptions} onChange={(e) => setDescriptions(e.target.checked)} /> Включити описи подій</label>
        <button className="btn btn--primary" onClick={() => window.print()}>
          Друк / Зберегти як PDF
        </button>
        <p className="export__hint">
          Формат сторінки — 100×177 мм (під екран телефона). У діалозі друку виберіть
          «Зберегти як PDF» і вимкніть верхні/нижні колонтитули.
        </p>
      </div>

      <div className="print-root">
        {joint && (
          <PlanSection
            title="Спільний план"
            events={jointEvents}
            opts={opts}
            markOverlaps
            notes={{ ...notes.dima, ...notes.yura }}
          />
        )}
        {planYura && (
          <PlanSection title="План Юри" events={yesPlus('yura')} opts={opts} markOverlaps notes={notes.yura} />
        )}
        {planDima && (
          <PlanSection title="План Діми" events={yesPlus('dima')} opts={opts} markOverlaps notes={notes.dima} />
        )}
        {disputes && (
          <PlanSection
            title="Спірні місця"
            events={disputeEvents}
            opts={opts}
            markOverlaps={false}
            annotate={marks}
          />
        )}
        {full && (
          <PlanSection
            title="Весь розклад із позначками"
            events={ratedAny}
            opts={opts}
            markOverlaps={false}
            annotate={marks}
          />
        )}
      </div>
    </div>
  );
}
