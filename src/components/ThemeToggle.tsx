import { useEffect, useState } from 'react';

type Theme = 'light' | 'dark' | 'system';
const KEY = 'bsf2:theme';

/** Перемикач теми: системна → світла → темна. Типово йде за системою. */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(() => {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', theme);
    try {
      if (theme === 'system') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, theme);
    } catch {
      /* приватний режим */
    }
  }, [theme]);

  const next: Record<Theme, Theme> = { system: 'light', light: 'dark', dark: 'system' };
  const label: Record<Theme, string> = {
    system: 'Тема: як у системі',
    light: 'Тема: світла',
    dark: 'Тема: темна',
  };
  const icon: Record<Theme, string> = { system: '◐', light: '☀', dark: '☾' };

  return (
    <button
      className="theme-btn"
      onClick={() => setTheme(next[theme])}
      title={`${label[theme]} — натисніть, щоб змінити`}
      aria-label={label[theme]}
    >
      {icon[theme]}
    </button>
  );
}
