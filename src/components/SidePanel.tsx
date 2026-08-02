import { dayLabel, STAGE_BY_ID } from '../program';
import { useStore } from '../store';
import { useTop20 } from '../top20';
import type { Event } from '../types';
import { RATING_LABEL } from '../types';
import { AuthorPhoto } from './AuthorPhoto';
import { Badges, useVisibleOthers } from './EventCard';
import { RatingButtons } from './RatingButtons';

export function SidePanel({ e, onClose }: { e: Event; onClose: () => void }) {
  const { myPlan, rate, setNote, memberPlans } = useStore();
  const { bySlug } = useTop20();
  const visibleOthers = useVisibleOthers();
  const my = myPlan.ratings[e.id] ?? null;
  const stage = STAGE_BY_ID.get(e.stageId);
  const authors = e.authorSlugs.map((s) => bySlug.get(s)).filter(Boolean);

  return (
    <aside className="side-panel">
      <div className="side-panel__top">
        <span className="side-panel__where">
          {dayLabel(e.dayId)} · {e.start}–{e.end} · {stage?.name}
        </span>
        <button className="side-panel__close" onClick={onClose} title="Закрити">
          ✕
        </button>
      </div>

      <h2 className="side-panel__title">
        {e.title} <Badges e={e} />
      </h2>
      {e.description && <p className="side-panel__desc">{e.description}</p>}

      {e.speakers.length > 0 && (
        <p>
          <strong>Учасники:</strong> {e.speakers.join(', ')}
        </p>
      )}
      {e.moderator && (
        <p>
          <strong>Модерація:</strong> {e.moderator}
        </p>
      )}

      {authors.length > 0 && (
        <div className="side-panel__authors">
          {authors.map((a) => (
            <div key={a!.slug} className="side-panel__author">
              <AuthorPhoto name={a!.name} photo={a!.photo} size={56} />
              <div>
                <div className="side-panel__author-name">{a!.name}</div>
                <div className="side-panel__books">
                  {a!.books.map((b) => (
                    <img key={b.cover} src={b.cover} alt={b.title} title={b.title} />
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {!e.isBlock && (
        <div className="side-panel__rating">
          <div className="side-panel__label">Моя оцінка:</div>
          <RatingButtons value={my} onChange={(r) => rate(e.id, r)} size="lg" />
        </div>
      )}

      {!e.isBlock && visibleOthers.length > 0 && (
        <div className="side-panel__both">
          {visibleOthers.map((m) => {
            const r = memberPlans[m.id]?.ratings[e.id] ?? null;
            return (
              <div key={m.id} className={`who-line who-line--${r ?? 'none'}`}>
                <strong>{m.name}:</strong> {r ? RATING_LABEL[r] : 'не оцінено'}
              </div>
            );
          })}
        </div>
      )}

      {!e.isBlock && (
        <div className="side-panel__note">
          <div className="side-panel__label">Моя нотатка:</div>
          <textarea
            value={myPlan.notes[e.id] ?? ''}
            onChange={(ev) => setNote(e.id, ev.target.value)}
            placeholder="Чому цікаво, що спитати, яку книжку взяти на підпис…"
            rows={4}
          />
        </div>
      )}
    </aside>
  );
}
