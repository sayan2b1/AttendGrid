import { NextResponse } from 'next/server';
import { requireApiUser } from '@/lib/auth/apiAuth';
import { overrideAttendanceSchema } from '@/lib/validation/dashboard';

/**
 * Allows a Teacher to manually toggle a student's attendance bit (1 or 0)
 * for any session belonging to a classroom they teach.
 */
export async function PATCH(request: Request) {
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

  const parsed = overrideAttendanceSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid override payload.' },
      { status: 400 }
    );
  }

  const { session_id, student_id, status } = parsed.data;

  const { data: session, error: sessionError } = await auth.supabase
    .from('class_sessions')
    .select('id, classroom_id')
    .eq('id', session_id)
    .maybeSingle();

  if (sessionError) {
    return NextResponse.json(
      { error: `Failed to verify session: ${sessionError.message}` },
      { status: 500 }
    );
  }

  if (!session) {
    return NextResponse.json(
      { error: 'Class session not found.' },
      { status: 404 }
    );
  }

  const [{ data: classroom }, { data: enrollment }] = await Promise.all([
    auth.supabase
      .from('classrooms')
      .select('id, teacher_id')
      .eq('id', session.classroom_id)
      .maybeSingle(),
    auth.supabase
      .from('classroom_enrollments')
      .select('status')
      .eq('classroom_id', session.classroom_id)
      .eq('student_id', student_id)
      .maybeSingle(),
  ]);

  if (!classroom || classroom.teacher_id !== auth.profile.id) {
    return NextResponse.json(
      { error: 'You do not have permission to edit attendance in this classroom.' },
      { status: 403 }
    );
  }

  if (!enrollment || enrollment.status !== 'APPROVED') {
    return NextResponse.json(
      { error: 'Student is not approved in this classroom.' },
      { status: 400 }
    );
  }

  const { error: upsertError } = await auth.supabase
    .from('attendance_records')
    .upsert(
      {
        session_id,
        student_id,
        status,
      },
      { onConflict: 'session_id,student_id' }
    );

  if (upsertError) {
    return NextResponse.json(
      { error: `Failed to update attendance: ${upsertError.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    session_id,
    student_id,
    status,
  });
}
