import { useEffect, useState } from 'react';
import { Icon, type IconName } from './Icon';

type Theme = 'light' | 'dark' | 'system';
const KEY = 'fp3:theme';

/** Перемикач теми: як у системі → світла → темна. */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      const v = localStorage.getItem(KEY);
      return v === 'light' || v === 'dark' ? v : 'system';
    } catch {
      return 'system';
    }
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
  const icon: Record<Theme, IconName> = { system: 'auto', light: 'sun', dark: 'moon' };

  return (
    <button
      className="icon-btn"
      onClick={() => setTheme(next[theme])}
      title={`${label[theme]} — натисніть, щоб змінити`}
      aria-label={label[theme]}
    >
      <Icon name={icon[theme]} />
    </button>
  );
}
