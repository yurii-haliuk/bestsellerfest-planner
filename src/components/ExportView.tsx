import { useMemo, useState } from 'react';
import { isDisputed, passesThreshold, THRESHOLD_LABEL, wanters, type MemberPlan } from '../lib/group';
import { findOverlaps } from '../lib/schedule';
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
  extra,
}: {
  e: Event;
  opts: Options;
  overlapWith?: Event[];
  note?: string;
  extra?: string;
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
        {extra && <div className="p-event__detail">{extra}</div>}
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
  notes,
  extraFor,
}: {
  title: string;
  events: Event[];
  opts: Options;
  markOverlaps: boolean;
  notes?: Record<string, string>;
  extraFor?: (e: Event) => string | undefined;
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
                note={notes?.[e.id]}
                extra={extraFor ? extraFor(e) : undefined}
              />
            ))}
          </section>
        );
      })}
    </>
  );
}

export function ExportView() {
  const { myPlan, members, memberPlans, activeGroup, threshold } = useStore();
  const isGroup = !!activeGroup && members.length > 1;

  const [mine, setMine] = useState(true);
  const [common, setCommon] = useState(isGroup);
  const [perMember, setPerMember] = useState(false);
  const [disputes, setDisputes] = useState(isGroup);
  const [full, setFull] = useState(false);
  const [photos, setPhotos] = useState(true);
  const [descriptions, setDescriptions] = useState(true);
  const opts: Options = { photos, descriptions };

  const allPlans: MemberPlan[] = useMemo(() => {
    const meP: MemberPlan = { id: 'me', plan: myPlan };
    if (!isGroup) return [meP];
    return [
      meP,
      ...members
        .filter((m) => !m.isMe)
        .map((m) => ({ id: m.id, plan: memberPlans[m.id] ?? { ratings: {}, notes: {} } })),
    ];
  }, [myPlan, members, memberPlans, isGroup]);

  const nameOf = (planId: string) =>
    planId === 'me' ? 'Я' : members.find((m) => m.id === planId)?.name ?? '?';

  const yesPlus = (ratings: Record<string, Rating>) =>
    RATABLE_EVENTS.filter((e) => {
      const r = ratings[e.id];
      return r && RATING_WEIGHT[r] >= 2;
    });

  const myEvents = useMemo(() => yesPlus(myPlan.ratings), [myPlan]);
  const commonEvents = useMemo(
    () =>
      RATABLE_EVENTS.filter((e) =>
        passesThreshold(wanters(e.id, allPlans).length, allPlans.length, threshold),
      ),
    [allPlans, threshold],
  );
  const disputedEvents = useMemo(
    () => RATABLE_EVENTS.filter((e) => isDisputed(e.id, allPlans)),
    [allPlans],
  );
  const ratedByMe = useMemo(
    () => RATABLE_EVENTS.filter((e) => myPlan.ratings[e.id]),
    [myPlan],
  );

  const otherMembers = members.filter((m) => !m.isMe);

  return (
    <div className="export">
      <div className="export__controls no-print">
        <h3>Що друкуємо?</h3>
        <label>
          <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />
          Мій план («Так+») — {myEvents.length}
        </label>
        {isGroup && (
          <>
            <label>
              <input type="checkbox" checked={common} onChange={(e) => setCommon(e.target.checked)} />
              Спільний план групи ({THRESHOLD_LABEL[threshold].toLowerCase()}) — {commonEvents.length}
            </label>
            <label>
              <input
                type="checkbox"
                checked={perMember}
                onChange={(e) => setPerMember(e.target.checked)}
              />
              План кожного учасника окремо
            </label>
            <label>
              <input type="checkbox" checked={disputes} onChange={(e) => setDisputes(e.target.checked)} />
              Спірні місця — {disputedEvents.length}
            </label>
          </>
        )}
        <label>
          <input type="checkbox" checked={full} onChange={(e) => setFull(e.target.checked)} />
          Весь розклад із моїми позначками — {ratedByMe.length}
        </label>
        <hr />
        <label>
          <input type="checkbox" checked={photos} onChange={(e) => setPhotos(e.target.checked)} />
          Включити фото
        </label>
        <label>
          <input
            type="checkbox"
            checked={descriptions}
            onChange={(e) => setDescriptions(e.target.checked)}
          />
          Включити описи подій
        </label>
        <button className="btn btn--primary" onClick={() => window.print()}>
          Друк / Зберегти як PDF
        </button>
        <p className="export__hint">
          Формат сторінки — 100×177 мм (під екран телефона). У діалозі друку виберіть
          «Зберегти як PDF» і вимкніть колонтитули.
        </p>
      </div>

      <div className="print-root">
        {mine && (
          <PlanSection title="Мій план" events={myEvents} opts={opts} markOverlaps notes={myPlan.notes} />
        )}
        {isGroup && common && (
          <PlanSection
            title={`Спільний план · ${THRESHOLD_LABEL[threshold]}`}
            events={commonEvents}
            opts={opts}
            markOverlaps
            notes={myPlan.notes}
            extraFor={(e) => `Хочуть: ${wanters(e.id, allPlans).map(nameOf).join(', ')}`}
          />
        )}
        {isGroup &&
          perMember &&
          otherMembers.map((m) => (
            <PlanSection
              key={m.id}
              title={`План: ${m.name}`}
              events={yesPlus(memberPlans[m.id]?.ratings ?? {})}
              opts={opts}
              markOverlaps
              notes={memberPlans[m.id]?.notes}
            />
          ))}
        {isGroup && disputes && (
          <PlanSection
            title="Спірні місця"
            events={disputedEvents}
            opts={opts}
            markOverlaps={false}
            extraFor={(e) =>
              allPlans
                .map((p) => {
                  const r = p.plan.ratings[e.id];
                  return `${nameOf(p.id)}: ${r ? RATING_LABEL[r] : '—'}`;
                })
                .join(' · ')
            }
          />
        )}
        {full && (
          <PlanSection
            title="Весь розклад із моїми позначками"
            events={ratedByMe}
            opts={opts}
            markOverlaps={false}
            notes={myPlan.notes}
            extraFor={(e) => {
              const r = myPlan.ratings[e.id];
              return r ? `Моя оцінка: ${RATING_LABEL[r]}` : undefined;
            }}
          />
        )}
      </div>
    </div>
  );
}
