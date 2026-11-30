import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiUser } from '@/lib/auth/apiAuth';
import { teacherEnrollmentActionSchema } from '@/lib/validation/classrooms';

const classroomIdParamSchema = z.string().uuid('Invalid classroom_id parameter.');

/**
 * Lists enrollments (pending, approved, rejected) with full student credentials
 * for a classroom owned by the authenticated Teacher.
 */
export async function GET(request: Request) {
  const auth = await requireApiUser(['TEACHER']);
  if (!auth.ok) {
    return auth.response;
  }

  const { searchParams } = new URL(request.url);
  const classroomIdParam = searchParams.get('classroom_id');
  const parsedId = classroomIdParamSchema.safeParse(classroomIdParam);

  if (!parsedId.success) {
    return NextResponse.json(
      { error: 'Valid classroom_id query parameter is required.' },
      { status: 400 }
    );
  }

  const { data: classroom, error: classroomError } = await auth.supabase
    .from('classrooms')
    .select('id, teacher_id')
    .eq('id', parsedId.data)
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

  const { data: enrollments, error: enrollError } = await auth.supabase
    .from('classroom_enrollments')
    .select('classroom_id, student_id, status, requested_at')
    .eq('classroom_id', classroom.id)
    .order('requested_at', { ascending: true });

  if (enrollError) {
    return NextResponse.json(
      { error: `Failed to fetch enrollments: ${enrollError.message}` },
      { status: 500 }
    );
  }

  const studentIds = (enrollments ?? []).map((e) => e.student_id);
  if (studentIds.length === 0) {
    return NextResponse.json({ enrollments: [] });
  }

  const [usersRes, profilesRes] = await Promise.all([
    auth.supabase
      .from('users')
      .select('id, full_name, email, phone')
      .in('id', studentIds),
    auth.supabase
      .from('student_profiles')
      .select(
        'user_id, college_name, university_name, department_name, stream_name, academic_year, semester_term, class_roll_no, registration_no, admit_card_no'
      )
      .in('user_id', studentIds),
  ]);

  const userMap = new Map((usersRes.data ?? []).map((u) => [u.id, u]));
  const profileMap = new Map(
    (profilesRes.data ?? []).map((p) => [p.user_id, p])
  );

  const detailedEnrollments = (enrollments ?? []).map((enrollment) => {
    const user = userMap.get(enrollment.student_id);
    const studentProfile = profileMap.get(enrollment.student_id);

    return {
      classroom_id: enrollment.classroom_id,
      student_id: enrollment.student_id,
      status: enrollment.status,
      requested_at: enrollment.requested_at,
      full_name: user?.full_name ?? 'Unknown Student',
      email: user?.email ?? '',
      phone: user?.phone ?? '',
      student_profile: studentProfile ?? null,
    };
  });

  return NextResponse.json({ enrollments: detailedEnrollments });
}

/**
 * Individually approves or rejects a pending student enrollment request
 * for a classroom owned by the authenticated Teacher.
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

  const parsed = teacherEnrollmentActionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid enrollment payload.' },
      { status: 400 }
    );
  }

  const { classroom_id, student_id, action } = parsed.data;

  const { data: classroom, error: classroomError } = await auth.supabase
    .from('classrooms')
    .select('id, teacher_id, is_active')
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
      { error: 'You do not have permission to manage enrollments for this classroom.' },
      { status: 403 }
    );
  }

  if (!classroom.is_active) {
    return NextResponse.json(
      { error: 'Classroom is still pending HoD approval.' },
      { status: 403 }
    );
  }

  const nextStatus = action === 'APPROVE' ? 'APPROVED' : 'REJECTED';

  const { data: updated, error: updateError } = await auth.supabase
    .from('classroom_enrollments')
    .update({ status: nextStatus })
    .eq('classroom_id', classroom_id)
    .eq('student_id', student_id)
    .select('classroom_id, student_id, status')
    .maybeSingle();

  if (updateError) {
    return NextResponse.json(
      { error: `Failed to update enrollment: ${updateError.message}` },
      { status: 500 }
    );
  }

  if (!updated) {
    return NextResponse.json(
      { error: 'Enrollment request not found.' },
      { status: 404 }
    );
  }

  return NextResponse.json({
    ok: true,
    enrollment: updated,
  });
}
