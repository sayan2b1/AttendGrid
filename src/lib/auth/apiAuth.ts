import { NextResponse } from 'next/server';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { hasSupabaseEnv } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';
import type { Database, UserRole, UserRow } from '@/types/database';

export type ApiProfile = Pick<
  UserRow,
  | 'id'
  | 'role'
  | 'full_name'
  | 'email'
  | 'phone'
  | 'webauthn_credential_id'
  | 'webauthn_public_key'
>;

type AuthSuccess = {
  ok: true;
  supabase: SupabaseClient<Database>;
  authUser: User;
  profile: ApiProfile;
};

type AuthFailure = {
  ok: false;
  response: NextResponse;
};

/**
 * Verifies the caller's Supabase session and `users` profile for API route handlers,
 * optionally enforcing an expected role (`HOD`, `TEACHER`, or `STUDENT`).
 */
export async function requireApiUser(
  allowedRoles?: UserRole[]
): Promise<AuthSuccess | AuthFailure> {
  if (!hasSupabaseEnv()) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Supabase environment variables are not configured.' },
        { status: 503 }
      ),
    };
  }

  const supabase = await createClient();
  const {
    data: { user: authUser },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !authUser) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Authentication required.' },
        { status: 401 }
      ),
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from('users')
    .select(
      'id, role, full_name, email, phone, webauthn_credential_id, webauthn_public_key'
    )
    .eq('id', authUser.id)
    .maybeSingle();

  if (profileError) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: `Failed to verify user profile: ${profileError.message}` },
        { status: 500 }
      ),
    };
  }

  if (!profile) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Complete onboarding before accessing this resource.' },
        { status: 403 }
      ),
    };
  }

  if (allowedRoles && !allowedRoles.includes(profile.role)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'You do not have permission to perform this action.' },
        { status: 403 }
      ),
    };
  }

  return {
    ok: true,
    supabase,
    authUser,
    profile,
  };
}
