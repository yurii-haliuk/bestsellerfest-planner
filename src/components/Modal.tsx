import { useEffect, useRef, type ReactNode } from 'react';

/** Діалог: Escape і клік по тлу закривають, фокус заходить усередину й повертається назад. */
export function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  /** Без onClose діалог обов'язковий: закрити можна лише кнопками всередині. */
  onClose?: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onClose) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      before?.focus?.();
    };
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        ref={box}
        className={`modal ${wide ? 'modal--wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal__head">
          <h3>{title}</h3>
          {onClose && (
            <button className="icon-btn" onClick={onClose} aria-label="Закрити">
              ✕
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}
