import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  hasRedisEnv,
  setLiveSessionInRedis,
} from '@/lib/attendance/redisSession';
import { requireApiUser } from '@/lib/auth/apiAuth';
import {
  generateRotatingCode,
  getSecondsRemainingInStep,
  getTimeStep,
} from '@/lib/security/hmacCode';
import { startAttendanceSchema } from '@/lib/validation/attendance';

/**
 * Starts a live attendance session for a Teacher's active classroom.
 * Writes a 'LIVE' session row to PostgreSQL and stores teacher coordinates +
 * secret HMAC seed exclusively in Upstash Redis with a 15-minute TTL.
 */
export async function POST(request: Request) {
  const auth = await requireApiUser(['TEACHER']);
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

  const parsed = startAttendanceSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          'Invalid session start parameters.',
      },
      { status: 400 }
    );
  }

  const { classroom_id, teacher_lat, teacher_lng } = parsed.data;

  const { data: classroom, error: classroomError } = await auth.supabase
    .from('classrooms')
    .select('id, teacher_id, is_active, subject_code, subject_name')
    .eq('id', classroom_id)
    .maybeSingle();

  if (classroomError) {
    return NextResponse.json(
      { error: `Failed to verify classroom: ${classroomError.message}` },
      { status: 500 }
    );
  }

  if (!classroom || classroom.teacher_id !== auth.profile.id) {
    return NextResponse.json(
      { error: 'Classroom not found or you are not its teacher.' },
      { status: 403 }
    );
  }

  if (!classroom.is_active) {
    return NextResponse.json(
      { error: 'Classroom is pending HoD approval and cannot start attendance.' },
      { status: 403 }
    );
  }

  const { data: session, error: sessionError } = await auth.supabase
    .from('class_sessions')
    .insert({
      classroom_id: classroom.id,
      status: 'LIVE',
    })
    .select('id, classroom_id, session_date, start_time, status')
    .single();

  if (sessionError || !session) {
    return NextResponse.json(
      {
        error: `Failed to create live session: ${sessionError?.message ?? 'Unknown error'}`,
      },
      { status: 500 }
    );
  }

  const secretSeed = randomBytes(32).toString('hex');

  try {
    await setLiveSessionInRedis(session.id, {
      classroom_id: classroom.id,
      teacher_lat,
      teacher_lng,
      secret_seed: secretSeed,
    });
  } catch (err) {
    await auth.supabase.from('class_sessions').delete().eq('id', session.id);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Failed to initialize ephemeral Redis session: ${err.message}`
            : 'Failed to initialize ephemeral Redis session.',
      },
      { status: 500 }
    );
  }

  const nowMs = Date.now();
  const code = generateRotatingCode(secretSeed, getTimeStep(nowMs));
  const secondsRemaining = getSecondsRemainingInStep(nowMs);

  return NextResponse.json(
    {
      ok: true,
      session_id: session.id,
      classroom_id: classroom.id,
      code,
      qrPayload: JSON.stringify({ sid: session.id, code }),
      secondsRemaining,
    },
    { status: 201 }
  );
}
