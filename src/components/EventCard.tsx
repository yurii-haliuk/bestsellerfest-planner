import { useStore } from '../store';
import type { Event } from '../types';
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

/** Кольорові чипи обох оцінок — тільки в режимі розкриття. */
export function BothRatings({ e, compact = false }: { e: Event; compact?: boolean }) {
  const { revealed, ratings } = useStore();
  if (!revealed) return null;
  const y = ratings.yura[e.id] ?? null;
  const d = ratings.dima[e.id] ?? null;
  return (
    <span className="both-ratings">
      <span className={`who-chip who-chip--${y ?? 'none'}`} title={`Юра: ${y ? RATING_LABEL[y] : 'не оцінено'}`}>
        Ю{!compact && y ? `·${RATING_LABEL[y]}` : ''}
      </span>
      <span className={`who-chip who-chip--${d ?? 'none'}`} title={`Діма: ${d ? RATING_LABEL[d] : 'не оцінено'}`}>
        Д{!compact && d ? `·${RATING_LABEL[d]}` : ''}
      </span>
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
  const { profile, ratings, rate } = useStore();
  const my = ratings[profile][e.id] ?? null;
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
        <BothRatings e={e} compact />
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
