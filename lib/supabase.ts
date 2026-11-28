import { createClient } from '@supabase/supabase-js';
import { authStorage } from './auth-storage';

export interface SupabasePublicConfig {
  url: string;
  anonKey: string;
}

export function getSupabasePublicConfig(
  env: Record<string, string | undefined>,
): SupabasePublicConfig {
  const url = env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const missing = [
    !url ? 'EXPO_PUBLIC_SUPABASE_URL' : null,
    !anonKey ? 'EXPO_PUBLIC_SUPABASE_ANON_KEY' : null,
  ].filter((name): name is string => name !== null);

  if (!url || !anonKey) {
    throw new Error(
      `Supabase configuration is missing or empty: ${missing.join(', ')}. ` +
        'Set both public EXPO_PUBLIC_* variables in a local .env file.',
    );
  }

  return { url, anonKey };
}

const config = getSupabasePublicConfig(process.env);

export const supabase = createClient(config.url, config.anonKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    storage: authStorage,
    detectSessionInUrl: false,
  },
});
