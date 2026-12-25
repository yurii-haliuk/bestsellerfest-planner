import type { SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../config';

export const backendConfigured = SUPABASE_URL.length > 0 && SUPABASE_ANON_KEY.length > 0;

let client: Promise<SupabaseClient> | null = null;

/**
 * Клієнт Supabase вантажиться окремим чанком лише тоді, коли справді потрібен:
 * анонімному відвідувачу, який просто дивиться програму, бібліотека не їде.
 */
export function getClient(): Promise<SupabaseClient> {
  if (!backendConfigured) return Promise.reject(new Error('backend_off'));
  client ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    }),
  );
  return client;
}

/** Чи є сенс піднімати клієнт одразу: збережена сесія або службовий хеш у URL. */
export function shouldBootAuth(): boolean {
  if (!backendConfigured) return false;
  if (/access_token=|type=recovery|error_description=/.test(location.hash)) return true;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) ?? '';
      if (k.startsWith('sb-') && k.endsWith('-auth-token')) return true;
    }
  } catch {
    /* сховище недоступне */
  }
  return false;
}
