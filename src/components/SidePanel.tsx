import { useEffect, useRef } from 'react';
import { dayLabel } from '../lib/program';
import { useNav } from '../nav';
import { useGroupLens, useStore } from '../store';
import type { Event } from '../types';
import { RATING_LABEL } from '../types';
import { AuthorPhoto } from './AuthorPhoto';
import { Badges } from './EventCard';
import { Icon } from './Icon';
import { RatingButtons } from './RatingButtons';

export function SidePanel({ e, onClose }: { e: Event; onClose: () => void }) {
  const { program } = useNav();
  const { plan, rate, setNote } = useStore();
  const { visible } = useGroupLens();
  const closeBtn = useRef<HTMLButtonElement>(null);
  const my = plan.ratings[e.id] ?? null;
  const stage = program.stageById.get(e.stageId);
  const people = e.personSlugs.map((s) => program.personBySlug.get(s)).filter((p) => !!p);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    closeBtn.current?.focus();
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      before?.focus?.();
    };
  }, [e.id, onClose]);

  return (
    <aside className="side-panel" role="dialog" aria-label={e.title}>
      <div className="side-panel__top">
        <h2 className="side-panel__title">{e.title}</h2>
        <button ref={closeBtn} className="icon-btn" onClick={onClose} aria-label="Закрити">
          <Icon name="close" />
        </button>
      </div>
      <p className="side-panel__where">
        {dayLabel(program, e.dayId)} · {e.start}–{e.end} · {stage?.name} <Badges e={e} />
      </p>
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

      {people.some((p) => p.photo || p.books?.length) && (
        <div className="side-panel__authors">
          {people.map((p) => (
            <div key={p.slug} className="side-panel__author">
              <AuthorPhoto name={p.name} photo={p.photo} size={56} />
              <div>
                <div className="side-panel__author-name">{p.name}</div>
                <div className="side-panel__books">
                  {(p.books ?? []).map((b) => (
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
          <div className="side-panel__label">Моя оцінка</div>
          <RatingButtons value={my} onChange={(r) => rate(e.id, r)} size="lg" />
        </div>
      )}

      {!e.isBlock && visible.length > 0 && (
        <div className="side-panel__both">
          {visible.map((m) => {
            const r = m.ratings?.[e.id] ?? null;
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
          <label className="side-panel__label" htmlFor="event-note">
            Моя нотатка <span className="side-panel__hint">— бачите лише ви</span>
          </label>
          <textarea
            id="event-note"
            value={plan.notes[e.id] ?? ''}
            onChange={(ev) => setNote(e.id, ev.target.value)}
            placeholder="Чому цікаво, що спитати, яку книжку взяти на підпис…"
            rows={4}
            maxLength={2000}
          />
        </div>
      )}
    </aside>
  );
}
