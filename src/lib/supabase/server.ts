import { createServerClient } from '@supabase/ssr';
import { createClient as createSupabaseAdminClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import type { Database } from '@/types/database';
import { getSupabasePublicEnv, getSupabaseServiceRoleKey } from './env';

/**
 * Creates a request-scoped Supabase client for Server Components, Server Actions,
 * and Route Handlers using Next.js cookies.
 */
export async function createClient() {
  const { url, anonKey } = getSupabasePublicEnv();
  const cookieStore = await cookies();

  return createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Called from a Server Component where response cookies cannot be mutated directly.
          // src/proxy.ts refreshes and persists updated session cookies across requests.
        }
      },
    },
  });
}

/**
 * Creates an elevated server-only Supabase client with the service role key.
 * Only invoke after explicitly validating caller permissions in server code.
 */
export function createAdminClient() {
  const { url } = getSupabasePublicEnv();
  const serviceRoleKey = getSupabaseServiceRoleKey();

  return createSupabaseAdminClient<Database>(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
