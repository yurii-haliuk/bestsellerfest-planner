import { dayLabel, STAGE_BY_ID } from '../program';
import { useStore } from '../store';
import { useTop20 } from '../top20';
import type { Event } from '../types';
import { PROFILE_LABEL, RATING_LABEL } from '../types';
import { AuthorPhoto } from './AuthorPhoto';
import { Badges } from './EventCard';
import { RatingButtons } from './RatingButtons';

export function SidePanel({ e, onClose }: { e: Event; onClose: () => void }) {
  const { profile, ratings, notes, rate, setNote, revealed } = useStore();
  const { bySlug } = useTop20();
  const my = ratings[profile][e.id] ?? null;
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
          <div className="side-panel__label">Оцінка ({PROFILE_LABEL[profile]}):</div>
          <RatingButtons value={my} onChange={(r) => rate(e.id, r)} size="lg" />
        </div>
      )}

      {revealed && !e.isBlock && (
        <div className="side-panel__both">
          {(['yura', 'dima'] as const).map((p) => {
            const r = ratings[p][e.id] ?? null;
            return (
              <div key={p} className={`who-line who-line--${r ?? 'none'}`}>
                <strong>{PROFILE_LABEL[p]}:</strong> {r ? RATING_LABEL[r] : 'не оцінено'}
              </div>
            );
          })}
        </div>
      )}

      {!e.isBlock && (
        <div className="side-panel__note">
          <div className="side-panel__label">Нотатка ({PROFILE_LABEL[profile]}):</div>
          <textarea
            value={notes[profile][e.id] ?? ''}
            onChange={(ev) => setNote(e.id, ev.target.value)}
            placeholder="Чому цікаво, що спитати, яку книжку взяти на підпис…"
            rows={4}
          />
        </div>
      )}
    </aside>
  );
}
