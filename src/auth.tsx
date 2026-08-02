import type { Session } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { upsertProfile } from './lib/api';
import { backendConfigured, supabase } from './lib/supabase';

export interface AuthState {
  available: boolean;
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

/** Перекладає типові помилки GoTrue людською мовою. */
function humanize(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) return 'Хибна пошта або пароль.';
  if (m.includes('user already registered')) return 'Такий користувач уже є — спробуйте увійти.';
  if (m.includes('password should be at least')) return 'Пароль закороткий (мінімум 6 символів).';
  if (m.includes('rate limit')) return 'Забагато спроб — зачекайте хвилину.';
  if (m.includes('email not confirmed')) return 'Пошта ще не підтверджена — перевірте скриньку.';
  return message;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(backendConfigured);
  const [displayName, setDisplayName] = useState('');
  const [recoveryMode, setRecoveryMode] = useState(false);

  useEffect(() => {
    if (!backendConfigured) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === 'PASSWORD_RECOVERY') setRecoveryMode(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // Ім'я з профілю (metadata — як фолбек до завантаження).
  useEffect(() => {
    const meta = (session?.user.user_metadata?.display_name as string) ?? '';
    setDisplayName(meta);
    if (!session) return;
    supabase
      .from('profiles')
      .select('display_name')
      .eq('id', session.user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.display_name) setDisplayName(data.display_name);
        else if (meta) upsertProfile(session.user.id, meta).catch(() => {});
      });
  }, [session?.user.id]);

  const signUp = useCallback(async (email: string, password: string, name: string) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: name } },
    });
    if (error) return humanize(error.message);
    if (!data.session)
      return 'Реєстрація прийнята. Підтвердіть пошту за листом і увійдіть.';
    return null;
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return error ? humanize(error.message) : null;
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${location.origin}${location.pathname}`,
    });
    return error
      ? humanize(error.message)
      : 'Лист для скидання пароля надіслано (перевірте спам).';
  }, []);

  const setNewPassword = useCallback(async (password: string) => {
    const { error } = await supabase.auth.updateUser({ password });
    if (!error) setRecoveryMode(false);
    return error ? humanize(error.message) : null;
  }, []);

  const updateName = useCallback(
    async (name: string) => {
      if (!session) return;
      setDisplayName(name);
      await upsertProfile(session.user.id, name);
      await supabase.auth.updateUser({ data: { display_name: name } });
    },
    [session],
  );

  const value: AuthState = {
    available: backendConfigured,
    loading,
    userId: session?.user.id ?? null,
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
