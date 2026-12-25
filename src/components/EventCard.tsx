import { useNav } from '../nav';
import { useGroupLens, useStore } from '../store';
import type { Event } from '../types';
import { RATING_LABEL } from '../types';
import { Icon } from './Icon';
import { RatingButtons } from './RatingButtons';

export function Badges({ e }: { e: Event }) {
  const { program } = useNav();
  const { featuredLabel, featuredTitle } = program.meta;
  return (
    <>
      {e.isFeatured && featuredLabel && (
        <span className="badge badge--top" title={featuredTitle ?? featuredLabel}>
          <Icon name="star" size={9} filled /> {featuredLabel}
        </span>
      )}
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

/** Чипи оцінок учасників, які відкрили їх групі й обрані у фільтрі. */
export function MemberChips({ e }: { e: Event }) {
  const { visible } = useGroupLens();
  if (visible.length === 0) return null;
  return (
    <span className="both-ratings">
      {visible.map((m) => {
        const r = m.ratings?.[e.id];
        if (!r) return null;
        return (
          <span key={m.id} className={`who-chip who-chip--${r}`} title={`${m.name}: ${RATING_LABEL[r]}`}>
            {initials(m.name)}
          </span>
        );
      })}
    </span>
  );
}

/** Enter/пробіл на картці відкривають її так само, як клік. */
export const activate = (fn: () => void) => (ev: React.KeyboardEvent) => {
  if (ev.key === 'Enter' || ev.key === ' ') {
    ev.preventDefault();
    fn();
  }
};

export function displayTitle(e: Event): string {
  return e.stageId.startsWith('auto') ? e.title.replace(/^Автографи?: /, '') : e.title;
}

export function EventCard({
  e,
  onOpen,
  style,
  compact,
}: {
  e: Event;
  onOpen: (e: Event) => void;
  style?: React.CSSProperties;
  /** Короткий слот: одна лінія назви, без спікерів. */
  compact: boolean;
}) {
  const { plan, rate } = useStore();
  const my = plan.ratings[e.id] ?? null;
  return (
    <div
      className={`event-card ${my ? `event-card--${my}` : ''} ${compact ? 'event-card--auto' : ''}`}
      style={style}
      role="button"
      tabIndex={0}
      aria-label={`${e.start}, ${e.title}${my ? `, моя оцінка: ${RATING_LABEL[my]}` : ''}`}
      onClick={() => onOpen(e)}
      onKeyDown={activate(() => onOpen(e))}
      title={e.title}
    >
      <div className="event-card__head">
        <span className="event-card__time">{e.start}</span>
        <Badges e={e} />
        <MemberChips e={e} />
      </div>
      <div className="event-card__title">{compact ? displayTitle(e) : e.title}</div>
      {!compact && e.speakers.length > 0 && (
        <div className="event-card__speakers">{e.speakers.join(', ')}</div>
      )}
      <div className="event-card__rate">
        <RatingButtons value={my} onChange={(r) => rate(e.id, r)} />
      </div>
    </div>
  );
}
