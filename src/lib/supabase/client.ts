import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '@/types/database';
import { getSupabasePublicEnv } from './env';

/**
 * Creates a cookie-backed Supabase client for Client Components.
 * Sessions and PKCE code verifiers persist in cookies for SSR compatibility.
 */
export function createClient() {
  const { url, anonKey } = getSupabasePublicEnv();
  return createBrowserClient<Database>(url, anonKey);
}
