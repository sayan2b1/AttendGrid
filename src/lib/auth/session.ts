import type { User } from '@supabase/supabase-js';
import { redirect } from 'next/navigation';
import { getDashboardPathForRole } from '@/lib/auth/routing';
import type { UserRole, UserRow } from '@/types/database';
import { hasSupabaseEnv } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';

export interface AuthContextResult {
  configured: boolean;
  authUser: User | null;
  profile:
    | (Pick<
        UserRow,
        'id' | 'role' | 'full_name' | 'gender' | 'email' | 'phone' | 'created_at'
      > & { hasPasskey: boolean })
    | null;
  profileError: string | null;
}

/**
 * Reads the verified Supabase auth user from cookies and fetches their
 * corresponding row in `public.users`, if present.
 */
export async function getAuthenticatedContext(): Promise<AuthContextResult> {
  if (!hasSupabaseEnv()) {
    return {
      configured: false,
      authUser: null,
      profile: null,
      profileError: null,
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      configured: true,
      authUser: null,
      profile: null,
      profileError: null,
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from('users')
    .select(
      'id, role, full_name, gender, email, phone, webauthn_credential_id, created_at'
    )
    .eq('id', user.id)
    .maybeSingle();

  return {
    configured: true,
    authUser: user,
    profile: profile
      ? {
          id: profile.id,
          role: profile.role,
          full_name: profile.full_name,
          gender: profile.gender,
          email: profile.email,
          phone: profile.phone,
          created_at: profile.created_at,
          hasPasskey: Boolean(profile.webauthn_credential_id),
        }
      : null,
    profileError: profileError ? profileError.message : null,
  };
}

/**
 * Enforces authenticated session + expected role inside Server Components,
 * returning the verified user profile and request-scoped Supabase client.
 */
export async function requirePageRole(expectedRole: UserRole) {
  const { configured, authUser, profile, profileError } =
    await getAuthenticatedContext();

  if (!configured || !authUser) {
    redirect('/login');
  }

  if (profileError) {
    redirect(`/login?error=${encodeURIComponent(profileError)}`);
  }

  if (!profile) {
    redirect('/onboarding');
  }

  if (profile.role !== expectedRole) {
    redirect(getDashboardPathForRole(profile.role));
  }

  const supabase = await createClient();
  return { authUser, profile, supabase };
}
