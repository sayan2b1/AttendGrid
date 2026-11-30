import { NextResponse } from 'next/server';
import { requireApiUser } from '@/lib/auth/apiAuth';
import { hasSupabaseServiceRoleEnv } from '@/lib/supabase/env';
import { createAdminClient } from '@/lib/supabase/server';
import { joinClassroomSchema } from '@/lib/validation/classrooms';

/**
 * Allows an authenticated Student to submit an 8-character Classroom ID code
 * to create a PENDING enrollment request for an active classroom.
 */
export async function POST(request: Request) {
  const auth = await requireApiUser(['STUDENT']);
  if (!auth.ok) {
    return auth.response;
  }

  if (!hasSupabaseServiceRoleEnv()) {
    return NextResponse.json(
      {
        error:
          'SUPABASE_SERVICE_ROLE_KEY is required on the server to look up classrooms by code.',
      },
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

  const parsed = joinClassroomSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          'Enter a valid 8-character Classroom ID code.',
      },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: classroom, error: classroomError } = await admin
    .from('classrooms')
    .select(
      'id, classroom_code, subject_code, subject_name, stream_name, academic_year, semester_term, is_active'
    )
    .eq('classroom_code', parsed.data.classroom_code)
    .maybeSingle();

  if (classroomError) {
    return NextResponse.json(
      { error: `Failed to look up classroom: ${classroomError.message}` },
      { status: 500 }
    );
  }

  if (!classroom) {
    return NextResponse.json(
      { error: 'No classroom found with that 8-character Classroom ID.' },
      { status: 404 }
    );
  }

  if (!classroom.is_active) {
    return NextResponse.json(
      {
        error:
          'This classroom is pending HoD approval and is not accepting student enrollments yet.',
      },
      { status: 403 }
    );
  }

  const { data: existingEnrollment, error: existingError } = await auth.supabase
    .from('classroom_enrollments')
    .select('status')
    .eq('classroom_id', classroom.id)
    .eq('student_id', auth.profile.id)
    .maybeSingle();

  if (existingError) {
    return NextResponse.json(
      { error: `Failed to check enrollment status: ${existingError.message}` },
      { status: 500 }
    );
  }

  if (existingEnrollment) {
    if (existingEnrollment.status === 'APPROVED') {
      return NextResponse.json(
        { error: 'You are already approved in this classroom.' },
        { status: 409 }
      );
    }
    if (existingEnrollment.status === 'PENDING') {
      return NextResponse.json(
        { error: 'Your join request for this classroom is already pending approval.' },
        { status: 409 }
      );
    }
    return NextResponse.json(
      {
        error:
          'Your enrollment request for this classroom was rejected by the teacher.',
      },
      { status: 403 }
    );
  }

  const { error: insertError } = await auth.supabase
    .from('classroom_enrollments')
    .insert({
      classroom_id: classroom.id,
      student_id: auth.profile.id,
      status: 'PENDING',
    });

  if (insertError) {
    return NextResponse.json(
      { error: `Could not submit join request: ${insertError.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      enrollmentStatus: 'PENDING',
      classroom: {
        id: classroom.id,
        classroom_code: classroom.classroom_code,
        subject_code: classroom.subject_code,
        subject_name: classroom.subject_name,
        stream_name: classroom.stream_name,
        academic_year: classroom.academic_year,
        semester_term: classroom.semester_term,
      },
    },
    { status: 201 }
  );
}
