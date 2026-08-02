import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import top20Json from '../public/assets/top20.json';
import type { Top20Author } from './types';

interface Top20State {
  authors: Top20Author[];
  bySlug: Map<string, Top20Author>;
  /** slug → чи вдалося завантажити фото (для статусу в налаштуваннях) */
  photoStatus: Map<string, boolean>;
}

const Ctx = createContext<Top20State>({
  authors: [],
  bySlug: new Map(),
  photoStatus: new Map(),
});

export function Top20Provider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Top20State>({
    authors: [],
    bySlug: new Map(),
    photoStatus: new Map(),
  });

  useEffect(() => {
    // Маніфест вбудований у бандл — працює і локально, і в онлайн-версії.
    let cancelled = false;
    // Шляхи в маніфесті абсолютні (/assets/…) — підставляємо базу збірки,
    // щоб фото працювали і в підшляху GitHub Pages.
    const base = import.meta.env.BASE_URL;
    const authors = (top20Json as Top20Author[]).map((a) => ({
      ...a,
      photo: base + a.photo.replace(/^\//, ''),
      books: a.books.map((b) => ({ ...b, cover: base + b.cover.replace(/^\//, '') })),
    }));
    setState({
      authors,
      bySlug: new Map(authors.map((a) => [a.slug, a])),
      photoStatus: new Map(),
    });
    const status = new Map<string, boolean>();
    Promise.all(
      authors.map(
        (a) =>
          new Promise<void>((resolve) => {
            const img = new Image();
            img.onload = () => {
              status.set(a.slug, true);
              resolve();
            };
            img.onerror = () => {
              status.set(a.slug, false);
              resolve();
            };
            img.src = a.photo;
          }),
      ),
    ).then(() => {
      if (!cancelled) setState((s) => ({ ...s, photoStatus: new Map(status) }));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return <Ctx.Provider value={state}>{children}</Ctx.Provider>;
}

export function useTop20() {
  return useContext(Ctx);
}
