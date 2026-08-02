import { useStore } from '../store';
import { initials } from './EventCard';

/** Кого показувати поруч зі своїми оцінками (рішення Q4: фільтр, типово — свої). */
export function VisibilityPicker() {
  const { members, visibility, setVisibility, activeGroup } = useStore();
  const others = members.filter((m) => !m.isMe);
  if (!activeGroup || others.length === 0) return null;

  const isSelected = (id: string) =>
    visibility === 'all' || (Array.isArray(visibility) && visibility.includes(id));

  const toggleMember = (id: string) => {
    const current = new Set(
      visibility === 'all' ? others.map((o) => o.id) : Array.isArray(visibility) ? visibility : [],
    );
    current.has(id) ? current.delete(id) : current.add(id);
    if (current.size === 0) setVisibility('mine');
    else if (current.size === others.length) setVisibility('all');
    else setVisibility([...current]);
  };

  return (
    <div className="vis-picker">
      <span className="vis-picker__label">Показувати оцінки:</span>
      <button
        className={`vis-chip ${visibility === 'mine' ? 'is-active' : ''}`}
        onClick={() => setVisibility('mine')}
      >
        тільки свої
      </button>
      <button
        className={`vis-chip ${visibility === 'all' ? 'is-active' : ''}`}
        onClick={() => setVisibility('all')}
      >
        усіх
      </button>
      {others.map((m) => (
        <button
          key={m.id}
          className={`vis-chip ${isSelected(m.id) ? 'is-active' : ''}`}
          onClick={() => toggleMember(m.id)}
          title={m.name}
        >
          {initials(m.name)} {m.name.split(/\s+/)[0]}
        </button>
      ))}
    </div>
  );
}
