import { NextResponse } from 'next/server';
import {
  hasRedisEnv,
  purgeLiveSessionFromRedis,
} from '@/lib/attendance/redisSession';
import { requireApiUser } from '@/lib/auth/apiAuth';
import { endAttendanceSchema } from '@/lib/validation/attendance';

/**
 * Ends a live attendance session, fills binary `0` (absent) for all approved
 * students who did not mark `1`, and purges ephemeral Redis session keys.
 */
export async function POST(request: Request) {
  const auth = await requireApiUser(['TEACHER']);
  if (!auth.ok) {
    return auth.response;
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

  const parsed = endAttendanceSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid session_id.' },
      { status: 400 }
    );
  }

  const { session_id } = parsed.data;

  const { data: session, error: sessionError } = await auth.supabase
    .from('class_sessions')
    .select('id, classroom_id, status')
    .eq('id', session_id)
    .maybeSingle();

  if (sessionError) {
    return NextResponse.json(
      { error: `Failed to fetch session: ${sessionError.message}` },
      { status: 500 }
    );
  }

  if (!session) {
    return NextResponse.json(
      { error: 'Attendance session not found.' },
      { status: 404 }
    );
  }

  const { data: classroom } = await auth.supabase
    .from('classrooms')
    .select('id, teacher_id')
    .eq('id', session.classroom_id)
    .maybeSingle();

  if (!classroom || classroom.teacher_id !== auth.profile.id) {
    return NextResponse.json(
      { error: 'You do not have permission to end this session.' },
      { status: 403 }
    );
  }

  const { error: updateSessionError } = await auth.supabase
    .from('class_sessions')
    .update({ status: 'COMPLETED' })
    .eq('id', session_id);

  if (updateSessionError) {
    return NextResponse.json(
      { error: `Failed to complete session: ${updateSessionError.message}` },
      { status: 500 }
    );
  }

  const [enrollmentsRes, existingRecordsRes] = await Promise.all([
    auth.supabase
      .from('classroom_enrollments')
      .select('student_id')
      .eq('classroom_id', session.classroom_id)
      .eq('status', 'APPROVED'),
    auth.supabase
      .from('attendance_records')
      .select('student_id, status')
      .eq('session_id', session_id),
  ]);

  if (enrollmentsRes.error) {
    return NextResponse.json(
      {
        error: `Failed to load approved students: ${enrollmentsRes.error.message}`,
      },
      { status: 500 }
    );
  }

  if (existingRecordsRes.error) {
    return NextResponse.json(
      {
        error: `Failed to load attendance records: ${existingRecordsRes.error.message}`,
      },
      { status: 500 }
    );
  }

  const recordedSet = new Set(
    (existingRecordsRes.data ?? []).map((r) => r.student_id)
  );
  const presentCount = (existingRecordsRes.data ?? []).filter(
    (r) => r.status === 1
  ).length;

  const absenteeRows = (enrollmentsRes.data ?? [])
    .filter((e) => !recordedSet.has(e.student_id))
    .map((e) => ({
      session_id,
      student_id: e.student_id,
      status: 0 as const,
    }));

  if (absenteeRows.length > 0) {
    const { error: absentInsertError } = await auth.supabase
      .from('attendance_records')
      .upsert(absenteeRows, {
        onConflict: 'session_id,student_id',
        ignoreDuplicates: true,
      });

    if (absentInsertError) {
      return NextResponse.json(
        {
          error: `Failed to record absent students: ${absentInsertError.message}`,
        },
        { status: 500 }
      );
    }
  }

  if (hasRedisEnv()) {
    await purgeLiveSessionFromRedis(session_id);
  }

  return NextResponse.json({
    ok: true,
    session_id,
    status: 'COMPLETED',
    presentCount,
    absentCount: absenteeRows.length,
  });
}
