import type { Rating } from '../types';
import { RATINGS, RATING_LABEL } from '../types';
import { Icon } from './Icon';

const SHORT: Record<Exclude<Rating, 'must'>, string> = { yes: 'Так', maybe: '?', no: 'Ні' };

export function RatingButtons({
  value,
  onChange,
  size = 'sm',
}: {
  value: Rating | null;
  onChange: (r: Rating | null) => void;
  size?: 'sm' | 'lg';
}) {
  return (
    <span
      className={`rating-btns rating-btns--${size}`}
      role="group"
      aria-label="Оцінка"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {RATINGS.map((r) => (
        <button
          key={r}
          type="button"
          className={`rating-btn rating-btn--${r} ${value === r ? 'is-active' : ''}`}
          title={RATING_LABEL[r]}
          aria-label={RATING_LABEL[r]}
          aria-pressed={value === r}
          onClick={() => onChange(value === r ? null : r)}
        >
          {size === 'lg' ? RATING_LABEL[r] : r === 'must' ? <Icon name="star" size={11} filled={value === r} /> : SHORT[r]}
        </button>
      ))}
    </span>
  );
}
