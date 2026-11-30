import { NextResponse } from 'next/server';
import { hasRedisEnv } from '@/lib/attendance/redisSession';
import { requireApiUser } from '@/lib/auth/apiAuth';
import { getRedisClient } from '@/lib/redis';
import { hasSupabaseServiceRoleEnv } from '@/lib/supabase/env';
import { createAdminClient } from '@/lib/supabase/server';
import { approveDeviceResetSchema } from '@/lib/validation/dashboard';

export const DEVICE_RESET_TITLE_PREFIX = '[DEVICE_RESET_REQUEST]';

function deviceResetRedisKey(studentId: string): string {
  return `device_reset_pending:${studentId}`;
}

/**
 * POST /api/webauthn/reset-request (Student only):
 * Sends a device passkey reset request to the student's approved classroom teachers
 * when they lose or replace their phone.
 */
export async function POST() {
  const auth = await requireApiUser(['STUDENT']);
  if (!auth.ok) {
    return auth.response;
  }

  if (!auth.profile.webauthn_credential_id) {
    return NextResponse.json(
      {
        error:
          'Your account does not currently have a bound passkey. You can bind your new phone directly.',
      },
      { status: 400 }
    );
  }

  if (!hasSupabaseServiceRoleEnv()) {
    return NextResponse.json(
      { error: 'SUPABASE_SERVICE_ROLE_KEY is required for device reset requests.' },
      { status: 503 }
    );
  }

  const admin = createAdminClient();

  const { data: enrollments, error: enrollError } = await admin
    .from('classroom_enrollments')
    .select('classroom_id')
    .eq('student_id', auth.profile.id)
    .eq('status', 'APPROVED');

  if (enrollError) {
    return NextResponse.json(
      { error: `Failed to verify enrolled classrooms: ${enrollError.message}` },
      { status: 500 }
    );
  }

  const classroomIds = (enrollments ?? []).map((e) => e.classroom_id);
  if (classroomIds.length === 0) {
    return NextResponse.json(
      {
        error:
          'You must be approved in at least one classroom so your teacher can verify and approve your device reset.',
      },
      { status: 400 }
    );
  }

  const { data: existingRequests } = await admin
    .from('notifications')
    .select('id')
    .eq('sender_id', auth.profile.id)
    .like('title', `${DEVICE_RESET_TITLE_PREFIX}%`)
    .limit(1);

  if (existingRequests && existingRequests.length > 0) {
    return NextResponse.json(
      {
        ok: true,
        alreadyPending: true,
        message:
          'A device reset request is already pending approval from your classroom teacher(s).',
      },
      { status: 200 }
    );
  }

  const { data: classrooms } = await admin
    .from('classrooms')
    .select('id, department_id, subject_code, subject_name')
    .in('id', classroomIds)
    .eq('is_active', true);

  if (!classrooms || classrooms.length === 0) {
    return NextResponse.json(
      { error: 'No active classrooms found to route your device reset request.' },
      { status: 400 }
    );
  }

  const notificationRows = classrooms.map((c) => ({
    sender_id: auth.profile.id,
    target_scope: 'CLASSROOM' as const,
    department_id: c.department_id,
    classroom_id: c.id,
    title: `${DEVICE_RESET_TITLE_PREFIX} ${auth.profile.full_name}`,
    message: `${auth.profile.full_name} (${auth.profile.email}) requested a smartphone passkey reset for ${c.subject_code} — ${c.subject_name}.`,
  }));

  const { error: insertError } = await admin
    .from('notifications')
    .insert(notificationRows);

  if (insertError) {
    return NextResponse.json(
      { error: `Failed to notify classroom teachers: ${insertError.message}` },
      { status: 500 }
    );
  }

  if (hasRedisEnv()) {
    const redis = getRedisClient();
    await redis.set(deviceResetRedisKey(auth.profile.id), '1', {
      ex: 7 * 24 * 60 * 60,
    });
  }

  return NextResponse.json(
    {
      ok: true,
      notifiedClassrooms: classrooms.length,
      message:
        'Device reset request sent to your classroom teachers. Once any approved teacher approves it, sign in or refresh to bind your new phone.',
    },
    { status: 201 }
  );
}

/**
 * PATCH /api/webauthn/reset-request (Teacher only):
 * Approves a student's pending device reset request and clears
 * `webauthn_credential_id` and `webauthn_public_key` so they can bind a new phone.
 */
export async function PATCH(request: Request) {
  const auth = await requireApiUser(['TEACHER']);
  if (!auth.ok) {
    return auth.response;
  }

  if (!hasSupabaseServiceRoleEnv()) {
    return NextResponse.json(
      { error: 'SUPABASE_SERVICE_ROLE_KEY is required to reset device bindings.' },
      { status: 503 }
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

  const parsed = approveDeviceResetSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid student_id.' },
      { status: 400 }
    );
  }

  const { student_id } = parsed.data;
  const admin = createAdminClient();

  // Verify the teacher owns at least one active classroom where this student is APPROVED
  const { data: teacherClassrooms } = await admin
    .from('classrooms')
    .select('id')
    .eq('teacher_id', auth.profile.id)
    .eq('is_active', true);

  const teacherClassroomIds = (teacherClassrooms ?? []).map((c) => c.id);
  if (teacherClassroomIds.length === 0) {
    return NextResponse.json(
      { error: 'You do not have any active classrooms.' },
      { status: 403 }
    );
  }

  const { data: sharedEnrollment } = await admin
    .from('classroom_enrollments')
    .select('classroom_id')
    .eq('student_id', student_id)
    .eq('status', 'APPROVED')
    .in('classroom_id', teacherClassroomIds)
    .limit(1)
    .maybeSingle();

  if (!sharedEnrollment) {
    return NextResponse.json(
      { error: 'This student is not an approved member of your classrooms.' },
      { status: 403 }
    );
  }

  // Confirm there is a pending reset request from this student
  const { data: pendingRequests } = await admin
    .from('notifications')
    .select('id')
    .eq('sender_id', student_id)
    .like('title', `${DEVICE_RESET_TITLE_PREFIX}%`)
    .in('classroom_id', teacherClassroomIds)
    .limit(1);

  if (!pendingRequests || pendingRequests.length === 0) {
    return NextResponse.json(
      { error: 'No pending device reset request found for this student.' },
      { status: 404 }
    );
  }

  const { error: clearError } = await admin
    .from('users')
    .update({
      webauthn_credential_id: null,
      webauthn_public_key: null,
    })
    .eq('id', student_id)
    .eq('role', 'STUDENT');

  if (clearError) {
    return NextResponse.json(
      { error: `Failed to clear passkey credentials: ${clearError.message}` },
      { status: 500 }
    );
  }

  // Clear all pending reset notifications for this student across classrooms
  await admin
    .from('notifications')
    .delete()
    .eq('sender_id', student_id)
    .like('title', `${DEVICE_RESET_TITLE_PREFIX}%`);

  if (hasRedisEnv()) {
    const redis = getRedisClient();
    await redis.del(deviceResetRedisKey(student_id));
  }

  return NextResponse.json({
    ok: true,
    student_id,
    message: 'Student passkey cleared. They can now bind their new device.',
  });
}
