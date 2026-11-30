import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  getLiveSessionFromRedis,
  hasRedisEnv,
} from '@/lib/attendance/redisSession';
import { requireApiUser } from '@/lib/auth/apiAuth';
import {
  generateRotatingCode,
  getSecondsRemainingInStep,
  getTimeStep,
} from '@/lib/security/hmacCode';

const sessionIdSchema = z.string().uuid('Valid session_id is required.');

/**
 * Returns the current 15-second rotating 6-character alphanumeric code,
 * QR payload JSON string, countdown seconds remaining, and live present count.
 */
export async function GET(request: Request) {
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

  const { searchParams } = new URL(request.url);
  const parsedId = sessionIdSchema.safeParse(searchParams.get('session_id'));
  if (!parsedId.success) {
    return NextResponse.json(
      { error: 'Valid session_id query parameter is required.' },
      { status: 400 }
    );
  }

  const sessionId = parsedId.data;

  const { data: session, error: sessionError } = await auth.supabase
    .from('class_sessions')
    .select('id, classroom_id, status')
    .eq('id', sessionId)
    .maybeSingle();

  if (sessionError) {
    return NextResponse.json(
      { error: `Failed to verify session: ${sessionError.message}` },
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
      { error: 'You do not have permission to view this live session.' },
      { status: 403 }
    );
  }

  if (session.status !== 'LIVE') {
    return NextResponse.json(
      { error: 'This attendance session has already ended.' },
      { status: 410 }
    );
  }

  const liveSession = await getLiveSessionFromRedis(sessionId);
  if (!liveSession) {
    return NextResponse.json(
      {
        error:
          'Live attendance window expired in Redis (15-minute limit). End or restart the session.',
      },
      { status: 410 }
    );
  }

  const nowMs = Date.now();
  const code = generateRotatingCode(
    liveSession.secret_seed,
    getTimeStep(nowMs)
  );
  const secondsRemaining = getSecondsRemainingInStep(nowMs);

  const { count: presentCount } = await auth.supabase
    .from('attendance_records')
    .select('student_id', { count: 'exact', head: true })
    .eq('session_id', sessionId)
    .eq('status', 1);

  return NextResponse.json({
    session_id: sessionId,
    code,
    qrPayload: JSON.stringify({ sid: sessionId, code }),
    secondsRemaining,
    presentCount: presentCount ?? 0,
  });
}
