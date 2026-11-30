import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, UserRole } from '@/types/database';

export type DashboardPath =
  | '/dashboard/hod'
  | '/dashboard/teacher'
  | '/dashboard/student';

const ROLE_DASHBOARD_MAP: Record<UserRole, DashboardPath> = {
  HOD: '/dashboard/hod',
  TEACHER: '/dashboard/teacher',
  STUDENT: '/dashboard/student',
};

/**
 * Returns the canonical dashboard route for a given AttendGrid role.
 */
export function getDashboardPathForRole(role: UserRole): DashboardPath {
  return ROLE_DASHBOARD_MAP[role];
}

/**
 * Validates an optional relative redirect path to prevent open-redirect attacks.
 */
export function sanitizeNextPath(next: string | null | undefined): string | null {
  if (!next) {
    return null;
  }

  const trimmed = next.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return null;
  }

  return trimmed;
}

/**
 * Resolves where an authenticated user should land after login/OAuth callback.
 * Users without a `users` profile row are directed to `/onboarding`;
 * existing users are directed to their role dashboard (or safe sub-route).
 */
export async function resolvePostAuthDestination(
  supabase: SupabaseClient<Database>,
  userId: string,
  requestedNext?: string | null
): Promise<{ path: string; error: string | null }> {
  const { data: profile, error } = await supabase
    .from('users')
    .select('id, role')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    return {
      path: '/login',
      error: `Could not verify user profile: ${error.message}`,
    };
  }

  if (!profile) {
    return { path: '/onboarding', error: null };
  }

  const roleDashboard = getDashboardPathForRole(profile.role);
  const safeNext = sanitizeNextPath(requestedNext);

  if (
    safeNext &&
    (safeNext === roleDashboard || safeNext.startsWith(`${roleDashboard}/`))
  ) {
    return { path: safeNext, error: null };
  }

  return { path: roleDashboard, error: null };
}
