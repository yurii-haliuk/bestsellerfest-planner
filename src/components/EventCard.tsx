import { useMemo } from 'react';
import { useStore } from '../store';
import type { Event, Member, PlanData } from '../types';
import { RATING_LABEL } from '../types';
import { RatingButtons } from './RatingButtons';

export function Badges({ e }: { e: Event }) {
  return (
    <>
      {e.isTop20 && <span className="badge badge--top" title="ТОП-20 BestsellerFest">★20</span>}
      {e.isOnline && <span className="badge badge--online" title="Зустріч онлайн">online</span>}
      {e.isPaid && <span className="badge badge--paid" title="Вхід за окремим квитком">₴ квиток</span>}
    </>
  );
}

export function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join('') || '?'
  );
}

/** Учасники, чиї оцінки зараз показуються (без мене). */
export function useVisibleOthers(): Member[] {
  const { members, visibility } = useStore();
  return useMemo(() => {
    if (visibility === 'mine') return [];
    const others = members.filter((m) => !m.isMe);
    if (visibility === 'all') return others;
    return others.filter((m) => visibility.includes(m.id));
  }, [members, visibility]);
}

/** Чипи оцінок видимих учасників для події. */
export function MemberChips({ e, plans }: { e: Event; plans: Record<string, PlanData> }) {
  const visible = useVisibleOthers();
  if (visible.length === 0) return null;
  return (
    <span className="both-ratings">
      {visible.map((m) => {
        const r = plans[m.id]?.ratings[e.id] ?? null;
        if (!r) return null;
        return (
          <span
            key={m.id}
            className={`who-chip who-chip--${r}`}
            title={`${m.name}: ${RATING_LABEL[r]}`}
          >
            {initials(m.name)}
          </span>
        );
      })}
    </span>
  );
}

export function EventCard({
  e,
  onOpen,
  style,
}: {
  e: Event;
  onOpen: (e: Event) => void;
  style?: React.CSSProperties;
}) {
  const { myPlan, rate, memberPlans } = useStore();
  const my = myPlan.ratings[e.id] ?? null;
  const isAuto = e.stageId.startsWith('auto');
  const title = isAuto ? e.title.replace(/^Автографи?: /, '') : e.title;

  return (
    <div
      className={`event-card ${my ? `event-card--${my}` : ''} ${isAuto ? 'event-card--auto' : ''}`}
      style={style}
      onClick={() => onOpen(e)}
      title={e.title}
    >
      <div className="event-card__head">
        <span className="event-card__time">{e.start}</span>
        <Badges e={e} />
        <MemberChips e={e} plans={memberPlans} />
      </div>
      <div className="event-card__title">{title}</div>
      {!isAuto && e.speakers.length > 0 && (
        <div className="event-card__speakers">{e.speakers.join(', ')}</div>
      )}
      <div className="event-card__rate">
        <RatingButtons value={my} onChange={(r) => rate(e.id, r)} />
      </div>
    </div>
  );
}
