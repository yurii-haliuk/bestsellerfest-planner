import { useGroupLens, useStore } from '../store';
import { initials } from './EventCard';

/**
 * Чиї оцінки показувати поруч зі своїми. У списку лише ті, хто сам відкрив
 * оцінки групі — закриті оцінки сервер не віддає взагалі.
 */
export function VisibilityPicker() {
  const { visibility, setVisibility } = useStore();
  const { isGroup, sharing, hidden } = useGroupLens();
  if (!isGroup) return null;

  const isSelected = (id: string) =>
    visibility === 'all' || (Array.isArray(visibility) && visibility.includes(id));

  const toggle = (id: string) => {
    const current = new Set(
      visibility === 'all' ? sharing.map((o) => o.id) : Array.isArray(visibility) ? visibility : [],
    );
    current.has(id) ? current.delete(id) : current.add(id);
    if (current.size === 0) setVisibility('mine');
    else if (current.size === sharing.length) setVisibility('all');
    else setVisibility([...current]);
  };

  return (
    <div className="vis-picker">
      <span className="vis-picker__label">Оцінки групи:</span>
      {sharing.length === 0 ? (
        <span className="vis-picker__empty">ніхто ще не відкрив</span>
      ) : (
        <>
          <button
            className={`vis-chip ${visibility === 'mine' ? 'is-active' : ''}`}
            aria-pressed={visibility === 'mine'}
            onClick={() => setVisibility('mine')}
          >
            сховати
          </button>
          {sharing.map((m) => (
            <button
              key={m.id}
              className={`vis-chip ${isSelected(m.id) ? 'is-active' : ''}`}
              aria-pressed={isSelected(m.id)}
              onClick={() => toggle(m.id)}
              title={m.name}
            >
              {initials(m.name)} {m.name.split(/\s+/)[0]}
            </button>
          ))}
        </>
      )}
      {hidden.length > 0 && (
        <span className="vis-picker__empty" title={hidden.map((m) => m.name).join(', ')}>
          · ще не відкрили: {hidden.length}
        </span>
      )}
    </div>
  );
}
