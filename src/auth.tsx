import type { Session } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { fetchDisplayName, upsertProfile } from './lib/api';
import { backendConfigured, getClient, shouldBootAuth } from './lib/supabase';

export interface AuthState {
  available: boolean;
  /** true, поки відновлюється збережена сесія. */
  loading: boolean;
  userId: string | null;
  email: string | null;
  displayName: string;
  recoveryMode: boolean;
  signUp: (email: string, password: string, name: string) => Promise<string | null>;
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<string | null>;
  setNewPassword: (password: string) => Promise<string | null>;
  updateName: (name: string) => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

/** Перекладає типові помилки авторизації людською мовою. */
function humanize(e: unknown): string {
  const message = (e as { message?: string })?.message ?? String(e);
  const m = message.toLowerCase();
  if (/failed to fetch|networkerror|load failed|fetch failed/.test(m))
    return 'Немає зв’язку із сервером. Перевірте інтернет і спробуйте ще раз.';
  if (m.includes('invalid login credentials')) return 'Хибна пошта або пароль.';
  if (m.includes('user already registered')) return 'Такий користувач уже є — спробуйте увійти.';
  if (m.includes('password should be at least')) return 'Пароль закороткий (мінімум 8 символів).';
  if (m.includes('rate limit')) return 'Забагато спроб — зачекайте хвилину.';
  if (m.includes('email not confirmed')) return 'Пошта ще не підтверджена — перевірте скриньку.';
  if (m.includes('unable to validate email') || m.includes('invalid email'))
    return 'Схоже, пошта введена з помилкою.';
  return message;
}

export const MIN_PASSWORD = 8;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(shouldBootAuth);
  const [displayName, setDisplayName] = useState('');
  const [recoveryMode, setRecoveryMode] = useState(false);
  const booted = useRef<Promise<void> | null>(null);

  /** Підняти клієнт і підписатися на сесію. Безпечно викликати багато разів. */
  const boot = useCallback(() => {
    booted.current ??= (async () => {
      const sb = await getClient();
      sb.auth.onAuthStateChange((event, s) => {
        setSession(s);
        if (event === 'PASSWORD_RECOVERY') setRecoveryMode(true);
      });
      const { data } = await sb.auth.getSession();
      setSession(data.session);
    })();
    return booted.current;
  }, []);

  useEffect(() => {
    if (!shouldBootAuth()) return;
    boot()
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [boot]);

  // Ім'я з профілю (metadata — як фолбек до завантаження).
  const uid = session?.user.id ?? null;
  useEffect(() => {
    const meta = (session?.user.user_metadata?.display_name as string) ?? '';
    setDisplayName(meta);
    if (!uid) return;
    let cancelled = false;
    fetchDisplayName(uid)
      .then((name) => {
        if (cancelled) return;
        if (name) setDisplayName(name);
        else if (meta) upsertProfile(uid, meta).catch(() => {});
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  const signUp = useCallback(
    async (email: string, password: string, name: string) => {
      try {
        await boot();
        const sb = await getClient();
        const { data, error } = await sb.auth.signUp({
          email,
          password,
          options: { data: { display_name: name.slice(0, 40) } },
        });
        if (error) return humanize(error);
        if (!data.session) return 'Реєстрація прийнята. Підтвердіть пошту за листом і увійдіть.';
        return null;
      } catch (e) {
        return humanize(e);
      }
    },
    [boot],
  );

  const signIn = useCallback(
    async (email: string, password: string) => {
      try {
        await boot();
        const sb = await getClient();
        const { error } = await sb.auth.signInWithPassword({ email, password });
        return error ? humanize(error) : null;
      } catch (e) {
        return humanize(e);
      }
    },
    [boot],
  );

  const signOut = useCallback(async () => {
    try {
      const sb = await getClient();
      await sb.auth.signOut();
    } catch {
      /* офлайн: локальну сесію все одно прибираємо */
    }
    setSession(null);
  }, []);

  const resetPassword = useCallback(
    async (email: string) => {
      try {
        await boot();
        const sb = await getClient();
        const { error } = await sb.auth.resetPasswordForEmail(email, {
          redirectTo: `${location.origin}${location.pathname}`,
        });
        return error ? humanize(error) : 'Лист для скидання пароля надіслано (перевірте спам).';
      } catch (e) {
        return humanize(e);
      }
    },
    [boot],
  );

  const setNewPassword = useCallback(async (password: string) => {
    try {
      const sb = await getClient();
      const { error } = await sb.auth.updateUser({ password });
      if (!error) setRecoveryMode(false);
      return error ? humanize(error) : null;
    } catch (e) {
      return humanize(e);
    }
  }, []);

  const updateName = useCallback(
    async (name: string) => {
      if (!uid) return;
      const clean = name.trim().slice(0, 40);
      await upsertProfile(uid, clean);
      setDisplayName(clean);
      const sb = await getClient();
      await sb.auth.updateUser({ data: { display_name: clean } });
    },
    [uid],
  );

  const value: AuthState = {
    available: backendConfigured,
    loading,
    userId: uid,
    email: session?.user.email ?? null,
    displayName,
    recoveryMode,
    signUp,
    signIn,
    signOut,
    resetPassword,
    setNewPassword,
    updateName,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth поза AuthProvider');
  return ctx;
}
