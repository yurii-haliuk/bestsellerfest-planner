import type { Rating } from '../types';
import { RATING_LABEL } from '../types';

const ORDER: Rating[] = ['must', 'yes', 'maybe', 'no'];
const SHORT: Record<Rating, string> = { must: '★', yes: 'Так', maybe: '?', no: 'Ні' };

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
    <span className={`rating-btns rating-btns--${size}`} onClick={(e) => e.stopPropagation()}>
      {ORDER.map((r) => (
        <button
          key={r}
          type="button"
          className={`rating-btn rating-btn--${r} ${value === r ? 'is-active' : ''}`}
          title={RATING_LABEL[r]}
          onClick={() => onChange(value === r ? null : r)}
        >
          {size === 'lg' ? RATING_LABEL[r] : SHORT[r]}
        </button>
      ))}
    </span>
  );
}
