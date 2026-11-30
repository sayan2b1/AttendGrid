import { NextResponse } from 'next/server';
import {
  getLiveSessionFromRedis,
  hasRedisEnv,
} from '@/lib/attendance/redisSession';
import { requireApiUser } from '@/lib/auth/apiAuth';
import { verifyRotatingCode } from '@/lib/security/hmacCode';
import { resolveAttendanceSchema } from '@/lib/validation/attendance';

/**
 * Resolves a scanned QR payload (`session_id` + `code`) or a manually typed
 * 6-digit code across the student's approved classrooms' LIVE sessions,
 * returning the subject confirmation details without revealing secret seeds or coordinates.
 */
export async function POST(request: Request) {
  const auth = await requireApiUser(['STUDENT']);
  if (!auth.ok) {
    return auth.response;
  }

  if (!hasRedisEnv()) {
    return NextResponse.json(
      { error: 'Upstash Redis environment variables are not configured.' },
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

  const parsed = resolveAttendanceSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          'Enter a valid 6-character attendance code.',
      },
      { status: 400 }
    );
  }

  const { session_id: explicitSessionId, code } = parsed.data;

  // Fetch student's approved classroom enrollments.
  const { data: enrollments, error: enrollError } = await auth.supabase
    .from('classroom_enrollments')
    .select('classroom_id')
    .eq('student_id', auth.profile.id)
    .eq('status', 'APPROVED');

  if (enrollError) {
    return NextResponse.json(
      { error: `Failed to verify enrollments: ${enrollError.message}` },
      { status: 500 }
    );
  }

  const approvedClassroomIds = (enrollments ?? []).map((e) => e.classroom_id);
  if (approvedClassroomIds.length === 0) {
    return NextResponse.json(
      { error: 'You are not approved in any active classrooms yet.' },
      { status: 403 }
    );
  }

  if (explicitSessionId) {
    const liveSession = await getLiveSessionFromRedis(explicitSessionId);
    if (!liveSession) {
      return NextResponse.json(
        { error: 'This live attendance session has expired or does not exist.' },
        { status: 410 }
      );
    }

    if (!approvedClassroomIds.includes(liveSession.classroom_id)) {
      return NextResponse.json(
        { error: 'You are not enrolled as an approved student in this classroom.' },
        { status: 403 }
      );
    }

    if (!verifyRotatingCode(liveSession.secret_seed, code)) {
      return NextResponse.json(
        { error: 'The scanned QR code has expired. Please scan again.' },
        { status: 400 }
      );
    }

    const { data: classroom } = await auth.supabase
      .from('classrooms')
      .select('id, subject_code, subject_name')
      .eq('id', liveSession.classroom_id)
      .maybeSingle();

    return NextResponse.json({
      session_id: explicitSessionId,
      code,
      classroom_id: liveSession.classroom_id,
      subject_code: classroom?.subject_code ?? '',
      subject_name: classroom?.subject_name ?? 'Classroom Session',
    });
  }

  // Manual 6-digit code lookup across student's approved classrooms' LIVE sessions.
  const { data: liveDbSessions, error: sessionsError } = await auth.supabase
    .from('class_sessions')
    .select('id, classroom_id')
    .in('classroom_id', approvedClassroomIds)
    .eq('status', 'LIVE')
    .order('created_at', { ascending: false });

  if (sessionsError) {
    return NextResponse.json(
      { error: `Failed to check active sessions: ${sessionsError.message}` },
      { status: 500 }
    );
  }

  for (const dbSession of liveDbSessions ?? []) {
    const liveRedis = await getLiveSessionFromRedis(dbSession.id);
    if (!liveRedis) {
      continue;
    }

    if (verifyRotatingCode(liveRedis.secret_seed, code)) {
      const { data: classroom } = await auth.supabase
        .from('classrooms')
        .select('id, subject_code, subject_name')
        .eq('id', dbSession.classroom_id)
        .maybeSingle();

      return NextResponse.json({
        session_id: dbSession.id,
        code,
        classroom_id: dbSession.classroom_id,
        subject_code: classroom?.subject_code ?? '',
        subject_name: classroom?.subject_name ?? 'Classroom Session',
      });
    }
  }

  return NextResponse.json(
    {
      error:
        'No active attendance session in your enrolled classrooms matched that 6-character code.',
    },
    { status: 404 }
  );
}
