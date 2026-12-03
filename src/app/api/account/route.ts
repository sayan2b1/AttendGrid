import { NextResponse } from 'next/server';
import {
  hasRedisEnv,
  purgeLiveSessionFromRedis,
} from '@/lib/attendance/redisSession';
import { getRedisClient } from '@/lib/redis';
import {
  hasSupabaseEnv,
  hasSupabaseServiceRoleEnv,
} from '@/lib/supabase/env';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import { accountActionSchema } from '@/lib/validation/dashboard';

const WEBAUTHN_COOKIES = ['ag_webauthn_reg', 'ag_webauthn_auth'] as const;

async function purgeUserRedisState(
  userId: string,
  classroomIds: string[],
  admin: ReturnType<typeof createAdminClient>
): Promise<void> {
  if (!hasRedisEnv()) {
    return;
  }

  if (classroomIds.length > 0) {
    const { data: liveSessions } = await admin
      .from('class_sessions')
      .select('id')
      .in('classroom_id', classroomIds)
      .eq('status', 'LIVE');

    await Promise.all(
      (liveSessions ?? []).map((session) => purgeLiveSessionFromRedis(session.id))
    );
  }

  const redis = getRedisClient();
  await redis.del(
    `device_reset_pending:${userId}`,
    `webauthn_reg_challenge:${userId}`,
    `webauthn_auth_challenge:${userId}`
  );
}

/**
 * Clears all AttendGrid application data owned by or linked to the authenticated user
 * (departments, classrooms, sessions, enrollments, attendance, notifications, passkey,
 * and Redis ephemeral keys). Works both before and after onboarding completion.
 */
async function clearAllUserData(
  userId: string,
  admin: ReturnType<typeof createAdminClient>
): Promise<string | null> {
  const [{ data: ownedDepts, error: deptLookupErr }, { data: ownedClassrooms, error: clsLookupErr }] =
    await Promise.all([
      admin.from('departments').select('id').eq('hod_id', userId),
      admin.from('classrooms').select('id').eq('teacher_id', userId),
    ]);

  if (deptLookupErr) {
    return `Failed to look up owned departments: ${deptLookupErr.message}`;
  }
  if (clsLookupErr) {
    return `Failed to look up owned classrooms: ${clsLookupErr.message}`;
  }

  const ownedDeptIds = (ownedDepts ?? []).map((d) => d.id);
  let deptClassroomIds: string[] = [];

  if (ownedDeptIds.length > 0) {
    const { data: deptClassrooms, error: deptClsErr } = await admin
      .from('classrooms')
      .select('id')
      .in('department_id', ownedDeptIds);

    if (deptClsErr) {
      return `Failed to look up department classrooms: ${deptClsErr.message}`;
    }
    deptClassroomIds = (deptClassrooms ?? []).map((c) => c.id);
  }

  const allRelatedClassroomIds = Array.from(
    new Set([
      ...(ownedClassrooms ?? []).map((c) => c.id),
      ...deptClassroomIds,
    ])
  );

  try {
    await purgeUserRedisState(userId, allRelatedClassroomIds, admin);
  } catch (err) {
    return err instanceof Error
      ? `Failed to clean up ephemeral Redis data: ${err.message}`
      : 'Failed to clean up ephemeral Redis data.';
  }

  // Delete HoD departments first because departments.hod_id uses ON DELETE RESTRICT.
  if (ownedDeptIds.length > 0) {
    const { error: deleteDeptErr } = await admin
      .from('departments')
      .delete()
      .eq('hod_id', userId);
    if (deleteDeptErr) {
      return `Failed to delete department data: ${deleteDeptErr.message}`;
    }
  }

  // Delete any classrooms this user teaches in other departments.
  const { error: deleteClassroomsErr } = await admin
    .from('classrooms')
    .delete()
    .eq('teacher_id', userId);
  if (deleteClassroomsErr) {
    return `Failed to delete teacher classrooms: ${deleteClassroomsErr.message}`;
  }

  const cleanupSteps = [
    admin.from('department_teachers').delete().eq('teacher_id', userId),
    admin.from('attendance_records').delete().eq('student_id', userId),
    admin.from('classroom_enrollments').delete().eq('student_id', userId),
    admin.from('notifications').delete().eq('sender_id', userId),
    admin.from('student_profiles').delete().eq('user_id', userId),
  ];

  const stepResults = await Promise.all(cleanupSteps);
  for (const res of stepResults) {
    if (res.error) {
      return `Failed to clear associated records: ${res.error.message}`;
    }
  }

  const { error: deleteUserErr } = await admin
    .from('users')
    .delete()
    .eq('id', userId);

  if (deleteUserErr) {
    return `Failed to delete user profile: ${deleteUserErr.message}`;
  }

  return null;
}

function attachCookieCleanup(response: NextResponse): NextResponse {
  for (const name of WEBAUTHN_COOKIES) {
    response.cookies.delete(name);
  }
  return response;
}

/**
 * POST /api/account
 * - `CLEAR_DATA`: Removes all PostgreSQL + Redis records associated with the account
 *   while retaining the Supabase Auth login so the user can re-onboard cleanly.
 * - `DELETE_ACCOUNT`: Removes all associated data and permanently deletes the user's
 *   Supabase Auth account and session.
 */
export async function POST(request: Request) {
  if (!hasSupabaseEnv()) {
    return NextResponse.json(
      { error: 'Supabase environment variables are not configured.' },
      { status: 503 }
    );
  }

  if (!hasSupabaseServiceRoleEnv()) {
    return NextResponse.json(
      {
        error:
          'SUPABASE_SERVICE_ROLE_KEY is required on the server for account data cleanup and deletion.',
      },
      { status: 503 }
    );
  }

  const supabase = await createClient();
  const {
    data: { user: authUser },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !authUser) {
    return NextResponse.json(
      { error: 'Authentication required. Please sign in again.' },
      { status: 401 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const parsed = accountActionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? 'Invalid account action payload.',
      },
      { status: 400 }
    );
  }

  const { action } = parsed.data;
  const admin = createAdminClient();

  const clearError = await clearAllUserData(authUser.id, admin);
  if (clearError) {
    return NextResponse.json({ error: clearError }, { status: 500 });
  }

  if (action === 'CLEAR_DATA') {
    return attachCookieCleanup(
      NextResponse.json({
        ok: true,
        action: 'CLEAR_DATA',
        redirectTo: '/onboarding',
        message: 'All data for this account has been cleared.',
      })
    );
  }

  const { error: deleteAuthError } = await admin.auth.admin.deleteUser(
    authUser.id
  );
  if (deleteAuthError) {
    return NextResponse.json(
      {
        error: `Account data cleared, but failed to delete authentication account: ${deleteAuthError.message}`,
      },
      { status: 500 }
    );
  }

  try {
    await supabase.auth.signOut({ scope: 'local' });
  } catch {
    // Ignore local session sign-out errors after auth user deletion.
  }

  return attachCookieCleanup(
    NextResponse.json({
      ok: true,
      action: 'DELETE_ACCOUNT',
      redirectTo: '/login',
      message: 'Your account and all associated data have been permanently deleted.',
    })
  );
}
